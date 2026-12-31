const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const School = require('../models/School');
const User = require('../models/User');
const StaffAttendance = require('../models/StaffAttendance');
const StaffLeave = require('../models/StaffLeave');
const Substitution = require('../models/Substitution');
const Attendance = require('../models/Attendance');
const Timetable = require('../models/Timetable');
const AcademicEvent = require('../models/AcademicEvent');
const { sendPushToUsers, sendPushToSchool } = require('../utils/pushService');

const {
    protect,
    adminOnly,
    staffOnly,
    hasPermission,
    requirePermission
} = require('../middleware/authMiddleware');

const STAFF_ROLES = ['teacher', 'coordinator', 'finance', 'librarian', 'transport_incharge', 'driver'];

// Timezone-safe IST Helpers (UTC+5:30)
const getNowIST = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000);
const getTodayIST = () => getNowIST().toISOString().split('T')[0];

const parseHHMM = (hhmm, fallbackMins) => {
    if (!hhmm || !String(hhmm).includes(':')) return fallbackMins;
    const [h, m] = String(hhmm).split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return fallbackMins;
    return h * 60 + m;
};

const parseCalendarDate = (str) => {
    if (!str) return null;
    const parts = String(str).trim().split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    const [y, m, d] = parts[0] > 31 ? parts : [parts[2], parts[1], parts[0]];
    const dt = new Date(y, m - 1, d);
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
};

// Staff Off-Day Check: Sunday + Holiday only (PTM par staff aata hai!)
const checkStaffOffDay = async (schoolId, targetDateStr, sessionFilter) => {
    const [y, m, d] = targetDateStr.split('-').map(Number);
    const safeDate = new Date(y, m - 1, d);
    safeDate.setHours(0, 0, 0, 0);

    if (safeDate.getDay() === 0) {
        return { isOffDay: true, type: 'Sunday', title: 'Sunday — Weekly Off' };
    }

    const holidays = await AcademicEvent.find({
        $and: [
            { schoolId },
            sessionFilter,
            { eventType: { $regex: /holiday/i } }
        ]
    }).select('title date rawDate description').lean();

    for (const ev of holidays || []) {
        const startDt = parseCalendarDate(ev.date) || (ev.rawDate ? new Date(ev.rawDate) : null);
        if (!startDt || isNaN(startDt.getTime())) continue;
        startDt.setHours(0, 0, 0, 0);
        const durMatch = (ev.description || '').match(/Duration:\s*From\s*([\d-]+)\s*To\s*([\d-]+)/i);
        const endDt = durMatch ? (parseCalendarDate(durMatch[2]) || startDt) : startDt;
        endDt.setHours(23, 59, 59, 999);
        if (safeDate >= startDt && safeDate <= endDt) {
            return { isOffDay: true, type: 'Holiday', title: ev.title || 'School Holiday' };
        }
    }

    return { isOffDay: false, type: null, title: null };
};

// Ensure school has a per-school HMAC QR secret
const ensureSchoolQrSecret = async (schoolId) => {
    const school = await School.findById(schoolId).select('activeSession staffSettings schoolName');
    if (!school) return null;
    if (!school.staffSettings) school.staffSettings = {};
    if (!school.staffSettings.qrSecret) {
        school.staffSettings.qrSecret = crypto.randomBytes(24).toString('hex');
        await school.save();
    }
    return school;
};

const signQrWindow = (secret, schoolId, windowStep) =>
    crypto
        .createHmac('sha256', secret)
        .update(`${schoolId}:${windowStep}`)
        .digest('hex')
        .slice(0, 20);

const getSessionFilter = (activeSession) =>
    activeSession === '2026-2027'
        ? { $or: [{ session: activeSession }, { session: { $exists: false } }] }
        : { session: activeSession };

// =========================================================================
// 1. SCHOOL STAFF & QR SETTINGS (Admin Configures Cut-Offs & Rules)
// =========================================================================
router.get('/settings', protect, requirePermission('manageStaffAttendance'), async (req, res) => {
    try {
        const school = await ensureSchoolQrSecret(req.user.schoolId);
        if (!school) return res.status(404).json({ message: 'School not found' });
        const { qrSecret, ...safeSettings } = school.staffSettings.toObject ? school.staffSettings.toObject() : school.staffSettings;
        res.json({
            activeSession: school.activeSession,
            settings: safeSettings
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to load staff settings' });
    }
});

router.put('/settings', protect, adminOnly, async (req, res) => {
    try {
        const { checkInCutOff, halfDayCutOff, lateToHalfDayRatio, paidLeavesPerMonth, workingDaysPerMonth } = req.body;
        const school = await ensureSchoolQrSecret(req.user.schoolId);
        if (!school) return res.status(404).json({ message: 'School not found' });

        if (checkInCutOff) school.staffSettings.checkInCutOff = checkInCutOff;
        if (halfDayCutOff) school.staffSettings.halfDayCutOff = halfDayCutOff;
        if (lateToHalfDayRatio !== undefined) school.staffSettings.lateToHalfDayRatio = Math.max(0, Number(lateToHalfDayRatio));
        if (paidLeavesPerMonth !== undefined) school.staffSettings.paidLeavesPerMonth = Math.max(0, Number(paidLeavesPerMonth));
        if (workingDaysPerMonth !== undefined) school.staffSettings.workingDaysPerMonth = Math.max(1, Number(workingDaysPerMonth));

        await school.save();
        const { qrSecret, ...safeSettings } = school.staffSettings.toObject();
        res.json({ message: 'Staff attendance & payroll rules saved! ✅', settings: safeSettings });
    } catch (err) {
        res.status(500).json({ message: 'Failed to save staff settings' });
    }
});

// =========================================================================
// 2. DYNAMIC ROTATING QR ATTENDANCE ENGINE (45-SEC WINDOW, ZERO PROXY)
// =========================================================================
router.get('/qr/token', protect, requirePermission('manageStaffAttendance'), async (req, res) => {
    try {
        const school = await ensureSchoolQrSecret(req.user.schoolId);
        if (!school) return res.status(404).json({ message: 'School not found' });

        const windowMs = 45000; // 45 seconds rotation
        const nowMs = Date.now();
        const step = Math.floor(nowMs / windowMs);
        const expiresAt = (step + 1) * windowMs;
        const sig = signQrWindow(school.staffSettings.qrSecret, school._id.toString(), step);

        res.json({
            qrPayload: `EDUFLOW_STAFF_QR|${school._id}|${step}|${sig}`,
            expiresInSec: Math.max(1, Math.ceil((expiresAt - nowMs) / 1000)),
            expiresAt,
            checkInCutOff: school.staffSettings.checkInCutOff || '08:15',
            halfDayCutOff: school.staffSettings.halfDayCutOff || '10:30',
            schoolName: school.schoolName
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to generate QR token' });
    }
});

router.post('/qr/scan', protect, staffOnly, async (req, res) => {
    try {
        const { qrPayload } = req.body;
        if (!qrPayload || typeof qrPayload !== 'string') {
            return res.status(400).json({ message: 'Invalid QR code!' });
        }

        const parts = qrPayload.trim().split('|');
        if (parts.length !== 4 || parts[0] !== 'EDUFLOW_STAFF_QR') {
            return res.status(400).json({ message: 'Unrecognized QR format! Please scan the official EduFlowAI Staff QR.' });
        }

        const [, qrSchoolId, stepStr, sig] = parts;
        if (qrSchoolId !== req.user.schoolId.toString()) {
            return res.status(403).json({ message: 'This QR belongs to a different school!' });
        }

        const school = await ensureSchoolQrSecret(req.user.schoolId);
        if (!school) return res.status(404).json({ message: 'School not found' });

        const scannedStep = parseInt(stepStr, 10);
        const currentStep = Math.floor(Date.now() / 45000);

        // Allow current window or immediately previous window (smooth transition grace)
        if (isNaN(scannedStep) || Math.abs(currentStep - scannedStep) > 1) {
            return res.status(400).json({ message: 'QR Code expired! Please scan the fresh QR on screen.' });
        }

        const expectedSig = signQrWindow(school.staffSettings.qrSecret, qrSchoolId, scannedStep);
        if (sig !== expectedSig) {
            return res.status(400).json({ message: 'Invalid QR signature! Proxy attempt blocked.' });
        }

        const todayIST = getTodayIST();
        const activeSession = school.activeSession || '2026-2027';
        const offDay = await checkStaffOffDay(req.user.schoolId, todayIST, getSessionFilter(activeSession));
        if (offDay.isOffDay) {
            return res.status(400).json({ message: `Campus Closed: ${offDay.title}` });
        }

        const nowUTC = new Date();
        const nowIST = getNowIST();
        const nowMins = nowIST.getUTCHours() * 60 + nowIST.getUTCMinutes();
        const lateCut = parseHHMM(school.staffSettings.checkInCutOff, 8 * 60 + 15);
        const halfCut = parseHHMM(school.staffSettings.halfDayCutOff, 10 * 60 + 30);

        let record = await StaffAttendance.findOne({
            schoolId: req.user.schoolId,
            staffId: req.user._id,
            date: todayIST
        });

        // 2nd Scan of the day => Check-Out
        if (record && record.checkInTime) {
            if (record.checkOutTime) {
                return res.json({
                    action: 'ALREADY_COMPLETED',
                    message: 'Check-In & Check-Out already recorded for today! ✅',
                    record
                });
            }
            const minsSinceCheckIn = (nowUTC - new Date(record.checkInTime)) / 60000;
            if (minsSinceCheckIn < 5) {
                return res.json({
                    action: 'ALREADY_CHECKED_IN',
                    message: `Already checked in as ${record.status}! Scan again at departure for Check-Out.`,
                    record
                });
            }
            record.checkOutTime = nowUTC;
            await record.save();
            return res.json({
                action: 'CHECK_OUT',
                message: 'Check-Out recorded successfully! Have a great evening. 👋',
                record
            });
        }

        // 1st Scan of the day => Auto-classify Present / Late / Half-Day
        const computedStatus = nowMins > halfCut
            ? 'Half-Day'
            : nowMins > lateCut
                ? 'Late'
                : 'Present';

        if (record) {
            record.status = computedStatus;
            record.checkInTime = nowUTC;
            record.markedVia = 'QR';
            record.markedBy = req.user._id;
            await record.save();
        } else {
            record = await StaffAttendance.create({
                schoolId: req.user.schoolId,
                staffId: req.user._id,
                date: todayIST,
                session: activeSession,
                status: computedStatus,
                checkInTime: nowUTC,
                markedVia: 'QR',
                markedBy: req.user._id
            });
        }

        res.status(201).json({
            action: 'CHECK_IN',
            status: computedStatus,
            message: `Check-In Successful! Marked as ${computedStatus}. ✅`,
            record
        });
    } catch (err) {
        console.error('QR_SCAN_ERROR:', err);
        res.status(500).json({ message: 'Failed to process QR scan' });
    }
});

// =========================================================================
// 3. STAFF ATTENDANCE REGISTER (MANUAL + LIVE SHEET, SELF-EDIT LOCKED)
// =========================================================================
router.get('/attendance/sheet', protect, requirePermission('manageStaffAttendance'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const targetDate = req.query.date || getTodayIST();
        const school = await School.findById(schoolId).select('activeSession staffSettings');
        const activeSession = school?.activeSession || '2026-2027';

        const [staffMembers, records, approvedLeaves, offDayInfo] = await Promise.all([
            User.find({
                schoolId,
                role: { $in: STAFF_ROLES },
                status: { $nin: ['Left', 'Alumni'] }
            })
                .select('name role employeeId customId phone avatar assignedClass designation')
                .sort({ role: 1, name: 1 })
                .lean(),
            StaffAttendance.find({ schoolId, date: targetDate })
                .populate('markedBy', 'name role')
                .lean(),
            StaffLeave.find({
                schoolId,
                status: 'Approved',
                fromDate: { $lte: targetDate },
                toDate: { $gte: targetDate }
            }).lean(),
            checkStaffOffDay(schoolId, targetDate, getSessionFilter(activeSession))
        ]);

        const recordByStaff = {};
        records.forEach((r) => { recordByStaff[r.staffId.toString()] = r; });

        const leaveByStaff = {};
        approvedLeaves.forEach((l) => { leaveByStaff[l.staffId.toString()] = l; });

        const isAdmin = req.user.role === 'admin';
        const selfId = req.user._id.toString();

        const sheet = staffMembers.map((st) => {
            const sid = st._id.toString();
            const rec = recordByStaff[sid] || null;
            const lv = leaveByStaff[sid] || null;
            const isSelfLocked = !isAdmin && sid === selfId;

            let status = rec?.status || (lv ? (lv.isPaid ? 'Paid Leave' : 'Unpaid Leave') : null);
            return {
                staffId: sid,
                name: st.name,
                role: st.role,
                employeeId: st.employeeId || st.customId || 'N/A',
                phone: st.phone || '',
                avatar: st.avatar,
                assignedClass: st.assignedClass || null,
                designation: st.designation || '',
                status: status || 'Not Marked',
                isMarked: Boolean(rec || lv),
                checkInTime: rec?.checkInTime || null,
                checkOutTime: rec?.checkOutTime || null,
                markedVia: rec?.markedVia || (lv ? 'LeaveAuto' : null),
                remarks: rec?.remarks || (lv ? `${lv.leaveType}: ${lv.reason}` : ''),
                onApprovedLeave: Boolean(lv),
                isSelfLocked // UI will show lock badge for Coordinator's own row
            };
        });

        const summary = {
            totalStaff: sheet.length,
            present: sheet.filter((s) => s.status === 'Present').length,
            late: sheet.filter((s) => s.status === 'Late').length,
            halfDay: sheet.filter((s) => s.status === 'Half-Day').length,
            absent: sheet.filter((s) => s.status === 'Absent').length,
            onLeave: sheet.filter((s) => s.status === 'Paid Leave' || s.status === 'Unpaid Leave').length,
            notMarked: sheet.filter((s) => s.status === 'Not Marked').length
        };

        res.json({
            date: targetDate,
            todayIST: getTodayIST(),
            session: activeSession,
            offDayInfo,
            summary,
            sheet
        });
    } catch (err) {
        console.error('STAFF_SHEET_ERROR:', err);
        res.status(500).json({ message: 'Failed to load staff attendance sheet' });
    }
});

router.post('/attendance/mark', protect, requirePermission('manageStaffAttendance'), async (req, res) => {
    try {
        const { date, records } = req.body;
        const targetDate = date || getTodayIST();
        if (!Array.isArray(records) || records.length === 0) {
            return res.status(400).json({ message: 'No attendance records provided.' });
        }
        if (targetDate > getTodayIST()) {
            return res.status(400).json({ message: 'Cannot mark staff attendance for future dates.' });
        }

        const school = await School.findById(req.user.schoolId).select('activeSession');
        const activeSession = school?.activeSession || '2026-2027';
        const offDay = await checkStaffOffDay(req.user.schoolId, targetDate, getSessionFilter(activeSession));
        if (offDay.isOffDay) {
            return res.status(400).json({ message: `Attendance locked: ${offDay.title}` });
        }

        const isAdmin = req.user.role === 'admin';
        const selfId = req.user._id.toString();
        let updatedCount = 0;
        let skippedSelf = false;

        const notifiedStaff = [];

        for (const item of records) {
            if (!item.staffId || !item.status || item.status === 'Not Marked') continue;

            // 🔥 STRICT SELF-EDIT LOCK: Non-Admin cannot manually mark/edit their own attendance 🔥
            if (!isAdmin && String(item.staffId) === selfId) {
                skippedSelf = true;
                continue;
            }

            await StaffAttendance.findOneAndUpdate(
                { schoolId: req.user.schoolId, staffId: item.staffId, date: targetDate },
                {
                    $set: {
                        session: activeSession,
                        status: item.status,
                        remarks: item.remarks || '',
                        markedBy: req.user._id,
                        markedVia: 'Manual'
                    }
                },
                { upsert: true, new: true }
            );
            updatedCount++;
            notifiedStaff.push({ staffId: item.staffId, status: item.status });
        }

        // 🔔 Notify staff when today's attendance is marked manually
        if (targetDate === getTodayIST() && notifiedStaff.length > 0) {
            const byStatus = {};
            notifiedStaff.forEach(({ staffId, status }) => {
                if (!byStatus[status]) byStatus[status] = [];
                byStatus[status].push(staffId);
            });
            Object.entries(byStatus).forEach(([status, ids]) => {
                sendPushToUsers(ids, {
                    title: 'Staff Attendance Updated ✅',
                    body: `Your attendance for today (${targetDate}) has been marked as ${status}.`,
                    route: '/staff/my-attendance',
                    type: 'STAFF_ATTENDANCE'
                });
            });
        }

        res.json({
            message: skippedSelf
                ? `Saved ${updatedCount} staff record(s). (Your own row requires Admin or QR Check-In)`
                : `Staff attendance saved for ${updatedCount} member(s)! ✅`,
            updatedCount,
            skippedSelf
        });
    } catch (err) {
        console.error('STAFF_MARK_ERROR:', err);
        res.status(500).json({ message: 'Failed to save staff attendance' });
    }
});

// Personal Staff Attendance History (For Teacher / Coordinator / Finance / Driver / Librarian)
router.get('/attendance/my-history', protect, staffOnly, async (req, res) => {
    try {
        const month = req.query.month || getTodayIST().slice(0, 7); // YYYY-MM
        const records = await StaffAttendance.find({
            schoolId: req.user.schoolId,
            staffId: req.user._id,
            date: { $regex: `^${month}` }
        }).sort({ date: -1 }).lean();

        const todayRecord = records.find((r) => r.date === getTodayIST()) || null;

        res.json({
            month,
            todayIST: getTodayIST(),
            todayRecord,
            summary: {
                present: records.filter((r) => r.status === 'Present').length,
                late: records.filter((r) => r.status === 'Late').length,
                halfDay: records.filter((r) => r.status === 'Half-Day').length,
                absent: records.filter((r) => r.status === 'Absent').length,
                paidLeave: records.filter((r) => r.status === 'Paid Leave').length,
                unpaidLeave: records.filter((r) => r.status === 'Unpaid Leave').length
            },
            records
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to load your attendance history' });
    }
});

// =========================================================================
// 4. STAFF LEAVE REQUESTS (WITH SELF-APPROVAL LOCK)
// =========================================================================
router.post('/leaves/apply', protect, staffOnly, async (req, res) => {
    try {
        const { leaveType, fromDate, toDate, reason } = req.body;
        if (!fromDate || !reason?.trim()) {
            return res.status(400).json({ message: 'From Date and Reason are required.' });
        }

        const end = toDate || fromDate;
        const startDt = new Date(`${fromDate}T00:00:00`);
        const endDt = new Date(`${end}T00:00:00`);
        if (endDt < startDt) {
            return res.status(400).json({ message: 'To Date cannot be before From Date.' });
        }

        const totalDays = leaveType === 'Half Day'
            ? 0.5
            : Math.round((endDt - startDt) / (1000 * 60 * 60 * 24)) + 1;

        const school = await School.findById(req.user.schoolId).select('activeSession');
        const activeSession = school?.activeSession || '2026-2027';

        // Every staff leave request requires Principal / School Admin approval
        const requiresAdminApproval = true;

        const leave = await StaffLeave.create({
            schoolId: req.user.schoolId,
            staffId: req.user._id,
            session: activeSession,
            leaveType: leaveType || 'Casual Leave',
            isPaid: leaveType !== 'Unpaid',
            fromDate,
            toDate: end,
            totalDays,
            reason: reason.trim(),
            requiresAdminApproval
        });

        const dateRange = end !== fromDate ? `${fromDate} to ${end}` : fromDate;
        sendPushToSchool(req.user.schoolId, ['admin'], {
            title: 'New Staff Leave Request 📄',
            body: `${req.user.name} (${req.user.role}) applied for ${leaveType || 'Casual Leave'} (${dateRange}).`,
            route: '/admin/staff-leaves',
            type: 'STAFF_LEAVE_APPLIED',
            data: { leaveId: leave._id }
        });

        res.status(201).json({
            message: 'Leave application sent to School Admin for approval! ✅',
            leave
        });
    } catch (err) {
        console.error('STAFF_LEAVE_APPLY_ERROR:', err);
        res.status(500).json({ message: 'Failed to submit leave request' });
    }
});

router.get('/leaves/list', protect, staffOnly, async (req, res) => {
    try {
        const isAdmin = req.user.role === 'admin';
        const canManage = hasPermission(req.user, 'manageStaffAttendance');
        const scope = req.query.scope; // 'my' | 'all'

        let filter = { schoolId: req.user.schoolId };
        if (scope === 'my' || (!isAdmin && !canManage)) {
            filter.staffId = req.user._id;
        } else if (!isAdmin && canManage) {
            // Coordinator sees everyone's leaves (marks own leaves as admin-only)
        }

        const leaves = await StaffLeave.find(filter)
            .populate('staffId', 'name role employeeId avatar assignedClass phone')
            .populate('reviewedBy', 'name role')
            .sort({ createdAt: -1 })
            .lean();

        const selfId = req.user._id.toString();
        const formatted = leaves.map((l) => {
            const applicantId = l.staffId?._id?.toString();
            const canApprove =
                l.status === 'Pending' &&
                applicantId !== selfId &&
                isAdmin;
            return { ...l, requiresAdminApproval: true, canApprove };
        });

        res.json(formatted);
    } catch (err) {
        res.status(500).json({ message: 'Failed to load staff leaves' });
    }
});

router.put('/leaves/review/:id', protect, adminOnly, async (req, res) => {
    try {
        const { status, reviewNote, isPaid } = req.body;
        if (!['Approved', 'Rejected'].includes(status)) {
            return res.status(400).json({ message: 'Status must be Approved or Rejected.' });
        }

        const leave = await StaffLeave.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!leave) return res.status(404).json({ message: 'Leave request not found.' });

        // 🔥 STRICT SELF-APPROVAL LOCK 🔥
        if (leave.staffId.toString() === req.user._id.toString()) {
            return res.status(403).json({ message: 'Security Lock: You cannot approve or reject your own leave!' });
        }

        if (leave.requiresAdminApproval && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only School Admin / Principal can approve this leave request.' });
        }

        leave.status = status;
        leave.reviewedBy = req.user._id;
        leave.reviewNote = reviewNote || '';
        leave.reviewedAt = new Date();
        if (isPaid !== undefined) leave.isPaid = Boolean(isPaid);
        await leave.save();

        // Auto-sync into StaffAttendance for every date in range when Approved
        if (status === 'Approved') {
            const cursor = new Date(`${leave.fromDate}T00:00:00`);
            const endDt = new Date(`${leave.toDate}T00:00:00`);
            const attStatus = leave.leaveType === 'Half Day'
                ? 'Half-Day'
                : leave.isPaid
                    ? 'Paid Leave'
                    : 'Unpaid Leave';

            let guard = 0;
            while (cursor <= endDt && guard < 45) {
                if (cursor.getDay() !== 0) {
                    const y = cursor.getFullYear();
                    const m = String(cursor.getMonth() + 1).padStart(2, '0');
                    const d = String(cursor.getDate()).padStart(2, '0');
                    const dateStr = `${y}-${m}-${d}`;

                    await StaffAttendance.findOneAndUpdate(
                        { schoolId: req.user.schoolId, staffId: leave.staffId, date: dateStr },
                        {
                            $set: {
                                session: leave.session,
                                status: attStatus,
                                markedVia: 'LeaveAuto',
                                markedBy: req.user._id,
                                remarks: `${leave.leaveType}: ${leave.reason}`
                            }
                        },
                        { upsert: true }
                    );
                }
                cursor.setDate(cursor.getDate() + 1);
                guard++;
            }
        }

        const isApproved = status === 'Approved';
        const dateRange = leave.toDate && leave.toDate !== leave.fromDate
            ? `${leave.fromDate} to ${leave.toDate}`
            : leave.fromDate;
        sendPushToUsers([leave.staffId], {
            title: isApproved ? 'Leave Approved ✅' : 'Leave Rejected ❌',
            body: `Your ${leave.leaveType} (${dateRange}) has been ${status.toLowerCase()}.${reviewNote ? ` Note: ${String(reviewNote).slice(0, 90)}` : ''}`,
            route: '/staff/leaves',
            type: 'STAFF_LEAVE_REVIEWED',
            data: { leaveId: leave._id, status }
        });

        res.json({ message: `Leave ${status} successfully! ✅`, leave });
    } catch (err) {
        console.error('STAFF_LEAVE_REVIEW_ERROR:', err);
        res.status(500).json({ message: 'Failed to review leave' });
    }
});

// =========================================================================
// 5. MORNING ARRANGEMENT (SUBSTITUTION) ENGINE
// =========================================================================
router.get('/arrangements/suggestions', protect, requirePermission('manageArrangements'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const targetDate = req.query.date || getTodayIST();
        const [y, m, d] = targetDate.split('-').map(Number);
        const dayName = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long' });

        const [teachers, staffAtts, timetables, existingSubs] = await Promise.all([
            User.find({
                schoolId,
                role: { $in: ['teacher', 'coordinator'] },
                status: { $nin: ['Left', 'Alumni'] }
            }).select('name employeeId subjects assignedClass avatar phone').lean(),
            StaffAttendance.find({ schoolId, date: targetDate }).lean(),
            Timetable.find({ schoolId }).lean(),
            Substitution.find({ schoolId, date: targetDate }).lean()
        ]);

        const attByStaff = {};
        staffAtts.forEach((a) => { attByStaff[a.staffId.toString()] = a.status; });

        const teacherById = {};
        const teacherByEmpId = {};
        const teacherByName = {};
        teachers.forEach((t) => {
            teacherById[t._id.toString()] = t;
            if (t.employeeId) teacherByEmpId[t.employeeId.trim().toUpperCase()] = t;
            if (t.name) teacherByName[t.name.trim().toLowerCase()] = t;
        });

        const resolveTeacher = (period) => {
            if (period.teacherId && teacherById[period.teacherId.toString()]) {
                return teacherById[period.teacherId.toString()];
            }
            if (period.teacherEmpId && teacherByEmpId[String(period.teacherEmpId).trim().toUpperCase()]) {
                return teacherByEmpId[String(period.teacherEmpId).trim().toUpperCase()];
            }
            if (period.teacherName && teacherByName[String(period.teacherName).trim().toLowerCase()]) {
                return teacherByName[String(period.teacherName).trim().toLowerCase()];
            }
            return null;
        };

        const absentStatuses = new Set(['Absent', 'Paid Leave', 'Unpaid Leave']);
        const absentTeacherIds = new Set(
            teachers
                .filter((t) => absentStatuses.has(attByStaff[t._id.toString()]))
                .map((t) => t._id.toString())
        );

        // Map busy teachers per time-slot (startTime)
        const busyBySlot = {}; // startTime -> Set(teacherId)
        const neededSlots = [];

        (timetables || []).forEach((tt) => {
            const dayObj = (tt.schedule || []).find(
                (s) => String(s.day || '').toLowerCase() === dayName.toLowerCase()
            );
            if (!dayObj || !Array.isArray(dayObj.periods)) return;

            dayObj.periods.forEach((p, idx) => {
                const sub = String(p.subject || '').trim().toUpperCase();
                if (!sub || sub === 'BREAK') return;

                const matchedTeacher = resolveTeacher(p);
                if (!matchedTeacher) return;

                const tid = matchedTeacher._id.toString();
                const slotKey = String(p.startTime || '').trim();
                if (!busyBySlot[slotKey]) busyBySlot[slotKey] = new Set();
                busyBySlot[slotKey].add(tid);

                if (absentTeacherIds.has(tid)) {
                    neededSlots.push({
                        grade: tt.grade,
                        periodIndex: idx + 1,
                        startTime: p.startTime,
                        endTime: p.endTime,
                        subject: p.subject,
                        room: p.room || '',
                        absentTeacherId: tid,
                        absentTeacherName: matchedTeacher.name,
                        absentStatus: attByStaff[tid]
                    });
                }
            });
        });

        // Also mark teachers already assigned to another substitution in that slot as busy
        const subLookup = {};
        existingSubs.forEach((s) => {
            const slotKey = String(s.startTime || '').trim();
            if (!busyBySlot[slotKey]) busyBySlot[slotKey] = new Set();
            busyBySlot[slotKey].add(s.substituteTeacherId.toString());
            subLookup[`${s.grade}|${slotKey}`] = s;
        });

        const availableTeachers = teachers.filter((t) => {
            const st = attByStaff[t._id.toString()];
            return !absentStatuses.has(st); // Present, Late, Half-Day, or unmarked
        });

        const slotsWithSuggestions = neededSlots.map((slot) => {
            const slotKey = String(slot.startTime || '').trim();
            const busySet = busyBySlot[slotKey] || new Set();
            const assigned = subLookup[`${slot.grade}|${slotKey}`] || null;

            const freeTeachers = availableTeachers
                .filter((t) => !busySet.has(t._id.toString()))
                .map((t) => {
                    const teachesSubject = (t.subjects || []).some(
                        (s) => String(s).toLowerCase() === String(slot.subject || '').toLowerCase()
                    );
                    return {
                        _id: t._id,
                        name: t.name,
                        employeeId: t.employeeId || '',
                        subjects: t.subjects || [],
                        attendanceStatus: attByStaff[t._id.toString()] || 'Not Marked',
                        teachesSubject
                    };
                })
                .sort((a, b) => Number(b.teachesSubject) - Number(a.teachesSubject));

            return { ...slot, assigned, freeTeachers };
        });

        res.json({
            date: targetDate,
            dayName,
            absentTeachersCount: absentTeacherIds.size,
            totalPeriodsNeeded: slotsWithSuggestions.length,
            assignedCount: slotsWithSuggestions.filter((s) => s.assigned).length,
            slots: slotsWithSuggestions
        });
    } catch (err) {
        console.error('ARRANGEMENT_SUGGEST_ERROR:', err);
        res.status(500).json({ message: 'Failed to compile arrangement board' });
    }
});

router.post('/arrangements/assign', protect, requirePermission('manageArrangements'), async (req, res) => {
    try {
        const {
            date, grade, periodIndex, startTime, endTime, subject, room,
            absentTeacherId, substituteTeacherId, notes
        } = req.body;

        const targetDate = date || getTodayIST();
        if (!grade || !startTime || !absentTeacherId || !substituteTeacherId) {
            return res.status(400).json({ message: 'Class, Time, Absent Teacher & Substitute Teacher are required.' });
        }

        const [absentTeacher, subTeacher, school] = await Promise.all([
            User.findById(absentTeacherId).select('name'),
            User.findById(substituteTeacherId).select('name'),
            School.findById(req.user.schoolId).select('activeSession')
        ]);

        const arrangement = await Substitution.findOneAndUpdate(
            { schoolId: req.user.schoolId, date: targetDate, grade, startTime },
            {
                $set: {
                    session: school?.activeSession || '2026-2027',
                    periodIndex: periodIndex || 0,
                    endTime: endTime || '',
                    subject: subject || '',
                    room: room || '',
                    absentTeacherId,
                    absentTeacherName: absentTeacher?.name || '',
                    substituteTeacherId,
                    substituteTeacherName: subTeacher?.name || '',
                    assignedBy: req.user._id,
                    status: 'Assigned',
                    notes: notes || ''
                }
            },
            { upsert: true, new: true }
        );

        sendPushToUsers([substituteTeacherId], {
            title: 'Arrangement Duty Assigned 🔔',
            body: `Class ${grade}${subject ? ` (${subject})` : ''} at ${startTime}${endTime ? ` - ${endTime}` : ''}${absentTeacher?.name ? ` for ${absentTeacher.name}` : ''}${room ? ` • Room ${room}` : ''}.`,
            route: '/staff/my-arrangements',
            type: 'ARRANGEMENT_ASSIGNED',
            channelId: 'eduflow_urgent',
            data: { arrangementId: arrangement._id, date: targetDate }
        });

        res.status(201).json({
            message: `Arrangement assigned to ${subTeacher?.name || 'Teacher'} for Class ${grade}! ✅`,
            arrangement
        });
    } catch (err) {
        console.error('ARRANGEMENT_ASSIGN_ERROR:', err);
        res.status(500).json({ message: 'Failed to assign arrangement' });
    }
});

router.delete('/arrangements/:id', protect, requirePermission('manageArrangements'), async (req, res) => {
    try {
        await Substitution.findOneAndDelete({ _id: req.params.id, schoolId: req.user.schoolId });
        res.json({ message: 'Arrangement removed 🗑️' });
    } catch (err) {
        res.status(500).json({ message: 'Failed to remove arrangement' });
    }
});

// Teacher's Own Substitution Duties for Today
router.get('/arrangements/my-duties', protect, staffOnly, async (req, res) => {
    try {
        const targetDate = req.query.date || getTodayIST();
        const duties = await Substitution.find({
            schoolId: req.user.schoolId,
            date: targetDate,
            substituteTeacherId: req.user._id
        }).sort({ startTime: 1 }).lean();

        res.json({ date: targetDate, duties });
    } catch (err) {
        res.status(500).json({ message: 'Failed to load your arrangement duties' });
    }
});

// =========================================================================
// 6. COORDINATOR HOME LIVE SNAPSHOT
// =========================================================================
router.get('/coordinator/home-summary', protect, staffOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const todayIST = getTodayIST();
        const school = await School.findById(schoolId).select('activeSession schoolName');
        const activeSession = school?.activeSession || '2026-2027';
        const sessionFilter = getSessionFilter(activeSession);

        // Determine classes in this coordinator/user's wing scope
        const allGrades = (await User.distinct('grade', {
            schoolId,
            role: 'student',
            status: { $nin: ['Left', 'Alumni'] }
        })).filter(Boolean).sort();

        const rawAllowed = Array.isArray(req.user.allowedClasses) ? req.user.allowedClasses : [];
        const scopedGrades = (rawAllowed.length === 0 || rawAllowed.includes('ALL'))
            ? allGrades
            : allGrades.filter((g) => rawAllowed.map((x) => x.toUpperCase()).includes(g.toUpperCase()));

        const [totalStaff, todayStaffAtt, todayStudentAtt, pendingStaffLeaves, todaySubs, offDayInfo] = await Promise.all([
            User.countDocuments({
                schoolId,
                role: { $in: STAFF_ROLES },
                status: { $nin: ['Left', 'Alumni'] }
            }),
            StaffAttendance.find({ schoolId, date: todayIST }).lean(),
            Attendance.find({ schoolId, date: todayIST, ...sessionFilter }).select('grade records').lean(),
            StaffLeave.countDocuments({ schoolId, status: 'Pending', staffId: { $ne: req.user._id } }),
            Substitution.countDocuments({ schoolId, date: todayIST }),
            checkStaffOffDay(schoolId, todayIST, sessionFilter)
        ]);

        const markedGradeSet = new Set(
            todayStudentAtt
                .filter((a) => Array.isArray(a.records) && a.records.length > 0)
                .map((a) => String(a.grade).toUpperCase())
        );
        const unmarkedClasses = scopedGrades.filter((g) => !markedGradeSet.has(g.toUpperCase()));

        res.json({
            date: todayIST,
            session: activeSession,
            offDayInfo,
            scopeClasses: scopedGrades,
            staff: {
                total: totalStaff,
                present: todayStaffAtt.filter((r) => r.status === 'Present').length,
                late: todayStaffAtt.filter((r) => r.status === 'Late').length,
                halfDay: todayStaffAtt.filter((r) => r.status === 'Half-Day').length,
                absent: todayStaffAtt.filter((r) => r.status === 'Absent').length,
                onLeave: todayStaffAtt.filter((r) => r.status === 'Paid Leave' || r.status === 'Unpaid Leave').length,
                marked: todayStaffAtt.length
            },
            studentClasses: {
                total: scopedGrades.length,
                marked: scopedGrades.length - unmarkedClasses.length,
                unmarkedClasses
            },
            pendingStaffLeaves,
            todayArrangementsCount: todaySubs,
            permissions: req.user.permissions || {}
        });
    } catch (err) {
        console.error('COORDINATOR_HOME_ERROR:', err);
        res.status(500).json({ message: 'Failed to compile coordinator summary' });
    }
});

module.exports = router;