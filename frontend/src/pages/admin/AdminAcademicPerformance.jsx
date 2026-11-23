import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Trophy, Award, TrendingUp, BookOpen, AlertTriangle, RefreshCw,
    ChevronDown, History, Layers, Users, Search, MessageCircle, Eye, X,
    CheckCircle2, Clock, Sparkles, ShieldCheck, BarChart3, Star, Filter
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../../api';

const BASE_URL = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace('/api', '') : "https://eduflowai-3a47.onrender.com";
const DEFAULT_AVATAR = 'https://cdn-icons-png.flaticon.com/512/149/149071.png';

const resolveAvatar = (avatar) => {
    if (!avatar) return DEFAULT_AVATAR;
    return avatar.startsWith('http') ? avatar : `${BASE_URL}${avatar}`;
};

const AdminAcademicPerformance = () => {
    const navigate = useNavigate();
    const location = useLocation();

    const initialTab = new URLSearchParams(location.search).get('tab') || 'toppers';
    const [activeTab, setActiveTab] = useState(initialTab); // 'toppers' | 'classes' | 'subjects' | 'attention'

    const [loading, setLoading] = useState(true);
    const [data, setData] = useState(null);

    // Session & Exam Filters
    const [selectedSession, setSelectedSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [selectedExam, setSelectedExam] = useState('ALL');
    const [isSessionDropOpen, setIsSessionDropOpen] = useState(false);
    const [isExamDropOpen, setIsExamDropOpen] = useState(false);

    // Search & Class Filter inside tabs
    const [searchQuery, setSearchQuery] = useState('');
    const [classFilter, setClassFilter] = useState('ALL');

    // Modals
    const [inspectClassMerit, setInspectClassMerit] = useState(null);
    const [inspectStudent, setInspectStudent] = useState(null);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
    };

    const fetchAnalytics = async (sess = selectedSession, exam = selectedExam) => {
        try {
            setLoading(true);
            const params = new URLSearchParams();
            if (sess) params.set('session', sess);
            if (exam && exam !== 'ALL') params.set('examTitle', exam);

            const queryStr = params.toString() ? `?${params.toString()}` : '';
            const { data: res } = await API.get(`/exam-results/admin/school-analytics${queryStr}`);
            setData(res);

            if (!sess && res.session) setSelectedSession(res.session);
            if (res.availableSessions?.length > 0) setAvailableSessions(res.availableSessions);
        } catch (err) {
            console.error("Failed to load academic analytics:", err);
            triggerToast("Failed to sync academic results ❌", "error");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAnalytics(null, 'ALL');
    }, []);

    const handleSessionSwitch = (sess) => {
        setIsSessionDropOpen(false);
        if (sess === selectedSession) return;
        setSelectedSession(sess);
        setSelectedExam('ALL');
        setClassFilter('ALL');
        fetchAnalytics(sess, 'ALL');
    };

    const handleExamSwitch = (exam) => {
        setIsExamDropOpen(false);
        if (exam === selectedExam) return;
        setSelectedExam(exam);
        fetchAnalytics(selectedSession, exam);
    };

    // WhatsApp Parent Alert for At-Risk Students
    const handleAlertParentWhatsApp = (stu) => {
        if (!stu.phone) return triggerToast(`No parent phone saved for ${stu.name}`, "error");
        const cleanPhone = stu.phone.replace(/\D/g, '').slice(-10);
        const weakText = stu.weakSubjects?.length > 0 ? `Weak subjects: ${stu.weakSubjects.join(', ')}.` : '';
        const msg = `Dear Parent of ${stu.name} (Class ${stu.grade}),\n\nAcademic update from ${data?.schoolName || 'School Administration'}: Your child's recent overall score is *${stu.percentage}%*. ${weakText}\n\nWe request you to connect with the class teacher so we can support their improvement together.`;
        window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
    };

    const overview = data?.overview || {};
    const evaluatedClasses = useMemo(
        () => (data?.classAnalytics || []).filter(c => c.evaluatedStudents > 0 || c.pendingExamsCount > 0),
        [data]
    );

    const filteredTopperClasses = useMemo(() => {
        return evaluatedClasses.filter(c => {
            if (c.top3.length === 0) return false;
            if (classFilter !== 'ALL' && c.grade !== classFilter) return false;
            if (!searchQuery.trim()) return true;
            const q = searchQuery.toLowerCase();
            return c.grade.toLowerCase().includes(q) || c.top3.some(t => t.name.toLowerCase().includes(q));
        });
    }, [evaluatedClasses, classFilter, searchQuery]);

    const filteredAttention = useMemo(() => {
        if (!data?.needsAttention) return [];
        return data.needsAttention.filter(stu => {
            const matchClass = classFilter === 'ALL' || stu.grade === classFilter;
            const matchSearch = !searchQuery.trim() ||
                stu.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                stu.grade?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                stu.enrollmentNo?.toLowerCase().includes(searchQuery.toLowerCase());
            return matchClass && matchSearch;
        });
    }, [data, classFilter, searchQuery]);

    const rankBadgeStyle = (rank) => {
        if (rank === 1) return { bg: 'from-amber-400 to-yellow-500', text: 'text-amber-600 dark:text-amber-400', label: '1st' };
        if (rank === 2) return { bg: 'from-slate-300 to-slate-400', text: 'text-slate-600 dark:text-slate-300', label: '2nd' };
        return { bg: 'from-orange-400 to-amber-600', text: 'text-orange-600 dark:text-orange-400', label: '3rd' };
    };

    const scoreColor = (pct) => {
        if (pct >= 85) return 'text-emerald-500';
        if (pct >= 70) return 'text-[#42A5F5]';
        if (pct >= 40) return 'text-amber-500';
        return 'text-rose-500';
    };

    const barGradient = (pct) => {
        if (pct >= 85) return 'from-emerald-400 to-emerald-600';
        if (pct >= 70) return 'from-[#42A5F5] to-blue-600';
        if (pct >= 40) return 'from-amber-400 to-amber-500';
        return 'from-rose-500 to-red-600';
    };

    return (
        <div className="min-h-screen bg-[#F1F5F9] dark:bg-slate-950 text-slate-800 dark:text-slate-100 pb-28 font-sans italic overflow-x-hidden">

            {/* TOAST */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0 }}
                        animate={{ y: 24, opacity: 1 }}
                        exit={{ y: -80, opacity: 0 }}
                        className={`fixed top-0 left-1/2 -translate-x-1/2 z-[9999] px-7 py-4 rounded-full shadow-2xl font-black text-xs uppercase tracking-wider flex items-center gap-3 not-italic ${
                            toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                        }`}
                    >
                        {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                        {toast.message}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 🔥 FULL-WIDTH CURVED BLUE HEADER WITH SESSION & EXAM FILTERS 🔥 */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-14 rounded-b-[4rem] shadow-lg relative z-30">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50 rounded-b-[4rem]" />

                <div className="w-full flex justify-between items-center relative z-10">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="flex flex-col items-center text-center">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Academic Insights
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1 not-italic flex items-center gap-1.5">
                            <ShieldCheck size={13} /> School Toppers, Class Merit & Exam Analytics
                        </p>

                        {/* DUAL GLASS DROPDOWNS: SESSION + EXAM */}
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 not-italic">
                            {/* Session Dropdown */}
                            <div className="relative">
                                <button
                                    onClick={() => { setIsSessionDropOpen(!isSessionDropOpen); setIsExamDropOpen(false); }}
                                    className="flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl backdrop-blur-sm shadow-md text-xs font-black uppercase tracking-widest active:scale-95 transition-all"
                                >
                                    <History size={14} />
                                    <span>{selectedSession || data?.session || 'Session'}</span>
                                    <ChevronDown size={14} className={`transition-transform ${isSessionDropOpen ? 'rotate-180' : ''}`} />
                                </button>

                                <AnimatePresence>
                                    {isSessionDropOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                            className="absolute top-full mt-2 w-48 left-1/2 -translate-x-1/2 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-blue-100 dark:border-slate-700 p-2 z-[120] space-y-1"
                                        >
                                            {(availableSessions.length > 0 ? availableSessions : [selectedSession || '2026-2027']).map(sess => (
                                                <div
                                                    key={sess}
                                                    onClick={() => handleSessionSwitch(sess)}
                                                    className={`px-3.5 py-2.5 rounded-xl cursor-pointer text-xs font-black tracking-wider text-center transition-all ${
                                                        sess === selectedSession
                                                            ? 'bg-[#42A5F5] text-white'
                                                            : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                    }`}
                                                >
                                                    {sess}
                                                </div>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>

                            {/* Exam Title Filter Dropdown */}
                            <div className="relative">
                                <button
                                    onClick={() => { setIsExamDropOpen(!isExamDropOpen); setIsSessionDropOpen(false); }}
                                    className="flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl backdrop-blur-sm shadow-md text-xs font-black uppercase tracking-widest active:scale-95 transition-all"
                                >
                                    <Filter size={13} />
                                    <span className="max-w-[160px] truncate">{selectedExam === 'ALL' ? 'All Exams' : selectedExam}</span>
                                    <ChevronDown size={14} className={`transition-transform ${isExamDropOpen ? 'rotate-180' : ''}`} />
                                </button>

                                <AnimatePresence>
                                    {isExamDropOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                            className="absolute top-full mt-2 w-56 left-1/2 -translate-x-1/2 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-blue-100 dark:border-slate-700 p-2 z-[120] space-y-1 max-h-64 overflow-y-auto"
                                        >
                                            <div
                                                onClick={() => handleExamSwitch('ALL')}
                                                className={`px-3.5 py-2.5 rounded-xl cursor-pointer text-xs font-black uppercase tracking-wider transition-all ${
                                                    selectedExam === 'ALL'
                                                        ? 'bg-[#42A5F5] text-white'
                                                        : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                }`}
                                            >
                                                All Published Exams
                                            </div>
                                            {(data?.availableExams || []).map(ex => (
                                                <div
                                                    key={ex}
                                                    onClick={() => handleExamSwitch(ex)}
                                                    className={`px-3.5 py-2.5 rounded-xl cursor-pointer text-xs font-black uppercase tracking-wider transition-all ${
                                                        selectedExam === ex
                                                            ? 'bg-[#42A5F5] text-white'
                                                            : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                    }`}
                                                >
                                                    {ex}
                                                </div>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </div>
                    </div>

                    <button
                        onClick={() => fetchAnalytics(selectedSession, selectedExam)}
                        disabled={loading}
                        title="Refresh Analytics"
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm hover:bg-white/30"
                    >
                        <RefreshCw size={22} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* MAIN BODY */}
            <div className="w-full px-4 md:px-10 mt-8 relative z-20 space-y-6">

                {loading && !data ? (
                    <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] py-32 flex flex-col items-center justify-center gap-4 shadow-sm border border-slate-200 dark:border-slate-800">
                        <div className="w-12 h-12 border-4 border-slate-200 dark:border-slate-800 border-t-[#42A5F5] rounded-full animate-spin" />
                        <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400 animate-pulse">
                            Calculating Campus Merit & Exam Analytics...
                        </p>
                    </div>
                ) : (
                    <>
                        {/* ========================================================== */}
                        {/* HERO SECTION: SCHOOL SCORE + SCHOOL-WIDE TOP 3 PODIUM      */}
                        {/* ========================================================== */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

                            {/* LEFT: OVERALL ACADEMIC SCORE & PASS RATE */}
                            <motion.div
                                initial={{ opacity: 0, y: 15 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="lg:col-span-6 bg-white dark:bg-slate-900 p-7 rounded-[2.5rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-center gap-7"
                            >
                                {/* Circular Average Ring */}
                                <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                                    <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                                        <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="12" className="text-slate-100 dark:text-slate-800" />
                                        <circle
                                            cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="12"
                                            strokeLinecap="round"
                                            strokeDasharray={314.16}
                                            strokeDashoffset={314.16 - (314.16 * Math.min(100, overview.schoolAverage || 0)) / 100}
                                            className={`transition-all duration-700 ${scoreColor(overview.schoolAverage || 0)}`}
                                        />
                                    </svg>
                                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                                        <span className="text-3xl font-black text-slate-800 dark:text-white leading-none">
                                            {overview.schoolAverage || 0}%
                                        </span>
                                        <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 mt-1 not-italic">
                                            School Avg
                                        </span>
                                    </div>
                                </div>

                                <div className="flex-1 w-full space-y-4">
                                    <div className="flex items-center justify-between flex-wrap gap-2">
                                        <div>
                                            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400">
                                                Published Results Overview
                                            </p>
                                            <h3 className="text-2xl font-black text-slate-800 dark:text-white mt-0.5">
                                                {overview.totalEvaluatedStudents || 0} Evaluated Students
                                            </h3>
                                        </div>
                                        {overview.topClass && (
                                            <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase tracking-wider not-italic">
                                                🏆 Top: Class {overview.topClass.grade} ({overview.topClass.average}%)
                                            </span>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-3 gap-2.5 not-italic">
                                        <div className="p-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20">
                                            <p className="text-[9px] font-black uppercase tracking-wider text-emerald-600">Pass Rate</p>
                                            <p className="text-xl font-black text-emerald-600 mt-0.5">{overview.passRate || 0}%</p>
                                        </div>
                                        <div className="p-3 rounded-2xl bg-blue-50/80 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20">
                                            <p className="text-[9px] font-black uppercase tracking-wider text-[#42A5F5]">85%+ Stars</p>
                                            <p className="text-xl font-black text-[#42A5F5] mt-0.5">{overview.excellenceCount || 0}</p>
                                        </div>
                                        <div className="p-3 rounded-2xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/20">
                                            <p className="text-[9px] font-black uppercase tracking-wider text-rose-500">Below 40%</p>
                                            <p className="text-xl font-black text-rose-500 mt-0.5">{overview.needsAttentionCount || 0}</p>
                                        </div>
                                    </div>
                                </div>
                            </motion.div>

                            {/* RIGHT: SCHOOL-WIDE TOP 3 SCHOLARS PODIUM */}
                            <motion.div
                                initial={{ opacity: 0, y: 15 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.05 }}
                                className="lg:col-span-6 bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#172554] text-white p-7 rounded-[2.5rem] shadow-xl relative overflow-hidden flex flex-col justify-between"
                            >
                                <div className="absolute -right-8 -top-8 opacity-10 pointer-events-none">
                                    <Trophy size={170} />
                                </div>

                                <div className="relative z-10 flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2.5">
                                        <div className="p-2.5 bg-amber-400/20 border border-amber-400/30 text-amber-300 rounded-xl">
                                            <Trophy size={18} />
                                        </div>
                                        <div>
                                            <h3 className="text-base font-black uppercase tracking-wider">Campus Top 3 Scholars</h3>
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-blue-200/80 not-italic">
                                                {selectedExam === 'ALL' ? `Overall Session ${data?.session || ''}` : selectedExam}
                                            </p>
                                        </div>
                                    </div>

                                    {overview.totalPendingExams > 0 && (
                                        <span className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-[10px] font-black uppercase tracking-wider not-italic">
                                            {overview.totalPendingExams} Unpublished
                                        </span>
                                    )}
                                </div>

                                {(data?.schoolToppers || []).length === 0 ? (
                                    <div className="relative z-10 py-6 text-center text-blue-200/70 text-xs font-bold uppercase tracking-widest not-italic">
                                        No published exam results yet for this selection.
                                    </div>
                                ) : (
                                    <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        {data.schoolToppers.slice(0, 3).map((topper, idx) => {
                                            const badge = rankBadgeStyle(idx + 1);
                                            return (
                                                <div
                                                    key={`${topper.studentId}-${topper.grade}`}
                                                    onClick={() => setInspectStudent(topper)}
                                                    className="cursor-pointer bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/15 p-3.5 rounded-2xl flex sm:flex-col items-center sm:text-center gap-3 transition-all"
                                                >
                                                    <div className="relative shrink-0">
                                                        <img
                                                            src={resolveAvatar(topper.avatar)}
                                                            alt={topper.name}
                                                            onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                                                            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border-2 border-white/30"
                                                        />
                                                        <span className={`absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full bg-gradient-to-r ${badge.bg} text-slate-900 text-[9px] font-black uppercase shadow-md not-italic`}>
                                                            #{idx + 1}
                                                        </span>
                                                    </div>
                                                    <div className="min-w-0 flex-1 sm:w-full">
                                                        <p className="text-sm font-black capitalize truncate">{topper.name}</p>
                                                        <p className="text-[10px] font-bold text-blue-200 uppercase tracking-wider not-italic">
                                                            Class {topper.grade}
                                                        </p>
                                                        <p className="text-lg font-black text-amber-300 mt-0.5">{topper.percentage}%</p>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </motion.div>
                        </div>

                        {/* PENDING UNPUBLISHED EXAMS STRIP (IF ANY) */}
                        {(data?.pendingCollections || []).length > 0 && (
                            <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-4 px-5 rounded-[1.75rem] flex flex-wrap items-center justify-between gap-3 not-italic">
                                <div className="flex items-center gap-3">
                                    <Clock size={18} className="text-amber-600 dark:text-amber-400 shrink-0" />
                                    <p className="text-xs font-black text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                                        {data.pendingCollections.length} Exam Result Collection(s) Pending Publication by Class Teachers:
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {data.pendingCollections.slice(0, 5).map(p => (
                                        <span key={p._id} className="px-3 py-1 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 text-[10px] font-black uppercase text-amber-700 dark:text-amber-300">
                                            Class {p.grade} • {p.examTitle} ({p.submittedSubjects}/{p.totalSubjects})
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB BAR                                                    */}
                        {/* ========================================================== */}
                        <div className="flex flex-wrap gap-2 bg-white dark:bg-slate-900 p-2 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                            {[
                                { id: 'toppers', label: 'Class Toppers', icon: Trophy, count: evaluatedClasses.filter(c => c.top3.length > 0).length },
                                { id: 'classes', label: 'Class Performance', icon: Layers, count: evaluatedClasses.length },
                                { id: 'subjects', label: 'Subject Mastery', icon: BookOpen, count: data?.subjectAnalytics?.length || 0 },
                                { id: 'attention', label: 'Needs Attention', icon: AlertTriangle, count: overview.needsAttentionCount || 0 }
                            ].map(tab => {
                                const Icon = tab.icon;
                                const isActive = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`flex-1 min-w-[150px] py-3.5 px-4 rounded-[1.5rem] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                            isActive
                                                ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/25'
                                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                        }`}
                                    >
                                        <Icon size={15} />
                                        <span>{tab.label}</span>
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] not-italic ${
                                            isActive ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                        }`}>
                                            {tab.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* ========================================================== */}
                        {/* TAB 1: CLASS-WISE TOPPERS PODIUM                           */}
                        {/* ========================================================== */}
                        {activeTab === 'toppers' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                                {/* Search & Class Filter Pills */}
                                <div className="bg-white dark:bg-slate-900 p-4 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row items-stretch md:items-center gap-3">
                                    <div className="relative flex-1">
                                        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            placeholder="Search topper name or class..."
                                            className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5] not-italic"
                                        />
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 not-italic">
                                        <button
                                            onClick={() => setClassFilter('ALL')}
                                            className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                                                classFilter === 'ALL' ? 'bg-[#42A5F5] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                            }`}
                                        >
                                            All Classes
                                        </button>
                                        {evaluatedClasses.filter(c => c.top3.length > 0).map(c => (
                                            <button
                                                key={c.grade}
                                                onClick={() => setClassFilter(c.grade)}
                                                className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                                                    classFilter === c.grade ? 'bg-[#42A5F5] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                                }`}
                                            >
                                                {c.grade}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {filteredTopperClasses.length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                        <Trophy size={44} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                                        <p className="text-lg font-black text-slate-700 dark:text-slate-200">No Published Class Toppers Yet</p>
                                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1 not-italic">
                                            Once class teachers publish exam report cards, every class's top rankers will appear here automatically.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                        {filteredTopperClasses.map(cls => (
                                            <div
                                                key={cls.grade}
                                                className="bg-white dark:bg-slate-900 p-6 rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4"
                                            >
                                                <div className="flex items-center justify-between gap-3">
                                                    <div>
                                                        <h4 className="text-xl font-black text-slate-800 dark:text-white">
                                                            Class {cls.grade} Toppers
                                                        </h4>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                            Class Avg: <span className="text-[#42A5F5]">{cls.classAverage}%</span> • Pass Rate: <span className="text-emerald-500">{cls.passRate}%</span>
                                                        </p>
                                                    </div>
                                                    <button
                                                        onClick={() => setInspectClassMerit(cls)}
                                                        className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] hover:bg-[#42A5F5] hover:text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all not-italic"
                                                    >
                                                        <Eye size={13} /> Merit List
                                                    </button>
                                                </div>

                                                <div className="space-y-2.5">
                                                    {cls.top3.map((topper, idx) => {
                                                        const badge = rankBadgeStyle(idx + 1);
                                                        return (
                                                            <div
                                                                key={topper.studentId}
                                                                onClick={() => setInspectStudent(topper)}
                                                                className="cursor-pointer group p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 hover:bg-blue-50/70 dark:hover:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60 hover:border-[#42A5F5]/50 flex items-center justify-between gap-3 transition-all"
                                                            >
                                                                <div className="flex items-center gap-3.5 min-w-0">
                                                                    <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${badge.bg} text-slate-900 font-black text-xs flex items-center justify-center shrink-0 shadow-sm not-italic`}>
                                                                        #{idx + 1}
                                                                    </div>
                                                                    <img
                                                                        src={resolveAvatar(topper.avatar)}
                                                                        alt={topper.name}
                                                                        onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                                                                        className="w-11 h-11 rounded-xl object-cover bg-slate-200 shrink-0"
                                                                    />
                                                                    <div className="min-w-0">
                                                                        <p className="text-sm font-black text-slate-800 dark:text-white capitalize truncate group-hover:text-[#42A5F5] transition-colors">
                                                                            {topper.name}
                                                                        </p>
                                                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                                            ID: {topper.enrollmentNo} • {topper.totalObtained}/{topper.totalMax}
                                                                        </p>
                                                                    </div>
                                                                </div>

                                                                <div className="text-right shrink-0">
                                                                    <p className={`text-lg font-black ${scoreColor(topper.percentage)}`}>
                                                                        {topper.percentage}%
                                                                    </p>
                                                                    <p className="text-[9px] font-black uppercase text-slate-400 not-italic">View Marks</p>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 2: CLASS-WISE PERFORMANCE HEALTH                       */}
                        {/* ========================================================== */}
                        {activeTab === 'classes' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                                {evaluatedClasses.length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center text-slate-400 font-bold uppercase text-xs tracking-widest">
                                        No class exam analytics available yet.
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                                        {evaluatedClasses.map(cls => (
                                            <div
                                                key={cls.grade}
                                                className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4"
                                            >
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] flex items-center justify-center font-black text-base">
                                                            {cls.grade}
                                                        </div>
                                                        <div>
                                                            <h4 className="text-lg font-black text-slate-800 dark:text-white">
                                                                Class {cls.grade}
                                                            </h4>
                                                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                                {cls.publishedExamsCount} Published • {cls.evaluatedStudents} Students
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <span className={`text-2xl font-black ${scoreColor(cls.classAverage)}`}>
                                                        {cls.classAverage}%
                                                    </span>
                                                </div>

                                                <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                    <motion.div
                                                        initial={{ width: 0 }}
                                                        animate={{ width: `${cls.classAverage}%` }}
                                                        transition={{ duration: 0.6 }}
                                                        className={`h-full bg-gradient-to-r ${barGradient(cls.classAverage)} rounded-full`}
                                                    />
                                                </div>

                                                <div className="grid grid-cols-3 gap-2 text-center not-italic">
                                                    <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10">
                                                        <p className="text-[9px] font-black uppercase text-emerald-600">Pass Rate</p>
                                                        <p className="text-sm font-black text-emerald-600">{cls.passRate}%</p>
                                                    </div>
                                                    <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-500/10">
                                                        <p className="text-[9px] font-black uppercase text-[#42A5F5]">Highest</p>
                                                        <p className="text-sm font-black text-[#42A5F5]">{cls.highestScore}%</p>
                                                    </div>
                                                    <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-500/10">
                                                        <p className="text-[9px] font-black uppercase text-rose-500">Lowest</p>
                                                        <p className="text-sm font-black text-rose-500">{cls.lowestScore}%</p>
                                                    </div>
                                                </div>

                                                <button
                                                    disabled={cls.meritList.length === 0}
                                                    onClick={() => setInspectClassMerit(cls)}
                                                    className="w-full py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-[#42A5F5] disabled:opacity-40 text-slate-700 dark:text-slate-200 hover:text-white font-black uppercase text-[11px] tracking-widest flex items-center justify-center gap-2 transition-all active:scale-95 not-italic"
                                                >
                                                    <Eye size={14} /> Open Full Merit List
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 3: SUBJECT-WISE STRENGTH & WEAKNESS                    */}
                        {/* ========================================================== */}
                        {activeTab === 'subjects' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                                {(data?.subjectAnalytics || []).length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center text-slate-400 font-bold uppercase text-xs tracking-widest">
                                        No subject performance data compiled yet.
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                        {data.subjectAnalytics.map(sub => (
                                            <div
                                                key={sub.subjectName}
                                                className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] shrink-0">
                                                            <BookOpen size={18} />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <h4 className="text-base font-black text-slate-800 dark:text-white uppercase truncate">
                                                                {sub.subjectName}
                                                            </h4>
                                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                                {sub.evaluatedCount} Papers Graded
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <span className={`text-2xl font-black ${scoreColor(sub.average)}`}>
                                                        {sub.average}%
                                                    </span>
                                                </div>

                                                <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                    <div
                                                        style={{ width: `${sub.average}%` }}
                                                        className={`h-full bg-gradient-to-r ${barGradient(sub.average)} rounded-full`}
                                                    />
                                                </div>

                                                <div className="flex justify-between text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 not-italic">
                                                    <span>Pass Rate: <span className="text-emerald-500">{sub.passRate}%</span></span>
                                                    <span>Top Score: <span className="text-[#42A5F5]">{sub.highestPct}%</span></span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 4: NEEDS ATTENTION (< 40% OR SUBJECT FAILURES)         */}
                        {/* ========================================================== */}
                        {activeTab === 'attention' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                                {filteredAttention.length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                        <CheckCircle2 size={44} className="mx-auto text-emerald-500 mb-3" />
                                        <p className="text-lg font-black text-slate-700 dark:text-slate-200">Zero Critical Alerts!</p>
                                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1 not-italic">
                                            All evaluated students have cleared the 40% passing benchmark.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {filteredAttention.map(stu => (
                                            <div
                                                key={`${stu.studentId}-${stu.grade}`}
                                                className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-rose-200/70 dark:border-rose-500/20 shadow-sm flex items-center justify-between gap-4"
                                            >
                                                <div
                                                    onClick={() => setInspectStudent(stu)}
                                                    className="cursor-pointer flex items-center gap-4 min-w-0 flex-1"
                                                >
                                                    <img
                                                        src={resolveAvatar(stu.avatar)}
                                                        alt={stu.name}
                                                        onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                                                        className="w-14 h-14 rounded-2xl object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                                                    />
                                                    <div className="min-w-0">
                                                        <h4 className="text-base font-black text-slate-800 dark:text-white capitalize truncate">
                                                            {stu.name}
                                                        </h4>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                            Class {stu.grade} • ID: {stu.enrollmentNo}
                                                        </p>
                                                        {stu.weakSubjects?.length > 0 && (
                                                            <div className="flex flex-wrap gap-1 mt-1.5 not-italic">
                                                                {stu.weakSubjects.slice(0, 3).map(sub => (
                                                                    <span key={sub} className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[9px] font-black uppercase">
                                                                        {sub}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex flex-col items-end gap-2 shrink-0 not-italic">
                                                    <span className="text-xl font-black text-rose-500">{stu.percentage}%</span>
                                                    <button
                                                        onClick={() => handleAlertParentWhatsApp(stu)}
                                                        className="px-3.5 py-2 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                                    >
                                                        <MessageCircle size={13} /> Alert Parent
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </motion.div>
                        )}
                    </>
                )}
            </div>

            {/* ========================================================== */}
            {/* MODAL 1: CLASS FULL MERIT LIST                             */}
            {/* ========================================================== */}
            <AnimatePresence>
                {inspectClassMerit && (
                    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setInspectClassMerit(null)}
                            className="absolute inset-0 bg-slate-950/75 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.94, opacity: 0, y: 20 }}
                            className="relative z-10 w-full max-w-2xl max-h-[85vh] bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
                        >
                            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                <div>
                                    <h3 className="text-xl font-black text-slate-800 dark:text-white">
                                        Class {inspectClassMerit.grade} Merit List
                                    </h3>
                                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400 not-italic">
                                        Avg: {inspectClassMerit.classAverage}% • Pass Rate: {inspectClassMerit.passRate}% • Click any student for marks
                                    </p>
                                </div>
                                <button onClick={() => setInspectClassMerit(null)} className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-rose-500 hover:text-white transition-all">
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="overflow-y-auto p-5 divide-y divide-slate-100 dark:divide-slate-800">
                                {inspectClassMerit.meritList.map(stu => (
                                    <div
                                        key={stu.studentId}
                                        onClick={() => { setInspectClassMerit(null); setInspectStudent(stu); }}
                                        className="cursor-pointer py-3.5 px-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 transition-colors"
                                    >
                                        <div className="flex items-center gap-3.5 min-w-0">
                                            <span className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs shrink-0 not-italic ${
                                                stu.classRank <= 3 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                            }`}>
                                                #{stu.classRank}
                                            </span>
                                            <img
                                                src={resolveAvatar(stu.avatar)}
                                                alt={stu.name}
                                                onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                                                className="w-10 h-10 rounded-xl object-cover bg-slate-100 shrink-0"
                                            />
                                            <div className="min-w-0">
                                                <p className="text-sm font-black text-slate-800 dark:text-white capitalize truncate">{stu.name}</p>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase not-italic">
                                                    {stu.enrollmentNo} • {stu.totalObtained}/{stu.totalMax}
                                                </p>
                                            </div>
                                        </div>

                                        <span className={`text-lg font-black ${scoreColor(stu.percentage)}`}>
                                            {stu.percentage}%
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ========================================================== */}
            {/* MODAL 2: STUDENT SUBJECT-WISE MARKSHEET SPOTLIGHT          */}
            {/* ========================================================== */}
            <AnimatePresence>
                {inspectStudent && (
                    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setInspectStudent(null)}
                            className="absolute inset-0 bg-slate-950/75 backdrop-blur-xl"
                        />
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.94, opacity: 0, y: 20 }}
                            className="relative z-10 w-full max-w-2xl bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
                        >
                            <div className="bg-gradient-to-r from-[#42A5F5] to-blue-600 p-6 text-white flex items-center justify-between gap-4">
                                <div className="flex items-center gap-4 min-w-0">
                                    <img
                                        src={resolveAvatar(inspectStudent.avatar)}
                                        alt={inspectStudent.name}
                                        onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                                        className="w-16 h-16 rounded-2xl object-cover border-2 border-white/40 shadow-md shrink-0"
                                    />
                                    <div className="min-w-0">
                                        <h3 className="text-2xl font-black capitalize truncate">{inspectStudent.name}</h3>
                                        <p className="text-xs font-bold uppercase tracking-widest text-blue-100 not-italic">
                                            Class {inspectStudent.grade} • ID: {inspectStudent.enrollmentNo} • Rank #{inspectStudent.classRank}
                                        </p>
                                    </div>
                                </div>
                                <button onClick={() => setInspectStudent(null)} className="p-2.5 rounded-2xl bg-white/20 hover:bg-white/30 text-white">
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-6 space-y-5">
                                <div className="grid grid-cols-3 gap-3 text-center not-italic">
                                    <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-500/10">
                                        <p className="text-[10px] font-black uppercase text-slate-400">Overall Score</p>
                                        <p className={`text-2xl font-black mt-0.5 ${scoreColor(inspectStudent.percentage)}`}>{inspectStudent.percentage}%</p>
                                    </div>
                                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800">
                                        <p className="text-[10px] font-black uppercase text-slate-400">Total Marks</p>
                                        <p className="text-2xl font-black text-slate-800 dark:text-white mt-0.5">{inspectStudent.totalObtained}/{inspectStudent.totalMax}</p>
                                    </div>
                                    <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10">
                                        <p className="text-[10px] font-black uppercase text-slate-400">Exams Count</p>
                                        <p className="text-2xl font-black text-emerald-600 mt-0.5">{inspectStudent.examsCount}</p>
                                    </div>
                                </div>

                                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 not-italic">
                                        Subject-Wise Breakdown
                                    </p>
                                    {(inspectStudent.subjects || []).map(sub => (
                                        <div key={sub.subjectName} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-3 not-italic">
                                            <span className="text-sm font-black text-slate-700 dark:text-slate-200 uppercase">{sub.subjectName}</span>
                                            <div className="flex items-center gap-3">
                                                <span className="text-xs font-bold text-slate-400">{sub.obtained} / {sub.max}</span>
                                                <span className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                                                    sub.percentage >= 80 ? 'bg-emerald-100 text-emerald-600'
                                                        : sub.percentage >= 40 ? 'bg-blue-100 text-[#42A5F5]'
                                                            : 'bg-rose-100 text-rose-600'
                                                }`}>
                                                    {sub.percentage}%
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminAcademicPerformance;