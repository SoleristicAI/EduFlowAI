import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import {
    X, Upload, Send, ChevronDown, CheckCircle2, Zap, ShieldAlert,
    Loader2, MessageSquare, Clock as HistoryIcon, RefreshCw,
    AlertTriangle, Sparkles, Image as ImageIcon, Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../api';

const ISSUE_TYPES = [
    'Bug Report', 'App Crash', 'Login Issue', 'Attendance Issue',
    'Results Issue', 'Timetable Issue', 'Notification Issue',
    'App Performance', 'UI / Design Issue', 'Feature Request', 'Other'
];

const PRIORITIES = [
    { id: 'Low', label: 'Low', color: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700', active: 'bg-slate-700 text-white border-slate-700' },
    { id: 'Medium', label: 'Medium', color: 'bg-blue-50/70 dark:bg-blue-500/10 text-[#42A5F5] border-blue-200/70 dark:border-blue-500/25', active: 'bg-[#42A5F5] text-white border-[#42A5F5]' },
    { id: 'High', label: 'High', color: 'bg-amber-50/70 dark:bg-amber-500/10 text-amber-600 border-amber-200/70 dark:border-amber-500/25', active: 'bg-amber-500 text-white border-amber-500' },
    { id: 'Critical', label: 'Critical', color: 'bg-rose-50/70 dark:bg-rose-500/10 text-rose-500 border-rose-200/70 dark:border-rose-500/25', active: 'bg-rose-500 text-white border-rose-500' }
];

const STATUS_STYLE = {
    Pending: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200/80 dark:border-amber-500/30',
    Received: 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border-blue-200/80 dark:border-blue-500/30',
    'In Progress': 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-200/80 dark:border-indigo-500/30',
    Resolved: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-500/30'
};

const TechnicalSupportModal = ({ isOpen, onClose, user }) => {
    const [activeTab, setActiveTab] = useState('new'); // 'new' | 'history'
    const [loading, setLoading] = useState(false);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [history, setHistory] = useState([]);

    const [formData, setFormData] = useState({
        issueType: '',
        priority: 'Medium',
        description: ''
    });
    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);

    const dropdownRef = useRef(null);
    const fileInputRef = useRef(null);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    useEffect(() => {
        if (!isOpen) {
            document.body.style.overflow = 'unset';
            setToast({ show: false, message: '', type: 'success' });
            return;
        }
        document.body.style.overflow = 'hidden';

        const handleEsc = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleEsc);
        return () => {
            document.body.style.overflow = 'unset';
            window.removeEventListener('keydown', handleEsc);
        };
    }, [isOpen, onClose]);

    const fetchHistory = async () => {
        try {
            setHistoryLoading(true);
            const { data } = await API.get('/technical/my-history');
            setHistory(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('History Fetch Error:', err);
        } finally {
            setHistoryLoading(false);
        }
    };

    useEffect(() => {
        if (isOpen && activeTab === 'history') fetchHistory();
    }, [isOpen, activeTab]);

    useEffect(() => {
        const handleOutside = (e) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    // Clean up blob preview URL on unmount / change
    useEffect(() => {
        return () => {
            if (preview) URL.revokeObjectURL(preview);
        };
    }, [preview]);

    const showBannerToast = (message, type = 'success', autoSwitchHistory = false) => {
        setToast({ show: true, message, type });
        setTimeout(() => {
            setToast({ show: false, message: '', type: 'success' });
            if (autoSwitchHistory) {
                setActiveTab('history');
                fetchHistory();
            }
        }, 2200);
    };

    const handleAttachFile = (selected) => {
        if (!selected) return;
        if (!selected.type.startsWith('image/')) {
            return showBannerToast('Only image files (PNG, JPG, WEBP) are supported! ⚠️', 'error');
        }
        if (selected.size > 5 * 1024 * 1024) {
            return showBannerToast('Screenshot size must be under 5MB! ⚠️', 'error');
        }
        if (preview) URL.revokeObjectURL(preview);
        setFile(selected);
        setPreview(URL.createObjectURL(selected));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!formData.issueType) {
            return showBannerToast('Please choose an Issue Category! ⚠️', 'error');
        }
        if (!formData.description.trim()) {
            return showBannerToast('Please describe the issue briefly! ⚠️', 'error');
        }

        setLoading(true);
        const payload = new FormData();
        payload.append('issueType', formData.issueType);
        payload.append('priority', formData.priority);
        payload.append('platform', 'Web');
        payload.append('description', formData.description.trim());
        if (file) payload.append('screenshot', file);

        try {
            const { data } = await API.post('/technical/report', payload);
            setFormData({ issueType: '', priority: 'Medium', description: '' });
            setFile(null);
            setPreview(null);
            showBannerToast(data?.message || 'Support ticket submitted successfully! 🚀', 'success', true);
        } catch (err) {
            showBannerToast(err.response?.data?.message || 'Submission failed. Please try again.', 'error');
        } finally {
            setLoading(false);
        }
    };

    if (!isOpen) return null;

    return ReactDOM.createPortal(
        <div className="fixed inset-0 z-[99999] flex items-end md:items-center justify-center md:p-6 font-sans">
            {/* Backdrop */}
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={onClose}
                className="absolute inset-0 bg-slate-950/65 backdrop-blur-md"
            />

            {/* Adaptive Container: Full-width Bottom Sheet on Mobile, Spacious 2-Col Dialog on Laptop/Desktop */}
            <motion.div
                initial={{ opacity: 0, y: 50, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 50, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                className="relative z-[100000] w-full md:max-w-2xl max-h-[92dvh] md:max-h-[86vh] bg-white dark:bg-[#131C31] border-t md:border border-slate-200 dark:border-slate-700/80 rounded-t-[2rem] md:rounded-[2rem] shadow-2xl flex flex-col overflow-hidden"
            >
                {/* Toast Overlay */}
                <AnimatePresence>
                    {toast.show && (
                        <motion.div
                            initial={{ y: -70, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: -70, opacity: 0 }}
                            className={`absolute top-0 left-0 right-0 z-[100001] px-5 py-4 text-center font-black text-xs sm:text-sm shadow-lg flex items-center justify-center gap-2.5 ${
                                toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                            }`}
                        >
                            {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                            <span>{toast.message}</span>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Mobile Drag Handle Indicator */}
                <div className="md:hidden flex justify-center pt-2.5 pb-1 bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9]">
                    <div className="w-10 h-1 rounded-full bg-white/40" />
                </div>

                {/* ==================== HEADER ==================== */}
                <div className="bg-gradient-to-r from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-7 py-4 md:py-5 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className="p-2.5 rounded-2xl bg-white/20 border border-white/25 shrink-0">
                            <ShieldAlert size={22} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-lg md:text-xl font-black tracking-tight leading-tight">
                                Technical Support Desk
                            </h2>
                            <p className="text-[11px] md:text-xs font-semibold text-blue-100 truncate">
                                Report bugs, request help &amp; track live resolution status
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white transition-all active:scale-90 shrink-0"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* ==================== TABS STRIP ==================== */}
                <div className="px-5 md:px-7 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-[#0B1120]/60">
                    <div className="flex p-1 gap-1 bg-slate-200/70 dark:bg-[#0B1120] rounded-xl flex-1 sm:flex-none sm:w-80 border border-slate-200/60 dark:border-slate-800">
                        <button
                            type="button"
                            onClick={() => setActiveTab('new')}
                            className={`flex-1 py-2 px-3 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                                activeTab === 'new'
                                    ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                            }`}
                        >
                            <MessageSquare size={14} /> New Ticket
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('history')}
                            className={`flex-1 py-2 px-3 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                                activeTab === 'history'
                                    ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                            }`}
                        >
                            <HistoryIcon size={14} /> My Tickets
                            {history.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/20 text-[#42A5F5] text-[10px]">
                                    {history.length}
                                </span>
                            )}
                        </button>
                    </div>

                    {activeTab === 'history' && (
                        <button
                            type="button"
                            onClick={fetchHistory}
                            disabled={historyLoading}
                            className="p-2 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#42A5F5] transition-all"
                            title="Refresh tickets"
                        >
                            <RefreshCw size={15} className={historyLoading ? 'animate-spin' : ''} />
                        </button>
                    )}
                </div>

                {/* ==================== SCROLLABLE BODY ==================== */}
                <div className="p-5 md:p-7 overflow-y-auto flex-1 custom-scrollbar">
                    <AnimatePresence mode="wait">
                        {activeTab === 'new' ? (
                            <motion.form
                                key="new-tab"
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 10 }}
                                onSubmit={handleSubmit}
                                className="space-y-5"
                            >
                                {/* Row 1: Category + Priority (2-column on Laptop, stacked on Mobile) */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {/* Category Dropdown */}
                                    <div className="relative" ref={dropdownRef}>
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                                            Issue Category *
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                            className={`w-full px-4 py-3 rounded-2xl border text-left text-sm font-bold flex items-center justify-between transition-all ${
                                                isDropdownOpen
                                                    ? 'border-[#42A5F5] bg-white dark:bg-[#0F172A] ring-4 ring-blue-500/10'
                                                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]'
                                            }`}
                                        >
                                            <span className={formData.issueType ? 'text-slate-800 dark:text-white font-black' : 'text-slate-400'}>
                                                {formData.issueType || 'Choose issue type...'}
                                            </span>
                                            <ChevronDown
                                                size={17}
                                                className={`text-slate-400 transition-transform ${isDropdownOpen ? 'rotate-180 text-[#42A5F5]' : ''}`}
                                            />
                                        </button>

                                        <AnimatePresence>
                                            {isDropdownOpen && (
                                                <motion.div
                                                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                                                    animate={{ opacity: 1, y: 4, scale: 1 }}
                                                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                                                    className="absolute z-[120] left-0 right-0 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden max-h-52 overflow-y-auto"
                                                >
                                                    {ISSUE_TYPES.map((type) => {
                                                        const selected = formData.issueType === type;
                                                        return (
                                                            <button
                                                                key={type}
                                                                type="button"
                                                                onClick={() => {
                                                                    setFormData({ ...formData, issueType: type });
                                                                    setIsDropdownOpen(false);
                                                                }}
                                                                className={`w-full text-left px-4 py-2.5 text-xs font-black flex items-center justify-between border-b border-slate-100 dark:border-slate-700/60 last:border-0 transition-colors ${
                                                                    selected
                                                                        ? 'bg-blue-50 dark:bg-blue-500/20 text-[#42A5F5]'
                                                                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                                                }`}
                                                            >
                                                                <span>{type}</span>
                                                                {selected && <Check size={14} />}
                                                            </button>
                                                        );
                                                    })}
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>

                                    {/* Priority Selector */}
                                    <div>
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                                            Urgency Level
                                        </label>
                                        <div className="grid grid-cols-4 gap-1.5">
                                            {PRIORITIES.map((p) => {
                                                const active = formData.priority === p.id;
                                                return (
                                                    <button
                                                        key={p.id}
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, priority: p.id })}
                                                        className={`py-3 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all ${
                                                            active ? p.active : p.color
                                                        }`}
                                                    >
                                                        {p.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>

                                {/* Description */}
                                <div>
                                    <div className="flex items-center justify-between px-1 mb-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                            Detailed Description *
                                        </label>
                                        <span className="text-[10px] font-bold text-slate-400">
                                            {formData.description.length}/500
                                        </span>
                                    </div>
                                    <textarea
                                        value={formData.description}
                                        maxLength={500}
                                        rows={3}
                                        placeholder="Explain what happened and on which screen you faced this issue..."
                                        className="w-full bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 p-4 rounded-2xl text-sm font-semibold outline-none text-slate-800 dark:text-white focus:border-[#42A5F5] focus:bg-white dark:focus:bg-[#0F172A] focus:ring-4 focus:ring-blue-500/10 placeholder:text-slate-400 transition-all resize-none"
                                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    />
                                </div>

                                {/* Drag & Drop Screenshot Uploader */}
                                <div>
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                                        Screenshot Evidence (Optional • Max 5MB)
                                    </label>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        hidden
                                        accept="image/*"
                                        onChange={(e) => {
                                            handleAttachFile(e.target.files?.[0]);
                                            e.target.value = '';
                                        }}
                                    />

                                    {!preview ? (
                                        <div
                                            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                                            onDragLeave={() => setIsDragging(false)}
                                            onDrop={(e) => {
                                                e.preventDefault();
                                                setIsDragging(false);
                                                handleAttachFile(e.dataTransfer.files?.[0]);
                                            }}
                                            onClick={() => fileInputRef.current?.click()}
                                            className={`flex flex-col sm:flex-row items-center justify-center gap-3 w-full p-5 md:p-6 border-2 border-dashed rounded-2xl cursor-pointer transition-all ${
                                                isDragging
                                                    ? 'border-[#42A5F5] bg-blue-50/70 dark:bg-blue-500/10'
                                                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-[#0B1120] hover:border-[#42A5F5]'
                                            }`}
                                        >
                                            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                                <Upload size={20} />
                                            </div>
                                            <div className="text-center sm:text-left">
                                                <p className="text-xs font-black text-slate-700 dark:text-slate-200">
                                                    Click to upload or drag a screenshot here
                                                </p>
                                                <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                                    Helps our tech team pinpoint &amp; resolve your issue faster
                                                </p>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-[#0B1120] p-3 flex items-center gap-4">
                                            <img
                                                src={preview}
                                                className="w-24 h-20 object-cover rounded-xl border border-slate-200 dark:border-slate-700 shrink-0"
                                                alt="Preview"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-xs font-black text-slate-800 dark:text-white truncate flex items-center gap-1.5">
                                                    <ImageIcon size={13} className="text-[#42A5F5] shrink-0" />
                                                    {file?.name || 'Screenshot Attached'}
                                                </p>
                                                <p className="text-[11px] font-semibold text-emerald-500 mt-0.5">
                                                    Ready to attach ({Math.round((file?.size || 0) / 1024)} KB)
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => { setPreview(null); setFile(null); }}
                                                className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white transition-all shrink-0"
                                            >
                                                <X size={15} />
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {/* Submit Button */}
                                <button
                                    type="submit"
                                    disabled={loading || toast.show}
                                    className="w-full py-3.5 md:py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white font-black uppercase tracking-widest text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                                >
                                    {loading ? <Loader2 size={17} className="animate-spin" /> : <Send size={16} />}
                                    <span>{loading ? 'Submitting Ticket...' : 'Submit Support Ticket'}</span>
                                </button>
                            </motion.form>
                        ) : (
                            /* ==================== HISTORY TAB ==================== */
                            <motion.div
                                key="history-tab"
                                initial={{ opacity: 0, x: 10 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -10 }}
                                className="space-y-3.5"
                            >
                                {historyLoading ? (
                                    <div className="py-14 text-center">
                                        <Loader2 size={28} className="animate-spin text-[#42A5F5] mx-auto mb-2" />
                                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">Loading your tickets...</p>
                                    </div>
                                ) : history.length > 0 ? (
                                    history.map((h) => {
                                        const stClass = STATUS_STYLE[h.status] || STATUS_STYLE.Pending;
                                        return (
                                            <div
                                                key={h._id}
                                                className="bg-slate-50/80 dark:bg-[#0B1120] p-4 md:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3"
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        {h.ticketCode && (
                                                            <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase">
                                                                {h.ticketCode}
                                                            </span>
                                                        )}
                                                        <h4 className="text-sm font-black text-slate-800 dark:text-white">
                                                            {h.issueType}
                                                        </h4>
                                                    </div>
                                                    <span className="text-[11px] font-bold text-slate-400">
                                                        {new Date(h.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                    </span>
                                                </div>

                                                <p className="text-xs md:text-sm font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
                                                    "{h.description || 'No description provided.'}"
                                                </p>

                                                {/* SuperAdmin Resolution Note (if added) */}
                                                {h.adminNote && (
                                                    <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/25 flex items-start gap-2.5">
                                                        <Sparkles size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                                                        <div className="min-w-0">
                                                            <p className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                                                Support Team Response
                                                            </p>
                                                            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-0.5">
                                                                {h.adminNote}
                                                            </p>
                                                        </div>
                                                    </div>
                                                )}

                                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${stClass}`}>
                                                            <span className={`w-1.5 h-1.5 rounded-full ${h.status === 'Resolved' ? 'bg-emerald-500' : 'bg-current animate-pulse'}`} />
                                                            {h.status || 'Pending'}
                                                        </span>
                                                        {h.priority && (
                                                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-slate-200/60 dark:bg-slate-800 text-slate-500">
                                                                {h.priority}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {h.platform && (
                                                        <span className="text-[10px] font-bold text-slate-400">
                                                            via {h.platform}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                ) : (
                                    <div className="text-center py-14">
                                        <Zap size={42} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                                        <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                                            No support tickets raised yet
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('new')}
                                            className="mt-4 px-5 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black uppercase"
                                        >
                                            + Raise First Ticket
                                        </button>
                                    </div>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </motion.div>
        </div>,
        document.body
    );
};

export default TechnicalSupportModal;