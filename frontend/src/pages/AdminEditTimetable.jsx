import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Plus, Trash2, Save, Calendar, Clock, LayoutGrid,
    SlidersHorizontal, AlertTriangle, CheckCircle2, Printer,
    ArrowUpDown, Users, Coffee, ChevronDown, Sparkles, Edit3
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const parseTimeToMinutes = (timeStr) => {
    if (!timeStr || !timeStr.includes(':')) return 0;
    const [time, modifier] = timeStr.trim().toUpperCase().split(' ');
    let [hours, minutes] = time.split(':').map(Number);
    if (modifier === 'PM' && hours !== 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return hours * 60 + (minutes || 0);
};

const addMinutesToTime = (timeStr, minsToAdd = 45) => {
    const base = parseTimeToMinutes(timeStr) || 510; // default 08:30 AM
    const total = (base + minsToAdd) % (24 * 60);
    const outH24 = Math.floor(total / 60);
    const outM = total % 60;
    const mod = outH24 >= 12 ? 'PM' : 'AM';
    const outH12 = outH24 % 12 === 0 ? 12 : outH24 % 12;
    return `${String(outH12).padStart(2, '0')}:${String(outM).padStart(2, '0')} ${mod}`;
};

const AdminEditTimetable = () => {
    const navigate = useNavigate();

    const [day, setDay] = useState('Monday');
    const [viewMode, setViewMode] = useState('matrix'); // 'matrix' (School Bird's-Eye) | 'editor' (Class Focus)
    const [grade, setGrade] = useState('');
    const [highlightTeacher, setHighlightTeacher] = useState(''); // Substitute / Teacher Radar Filter

    const [msg, setMsg] = useState('');
    const [loading, setLoading] = useState(false);
    const [fetching, setFetching] = useState(true);
    const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

    const [teachers, setTeachers] = useState([]);
    const [existingGrades, setExistingGrades] = useState([]);
    const [masterSchedule, setMasterSchedule] = useState({});

    const [activeTeacherDropdown, setActiveTeacherDropdown] = useState(null);
    const [activeSubjectDropdown, setActiveSubjectDropdown] = useState(null);

    useEffect(() => {
        const init = async () => {
            try {
                const [tRes, gRes] = await Promise.all([
                    API.get('/timetable/teachers-list'),
                    API.get('/timetable/grades/list')
                ]);
                setTeachers(Array.isArray(tRes.data) ? tRes.data : []);
                const sorted = (Array.isArray(gRes.data) ? gRes.data : [])
                    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
                setExistingGrades(sorted);
                if (sorted.length > 0) setGrade(sorted[0]);
            } catch (err) {
                console.error('Master planner init error', err);
            }
        };
        init();
    }, []);

    useEffect(() => {
        if (!day) return;
        const loadDay = async () => {
            try {
                setFetching(true);
                const { data } = await API.get(`/timetable/school/day/${day}`);
                setMasterSchedule(data || {});
                setHasUnsavedChanges(false);
            } catch (err) {
                console.error('Master schedule load error', err);
            } finally {
                setFetching(false);
            }
        };
        loadDay();
    }, [day]);

    const teacherNameMap = useMemo(() => {
        const map = {};
        teachers.forEach(t => { map[t.employeeId] = t.name; });
        return map;
    }, [teachers]);

    // Global Live Conflict Scanner across ALL classes for the active Day
    const conflictsMap = useMemo(() => {
        const flat = [];
        Object.keys(masterSchedule).forEach(g => {
            (masterSchedule[g] || []).forEach((p, idx) => {
                const s = parseTimeToMinutes(p.startTime);
                const e = parseTimeToMinutes(p.endTime);
                if (s && e) flat.push({ grade: g, idx, ...p, s, e });
            });
        });

        const cellIssues = {}; // "grade|idx" -> string[]
        const summaryList = [];

        for (let i = 0; i < flat.length; i++) {
            for (let j = i + 1; j < flat.length; j++) {
                const a = flat[i];
                const b = flat[j];
                if (a.grade === b.grade) continue;
                if (!(a.s < b.e && b.s < a.e)) continue;

                const keyA = `${a.grade}|${a.idx}`;
                const keyB = `${b.grade}|${b.idx}`;

                if (a.teacherEmpId && a.teacherEmpId !== 'BREAK' && a.teacherEmpId === b.teacherEmpId) {
                    const tName = teacherNameMap[a.teacherEmpId] || a.teacherEmpId;
                    const text = `${tName} double-booked in ${a.grade} & ${b.grade} (${a.startTime})`;
                    if (!cellIssues[keyA]) cellIssues[keyA] = [];
                    if (!cellIssues[keyB]) cellIssues[keyB] = [];
                    cellIssues[keyA].push(`Teacher clash with ${b.grade}`);
                    cellIssues[keyB].push(`Teacher clash with ${a.grade}`);
                    summaryList.push(text);
                }

                if (
                    a.room && b.room &&
                    a.room.trim() !== '' && b.room.trim() !== '' &&
                    a.room.toUpperCase() !== 'N/A' && b.room.toUpperCase() !== 'N/A' &&
                    a.room.trim().toUpperCase() === b.room.trim().toUpperCase()
                ) {
                    const text = `Room ${a.room} clash between ${a.grade} & ${b.grade}`;
                    if (!cellIssues[keyA]) cellIssues[keyA] = [];
                    if (!cellIssues[keyB]) cellIssues[keyB] = [];
                    cellIssues[keyA].push(`Room clash with ${b.grade}`);
                    cellIssues[keyB].push(`Room clash with ${a.grade}`);
                    summaryList.push(text);
                }
            }
        }
        return { cellIssues, summaryList };
    }, [masterSchedule, teacherNameMap]);

    const allDisplayGrades = useMemo(() => {
        const set = new Set([...existingGrades, ...Object.keys(masterSchedule)]);
        return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }, [existingGrades, masterSchedule]);

    const maxPeriodColumns = useMemo(() => {
        let max = 0;
        allDisplayGrades.forEach(g => {
            const len = (masterSchedule[g] || []).length;
            if (len > max) max = len;
        });
        return Math.max(max, 6);
    }, [allDisplayGrades, masterSchedule]);

    const periods = masterSchedule[grade] || [];

    const setPeriods = (newPeriods) => {
        setHasUnsavedChanges(true);
        setMasterSchedule(prev => ({ ...prev, [grade]: newPeriods }));
    };

    const getTeacherStatus = (empId, startTime, endTime) => {
        if (!startTime || !endTime) return 'Time not set';
        const startA = parseTimeToMinutes(startTime);
        const endA = parseTimeToMinutes(endTime);

        for (const g of Object.keys(masterSchedule)) {
            if (g === grade) continue;
            const busy = (masterSchedule[g] || []).find(p => {
                if (p.teacherEmpId !== empId || !p.startTime || !p.endTime) return false;
                const startB = parseTimeToMinutes(p.startTime);
                const endB = parseTimeToMinutes(p.endTime);
                return startA < endB && startB < endA;
            });
            if (busy) return `In ${g}`;
        }
        return 'Free';
    };

    const updateTime = (index, field, type, value) => {
        const next = [...periods];
        const [time, modifier] = (next[index][field] || '08:30 AM').split(' ');
        let [hour, minute] = time.split(':');
        if (type === 'hour') hour = value.slice(0, 2);
        if (type === 'minute') minute = value.slice(0, 2);
        next[index] = { ...next[index], [field]: `${hour}:${minute} ${modifier}` };
        setPeriods(next);
    };

    const validateTimeOnBlur = (index, field, type) => {
        const next = [...periods];
        let [time, modifier] = (next[index][field] || '08:30 AM').split(' ');
        let [hour, minute] = time.split(':');

        if (type === 'hour') {
            const hr = parseInt(hour, 10);
            hour = isNaN(hr) || hr < 1 ? '01' : hr > 12 ? '12' : String(hr).padStart(2, '0');
        }
        if (type === 'minute') {
            const min = parseInt(minute, 10);
            minute = isNaN(min) || min < 0 ? '00' : min > 59 ? '59' : String(min).padStart(2, '0');
        }
        next[index] = { ...next[index], [field]: `${hour}:${minute} ${modifier}` };
        setPeriods(next);
    };

    const addPeriod = (isBreak = false) => {
        if (!grade) return setMsg('Select a class first! ⚠️');
        const last = periods[periods.length - 1];
        const nextStart = last?.endTime || '08:30 AM';

        // Auto-detect duration from last non-break period (fallback 45 mins)
        const lastRegular = [...periods].reverse().find(p => p.teacherEmpId !== 'BREAK' && p.subject !== 'BREAK');
        let autoDuration = 45;
        if (lastRegular?.startTime && lastRegular?.endTime) {
            const diff = parseTimeToMinutes(lastRegular.endTime) - parseTimeToMinutes(lastRegular.startTime);
            if (diff >= 10 && diff <= 180) autoDuration = diff;
        }

        const nextEnd = addMinutesToTime(nextStart, isBreak ? 20 : autoDuration);
        const slot = isBreak
            ? { startTime: nextStart, endTime: nextEnd, subject: 'BREAK', room: 'N/A', teacherEmpId: 'BREAK' }
            : { startTime: nextStart, endTime: nextEnd, subject: '', room: last?.room || '', teacherEmpId: '' };
        setPeriods([...periods, slot]);
    };

    const removePeriod = (index) => {
        setPeriods(periods.filter((_, i) => i !== index));
    };

    const handleAutoSort = () => {
        const sorted = [...periods].sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
        setPeriods(sorted);
        setMsg(`Sorted Class ${grade} chronologically! ✅`);
    };

    const handleSaveMaster = async () => {
        if (conflictsMap.summaryList.length > 0) {
            return setMsg(`Resolve ${conflictsMap.summaryList.length} conflict(s) before saving! ⚠️`);
        }
        setLoading(true);
        try {
            const { data } = await API.post('/timetable/bulk-upload', {
                day,
                masterSchedule
            });
            setHasUnsavedChanges(false);
            setMsg(data.message || `Master Schedule for ${day} saved! ✅`);
        } catch (err) {
            setMsg(err.response?.data?.message || 'Master Sync Failed! ❌');
        } finally {
            setLoading(false);
        }
    };

    const handleExportPDF = () => {
        if (allDisplayGrades.length === 0) {
            return setMsg('No timetable data available to print! ⚠️');
        }

        // Landscape A4 so all periods fit cleanly without cutting off
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
        const schoolTitle = currentUser?.schoolData?.schoolName || 'EduFlowAI Campus Portal';

        // Top Branded Header Bar
        doc.setFillColor(30, 111, 217);
        doc.rect(0, 0, pageW, 24, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.text(`${schoolTitle.toUpperCase()} — MASTER TIMETABLE (${day.toUpperCase()})`, 12, 11);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const subTitle = highlightTeacher
            ? `Filtered Radar: ${teacherNameMap[highlightTeacher] || highlightTeacher} (${highlightTeacher})  •  Generated: ${new Date().toLocaleDateString('en-IN')}`
            : `All Classes (${allDisplayGrades.length})  •  Generated: ${new Date().toLocaleDateString('en-IN')}`;
        doc.text(subTitle, 12, 18);

        // Table Header & Body
        const head = [[
            'Class',
            ...Array.from({ length: maxPeriodColumns }, (_, i) => `Period ${i + 1}`)
        ]];

        const body = allDisplayGrades.map((g) => {
            const rowPeriods = masterSchedule[g] || [];
            const cells = Array.from({ length: maxPeriodColumns }, (_, idx) => {
                const p = rowPeriods[idx];
                if (!p) return '—';
                const isBreak = p.teacherEmpId === 'BREAK' || p.subject === 'BREAK';
                if (isBreak) {
                    return `${p.startTime} - ${p.endTime}\nBREAK / RECESS`;
                }
                const tName = teacherNameMap[p.teacherEmpId] || p.teacherEmpId || 'Unassigned';
                const roomTag = p.room && p.room !== 'N/A' ? ` [${p.room}]` : '';
                return `${p.startTime} - ${p.endTime}\n${p.subject}\n${tName}${roomTag}`;
            });
            return [g, ...cells];
        });

        autoTable(doc, {
            startY: 30,
            head,
            body,
            theme: 'grid',
            margin: { left: 10, right: 10, bottom: 14 },
            headStyles: {
                fillColor: [15, 23, 42],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                fontSize: 8.5,
                halign: 'center',
                valign: 'middle'
            },
            styles: {
                fontSize: 7.5,
                cellPadding: 3,
                valign: 'middle',
                overflow: 'linebreak',
                lineColor: [203, 213, 225],
                lineWidth: 0.25,
                textColor: [30, 41, 59]
            },
            columnStyles: {
                0: {
                    fontStyle: 'bold',
                    fillColor: [241, 245, 249],
                    halign: 'center',
                    cellWidth: 22
                }
            },
            didParseCell: (data) => {
                if (data.section !== 'body' || data.column.index === 0) return;
                const g = allDisplayGrades[data.row.index];
                const p = (masterSchedule[g] || [])[data.column.index - 1];
                if (!p) {
                    data.cell.styles.halign = 'center';
                    data.cell.styles.textColor = [148, 163, 184];
                    return;
                }
                const isBreak = p.teacherEmpId === 'BREAK' || p.subject === 'BREAK';
                if (isBreak) {
                    data.cell.styles.fillColor = [254, 243, 199];
                    data.cell.styles.textColor = [146, 64, 14];
                    data.cell.styles.fontStyle = 'bold';
                    data.cell.styles.halign = 'center';
                } else if (highlightTeacher && p.teacherEmpId === highlightTeacher) {
                    data.cell.styles.fillColor = [219, 234, 254];
                    data.cell.styles.textColor = [30, 64, 175];
                    data.cell.styles.fontStyle = 'bold';
                }
            },
            didDrawPage: (hookData) => {
                doc.setFontSize(8);
                doc.setTextColor(148, 163, 184);
                doc.text(
                    `EduFlowAI Master Timetable • ${day} • Page ${hookData.pageNumber}`,
                    10,
                    pageH - 6
                );
                doc.text('Principal / Coordinator Signature: ______________________', pageW - 95, pageH - 6);
            }
        });

        doc.save(`Master_Timetable_${day}.pdf`);
        setMsg(`Master Timetable PDF for ${day} downloaded! 🖨️`);
    };

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {/* ==================== EXECUTIVE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="max-w-7xl mx-auto relative z-10 space-y-5">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <button
                                type="button"
                                onClick={() => navigate(-1)}
                                className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0 print:hidden"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <div>
                                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                    <Sparkles size={11} /> Live Master Schedule Control
                                </div>
                                <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                    Master Planner — {day}
                                </h1>
                                <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                    Inspect all classes side-by-side, detect clashes &amp; swap substitute teachers
                                </p>
                            </div>
                        </div>

                        {/* View Switcher & Global Actions */}
                        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
                            <div className="bg-slate-900/20 backdrop-blur-md p-1 rounded-xl border border-white/20 flex gap-1">
                                <button
                                    type="button"
                                    onClick={() => setViewMode('matrix')}
                                    className={`px-3.5 py-2 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all ${
                                        viewMode === 'matrix' ? 'bg-white text-[#1E6FD9] shadow-sm' : 'text-white/85 hover:bg-white/10'
                                    }`}
                                >
                                    <LayoutGrid size={14} /> Master Grid
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setViewMode('editor')}
                                    className={`px-3.5 py-2 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all ${
                                        viewMode === 'editor' ? 'bg-white text-[#1E6FD9] shadow-sm' : 'text-white/85 hover:bg-white/10'
                                    }`}
                                >
                                    <SlidersHorizontal size={14} /> Class Editor
                                </button>
                            </div>

                            <button
                                type="button"
                                onClick={handleExportPDF}
                                className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-black uppercase flex items-center gap-1.5 active:scale-95 transition-all"
                            >
                                <Printer size={14} /> Print PDF
                            </button>

                            <button
                                type="button"
                                disabled={loading}
                                onClick={handleSaveMaster}
                                className={`px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider shadow-lg flex items-center gap-2 active:scale-95 transition-all ${
                                    hasUnsavedChanges
                                        ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                                        : 'bg-white text-[#1E6FD9] hover:bg-blue-50'
                                }`}
                            >
                                <Save size={14} /> {loading ? 'Saving...' : hasUnsavedChanges ? 'Save Changes*' : 'Save Master'}
                            </button>
                        </div>
                    </div>

                    {/* Weekday Selector Bar */}
                    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide print:hidden">
                        {ALL_DAYS.map(d => (
                            <button
                                key={d}
                                type="button"
                                onClick={() => setDay(d)}
                                className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all ${
                                    day === d
                                        ? 'bg-white text-[#1E6FD9] shadow-md'
                                        : 'bg-white/15 text-white hover:bg-white/25'
                                }`}
                            >
                                {d}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-7xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-5">

                {/* Live Status & Teacher Radar Strip */}
                <div className="bg-white dark:bg-[#131C31] rounded-3xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
                    <div className="flex flex-wrap items-center gap-3">
                        {conflictsMap.summaryList.length > 0 ? (
                            <span className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-black flex items-center gap-2">
                                <AlertTriangle size={15} /> {conflictsMap.summaryList.length} Overlap Conflict(s) Detected
                            </span>
                        ) : (
                            <span className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-black flex items-center gap-2">
                                <CheckCircle2 size={15} /> Zero Clashes • {allDisplayGrades.length} Classes Synced
                            </span>
                        )}

                        {hasUnsavedChanges && (
                            <span className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 text-[11px] font-black uppercase">
                                Unsaved Edits Pending
                            </span>
                        )}
                    </div>

                    {/* Teacher Substitute Radar Filter */}
                    <div className="flex items-center gap-2">
                        <Users size={15} className="text-[#42A5F5] shrink-0" />
                        <select
                            value={highlightTeacher}
                            onChange={(e) => setHighlightTeacher(e.target.value)}
                            className="bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-black text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5]"
                        >
                            <option value="">Teacher Radar: Highlight Any Faculty</option>
                            {teachers.map(t => (
                                <option key={t.employeeId} value={t.employeeId}>
                                    {t.name} ({t.employeeId})
                                </option>
                            ))}
                        </select>
                        {highlightTeacher && (
                            <button
                                type="button"
                                onClick={() => setHighlightTeacher('')}
                                className="text-xs font-black text-rose-500 hover:underline px-1"
                            >
                                Reset
                            </button>
                        )}
                    </div>
                </div>

                {/* Live Conflict Details Box */}
                {conflictsMap.summaryList.length > 0 && (
                    <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-4 space-y-1">
                        {conflictsMap.summaryList.map((txt, idx) => (
                            <p key={idx} className="text-xs font-bold text-rose-600 dark:text-rose-300 flex items-center gap-2">
                                <AlertTriangle size={13} className="shrink-0" /> {txt}
                            </p>
                        ))}
                    </div>
                )}

                {fetching ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-16 text-center border border-slate-200/80 dark:border-slate-800">
                        <div className="w-10 h-10 border-4 border-[#42A5F5]/30 border-t-[#42A5F5] rounded-full animate-spin mx-auto mb-3" />
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">Loading {day} Master Matrix...</p>
                    </div>
                ) : viewMode === 'matrix' ? (
                    /* ==================== VIEW 1: SCHOOL-WIDE MASTER GRID ==================== */
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
                        {allDisplayGrades.length === 0 ? (
                            <div className="py-20 text-center">
                                <Calendar className="mx-auto text-slate-300 dark:text-slate-600 mb-3" size={48} />
                                <p className="text-sm font-black text-slate-400 uppercase tracking-widest">
                                    No timetables created yet. Use "Timetable Setup" to create or bulk import.
                                </p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                                            <th className="p-4 sticky left-0 z-10 bg-slate-50 dark:bg-[#0B1120] min-w-[120px]">Class</th>
                                            {Array.from({ length: maxPeriodColumns }, (_, i) => (
                                                <th key={i} className="p-4 min-w-[170px]">Period {i + 1}</th>
                                            ))}
                                            <th className="p-4 text-right print:hidden">Edit</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {allDisplayGrades.map(g => {
                                            const rowPeriods = masterSchedule[g] || [];
                                            return (
                                                <tr key={g} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                                                    <td className="p-4 sticky left-0 z-10 bg-white dark:bg-[#131C31] border-r border-slate-100 dark:border-slate-800">
                                                        <p className="text-sm font-black uppercase text-slate-800 dark:text-white">{g}</p>
                                                        <p className="text-[10px] font-bold text-slate-400">{rowPeriods.length} slots</p>
                                                    </td>

                                                    {Array.from({ length: maxPeriodColumns }, (_, colIdx) => {
                                                        const p = rowPeriods[colIdx];
                                                        if (!p) {
                                                            return (
                                                                <td key={colIdx} className="p-2.5">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => { setGrade(g); setViewMode('editor'); }}
                                                                        className="w-full h-20 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-300 dark:text-slate-700 hover:border-[#42A5F5] hover:text-[#42A5F5] transition-all print:hidden"
                                                                    >
                                                                        + Empty
                                                                    </button>
                                                                </td>
                                                            );
                                                        }

                                                        const isBreak = p.teacherEmpId === 'BREAK' || p.subject === 'BREAK';
                                                        const cellKey = `${g}|${colIdx}`;
                                                        const hasClash = Boolean(conflictsMap.cellIssues[cellKey]?.length);
                                                        const isHighlighted = highlightTeacher && p.teacherEmpId === highlightTeacher;
                                                        const isDimmed = highlightTeacher && !isHighlighted;

                                                        return (
                                                            <td key={colIdx} className="p-2.5 align-top">
                                                                <div
                                                                    onClick={() => { setGrade(g); setViewMode('editor'); }}
                                                                    className={`p-3 rounded-2xl border cursor-pointer transition-all ${
                                                                        hasClash
                                                                            ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-400 ring-2 ring-rose-500/20'
                                                                            : isHighlighted
                                                                                ? 'bg-blue-50 dark:bg-blue-500/20 border-[#42A5F5] ring-2 ring-blue-500/30 scale-[1.02]'
                                                                                : isBreak
                                                                                    ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25'
                                                                                    : 'bg-slate-50/80 dark:bg-[#0B1120] border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5]'
                                                                    } ${isDimmed ? 'opacity-30' : ''}`}
                                                                >
                                                                    <p className="text-[10px] font-black text-[#42A5F5] whitespace-nowrap">
                                                                        {p.startTime} – {p.endTime}
                                                                    </p>
                                                                    <p className="text-xs font-black uppercase text-slate-800 dark:text-white truncate mt-1">
                                                                        {p.subject}
                                                                    </p>
                                                                    <div className="flex items-center justify-between gap-1 mt-1.5">
                                                                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                                                                            {isBreak ? 'Recess' : (teacherNameMap[p.teacherEmpId] || p.teacherEmpId)}
                                                                        </span>
                                                                        {p.room && p.room !== 'N/A' && (
                                                                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700 shrink-0">
                                                                                {p.room}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    {hasClash && (
                                                                        <p className="text-[9px] font-black text-rose-500 mt-1 uppercase">
                                                                            ⚠ {conflictsMap.cellIssues[cellKey][0]}
                                                                        </p>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        );
                                                    })}

                                                    <td className="p-4 text-right print:hidden">
                                                        <button
                                                            type="button"
                                                            onClick={() => { setGrade(g); setViewMode('editor'); }}
                                                            className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] hover:bg-[#42A5F5] hover:text-white transition-all"
                                                        >
                                                            <Edit3 size={15} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                ) : (
                    /* ==================== VIEW 2: SPLIT CLASS FOCUS EDITOR ==================== */
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        {/* Left Sidebar: Class List with Live Conflict Dots */}
                        <div className="lg:col-span-3 bg-white dark:bg-[#131C31] rounded-[2rem] p-4 border border-slate-200/80 dark:border-slate-800 shadow-sm h-fit">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-2 mb-3">
                                Classes ({allDisplayGrades.length})
                            </p>
                            <div className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible pb-1">
                                {allDisplayGrades.map(g => {
                                    const active = grade === g;
                                    const count = (masterSchedule[g] || []).length;
                                    const gradeHasClash = Object.keys(conflictsMap.cellIssues).some(k => k.startsWith(`${g}|`));
                                    return (
                                        <button
                                            key={g}
                                            type="button"
                                            onClick={() => setGrade(g)}
                                            className={`px-4 py-3 rounded-2xl text-left flex items-center justify-between gap-2 shrink-0 border transition-all ${
                                                active
                                                    ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-md shadow-blue-500/20'
                                                    : 'bg-slate-50 dark:bg-[#0B1120] text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-slate-800 hover:border-[#42A5F5]'
                                            }`}
                                        >
                                            <span className="text-xs font-black uppercase">Class {g}</span>
                                            <div className="flex items-center gap-1.5">
                                                {gradeHasClash && <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />}
                                                <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${
                                                    active ? 'bg-white/20 text-white' : 'bg-white dark:bg-slate-800 text-slate-400'
                                                }`}>
                                                    {count}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Right Panel: Selected Class Period Editor */}
                        <div className="lg:col-span-9 space-y-4">
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl p-4 md:px-6 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h3 className="text-base font-black uppercase text-slate-800 dark:text-white">
                                        Class {grade || '—'} • {day}
                                    </h3>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Swap teachers, adjust timing, or add/remove periods
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={handleAutoSort}
                                        className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-black uppercase flex items-center gap-1.5 hover:text-[#42A5F5]"
                                    >
                                        <ArrowUpDown size={14} /> Sort Time
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => addPeriod(true)}
                                        className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 text-xs font-black uppercase flex items-center gap-1.5"
                                    >
                                        <Coffee size={14} /> Break
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => addPeriod(false)}
                                        className="px-4 py-2.5 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase flex items-center gap-1.5 shadow-md shadow-blue-500/20"
                                    >
                                        <Plus size={14} /> Add Slot
                                    </button>
                                </div>
                            </div>

                            {periods.length === 0 ? (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-16 text-center">
                                    <Clock className="mx-auto text-slate-300 dark:text-slate-600 mb-3" size={44} />
                                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                                        No periods scheduled for Class {grade} on {day}
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {periods.map((p, index) => {
                                        const isBreak = p.teacherEmpId === 'BREAK' || p.subject === 'BREAK';
                                        const selectedTeacher = teachers.find(t => t.employeeId === p.teacherEmpId);
                                        const cellKey = `${grade}|${index}`;
                                        const clashReasons = conflictsMap.cellIssues[cellKey] || [];

                                        return (
                                            <div
                                                key={index}
                                                className={`bg-white dark:bg-[#131C31] p-4 rounded-3xl border shadow-sm relative ${
                                                    (activeTeacherDropdown === index || activeSubjectDropdown === index) ? 'z-40' : 'z-10'
                                                } ${
                                                    clashReasons.length > 0
                                                        ? 'border-rose-400 ring-2 ring-rose-500/15'
                                                        : isBreak
                                                            ? 'border-amber-200 dark:border-amber-500/30'
                                                            : 'border-slate-200/80 dark:border-slate-800'
                                                }`}
                                            >
                                                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-center">
                                                    <div className="xl:col-span-1 flex items-center justify-between">
                                                        <span className={`px-3 py-1.5 rounded-xl text-xs font-black ${
                                                            isBreak ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-600' : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                                        }`}>
                                                            {isBreak ? 'BRK' : `P${index + 1}`}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => removePeriod(index)}
                                                            className="xl:hidden p-2 text-slate-400 hover:text-rose-500"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>

                                                    {/* Start - End Time */}
                                                    <div className="xl:col-span-4 flex items-center gap-1.5">
                                                        {['startTime', 'endTime'].map((field, fIdx) => (
                                                            <React.Fragment key={field}>
                                                                <div className="flex-1 bg-slate-50 dark:bg-[#0B1120] px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-0.5">
                                                                    <input
                                                                        type="number"
                                                                        className="w-7 bg-transparent text-center text-sm font-black text-[#42A5F5] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                        value={p[field] ? p[field].split(':')[0] : ''}
                                                                        onChange={(e) => updateTime(index, field, 'hour', e.target.value)}
                                                                        onBlur={() => validateTimeOnBlur(index, field, 'hour')}
                                                                    />
                                                                    <span className="font-black text-slate-400">:</span>
                                                                    <input
                                                                        type="number"
                                                                        className="w-7 bg-transparent text-center text-sm font-black text-[#42A5F5] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                        value={p[field] ? p[field].split(':')[1]?.split(' ')[0] : ''}
                                                                        onChange={(e) => updateTime(index, field, 'minute', e.target.value)}
                                                                        onBlur={() => validateTimeOnBlur(index, field, 'minute')}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const next = [...periods];
                                                                            const [tPart, oldMod] = (next[index][field] || '08:30 AM').split(' ');
                                                                            next[index] = { ...next[index], [field]: `${tPart} ${oldMod === 'AM' ? 'PM' : 'AM'}` };
                                                                            setPeriods(next);
                                                                        }}
                                                                        className="ml-1 text-[10px] font-black px-1.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                                                    >
                                                                        {p[field]?.split(' ')[1] || 'AM'}
                                                                    </button>
                                                                </div>
                                                                {fIdx === 0 && <span className="text-slate-400 font-black">-</span>}
                                                            </React.Fragment>
                                                        ))}
                                                    </div>

                                                    {isBreak ? (
                                                        <div className="xl:col-span-6 flex items-center gap-2 text-amber-600 text-xs font-black uppercase px-2">
                                                            <Coffee size={15} /> Recess / Break Slot
                                                        </div>
                                                    ) : (
                                                        <>
                                                            {/* Teacher Selector */}
                                                            <div className="xl:col-span-3 relative">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setActiveSubjectDropdown(null);
                                                                        setActiveTeacherDropdown(activeTeacherDropdown === index ? null : index);
                                                                    }}
                                                                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-[#0B1120] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-black uppercase"
                                                                >
                                                                    <span className="truncate text-slate-800 dark:text-white">
                                                                        {selectedTeacher ? selectedTeacher.name : 'Assign Teacher'}
                                                                    </span>
                                                                    <ChevronDown size={14} className="text-slate-400 shrink-0" />
                                                                </button>

                                                                <AnimatePresence>
                                                                    {activeTeacherDropdown === index && (
                                                                        <>
                                                                            <div className="fixed inset-0 z-40" onClick={() => setActiveTeacherDropdown(null)} />
                                                                            <motion.div
                                                                                initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}
                                                                                className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl z-50 overflow-hidden max-h-52 overflow-y-auto"
                                                                            >
                                                                                {teachers.map(t => {
                                                                                    const status = getTeacherStatus(t.employeeId, p.startTime, p.endTime);
                                                                                    const isFree = status === 'Free';
                                                                                    return (
                                                                                        <button
                                                                                            type="button"
                                                                                            key={t.employeeId}
                                                                                            onClick={() => {
                                                                                                const next = [...periods];
                                                                                                next[index] = {
                                                                                                    ...next[index],
                                                                                                    teacherEmpId: t.employeeId,
                                                                                                    subject: t.subjects?.length === 1 ? t.subjects[0] : ''
                                                                                                };
                                                                                                setPeriods(next);
                                                                                                setActiveTeacherDropdown(null);
                                                                                            }}
                                                                                            className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left border-b border-slate-100 dark:border-slate-700/60 hover:bg-slate-50 dark:hover:bg-slate-800"
                                                                                        >
                                                                                            <div className="min-w-0">
                                                                                                <p className="text-xs font-black text-slate-800 dark:text-white truncate">{t.name}</p>
                                                                                                <p className="text-[10px] font-semibold text-slate-400 truncate">
                                                                                                    {(t.subjects || []).join(', ')}
                                                                                                </p>
                                                                                            </div>
                                                                                            <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase shrink-0 ${
                                                                                                isFree ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600' : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                                                            }`}>
                                                                                                {status}
                                                                                            </span>
                                                                                        </button>
                                                                                    );
                                                                                })}
                                                                            </motion.div>
                                                                        </>
                                                                    )}
                                                                </AnimatePresence>
                                                            </div>

                                                            {/* Subject Selector */}
                                                            <div className="xl:col-span-2 relative">
                                                                <button
                                                                    type="button"
                                                                    disabled={!p.teacherEmpId}
                                                                    onClick={() => {
                                                                        setActiveTeacherDropdown(null);
                                                                        setActiveSubjectDropdown(activeSubjectDropdown === index ? null : index);
                                                                    }}
                                                                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-[#0B1120] disabled:opacity-45 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-black uppercase"
                                                                >
                                                                    <span className="truncate text-slate-800 dark:text-white">
                                                                        {p.subject || 'Subject'}
                                                                    </span>
                                                                    <ChevronDown size={14} className="text-slate-400 shrink-0" />
                                                                </button>

                                                                <AnimatePresence>
                                                                    {activeSubjectDropdown === index && (
                                                                        <>
                                                                            <div className="fixed inset-0 z-40" onClick={() => setActiveSubjectDropdown(null)} />
                                                                            <motion.div
                                                                                initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}
                                                                                className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl z-50 overflow-hidden"
                                                                            >
                                                                                {(selectedTeacher?.subjects || []).map(sub => (
                                                                                    <button
                                                                                        type="button"
                                                                                        key={sub}
                                                                                        onClick={() => {
                                                                                            const next = [...periods];
                                                                                            next[index] = { ...next[index], subject: sub };
                                                                                            setPeriods(next);
                                                                                            setActiveSubjectDropdown(null);
                                                                                        }}
                                                                                        className="w-full text-left px-3 py-2.5 text-xs font-black uppercase text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-700/60 last:border-none"
                                                                                    >
                                                                                        {sub}
                                                                                    </button>
                                                                                ))}
                                                                            </motion.div>
                                                                        </>
                                                                    )}
                                                                </AnimatePresence>
                                                            </div>

                                                            {/* Room */}
                                                            <div className="xl:col-span-1">
                                                                <input
                                                                    type="text"
                                                                    placeholder="Room"
                                                                    value={p.room}
                                                                    onChange={(e) => {
                                                                        const next = [...periods];
                                                                        next[index] = { ...next[index], room: e.target.value };
                                                                        setPeriods(next);
                                                                    }}
                                                                    className="w-full px-2 py-2.5 bg-slate-50 dark:bg-[#0B1120] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-black text-center uppercase outline-none focus:border-[#42A5F5]"
                                                                />
                                                            </div>
                                                        </>
                                                    )}

                                                    <div className="hidden xl:flex xl:col-span-1 justify-end">
                                                        <button
                                                            type="button"
                                                            onClick={() => removePeriod(index)}
                                                            className="p-2.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>
                                                </div>

                                                {clashReasons.length > 0 && (
                                                    <p className="text-[11px] font-black text-rose-500 mt-2 ml-1">
                                                        ⚠ {clashReasons.join(' • ')}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {msg && <Toast message={msg} onClose={() => setMsg('')} />}
        </div>
    );
};

export default AdminEditTimetable;