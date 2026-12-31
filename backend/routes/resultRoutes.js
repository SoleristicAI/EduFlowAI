const express = require('express');
const router = express.Router();
const Result = require('../models/Result');
const User = require('../models/User');
const Timetable = require('../models/Timetable');
const School = require('../models/School');
const { protect } = require('../middleware/authMiddleware');
const { sendPushToUsers, sendPushToClass, sendPushToQuery } = require('../utils/pushService');

// 1. Class Teacher Initiates Result Request
router.post('/initiate', protect, async (req, res) => {
    try {
        const { examTitle, grade, maxMarks } = req.body;
        const schoolId = req.user.schoolId;
        const initiatorId = req.user.employeeId;

        const school = await School.findById(schoolId).select('activeSession');
        const currentSession = school?.activeSession || '2026-2027';

        const existing = await Result.findOne({ schoolId, grade, examTitle, session: currentSession });
        if (existing) return res.status(400).json({ message: "Request already active!" });

        const baseGrade = grade.split('-')[0].trim();
        const timetable = await Timetable.findOne({ schoolId, grade: new RegExp(`^${baseGrade}(-[A-Za-z])?$`, 'i') });
        if (!timetable) return res.status(404).json({ message: "Timetable not found for mapping subjects." });

        // --- EXACT SYLLABUS LOGIC ---
        const subjectMap = {};
        timetable.schedule.forEach(day => {
            day.periods.forEach(p => {
                if (p.subject && p.subject.trim().toUpperCase() !== 'BREAK' && p.teacherEmpId && p.teacherEmpId !== 'BREAK') {
                    if (!subjectMap[p.subject]) subjectMap[p.subject] = new Set();
                    subjectMap[p.subject].add(p.teacherEmpId);
                }
            });
        });

        const subjectsData = Object.keys(subjectMap).map(sub => ({
            subjectName: sub,
            assignedTeachers: Array.from(subjectMap[sub]) 
        }));

        const students = await User.find({ schoolId, role: 'student', grade: grade }).select('_id enrollmentNo name');

        const studentMarksData = students.map(st => ({
            studentId: st._id,
            enrollmentNo: st.enrollmentNo,
            name: st.name,
            marks: []
        }));

        const newResult = await Result.create({
            schoolId, initiatorId, examTitle, grade, maxMarks,
            subjects: subjectsData, studentMarks: studentMarksData,
            session: currentSession // Always save in current session
        });

        // 🔔 Notify Assigned Subject Teachers to Upload Marks
     const assignedEmpIds = [
         ...new Set(subjectsData.flatMap((s) => s.assignedTeachers || []))
     ].filter((id) => id && id !== initiatorId);

     if (assignedEmpIds.length > 0) {
         sendPushToQuery(
             { schoolId, employeeId: { $in: assignedEmpIds } },
             {
                 title: 'Exam Marks Entry Open 📝',
                 body: `Please enter ${examTitle} marks for Class ${grade} (Max Marks: ${maxMarks}).`,
                 route: '/teacher/results',
                 type: 'RESULT_MARKS_REQUEST',
                 data: { resultId: newResult._id, grade }
             }
         );
     } 

        res.status(201).json({ message: "Initiated!", data: newResult });
    } catch (error) { res.status(500).json({ message: "Failed to initiate." }); }
});

// 2. Fetch pending requests for Subject Teacher
router.get('/pending', protect, async (req, res) => {
    try {
        const empId = req.user.employeeId;
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const targetSession = school?.activeSession || '2026-2027';

        // 🔥 THE FIX: Strictly bind untagged data ONLY to 2026-2027 🔥
        const sessionFilter = targetSession === '2026-2027' 
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const pending = await Result.find({
            schoolId: req.user.schoolId,
            status: 'pending',
            ...sessionFilter,
            'subjects': {
                $elemMatch: {
                    assignedTeachers: empId,
                    isSubmitted: false
                }
            }
        }).sort({ createdAt: -1 });

        res.json(pending);
    } catch (error) {
        res.status(500).json({ message: "Error fetching pending requests." });
    }
});

// 3. Monitor Hub (For Class Teachers)
router.get('/monitor/:grade', protect, async (req, res) => {
    try {
        const exactGrade = req.params.grade.trim(); 
        const { session } = req.query; 
        const school = await School.findById(req.user.schoolId).select('activeSession');
        
        const targetSession = session || school?.activeSession || '2026-2027';

        // 🔥 THE FIX 🔥
        const sessionFilter = targetSession === '2026-2027' 
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const managed = await Result.find({ schoolId: req.user.schoolId, grade: exactGrade, ...sessionFilter }).sort({ createdAt: -1 });
        res.json(managed);
    } catch (error) { res.status(500).json({ message: "Error fetching monitor data." }); }
});

// 4. Submit/Update Marks (Subject Teacher)
router.put('/submit-marks/:resultId', protect, async (req, res) => {
    try {
        const { subjectName, studentMarks } = req.body;
        const result = await Result.findById(req.params.resultId);
        if (!result) return res.status(404).json({ message: "Result record not found" });

        const maxMarks = result.maxMarks;
        const isInvalid = studentMarks.some(sm => sm.marksObtained > maxMarks);
        if (isInvalid) return res.status(400).json({ message: `Marks cannot exceed ${maxMarks}` });

        result.studentMarks.forEach(student => {
            const incomingMark = studentMarks.find(sm => sm.studentId === student.studentId.toString());
            if (incomingMark) {
                const existingSubIdx = student.marks.findIndex(m => m.subjectName === subjectName);
                if (existingSubIdx > -1) {
                    student.marks[existingSubIdx].marksObtained = incomingMark.marksObtained;
                    student.marks[existingSubIdx].status = incomingMark.status;
                } else {
                    student.marks.push({
                        subjectName,
                        marksObtained: incomingMark.marksObtained,
                        status: incomingMark.status
                    });
                }
            }
        });

        const sub = result.subjects.find(s => s.subjectName === subjectName);
        if (sub) {
            sub.isSubmitted = true;
            sub.submittedBy = req.user.employeeId;
        }

        await result.save();
        res.json({ message: "Marks locked and synced!" });
    } catch (error) { res.status(500).json({ message: "Failed to submit marks." }); }
});

// 5. CLASS TEACHER: Publish Result to Students
router.put('/publish/:resultId', protect, async (req, res) => {
    try {
        const result = await Result.findById(req.params.resultId);
        if (!result) return res.status(404).json({ message: "Result not found." });

        result.status = 'published';
        await result.save();

        // 🔔 Notify Students That Exam Result Is Published
     const studentIds = (result.studentMarks || [])
         .map((sm) => sm.studentId)
         .filter(Boolean);

     const resultPayload = {
         title: 'Exam Result Published 🎉',
         body: `Your ${result.examTitle} result for Class ${result.grade} is now live. Tap to check your marks and rank.`,
         route: '/exam-results',
         type: 'RESULT_PUBLISHED',
         channelId: 'eduflow_urgent',
         data: { resultId: result._id, examTitle: result.examTitle }
     };

     if (studentIds.length > 0) {
         sendPushToUsers(studentIds, resultPayload);
     } else {
         sendPushToClass(result.schoolId, result.grade, resultPayload);
     }

        res.json({ message: "Results Published to Student Dashboards!" });
    } catch (error) {
        res.status(500).json({ message: "Failed to publish results." });
    }
});

// 6. CLASS TEACHER: Delete Entire Result Collection
router.delete('/:resultId', protect, async (req, res) => {
    try {
        await Result.findByIdAndDelete(req.params.resultId);
        res.json({ message: "Result Collection Deleted Permanently!" });
    } catch (error) {
        res.status(500).json({ message: "Failed to delete result." });
    }
});

// 7. STUDENT: Fetch published results for their specific base grade
router.get('/my-results', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const studentGrade = req.user.grade?.trim();
        const { session } = req.query; 

        if (!studentGrade) return res.status(400).json({ message: "Student grade configuration missing." });

        const school = await School.findById(schoolId).select("schoolName logo activeSession");
        const targetSession = session || school?.activeSession || '2026-2027';

        // 🔥 THE FIX 🔥
        const sessionFilter = targetSession === '2026-2027' 
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const results = await Result.find({
            schoolId,
            grade: studentGrade,
            status: 'published',
            ...sessionFilter
        }).sort({ createdAt: -1 });

        const preppedResults = results.map((resObj) => {
            const studentTotals = resObj.studentMarks.map(sm => {
                const total = sm.marks.reduce(
                    (acc, curr) => acc + (curr.status === "Present" ? curr.marksObtained : 0), 0
                );
                return { studentId: sm.studentId.toString(), total };
            });

            studentTotals.sort((a, b) => b.total - a.total);

            const myIdStr = req.user._id.toString();
            const myRankIndex = studentTotals.findIndex(st => st.studentId === myIdStr);
            const myRank = myRankIndex !== -1 ? myRankIndex + 1 : "N/A";

            const myMarksSubDoc = resObj.studentMarks.find(sm => sm.studentId.toString() === myIdStr);
            if (!myMarksSubDoc) return null;

            const myMarks = myMarksSubDoc.marks;
            let totalObtained = 0;
            let grandTotal = 0;
            let percentage = 0;

            if (myMarks.length > 0) {
                totalObtained = myMarks.reduce((acc, curr) => acc + (curr.status === "Present" ? curr.marksObtained : 0), 0);
                grandTotal = resObj.maxMarks * myMarks.length;
                percentage = ((totalObtained / grandTotal) * 100).toFixed(2);
            }

            return {
                _id: resObj._id,
                examTitle: resObj.examTitle,
                grade: resObj.grade,
                maxMarks: resObj.maxMarks,
                myMarks,
                totalObtained,
                grandTotal,
                percentage,
                rank: myRank,
                totalStudents: studentTotals.length,
                schoolName: school?.schoolName || "School Name",
                schoolLogo: school?.logo || null
            };
        });
        res.json(preppedResults.filter(Boolean));

    } catch (error) {
        res.status(500).json({ message: "Failed to fetch exam results: " + error.message });
    }
});

// 8. STUDENT: Performance Stats
router.get('/my-performance', protect, async (req, res) => {
    try {
        const studentId = req.user._id;
        const { session } = req.query;
        
        const school = await School.findById(req.user.schoolId).select('activeSession');
        const targetSession = session || school?.activeSession || '2026-2027';

        // 🔥 THE FIX 🔥
        const sessionFilter = targetSession === '2026-2027' 
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };
        
        const results = await Result.find({ 
            'studentMarks.studentId': studentId,
            status: 'published',
            ...sessionFilter
        });

        const formattedData = results.map(resObj => {
            const myData = resObj.studentMarks.find(sm => sm.studentId.toString() === studentId.toString());
            return {
                examTitle: resObj.examTitle,
                date: resObj.createdAt ? new Date(resObj.createdAt).toLocaleDateString('en-GB').replace(/\//g, '-') : 'N/A',
                subjects: myData ? myData.marks.map(m => ({
                    subjectName: m.subjectName,
                    marksObtained: Number(m.marksObtained),
                    maxMarks: Number(resObj.maxMarks)
                })) : []
            };
        });

        res.json(formattedData);
    } catch (error) {
        console.error("Performance Fetch Error:", error);
        res.status(500).json({ message: "Failed to fetch performance data." });
    }
});

// 9. Admin/Teacher: Fetch Specific Student's Performance + Class Benchmarks & Rank
router.get('/student-performance/:studentId', protect, async (req, res) => {
    try {
        const { studentId } = req.params;
        const { session } = req.query;

        const school = await School.findById(req.user.schoolId).select('activeSession');
        const targetSession = session || school?.activeSession || '2026-2027';

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const results = await Result.find({
            schoolId: req.user.schoolId,
            'studentMarks.studentId': studentId,
            status: 'published',
            ...sessionFilter
        }).sort({ createdAt: -1 }).lean();

        const formattedData = results.map(resObj => {
            const maxPerSub = Number(resObj.maxMarks) || 0;
            const allEntries = (resObj.studentMarks || []).filter(sm => Array.isArray(sm.marks) && sm.marks.length > 0);

            // Compute class totals, rank, and subject-level class averages
            const subjectClassMap = {};
            const rankedClass = allEntries.map(sm => {
                let obtained = 0;
                let max = 0;

                sm.marks.forEach(m => {
                    const isAbsent = m.status === 'Absent';
                    const score = isAbsent ? 0 : (Number(m.marksObtained) || 0);
                    obtained += score;
                    max += maxPerSub;

                    const subKey = (m.subjectName || '').trim();
                    if (subKey && maxPerSub > 0) {
                        if (!subjectClassMap[subKey]) subjectClassMap[subKey] = { obtained: 0, max: 0 };
                        subjectClassMap[subKey].obtained += score;
                        subjectClassMap[subKey].max += maxPerSub;
                    }
                });

                const pct = max > 0 ? (obtained / max) * 100 : 0;
                return {
                    studentId: sm.studentId ? sm.studentId.toString() : '',
                    obtained,
                    max,
                    pct
                };
            }).sort((a, b) => b.pct - a.pct || b.obtained - a.obtained);

            const myRankIdx = rankedClass.findIndex(r => r.studentId === studentId.toString());
            const mySummary = myRankIdx !== -1 ? rankedClass[myRankIdx] : null;
            const totalStudents = rankedClass.length;
            const classAverage = totalStudents > 0
                ? Number((rankedClass.reduce((sum, r) => sum + r.pct, 0) / totalStudents).toFixed(1))
                : 0;
            const classHighest = totalStudents > 0 ? Number(rankedClass[0].pct.toFixed(1)) : 0;

            const myData = allEntries.find(sm => sm.studentId && sm.studentId.toString() === studentId.toString());

            return {
                _id: resObj._id,
                examTitle: resObj.examTitle,
                grade: resObj.grade,
                date: resObj.createdAt
                    ? new Date(resObj.createdAt).toLocaleDateString('en-GB').replace(/\//g, '-')
                    : 'N/A',
                rank: myRankIdx !== -1 ? myRankIdx + 1 : null,
                totalStudents,
                studentPercentage: mySummary ? Number(mySummary.pct.toFixed(1)) : 0,
                totalObtained: mySummary ? mySummary.obtained : 0,
                totalMax: mySummary ? mySummary.max : 0,
                classAverage,
                classHighest,
                subjects: myData
                    ? myData.marks.map(m => {
                        const subKey = (m.subjectName || '').trim();
                        const classSub = subjectClassMap[subKey];
                        const classAvgPct = classSub && classSub.max > 0
                            ? Number(((classSub.obtained / classSub.max) * 100).toFixed(1))
                            : null;

                        return {
                            subjectName: m.subjectName,
                            marksObtained: m.status === 'Absent' ? 0 : Number(m.marksObtained || 0),
                            maxMarks: maxPerSub,
                            status: m.status || 'Present',
                            classAvgPct
                        };
                    })
                    : []
            };
        });

        res.json(formattedData);
    } catch (error) {
        console.error('Student Performance Fetch Error:', error);
        res.status(500).json({ message: "Failed to fetch student performance." });
    }
});

// =========================================================================
// 🔥 10. ADMIN: SCHOOL-WIDE ACADEMIC PERFORMANCE, CLASS TOPPERS & ANALYTICS 🔥
// =========================================================================
router.get('/admin/school-analytics', protect, async (req, res) => {
    try {
        if (!['admin', 'superadmin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Access Denied: Admin Clearance Required! 🛑' });
        }

        const schoolId = req.user.schoolId;
        const requestedSession = req.query.session || null;
        const examTitleFilter = req.query.examTitle || 'ALL';

        const [school, resultSessions, historySessions] = await Promise.all([
            School.findById(schoolId).select('activeSession schoolName'),
            Result.distinct('session', { schoolId }),
            User.distinct('academicHistory.session', { schoolId })
        ]);

        const activeSession = school?.activeSession || '2026-2027';
        const targetSession = requestedSession || activeSession;

        const sessionSet = new Set([activeSession]);
        resultSessions.forEach(s => s && sessionSet.add(s));
        historySessions.forEach(s => s && sessionSet.add(s));
        const availableSessions = Array.from(sessionSet).sort((a, b) => b.localeCompare(a));

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        // Fetch all results (published + pending) for target session
        const allSessionResults = await Result.find({
            schoolId,
            ...sessionFilter
        }).sort({ createdAt: -1 }).lean();

        const publishedAll = allSessionResults.filter(r => r.status === 'published');
        const pendingAll = allSessionResults.filter(r => r.status !== 'published');

        // Distinct Published Exam Titles for Filter Dropdown
        const availableExams = Array.from(new Set(publishedAll.map(r => r.examTitle).filter(Boolean)));

        // Filter by selected Exam Title (if not ALL)
        const publishedResults = examTitleFilter === 'ALL'
            ? publishedAll
            : publishedAll.filter(r => r.examTitle === examTitleFilter);

        // Batch-fetch student avatars & phones in ONE query
        const studentIdSet = new Set();
        publishedResults.forEach(resObj => {
            (resObj.studentMarks || []).forEach(sm => {
                if (sm.studentId) studentIdSet.add(sm.studentId.toString());
            });
        });

        const studentDocs = studentIdSet.size > 0
            ? await User.find({ _id: { $in: Array.from(studentIdSet) } })
                .select('name avatar phone enrollmentNo grade')
                .lean()
            : [];

        const studentMetaMap = {};
        studentDocs.forEach(u => {
            studentMetaMap[u._id.toString()] = u;
        });

        // Helper: Logical grade sorting (Nursery -> LKG -> UKG -> 1..12)
        const getGradeOrder = (g) => {
            const str = String(g || '').toUpperCase().trim();
            if (str.includes('NUR')) return -3;
            if (str.includes('LKG')) return -2;
            if (str.includes('UKG')) return -1;
            if (str.includes('PREP')) return 0;
            const match = str.match(/\d+/);
            return match ? parseInt(match[0], 10) : 999;
        };

        // Aggregate per-class student scores & school-wide subject mastery
        const classStudentsMap = {}; // grade -> { studentId -> aggregated stats }
        const classExamCountMap = {}; // grade -> count of published exams
        const subjectStatsMap = {}; // subjectName -> { obtained, max, passCount, totalEntries, highestPct }

        publishedResults.forEach(resObj => {
            const grade = (resObj.grade || 'Unknown').trim();
            const maxPerSub = Number(resObj.maxMarks) || 0;
            if (maxPerSub <= 0) return;

            if (!classStudentsMap[grade]) classStudentsMap[grade] = {};
            classExamCountMap[grade] = (classExamCountMap[grade] || 0) + 1;

            (resObj.studentMarks || []).forEach(sm => {
                if (!sm.studentId || !Array.isArray(sm.marks) || sm.marks.length === 0) return;
                const sId = sm.studentId.toString();
                const meta = studentMetaMap[sId] || {};

                if (!classStudentsMap[grade][sId]) {
                    classStudentsMap[grade][sId] = {
                        studentId: sId,
                        name: meta.name || sm.name || 'Student',
                        enrollmentNo: sm.enrollmentNo || meta.enrollmentNo || 'N/A',
                        avatar: meta.avatar || '',
                        phone: meta.phone || '',
                        grade,
                        totalObtained: 0,
                        totalMax: 0,
                        examsCount: 0,
                        subjectMap: {}
                    };
                }

                const entry = classStudentsMap[grade][sId];
                let examObtained = 0;
                let examMax = 0;

                sm.marks.forEach(m => {
                    const subName = (m.subjectName || 'General').trim();
                    const obt = m.status === 'Present' ? (Number(m.marksObtained) || 0) : 0;
                    examObtained += obt;
                    examMax += maxPerSub;

                    // Student's subject breakdown
                    if (!entry.subjectMap[subName]) {
                        entry.subjectMap[subName] = { obtained: 0, max: 0 };
                    }
                    entry.subjectMap[subName].obtained += obt;
                    entry.subjectMap[subName].max += maxPerSub;

                    // School-wide subject analytics
                    const subPct = (obt / maxPerSub) * 100;
                    if (!subjectStatsMap[subName]) {
                        subjectStatsMap[subName] = {
                            subjectName: subName,
                            obtained: 0,
                            max: 0,
                            passCount: 0,
                            totalEntries: 0,
                            highestPct: 0
                        };
                    }
                    subjectStatsMap[subName].obtained += obt;
                    subjectStatsMap[subName].max += maxPerSub;
                    subjectStatsMap[subName].totalEntries += 1;
                    if (subPct >= 40) subjectStatsMap[subName].passCount += 1;
                    if (subPct > subjectStatsMap[subName].highestPct) subjectStatsMap[subName].highestPct = subPct;
                });

                if (examMax > 0) {
                    entry.totalObtained += examObtained;
                    entry.totalMax += examMax;
                    entry.examsCount += 1;
                }
            });
        });

        // Map pending collections by grade
        const pendingByGrade = {};
        const pendingCollections = pendingAll.map(p => {
            const g = (p.grade || 'Unknown').trim();
            if (!pendingByGrade[g]) pendingByGrade[g] = [];
            pendingByGrade[g].push(p.examTitle);

            const totalSubs = (p.subjects || []).length;
            const doneSubs = (p.subjects || []).filter(s => s.isSubmitted).length;
            return {
                _id: p._id,
                grade: g,
                examTitle: p.examTitle,
                submittedSubjects: doneSubs,
                totalSubjects: totalSubs
            };
        });

        // Build Class-Wise Analytics, Global Ranked Students & Needs Attention
        const allGradesSet = new Set([...Object.keys(classStudentsMap), ...Object.keys(pendingByGrade)]);
        const classAnalytics = [];
        const allEvaluatedStudents = [];

        Array.from(allGradesSet)
            .sort((a, b) => getGradeOrder(a) - getGradeOrder(b))
            .forEach(grade => {
                const rawStudents = Object.values(classStudentsMap[grade] || {})
                    .filter(st => st.totalMax > 0)
                    .map(st => {
                        const percentage = Number(((st.totalObtained / st.totalMax) * 100).toFixed(1));
                        const subjects = Object.keys(st.subjectMap).map(subName => {
                            const s = st.subjectMap[subName];
                            return {
                                subjectName: subName,
                                obtained: s.obtained,
                                max: s.max,
                                percentage: s.max > 0 ? Number(((s.obtained / s.max) * 100).toFixed(1)) : 0
                            };
                        }).sort((a, b) => b.percentage - a.percentage);

                        const weakSubjects = subjects.filter(s => s.percentage < 40).map(s => s.subjectName);

                        return {
                            studentId: st.studentId,
                            name: st.name,
                            enrollmentNo: st.enrollmentNo,
                            avatar: st.avatar,
                            phone: st.phone,
                            grade,
                            totalObtained: st.totalObtained,
                            totalMax: st.totalMax,
                            percentage,
                            examsCount: st.examsCount,
                            subjects,
                            weakSubjects,
                            status: percentage >= 85 ? 'Excellent' : percentage >= 70 ? 'Good' : percentage >= 40 ? 'Average' : 'Critical'
                        };
                    })
                    .sort((a, b) => b.percentage - a.percentage || b.totalObtained - a.totalObtained)
                    .map((st, idx) => ({ ...st, classRank: idx + 1 }));

                rawStudents.forEach(st => allEvaluatedStudents.push(st));

                const evalCount = rawStudents.length;
                const classAverage = evalCount > 0
                    ? Number((rawStudents.reduce((s, x) => s + x.percentage, 0) / evalCount).toFixed(1))
                    : 0;
                const passCount = rawStudents.filter(x => x.percentage >= 40).length;
                const passRate = evalCount > 0 ? Math.round((passCount / evalCount) * 100) : 0;

                classAnalytics.push({
                    grade,
                    publishedExamsCount: classExamCountMap[grade] || 0,
                    pendingExamsCount: (pendingByGrade[grade] || []).length,
                    pendingExamTitles: pendingByGrade[grade] || [],
                    evaluatedStudents: evalCount,
                    classAverage,
                    passRate,
                    highestScore: evalCount > 0 ? rawStudents[0].percentage : 0,
                    lowestScore: evalCount > 0 ? rawStudents[evalCount - 1].percentage : 0,
                    top3: rawStudents.slice(0, 3),
                    meritList: rawStudents
                });
            });

        // School-Wide Toppers (Top 10 across campus)
        const schoolToppers = [...allEvaluatedStudents]
            .sort((a, b) => b.percentage - a.percentage || b.totalObtained - a.totalObtained)
            .slice(0, 10)
            .map((st, idx) => ({ ...st, schoolRank: idx + 1 }));

        // Students Needing Attention (< 40% overall OR failed in any subject)
        const needsAttention = allEvaluatedStudents
            .filter(st => st.percentage < 40 || st.weakSubjects.length > 0)
            .sort((a, b) => a.percentage - b.percentage);

        // Subject Analytics
        const subjectAnalytics = Object.values(subjectStatsMap)
            .map(s => ({
                subjectName: s.subjectName,
                average: s.max > 0 ? Number(((s.obtained / s.max) * 100).toFixed(1)) : 0,
                highestPct: Number(s.highestPct.toFixed(1)),
                passRate: s.totalEntries > 0 ? Math.round((s.passCount / s.totalEntries) * 100) : 0,
                evaluatedCount: s.totalEntries
            }))
            .sort((a, b) => b.average - a.average);

        // Overview KPIs
        const totalEval = allEvaluatedStudents.length;
        const schoolAverage = totalEval > 0
            ? Number((allEvaluatedStudents.reduce((s, x) => s + x.percentage, 0) / totalEval).toFixed(1))
            : 0;
        const schoolPassCount = allEvaluatedStudents.filter(x => x.percentage >= 40).length;
        const passRate = totalEval > 0 ? Math.round((schoolPassCount / totalEval) * 100) : 0;
        const excellenceCount = allEvaluatedStudents.filter(x => x.percentage >= 85).length;

        const evaluatedClasses = classAnalytics.filter(c => c.evaluatedStudents > 0);
        const topClassObj = evaluatedClasses.length > 0
            ? [...evaluatedClasses].sort((a, b) => b.classAverage - a.classAverage)[0]
            : null;

        res.json({
            session: targetSession,
            activeSession,
            availableSessions,
            schoolName: school?.schoolName || 'School Administration',
            examTitleFilter,
            availableExams,
            overview: {
                schoolAverage,
                passRate,
                totalPublishedExams: publishedResults.length,
                totalPendingExams: pendingCollections.length,
                totalEvaluatedStudents: totalEval,
                excellenceCount,
                needsAttentionCount: needsAttention.length,
                topClass: topClassObj ? { grade: topClassObj.grade, average: topClassObj.classAverage } : null
            },
            schoolToppers,
            classAnalytics,
            subjectAnalytics,
            needsAttention,
            pendingCollections
        });
    } catch (error) {
        console.error("ADMIN_ACADEMIC_ANALYTICS_ERROR:", error);
        res.status(500).json({ message: 'Failed to compile school academic performance analytics' });
    }
});

module.exports = router;