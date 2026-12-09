import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, Calendar as CalendarIcon, AlignLeft, CalendarDays, Clock,
    History, ChevronDown, ChevronLeft, ChevronRight, Sparkles, Printer,
    LayoutGrid, List, CheckCircle2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const EVENT_TYPES = ['Holiday', 'Exam', 'PTM', 'Event'];

const EVENT_THEME = {
    Holiday: {
        badge: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30',
        dot: 'bg-rose-500',
        cellBg: 'bg-rose-50/90 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-200/80 dark:border-rose-500/30'
    },
    Exam: {
        badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30',
        dot: 'bg-amber-500',
        cellBg: 'bg-amber-50/90 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30'
    },
    PTM: {
        badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30',
        dot: 'bg-indigo-500',
        cellBg: 'bg-indigo-50/90 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-500/30'
    },
    Event: {
        badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30',
        dot: 'bg-emerald-500',
        cellBg: 'bg-emerald-50/90 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30'
    }
};

const parseDMY = (str) => {
    if (!str) return null;
    const parts = String(str).split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const dt = new Date(parts[2], parts[1] - 1, parts[0]);
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
};

const formatDMY = (dt) =>
    `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;

const parseEventMeta = (evt) => {
    const startDt = parseDMY(evt.date) || (evt.rawDate ? new Date(evt.rawDate) : null);
    if (startDt) startDt.setHours(0, 0, 0, 0);

    const durMatch = (evt.description || '').match(/Duration:\s*From\s*(\d{2}-\d{2}-\d{4})\s*To\s*(\d{2}-\d{2}-\d{4})/i);
    const endDt = durMatch ? (parseDMY(durMatch[2]) || startDt) : startDt;
    if (endDt) endDt.setHours(0, 0, 0, 0);

    const cleanDesc = (evt.description || '')
        .replace(/\|?\s*Duration:\s*From\s*\d{2}-\d{2}-\d{4}\s*To\s*\d{2}-\d{2}-\d{4}/i, '')
        .trim();

    return {
        startDt,
        endDt: endDt || startDt,
        toDateStr: durMatch ? durMatch[2] : '',
        isMultiDay: Boolean(durMatch),
        cleanDesc
    };
};

const TeacherAcademicCalendar = () => {
    const navigate = useNavigate();
    const sessionRef = useRef(null);

    const today = useMemo(() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
    }, []);

    const [loading, setLoading] = useState(false);
    const [events, setEvents] = useState([]);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });

    const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
    const [selectedDateStr, setSelectedDateStr] = useState(formatDMY(today));
    const [categoryFilter, setCategoryFilter] = useState('ALL');
    const [displayMode, setDisplayMode] = useState('calendar'); // 'calendar' | 'agenda'

    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);

    useEffect(() => {
        const handleOutside = (e) => {
            if (sessionRef.current && !sessionRef.current.contains(e.target)) {
                setIsSessionDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    useEffect(() => {
        const init = async () => {
            try {
                if (!activeSession) {
                    const sessionRes = await API.get('/users/general/session-info');
                    const active = sessionRes.data?.activeSession;
                    setActiveSession(active);
                    setAvailableSessions(sessionRes.data?.allAvailableSessions || [active]);
                    fetchCalendarEvents(active);
                } else {
                    fetchCalendarEvents(activeSession);
                }
            } catch (err) {
                triggerToast('Failed to load session info.', 'error');
            }
        };
        init();
    }, [activeSession]);

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3000);
    };

    const fetchCalendarEvents = async (sessionParam) => {
        if (!sessionParam) return;
        setLoading(true);
        try {
            const { data } = await API.get(`/academic-calendar/all-events?session=${encodeURIComponent(sessionParam)}`);
            setEvents(Array.isArray(data) ? data : []);
        } catch (err) {
            triggerToast('Failed to load calendar updates.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const filteredEvents = useMemo(() => {
        if (categoryFilter === 'ALL') return events;
        return events.filter((e) => e.eventType === categoryFilter);
    }, [events, categoryFilter]);

    // Multi-event map per date
    const eventMap = useMemo(() => {
        const map = {};
        filteredEvents.forEach((evt) => {
            const { startDt, endDt } = parseEventMeta(evt);
            if (!startDt) return;

            const cur = new Date(startDt);
            let safety = 0;
            while (cur <= endDt && safety < 180) {
                const key = formatDMY(cur);
                if (!map[key]) map[key] = [];
                if (!map[key].some((x) => x._id === evt._id)) {
                    map[key].push(evt);
                }
                cur.setDate(cur.getDate() + 1);
                safety++;
            }
        });
        return map;
    }, [filteredEvents]);

    // Monthly Faculty Planning Stats (Working Days vs Holidays/Exams in visible month)
    const monthSummary = useMemo(() => {
        const y = viewDate.getFullYear();
        const m = viewDate.getMonth();
        const daysInMonth = new Date(y, m + 1, 0).getDate();

        let workingDays = 0;
        let holidayDays = 0;
        let examDays = 0;
        let ptmDays = 0;

        // Build unfiltered month map for accurate working-day planning
        const allMap = {};
        events.forEach((evt) => {
            const { startDt, endDt } = parseEventMeta(evt);
            if (!startDt) return;
            const cur = new Date(startDt);
            let guard = 0;
            while (cur <= endDt && guard < 180) {
                if (cur.getFullYear() === y && cur.getMonth() === m) {
                    const k = formatDMY(cur);
                    if (!allMap[k]) allMap[k] = [];
                    allMap[k].push(evt.eventType);
                }
                cur.setDate(cur.getDate() + 1);
                guard++;
            }
        });

        for (let d = 1; d <= daysInMonth; d++) {
            const dt = new Date(y, m, d);
            const types = allMap[formatDMY(dt)] || [];
            const isSun = dt.getDay() === 0;
            const isHoliday = types.includes('Holiday');

            if (isHoliday) holidayDays++;
            if (types.includes('Exam')) examDays++;
            if (types.includes('PTM')) ptmDays++;
            if (!isSun && !isHoliday) workingDays++;
        }

        return { workingDays, holidayDays, examDays, ptmDays };
    }, [events, viewDate]);

    const currentMonthEvents = useMemo(() => {
        const y = viewDate.getFullYear();
        const m = viewDate.getMonth();
        const monthStart = new Date(y, m, 1);
        const monthEnd = new Date(y, m + 1, 0);

        return filteredEvents.filter((ev) => {
            const { startDt, endDt } = parseEventMeta(ev);
            if (!startDt) return false;
            return startDt <= monthEnd && endDt >= monthStart;
        });
    }, [filteredEvents, viewDate]);

    const groupedAgenda = useMemo(() => {
        const groups = {};
        filteredEvents.forEach((ev) => {
            const { startDt } = parseEventMeta(ev);
            const key = startDt
                ? `${startDt.getFullYear()}-${String(startDt.getMonth() + 1).padStart(2, '0')}`
                : '9999-99';
            const label = startDt
                ? startDt.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
                : 'Other';
            if (!groups[key]) groups[key] = { key, label, items: [] };
            groups[key].items.push(ev);
        });
        return Object.values(groups).sort((a, b) => a.key.localeCompare(b.key));
    }, [filteredEvents]);

    const selectedDayEvents = selectedDateStr ? (eventMap[selectedDateStr] || []) : [];

    const handleJumpToday = () => {
        setViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
        setSelectedDateStr(formatDMY(today));
    };

    const handleExportPDF = () => {
        if (events.length === 0) {
            return triggerToast('No calendar events to download! ⚠️', 'error');
        }

        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
        const schoolTitle = currentUser?.schoolData?.schoolName || 'EduFlowAI Campus Portal';

        doc.setFillColor(30, 111, 217);
        doc.rect(0, 0, pageW, 25, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.text(schoolTitle.toUpperCase(), 14, 11);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text(`Faculty Academic Calendar  •  Session ${activeSession || ''}`, 14, 18.5);

        autoTable(doc, {
            startY: 31,
            head: [['#', 'Date / Duration', 'Type', 'Event Title', 'Details']],
            body: events.map((ev, idx) => {
                const { toDateStr, cleanDesc } = parseEventMeta(ev);
                return [idx + 1, toDateStr ? `${ev.date} to ${toDateStr}` : ev.date, ev.eventType, ev.title, cleanDesc || '—'];
            }),
            theme: 'grid',
            margin: { left: 12, right: 12 },
            headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
            styles: { fontSize: 8.2, cellPadding: 2.8, textColor: [30, 41, 59] },
            columnStyles: {
                0: { cellWidth: 10, halign: 'center' },
                1: { cellWidth: 36, fontStyle: 'bold' },
                2: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
                3: { cellWidth: 48, fontStyle: 'bold' }
            }
        });

        doc.save(`Faculty_Calendar_${activeSession || 'Session'}.pdf`);
        triggerToast('Academic Calendar PDF Downloaded! 🖨️', 'success');
    };

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDate = new Date(year, month + 1, 0).getDate();
    let startDay = firstDayOfMonth.getDay();
    startDay = startDay === 0 ? 6 : startDay - 1;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden fixed inset-0 overflow-y-auto overscroll-none">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* ==================== HEADER (Preserved #42A5F5 Theme & Session Glass Pill) ==================== */}
            <div className="bg-[#42A5F5] text-white px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3.5rem] md:rounded-b-[4rem] shadow-lg relative overflow-visible">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-600/20 to-transparent pointer-events-none rounded-b-[3.5rem] md:rounded-b-[4rem]" />

                <div className="max-w-6xl mx-auto relative z-[100]">
                    <div className="flex justify-between items-center">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm"
                        >
                            <ArrowLeft size={22} />
                        </button>

                        <div className="text-center flex flex-col items-center">
                            <h1 className="text-3xl md:text-4xl font-black italic tracking-tight text-white capitalize">
                                Calendar
                            </h1>

                            <div className="relative mt-2" ref={sessionRef}>
                                <button
                                    type="button"
                                    onClick={() => setIsSessionDropdownOpen(!isSessionDropdownOpen)}
                                    className="flex items-center gap-2 px-4 py-1.5 bg-white/20 hover:bg-white/30 border border-white/30 backdrop-blur-sm shadow-sm rounded-full active:scale-95 transition-all"
                                >
                                    <History size={13} className="text-white" />
                                    <span className="text-xs font-black tracking-widest text-white uppercase">
                                        {activeSession || 'Loading...'}
                                    </span>
                                    <ChevronDown size={13} className={`text-white transition-transform ${isSessionDropdownOpen ? 'rotate-180' : ''}`} />
                                </button>

                                <AnimatePresence>
                                    {isSessionDropdownOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -8 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -8 }}
                                            className="absolute top-full mt-2 min-w-[155px] left-1/2 -translate-x-1/2 bg-white dark:bg-[#1E293B] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden z-[110]"
                                        >
                                            {availableSessions.map((session) => (
                                                <button
                                                    key={session}
                                                    type="button"
                                                    onClick={() => {
                                                        setActiveSession(session);
                                                        setIsSessionDropdownOpen(false);
                                                    }}
                                                    className={`w-full px-4 py-3 text-center text-xs font-black transition-all ${
                                                        activeSession === session
                                                            ? 'bg-[#42A5F5] text-white'
                                                            : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                    }`}
                                                >
                                                    Session {session}
                                                </button>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={handleExportPDF}
                            title="Download Calendar PDF"
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm flex items-center gap-1.5"
                        >
                            <Printer size={20} />
                            <span className="hidden md:inline text-xs font-black uppercase pr-1">PDF</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="px-4 md:px-10 -mt-12 relative z-20 space-y-5 max-w-6xl mx-auto">

                {/* 1. FACULTY MONTHLY PLANNING KPI STRIP */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                            {viewDate.toLocaleDateString('en-GB', { month: 'short' })} Working Days
                        </p>
                        <p className="text-2xl font-black text-[#42A5F5] mt-1">{monthSummary.workingDays}</p>
                    </div>
                    <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Holiday Days</p>
                        <p className="text-2xl font-black text-rose-500 mt-1">{monthSummary.holidayDays}</p>
                    </div>
                    <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Exam Days</p>
                        <p className="text-2xl font-black text-amber-500 mt-1">{monthSummary.examDays}</p>
                    </div>
                    <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">PTM Days</p>
                        <p className="text-2xl font-black text-indigo-500 mt-1">{monthSummary.ptmDays}</p>
                    </div>
                </div>

                {/* 2. FILTER CHIPS + VIEW SWITCHER BAR */}
                <div className="bg-white dark:bg-[#131C31] p-3.5 md:px-5 rounded-3xl shadow-md border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setCategoryFilter('ALL')}
                            className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                                categoryFilter === 'ALL'
                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                    : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400 hover:text-[#42A5F5]'
                            }`}
                        >
                            All ({events.length})
                        </button>
                        {EVENT_TYPES.map((type) => {
                            const theme = EVENT_THEME[type];
                            const active = categoryFilter === type;
                            const count = events.filter((e) => e.eventType === type).length;
                            return (
                                <button
                                    key={type}
                                    type="button"
                                    onClick={() => setCategoryFilter(active ? 'ALL' : type)}
                                    className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border flex items-center gap-1.5 transition-all ${
                                        active
                                            ? `${theme.badge} ring-2 ring-offset-1 ring-blue-300 dark:ring-offset-[#131C31]`
                                            : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                                    }`}
                                >
                                    <span className={`w-2 h-2 rounded-full ${theme.dot}`} />
                                    {type} ({count})
                                </button>
                            );
                        })}
                    </div>

                    <div className="bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl flex gap-1 self-end md:self-auto">
                        <button
                            type="button"
                            onClick={() => setDisplayMode('calendar')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase flex items-center gap-1.5 transition-all ${
                                displayMode === 'calendar'
                                    ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                    : 'text-slate-500'
                            }`}
                        >
                            <LayoutGrid size={13} /> Grid
                        </button>
                        <button
                            type="button"
                            onClick={() => setDisplayMode('agenda')}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase flex items-center gap-1.5 transition-all ${
                                displayMode === 'agenda'
                                    ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                    : 'text-slate-500'
                            }`}
                        >
                            <List size={13} /> Agenda
                        </button>
                    </div>
                </div>

                {/* ==================== VIEW A: RESPONSIVE SPLIT CALENDAR GRID ==================== */}
                {displayMode === 'calendar' ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                        {/* LEFT: CALENDAR BOARD */}
                        <div className="lg:col-span-7 bg-white dark:bg-[#131C31] rounded-[2.2rem] p-5 md:p-7 shadow-xl border border-slate-200/80 dark:border-slate-800">
                            <div className="flex items-center justify-between gap-2 mb-6 bg-slate-50 dark:bg-[#0B1120] p-2.5 rounded-2xl border border-slate-200/70 dark:border-slate-800">
                                <button
                                    type="button"
                                    onClick={() => setViewDate(new Date(year, month - 1, 1))}
                                    className="p-2.5 bg-white dark:bg-[#131C31] text-slate-700 dark:text-slate-200 rounded-xl hover:bg-[#42A5F5] hover:text-white shadow-xs transition-all"
                                >
                                    <ChevronLeft size={18} />
                                </button>

                                <div className="flex items-center gap-2.5">
                                    <span className="font-black text-[#42A5F5] text-base md:text-lg uppercase tracking-wider">
                                        {viewDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleJumpToday}
                                        className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase hover:bg-[#42A5F5] hover:text-white transition-all"
                                    >
                                        Today
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setViewDate(new Date(year, month + 1, 1))}
                                    className="p-2.5 bg-white dark:bg-[#131C31] text-slate-700 dark:text-slate-200 rounded-xl hover:bg-[#42A5F5] hover:text-white shadow-xs transition-all"
                                >
                                    <ChevronRight size={18} />
                                </button>
                            </div>

                            <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-black text-slate-400 mb-3 uppercase tracking-widest">
                                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                                    <span key={d} className={d === 'Su' ? 'text-rose-400' : ''}>{d}</span>
                                ))}
                            </div>

                            <div className="grid grid-cols-7 gap-2">
                                {Array.from({ length: startDay }).map((_, i) => (
                                    <div key={`empty-${i}`} />
                                ))}

                                {Array.from({ length: lastDate }, (_, i) => i + 1).map((d) => {
                                    const tempDate = new Date(year, month, d);
                                    tempDate.setHours(0, 0, 0, 0);
                                    const isPast = tempDate < today;
                                    const isToday = tempDate.getTime() === today.getTime();
                                    const isSunday = tempDate.getDay() === 0;
                                    const dateStr = formatDMY(tempDate);

                                    const dayEvents = eventMap[dateStr] || [];
                                    const primaryEvt = dayEvents[0];
                                    const isSelected = selectedDateStr === dateStr;

                                    let cellStyle = isSunday
                                        ? 'text-rose-500 bg-rose-50/40 dark:bg-rose-500/5 border-rose-100 dark:border-rose-500/15'
                                        : 'text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#0B1120] border-slate-200/70 dark:border-slate-800 hover:border-[#42A5F5]';

                                    if (primaryEvt) {
                                        const th = EVENT_THEME[primaryEvt.eventType] || EVENT_THEME.Event;
                                        cellStyle = `${th.cellBg} font-black ${isPast ? 'opacity-70' : ''}`;
                                    } else if (isPast && !isSunday) {
                                        cellStyle = 'text-slate-400 dark:text-slate-600 bg-slate-50/50 dark:bg-[#0B1120]/50 border-slate-100 dark:border-slate-800/60';
                                    }

                                    return (
                                        <button
                                            key={d}
                                            type="button"
                                            onClick={() => setSelectedDateStr(dateStr)}
                                            className={`h-12 md:h-14 rounded-2xl text-sm font-black border transition-all flex flex-col items-center justify-center relative ${cellStyle} ${
                                                isToday ? 'ring-2 ring-[#42A5F5]' : ''
                                            } ${
                                                isSelected ? 'ring-4 ring-blue-400/50 scale-105 z-10 shadow-md' : ''
                                            }`}
                                        >
                                            <span>{d}</span>
                                            {dayEvents.length > 0 && (
                                                <div className="flex items-center gap-0.5 mt-0.5">
                                                    {dayEvents.slice(0, 3).map((ev, eIdx) => (
                                                        <span
                                                            key={eIdx}
                                                            className={`w-1.5 h-1.5 rounded-full ${(EVENT_THEME[ev.eventType] || EVENT_THEME.Event).dot}`}
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* RIGHT: SELECTED DAY INSPECTOR + MONTH SCHEDULE */}
                        <div className="lg:col-span-5 space-y-5">
                            <AnimatePresence mode="wait">
                                <motion.div
                                    key={selectedDateStr}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -8 }}
                                    className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 shadow-xl border border-slate-200/80 dark:border-slate-800 space-y-4"
                                >
                                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                                Selected Date
                                            </p>
                                            <p className="text-base font-black text-[#42A5F5] mt-0.5">
                                                {selectedDateStr}
                                            </p>
                                        </div>
                                        <span className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">
                                            {parseDMY(selectedDateStr)?.toLocaleDateString('en-GB', { weekday: 'long' }) || ''}
                                        </span>
                                    </div>

                                    {selectedDayEvents.length === 0 ? (
                                        <div className="text-center py-6 space-y-2">
                                            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                                                <CheckCircle2 size={24} />
                                            </div>
                                            <h3 className="text-base font-black text-slate-800 dark:text-white uppercase">
                                                {parseDMY(selectedDateStr)?.getDay() === 0 ? 'Sunday Weekly Off' : 'Regular Working Day'}
                                            </h3>
                                            <p className="text-xs font-semibold text-slate-400">
                                                {parseDMY(selectedDateStr)?.getDay() === 0
                                                    ? 'Institutional weekly holiday.'
                                                    : 'Standard academic timetable & attendance apply.'}
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="space-y-3.5">
                                            {selectedDayEvents.map((ev) => {
                                                const theme = EVENT_THEME[ev.eventType] || EVENT_THEME.Event;
                                                const { toDateStr, isMultiDay, cleanDesc } = parseEventMeta(ev);
                                                return (
                                                    <div
                                                        key={ev._id}
                                                        className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800 space-y-2.5 relative overflow-hidden"
                                                    >
                                                        <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${theme.dot}`} />
                                                        <div className="pl-2 space-y-2">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-black uppercase ${theme.badge}`}>
                                                                    {ev.eventType}
                                                                </span>
                                                                <span className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                                                                    {isMultiDay ? <><CalendarDays size={11} /> Multi-Day</> : <><Clock size={11} /> Single Day</>}
                                                                </span>
                                                            </div>
                                                            <h3 className="text-base font-black text-slate-800 dark:text-white leading-snug">
                                                                {ev.title}
                                                            </h3>
                                                            <p className="text-xs font-black text-[#42A5F5] flex items-center gap-1.5">
                                                                <CalendarIcon size={12} />
                                                                {toDateStr ? `${ev.date} → ${toDateStr}` : ev.date}
                                                            </p>
                                                            {cleanDesc && (
                                                                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed flex items-start gap-1.5 pt-1">
                                                                    <AlignLeft size={13} className="shrink-0 mt-0.5 text-slate-400" />
                                                                    <span>{cleanDesc}</span>
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </motion.div>
                            </AnimatePresence>

                            {/* Current Month Events Quick-Jump */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-3">
                                <h4 className="text-xs font-black uppercase tracking-widest text-slate-400 px-1">
                                    Scheduled In {viewDate.toLocaleDateString('en-GB', { month: 'long' })} ({currentMonthEvents.length})
                                </h4>
                                {currentMonthEvents.length === 0 ? (
                                    <p className="text-xs font-bold text-slate-400 text-center py-4">
                                        No special events declared in this month.
                                    </p>
                                ) : (
                                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                        {currentMonthEvents.map((ev) => {
                                            const theme = EVENT_THEME[ev.eventType] || EVENT_THEME.Event;
                                            return (
                                                <button
                                                    key={ev._id}
                                                    type="button"
                                                    onClick={() => setSelectedDateStr(ev.date)}
                                                    className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] hover:border-[#42A5F5] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 transition-all"
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${theme.dot}`} />
                                                        <span className="text-xs font-black text-slate-800 dark:text-white truncate">
                                                            {ev.title}
                                                        </span>
                                                    </div>
                                                    <span className="text-[11px] font-black text-[#42A5F5] shrink-0">
                                                        {ev.date}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                ) : (
                    /* ==================== VIEW B: FULL SESSION AGENDA LIST ==================== */
                    <div className="space-y-5">
                        {loading ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-14 text-center border border-slate-200 dark:border-slate-800">
                                <div className="w-9 h-9 border-4 border-[#42A5F5]/30 border-t-[#42A5F5] rounded-full animate-spin mx-auto" />
                            </div>
                        ) : groupedAgenda.length === 0 ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-14 text-center border border-dashed border-slate-200 dark:border-slate-800">
                                <CalendarIcon size={44} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                                <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                                    No calendar events scheduled for Session {activeSession}
                                </p>
                            </div>
                        ) : (
                            groupedAgenda.map((group) => (
                                <div key={group.key} className="space-y-3">
                                    <div className="flex items-center gap-3 px-1">
                                        <span className="text-xs font-black uppercase tracking-widest text-[#42A5F5]">
                                            {group.label}
                                        </span>
                                        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                                        <span className="text-[10px] font-black text-slate-400 uppercase">
                                            {group.items.length} Event(s)
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {group.items.map((ev) => {
                                            const theme = EVENT_THEME[ev.eventType] || EVENT_THEME.Event;
                                            const { toDateStr, cleanDesc, endDt } = parseEventMeta(ev);
                                            const isDone = endDt && endDt < today;
                                            return (
                                                <div
                                                    key={ev._id}
                                                    className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden space-y-2.5 ${
                                                        isDone ? 'opacity-70' : ''
                                                    }`}
                                                >
                                                    <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${theme.dot}`} />
                                                    <div className="pl-2 space-y-2">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-black uppercase ${theme.badge}`}>
                                                                {ev.eventType}
                                                            </span>
                                                            {isDone && (
                                                                <span className="text-[9px] font-black uppercase text-slate-400">Completed</span>
                                                            )}
                                                        </div>
                                                        <h3 className="text-base font-black text-slate-800 dark:text-white leading-snug">
                                                            {ev.title}
                                                        </h3>
                                                        <p className="text-xs font-black text-[#42A5F5] flex items-center gap-1.5">
                                                            <CalendarIcon size={12} /> {toDateStr ? `${ev.date} → ${toDateStr}` : ev.date}
                                                        </p>
                                                        {cleanDesc && (
                                                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
                                                                {cleanDesc}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default TeacherAcademicCalendar;