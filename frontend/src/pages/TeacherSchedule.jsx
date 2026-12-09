import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Clock, MapPin, Calendar, BookOpen, X, Send,
    CheckCircle2, AlertCircle, Radio, Coffee, Trash2, LayoutGrid,
    List, ChevronLeft, ChevronRight, Sparkles
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Loader from '../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';

const DAYS_MAP = [
    { short: 'Mon', full: 'Monday' },
    { short: 'Tue', full: 'Tuesday' },
    { short: 'Wed', full: 'Wednesday' },
    { short: 'Thu', full: 'Thursday' },
    { short: 'Fri', full: 'Friday' },
    { short: 'Sat', full: 'Saturday' }
];

const formatLocalDate = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getWeekDate = (targetDay) => {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const today = new Date();
    const currentDayIndex = today.getDay();
    const targetDayIndex = days.indexOf(targetDay);
    const resultDate = new Date(today);
    const diff = currentDayIndex - targetDayIndex;
    resultDate.setDate(today.getDate() - diff);
    return formatLocalDate(resultDate);
};

const parseTimeToMinutes = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
    const [time, modifier] = timeStr.trim().toUpperCase().split(' ');
    let [hours, minutes] = time.split(':').map(Number);
    if (modifier === 'PM' && hours !== 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return hours * 60 + (minutes || 0);
};

const TeacherSchedule = () => {
    const navigate = useNavigate();
    const todayName = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(new Date());

    const [activeDay, setActiveDay] = useState(todayName === 'Sunday' ? 'Monday' : todayName);
    const [viewMode, setViewMode] = useState('day'); // 'day' | 'week'
    const [personalSchedule, setPersonalSchedule] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submittedDiaries, setSubmittedDiaries] = useState([]);
    const [nowMins, setNowMins] = useState(() => {
        const d = new Date();
        return d.getHours() * 60 + d.getMinutes();
    });

    // Diary Modal States
    const [showDiary, setShowDiary] = useState(false);
    const [selectedPeriod, setSelectedPeriod] = useState(null);
    const [diaryContent, setDiaryContent] = useState('');
    const [existingDiaryId, setExistingDiaryId] = useState(null);
    const [diaryDate, setDiaryDate] = useState(formatLocalDate(new Date()));
    const [loadingDiaryEntry, setLoadingDiaryEntry] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isCalendarOpen, setIsCalendarOpen] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3000);
    };

    useEffect(() => {
        const timer = setInterval(() => {
            const d = new Date();
            setNowMins(d.getHours() * 60 + d.getMinutes());
        }, 60000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        setDiaryDate(getWeekDate(activeDay));
    }, [activeDay]);

    // Single-batch initial fetch (replaces 30+ N+1 calls!)
    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                setLoading(true);
                const weekDates = DAYS_MAP.map((d) => getWeekDate(d.full)).join(',');
                const [schedRes, statusRes] = await Promise.all([
                    API.get('/timetable/teacher/personal-schedule'),
                    API.get(`/homework/teacher-week-status?dates=${weekDates}`).catch(() => ({ data: [] }))
                ]);

                setPersonalSchedule(Array.isArray(schedRes.data?.schedule) ? schedRes.data.schedule : []);
                const keys = (Array.isArray(statusRes.data) ? statusRes.data : []).map(
                    (e) => `${e.className}-${e.subject}-${e.date}`
                );
                setSubmittedDiaries(Array.from(new Set(keys)));
            } catch (err) {
                console.error('Initial load failed', err);
                triggerToast('Failed to load schedule.', 'error');
            } finally {
                setLoading(false);
            }
        };
        fetchInitialData();
    }, []);

    const fetchExistingDiaryForDate = async (period, targetDate) => {
        if (!period || !targetDate) return;
        setLoadingDiaryEntry(true);
        try {
            const { data: existing } = await API.get(
                `/homework/check?className=${encodeURIComponent(period.grade)}&subject=${encodeURIComponent(period.subject)}&date=${targetDate}`
            );
            if (existing && existing.content) {
                setDiaryContent(existing.content);
                setExistingDiaryId(existing._id || null);
            } else {
                setDiaryContent('');
                setExistingDiaryId(null);
            }
        } catch (err) {
            setDiaryContent('');
            setExistingDiaryId(null);
        } finally {
            setLoadingDiaryEntry(false);
        }
    };

    const openDiaryModal = (period, customDay) => {
        const targetDay = customDay || activeDay;
        const selectedDayDate = getWeekDate(targetDay);
        setSelectedPeriod(period);
        setDiaryDate(selectedDayDate);
        setDiaryContent('');
        setExistingDiaryId(null);
        setIsCalendarOpen(false);
        setShowDiary(true);
        fetchExistingDiaryForDate(period, selectedDayDate);
    };

    const handleDiaryDateSelect = (newDateStr) => {
        setDiaryDate(newDateStr);
        setIsCalendarOpen(false);
        if (selectedPeriod) {
            fetchExistingDiaryForDate(selectedPeriod, newDateStr);
        }
    };

    const handleSaveDiary = async () => {
        if (!diaryContent.trim()) {
            return triggerToast('Diary content cannot be empty! ✍️', 'error');
        }

        setIsSaving(true);
        try {
            const { data } = await API.post('/homework/assign', {
                className: selectedPeriod.grade,
                subject: selectedPeriod.subject,
                date: diaryDate,
                content: diaryContent.trim()
            });

            const newKey = `${selectedPeriod.grade}-${selectedPeriod.subject}-${diaryDate}`;
            setSubmittedDiaries((prev) => (prev.includes(newKey) ? prev : [...prev, newKey]));
            setExistingDiaryId(data?.homework?._id || existingDiaryId);

            triggerToast(data?.message || 'Diary Submitted Successfully! 📡', 'success');
            setShowDiary(false);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to save diary.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeleteDiary = async () => {
        if (!existingDiaryId || !window.confirm('Remove this homework diary entry?')) return;
        setIsSaving(true);
        try {
            await API.delete(`/homework/${existingDiaryId}`);
            const key = `${selectedPeriod.grade}-${selectedPeriod.subject}-${diaryDate}`;
            setSubmittedDiaries((prev) => prev.filter((k) => k !== key));
            setDiaryContent('');
            setExistingDiaryId(null);
            triggerToast('Diary entry removed 🗑️', 'success');
            setShowDiary(false);
        } catch (err) {
            triggerToast('Failed to remove diary entry.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const currentDayDateStr = useMemo(() => getWeekDate(activeDay), [activeDay]);

    const sortedPeriods = useMemo(() => {
        const dayNode = personalSchedule.find((d) => d.day === activeDay);
        if (!dayNode || !Array.isArray(dayNode.periods)) return [];
        return [...dayNode.periods]
            .filter((p) => String(p.subject || '').trim().toUpperCase() !== 'BREAK')
            .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
    }, [personalSchedule, activeDay]);

    // Summary stats for active day
    const dayStats = useMemo(() => {
        const total = sortedPeriods.length;
        const doneCount = sortedPeriods.filter((p) =>
            submittedDiaries.includes(`${p.grade}-${p.subject}-${currentDayDateStr}`)
        ).length;
        return { total, doneCount };
    }, [sortedPeriods, submittedDiaries, currentDayDateStr]);

    if (loading) return <Loader />;

    const maxWeekSlots = Math.max(
        1,
        ...DAYS_MAP.map((d) => (personalSchedule.find((x) => x.day === d.full)?.periods || []).length)
    );

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-24 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden overscroll-none fixed inset-0 overflow-y-auto">
            {/* ==================== TOAST ==================== */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0, x: '-50%' }}
                        animate={{ y: 20, opacity: 1, x: '-50%' }}
                        exit={{ y: -80, opacity: 0, x: '-50%' }}
                        className={`fixed left-1/2 top-0 z-[99999] px-6 py-3.5 rounded-2xl font-black text-xs sm:text-sm shadow-2xl flex items-center gap-2.5 max-w-[92vw] ${
                            toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                        }`}
                    >
                        {toast.type === 'success' ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertCircle size={18} className="shrink-0" />}
                        <span>{toast.message}</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ==================== HEADER (Preserved #42A5F5 + White Buttons) ==================== */}
            <div className="bg-[#42A5F5] px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3.5rem] md:rounded-b-[4rem] shadow-xl relative z-10 overflow-visible">
                <div className="max-w-5xl mx-auto space-y-6">
                    <div className="flex justify-between items-center gap-3">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white hover:bg-blue-50 rounded-2xl text-[#42A5F5] shadow-md active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={22} />
                        </button>

                        <div className="text-center min-w-0">
                            <h1 className="text-3xl md:text-4xl font-black italic tracking-tight text-white capitalize">
                                Class Schedule
                            </h1>
                            <p className="text-xs md:text-sm font-black uppercase tracking-[0.2em] text-white/90 mt-1">
                                Daily Routine &amp; Class Diary
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={() => setViewMode(viewMode === 'day' ? 'week' : 'day')}
                            className="p-3 bg-white hover:bg-blue-50 rounded-2xl text-[#42A5F5] shadow-sm flex items-center gap-1.5 active:scale-95 transition-all shrink-0"
                            title={viewMode === 'day' ? 'Switch to Week Matrix' : 'Switch to Day View'}
                        >
                            {viewMode === 'day' ? <LayoutGrid size={20} /> : <List size={20} />}
                            <span className="hidden sm:inline text-xs font-black uppercase pr-1">
                                {viewMode === 'day' ? 'Week' : 'Day'}
                            </span>
                        </button>
                    </div>

                    {/* Day Selector Pills */}
                    {viewMode === 'day' && (
                        <div className="flex justify-between overflow-x-auto gap-2.5 no-scrollbar py-1">
                            {DAYS_MAP.map((day) => {
                                const count = (personalSchedule.find((x) => x.day === day.full)?.periods || []).length;
                                const active = activeDay === day.full;
                                const isToday = day.full === todayName;
                                return (
                                    <button
                                        key={day.full}
                                        type="button"
                                        onClick={() => setActiveDay(day.full)}
                                        className={`flex-1 min-w-[68px] py-3 px-3 rounded-2xl border transition-all flex flex-col items-center justify-center gap-1 ${
                                            active
                                                ? 'bg-white text-[#42A5F5] border-white shadow-lg scale-[1.03]'
                                                : 'bg-white/20 text-white border-white/30 hover:bg-white/30'
                                        }`}
                                    >
                                        <div className="flex items-center gap-1">
                                            <span className="text-xs font-black uppercase tracking-wider">{day.short}</span>
                                            {isToday && (
                                                <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-emerald-300'}`} />
                                            )}
                                        </div>
                                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                                            active ? 'bg-blue-50 text-[#42A5F5]' : 'bg-white/15 text-white/90'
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
            <div className="px-4 md:px-10 -mt-12 relative z-20 max-w-5xl mx-auto space-y-5">

                {viewMode === 'week' ? (
                    /* ==================== WEEKLY MATRIX VIEW ==================== */
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-xl overflow-hidden">
                        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                <Sparkles size={16} className="text-[#42A5F5]" /> Full Weekly Teaching Matrix
                            </h3>
                            <span className="text-[11px] font-bold text-slate-400">Tap any period to assign diary</span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        <th className="p-4 sticky left-0 z-10 bg-slate-50 dark:bg-[#0B1120] min-w-[115px]">Day</th>
                                        {Array.from({ length: maxWeekSlots }, (_, i) => (
                                            <th key={i} className="p-4 min-w-[165px]">Period {i + 1}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {DAYS_MAP.map((d) => {
                                        const list = [...(personalSchedule.find((x) => x.day === d.full)?.periods || [])]
                                            .filter((p) => String(p.subject || '').trim().toUpperCase() !== 'BREAK')
                                            .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
                                        const dDateStr = getWeekDate(d.full);

                                        return (
                                            <tr key={d.full}>
                                                <td className="p-4 sticky left-0 z-10 bg-white dark:bg-[#131C31] border-r border-slate-100 dark:border-slate-800">
                                                    <p className="text-xs font-black uppercase text-slate-800 dark:text-white">{d.full}</p>
                                                    <p className="text-[10px] font-bold text-slate-400">{list.length} slot(s)</p>
                                                </td>
                                                {Array.from({ length: maxWeekSlots }, (_, idx) => {
                                                    const p = list[idx];
                                                    if (!p) {
                                                        return <td key={idx} className="p-3 text-center text-xs font-bold text-slate-300 dark:text-slate-700">—</td>;
                                                    }
                                                    const done = submittedDiaries.includes(`${p.grade}-${p.subject}-${dDateStr}`);
                                                    return (
                                                        <td key={idx} className="p-2.5 align-top">
                                                            <div
                                                                onClick={() => openDiaryModal(p, d.full)}
                                                                className={`p-3 rounded-2xl border cursor-pointer transition-all hover:border-[#42A5F5] ${
                                                                    done
                                                                        ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30'
                                                                        : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200/80 dark:border-slate-800'
                                                                }`}
                                                            >
                                                                <p className="text-[10px] font-black text-[#42A5F5] whitespace-nowrap">
                                                                    {p.startTime} – {p.endTime}
                                                                </p>
                                                                <p className="text-xs font-black uppercase text-slate-800 dark:text-white truncate mt-1">
                                                                    {p.subject}
                                                                </p>
                                                                <div className="flex items-center justify-between mt-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                                                    <span>Class {p.grade}</span>
                                                                    {done && <CheckCircle2 size={12} className="text-emerald-500" />}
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
                    /* ==================== DAY VIEW ==================== */
                    <>
                        {/* Daily Summary Strip */}
                        <div className="bg-white dark:bg-[#131C31] rounded-3xl p-4 md:px-6 border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                    <Calendar size={18} />
                                </div>
                                <div>
                                    <p className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                        {activeDay} • {new Date(`${currentDayDateStr}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                                    </p>
                                    <p className="text-[11px] font-semibold text-slate-400">
                                        {dayStats.total} Period(s) Scheduled
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <span className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase flex items-center gap-1.5 ${
                                    dayStats.total > 0 && dayStats.doneCount === dayStats.total
                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                        : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                }`}>
                                    <BookOpen size={13} /> Diaries: {dayStats.doneCount} / {dayStats.total}
                                </span>
                            </div>
                        </div>

                        {/* Period Cards */}
                        {sortedPeriods.length > 0 ? (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {sortedPeriods.map((item, index) => {
                                    const startM = parseTimeToMinutes(item.startTime);
                                    const endM = parseTimeToMinutes(item.endTime);
                                    const isLiveNow = activeDay === todayName && startM > 0 && endM > 0 && nowMins >= startM && nowMins < endM;

                                    const diaryKey = `${item.grade}-${item.subject}-${currentDayDateStr}`;
                                    const hasActiveDiary = submittedDiaries.includes(diaryKey);

                                    return (
                                        <motion.div
                                            key={`${item.grade}-${item.startTime}-${index}`}
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ delay: Math.min(index * 0.04, 0.2) }}
                                            className={`bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 shadow-md hover:shadow-xl border transition-all relative overflow-hidden flex flex-col justify-between gap-4 ${
                                                isLiveNow
                                                    ? 'border-emerald-400 ring-2 ring-emerald-500/20'
                                                    : 'border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5]'
                                            }`}
                                        >
                                            <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${isLiveNow ? 'bg-emerald-500' : 'bg-[#42A5F5]'}`} />

                                            <div className="pl-2 space-y-3">
                                                {/* Top Badges */}
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <span className="px-3 py-1 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border border-blue-100 dark:border-blue-500/25 text-xs font-black uppercase">
                                                            Class {item.grade}
                                                        </span>
                                                        {isLiveNow && (
                                                            <span className="px-2.5 py-1 rounded-xl bg-emerald-500 text-white text-[10px] font-black uppercase flex items-center gap-1">
                                                                <Radio size={11} className="animate-pulse" /> Live Now
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="text-xs font-black text-slate-400 flex items-center gap-1">
                                                        <MapPin size={13} className="text-[#42A5F5]" /> Room {item.room || 'N/A'}
                                                    </span>
                                                </div>

                                                {/* Time + Subject */}
                                                <div className="flex items-center gap-4">
                                                    <div className={`px-3.5 py-2.5 rounded-2xl text-center min-w-[100px] shrink-0 border ${
                                                        isLiveNow
                                                            ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                                                            : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 text-[#42A5F5]'
                                                    }`}>
                                                        <p className="text-xs font-black whitespace-nowrap">{item.startTime}</p>
                                                        <p className="text-[9px] font-bold opacity-60 my-0.5">TO</p>
                                                        <p className="text-xs font-black whitespace-nowrap">{item.endTime}</p>
                                                    </div>

                                                    <div className="min-w-0">
                                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                                            Period {index + 1}
                                                        </p>
                                                        <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight truncate mt-0.5">
                                                            {item.subject}
                                                        </h3>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Assign / Update Diary CTA */}
                                            <button
                                                type="button"
                                                onClick={() => openDiaryModal(item)}
                                                className={`ml-2 py-3 rounded-2xl font-black text-xs uppercase tracking-wider active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-md ${
                                                    hasActiveDiary
                                                        ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-500/20'
                                                        : 'bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white shadow-blue-500/20'
                                                }`}
                                            >
                                                {hasActiveDiary ? (
                                                    <><CheckCircle2 size={15} /> Update Diary (Submitted)</>
                                                ) : (
                                                    <><BookOpen size={15} /> Assign Homework Diary</>
                                                )}
                                            </button>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 py-20 text-center">
                                <Coffee className="mx-auto text-slate-300 dark:text-slate-600 mb-4" size={56} />
                                <h3 className="text-lg font-black uppercase text-slate-700 dark:text-slate-200">
                                    No Classes on {activeDay}
                                </h3>
                                <p className="text-xs font-bold text-slate-400 mt-1">
                                    You have a free schedule for this day.
                                </p>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* ==================== CLASS DIARY MODAL ==================== */}
            <AnimatePresence>
                {showDiary && selectedPeriod && (
                    <div className="fixed inset-0 z-[9999] flex items-end md:items-center justify-center md:p-6">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setShowDiary(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />

                        <motion.div
                            initial={{ y: 50, opacity: 0, scale: 0.96 }}
                            animate={{ y: 0, opacity: 1, scale: 1 }}
                            exit={{ y: 50, opacity: 0, scale: 0.96 }}
                            className="relative w-full md:max-w-lg bg-white dark:bg-[#131C31] rounded-t-[2rem] md:rounded-[2rem] p-6 md:p-7 shadow-2xl border-t md:border border-slate-200 dark:border-slate-700 max-h-[90dvh] overflow-y-auto"
                        >
                            {/* Modal Header */}
                            <div className="flex justify-between items-start gap-3 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
                                <div>
                                    <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase tracking-wider">
                                        Class {selectedPeriod.grade} • {selectedPeriod.subject}
                                    </span>
                                    <h2 className="text-xl font-black text-slate-800 dark:text-white mt-1.5">
                                        {existingDiaryId ? 'Update Class Diary' : 'Assign Class Diary'}
                                    </h2>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowDiary(false)}
                                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-500"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="space-y-4">
                                {/* Date Picker */}
                                <div className="relative">
                                    <label className="text-[11px] font-black uppercase text-slate-400 tracking-wider ml-1 mb-1.5 block">
                                        Diary Date
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => setIsCalendarOpen(!isCalendarOpen)}
                                        className="w-full px-4 py-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 font-black text-sm text-slate-800 dark:text-white flex justify-between items-center"
                                    >
                                        <span>
                                            {new Date(`${diaryDate}T12:00:00`).toLocaleDateString('en-GB', {
                                                weekday: 'short',
                                                day: '2-digit',
                                                month: 'short',
                                                year: 'numeric'
                                            })}
                                        </span>
                                        <Calendar size={17} className="text-[#42A5F5]" />
                                    </button>

                                    <AnimatePresence>
                                        {isCalendarOpen && (
                                            <motion.div
                                                initial={{ opacity: 0, y: 6 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: 6 }}
                                                className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 z-50"
                                            >
                                                <div className="flex justify-between items-center mb-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const d = new Date(`${diaryDate}T12:00:00`);
                                                            d.setMonth(d.getMonth() - 1);
                                                            setDiaryDate(formatLocalDate(d));
                                                        }}
                                                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#42A5F5]"
                                                    >
                                                        <ChevronLeft size={16} />
                                                    </button>
                                                    <span className="font-black text-xs uppercase text-[#42A5F5]">
                                                        {new Date(`${diaryDate}T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const d = new Date(`${diaryDate}T12:00:00`);
                                                            d.setMonth(d.getMonth() + 1);
                                                            setDiaryDate(formatLocalDate(d));
                                                        }}
                                                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#42A5F5]"
                                                    >
                                                        <ChevronRight size={16} />
                                                    </button>
                                                </div>

                                                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-black text-slate-400 mb-2">
                                                    {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d}>{d}</span>)}
                                                </div>

                                                <div className="grid grid-cols-7 gap-1">
                                                    {(() => {
                                                        const base = new Date(`${diaryDate}T12:00:00`);
                                                        const y = base.getFullYear();
                                                        const m = base.getMonth();
                                                        const firstDay = new Date(y, m, 1).getDay();
                                                        const offset = firstDay === 0 ? 6 : firstDay - 1;
                                                        const totalDays = new Date(y, m + 1, 0).getDate();
                                                        const items = [];
                                                        for (let i = 0; i < offset; i++) items.push(<div key={`e-${i}`} />);
                                                        for (let day = 1; day <= totalDays; day++) {
                                                            const formatted = formatLocalDate(new Date(y, m, day, 12));
                                                            const selected = formatted === diaryDate;
                                                            items.push(
                                                                <button
                                                                    key={day}
                                                                    type="button"
                                                                    onClick={() => handleDiaryDateSelect(formatted)}
                                                                    className={`h-8 rounded-lg text-xs font-black transition-all ${
                                                                        selected
                                                                            ? 'bg-[#42A5F5] text-white'
                                                                            : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                                    }`}
                                                                >
                                                                    {day}
                                                                </button>
                                                            );
                                                        }
                                                        return items;
                                                    })()}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>

                                {/* Homework Textarea */}
                                <div>
                                    <div className="flex items-center justify-between px-1 mb-1.5">
                                        <label className="text-[11px] font-black uppercase text-slate-400 tracking-wider">
                                            Homework / Classwork Instructions *
                                        </label>
                                        {loadingDiaryEntry && (
                                            <span className="text-[10px] font-black text-[#42A5F5] uppercase">Loading...</span>
                                        )}
                                    </div>
                                    <textarea
                                        rows={5}
                                        placeholder="e.g. Complete Exercise 4.2 (Q1 to Q6) in fair notebook and revise Chapter 3..."
                                        value={diaryContent}
                                        onChange={(e) => setDiaryContent(e.target.value)}
                                        className="w-full bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 p-4 rounded-2xl text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10 resize-none leading-relaxed"
                                    />
                                </div>

                                {/* Action Buttons */}
                                <div className="flex gap-2.5 pt-1">
                                    {existingDiaryId && (
                                        <button
                                            type="button"
                                            disabled={isSaving}
                                            onClick={handleDeleteDiary}
                                            className="px-4 py-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white transition-all flex items-center justify-center"
                                            title="Delete diary entry"
                                        >
                                            <Trash2 size={17} />
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={handleSaveDiary}
                                        disabled={isSaving || loadingDiaryEntry}
                                        className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
                                    >
                                        {isSaving ? (
                                            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        ) : (
                                            <>
                                                <Send size={15} /> {existingDiaryId ? 'Update Diary' : 'Publish Diary'}
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default TeacherSchedule;