const express = require('express');
const router = express.Router();
const Timetable = require('../models/Timetable');
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/authMiddleware');

// GET: Fetch all teachers for dropdown (EMP ID + Subjects)
router.get('/teachers-list', protect, adminOnly, async (req, res) => {
    try {
        const teachers = await User.find({
            schoolId: req.user.schoolId,
            role: 'teacher'
        }).select('employeeId subjects name');
        res.json(teachers);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching faculty data' });
    }
});

// POST: Create or Update Timetable with Advanced OVERLAP Detection (BULLETPROOF)
router.post('/upload', protect, adminOnly, async (req, res) => {
    const { grade, schedule } = req.body;
    const schoolId = req.user.schoolId;

    if (!grade || !schedule || !Array.isArray(schedule) || schedule.length === 0) {
        return res.status(400).json({ message: "Invalid Matrix Data: Grade and Schedule required." });
    }

    try {
        const newDayData = schedule[0];
        const targetDay = newDayData.day;

        // 🔥 BULLETPROOF TIME PARSER 🔥
        const parseTimeToMinutes = (timeStr) => {
            if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
            const [time, modifier] = timeStr.split(' ');
            if (!time) return 0;
            let [hours, minutes] = time.split(':').map(Number);
            if (modifier === 'PM' && hours !== 12) hours += 12;
            if (modifier === 'AM' && hours === 12) hours = 0;
            return (hours * 60) + (minutes || 0);
        };

        const otherTimetables = await Timetable.find({ 
            schoolId, 
            grade: { $ne: grade.toUpperCase() } 
        });

        // --- NEURAL CONFLICT CHECK START ---
        if (newDayData.periods && Array.isArray(newDayData.periods)) {
            for (let i = 0; i < newDayData.periods.length; i++) {
                const period = newDayData.periods[i];
                const slotNum = i + 1; 

                const reqStart = parseTimeToMinutes(period.startTime);
                const reqEnd = parseTimeToMinutes(period.endTime);

                if(reqStart === 0 || reqEnd === 0) continue; // Skip invalid times

                for (const otherDoc of otherTimetables) {
                    // Safety: Agar doosri class ka schedule array missing hai toh aage badho
                    if (!otherDoc.schedule || !Array.isArray(otherDoc.schedule)) continue;

                    const dayMatch = otherDoc.schedule.find(s => s.day === targetDay);
                    
                    if (dayMatch && dayMatch.periods && Array.isArray(dayMatch.periods)) {
                        for (const p of dayMatch.periods) {
                            const pStart = parseTimeToMinutes(p.startTime);
                            const pEnd = parseTimeToMinutes(p.endTime);

                            // 🔥 INTERVAL OVERLAP CONDITION 🔥
                            if (reqStart < pEnd && pStart < reqEnd) {
                                // 1. TEACHER CONFLICT
                                if (p.teacherEmpId && period.teacherEmpId && p.teacherEmpId === period.teacherEmpId) {
                                    return res.status(400).json({
                                        message: `Overlap Error: Teacher is already assigned to Class ${otherDoc.grade} between ${p.startTime}-${p.endTime}! ⚠️`
                                    });
                                }

                                // 2. ROOM CONFLICT
                                if (p.room && period.room && p.room !== "N/A" && p.room.trim().toUpperCase() === period.room.trim().toUpperCase()) {
                                    return res.status(400).json({
                                        message: `Overlap Error: Room ${period.room} is occupied by Class ${otherDoc.grade} between ${p.startTime}-${p.endTime}! ⚠️`
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }
        // --- NEURAL CONFLICT CHECK END ---

        let timetable = await Timetable.findOne({ grade: grade.toUpperCase(), schoolId });

        if (timetable) {
            const dayIndex = timetable.schedule.findIndex(s => s.day === targetDay);
            if (dayIndex !== -1) {
                timetable.schedule[dayIndex].periods = newDayData.periods;
            } else {
                timetable.schedule.push(newDayData);
            }
            // 🔥 MAJOR FIX: Force Mongoose to recognize array mutation
            timetable.markModified('schedule'); 
            await timetable.save();
        } else {
            timetable = await Timetable.create({ 
                schoolId, 
                grade: grade.toUpperCase(), 
                schedule: [newDayData] 
            });
        }

        res.status(201).json({ message: 'Matrix Synchronized!', timetable });
    } catch (error) {
        console.error("TIMETABLE_UPLOAD_CRASH:", error);
        res.status(500).json({ message: "Sync Failed: " + error.message });
    }
});


// POST: Live Dropdown checking API (BULLETPROOF)
router.post('/meta/available-resources', protect, adminOnly, async (req, res) => {
    try {
        const { day, startTime, endTime, excludeGrade } = req.body;
        const schoolId = req.user.schoolId;

        // 🔥 TIME PARSER 🔥
        const parseTimeToMinutes = (timeStr) => {
            if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
            const [time, modifier] = timeStr.split(' ');
            if (!time) return 0;
            let [hours, minutes] = time.split(':').map(Number);
            if (modifier === 'PM' && hours !== 12) hours += 12;
            if (modifier === 'AM' && hours === 12) hours = 0;
            return (hours * 60) + (minutes || 0);
        };

        const reqStart = parseTimeToMinutes(startTime);
        const reqEnd = parseTimeToMinutes(endTime);

        const allTimetables = await Timetable.find({ schoolId });

        let teacherStatuses = {}; 
        let occupiedRooms = [];

        if (reqStart > 0 && reqEnd > 0) {
            allTimetables.forEach(t => {
                if (t.grade === excludeGrade?.toUpperCase()) return;
                
                // Safety Checks
                if (!t.schedule || !Array.isArray(t.schedule)) return;

                const dayMatch = t.schedule.find(s => s.day === day);
                if (dayMatch && dayMatch.periods && Array.isArray(dayMatch.periods)) {
                    dayMatch.periods.forEach(p => {
                        const pStart = parseTimeToMinutes(p.startTime);
                        const pEnd = parseTimeToMinutes(p.endTime);

                        // 🔥 CHECK INTERVAL OVERLAP 🔥
                        if (reqStart < pEnd && pStart < reqEnd) {
                            if (p.teacherEmpId) {
                                teacherStatuses[p.teacherEmpId] = `In ${t.grade}`; 
                            }
                            if (p.room && p.room !== "N/A") {
                                occupiedRooms.push(p.room);
                            }
                        }
                    });
                }
            });
        }

        res.json({ teacherStatuses, occupiedRooms });
    } catch (error) {
        console.error("RESOURCE_SYNC_CRASH:", error);
        res.status(500).json({ message: 'Resource sync failed' });
    }
});

// GET: Fetch all available grades for this school
router.get('/grades/list', protect, adminOnly, async (req, res) => {
    try {
        const grades = await Timetable.find({ schoolId: req.user.schoolId }).distinct('grade');
        res.json(grades);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching grades' });
    }
});

// GET: Fetch personal schedule for a Teacher (Based on EMP ID)
router.get('/teacher/personal-schedule', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const empId = req.user.employeeId;

        // Pura school ka timetable uthao
        const allGradesTimetable = await Timetable.find({ schoolId });

        let personalSchedule = [
            { day: 'Monday', periods: [] },
            { day: 'Tuesday', periods: [] },
            { day: 'Wednesday', periods: [] },
            { day: 'Thursday', periods: [] },
            { day: 'Friday', periods: [] },
            { day: 'Saturday', periods: [] }
        ];

        // Har class aur har din ke periods check karo jahan ye EMP ID ho
        allGradesTimetable.forEach(t => {
            t.schedule.forEach(dayNode => {
                const myPeriods = dayNode.periods.filter(p => p.teacherEmpId === empId);
                if (myPeriods.length > 0) {
                    const targetDay = personalSchedule.find(d => d.day === dayNode.day);
                    myPeriods.forEach(mp => {
                        targetDay.periods.push({
                            ...mp.toObject(),
                            grade: t.grade 
                        });
                    });
                }
            });
        });

        res.json({ schedule: personalSchedule });
    } catch (error) {
        res.status(500).json({ message: 'Neural Link Failure: ' + error.message });
    }
});

router.get('/meta/student-grades', protect, adminOnly, async (req, res) => {
    try {
        const User = require('../models/User');
        const grades = await User.distinct('grade', { 
            schoolId: req.user.schoolId, 
            role: 'student',
            grade: { $ne: null } 
        });
        res.json(grades.sort()); 
    } catch (error) {
        res.status(500).json({ message: 'Error fetching student grades' });
    }
});

// GET: Fetch timetable for a specific grade
router.get('/:grade', protect, async (req, res) => {
    try {
        const timetable = await Timetable.findOne({
            grade: req.params.grade.toUpperCase(),
            schoolId: req.user.schoolId
        }).lean(); // lean() use kiya taki hum object modify kar saken

        if (timetable) {
            // Saare teachers ki list nikalo unke employeeId ke saath
            const teachers = await User.find({ schoolId: req.user.schoolId, role: 'teacher' }).select('name employeeId');

            // Schedule ke andar teacherEmpId ko replace karo ya Name add karo
            timetable.schedule.forEach(day => {
                day.periods.forEach(period => {
                    const prof = teachers.find(t => t.employeeId === period.teacherEmpId);
                    period.teacherName = period.teacherEmpId === 'BREAK' ? 'Recess / Break' : (prof ? prof.name : 'Faculty');
                });
            });
        }

        res.json(timetable || { schedule: [] });
    } catch (error) {
        res.status(500).json({ message: 'Server Error' });
    }
});

// =====================================================================
// 🔥 NEW: GET ENTIRE SCHOOL SCHEDULE FOR A SPECIFIC DAY
// =====================================================================
router.get('/school/day/:day', protect, adminOnly, async (req, res) => {
    try {
        const timetables = await Timetable.find({ schoolId: req.user.schoolId });
        let masterSchedule = {};
        
        // Har class ka data nikal ke ek master object mein daal rahe hain
        timetables.forEach(t => {
            const dayMatch = t.schedule.find(s => s.day === req.params.day);
            masterSchedule[t.grade] = dayMatch ? dayMatch.periods : [];
        });
        
        res.json(masterSchedule);
    } catch (error) {
        res.status(500).json({ message: 'Master Schedule sync failed' });
    }
});

// =====================================================================
// 🔥 NEW: BULK UPLOAD MASTER SCHEDULE (SMART SHUFFLE & OVERLAP FREE)
// =====================================================================
router.post('/bulk-upload', protect, adminOnly, async (req, res) => {
    const { day, masterSchedule } = req.body;
    const schoolId = req.user.schoolId;

    try {
        // 🔥 TIME CONVERTER (String to Minutes) 🔥
        const parseTimeToMinutes = (timeStr) => {
            if (!timeStr || !timeStr.includes(':')) return 0;
            const [time, modifier] = timeStr.split(' ');
            let [hours, minutes] = time.split(':').map(Number);
            if (modifier === 'PM' && hours !== 12) hours += 12;
            if (modifier === 'AM' && hours === 12) hours = 0;
            return (hours * 60) + (minutes || 0);
        };

        // 1. NEURAL CONFLICT CHECK (Interval Overlap Algorithm)
        let allPeriods = [];
        for (const grade of Object.keys(masterSchedule)) {
            for (const p of masterSchedule[grade]) {
                if (p.startTime && p.endTime && p.teacherEmpId) {
                    allPeriods.push({ ...p, grade });
                }
            }
        }

        for (let i = 0; i < allPeriods.length; i++) {
            for (let j = i + 1; j < allPeriods.length; j++) {
                const p1 = allPeriods[i];
                const p2 = allPeriods[j];

                const start1 = parseTimeToMinutes(p1.startTime);
                const end1 = parseTimeToMinutes(p1.endTime);
                const start2 = parseTimeToMinutes(p2.startTime);
                const end2 = parseTimeToMinutes(p2.endTime);

                // 🔥 THE OVERLAP CONDITION 🔥
                if (start1 < end2 && start2 < end1) {
                    if (
                        p1.teacherEmpId &&
                        p1.teacherEmpId !== 'BREAK' &&
                        p1.teacherEmpId === p2.teacherEmpId
                    ) {
                        return res.status(400).json({ 
                            message: `Matrix Error: Teacher ${p1.teacherEmpId} has overlapping classes in ${p1.grade} and ${p2.grade} between ${p1.startTime}-${p1.endTime} and ${p2.startTime}-${p2.endTime}!` 
                        });
                    }
                    if (
                        p1.room && p2.room &&
                        p1.room.trim() !== '' && p2.room.trim() !== '' &&
                        p1.room.toUpperCase() !== 'N/A' && p2.room.toUpperCase() !== 'N/A' &&
                        p1.room.trim().toUpperCase() === p2.room.trim().toUpperCase()
                    ) {
                        return res.status(400).json({ 
                            message: `Matrix Error: Room ${p1.room} is occupied by BOTH ${p1.grade} and ${p2.grade}!` 
                        });
                    }
                }
            }
        }

        // 2. APPLY BATCH UPDATES TO DATABASE
        for (const grade of Object.keys(masterSchedule)) {
            const periods = masterSchedule[grade];
            let timetable = await Timetable.findOne({ schoolId, grade: grade.toUpperCase() });

            if (timetable) {
                const dayIndex = timetable.schedule.findIndex(s => s.day === day);
                if (dayIndex !== -1) {
                    timetable.schedule[dayIndex].periods = periods; 
                } else {
                    timetable.schedule.push({ day, periods }); 
                }
                timetable.markModified('schedule');
                await timetable.save();
            } else {
                if (periods.length > 0) {
                    await Timetable.create({
                        schoolId, grade: grade.toUpperCase(), schedule: [{ day, periods }]
                    });
                }
            }
        }

        res.status(201).json({ message: `Master Matrix for ${day} Synchronized Successfully! ⚡` });
    } catch (error) {
        res.status(500).json({ message: "Bulk Sync Failed: " + error.message });
    }
});

// =====================================================================
// 🔥 NEW: ADMIN FETCHING SPECIFIC TEACHER'S SCHEDULE (GOD'S EYE VIEW)
// =====================================================================
router.get('/admin/teacher-schedule/:empId', protect, adminOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const targetEmpId = req.params.empId;

        // Pura school ka timetable uthao
        const allGradesTimetable = await Timetable.find({ schoolId });

        let personalSchedule = [
            { day: 'Monday', periods: [] },
            { day: 'Tuesday', periods: [] },
            { day: 'Wednesday', periods: [] },
            { day: 'Thursday', periods: [] },
            { day: 'Friday', periods: [] },
            { day: 'Saturday', periods: [] }
        ];

        // Har class aur har din ke periods check karo jahan ye EMP ID ho
        allGradesTimetable.forEach(t => {
            if (!t.schedule || !Array.isArray(t.schedule)) return;

            t.schedule.forEach(dayNode => {
                if (!dayNode.periods || !Array.isArray(dayNode.periods)) return;

                const myPeriods = dayNode.periods.filter(p => p.teacherEmpId === targetEmpId);
                if (myPeriods.length > 0) {
                    const targetDay = personalSchedule.find(d => d.day === dayNode.day);
                    if (targetDay) {
                        myPeriods.forEach(mp => {
                            targetDay.periods.push({
                                ...mp.toObject(),
                                grade: t.grade // 🔥 Admin ko class dikhani zaroori hai
                            });
                        });
                    }
                }
            });
        });

        // 🔥 TIME PARSER: Time ko minutes mein convert karke strictly sort karo
        const parseTimeToMinutes = (timeStr) => {
            if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
            const [time, modifier] = timeStr.split(' ');
            if (!time) return 0;
            let [hours, minutes] = time.split(':').map(Number);
            if (modifier === 'PM' && hours !== 12) hours += 12;
            if (modifier === 'AM' && hours === 12) hours = 0;
            return (hours * 60) + (minutes || 0);
        };

        // Har din ke periods ko subah se shaam tak sort kar do
        personalSchedule.forEach(day => {
            day.periods.sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
        });

        res.json({ schedule: personalSchedule });
    } catch (error) {
        console.error("ADMIN_TEACHER_SCHEDULE_ERROR:", error);
        res.status(500).json({ message: 'Neural Link Failure: ' + error.message });
    }
});

// Shared helper for time normalization & minutes conversion
const parseTimeMins = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
    const cleaned = timeStr.trim().toUpperCase().replace(/\s+/g, ' ');
    const match = cleaned.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
    if (!match) return 0;
    let hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const modifier = match[3];
    if (modifier === 'PM' && hours !== 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
};

const normalizeTimeStr = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string') return '';
    const cleaned = timeStr.trim().toUpperCase().replace(/\s+/g, ' ');
    const match = cleaned.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
    if (!match) return cleaned;
    const hh = String(Math.min(12, Math.max(1, parseInt(match[1], 10)))).padStart(2, '0');
    const mm = String(Math.min(59, Math.max(0, parseInt(match[2], 10)))).padStart(2, '0');
    return `${hh}:${mm} ${match[3]}`;
};

const VALID_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// =====================================================================
// 🔥 NEW: UPLOAD SAME SCHEDULE TO MULTIPLE DAYS AT ONCE
// =====================================================================
router.post('/upload-multi-day', protect, adminOnly, async (req, res) => {
    const { grade, days, periods } = req.body;
    const schoolId = req.user.schoolId;

    if (!grade || !Array.isArray(days) || days.length === 0 || !Array.isArray(periods) || periods.length === 0) {
        return res.status(400).json({ message: 'Class, at least one Day, and Periods are required! ⚠️' });
    }

    try {
        const cleanGrade = grade.trim().toUpperCase();
        const validTargetDays = days.filter(d => VALID_DAYS.includes(d));
        if (validTargetDays.length === 0) {
            return res.status(400).json({ message: 'No valid days selected! ⚠️' });
        }

        const cleanPeriods = periods.map(p => ({
            startTime: normalizeTimeStr(p.startTime),
            endTime: normalizeTimeStr(p.endTime),
            subject: (p.subject || '').trim().toUpperCase(),
            room: (p.room || 'N/A').trim().toUpperCase() || 'N/A',
            teacherEmpId: (p.teacherEmpId || '').trim()
        }));

        const otherTimetables = await Timetable.find({ schoolId, grade: { $ne: cleanGrade } });

        // Conflict check across every selected day
        for (const targetDay of validTargetDays) {
            for (const period of cleanPeriods) {
                const reqStart = parseTimeMins(period.startTime);
                const reqEnd = parseTimeMins(period.endTime);
                if (reqStart === 0 || reqEnd === 0 || reqEnd <= reqStart) {
                    return res.status(400).json({ message: `Invalid time range (${period.startTime} - ${period.endTime})! ⚠️` });
                }

                for (const otherDoc of otherTimetables) {
                    const dayMatch = (otherDoc.schedule || []).find(s => s.day === targetDay);
                    if (!dayMatch?.periods) continue;

                    for (const p of dayMatch.periods) {
                        const pStart = parseTimeMins(p.startTime);
                        const pEnd = parseTimeMins(p.endTime);
                        if (reqStart < pEnd && pStart < reqEnd) {
                            if (period.teacherEmpId !== 'BREAK' && p.teacherEmpId === period.teacherEmpId) {
                                return res.status(400).json({
                                    message: `Conflict on ${targetDay}: Teacher ${period.teacherEmpId} is already in Class ${otherDoc.grade} (${p.startTime}-${p.endTime})! ⚠️`
                                });
                            }
                            if (
                                period.room !== 'N/A' && p.room && p.room !== 'N/A' &&
                                period.room.toUpperCase() === p.room.trim().toUpperCase()
                            ) {
                                return res.status(400).json({
                                    message: `Conflict on ${targetDay}: Room ${period.room} is occupied by Class ${otherDoc.grade} (${p.startTime}-${p.endTime})! ⚠️`
                                });
                            }
                        }
                    }
                }
            }
        }

        // Save all target days for this grade
        let timetable = await Timetable.findOne({ schoolId, grade: cleanGrade });
        if (!timetable) {
            timetable = new Timetable({ schoolId, grade: cleanGrade, schedule: [] });
        }

        for (const targetDay of validTargetDays) {
            const idx = timetable.schedule.findIndex(s => s.day === targetDay);
            if (idx !== -1) {
                timetable.schedule[idx].periods = cleanPeriods;
            } else {
                timetable.schedule.push({ day: targetDay, periods: cleanPeriods });
            }
        }

        timetable.markModified('schedule');
        await timetable.save();

        res.status(201).json({
            message: `Timetable synced for Class ${cleanGrade} (${validTargetDays.join(', ')})! ✅`,
            timetable
        });
    } catch (error) {
        console.error('MULTI_DAY_UPLOAD_ERROR:', error);
        res.status(500).json({ message: 'Failed to save timetable: ' + error.message });
    }
});

// =====================================================================
// 🔥 NEW: BULK CSV IMPORT (MULTI-CLASS & MULTI-DAY WITH CONFLICT CHECK)
// =====================================================================
router.post('/bulk-csv-import', protect, adminOnly, async (req, res) => {
    try {
        const { rows, mode = 'replace' } = req.body; // mode: 'replace' (selected grade+day) or 'merge'
        const schoolId = req.user.schoolId;

        if (!Array.isArray(rows) || rows.length === 0) {
            return res.status(400).json({ message: 'No timetable rows provided for import! ⚠️' });
        }

        const [teachers, existingTimetables] = await Promise.all([
            User.find({ schoolId, role: 'teacher' }).select('employeeId name'),
            Timetable.find({ schoolId })
        ]);

        const teacherByEmpId = {};
        const teacherByName = {};
        teachers.forEach(t => {
            if (t.employeeId) teacherByEmpId[t.employeeId.trim().toUpperCase()] = t.employeeId;
            if (t.name) teacherByName[t.name.trim().toLowerCase()] = t.employeeId;
        });

        const errors = [];
        const grouped = {}; // { "10-A": { "Monday": [periods...] } }
        const flatBatch = []; // for batch conflict detection

        rows.forEach((row, idx) => {
            const rowNum = idx + 2; // CSV header is row 1
            const grade = String(row.grade || '').trim().toUpperCase();
            const rawDay = String(row.day || '').trim().toLowerCase();
            const matchedDay = VALID_DAYS.find(d => d.toLowerCase() === rawDay);
            const startTime = normalizeTimeStr(row.startTime);
            const endTime = normalizeTimeStr(row.endTime);
            const subject = String(row.subject || '').trim().toUpperCase();
            const room = String(row.room || 'N/A').trim().toUpperCase() || 'N/A';
            const rawTeacher = String(row.teacherEmpId || '').trim();

            if (!grade || !matchedDay || !startTime || !endTime || !subject) {
                errors.push({ row: rowNum, reason: 'Missing grade, valid day (Monday-Saturday), startTime, endTime, or subject.' });
                return;
            }

            const sMin = parseTimeMins(startTime);
            const eMin = parseTimeMins(endTime);
            if (!sMin || !eMin || eMin <= sMin) {
                errors.push({ row: rowNum, reason: `Invalid time format (${row.startTime} - ${row.endTime}). Use HH:MM AM/PM.` });
                return;
            }

            // Resolve teacher by EMP ID, Teacher Name, or BREAK
            let resolvedEmpId = '';
            if (subject === 'BREAK' || rawTeacher.toUpperCase() === 'BREAK') {
                resolvedEmpId = 'BREAK';
            } else {
                resolvedEmpId =
                    teacherByEmpId[rawTeacher.toUpperCase()] ||
                    teacherByName[rawTeacher.toLowerCase()] ||
                    '';
            }

            if (!resolvedEmpId) {
                errors.push({ row: rowNum, reason: `Teacher "${rawTeacher || 'Empty'}" not found in school faculty list.` });
                return;
            }

            // Check conflict within current uploaded CSV batch
            const batchConflict = flatBatch.find(b => {
                if (b.day !== matchedDay) return false;
                if (!(sMin < b.eMin && b.sMin < eMin)) return false;
                if (resolvedEmpId !== 'BREAK' && b.teacherEmpId === resolvedEmpId && b.grade !== grade) {
                    return true;
                }
                if (room !== 'N/A' && b.room !== 'N/A' && b.room === room && b.grade !== grade) {
                    return true;
                }
                return false;
            });

            if (batchConflict) {
                errors.push({
                    row: rowNum,
                    reason: `CSV Overlap on ${matchedDay} (${startTime}-${endTime}): Conflicts with Class ${batchConflict.grade} (Row ${batchConflict.rowNum}).`
                });
                return;
            }

            // Check conflict against untouched existing classes in DB
            const importedGradesSet = new Set(rows.map(r => String(r.grade || '').trim().toUpperCase()));
            let dbConflictMsg = '';
            for (const doc of existingTimetables) {
                if (doc.grade === grade || importedGradesSet.has(doc.grade)) continue;
                const dMatch = (doc.schedule || []).find(s => s.day === matchedDay);
                if (!dMatch?.periods) continue;

                for (const p of dMatch.periods) {
                    const pStart = parseTimeMins(p.startTime);
                    const pEnd = parseTimeMins(p.endTime);
                    if (sMin < pEnd && pStart < eMin) {
                        if (resolvedEmpId !== 'BREAK' && p.teacherEmpId === resolvedEmpId) {
                            dbConflictMsg = `Teacher ${resolvedEmpId} is already in Class ${doc.grade} (${p.startTime}-${p.endTime}) on ${matchedDay}.`;
                            break;
                        }
                        if (room !== 'N/A' && p.room && p.room !== 'N/A' && p.room.toUpperCase() === room) {
                            dbConflictMsg = `Room ${room} is occupied by Class ${doc.grade} (${p.startTime}-${p.endTime}) on ${matchedDay}.`;
                            break;
                        }
                    }
                }
                if (dbConflictMsg) break;
            }

            if (dbConflictMsg) {
                errors.push({ row: rowNum, reason: dbConflictMsg });
                return;
            }

            const periodObj = { startTime, endTime, subject, room, teacherEmpId: resolvedEmpId };
            flatBatch.push({ ...periodObj, grade, day: matchedDay, sMin, eMin, rowNum });

            if (!grouped[grade]) grouped[grade] = {};
            if (!grouped[grade][matchedDay]) grouped[grade][matchedDay] = [];
            grouped[grade][matchedDay].push(periodObj);
        });

        let savedSlots = 0;
        const affectedClasses = Object.keys(grouped);

        for (const grade of affectedClasses) {
            let timetable = await Timetable.findOne({ schoolId, grade });
            if (!timetable) {
                timetable = new Timetable({ schoolId, grade, schedule: [] });
            }

            for (const dayName of Object.keys(grouped[grade])) {
                const newPeriods = grouped[grade][dayName].sort(
                    (a, b) => parseTimeMins(a.startTime) - parseTimeMins(b.startTime)
                );
                savedSlots += newPeriods.length;

                const dayIdx = timetable.schedule.findIndex(s => s.day === dayName);
                if (dayIdx !== -1) {
                    if (mode === 'merge') {
                        timetable.schedule[dayIdx].periods = [...timetable.schedule[dayIdx].periods, ...newPeriods]
                            .sort((a, b) => parseTimeMins(a.startTime) - parseTimeMins(b.startTime));
                    } else {
                        timetable.schedule[dayIdx].periods = newPeriods;
                    }
                } else {
                    timetable.schedule.push({ day: dayName, periods: newPeriods });
                }
            }

            timetable.markModified('schedule');
            await timetable.save();
        }

        res.status(201).json({
            message: `Imported ${savedSlots} slots across ${affectedClasses.length} class(es)! ✅`,
            savedSlots,
            affectedClasses,
            errors
        });
    } catch (error) {
        console.error('BULK_CSV_IMPORT_ERROR:', error);
        res.status(500).json({ message: 'Bulk CSV Import Failed: ' + error.message });
    }
});

module.exports = router;