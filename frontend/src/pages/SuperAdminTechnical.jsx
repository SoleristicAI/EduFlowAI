import React, { useState, useEffect, useMemo } from 'react';
import {
    ShieldAlert, Clock, CheckCircle2, User, School, ExternalLink,
    ArrowLeft, AlertCircle, Search, Trash2, RefreshCw, Smartphone,
    Globe, Send, X, Sparkles, Phone, Wrench
} from 'lucide-react';
import API from '../api';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

const rawApiUrl = import.meta.env.VITE_API_URL || '';
const BASE_URL = rawApiUrl
    ? rawApiUrl.replace('/api', '')
    : (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'http://localhost:5000'
        : 'https://eduflowai-3a47.onrender.com');

const getImageUrl = (path) => {
    if (!path) return null;
    if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('//')) return path;
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${BASE_URL}${cleanPath}`;
};

const PRIORITY_BADGE = {
    Critical: 'bg-rose-500 text-white',
    High: 'bg-amber-500 text-white',
    Medium: 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border border-blue-200 dark:border-blue-500/30',
    Low: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
};

const STATUS_BADGE = {
    Pending: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30',
    Received: 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border-blue-200 dark:border-blue-500/30',
    'In Progress': 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30',
    Resolved: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
};

const SuperAdminTechnical = () => {
    const navigate = useNavigate();
    const [issues, setIssues] = useState([]);
    const [loading, setLoading] = useState(true);
    const [updatingId, setUpdatingId] = useState(null);
    const [toast, setToast] = useState({ show: false, msg: '', type: 'success' });
    const [zoomImg, setZoomImg] = useState(null);

    // Filters & Inline Reply Drafts
    const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | Pending | In Progress | Resolved
    const [priorityFilter, setPriorityFilter] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    const [replyDrafts, setReplyDrafts] = useState({});

    const triggerToast = (msg, type = 'success') => {
        setToast({ show: true, msg, type });
        setTimeout(() => setToast({ show: false, msg: '', type: 'success' }), 3000);
    };

    const loadIssues = async () => {
        try {
            setLoading(true);
            const { data } = await API.get('/technical/all-reports');
            const list = Array.isArray(data) ? data : [];
            setIssues(list);

            // Seed reply inputs from existing adminNote
            const initialNotes = {};
            list.forEach((it) => {
                if (it.adminNote) initialNotes[it._id] = it.adminNote;
            });
            setReplyDrafts(initialNotes);
        } catch (err) {
            console.error(err);
            triggerToast('Failed to fetch technical tickets.', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        window.scrollTo(0, 0);
        loadIssues();
    }, []);

    const updateStatus = async (id, newStatus) => {
        try {
            setUpdatingId(id);
            const noteText = replyDrafts[id] ?? '';
            await API.put(`/technical/update-status/${id}`, {
                status: newStatus,
                adminNote: noteText
            });
            triggerToast(`Ticket updated to ${newStatus}! ✅`, 'success');
            setIssues((prev) =>
                prev.map((item) =>
                    item._id === id
                        ? { ...item, status: newStatus, adminNote: noteText.trim() }
                        : item
                )
            );
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Status update failed.', 'error');
        } finally {
            setUpdatingId(null);
        }
    };

    const handleDeleteTicket = async (id) => {
        if (!window.confirm('Permanently delete this support ticket?')) return;
        try {
            setUpdatingId(id);
            await API.delete(`/technical/delete/${id}`);
            setIssues((prev) => prev.filter((item) => item._id !== id));
            triggerToast('Ticket deleted permanently 🗑️', 'success');
        } catch (err) {
            triggerToast('Failed to delete ticket.', 'error');
        } finally {
            setUpdatingId(null);
        }
    };

    const stats = useMemo(() => {
        let pending = 0;
        let inProgress = 0;
        let resolved = 0;
        issues.forEach((i) => {
            if (i.status === 'Resolved') resolved++;
            else if (i.status === 'In Progress' || i.status === 'Received') inProgress++;
            else pending++;
        });
        return { total: issues.length, pending, inProgress, resolved };
    }, [issues]);

    const filteredIssues = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return issues.filter((issue) => {
            if (statusFilter === 'Pending' && issue.status !== 'Pending') return false;
            if (statusFilter === 'In Progress' && !['In Progress', 'Received'].includes(issue.status)) return false;
            if (statusFilter === 'Resolved' && issue.status !== 'Resolved') return false;
            if (priorityFilter !== 'ALL' && (issue.priority || 'Medium') !== priorityFilter) return false;
            if (!q) return true;
            return (
                (issue.ticketCode || '').toLowerCase().includes(q) ||
                (issue.issueType || '').toLowerCase().includes(q) ||
                (issue.description || '').toLowerCase().includes(q) ||
                (issue.userId?.name || '').toLowerCase().includes(q) ||
                (issue.schoolId?.schoolName || '').toLowerCase().includes(q)
            );
        });
    }, [issues, statusFilter, priorityFilter, searchQuery]);

    return (
        <div className="fixed inset-0 z-30 overflow-y-auto overscroll-none bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100">
            {/* Toast */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -60, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -60, opacity: 0 }}
                        className={`fixed top-6 left-1/2 -translate-x-1/2 z-[1000] px-6 py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-2xl text-white ${
                            toast.type === 'error' ? 'bg-rose-500' : 'bg-indigo-600'
                        }`}
                    >
                        {toast.msg}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ==================== HEADER ==================== */}
            <div className="bg-gradient-to-br from-indigo-600 via-blue-600 to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <div className="max-w-7xl mx-auto relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                <Sparkles size={11} /> SuperAdmin Helpdesk Console
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight flex items-center gap-2.5">
                                Technical Support Tickets
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                Inspect anomalies across all schools, send resolution notes &amp; close tickets
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={loadIssues}
                        disabled={loading}
                        className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 self-start md:self-auto active:scale-95 transition-all"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh Queue
                    </button>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-7xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">

                {/* 1. KPI STRIP */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                        { id: 'ALL', label: 'Total Tickets', value: stats.total, color: 'text-slate-800 dark:text-white', icon: ShieldAlert, iconBg: 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]' },
                        { id: 'Pending', label: 'Pending Action', value: stats.pending, color: 'text-amber-500', icon: Clock, iconBg: 'bg-amber-50 dark:bg-amber-500/15 text-amber-500' },
                        { id: 'In Progress', label: 'In Progress', value: stats.inProgress, color: 'text-indigo-500', icon: Wrench, iconBg: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500' },
                        { id: 'Resolved', label: 'Resolved', value: stats.resolved, color: 'text-emerald-500', icon: CheckCircle2, iconBg: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500' }
                    ].map((kpi) => {
                        const Icon = kpi.icon;
                        return (
                            <button
                                key={kpi.id}
                                type="button"
                                onClick={() => setStatusFilter(kpi.id)}
                                className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border text-left shadow-lg flex items-center justify-between transition-all hover:-translate-y-0.5 ${
                                    statusFilter === kpi.id
                                        ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                                        : 'border-slate-200/80 dark:border-slate-800'
                                }`}
                            >
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{kpi.label}</p>
                                    <p className={`text-2xl font-black mt-1 ${kpi.color}`}>{kpi.value}</p>
                                </div>
                                <div className={`p-3 rounded-2xl ${kpi.iconBg}`}>
                                    <Icon size={20} />
                                </div>
                            </button>
                        );
                    })}
                </div>

                {/* 2. SEARCH + FILTERS BAR */}
                <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="relative flex-1">
                        <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Search by Ticket ID, school, user name, or issue description..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-indigo-500"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <div className="bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl flex gap-1">
                            {['ALL', 'Pending', 'In Progress', 'Resolved'].map((st) => (
                                <button
                                    key={st}
                                    type="button"
                                    onClick={() => setStatusFilter(st)}
                                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all ${
                                        statusFilter === st
                                            ? 'bg-white dark:bg-[#131C31] text-indigo-600 dark:text-indigo-400 shadow-sm'
                                            : 'text-slate-500'
                                    }`}
                                >
                                    {st}
                                </button>
                            ))}
                        </div>

                        <select
                            value={priorityFilter}
                            onChange={(e) => setPriorityFilter(e.target.value)}
                            className="bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-black text-slate-700 dark:text-slate-200 outline-none focus:border-indigo-500"
                        >
                            <option value="ALL">Priority: All</option>
                            <option value="Critical">Critical</option>
                            <option value="High">High</option>
                            <option value="Medium">Medium</option>
                            <option value="Low">Low</option>
                        </select>
                    </div>
                </div>

                {/* 3. TICKET FEED */}
                {loading ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-16 text-center border border-slate-200/80 dark:border-slate-800">
                        <div className="w-10 h-10 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin mx-auto mb-3" />
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">Syncing Global Support Queue...</p>
                    </div>
                ) : filteredIssues.length > 0 ? (
                    <div className="space-y-5">
                        {filteredIssues.map((issue) => {
                            const imgUrl = getImageUrl(issue.screenshot);
                            const prio = issue.priority || 'Medium';
                            const isBusy = updatingId === issue._id;

                            return (
                                <div
                                    key={issue._id}
                                    className="bg-white dark:bg-[#131C31] border border-slate-200/80 dark:border-slate-800 rounded-[2rem] p-6 md:p-7 shadow-sm hover:shadow-md transition-all space-y-5"
                                >
                                    {/* Top Row: Ticket Badges + Status Actions */}
                                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                                        <div className="space-y-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className={`px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${STATUS_BADGE[issue.status] || STATUS_BADGE.Pending}`}>
                                                    {issue.status || 'Pending'}
                                                </span>
                                                <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${PRIORITY_BADGE[prio] || PRIORITY_BADGE.Medium}`}>
                                                    {prio} Priority
                                                </span>
                                                {issue.ticketCode && (
                                                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-black uppercase">
                                                        {issue.ticketCode}
                                                    </span>
                                                )}
                                                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-bold flex items-center gap-1">
                                                    {issue.platform === 'Mobile App' ? <Smartphone size={11} /> : <Globe size={11} />}
                                                    {issue.platform || 'Web'}
                                                </span>
                                                <span className="text-[11px] font-bold text-slate-400">
                                                    {new Date(issue.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            </div>
                                            <h3 className="text-xl font-black text-slate-800 dark:text-white tracking-tight">
                                                {issue.issueType}
                                            </h3>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => updateStatus(issue._id, 'In Progress')}
                                                className="px-4 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 text-indigo-600 dark:text-indigo-400 border border-indigo-200/70 dark:border-indigo-500/30 text-xs font-black uppercase tracking-wider transition-all active:scale-95"
                                            >
                                                In Progress
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => updateStatus(issue._id, 'Resolved')}
                                                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-500/20 flex items-center gap-1.5 transition-all active:scale-95"
                                            >
                                                <CheckCircle2 size={14} /> Mark Resolved
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleDeleteTicket(issue._id)}
                                                className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white transition-all"
                                                title="Delete ticket"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Middle Row: Reporter Details + Description + Screenshot */}
                                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                                        <div className="lg:col-span-7 space-y-4">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-center gap-3">
                                                    <div className="p-2 rounded-xl bg-white dark:bg-slate-800 text-indigo-500 shadow-xs shrink-0">
                                                        <User size={16} />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Reported By</p>
                                                        <p className="text-xs font-black text-slate-800 dark:text-white truncate">
                                                            {issue.userId?.name || 'Unknown'} ({issue.userId?.role || 'user'})
                                                        </p>
                                                        {issue.userId?.phone && (
                                                            <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1 mt-0.5">
                                                                <Phone size={10} /> {issue.userId.phone}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-center gap-3">
                                                    <div className="p-2 rounded-xl bg-white dark:bg-slate-800 text-[#42A5F5] shadow-xs shrink-0">
                                                        <School size={16} />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Institution</p>
                                                        <p className="text-xs font-black text-slate-800 dark:text-white truncate">
                                                            {issue.schoolId?.schoolName || 'Global / Unlinked'}
                                                        </p>
                                                        {issue.userId?.grade && (
                                                            <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                                                                Class {issue.userId.grade}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800">
                                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1.5">
                                                    User Briefing
                                                </p>
                                                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
                                                    "{issue.description || 'No description provided.'}"
                                                </p>
                                            </div>

                                            {/* Resolution Note Input (Visible to user in My History) */}
                                            <div className="flex flex-col sm:flex-row gap-2">
                                                <input
                                                    type="text"
                                                    placeholder="Write an optional reply / resolution note visible to this user..."
                                                    value={replyDrafts[issue._id] ?? ''}
                                                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [issue._id]: e.target.value }))}
                                                    className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-indigo-500"
                                                />
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => updateStatus(issue._id, issue.status || 'In Progress')}
                                                    className="px-4 py-2.5 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-indigo-600 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shrink-0 transition-all"
                                                >
                                                    <Send size={12} /> Save Note
                                                </button>
                                            </div>
                                        </div>

                                        {/* Screenshot Box */}
                                        <div className="lg:col-span-5">
                                            {imgUrl ? (
                                                <div
                                                    onClick={() => setZoomImg(imgUrl)}
                                                    className="relative group cursor-zoom-in rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 h-56 bg-slate-100 dark:bg-[#0B1120]"
                                                >
                                                    <img
                                                        src={imgUrl}
                                                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                                        alt="Issue Evidence"
                                                    />
                                                    <div className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center">
                                                        <div className="bg-white p-3 rounded-full shadow-xl text-indigo-600">
                                                            <ExternalLink size={20} />
                                                        </div>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="h-56 bg-slate-50 dark:bg-[#0B1120] rounded-2xl flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 text-slate-400">
                                                    <AlertCircle size={36} className="mb-2 opacity-30" />
                                                    <p className="text-[11px] font-black uppercase tracking-widest opacity-60">
                                                        No screenshot attached
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-20 text-center">
                        <CheckCircle2 size={54} className="mx-auto text-emerald-400 mb-4 opacity-50" />
                        <h3 className="text-lg font-black text-slate-600 dark:text-slate-300 uppercase">
                            {issues.length === 0 ? 'All Systems Healthy (0 Tickets)' : 'No tickets matched your filter'}
                        </h3>
                        <p className="text-xs font-semibold text-slate-400 mt-1">
                            User-reported technical issues will appear here in real time.
                        </p>
                    </div>
                )}
            </div>

            {/* Screenshot Lightbox */}
            <AnimatePresence>
                {zoomImg && (
                    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 md:p-8">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setZoomImg(null)}
                            className="absolute inset-0 bg-slate-950/90 backdrop-blur-lg"
                        />
                        <motion.div
                            initial={{ scale: 0.92, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.92, opacity: 0 }}
                            className="relative z-10 max-w-5xl max-h-[88vh] flex flex-col items-center"
                        >
                            <button
                                type="button"
                                onClick={() => setZoomImg(null)}
                                className="absolute -top-3 -right-3 bg-white text-slate-800 hover:bg-rose-500 hover:text-white p-2.5 rounded-full shadow-2xl transition-all z-20"
                            >
                                <X size={20} />
                            </button>
                            <img
                                src={zoomImg}
                                className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl border border-white/20 object-contain"
                                alt="Zoomed Evidence"
                            />
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default SuperAdminTechnical;