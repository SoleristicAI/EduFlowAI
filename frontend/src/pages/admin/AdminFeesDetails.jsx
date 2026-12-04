import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, AlertTriangle, TrendingUp, Bus, BookOpen, Clock,
    Search, Send, CheckCircle, Layers, IndianRupee, RefreshCw,
    MessageCircle, ShieldCheck, X, Calendar, Zap, ChevronDown,
    History, Lock, Receipt, Users
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../../api';

const AdminFeesDetails = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState(null);
    const [activeTab, setActiveTab] = useState('defaulters'); // 'defaulters' | 'classes' | 'audit' | 'structures'

    // 🔥 SESSION TRAVEL STATES 🔥
    const [selectedSession, setSelectedSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionDropOpen, setIsSessionDropOpen] = useState(false);

    // Defaulters Radar Filters
    const [searchQuery, setSearchQuery] = useState('');
    const [classFilter, setClassFilter] = useState('ALL');
    const [severityFilter, setSeverityFilter] = useState('ALL');
    const [isClassDropOpen, setIsClassDropOpen] = useState(false);
    const [isSeverityDropOpen, setIsSeverityDropOpen] = useState(false);

    // Audit Log Filter
    const [auditFilter, setAuditFilter] = useState('ALL'); // 'ALL' | 'TODAY' | 'Academic' | 'Transport'

    // Master Structure Selector
    const [selectedStructureClass, setSelectedStructureClass] = useState('');
    // 🔥 READ-ONLY EXTRA CHARGES & FINES STATES 🔥
    const [extraChargesData, setExtraChargesData] = useState({ stats: {}, batches: [] });
    const [finesSearch, setFinesSearch] = useState('');
    const [finesCategory, setFinesCategory] = useState('ALL');
    const [finesViewMode, setFinesViewMode] = useState('student'); // 'student' | 'batch'
    const [expandedFineBatchId, setExpandedFineBatchId] = useState(null);

    // Reminder Broadcast Modal
    const [showReminderModal, setShowReminderModal] = useState(false);
    const [reminderText, setReminderText] = useState('');
    const [sendingReminder, setSendingReminder] = useState(false);

    // Toast State
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3500);
    };

    const fetchExecutiveData = async (sessionToLoad = selectedSession) => {
        try {
            setLoading(true);
            const sessionQuery = sessionToLoad ? `?session=${encodeURIComponent(sessionToLoad)}` : '';
            const url = `/fees/admin/executive-overview${sessionQuery}`;
            const extraUrl = `/fees/extra-charges/list${sessionQuery}`;

            const [execRes, extraRes] = await Promise.all([
                API.get(url),
                API.get(extraUrl).catch(() => ({ data: { stats: {}, batches: [] } }))
            ]);

            const res = execRes.data;
            setData(res);
            setExtraChargesData(extraRes.data || { stats: {}, batches: [] });

            if (!sessionToLoad && res.session) {
                setSelectedSession(res.session);
            }
            if (res.availableSessions?.length > 0) {
                setAvailableSessions(res.availableSessions);
            }
            if (res.feeStructures?.length > 0) {
                setSelectedStructureClass(res.feeStructures[0].className);
            } else {
                setSelectedStructureClass('');
            }

            setReminderText(
                `Dear Parent,\n\nThis is an official reminder from ${res.schoolName || 'School Administration'} regarding pending school/transport fees for the ${res.session || ''} session. Kindly clear your outstanding dues at the earliest to avoid disruption.\n\nIf already paid, please ignore this notice.\n\nRegards,\nPrincipal / Admin Office`
            );
        } catch (err) {
            console.error("Failed to fetch admin executive fees:", err);
            triggerToast("Failed to load financial overview ❌", "error");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchExecutiveData(null);
    }, []);

    // Handle Switching Session from Header Dropdown
    const handleSessionChange = (session) => {
        setIsSessionDropOpen(false);
        if (session === selectedSession) return;

        setSelectedSession(session);
        setClassFilter('ALL');
        setSeverityFilter('ALL');
        setSearchQuery('');
        setAuditFilter('ALL');
        setFinesSearch('');
        setFinesCategory('ALL');
        setExpandedFineBatchId(null);
        fetchExecutiveData(session);
    };

    // Is current view an archived (read-only) past session?
    const isArchivedSession = data ? data.isActiveSession === false : false;

    // Broadcast Fee Alert Notice
    const handleSendBroadcast = async () => {
        if (isArchivedSession) return triggerToast("Archived session is read-only! 🔒", "error");
        if (!reminderText.trim()) return triggerToast("Please enter a reminder message!", "error");
        try {
            setSendingReminder(true); // 🔥 Ye line miss thi
            const defaulterIds = (data?.defaulters || []).map(d => d._id);
            const { data: res } = await API.post('/fees/admin/send-reminder', {
                message: reminderText,
                targetStudentIds: defaulterIds
            });
            setShowReminderModal(false);
            triggerToast(res.message || "Fee Reminder sent to defaulters! 📢", "success");
        } catch (err) {
            console.error(err);
            triggerToast(err.response?.data?.message || "Failed to broadcast reminder ❌", "error");
        } finally {
            setSendingReminder(false);
        }
    };

    // Individual WhatsApp Direct Reminder
    const handleWhatsAppReminder = (student) => {
        if (isArchivedSession) return;
        if (!student.phone) {
            return triggerToast(`No phone number saved for ${student.name}`, "error");
        }
        const cleanPhone = student.phone.replace(/\D/g, '').slice(-10);
        const breakdown = [
            student.academicPending > 0 ? `Academic: ₹${student.academicPending.toLocaleString('en-IN')}` : null,
            student.extraChargesPending > 0 ? `Fines/Extra: ₹${student.extraChargesPending.toLocaleString('en-IN')}` : null,
            student.transportPending > 0 ? `Transport: ₹${student.transportPending.toLocaleString('en-IN')}` : null
        ].filter(Boolean).join(' | ');

        const msg = `Dear Parent of ${student.name} (${student.grade}),\n\nGreetings from ${data?.schoolName || 'School Administration'}.\nYour child's total pending fee is *₹${(student.totalPending || 0).toLocaleString('en-IN')}* (${breakdown}).\n\nKindly clear the dues at the earliest. Ignore if already paid.`;
        window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
    };

    // Filtered Defaulters
    const filteredDefaulters = useMemo(() => {
        if (!data?.defaulters) return [];
        return data.defaulters.filter(d => {
            const matchesSearch =
                d.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                d.enrollmentNo?.toLowerCase().includes(searchQuery.toLowerCase());
            const matchesClass = classFilter === 'ALL' || d.grade === classFilter;
            const matchesSeverity = severityFilter === 'ALL' || d.severity === severityFilter;
            return matchesSearch && matchesClass && matchesSeverity;
        });
    }, [data, searchQuery, classFilter, severityFilter]);

    // Filtered Audit Transactions
    const filteredTransactions = useMemo(() => {
        if (!data?.recentTransactions) return [];
        const todayStr = new Date().toDateString();
        return data.recentTransactions.filter(tx => {
            if (auditFilter === 'TODAY') return tx.date && new Date(tx.date).toDateString() === todayStr;
            if (auditFilter === 'Academic') return tx.feeType === 'Academic';
            if (auditFilter === 'Transport') return tx.feeType === 'Transport';
            return true;
        });
    }, [data, auditFilter]);

    // Active Selected Fee Structure
    const activeStructure = useMemo(() => {
        if (!data?.feeStructures) return null;
        return data.feeStructures.find(s => s.className === selectedStructureClass) || data.feeStructures[0] || null;
    }, [data, selectedStructureClass]);

    // Revenue Split Percentages
    const overview = data?.overview || {};
    const totalCollected = overview.totalCollected || 0;
    const academicCollected = overview.academicCollected || 0;
    const transportCollected = overview.transportCollected || 0;
    const academicShare = totalCollected > 0 ? Math.round((academicCollected / totalCollected) * 100) : 0;
    const transportShare = totalCollected > 0 ? 100 - academicShare : 0;

    const formatMoney = (val) => `₹${(val || 0).toLocaleString('en-IN')}`;
    const formatCompact = (val) => {
        const num = val || 0;
        if (num >= 10000000) return `₹${(num / 10000000).toFixed(2)}Cr`;
        if (num >= 100000) return `₹${(num / 100000).toFixed(2)}L`;
        return `₹${num.toLocaleString('en-IN')}`;
    };

    const uniqueClasses = useMemo(() => {
        if (!data?.classHealth) return [];
        return data.classHealth.map(c => c.className);
    }, [data]);

    // 🔥 READ-ONLY FINES: STUDENT-WISE FLATTENED LIST 🔥
    const filteredFineRecords = useMemo(() => {
        const batches = extraChargesData?.batches || [];
        const flat = [];
        batches.forEach(b => {
            (b.students || []).forEach(stu => {
                flat.push({
                    chargeId: stu.chargeId,
                    studentId: stu.studentId,
                    studentName: stu.name,
                    grade: stu.grade,
                    enrollmentNo: stu.enrollmentNo,
                    amount: stu.amount ?? b.amountPerStudent,
                    title: b.title,
                    category: b.category,
                    reason: b.reason,
                    appliedDate: b.appliedDate,
                    addedByName: b.addedByName,
                    addedByRole: b.addedByRole,
                    targetLabel: b.targetLabel
                });
            });
        });

        const q = finesSearch.toLowerCase().trim();
        return flat.filter(item => {
            const matchCat = finesCategory === 'ALL' || item.category === finesCategory;
            if (!q) return matchCat;
            return matchCat && (
                item.studentName?.toLowerCase().includes(q) ||
                item.grade?.toLowerCase().includes(q) ||
                item.enrollmentNo?.toLowerCase().includes(q) ||
                item.title?.toLowerCase().includes(q) ||
                item.reason?.toLowerCase().includes(q) ||
                item.category?.toLowerCase().includes(q)
            );
        });
    }, [extraChargesData, finesSearch, finesCategory]);

    // 🔥 READ-ONLY FINES: BATCH-WISE LIST 🔥
    const filteredFineBatches = useMemo(() => {
        const batches = extraChargesData?.batches || [];
        const q = finesSearch.toLowerCase().trim();
        return batches.filter(b => {
            const matchCat = finesCategory === 'ALL' || b.category === finesCategory;
            if (!q) return matchCat;
            const matchMeta =
                b.title?.toLowerCase().includes(q) ||
                b.reason?.toLowerCase().includes(q) ||
                b.targetLabel?.toLowerCase().includes(q) ||
                b.category?.toLowerCase().includes(q);
            const matchStu = (b.students || []).some(s =>
                s.name?.toLowerCase().includes(q) ||
                s.grade?.toLowerCase().includes(q) ||
                s.enrollmentNo?.toLowerCase().includes(q)
            );
            return matchCat && (matchMeta || matchStu);
        });
    }, [extraChargesData, finesSearch, finesCategory]);

    return (
        <div className="min-h-screen bg-[#F1F5F9] dark:bg-slate-950 text-slate-800 dark:text-slate-100 pb-28 font-sans italic overflow-x-hidden">

            {/* TOAST NOTIFICATION */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0 }}
                        animate={{ y: 24, opacity: 1 }}
                        exit={{ y: -80, opacity: 0 }}
                        className={`fixed top-0 left-1/2 -translate-x-1/2 z-[9999] px-7 py-4 rounded-full shadow-2xl font-black text-xs uppercase tracking-wider flex items-center gap-3 not-italic ${toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                            }`}
                    >
                        {toast.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
                        {toast.message}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* BROADCAST REMINDER MODAL */}
            <AnimatePresence>
                {showReminderModal && !isArchivedSession && (
                    <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
                        <motion.div
                            initial={{ scale: 0.92, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.92, opacity: 0 }}
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[2.5rem] max-w-lg w-full p-7 shadow-2xl relative"
                        >
                            <button
                                onClick={() => setShowReminderModal(false)}
                                className="absolute top-6 right-6 p-2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 hover:text-rose-500 transition-colors"
                            >
                                <X size={18} />
                            </button>
                            <div className="flex items-center gap-3 mb-2">
                                <div className="p-3 bg-rose-50 dark:bg-rose-500/10 text-rose-500 rounded-2xl">
                                    <Send size={20} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-black text-slate-800 dark:text-white">Broadcast Fee Reminder</h3>
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 not-italic">
                                        Targets {overview.defaulterCount || 0} Pending Accounts via ERP Notice Hub
                                    </p>
                                </div>
                            </div>

                            <textarea
                                value={reminderText}
                                onChange={(e) => setReminderText(e.target.value)}
                                rows={7}
                                className="w-full mt-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5] resize-none not-italic"
                            />

                            <div className="flex gap-3 mt-5">
                                <button
                                    onClick={() => setShowReminderModal(false)}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs tracking-wider"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSendBroadcast}
                                    disabled={sendingReminder}
                                    className="flex-1 py-3.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-rose-500/30 flex items-center justify-center gap-2 transition-all active:scale-95"
                                >
                                    <Send size={15} /> {sendingReminder ? 'Broadcasting...' : 'Publish Alert'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* 🔥 PREMIUM CURVED BLUE HEADER (FULL WIDTH + SESSION TRAVEL DROPDOWN) 🔥 */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-12 pb-24 rounded-b-[4rem] shadow-lg relative z-30">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50 rounded-b-[4rem]"></div>

                <div className="w-full flex justify-between items-center relative z-10">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="flex flex-col items-center text-center">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Fees Details
                        </h1>

                        {/* 🔥 PREMIUM GLASS SESSION DROPDOWN 🔥 */}
                        <div className="relative mt-3">
                            <button
                                type="button"
                                onClick={() => setIsSessionDropOpen(!isSessionDropOpen)}
                                className="flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl backdrop-blur-sm active:scale-95 transition-all shadow-md not-italic"
                            >
                                <History size={14} className="text-white" />
                                <span className="text-[12px] font-black tracking-widest uppercase text-white">
                                    {selectedSession || data?.session || 'Loading...'}
                                </span>
                                {isArchivedSession ? (
                                    <span className="px-2 py-0.5 bg-amber-400 text-slate-900 rounded-full text-[9px] font-black uppercase tracking-wider">
                                        Archived
                                    </span>
                                ) : (
                                    <span className="px-2 py-0.5 bg-emerald-400 text-slate-900 rounded-full text-[9px] font-black uppercase tracking-wider">
                                        Live
                                    </span>
                                )}
                                <ChevronDown size={14} className={`text-white transition-transform duration-200 ${isSessionDropOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isSessionDropOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                        className="absolute top-full mt-2 w-56 left-1/2 -translate-x-1/2 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-blue-100 dark:border-slate-700 p-2 z-[100] space-y-1 not-italic"
                                    >
                                        {(availableSessions.length > 0 ? availableSessions : [selectedSession || '2026-2027']).map((session) => {
                                            const isLive = session === data?.activeSession;
                                            const isSelected = session === selectedSession;
                                            return (
                                                <div
                                                    key={session}
                                                    onClick={() => handleSessionChange(session)}
                                                    className={`px-3.5 py-2.5 rounded-xl cursor-pointer flex items-center justify-between text-xs font-black tracking-wider transition-all ${isSelected
                                                        ? 'bg-[#42A5F5] text-white shadow-sm'
                                                        : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                        }`}
                                                >
                                                    <span>{session}</span>
                                                    <span className={`text-[9px] uppercase px-2 py-0.5 rounded-full ${isSelected
                                                        ? 'bg-white/25 text-white'
                                                        : isLive
                                                            ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                                        }`}>
                                                        {isLive ? 'Current' : 'Archive'}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>

                    <button
                        onClick={() => fetchExecutiveData(selectedSession)}
                        disabled={loading}
                        title="Sync Live Ledger"
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm hover:bg-white/30"
                    >
                        <RefreshCw size={22} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* MAIN CONTENT CONTAINER (Header ke neeche clean gap + full width) */}
            <div className="w-full px-4 md:px-10 mt-8 relative z-20 space-y-6">

                {/* 🔥 ARCHIVED SESSION READ-ONLY BANNER 🔥 */}
                {!loading && isArchivedSession && (
                    <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-amber-50 dark:bg-amber-500/10 border-2 border-amber-200 dark:border-amber-500/30 p-4 md:p-5 rounded-[2rem] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm not-italic"
                    >
                        <div className="flex items-center gap-3">
                            <div className="p-3 bg-amber-500 text-white rounded-2xl shrink-0 shadow-sm">
                                <Lock size={18} />
                            </div>
                            <div>
                                <p className="text-sm font-black text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                                    Archived Session ({data?.session}) • Read-Only Snapshot
                                </p>
                                <p className="text-xs font-bold text-amber-700/80 dark:text-amber-400/80 mt-0.5">
                                    {data?.isFrozenArchive && data?.archivedAt
                                        ? `Permanently frozen on ${new Date(data.archivedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}. Records cannot be modified.`
                                        : 'Viewing historical session records in read-only mode. Notices & reminders are locked.'}
                                </p>
                            </div>
                        </div>
                        {data?.activeSession && (
                            <button
                                onClick={() => handleSessionChange(data.activeSession)}
                                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-sm transition-all active:scale-95 shrink-0"
                            >
                                Back to {data.activeSession}
                            </button>
                        )}
                    </motion.div>
                )}

                {loading ? (
                    <div className="py-32 flex flex-col items-center justify-center gap-4">
                        <div className="w-12 h-12 border-4 border-slate-200 dark:border-slate-800 border-t-[#42A5F5] rounded-full animate-spin" />
                        <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400 animate-pulse">
                            Loading {selectedSession ? `Session ${selectedSession}` : 'Financial'} Ledgers...
                        </p>
                    </div>
                ) : (
                    <>
                        {/* ========================================================== */}
                        {/* HERO SECTION: TOTAL DUES BANNER + REVENUE SPLIT CARD       */}
                        {/* ========================================================== */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

                            {/* 1. RED ALERT BANNER: TOTAL PENDING DUES */}
                            <motion.div
                                initial={{ opacity: 0, y: 15 }}
                                animate={{ opacity: 1, y: 0 }}
                                className={`lg:col-span-5 text-white p-7 rounded-[2.5rem] shadow-xl relative overflow-hidden flex flex-col justify-between ${isArchivedSession
                                    ? 'bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900 shadow-slate-500/20'
                                    : 'bg-gradient-to-br from-rose-500 via-rose-600 to-red-700 shadow-rose-500/20'
                                    }`}
                            >
                                <div className="absolute -right-8 -top-8 opacity-10 pointer-events-none">
                                    {isArchivedSession ? <Lock size={160} /> : <AlertTriangle size={160} />}
                                </div>

                                <div className="relative z-10">
                                    <div className="flex items-center justify-between">
                                        <span className="px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-[10px] font-black uppercase tracking-widest not-italic">
                                            {isArchivedSession ? 'Session Closed • Frozen' : 'Action Required'}
                                        </span>
                                        <span className="text-xs font-black uppercase tracking-wider bg-black/20 px-3 py-1 rounded-full not-italic">
                                            {overview.defaulterCount || 0} / {overview.totalActiveStudents || 0} Defaulters
                                        </span>
                                    </div>

                                    <p className="text-xs font-black uppercase tracking-[0.2em] text-white/80 mt-5">
                                        {isArchivedSession ? `Closing Dues (${data?.session})` : 'Total School Pending Dues'}
                                    </p>
                                    <h2 className="text-4xl md:text-5xl font-black tracking-tight mt-1">
                                        {formatMoney(overview.totalPending)}
                                    </h2>

                                    <div className="flex flex-wrap gap-3 mt-4 not-italic">
                                        <div className="bg-white/15 backdrop-blur-sm px-3.5 py-2 rounded-xl text-xs font-bold">
                                            Academic Due: <span className="font-black">{formatMoney(overview.academicPending)}</span>
                                        </div>
                                        <div className="bg-white/15 backdrop-blur-sm px-3.5 py-2 rounded-xl text-xs font-bold">
                                            Transport Due: <span className="font-black">{formatMoney(overview.transportPending)}</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('fines')}
                                            className="bg-white/15 hover:bg-white/25 backdrop-blur-sm px-3.5 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer"
                                        >
                                            Fines & Extras: <span className="font-black">{formatMoney(overview.extraPending ?? extraChargesData?.stats?.totalAmountBilled)}</span>
                                        </button>
                                    </div>
                                </div>

                                {isArchivedSession ? (
                                    <div className="relative z-10 mt-6 w-full py-3.5 bg-white/15 border border-white/20 text-white/90 rounded-2xl font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 not-italic">
                                        <Lock size={15} /> Read-Only Archive • Notices Locked
                                    </div>
                                ) : (
                                    <button
                                        onClick={() => setShowReminderModal(true)}
                                        className="relative z-10 mt-6 w-full py-3.5 bg-white text-rose-600 hover:bg-rose-50 rounded-2xl font-black uppercase text-xs tracking-widest shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95"
                                    >
                                        <Send size={15} /> Send Notice to Defaulters
                                    </button>
                                )}
                            </motion.div>

                            {/* 2. REVENUE SPLIT: ACADEMIC VS TRANSPORT */}
                            <motion.div
                                initial={{ opacity: 0, y: 15 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.05 }}
                                className="lg:col-span-7 bg-white dark:bg-slate-900 p-7 rounded-[2.5rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-4">
                                    <div>
                                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400">
                                            Revenue Split • Academic vs Transport
                                        </p>
                                        <h3 className="text-3xl md:text-4xl font-black text-slate-800 dark:text-white mt-1">
                                            {formatMoney(totalCollected)}
                                            <span className="text-xs font-bold text-slate-400 ml-2 uppercase tracking-wider">Collected</span>
                                        </h3>
                                    </div>

                                    {isArchivedSession ? (
                                        <div className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 rounded-2xl text-right">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 not-italic">
                                                Session Expected
                                            </p>
                                            <p className="text-xl font-black text-slate-700 dark:text-slate-200">
                                                {formatCompact(overview.totalExpected)}
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/60 dark:border-emerald-500/20 px-4 py-2.5 rounded-2xl text-right">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 not-italic">
                                                Today's Collection
                                            </p>
                                            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                                                +{formatMoney(overview.todayCollection)}
                                            </p>
                                        </div>
                                    )}
                                </div>

                                {/* Visual Dual Split Progress Bar */}
                                <div className="my-6">
                                    <div className="flex justify-between text-xs font-black uppercase tracking-wider mb-2 not-italic">
                                        <span className="text-[#42A5F5] flex items-center gap-1.5">
                                            <BookOpen size={14} /> Academic ({academicShare}%)
                                        </span>
                                        <span className="text-emerald-500 flex items-center gap-1.5">
                                            <Bus size={14} /> Transport ({transportShare}%)
                                        </span>
                                    </div>
                                    <div className="w-full h-4 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex shadow-inner">
                                        <motion.div
                                            initial={{ width: 0 }}
                                            animate={{ width: `${academicShare}%` }}
                                            transition={{ duration: 0.7 }}
                                            className="h-full bg-gradient-to-r from-[#42A5F5] to-blue-600"
                                        />
                                        <motion.div
                                            initial={{ width: 0 }}
                                            animate={{ width: `${transportShare}%` }}
                                            transition={{ duration: 0.7 }}
                                            className="h-full bg-gradient-to-r from-emerald-400 to-teal-500"
                                        />
                                    </div>
                                </div>

                                {/* Breakdown Sub-Cards */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 flex items-center gap-4">
                                        <div className="p-3 bg-[#42A5F5] text-white rounded-xl shadow-sm">
                                            <BookOpen size={20} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 not-italic">
                                                Academic Fees
                                            </p>
                                            <p className="text-xl font-black text-slate-800 dark:text-white">
                                                {formatMoney(academicCollected)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 flex items-center gap-4">
                                        <div className="p-3 bg-emerald-500 text-white rounded-xl shadow-sm">
                                            <Bus size={20} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 not-italic">
                                                Transport / Bus Fees
                                            </p>
                                            <p className="text-xl font-black text-slate-800 dark:text-white">
                                                {formatMoney(transportCollected)}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        </div>

                        {/* ========================================================== */}
                        {/* TAB NAVIGATION BAR                                         */}
                        {/* ========================================================== */}
                        <div className="flex flex-wrap gap-2 bg-white dark:bg-slate-900 p-2 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                            {[
                                { id: 'defaulters', label: 'Defaulters Radar', icon: AlertTriangle, count: overview.defaulterCount || 0 },
                                { id: 'classes', label: 'Class Health', icon: Layers, count: data?.classHealth?.length || 0 },
                                { id: 'audit', label: isArchivedSession ? 'Session Audit Log' : 'Live Audit Log', icon: Clock, count: data?.recentTransactions?.length || 0 },
                                { id: 'structures', label: 'Fee Structures', icon: IndianRupee, count: data?.feeStructures?.length || 0 },
                                { id: 'fines', label: 'Fines & Extras', icon: Receipt, count: extraChargesData?.stats?.totalEntries || 0 }
                            ].map(tab => {
                                const Icon = tab.icon;
                                const isActive = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`flex-1 min-w-[140px] py-3.5 px-4 rounded-[1.5rem] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${isActive
                                            ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/25'
                                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                            }`}
                                    >
                                        <Icon size={15} />
                                        <span>{tab.label}</span>
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] not-italic ${isActive ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                            }`}>
                                            {tab.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* ========================================================== */}
                        {/* TAB 1: THE DEFAULTERS RADAR                                */}
                        {/* ========================================================== */}
                        {activeTab === 'defaulters' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                                {/* 🔥 SEARCH BAR + BOTH CUSTOM DROPDOWNS IN ONE ROW 🔥 */}
                                <div className="bg-white dark:bg-slate-900 p-4 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row items-stretch md:items-center gap-3 shadow-sm">

                                    {/* Search Input */}
                                    <div className="relative flex-1">
                                        <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            placeholder="Search defaulter by name or enrollment no..."
                                            className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5] not-italic"
                                        />
                                    </div>

                                    {/* Both Dropdowns Side-by-Side */}
                                    <div className="flex flex-row gap-3 shrink-0">
                                        {/* 🔥 CUSTOM DROPDOWN 1: ALL CLASSES 🔥 */}
                                        <div className="relative flex-1 md:w-44">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIsClassDropOpen(!isClassDropOpen);
                                                    setIsSeverityDropOpen(false);
                                                }}
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2 hover:border-[#42A5F5] transition-all not-italic"
                                            >
                                                <span className="truncate">
                                                    {classFilter === 'ALL' ? 'All Classes' : `Class ${classFilter}`}
                                                </span>
                                                <ChevronDown size={15} className={`text-[#42A5F5] shrink-0 transition-transform duration-200 ${isClassDropOpen ? 'rotate-180' : ''}`} />
                                            </button>

                                            <AnimatePresence>
                                                {isClassDropOpen && (
                                                    <motion.div
                                                        initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                                        className="absolute right-0 mt-2 w-full min-w-[170px] max-h-64 overflow-y-auto z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2 space-y-1 not-italic"
                                                    >
                                                        <div
                                                            onClick={() => { setClassFilter('ALL'); setIsClassDropOpen(false); }}
                                                            className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition-all ${classFilter === 'ALL'
                                                                ? 'bg-[#42A5F5] text-white'
                                                                : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                                }`}
                                                        >
                                                            All Classes
                                                        </div>
                                                        {uniqueClasses.map(cls => (
                                                            <div
                                                                key={cls}
                                                                onClick={() => { setClassFilter(cls); setIsClassDropOpen(false); }}
                                                                className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition-all ${classFilter === cls
                                                                    ? 'bg-[#42A5F5] text-white'
                                                                    : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                                    }`}
                                                            >
                                                                Class {cls}
                                                            </div>
                                                        ))}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>

                                        {/* 🔥 CUSTOM DROPDOWN 2: ALL SEVERITY 🔥 */}
                                        <div className="relative flex-1 md:w-52">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIsSeverityDropOpen(!isSeverityDropOpen);
                                                    setIsClassDropOpen(false);
                                                }}
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2 hover:border-[#42A5F5] transition-all not-italic"
                                            >
                                                <span className="truncate">
                                                    {severityFilter === 'ALL' ? 'All Pending' :
                                                        severityFilter === 'HIGH' ? '🔴 3+ Months' :
                                                            severityFilter === 'MEDIUM' ? '🟠 2 Months' :
                                                                '🟡 1 Month / One-Time'}
                                                </span>
                                                <ChevronDown size={15} className={`text-[#42A5F5] shrink-0 transition-transform duration-200 ${isSeverityDropOpen ? 'rotate-180' : ''}`} />
                                            </button>

                                            <AnimatePresence>
                                                {isSeverityDropOpen && (
                                                    <motion.div
                                                        initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                                        className="absolute right-0 mt-2 w-full min-w-[200px] z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2 space-y-1 not-italic"
                                                    >
                                                        {[
                                                            { val: 'ALL', label: 'All Pending', activeBg: 'bg-[#42A5F5] text-white' },
                                                            { val: 'HIGH', label: '🔴 3+ Months Pending', activeBg: 'bg-rose-500 text-white' },
                                                            { val: 'MEDIUM', label: '🟠 2 Months Pending', activeBg: 'bg-amber-500 text-white' },
                                                            { val: 'LOW', label: '🟡 1 Month / One-Time', activeBg: 'bg-yellow-500 text-white' }
                                                        ].map(opt => (
                                                            <div
                                                                key={opt.val}
                                                                onClick={() => { setSeverityFilter(opt.val); setIsSeverityDropOpen(false); }}
                                                                className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition-all ${severityFilter === opt.val
                                                                    ? opt.activeBg
                                                                    : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                                    }`}
                                                            >
                                                                {opt.label}
                                                            </div>
                                                        ))}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    </div>
                                </div>

                                {/* Defaulters List */}
                                {filteredDefaulters.length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                        <CheckCircle size={42} className="mx-auto text-emerald-500 mb-3" />
                                        <p className="text-lg font-black text-slate-700 dark:text-slate-200">Zero Matching Defaulters!</p>
                                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">All accounts in this filter are clear.</p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {filteredDefaulters.map((std) => {
                                            const badgeStyles =
                                                std.pendingMonths === 0
                                                    ? 'bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-500/30'
                                                    : std.severity === 'HIGH'
                                                        ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
                                                        : std.severity === 'MEDIUM'
                                                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30'
                                                            : 'bg-yellow-100 dark:bg-yellow-500/20 text-yellow-700 dark:text-yellow-400 border-yellow-200 dark:border-yellow-500/30';

                                            const badgeText =
                                                std.pendingMonths === 0
                                                    ? 'One-Time Due'
                                                    : std.pendingMonths === 1
                                                        ? '1 Month Pending'
                                                        : `${std.pendingMonths} Months Pending`;

                                            return (
                                                <div
                                                    key={std._id}
                                                    className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-4 hover:border-[#42A5F5]/50 transition-all"
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <h4 className="text-base font-black text-slate-800 dark:text-white capitalize truncate">
                                                                {std.name}
                                                            </h4>
                                                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border not-italic ${badgeStyles}`}>
                                                                {badgeText}
                                                            </span>
                                                        </div>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mt-1 not-italic">
                                                            Class {std.grade} • ID: {std.enrollmentNo}
                                                        </p>
                                                        <div className="flex items-center flex-wrap gap-2 mt-2 text-[11px] font-black uppercase tracking-wider not-italic">
                                                            {std.academicPending > 0 && (
                                                                <span className="text-[#42A5F5]">Acd: {formatMoney(std.academicPending)}</span>
                                                            )}
                                                            {std.extraChargesPending > 0 && (
                                                                <span className="text-indigo-500">Fines/Extra: {formatMoney(std.extraChargesPending)}</span>
                                                            )}
                                                            {std.transportPending > 0 && (
                                                                <span className="text-emerald-500">Bus: {formatMoney(std.transportPending)}</span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-col items-end gap-2 shrink-0">
                                                        <span className="text-xl font-black text-rose-500">
                                                            {formatMoney(std.totalPending)}
                                                        </span>
                                                        {isArchivedSession ? (
                                                            <span className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-xl text-[10px] font-black uppercase tracking-wider not-italic">
                                                                <Lock size={11} /> Archived
                                                            </span>
                                                        ) : (
                                                            <button
                                                                onClick={() => handleWhatsAppReminder(std)}
                                                                className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all active:scale-95 not-italic"
                                                            >
                                                                <MessageCircle size={13} /> WhatsApp
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 2: CLASS-WISE FINANCIAL HEALTH                         */}
                        {/* ========================================================== */}
                        {activeTab === 'classes' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                {(data?.classHealth || []).map((cls) => {
                                    const barColor =
                                        cls.collectionRate >= 80
                                            ? 'from-emerald-400 to-emerald-600'
                                            : cls.collectionRate >= 50
                                                ? 'from-amber-400 to-amber-500'
                                                : 'from-rose-500 to-red-600';

                                    const textColor =
                                        cls.collectionRate >= 80
                                            ? 'text-emerald-500'
                                            : cls.collectionRate >= 50
                                                ? 'text-amber-500'
                                                : 'text-rose-500';

                                    return (
                                        <div
                                            key={cls.className}
                                            className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4"
                                        >
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-500/10 text-[#42A5F5] flex items-center justify-center font-black text-base">
                                                        {cls.className}
                                                    </div>
                                                    <div>
                                                        <h4 className="text-lg font-black text-slate-800 dark:text-white">
                                                            Class {cls.className}
                                                        </h4>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                            {cls.totalStudents} Students • <span className="text-rose-500">{cls.defaulterCount} Defaulters</span>
                                                        </p>
                                                    </div>
                                                </div>
                                                <span className={`text-2xl font-black ${textColor}`}>
                                                    {cls.collectionRate}%
                                                </span>
                                            </div>

                                            {/* Progress Bar */}
                                            <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                <motion.div
                                                    initial={{ width: 0 }}
                                                    animate={{ width: `${cls.collectionRate}%` }}
                                                    transition={{ duration: 0.6 }}
                                                    className={`h-full bg-gradient-to-r ${barColor} rounded-full`}
                                                />
                                            </div>

                                            {/* Metrics Grid */}
                                            <div className="grid grid-cols-3 gap-2 pt-1 not-italic">
                                                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                                                    <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Expected</p>
                                                    <p className="text-sm font-black text-slate-700 dark:text-slate-200 mt-0.5">{formatCompact(cls.expected)}</p>
                                                </div>
                                                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10">
                                                    <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">Collected</p>
                                                    <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{formatCompact(cls.collected)}</p>
                                                </div>
                                                <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-500/10">
                                                    <p className="text-[9px] font-black uppercase tracking-widest text-rose-500">Pending</p>
                                                    <p className="text-sm font-black text-rose-500 mt-0.5">{formatCompact(cls.pending)}</p>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 3: LIVE / SESSION AUDIT LOG                            */}
                        {/* ========================================================== */}
                        {activeTab === 'audit' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                                <div className="flex flex-wrap gap-2">
                                    {[
                                        { id: 'ALL', label: 'All Verified' },
                                        ...(!isArchivedSession ? [{ id: 'TODAY', label: 'Today Only' }] : []),
                                        { id: 'Academic', label: 'Academic Only' },
                                        { id: 'Transport', label: 'Transport Only' }
                                    ].map(f => (
                                        <button
                                            key={f.id}
                                            onClick={() => setAuditFilter(f.id)}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all not-italic ${auditFilter === f.id
                                                ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                                                : 'bg-white dark:bg-slate-900 text-slate-500 border border-slate-200 dark:border-slate-800'
                                                }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>

                                <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
                                    {filteredTransactions.length === 0 ? (
                                        <div className="p-16 text-center text-slate-400 font-bold uppercase text-xs tracking-widest">
                                            No transactions found for this filter.
                                        </div>
                                    ) : (
                                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {filteredTransactions.map((tx) => {
                                                const txDate = new Date(tx.date);
                                                const isTransport = tx.feeType === 'Transport';
                                                return (
                                                    <div key={tx.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                                                        <div className="flex items-center gap-4">
                                                            <div className={`p-3.5 rounded-2xl shrink-0 ${isTransport
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                                                : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                                                }`}>
                                                                {isTransport ? <Bus size={20} /> : <TrendingUp size={20} />}
                                                            </div>
                                                            <div>
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <p className="text-base font-black text-slate-800 dark:text-white capitalize">
                                                                        {tx.studentName}
                                                                    </p>
                                                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 not-italic">
                                                                        Class {tx.grade}
                                                                    </span>
                                                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase not-italic ${isTransport ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-blue-100 dark:bg-blue-500/20 text-[#42A5F5]'
                                                                        }`}>
                                                                        {tx.feeType}
                                                                    </span>
                                                                </div>
                                                                <p className="text-xs font-bold text-slate-400 mt-1 not-italic flex items-center gap-2 flex-wrap">
                                                                    <span>{tx.category}</span>
                                                                    <span>•</span>
                                                                    <span className="uppercase text-slate-600 dark:text-slate-300">{tx.paymentMode}</span>
                                                                    <span>•</span>
                                                                    <span className="flex items-center gap-1">
                                                                        <Calendar size={11} />
                                                                        {txDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                                        {' '}
                                                                        {txDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                    </span>
                                                                </p>
                                                            </div>
                                                        </div>

                                                        <div className="text-left sm:text-right pl-14 sm:pl-0">
                                                            <p className="text-xl font-black text-emerald-500">
                                                                +{formatMoney(tx.amount)}
                                                            </p>
                                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 not-italic">
                                                                Verified • {tx.month} {tx.year}
                                                            </p>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 4: MASTER FEE STRUCTURE VIEWER (READ-ONLY)             */}
                        {/* ========================================================== */}
                        {activeTab === 'structures' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
                                {(data?.feeStructures || []).length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center text-slate-400 font-bold uppercase text-xs tracking-widest">
                                        No Fee Structures Configured Yet.
                                    </div>
                                ) : (
                                    <>
                                        {/* Class Selector Pills */}
                                        <div className="flex flex-wrap gap-2 bg-white dark:bg-slate-900 p-4 rounded-[2rem] border border-slate-200/80 dark:border-slate-800">
                                            {data.feeStructures.map(st => (
                                                <button
                                                    key={st._id}
                                                    onClick={() => setSelectedStructureClass(st.className)}
                                                    className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all not-italic ${activeStructure?.className === st.className
                                                        ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/25'
                                                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-700'
                                                        }`}
                                                >
                                                    {st.className}
                                                </button>
                                            ))}
                                        </div>

                                        {/* Selected Structure Breakdown */}
                                        {activeStructure && (
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                                {/* Monthly Recurring Card */}
                                                <div className="bg-white dark:bg-slate-900 p-7 rounded-[2.5rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                                    <div className="flex items-center justify-between mb-6">
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-3 bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] rounded-2xl">
                                                                <Clock size={20} />
                                                            </div>
                                                            <div>
                                                                <h4 className="text-lg font-black text-slate-800 dark:text-white uppercase">Monthly Fees</h4>
                                                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 not-italic">{activeStructure.className}</p>
                                                            </div>
                                                        </div>
                                                        <span className="text-xl font-black text-[#42A5F5]">
                                                            {formatMoney(activeStructure.monthlyTotal)}/mo
                                                        </span>
                                                    </div>

                                                    {activeStructure.monthly.length > 0 ? (
                                                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                                            {activeStructure.monthly.map((item, idx) => (
                                                                <div key={idx} className="py-3.5 flex justify-between items-center not-italic">
                                                                    <span className="text-sm font-bold text-slate-600 dark:text-slate-300">{item.label}</span>
                                                                    <span className="text-base font-black text-slate-800 dark:text-white">{formatMoney(item.amount)}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <p className="text-sm font-bold text-slate-400 py-6 text-center">No monthly components configured.</p>
                                                    )}
                                                </div>

                                                {/* One-Time Yearly Card */}
                                                <div className="bg-white dark:bg-slate-900 p-7 rounded-[2.5rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                                    <div className="flex items-center justify-between mb-6">
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-3 bg-amber-50 dark:bg-amber-500/15 text-amber-500 rounded-2xl">
                                                                <Zap size={20} />
                                                            </div>
                                                            <div>
                                                                <h4 className="text-lg font-black text-slate-800 dark:text-white uppercase">One-Time Yearly</h4>
                                                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 not-italic">{activeStructure.className}</p>
                                                            </div>
                                                        </div>
                                                        <span className="text-xl font-black text-amber-500">
                                                            {formatMoney(activeStructure.oneTimeTotal)}/yr
                                                        </span>
                                                    </div>

                                                    {activeStructure.oneTime.length > 0 ? (
                                                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                                            {activeStructure.oneTime.map((item, idx) => (
                                                                <div key={idx} className="py-3.5 flex justify-between items-center not-italic">
                                                                    <span className="text-sm font-bold text-slate-600 dark:text-slate-300">{item.label}</span>
                                                                    <span className="text-base font-black text-slate-800 dark:text-white">{formatMoney(item.amount)}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <p className="text-sm font-bold text-slate-400 py-6 text-center">No one-time annual charges configured.</p>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 5: EXTRA CHARGES & FINES VIEWER (READ-ONLY)            */}
                        {/* ========================================================== */}
                        {activeTab === 'fines' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">

                                {/* Compact KPI Strip */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 not-italic">
                                    <div className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center gap-4">
                                        <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                                            <Receipt size={20} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Extra Billed</p>
                                            <p className="text-2xl font-black text-slate-800 dark:text-white">
                                                {formatMoney(extraChargesData?.stats?.totalAmountBilled)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center gap-4">
                                        <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                            <Users size={20} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Students Charged</p>
                                            <p className="text-2xl font-black text-[#42A5F5]">
                                                {extraChargesData?.stats?.affectedStudents || 0}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center gap-4">
                                        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-500">
                                            <AlertTriangle size={20} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Fines Logged</p>
                                            <p className="text-2xl font-black text-rose-500">
                                                {extraChargesData?.stats?.totalFinesCount || 0}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* Search + View Mode Switcher + Category Pills */}
                                <div className="bg-white dark:bg-slate-900 p-4 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3 not-italic">
                                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
                                        <div className="relative flex-1">
                                            <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                            <input
                                                type="text"
                                                value={finesSearch}
                                                onChange={(e) => setFinesSearch(e.target.value)}
                                                placeholder="Search student name, class, fine title, or reason..."
                                                className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5]"
                                            />
                                        </div>

                                        {/* View Toggle: Student-Wise vs Batch-Wise */}
                                        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => setFinesViewMode('student')}
                                                className={`px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all ${finesViewMode === 'student'
                                                        ? 'bg-[#42A5F5] text-white shadow-sm'
                                                        : 'text-slate-500 dark:text-slate-400'
                                                    }`}
                                            >
                                                Student-Wise
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFinesViewMode('batch')}
                                                className={`px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all ${finesViewMode === 'batch'
                                                        ? 'bg-[#42A5F5] text-white shadow-sm'
                                                        : 'text-slate-500 dark:text-slate-400'
                                                    }`}
                                            >
                                                Batch-Wise
                                            </button>
                                        </div>

                                        <span className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-black uppercase tracking-wider shrink-0">
                                            <ShieldCheck size={13} className="text-[#42A5F5]" /> Read-Only
                                        </span>
                                    </div>

                                    {/* Category Filter Pills */}
                                    <div className="flex flex-wrap gap-1.5">
                                        {[
                                            'ALL',
                                            'Fine / Penalty',
                                            'ID Card',
                                            'Assignment / Project',
                                            'Trip / Event',
                                            'Uniform / Books',
                                            'Exam / Form',
                                            'Miscellaneous'
                                        ].map(cat => (
                                            <button
                                                key={cat}
                                                type="button"
                                                onClick={() => setFinesCategory(cat)}
                                                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${finesCategory === cat
                                                        ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900'
                                                        : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-blue-50 dark:hover:bg-slate-700'
                                                    }`}
                                            >
                                                {cat === 'ALL' ? 'All Categories' : cat}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* VIEW 1: STUDENT-WISE LIST (Kis student par kis cheej ka fine hai) */}
                                {finesViewMode === 'student' ? (
                                    filteredFineRecords.length === 0 ? (
                                        <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                            <CheckCircle size={42} className="mx-auto text-emerald-500 mb-3" />
                                            <p className="text-lg font-black text-slate-700 dark:text-slate-200">No Fines or Extra Charges Found</p>
                                            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1 not-italic">
                                                No matching extra charge records for session {data?.session || ''}.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            {filteredFineRecords.map((item) => {
                                                const isFine = item.category === 'Fine / Penalty';
                                                return (
                                                    <div
                                                        key={item.chargeId}
                                                        className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-start justify-between gap-4 hover:border-[#42A5F5]/50 transition-all"
                                                    >
                                                        <div className="min-w-0 flex-1 space-y-1.5">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <h4 className="text-base font-black text-slate-800 dark:text-white capitalize truncate">
                                                                    {item.studentName}
                                                                </h4>
                                                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 not-italic">
                                                                    Class {item.grade}
                                                                </span>
                                                            </div>

                                                            <div className="flex items-center gap-2 flex-wrap not-italic">
                                                                <span className="text-xs font-black text-[#42A5F5] capitalize">
                                                                    {item.title}
                                                                </span>
                                                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${isFine
                                                                        ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400'
                                                                        : 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                                                                    }`}>
                                                                    {item.category}
                                                                </span>
                                                            </div>

                                                            {item.reason && (
                                                                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 not-italic">
                                                                    Reason: {item.reason}
                                                                </p>
                                                            )}

                                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                                ID: {item.enrollmentNo} • {new Date(item.appliedDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • By {item.addedByName}
                                                            </p>
                                                        </div>

                                                        <div className="text-right shrink-0 not-italic">
                                                            <p className={`text-xl font-black ${isFine ? 'text-rose-500' : 'text-indigo-600 dark:text-indigo-400'}`}>
                                                                {formatMoney(item.amount)}
                                                            </p>
                                                            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mt-0.5">
                                                                Added to Dues
                                                            </p>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )
                                ) : (
                                    /* VIEW 2: BATCH-WISE GROUPED LIST (READ-ONLY) */
                                    filteredFineBatches.length === 0 ? (
                                        <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                            <CheckCircle size={42} className="mx-auto text-emerald-500 mb-3" />
                                            <p className="text-lg font-black text-slate-700 dark:text-slate-200">No Charge Batches Found</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-4">
                                            {filteredFineBatches.map((batch) => {
                                                const isExpanded = expandedFineBatchId === batch.batchId;
                                                const isFine = batch.category === 'Fine / Penalty';
                                                return (
                                                    <div
                                                        key={batch.batchId}
                                                        className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
                                                    >
                                                        <div className="p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                                            <div className="space-y-1.5 flex-1 min-w-0">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <h4 className="text-base font-black text-slate-800 dark:text-white capitalize">
                                                                        {batch.title}
                                                                    </h4>
                                                                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider not-italic ${isFine
                                                                            ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400'
                                                                            : 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                                                                        }`}>
                                                                        {batch.category}
                                                                    </span>
                                                                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider not-italic">
                                                                        {batch.targetLabel || `${batch.students.length} Student(s)`}
                                                                    </span>
                                                                </div>

                                                                {batch.reason && (
                                                                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 not-italic">
                                                                        Reason: {batch.reason}
                                                                    </p>
                                                                )}

                                                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                                    {new Date(batch.appliedDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • Added by {batch.addedByName} ({batch.addedByRole})
                                                                </p>
                                                            </div>

                                                            <div className="flex items-center gap-3 shrink-0 not-italic">
                                                                <div className="text-right pr-1">
                                                                    <p className="text-lg font-black text-[#42A5F5]">
                                                                        {formatMoney(batch.amountPerStudent)}
                                                                        <span className="text-[10px] font-bold text-slate-400"> / student</span>
                                                                    </p>
                                                                    {batch.students.length > 1 && (
                                                                        <p className="text-[10px] font-black text-slate-400 uppercase">
                                                                            Total: {formatMoney(batch.totalBatchAmount)}
                                                                        </p>
                                                                    )}
                                                                </div>

                                                                <button
                                                                    type="button"
                                                                    onClick={() => setExpandedFineBatchId(isExpanded ? null : batch.batchId)}
                                                                    className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-200 hover:text-[#42A5F5] text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                                                >
                                                                    <span>Students ({batch.students.length})</span>
                                                                    <ChevronDown size={14} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                                                </button>
                                                            </div>
                                                        </div>

                                                        <AnimatePresence>
                                                            {isExpanded && (
                                                                <motion.div
                                                                    initial={{ height: 0, opacity: 0 }}
                                                                    animate={{ height: 'auto', opacity: 1 }}
                                                                    exit={{ height: 0, opacity: 0 }}
                                                                    className="overflow-hidden border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 not-italic"
                                                                >
                                                                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto">
                                                                        {batch.students.map((stu) => (
                                                                            <div
                                                                                key={stu.chargeId}
                                                                                className="p-3 px-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                                                                            >
                                                                                <div className="min-w-0">
                                                                                    <p className="text-xs font-black text-slate-800 dark:text-white capitalize truncate">
                                                                                        {stu.name}
                                                                                    </p>
                                                                                    <p className="text-[10px] font-bold text-slate-400 uppercase">
                                                                                        Class {stu.grade} • {stu.enrollmentNo}
                                                                                    </p>
                                                                                </div>
                                                                                <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 shrink-0">
                                                                                    {formatMoney(stu.amount)}
                                                                                </span>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )
                                )}
                            </motion.div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default AdminFeesDetails;