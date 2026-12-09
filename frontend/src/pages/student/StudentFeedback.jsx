import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, MessageSquare, Star, UserCircle, CheckCircle, ChevronDown,
    Lock, ShieldCheck, PenTool, Check, Send, Sparkles
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';

const QUICK_CHIPS = [
    'Clear explanations',
    'Very supportive',
    'Good discipline',
    'Interactive class'
];

const RATING_META = {
    0: { label: 'Tap to rate', badge: 'bg-slate-100 dark:bg-slate-800 text-slate-400' },
    1: { label: 'Needs Work', badge: 'bg-rose-50 dark:bg-rose-500/15 text-rose-500' },
    2: { label: 'Fair', badge: 'bg-orange-50 dark:bg-orange-500/15 text-orange-500' },
    3: { label: 'Good', badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-500' },
    4: { label: 'Very Good', badge: 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]' },
    5: { label: 'Excellent', badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500' }
};

const getInitials = (name = '') => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'F';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const StudentFeedback = () => {
    const navigate = useNavigate();
    const dropdownRef = useRef(null);

    const [initialLoading, setInitialLoading] = useState(true);
    const [loading, setLoading] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });

    const [studentProfile, setStudentProfile] = useState(null);
    const [activeSessions, setActiveSessions] = useState([]);
    const [selectedSessionId, setSelectedSessionId] = useState('');
    const [hasSubmitted, setHasSubmitted] = useState(false);

    const [teachers, setTeachers] = useState([]);
    const [evaluations, setEvaluations] = useState({});
    const [hoveredStars, setHoveredStars] = useState({});
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [showConfirmModal, setShowConfirmModal] = useState(false);

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    // Outside click close for session dropdown
    useEffect(() => {
        const handleOutside = (e) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    // Load local profile + active sessions (auto-select if only 1 form is live)
    useEffect(() => {
        try {
            const userStr = localStorage.getItem('user');
            if (userStr) setStudentProfile(JSON.parse(userStr));
        } catch (err) {
            console.error('Profile parse error:', err);
        }

        const fetchActiveSessions = async () => {
            try {
                const { data } = await API.get('/feedback/active-sessions');
                const list = Array.isArray(data) ? data : [];
                setActiveSessions(list);
                if (list.length === 1 && list[0]?._id) {
                    setSelectedSessionId(list[0]._id);
                }
            } catch (err) {
                triggerToast('Failed to load active feedback forms.', 'error');
            } finally {
                setInitialLoading(false);
            }
        };

        fetchActiveSessions();
    }, []);

    // Check status & load class teachers when session changes
    useEffect(() => {
        if (!selectedSessionId) return;

        const checkStatusAndFetchTeachers = async () => {
            setLoading(true);
            try {
                const statusRes = await API.get(`/feedback/check-status/${selectedSessionId}`);
                if (statusRes.data?.submitted) {
                    setHasSubmitted(true);
                    setTeachers([]);
                } else {
                    setHasSubmitted(false);
                    const teacherRes = await API.get('/feedback/my-teachers');
                    const rawList = Array.isArray(teacherRes.data) ? teacherRes.data : [];

                    // Safety filter against BREAK slots
                    const filtered = rawList.filter((t) => {
                        const id = String(t.teacherEmpId || '').trim().toUpperCase();
                        return id && id !== 'BREAK';
                    });

                    setTeachers(filtered);
                    const initialEvals = {};
                    filtered.forEach((t) => {
                        initialEvals[t.teacherEmpId] = { rating: 0, comment: '' };
                    });
                    setEvaluations(initialEvals);
                    setHoveredStars({});
                }
            } catch (err) {
                triggerToast(err.response?.data?.message || 'Failed to load form details.', 'error');
            } finally {
                setLoading(false);
            }
        };

        checkStatusAndFetchTeachers();
    }, [selectedSessionId]);

    const handleRating = (empId, starValue) => {
        setEvaluations((prev) => ({
            ...prev,
            [empId]: { ...(prev[empId] || { comment: '' }), rating: starValue }
        }));
    };

    const handleComment = (empId, text) => {
        setEvaluations((prev) => ({
            ...prev,
            [empId]: { ...(prev[empId] || { rating: 0 }), comment: text }
        }));
    };

    const handleQuickChip = (empId, chipText) => {
        const current = String(evaluations[empId]?.comment || '').trim();
        if (current.toLowerCase().includes(chipText.toLowerCase())) return;
        const nextText = current ? `${current}, ${chipText}` : chipText;
        handleComment(empId, nextText);
    };

    const ratedCount = useMemo(() => {
        return teachers.filter((t) => (evaluations[t.teacherEmpId]?.rating || 0) > 0).length;
    }, [teachers, evaluations]);

    const progressPct = teachers.length > 0 ? Math.round((ratedCount / teachers.length) * 100) : 0;
    const allRated = teachers.length > 0 && ratedCount === teachers.length;

    const avgRatingPreview = useMemo(() => {
        if (teachers.length === 0) return '0.0';
        const sum = teachers.reduce((acc, t) => acc + (evaluations[t.teacherEmpId]?.rating || 0), 0);
        return (sum / teachers.length).toFixed(1);
    }, [teachers, evaluations]);

    const handlePreSubmit = () => {
        const remaining = teachers.length - ratedCount;
        if (remaining > 0) {
            return triggerToast(
                `Please rate ${remaining} remaining teacher${remaining === 1 ? '' : 's'} first! ⚠️`,
                'error'
            );
        }
        setShowConfirmModal(true);
    };

    const confirmSubmit = async () => {
        setIsSubmitting(true);
        try {
            const evaluationArray = teachers.map((t) => ({
                teacherEmpId: t.teacherEmpId,
                teacherName: t.teacherName,
                rating: evaluations[t.teacherEmpId]?.rating || 1,
                comment: String(evaluations[t.teacherEmpId]?.comment || '').trim()
            }));

            const { data } = await API.post('/feedback/submit', {
                sessionId: selectedSessionId,
                evaluations: evaluationArray
            });

            setShowConfirmModal(false);
            triggerToast(data?.message || 'Feedback Submitted Successfully! 🎉', 'success');
            setHasSubmitted(true);
        } catch (err) {
            setShowConfirmModal(false);
            triggerToast(err.response?.data?.message || 'Submission failed.', 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const selectedSessionObj = activeSessions.find((s) => s._id === selectedSessionId);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-24 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden fixed inset-0 overflow-y-auto overscroll-none">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* ==================== HEADER (Preserved #42A5F5 Theme & Locked Identity Pill) ==================== */}
            <div className="bg-[#42A5F5] text-white px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3.5rem] md:rounded-b-[4rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-600/20 to-transparent pointer-events-none" />

                <div className="max-w-5xl mx-auto relative z-10">
                    <div className="flex justify-between items-center">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm"
                        >
                            <ArrowLeft size={22} />
                        </button>

                        <div className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white shadow-sm">
                            <MessageSquare size={22} />
                        </div>
                    </div>

                    <div className="text-center mt-3">
                        <h1 className="text-3xl md:text-4xl font-black italic tracking-tight capitalize">
                            Feedback
                        </h1>
                        <p className="text-xs md:text-sm font-black uppercase tracking-[0.2em] text-white/90 mt-1.5">
                            Share Your Experience
                        </p>
                    </div>

                    {/* Locked Identity Badge */}
                    <div className="flex justify-center mt-5">
                        <div className="bg-white/20 backdrop-blur-md border border-white/30 px-5 py-2.5 rounded-full flex items-center gap-2.5 shadow-md max-w-full">
                            <UserCircle size={18} className="text-white shrink-0" />
                            <span className="text-white font-black text-xs uppercase tracking-wider truncate">
                                {studentProfile?.name || 'Student'}
                            </span>
                            <span className="w-1.5 h-1.5 rounded-full bg-white/60 shrink-0" />
                            <Lock size={12} className="text-white/80 shrink-0" />
                            <span className="text-white font-black text-xs uppercase tracking-wider shrink-0">
                                Class {studentProfile?.grade || 'Locked'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="px-4 md:px-10 -mt-12 relative z-20 space-y-6 max-w-5xl mx-auto">

                {/* 1. SESSION SELECTOR CARD */}
                <div className="bg-white dark:bg-[#131C31] p-5 md:p-6 rounded-[2rem] shadow-xl border border-slate-200/80 dark:border-slate-800 relative">
                    <div className="flex items-center justify-between gap-2 mb-3 px-1">
                        <div className="flex items-center gap-2">
                            <MessageSquare size={16} className="text-[#42A5F5]" />
                            <h2 className="text-xs font-black uppercase tracking-[0.15em] text-slate-400">
                                Select Feedback Form
                            </h2>
                        </div>
                        {activeSessions.length > 0 && (
                            <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase">
                                {activeSessions.length} Active
                            </span>
                        )}
                    </div>

                    <div className="relative" ref={dropdownRef}>
                        <button
                            type="button"
                            disabled={initialLoading || activeSessions.length === 0}
                            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                            className={`w-full flex items-center justify-between px-5 py-4 rounded-2xl border-2 font-black text-sm md:text-base uppercase outline-none transition-all ${
                                isDropdownOpen
                                    ? 'border-[#42A5F5] bg-white dark:bg-[#0F172A]'
                                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] hover:border-[#42A5F5]'
                            } ${selectedSessionObj ? 'text-slate-800 dark:text-white' : 'text-slate-400'}`}
                        >
                            <span className="truncate pr-2">
                                {initialLoading
                                    ? 'Checking active forms...'
                                    : selectedSessionObj
                                        ? selectedSessionObj.title
                                        : activeSessions.length === 0
                                            ? 'No active feedback forms right now'
                                            : 'Choose a form to fill'}
                            </span>
                            <ChevronDown
                                size={18}
                                className={`text-[#42A5F5] shrink-0 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`}
                            />
                        </button>

                        <AnimatePresence>
                            {isDropdownOpen && activeSessions.length > 0 && (
                                <motion.div
                                    initial={{ opacity: 0, y: -6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    className="absolute z-50 w-full mt-2 bg-white dark:bg-[#1E293B] border-2 border-[#42A5F5] rounded-2xl shadow-2xl p-2 max-h-60 overflow-y-auto"
                                >
                                    {activeSessions.map((session) => {
                                        const isPicked = session._id === selectedSessionId;
                                        return (
                                            <button
                                                key={session._id}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedSessionId(session._id);
                                                    setIsDropdownOpen(false);
                                                }}
                                                className={`w-full text-left px-4 py-3 rounded-xl font-black text-xs md:text-sm uppercase tracking-wide flex items-center justify-between transition-all ${
                                                    isPicked
                                                        ? 'bg-blue-50 dark:bg-blue-500/20 text-[#42A5F5]'
                                                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                                }`}
                                            >
                                                <span className="truncate">{session.title}</span>
                                                {isPicked && <Check size={16} className="shrink-0" />}
                                            </button>
                                        );
                                    })}
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </div>

                {/* 2. DYNAMIC BODY */}
                {initialLoading || loading ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] py-16 text-center border border-slate-200/80 dark:border-slate-800 shadow-sm">
                        <div className="w-10 h-10 border-4 border-[#42A5F5]/30 border-t-[#42A5F5] rounded-full animate-spin mx-auto mb-3" />
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                            Loading Evaluation Form...
                        </p>
                    </div>
                ) : activeSessions.length === 0 ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2.5rem] p-12 md:p-16 text-center border border-dashed border-slate-200 dark:border-slate-800 max-w-lg mx-auto">
                        <MessageSquare size={48} className="mx-auto text-slate-300 dark:text-slate-600 mb-4" />
                        <h3 className="text-lg font-black uppercase text-slate-700 dark:text-slate-200">
                            No Active Feedback Forms
                        </h3>
                        <p className="text-xs font-semibold text-slate-400 mt-1.5">
                            When your school initiates a new faculty feedback campaign, it will appear here.
                        </p>
                    </div>
                ) : (
                    selectedSessionId && (
                        <AnimatePresence mode="wait">
                            {hasSubmitted ? (
                                /* SUBMITTED SUCCESS CARD */
                                <motion.div
                                    key="success"
                                    initial={{ opacity: 0, scale: 0.95 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    className="bg-white dark:bg-[#131C31] p-10 md:p-12 rounded-[2.5rem] shadow-xl border-2 border-emerald-200 dark:border-emerald-500/40 text-center max-w-xl mx-auto relative overflow-hidden"
                                >
                                    <div className="w-20 h-20 bg-emerald-50 dark:bg-emerald-500/15 rounded-full flex items-center justify-center mx-auto mb-5 border border-emerald-200 dark:border-emerald-500/30">
                                        <CheckCircle size={40} className="text-emerald-500" />
                                    </div>
                                    <h2 className="text-2xl font-black text-slate-800 dark:text-white uppercase tracking-tight">
                                        Feedback Received
                                    </h2>
                                    <p className="text-xs md:text-sm font-semibold text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-3 bg-slate-50 dark:bg-[#0B1120] p-4 rounded-2xl border border-slate-200/70 dark:border-slate-800 leading-relaxed">
                                        Thank you for your response! Your anonymous ratings for{' '}
                                        <strong className="text-slate-700 dark:text-slate-200">{selectedSessionObj?.title}</strong>{' '}
                                        have been securely recorded.
                                    </p>
                                </motion.div>
                            ) : (
                                /* EVALUATION FORM */
                                <motion.div
                                    key="form"
                                    initial={{ opacity: 0, y: 12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="space-y-5"
                                >
                                    {/* Anonymous Assurance + Live Progress Strip */}
                                    <div className="bg-white dark:bg-[#131C31] p-4 md:px-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                            <div className="flex items-center gap-2.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                                                <ShieldCheck size={18} className="text-[#42A5F5] shrink-0" />
                                                <span>Your identity stays 100% anonymous to teachers. Rate honestly.</span>
                                            </div>
                                            {teachers.length > 0 && (
                                                <span className={`text-xs font-black uppercase shrink-0 ${allRated ? 'text-emerald-500' : 'text-[#42A5F5]'}`}>
                                                    Rated {ratedCount} / {teachers.length} ({progressPct}%)
                                                </span>
                                            )}
                                        </div>
                                        {teachers.length > 0 && (
                                            <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-300 ${
                                                        allRated ? 'bg-emerald-500' : 'bg-[#42A5F5]'
                                                    }`}
                                                    style={{ width: `${progressPct}%` }}
                                                />
                                            </div>
                                        )}
                                    </div>

                                    {teachers.length === 0 ? (
                                        <div className="text-center bg-white dark:bg-[#131C31] p-12 rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800">
                                            <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                                                No teachers assigned to your class timetable yet.
                                            </p>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                                {teachers.map((t, idx) => {
                                                    const empId = t.teacherEmpId;
                                                    const savedRating = evaluations[empId]?.rating || 0;
                                                    const displayRating = hoveredStars[empId] || savedRating;
                                                    const meta = RATING_META[displayRating] || RATING_META[0];
                                                    const commentVal = evaluations[empId]?.comment || '';

                                                    return (
                                                        <motion.div
                                                            key={empId}
                                                            initial={{ opacity: 0, y: 12 }}
                                                            animate={{ opacity: 1, y: 0 }}
                                                            transition={{ delay: Math.min(idx * 0.05, 0.25) }}
                                                            className={`bg-white dark:bg-[#131C31] p-5 md:p-6 rounded-[2rem] shadow-md border transition-all flex flex-col justify-between gap-4 ${
                                                                savedRating > 0
                                                                    ? 'border-emerald-300/80 dark:border-emerald-500/40'
                                                                    : 'border-slate-200/80 dark:border-slate-800'
                                                            }`}
                                                        >
                                                            {/* Top: Teacher Identity + Live Rating Label */}
                                                            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                                                <div className="flex items-center gap-3 min-w-0">
                                                                    <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border border-blue-100 dark:border-blue-500/25 flex items-center justify-center font-black text-base shrink-0">
                                                                        {getInitials(t.teacherName)}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <h3 className="text-base md:text-lg font-black text-slate-800 dark:text-white uppercase truncate">
                                                                            {t.teacherName}
                                                                        </h3>
                                                                        <p className="text-[11px] font-bold text-slate-400">
                                                                            Faculty #{idx + 1}
                                                                        </p>
                                                                    </div>
                                                                </div>

                                                                <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider shrink-0 ${meta.badge}`}>
                                                                    {meta.label}
                                                                </span>
                                                            </div>

                                                            {/* Middle: 5-Star Selector */}
                                                            <div className="space-y-2">
                                                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                                                    Give Rating (1 to 5 Stars) *
                                                                </p>
                                                                <div
                                                                    className="flex items-center justify-between gap-2"
                                                                    onMouseLeave={() =>
                                                                        setHoveredStars((prev) => ({ ...prev, [empId]: 0 }))
                                                                    }
                                                                >
                                                                    {[1, 2, 3, 4, 5].map((star) => {
                                                                        const active = displayRating >= star;
                                                                        return (
                                                                            <button
                                                                                key={star}
                                                                                type="button"
                                                                                onMouseEnter={() =>
                                                                                    setHoveredStars((prev) => ({ ...prev, [empId]: star }))
                                                                                }
                                                                                onClick={() => handleRating(empId, star)}
                                                                                className={`flex-1 py-2.5 rounded-xl border flex items-center justify-center transition-all active:scale-90 ${
                                                                                    active
                                                                                        ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40'
                                                                                        : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 hover:border-amber-300'
                                                                                }`}
                                                                            >
                                                                                <Star
                                                                                    size={24}
                                                                                    className={active ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'}
                                                                                    fill={active ? '#fbbf24' : 'transparent'}
                                                                                />
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>

                                                            {/* Bottom: 1-Tap Quick Chips + High-Contrast Textarea */}
                                                            <div className="space-y-2.5">
                                                                <div className="flex flex-wrap gap-1.5">
                                                                    {QUICK_CHIPS.map((chip) => {
                                                                        const alreadyAdded = commentVal.toLowerCase().includes(chip.toLowerCase());
                                                                        return (
                                                                            <button
                                                                                key={chip}
                                                                                type="button"
                                                                                onClick={() => handleQuickChip(empId, chip)}
                                                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition-all ${
                                                                                    alreadyAdded
                                                                                        ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30 text-[#42A5F5]'
                                                                                        : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-[#42A5F5] hover:text-[#42A5F5]'
                                                                                }`}
                                                                            >
                                                                                + {chip}
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>

                                                                <div className="flex items-start gap-2.5 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 focus-within:border-[#42A5F5] focus-within:ring-4 focus-within:ring-blue-500/10 rounded-2xl p-3.5 transition-all">
                                                                    <PenTool size={15} className="text-slate-400 mt-1 shrink-0" />
                                                                    <textarea
                                                                        rows={2}
                                                                        placeholder="Any suggestions or comments? (Optional)"
                                                                        className="bg-transparent w-full font-semibold outline-none text-slate-700 dark:text-slate-100 resize-none text-xs md:text-sm placeholder:text-slate-400 leading-relaxed"
                                                                        value={commentVal}
                                                                        onChange={(e) => handleComment(empId, e.target.value)}
                                                                    />
                                                                </div>
                                                            </div>
                                                        </motion.div>
                                                    );
                                                })}
                                            </div>

                                            {/* Final Submit CTA */}
                                            <div className="pt-2">
                                                <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={handlePreSubmit}
                                                    className={`w-full py-4 rounded-2xl font-black uppercase tracking-widest text-xs shadow-xl flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all text-white ${
                                                        allRated
                                                            ? 'bg-gradient-to-r from-emerald-500 to-teal-600 shadow-emerald-500/25 hover:brightness-105'
                                                            : 'bg-gradient-to-r from-[#42A5F5] to-blue-600 shadow-blue-500/25 hover:brightness-105'
                                                    }`}
                                                >
                                                    <Send size={16} />
                                                    <span>
                                                        {allRated
                                                            ? 'Submit Evaluation Securely'
                                                            : `Rate All Teachers (${ratedCount} / ${teachers.length})`}
                                                    </span>
                                                </button>
                                            </div>
                                        </>
                                    )}
                                </motion.div>
                            )}
                        </AnimatePresence>
                    )
                )}
            </div>

            {/* ==================== SUBMIT CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {showConfirmModal && (
                    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => !isSubmitting && setShowConfirmModal(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] rounded-[2rem] p-7 max-w-sm w-full shadow-2xl text-center border border-slate-200 dark:border-slate-700 relative z-10"
                        >
                            <div className="w-16 h-16 bg-blue-50 dark:bg-blue-500/15 rounded-full flex items-center justify-center mx-auto mb-4">
                                <Sparkles size={28} className="text-[#42A5F5]" />
                            </div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">
                                Submit Feedback?
                            </h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
                                Your anonymous evaluation for <strong>{teachers.length} teacher{teachers.length === 1 ? '' : 's'}</strong>{' '}
                                (Avg <strong>{avgRatingPreview}★</strong>) will be locked once submitted.
                            </p>

                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() => setShowConfirmModal(false)}
                                    className="flex-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 py-3.5 rounded-xl font-black uppercase tracking-wider text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={confirmSubmit}
                                    className="flex-1 bg-[#42A5F5] hover:bg-blue-600 text-white py-3.5 rounded-xl font-black uppercase tracking-wider text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center"
                                >
                                    {isSubmitting ? (
                                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        'Yes, Submit'
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default StudentFeedback;