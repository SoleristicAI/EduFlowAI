const express = require('express');
const router = express.Router();
const School = require('../models/School');
const Attendance = require('../models/Attendance');
const User = require('../models/User');
const LeaveRequest = require('../models/LeaveRequest');
const { protect, teacherOnly, adminOnly } = require('../middleware/authMiddleware');
const { getMyClassList } = require('../controllers/attendanceController');

// 1. Fetch Students for New Attendance (With Smart Leave Detection & Boundary Lock)
router.get('/my-students', protect, teacherOnly, async (req, res) => {
    try {
        const { date } = req.query; 
        const assignedClass = req.user.assignedClass;
        
        if (!assignedClass) {
            return res.status(404).json({ message: 'No class assigned to you!' });
        }

        // 🔥 MAGIC: Fetch Boundary Date for Teacher 🔥
        const school = await School.findById(req.user.schoolId).select('sessionStartDate');
        
        const students = await User.find({
            role: 'student', grade: assignedClass, schoolId: req.user.schoolId
        }).select('name email enrollmentNo grade avatar');

        let approvedLeaves = [];

        if (date) {
            const targetDateObj = new Date(date);
            targetDateObj.setHours(0,0,0,0);
            
            const leaves = await LeaveRequest.find({
                schoolId: req.user.schoolId, status: { $in: ['Approved', 'Confirmed'] } 
            });

            approvedLeaves = leaves.filter(leave => {
                const from = new Date(leave.fromDate);
                from.setHours(0,0,0,0);
                const to = leave.toDate ? new Date(leave.toDate) : new Date(from);
                to.setHours(23,59,59,999);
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
            sessionStartDate: school?.sessionStartDate || null // 👇 FRONTEND KO BHEJ DIYA
        });
    } catch (error) {
        console.error("My Students Error:", error);
        res.status(500).json({ message: 'Neural Sync Error' });
    }
});

router.post('/mark', protect, teacherOnly, async (req, res) => {
    const { grade, date, records } = req.body;
    try {
        // 🔥 MAGIC: Get Current Session automatically 🔥
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const currentSession = school ? school.activeSession : '2025-2026';

        let attendance = await Attendance.findOne({ 
            grade, date, schoolId: req.user.schoolId, session: currentSession 
        });

        if (attendance) {
            attendance.records = records;
            attendance.teacher = req.user._id;
            await attendance.save();
        } else {
            attendance = await Attendance.create({
                schoolId: req.user.schoolId, 
                teacher: req.user._id,
                grade, date, records,
                session: currentSession // Save with session tag
            });
        }
        res.status(201).json({ message: 'Attendance Synchronized! ✅', attendance });
    } catch (error) {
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
            targetDateObj.setHours(0,0,0,0);
            
            // MAGIC FIX: Yahan 'Confirmed' aur 'Approved' dono check kar rahe hain
            const leaves = await LeaveRequest.find({
                schoolId: req.user.schoolId,
                status: { $in: ['Approved', 'Confirmed'] }
            });

            const approvedLeaves = leaves.filter(leave => {
                const from = new Date(leave.fromDate);
                from.setHours(0,0,0,0);
                
                const to = leave.toDate ? new Date(leave.toDate) : new Date(from);
                to.setHours(23,59,59,999);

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
        let absentDays = 0; // Explicitly count
        let leaveDays = 0;

        allRecords.forEach(record => {
            const entry = record.records.find(r => r.studentId.toString() === studentId.toString());
            if (entry) {
                if (entry.status === 'Present') presentDays++;
                else if (entry.status === 'Absent') absentDays++;
                else if (entry.status === 'On Leave') leaveDays++;
            }
        });

        // Total days = Sab kuch mila ke (Present + Absent + Leave)
        const totalDaysCount = presentDays + absentDays + leaveDays;

        // Percentage sirf (Present / (Present + Absent)) se niklegi
        const effectiveWorkingDays = presentDays + absentDays;
        const percentage = effectiveWorkingDays === 0 ? 0 : ((presentDays / effectiveWorkingDays) * 100).toFixed(1);

        res.json({
            totalDays: totalDaysCount, // Ab isme leave wale din bhi count ho rahe hain
            presentDays,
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
                    if (record.status === 'Present') present++;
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

        const AcademicEvent = require('../models/AcademicEvent');

        // Parallel Fetch (Zero N+1 queries)
        const [students, teachers, dayAttendances, sessionAttendances, allLeaves, holidayEvents] = await Promise.all([
            User.find({
                schoolId,
                role: 'student',
                status: { $nin: ['Left', 'Alumni'] }
            }).select('name grade enrollmentNo phone avatar'),
            User.find({
                schoolId,
                role: 'teacher'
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
            AcademicEvent.find({
                schoolId,
                eventType: 'Holiday',
                ...sessionFilter
            }).select('title date rawDate description')
        ]);

        // 🔥 SUNDAY & DECLARED HOLIDAY DETECTION (Timezone-Safe) 🔥
        const [tYear, tMonth, tDay] = targetDate.split('-').map(Number);
        const safeTargetDate = new Date(tYear, tMonth - 1, tDay);
        safeTargetDate.setHours(0, 0, 0, 0);
        const isSunday = safeTargetDate.getDay() === 0;

        const parseDMY = (str) => {
            if (!str) return null;
            const [d, m, y] = str.split('-').map(Number);
            if (!d || !m || !y) return null;
            const dt = new Date(y, m - 1, d);
            dt.setHours(0, 0, 0, 0);
            return dt;
        };

        const matchedHoliday = (holidayEvents || []).find(ev => {
            const startDt = parseDMY(ev.date) || (ev.rawDate ? new Date(ev.rawDate) : null);
            if (!startDt) return false;
            startDt.setHours(0, 0, 0, 0);

            const durMatch = (ev.description || '').match(/Duration:\s*From\s*([\d-]+)\s*To\s*([\d-]+)/i);
            const endDt = durMatch ? parseDMY(durMatch[2]) : startDt;
            if (!endDt) return safeTargetDate.getTime() === startDt.getTime();
            endDt.setHours(23, 59, 59, 999);

            return safeTargetDate >= startDt && safeTargetDate <= endDt;
        });

        const isHoliday = isSunday || Boolean(matchedHoliday);
        const holidayTitle = matchedHoliday
            ? matchedHoliday.title
            : (isSunday ? 'Sunday Weekly Off' : null);
        const holidaySubtitle = matchedHoliday
            ? (matchedHoliday.description?.replace(/\|?\s*Duration:\s*From\s*[\d-]+\s*To\s*[\d-]+/i, '').trim() || 'Scheduled School Holiday')
            : (isSunday ? 'Campus is closed on Sunday. Attendance registers are paused.' : null);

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
                        if (status === 'Present' || status === 'Late') {
                            present++;
                            totalPresent++;
                        } else if (status === 'Absent') {
                            absent++;
                            totalAbsent++;
                        }
                    } else {
                        notMarked++;
                    }

                    if (status === 'Absent' || status === 'On Leave') {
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

                const effectiveWorking = present + absent;
                const classPct = isMarked && effectiveWorking > 0
                    ? Math.round((present / effectiveWorking) * 100)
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
        const totalWorkingMarked = totalPresent + totalAbsent;
        const overallPercentage = totalWorkingMarked > 0
            ? Number(((totalPresent / totalWorkingMarked) * 100).toFixed(1))
            : 0;

        res.json({
            date: targetDate,
            todayIST,
            session: activeSession,
            schoolName: school?.schoolName || 'School Administration',
            summary: {
                isHoliday,
                isSunday,
                isHolidayPaused,
                holidayTitle,
                holidaySubtitle,
                totalStudents: students.length,
                totalClasses: classMatrix.length,
                markedClassesCount,
                unmarkedClassesCount: unmarkedClasses.length,
                unmarkedClasses,
                presentCount: totalPresent,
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

module.exports = router;