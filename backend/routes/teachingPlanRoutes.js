const express = require('express');
const router = express.Router();
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('cloudinary').v2;

const TeachingPlan = require('../models/TeachingPlan');
const TeacherCustomPlan = require('../models/TeacherCustomPlan');
const TeachingLog = require('../models/TeachingLog');
const Timetable = require('../models/Timetable');
const Substitution = require('../models/Substitution');
const User = require('../models/User');
const School = require('../models/School');
const { sendPushToUsers } = require('../utils/pushService');
const { protect, requirePermission, staffOnly } = require('../middleware/authMiddleware');

const canManagePlanner = requirePermission('manageTeachingPlans');

// Cloudinary setup for Direct PDF / Image / Doc Planner Uploads
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME || 'raupi6es',
    api_key: process.env.CLOUDINARY_API_KEY || '178392556982554',
    api_secret: process.env.CLOUDINARY_API_SECRET || 'Gj9McbEYgGUJ3lTEH26QXVv7II8'
});

const plannerCloudStorage = new CloudinaryStorage({
    cloudinary,
    params: async (req, file) => {
        const isImg = (file.mimetype || '').startsWith('image/');
        const safeName = (file.originalname || 'plan_file')
            .replace(/[^a-zA-Z0-9._-]/g, '_')
            .slice(-60);
        return {
            folder: 'eduflow_teaching_plans',
            resource_type: isImg ? 'image' : 'raw',
            public_id: `${Date.now()}_${safeName}`
        };
    }
});

const uploadPlannerFile = multer({
    storage: plannerCloudStorage,
    limits: { fileSize: 15 * 1024 * 1024 } // 15MB max PDF/Doc/Image
});

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const getTodayIST = () =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];

const getDayNameForDate = (dateStr) => {
    const dt = new Date(`${dateStr}T00:00:00+05:30`);
    return WEEKDAYS[dt.getDay()] || 'Monday';
};

const parseTimeToMins = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
    const [time, mod] = timeStr.trim().toUpperCase().split(/\s+/);
    let [h, m] = time.split(':').map(Number);
    if (mod === 'PM' && h !== 12) h += 12;
    if (mod === 'AM' && h === 12) h = 0;
    return (h || 0) * 60 + (m || 0);
};

async function buildDaySlots(schoolId, dateStr, { gradeFilter = '', teacherFilter = '' } = {}) {
    const dayName = getDayNameForDate(dateStr);
    const [timetables, teachers, subs] = await Promise.all([
        Timetable.find({ schoolId }).lean(),
        User.find({
            schoolId,
            role: { $in: ['teacher', 'coordinator'] },
            status: { $nin: ['Left', 'Alumni'] }
        })
            .select('name employeeId role subjects assignedClass')
            .sort({ name: 1 })
            .lean(),
        dayName === 'Sunday'
            ? Promise.resolve([])
            : Substitution.find({ schoolId, date: dateStr }).lean()
    ]);

    const grades = timetables.map((tt) => tt.grade).filter(Boolean).sort();
    if (dayName === 'Sunday') {
        return { dayName, slots: [], grades, teachers };
    }

    const empMap = {};
    const idMap = {};
    teachers.forEach((t) => {
        if (t.employeeId) empMap[t.employeeId] = t;
        idMap[t._id.toString()] = t;
    });

    const subMap = {};
    subs.forEach((s) => {
        const key = `${String(s.grade).toUpperCase()}|${s.periodIndex}|${String(s.subject).toUpperCase()}`;
        subMap[key] = s;
    });

    const slots = [];

    for (const tt of timetables) {
        if (gradeFilter && String(tt.grade).toUpperCase() !== String(gradeFilter).toUpperCase()) {
            continue;
        }
        const dayObj = (tt.schedule || []).find(
            (d) => String(d.day || '').toLowerCase() === dayName.toLowerCase()
        );
        if (!dayObj || !Array.isArray(dayObj.periods)) continue;

        const sorted = [...dayObj.periods]
            .filter((p) => {
                const sub = String(p.subject || '').trim().toUpperCase();
                const emp = String(p.teacherEmpId || '').trim().toUpperCase();
                return sub && sub !== 'BREAK' && emp !== 'BREAK';
            })
            .sort((a, b) => parseTimeToMins(a.startTime) - parseTimeToMins(b.startTime));

        sorted.forEach((p, idx) => {
            const periodIndex = idx + 1;
            const subKey = `${String(tt.grade).toUpperCase()}|${periodIndex}|${String(p.subject).toUpperCase()}`;
            const activeSub = subMap[subKey];

            let assignedTeacher = empMap[p.teacherEmpId] || null;
            let isArrangement = false;
            let coveringFor = '';

            if (activeSub && activeSub.substituteTeacherId) {
                const subUser = idMap[activeSub.substituteTeacherId.toString()];
                if (subUser) {
                    coveringFor = assignedTeacher?.name || activeSub.absentTeacherName || '';
                    assignedTeacher = subUser;
                    isArrangement = true;
                }
            }

            if (!assignedTeacher) return;
            if (teacherFilter && assignedTeacher._id.toString() !== String(teacherFilter)) {
                return;
            }

            slots.push({
                grade: tt.grade,
                periodIndex,
                startTime: p.startTime || '',
                endTime: p.endTime || '',
                subject: p.subject || '',
                room: p.room || 'N/A',
                teacherId: assignedTeacher._id.toString(),
                teacherName: assignedTeacher.name,
                teacherEmpId: assignedTeacher.employeeId || '',
                isArrangement,
                coveringFor
            });
        });
    }

    slots.sort((a, b) => {
        const gCmp = String(a.grade).localeCompare(String(b.grade));
        if (gCmp !== 0) return gCmp;
        return a.periodIndex - b.periodIndex;
    });

    return { dayName, slots, grades, teachers };
}

// =========================================================================
// 1. ADMIN / DELEGATED DAILY PERIOD PLANNER BOARD
// =========================================================================
router.get('/board', protect, canManagePlanner, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const date = req.query.date || getTodayIST();
        const gradeFilter = req.query.grade || '';
        const teacherFilter = req.query.teacherId || '';

        const [{ dayName, slots, grades, teachers }, plans, recentLogs, recentPlans] = await Promise.all([
            buildDaySlots(schoolId, date, { gradeFilter, teacherFilter }),
            TeachingPlan.find({ schoolId, date })
                .populate('teacherId', 'name employeeId')
                .populate('assignedBy', 'name role')
                .lean(),
            TeachingLog.find({ schoolId, date: { $lt: date } })
                .sort({ date: -1 })
                .limit(200)
                .select('grade subject chapterName topicTaught date')
                .lean(),
            TeachingPlan.find({ schoolId, date: { $lt: date } })
                .sort({ date: -1 })
                .limit(200)
                .select('grade subject chapterName targetTopic date')
                .lean()
        ]);

        const planMap = {};
        plans.forEach((pl) => {
            const key = `${String(pl.grade).toUpperCase()}|${pl.periodIndex}|${String(pl.subject).toUpperCase()}`;
            planMap[key] = pl;
        });

        const lastHintMap = {};
        recentLogs.forEach((lg) => {
            const key = `${String(lg.grade).toUpperCase()}|${String(lg.subject).toUpperCase()}`;
            if (!lastHintMap[key]) {
                lastHintMap[key] = {
                    chapterName: lg.chapterName || '',
                    topic: lg.topicTaught || '',
                    date: lg.date,
                    source: 'Teaching Log'
                };
            }
        });
        recentPlans.forEach((pl) => {
            const key = `${String(pl.grade).toUpperCase()}|${String(pl.subject).toUpperCase()}`;
            if (!lastHintMap[key]) {
                lastHintMap[key] = {
                    chapterName: pl.chapterName || '',
                    topic: pl.targetTopic || '',
                    date: pl.date,
                    source: 'Previous Plan'
                };
            }
        });

        const enrichedSlots = slots.map((s) => {
            const pKey = `${String(s.grade).toUpperCase()}|${s.periodIndex}|${String(s.subject).toUpperCase()}`;
            const hKey = `${String(s.grade).toUpperCase()}|${String(s.subject).toUpperCase()}`;
            return {
                ...s,
                plan: planMap[pKey] || null,
                lastHint: lastHintMap[hKey] || null
            };
        });

        const plannedCount = enrichedSlots.filter((s) => s.plan).length;
        const completedCount = enrichedSlots.filter((s) => s.plan?.status === 'Completed').length;

        res.json({
            date,
            dayName,
            summary: {
                totalPeriods: enrichedSlots.length,
                plannedCount,
                unplannedCount: Math.max(0, enrichedSlots.length - plannedCount),
                completedCount
            },
            grades,
            teachers,
            slots: enrichedSlots
        });
    } catch (err) {
        console.error('TEACHING_PLAN_BOARD_ERROR:', err);
        res.status(500).json({ message: 'Failed to load teaching planner board' });
    }
});

// =========================================================================
// 2. ASSIGN / UPDATE SINGLE PERIOD PLAN
// =========================================================================
router.post('/assign', protect, canManagePlanner, async (req, res) => {
    try {
        const {
            date, grade, subject, periodIndex = 0, startTime = '', endTime = '', room = '',
            teacherId, planType = 'New Topic', chapterName = '', targetTopic,
            instructions = '', homeworkSuggestion = ''
        } = req.body;

        if (!date || !grade || !subject || !teacherId || !String(targetTopic || '').trim()) {
            return res.status(400).json({ message: 'Class, Subject, Teacher, and Target Topic are required.' });
        }

        const school = await School.findById(req.user.schoolId).select('activeSession');

        const plan = await TeachingPlan.findOneAndUpdate(
            {
                schoolId: req.user.schoolId,
                date,
                grade: String(grade).trim(),
                periodIndex: Number(periodIndex) || 0,
                subject: String(subject).trim()
            },
            {
                $set: {
                    session: school?.activeSession || '2026-2027',
                    startTime,
                    endTime,
                    room,
                    teacherId,
                    assignedBy: req.user._id,
                    planType,
                    chapterName: String(chapterName).trim(),
                    targetTopic: String(targetTopic).trim(),
                    instructions: String(instructions).trim(),
                    homeworkSuggestion: String(homeworkSuggestion).trim()
                },
                $setOnInsert: { status: 'Assigned' }
            },
            { upsert: true, new: true }
        );

        if (String(teacherId) !== String(req.user._id)) {
         sendPushToUsers([teacherId], {
             title: 'New Teaching Plan Assigned 📘',
             body: `Class ${grade} (${subject}) on ${date}: ${String(targetTopic).trim().slice(0, 120)}`,
             route: '/teacher/my-plans',
             type: 'TEACHING_PLAN_ASSIGNED',
             data: { planId: plan._id, date }
         });
     }

        res.status(201).json({ message: `Plan assigned for Class ${grade} (${subject})!`, plan });
    } catch (err) {
        console.error('TEACHING_PLAN_ASSIGN_ERROR:', err);
        res.status(500).json({ message: 'Failed to save teaching plan' });
    }
});

// =========================================================================
// 3. BULK COPY PREVIOUS WORKING DAY'S PLANS
// =========================================================================
router.post('/copy-previous', protect, canManagePlanner, async (req, res) => {
    try {
        const { targetDate, gradeFilter = '' } = req.body;
        if (!targetDate) return res.status(400).json({ message: 'targetDate is required' });

        const schoolId = req.user.schoolId;
        const school = await School.findById(schoolId).select('activeSession');

        const { slots } = await buildDaySlots(schoolId, targetDate, { gradeFilter });
        if (slots.length === 0) {
            return res.status(400).json({ message: 'No timetable periods found for this date.' });
        }

        const previousPlans = await TeachingPlan.find({ schoolId, date: { $lt: targetDate } })
            .sort({ date: -1 })
            .limit(300)
            .lean();

        const latestByGradeSubject = {};
        previousPlans.forEach((p) => {
            const key = `${String(p.grade).toUpperCase()}|${String(p.subject).toUpperCase()}`;
            if (!latestByGradeSubject[key]) latestByGradeSubject[key] = p;
        });

        let copiedCount = 0;
        const copiedTeacherIds = new Set();
        for (const s of slots) {
            const key = `${String(s.grade).toUpperCase()}|${String(s.subject).toUpperCase()}`;
            const prev = latestByGradeSubject[key];
            if (!prev) continue;

            const exists = await TeachingPlan.findOne({
                schoolId,
                date: targetDate,
                grade: s.grade,
                periodIndex: s.periodIndex,
                subject: s.subject
            }).lean();
            if (exists) continue;

            await TeachingPlan.create({
                schoolId,
                session: school?.activeSession || '2026-2027',
                date: targetDate,
                grade: s.grade,
                subject: s.subject,
                periodIndex: s.periodIndex,
                startTime: s.startTime,
                endTime: s.endTime,
                room: s.room,
                teacherId: s.teacherId,
                assignedBy: req.user._id,
                planType: prev.planType || 'New Topic',
                chapterName: prev.chapterName || '',
                targetTopic: prev.targetTopic,
                instructions: prev.instructions || '',
                homeworkSuggestion: prev.homeworkSuggestion || '',
                status: 'Assigned'
            });
            copiedCount++;
            if (s.teacherId && String(s.teacherId) !== String(req.user._id)) copiedTeacherIds.add(String(s.teacherId));
        }

        if (copiedTeacherIds.size > 0) {
         sendPushToUsers([...copiedTeacherIds], {
             title: 'Daily Teaching Plans Ready 📘',
             body: `Your teaching plans for ${targetDate} have been updated. Tap to view your schedule.`,
             route: '/teacher/my-plans',
             type: 'TEACHING_PLAN_ASSIGNED',
             data: { date: targetDate }
         });
     }

        res.json({
            message: copiedCount > 0
                ? `Auto-filled ${copiedCount} period plan(s) from previous schedule!`
                : 'No previous plans available to copy for unplanned slots.',
            copiedCount
        });
    } catch (err) {
        console.error('COPY_PREVIOUS_PLAN_ERROR:', err);
        res.status(500).json({ message: 'Failed to copy previous plans' });
    }
});

// =========================================================================
// 4. FLEXIBLE CUSTOM TEACHER PLANS & DIRECT PDF BRIEFS (ANYTIME, ANY LENGTH)
// =========================================================================
router.get('/custom/list', protect, canManagePlanner, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const filter = { schoolId };
        if (req.query.teacherId) filter.teacherId = req.query.teacherId;
        if (req.query.scope && req.query.scope !== 'ALL') filter.planScope = req.query.scope;

        const [plans, teachers, grades] = await Promise.all([
            TeacherCustomPlan.find(filter)
                .populate('teacherId', 'name employeeId role subjects avatar')
                .populate('assignedBy', 'name role')
                .sort({ createdAt: -1 })
                .lean(),
            User.find({
                schoolId,
                role: { $in: ['teacher', 'coordinator'] },
                status: { $nin: ['Left', 'Alumni'] }
            })
                .select('name employeeId role subjects assignedClass')
                .sort({ name: 1 })
                .lean(),
            Timetable.find({ schoolId }).distinct('grade')
        ]);

        res.json({
            plans,
            teachers,
            grades: grades.filter(Boolean).sort()
        });
    } catch (err) {
        console.error('CUSTOM_PLAN_LIST_ERROR:', err);
        res.status(500).json({ message: 'Failed to load custom teacher plans' });
    }
});

router.post('/custom/create', protect, canManagePlanner, uploadPlannerFile.single('file'), async (req, res) => {
    try {
        const {
            teacherIds, teacherId, title, planScope = 'Weekly',
            grade = '', subject = '', validFrom = '', validTo = '', description = ''
        } = req.body;

        if (!String(title || '').trim()) {
            return res.status(400).json({ message: 'Plan Title is required!' });
        }

        // Support assigning to 1 or multiple teachers at once
        let targetIds = [];
        if (Array.isArray(teacherIds)) {
            targetIds = teacherIds;
        } else if (typeof teacherIds === 'string' && teacherIds.trim()) {
            try {
                const parsed = JSON.parse(teacherIds);
                targetIds = Array.isArray(parsed) ? parsed : teacherIds.split(',');
            } catch {
                targetIds = teacherIds.split(',');
            }
        } else if (teacherId) {
            targetIds = [teacherId];
        }
        targetIds = targetIds.map((id) => String(id).trim()).filter(Boolean);

        if (targetIds.length === 0) {
            return res.status(400).json({ message: 'Select at least one teacher!' });
        }

        if (!String(description || '').trim() && !req.file) {
            return res.status(400).json({ message: 'Enter instructions/notes or attach a PDF/file!' });
        }

        const school = await School.findById(req.user.schoolId).select('activeSession');

        let attachmentUrl = '';
        let attachmentName = '';
        let attachmentType = '';
        if (req.file) {
            attachmentUrl = req.file.path || '';
            attachmentName = req.file.originalname || 'Attachment';
            const mime = (req.file.mimetype || '').toLowerCase();
            if (mime.includes('pdf') || attachmentName.toLowerCase().endsWith('.pdf')) {
                attachmentType = 'pdf';
            } else if (mime.startsWith('image/')) {
                attachmentType = 'image';
            } else {
                attachmentType = 'doc';
            }
        }

        const created = [];
        for (const tid of targetIds) {
            const doc = await TeacherCustomPlan.create({
                schoolId: req.user.schoolId,
                session: school?.activeSession || '2026-2027',
                teacherId: tid,
                assignedBy: req.user._id,
                title: String(title).trim(),
                planScope,
                grade: String(grade).trim(),
                subject: String(subject).trim(),
                validFrom: String(validFrom).trim(),
                validTo: String(validTo).trim(),
                description: String(description).trim(),
                attachmentUrl,
                attachmentName,
                attachmentType,
                status: 'Assigned'
            });
            created.push(doc);
        }

        const notifyIds = targetIds.filter((id) => String(id) !== String(req.user._id));
     if (notifyIds.length > 0) {
         sendPushToUsers(notifyIds, {
             title: attachmentUrl ? 'New Teaching Plan & PDF Assigned 📄' : 'New Teaching Plan Assigned 📘',
             body: `${String(title).trim()}${grade ? ` • Class ${grade}` : ''}${subject ? ` (${subject})` : ''}`,
             route: '/teacher/my-plans',
             type: 'TEACHING_CUSTOM_PLAN',
             data: { scope: planScope }
         });
     }

        res.status(201).json({
            message: `Planner${attachmentUrl ? ' & PDF' : ''} sent to ${created.length} teacher(s)!`,
            plans: created
        });
    } catch (err) {
        console.error('CUSTOM_PLAN_CREATE_ERROR:', err);
        res.status(500).json({ message: 'Failed to send teacher planner: ' + err.message });
    }
});

router.delete('/custom/:id', protect, canManagePlanner, async (req, res) => {
    try {
        const deleted = await TeacherCustomPlan.findOneAndDelete({
            _id: req.params.id,
            schoolId: req.user.schoolId
        });
        if (!deleted) return res.status(404).json({ message: 'Planner entry not found' });
        res.json({ message: 'Custom plan removed' });
    } catch {
        res.status(500).json({ message: 'Failed to delete plan' });
    }
});

// Teacher's personal inbox of Custom Plans & PDFs
router.get('/custom/my', protect, staffOnly, async (req, res) => {
    try {
        const plans = await TeacherCustomPlan.find({
            schoolId: req.user.schoolId,
            teacherId: req.user._id
        })
            .populate('assignedBy', 'name role')
            .sort({ createdAt: -1 })
            .lean();

        res.json({
            total: plans.length,
            pendingCount: plans.filter((p) => p.status !== 'Completed').length,
            completedCount: plans.filter((p) => p.status === 'Completed').length,
            plans
        });
    } catch (err) {
        console.error('MY_CUSTOM_PLANS_ERROR:', err);
        res.status(500).json({ message: 'Failed to load your assigned plans & PDFs' });
    }
});

// Teacher updates status of Custom Plan / PDF (In Progress / Completed + Optional Note)
router.put('/custom/status/:id', protect, staffOnly, async (req, res) => {
    try {
        const { status = 'Completed', teacherNote = '' } = req.body;
        const plan = await TeacherCustomPlan.findOne({
            _id: req.params.id,
            schoolId: req.user.schoolId
        });
        if (!plan) return res.status(404).json({ message: 'Plan not found' });

        const isOwner = String(plan.teacherId) === String(req.user._id);
        const isPlannerAdmin =
            req.user.role === 'admin' || req.user.permissions?.manageTeachingPlans === true;
        if (!isOwner && !isPlannerAdmin) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        plan.status = ['Assigned', 'In Progress', 'Completed'].includes(status) ? status : 'Completed';
        if (teacherNote !== undefined) plan.teacherNote = String(teacherNote).trim();
        plan.completedAt = plan.status === 'Completed' ? new Date() : null;
        await plan.save();

        res.json({ message: `Plan marked as ${plan.status}!`, plan });
    } catch {
        res.status(500).json({ message: 'Failed to update status' });
    }
});

// =========================================================================
// 5. TEACHER PERSONAL DAILY PERIOD PLANS + 1-TAP MARK TAUGHT
// =========================================================================
router.get('/my-plans', protect, staffOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const date = req.query.date || getTodayIST();
        const myId = req.user._id.toString();

        const [{ dayName, slots }, directPlans] = await Promise.all([
            buildDaySlots(schoolId, date, { teacherFilter: myId }),
            TeachingPlan.find({ schoolId, date, teacherId: req.user._id })
                .populate('assignedBy', 'name role')
                .lean()
        ]);

        const planMap = {};
        directPlans.forEach((pl) => {
            const key = `${String(pl.grade).toUpperCase()}|${pl.periodIndex}|${String(pl.subject).toUpperCase()}`;
            planMap[key] = pl;
        });

        const periods = slots.map((s) => {
            const key = `${String(s.grade).toUpperCase()}|${s.periodIndex}|${String(s.subject).toUpperCase()}`;
            return { ...s, plan: planMap[key] || null };
        });

        const assignedCount = periods.filter((p) => p.plan).length;
        const completedCount = periods.filter((p) => p.plan?.status === 'Completed').length;

        res.json({
            date,
            dayName,
            summary: {
                totalPeriods: periods.length,
                assignedCount,
                completedCount,
                pendingCount: Math.max(0, assignedCount - completedCount)
            },
            periods
        });
    } catch (err) {
        console.error('MY_TEACHING_PLANS_ERROR:', err);
        res.status(500).json({ message: 'Failed to load your teaching plans' });
    }
});

router.put('/complete/:id', protect, staffOnly, async (req, res) => {
    try {
        const { status = 'Completed', completedNote = '', syncToTeachingLog = true } = req.body;
        const plan = await TeachingPlan.findOne({
            _id: req.params.id,
            schoolId: req.user.schoolId
        });
        if (!plan) return res.status(404).json({ message: 'Plan not found' });

        const isOwner = String(plan.teacherId) === String(req.user._id);
        const isPlannerAdmin =
            req.user.role === 'admin' || req.user.permissions?.manageTeachingPlans === true;
        if (!isOwner && !isPlannerAdmin) {
            return res.status(403).json({ message: 'Not authorized to update this plan.' });
        }

        plan.status = status;
        plan.completedNote = String(completedNote || '').trim();
        plan.completedAt = status === 'Completed' ? new Date() : null;
        await plan.save();

        if (status === 'Completed' && syncToTeachingLog) {
            try {
                await TeachingLog.findOneAndUpdate(
                    {
                        schoolId: req.user.schoolId,
                        date: plan.date,
                        grade: plan.grade,
                        subject: plan.subject,
                        periodIndex: plan.periodIndex
                    },
                    {
                        $set: {
                            session: plan.session,
                            startTime: plan.startTime,
                            endTime: plan.endTime,
                            teacherId: plan.teacherId,
                            chapterName: plan.chapterName,
                            topicTaught: plan.targetTopic,
                            teachingStatus: plan.planType === 'Revision' ? 'Revision' : 'Completed',
                            homeworkText: plan.homeworkSuggestion || '',
                            entryMode: isOwner ? 'Self' : 'Coordinator',
                            loggedBy: req.user._id
                        }
                    },
                    { upsert: true }
                );
            } catch (syncErr) {
                console.error('PLAN_LOG_SYNC_WARN:', syncErr.message);
            }
        }

        res.json({
            message: status === 'Completed'
                ? 'Marked Taught & synced to Daily Teaching Log!'
                : `Plan marked as ${status}`,
            plan
        });
    } catch (err) {
        console.error('COMPLETE_PLAN_ERROR:', err);
        res.status(500).json({ message: 'Failed to update plan status' });
    }
});

// Delete a period plan (keep /:id AFTER all specific static routes!)
router.delete('/:id', protect, canManagePlanner, async (req, res) => {
    try {
        const deleted = await TeachingPlan.findOneAndDelete({
            _id: req.params.id,
            schoolId: req.user.schoolId
        });
        if (!deleted) return res.status(404).json({ message: 'Plan not found' });
        res.json({ message: 'Teaching plan removed' });
    } catch {
        res.status(500).json({ message: 'Failed to remove plan' });
    }
});

module.exports = router;