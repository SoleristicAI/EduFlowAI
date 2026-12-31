const express = require('express');
const router = express.Router();
const User = require('../models/User');
const School = require('../models/School');
const Fee = require('../models/Fee');
const StaffAttendance = require('../models/StaffAttendance');
const StaffAdvance = require('../models/StaffAdvance');
const SalaryProposal = require('../models/SalaryProposal');
const Payroll = require('../models/Payroll');
const { sendPushToUsers, sendPushToSchool } = require('../utils/pushService');

const {
    protect,
    adminOnly,
    financeOnly,
    staffOnly
} = require('../middleware/authMiddleware');

const STAFF_ROLES = ['teacher', 'coordinator', 'finance', 'librarian', 'transport_incharge', 'driver'];

const getTodayIST = () =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];

const getCurrentMonthIST = () => getTodayIST().slice(0, 7);

// =========================================================================
// 1. STAFF SALARY ROSTER & DIRECT SETUP (Finance & Admin)
// =========================================================================
router.get('/staff-salaries', protect, financeOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const [school, staff, pendingProposals, activeAdvances] = await Promise.all([
            School.findById(schoolId).select('activeSession staffSettings schoolName'),
            User.find({
                schoolId,
                role: { $in: STAFF_ROLES },
                status: { $nin: ['Left', 'Alumni'] }
            })
                .select('name role employeeId customId designation phone avatar baseSalary paidLeaveAllowance bankDetails assignedClass')
                .sort({ role: 1, name: 1 })
                .lean(),
            SalaryProposal.find({ schoolId, status: 'Pending' }).lean(),
            StaffAdvance.find({ schoolId, status: { $in: ['Active', 'Pending Approval'] } }).lean()
        ]);

        const proposalByStaff = {};
        pendingProposals.forEach((p) => {
            const sid = p.staffId.toString();
            if (!proposalByStaff[sid]) proposalByStaff[sid] = [];
            proposalByStaff[sid].push(p);
        });

        const advanceByStaff = {};
        activeAdvances.forEach((a) => {
            const sid = a.staffId.toString();
            advanceByStaff[sid] = (advanceByStaff[sid] || 0) + (a.amount || 0);
        });

        const selfId = req.user._id.toString();
        const list = staff.map((s) => {
            const sid = s._id.toString();
            return {
                ...s,
                isSelf: sid === selfId,
                pendingProposals: proposalByStaff[sid] || [],
                activeAdvanceTotal: advanceByStaff[sid] || 0
            };
        });

        res.json({
            session: school?.activeSession || '2026-2027',
            rules: {
                lateToHalfDayRatio: school?.staffSettings?.lateToHalfDayRatio ?? 3,
                paidLeavesPerMonth: school?.staffSettings?.paidLeavesPerMonth ?? 1,
                workingDaysPerMonth: school?.staffSettings?.workingDaysPerMonth ?? 26
            },
            totalMonthlyPayrollCommitment: list.reduce((sum, s) => sum + (Number(s.baseSalary) || 0), 0),
            staff: list
        });
    } catch (err) {
        console.error('STAFF_SALARIES_ERROR:', err);
        res.status(500).json({ message: 'Failed to load staff salary roster' });
    }
});

// Admin: Directly updates baseSalary, paidLeaveAllowance & bankDetails.
// Finance: Directly updates bankDetails (UPI/Bank) for ANY staff (including self).
// Any baseSalary entry/change by Finance (including initial setup & self-salary) automatically
// creates/updates a Pending SalaryProposal for Admin Approval (no 403 block!).
router.put('/staff-salary/:staffId', protect, financeOnly, async (req, res) => {
    try {
        const { baseSalary, paidLeaveAllowance, bankDetails, reason } = req.body;
        const target = await User.findOne({ _id: req.params.staffId, schoolId: req.user.schoolId });
        if (!target) return res.status(404).json({ message: 'Staff member not found' });

        const isAdmin = req.user.role === 'admin';
        const isSelf = String(target._id) === String(req.user._id);

        // 1. Always save Bank & UPI details directly (including Finance's own payout details)
        if (bankDetails && typeof bankDetails === 'object') {
            const incomingHolder = bankDetails.accountHolder ?? bankDetails.accountHolderName;
            target.bankDetails = {
                accountHolder: String(incomingHolder ?? target.bankDetails?.accountHolder ?? '').trim(),
                bankName: String(bankDetails.bankName ?? target.bankDetails?.bankName ?? '').trim(),
                accountNumber: String(bankDetails.accountNumber ?? target.bankDetails?.accountNumber ?? '').trim(),
                ifscCode: String(bankDetails.ifscCode ?? target.bankDetails?.ifscCode ?? '').trim().toUpperCase(),
                upiId: String(bankDetails.upiId ?? target.bankDetails?.upiId ?? '').trim()
            };
        }

        // 2. Paid Leave Allowance
        if (paidLeaveAllowance !== undefined && (isAdmin || !isSelf)) {
            target.paidLeaveAllowance = paidLeaveAllowance === null || paidLeaveAllowance === ''
                ? null
                : Math.max(0, Number(paidLeaveAllowance));
        }

        // 3. Base Salary Handling
        let proposalCreated = null;
        if (baseSalary !== undefined && baseSalary !== '') {
            const numericSalary = Math.max(0, Number(baseSalary));
            const currentSalary = Number(target.baseSalary) || 0;

            if (isAdmin) {
                target.baseSalary = numericSalary;
            } else if (numericSalary !== currentSalary) {
                // Finance entered/changed salary (initial setup, self salary, or revision) -> Send to Admin Approval
                const defaultReason = currentSalary === 0
                    ? (isSelf ? 'Initial Self Salary Setup by Finance' : 'Initial Base Salary Setup by Finance')
                    : (isSelf ? 'Self Salary Revision Request by Finance' : 'Salary Revision Request by Finance');
                const finalReason = String(reason || '').trim() || defaultReason;

                // Update existing pending proposal for same staff instead of creating duplicate pending entries
                const existingPending = await SalaryProposal.findOne({
                    schoolId: req.user.schoolId,
                    staffId: target._id,
                    proposalType: 'BaseSalaryChange',
                    status: 'Pending'
                });

                if (existingPending) {
                    existingPending.currentSalary = currentSalary;
                    existingPending.proposedSalary = numericSalary;
                    existingPending.reason = finalReason;
                    existingPending.isSelfProposal = isSelf;
                    existingPending.proposedBy = req.user._id;
                    existingPending.targetMonth = getCurrentMonthIST();
                    await existingPending.save();
                    proposalCreated = existingPending;
                } else {
                    proposalCreated = await SalaryProposal.create({
                        schoolId: req.user.schoolId,
                        staffId: target._id,
                        proposalType: 'BaseSalaryChange',
                        currentSalary,
                        proposedSalary: numericSalary,
                        adjustmentAmount: 0,
                        targetMonth: getCurrentMonthIST(),
                        reason: finalReason,
                        isSelfProposal: isSelf,
                        proposedBy: req.user._id,
                        status: 'Pending'
                    });
                }
            }
        }

        await target.save();

        const msg = proposalCreated
            ? `Bank/UPI saved & salary proposal (₹${proposalCreated.proposedSalary.toLocaleString('en-IN')}) sent to Admin for approval!`
            : `Salary & payout details updated for ${target.name}!`;

        if (proposalCreated) {
            sendPushToSchool(req.user.schoolId, ['admin'], {
                title: 'Salary Proposal Pending Approval 💼',
                body: `${req.user.name} proposed ₹${proposalCreated.proposedSalary.toLocaleString('en-IN')}/month base salary for ${target.name}.`,
                route: '/admin/payroll',
                type: 'PAYROLL_PROPOSAL_PENDING',
                data: { proposalId: proposalCreated._id }
            });
        }

        res.json({
            message: msg,
            requiresApproval: Boolean(proposalCreated),
            proposal: proposalCreated,
            staff: {
                _id: target._id,
                name: target.name,
                baseSalary: target.baseSalary,
                paidLeaveAllowance: target.paidLeaveAllowance,
                bankDetails: target.bankDetails
            }
        });
    } catch (err) {
        console.error('UPDATE_SALARY_ERROR:', err);
        res.status(500).json({ message: 'Failed to update salary profile' });
    }
});

// =========================================================================
// 2. SALARY REVISION / BONUS / DEDUCTION PROPOSALS (MAKER-CHECKER)
// =========================================================================
router.post('/proposals', protect, financeOnly, async (req, res) => {
    try {
        const { staffId, proposalType, proposedSalary, adjustmentAmount, targetMonth, reason } = req.body;
        if (!staffId || !proposalType || !String(reason || '').trim()) {
            return res.status(400).json({ message: 'Staff, Proposal Type, and Reason are required! ⚠️' });
        }

        const staff = await User.findOne({ _id: staffId, schoolId: req.user.schoolId });
        if (!staff) return res.status(404).json({ message: 'Staff member not found' });

        const isAdmin = req.user.role === 'admin';
        const isSelfProposal = String(staff._id) === String(req.user._id);

        const proposal = await SalaryProposal.create({
            schoolId: req.user.schoolId,
            staffId: staff._id,
            proposalType,
            currentSalary: staff.baseSalary || 0,
            proposedSalary: proposalType === 'BaseSalaryChange' ? Math.max(0, Number(proposedSalary) || 0) : 0,
            adjustmentAmount: proposalType !== 'BaseSalaryChange' ? Math.max(0, Number(adjustmentAmount) || 0) : 0,
            targetMonth: targetMonth || getCurrentMonthIST(),
            reason: String(reason).trim(),
            isSelfProposal,
            proposedBy: req.user._id,
            // If Admin creates it directly, auto-approve immediately
            status: isAdmin ? 'Approved' : 'Pending',
            reviewedBy: isAdmin ? req.user._id : null,
            reviewedAt: isAdmin ? new Date() : null
        });

        if (isAdmin && proposalType === 'BaseSalaryChange') {
            staff.baseSalary = proposal.proposedSalary;
            await staff.save();
        }

        if (!isAdmin) {
            sendPushToSchool(req.user.schoolId, ['admin'], {
                title: `New ${proposalType} Proposal 💼`,
                body: `${req.user.name} submitted a ${proposalType} request for ${staff.name}. Tap to review.`,
                route: '/admin/payroll',
                type: 'PAYROLL_PROPOSAL_PENDING',
                data: { proposalId: proposal._id }
            });
        }

        res.status(201).json({
            message: isAdmin
                ? 'Salary revision applied directly by Admin! ✅'
                : 'Proposal sent to School Admin for approval! 📩',
            proposal
        });
    } catch (err) {
        console.error('PROPOSAL_CREATE_ERROR:', err);
        res.status(500).json({ message: 'Failed to submit proposal' });
    }
});

router.get('/proposals', protect, financeOnly, async (req, res) => {
    try {
        const filter = { schoolId: req.user.schoolId };
        if (req.query.status && req.query.status !== 'ALL') {
            filter.status = req.query.status;
        }
        const proposals = await SalaryProposal.find(filter)
            .populate('staffId', 'name role employeeId avatar baseSalary')
            .populate('proposedBy', 'name role')
            .populate('reviewedBy', 'name role')
            .sort({ createdAt: -1 })
            .lean();
        res.json(proposals);
    } catch (err) {
        res.status(500).json({ message: 'Failed to load salary proposals' });
    }
});

router.put('/proposals/:id/review', protect, adminOnly, async (req, res) => {
    try {
        const { status, reviewNote } = req.body;
        if (!['Approved', 'Rejected'].includes(status)) {
            return res.status(400).json({ message: 'Status must be Approved or Rejected' });
        }

        const proposal = await SalaryProposal.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!proposal) return res.status(404).json({ message: 'Proposal not found' });
        if (proposal.status !== 'Pending') {
            return res.status(400).json({ message: `Proposal is already ${proposal.status}` });
        }

        proposal.status = status;
        proposal.reviewedBy = req.user._id;
        proposal.reviewNote = String(reviewNote || '').trim();
        proposal.reviewedAt = new Date();
        await proposal.save();

        if (status === 'Approved' && proposal.proposalType === 'BaseSalaryChange') {
            await User.updateOne(
                { _id: proposal.staffId, schoolId: req.user.schoolId },
                { $set: { baseSalary: proposal.proposedSalary } }
            );
        }

        if (proposal.proposedBy && String(proposal.proposedBy) !== String(req.user._id)) {
            sendPushToUsers([proposal.proposedBy], {
                title: `Salary Proposal ${status} ${status === 'Approved' ? '✅' : '❌'}`,
                body: `Your ${proposal.proposalType} proposal has been ${status.toLowerCase()} by Admin.`,
                route: '/finance/payroll',
                type: 'PAYROLL_PROPOSAL_REVIEWED'
            });
        }

        res.json({ message: `Proposal ${status} successfully! ✅`, proposal });
    } catch (err) {
        console.error('PROPOSAL_REVIEW_ERROR:', err);
        res.status(500).json({ message: 'Failed to review proposal' });
    }
});

// =========================================================================
// 3. MID-MONTH STAFF ADVANCES / LOANS (WITH SELF-ADVANCE LOCK)
// =========================================================================
router.post('/advances', protect, financeOnly, async (req, res) => {
    try {
        const { staffId, amount, date, deductInMonth, reason, paymentMode } = req.body;
        if (!staffId || !Number(amount) || Number(amount) <= 0) {
            return res.status(400).json({ message: 'Staff and valid positive amount are required! ⚠️' });
        }

        const school = await School.findById(req.user.schoolId).select('activeSession');
        const isAdmin = req.user.role === 'admin';
        const isSelf = String(staffId) === String(req.user._id);

        // Finance cannot approve their own mid-month advance
        const status = (!isAdmin && isSelf) ? 'Pending Approval' : 'Active';

        const advance = await StaffAdvance.create({
            schoolId: req.user.schoolId,
            staffId,
            session: school?.activeSession || '2026-2027',
            amount: Math.round(Number(amount)),
            date: date || getTodayIST(),
            deductInMonth: deductInMonth || getCurrentMonthIST(),
            reason: String(reason || 'Mid-Month Salary Advance').trim(),
            paymentMode: paymentMode || 'Cash',
            status,
            recordedBy: req.user._id,
            approvedBy: status === 'Active' ? req.user._id : null
        });

        if (status === 'Pending Approval') {
            sendPushToSchool(req.user.schoolId, ['admin'], {
                title: 'Salary Advance Approval Needed 🔒',
                body: `${req.user.name} requested a ₹${advance.amount.toLocaleString('en-IN')} salary advance.`,
                route: '/admin/payroll',
                type: 'PAYROLL_ADVANCE_PENDING'
            });
        } else if (!isSelf) {
            sendPushToUsers([staffId], {
                title: 'Salary Advance Recorded 💵',
                body: `An advance of ₹${advance.amount.toLocaleString('en-IN')} has been recorded (deducts in ${advance.deductInMonth}).`,
                route: '/staff/my-payslips',
                type: 'PAYROLL_ADVANCE_RECORDED'
            });
        }

        res.status(201).json({
            message: status === 'Pending Approval'
                ? 'Self-advance request sent to Admin for approval! 🔒'
                : 'Salary advance recorded! It will auto-deduct in payroll. ✅',
            advance
        });
    } catch (err) {
        console.error('ADVANCE_CREATE_ERROR:', err);
        res.status(500).json({ message: 'Failed to record advance' });
    }
});

router.get('/advances', protect, financeOnly, async (req, res) => {
    try {
        const filter = { schoolId: req.user.schoolId };
        if (req.query.month) filter.deductInMonth = req.query.month;
        if (req.query.status && req.query.status !== 'ALL') filter.status = req.query.status;

        const advances = await StaffAdvance.find(filter)
            .populate('staffId', 'name role employeeId avatar')
            .populate('recordedBy', 'name role')
            .populate('approvedBy', 'name role')
            .sort({ createdAt: -1 })
            .lean();
        res.json(advances);
    } catch (err) {
        res.status(500).json({ message: 'Failed to load advances' });
    }
});

router.put('/advances/:id/approve', protect, adminOnly, async (req, res) => {
    try {
        const adv = await StaffAdvance.findOneAndUpdate(
            { _id: req.params.id, schoolId: req.user.schoolId, status: 'Pending Approval' },
            { $set: { status: 'Active', approvedBy: req.user._id } },
            { new: true }
        );
        if (!adv) return res.status(404).json({ message: 'Pending advance not found' });
        sendPushToUsers([adv.staffId], {
            title: 'Salary Advance Approved ✅',
            body: `Your salary advance of ₹${adv.amount.toLocaleString('en-IN')} has been approved by Admin.`,
            route: '/staff/my-payslips',
            type: 'PAYROLL_ADVANCE_APPROVED'
        });
        res.json({ message: 'Advance approved and activated! ✅', advance: adv });
    } catch (err) {
        res.status(500).json({ message: 'Failed to approve advance' });
    }
});

router.delete('/advances/:id', protect, financeOnly, async (req, res) => {
    try {
        const adv = await StaffAdvance.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!adv) return res.status(404).json({ message: 'Advance not found' });
        if (adv.status === 'Deducted') {
            return res.status(400).json({ message: 'Cannot cancel an advance already deducted from a paid payroll.' });
        }
        if (req.user.role !== 'admin' && String(adv.staffId) === String(req.user._id)) {
            return res.status(403).json({ message: 'Security Lock: Only Admin can modify your own advance entry.' });
        }
        adv.status = 'Cancelled';
        await adv.save();
        res.json({ message: 'Advance cancelled 🗑️' });
    } catch (err) {
        res.status(500).json({ message: 'Failed to cancel advance' });
    }
});

// =========================================================================
// 4. AUTO-CALCULATED MONTHLY PAYROLL GENERATOR (ATTENDANCE -> SALARY SYNC)
// =========================================================================
router.post('/generate', protect, financeOnly, async (req, res) => {
    try {
        const month = req.body.month || getCurrentMonthIST(); // YYYY-MM
        const schoolId = req.user.schoolId;

        const school = await School.findById(schoolId).select('activeSession staffSettings transportSettings transportExemptMonths')
        const activeSession = school?.activeSession || '2026-2027';
        const lateRatio = school?.staffSettings?.lateToHalfDayRatio ?? 3;
        const defaultPaidLeaves = school?.staffSettings?.paidLeavesPerMonth ?? 1;
        const workingDaysBasis = school?.staffSettings?.workingDaysPerMonth ?? 26;

        const [staffMembers, monthAttendance, activeAdvances, approvedProposals, existingPayrolls] = await Promise.all([
            User.find({
                schoolId,
                role: { $in: STAFF_ROLES },
                status: { $nin: ['Left', 'Alumni'] }
            }).select('name role employeeId baseSalary paidLeaveAllowance transportRoute transportStop transportStartDate staffTransportFeeOverride').lean(),
            StaffAttendance.find({
                schoolId,
                date: { $regex: `^${month}` }
            }).lean(),
            StaffAdvance.find({
                schoolId,
                deductInMonth: month,
                status: 'Active'
            }).lean(),
            SalaryProposal.find({
                schoolId,
                targetMonth: month,
                status: 'Approved',
                proposalType: { $in: ['Bonus', 'Deduction'] }
            }).lean(),
            Payroll.find({ schoolId, month }).lean()
        ]);

        const existingMap = {};
        existingPayrolls.forEach((p) => { existingMap[p.staffId.toString()] = p; });

        let generatedCount = 0;
        let skippedLockedCount = 0;

        for (const st of staffMembers) {
            const sid = st._id.toString();
            const existing = existingMap[sid];

            // Never overwrite Approved or Paid rows!
            if (existing && ['Approved', 'Paid'].includes(existing.status)) {
                skippedLockedCount++;
                continue;
            }

            const baseSalary = Number(st.baseSalary) || 0;
            const perDayRate = workingDaysBasis > 0 ? baseSalary / workingDaysBasis : 0;
            const allowedPaidLeaves = st.paidLeaveAllowance !== null && st.paidLeaveAllowance !== undefined
                ? Number(st.paidLeaveAllowance)
                : defaultPaidLeaves;

            const logs = monthAttendance.filter((a) => a.staffId.toString() === sid);
            const present = logs.filter((l) => l.status === 'Present').length;
            const late = logs.filter((l) => l.status === 'Late').length;
            const halfDay = logs.filter((l) => l.status === 'Half-Day').length;
            const absent = logs.filter((l) => l.status === 'Absent').length;
            const paidLeave = logs.filter((l) => l.status === 'Paid Leave').length;
            const unpaidLeave = logs.filter((l) => l.status === 'Unpaid Leave').length;

            // Indian School Standard Penalty: e.g. 3 Late = 1 Half-Day cut
            const latePenaltyHalfDays = lateRatio > 0 ? Math.floor(late / lateRatio) : 0;
            const excessPaidLeave = Math.max(0, paidLeave - allowedPaidLeaves);
            const effectiveAbsentDays = Number(
                (absent + unpaidLeave + excessPaidLeave + (halfDay + latePenaltyHalfDays) * 0.5).toFixed(2)
            );

            const attendanceDeduction = Math.min(baseSalary, Math.round(effectiveAbsentDays * perDayRate));

            // Advances due this month
            const staffAdvances = activeAdvances.filter((a) => a.staffId.toString() === sid);
            const advanceDeduction = staffAdvances.reduce((sum, a) => sum + (a.amount || 0), 0);
            const advanceIds = staffAdvances.map((a) => a._id);

            // Admin-approved Bonuses & Deductions for this month
            const staffBonuses = approvedProposals.filter(
                (p) => p.staffId.toString() === sid && p.proposalType === 'Bonus'
            );
            const bonus = staffBonuses.reduce((sum, p) => sum + (p.adjustmentAmount || 0), 0);
            const bonusNote = staffBonuses.map((p) => p.reason).join('; ');

            const staffDeductions = approvedProposals.filter(
                (p) => p.staffId.toString() === sid && p.proposalType === 'Deduction'
            );
            const otherDeduction = staffDeductions.reduce((sum, p) => sum + (p.adjustmentAmount || 0), 0);
            const otherDeductionNote = staffDeductions.map((p) => p.reason).join('; ');

            // Staff Transport Fee Auto-Deduction (Based on Admin Policy + Per-Staff Override + Exempt Months)
            const [payYearNum, payMonthNum] = month.split('-').map(Number);
            const isTransportExemptMonth = (school?.transportExemptMonths || []).some(
                (ex) => Number(ex.year) === payYearNum && Number(ex.monthIndex) === (payMonthNum - 1)
            );
            let transportDeduction = 0;
            let transportDeductionNote = '';

            if (st.transportRoute && !isTransportExemptMonth) {
                const startDt = st.transportStartDate ? new Date(st.transportStartDate) : null;
                const monthEndDt = new Date(payYearNum, payMonthNum, 0, 23, 59, 59);
                const activeInMonth = !startDt || startDt <= monthEndDt;

                if (activeInMonth) {
                    const policyMode = school?.transportSettings?.staffTransportMode || 'FREE';
                    const ovMode = st.staffTransportFeeOverride?.mode || 'INHERIT';

                    if (ovMode === 'CUSTOM') {
                        transportDeduction = Math.max(0, Math.round(Number(st.staffTransportFeeOverride?.customFee) || 0));
                        transportDeductionNote = `Custom Staff Bus Fee (${st.transportStop?.stopName || 'Bus'})`;
                    } else if (ovMode === 'INHERIT' && policyMode === 'PAID') {
                        transportDeduction = Math.max(0, Math.round(Number(st.transportStop?.price) || 0));
                        transportDeductionNote = `Staff Bus Fee (${st.transportStop?.stopName || 'Bus'})`;
                    }
                }
            }

            const netPayable = Math.max(
                0,
                Math.round(baseSalary + bonus - attendanceDeduction - advanceDeduction - transportDeduction - otherDeduction)
            );

            await Payroll.findOneAndUpdate(
                { schoolId, staffId: st._id, month },
                {
                    $set: {
                        session: activeSession,
                        baseSalary,
                        workingDaysBasis,
                        perDayRate: Number(perDayRate.toFixed(2)),
                        attendanceBreakdown: {
                            present,
                            late,
                            halfDay,
                            absent,
                            paidLeave,
                            unpaidLeave,
                            allowedPaidLeaves,
                            latePenaltyHalfDays,
                            effectiveAbsentDays
                        },
                        earnings: { baseSalary, bonus, bonusNote },
                        deductions: {
                            attendanceDeduction,
                            advanceDeduction,
                            transportDeduction,
                            transportDeductionNote,
                            otherDeduction,
                            otherDeductionNote,
                            advanceIds
                        },
                        netPayable,
                        status: 'Draft',
                        generatedBy: req.user._id
                    }
                },
                { upsert: true, new: true }
            );
            generatedCount++;
        }

        res.json({
            message: `Payroll generated for ${month}: ${generatedCount} calculated${skippedLockedCount > 0 ? `, ${skippedLockedCount} locked/paid untouched` : ''}! ✅`,
            month,
            generatedCount,
            skippedLockedCount
        });
    } catch (err) {
        console.error('PAYROLL_GENERATE_ERROR:', err);
        res.status(500).json({ message: 'Failed to generate monthly payroll' });
    }
});

// =========================================================================
// 5. MONTHLY PAYROLL SHEET + NET CASHFLOW (FEES COLLECTED VS SALARIES PAID)
// =========================================================================
router.get('/sheet', protect, financeOnly, async (req, res) => {
    try {
        const month = req.query.month || getCurrentMonthIST();
        const schoolId = req.user.schoolId;

        const [yr, mo] = month.split('-').map(Number);
        const startIST = new Date(`${month}-01T00:00:00+05:30`);
        const nextMonthDate = new Date(yr, mo, 1);
        const nextMonthStr = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}`;
        const endIST = new Date(`${nextMonthStr}-01T00:00:00+05:30`);

        const [rows, monthFees, pendingProposalsCount, pendingSelfAdvancesCount] = await Promise.all([
            Payroll.find({ schoolId, month })
                .populate('staffId', 'name role employeeId customId designation avatar phone bankDetails')
                .populate('approvedBy', 'name')
                .populate('paidBy', 'name')
                .sort({ status: 1, createdAt: 1 })
                .lean(),
            Fee.find({
                schoolId,
                status: 'Verified',
                date: { $gte: startIST, $lt: endIST }
            }).select('amountPaid feeType').lean(),
            SalaryProposal.countDocuments({ schoolId, status: 'Pending' }),
            StaffAdvance.countDocuments({ schoolId, status: 'Pending Approval' })
        ]);

        const totalFeesCollected = monthFees.reduce((s, f) => s + (Number(f.amountPaid) || 0), 0);
        const totalNetPayable = rows.reduce((s, r) => s + (Number(r.netPayable) || 0), 0);
        const totalPaidOut = rows
            .filter((r) => r.status === 'Paid')
            .reduce((s, r) => s + (Number(r.netPayable) || 0), 0);

        const selfId = req.user._id.toString();
        const isAdmin = req.user.role === 'admin';

        const enrichedRows = rows.map((r) => {
            const isSelf = r.staffId?._id?.toString() === selfId;
            return {
                ...r,
                isSelf,
                // Airtight Maker-Checker: Finance cannot mark their own row Paid — Admin must pay/confirm Finance's own row
                canMarkPaid: r.status === 'Approved' && (isAdmin || !isSelf)
            };
        });

        res.json({
            month,
            summary: {
                totalStaffRows: rows.length,
                draftCount: rows.filter((r) => r.status === 'Draft').length,
                pendingApprovalCount: rows.filter((r) => r.status === 'Pending Approval').length,
                approvedCount: rows.filter((r) => r.status === 'Approved').length,
                paidCount: rows.filter((r) => r.status === 'Paid').length,
                totalBaseSalary: rows.reduce((s, r) => s + (Number(r.baseSalary) || 0), 0),
                totalDeductions: rows.reduce(
                    (s, r) =>
                        s +
                        (r.deductions?.attendanceDeduction || 0) +
                        (r.deductions?.advanceDeduction || 0) +
                        (r.deductions?.transportDeduction || 0) +
                        (r.deductions?.otherDeduction || 0),
                    0
                ),
                totalNetPayable,
                totalPaidOut,
                pendingProposalsCount,
                pendingSelfAdvancesCount
            },
            cashflow: {
                feesCollectedMonth: totalFeesCollected,
                salariesPaidMonth: totalPaidOut,
                salariesCommittedMonth: totalNetPayable,
                netSurplusAfterPaid: totalFeesCollected - totalPaidOut,
                netProjectedSurplus: totalFeesCollected - totalNetPayable
            },
            rows: enrichedRows
        });
    } catch (err) {
        console.error('PAYROLL_SHEET_ERROR:', err);
        res.status(500).json({ message: 'Failed to load payroll sheet' });
    }
});

// Finance submits Draft payroll rows for Principal/Admin Approval
router.post('/submit-for-approval', protect, financeOnly, async (req, res) => {
    try {
        const month = req.body.month || getCurrentMonthIST();
        const result = await Payroll.updateMany(
            { schoolId: req.user.schoolId, month, status: 'Draft' },
            { $set: { status: 'Pending Approval', submittedAt: new Date() } }
        );

        if (result.modifiedCount > 0) {
            sendPushToSchool(req.user.schoolId, ['admin'], {
                title: 'Monthly Payroll Ready for Approval 📋',
                body: `${result.modifiedCount} payroll entries for ${month} have been submitted by Finance for your approval.`,
                route: '/admin/payroll',
                type: 'PAYROLL_SUBMITTED'
            });
        }

        res.json({
            message: `${result.modifiedCount} payroll entry(s) submitted to Admin for Approval! 📩`,
            submittedCount: result.modifiedCount
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to submit payroll for approval' });
    }
});

// ADMIN ONLY: Approve & Lock Single Row OR Entire Month
router.put('/approve', protect, adminOnly, async (req, res) => {
    try {
        const { payrollId, month, approvalNote = '' } = req.body;
        const updateDoc = {
            status: 'Approved',
            approvedBy: req.user._id,
            approvedAt: new Date(),
            approvalNote: String(approvalNote).trim()
        };

        if (payrollId) {
            const row = await Payroll.findOneAndUpdate(
                { _id: payrollId, schoolId: req.user.schoolId, status: { $in: ['Draft', 'Pending Approval'] } },
                { $set: updateDoc },
                { new: true }
            );
            if (!row) return res.status(404).json({ message: 'Pending payroll entry not found' });

            sendPushToSchool(req.user.schoolId, ['finance'], {
                title: 'Payroll Row Approved ✅',
                body: `Admin approved a payroll entry for ${row.month}. Ready for salary disbursement.`,
                route: '/finance/payroll',
                type: 'PAYROLL_APPROVED'
            });

            return res.json({ message: 'Payroll approved & locked! Ready for disbursement. ✅', row });
        }

        if (!month) return res.status(400).json({ message: 'Month or payrollId is required' });

        const result = await Payroll.updateMany(
            { schoolId: req.user.schoolId, month, status: { $in: ['Draft', 'Pending Approval'] } },
            { $set: updateDoc }
        );

        if (result.modifiedCount > 0) {
            sendPushToSchool(req.user.schoolId, ['finance'], {
                title: `Payroll Approved for ${month} ✅`,
                body: `Admin approved ${result.modifiedCount} salary entries. You can now mark salaries as Paid.`,
                route: '/finance/payroll',
                type: 'PAYROLL_APPROVED'
            });
        }

        res.json({
            message: `${result.modifiedCount} payroll entry(s) approved & locked for ${month}! ✅`,
            approvedCount: result.modifiedCount
        });
    } catch (err) {
        console.error('PAYROLL_APPROVE_ERROR:', err);
        res.status(500).json({ message: 'Failed to approve payroll' });
    }
});

// MARK PAID (Only after Admin Approval + Self-Pay Lock for Finance)
router.put('/pay/:id', protect, financeOnly, async (req, res) => {
    try {
        const { paymentMode = 'Bank Transfer', transactionRef = '' } = req.body;
        const payroll = await Payroll.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!payroll) return res.status(404).json({ message: 'Payroll record not found' });

        if (payroll.status === 'Paid') {
            return res.status(400).json({ message: 'Salary is already marked as Paid!' });
        }
        if (payroll.status !== 'Approved') {
            return res.status(403).json({
                message: 'Approval Required: Principal / Admin must Approve & Lock this salary before disbursement!'
            });
        }
        if (req.user.role !== 'admin' && String(payroll.staffId) === String(req.user._id)) {
            return res.status(403).json({
                message: 'Security Lock: Only School Admin can mark your own salary as Paid.'
            });
        }

        const paidCountThisMonth = await Payroll.countDocuments({
            schoolId: req.user.schoolId,
            month: payroll.month,
            status: 'Paid'
        });
        const cleanYM = payroll.month.replace('-', '');
        const payslipNumber = `PAY-${cleanYM}-${String(paidCountThisMonth + 1).padStart(3, '0')}`;

        payroll.status = 'Paid';
        payroll.paidBy = req.user._id;
        payroll.paidAt = new Date();
        payroll.paymentMode = paymentMode;
        payroll.transactionRef = String(transactionRef).trim();
        payroll.payslipNumber = payslipNumber;
        await payroll.save();

        // Mark linked mid-month advances as Deducted
        if (payroll.deductions?.advanceIds?.length > 0) {
            await StaffAdvance.updateMany(
                { _id: { $in: payroll.deductions.advanceIds }, schoolId: req.user.schoolId },
                { $set: { status: 'Deducted', deductedPayrollId: payroll._id } }
            );
        }

        sendPushToUsers([payroll.staffId], {
         title: 'Salary Credited & Payslip Ready 💰',
         body: `Your salary of ₹${Number(payroll.netPayable || 0).toLocaleString('en-IN')} for ${payroll.month} has been paid (${paymentMode}). Tap to download payslip ${payslipNumber}.`,
         route: '/staff/my-payslips',
         type: 'PAYSLIP_PAID',
         channelId: 'eduflow_urgent',
         data: { payrollId: payroll._id, month: payroll.month, payslipNumber }
     });

        res.json({
            message: `Salary marked Paid (${payslipNumber})! Payslip is now live for staff. ✅`,
            payroll
        });
    } catch (err) {
        console.error('PAYROLL_PAY_ERROR:', err);
        res.status(500).json({ message: 'Failed to mark salary as paid' });
    }
});

// =========================================================================
// 6. STAFF SELF-SERVICE: MY PAYSLIPS (Every Staff Role Including Finance & Coordinator)
// =========================================================================
router.get('/my-payslips', protect, staffOnly, async (req, res) => {
    try {
        const [school, slips] = await Promise.all([
            School.findById(req.user.schoolId).select('schoolName address logo activeSession'),
            Payroll.find({
                schoolId: req.user.schoolId,
                staffId: req.user._id,
                status: { $in: ['Approved', 'Paid'] }
            }).sort({ month: -1 }).lean()
        ]);

        res.json({
            school: {
                schoolName: school?.schoolName || 'EduFlowAI School',
                address: school?.address || '',
                logo: school?.logo || null
            },
            staff: {
                name: req.user.name,
                role: req.user.role,
                employeeId: req.user.employeeId || req.user.customId || 'N/A',
                designation: req.user.designation || req.user.role,
                bankDetails: req.user.bankDetails || {}
            },
            payslips: slips
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to load your payslips' });
    }
});

module.exports = router;