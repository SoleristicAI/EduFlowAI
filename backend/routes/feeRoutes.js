const express = require('express');
const router = express.Router();
const { protect, financeOnly } = require('../middleware/authMiddleware');
const Fee = require('../models/Fee');
const FeeStructure = require('../models/FeeStructure');
const User = require('../models/User'); // <--- YE LINE ADD KARO AGAR NAHI HAI TOH
const multer = require('multer');
const path = require('path');
const { sendPushToUsers, sendPushToSchool } = require('../utils/pushService');

const FeeConcession = require('../models/FeeConcession');
const { applyConcession, getStudentConcession, getSchoolConcessionMap, formatConcessionSummary } = require('../utils/concessionHelper');

const ExtraCharge = require('../models/ExtraCharge');
const { getStudentExtraCharges, getSchoolExtraChargeMap } = require('../utils/extraChargeHelper');

const AlumniClearance = require('../models/AlumniClearance');

const financeOrAdmin = (req, res, next) => {
    if (['finance', 'admin', 'superadmin'].includes(req.user?.role)) return next();
    return res.status(403).json({ message: 'Access Denied: Finance or Admin Clearance Required! 🛑' });
};

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'uploads/'),
    filename: (req, file, cb) => cb(null, `SCREENSHOT_${Date.now()}${path.extname(file.originalname)}`)
});
const upload = multer({ storage });

// --- DAY 130: GET CURRENT SCHOOL SETTINGS (PENALTY + GATEWAY) ---
router.get('/settings/penalty', protect, async (req, res) => {
    try {
        const School = require('../models/School');
        const school = await School.findById(req.user.schoolId);

        // Fix: Dono settings ek saath bhejo taaki Frontend save rakhe
        res.json({
            dailyRate: school.penaltySettings?.dailyRate || 0,
            isActive: school.penaltySettings?.isActive || false,
            paymentSettings: school.paymentSettings || { upiId: '', merchantName: '', isActive: false }
        });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching settings' });
    }
});

// --- DAY 142: UPDATE PENALTY (WITH PERMANENT SNAPSHOT LOGIC) ---
router.post('/settings/penalty', protect, async (req, res) => {
    try {
        const { dailyRate, isActive } = req.body;
        const School = require('../models/School');
        const User = require('../models/User');
        const Fee = require('../models/Fee');
        const FeeStructure = require('../models/FeeStructure');

        const school = await School.findById(req.user.schoolId);
        const oldStatus = school.penaltySettings.isActive;

        // --- AGAR BUTTON ON SE OFF HO RAHA HAI (SAVE PENALTY FOREVER) ---
        if (oldStatus === true && isActive === false) {
            console.log("System Signal: Freezing existing penalties...");

            // 1. Iss school ke saare students pakdo
            const students = await User.find({ schoolId: req.user.schoolId, role: 'student' });

            for (let student of students) {
                // 2. Is bache ka current balance nikalo (Logic strictly same as summary)
                const verifiedPayments = await Fee.find({ student: student._id, status: 'Verified' });

                // Class matching for structure
                const numericPart = student.grade?.match(/\d+/);
                const classMatch = numericPart ? `Class ${numericPart[0]}` : student.grade;
                const structure = await FeeStructure.findOne({ schoolId: req.user.schoolId, className: classMatch });

                let monthlyRate = 0;
                if (structure && structure.fees) {
                    Object.keys(structure.fees).forEach(k => {
                        if (structure.fees[k].billingCycle === 'monthly') monthlyRate += structure.fees[k].amount;
                    });
                }

                const monthsElapsed = (new Date().getFullYear() - new Date(student.createdAt).getFullYear()) * 12 + (new Date().getMonth() - new Date(student.createdAt).getMonth()) + 1;
                const totalExpected = monthlyRate * monthsElapsed;
                const totalPaid = verifiedPayments.filter(p => p.paymentMode !== 'Penalty-Fine').reduce((sum, p) => sum + p.amountPaid, 0);
                const balance = totalExpected - totalPaid;

                // 3. Agar udhaar hai, toh penalty calculate karke permanent save karo
                if (balance > 0 && school.penaltySettings.activatedAt) {
                    const start = new Date(school.penaltySettings.activatedAt);
                    const today = new Date();
                    const diffDays = Math.floor(Math.abs(today - new Date(start.getFullYear(), start.getMonth(), start.getDate())) / (1000 * 60 * 60 * 24)) + 1;

                    let daysToCharge = diffDays;
                    if (diffDays > 0 && today.getHours() < 11) daysToCharge -= 1;

                    const finalFine = daysToCharge * (school.penaltySettings.dailyRate || 0);

                    if (finalFine > 0) {
                        // Permanent Ledger Entry (₹0 Paid, but Fine Added)
                        await Fee.create({
                            schoolId: req.user.schoolId,
                            student: student._id,
                            amountPaid: 0, // Bache ne paisa nahi diya abhi
                            penaltyAmount: finalFine, // Fine database mein save ho gaya
                            month: new Date().toLocaleString('default', { month: 'long' }),
                            year: new Date().getFullYear(),
                            paymentMode: 'UPI', // Dummy mode for system entry
                            status: 'Verified',
                            remarks: 'SYSTEM_FREEZE: PENALTY SNAPSHOT'
                        });
                    }
                }
            }
        }

        // 4. Update School Settings
        school.penaltySettings.dailyRate = dailyRate;
        school.penaltySettings.isActive = isActive;
        if (isActive) school.penaltySettings.activatedAt = new Date(); // ON hone par clock shuru
        else school.penaltySettings.activatedAt = null; // OFF hone par clock khatam

        await school.save();
        res.json({ message: isActive ? 'Penalty Clock Started! ⚡' : 'Penalties Frozen & Saved! 🛡️' });

    } catch (error) {
        console.error("PENALTY_FREEZE_ERROR:", error);
        res.status(500).json({ message: 'Failed to freeze penalties' });
    }
});

// --- DAY 130: UPDATE GATEWAY (FINANCE ONLY) ---
router.post('/settings/gateway', protect, financeOnly, async (req, res) => {
    try {
        const School = require('../models/School');
        await School.findByIdAndUpdate(req.user.schoolId, {
            'paymentSettings.upiId': req.body.upiId,
            'paymentSettings.merchantName': req.body.merchantName,
            'paymentSettings.isActive': true
        });
        res.json({ message: 'Gateway Updated! ⚡' });
    } catch (error) { res.status(500).json({ message: 'Update failed' }); }
});

// --- DAY 194: DELETE UPI GATEWAY ---
router.delete('/settings/gateway', protect, financeOnly, async (req, res) => {
    try {
        const School = require('../models/School');
        await School.findByIdAndUpdate(req.user.schoolId, {
            'paymentSettings.upiId': '',
            'paymentSettings.merchantName': '',
            'paymentSettings.isActive': false // Reset kar diya
        });
        res.json({ success: true, message: 'Gateway reset successfully!' });
    } catch (error) {
        res.status(500).json({ message: 'Delete failed' });
    }
});

// --- UPDATED: CAPTURE WITH SCREENSHOT (HANDLES BOTH ACADEMIC & TRANSPORT) ---
router.post('/capture-with-screenshot', protect, upload.single('screenshot'), async (req, res) => {
    try {
        const { amount, method, feeType } = req.body; // 🔥 feeType naya aaya frontend se ('Academic' or 'Transport')
        const studentId = req.user._id;
        const schoolId = req.user.schoolId;

        if (!req.file) {
            return res.status(400).json({ message: 'Screenshot upload failed. Signal Lost! 🛡️' });
        }

        const School = require('../models/School');
        const schoolData = await School.findById(schoolId).select('activeSession');

        const User = require('../models/User');
        const studentData = await User.findById(studentId).populate('transportRoute'); // Route ka naam nikalne ke liye

        // 🔥 Dynamic Remarks & Category based on feeType 🔥
        const isTransport = feeType === 'Transport';
        const categoryLabel = isTransport ? 'Transport Monthly Fees' : 'Monthly Fees + Penalty';
        const routeName = studentData.transportRoute ? studentData.transportRoute.routeName : 'N/A';
        const stopName = studentData.transportStop?.stopName || 'N/A';

        const remarksLabel = isTransport
            ? `TRANSPORT FEE - ROUTE: ${routeName} | STOP: ${stopName}`
            : `ONLINE PAYMENT (INCLUDES PENALTY/LATE FEES)`;

        await Fee.create({
            schoolId,
            student: studentId,
            recordedGrade: req.user.grade,
            recordedEnrollmentNo: req.user.enrollmentNo,

            // 🔥 NAYA: Slip ke liye Transport Details lock kar di 🔥
            feeType: feeType || 'Academic',
            recordedRoute: isTransport ? routeName : null,
            recordedStop: isTransport ? stopName : null,

            session: schoolData.activeSession || '2027-2028',
            amountPaid: Number(amount) || 0,
            paymentScreenshot: `/uploads/${req.file.filename}`,
            paymentMode: method || 'Online',
            date: new Date(),
            month: new Date().toLocaleString('default', { month: 'long' }),
            year: new Date().getFullYear(),
            remarks: remarksLabel,
            feeCategory: categoryLabel,
            status: 'Pending'
        });

        sendPushToSchool(schoolId, ['finance'], {
            title: 'New Fee Screenshot Submitted 💳',
            body: `${req.user.name} (${req.user.grade || 'Student'}) submitted ₹${Number(amount) || 0} (${feeType || 'Academic'}) for verification.`,
            route: '/finance/dashboard',
            type: 'FEE_SCREENSHOT_SUBMITTED'
        });

        res.json({ success: true, message: "Neural Signal Captured! 📡" });

    } catch (error) {
        console.error("CAPTURE_ERROR:", error);
        res.status(500).json({ message: 'Signal Interrupted: ' + error.message });
    }
});

// --- DAY 132, 272 & 278: GET SEPARATED ACTIVITY LOGS ---
router.get('/audit/pending-verifications', protect, financeOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const School = require('../models/School');
        const school = await School.findById(schoolId).select('activeSession');

        const requestedSession = req.query.session;
        const targetSession = requestedSession || school?.activeSession || '2026-2027';

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const pending = await Fee.find({
            schoolId,
            paymentScreenshot: { $exists: true, $ne: null },
            status: 'Pending',
            ...sessionFilter
        }).populate('student', 'name enrollmentNo grade fatherName phone').sort({ createdAt: -1 });

        const resolved = await Fee.find({
            schoolId,
            paymentScreenshot: { $exists: true, $ne: null },
            status: { $in: ['Verified', 'Rejected'] },
            ...sessionFilter
        }).populate('student', 'name enrollmentNo grade fatherName phone').sort({ updatedAt: -1 });

        // 🔥 THE REAL FIX: Strict Snapshot Mapping Only 🔥
        const mapWithSnapshot = (records) => records.map(f => {
            const doc = f.toObject();
            if (doc.student) {
                if (doc.recordedGrade) doc.student.grade = doc.recordedGrade;
                if (doc.recordedEnrollmentNo) doc.student.enrollmentNo = doc.recordedEnrollmentNo;
            }
            return doc;
        });

        res.json({
            pending: mapWithSnapshot(pending),
            resolved: mapWithSnapshot(resolved)
        });
    } catch (error) {
        res.status(500).json({ message: 'Audit Feed Failure' });
    }
});
// --- DAY 182: VERIFY PAYMENT SIGNAL ---
router.post('/audit/verify-payment', protect, financeOrAdmin, async (req, res) => {
    try {
        const { feeId } = req.body;
        const feeRecord = await Fee.findById(feeId);

        if (!feeRecord) return res.status(404).json({ message: 'Neural record missing! ❌' });

        // Status Verified update karo
        feeRecord.status = 'Verified';
        await feeRecord.save();

        sendPushToUsers([feeRecord.student], {
            title: 'Fee Payment Verified ✅',
            body: `Your payment of ₹${Number(feeRecord.amountPaid || 0).toLocaleString('en-IN')} (${feeRecord.feeType || 'Academic'}) is verified. Tap to view receipt.`,
            route: feeRecord.feeType === 'Transport' ? '/student/transport-fees' : '/student/fees',
            type: 'FEE_VERIFIED',
            data: { feeId: feeRecord._id }
        });

        res.json({ success: true, message: 'Signal Verified. Ledger Updated! ⚡' });
    } catch (error) {
        res.status(500).json({ message: 'Verification Failed' });
    }
});

// --- DAY 131: REJECT ONLINE SIGNAL ---
router.post('/audit/reject-payment', protect, financeOrAdmin, async (req, res) => {
    try {
        const { feeId } = req.body;
        // Status Rejected karo - Ye entry database mein rahegi par balance calculation se bahar ho jayegi
        const rejectedFee = await Fee.findByIdAndUpdate(feeId, { status: 'Rejected' }, { new: true });
        if (rejectedFee?.student) {
            sendPushToUsers([rejectedFee.student], {
                title: 'Payment Verification Failed ⚠️',
                body: `Your submitted payment of ₹${Number(rejectedFee.amountPaid || 0).toLocaleString('en-IN')} was rejected. Please contact Finance Office.`,
                route: rejectedFee.feeType === 'Transport' ? '/student/transport-fees' : '/student/fees',
                type: 'FEE_REJECTED',
                channelId: 'eduflow_urgent'
            });
        }
        res.json({ success: true, message: 'Signal Rejected. Security Maintained! 🛡️' });
    } catch (error) {
        res.status(500).json({ message: 'Rejection Failed' });
    }
});

// --- DAY 96, 272 & 278: TRIGGER MANUAL ALERT & STATS ---
router.get('/reports/summary', protect, financeOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const School = require('../models/School');
        const school = await School.findById(schoolId).select('activeSession');

        const requestedSession = req.query.session;
        const targetSession = requestedSession || school?.activeSession || '2026-2027';

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const feeHistory = await Fee.find({
            schoolId,
            status: 'Verified',
            ...sessionFilter
        }).sort({ date: -1 }).populate('student', 'name grade enrollmentNo');

        // 🔥 THE REAL FIX: Strict Snapshot Mapping Only 🔥
        const mappedHistory = feeHistory.map(f => {
            const doc = f.toObject();
            if (doc.student) {
                if (doc.recordedGrade) doc.student.grade = doc.recordedGrade;
                if (doc.recordedEnrollmentNo) doc.student.enrollmentNo = doc.recordedEnrollmentNo;
            }
            return doc;
        });

        const totalCollected = mappedHistory.reduce((sum, f) => sum + f.amountPaid, 0);

        const matchCondition = { schoolId: req.user.schoolId, status: 'Verified' };
        if (targetSession === '2026-2027') {
            matchCondition.$or = [{ session: targetSession }, { session: { $exists: false } }];
        } else {
            matchCondition.session = targetSession;
        }

        const classWiseRaw = await Fee.aggregate([
            { $match: matchCondition },
            {
                $lookup: {
                    from: 'users',
                    localField: 'student',
                    foreignField: '_id',
                    as: 'studentInfo'
                }
            },
            { $unwind: { path: '$studentInfo', preserveNullAndEmptyArrays: true } },
            {
                $group: {
                    _id: { $ifNull: ['$recordedGrade', '$studentInfo.grade'] },
                    total: { $sum: '$amountPaid' },
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } }
        ]);

        res.json({
            totalCollected,
            transactionCount: mappedHistory.length,
            classWise: classWiseRaw.filter(item => item._id !== null),
            history: mappedHistory,
            targetSession
        });
    } catch (error) {
        console.error("REPORT_API_ERROR:", error);
        res.status(500).json({ message: 'Failed to generate simple report' });
    }
});

// --- DAY 268: STUDENT FEE SUMMARY (WITH TIME-FREEZE & SESSION TRAVEL) ---
router.get('/student-summary', protect, async (req, res) => {
    try {
        const studentId = req.user._id;
        const schoolId = req.user.schoolId;
        const requestedSession = req.query.session; // Frontend se aayega

        const User = require('../models/User');
        const School = require('../models/School');
        const student = await User.findById(studentId).populate('schoolId');
        if (!student) return res.status(404).json({ message: 'Identity missing' });

        const schoolData = await School.findById(schoolId);
        const adminUser = await User.findOne({ schoolId, role: 'admin' }).select('name email');

        // 1. Session Filter Logic (Legacy Support)
        const targetSession = requestedSession || schoolData.activeSession;
        const isPastSession = targetSession !== schoolData.activeSession;

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const rawGrade = student.grade || "";
        const numericPart = rawGrade.match(/\d+/);
        const classMatch = numericPart ? `Class ${numericPart[0]}` : rawGrade;

        // 🔥 Naya session naya fee structure laayega, past wala past structure
        const FeeStructure = require('../models/FeeStructure'); // In case not defined globally
        const structure = await FeeStructure.findOne({ schoolId, className: classMatch });
        const Fee = require('../models/Fee'); // In case not defined globally

        const verifiedPayments = await Fee.find({
            student: studentId,
            schoolId: schoolId,
            status: 'Verified',
            feeType: { $ne: 'Transport' }, // 🔥 THE FIX: Transport ki fees academic se bahar nikal do!
            ...sessionFilter
        }).sort({ date: -1 });

        let monthlyUnit = 0;
        let oneTimeFixed = 0;
        let structureDetails = { monthly: [], oneTime: [] };

        if (structure && structure.fees) {
            Object.keys(structure.fees).forEach(key => {
                const item = structure.fees[key];
                if (item && !item.isNone && item.amount > 0) {
                    const amount = Number(item.amount) || 0;
                    const label = key.replace(/([A-Z])/g, ' $1').trim().toUpperCase();
                    if (item.billingCycle === 'monthly') {
                        monthlyUnit += amount;
                        structureDetails.monthly.push({ label, amount });
                    } else {
                        oneTimeFixed += amount;
                        structureDetails.oneTime.push({ label, amount });
                    }
                }
            });
        }

        // 🔥 APPLY STUDENT CONCESSION / SCHOLARSHIP (ACADEMIC) 🔥
        const baseMonthlyUnit = monthlyUnit;
        const baseOneTimeFixed = oneTimeFixed;
        const stuConcession = await getStudentConcession(schoolId, studentId, targetSession);
        monthlyUnit = applyConcession(baseMonthlyUnit, stuConcession?.monthlyAcademic).final;
        oneTimeFixed = applyConcession(baseOneTimeFixed, stuConcession?.oneTimeAcademic).final;
        const concessionInfo = formatConcessionSummary(stuConcession, baseMonthlyUnit, baseOneTimeFixed, 0);

        // --- ⏳ TIME-FREEZE CALCULATION LOGIC ⏳ ---
        const joinDate = new Date(student.createdAt);
        let calculationEndDate = new Date();

        if (isPastSession && schoolData.sessionStartDate) {
            calculationEndDate = new Date(schoolData.sessionStartDate);
        }

        let effectiveStartDate = joinDate;
        let isLegacyStudent = false; // 🔥 Naya jadoo: Bacha naya hai ya purana?

        if (!isPastSession && schoolData.sessionStartDate) {
            const sStart = new Date(schoolData.sessionStartDate);
            if (joinDate < sStart) {
                effectiveStartDate = sStart;
                isLegacyStudent = true; // Bacha pichle saal se aaya hai!
            }
        }

        let monthsElapsed = 0;
        if (calculationEndDate >= effectiveStartDate) {
            monthsElapsed = (calculationEndDate.getFullYear() - effectiveStartDate.getFullYear()) * 12 + (calculationEndDate.getMonth() - effectiveStartDate.getMonth());

            // 🔥 THE DOUBLE-BILLING FIX 🔥
            // Naye bache ko join karte hi 1st month ki fee lagni chahiye (+1).
            // Lekin purane bache ki is mahine (August) ki fee ALREADY pichle session (Legacy) mein calculate ho chuki hai!
            if (!isLegacyStudent) {
                monthsElapsed += 1;
            }
        }
        if (monthsElapsed < 0) monthsElapsed = 0;
        if (monthsElapsed > 12) monthsElapsed = 12;

        // 🔥 THE MASTERPLAN: CARRY FORWARD LOGIC 🔥
        let carryForwardDues = 0;
        let carryForwardAdvance = 0;

        if (!isPastSession && schoolData.activeSession !== '2026-2027') {
            const legacyPayments = await Fee.find({
                student: studentId, schoolId, status: 'Verified',
                feeType: { $ne: 'Transport' }, // 🔥 THE FIX: Yahan bhi transport exclude kar do
                $or: [{ session: '2026-2027' }, { session: { $exists: false } }]
            });
            const totalLegacyPaid = legacyPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

            let prevClassMatch = classMatch;
            let altPrevClassMatch = rawGrade;
            const numMatch = rawGrade.match(/\d+/);
            if (numMatch && parseInt(numMatch[0]) > 1) {
                const prevNum = parseInt(numMatch[0]) - 1;
                prevClassMatch = `Class ${prevNum}`;
                altPrevClassMatch = rawGrade.replace(numMatch[0], prevNum);
            }

            const legacyStructure = await FeeStructure.findOne({
                schoolId,
                $or: [{ className: prevClassMatch }, { className: altPrevClassMatch }]
            });

            if (legacyStructure && legacyStructure.fees) {
                let legacyMonthly = 0, legacyOneTime = 0;
                Object.keys(legacyStructure.fees).forEach(k => {
                    if (legacyStructure.fees[k] && !legacyStructure.fees[k].isNone && legacyStructure.fees[k].amount > 0) {
                        if (legacyStructure.fees[k].billingCycle === 'monthly') legacyMonthly += legacyStructure.fees[k].amount;
                        else legacyOneTime += legacyStructure.fees[k].amount;
                    }
                });

                const today = new Date();
                const legacyEndDate = schoolData.sessionStartDate ? new Date(schoolData.sessionStartDate) : new Date(today.getFullYear(), 3, 1);

                // 👇🔥 MASTER FIX: Agar baccha session start hone ke BAAD aaya hai, toh legacy zero kar do! 🔥👇
                if (joinDate > legacyEndDate) {
                    carryForwardDues = 0;
                    carryForwardAdvance = 0;
                } else {
                    // Purane baccho ke liye normal calculation
                    let legacyMonths = Math.max(1, (legacyEndDate.getFullYear() - joinDate.getFullYear()) * 12 + (legacyEndDate.getMonth() - joinDate.getMonth()) + 1);
                    if (legacyMonths > 12) legacyMonths = 12;

                    const legacyExpected = (legacyMonthly * legacyMonths) + legacyOneTime;
                    const legacyNet = legacyExpected - totalLegacyPaid;

                    if (legacyNet > 0) {
                        carryForwardDues = legacyNet;
                    } else if (legacyNet < 0) {
                        carryForwardAdvance = Math.abs(legacyNet);
                    }
                }
            }
        }

        // 🔥 CALCULATE NEW SESSION OUTSTANDING 🔥
        // Arjun ke liye: (3600 * 0) + 1200 dues = 1200 EXACT!
        const totalTargetMonthly = (monthlyUnit * monthsElapsed) + carryForwardDues;
        const totalPaidCurrentSession = verifiedPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

        // Bikram (VIP) ka extra paisa pehle One-Time fees ko kam karega
        const totalCombinedPayment = totalPaidCurrentSession + carryForwardAdvance;

        // 🔥 FETCH STUDENT EXTRA CHARGES / FINES 🔥
        const extraChargesData = await getStudentExtraCharges(schoolId, studentId, targetSession);
        const extraChargesTotal = extraChargesData.totalExtra;

        let remainingOneTime = Math.max(0, oneTimeFixed - totalCombinedPayment);
        let oneTimePaid = Math.min(oneTimeFixed, totalCombinedPayment);
        let surplusAfterOneTime = Math.max(0, totalCombinedPayment - oneTimeFixed);

        let remainingMonthly = Math.max(0, totalTargetMonthly - surplusAfterOneTime);
        let surplusAfterMonthly = Math.max(0, surplusAfterOneTime - totalTargetMonthly);

        let remainingExtra = Math.max(0, extraChargesTotal - surplusAfterMonthly);
        let extraPaid = Math.min(extraChargesTotal, surplusAfterMonthly);
        let finalAdvance = Math.max(0, surplusAfterMonthly - extraChargesTotal);

        // 🔥 MONTH-BY-MONTH BREAKDOWN (EXACT MATCH WITH remainingMonthly) 🔥
        const carryForwardPaid = Math.min(carryForwardDues, surplusAfterOneTime);
        const carryForwardPending = Math.max(0, carryForwardDues - carryForwardPaid);
        let poolForMonths = Math.max(0, surplusAfterOneTime - carryForwardDues);

        const monthlyBreakdown = [];
        for (let i = 0; i < monthsElapsed; i++) {
            const mDate = new Date(
                effectiveStartDate.getFullYear(),
                effectiveStartDate.getMonth() + (isLegacyStudent ? i + 1 : i),
                1
            );
            const fullMonthName = mDate.toLocaleString('en-US', { month: 'long' });
            const shortMonthName = mDate.toLocaleString('en-US', { month: 'short' });
            const yr = mDate.getFullYear();

            const paidForMonth = Math.min(monthlyUnit, poolForMonths);
            poolForMonths = Math.max(0, poolForMonths - paidForMonth);
            const pendingForMonth = Math.max(0, monthlyUnit - paidForMonth);

            let mStatus = 'UNPAID';
            if (monthlyUnit === 0 || pendingForMonth === 0) mStatus = 'PAID';
            else if (paidForMonth > 0) mStatus = 'PARTIAL';

            monthlyBreakdown.push({
                label: `${shortMonthName} ${yr}`,
                fullMonth: `${fullMonthName} ${yr}`,
                month: fullMonthName,
                year: yr,
                expected: monthlyUnit,
                paid: paidForMonth,
                pending: pendingForMonth,
                status: mStatus
            });
        }

        const pendingPayment = await Fee.findOne({ student: studentId, status: 'Pending', feeType: { $ne: 'Transport' }, gateway: { $ne: 'Eazypay' }, ...sessionFilter }).sort({ createdAt: -1 });

        const groupedHistory = verifiedPayments.reduce((acc, pay) => {
            const key = `${pay.month} ${pay.year}`;
            if (!acc[key]) acc[key] = [];
            let displayCategory = pay.feeCategory || "GENERAL FEE";
            if ((pay.remarks || "").toUpperCase().includes("PURPOSE:")) { displayCategory = pay.remarks.split(":")[1].trim(); }
            acc[key].push({
                id: pay._id, amount: pay.amountPaid, category: displayCategory.toUpperCase(), date: pay.date, mode: pay.paymentMode
            });
            return acc;
        }, {});

        const totalBilledSession = totalTargetMonthly + oneTimeFixed + extraChargesTotal;

        res.json({
            studentName: student.name, enrollmentNo: student.enrollmentNo,
            fatherName: student.fatherName, mobile: student.phone, grade: student.grade,
            schoolName: student.schoolId?.schoolName || "N/A", schoolPhone: schoolData?.paymentSettings?.upiId || "N/A",
            adminName: adminUser?.name || "N/A",
            adminEmail: adminUser?.email || "N/A",
            currentMonth: calculationEndDate.toLocaleString('default', { month: 'long' }),
            totalPaidThisMonth: verifiedPayments.filter(p => p.month === calculationEndDate.toLocaleString('default', { month: 'long' }) && p.year === calculationEndDate.getFullYear()).reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0),
            lastActivity: verifiedPayments.length > 0 ? verifiedPayments[0].date : null,
            grandTotal: remainingMonthly + remainingOneTime + remainingExtra,
            monthlyOutstanding: remainingMonthly,
            oneTimeOutstanding: remainingOneTime,
            oneTimeTotal: oneTimeFixed,
            oneTimePaid,
            extraChargesOutstanding: remainingExtra,
            extraChargesTotal,
            extraChargesPaid: extraPaid,
            extraChargesList: extraChargesData.items,
            carryForwardDues,
            carryForwardPending,
            carryForwardAdvance,
            totalBilledSession,
            totalPaidSession: totalPaidCurrentSession,
            monthlyBreakdown,
            pendingMonthsCount: monthlyBreakdown.filter(m => m.pending > 0).length,
            paidMonthsCount: monthlyBreakdown.filter(m => m.pending === 0).length,
            advanceBalance: finalAdvance,
            totalFeesStructure: monthlyUnit,
            feeStructureDetails: structureDetails,
            concessionInfo,
            paymentHistory: groupedHistory,
            targetSession,
            isActiveSession: !isPastSession,
            pendingSignal: pendingPayment ? {
                id: pendingPayment._id, amount: pendingPayment.amountPaid, screenshot: pendingPayment.paymentScreenshot, date: pendingPayment.date, status: pendingPayment.status
            } : null
        });

    } catch (error) {
        console.error("SUMMARY_CRITICAL_ERROR:", error);
        res.status(500).json({ message: 'Neural Link Failure' });
    }
});

// ==========================================================
// 🔥 ADMIN DASHBOARD MASTER CHART & PENDING ENGINE (100% PERFECT MATH) 🔥
// ==========================================================
router.get('/admin/dashboard-chart', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const School = require('../models/School');
        const User = require('../models/User');
        const FeeStructure = require('../models/FeeStructure');
        const Fee = require('../models/Fee');

        const schoolData = await School.findById(schoolId);
        const targetSession = schoolData?.activeSession || '2026-2027';

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const allPayments = await Fee.find({ schoolId, status: 'Verified', ...sessionFilter });

        // Chart Data Extraction
        const currentSessionAcademicPayments = allPayments.filter(f => f.feeType !== 'Transport');
        const totalCollected = currentSessionAcademicPayments.reduce((sum, f) => sum + (Number(f.amountPaid) || 0), 0);
        const totalCombined = allPayments.reduce((sum, f) => sum + (Number(f.amountPaid) || 0), 0);

        const monthlyData = {};
        const dailyData = {};
        const currentMonth = new Date().toLocaleString('default', { month: 'short' });
        const currentYear = new Date().getFullYear();

        allPayments.forEach(pay => {
            const dateObj = new Date(pay.date);
            const monthKey = dateObj.toLocaleString('default', { month: 'short' });
            const dayKey = String(dateObj.getDate()).padStart(2, '0');

            if (!monthlyData[monthKey]) monthlyData[monthKey] = 0;
            monthlyData[monthKey] += Number(pay.amountPaid);

            if (monthKey === currentMonth && dateObj.getFullYear() === currentYear) {
                if (!dailyData[dayKey]) dailyData[dayKey] = 0;
                dailyData[dayKey] += Number(pay.amountPaid);
            }
        });

        const chartMonthly = Object.keys(monthlyData).map(month => ({ name: month, amount: monthlyData[month] }));
        const chartDaily = Object.keys(dailyData).map(day => ({ name: `${day} ${currentMonth}`, amount: dailyData[day] }));

        // 🔥 PENDING LOGIC (SEPARATE MATH FOR ACADEMIC & TRANSPORT) 🔥
        const students = await User.find({
            schoolId, role: 'student', status: { $nin: ['Left', 'Alumni'] }
        }).select('name grade createdAt transportStop transportStartDate transportRoute');

        let defaulterCount = 0;
        let totalNetPendingForDashboard = 0;
        let calculationEndDate = new Date();

        if (schoolData.sessionStartDate && targetSession !== schoolData.activeSession) {
            calculationEndDate = new Date(schoolData.sessionStartDate);
        }

        const concessionMap = await getSchoolConcessionMap(schoolId, targetSession);
        const extraChargeMap = await getSchoolExtraChargeMap(schoolId, targetSession);

        for (let student of students) {
            if (!student.grade) continue;

            const rawGrade = student.grade;
            const numericPart = rawGrade.match(/\d+/);
            const classMatch = numericPart ? `Class ${numericPart[0]}` : rawGrade;

            const structure = await FeeStructure.findOne({ schoolId, className: classMatch });

            let monthlyUnit = 0;
            let oneTimeFixed = 0;

            if (structure && structure.fees) {
                Object.keys(structure.fees).forEach(k => {
                    const feeItem = structure.fees[k];
                    if (feeItem && !feeItem.isNone && feeItem.amount > 0) {
                        if (feeItem.billingCycle === 'monthly') monthlyUnit += Number(feeItem.amount);
                        else oneTimeFixed += Number(feeItem.amount);
                    }
                });
            }

            const stuConcession = concessionMap[student._id.toString()] || null;
            monthlyUnit = applyConcession(monthlyUnit, stuConcession?.monthlyAcademic).final;
            oneTimeFixed = applyConcession(oneTimeFixed, stuConcession?.oneTimeAcademic).final;
            oneTimeFixed += (extraChargeMap[student._id.toString()] || 0);

            // ==========================================
            // 1️⃣ ACADEMIC CALCULATION (Admission Date se)
            // ==========================================
            const joinDate = new Date(student.createdAt);
            let effectiveStartDate = joinDate;
            let isLegacyStudent = false;

            if (schoolData.sessionStartDate) {
                const sStart = new Date(schoolData.sessionStartDate);
                if (joinDate < sStart) {
                    effectiveStartDate = sStart;
                    isLegacyStudent = true;
                }
            }

            let academicMonthsElapsed = 0;
            if (calculationEndDate >= effectiveStartDate) {
                academicMonthsElapsed = (calculationEndDate.getFullYear() - effectiveStartDate.getFullYear()) * 12 + (calculationEndDate.getMonth() - effectiveStartDate.getMonth());
                if (!isLegacyStudent) academicMonthsElapsed += 1;
            }
            if (academicMonthsElapsed < 0) academicMonthsElapsed = 0;
            if (academicMonthsElapsed > 12) academicMonthsElapsed = 12;

            // ==========================================
            // 2️⃣ TRANSPORT CALCULATION (Bus Join Date se)
            // ==========================================
            let transportMonthsElapsed = 0;
            let finalTransportBillableMonths = 0;
            const baseTransportMonthly = student.transportStop?.price ? Number(student.transportStop.price) : 0;
            const transportMonthly = applyConcession(baseTransportMonthly, stuConcession?.transport).final;
            const isBusRemoved = !student.transportRoute;

            if (!isBusRemoved) {
                let tJoinDate;
                if (student.transportStartDate) {
                    tJoinDate = new Date(student.transportStartDate);
                } else {
                    const sessionStart = schoolData.sessionStartDate ? new Date(schoolData.sessionStartDate) : new Date(new Date().getFullYear(), 3, 1);
                    tJoinDate = joinDate > sessionStart ? joinDate : sessionStart;
                }

                let tEffectiveStart = new Date(tJoinDate);
                if (tJoinDate.getDate() > 15) {
                    tEffectiveStart.setMonth(tEffectiveStart.getMonth() + 1);
                    tEffectiveStart.setDate(1);
                }

                let isTransportLegacy = false;
                if (schoolData.sessionStartDate) {
                    const sStart = new Date(schoolData.sessionStartDate);
                    if (tJoinDate < sStart) {
                        tEffectiveStart = sStart;
                        isTransportLegacy = true;
                    }
                }

                if (calculationEndDate >= tEffectiveStart) {
                    transportMonthsElapsed = (calculationEndDate.getFullYear() - tEffectiveStart.getFullYear()) * 12 + (calculationEndDate.getMonth() - tEffectiveStart.getMonth());
                    if (!isTransportLegacy) transportMonthsElapsed += 1;
                }

                if (transportMonthsElapsed < 0) transportMonthsElapsed = 0;
                if (transportMonthsElapsed > 12) transportMonthsElapsed = 12;

                // Exempted Months check
                const exemptedMonths = schoolData.transportExemptMonths || [];
                finalTransportBillableMonths = transportMonthsElapsed;
                let tempDate = new Date(tEffectiveStart.getFullYear(), tEffectiveStart.getMonth(), 1);

                for (let i = 0; i < transportMonthsElapsed; i++) {
                    if (exemptedMonths.some(ex => ex.monthIndex === tempDate.getMonth() && ex.year === tempDate.getFullYear())) {
                        finalTransportBillableMonths--;
                    }
                    tempDate.setMonth(tempDate.getMonth() + 1);
                }
            }

            const transportExpected = (transportMonthly * finalTransportBillableMonths);

            // ==========================================
            // 3️⃣ CARRY FORWARD & FINAL TOTALS
            // ==========================================
            let carryForwardDues = 0;
            let carryForwardAdvance = 0;

            if (targetSession === schoolData.activeSession && targetSession !== '2026-2027') {
                const legacyPayments = await Fee.find({
                    student: student._id, schoolId, status: 'Verified',
                    $or: [{ session: '2026-2027' }, { session: { $exists: false } }]
                });
                const totalLegacyPaid = legacyPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

                // Pure saal ka legacy structure check karne ka logic (Same as Finance)
                let prevClassMatch = classMatch;
                let altPrevClassMatch = rawGrade;
                if (numericPart && parseInt(numericPart[0]) > 1) {
                    const prevNum = parseInt(numericPart[0]) - 1;
                    prevClassMatch = `Class ${prevNum}`;
                    altPrevClassMatch = rawGrade.replace(numericPart[0], prevNum);
                }

                const legacyStructure = await FeeStructure.findOne({ schoolId, $or: [{ className: prevClassMatch }, { className: altPrevClassMatch }] });

                if (legacyStructure && legacyStructure.fees) {
                    let legacyMonthly = 0, legacyOneTime = 0;
                    Object.keys(legacyStructure.fees).forEach(k => {
                        if (legacyStructure.fees[k] && !legacyStructure.fees[k].isNone && legacyStructure.fees[k].amount > 0) {
                            if (legacyStructure.fees[k].billingCycle === 'monthly') legacyMonthly += legacyStructure.fees[k].amount;
                            else legacyOneTime += legacyStructure.fees[k].amount;
                        }
                    });

                    const legacyEndDate = schoolData.sessionStartDate ? new Date(schoolData.sessionStartDate) : new Date(new Date().getFullYear(), 3, 1);

                    let legacyMonths = Math.max(1, (legacyEndDate.getFullYear() - joinDate.getFullYear()) * 12 + (legacyEndDate.getMonth() - joinDate.getMonth()) + 1);
                    if (legacyMonths > 12) legacyMonths = 12;
                    if (joinDate > legacyEndDate) legacyMonths = 0;

                    const legacyExpected = (legacyMonthly * legacyMonths) + legacyOneTime;
                    const legacyNet = legacyExpected - totalLegacyPaid;

                    if (legacyNet > 0) carryForwardDues = legacyNet;
                    else if (legacyNet < 0) carryForwardAdvance = Math.abs(legacyNet);
                }
            }

            const verifiedPayments = await Fee.find({
                student: student._id, schoolId, status: 'Verified', ...sessionFilter
            });

            const totalTargetMonthly = (monthlyUnit * academicMonthsElapsed) + transportExpected + carryForwardDues;
            const totalPaidCurrentSession = verifiedPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);
            const totalCombinedPayment = totalPaidCurrentSession + carryForwardAdvance;

            let remainingOneTime = Math.max(0, oneTimeFixed - totalCombinedPayment);
            let surplusAfterOneTime = Math.max(0, totalCombinedPayment - oneTimeFixed);

            let totalAvailableForMonthly = surplusAfterOneTime;
            let remainingMonthly = Math.max(0, totalTargetMonthly - totalAvailableForMonthly);

            // Final Outstanding
            let netOutstanding = remainingMonthly + remainingOneTime;

            // Bus removed recovery logic
            if (isBusRemoved && verifiedPayments.length > 0) {
                const totalTargetWithoutTransport = (monthlyUnit * academicMonthsElapsed) + carryForwardDues;
                let rOneTime = Math.max(0, oneTimeFixed - totalCombinedPayment);
                let surp = Math.max(0, totalCombinedPayment - oneTimeFixed);
                let rMonthly = Math.max(0, totalTargetWithoutTransport - surp);
                netOutstanding = rMonthly + rOneTime;
            }

            if (netOutstanding > 0) {
                defaulterCount++;
                totalNetPendingForDashboard += netOutstanding;
            }
        }

        res.json({
            session: targetSession,
            totalCollected,
            totalCombined,
            totalPending: totalNetPendingForDashboard,
            defaulterCount,
            chartMonthly,
            chartDaily
        });

    } catch (error) {
        console.error("DASHBOARD_CHART_ERROR:", error);
        res.status(500).json({ message: 'Failed to generate chart data' });
    }
});

// --- DAY 273 & 278 FIX: STRICT IMMUTABLE RECEIPT (NO MATH GUESSWORK) ---
router.get('/receipt/:paymentId', protect, async (req, res) => {
    try {
        const School = require('../models/School');
        const payment = await Fee.findById(req.params.paymentId)
            .populate({
                path: 'student',
                select: 'name enrollmentNo grade fatherName phone address'
            })
            .populate('schoolId');

        if (!payment) {
            return res.status(404).json({ message: 'Receipt Identity Not Found! ❌' });
        }

        if (req.user.role === 'student' && payment.student._id.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Neural Access Denied: Unauthorized Identity! 🛡️' });
        }

        const paymentObj = payment.toObject();

        if (paymentObj.schoolId) {
            paymentObj.schoolId.schoolAddress = paymentObj.schoolId.schoolAddress || paymentObj.schoolId.address || "EduFlow Digital Campus";
            paymentObj.schoolId.schoolContact = paymentObj.schoolId.schoolContact || paymentObj.schoolId.phone || "Not Available";
        }

        // 🔥 THE REAL FIX: Sirf Exact Snapshot use hoga. Koi '-1' ka jugaad nahi! 🔥
        if (paymentObj.student) {
            if (paymentObj.recordedGrade) {
                paymentObj.student.grade = paymentObj.recordedGrade;
            }
            if (paymentObj.recordedEnrollmentNo) {
                paymentObj.student.enrollmentNo = paymentObj.recordedEnrollmentNo;
            }
        }

        res.json(paymentObj);
    } catch (error) {
        console.error("Receipt Fetch Error:", error);
        res.status(500).json({ message: 'Error generating receipt data' });
    }
});

// --- DAY 111 & 279: FINALIZE ONLINE PAYMENT (WITH STRICT SESSION TAGGING) ---
router.post('/finalize-online-payment', protect, async (req, res) => {
    try {
        const { amount, method, month, year } = req.body;
        const studentId = req.user._id;
        const schoolId = req.user.schoolId;

        // 🔥 CURRENT SESSION NIKAL RAHE HAIN 🔥
        const School = require('../models/School');
        const schoolData = await School.findById(schoolId).select('activeSession');

        // 1. Create Real Fee Record
        const newFee = await Fee.create({
            schoolId,
            student: studentId,
            amountPaid: amount,
            recordedGrade: req.user.grade,
            recordedEnrollmentNo: req.user.enrollmentNo,

            // 👇🔥 YE RHA TERA SABSE BADA FIX 🔥👇
            session: schoolData.activeSession || '2027-2028',
            // 👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆

            month: month || new Date().toLocaleString('default', { month: 'long' }),
            year: year || new Date().getFullYear(),
            paymentMode: method || 'UPI',
            date: new Date()
        });

        res.status(201).json({
            message: 'Neural Payment Captured Successfully! ⚡',
            feeId: newFee._id
        });
    } catch (error) {
        console.error("Payment Finalize Error:", error);
        res.status(500).json({ message: 'Payment Synchronization Failed' });
    }
});

// --- DAY 111: AUTO-DETECTION STATUS CHECK (Point 9) ---
// Ye route check karega ki pichle 1 minute mein is bache ki koi payment aayi hai?
router.get('/check-payment-status', protect, async (req, res) => {
    try {
        const studentId = req.user._id;
        // Sirf pichle 60 seconds ki history check karenge taaki purani payments redirect na karein
        const oneMinuteAgo = new Date(Date.now() - 60000);

        const recentPayment = await Fee.findOne({
            student: studentId,
            date: { $gte: oneMinuteAgo }
        }).sort({ date: -1 });

        if (recentPayment) {
            return res.json({
                success: true,
                message: "Neural Signal Captured: Payment Detected! ⚡"
            });
        }

        res.json({ success: false });
    } catch (error) {
        console.error("Polling Error:", error);
        res.status(500).json({ success: false });
    }
});

// --- DAY 111: REAL-TIME PAYMENT CHECKER ---
router.get('/verify-online-status', protect, async (req, res) => {
    try {
        const studentId = req.user._id;
        // Sirf pichle 2 minute ki transactions check karenge
        const twoMinutesAgo = new Date(Date.now() - 120000);

        const latestPayment = await Fee.findOne({
            student: studentId,
            date: { $gte: twoMinutesAgo }
        }).sort({ date: -1 });

        if (latestPayment) {
            return res.json({
                success: true,
                message: "Neural Signal: Payment Received! ⚡"
            });
        }
        res.json({ success: false });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

/**
 * @DESC   Save or Update Master Fee Structure for a specific class
 * @ROUTE  POST /api/fees/structure/update
 * @ACCESS Private (Finance Only)
 */
router.post('/structure/update', protect, financeOnly, async (req, res) => {
    try {
        const { className, fees } = req.body;
        const schoolId = req.user.schoolId;

        if (!className) {
            return res.status(400).json({ message: 'Class Selection Required!' });
        }

        // findOneAndUpdate ka use karke hum Check + Create/Update ek saath kar rahe hain
        const structure = await FeeStructure.findOneAndUpdate(
            { schoolId, className },
            {
                fees,
                updatedBy: req.user._id
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        res.json({
            message: `Neural Link Established: ${className} Configuration Locked! ⚡`,
            structure
        });
    } catch (error) {
        console.error("STRUCTURE_UPDATE_ERROR:", error);
        res.status(500).json({ message: 'Internal Server Error: Could not sync structure' });
    }
});

/**
 * @DESC   Fetch Fee Structure for a specific class to populate the form
 * @ROUTE  GET /api/fees/structure/:className
 * @ACCESS Private (Finance Only)
 */
router.get('/structure/:className', protect, financeOnly, async (req, res) => {
    try {
        const { className } = req.params;
        const schoolId = req.user.schoolId;

        const structure = await FeeStructure.findOne({ schoolId, className });

        if (!structure) {
            // Agar data nahi hai, toh frontend ko signal bhejo taaki wo khali form dikhaye
            return res.json({ notFound: true, message: "No blueprint found for this sector." });
        }

        res.json(structure);
    } catch (error) {
        console.error("STRUCTURE_FETCH_ERROR:", error);
        res.status(500).json({ message: 'Error fetching class blueprint' });
    }
});

// feesRoutes.js mein ye naya route add karo
router.get('/structure/list/all', protect, financeOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        // Sirf className aur updatedAt uthayenge list ke liye
        const list = await FeeStructure.find({ schoolId }).select('className updatedAt').sort({ className: 1 });
        res.json(list);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching list' });
    }
});

// --- DAY 116, 276 & 279: FETCH CLASSES (SMART HYBRID LOOKUP) ---
router.get('/tracker/classes', protect, financeOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const School = require('../models/School');
        const school = await School.findById(schoolId).select('activeSession');

        const targetSession = req.query.session || school?.activeSession || '2026-2027';
        const isPastSession = targetSession !== school?.activeSession;

        let classList = [];

        if (!isPastSession) {
            // 🔥 CURRENT SESSION: Get real-time active classes from Users 🔥
            const User = require('../models/User');
            classList = await User.distinct('grade', { schoolId, role: 'student' });
        } else {
            // 🔥 PAST SESSION: Get classes from the Fee Ledger 🔥
            const sessionFilter = targetSession === '2026-2027'
                ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
                : { session: targetSession };

            const distinctClasses = await Fee.aggregate([
                { $match: { schoolId: req.user.schoolId, ...sessionFilter } },
                {
                    $lookup: {
                        from: 'users', localField: 'student', foreignField: '_id', as: 'studentInfo'
                    }
                },
                { $unwind: { path: '$studentInfo', preserveNullAndEmptyArrays: true } },
                {
                    $group: {
                        _id: null,
                        classes: { $addToSet: { $ifNull: ['$recordedGrade', '$studentInfo.grade'] } }
                    }
                }
            ]);
            classList = distinctClasses.length > 0 ? distinctClasses[0].classes.filter(c => c != null) : [];
        }

        res.json(classList.sort());
    } catch (error) {
        res.status(500).json({ message: 'Error fetching classes' });
    }
});

// --- DAY 116, 276 & 279: FETCH STUDENTS BY CLASS (SMART HYBRID LOOKUP) ---
router.get('/tracker/students/:grade', protect, financeOnly, async (req, res) => {
    try {
        const { grade } = req.params;
        const schoolId = req.user.schoolId;
        const School = require('../models/School');
        const User = require('../models/User');
        const school = await School.findById(schoolId).select('activeSession');

        const targetSession = req.query.session || school?.activeSession || '2026-2027';
        const isPastSession = targetSession !== school?.activeSession;

        let mappedStudents = [];

        if (!isPastSession) {
            // 🔥 CURRENT SESSION: Fetch all students currently sitting in this class 🔥
            const students = await User.find({
                grade, schoolId, role: 'student', status: { $nin: ['Left', 'Alumni'] }
            }).select('name enrollmentNo grade admissionNo phone role status');
            mappedStudents = students.map(s => s.toObject());
        } else {
            // 🔥 PAST SESSION: Fetch students who paid fees in this class from Ledger 🔥
            const sessionFilter = targetSession === '2026-2027'
                ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
                : { session: targetSession };

            const studentIdsWithPayments = await Fee.aggregate([
                { $match: { schoolId, ...sessionFilter } },
                {
                    $lookup: {
                        from: 'users', localField: 'student', foreignField: '_id', as: 'studentInfo'
                    }
                },
                { $unwind: { path: '$studentInfo', preserveNullAndEmptyArrays: true } },
                {
                    $match: {
                        $expr: { $eq: [{ $ifNull: ['$recordedGrade', '$studentInfo.grade'] }, grade] }
                    }
                },
                { $group: { _id: '$student' } }
            ]);

            const distinctStudentIds = studentIdsWithPayments.map(item => item._id);

            const students = await User.find({
                _id: { $in: distinctStudentIds },
                schoolId
            }).select('name enrollmentNo grade admissionNo phone role status');

            mappedStudents = students.map(s => {
                const doc = s.toObject();
                doc.grade = grade; // Override memory grade to matched past grade
                return doc;
            });
        }

        res.json(mappedStudents);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching students' });
    }
});

// --- DAY 268: FINANCE STUDENT LEDGER (WITH TIME-FREEZE & SESSION TRAVEL) ---
router.get('/audit/:studentId', protect, financeOnly, async (req, res) => {
    try {
        const studentId = req.params.studentId;
        const schoolId = req.user.schoolId;
        const requestedSession = req.query.session; // Frontend se aayega

        const today = new Date();
        const currentYear = today.getFullYear();

        const User = require('../models/User');
        const School = require('../models/School');

        const student = await User.findOne({ _id: studentId, schoolId }).populate('schoolId');
        if (!student) {
            return res.status(404).json({ message: 'Identity missing' });
        }

        const schoolData = await School.findById(schoolId);

        // 1. Session Filter Logic
        const targetSession = requestedSession || schoolData.activeSession;
        const isPastSession = targetSession !== schoolData.activeSession;

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const rawGrade = student.grade || "";
        const numericPart = rawGrade.match(/\d+/);
        const classMatch = numericPart ? `Class ${numericPart[0]}` : rawGrade;

        const structure = await FeeStructure.findOne({
            schoolId,
            className: classMatch
        });

        const verifiedPayments = await Fee.find({
            student: studentId,
            schoolId,
            status: 'Verified',
            feeType: { $ne: 'Transport' }, // 🔥 THE FIX: Isolate Academic
            ...sessionFilter
        }).sort({ date: -1 });

        let monthlyUnit = 0;
        let oneTimeFixed = 0;
        const structureDetails = { monthly: [], oneTime: [] };

        if (structure && structure.fees) {
            Object.keys(structure.fees).forEach(key => {
                const item = structure.fees[key];
                if (item && !item.isNone && item.amount > 0) {
                    const amount = Number(item.amount) || 0;
                    const label = key.replace(/([A-Z])/g, ' $1').trim().toUpperCase();

                    if (item.billingCycle === 'monthly') {
                        monthlyUnit += amount;
                        structureDetails.monthly.push({ label, amount });
                    } else {
                        oneTimeFixed += amount;
                        structureDetails.oneTime.push({ label, amount });
                    }
                }
            });
        }

        // 🔥 APPLY STUDENT CONCESSION / SCHOLARSHIP (ACADEMIC LEDGER) 🔥
        const baseMonthlyUnit = monthlyUnit;
        const baseOneTimeFixed = oneTimeFixed;
        const stuConcession = await getStudentConcession(schoolId, studentId, targetSession);
        monthlyUnit = applyConcession(baseMonthlyUnit, stuConcession?.monthlyAcademic).final;
        oneTimeFixed = applyConcession(baseOneTimeFixed, stuConcession?.oneTimeAcademic).final;
        const concessionInfo = formatConcessionSummary(stuConcession, baseMonthlyUnit, baseOneTimeFixed, 0);

        // --- ⏳ TIME-FREEZE CALCULATION LOGIC ⏳ ---
        const joinDate = new Date(student.createdAt);
        let calculationEndDate = new Date(); // Normal

        if (isPastSession && schoolData.sessionStartDate) {
            calculationEndDate = new Date(schoolData.sessionStartDate); // Time Freeze!
        }

        const currentMonthName = calculationEndDate.toLocaleString('default', { month: 'long' });

        // 🔥 FIX 1: "Double Billing" roko (Arjun ka zero month gino agar wo pichle saal se hai) 🔥
        let effectiveStartDate = joinDate;
        let isLegacyStudent = false;

        if (!isPastSession && schoolData.sessionStartDate) {
            const sStart = new Date(schoolData.sessionStartDate);
            if (joinDate < sStart) {
                effectiveStartDate = sStart;
                isLegacyStudent = true; // Bacha pichle saal se aaya hai!
            }
        }

        let monthsElapsed = 0;
        if (calculationEndDate >= effectiveStartDate) {
            monthsElapsed = (calculationEndDate.getFullYear() - effectiveStartDate.getFullYear()) * 12 + (calculationEndDate.getMonth() - effectiveStartDate.getMonth());

            // Naye bache ko join karte hi pehle mahine ki fee lagegi
            // Lekin purane bache ki overlap month fee pichle session mein lag chuki hai
            if (!isLegacyStudent) {
                monthsElapsed += 1;
            }
        }
        if (monthsElapsed < 0) monthsElapsed = 0;
        if (monthsElapsed > 12) monthsElapsed = 12; // Cap at 12 months per session

        // 🔥 THE MASTERPLAN: CARRY FORWARD LOGIC FOR ADMIN 🔥
        let carryForwardDues = 0;
        let carryForwardAdvance = 0;

        if (!isPastSession && schoolData.activeSession !== '2026-2027') {
            const legacyPayments = await Fee.find({
                student: studentId, schoolId, status: 'Verified',
                feeType: { $ne: 'Transport' }, // 🔥 THE FIX: Isolate Academic
                $or: [{ session: '2026-2027' }, { session: { $exists: false } }]
            });
            const totalLegacyPaid = legacyPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

            let prevClassMatch = classMatch;
            let altPrevClassMatch = rawGrade;
            const numMatch = rawGrade.match(/\d+/);
            if (numMatch && parseInt(numMatch[0]) > 1) {
                const prevNum = parseInt(numMatch[0]) - 1;
                prevClassMatch = `Class ${prevNum}`;
                altPrevClassMatch = rawGrade.replace(numMatch[0], prevNum);
            }

            const legacyStructure = await FeeStructure.findOne({
                schoolId,
                $or: [{ className: prevClassMatch }, { className: altPrevClassMatch }]
            });

            if (legacyStructure && legacyStructure.fees) {
                let legacyMonthly = 0, legacyOneTime = 0;
                Object.keys(legacyStructure.fees).forEach(k => {
                    if (legacyStructure.fees[k] && !legacyStructure.fees[k].isNone && legacyStructure.fees[k].amount > 0) {
                        if (legacyStructure.fees[k].billingCycle === 'monthly') legacyMonthly += legacyStructure.fees[k].amount;
                        else legacyOneTime += legacyStructure.fees[k].amount;
                    }
                });

                const today = new Date();
                const legacyEndDate = schoolData.sessionStartDate ? new Date(schoolData.sessionStartDate) : new Date(today.getFullYear(), 3, 1);

                let legacyMonths = Math.max(1, (legacyEndDate.getFullYear() - joinDate.getFullYear()) * 12 + (legacyEndDate.getMonth() - joinDate.getMonth()) + 1);
                if (legacyMonths > 12) legacyMonths = 12;
                if (joinDate > legacyEndDate) legacyMonths = 0;

                const legacyExpected = (legacyMonthly * legacyMonths) + legacyOneTime;
                const legacyNet = legacyExpected - totalLegacyPaid;

                if (legacyNet > 0) {
                    carryForwardDues = legacyNet;
                    // 🔥 FIX: 'unshift' wali line hata di taaki UI list mein fake item add na ho 🔥
                } else if (legacyNet < 0) {
                    carryForwardAdvance = Math.abs(legacyNet);
                }
            }
        }

        // 🔥 CALCULATE NEW SESSION OUTSTANDING 🔥

        // 1. Purana Dues monthly bill mein add hoga
        const totalTargetMonthly = (monthlyUnit * monthsElapsed) + carryForwardDues;
        const totalPaidCurrentSession = verifiedPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

        // 2. Purana Advance One-Time bill ko discount karega
        const totalCombinedPayment = totalPaidCurrentSession + carryForwardAdvance;

        // 🔥 FETCH STUDENT EXTRA CHARGES / FINES (LEDGER) 🔥
        const extraChargesData = await getStudentExtraCharges(schoolId, studentId, targetSession);
        const extraChargesTotal = extraChargesData.totalExtra;

        let remainingOneTime = Math.max(0, oneTimeFixed - totalCombinedPayment);
        let surplusAfterOneTime = Math.max(0, totalCombinedPayment - oneTimeFixed);

        let remainingMonthly = Math.max(0, totalTargetMonthly - surplusAfterOneTime);
        let surplusAfterMonthly = Math.max(0, surplusAfterOneTime - totalTargetMonthly);

        let remainingExtra = Math.max(0, extraChargesTotal - surplusAfterMonthly);
        let finalAdvance = Math.max(0, surplusAfterMonthly - extraChargesTotal);

        const groupedHistory = verifiedPayments.reduce((acc, pay) => {
            const key = `${pay.month} ${pay.year}`;
            if (!acc[key]) acc[key] = [];
            const rawRemarks = pay.remarks || "";
            let displayCategory = pay.feeCategory || "GENERAL FEE";
            if (rawRemarks.toUpperCase().includes("PURPOSE:")) {
                displayCategory = rawRemarks.split(":")[1].trim();
            }
            acc[key].push({
                id: pay._id, amount: pay.amountPaid, category: displayCategory.toUpperCase(), date: pay.date, mode: pay.paymentMode
            });
            return acc;
        }, {});

        res.json({
            student,
            schoolName: student.schoolId?.schoolName || "N/A",
            schoolPhone: schoolData?.paymentSettings?.upiId || "N/A",
            adminName: schoolData?.adminDetails?.fullName || "N/A",
            adminEmail: schoolData?.adminDetails?.email || "N/A",

            currentMonth: currentMonthName,
            totalPaidThisMonth: verifiedPayments.filter(p => p.month === currentMonthName && p.year === calculationEndDate.getFullYear()).reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0),
            lastActivity: verifiedPayments.length > 0 ? verifiedPayments[0].date : null,
            grandTotal: remainingMonthly + remainingOneTime + remainingExtra,
            monthlyOutstanding: remainingMonthly,
            oneTimeOutstanding: remainingOneTime,
            extraChargesOutstanding: remainingExtra,
            extraChargesTotal,
            extraChargesList: extraChargesData.items,
            advanceBalance: finalAdvance,
            totalFeesStructure: monthlyUnit,
            structureDetails,
            concessionInfo,
            history: groupedHistory,
            targetSession, // Frontend ke liye
            isActiveSession: !isPastSession, // 🔥 YEH LINE ADD KAR DE 🔥
            status: (remainingMonthly + remainingOneTime + remainingExtra) <= 0 ? 'COMPLETED' : 'PENDING'
        });

    } catch (error) {
        console.error("AUDIT_ERROR:", error);
        res.status(500).json({ message: 'Neural Ledger Reset Failed' });
    }
});

// ==========================================================
// 🔥 TRANSPORT LEDGER FOR FINANCE/ADMIN (READ-ONLY) 🔥
// ==========================================================
router.get('/audit-transport/:studentId', protect, financeOnly, async (req, res) => {
    try {
        const studentId = req.params.studentId;
        const schoolId = req.user.schoolId;
        const requestedSession = req.query.session;

        const User = require('../models/User');
        const School = require('../models/School');
        const Fee = require('../models/Fee');

        const student = await User.findOne({ _id: studentId, schoolId }).populate('transportRoute');
        if (!student) return res.status(404).json({ message: 'Identity missing' });

        const schoolData = await School.findById(schoolId);
        const targetSession = requestedSession || schoolData.activeSession;
        const isPastSession = targetSession !== schoolData.activeSession;

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const verifiedPayments = await Fee.find({
            student: studentId,
            schoolId: schoolId,
            status: 'Verified',
            feeType: 'Transport',
            ...sessionFilter
        }).sort({ date: -1 });

        const isBusRemoved = !student.transportRoute;
        const baseTransportMonthly = student.transportStop?.price ? Number(student.transportStop.price) : 0;
        const stuConcession = await getStudentConcession(schoolId, studentId, targetSession);
        const transportConcessionCalc = applyConcession(baseTransportMonthly, stuConcession?.transport);
        const transportMonthly = transportConcessionCalc.final;
        const transportConcessionInfo = transportConcessionCalc.isApplied ? {
            category: stuConcession.category,
            remarks: stuConcession.remarks || '',
            ...transportConcessionCalc
        } : null;

        let tJoinDate;
        if (student.transportStartDate) {
            tJoinDate = new Date(student.transportStartDate);
        } else {
            const admissionDate = new Date(student.createdAt);
            const sessionStart = schoolData.sessionStartDate ? new Date(schoolData.sessionStartDate) : new Date(new Date().getFullYear(), 3, 1);
            tJoinDate = admissionDate > sessionStart ? admissionDate : sessionStart;
        }

        let tEffectiveStartDate = new Date(tJoinDate);

        if (tJoinDate.getDate() > 15) {
            tEffectiveStartDate.setMonth(tEffectiveStartDate.getMonth() + 1);
            tEffectiveStartDate.setDate(1);
        }

        let isTransportLegacy = false;
        if (schoolData.sessionStartDate) {
            const sStart = new Date(schoolData.sessionStartDate);
            if (tJoinDate < sStart) {
                tEffectiveStartDate = sStart;
                isTransportLegacy = true;
            }
        }

        let calculationEndDate = new Date();
        if (isPastSession && schoolData.sessionStartDate) {
            calculationEndDate = new Date(schoolData.sessionStartDate);
        }

        let transportMonthsElapsed = 0;
        if (calculationEndDate >= tEffectiveStartDate && !isBusRemoved) {
            transportMonthsElapsed = (calculationEndDate.getFullYear() - tEffectiveStartDate.getFullYear()) * 12 + (calculationEndDate.getMonth() - tEffectiveStartDate.getMonth());
            if (!isTransportLegacy) transportMonthsElapsed += 1;
        }

        if (transportMonthsElapsed < 0) transportMonthsElapsed = 0;
        if (transportMonthsElapsed > 12) transportMonthsElapsed = 12;

        const exemptedMonths = schoolData.transportExemptMonths || [];
        let finalBillableMonths = transportMonthsElapsed;

        let tempDate = new Date(tEffectiveStartDate.getFullYear(), tEffectiveStartDate.getMonth(), 1);
        for (let i = 0; i < transportMonthsElapsed; i++) {
            const isExempted = exemptedMonths.some(ex => ex.monthIndex === tempDate.getMonth() && ex.year === tempDate.getFullYear());
            if (isExempted) {
                finalBillableMonths--;
            }
            tempDate.setMonth(tempDate.getMonth() + 1);
        }

        const currentSessionTarget = transportMonthly * finalBillableMonths;
        const totalPaidCurrentSession = verifiedPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

        // 🔥 SESSION UPGRADE CARRY FORWARD 🔥
        let carryForwardDues = 0;
        let carryForwardAdvance = 0;

        if (isTransportLegacy && !isPastSession && schoolData.activeSession !== '2026-2027') {
            const legacyPayments = await Fee.find({
                student: studentId, schoolId, status: 'Verified', feeType: 'Transport',
                $or: [{ session: '2026-2027' }, { session: { $exists: false } }]
            });
            const totalLegacyPaid = legacyPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);
            const legacyEndDate = schoolData.sessionStartDate ? new Date(schoolData.sessionStartDate) : new Date(new Date().getFullYear(), 3, 1);

            let legacyMonths = Math.max(1, (legacyEndDate.getFullYear() - tJoinDate.getFullYear()) * 12 + (legacyEndDate.getMonth() - tJoinDate.getMonth()) + 1);
            if (legacyMonths > 12) legacyMonths = 12;
            if (tJoinDate > legacyEndDate) legacyMonths = 0;

            const legacyExpected = (student.transportStop?.price || 0) * legacyMonths;
            const legacyNet = legacyExpected - totalLegacyPaid;

            if (legacyNet > 0) carryForwardDues = legacyNet;
            else if (legacyNet < 0) carryForwardAdvance = Math.abs(legacyNet);
        }

        const totalTargetMonthly = currentSessionTarget + carryForwardDues;
        const totalCombinedPayment = totalPaidCurrentSession + carryForwardAdvance;

        let remainingMonthly = Math.max(0, totalTargetMonthly - totalCombinedPayment);
        let finalAdvance = Math.max(0, totalCombinedPayment - totalTargetMonthly);

        if (isBusRemoved && verifiedPayments.length > 0) {
            remainingMonthly = Math.max(0, carryForwardDues - totalPaidCurrentSession);
        }

        const groupedHistory = verifiedPayments.reduce((acc, pay) => {
            const key = `${pay.month} ${pay.year}`;
            if (!acc[key]) acc[key] = [];
            acc[key].push({
                id: pay._id, amount: pay.amountPaid, category: pay.feeCategory || "TRANSPORT FEE", date: pay.date, mode: pay.paymentMode
            });
            return acc;
        }, {});

        res.json({
            student,
            routeName: isBusRemoved ? 'Bus Removed (Past Dues)' : (student.transportRoute?.routeName || 'Not Assigned'),
            stopName: isBusRemoved ? 'N/A' : (student.transportStop?.stopName || 'Not Assigned'),
            monthlyRate: transportMonthly,
            baseMonthlyRate: baseTransportMonthly,
            concessionInfo: transportConcessionInfo,
            grandTotal: remainingMonthly,
            advanceBalance: finalAdvance,
            paymentHistory: groupedHistory,
            targetSession,
            isActiveSession: !isPastSession
        });

    } catch (error) {
        console.error("AUDIT_TRANSPORT_ERROR:", error);
        res.status(500).json({ message: 'Transport Ledger Reset Failed' });
    }
});

// 1. Get all classes
router.get('/setup/classes', protect, financeOnly, async (req, res) => {
    try {
        const User = require('../models/User');
        const classes = await User.distinct('grade', { schoolId: req.user.schoolId, role: 'student' });
        res.json(classes.sort());
    } catch (error) { res.status(500).json({ message: 'Error' }); }
});

// 2. Get students by class
router.get('/setup/students/:grade', protect, financeOnly, async (req, res) => {
    try {
        const User = require('../models/User');
        const students = await User.find({
            grade: req.params.grade,
            schoolId: req.user.schoolId,
            role: 'student'
        }).select('name enrollmentNo');
        res.json(students);
    } catch (error) { res.status(500).json({ message: 'Error' }); }
});

// --- DAY 120: GET ACTIVE FEE FIELDS (CLEAN LOGIC) ---
router.get('/setup/fields/:grade', protect, financeOnly, async (req, res) => {
    try {
        const rawGrade = req.params.grade;
        const numericPart = rawGrade.match(/\d+/);
        const classMatch = numericPart ? `Class ${numericPart[0]}` : rawGrade;

        const structure = await FeeStructure.findOne({
            schoolId: req.user.schoolId,
            className: classMatch
        });

        if (!structure) return res.json([]);

        // Filter: Sirf wahi components bhej rahe hain jo 'None' nahi hain aur jinki amount set hai
        const activeFields = Object.keys(structure.fees)
            .filter(key =>
                structure.fees[key] &&
                structure.fees[key].isNone === false &&
                structure.fees[key].amount > 0
            )
            .map(key => ({
                key,
                label: key.replace(/([A-Z])/g, ' $1').trim().toUpperCase(),
                amount: structure.fees[key].amount
            }));

        res.json(activeFields);
    } catch (error) {
        console.error("FIELDS_FETCH_ERROR:", error);
        res.status(500).json({ message: 'Fields Sync Error' });
    }
});

// ==========================================================
// 🔥 TRANSPORT MONTH TOGGLE ENGINE (24-HOUR LOCK SYSTEM) 🔥
// ==========================================================

// 1. GET all exemptions
router.get('/settings/transport-exempt', protect, async (req, res) => {
    try {
        const School = require('../models/School');
        const school = await School.findById(req.user.schoolId).select('transportExemptMonths');
        res.json(school.transportExemptMonths || []);
    } catch (error) { res.status(500).json({ message: 'Failed to fetch exemptions' }); }
});

// 2. ADD Exemption (Off karna)
router.post('/settings/transport-exempt', protect, async (req, res) => {
    try {
        const { monthIndex, year } = req.body;
        const School = require('../models/School');

        // Pehle check karo ki ye month already off toh nahi hai
        const school = await School.findById(req.user.schoolId);
        const exists = school.transportExemptMonths.some(e => e.monthIndex === monthIndex && e.year === year);
        if (exists) return res.status(400).json({ message: 'Month is already exempted!' });

        school.transportExemptMonths.push({ monthIndex, year, createdAt: new Date() });
        await school.save();

        res.json({ message: `Transport Fees turned OFF for selected month! 🛑` });
    } catch (error) { res.status(500).json({ message: 'Failed to update system' }); }
});

// 3. DELETE Exemption (Wapas On karna - Only within 24 Hours)
router.delete('/settings/transport-exempt/:id', protect, async (req, res) => {
    try {
        const School = require('../models/School');
        const school = await School.findById(req.user.schoolId);

        const exemption = school.transportExemptMonths.id(req.params.id);
        if (!exemption) return res.status(404).json({ message: 'Record not found' });

        // 🔥 24-Hour Strict Check 🔥
        const hoursPassed = (new Date() - new Date(exemption.createdAt)) / (1000 * 60 * 60);
        if (hoursPassed > 24) {
            return res.status(403).json({ message: 'Cannot undo! 24-hour limit has passed. 🔒' });
        }

        school.transportExemptMonths.pull(req.params.id);
        await school.save();

        res.json({ message: 'Exemption removed! Fees will be charged normally. ✅' });
    } catch (error) { res.status(500).json({ message: 'Failed to undo exemption' }); }
});

// ==========================================================
// 🔥 TRANSPORT FEES SUMMARY (CLEAN & SESSION UPGRADE READY) 🔥
// ==========================================================
router.get('/transport-summary', protect, async (req, res) => {
    try {
        const studentId = req.user._id;
        const schoolId = req.user.schoolId;
        const requestedSession = req.query.session;

        const User = require('../models/User');
        const School = require('../models/School');
        const Fee = require('../models/Fee');
        const student = await User.findById(studentId).populate('schoolId').populate('transportRoute');

        if (!student) return res.status(404).json({ message: 'Identity missing' });

        const schoolData = await School.findById(schoolId);
        const adminUser = await User.findOne({ schoolId, role: 'admin' }).select('name email');
        const targetSession = requestedSession || schoolData.activeSession;
        const isPastSession = targetSession !== schoolData.activeSession;

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const verifiedPayments = await Fee.find({
            student: studentId,
            schoolId: schoolId,
            status: 'Verified',
            feeType: 'Transport',
            ...sessionFilter
        }).sort({ date: -1 });

        // Agar bacche ki bus hat chuki hai, par uski payment history hai, toh purana udhaar bacha ke rakho
        const isBusRemoved = !student.transportRoute;
        const baseTransportMonthly = student.transportStop?.price ? Number(student.transportStop.price) : 0;
        const stuConcession = await getStudentConcession(schoolId, studentId, targetSession);
        const transportConcessionCalc = applyConcession(baseTransportMonthly, stuConcession?.transport);
        const transportMonthly = transportConcessionCalc.final;
        const transportConcessionInfo = transportConcessionCalc.isApplied ? {
            category: stuConcession.category,
            remarks: stuConcession.remarks || '',
            ...transportConcessionCalc
        } : null;

        let tJoinDate;
        if (student.transportStartDate) {
            tJoinDate = new Date(student.transportStartDate);
        } else {
            const admissionDate = new Date(student.createdAt);
            const sessionStart = schoolData.sessionStartDate ? new Date(schoolData.sessionStartDate) : new Date(new Date().getFullYear(), 3, 1);
            tJoinDate = admissionDate > sessionStart ? admissionDate : sessionStart;
        }

        let tEffectiveStartDate = new Date(tJoinDate);

        if (tJoinDate.getDate() > 15) {
            tEffectiveStartDate.setMonth(tEffectiveStartDate.getMonth() + 1);
            tEffectiveStartDate.setDate(1);
        }

        let isTransportLegacy = false;
        if (schoolData.sessionStartDate) {
            const sStart = new Date(schoolData.sessionStartDate);
            if (tJoinDate < sStart) {
                tEffectiveStartDate = sStart;
                isTransportLegacy = true;
            }
        }

        let calculationEndDate = new Date();
        if (isPastSession && schoolData.sessionStartDate) {
            calculationEndDate = new Date(schoolData.sessionStartDate);
        }

        // 🔥 EXACT MATH LOGIC (NO WHILE LOOP) 🔥
        let transportMonthsElapsed = 0;
        if (calculationEndDate >= tEffectiveStartDate && !isBusRemoved) {
            transportMonthsElapsed = (calculationEndDate.getFullYear() - tEffectiveStartDate.getFullYear()) * 12 + (calculationEndDate.getMonth() - tEffectiveStartDate.getMonth());
            if (!isTransportLegacy) transportMonthsElapsed += 1;
        }

        if (transportMonthsElapsed < 0) transportMonthsElapsed = 0;
        if (transportMonthsElapsed > 12) transportMonthsElapsed = 12;

        const exemptedMonths = schoolData.transportExemptMonths || [];
        let finalBillableMonths = transportMonthsElapsed;

        let tempDate = new Date(tEffectiveStartDate.getFullYear(), tEffectiveStartDate.getMonth(), 1);
        for (let i = 0; i < transportMonthsElapsed; i++) {
            const isExempted = exemptedMonths.some(ex => ex.monthIndex === tempDate.getMonth() && ex.year === tempDate.getFullYear());
            if (isExempted) {
                finalBillableMonths--;
            }
            tempDate.setMonth(tempDate.getMonth() + 1);
        }

        const currentSessionTarget = transportMonthly * finalBillableMonths;
        const totalPaidCurrentSession = verifiedPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

        // 🔥 SESSION UPGRADE CARRY FORWARD 🔥
        let carryForwardDues = 0;
        let carryForwardAdvance = 0;

        if (isTransportLegacy && !isPastSession && schoolData.activeSession !== '2026-2027') {
            const legacyPayments = await Fee.find({
                student: studentId, schoolId, status: 'Verified', feeType: 'Transport',
                $or: [{ session: '2026-2027' }, { session: { $exists: false } }]
            });
            const totalLegacyPaid = legacyPayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

            const legacyEndDate = schoolData.sessionStartDate ? new Date(schoolData.sessionStartDate) : new Date(new Date().getFullYear(), 3, 1);

            let legacyMonths = Math.max(1, (legacyEndDate.getFullYear() - tJoinDate.getFullYear()) * 12 + (legacyEndDate.getMonth() - tJoinDate.getMonth()) + 1);
            if (legacyMonths > 12) legacyMonths = 12;
            if (tJoinDate > legacyEndDate) legacyMonths = 0;

            // Agar legacy ke time pe bus thi tabhi charge karo
            const legacyExpected = (student.transportStop?.price || 0) * legacyMonths;
            const legacyNet = legacyExpected - totalLegacyPaid;

            if (legacyNet > 0) carryForwardDues = legacyNet;
            else if (legacyNet < 0) carryForwardAdvance = Math.abs(legacyNet);
        }

        const totalTargetMonthly = currentSessionTarget + carryForwardDues;
        const totalCombinedPayment = totalPaidCurrentSession + carryForwardAdvance;

        let remainingMonthly = Math.max(0, totalTargetMonthly - totalCombinedPayment);
        let finalAdvance = Math.max(0, totalCombinedPayment - totalTargetMonthly);

        // 🔥 REMOVED BUS RECOVERY LOGIC 🔥
        // Agar bus remove kardi hai, toh current target 0 ho gaya hoga. Lekin agar backend me purani payment hai, 
        // toh hum dikhayenge ki unhone kitna pay kiya tha (taaki history flush na ho).
        if (isBusRemoved && verifiedPayments.length > 0) {
            remainingMonthly = Math.max(0, carryForwardDues - totalPaidCurrentSession); // Agar koi purana udhaar bacha hai toh hi dikhao
        }

        // 🔥 MONTH-BY-MONTH TRANSPORT BREAKDOWN (PAID / PARTIAL / PENDING / EXEMPTED) 🔥
        const carryForwardPaid = Math.min(carryForwardDues, totalCombinedPayment);
        const carryForwardPending = isBusRemoved
            ? remainingMonthly
            : Math.max(0, carryForwardDues - carryForwardPaid);
        let poolForMonths = Math.max(0, totalCombinedPayment - carryForwardDues);

        const monthlyBreakdown = [];
        let mCursor = new Date(tEffectiveStartDate.getFullYear(), tEffectiveStartDate.getMonth(), 1);
        for (let i = 0; i < transportMonthsElapsed; i++) {
            const fullMonthName = mCursor.toLocaleString('en-US', { month: 'long' });
            const shortMonthName = mCursor.toLocaleString('en-US', { month: 'short' });
            const yr = mCursor.getFullYear();
            const isExempted = exemptedMonths.some(
                ex => ex.monthIndex === mCursor.getMonth() && ex.year === yr
            );

            if (isExempted) {
                monthlyBreakdown.push({
                    label: `${shortMonthName} ${yr}`,
                    fullMonth: `${fullMonthName} ${yr}`,
                    month: fullMonthName,
                    year: yr,
                    expected: 0,
                    paid: 0,
                    pending: 0,
                    status: 'EXEMPTED'
                });
            } else {
                const paidForMonth = Math.min(transportMonthly, poolForMonths);
                poolForMonths = Math.max(0, poolForMonths - paidForMonth);
                const pendingForMonth = Math.max(0, transportMonthly - paidForMonth);

                let mStatus = 'UNPAID';
                if (transportMonthly === 0 || pendingForMonth === 0) mStatus = 'PAID';
                else if (paidForMonth > 0) mStatus = 'PARTIAL';

                monthlyBreakdown.push({
                    label: `${shortMonthName} ${yr}`,
                    fullMonth: `${fullMonthName} ${yr}`,
                    month: fullMonthName,
                    year: yr,
                    expected: transportMonthly,
                    paid: paidForMonth,
                    pending: pendingForMonth,
                    status: mStatus
                });
            }
            mCursor.setMonth(mCursor.getMonth() + 1);
        }

        const pendingPayment = await Fee.findOne({ student: studentId, status: 'Pending', gateway: { $ne: 'Eazypay' }, feeType: 'Transport', ...sessionFilter }).sort({ createdAt: -1 });

        const groupedHistory = verifiedPayments.reduce((acc, pay) => {
            const key = `${pay.month} ${pay.year}`;
            if (!acc[key]) acc[key] = [];
            acc[key].push({
                id: pay._id, amount: pay.amountPaid, category: pay.feeCategory || "TRANSPORT FEE", date: pay.date, mode: pay.paymentMode
            });
            return acc;
        }, {});

        res.json({
            studentName: student.name, enrollmentNo: student.enrollmentNo,
            fatherName: student.fatherName, mobile: student.phone, grade: student.grade,
            schoolName: student.schoolId?.schoolName || "N/A", schoolPhone: schoolData?.paymentSettings?.upiId || "N/A",
            adminName: adminUser?.name || "N/A", adminEmail: adminUser?.email || "N/A",
            routeName: isBusRemoved ? 'Bus Removed (Past Dues)' : (student.transportRoute?.routeName || 'Not Assigned'),
            stopName: isBusRemoved ? 'N/A' : (student.transportStop?.stopName || 'Not Assigned'),
            monthlyRate: transportMonthly,
            baseMonthlyRate: baseTransportMonthly,
            concessionInfo: transportConcessionInfo,
            currentMonth: calculationEndDate.toLocaleString('default', { month: 'long' }),
            lastActivity: verifiedPayments.length > 0 ? verifiedPayments[0].date : null,
            grandTotal: remainingMonthly,
            carryForwardDues,
            carryForwardPending,
            totalBilledSession: totalTargetMonthly,
            totalPaidSession: totalPaidCurrentSession,
            monthlyBreakdown,
            pendingMonthsCount: monthlyBreakdown.filter(m => m.pending > 0).length,
            paidMonthsCount: monthlyBreakdown.filter(m => m.status === 'PAID').length,
            exemptedMonthsCount: monthlyBreakdown.filter(m => m.status === 'EXEMPTED').length,
            advanceBalance: finalAdvance,
            paymentHistory: groupedHistory,
            targetSession,
            isActiveSession: !isPastSession,
            pendingSignal: pendingPayment ? {
                id: pendingPayment._id, amount: pendingPayment.amountPaid, screenshot: pendingPayment.paymentScreenshot, date: pendingPayment.date, status: pendingPayment.status
            } : null
        });

    } catch (error) {
        console.error("TRANSPORT_SUMMARY_ERROR:", error);
        res.status(500).json({ message: 'Transport Logic Failed' });
    }
});

// =========================================================================
// 🔥 ADMIN EXECUTIVE FINANCIAL OVERVIEW (LIVE + ARCHIVED SESSION TRAVEL) 🔥
// =========================================================================
router.get('/admin/executive-overview', protect, async (req, res) => {
    try {
        if (!['admin', 'superadmin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Access Denied: Admin Clearance Required! 🛑' });
        }

        const { compileExecutiveOverview } = require('../utils/feeExecutiveEngine');
        const requestedSession = req.query.session || null;
        const result = await compileExecutiveOverview(req.user.schoolId, requestedSession);

        res.json(result);
    } catch (error) {
        console.error("ADMIN_EXECUTIVE_FEES_ERROR:", error);
        res.status(500).json({ message: 'Failed to compile executive financial overview' });
    }
});

// =========================================================================
// 🔥 ADMIN TARGETED FEE REMINDER (ONLY DEFAULTERS) (/api/fees/admin/send-reminder) 🔥
// =========================================================================
router.post('/admin/send-reminder', protect, async (req, res) => {
    try {
        if (!['admin', 'superadmin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Access Denied: Admin Only! 🛑' });
        }

        const { message, targetStudentIds } = req.body;
        if (!message || !message.trim()) {
            return res.status(400).json({ message: 'Reminder message cannot be empty!' });
        }

        // Frontend se IDs aayi toh wahi use karo, warna backend khud live defaulters nikal lega
        let defaulterIds = Array.isArray(targetStudentIds) && targetStudentIds.length > 0
            ? targetStudentIds
            : null;

        if (!defaulterIds) {
            const { compileExecutiveOverview } = require('../utils/feeExecutiveEngine');
            const liveData = await compileExecutiveOverview(req.user.schoolId, null);
            defaulterIds = (liveData.defaulters || []).map(d => d._id);
        }

        if (defaulterIds.length === 0) {
            return res.status(400).json({ message: 'No pending fee defaulters found! ✅' });
        }

        const FeeNotice = require('../models/FeeNotice');
        const notice = await FeeNotice.create({
            schoolId: req.user.schoolId,
            title: '🚨 Urgent Fee Reminder (Admin Office)',
            content: message.trim(),
            noticeType: 'fee_alert',
            isTargeted: true,
            targetStudents: defaulterIds
        });

        sendPushToUsers(defaulterIds, {
            title: '🚨 Urgent Fee Reminder',
            body: message.trim().slice(0, 180),
            route: '/student/fees',
            type: 'FEE_REMINDER',
            channelId: 'eduflow_urgent'
        });

        res.status(201).json({
            success: true,
            message: `Fee reminder sent privately to ${defaulterIds.length} defaulters! 📢`,
            targetedCount: defaulterIds.length,
            notice
        });
    } catch (error) {
        console.error("ADMIN_REMINDER_ERROR:", error);
        res.status(500).json({ message: 'Failed to broadcast fee reminder' });
    }
});

// =========================================================================
// 🔥 STUDENT CONCESSION, DISCOUNT & SCHOLARSHIP ENGINE (FINANCE + ADMIN) 🔥
// =========================================================================

// 1. Classes list for Concession Hub (Finance + Admin)
router.get('/concessions/classes', protect, financeOrAdmin, async (req, res) => {
    try {
        const classes = await User.distinct('grade', {
            schoolId: req.user.schoolId,
            role: 'student',
            status: { $nin: ['Left', 'Alumni'] }
        });
        res.json(classes.filter(Boolean));
    } catch (error) {
        res.status(500).json({ message: 'Failed to load classes' });
    }
});

// 2. Students in a class (Finance + Admin)
router.get('/concessions/students/:grade', protect, financeOrAdmin, async (req, res) => {
    try {
        const students = await User.find({
            schoolId: req.user.schoolId,
            role: 'student',
            grade: req.params.grade,
            status: { $nin: ['Left', 'Alumni'] }
        }).select('name enrollmentNo admissionNo grade avatar transportStop transportRoute').sort({ name: 1 });
        res.json(students);
    } catch (error) {
        res.status(500).json({ message: 'Failed to load students' });
    }
});

// 3. Student Base Fees + Current Concession Preview (Before/After live calculator ke liye)
router.get('/concessions/student/:studentId', protect, financeOrAdmin, async (req, res) => {
    try {
        const School = require('../models/School');
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const targetSession = req.query.session || school?.activeSession || '2026-2027';

        const student = await User.findOne({
            _id: req.params.studentId,
            schoolId: req.user.schoolId
        }).select('name enrollmentNo admissionNo grade avatar phone transportStop transportRoute');

        if (!student) return res.status(404).json({ message: 'Student not found!' });

        const rawGrade = student.grade || '';
        const numMatch = rawGrade.match(/\d+/);
        const classMatch = numMatch ? `Class ${numMatch[0]}` : rawGrade;

        const structure = await FeeStructure.findOne({
            schoolId: req.user.schoolId,
            $or: [
                { className: new RegExp(`^${classMatch}$`, 'i') },
                { className: new RegExp(`^${rawGrade}$`, 'i') }
            ]
        });

        let baseMonthly = 0;
        let baseOneTime = 0;
        if (structure && structure.fees) {
            Object.keys(structure.fees).forEach(k => {
                const item = structure.fees[k];
                if (item && !item.isNone && item.amount > 0) {
                    if (item.billingCycle === 'monthly') baseMonthly += Number(item.amount);
                    else baseOneTime += Number(item.amount);
                }
            });
        }

        const baseTransport = (student.transportRoute && student.transportStop?.price)
            ? Number(student.transportStop.price)
            : 0;

        const concession = await getStudentConcession(req.user.schoolId, student._id, targetSession);

        res.json({
            student,
            session: targetSession,
            baseFees: {
                monthlyAcademic: baseMonthly,
                oneTimeAcademic: baseOneTime,
                transport: baseTransport
            },
            concession: concession || null
        });
    } catch (error) {
        console.error('CONCESSION_PREVIEW_ERROR:', error);
        res.status(500).json({ message: 'Failed to load student fee breakdown' });
    }
});

// 4. List ALL Active Concessions + Impact Stats (Finance + Admin)
router.get('/concessions/list', protect, financeOrAdmin, async (req, res) => {
    try {
        const School = require('../models/School');
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const activeSession = school?.activeSession || '2026-2027';
        const targetSession = req.query.session || activeSession;

        const [concessions, allStructures] = await Promise.all([
            FeeConcession.find({
                schoolId: req.user.schoolId,
                session: targetSession,
                isActive: true
            })
                .populate('student', 'name enrollmentNo admissionNo grade avatar phone transportStop transportRoute')
                .sort({ updatedAt: -1 })
                .lean(),
            FeeStructure.find({ schoolId: req.user.schoolId }).lean()
        ]);

        const structureMap = {};
        allStructures.forEach(s => {
            if (s.className) structureMap[s.className.toLowerCase().trim()] = s;
        });

        let totalMonthlyWaived = 0;
        let totalOneTimeWaived = 0;
        let totalTransportWaived = 0;

        const enriched = concessions
            .filter(c => c.student)
            .map(c => {
                const rawGrade = c.student.grade || '';
                const numMatch = rawGrade.match(/\d+/);
                const classMatch = numMatch ? `Class ${numMatch[0]}` : rawGrade;
                const st = structureMap[classMatch.toLowerCase()] || structureMap[rawGrade.toLowerCase()];

                let baseMonthly = 0;
                let baseOneTime = 0;
                if (st && st.fees) {
                    Object.keys(st.fees).forEach(k => {
                        const item = st.fees[k];
                        if (item && !item.isNone && item.amount > 0) {
                            if (item.billingCycle === 'monthly') baseMonthly += Number(item.amount);
                            else baseOneTime += Number(item.amount);
                        }
                    });
                }

                const baseTransport = (c.student.transportRoute && c.student.transportStop?.price)
                    ? Number(c.student.transportStop.price)
                    : 0;

                const monthlyCalc = applyConcession(baseMonthly, c.monthlyAcademic);
                const oneTimeCalc = applyConcession(baseOneTime, c.oneTimeAcademic);
                const transportCalc = applyConcession(baseTransport, c.transport);

                totalMonthlyWaived += monthlyCalc.discount;
                totalOneTimeWaived += oneTimeCalc.discount;
                totalTransportWaived += transportCalc.discount;

                return {
                    ...c,
                    computed: {
                        monthly: monthlyCalc,
                        oneTime: oneTimeCalc,
                        transport: transportCalc
                    }
                };
            });

        res.json({
            session: targetSession,
            activeSession,
            stats: {
                totalStudents: enriched.length,
                totalMonthlyWaived,
                totalOneTimeWaived,
                totalTransportWaived
            },
            concessions: enriched
        });
    } catch (error) {
        console.error('CONCESSION_LIST_ERROR:', error);
        res.status(500).json({ message: 'Failed to load concessions list' });
    }
});

// 5. Save or Update Student Concession (Finance + Admin)
router.post('/concessions/save', protect, financeOrAdmin, async (req, res) => {
    try {
        const { studentId, category, remarks, monthlyAcademic, oneTimeAcademic, transport } = req.body;
        if (!studentId) return res.status(400).json({ message: 'Please select a student!' });

        const School = require('../models/School');
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const currentSession = school?.activeSession || '2026-2027';

        const sanitizeRule = (r) => ({
            mode: ['NONE', 'PERCENTAGE', 'FIXED_DISCOUNT', 'CUSTOM_AMOUNT'].includes(r?.mode) ? r.mode : 'NONE',
            value: Math.max(0, Number(r?.value) || 0)
        });

        const mRule = sanitizeRule(monthlyAcademic);
        const oRule = sanitizeRule(oneTimeAcademic);
        const tRule = sanitizeRule(transport);

        if (mRule.mode === 'NONE' && oRule.mode === 'NONE' && tRule.mode === 'NONE') {
            return res.status(400).json({ message: 'Please configure at least one discount or custom fee rule!' });
        }

        const saved = await FeeConcession.findOneAndUpdate(
            { schoolId: req.user.schoolId, student: studentId, session: currentSession },
            {
                schoolId: req.user.schoolId,
                student: studentId,
                session: currentSession,
                category: category || 'Scholarship',
                remarks: (remarks || '').trim(),
                monthlyAcademic: mRule,
                oneTimeAcademic: oRule,
                transport: tRule,
                grantedBy: req.user._id,
                grantedByName: req.user.name || (req.user.role === 'admin' ? 'Principal / Admin' : 'Finance Office'),
                grantedByRole: req.user.role,
                isActive: true
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        sendPushToUsers([studentId], {
            title: 'Fee Concession Updated 🎓',
            body: `${category || 'Scholarship'} concession has been applied to your ${currentSession} fee account.`,
            route: '/student/fees',
            type: 'FEE_CONCESSION'
        });

        res.status(201).json({
            success: true,
            message: 'Student Fee Concession / Scholarship Saved & Synced! ✅',
            concession: saved
        });
    } catch (error) {
        console.error('CONCESSION_SAVE_ERROR:', error);
        res.status(500).json({ message: 'Failed to save fee concession' });
    }
});

// 6. Revoke / Delete Concession (Reverts student to standard class structure)
router.delete('/concessions/:id', protect, financeOrAdmin, async (req, res) => {
    try {
        const deleted = await FeeConcession.findOneAndDelete({
            _id: req.params.id,
            schoolId: req.user.schoolId
        });
        if (!deleted) return res.status(404).json({ message: 'Concession record not found!' });
        res.json({ success: true, message: 'Concession revoked. Reverted to standard class fee! 🔄' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to revoke concession' });
    }
});

// =========================================================================
// 🔥 EXTRA CHARGES, FINES & AD-HOC FEES ENGINE (ADMIN + FINANCE) 🔥
// =========================================================================

// 1. Create / Assign Extra Charge (Specific Students / Classes / Whole School)
router.post('/extra-charges/create', protect, financeOrAdmin, async (req, res) => {
    try {
        const { targetType, selectedClasses, studentIds, title, category, amount, reason, appliedDate } = req.body;
        const schoolId = req.user.schoolId;

        if (!title || !title.trim()) {
            return res.status(400).json({ message: 'Please enter a charge title (e.g. ID Card Fee, Fine)! ⚠️' });
        }

        const numericAmount = Number(amount);
        if (!numericAmount || numericAmount <= 0) {
            return res.status(400).json({ message: 'Amount must be greater than ₹0! ⚠️' });
        }

        const School = require('../models/School');
        const school = await School.findById(schoolId).select('activeSession');
        const currentSession = school?.activeSession || '2026-2027';

        let targetStudents = [];
        let targetLabel = '';
        const scope = ['STUDENTS', 'CLASSES', 'SCHOOL'].includes(targetType) ? targetType : 'STUDENTS';

        if (scope === 'SCHOOL') {
            targetStudents = await User.find({
                schoolId,
                role: 'student',
                status: { $nin: ['Left', 'Alumni'] }
            }).select('_id grade name').lean();
            targetLabel = 'Whole School';
        } else if (scope === 'CLASSES') {
            const gradesArr = Array.isArray(selectedClasses) ? selectedClasses.filter(Boolean) : [];
            if (gradesArr.length === 0) {
                return res.status(400).json({ message: 'Please select at least one class! ⚠️' });
            }
            targetStudents = await User.find({
                schoolId,
                role: 'student',
                grade: { $in: gradesArr },
                status: { $nin: ['Left', 'Alumni'] }
            }).select('_id grade name').lean();
            targetLabel = gradesArr.length <= 3
                ? gradesArr.map(g => `Class ${g}`).join(', ')
                : `${gradesArr.length} Classes`;
        } else {
            const idsArr = Array.isArray(studentIds) ? studentIds.filter(Boolean) : [];
            if (idsArr.length === 0) {
                return res.status(400).json({ message: 'Please select at least one student! ⚠️' });
            }
            targetStudents = await User.find({
                _id: { $in: idsArr },
                schoolId,
                role: 'student'
            }).select('_id grade name').lean();

            if (targetStudents.length === 1) {
                targetLabel = `${targetStudents[0].name} (Class ${targetStudents[0].grade || 'N/A'})`;
            } else {
                const uniqueGrades = [...new Set(targetStudents.map(s => s.grade).filter(Boolean))];
                targetLabel = uniqueGrades.length === 1
                    ? `${targetStudents.length} Students (Class ${uniqueGrades[0]})`
                    : `${targetStudents.length} Selected Students`;
            }
        }

        if (targetStudents.length === 0) {
            return res.status(404).json({ message: 'No active students found for the selected target! ❌' });
        }

        const batchId = `CHG_${Date.now()}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        const parsedDate = appliedDate ? new Date(appliedDate) : new Date();
        const safeDate = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

        const docsToInsert = targetStudents.map(stu => ({
            schoolId,
            student: stu._id,
            session: currentSession,
            batchId,
            targetScope: scope,
            targetLabel,
            title: title.trim(),
            category: category || 'Miscellaneous',
            amount: numericAmount,
            reason: (reason || '').trim(),
            appliedDate: safeDate,
            addedBy: req.user._id,
            addedByName: req.user.name || (req.user.role === 'admin' ? 'Principal / Admin' : 'Finance Office'),
            addedByRole: req.user.role,
            isActive: true
        }));

        await ExtraCharge.insertMany(docsToInsert);

        sendPushToUsers(targetStudents.map((s) => s._id), {
            title: `Fee Ledger Update: ${title.trim()}`,
            body: `₹${numericAmount.toLocaleString('en-IN')} (${category || 'Miscellaneous'}) added to your account.${reason ? ` ${reason.trim().slice(0, 90)}` : ''}`,
            route: '/student/fees',
            type: 'FEE_EXTRA_CHARGE'
        });

        res.status(201).json({
            success: true,
            message: `₹${numericAmount.toLocaleString('en-IN')} "${title.trim()}" applied to ${targetStudents.length} student(s)! ✅`,
            appliedCount: targetStudents.length,
            batchId
        });
    } catch (error) {
        console.error('EXTRA_CHARGE_CREATE_ERROR:', error);
        res.status(500).json({ message: 'Failed to apply extra charge' });
    }
});

// 2. List All Extra Charges (Grouped by Batch + KPI Stats)
router.get('/extra-charges/list', protect, financeOrAdmin, async (req, res) => {
    try {
        const School = require('../models/School');
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const activeSession = school?.activeSession || '2026-2027';
        const targetSession = req.query.session || activeSession;

        const records = await ExtraCharge.find({
            schoolId: req.user.schoolId,
            session: targetSession,
            isActive: true
        })
            .populate('student', 'name enrollmentNo admissionNo grade')
            .sort({ createdAt: -1 })
            .lean();

        const validRecords = records.filter(r => r.student);

        // Group into batches for clean management UI
        const batchMap = {};
        const uniqueStudents = new Set();
        let totalAmountBilled = 0;
        let totalFinesCount = 0;

        validRecords.forEach(r => {
            uniqueStudents.add(r.student._id.toString());
            totalAmountBilled += Number(r.amount) || 0;
            if (r.category === 'Fine / Penalty') totalFinesCount++;

            if (!batchMap[r.batchId]) {
                batchMap[r.batchId] = {
                    batchId: r.batchId,
                    title: r.title,
                    category: r.category,
                    amountPerStudent: Number(r.amount) || 0,
                    totalBatchAmount: 0,
                    reason: r.reason || '',
                    targetScope: r.targetScope,
                    targetLabel: r.targetLabel,
                    appliedDate: r.appliedDate || r.createdAt,
                    addedByName: r.addedByName,
                    addedByRole: r.addedByRole,
                    students: []
                };
            }

            batchMap[r.batchId].totalBatchAmount += Number(r.amount) || 0;
            batchMap[r.batchId].students.push({
                chargeId: r._id,
                studentId: r.student._id,
                name: r.student.name,
                grade: r.student.grade,
                enrollmentNo: r.student.enrollmentNo,
                amount: Number(r.amount) || 0
            });
        });

        const batches = Object.values(batchMap);

        res.json({
            session: targetSession,
            activeSession,
            stats: {
                totalBatches: batches.length,
                totalEntries: validRecords.length,
                affectedStudents: uniqueStudents.size,
                totalAmountBilled,
                totalFinesCount
            },
            batches
        });
    } catch (error) {
        console.error('EXTRA_CHARGE_LIST_ERROR:', error);
        res.status(500).json({ message: 'Failed to load extra charges list' });
    }
});

// 3. Delete / Waive a Single Student's Charge
router.delete('/extra-charges/:id', protect, financeOrAdmin, async (req, res) => {
    try {
        const deleted = await ExtraCharge.findOneAndDelete({
            _id: req.params.id,
            schoolId: req.user.schoolId
        });
        if (!deleted) return res.status(404).json({ message: 'Charge record not found!' });
        res.json({ success: true, message: 'Extra charge waived & removed from student account! 🔄' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to remove charge' });
    }
});

// 4. Delete / Revoke an Entire Bulk Batch
router.delete('/extra-charges/batch/:batchId', protect, financeOrAdmin, async (req, res) => {
    try {
        const result = await ExtraCharge.deleteMany({
            batchId: req.params.batchId,
            schoolId: req.user.schoolId
        });
        if (result.deletedCount === 0) {
            return res.status(404).json({ message: 'Batch not found!' });
        }
        res.json({
            success: true,
            message: `Charge revoked for all ${result.deletedCount} student(s) in this batch! 🗑️`
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to revoke batch' });
    }
});

// =========================================================================
// 🔥 SESSION UPGRADE NO-DUES CHECK + ALUMNI DUES & RECOVERY ENGINE 🔥
// =========================================================================

// 1. Single Class Live Pending Dues Map (For SessionPromotion.jsx No-Dues badges)
router.get('/admin/class-dues-summary/:grade', protect, financeOrAdmin, async (req, res) => {
    try {
        const gradeParam = decodeURIComponent(req.params.grade || '').trim();
        const { compileExecutiveOverview } = require('../utils/feeExecutiveEngine');
        const overview = await compileExecutiveOverview(req.user.schoolId, null);

        const duesMap = {};
        let totalClassPending = 0;
        let defaultersCount = 0;

        (overview?.defaulters || []).forEach(d => {
            if (String(d.grade || '').trim().toLowerCase() === gradeParam.toLowerCase()) {
                duesMap[d._id.toString()] = {
                    totalPending: Number(d.totalPending) || 0,
                    academicPending: Number(d.academicPending) || 0,
                    extraChargesPending: Number(d.extraChargesPending) || 0,
                    transportPending: Number(d.transportPending) || 0,
                    pendingMonths: Number(d.pendingMonths) || 0
                };
                totalClassPending += Number(d.totalPending) || 0;
                defaultersCount++;
            }
        });

        res.json({
            grade: gradeParam,
            totalClassPending,
            defaultersCount,
            duesMap
        });
    } catch (error) {
        console.error('CLASS_DUES_SUMMARY_ERROR:', error);
        res.status(500).json({ message: 'Failed to load class dues summary' });
    }
});

// 2. Get Complete Alumni / Left Students Directory with Fees & Recovery Status
router.get('/alumni/list', protect, financeOrAdmin, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const School = require('../models/School');
        const FeeSessionArchive = require('../models/FeeSessionArchive');

        const [school, alumniUsers, clearanceDocs, archives] = await Promise.all([
            School.findById(schoolId).select('schoolName activeSession').lean(),
            User.find({
                schoolId,
                role: 'student',
                status: { $in: ['Alumni', 'Left'] }
            })
                .select('name avatar grade enrollmentNo admissionNo phone fatherName academicHistory status updatedAt createdAt')
                .sort({ updatedAt: -1 })
                .lean(),
            AlumniClearance.find({ schoolId }).lean(),
            FeeSessionArchive.find({ schoolId }).sort({ archivedAt: -1 }).lean()
        ]);

        const clearanceMap = {};
        clearanceDocs.forEach(c => {
            if (c.student) clearanceMap[c.student.toString()] = c;
        });

        // Fallback lookup from frozen archives (for students graduated before AlumniClearance existed)
        const archiveDefaulterMap = {};
        archives.forEach(arc => {
            (arc.defaulters || []).forEach(d => {
                const sid = d._id?.toString();
                if (sid && !archiveDefaulterMap[sid]) {
                    archiveDefaulterMap[sid] = {
                        session: arc.session,
                        academicPending: Number(d.academicPending) || 0,
                        extraChargesPending: Number(d.extraChargesPending) || 0,
                        transportPending: Number(d.transportPending) || 0,
                        totalPending: Number(d.totalPending) || 0
                    };
                }
            });
        });

        const alumniList = alumniUsers.map(u => {
            const sid = u._id.toString();
            const clr = clearanceMap[sid];
            const arcFallback = archiveDefaulterMap[sid];
            const lastHistory = Array.isArray(u.academicHistory) && u.academicHistory.length > 0
                ? u.academicHistory[u.academicHistory.length - 1]
                : null;

            const graduatedSession = clr?.graduatedSession || lastHistory?.session || arcFallback?.session || 'Archived';
            const lastGrade = clr?.lastGrade || lastHistory?.gradePassed || u.grade || 'N/A';

            const closingAcademicDue = clr ? clr.closingAcademicDue : (arcFallback?.academicPending || 0);
            const closingExtraDue = clr ? clr.closingExtraDue : (arcFallback?.extraChargesPending || 0);
            const closingTransportDue = clr ? clr.closingTransportDue : (arcFallback?.transportPending || 0);
            const totalClosingDue = clr ? clr.totalClosingDue : (arcFallback?.totalPending || 0);

            const totalRecovered = clr ? (Number(clr.totalRecovered) || 0) : 0;
            const totalWaived = clr ? (Number(clr.totalWaived) || 0) : 0;
            const remainingDue = clr
                ? Math.max(0, Number(clr.remainingDue) || 0)
                : Math.max(0, totalClosingDue);

            const clearanceStatus = remainingDue > 0 ? 'PENDING' : 'CLEARED';

            return {
                studentId: u._id,
                name: u.name || clr?.studentName || 'Unknown',
                avatar: u.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png',
                fatherName: u.fatherName || '',
                phone: u.phone || clr?.phone || '',
                status: u.status || 'Alumni',
                lastGrade,
                lastEnrollmentNo: clr?.lastEnrollmentNo || u.enrollmentNo || 'N/A',
                admissionNo: u.admissionNo || 'N/A',
                graduatedSession,
                graduatedAt: clr?.graduatedAt || u.updatedAt || u.createdAt,
                closingAcademicDue,
                closingExtraDue,
                closingTransportDue,
                totalClosingDue,
                totalRecovered,
                totalWaived,
                waiveReason: clr?.waiveReason || '',
                remainingDue,
                clearanceStatus,
                clearedAt: clr?.clearedAt || null,
                recoveryPayments: clr?.recoveryPayments || []
            };
        });

        // Sort: Pending dues wale sabse upar (highest due first), phir cleared wale
        alumniList.sort((a, b) => {
            if (b.remainingDue !== a.remainingDue) return b.remainingDue - a.remainingDue;
            return new Date(b.graduatedAt) - new Date(a.graduatedAt);
        });

        const stats = {
            totalAlumni: alumniList.length,
            pendingCount: alumniList.filter(a => a.remainingDue > 0).length,
            clearedCount: alumniList.filter(a => a.remainingDue <= 0).length,
            totalPendingAmount: alumniList.reduce((s, a) => s + a.remainingDue, 0),
            totalRecoveredAmount: alumniList.reduce((s, a) => s + a.totalRecovered, 0),
            totalWaivedAmount: alumniList.reduce((s, a) => s + a.totalWaived, 0)
        };

        const sessions = [...new Set(alumniList.map(a => a.graduatedSession).filter(Boolean))].sort().reverse();

        res.json({
            schoolName: school?.schoolName || 'School Administration',
            activeSession: school?.activeSession || '2026-2027',
            sessions,
            stats,
            alumni: alumniList
        });
    } catch (error) {
        console.error('ALUMNI_LIST_ERROR:', error);
        res.status(500).json({ message: 'Failed to load alumni dues list' });
    }
});

// 3. Collect Pending Alumni Due (Logs official Verified Receipt + Updates Clearance)
router.post('/alumni/collect-due', protect, financeOrAdmin, async (req, res) => {
    try {
        const { studentId, amountPaid, paymentMode, remarks } = req.body;
        const schoolId = req.user.schoolId;
        const numericAmount = Number(amountPaid);

        if (!studentId || !numericAmount || numericAmount <= 0) {
            return res.status(400).json({ message: 'Enter a valid collection amount greater than ₹0! ⚠️' });
        }

        const student = await User.findOne({ _id: studentId, schoolId, role: 'student' });
        if (!student) return res.status(404).json({ message: 'Alumni student not found!' });

        const School = require('../models/School');
        const FeeSessionArchive = require('../models/FeeSessionArchive');
        const school = await School.findById(schoolId).select('activeSession');
        const currentSession = school?.activeSession || '2026-2027';

        let clearance = await AlumniClearance.findOne({ schoolId, student: student._id });

        // Agar purana alumni hai jiska clearance doc abhi nahi bana tha, toh archive se initialize karo
        if (!clearance) {
            const archives = await FeeSessionArchive.find({ schoolId }).sort({ archivedAt: -1 }).lean();
            let foundDef = null;
            let foundSession = 'Archived';
            for (const arc of archives) {
                const match = (arc.defaulters || []).find(d => d._id?.toString() === student._id.toString());
                if (match) {
                    foundDef = match;
                    foundSession = arc.session;
                    break;
                }
            }
            const lastHist = (student.academicHistory || []).slice(-1)[0];
            const totalClosing = Number(foundDef?.totalPending) || 0;
            clearance = await AlumniClearance.create({
                schoolId,
                student: student._id,
                studentName: student.name,
                lastGrade: lastHist?.gradePassed || student.grade || 'N/A',
                lastEnrollmentNo: student.enrollmentNo || 'N/A',
                phone: student.phone || '',
                graduatedSession: lastHist?.session || foundSession,
                graduatedAt: student.updatedAt || new Date(),
                closingAcademicDue: Number(foundDef?.academicPending) || 0,
                closingExtraDue: Number(foundDef?.extraChargesPending) || 0,
                closingTransportDue: Number(foundDef?.transportPending) || 0,
                totalClosingDue: totalClosing,
                remainingDue: totalClosing,
                clearanceStatus: totalClosing > 0 ? 'PENDING' : 'CLEARED'
            });
        }

        if (clearance.remainingDue <= 0) {
            return res.status(400).json({ message: 'This alumni already has Zero Pending Dues (TC Ready)! ✅' });
        }

        if (numericAmount > clearance.remainingDue) {
            return res.status(400).json({
                message: `Amount exceeds remaining due (₹${clearance.remainingDue.toLocaleString('en-IN')})! ⚠️`
            });
        }

        const now = new Date();
        const monthNames = [
            'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'
        ];

        // Official Verified Receipt in Fee Collection (Counts in Today's & Monthly Collection!)
        const feeRecord = await Fee.create({
            schoolId,
            student: student._id,
            amountPaid: numericAmount,
            session: currentSession,
            recordedGrade: clearance.lastGrade || student.grade,
            recordedEnrollmentNo: clearance.lastEnrollmentNo || student.enrollmentNo,
            feeType: 'Academic',
            feeCategory: `Alumni Dues (${clearance.graduatedSession})`,
            month: monthNames[now.getMonth()],
            year: now.getFullYear(),
            paymentMode: paymentMode || 'Cash',
            remarks: (remarks || '').trim() || `Alumni Pending Dues Recovery (${clearance.graduatedSession})`,
            date: now,
            status: 'Verified'
        });

        clearance.totalRecovered = (Number(clearance.totalRecovered) || 0) + numericAmount;
        clearance.remainingDue = Math.max(
            0,
            (Number(clearance.totalClosingDue) || 0) - clearance.totalRecovered - (Number(clearance.totalWaived) || 0)
        );
        if (clearance.remainingDue <= 0) {
            clearance.clearanceStatus = 'CLEARED';
            clearance.clearedAt = now;
        }
        clearance.recoveryPayments.push({
            feeId: feeRecord._id,
            amount: numericAmount,
            paymentMode: paymentMode || 'Cash',
            remarks: (remarks || '').trim(),
            date: now,
            collectedByName: req.user.name || (req.user.role === 'admin' ? 'Admin' : 'Finance Office'),
            collectedByRole: req.user.role
        });

        await clearance.save();

        res.status(201).json({
            success: true,
            message: clearance.remainingDue === 0
                ? `₹${numericAmount.toLocaleString('en-IN')} collected! ${student.name} is now No-Dues Cleared (TC Ready). ✅`
                : `₹${numericAmount.toLocaleString('en-IN')} collected! Remaining due: ₹${clearance.remainingDue.toLocaleString('en-IN')}. ✅`,
            feeRecord,
            clearance
        });
    } catch (error) {
        console.error('ALUMNI_COLLECT_ERROR:', error);
        res.status(500).json({ message: 'Failed to collect alumni dues' });
    }
});

// 4. Waive Remaining Alumni Due (Mark No-Dues Cleared with Reason)
router.post('/alumni/waive-due', protect, financeOrAdmin, async (req, res) => {
    try {
        const { studentId, reason } = req.body;
        const schoolId = req.user.schoolId;

        const student = await User.findOne({ _id: studentId, schoolId, role: 'student' });
        if (!student) return res.status(404).json({ message: 'Alumni student not found!' });

        const FeeSessionArchive = require('../models/FeeSessionArchive');
        let clearance = await AlumniClearance.findOne({ schoolId, student: student._id });

        if (!clearance) {
            const archives = await FeeSessionArchive.find({ schoolId }).sort({ archivedAt: -1 }).lean();
            let foundDef = null;
            let foundSession = 'Archived';
            for (const arc of archives) {
                const match = (arc.defaulters || []).find(d => d._id?.toString() === student._id.toString());
                if (match) {
                    foundDef = match;
                    foundSession = arc.session;
                    break;
                }
            }
            const lastHist = (student.academicHistory || []).slice(-1)[0];
            const totalClosing = Number(foundDef?.totalPending) || 0;
            clearance = await AlumniClearance.create({
                schoolId,
                student: student._id,
                studentName: student.name,
                lastGrade: lastHist?.gradePassed || student.grade || 'N/A',
                lastEnrollmentNo: student.enrollmentNo || 'N/A',
                phone: student.phone || '',
                graduatedSession: lastHist?.session || foundSession,
                totalClosingDue: totalClosing,
                remainingDue: totalClosing,
                clearanceStatus: totalClosing > 0 ? 'PENDING' : 'CLEARED'
            });
        }

        if (clearance.remainingDue <= 0) {
            return res.status(400).json({ message: 'No pending dues to waive! ✅' });
        }

        const waivedNow = clearance.remainingDue;
        clearance.totalWaived = (Number(clearance.totalWaived) || 0) + waivedNow;
        clearance.remainingDue = 0;
        clearance.clearanceStatus = 'CLEARED';
        clearance.clearedAt = new Date();
        clearance.waiveReason = (reason || '').trim() || `Waived by ${req.user.name || req.user.role}`;

        await clearance.save();

        res.json({
            success: true,
            message: `₹${waivedNow.toLocaleString('en-IN')} waived! ${student.name} marked No-Dues Cleared. ✅`,
            clearance
        });
    } catch (error) {
        console.error('ALUMNI_WAIVE_ERROR:', error);
        res.status(500).json({ message: 'Failed to waive alumni dues' });
    }
});

// 5. Full Payment History & Receipts for an Alumni Student
router.get('/alumni/history/:studentId', protect, financeOrAdmin, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const { studentId } = req.params;

        const [payments, clearance] = await Promise.all([
            Fee.find({ schoolId, student: studentId, status: 'Verified' })
                .sort({ date: -1 })
                .lean(),
            AlumniClearance.findOne({ schoolId, student: studentId }).lean()
        ]);

        res.json({
            payments: payments.map(p => ({
                _id: p._id,
                amountPaid: Number(p.amountPaid) || 0,
                feeType: p.feeType || 'Academic',
                feeCategory: p.feeCategory || 'General Fee',
                paymentMode: p.paymentMode || 'Cash',
                session: p.session || '2026-2027',
                month: p.month || '',
                year: p.year || '',
                remarks: p.remarks || '',
                date: p.date || p.createdAt
            })),
            clearance: clearance || null
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch alumni fee history' });
    }
});

module.exports = router;