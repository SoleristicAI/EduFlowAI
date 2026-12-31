const express = require('express');
const router = express.Router();
const School = require('../models/School');
const Attendance = require('../models/Attendance');
const User = require('../models/User');
const LeaveRequest = require('../models/LeaveRequest');
const { protect, teacherOnly, adminOnly, hasPermission} = require('../middleware/authMiddleware');
const { getMyClassList } = require('../controllers/attendanceController');
const { sendPushToUsers } = require('../utils/pushService');

const AcademicEvent = require('../models/AcademicEvent');

const parseCalendarDate = (str) => {
    if (!str) return null;
    const parts = String(str).trim().split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    let y, m, d;
    if (parts[0] > 31) {
        [y, m, d] = parts; // YYYY-MM-DD
    } else {
        [d, m, y] = parts; // DD-MM-YYYY
    }
    const dt = new Date(y, m - 1, d);
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
};

const formatYMD = (dt) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

const getSessionBlockedEvents = async (schoolId, sessionFilter) => {
    const events = await AcademicEvent.find({
        $and: [
            { schoolId },
            sessionFilter,
            {
                $or: [
                    { eventType: { $regex: /holiday|ptm/i } },
                    { title: { $regex: /\bptm\b|parent[\s-]*teacher/i } }
                ]
            }
        ]
    }).select('title eventType date rawDate description').lean();

    const blockedDatesMap = {};

    (events || []).forEach((ev) => {
        const startDt = parseCalendarDate(ev.date) || (ev.rawDate ? new Date(ev.rawDate) : null);
        if (!startDt || isNaN(startDt.getTime())) return;
        startDt.setHours(0, 0, 0, 0);

        const durMatch = (ev.description || '').match(/Duration:\s*From\s*([\d-]+)\s*To\s*([\d-]+)/i);
        const endDt = durMatch ? (parseCalendarDate(durMatch[2]) || startDt) : startDt;
        endDt.setHours(0, 0, 0, 0);

        const isPTM = /ptm/i.test(ev.eventType || '') || /\bptm\b|parent[\s-]*teacher/i.test(ev.title || '');
        const type = isPTM ? 'PTM' : 'Holiday';
        const cleanReason = (ev.description || '')
            .replace(/\|?\s*Duration:\s*From\s*[\d-]+\s*To\s*[\d-]+/i, '')
            .trim();

        const cursor = new Date(startDt);
        let guard = 0;
        while (cursor <= endDt && guard < 90) {
            const key = formatYMD(cursor);
            blockedDatesMap[key] = {
                date: key,
                type,
                title: ev.title || (type === 'PTM' ? 'Parent-Teacher Meeting (PTM)' : 'School Holiday'),
                reason: cleanReason || (type === 'PTM'
                    ? 'Scheduled PTM day. Regular class attendance is paused.'
                    : 'Declared school holiday as per Academic Calendar.')
            };
            cursor.setDate(cursor.getDate() + 1);
            guard++;
        }
    });

    return blockedDatesMap;
};

const checkAttendanceOffDay = async (schoolId, targetDateStr, sessionFilter) => {
    const blockedDatesMap = await getSessionBlockedEvents(schoolId, sessionFilter);
    const blockedDates = Object.values(blockedDatesMap);

    if (!targetDateStr) {
        return {
            offDayInfo: { isOffDay: false, type: null, title: null, reason: null },
            blockedDates
        };
    }

    const matched = blockedDatesMap[targetDateStr];
    if (matched) {
        return {
            offDayInfo: {
                isOffDay: true,
                type: matched.type,
                title: matched.title,
                reason: matched.reason
            },
            blockedDates
        };
    }

    const [y, m, d] = targetDateStr.split('-').map(Number);
    const safeDate = new Date(y, m - 1, d);
    if (!isNaN(safeDate.getTime()) && safeDate.getDay() === 0) {
        return {
            offDayInfo: {
                isOffDay: true,
                type: 'Sunday',
                title: 'Sunday — Weekly Off',
                reason: 'School is closed on Sunday. Attendance cannot be marked.'
            },
            blockedDates
        };
    }

    return {
        offDayInfo: { isOffDay: false, type: null, title: null, reason: null },
        blockedDates
    };
};

router.get('/my-students', protect, async (req, res) => {
    try {
        const { date, grade: requestedGrade } = req.query;
        const canProxy = hasPermission(req.user, 'proxyAttendance');

        const isFaculty = ['teacher', 'coordinator'].includes(req.user.role);
        if (!isFaculty && !canProxy) {
            return res.status(403).json({ message: 'Access denied for attendance register.' });
        }

        const ownClass = req.user.assignedClass ? String(req.user.assignedClass).trim() : null;

        // Available classes for class switcher dropdown (own assignedClass hamesha included rahegi)
        let availableClasses = [];
        if (canProxy) {
            const allGrades = (await User.distinct('grade', {
                schoolId: req.user.schoolId,
                role: 'student',
                status: { $nin: ['Left', 'Alumni'] }
            })).filter(Boolean).sort();

            const allowed = Array.isArray(req.user.allowedClasses) ? req.user.allowedClasses : [];
            availableClasses = (allowed.length === 0 || allowed.includes('ALL'))
                ? allGrades
                : allGrades.filter(g => allowed.map(a => a.toUpperCase()).includes(g.toUpperCase()));

            if (ownClass && !availableClasses.some(g => g.toUpperCase() === ownClass.toUpperCase())) {
                availableClasses = [ownClass, ...availableClasses];
            }
        } else if (ownClass) {
            availableClasses = [ownClass];
        }

        let targetClass = ownClass;
        let isProxyMode = false;

        if (requestedGrade) {
            const reqUpper = String(requestedGrade).trim().toUpperCase();
            if (ownClass && reqUpper === ownClass.toUpperCase()) {
                targetClass = ownClass;
                isProxyMode = false;
            } else if (canProxy) {
                const matched = availableClasses.find(g => g.toUpperCase() === reqUpper);
                if (!matched) {
                    return res.status(403).json({ message: `You do not have proxy access for Class ${requestedGrade}` });
                }
                targetClass = matched;
                isProxyMode = true;
            } else {
                return res.status(403).json({ message: 'You can only view attendance for your assigned class.' });
            }
        } else if (!targetClass && canProxy && availableClasses.length > 0) {
            targetClass = availableClasses[0];
            isProxyMode = true;
        }

        const assignedClass = targetClass;
        if (!assignedClass) {
            return res.status(404).json({ message: 'No class assigned to you!' });
        }

        // 🔥 MAGIC: Fetch Boundary Date for Teacher 🔥
       const school = await School.findById(req.user.schoolId).select('sessionStartDate activeSession');
        const currentSession = school?.activeSession || '2026-2027';
        const sessionFilter = currentSession === '2026-2027'
            ? { $or: [{ session: currentSession }, { session: { $exists: false } }] }
            : { session: currentSession };

        const { offDayInfo, blockedDates } = await checkAttendanceOffDay(
            req.user.schoolId,
            date,
            sessionFilter
        );

        const students = await User.find({
            role: 'student',
            grade: assignedClass,
            schoolId: req.user.schoolId,
            status: { $nin: ['Left', 'Alumni'] }
        }).select('name email enrollmentNo grade avatar');

        let approvedLeaves = [];

        if (date) {
            const targetDateObj = new Date(date);
            targetDateObj.setHours(0, 0, 0, 0);

            const leaves = await LeaveRequest.find({
                schoolId: req.user.schoolId, status: { $in: ['Approved', 'Confirmed'] }
            });

            approvedLeaves = leaves.filter(leave => {
                const from = new Date(leave.fromDate);
                from.setHours(0, 0, 0, 0);
                const to = leave.toDate ? new Date(leave.toDate) : new Date(from);
                to.setHours(23, 59, 59, 999);
                return targetDateObj >= from && targetDateObj <= to;
            }).map(leave => leave.student.toString());
        }

        const studentsWithLeave = students.map(st => ({
            ...st.toObject(),
            onLeave: approvedLeaves.includes(st._id.toString())
        }));

        res.json({ 
            students: studentsWithLeave, 
            assignedClass,
            sessionStartDate: school?.sessionStartDate || null,
            offDayInfo,
            availableClasses, canProxy, isProxyMode,
            blockedDates
        });
    } catch (error) {
        console.error("My Students Error:", error);
        res.status(500).json({ message: 'Neural Sync Error' });
    }
});

router.post('/mark', protect, async (req, res) => {
    const { grade, date, records } = req.body;
    try {
        const canProxy = hasPermission(req.user, 'proxyAttendance');
        const isOwnClass = Boolean(
            req.user.assignedClass &&
            grade &&
            req.user.assignedClass.toUpperCase() === String(grade).trim().toUpperCase()
        );

        if (!isOwnClass) {
            if (!canProxy) {
                return res.status(403).json({ message: 'You can only mark attendance for your assigned class.' });
            }
            const allowed = Array.isArray(req.user.allowedClasses) ? req.user.allowedClasses : [];
            if (
                allowed.length > 0 &&
                !allowed.includes('ALL') &&
                !allowed.map(a => a.toUpperCase()).includes(String(grade).trim().toUpperCase())
            ) {
                return res.status(403).json({ message: `Class ${grade} is outside your assigned wing scope.` });
            }
        }

        // 🔥 MAGIC: Get Current Session automatically 🔥
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const currentSession = school ? school.activeSession : '2025-2026';
        const sessionFilter = currentSession === '2026-2027'
            ? { $or: [{ session: currentSession }, { session: { $exists: false } }] }
            : { session: currentSession };

        const { offDayInfo } = await checkAttendanceOffDay(req.user.schoolId, date, sessionFilter);
        if (offDayInfo.isOffDay) {
            return res.status(400).json({
                message: `Attendance locked: ${offDayInfo.title} (${offDayInfo.type})`
            });
        }

        const entryMode = isOwnClass ? 'ClassTeacher' : 'ProxyRegister';

        let attendance = await Attendance.findOne({
            grade, date, schoolId: req.user.schoolId, session: currentSession
        });

        if (attendance) {
            attendance.records = records;
            attendance.teacher = req.user._id;
            attendance.markedBy = req.user._id;
            attendance.entryMode = entryMode;
            await attendance.save();
        } else {
            attendance = await Attendance.create({
                schoolId: req.user.schoolId,
                teacher: req.user._id,
                markedBy: req.user._id,
                entryMode,
                grade, date, records,
                session: currentSession // Save with session tag
            });
        }

    // 🔔 Fire-and-Forget Push Notifications (Today's Attendance Only)
        const todayIST = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];
        if (date === todayIST && Array.isArray(records) && records.length > 0) {
            const presentIds = [];
            const lateIds = [];
            const absentIds = [];

            records.forEach((r) => {
                const sid = r.studentId || r.student;
                if (!sid) return;
                if (r.status === 'Absent') absentIds.push(sid);
                else if (r.status === 'Late') lateIds.push(sid);
                else if (r.status === 'Present') presentIds.push(sid);
            });

            if (presentIds.length > 0) {
                sendPushToUsers(presentIds, {
                    title: 'Attendance Marked ✅',
                    body: `Your attendance for Class ${grade} is marked Present today (${date}).`,
                    route: '/attendance',
                    type: 'ATTENDANCE_PRESENT'
                });
            }
            if (lateIds.length > 0) {
                sendPushToUsers(lateIds, {
                    title: 'Late Arrival Marked ⏰',
                    body: `Your attendance for Class ${grade} is marked Late today (${date}).`,
                    route: '/attendance',
                    type: 'ATTENDANCE_LATE'
                });
            }
            if (absentIds.length > 0) {
                sendPushToUsers(absentIds, {
                    title: 'Absent Alert ⚠️',
                    body: `Your child has been marked Absent today (${date}). If your child is in school, please contact the Class Teacher immediately.`,
                    route: '/attendance',
                    type: 'ATTENDANCE_ABSENT',
                    channelId: 'eduflow_urgent'
                });
            }
        }

        res.status(201).json({ message: 'Attendance Synchronized! ✅', attendance });
    } catch (error) {
        console.error('Mark Attendance Error:', error);
        res.status(500).json({ message: 'Server Error saving attendance' });
    }
});

// 2. Fetch Existing Attendance (With Smart Leave Locking)
router.get('/view', protect, async (req, res) => {
    const { grade, date } = req.query;
    try {
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const currentSession = school ? school.activeSession : '2025-2026';

        // Teacher sirf Current Session ki attendance dekh sakta hai
        const data = await Attendance.findOne({
            grade, date, schoolId: req.user.schoolId,
            $or: [{ session: currentSession }, { session: { $exists: false } }]
        }).lean();

        if (data) {
            const targetDateObj = new Date(date);
            targetDateObj.setHours(0, 0, 0, 0);

            // MAGIC FIX: Yahan 'Confirmed' aur 'Approved' dono check kar rahe hain
            const leaves = await LeaveRequest.find({
                schoolId: req.user.schoolId,
                status: { $in: ['Approved', 'Confirmed'] }
            });

            const approvedLeaves = leaves.filter(leave => {
                const from = new Date(leave.fromDate);
                from.setHours(0, 0, 0, 0);

                const to = leave.toDate ? new Date(leave.toDate) : new Date(from);
                to.setHours(23, 59, 59, 999);

                return targetDateObj >= from && targetDateObj <= to;
            }).map(leave => leave.student.toString());

            // Update records dynamically
            data.records = data.records.map(record => {
                // Check using studentId (if populated) or student (fallback)
                const sId = record.studentId ? record.studentId.toString() : (record.student ? record.student.toString() : null);
                const onLeave = sId ? approvedLeaves.includes(sId) : false;

                return {
                    ...record,
                    onLeave,
                    status: onLeave ? 'On Leave' : record.status // Tag override
                };
            });
        }

        res.json(data);
    } catch (error) {
        console.error("View Attendance Error:", error);
        res.status(500).json({ message: 'Error fetching attendance data' });
    }
});

// Stats aur Report wale baaki routes purane wale hi rahenge
router.get('/student-stats', protect, async (req, res) => {
    try {
        const studentId = req.user._id;
        const schoolId = req.user.schoolId;
        const { month, session } = req.query; // Session parameter

        // 🔥 LEGACY DATA FIX 🔥
        const sessionFilter = session === '2026-2027'
            ? { $or: [{ session: session }, { session: { $exists: false } }] }
            : { session: session };

        const allRecords = await Attendance.find({
            'records.studentId': studentId,
            schoolId: schoolId,
            ...(session && sessionFilter) // Updated Filter
        }).sort({ date: -1 });

        let presentDays = 0;
        let lateDays = 0;
        let absentDays = 0;
        let leaveDays = 0;

        allRecords.forEach(record => {
            const entry = record.records.find(r => r.studentId.toString() === studentId.toString());
            if (entry) {
                if (entry.status === 'Present') {
                    presentDays++;
                } else if (entry.status === 'Late') {
                    presentDays++; // Late aaya hai par attendance lagegi
                    lateDays++;
                } else if (entry.status === 'Absent') {
                    absentDays++;
                } else if (entry.status === 'On Leave') {
                    leaveDays++;
                }
            }
        });

        const totalDaysCount = presentDays + absentDays + leaveDays;
        const effectiveWorkingDays = presentDays + absentDays;
        const percentage = effectiveWorkingDays === 0 ? 0 : ((presentDays / effectiveWorkingDays) * 100).toFixed(1);

        res.json({
            totalDays: totalDaysCount,
            presentDays,
            lateDays,
            absentDays,
            leaveDays,
            percentage,
            history: allRecords.filter(r => r.date.startsWith(month || new Date().toISOString().slice(0, 7)))
                .map(record => ({
                    date: record.date,
                    status: record.records.find(r => r.studentId.toString() === studentId.toString())?.status
                }))
        });
    } catch (error) {
        res.status(500).json({ message: 'Neural History Sync Failed' });
    }
});

// 👇 Yahan session filter miss ho gaya tha 👇
router.get('/admin-report/:grade', protect, adminOnly, async (req, res) => {
    try {
        const { grade } = req.params;
        const { session } = req.query; // 🔥 1. URL se session nikal liya

        const students = await User.find({ role: 'student', grade, schoolId: req.user.schoolId, status: { $nin: ['Alumni', 'Left'] } }).select('name enrollmentNo');

        // 🔥 LEGACY DATA FIX 🔥
        const sessionFilter = session === '2026-2027'
            ? { $or: [{ session: session }, { session: { $exists: false } }] }
            : { session: session };

        const attendanceData = await Attendance.find({
            grade,
            schoolId: req.user.schoolId,
            ...(session && sessionFilter)
        });

        const report = students.map(student => {
            let present = 0;
            let total = 0;

            attendanceData.forEach(day => {
                const record = day.records.find(r =>
                    (r.studentId && r.studentId.toString() === student._id.toString()) ||
                    (r.student && r.student.toString() === student._id.toString())
                );

                if (record) {
                    total++;
                    if (record.status === 'Present' || record.status === 'Late') present++;
                }
            });

            const percentage = total > 0 ? ((present / total) * 100).toFixed(1) : 0;
            return {
                name: student.name,
                roll: student.enrollmentNo,
                percentage: percentage,
                status: (percentage < 75 && total > 0) ? 'Low' : 'Good'
            };
        });

        res.json(report);
    } catch (error) {
        res.status(500).json({ message: 'Admin report fetch failed' });
    }
});

router.get('/student-report/:studentId', protect, adminOnly, async (req, res) => {
    try {
        const { studentId } = req.params;
        const { session } = req.query;

        const student = await User.findOne({ _id: studentId, schoolId: req.user.schoolId })
            .select('-password')
            .populate('transportRoute', 'routeName');

        if (!student) return res.status(404).json({ message: "Student Not Found" });

        const sessionFilter = session === '2026-2027'
            ? { $or: [{ session: session }, { session: { $exists: false } }] }
            : { session: session };

        const attendanceData = await Attendance.find({
            schoolId: req.user.schoolId,
            'records.studentId': studentId,
            ...(session && sessionFilter)
        }).sort({ date: 1 });

        let presentDays = 0;
        let absentDays = 0;
        let leaveDays = 0;
        const leaveDatesList = [];
        const monthlyMap = {};
        const timeline = [];

        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        attendanceData.forEach(day => {
            const record = day.records.find(r => r.studentId && r.studentId.toString() === studentId);
            if (!record) return;

            const status = record.status;
            if (status === 'Present' || status === 'Late') presentDays++;
            else if (status === 'Absent') absentDays++;
            else if (status === 'On Leave') {
                leaveDays++;
                leaveDatesList.push(day.date);
            }

            timeline.push({ date: day.date, status });

            // Group by YYYY-MM for Month-wise Attendance Bar Chart
            if (day.date && day.date.length >= 7) {
                const monthKey = day.date.slice(0, 7);
                if (!monthlyMap[monthKey]) {
                    const mIdx = parseInt(monthKey.split('-')[1], 10) - 1;
                    monthlyMap[monthKey] = {
                        monthKey,
                        label: monthNames[mIdx] || monthKey,
                        present: 0,
                        absent: 0,
                        leave: 0
                    };
                }
                if (status === 'Present' || status === 'Late') monthlyMap[monthKey].present++;
                else if (status === 'Absent') monthlyMap[monthKey].absent++;
                else if (status === 'On Leave') monthlyMap[monthKey].leave++;
            }
        });

        const totalDays = presentDays + absentDays + leaveDays;
        const effectiveWorkingDays = presentDays + absentDays;
        const percentage = effectiveWorkingDays === 0 ? 0 : Number(((presentDays / effectiveWorkingDays) * 100).toFixed(1));

        // Month-wise formatted trend
        const monthlyTrend = Object.values(monthlyMap)
            .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
            .map(m => {
                const working = m.present + m.absent;
                return {
                    ...m,
                    total: m.present + m.absent + m.leave,
                    percentage: working > 0 ? Number(((m.present / working) * 100).toFixed(1)) : 0
                };
            });

        // Recent 14-day attendance strip (latest 14 working entries)
        const recentLog = timeline.slice(-14);

        // Current consecutive Present or Absent streak
        let streakCount = 0;
        let streakType = 'None';
        for (let i = timeline.length - 1; i >= 0; i--) {
            const st = timeline[i].status;
            if (st === 'On Leave') continue;
            const normalized = st === 'Late' ? 'Present' : st;
            if (streakType === 'None') {
                streakType = normalized;
                streakCount = 1;
            } else if (normalized === streakType) {
                streakCount++;
            } else {
                break;
            }
        }

        res.json({
            profile: student,
            stats: {
                totalDays,
                presentDays,
                absentDays,
                leaveDays,
                percentage,
                leaveDatesList,
                monthlyTrend,
                recentLog,
                streak: { type: streakType, count: streakCount }
            }
        });
    } catch (error) {
        console.error('Student Report Error:', error);
        res.status(500).json({ message: 'Error fetching report' });
    }
});

router.get('/my-class-list', protect, teacherOnly, getMyClassList);

// =========================================================================
// 🔥 ADMIN LIVE ATTENDANCE, CLASS MATRIX & LEAVE MONITOR (/api/attendance/admin/live-monitor) 🔥
// =========================================================================
router.get('/admin/live-monitor', protect, adminOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;

        // Default to today's IST date (YYYY-MM-DD)
        const nowIST = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
        const todayIST = nowIST.toISOString().split('T')[0];
        const targetDate = req.query.date || todayIST;

        const school = await School.findById(schoolId).select('activeSession sessionStartDate schoolName');
        const activeSession = school?.activeSession || '2026-2027';

        const sessionFilter = activeSession === '2026-2027'
            ? { $or: [{ session: activeSession }, { session: { $exists: false } }] }
            : { session: activeSession };

        const leaveQuery = { schoolId };
        if (school?.sessionStartDate) {
            leaveQuery.createdAt = { $gte: school.sessionStartDate };
        }

// Parallel Fetch (Zero N+1 queries)
        const [students, teachers, dayAttendances, sessionAttendances, allLeaves, offDayResult] = await Promise.all([
            User.find({
                schoolId,
                role: 'student',
                status: { $nin: ['Left', 'Alumni'] }
            }).select('name grade enrollmentNo phone avatar'),
            User.find({
                schoolId,
                role: { $in: ['teacher', 'coordinator'] }
            }).select('name phone assignedClass avatar'),
            Attendance.find({
                schoolId,
                date: targetDate,
                ...sessionFilter
            }).populate('teacher', 'name phone'),
            Attendance.find({
                schoolId,
                ...sessionFilter
            }).select('records date grade'),
            LeaveRequest.find(leaveQuery)
                .populate('student', 'name grade enrollmentNo phone avatar')
                .sort({ createdAt: -1 }),
            checkAttendanceOffDay(schoolId, targetDate, sessionFilter)
        ]);

        const offDayInfo = offDayResult?.offDayInfo || { isOffDay: false, type: null, title: null, reason: null };
        const isHoliday = offDayInfo.isOffDay;
        const isSunday = offDayInfo.type === 'Sunday';
        const offDayType = offDayInfo.type; // 'Sunday' | 'Holiday' | 'PTM' | null
        const holidayTitle = offDayInfo.title;
        const holidaySubtitle = offDayInfo.reason;

        // Helper: Logical grade sort (Nursery -> LKG -> UKG -> 1..12)
        const getGradeOrder = (g) => {
            const str = String(g || '').toUpperCase().trim();
            if (str.includes('NUR')) return -3;
            if (str.includes('LKG')) return -2;
            if (str.includes('UKG')) return -1;
            if (str.includes('PREP')) return 0;
            const match = str.match(/\d+/);
            return match ? parseInt(match[0], 10) : 999;
        };

        // 1. Map Class Teachers by normalized class name
        const teacherByClass = {};
        teachers.forEach(t => {
            if (t.assignedClass) {
                teacherByClass[t.assignedClass.trim().toUpperCase()] = t;
            }
        });

        // 2. Map Approved/Confirmed Leaves active on targetDate
        const targetDateObj = new Date(targetDate + 'T00:00:00');
        const approvedLeaveStudentSet = new Set();

        allLeaves.forEach(leave => {
            if (!['Approved', 'Confirmed'].includes(leave.status)) return;
            const from = new Date(leave.fromDate);
            from.setHours(0, 0, 0, 0);
            const to = leave.toDate ? new Date(leave.toDate) : new Date(from);
            to.setHours(23, 59, 59, 999);
            if (targetDateObj >= from && targetDateObj <= to && leave.student?._id) {
                approvedLeaveStudentSet.add(leave.student._id.toString());
            }
        });

        // 3. Map Today's Attendance Documents by normalized grade
        const attendanceByGrade = {};
        dayAttendances.forEach(doc => {
            if (doc.grade) {
                attendanceByGrade[doc.grade.trim().toUpperCase()] = doc;
            }
        });

        // 4. Group Active Students by Grade
        const studentsByGrade = {};
        const studentMap = {};
        students.forEach(s => {
            studentMap[s._id.toString()] = s;
            if (!s.grade) return;
            const gKey = s.grade.trim();
            if (!studentsByGrade[gKey]) studentsByGrade[gKey] = [];
            studentsByGrade[gKey].push(s);
        });

        // 5. Build Class-Wise Matrix & Today's Absentees/On-Leave Radar
        let totalPresent = 0;
        let totalLate = 0;
        let totalAbsent = 0;
        let totalOnLeave = 0;
        let totalMarkedStudents = 0;
        let markedClassesCount = 0;
        const absenteesList = [];
        const classMatrix = [];

        Object.keys(studentsByGrade)
            .sort((a, b) => getGradeOrder(a) - getGradeOrder(b))
            .forEach(gradeName => {
                const classStudents = studentsByGrade[gradeName].sort((a, b) =>
                    (a.enrollmentNo || '').localeCompare(b.enrollmentNo || '', undefined, { numeric: true, sensitivity: 'base' })
                );
                const normGrade = gradeName.toUpperCase();
                const assignedTeacher = teacherByClass[normGrade] || null;
                const attDoc = attendanceByGrade[normGrade] || null;
                const isMarked = Boolean(attDoc && attDoc.records && attDoc.records.length > 0);

                if (isMarked) markedClassesCount++;

                let present = 0;
                let late = 0;
                let absent = 0;
                let onLeave = 0;
                let notMarked = 0;

                const recordLookup = {};
                if (isMarked) {
                    attDoc.records.forEach(r => {
                        const sId = r.studentId ? r.studentId.toString() : null;
                        if (sId) recordLookup[sId] = r;
                    });
                }

                const studentsSheet = classStudents.map(stu => {
                    const sId = stu._id.toString();
                    const rec = recordLookup[sId];
                    const hasApprovedLeave = approvedLeaveStudentSet.has(sId);

                    let status = 'Not Marked';
                    if (hasApprovedLeave || rec?.onLeave || rec?.status === 'On Leave') {
                        status = 'On Leave';
                        onLeave++;
                        totalOnLeave++;
                        if (isMarked) totalMarkedStudents++;
                    } else if (isMarked && rec) {
                        status = rec.status || 'Present';
                        totalMarkedStudents++;
                        if (status === 'Present') {
                            present++;
                            totalPresent++;
                        } else if (status === 'Late') {
                            late++;
                            totalLate++;
                        } else if (status === 'Absent') {
                            absent++;
                            totalAbsent++;
                        }
                    } else {
                        notMarked++;
                    }

                    if (status === 'Absent' || status === 'Late' || status === 'On Leave') {
                        absenteesList.push({
                            _id: stu._id,
                            name: stu.name,
                            grade: gradeName,
                            enrollmentNo: stu.enrollmentNo || 'N/A',
                            phone: stu.phone || '',
                            avatar: stu.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png',
                            status
                        });
                    }

                    return {
                        _id: stu._id,
                        name: stu.name,
                        enrollmentNo: stu.enrollmentNo || 'N/A',
                        phone: stu.phone || '',
                        avatar: stu.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png',
                        status
                    };
                });

                const attended = present + late;
                const effectiveWorking = attended + absent;
                const classPct = isMarked && effectiveWorking > 0
                    ? Math.round((attended / effectiveWorking) * 100)
                    : (isMarked ? 100 : 0);

                classMatrix.push({
                    grade: gradeName,
                    totalStudents: classStudents.length,
                    teacherName: assignedTeacher?.name || 'Unassigned',
                    teacherPhone: assignedTeacher?.phone || '',
                    isMarked,
                    markedBy: attDoc?.teacher?.name || assignedTeacher?.name || null,
                    markedAt: attDoc?.updatedAt || attDoc?.createdAt || null,
                    present,
                    late,
                    absent,
                    onLeave,
                    notMarked,
                    percentage: classPct,
                    studentsSheet
                });
            });

        // 6. Chronic Low Attendance Radar (< 75% across entire current session)
        const cumulativeStats = {};
        sessionAttendances.forEach(day => {
            (day.records || []).forEach(rec => {
                const sId = rec.studentId ? rec.studentId.toString() : null;
                if (!sId || !studentMap[sId]) return;
                if (!cumulativeStats[sId]) {
                    cumulativeStats[sId] = { present: 0, absent: 0, onLeave: 0 };
                }
                if (rec.status === 'Present' || rec.status === 'Late') cumulativeStats[sId].present++;
                else if (rec.status === 'Absent') cumulativeStats[sId].absent++;
                else if (rec.status === 'On Leave') cumulativeStats[sId].onLeave++;
            });
        });

        const lowAttendanceStudents = Object.keys(cumulativeStats)
            .map(sId => {
                const st = cumulativeStats[sId];
                const workingDays = st.present + st.absent;
                if (workingDays === 0) return null;
                const pct = Number(((st.present / workingDays) * 100).toFixed(1));
                if (pct >= 75) return null;
                const stu = studentMap[sId];
                return {
                    _id: stu._id,
                    name: stu.name,
                    grade: stu.grade,
                    enrollmentNo: stu.enrollmentNo || 'N/A',
                    phone: stu.phone || '',
                    avatar: stu.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png',
                    presentDays: st.present,
                    absentDays: st.absent,
                    leaveDays: st.onLeave,
                    workingDays,
                    percentage: pct
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.percentage - b.percentage);

        // 7. Format School-Wide Leave Requests
        const formattedLeaves = allLeaves
            .filter(l => l.student)
            .map(l => ({
                _id: l._id,
                studentId: l.student._id,
                studentName: l.student.name,
                grade: l.student.grade || 'N/A',
                enrollmentNo: l.student.enrollmentNo || 'N/A',
                phone: l.student.phone || '',
                avatar: l.student.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png',
                leaveType: l.leaveType,
                fromDate: l.fromDate,
                toDate: l.toDate,
                reason: l.reason,
                document: l.document,
                documentType: l.documentType,
                status: l.status === 'Approved' ? 'Confirmed' : l.status,
                createdAt: l.createdAt
            }));

        const pendingLeavesCount = formattedLeaves.filter(l => l.status === 'Pending').length;
        const isHolidayPaused = isHoliday && markedClassesCount === 0;
        const unmarkedClasses = isHolidayPaused ? [] : classMatrix.filter(c => !c.isMarked).map(c => c.grade);
        const totalAttended = totalPresent + totalLate;
        const totalWorkingMarked = totalAttended + totalAbsent;
        const overallPercentage = totalWorkingMarked > 0
            ? Number(((totalAttended / totalWorkingMarked) * 100).toFixed(1))
            : 0;

        res.json({
            date: targetDate,
            todayIST,
            session: activeSession,
            schoolName: school?.schoolName || 'School Administration',
            summary: {
                isHoliday,
                isSunday,
                offDayType,
                isHolidayPaused,
                holidayTitle,
                holidaySubtitle,
                totalStudents: students.length,
                totalClasses: classMatrix.length,
                markedClassesCount,
                unmarkedClassesCount: unmarkedClasses.length,
                unmarkedClasses,
                presentCount: totalPresent,
                lateCount: totalLate,
                absentCount: totalAbsent,
                onLeaveCount: totalOnLeave,
                notMarkedStudentsCount: isHolidayPaused ? 0 : Math.max(0, students.length - totalMarkedStudents),
                attendancePercentage: overallPercentage,
                pendingLeavesCount,
                lowAttendanceCount: lowAttendanceStudents.length
            },
            classMatrix,
            absenteesList,
            leaveRequests: formattedLeaves,
            lowAttendanceStudents
        });
    } catch (error) {
        console.error("ADMIN_LIVE_ATTENDANCE_ERROR:", error);
        res.status(500).json({ message: 'Failed to compile live attendance monitor' });
    }
});

// =========================================================================
// 🔥 TEACHER HOME LIVE SNAPSHOT (/api/attendance/teacher/home-summary) 🔥
// =========================================================================
router.get('/teacher/home-summary', protect, teacherOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const assignedClass = req.user.assignedClass || null;

        const nowIST = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
        const todayIST = nowIST.toISOString().split('T')[0];

        const school = await School.findById(schoolId).select('activeSession schoolName');
        const activeSession = school?.activeSession || '2026-2027';

        const sessionFilter = activeSession === '2026-2027'
            ? { $or: [{ session: activeSession }, { session: { $exists: false } }] }
            : { session: activeSession };

        const [tYear, tMonth, tDay] = todayIST.split('-').map(Number);
        const safeToday = new Date(tYear, tMonth - 1, tDay);
        safeToday.setHours(0, 0, 0, 0);

        const { offDayInfo } = await checkAttendanceOffDay(schoolId, todayIST, sessionFilter);
        const isHoliday = offDayInfo.isOffDay;
        const holidayTitle = offDayInfo.title;
        const offDayType = offDayInfo.type; // 'Sunday' | 'Holiday' | 'PTM' | null

        if (!assignedClass) {
            return res.json({
                assignedClass: null,
                date: todayIST,
                isHoliday,
                holidayTitle,
                offDayType,
                totalStudents: 0,
                isMarked: false,
                presentCount: 0,
                lateCount: 0,
                absentCount: 0,
                onLeaveCount: 0,
                attendancePercentage: 0,
                pendingLeavesCount: 0,
                absentStudents: [],
                lateStudents: []
            });
        }

        const [students, todayAtt, classLeaves] = await Promise.all([
            User.find({
                schoolId,
                role: 'student',
                grade: assignedClass,
                status: { $nin: ['Left', 'Alumni'] }
            }).select('name enrollmentNo'),
            Attendance.findOne({
                schoolId,
                grade: assignedClass,
                date: todayIST,
                ...sessionFilter
            }).lean(),
            LeaveRequest.find({
                schoolId,
                status: { $in: ['Pending', 'Approved', 'Confirmed'] }
            }).select('student status fromDate toDate')
        ]);

        const studentIdsSet = new Set(students.map(s => s._id.toString()));
        const studentNameMap = {};
        students.forEach(s => {
            studentNameMap[s._id.toString()] = { name: s.name, roll: s.enrollmentNo || '' };
        });

        const pendingLeavesCount = classLeaves.filter(
            l => l.status === 'Pending' && l.student && studentIdsSet.has(l.student.toString())
        ).length;

        const approvedLeaveToday = new Set();
        classLeaves.forEach(l => {
            if (!['Approved', 'Confirmed'].includes(l.status) || !l.student) return;
            const sid = l.student.toString();
            if (!studentIdsSet.has(sid)) return;
            const from = new Date(l.fromDate);
            from.setHours(0, 0, 0, 0);
            const to = l.toDate ? new Date(l.toDate) : new Date(from);
            to.setHours(23, 59, 59, 999);
            if (safeToday >= from && safeToday <= to) {
                approvedLeaveToday.add(sid);
            }
        });

        const isMarked = Boolean(todayAtt && Array.isArray(todayAtt.records) && todayAtt.records.length > 0);
        let presentCount = 0;
        let lateCount = 0;
        let absentCount = 0;
        let onLeaveCount = 0;
        const absentStudents = [];
        const lateStudents = [];

        if (isMarked) {
            todayAtt.records.forEach(rec => {
                const sid = rec.studentId ? rec.studentId.toString() : null;
                const info = (sid && studentNameMap[sid]) || { name: rec.name || 'Student', roll: '' };
                const isLeave = (sid && approvedLeaveToday.has(sid)) || rec.onLeave || rec.status === 'On Leave';

                if (isLeave) {
                    onLeaveCount++;
                } else if (rec.status === 'Late') {
                    lateCount++;
                    lateStudents.push(info);
                } else if (rec.status === 'Absent') {
                    absentCount++;
                    absentStudents.push(info);
                } else {
                    presentCount++;
                }
            });
        } else {
            onLeaveCount = approvedLeaveToday.size;
        }

        const attended = presentCount + lateCount;
        const working = attended + absentCount;
        const attendancePercentage = isMarked && working > 0 ? Math.round((attended / working) * 100) : 0;

        res.json({
            assignedClass,
            date: todayIST,
            isHoliday,
            holidayTitle,
            offDayType,
            totalStudents: students.length,
            isMarked,
            markedAt: todayAtt?.updatedAt || todayAtt?.createdAt || null,
            presentCount,
            lateCount,
            attendedCount: attended,
            absentCount,
            onLeaveCount,
            attendancePercentage,
            pendingLeavesCount,
            absentStudents,
            lateStudents
        });
    } catch (error) {
        console.error("TEACHER_HOME_SUMMARY_ERROR:", error);
        res.status(500).json({ message: 'Failed to load teacher summary' });
    }
});

module.exports = router;