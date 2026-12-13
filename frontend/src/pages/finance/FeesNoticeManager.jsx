import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, Megaphone, Calendar, ChevronDown, User, Send, Layers,
    CheckCircle2, Edit3, Trash2, Clock, RefreshCw, ShieldCheck, Search,
    AlertTriangle, Users, IndianRupee, Sparkles, X, Loader2, BellRing,
    FileText, ExternalLink
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import { motion, AnimatePresence } from 'framer-motion';

const sortClassDefaulters = (list = []) => {
    const getVal = (g) => {
        const s = String(g || '').toUpperCase().trim();
        if (s.includes('NUR')) return -3;
        if (s.includes('LKG')) return -2;
        if (s.includes('UKG')) return -1;
        if (s.includes('PREP')) return 0;
        const m = s.match(/\d+/);
        return m ? parseInt(m[0], 10) : 999;
    };
    return [...list].sort(
        (a, b) => getVal(a.className) - getVal(b.className) || String(a.className).localeCompare(String(b.className))
    );
};

const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

const FeesNoticeManager = () => {
    const navigate = useNavigate();
    const scrollContainerRef = useRef(null);

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';
    const liveSchoolName = currentUser?.schoolData?.schoolName || 'School Administration';

    // Composer states
    const [noticeType, setNoticeType] = useState('fee_alert'); // 'fee_alert' | 'others'
    const [activeTemplateId, setActiveTemplateId] = useState('');
    const [generatedContent, setGeneratedContent] = useState('');
    const [editingNoticeId, setEditingNoticeId] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    // Data states
    const [pendingData, setPendingData] = useState([]);
    const [publishedNotices, setPublishedNotices] = useState([]);
    const [loading, setLoading] = useState(true);

    // Right panel tabs & filters
    const [rightTab, setRightTab] = useState('defaulters'); // 'defaulters' | 'history'
    const [expandedClasses, setExpandedClasses] = useState({});
    const [defaulterSearch, setDefaulterSearch] = useState('');
    const [historyFilter, setHistoryFilter] = useState('ALL'); // 'ALL' | 'fee_alert' | 'others'

    // Delete confirmation modal
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    // Toast
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3400);
    };

    const todayDate = new Date().toLocaleDateString('en-IN', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });

    const QUICK_TEMPLATES = useMemo(
        () => [
            {
                id: 'polite_alert',
                label: 'Fee Reminder',
                badge: 'Fee Alert',
                backendType: 'fee_alert',
                body: `Dear Parent,\n\nWe hope you are doing well. Our records show that your child's school fee is currently pending. Please make the payment at your earliest convenience via the EduFlowAI app or at the school counter.\n\nIf payment has already been made, kindly disregard this reminder.\n\nThank you for your support.\n\nRegards,\n${liveSchoolName}`
            },
            {
                id: 'urgent_deadline',
                label: 'Final Deadline',
                badge: 'Fee Alert',
                backendType: 'fee_alert',
                body: `Dear Parent,\n\nThis is a final reminder regarding your ward's pending school fee dues. Kindly clear the outstanding balance within the next 3 working days to avoid late fee charges or disruption in exam/portal clearance.\n\nYou can pay instantly online through the Student Portal or visit the Accounts Office.\n\nRegards,\nAccounts Department, ${liveSchoolName}`
            },
            {
                id: 'transport_reminder',
                label: 'Bus Fee Due',
                badge: 'Fee Alert',
                backendType: 'fee_alert',
                body: `Dear Parent,\n\nOur transport ledger indicates pending school bus fee dues for your ward. Kindly settle the transport charges at the earliest so bus services continue smoothly without interruption.\n\nRegards,\nTransport & Finance Office, ${liveSchoolName}`
            },
            {
                id: 'custom_notice',
                label: 'Custom Notice',
                badge: 'Others',
                backendType: 'others',
                body: ''
            }
        ],
        [liveSchoolName]
    );

    const loadNoticeTerminal = async (silent = false) => {
        try {
            if (!silent) setLoading(true);
            const [classRes, historyRes] = await Promise.all([
                API.get('/fee-notices/pending-by-classes'),
                API.get('/fee-notices/view')
            ]);

            const sortedClasses = sortClassDefaulters(classRes.data || []);
            setPendingData(sortedClasses);
            setPublishedNotices(historyRes.data?.notices || []);

            // Auto-expand first class on initial load for immediate visibility
            if (sortedClasses.length > 0 && Object.keys(expandedClasses).length === 0) {
                setExpandedClasses({ [sortedClasses[0].className]: true });
            }
        } catch (err) {
            console.error('Error fetching terminal records:', err);
            triggerToast('Failed to sync notice hub records.', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        window.scrollTo(0, 0);
        loadNoticeTerminal();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Executive KPI Stats
    const stats = useMemo(() => {
        let totalDefaulters = 0;
        let totalPending = 0;
        let totalAcademic = 0;
        let totalTransport = 0;

        pendingData.forEach((cls) => {
            const list = cls.students || [];
            totalDefaulters += list.length;
            list.forEach((s) => {
                totalPending += Number(s.totalPending) || 0;
                totalAcademic += Number(s.academicPending) || 0;
                totalTransport += Number(s.transportPending) || 0;
            });
        });

        return {
            totalDefaulters,
            totalPending,
            totalAcademic,
            totalTransport,
            classesWithDues: pendingData.length,
            publishedCount: publishedNotices.length
        };
    }, [pendingData, publishedNotices]);

    // Filtered Defaulters by Class
    const filteredPendingClasses = useMemo(() => {
        const q = defaulterSearch.trim().toLowerCase();
        if (!q) return pendingData;

        return pendingData
            .map((cls) => {
                const classMatches = String(cls.className || '').toLowerCase().includes(q);
                const matchingStudents = (cls.students || []).filter(
                    (s) => classMatches || String(s.name || '').toLowerCase().includes(q)
                );
                return { ...cls, students: matchingStudents };
            })
            .filter((cls) => cls.students.length > 0);
    }, [pendingData, defaulterSearch]);

    // Filtered Notice History
    const filteredNotices = useMemo(() => {
        if (historyFilter === 'ALL') return publishedNotices;
        return publishedNotices.filter((n) => n.noticeType === historyFilter);
    }, [publishedNotices, historyFilter]);

    const handleTemplateSelect = (tpl) => {
        setEditingNoticeId(null);
        setActiveTemplateId(tpl.id);
        setNoticeType(tpl.backendType);
        setGeneratedContent(tpl.body);
    };

    const handlePublishBroadcast = async (e) => {
        e.preventDefault();
        if (!noticeType) return triggerToast('Please select a notice type first!', 'error');
        if (!generatedContent.trim()) return triggerToast('Notice message cannot be empty!', 'error');

        setSubmitting(true);
        try {
            if (editingNoticeId) {
                await API.put(`/fee-notices/update/${editingNoticeId}`, {
                    type: noticeType,
                    message: generatedContent.trim()
                });
                triggerToast('Notice updated successfully! ✅');
            } else {
                await API.post('/fee-notices/publish', {
                    type: noticeType,
                    message: generatedContent.trim()
                });
                triggerToast('Fee notice broadcasted successfully! 📢');
            }

            setGeneratedContent('');
            setActiveTemplateId('');
            setEditingNoticeId(null);
            setRightTab('history');
            await loadNoticeTerminal(true);
        } catch (err) {
            console.error('Broadcast transmission failure:', err);
            triggerToast(err?.response?.data?.message || 'Failed to publish notice ❌', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleEditTrigger = (notice) => {
        setEditingNoticeId(notice._id);
        setNoticeType(notice.noticeType || 'fee_alert');
        setActiveTemplateId('');
        setGeneratedContent(notice.content || '');

        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleCancelEdit = () => {
        setEditingNoticeId(null);
        setActiveTemplateId('');
        setGeneratedContent('');
    };

    const confirmDeleteNotice = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            await API.delete(`/fee-notices/delete/${deleteTarget._id}`);
            triggerToast('Notice deleted from history! 🗑️');
            if (editingNoticeId === deleteTarget._id) {
                handleCancelEdit();
            }
            setDeleteTarget(null);
            await loadNoticeTerminal(true);
        } catch (err) {
            console.error('Failed to delete notice:', err);
            triggerToast('Failed to delete notice ❌', 'error');
        } finally {
            setDeleting(false);
        }
    };

    const toggleClassExpand = (className) => {
        setExpandedClasses((prev) => ({ ...prev, [className]: !prev[className] }));
    };

    const allExpanded =
        filteredPendingClasses.length > 0 &&
        filteredPendingClasses.every((c) => expandedClasses[c.className]);

    const toggleExpandAll = () => {
        if (allExpanded) {
            setExpandedClasses({});
        } else {
            const next = {};
            filteredPendingClasses.forEach((c) => {
                next[c.className] = true;
            });
            setExpandedClasses(next);
        }
    };

    return (
        <div
            ref={scrollContainerRef}
            className={`min-h-screen bg-[#F1F5F9] text-slate-800 pb-28 font-sans italic overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}
        >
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

            {/* ================= FULL-WIDTH CURVED BLUE HEADER ================= */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50" />

                <div className="w-full flex flex-wrap justify-between items-center gap-4 relative z-20">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="text-center flex-1 min-w-[220px]">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Fees Notice Hub
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1.5 not-italic flex flex-wrap items-center justify-center gap-2">
                            <span className="inline-flex items-center gap-1">
                                <ShieldCheck size={13} /> {isAdmin ? 'Admin Broadcast Desk' : 'Finance Broadcast Desk'}
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                                <Calendar size={12} /> {todayDate}
                            </span>
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => loadNoticeTerminal()}
                        disabled={loading}
                        title="Sync Defaulters & Notices"
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <RefreshCw size={22} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* ================= MAIN FULL-WIDTH CONTENT ================= */}
            <div className="w-full px-4 md:px-10 -mt-12 relative z-20 space-y-6 not-italic">

                {/* 4-CARD EXECUTIVE KPI STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Fee Defaulters</p>
                            <p className="text-3xl font-black text-rose-600 mt-1">{stats.totalDefaulters}</p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                Across {stats.classesWithDues} class{stats.classesWithDues === 1 ? '' : 'es'}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-rose-50 text-rose-500">
                            <Users size={22} />
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Pending Dues</p>
                            <p className="text-3xl font-black text-slate-800 mt-1">{formatMoney(stats.totalPending)}</p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                Acd: {formatMoney(stats.totalAcademic)} • Bus: {formatMoney(stats.totalTransport)}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-amber-50 text-amber-600">
                            <IndianRupee size={22} />
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Active Classes Due</p>
                            <p className="text-3xl font-black text-[#1E6FD9] mt-1">{stats.classesWithDues}</p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">Classes with pending balance</p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5]">
                            <Layers size={22} />
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Published Notices</p>
                            <p className="text-3xl font-black text-emerald-600 mt-1">{stats.publishedCount}</p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">Broadcast logs in archive</p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-600">
                            <Megaphone size={22} />
                        </div>
                    </div>
                </div>

                {/* MAIN 12-COLUMN DESKTOP WORKSPACE */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT COLUMN (5 COLS, STICKY): NOTICE COMPOSER STUDIO */}
                    <form
                        onSubmit={handlePublishBroadcast}
                        className="lg:col-span-5 lg:sticky lg:top-6 bg-white rounded-[2.25rem] border border-slate-200/80 shadow-sm overflow-hidden"
                    >
                        {/* Composer Header */}
                        <div className={`px-6 py-5 border-b flex items-center justify-between gap-3 ${editingNoticeId ? 'bg-amber-50 border-amber-200' : 'bg-slate-50/80 border-slate-100'}`}>
                            <div className="flex items-center gap-3">
                                <div className={`p-2.5 rounded-2xl ${editingNoticeId ? 'bg-amber-500 text-white' : 'bg-[#42A5F5] text-white'}`}>
                                    {editingNoticeId ? <Edit3 size={18} /> : <BellRing size={18} />}
                                </div>
                                <div>
                                    <h2 className="text-base font-black text-slate-800 uppercase tracking-wide italic">
                                        {editingNoticeId ? 'Edit Published Notice' : 'Compose Fee Notice'}
                                    </h2>
                                    <p className="text-[11px] font-semibold text-slate-500">
                                        {editingNoticeId ? 'Update text and re-sync immediately' : 'Pick a quick template or write a custom broadcast'}
                                    </p>
                                </div>
                            </div>

                            {editingNoticeId && (
                                <button
                                    type="button"
                                    onClick={handleCancelEdit}
                                    className="px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-rose-500 text-[10px] font-black uppercase flex items-center gap-1"
                                >
                                    <X size={13} /> Cancel
                                </button>
                            )}
                        </div>

                        <div className="p-6 space-y-5">
                            {/* Notice Category Toggle (Backend: fee_alert | others) */}
                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-2 block">
                                    1. Broadcast Channel Type
                                </label>
                                <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => setNoticeType('fee_alert')}
                                        className={`py-3 px-3 rounded-2xl border text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                            noticeType === 'fee_alert'
                                                ? 'bg-rose-500 text-white border-rose-500 shadow-md shadow-rose-500/20'
                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-white'
                                        }`}
                                    >
                                        <Megaphone size={15} /> Fee Alert
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setNoticeType('others')}
                                        className={`py-3 px-3 rounded-2xl border text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                            noticeType === 'others'
                                                ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-md shadow-blue-500/20'
                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-white'
                                        }`}
                                    >
                                        <FileText size={15} /> Custom Notice
                                    </button>
                                </div>
                            </div>

                            {/* 1-Tap Quick Templates */}
                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-2 flex items-center gap-1">
                                    <Sparkles size={12} className="text-[#42A5F5]" /> 2. One-Tap Message Templates
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                    {QUICK_TEMPLATES.map((tpl) => {
                                        const active = activeTemplateId === tpl.id;
                                        return (
                                            <button
                                                key={tpl.id}
                                                type="button"
                                                onClick={() => handleTemplateSelect(tpl)}
                                                className={`p-3 rounded-2xl border text-left transition-all active:scale-[0.98] ${
                                                    active
                                                        ? 'bg-blue-50 border-[#42A5F5] text-[#1E6FD9]'
                                                        : 'bg-slate-50 border-slate-200/80 text-slate-700 hover:bg-white hover:border-blue-200'
                                                }`}
                                            >
                                                <p className="text-xs font-black">{tpl.label}</p>
                                                <p className="text-[10px] font-bold text-slate-400 uppercase mt-0.5">{tpl.badge}</p>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Message Editor */}
                            <div>
                                <div className="flex items-center justify-between mb-1.5 px-1">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        3. Notice Content
                                    </label>
                                    <span className="text-[10px] font-bold text-slate-400">
                                        {generatedContent.length} chars
                                    </span>
                                </div>
                                <textarea
                                    value={generatedContent}
                                    onChange={(e) => setGeneratedContent(e.target.value)}
                                    placeholder="Write your fee reminder or custom announcement here..."
                                    rows={8}
                                    className="w-full p-4 rounded-2xl bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10 text-sm font-semibold text-slate-800 leading-relaxed outline-none resize-none transition-all"
                                />
                            </div>

                            {/* Send / Update Button */}
                            <button
                                type="submit"
                                disabled={submitting || !generatedContent.trim()}
                                className={`w-full py-4 rounded-2xl text-white font-black text-xs uppercase tracking-widest shadow-lg flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 ${
                                    editingNoticeId
                                        ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-amber-500/25'
                                        : 'bg-gradient-to-r from-[#42A5F5] to-blue-600 shadow-blue-500/25'
                                }`}
                            >
                                {submitting ? (
                                    <>
                                        <Loader2 size={16} className="animate-spin" />
                                        {editingNoticeId ? 'Updating Notice...' : 'Broadcasting Notice...'}
                                    </>
                                ) : (
                                    <>
                                        <Send size={15} />
                                        {editingNoticeId ? 'Update Notice Log' : 'Broadcast Fee Notice'}
                                    </>
                                )}
                            </button>
                        </div>
                    </form>

                    {/* RIGHT COLUMN (7 COLS): TABBED DEFAULTERS DIRECTORY + PUBLISHED HISTORY */}
                    <div className="lg:col-span-7 space-y-5">

                        {/* SWITCHER BAR */}
                        <div className="bg-white p-2 rounded-[1.75rem] border border-slate-200/80 shadow-sm grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setRightTab('defaulters')}
                                className={`py-3.5 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    rightTab === 'defaulters'
                                        ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/20'
                                        : 'text-slate-500 hover:bg-slate-50'
                                }`}
                            >
                                <Layers size={15} />
                                Pending By Class ({stats.totalDefaulters})
                            </button>
                            <button
                                type="button"
                                onClick={() => setRightTab('history')}
                                className={`py-3.5 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    rightTab === 'history'
                                        ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/20'
                                        : 'text-slate-500 hover:bg-slate-50'
                                }`}
                            >
                                <Megaphone size={15} />
                                Notice History ({publishedNotices.length})
                            </button>
                        </div>

                        {/* ================= TAB A: PENDING FEES BY CLASS ================= */}
                        {rightTab === 'defaulters' && (
                            <div className="space-y-4">
                                {/* Search + Expand/Collapse Toolbar */}
                                <div className="bg-white p-4 rounded-[2rem] border border-slate-200/80 shadow-sm flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                                    <div className="relative flex-1">
                                        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            value={defaulterSearch}
                                            onChange={(e) => setDefaulterSearch(e.target.value)}
                                            placeholder="Search defaulter student name or class..."
                                            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                        />
                                    </div>
                                    {filteredPendingClasses.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={toggleExpandAll}
                                            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#1E6FD9] text-[11px] font-black uppercase tracking-wider transition-all shrink-0"
                                        >
                                            {allExpanded ? 'Collapse All' : 'Expand All'}
                                        </button>
                                    )}
                                </div>

                                {loading ? (
                                    <div className="bg-white rounded-[2.25rem] py-20 border border-slate-200/80 flex flex-col items-center gap-3">
                                        <Loader2 size={32} className="text-[#42A5F5] animate-spin" />
                                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                                            Synchronizing Class Defaulters...
                                        </p>
                                    </div>
                                ) : filteredPendingClasses.length === 0 ? (
                                    <div className="bg-white rounded-[2.25rem] p-14 border border-dashed border-slate-300 text-center space-y-2">
                                        <CheckCircle2 size={44} className="mx-auto text-emerald-400" />
                                        <h3 className="text-base font-black text-slate-700">
                                            {defaulterSearch ? 'No Matching Defaulters Found' : 'All Class Accounts Are Up To Date'}
                                        </h3>
                                        <p className="text-xs font-semibold text-slate-400">
                                            {defaulterSearch ? 'Try a different student name or class.' : 'Zero pending dues across the school right now.'}
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-3.5">
                                        {filteredPendingClasses.map((cls) => {
                                            const isOpen = Boolean(expandedClasses[cls.className]) || Boolean(defaulterSearch.trim());
                                            const classTotal = (cls.students || []).reduce(
                                                (sum, s) => sum + (Number(s.totalPending) || 0),
                                                0
                                            );

                                            return (
                                                <div
                                                    key={cls.className}
                                                    className="bg-white rounded-[2rem] border border-slate-200/80 shadow-sm overflow-hidden hover:border-blue-200 transition-all"
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleClassExpand(cls.className)}
                                                        className="w-full p-5 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 transition-colors"
                                                    >
                                                        <div className="flex items-center gap-3.5">
                                                            <div className="p-3 rounded-2xl bg-blue-50 text-[#42A5F5]">
                                                                <Layers size={20} />
                                                            </div>
                                                            <div>
                                                                <h3 className="text-base font-black text-slate-800 capitalize">
                                                                    Class {cls.className}
                                                                </h3>
                                                                <p className="text-[11px] font-bold text-rose-500 uppercase tracking-wider">
                                                                    {cls.students.length} Defaulter{cls.students.length === 1 ? '' : 's'}
                                                                </p>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-3">
                                                            <span className="px-3.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-black">
                                                                {formatMoney(classTotal)}
                                                            </span>
                                                            <ChevronDown
                                                                size={18}
                                                                className={`text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-[#42A5F5]' : ''}`}
                                                            />
                                                        </div>
                                                    </button>

                                                    <AnimatePresence>
                                                        {isOpen && (
                                                            <motion.div
                                                                initial={{ height: 0, opacity: 0 }}
                                                                animate={{ height: 'auto', opacity: 1 }}
                                                                exit={{ height: 0, opacity: 0 }}
                                                                className="overflow-hidden border-t border-slate-100 bg-slate-50/50"
                                                            >
                                                                <div className="p-4 space-y-2.5">
                                                                    {cls.students.map((std, idx) => {
                                                                        const stuId = std._id || std.studentId;
                                                                        return (
                                                                            <div
                                                                                key={stuId || idx}
                                                                                className="p-3.5 rounded-2xl bg-white border border-slate-200/70 flex flex-wrap items-center justify-between gap-3"
                                                                            >
                                                                                <div className="flex items-center gap-3 min-w-0">
                                                                                    <div className="p-2.5 rounded-xl bg-slate-100 text-slate-500 shrink-0">
                                                                                        <User size={15} />
                                                                                    </div>
                                                                                    <div className="min-w-0">
                                                                                        <p className="text-sm font-black text-slate-800 capitalize truncate">
                                                                                            {std.name}
                                                                                        </p>
                                                                                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase mt-0.5">
                                                                                            {Number(std.academicPending) > 0 && (
                                                                                                <span className="text-[#1E6FD9]">
                                                                                                    Acd: {formatMoney(std.academicPending)}
                                                                                                </span>
                                                                                            )}
                                                                                            {Number(std.academicPending) > 0 && Number(std.transportPending) > 0 && (
                                                                                                <span className="text-slate-300">•</span>
                                                                                            )}
                                                                                            {Number(std.transportPending) > 0 && (
                                                                                                <span className="text-amber-600">
                                                                                                    Bus: {formatMoney(std.transportPending)}
                                                                                                </span>
                                                                                            )}
                                                                                        </div>
                                                                                    </div>
                                                                                </div>

                                                                                <div className="flex items-center gap-2.5 ml-auto">
                                                                                    <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs font-black">
                                                                                        {formatMoney(std.totalPending)}
                                                                                    </span>
                                                                                    {stuId && (
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => navigate(`/finance/student-ledger/${stuId}`)}
                                                                                            title="Open Student Ledger"
                                                                                            className="p-2 rounded-xl bg-blue-50 hover:bg-[#42A5F5] text-[#1E6FD9] hover:text-white transition-all"
                                                                                        >
                                                                                            <ExternalLink size={14} />
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </motion.div>
                                                        )}
                                                    </AnimatePresence>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* ================= TAB B: PUBLISHED NOTICE HISTORY ================= */}
                        {rightTab === 'history' && (
                            <div className="space-y-4">
                                {/* Filter Pills */}
                                <div className="bg-white p-3.5 rounded-[1.75rem] border border-slate-200/80 shadow-sm flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-black uppercase tracking-wider text-slate-500 ml-2">
                                        Filter Broadcasts
                                    </span>
                                    <div className="flex gap-1.5">
                                        {[
                                            { id: 'ALL', label: `All (${publishedNotices.length})` },
                                            { id: 'fee_alert', label: 'Fee Alerts' },
                                            { id: 'others', label: 'Custom' }
                                        ].map((f) => (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setHistoryFilter(f.id)}
                                                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                                                    historyFilter === f.id
                                                        ? 'bg-[#42A5F5] text-white'
                                                        : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                                                }`}
                                            >
                                                {f.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {filteredNotices.length === 0 ? (
                                    <div className="bg-white rounded-[2.25rem] p-14 border border-dashed border-slate-300 text-center space-y-2">
                                        <Megaphone size={42} className="mx-auto text-slate-300" />
                                        <h3 className="text-base font-black text-slate-600">No Notices Published Yet</h3>
                                        <p className="text-xs font-semibold text-slate-400">
                                            Use the composer on the left to send your first fee reminder or notice.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-3.5">
                                        {filteredNotices.map((notice) => {
                                            const isAlert = notice.noticeType === 'fee_alert';
                                            const pubDate = new Date(notice.createdAt || notice.date);
                                            const isBeingEdited = editingNoticeId === notice._id;

                                            return (
                                                <motion.div
                                                    key={notice._id}
                                                    initial={{ opacity: 0, y: 8 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    className={`bg-white p-5 sm:p-6 rounded-[2rem] border shadow-sm space-y-3.5 transition-all ${
                                                        isBeingEdited ? 'border-amber-400 ring-2 ring-amber-200' : 'border-slate-200/80'
                                                    }`}
                                                >
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="flex items-start gap-3.5 min-w-0">
                                                            <div className={`p-3 rounded-2xl shrink-0 border ${
                                                                isAlert
                                                                    ? 'bg-rose-50 border-rose-100 text-rose-500'
                                                                    : 'bg-blue-50 border-blue-100 text-[#42A5F5]'
                                                            }`}>
                                                                <Megaphone size={20} />
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <h4 className="text-sm font-black text-slate-800 uppercase">
                                                                        {notice.title || (isAlert ? 'Fee Reminder Alert' : 'School Notice')}
                                                                    </h4>
                                                                    <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase ${
                                                                        isAlert ? 'bg-rose-100 text-rose-600' : 'bg-blue-100 text-[#1E6FD9]'
                                                                    }`}>
                                                                        {isAlert ? 'Fee Alert' : 'Custom'}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-2 mt-1 text-[11px] font-bold text-slate-400">
                                                                    <span className="inline-flex items-center gap-1">
                                                                        <Clock size={11} className="text-[#42A5F5]" />
                                                                        {pubDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                    </span>
                                                                    <span>•</span>
                                                                    <span>
                                                                        {pubDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleEditTrigger(notice)}
                                                                title="Edit Notice"
                                                                className="p-2.5 rounded-xl bg-blue-50 text-[#42A5F5] hover:bg-[#42A5F5] hover:text-white transition-all active:scale-90"
                                                            >
                                                                <Edit3 size={15} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeleteTarget(notice)}
                                                                title="Delete Notice"
                                                                className="p-2.5 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white transition-all active:scale-90"
                                                            >
                                                                <Trash2 size={15} />
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-700 whitespace-pre-line leading-relaxed">
                                                        {notice.content}
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* ================= DELETE CONFIRMATION MODAL ================= */}
            <AnimatePresence>
                {deleteTarget && (
                    <div className="fixed inset-0 z-[260] flex items-center justify-center p-4 not-italic">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => !deleting && setDeleteTarget(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 16, opacity: 0 }}
                            className="relative z-10 w-full max-w-sm bg-white rounded-[2.5rem] p-8 shadow-2xl border border-rose-100 text-center"
                        >
                            <div className="w-18 h-18 w-16 h-16 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-5">
                                <Trash2 size={28} />
                            </div>
                            <h3 className="text-xl font-black text-slate-800 uppercase">Delete Notice?</h3>
                            <p className="text-xs font-semibold text-slate-500 mt-2.5 leading-relaxed">
                                Permanently remove <span className="font-black text-slate-800">{deleteTarget.title || 'this notice'}</span> from the broadcast archive? This cannot be undone.
                            </p>
                            <div className="flex gap-3 mt-7">
                                <button
                                    type="button"
                                    disabled={deleting}
                                    onClick={() => setDeleteTarget(null)}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-black uppercase text-xs tracking-wider"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={deleting}
                                    onClick={confirmDeleteNotice}
                                    className="flex-1 py-3.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-rose-500/30 flex items-center justify-center gap-1.5"
                                >
                                    {deleting ? <Loader2 size={15} className="animate-spin" /> : 'Yes, Delete'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default FeesNoticeManager;