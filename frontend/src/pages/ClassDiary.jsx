import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, BookOpen, Calendar, Clock, Sun, CheckCircle2,
    Circle, Copy, Check, User, Search
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../api';
import Loader from '../components/Loader';

const formatLocalDate = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const ClassDiary = () => {
    const navigate = useNavigate();

    const todayStr = useMemo(() => formatLocalDate(new Date()), []);
    const [selectedDate, setSelectedDate] = useState(todayStr);
    const [loading, setLoading] = useState(true);
    const [isFirstLoad, setIsFirstLoad] = useState(true);
    const [homeworkList, setHomeworkList] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [copiedId, setCopiedId] = useState(null);

    // Local student checklist: stores completed homework _ids in localStorage
    const [completedIds, setCompletedIds] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem('student_completed_hw') || '[]');
        } catch {
            return [];
        }
    });

    // Generate last 7 days using local IST-safe dates
    const datesMenu = useMemo(() => {
        const list = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            list.push({
                full: formatLocalDate(d),
                day: d.toLocaleDateString('en-GB', { weekday: 'short' }),
                date: d.getDate(),
                month: d.toLocaleDateString('en-GB', { month: 'short' })
            });
        }
        return list;
    }, []);

    useEffect(() => {
        const fetchHomework = async () => {
            if (isFirstLoad) setLoading(true);
            try {
                const user = JSON.parse(localStorage.getItem('user') || '{}');
                const className = user?.grade;
                if (!className) {
                    setHomeworkList([]);
                    return;
                }
                const { data } = await API.get(
                    `/homework/view?className=${encodeURIComponent(className)}&date=${selectedDate}`
                );
                setHomeworkList(Array.isArray(data) ? data : []);
            } catch (err) {
                console.error('Diary Fetch Failed');
            } finally {
                if (isFirstLoad) {
                    setLoading(false);
                    setIsFirstLoad(false);
                }
            }
        };
        fetchHomework();
    }, [selectedDate]);

    const toggleComplete = (hwId) => {
        setCompletedIds((prev) => {
            const next = prev.includes(hwId)
                ? prev.filter((id) => id !== hwId)
                : [...prev, hwId];
            localStorage.setItem('student_completed_hw', JSON.stringify(next));
            return next;
        });
    };

    const handleCopy = (item) => {
        const text = `${item.subject} (${selectedDate}):\n${item.content}`;
        navigator.clipboard?.writeText(text);
        setCopiedId(item._id);
        setTimeout(() => setCopiedId(null), 1800);
    };

    const filteredHomework = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return homeworkList;
        return homeworkList.filter((item) =>
            (item.subject || '').toLowerCase().includes(q) ||
            (item.content || '').toLowerCase().includes(q) ||
            (item.teacherId?.name || '').toLowerCase().includes(q)
        );
    }, [homeworkList, searchQuery]);

    const completedCount = useMemo(
        () => homeworkList.filter((item) => completedIds.includes(item._id)).length,
        [homeworkList, completedIds]
    );
    const progressPct = homeworkList.length > 0
        ? Math.round((completedCount / homeworkList.length) * 100)
        : 0;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-24 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden overscroll-none fixed inset-0 overflow-y-auto">
            {/* ==================== HEADER (Preserved #42A5F5 Color & Glass Date Pills) ==================== */}
            <div className="bg-[#42A5F5] text-white px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3.5rem] shadow-lg relative z-10 overflow-hidden">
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
                                Class Diary
                            </h1>
                            <p className="text-xs md:text-sm font-black text-white/90 tracking-[0.2em] mt-1 uppercase">
                                Daily Homework &amp; Notes
                            </p>
                        </div>

                        {/* Jump to any older date */}
                        <label
                            className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl border border-white/25 text-white cursor-pointer flex items-center gap-1.5 shrink-0"
                            title="Pick another date"
                        >
                            <Calendar size={20} />
                            <input
                                type="date"
                                max={todayStr}
                                value={selectedDate}
                                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                                className="sr-only"
                            />
                        </label>
                    </div>

                    {/* 7-Day Horizontal Date Ribbon */}
                    <div className="flex justify-between gap-2.5 overflow-x-auto no-scrollbar py-1">
                        {datesMenu.map((d) => {
                            const active = selectedDate === d.full;
                            return (
                                <button
                                    key={d.full}
                                    type="button"
                                    onClick={() => setSelectedDate(d.full)}
                                    className={`flex-1 min-w-[66px] py-3 px-2 rounded-2xl border transition-all flex flex-col items-center ${
                                        active
                                            ? 'bg-white text-[#42A5F5] border-white shadow-lg scale-[1.03]'
                                            : 'bg-white/15 text-white border-white/20 hover:bg-white/25'
                                    }`}
                                >
                                    <span className="text-[10px] font-black uppercase tracking-widest opacity-85">
                                        {d.full === todayStr ? 'Today' : d.day}
                                    </span>
                                    <span className="text-lg font-black leading-tight mt-0.5">
                                        {d.date}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="px-4 md:px-10 -mt-12 space-y-5 relative z-20 max-w-5xl mx-auto">
                {loading ? (
                    <div className="py-16"><Loader /></div>
                ) : (
                    <AnimatePresence mode="wait">
                        {homeworkList.length > 0 ? (
                            <motion.div
                                key={selectedDate}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -8 }}
                                className="space-y-5"
                            >
                                {/* Progress & Search Strip */}
                                <div className="bg-white dark:bg-[#131C31] rounded-3xl p-4 md:px-6 border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
                                    <div className="flex-1 space-y-1.5">
                                        <div className="flex items-center justify-between text-xs font-black">
                                            <span className="uppercase tracking-wider text-slate-700 dark:text-slate-200">
                                                {new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short' })}
                                            </span>
                                            <span className={progressPct === 100 ? 'text-emerald-500' : 'text-[#42A5F5]'}>
                                                {completedCount}/{homeworkList.length} Done ({progressPct}%)
                                            </span>
                                        </div>
                                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full rounded-full transition-all duration-300 ${
                                                    progressPct === 100 ? 'bg-emerald-500' : 'bg-[#42A5F5]'
                                                }`}
                                                style={{ width: `${progressPct}%` }}
                                            />
                                        </div>
                                    </div>

                                    <div className="relative md:w-64">
                                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            placeholder="Filter subject or keyword..."
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                        />
                                    </div>
                                </div>

                                {/* Homework Cards Grid */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {filteredHomework.map((item, i) => {
                                        const isDone = completedIds.includes(item._id);
                                        const isCopied = copiedId === item._id;

                                        return (
                                            <motion.div
                                                key={item._id}
                                                initial={{ opacity: 0, y: 12 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{ delay: Math.min(i * 0.05, 0.25) }}
                                                className={`bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 border shadow-sm hover:shadow-lg transition-all flex flex-col justify-between gap-4 relative overflow-hidden ${
                                                    isDone
                                                        ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-500/5'
                                                        : 'border-slate-200/80 dark:border-slate-800'
                                                }`}
                                            >
                                                <div className={`absolute top-0 left-0 right-0 h-1 ${isDone ? 'bg-emerald-500' : 'bg-[#42A5F5]'}`} />

                                                <div className="space-y-3.5">
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className={`p-3 rounded-2xl shrink-0 ${
                                                                isDone
                                                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                                                    : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                                            }`}>
                                                                <BookOpen size={20} />
                                                            </div>
                                                            <div className="min-w-0">
                                                                <h3 className={`font-black text-lg uppercase truncate ${
                                                                    isDone ? 'line-through text-slate-400' : 'text-slate-800 dark:text-white'
                                                                }`}>
                                                                    {item.subject}
                                                                </h3>
                                                                <p className="text-xs font-bold text-slate-400 flex items-center gap-1 truncate">
                                                                    <User size={11} /> Prof. {item.teacherId?.name || 'Faculty'}
                                                                </p>
                                                            </div>
                                                        </div>

                                                        <button
                                                            type="button"
                                                            onClick={() => handleCopy(item)}
                                                            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-[#42A5F5] transition-all shrink-0"
                                                            title="Copy homework text"
                                                        >
                                                            {isCopied ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
                                                        </button>
                                                    </div>

                                                    {/* Homework Content Box */}
                                                    <div className="bg-slate-50 dark:bg-[#0B1120] p-4 rounded-2xl border border-slate-200/70 dark:border-slate-800">
                                                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                                                            {item.content}
                                                        </p>
                                                    </div>
                                                </div>

                                                {/* Footer: Timestamp + Mark Done Toggle */}
                                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                                                    <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                                                        <Clock size={12} />
                                                        {new Date(item.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                    </span>

                                                    <button
                                                        type="button"
                                                        onClick={() => toggleComplete(item._id)}
                                                        className={`px-3.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all ${
                                                            isDone
                                                                ? 'bg-emerald-500 text-white'
                                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-50 hover:text-[#42A5F5]'
                                                        }`}
                                                    >
                                                        {isDone ? <><CheckCircle2 size={13} /> Completed</> : <><Circle size={13} /> Mark Done</>}
                                                    </button>
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </div>
                            </motion.div>
                        ) : (
                            <motion.div
                                key="empty-diary"
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0 }}
                                className="bg-white dark:bg-[#131C31] rounded-[2.5rem] py-20 px-8 text-center border border-dashed border-slate-200 dark:border-slate-800 max-w-lg mx-auto shadow-sm"
                            >
                                <Sun size={56} className="mx-auto text-amber-400 mb-4" />
                                <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase">
                                    No Homework Assigned
                                </h3>
                                <p className="text-xs font-bold text-slate-400 mt-1.5">
                                    No diary entries posted for {new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}. Enjoy your day!
                                </p>
                            </motion.div>
                        )}
                    </AnimatePresence>
                )}
            </div>
        </div>
    );
};

export default ClassDiary;