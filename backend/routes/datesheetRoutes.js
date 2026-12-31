const express = require('express');
const router = express.Router();
const Datesheet = require('../models/Datesheet');
const Timetable = require('../models/Timetable');
const School = require('../models/School');
const AcademicEvent = require('../models/AcademicEvent');
const { protect, adminOnly, requirePermission } = require('../middleware/authMiddleware');
const canManageDatesheet = requirePermission('manageDatesheet');

const { sendPushToQuery } = require('../utils/pushService');

const notifyDatesheetPublished = (schoolId, title, classes = []) => {
    const cleanBases = [
        ...new Set((classes || []).map((c) => String(c).split('-')[0].trim()).filter(Boolean))
    ];
    if (cleanBases.length > 0) {
        const gradeRegexes = cleanBases.map(
            (cls) => new RegExp(`^${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(-[A-Za-z0-9]+)?$`, 'i')
        );
        sendPushToQuery(
            { schoolId, role: 'student', grade: { $in: gradeRegexes } },
            {
                title: 'Exam Datesheet Published 📅',
                body: `${title} schedule is now available. Tap to view your exam dates.`,
                route: '/exam-datesheet',
                type: 'DATESHEET_PUBLISHED'
            }
        );
    }
    sendPushToQuery(
        { schoolId, role: { $in: ['teacher', 'coordinator'] } },
        {
            title: 'New Exam Datesheet 📅',
            body: `${title} datesheet has been published for Classes ${cleanBases.join(', ') || 'All'}.`,
            route: '/teacher/datesheet',
            type: 'DATESHEET_PUBLISHED'
        }
    );
};

// Timezone-safe flexible date parser (handles YYYY-MM-DD, DD-MM-YYYY, or Date strings)
const parseFlexibleDate = (raw) => {
    if (!raw) return null;
    if (raw instanceof Date && !isNaN(raw.getTime())) {
        const d = new Date(raw.getFullYear(), raw.getMonth(), raw.getDate());
        d.setHours(0, 0, 0, 0);
        return d;
    }
    const str = String(raw).trim();
    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (isoMatch) {
        const dt = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
        dt.setHours(0, 0, 0, 0);
        return dt;
    }
    const dmyMatch = str.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (dmyMatch) {
        const dt = new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
        dt.setHours(0, 0, 0, 0);
        return dt;
    }
    const fallback = new Date(str);
    if (isNaN(fallback.getTime())) return null;
    fallback.setHours(0, 0, 0, 0);
    return fallback;
};

const formatDMY = (dt) => {
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
};

// --- 1. THE HOLIDAY-AWARE AUTO-GENERATION ENGINE ---
router.post('/generate-preview', protect, canManageDatesheet, async (req, res) => {
    try {
        const { classes, startDate, gapDays, skipHolidays = true } = req.body;
        const schoolId = req.user.schoolId;

        if (!Array.isArray(classes) || classes.length === 0) {
            return res.status(400).json({ message: 'Please select at least one class! ⚠️' });
        }

        const parsedStart = parseFlexibleDate(startDate);
        if (!parsedStart) {
            return res.status(400).json({ message: 'Please provide a valid Exam Starting Date! ⚠️' });
        }

        const schoolDoc = await School.findById(schoolId).select('schoolName logo activeSession');
        const schoolName = schoolDoc ? schoolDoc.schoolName : 'EduFlowAI Public School';
        const schoolLogo = schoolDoc?.logo || null;
        const activeSession = schoolDoc?.activeSession || '2026-2027';

        // Load declared school holidays so AI never schedules an exam on a holiday
        const holidayRanges = [];
        if (skipHolidays) {
            const sessionFilter = activeSession === '2026-2027'
                ? { $or: [{ session: activeSession }, { session: { $exists: false } }] }
                : { session: activeSession };

            const holidays = await AcademicEvent.find({
                schoolId,
                eventType: 'Holiday',
                ...sessionFilter
            }).select('title date rawDate description');

            holidays.forEach((ev) => {
                const startDt = parseFlexibleDate(ev.date) || parseFlexibleDate(ev.rawDate);
                if (!startDt) return;
                const durMatch = (ev.description || '').match(/Duration:\s*From\s*([\d-]+)\s*To\s*([\d-]+)/i);
                const endDt = durMatch ? (parseFlexibleDate(durMatch[2]) || startDt) : startDt;
                holidayRanges.push({ title: ev.title, startDt, endDt });
            });
        }

        const findHolidayOnDate = (dt) => {
            return holidayRanges.find((h) => dt >= h.startDt && dt <= h.endDt) || null;
        };

        const normalizedClasses = classes.map((c) => String(c).trim().toUpperCase());
        const classSubjectsMap = {};

        for (const cls of normalizedClasses) {
            const timetables = await Timetable.find({
                grade: new RegExp(`^${cls}(-[A-Za-z])?$`, 'i'),
                schoolId
            });

            const subjectsSet = new Set();
            if (timetables && timetables.length > 0) {
                timetables.forEach((timetable) => {
                    (timetable.schedule || []).forEach((day) => {
                        (day.periods || []).forEach((p) => {
                            const sub = String(p.subject || '').trim().toUpperCase();
                            const emp = String(p.teacherEmpId || '').trim().toUpperCase();
                            if (sub && sub !== 'BREAK' && emp !== 'BREAK') {
                                subjectsSet.add(sub);
                            }
                        });
                    });
                });
            }

            let subjectsArray = Array.from(subjectsSet);
            if (subjectsArray.length === 0) {
                subjectsArray = ['ENGLISH', 'MATHEMATICS', 'SCIENCE', 'SOCIAL SCIENCE', 'HINDI'];
            }

            // Fisher-Yates shuffle for fair randomization
            for (let i = subjectsArray.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [subjectsArray[i], subjectsArray[j]] = [subjectsArray[j], subjectsArray[i]];
            }
            classSubjectsMap[cls] = subjectsArray;
        }

        const maxSubjects = Math.max(...Object.values(classSubjectsMap).map((arr) => arr.length));
        const schedule = [];
        const skippedHolidays = [];
        const currentDate = new Date(parsedStart.getTime());
        const isRandomGap = String(gapDays).toLowerCase() === 'random';
        const fixedGap = Math.max(0, Math.min(30, parseInt(gapDays, 10) || 0));

        for (let i = 0; i < maxSubjects; i++) {
            let guard = 0;
            while (guard < 60) {
                if (currentDate.getDay() === 0) {
                    currentDate.setDate(currentDate.getDate() + 1);
                    guard++;
                    continue;
                }
                const matchedHoliday = findHolidayOnDate(currentDate);
                if (matchedHoliday) {
                    const tag = `${matchedHoliday.title} (${formatDMY(currentDate)})`;
                    if (!skippedHolidays.includes(tag)) skippedHolidays.push(tag);
                    currentDate.setDate(currentDate.getDate() + 1);
                    guard++;
                    continue;
                }
                break;
            }

            const formattedDate = formatDMY(currentDate);
            const dayName = currentDate.toLocaleDateString('en-GB', { weekday: 'long' });

            const row = {
                date: formattedDate,
                day: dayName,
                classExams: {}
            };

            normalizedClasses.forEach((cls) => {
                row.classExams[cls] = classSubjectsMap[cls][i] || '-';
            });

            schedule.push(row);
            const nextGap = isRandomGap ? Math.floor(Math.random() * 3) : fixedGap; // Random: 0, 1, ya 2 din
            currentDate.setDate(currentDate.getDate() + nextGap + 1);
        }

        res.json({ schedule, schoolName, schoolLogo, skippedHolidays });
    } catch (error) {
        console.error('DATESHEET_GENERATE_ERROR:', error);
        res.status(500).json({ message: 'Generation failed: ' + error.message });
    }
});

// --- 2. FETCH LIVE SUBJECTS FOR MANUAL WIZARD ---
router.get('/class-subjects/:baseClass', protect, canManageDatesheet, async (req, res) => {
    try {
        const baseClass = String(req.params.baseClass || '').trim();
        const timetables = await Timetable.find({
            schoolId: req.user.schoolId,
            grade: new RegExp(`^${baseClass}(-[A-Za-z])?$`, 'i')
        });

        const subjectsSet = new Set();
        if (timetables && timetables.length > 0) {
            timetables.forEach((timetable) => {
                (timetable.schedule || []).forEach((day) => {
                    (day.periods || []).forEach((p) => {
                        const sub = String(p.subject || '').trim().toUpperCase();
                        const emp = String(p.teacherEmpId || '').trim().toUpperCase();
                        if (sub && sub !== 'BREAK' && emp !== 'BREAK') {
                            subjectsSet.add(sub);
                        }
                    });
                });
            });
        }

        let subjectsArray = Array.from(subjectsSet);
        if (subjectsArray.length === 0) {
            subjectsArray = ['ENGLISH', 'MATHEMATICS', 'SCIENCE', 'SOCIAL SCIENCE', 'HINDI'];
        }

        res.json(subjectsArray);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch subjects.' });
    }
});

// --- 3. SAVE AI / MATRIX DATESHEET ---
router.post('/save', protect, canManageDatesheet, async (req, res) => {
    try {
        const { title, classes, startDate, resultDate, timing, gapDays, notes, schedule, signatures } = req.body;
        if (!title || !Array.isArray(classes) || classes.length === 0 || !Array.isArray(schedule) || schedule.length === 0) {
            return res.status(400).json({ message: 'Title, Classes, and Schedule are required! ⚠️' });
        }

        const school = await School.findById(req.user.schoolId).select('activeSession');
        const parsedStart = parseFlexibleDate(startDate) || new Date();
        const parsedResult = parseFlexibleDate(resultDate) || parsedStart;

        const newDatesheet = await Datesheet.create({
            schoolId: String(req.user.schoolId),
            title: String(title).trim(),
            classes: classes.map((c) => String(c).trim().toUpperCase()),
            startDate: parsedStart,
            resultDate: parsedResult,
            timing: String(timing || '').trim() || '09:00 AM - 12:00 PM',
            gapDays: Number(gapDays) || 0,
            notes: String(notes || '').trim(),
            isManual: false,
            schedule,
            signatures: signatures || { incharge: '', principal: '' },
            session: school?.activeSession || '2026-2027'
        });

        notifyDatesheetPublished(req.user.schoolId, newDatesheet.title, newDatesheet.classes);

        res.status(201).json({ message: 'Datesheet Published Successfully! 🚀', data: newDatesheet });
    } catch (error) {
        console.error('DATESHEET_SAVE_ERROR:', error);
        res.status(500).json({ message: 'Save failed: ' + error.message });
    }
});

// --- 4. SAVE MANUAL DATESHEET (DOCUMENT + ADMIT CARD MATRIX) ---
router.post('/save-manual', protect, canManageDatesheet, async (req, res) => {
    try {
        const { title, classes, fileData, schedule, timing, signatures } = req.body;
        if (!title || !String(title).trim()) {
            return res.status(400).json({ message: 'Datesheet title is required! ⚠️' });
        }
        if (!fileData) {
            return res.status(400).json({ message: 'No PDF/Image file provided! ⚠️' });
        }

        const school = await School.findById(req.user.schoolId).select('activeSession');
        const newDatesheet = await Datesheet.create({
            schoolId: String(req.user.schoolId),
            title: String(title).trim(),
            classes: (classes || []).map((c) => String(c).trim().toUpperCase()),
            isManual: true,
            fileUrl: fileData,
            schedule: schedule || [],
            timing: String(timing || '').trim() || 'Refer to Document',
            signatures: signatures || { incharge: '' },
            session: school?.activeSession || '2026-2027'
        });

        notifyDatesheetPublished(req.user.schoolId, newDatesheet.title, newDatesheet.classes);

        res.status(201).json({ message: 'Manual Datesheet Published with Matrix! 🚀', data: newDatesheet });
    } catch (error) {
        console.error('DATESHEET_MANUAL_SAVE_ERROR:', error);
        res.status(500).json({ message: 'Failed to publish manual datesheet.' });
    }
});

// --- 5. STUDENT: FETCH DATESHEET (SESSION FILTERED) ---
router.get('/my-datesheet', protect, async (req, res) => {
    try {
        const studentGrade = req.user.grade;
        if (!studentGrade) return res.status(400).json({ message: 'Student grade missing.' });

        const schoolDoc = await School.findById(req.user.schoolId).select('schoolName logo activeSession');
        const schoolName = schoolDoc ? schoolDoc.schoolName : 'EduFlowAI Public School';
        const schoolLogo = schoolDoc?.logo || null;

        const targetSession = schoolDoc?.activeSession || '2026-2027';
        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const baseGrade = String(studentGrade).split('-')[0].trim().toUpperCase();

        let datesheets = await Datesheet.find({
            schoolId: String(req.user.schoolId),
            classes: { $in: [String(studentGrade).trim().toUpperCase(), baseGrade] },
            ...sessionFilter
        }).lean().sort({ createdAt: -1 });

        datesheets = datesheets.map((ds) => ({ ...ds, schoolName, schoolLogo }));
        res.json(datesheets);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch datesheet.' });
    }
});

// --- 6. ADMIN: FETCH ALL PUBLISHED DATESHEETS ---
router.get('/all', protect, canManageDatesheet, async (req, res) => {
    try {
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const targetSession = req.query.session || school?.activeSession || '2026-2027';
        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const datesheets = await Datesheet.find({
            schoolId: String(req.user.schoolId),
            ...sessionFilter
        }).sort({ createdAt: -1 });

        res.json(datesheets);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch datesheets.' });
    }
});

// --- 7. ADMIN: DELETE DATESHEET (SCHOOL SCOPED) ---
router.delete('/:id', protect, canManageDatesheet, async (req, res) => {
    try {
        const deleted = await Datesheet.findOneAndDelete({
            _id: req.params.id,
            schoolId: String(req.user.schoolId)
        });
        if (!deleted) return res.status(404).json({ message: 'Datesheet not found!' });
        res.json({ message: 'Datesheet deleted permanently. 🗑️' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete datesheet.' });
    }
});

// --- 8. TEACHER: FETCH ALL DATESHEETS ---
router.get('/teacher-datesheets', protect, async (req, res) => {
    try {
        const schoolDoc = await School.findById(req.user.schoolId).select('schoolName logo activeSession');
        const schoolName = schoolDoc ? schoolDoc.schoolName : 'EduFlowAI Public School';
        const schoolLogo = schoolDoc?.logo || null;

        const targetSession = schoolDoc?.activeSession || '2026-2027';
        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        let datesheets = await Datesheet.find({
            schoolId: String(req.user.schoolId),
            ...sessionFilter
        }).lean().sort({ createdAt: -1 });

        datesheets = datesheets.map((ds) => ({ ...ds, schoolName, schoolLogo }));
        res.json(datesheets);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch institutional schedules.' });
    }
});

module.exports = router;