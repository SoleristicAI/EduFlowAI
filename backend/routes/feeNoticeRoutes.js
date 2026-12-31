const express = require('express');
const router = express.Router();
const { protect, financeOnly } = require('../middleware/authMiddleware');
const FeeNotice = require('../models/FeeNotice');
const { sendPushToSchool } = require('../utils/pushService');

// 1. POST: accountant notice publish karega (http://localhost:5000/api/fee-notices/publish)
router.post('/publish', protect, financeOnly, async (req, res) => {
    try {
        const { type, message } = req.body;

        if (!type || !message) {
            return res.status(400).json({ message: "Notice parameters missing!" });
        }

        const newNotice = await FeeNotice.create({
            schoolId: req.user.schoolId,
            title: type === 'fee_alert' ? "🚨 Fee Alert Notice" : "📝 Financial Notice (Others)",
            content: message,
            noticeType: type
        });

        sendPushToSchool(req.user.schoolId, ['student'], {
         title: newNotice.title,
         body: String(message).trim().slice(0, 180),
         route: '/student/fees',
         type: 'FEE_NOTICE',
         channelId: type === 'fee_alert' ? 'eduflow_urgent' : 'eduflow_general'
     });

        res.status(201).json({ success: true, message: 'Notice Published Successfully!', notice: newNotice });
    } catch (error) {
        console.error("FEE_NOTICE_POST_ERROR:", error);
        res.status(500).json({ message: 'Internal Server Error in fresh pipeline' });
    }
});

// 2. GET: Student ko saare normal (Finance) notices + sirf apne targeted (Admin) notices dikhenge
router.get('/view', protect, async (req, res) => {
    try {
        let query = { schoolId: req.user.schoolId };

        if (req.user.role === 'student') {
            query.$or = [
                { isTargeted: { $ne: true } }, // Finance teacher ke sabhi school-wide notices
                { isTargeted: true, targetStudents: req.user._id } // Admin ka notice sirf agar ye student defaulter list mein ho
            ];
        } else if (req.user.role === 'finance') {
            // Finance teacher ko apni history mein sirf apne normal notices dikhenge
            query.isTargeted = { $ne: true };
        }

        const notices = await FeeNotice.find(query).sort({ createdAt: -1 });
        res.json({ success: true, notices });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching notices' });
    }
});

// =========================================================================
// 🔥 SYNCED WITH EXECUTIVE ENGINE (EXACT CONCESSIONS + FINES + TRANSPORT) 🔥
// =========================================================================
router.get('/pending-by-classes', protect, financeOnly, async (req, res) => {
    try {
        const { compileExecutiveOverview } = require('../utils/feeExecutiveEngine');
        const overview = await compileExecutiveOverview(req.user.schoolId, null);

        const classLedgerMap = {};

        for (const d of (overview?.defaulters || [])) {
            const grade = d.grade || 'Unassigned';
            const academicDue = (Number(d.academicPending) || 0) + (Number(d.extraChargesPending) || 0);
            const transportDue = Number(d.transportPending) || 0;
            const totalPending = Number(d.totalPending) || (academicDue + transportDue);

            if (totalPending > 0) {
                if (!classLedgerMap[grade]) {
                    classLedgerMap[grade] = [];
                }
                classLedgerMap[grade].push({
                    _id: d._id,
                    studentId: d._id,
                    name: d.name,
                    academicPending: academicDue,
                    extraChargesPending: Number(d.extraChargesPending) || 0,
                    transportPending: transportDue,
                    totalPending
                });
            }
        }

        const formatOutput = Object.keys(classLedgerMap)
            .map(gradeName => ({
                className: gradeName,
                students: classLedgerMap[gradeName].sort((a, b) => b.totalPending - a.totalPending)
            }))
            .sort((a, b) => a.className.localeCompare(b.className));

        res.json(formatOutput);
    } catch (error) {
        console.error("PENDING_CLASSES_ROUTE_ERROR:", error);
        res.status(500).json({ message: 'Neural Ledger extraction failure' });
    }
});

// -------------------------------------------------------------------------
// 🔥 FRESH ENDPOINT: UPDATE EXISTING NOTICE LOG MATRIX (PUT METHOD)
// -------------------------------------------------------------------------
router.put('/update/:id', protect, financeOnly, async (req, res) => {
    try {
        const { type, message } = req.body;
        const noticeId = req.params.id;

        if (!type || !message) {
            return res.status(400).json({ message: "Notice payload tokens missing!" });
        }

        const updatedNotice = await FeeNotice.findByIdAndUpdate(
            noticeId,
            {
                title: type === 'fee_alert' ? "🚨 Fee Alert Notice" : "📝 Financial Notice (Others)",
                content: message,
                noticeType: type
            },
            { new: true } // Return dynamic fresh document snapshot
        );

        if (!updatedNotice) {
            return res.status(404).json({ message: "Notice resource identity not found." });
        }

        res.json({ success: true, message: 'Notice parameter log synchronized!', notice: updatedNotice });
    } catch (error) {
        console.error("FEE_NOTICE_PUT_ERROR:", error);
        res.status(500).json({ message: 'Internal Server Error during modification segment' });
    }
});

// -------------------------------------------------------------------------
// 🔥 FRESH ENDPOINT: TERMINATE NOTICE SIGNAL PROTOCOL (DELETE METHOD)
// -------------------------------------------------------------------------
router.delete('/delete/:id', protect, financeOnly, async (req, res) => {
    try {
        const noticeId = req.params.id;
        const notice = await FeeNotice.findByIdAndDelete(noticeId);

        if (!notice) {
            return res.status(404).json({ message: "Notice data segment already void or non-existent." });
        }

        res.json({ success: true, message: 'Notice sequence safely terminated from ERP vaults' });
    } catch (error) {
        console.error("FEE_NOTICE_DELETE_ERROR:", error);
        res.status(500).json({ message: 'Internal Server Error inside termination handler' });
    }
});


module.exports = router;