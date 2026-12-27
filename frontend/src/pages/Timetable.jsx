import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Clock, MapPin, BookOpen, Clock3, Radio, Coffee,
    LayoutGrid, List, Printer, User, Sparkles
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Loader from '../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const DAYS_MAP = [
    { short: 'Mon', full: 'Monday' },
    { short: 'Tue', full: 'Tuesday' },
    { short: 'Wed', full: 'Wednesday' },
    { short: 'Thu', full: 'Thursday' },
    { short: 'Fri', full: 'Friday' },
    { short: 'Sat', full: 'Saturday' }
];

const parseTimeToMinutes = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
    const [time, modifier] = timeStr.trim().toUpperCase().split(' ');
    let [hours, minutes] = time.split(':').map(Number);
    if (modifier === 'PM' && hours !== 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return hours * 60 + (minutes || 0);
};

const Timetable = ({ user: propUser }) => {
    const navigate = useNavigate();

    const user = useMemo(() => {
        if (propUser && propUser.grade) return propUser;
        try {
            return JSON.parse(localStorage.getItem('user') || '{}');
        } catch {
            return propUser || {};
        }
    }, [propUser]);

    const todayName = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(new Date());
    const [activeDay, setActiveDay] = useState(todayName === 'Sunday' ? 'Monday' : todayName);
    const [viewMode, setViewMode] = useState('day'); // 'day' | 'week'
    const [timetable, setTimetable] = useState(null);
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
        const fetchTimetable = async () => {
            if (!user?.grade) {
                setLoading(false);
                return;
            }
            try {
                const { data } = await API.get(`/timetable/${encodeURIComponent(user.grade)}`);
                setTimetable(data);
            } catch (err) {
                console.error('Timetable fetch error');
            } finally {
                setLoading(false);
            }
        };
        fetchTimetable();
    }, [user?.grade]);

    const sortedPeriods = useMemo(() => {
        const currentSchedule = timetable?.schedule?.find((d) => d.day === activeDay);
        if (!currentSchedule?.periods) return [];
        return [...currentSchedule.periods].sort(
            (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime)
        );
    }, [timetable, activeDay]);

    // Live / Next Period Banner for Today
    const liveStatus = useMemo(() => {
        if (activeDay !== todayName || sortedPeriods.length === 0) return null;
        for (const p of sortedPeriods) {
            const s = parseTimeToMinutes(p.startTime);
            const e = parseTimeToMinutes(p.endTime);
            if (s > 0 && e > 0 && nowMins >= s && nowMins < e) {
                return { type: 'live', period: p };
            }
        }
        const upcoming = sortedPeriods.find((p) => parseTimeToMinutes(p.startTime) > nowMins);
        if (upcoming) return { type: 'next', period: upcoming };
        return null;
    }, [sortedPeriods, activeDay, todayName, nowMins]);

    const handleExportWeeklyPDF = () => {
        if (!timetable?.schedule?.length) return;

        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const schoolName = user?.schoolData?.schoolName || 'EduFlowAI Campus Portal';

        doc.setFillColor(30, 111, 217);
        doc.rect(0, 0, pageW, 24, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text(`${schoolName.toUpperCase()} — CLASS ${user?.grade || ''} TIMETABLE`, 12, 11);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(`Student: ${(user?.name || '').toUpperCase()}  •  Weekly Class Schedule (Mon – Sat)`, 12, 18);

        const maxCols = Math.max(
            6,
            ...DAYS_MAP.map((d) => (timetable.schedule.find((x) => x.day === d.full)?.periods || []).length)
        );

        const head = [['Day', ...Array.from({ length: maxCols }, (_, i) => `Period ${i + 1}`)]];
        const body = DAYS_MAP.map((d) => {
            const list = [...(timetable.schedule.find((x) => x.day === d.full)?.periods || [])]
                .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
            const cells = Array.from({ length: maxCols }, (_, idx) => {
                const p = list[idx];
                if (!p) return '—';
                const isBreak = String(p.subject || '').trim().toUpperCase() === 'BREAK' || p.teacherEmpId === 'BREAK';
                if (isBreak) return `${p.startTime} - ${p.endTime}\nBREAK`;
                const roomTxt = p.room && p.room !== 'N/A' ? ` (${p.room})` : '';
                return `${p.startTime} - ${p.endTime}\n${p.subject}\n${p.teacherName || ''}${roomTxt}`;
            });
            return [d.full, ...cells];
        });

        autoTable(doc, {
            startY: 30,
            head,
            body,
            theme: 'grid',
            margin: { left: 10, right: 10 },
            headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5, halign: 'center' },
            styles: { fontSize: 7.8, cellPadding: 3, valign: 'middle', textColor: [30, 41, 59] },
            columnStyles: { 0: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'center', cellWidth: 25 } }
        });

        doc.save(`Timetable_Class_${(user?.grade || 'Schedule').replace(/[^a-z0-9]/gi, '_')}.pdf`);
    };

    if (loading) return <Loader />;

    const maxWeekSlots = Math.max(
        1,
        ...DAYS_MAP.map((d) => (timetable?.schedule?.find((x) => x.day === d.full)?.periods || []).length)
    );

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-24 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden overscroll-none fixed inset-0 overflow-y-auto">
            {/* ==================== HEADER (Preserved #42A5F5 Color & Glass Controls) ==================== */}
            <div className="bg-[#42A5F5] text-white px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3.5rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-600/20 to-transparent pointer-events-none" />

                <div className="max-w-5xl mx-auto relative z-10 space-y-6">
                    <div className="flex justify-between items-center gap-3">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl active:scale-90 border border-white/25 text-white transition-all shrink-0"
                        >
                            <ArrowLeft size={22} />
                        </button>

                        <div className="flex flex-col items-center text-center">
                            <h1 className="text-3xl md:text-4xl font-black italic tracking-tight capitalize">
                                Class Schedule
                            </h1>
                            <p className="text-xs md:text-sm font-black text-white/90 tracking-[0.2em] mt-1 uppercase">
                                {user?.grade ? `Class ${user.grade}` : 'Not Assigned'}
                            </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => setViewMode(viewMode === 'day' ? 'week' : 'day')}
                                className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl border border-white/25 text-white active:scale-95 transition-all"
                                title={viewMode === 'day' ? 'Week Matrix' : 'Day View'}
                            >
                                {viewMode === 'day' ? <LayoutGrid size={20} /> : <List size={20} />}
                            </button>
                            <button
                                type="button"
                                onClick={handleExportWeeklyPDF}
                                className="hidden sm:flex bg-white/20 hover:bg-white/30 px-3.5 py-3 rounded-2xl border border-white/25 text-white items-center gap-1.5 text-xs font-black uppercase active:scale-95 transition-all"
                                title="Download Timetable PDF"
                            >
                                <Printer size={18} /> PDF
                            </button>
                        </div>
                    </div>

                    {/* Day Selector Pills */}
                    {viewMode === 'day' && (
                        <div className="flex justify-between overflow-x-auto gap-2.5 no-scrollbar py-1">
                            {DAYS_MAP.map((day) => {
                                const count = (timetable?.schedule?.find((d) => d.day === day.full)?.periods || [])
                                    .filter((p) => String(p.subject || '').trim().toUpperCase() !== 'BREAK').length;
                                const active = activeDay === day.full;
                                const isToday = day.full === todayName;

                                return (
                                    <button
                                        key={day.full}
                                        type="button"
                                        onClick={() => setActiveDay(day.full)}
                                        className={`flex-1 min-w-[66px] py-3 px-2 rounded-2xl transition-all duration-200 border flex flex-col items-center gap-1 ${active
                                            ? 'bg-white text-[#42A5F5] border-white shadow-md scale-[1.03]'
                                            : 'bg-white/15 text-white/90 border-white/20 hover:bg-white/25'
                                            }`}
                                    >
                                        <div className="flex items-center gap-1">
                                            <span className="text-xs font-black uppercase tracking-wider">{day.short}</span>
                                            {isToday && (
                                                <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-emerald-300'}`} />
                                            )}
                                        </div>
                                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${active ? 'bg-blue-50 text-[#42A5F5]' : 'bg-white/15 text-white'
                                            }`}>
                                            {count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="px-4 md:px-10 -mt-12 relative z-20 max-w-5xl mx-auto space-y-4">

                {viewMode === 'week' ? (
                    /* ==================== FULL WEEK MATRIX ==================== */
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-xl overflow-hidden">
                        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                <Sparkles size={16} className="text-[#42A5F5]" /> Weekly Class Matrix
                            </h3>
                            <button
                                type="button"
                                onClick={handleExportWeeklyPDF}
                                className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black uppercase flex items-center gap-1.5"
                            >
                                <Printer size={14} /> Download PDF
                            </button>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        <th className="p-4 sticky left-0 z-10 bg-slate-50 dark:bg-[#0B1120] min-w-[115px]">Day</th>
                                        {Array.from({ length: maxWeekSlots }, (_, i) => (
                                            <th key={i} className="p-4 min-w-[165px]">Slot {i + 1}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {DAYS_MAP.map((d) => {
                                        const list = [...(timetable?.schedule?.find((x) => x.day === d.full)?.periods || [])]
                                            .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
                                        const isToday = d.full === todayName;

                                        return (
                                            <tr key={d.full} className={isToday ? 'bg-blue-50/30 dark:bg-blue-500/5' : ''}>
                                                <td className="p-4 sticky left-0 z-10 bg-white dark:bg-[#131C31] border-r border-slate-100 dark:border-slate-800">
                                                    <span className="text-xs font-black uppercase text-slate-800 dark:text-white">{d.full}</span>
                                                    {isToday && (
                                                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#42A5F5] text-white text-[9px] font-black uppercase">Today</span>
                                                    )}
                                                </td>
                                                {Array.from({ length: maxWeekSlots }, (_, idx) => {
                                                    const p = list[idx];
                                                    if (!p) return <td key={idx} className="p-3 text-center text-xs text-slate-300 dark:text-slate-700">—</td>;
                                                    const isBreak = String(p.subject || '').trim().toUpperCase() === 'BREAK' || p.teacherEmpId === 'BREAK';
                                                    return (
                                                        <td key={idx} className="p-2.5 align-top">
                                                            <div className={`p-3 rounded-2xl border ${isBreak
                                                                ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30'
                                                                : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200/80 dark:border-slate-800'
                                                                }`}>
                                                                <p className="text-[10px] font-black text-[#42A5F5] whitespace-nowrap">
                                                                    {p.startTime} – {p.endTime}
                                                                </p>
                                                                <p className="text-xs font-black uppercase text-slate-800 dark:text-white truncate mt-1">
                                                                    {isBreak ? 'Recess / Break' : p.subject}
                                                                </p>
                                                                {!isBreak && (
                                                                    <p className="text-[10px] font-bold text-slate-400 truncate mt-1">
                                                                        {p.teacherName || 'Faculty'} {p.room && p.room !== 'N/A' ? `• ${p.room}` : ''}
                                                                    </p>
                                                                )}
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
                    /* ==================== DAY VIEW ==================== */
                    <>
                        {/* Live / Upcoming Class Highlight Banner */}
                        {liveStatus && (
                            <div className={`rounded-3xl p-4 md:px-6 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${liveStatus.type === 'live'
                                ? 'bg-gradient-to-r from-emerald-500 to-teal-600'
                                : 'bg-gradient-to-r from-indigo-500 to-blue-600'
                                }`}>
                                <div className="flex items-center gap-3">
                                    <div className="p-2 rounded-xl bg-white/20 shrink-0">
                                        {liveStatus.type === 'live' ? <Radio size={18} className="animate-pulse" /> : <Clock3 size={18} />}
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest opacity-85">
                                            {liveStatus.type === 'live' ? 'Ongoing Period Right Now' : 'Next Class Coming Up'}
                                        </p>
                                        <p className="text-sm md:text-base font-black uppercase">
                                            {String(liveStatus.period.subject || '').toUpperCase() === 'BREAK'
                                                ? 'Recess / Lunch Break'
                                                : `${liveStatus.period.subject} • ${liveStatus.period.teacherName || 'Faculty'}`}
                                        </p>
                                    </div>
                                </div>
                                <span className="px-3.5 py-1.5 rounded-xl bg-white/20 text-xs font-black uppercase self-start sm:self-auto">
                                    {liveStatus.period.startTime} – {liveStatus.period.endTime}
                                </span>
                            </div>
                        )}

                        {sortedPeriods.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {sortedPeriods.map((item, index) => {
                                    const isBreak =
                                        String(item.subject || '').trim().toUpperCase() === 'BREAK' ||
                                        String(item.teacherEmpId || '').trim().toUpperCase() === 'BREAK';
                                    const startM = parseTimeToMinutes(item.startTime);
                                    const endM = parseTimeToMinutes(item.endTime);
                                    const isLiveNow = activeDay === todayName && startM > 0 && endM > 0 && nowMins >= startM && nowMins < endM;
                                    const isSub = item.isArrangement === true;

                                    if (isBreak) {
                                        return (
                                            <div
                                                key={index}
                                                className="md:col-span-2 bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-3xl px-5 py-4 flex flex-wrap items-center justify-between gap-3"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="p-2.5 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400">
                                                        <Coffee size={18} />
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-black uppercase text-amber-800 dark:text-amber-300">
                                                            Recess / Lunch Break
                                                        </p>
                                                        <p className="text-xs font-semibold text-amber-600/80 dark:text-amber-400/80">
                                                            Scheduled school break
                                                        </p>
                                                    </div>
                                                </div>
                                                <span className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#131C31] border border-amber-200 dark:border-amber-500/30 text-xs font-black text-amber-600 dark:text-amber-400">
                                                    {item.startTime} – {item.endTime}
                                                </span>
                                            </div>
                                        );
                                    }


                                    return (
                                        <motion.div
                                            key={index}
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ delay: Math.min(index * 0.04, 0.2) }}
                                            className={`bg-white dark:bg-[#131C31] p-5 rounded-[2rem] border shadow-sm hover:shadow-lg transition-all flex items-center gap-4 relative overflow-hidden ${isLiveNow
                                                ? 'border-emerald-400 ring-2 ring-emerald-500/20'
                                                : isSub
                                                    ? 'border-purple-400 ring-2 ring-purple-500/15'
                                                    : 'border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5]'
                                                }`}
                                        >
                                            <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${isLiveNow ? 'bg-emerald-500' : 'bg-[#42A5F5]'}`} />

                                            <div className={`ml-1.5 px-3.5 py-3 rounded-2xl text-center min-w-[96px] shrink-0 border ${isLiveNow
                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                                                : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 text-[#42A5F5]'
                                                }`}>
                                                <p className="text-xs font-black whitespace-nowrap">{item.startTime}</p>
                                                <p className="text-[9px] font-bold opacity-60 my-0.5">TO</p>
                                                <p className="text-xs font-black whitespace-nowrap">{item.endTime}</p>
                                            </div>

                                            <div className="flex-1 min-w-0 space-y-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <h3 className="font-black text-slate-800 dark:text-white text-base md:text-lg uppercase truncate">
                                                        {item.subject}
                                                    </h3>
                                                    {(isLiveNow || isSub) && (
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            {isLiveNow && (
                                                                <span className="px-2 py-0.5 rounded-lg bg-emerald-500 text-white text-[9px] font-black uppercase">
                                                                    Live
                                                                </span>
                                                            )}
                                                            {isSub && (
                                                                <span className="px-2 py-0.5 rounded-lg bg-purple-600 text-white text-[9px] font-black uppercase">
                                                                    Sub • Today
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>

                                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate capitalize">
                                                    <User size={13} className="text-[#42A5F5] shrink-0" />
                                                    {item.teacherName || 'Faculty'}
                                                </p>

                                                <span className="inline-flex items-center gap-1 text-[11px] font-black text-[#42A5F5] bg-blue-50 dark:bg-blue-500/15 px-3 py-1 rounded-xl">
                                                    <MapPin size={11} /> Room: {item.room || 'N/A'}
                                                </span>
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="text-center py-20 bg-white dark:bg-[#131C31] rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800">
                                <BookOpen className="mx-auto text-slate-300 dark:text-slate-600 mb-4" size={54} />
                                <p className="text-slate-500 dark:text-slate-400 font-black text-base uppercase">
                                    Free from {activeDay}'s classes! ⚡
                                </p>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default Timetable;