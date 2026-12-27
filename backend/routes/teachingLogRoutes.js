const express = require('express');
const router = express.Router();
const TeachingLog = require('../models/TeachingLog');
const Homework = require('../models/Homework');
const Timetable = require('../models/Timetable');
const Substitution = require('../models/Substitution');
const School = require('../models/School');
const User = require('../models/User');
const {
    protect,
    staffOnly,
    hasPermission,
    requirePermission
} = require('../middleware/authMiddleware');

const getTodayIST = () =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];

const parseTimeMins = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 9999;
    const cleaned = timeStr.trim().toUpperCase().replace(/\s+/g, ' ');
    const match = cleaned.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/);
    if (!match) return 9999;
    let hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const mod = match[3] || '';
    if (mod === 'PM' && hours !== 12) hours += 12;
    if (mod === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
};

const isBreakPeriod = (p) => {
    const sub = String(p?.subject || '').trim().toUpperCase();
    const emp = String(p?.teacherEmpId || '').trim().toUpperCase();
    return !sub || sub === 'BREAK' || emp === 'BREAK';
};

const makeSlotKey = (grade, subject, startTime) =>
    `${String(grade || '').trim().toUpperCase()}|${String(subject || '').trim().toUpperCase()}|${String(startTime || '').trim().toUpperCase()}`;

// =========================================================================
// 1. SAVE / UPDATE TEACHING LOG (+ AUTO-SYNC HOMEWORK TO STUDENT CLASS DIARY)
// =========================================================================
router.post('/log', protect, staffOnly, async (req, res) => {
    try {
        const {
            date, grade, subject, periodIndex, startTime, endTime,
            teacherId, chapterName, topicTaught, teachingStatus,
            homeworkText, syncToDiary = true, remarks
        } = req.body;

        if (!grade || !subject || !String(topicTaught || '').trim()) {
            return res.status(400).json({ message: 'Class, Subject, and Topic Taught are required! ⚠️' });
        }

        const targetDate = date || getTodayIST();
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const activeSession = school?.activeSession || '2026-2027';

        const canLogForOthers = hasPermission(req.user, 'viewTeachingLogs');
        const resolvedTeacherId = (teacherId && canLogForOthers) ? teacherId : req.user._id;
        const entryMode = String(resolvedTeacherId) === String(req.user._id) ? 'Self' : 'CoordinatorRegister';

        const cleanGrade = String(grade).trim().toUpperCase();
        const cleanSubject = String(subject).trim().toUpperCase();
        const cleanStart = String(startTime || '').trim();
        const cleanHomework = String(homeworkText || '').trim();

        let homeworkId = null;
        let homeworkSynced = false;

        if (cleanHomework && syncToDiary) {
            const hwDoc = await Homework.findOneAndUpdate(
                {
                    schoolId: req.user.schoolId,
                    className: cleanGrade,
                    subject: cleanSubject,
                    date: targetDate
                },
                {
                    $set: {
                        teacherId: resolvedTeacherId,
                        content: cleanHomework,
                        remarks: chapterName ? `Chapter: ${chapterName}` : ''
                    }
                },
                { upsert: true, new: true }
            );
            homeworkId = hwDoc._id;
            homeworkSynced = true;
        }

        const log = await TeachingLog.findOneAndUpdate(
            {
                schoolId: req.user.schoolId,
                date: targetDate,
                grade: cleanGrade,
                subject: cleanSubject,
                startTime: cleanStart
            },
            {
                $set: {
                    session: activeSession,
                    periodIndex: Number(periodIndex) || 0,
                    endTime: String(endTime || '').trim(),
                    teacherId: resolvedTeacherId,
                    loggedBy: req.user._id,
                    entryMode,
                    chapterName: String(chapterName || '').trim(),
                    topicTaught: String(topicTaught).trim(),
                    teachingStatus: teachingStatus || 'Ongoing',
                    homeworkText: cleanHomework,
                    homeworkSynced,
                    homeworkId,
                    remarks: String(remarks || '').trim()
                }
            },
            { upsert: true, new: true }
        ).populate('teacherId', 'name employeeId avatar');

        res.status(201).json({
            message: homeworkSynced
                ? 'Teaching log saved & homework synced to Class Diary! ✅'
                : 'Teaching log saved successfully! ✅',
            log
        });
    } catch (err) {
        console.error('TEACHING_LOG_SAVE_ERROR:', err);
        res.status(500).json({ message: 'Failed to save teaching log' });
    }
});

// =========================================================================
// 2. TEACHER / COORDINATOR PERSONAL TIMETABLE TEACHING LOGS (/my-logs)
// =========================================================================
router.get('/my-logs', protect, staffOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const targetDate = req.query.date || getTodayIST();
        const [y, m, d] = targetDate.split('-').map(Number);
        const dayName = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long' });

        const [logs, timetables, arrangements] = await Promise.all([
            TeachingLog.find({
                schoolId,
                teacherId: req.user._id,
                date: targetDate
            })
                .populate('verifiedBy', 'name role')
                .sort({ startTime: 1, createdAt: -1 })
                .lean(),
            Timetable.find({ schoolId }).lean(),
            Substitution.find({
                schoolId,
                date: targetDate,
                substituteTeacherId: req.user._id
            }).lean()
        ]);

        const empId = String(req.user.employeeId || '').trim().toUpperCase();
        const myName = String(req.user.name || '').trim().toLowerCase();
        const scheduledPeriods = [];
        const allGradesSet = new Set();
        const allSubjectsSet = new Set();

        (timetables || []).forEach((tt) => {
            if (tt.grade) allGradesSet.add(tt.grade);
            const dayObj = (tt.schedule || []).find(
                (s) => String(s.day || '').toLowerCase() === dayName.toLowerCase()
            );
            if (!dayObj || !Array.isArray(dayObj.periods)) return;

            let teachingPeriodCounter = 0;
            dayObj.periods.forEach((p) => {
                if (isBreakPeriod(p)) return;
                teachingPeriodCounter++;
                allSubjectsSet.add(String(p.subject).trim().toUpperCase());

                const pEmp = String(p.teacherEmpId || '').trim().toUpperCase();
                const pName = String(p.teacherName || '').trim().toLowerCase();
                const isMine = (empId && pEmp === empId) || (!pEmp && myName && pName === myName);

                if (isMine) {
                    scheduledPeriods.push({
                        grade: tt.grade,
                        subject: String(p.subject).trim().toUpperCase(),
                        periodIndex: teachingPeriodCounter,
                        startTime: p.startTime || '',
                        endTime: p.endTime || '',
                        room: p.room || '',
                        isArrangement: false,
                        coveringFor: ''
                    });
                }
            });
        });

        // Include today's substitution duties assigned to this teacher
        (arrangements || []).forEach((sub) => {
            const exists = scheduledPeriods.some(
                (sp) =>
                    sp.grade.toUpperCase() === String(sub.grade).toUpperCase() &&
                    sp.startTime.toUpperCase() === String(sub.startTime || '').toUpperCase()
            );
            if (!exists) {
                scheduledPeriods.push({
                    grade: String(sub.grade).trim().toUpperCase(),
                    subject: String(sub.subject || '').trim().toUpperCase(),
                    periodIndex: sub.periodIndex || 0,
                    startTime: sub.startTime || '',
                    endTime: sub.endTime || '',
                    room: sub.room || '',
                    isArrangement: true,
                    coveringFor: sub.absentTeacherName || ''
                });
            }
        });

        // Sort chronologically (09:00 AM -> 02:45 PM)
        scheduledPeriods.sort((a, b) => parseTimeMins(a.startTime) - parseTimeMins(b.startTime));

        const matchedLogIds = new Set();
        const periodsWithStatus = scheduledPeriods.map((p) => {
            const exactKey = makeSlotKey(p.grade, p.subject, p.startTime);
            const matchedLog = logs.find(
                (l) => makeSlotKey(l.grade, l.subject, l.startTime) === exactKey
            ) || logs.find(
                (l) =>
                    !matchedLogIds.has(l._id.toString()) &&
                    String(l.grade).toUpperCase() === p.grade.toUpperCase() &&
                    String(l.subject).toUpperCase() === p.subject.toUpperCase() &&
                    !l.startTime
            );

            if (matchedLog) matchedLogIds.add(matchedLog._id.toString());
            return { ...p, log: matchedLog || null };
        });

        const extraLogs = logs.filter((l) => !matchedLogIds.has(l._id.toString()));

        res.json({
            date: targetDate,
            dayName,
            summary: {
                totalPeriods: periodsWithStatus.length,
                loggedPeriods: periodsWithStatus.filter((p) => Boolean(p.log)).length,
                pendingPeriods: periodsWithStatus.filter((p) => !p.log).length,
                extraLogsCount: extraLogs.length
            },
            scheduledPeriods: periodsWithStatus,
            extraLogs,
            logs,
            meta: {
                grades: Array.from(allGradesSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
                subjects: Array.from(allSubjectsSet).sort()
            }
        });
    } catch (err) {
        console.error('MY_TEACHING_LOGS_ERROR:', err);
        res.status(500).json({ message: 'Failed to load teaching logs' });
    }
});

// =========================================================================
// 3. ADMIN / COORDINATOR TIMETABLE-DRIVEN DAILY TEACHING AUDIT BOARD (/audit)
// =========================================================================
router.get('/audit', protect, requirePermission('viewTeachingLogs'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const targetDate = req.query.date || getTodayIST();
        const { grade, teacherId } = req.query;

        const [y, m, d] = targetDate.split('-').map(Number);
        const dayName = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long' });

        // Wing scope filter for Coordinator (Admin sees all)
        const rawAllowed = Array.isArray(req.user.allowedClasses) ? req.user.allowedClasses : [];
        const hasWingScope = req.user.role !== 'admin' && rawAllowed.length > 0 && !rawAllowed.includes('ALL');
        const allowedUpper = rawAllowed.map((c) => c.toUpperCase());

        const [rawLogs, timetables, teachers, daySubstitutions] = await Promise.all([
            TeachingLog.find({ schoolId, date: targetDate })
                .populate('teacherId', 'name employeeId avatar assignedClass')
                .populate('loggedBy', 'name role')
                .populate('verifiedBy', 'name role')
                .sort({ grade: 1, startTime: 1, createdAt: -1 })
                .lean(),
            Timetable.find({ schoolId }).lean(),
            User.find({
                schoolId,
                role: { $in: ['teacher', 'coordinator'] },
                status: { $nin: ['Left', 'Alumni'] }
            }).select('name employeeId subjects assignedClass avatar').sort({ name: 1 }).lean(),
            Substitution.find({ schoolId, date: targetDate }).lean()
        ]);

        const teacherByEmpId = {};
        const teacherById = {};
        teachers.forEach((t) => {
            teacherById[t._id.toString()] = t;
            if (t.employeeId) teacherByEmpId[t.employeeId.trim().toUpperCase()] = t;
        });

        const subMap = {};
        (daySubstitutions || []).forEach((s) => {
            subMap[`${String(s.grade).trim().toUpperCase()}|${String(s.startTime).trim().toUpperCase()}`] = s;
        });

        // Build full timetable schedule slots for the day across all scoped classes
        const scheduledSlots = [];
        const matchedLogIds = new Set();
        const allSubjectsSet = new Set();

        const scopedTimetables = (timetables || [])
            .filter((tt) => !hasWingScope || allowedUpper.includes(String(tt.grade).toUpperCase()))
            .sort((a, b) => String(a.grade).localeCompare(String(b.grade), undefined, { numeric: true }));

        scopedTimetables.forEach((tt) => {
            const dayObj = (tt.schedule || []).find(
                (s) => String(s.day || '').toLowerCase() === dayName.toLowerCase()
            );
            if (!dayObj || !Array.isArray(dayObj.periods)) return;

            const sortedPeriods = [...dayObj.periods]
                .filter((p) => !isBreakPeriod(p))
                .sort((a, b) => parseTimeMins(a.startTime) - parseTimeMins(b.startTime));

            sortedPeriods.forEach((p, idx) => {
                const normGrade = String(tt.grade).trim().toUpperCase();
                const normSub = String(p.subject).trim().toUpperCase();
                const normStart = String(p.startTime || '').trim();
                allSubjectsSet.add(normSub);

                const pEmp = String(p.teacherEmpId || '').trim().toUpperCase();
                const origTeacher = teacherByEmpId[pEmp] || null;
                const sub = subMap[`${normGrade}|${normStart.toUpperCase()}`] || null;
                const activeTeacher = sub
                    ? (teacherById[sub.substituteTeacherId?.toString()] || { _id: sub.substituteTeacherId, name: sub.substituteTeacherName, employeeId: '' })
                    : origTeacher;

                const exactKey = makeSlotKey(normGrade, normSub, normStart);
                const matchedLog = rawLogs.find(
                    (l) => makeSlotKey(l.grade, l.subject, l.startTime) === exactKey
                ) || null;

                if (matchedLog) matchedLogIds.add(matchedLog._id.toString());

                scheduledSlots.push({
                    slotKey: `${normGrade}-${idx + 1}-${normStart}`,
                    grade: normGrade,
                    periodIndex: idx + 1,
                    startTime: normStart,
                    endTime: String(p.endTime || '').trim(),
                    subject: normSub,
                    room: String(p.room || '').trim(),
                    teacherId: activeTeacher?._id?.toString() || '',
                    teacherName: activeTeacher?.name || p.teacherEmpId || 'Unassigned',
                    teacherEmpId: activeTeacher?.employeeId || p.teacherEmpId || '',
                    isArrangement: Boolean(sub),
                    originalTeacherName: sub ? (origTeacher?.name || sub.absentTeacherName || '') : '',
                    log: matchedLog
                });
            });
        });

        // Compute Class Coverage before user filter so pills stay visible
        const classCoverage = scopedTimetables.map((tt) => {
            const normGrade = String(tt.grade).trim().toUpperCase();
            const clsSlots = scheduledSlots.filter((s) => s.grade === normGrade);
            const loggedCount = clsSlots.filter((s) => Boolean(s.log)).length;
            return {
                grade: normGrade,
                expectedPeriods: clsSlots.length,
                loggedCount,
                pendingCount: clsSlots.length - loggedCount,
                completionPct: clsSlots.length > 0 ? Math.round((loggedCount / clsSlots.length) * 100) : 0
            };
        });

        // Apply optional grade & teacher filters
        const filteredSlots = scheduledSlots.filter((s) => {
            if (grade && s.grade !== String(grade).trim().toUpperCase()) return false;
            if (teacherId && s.teacherId !== teacherId && s.log?.teacherId?._id?.toString() !== teacherId) return false;
            return true;
        });

        const extraLogs = rawLogs.filter((l) => {
            if (matchedLogIds.has(l._id.toString())) return false;
            if (hasWingScope && !allowedUpper.includes(String(l.grade).toUpperCase())) return false;
            if (grade && String(l.grade).toUpperCase() !== String(grade).trim().toUpperCase()) return false;
            if (teacherId && l.teacherId?._id?.toString() !== teacherId) return false;
            return true;
        });

        const loggedSlotsCount = filteredSlots.filter((s) => Boolean(s.log)).length;
        const verifiedCount = filteredSlots.filter((s) => s.log?.isVerified).length + extraLogs.filter((l) => l.isVerified).length;
        const diarySyncedCount = filteredSlots.filter((s) => s.log?.homeworkSynced).length + extraLogs.filter((l) => l.homeworkSynced).length;

        res.json({
            date: targetDate,
            dayName,
            summary: {
                expectedPeriods: filteredSlots.length,
                totalLogs: loggedSlotsCount + extraLogs.length,
                pendingPeriods: filteredSlots.length - loggedSlotsCount,
                verifiedLogs: verifiedCount,
                homeworkSyncedCount: diarySyncedCount
            },
            classCoverage,
            teachers,
            scheduledSlots: filteredSlots,
            extraLogs,
            logs: rawLogs,
            subjects: Array.from(allSubjectsSet).sort()
        });
    } catch (err) {
        console.error('TEACHING_AUDIT_ERROR:', err);
        res.status(500).json({ message: 'Failed to compile teaching audit' });
    }
});

// =========================================================================
// 4. VERIFY / ADD FEEDBACK ON A TEACHING LOG (Admin / Coordinator)
// =========================================================================
router.put('/verify/:id', protect, requirePermission('viewTeachingLogs'), async (req, res) => {
    try {
        const { isVerified = true, reviewNote = '' } = req.body;
        const log = await TeachingLog.findOneAndUpdate(
            { _id: req.params.id, schoolId: req.user.schoolId },
            {
                $set: {
                    isVerified: Boolean(isVerified),
                    verifiedBy: req.user._id,
                    verifiedAt: new Date(),
                    reviewNote: String(reviewNote).trim()
                }
            },
            { new: true }
        );
        if (!log) return res.status(404).json({ message: 'Teaching log not found' });
        res.json({ message: isVerified ? 'Teaching log verified! ✅' : 'Verification updated.', log });
    } catch (err) {
        res.status(500).json({ message: 'Failed to update verification' });
    }
});

// =========================================================================
// 5. DELETE TEACHING LOG
// =========================================================================
router.delete('/:id', protect, staffOnly, async (req, res) => {
    try {
        const log = await TeachingLog.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!log) return res.status(404).json({ message: 'Teaching log not found' });

        const isOwner = String(log.teacherId) === String(req.user._id) || String(log.loggedBy) === String(req.user._id);
        if (!isOwner && !hasPermission(req.user, 'viewTeachingLogs')) {
            return res.status(403).json({ message: 'Not authorized to delete this log' });
        }

        await log.deleteOne();
        res.json({ message: 'Teaching log deleted 🗑️' });
    } catch (err) {
        res.status(500).json({ message: 'Failed to delete log' });
    }
});

module.exports = router;