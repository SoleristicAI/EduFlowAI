const express = require('express');
const router = express.Router();
const AdmitCard = require('../models/AdmitCard');
const Datesheet = require('../models/Datesheet');
const School = require('../models/School');
const User = require('../models/User');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const canManageAdmitCards = requirePermission('manageAdmitCards');
const { compileExecutiveOverview } = require('../utils/feeExecutiveEngine');
const { sendPushToUsers } = require('../utils/pushService');

// Uses the school's exact master fee engine (Academic + Transport + Extra Charges + Concessions + Carry Forward)
const computeLiveFeeDuesMap = async (schoolId) => {
    const duesMap = {};
    try {
        const overview = await compileExecutiveOverview(schoolId, null);
        (overview?.defaulters || []).forEach((d) => {
            const sid = String(d._id || '');
            if (!sid) return;
            const totalPending = Number(d.totalPending) || 0;
            if (totalPending > 0) {
                duesMap[sid] = {
                    totalPending,
                    academicPending: Number(d.academicPending) || 0,
                    extraChargesPending: Number(d.extraChargesPending) || 0,
                    transportPending: Number(d.transportPending) || 0,
                    pendingMonths: Number(d.pendingMonths) || 0
                };
            }
        });
    } catch (err) {
        console.error('ADMITCARD_FEE_ENGINE_ERROR:', err);
    }
    return duesMap;
};

// Fetch active students matching a datesheet's classes (matches feesRoutes active-student logic)
const fetchStudentsForDatesheet = async (schoolId, classes = []) => {
    const cleanBaseClasses = [
        ...new Set((classes || []).map((c) => String(c).split('-')[0].trim()).filter(Boolean))
    ];
    if (cleanBaseClasses.length === 0) return [];

    const gradeRegexes = cleanBaseClasses.map((cls) => new RegExp(`^${cls}(-[A-Za-z0-9]+)?$`, 'i'));

    const students = await User.find({
        schoolId,
        role: 'student',
        grade: { $in: gradeRegexes },
        status: { $nin: ['Left', 'Alumni'] }
    })
        .select('name enrollmentNo admissionNo grade fatherName motherName dob avatar phone')
        .lean();

    students.sort((a, b) =>
        String(a.grade || '').localeCompare(String(b.grade || ''), undefined, { numeric: true }) ||
        String(a.name || '').localeCompare(String(b.name || ''))
    );

    return students;
};

// 1. ADMIN: Fetch available datesheets (only those with a mapped subject-date schedule)
router.get('/available-datesheets', protect, canManageAdmitCards, async (req, res) => {
    try {
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const targetSession = school?.activeSession || '2026-2027';
        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const datesheets = await Datesheet.find({
            schoolId: String(req.user.schoolId),
            ...sessionFilter,
            $expr: { $gt: [{ $size: { $ifNull: ['$schedule', []] } }, 0] }
        }).sort({ createdAt: -1 });

        res.json(datesheets);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch datesheets.' });
    }
});

// 2. ADMIN: Fetch Student Roster + EXACT Live Fee Dues Status
router.get('/eligible-students/:datesheetId', protect, canManageAdmitCards, async (req, res) => {
    try {
        const ds = await Datesheet.findOne({
            _id: req.params.datesheetId,
            schoolId: String(req.user.schoolId)
        }).lean();

        if (!ds) return res.status(404).json({ message: 'Datesheet not found!' });

        const [school, students, duesMap] = await Promise.all([
            School.findById(req.user.schoolId).select('schoolName logo activeSession').lean(),
            fetchStudentsForDatesheet(req.user.schoolId, ds.classes),
            computeLiveFeeDuesMap(req.user.schoolId)
        ]);

        const enriched = students.map((s) => {
            const dueInfo = duesMap[String(s._id)] || null;
            const dueAmt = dueInfo ? dueInfo.totalPending : 0;
            return {
                ...s,
                hasFeeDue: dueAmt > 0,
                dueAmount: dueAmt,
                academicPending: dueInfo?.academicPending || 0,
                transportPending: dueInfo?.transportPending || 0,
                extraChargesPending: dueInfo?.extraChargesPending || 0,
                pendingMonths: dueInfo?.pendingMonths || 0
            };
        });

        res.json({
            datesheet: ds,
            schoolName: school?.schoolName || 'EduFlowAI Public School',
            schoolLogo: school?.logo || null,
            students: enriched
        });
    } catch (error) {
        console.error('ELIGIBLE_STUDENTS_ERROR:', error);
        res.status(500).json({ message: 'Failed to load student roster.' });
    }
});

// 3. ADMIN: Publish Admit Card Event (with Fee Dues Hold & Individual Overrides)
router.post('/publish', protect, canManageAdmitCards, async (req, res) => {
    try {
        const {
            datesheetId,
            batch,
            examType,
            instructions,
            blockFeeDefaulters = false,
            exemptStudents = [],
            heldStudents = []
        } = req.body;

        if (!datesheetId || !batch || !examType) {
            return res.status(400).json({ message: 'Datesheet, Batch, and Exam Type are required! ⚠️' });
        }

        const school = await School.findById(req.user.schoolId).select('activeSession');
        const existing = await AdmitCard.findOne({ datesheetId, schoolId: req.user.schoolId });
        if (existing) {
            return res.status(400).json({ message: 'Admit Card for this Datesheet is already published! Manage it in Manage Published.' });
        }

        const newAdmitCard = await AdmitCard.create({
            schoolId: req.user.schoolId,
            datesheetId,
            batch: String(batch).trim(),
            examType: String(examType).trim(),
            instructions: Array.isArray(instructions) ? instructions : [],
            blockFeeDefaulters: Boolean(blockFeeDefaulters),
            exemptStudents: Array.isArray(exemptStudents) ? exemptStudents : [],
            heldStudents: Array.isArray(heldStudents) ? heldStudents : [],
            session: school?.activeSession || '2026-2027'
        });

        // 🔔 Fire-and-Forget Admit Card Release Push to Eligible Class Students
     (async () => {
         try {
             const ds = await Datesheet.findById(datesheetId).select('classes title').lean();
             if (!ds?.classes?.length) return;
             const students = await fetchStudentsForDatesheet(req.user.schoolId, ds.classes);
             const studentIds = students.map((s) => s._id);
             if (studentIds.length > 0) {
                 await sendPushToUsers(studentIds, {
                     title: 'Admit Card Released 🪪',
                     body: `Your ${newAdmitCard.examType} (${newAdmitCard.batch}) Admit Card is ready. Tap to view or download.`,
                     route: '/admit-card',
                     type: 'ADMIT_CARD_PUBLISHED',
                     channelId: 'eduflow_urgent',
                     data: { admitCardId: newAdmitCard._id }
                 });
             }
         } catch (err) {
             console.error('ADMITCARD_PUSH_ERR:', err.message);
         }
     })();

        res.status(201).json({ message: 'Admit Cards Published to Students! 🚀', data: newAdmitCard });
    } catch (error) {
        console.error('ADMITCARD_PUBLISH_ERROR:', error);
        res.status(500).json({ message: 'Failed to publish Admit Cards.' });
    }
});

// 4. ADMIN: Fetch all published admit cards (Filtered by Session)
router.get('/all', protect, canManageAdmitCards, async (req, res) => {
    try {
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const targetSession = req.query.session || school?.activeSession || '2026-2027';
        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const admitCards = await AdmitCard.find({ schoolId: req.user.schoolId, ...sessionFilter })
            .populate('datesheetId', 'title classes timing schedule signatures')
            .sort({ createdAt: -1 });

        res.json(admitCards);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch admit cards.' });
    }
});

// 5. ADMIN: Update Fee Hold / Student Exemptions on an already-published Admit Card
router.put('/update-holds/:id', protect, canManageAdmitCards, async (req, res) => {
    try {
        const { blockFeeDefaulters, exemptStudents, heldStudents } = req.body;
        const updated = await AdmitCard.findOneAndUpdate(
            { _id: req.params.id, schoolId: req.user.schoolId },
            {
                blockFeeDefaulters: Boolean(blockFeeDefaulters),
                exemptStudents: Array.isArray(exemptStudents) ? exemptStudents : [],
                heldStudents: Array.isArray(heldStudents) ? heldStudents : []
            },
            { new: true }
        );
        if (!updated) return res.status(404).json({ message: 'Admit Card campaign not found!' });
        res.json({ message: 'Hold & Exemption rules updated! ✅', data: updated });
    } catch (error) {
        res.status(500).json({ message: 'Failed to update hold rules.' });
    }
});

// 6. ADMIN: Delete / Revoke Admit Card
router.delete('/:id', protect, canManageAdmitCards, async (req, res) => {
    try {
        await AdmitCard.findOneAndDelete({ _id: req.params.id, schoolId: req.user.schoolId });
        res.json({ message: 'Admit Card revoked & deleted permanently. 🗑️' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete admit card.' });
    }
});

// 7. STUDENT: Fetch Admit Cards for their grade (Evaluates Live Fee Dues & Admin Holds)
router.get('/my-admitcards', protect, async (req, res) => {
    try {
        const studentGrade = req.user.grade;
        if (!studentGrade) return res.status(400).json({ message: 'Student grade missing.' });

        const schoolDoc = await School.findById(req.user.schoolId).select('schoolName logo activeSession');
        const targetSession = schoolDoc?.activeSession || '2026-2027';
        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const baseGrade = String(studentGrade).split('-')[0].trim().toUpperCase();

        const admitCards = await AdmitCard.find({ schoolId: req.user.schoolId, ...sessionFilter })
            .populate({
                path: 'datesheetId',
                match: { classes: { $in: [String(studentGrade).trim().toUpperCase(), baseGrade] } }
            })
            .sort({ createdAt: -1 })
            .lean();

        const validAdmitCards = admitCards.filter((ac) => ac.datesheetId !== null);
        if (validAdmitCards.length === 0) return res.json([]);

        const myIdStr = String(req.user._id);

        // Run live fee check only if at least one admit card has Auto-Hold Fee Defaulters enabled
        let myFeeDue = 0;
        if (validAdmitCards.some((ac) => ac.blockFeeDefaulters)) {
            const duesMap = await computeLiveFeeDuesMap(req.user.schoolId);
            myFeeDue = duesMap[myIdStr]?.totalPending || 0;
        }

        const responseData = validAdmitCards.map((ac) => {
            const isExempt = (ac.exemptStudents || []).some((id) => String(id) === myIdStr);
            const manualHold = (ac.heldStudents || []).find((h) => String(h.studentId) === myIdStr);

            let isHeld = false;
            let holdReason = '';

            if (manualHold) {
                isHeld = true;
                holdReason = manualHold.reason || 'On Hold — Please contact Examination / Admin Office.';
            } else if (ac.blockFeeDefaulters && myFeeDue > 0 && !isExempt) {
                isHeld = true;
                holdReason = `Pending Fee Dues (₹${myFeeDue.toLocaleString('en-IN')}) — Please clear dues at the Accounts Office to unlock your Hall Ticket.`;
            }

            return {
                ...ac,
                isHeld,
                holdReason,
                pendingFeeAmount: myFeeDue,
                schoolName: schoolDoc?.schoolName || 'EduFlowAI Public School',
                schoolLogo: schoolDoc?.logo || null
            };
        });

        res.json(responseData);
    } catch (error) {
        console.error('MY_ADMITCARDS_ERROR:', error);
        res.status(500).json({ message: 'Failed to fetch admit cards.' });
    }
});

module.exports = router;