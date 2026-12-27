import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Clock, MapPin, GraduationCap, CalendarDays,
    Sparkles, Printer, LayoutGrid, List, BookOpen, Layers,
    TrendingUp, Radio, Coffee, Hash
} from 'lucide-react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import API from '../api';
import Loader from '../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_WITH_SUN = ['Sunday', ...ALL_DAYS];

const parseTimeToMinutes = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
    const [time, modifier] = timeStr.trim().toUpperCase().split(' ');
    let [hours, minutes] = time.split(':').map(Number);
    if (modifier === 'PM' && hours !== 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return hours * 60 + (minutes || 0);
};

const FacultyScheduleView = () => {
    const navigate = useNavigate();
    const { empId } = useParams();
    const location = useLocation();

    const todayName = WEEKDAYS_WITH_SUN[new Date().getDay()];
    const defaultDay = ALL_DAYS.includes(todayName) ? todayName : 'Monday';

    const [scheduleData, setScheduleData] = useState([]);
    const [teacherInfo, setTeacherInfo] = useState(location.state?.teacher || null);
    const [day, setDay] = useState(defaultDay);
    const [viewMode, setViewMode] = useState('day'); // 'day' | 'week'
    const [loading, setLoading] = useState(true);
    const [nowMins, setNowMins] = useState(() => {
        const d = new Date();
        return d.getHours() * 60 + d.getMinutes();
    });

    useEffect(() => {
        const timer = setInterval(() => {
            const d = new Date();
            setNowMins(d.getHours() * 60 + d.getMinutes());
        }, 60000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        const fetchAll = async () => {
            try {
                setLoading(true);
                const calls = [API.get(`/timetable/admin/teacher-schedule/${empId}`)];
                if (!teacherInfo) {
                    calls.push(API.get('/timetable/teachers-list').catch(() => ({ data: [] })));
                }
                const [schedRes, teachersRes] = await Promise.all(calls);
                setScheduleData(Array.isArray(schedRes.data?.schedule) ? schedRes.data.schedule : []);

                if (teachersRes?.data) {
                    const matched = teachersRes.data.find((t) => t.employeeId === empId);
                    if (matched) setTeacherInfo(matched);
                }
            } catch (err) {
                console.error('Faculty Schedule Fetch Error:', err);
            } finally {
                setLoading(false);
            }
        };
        fetchAll();
    }, [empId]);

    // Weekly Workload Summary Metrics
    const weeklyStats = useMemo(() => {
        let totalWeeklyPeriods = 0;
        const classSet = new Set();
        let busiestDay = { day: '—', count: 0 };

        scheduleData.forEach((d) => {
            const count = (d.periods || []).length;
            totalWeeklyPeriods += count;
            if (count > busiestDay.count) {
                busiestDay = { day: d.day, count };
            }
            (d.periods || []).forEach((p) => p.grade && classSet.add(p.grade));
        });

        const selectedPeriods = scheduleData.find((d) => d.day === day)?.periods || [];

        return {
            totalWeeklyPeriods,
            uniqueClasses: Array.from(classSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
            busiestDay,
            selectedDayCount: selectedPeriods.length
        };
    }, [scheduleData, day]);

    const periods = useMemo(() => {
        const dayObj = scheduleData.find((d) => d.day === day);
        return dayObj ? dayObj.periods : [];
    }, [scheduleData, day]);

    // Export Official Landscape A4 Weekly Timetable PDF for this Teacher
    const handleExportWeeklyPDF = () => {
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
        const schoolTitle = currentUser?.schoolData?.schoolName || 'EduFlowAI Campus Portal';
        const displayName = teacherInfo?.name || empId;

        // Top Banner
        doc.setFillColor(30, 111, 217);
        doc.rect(0, 0, pageW, 25, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text(`${schoolTitle.toUpperCase()} — FACULTY WEEKLY TIMETABLE`, 12, 11);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        const subText = `Faculty: ${displayName} (${empId})  •  Subjects: ${(teacherInfo?.subjects || []).join(', ') || 'General'}  •  Total Weekly Load: ${weeklyStats.totalWeeklyPeriods} Periods`;
        doc.text(subText, 12, 18.5);

        const maxCols = Math.max(
            6,
            ...ALL_DAYS.map((d) => (scheduleData.find((x) => x.day === d)?.periods || []).length)
        );

        const head = [['Day', ...Array.from({ length: maxCols }, (_, i) => `Slot ${i + 1}`)]];
        const body = ALL_DAYS.map((dayName) => {
            const list = scheduleData.find((x) => x.day === dayName)?.periods || [];
            const cells = Array.from({ length: maxCols }, (_, idx) => {
                const p = list[idx];
                if (!p) return '—';
                const roomTag = p.room && p.room !== 'N/A' ? ` (${p.room})` : '';
                return `${p.startTime} - ${p.endTime}\n${p.subject}\nClass ${p.grade}${roomTag}`;
            });
            return [dayName, ...cells];
        });

        autoTable(doc, {
            startY: 31,
            head,
            body,
            theme: 'grid',
            margin: { left: 10, right: 10, bottom: 16 },
            headStyles: {
                fillColor: [15, 23, 42],
                textColor: [255, 255, 255],
                fontSize: 8.5,
                halign: 'center'
            },
            styles: {
                fontSize: 8,
                cellPadding: 3,
                valign: 'middle',
                lineColor: [203, 213, 225],
                lineWidth: 0.25,
                textColor: [30, 41, 59]
            },
            columnStyles: {
                0: {
                    fontStyle: 'bold',
                    fillColor: [241, 245, 249],
                    halign: 'center',
                    cellWidth: 26
                }
            },
            didParseCell: (data) => {
                if (data.section === 'body' && data.column.index > 0 && data.cell.raw === '—') {
                    data.cell.styles.halign = 'center';
                    data.cell.styles.textColor = [148, 163, 184];
                }
            },
            didDrawPage: () => {
                doc.setFontSize(8);
                doc.setTextColor(148, 163, 184);
                doc.text(`Generated on ${new Date().toLocaleDateString('en-IN')} • EduFlowAI`, 10, pageH - 6);
                doc.text('Principal Signature: ______________________', pageW - 72, pageH - 6);
            }
        });

        const safeName = displayName.replace(/\s+/g, '_');
        doc.save(`Faculty_Schedule_${safeName}_${empId}.pdf`);
    };

    if (loading) return <Loader />;

    const maxWeekSlots = Math.max(
        1,
        ...ALL_DAYS.map((d) => (scheduleData.find((x) => x.day === d)?.periods || []).length)
    );

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {/* ==================== HERO HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <div className="max-w-6xl mx-auto relative z-10 space-y-6">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <button
                                type="button"
                                onClick={() => navigate(-1)}
                                className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest">
                                        <Hash size={10} /> {empId}
                                    </span>
                                    {(teacherInfo?.subjects || []).slice(0, 3).map((sub, i) => (
                                        <span
                                            key={i}
                                            className="px-2.5 py-0.5 rounded-full bg-slate-900/20 text-[10px] font-black uppercase tracking-wider"
                                        >
                                            {sub}
                                        </span>
                                    ))}
                                </div>
                                <h1 className="text-2xl md:text-3xl font-black tracking-tight capitalize truncate">
                                    {teacherInfo?.name || `Faculty ${empId}`}
                                </h1>
                                <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                    Individual Teaching Timeline &amp; Weekly Workload Matrix
                                </p>
                            </div>
                        </div>

                        {/* View Switcher + PDF Button */}
                        <div className="flex flex-wrap items-center gap-2.5">
                            <div className="bg-slate-900/20 backdrop-blur-md p-1 rounded-xl border border-white/20 flex gap-1">
                                <button
                                    type="button"
                                    onClick={() => setViewMode('day')}
                                    className={`px-3.5 py-2 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all ${
                                        viewMode === 'day' ? 'bg-white text-[#1E6FD9] shadow-sm' : 'text-white/85 hover:bg-white/10'
                                    }`}
                                >
                                    <List size={14} /> Day Timeline
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setViewMode('week')}
                                    className={`px-3.5 py-2 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all ${
                                        viewMode === 'week' ? 'bg-white text-[#1E6FD9] shadow-sm' : 'text-white/85 hover:bg-white/10'
                                    }`}
                                >
                                    <LayoutGrid size={14} /> Week Matrix
                                </button>
                            </div>

                            <button
                                type="button"
                                onClick={handleExportWeeklyPDF}
                                className="px-4 py-2.5 rounded-xl bg-white text-[#1E6FD9] hover:bg-blue-50 text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-1.5 active:scale-95 transition-all"
                            >
                                <Printer size={14} /> Export PDF
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">

                {/* 1. WEEKLY WORKLOAD KPI CARDS */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Weekly Load</p>
                            <p className="text-2xl font-black text-[#42A5F5] mt-1">
                                {weeklyStats.totalWeeklyPeriods} <span className="text-xs font-bold text-slate-400">Slots</span>
                            </p>
                        </div>
                        <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                            <Layers size={20} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div className="min-w-0 pr-2">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Classes Taught</p>
                            <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">
                                {weeklyStats.uniqueClasses.length}
                            </p>
                            <p className="text-[10px] font-bold text-slate-400 truncate mt-0.5">
                                {weeklyStats.uniqueClasses.join(', ') || 'None'}
                            </p>
                        </div>
                        <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500 shrink-0">
                            <GraduationCap size={20} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Peak Day</p>
                            <p className="text-xl font-black text-emerald-500 mt-1">
                                {weeklyStats.busiestDay.count > 0 ? weeklyStats.busiestDay.day.slice(0, 3) : '—'}
                            </p>
                            <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                                {weeklyStats.busiestDay.count} periods max
                            </p>
                        </div>
                        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500">
                            <TrendingUp size={20} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{day.slice(0, 3)} Load</p>
                            <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">
                                {weeklyStats.selectedDayCount} <span className="text-xs font-bold text-slate-400">Slots</span>
                            </p>
                        </div>
                        <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-500">
                            <Clock size={20} />
                        </div>
                    </div>
                </div>

                {/* 2. VIEW SWITCH: DAY TIMELINE vs FULL WEEK MATRIX */}
                {viewMode === 'week' ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
                        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                <Sparkles size={16} className="text-[#42A5F5]" /> Complete Weekly Matrix (Mon – Sat)
                            </h3>
                            <span className="text-[11px] font-bold text-slate-400">Tap any day row to open Timeline</span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        <th className="p-4 sticky left-0 z-10 bg-slate-50 dark:bg-[#0B1120] min-w-[125px]">Day</th>
                                        {Array.from({ length: maxWeekSlots }, (_, i) => (
                                            <th key={i} className="p-4 min-w-[170px]">Slot {i + 1}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {ALL_DAYS.map((dName) => {
                                        const list = scheduleData.find((x) => x.day === dName)?.periods || [];
                                        const isToday = dName === todayName;
                                        return (
                                            <tr
                                                key={dName}
                                                onClick={() => { setDay(dName); setViewMode('day'); }}
                                                className={`cursor-pointer transition-colors ${
                                                    isToday
                                                        ? 'bg-blue-50/40 dark:bg-blue-500/5 hover:bg-blue-50/80'
                                                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                                                }`}
                                            >
                                                <td className="p-4 sticky left-0 z-10 bg-white dark:bg-[#131C31] border-r border-slate-100 dark:border-slate-800">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs font-black uppercase text-slate-800 dark:text-white">{dName}</span>
                                                        {isToday && (
                                                            <span className="px-1.5 py-0.5 rounded bg-[#42A5F5] text-white text-[9px] font-black uppercase">
                                                                Today
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[10px] font-bold text-slate-400 mt-0.5">{list.length} period(s)</p>
                                                </td>
                                                {Array.from({ length: maxWeekSlots }, (_, idx) => {
                                                    const p = list[idx];
                                                    if (!p) {
                                                        return (
                                                            <td key={idx} className="p-3 text-center text-xs font-bold text-slate-300 dark:text-slate-700">
                                                                —
                                                            </td>
                                                        );
                                                    }
                                                    return (
                                                        <td key={idx} className="p-2.5 align-top">
                                                            <div className={`p-3 rounded-2xl border ${
                                                                p.isArrangement
                                                                    ? 'bg-purple-50/70 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/30'
                                                                    : p.isCoveredBySubstitute
                                                                        ? 'bg-amber-50/60 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 opacity-75'
                                                                        : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200/80 dark:border-slate-800'
                                                            }`}>
                                                                <div className="flex items-center justify-between gap-1">
                                                                    <p className="text-[10px] font-black text-[#42A5F5] whitespace-nowrap">
                                                                        {p.startTime} – {p.endTime}
                                                                    </p>
                                                                    {p.isArrangement && (
                                                                        <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white text-[8px] font-black uppercase">
                                                                            Sub
                                                                        </span>
                                                                    )}
                                                                    {p.isCoveredBySubstitute && (
                                                                        <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[8px] font-black uppercase">
                                                                            Covered
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <p className="text-xs font-black uppercase text-slate-800 dark:text-white truncate mt-1">
                                                                    {p.subject}
                                                                </p>
                                                                <div className="flex items-center justify-between gap-1 mt-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                                                    <span>Class {p.grade}</span>
                                                                    {p.room && p.room !== 'N/A' && (
                                                                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-black">
                                                                            {p.room}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : (
                    /* ==================== DAY TIMELINE VIEW ==================== */
                    <div className="space-y-5">
                        {/* Weekday Selector with Period Counts */}
                        <div className="bg-white dark:bg-[#131C31] p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex gap-1.5 overflow-x-auto scrollbar-hide">
                            {ALL_DAYS.map((d) => {
                                const count = (scheduleData.find((x) => x.day === d)?.periods || []).length;
                                const active = day === d;
                                const isToday = d === todayName;
                                return (
                                    <button
                                        key={d}
                                        type="button"
                                        onClick={() => setDay(d)}
                                        className={`flex-1 min-w-[110px] py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                            active
                                                ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/20'
                                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                                        }`}
                                    >
                                        <span>{d.slice(0, 3)}</span>
                                        <span className={`px-1.5 py-0.5 rounded-md text-[10px] ${
                                            active ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                        }`}>
                                            {count}
                                        </span>
                                        {isToday && !active && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Today" />
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Timeline Cards with Free Gap Indicators & LIVE NOW Badge */}
                        <AnimatePresence mode="wait">
                            <motion.div
                                key={day}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -8 }}
                                transition={{ duration: 0.2 }}
                                className="space-y-3.5 max-w-4xl mx-auto"
                            >
                                {periods.length === 0 ? (
                                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-16 text-center">
                                        <CalendarDays className="mx-auto text-slate-300 dark:text-slate-600 mb-3" size={48} />
                                        <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                                            No classes scheduled on {day}
                                        </p>
                                    </div>
                                ) : (
                                    periods.map((p, index) => {
                                        const startM = parseTimeToMinutes(p.startTime);
                                        const endM = parseTimeToMinutes(p.endTime);
                                        const isLiveNow = day === todayName && startM > 0 && endM > 0 && nowMins >= startM && nowMins < endM;

                                        // Check gap from previous period
                                        const prev = index > 0 ? periods[index - 1] : null;
                                        const prevEndM = prev ? parseTimeToMinutes(prev.endTime) : 0;
                                        const gapMins = prev && prevEndM > 0 && startM > prevEndM ? startM - prevEndM : 0;

                                        return (
                                            <React.Fragment key={index}>
                                                {gapMins >= 10 && (
                                                    <div className="flex items-center justify-center gap-2 py-1">
                                                        <div className="h-px flex-1 bg-dashed bg-slate-200 dark:bg-slate-800" />
                                                        <span className="px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                                                            <Coffee size={11} /> Free Gap • {gapMins} mins ({prev.endTime} – {p.startTime})
                                                        </span>
                                                        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                                                    </div>
                                                )}

                                                <div
                                                    className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden transition-all ${
                                                        isLiveNow
                                                            ? 'border-emerald-400 ring-2 ring-emerald-500/20 shadow-lg'
                                                            : 'border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5]'
                                                    }`}
                                                >
                                                    <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${isLiveNow ? 'bg-emerald-500' : 'bg-[#42A5F5]'}`} />

                                                    <div className="flex items-center gap-4 ml-2">
                                                        <div className={`px-4 py-3 rounded-2xl text-center min-w-[112px] shrink-0 border ${
                                                            isLiveNow
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                                                                : 'bg-blue-50 dark:bg-blue-500/15 border-blue-100 dark:border-blue-500/25 text-[#42A5F5]'
                                                        }`}>
                                                            <p className="text-xs font-black whitespace-nowrap">{p.startTime}</p>
                                                            <p className="text-[9px] font-bold opacity-60 my-0.5">TO</p>
                                                            <p className="text-xs font-black whitespace-nowrap">{p.endTime}</p>
                                                        </div>

                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-2 mb-1">
                                                                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1">
                                                                    <BookOpen size={11} /> Period {index + 1}
                                                                </span>
                                                                {isLiveNow && !p.isCoveredBySubstitute && (
                                                                    <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-black uppercase tracking-wider flex items-center gap-1">
                                                                        <Radio size={10} className="animate-pulse" /> Live Now
                                                                    </span>
                                                                )}
                                                                {p.isArrangement && (
                                                                    <span className="px-2.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 text-[9px] font-black uppercase tracking-wider">
                                                                        Arrangement • For {p.coveringFor || 'Absent Teacher'}
                                                                    </span>
                                                                )}
                                                                {p.isCoveredBySubstitute && (
                                                                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px] font-black uppercase tracking-wider">
                                                                        Covered Today by {p.coveredBy || 'Substitute'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">
                                                                {p.subject}
                                                            </h3>
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-2.5 ml-2 md:ml-0">
                                                        <span className="px-4 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                                            <GraduationCap size={15} className="text-[#42A5F5]" /> Class {p.grade}
                                                        </span>
                                                        <span className="px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/25 text-xs font-black uppercase text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                                                            <MapPin size={14} /> Room: {p.room || 'N/A'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </React.Fragment>
                                        );
                                    })
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>
                )}
            </div>
        </div>
    );
};

export default FacultyScheduleView;