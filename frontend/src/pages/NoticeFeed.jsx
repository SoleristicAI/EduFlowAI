import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Megaphone, Clock, Trash2, Edit3, ShieldAlert, X,
    AlertTriangle, Search, Plus, Eye, Users, ChevronDown
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Loader from '../components/Loader';
import Toast from '../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';
import { hasPermission } from '../utils/permissions';

const ROLE_LABELS = {
    admin: 'Principal / Admin',
    superadmin: 'Super Admin',
    teacher: 'Teacher',
    coordinator: 'Coordinator',
    finance: 'Finance Office',
    librarian: 'Librarian',
    transport_incharge: 'Transport Incharge',
    driver: 'Bus Driver',
    staff: 'Campus Staff'
};

const CATEGORY_STYLES = {
    Urgent: 'bg-rose-100 text-rose-600 border-rose-200',
    Holiday: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    Exam: 'bg-amber-100 text-amber-700 border-amber-200',
    Event: 'bg-indigo-100 text-indigo-700 border-indigo-200',
    Transport: 'bg-orange-100 text-orange-700 border-orange-200',
    Library: 'bg-purple-100 text-purple-700 border-purple-200',
    General: 'bg-blue-50 text-[#42A5F5] border-blue-100'
};

const EDIT_CATEGORIES = ['General', 'Urgent', 'Holiday', 'Exam', 'Event', 'Transport', 'Library'];

const NoticeFeed = ({ user: propUser }) => {
    const navigate = useNavigate();
    const user = propUser || JSON.parse(localStorage.getItem('user')) || {};
    const userRole = (user?.role || '').toLowerCase();
    const isMasterAdmin = userRole === 'admin' || userRole === 'superadmin';
    const isInAdminLayout = userRole === 'admin';
    const canPublishGlobal = hasPermission(user, 'manageNotices');
    const canPublishLocal = ['teacher', 'coordinator'].includes(userRole);
    const currentUserId = user?._id || user?.id;

    const [notices, setNotices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('ALL');
    const [audienceFilter, setAudienceFilter] = useState('ALL');
    const [expandedRecipientsId, setExpandedRecipientsId] = useState(null);

    // Modals & Toast
    const [editModal, setEditModal] = useState({ isOpen: false, data: null });
    const [deleteModal, setDeleteModal] = useState({ isOpen: false, id: null, title: '' });
    const [isUpdating, setIsUpdating] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3000);
    };

    useEffect(() => {
        const fetchNotices = async () => {
            try {
                setLoading(true);
                const { data } = await API.get('/notices/my-notices');
                setNotices(data.notices || []);
                if (!isMasterAdmin && data.unreadCount > 0) {
                    await API.put('/notices/mark-all-read');
                }
            } catch (err) {
                console.error('Error fetching notices:', err);
            } finally {
                setLoading(false);
            }
        };
        fetchNotices();
    }, [userRole, isMasterAdmin]);

    const getTargetLabel = (n) => {
        if (n.targetSummary) return n.targetSummary;

        if (n.audience === 'all') return 'Everyone (All Campus)';
        if (n.audience === 'teachers') return 'All Staff (Teachers, Librarian & Transport)';
        if (n.audience === 'drivers') return 'All Bus Drivers';

        if (n.audience === 'specific_students') {
            const list = Array.isArray(n.targetUsers) ? n.targetUsers : [];
            if (list.length === 1 && list[0]?.name) return `${list[0].name} (Class ${list[0].grade || 'N/A'})`;
            return list.length > 0 ? `${list.length} Selected Student(s)` : 'Selected Students';
        }

        if (n.audience === 'specific_staff') {
            const list = Array.isArray(n.targetUsers) ? n.targetUsers : [];
            if (list.length === 1 && list[0]?.name) {
                return `${list[0].name} (${ROLE_LABELS[list[0].role] || list[0].role})`;
            }
            return list.length > 0 ? `${list.length} Selected Staff` : 'Selected Staff';
        }

        if (n.audience === 'specific_drivers') {
            const list = Array.isArray(n.targetUsers) ? n.targetUsers : [];
            if (list.length === 1 && list[0]?.name) return `Driver: ${list[0].name}`;
            return list.length > 0 ? `${list.length} Selected Driver(s)` : 'Selected Drivers';
        }

        if (n.audience === 'specific_grade') {
            if (n.targetGrade === 'All' || (Array.isArray(n.targetGrade) && n.targetGrade.includes('All'))) {
                return 'All Classes';
            }
            if (Array.isArray(n.targetGrade)) {
                return n.targetGrade.length > 1
                    ? `Classes: ${n.targetGrade.join(', ')}`
                    : `Class ${n.targetGrade[0]}`;
            }
            return `Class ${n.targetGrade || 'N/A'}`;
        }

        return 'Campus Notice';
    };

    const filteredNotices = useMemo(() => {
        const q = searchQuery.toLowerCase().trim();
        return notices.filter(n => {
            const matchCat = categoryFilter === 'ALL' || (n.category || 'General') === categoryFilter;

            let matchAud = true;
            if (audienceFilter === 'ALL') matchAud = true;
            else if (audienceFilter === 'GLOBAL') matchAud = n.audience === 'all';
            else if (audienceFilter === 'CLASSES') matchAud = n.audience === 'specific_grade';
            else if (audienceFilter === 'STUDENTS') matchAud = n.audience === 'specific_students';
            else if (audienceFilter === 'STAFF') matchAud = ['teachers', 'specific_staff'].includes(n.audience);
            else if (audienceFilter === 'DRIVERS') matchAud = ['drivers', 'specific_drivers'].includes(n.audience);

            if (!q) return matchCat && matchAud;

            const targetText = getTargetLabel(n).toLowerCase();
            const senderText = (n.postedBy?.name || n.authorRole || '').toLowerCase();
            return matchCat && matchAud && (
                n.title?.toLowerCase().includes(q) ||
                n.content?.toLowerCase().includes(q) ||
                targetText.includes(q) ||
                senderText.includes(q)
            );
        });
    }, [notices, searchQuery, categoryFilter, audienceFilter]);

    const confirmDelete = async () => {
        try {
            await API.delete(`/notices/${deleteModal.id}`);
            setNotices(prev => prev.filter(n => n._id !== deleteModal.id));
            setDeleteModal({ isOpen: false, id: null, title: '' });
            triggerToast('Notice deleted permanently 🗑️', 'success');
        } catch (err) {
            triggerToast('Delete failed ❌', 'error');
        }
    };

    const handleUpdate = async (e) => {
        e.preventDefault();
        setIsUpdating(true);
        try {
            const { data } = await API.put(`/notices/${editModal.data._id}`, {
                title: editModal.data.title,
                content: editModal.data.content,
                category: editModal.data.category || 'General'
            });
            setNotices(prev => prev.map(n => n._id === data._id ? data : n));
            setEditModal({ isOpen: false, data: null });
            triggerToast('Notice updated successfully ✅', 'success');
        } catch (err) {
            triggerToast('Update failed ❌', 'error');
        } finally {
            setIsUpdating(false);
        }
    };

    if (loading) return <Loader />;

    return (
        <div className={`min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-28 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30 overscroll-none' : '-mt-px'}`}>
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* ==================== CURVED BLUE HEADER ==================== */}
            <div className={`bg-[#42A5F5] text-white px-6 md:px-10 ${isInAdminLayout ? 'pt-8' : 'pt-12'} pb-24 rounded-b-[3.5rem] shadow-lg relative overflow-hidden`}>
                <div className="absolute inset-0 bg-gradient-to-t from-blue-500/40 to-transparent pointer-events-none" />
                <div className="max-w-5xl mx-auto flex items-center justify-between gap-4 relative z-10">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all"
                        >
                            <ArrowLeft size={22} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-4xl font-black italic tracking-tight">
                                Notice Board
                            </h1>
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-blue-100 mt-0.5 flex items-center gap-1.5">
                                {isMasterAdmin ? <><ShieldAlert size={13} /> Admin Oversight • {notices.length} Total</> : <><Megaphone size={13} /> Official Campus Announcements</>}
                            </p>
                        </div>
                    </div>

                    {(isMasterAdmin || canPublishGlobal) ? (
                        <button
                            onClick={() => navigate('/admin/global-notice')}
                            className="px-4 py-2.5 bg-white text-[#42A5F5] hover:bg-blue-50 rounded-2xl text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 active:scale-95 transition-all"
                        >
                            <Plus size={15} /> Publish
                        </button>
                    ) : canPublishLocal ? (
                        <button
                            onClick={() => navigate('/teacher/notices')}
                            className="px-4 py-2.5 bg-white text-[#42A5F5] hover:bg-blue-50 rounded-2xl text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 active:scale-95 transition-all"
                        >
                            <Plus size={15} /> New Notice
                        </button>
                    ) : (
                        <div className="p-3 bg-white/20 rounded-2xl border border-white/30">
                            <Megaphone size={22} />
                        </div>
                    )}
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-5xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">

                {/* SEARCH & FILTER CARD */}
                <div className="bg-white dark:bg-[#131C31] p-4 md:p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
                    <div className="flex flex-col sm:flex-row gap-3">
                        <div className="relative flex-1">
                            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search notice title, message, recipient, or sender..."
                                className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5]"
                            />
                        </div>

                        {isMasterAdmin && (
                            <select
                                value={audienceFilter}
                                onChange={(e) => setAudienceFilter(e.target.value)}
                                className="px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5]"
                            >
                                <option value="ALL">All Audiences</option>
                                <option value="GLOBAL">All Campus</option>
                                <option value="CLASSES">Classes</option>
                                <option value="STUDENTS">Specific Students</option>
                                <option value="STAFF">Staff & Faculty</option>
                                <option value="DRIVERS">Bus Drivers</option>
                            </select>
                        )}
                    </div>

                    {/* Smart Category Filter Pills (Sirf wahi dikhenge jinme notices hain) */}
                    {(() => {
                        const usedCategories = EDIT_CATEGORIES.filter(cat =>
                            notices.some(n => (n.category || 'General') === cat)
                        );
                        if (usedCategories.length <= 1) return null;
                        return (
                            <div className="flex flex-wrap gap-1.5">
                                {['ALL', ...usedCategories].map(cat => (
                                    <button
                                        key={cat}
                                        type="button"
                                        onClick={() => setCategoryFilter(cat)}
                                        className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                                            categoryFilter === cat
                                                ? 'bg-[#42A5F5] text-white shadow-sm'
                                                : 'bg-slate-50 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400 hover:bg-blue-50 dark:hover:bg-slate-800'
                                        }`}
                                    >
                                        {cat === 'ALL' ? `All (${notices.length})` : cat}
                                    </button>
                                ))}
                            </div>
                        );
                    })()}
                </div>

                {/* NOTICES LIST */}
                {filteredNotices.length > 0 ? (
                    <div className="space-y-4">
                        {filteredNotices.map((n) => {
                            const postedById = n.postedBy?._id || n.postedBy;
                            const isOwner = postedById?.toString() === currentUserId?.toString();
                            const hasControl = isMasterAdmin || isOwner;
                            const targetLabel = getTargetLabel(n);
                            const cat = n.category || 'General';
                            const isUrgent = cat === 'Urgent';
                            const targetUsers = Array.isArray(n.targetUsers) ? n.targetUsers.filter(u => u && u.name) : [];
                            const isExpanded = expandedRecipientsId === n._id;
                            const senderName = n.postedBy?.name || ROLE_LABELS[n.authorRole] || 'Administration';
                            const senderRoleLabel = ROLE_LABELS[(n.authorRole || '').toLowerCase()] || n.authorRole || 'Admin';

                            return (
                                <motion.div
                                    key={n._id}
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className={`bg-white dark:bg-[#131C31] rounded-[2rem] shadow-sm border p-6 transition-all ${
                                        isUrgent
                                            ? 'border-rose-200 dark:border-rose-500/40'
                                            : 'border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5]/50'
                                    }`}
                                >
                                    {/* Top Badges & Date */}
                                    <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider ${CATEGORY_STYLES[cat] || CATEGORY_STYLES.General}`}>
                                                {cat}
                                            </span>
                                            <span className="px-2.5 py-1 rounded-lg bg-[#42A5F5] text-white text-[10px] font-black uppercase tracking-wider">
                                                {senderRoleLabel}
                                            </span>
                                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider">
                                                To: {targetLabel}
                                            </span>
                                        </div>

                                        <div className="flex items-center gap-1.5 text-slate-400 text-xs font-bold shrink-0">
                                            <Clock size={13} />
                                            <span>
                                                {new Date(n.createdAt).toLocaleDateString('en-IN', {
                                                    day: '2-digit',
                                                    month: 'short',
                                                    year: 'numeric'
                                                })}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Title & Body */}
                                    <h3 className="font-black text-slate-800 dark:text-white text-lg md:text-xl leading-snug mb-2">
                                        {n.title}
                                    </h3>
                                    <p className="text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed whitespace-pre-wrap">
                                        {n.content}
                                    </p>

                                    {/* Expandable Specific Recipients List (For Admin / Sender) */}
                                    {hasControl && targetUsers.length > 0 && (
                                        <div className="mt-4">
                                            <button
                                                type="button"
                                                onClick={() => setExpandedRecipientsId(isExpanded ? null : n._id)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase tracking-wider"
                                            >
                                                <Users size={12} />
                                                <span>View {targetUsers.length} Recipient{targetUsers.length > 1 ? 's' : ''}</span>
                                                <ChevronDown size={12} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                            </button>

                                            <AnimatePresence>
                                                {isExpanded && (
                                                    <motion.div
                                                        initial={{ height: 0, opacity: 0 }}
                                                        animate={{ height: 'auto', opacity: 1 }}
                                                        exit={{ height: 0, opacity: 0 }}
                                                        className="overflow-hidden"
                                                    >
                                                        <div className="mt-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex flex-wrap gap-2">
                                                            {targetUsers.map(u => (
                                                                <span
                                                                    key={u._id}
                                                                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 capitalize"
                                                                >
                                                                    {u.name}
                                                                    <span className="text-[10px] text-slate-400 ml-1">
                                                                        ({u.role === 'student' ? `Class ${u.grade || 'N/A'}` : (ROLE_LABELS[u.role] || u.role)})
                                                                    </span>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    )}

                                    {/* Footer Row */}
                                    <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-between items-center gap-3">
                                        <div className="flex items-center gap-3 text-xs font-bold text-slate-400">
                                            <span className="capitalize">By: {senderName}</span>
                                            {hasControl && (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-black text-slate-500 dark:text-slate-400">
                                                    <Eye size={11} /> Seen by {n.viewedBy?.length || 0}
                                                </span>
                                            )}
                                        </div>

                                        {hasControl && (
                                            <div className="flex gap-2">
                                                <button
                                                    onClick={() => setEditModal({ isOpen: true, data: { ...n } })}
                                                    className="px-3 py-2 bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] hover:bg-[#42A5F5] hover:text-white rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                                >
                                                    <Edit3 size={14} /> Edit
                                                </button>
                                                <button
                                                    onClick={() => setDeleteModal({ isOpen: true, id: n._id, title: n.title })}
                                                    className="px-3 py-2 bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                                >
                                                    <Trash2 size={14} /> Delete
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="text-center py-20 bg-white dark:bg-[#131C31] rounded-[2.5rem] border border-dashed border-slate-300 dark:border-slate-700">
                        <Megaphone className="mx-auto text-slate-300 dark:text-slate-600 mb-3" size={48} />
                        <p className="text-base font-black text-slate-600 dark:text-slate-300">No Notices Found</p>
                        <p className="text-xs font-semibold text-slate-400 mt-1">
                            {searchQuery || categoryFilter !== 'ALL' || audienceFilter !== 'ALL'
                                ? 'Try clearing your search or filters.'
                                : 'Official announcements will appear here as soon as they are published.'}
                        </p>
                    </div>
                )}
            </div>

            {/* ==================== EDIT MODAL (CENTERED & BLURRED) ==================== */}
            <AnimatePresence>
                {editModal.isOpen && editModal.data && (
                    <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setEditModal({ isOpen: false, data: null })}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, opacity: 0, y: 18 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.92, opacity: 0, y: 18 }}
                            className="relative z-10 w-full max-w-lg bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 p-7 rounded-[2.5rem] shadow-2xl"
                        >
                            <div className="flex items-center justify-between mb-5">
                                <div className="flex items-center gap-3">
                                    <div className="bg-blue-50 dark:bg-blue-500/15 p-2.5 rounded-2xl text-[#42A5F5]">
                                        <Edit3 size={20} />
                                    </div>
                                    <h3 className="text-lg font-black text-slate-800 dark:text-white">Edit Notice</h3>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setEditModal({ isOpen: false, data: null })}
                                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-500"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <form onSubmit={handleUpdate} className="space-y-4">
                                <div>
                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                        Category
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {EDIT_CATEGORIES.map(c => (
                                            <button
                                                key={c}
                                                type="button"
                                                onClick={() => setEditModal(prev => ({ ...prev, data: { ...prev.data, category: c } }))}
                                                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase border ${
                                                    (editModal.data.category || 'General') === c
                                                        ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                        : 'bg-slate-50 dark:bg-[#0B1120] text-slate-500 border-slate-200 dark:border-slate-700'
                                                }`}
                                            >
                                                {c}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                        Notice Title
                                    </label>
                                    <input
                                        className="w-full bg-slate-50 dark:bg-[#0B1120] p-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-black text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                        value={editModal.data.title}
                                        onChange={(e) => setEditModal(prev => ({ ...prev, data: { ...prev.data, title: e.target.value } }))}
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                        Message Content
                                    </label>
                                    <textarea
                                        rows="5"
                                        className="w-full bg-slate-50 dark:bg-[#0B1120] p-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5] resize-none"
                                        value={editModal.data.content}
                                        onChange={(e) => setEditModal(prev => ({ ...prev, data: { ...prev.data, content: e.target.value } }))}
                                        required
                                    />
                                </div>

                                <div className="flex gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setEditModal({ isOpen: false, data: null })}
                                        className="flex-1 py-3.5 bg-slate-100 dark:bg-slate-800 rounded-2xl font-black text-xs uppercase tracking-wider text-slate-500 dark:text-slate-300"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        disabled={isUpdating}
                                        className="flex-[1.5] py-3.5 bg-[#42A5F5] hover:bg-blue-600 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-500/25"
                                    >
                                        {isUpdating ? 'Updating...' : 'Save Changes'}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== DELETE CONFIRM MODAL ==================== */}
            <AnimatePresence>
                {deleteModal.isOpen && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setDeleteModal({ isOpen: false, id: null, title: '' })}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, opacity: 0, y: 18 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.92, opacity: 0, y: 18 }}
                            className="relative z-10 w-full max-w-sm bg-white dark:bg-[#131C31] border border-rose-200 dark:border-rose-500/30 p-8 rounded-[2.5rem] text-center shadow-2xl"
                        >
                            <div className="bg-rose-50 dark:bg-rose-500/15 w-18 h-18 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5">
                                <AlertTriangle size={32} className="text-rose-500" />
                            </div>
                            <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase">Delete Notice?</h3>
                            {deleteModal.title && (
                                <p className="text-xs font-black text-rose-500 mt-1.5 truncate">{deleteModal.title}</p>
                            )}
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-2 leading-relaxed">
                                This notice will be permanently removed from everyone's Notice Board.
                            </p>
                            <div className="flex gap-3 mt-7">
                                <button
                                    onClick={() => setDeleteModal({ isOpen: false, id: null, title: '' })}
                                    className="flex-1 py-3.5 bg-slate-100 dark:bg-slate-800 rounded-2xl font-black text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={confirmDelete}
                                    className="flex-1 py-3.5 bg-rose-500 hover:bg-rose-600 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-rose-500/25"
                                >
                                    Yes, Delete
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default NoticeFeed;