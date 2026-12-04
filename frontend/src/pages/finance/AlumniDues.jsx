import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, GraduationCap, Search, CheckCircle2, AlertTriangle,
    IndianRupee, MessageCircle, RefreshCw, X, ShieldCheck, History,
    Wallet, Receipt, Ban, ExternalLink, Clock
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../../api';

const AlumniDues = () => {
    const navigate = useNavigate();
    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    const [loading, setLoading] = useState(true);
    const [data, setData] = useState({ schoolName: '', activeSession: '', sessions: [], stats: {}, alumni: [] });
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'PENDING' | 'CLEARED'
    const [sessionFilter, setSessionFilter] = useState('ALL');

    // Collect Payment Modal States
    const [collectTarget, setCollectTarget] = useState(null);
    const [collectAmount, setCollectAmount] = useState('');
    const [collectMode, setCollectMode] = useState('Cash');
    const [collectRemarks, setCollectRemarks] = useState('');
    const [collecting, setCollecting] = useState(false);

    // Waive Confirmation Modal States
    const [waiveTarget, setWaiveTarget] = useState(null);
    const [waiveReason, setWaiveReason] = useState('');
    const [waiving, setWaiving] = useState(false);

    // Full Fee History Modal States
    const [historyTarget, setHistoryTarget] = useState(null);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyData, setHistoryData] = useState({ payments: [], clearance: null });

    // Toast
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3600);
    };

    const fetchAlumniList = async () => {
        try {
            setLoading(true);
            const { data: res } = await API.get('/fees/alumni/list');
            setData(res);
        } catch (err) {
            console.error(err);
            triggerToast('Failed to load alumni fee records ❌', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAlumniList();
    }, []);

    const openCollectModal = (stu) => {
        setCollectTarget(stu);
        setCollectAmount(String(stu.remainingDue || ''));
        setCollectMode('Cash');
        setCollectRemarks(`Alumni TC / Pending Dues Clearance (${stu.graduatedSession})`);
    };

    const handleCollectSubmit = async () => {
        if (!collectTarget) return;
        const amt = Number(collectAmount);
        if (!amt || amt <= 0) return triggerToast('Enter a valid ₹ amount! ⚠️', 'error');
        if (amt > collectTarget.remainingDue) {
            return triggerToast(`Max collectible due is ₹${collectTarget.remainingDue.toLocaleString('en-IN')}! ⚠️`, 'error');
        }

        try {
            setCollecting(true);
            const { data: res } = await API.post('/fees/alumni/collect-due', {
                studentId: collectTarget.studentId,
                amountPaid: amt,
                paymentMode: collectMode,
                remarks: collectRemarks
            });
            triggerToast(res.message || 'Alumni due collected! ✅', 'success');
            setCollectTarget(null);
            fetchAlumniList();

            // Finance side par seedha receipt kholna ho toh receipt ID toast/history mein available hai
            if (!isAdmin && res.feeRecord?._id) {
                setTimeout(() => navigate(`/finance/receipt/${res.feeRecord._id}`), 1100);
            }
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Collection failed ❌', 'error');
        } finally {
            setCollecting(false);
        }
    };

    const handleWaiveSubmit = async () => {
        if (!waiveTarget) return;
        try {
            setWaiving(true);
            const { data: res } = await API.post('/fees/alumni/waive-due', {
                studentId: waiveTarget.studentId,
                reason: waiveReason
            });
            triggerToast(res.message || 'Remaining due waived! ✅', 'success');
            setWaiveTarget(null);
            setWaiveReason('');
            fetchAlumniList();
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to waive due ❌', 'error');
        } finally {
            setWaiving(false);
        }
    };

    const openHistoryModal = async (stu) => {
        setHistoryTarget(stu);
        setHistoryLoading(true);
        setHistoryData({ payments: [], clearance: null });
        try {
            const { data: res } = await API.get(`/fees/alumni/history/${stu.studentId}`);
            setHistoryData(res);
        } catch (_) {
            triggerToast('Could not fetch payment history ❌', 'error');
        } finally {
            setHistoryLoading(false);
        }
    };

    const handleWhatsAppReminder = (stu) => {
        if (!stu.phone) {
            return triggerToast(`No phone number saved for ${stu.name} ⚠️`, 'error');
        }
        const cleanPhone = stu.phone.replace(/\D/g, '').slice(-10);
        const msg = `Dear Parent of ${stu.name} (Ex-Class ${stu.lastGrade}, Batch ${stu.graduatedSession}),\n\nGreetings from ${data.schoolName || 'School Administration'}.\nThere is a pending closing fee balance of *₹${(stu.remainingDue || 0).toLocaleString('en-IN')}* on your ward's account.\n\nKindly clear the dues at the school accounts office to complete No-Dues / TC clearance. Ignore if already paid.`;
        window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
    };

    const filteredAlumni = useMemo(() => {
        return (data.alumni || []).filter(stu => {
            const matchStatus = statusFilter === 'ALL' || stu.clearanceStatus === statusFilter;
            const matchSession = sessionFilter === 'ALL' || stu.graduatedSession === sessionFilter;
            const q = searchQuery.toLowerCase().trim();
            if (!q) return matchStatus && matchSession;
            return matchStatus && matchSession && (
                stu.name?.toLowerCase().includes(q) ||
                stu.lastGrade?.toLowerCase().includes(q) ||
                stu.lastEnrollmentNo?.toLowerCase().includes(q) ||
                stu.phone?.toLowerCase().includes(q)
            );
        });
    }, [data, statusFilter, sessionFilter, searchQuery]);

    const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
    const stats = data.stats || {};

    return (
        <div className={`min-h-screen bg-[#F1F5F9] text-slate-800 pb-28 font-sans italic overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}>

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

            {/* CURVED BLUE HEADER */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50" />
                <div className="w-full flex justify-between items-center relative z-10">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="text-center">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Alumni Dues & TC Hub
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1 not-italic flex items-center justify-center gap-1.5">
                            <ShieldCheck size={13} />
                            {isAdmin ? 'Admin Authority' : 'Finance Recovery Desk'} • Graduated & Left Records
                        </p>
                    </div>

                    <button
                        onClick={fetchAlumniList}
                        disabled={loading}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <RefreshCw size={22} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* MAIN CONTENT */}
            <div className="w-full px-4 md:px-10 -mt-12 relative z-20 space-y-6">

                {/* KPI SUMMARY STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 not-italic">
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5]"><GraduationCap size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Alumni / Left</p>
                            <p className="text-2xl font-black text-slate-800">{stats.totalAlumni || 0}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-rose-50 text-rose-500"><AlertTriangle size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Pending Alumni Dues</p>
                            <p className="text-2xl font-black text-rose-500">{formatMoney(stats.totalPendingAmount)}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-600"><Wallet size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Recovered Post-Grad</p>
                            <p className="text-2xl font-black text-emerald-600">{formatMoney(stats.totalRecoveredAmount)}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-indigo-50 text-indigo-600"><CheckCircle2 size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">No-Dues / TC Ready</p>
                            <p className="text-2xl font-black text-indigo-600">
                                {stats.clearedCount || 0} <span className="text-xs text-slate-400">/ {stats.totalAlumni || 0}</span>
                            </p>
                        </div>
                    </div>
                </div>

                {/* FILTER & SEARCH BAR */}
                <div className="bg-white p-4 md:p-5 rounded-[2rem] border border-slate-200/80 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center gap-3 not-italic">
                    <div className="relative flex-1">
                        <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search alumni name, last class, old enrollment ID, or phone..."
                            className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold outline-none focus:border-[#42A5F5]"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {/* Status Filter Pills */}
                        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                            {[
                                { id: 'ALL', label: `All (${stats.totalAlumni || 0})` },
                                { id: 'PENDING', label: `Pending (${stats.pendingCount || 0})` },
                                { id: 'CLEARED', label: `Cleared (${stats.clearedCount || 0})` }
                            ].map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setStatusFilter(tab.id)}
                                    className={`px-3.5 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all ${
                                        statusFilter === tab.id
                                            ? 'bg-[#42A5F5] text-white shadow-sm'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        {/* Batch Session Dropdown */}
                        <select
                            value={sessionFilter}
                            onChange={(e) => setSessionFilter(e.target.value)}
                            className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-black uppercase tracking-wider text-slate-700 outline-none focus:border-[#42A5F5]"
                        >
                            <option value="ALL">All Batches</option>
                            {(data.sessions || []).map(s => <option key={s} value={s}>Batch {s}</option>)}
                        </select>
                    </div>
                </div>

                {/* ALUMNI LIST */}
                {loading ? (
                    <div className="bg-white rounded-[2.5rem] py-24 flex flex-col items-center gap-4">
                        <div className="w-10 h-10 border-4 border-slate-200 border-t-[#42A5F5] rounded-full animate-spin" />
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">Loading Alumni Accounts...</p>
                    </div>
                ) : filteredAlumni.length === 0 ? (
                    <div className="bg-white p-16 rounded-[2.5rem] border border-dashed border-slate-300 text-center space-y-3">
                        <GraduationCap size={48} className="mx-auto text-blue-200" />
                        <h3 className="text-xl font-black text-slate-700">No Matching Alumni Records</h3>
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest not-italic max-w-md mx-auto">
                            Students marked as Graduate / Alumni or Left during Session Upgrade will appear here with their complete fee clearance ledger.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        {filteredAlumni.map(stu => {
                            const isPending = stu.remainingDue > 0;
                            return (
                                <motion.div
                                    key={stu.studentId}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className={`bg-white p-6 rounded-[2.25rem] border shadow-sm space-y-4 transition-all ${
                                        isPending ? 'border-rose-200 hover:border-rose-400' : 'border-slate-200/80 hover:border-emerald-300'
                                    }`}
                                >
                                    {/* Top Identity Row */}
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3.5 min-w-0">
                                            <img
                                                src={stu.avatar}
                                                alt={stu.name}
                                                onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                className="w-13 h-13 w-12 h-12 rounded-2xl object-cover border border-slate-200 shrink-0"
                                            />
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h4 className="text-base font-black text-slate-800 capitalize truncate">
                                                        {stu.name}
                                                    </h4>
                                                    <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#42A5F5] text-[10px] font-black uppercase not-italic">
                                                        Ex-Class {stu.lastGrade}
                                                    </span>
                                                </div>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mt-0.5 not-italic">
                                                    Batch {stu.graduatedSession} • ID: {stu.lastEnrollmentNo}
                                                </p>
                                            </div>
                                        </div>

                                        <span className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 not-italic flex items-center gap-1 ${
                                            isPending
                                                ? 'bg-rose-100 text-rose-600'
                                                : 'bg-emerald-100 text-emerald-700'
                                        }`}>
                                            {isPending ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
                                            {isPending ? 'TC Hold' : 'No-Dues ✓'}
                                        </span>
                                    </div>

                                    {/* Dues Breakdown Grid */}
                                    <div className="grid grid-cols-3 gap-2.5 not-italic">
                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Closing Due</p>
                                            <p className="text-base font-black text-slate-700 mt-0.5">{formatMoney(stu.totalClosingDue)}</p>
                                        </div>
                                        <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                                            <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600">Recovered</p>
                                            <p className="text-base font-black text-emerald-600 mt-0.5">{formatMoney(stu.totalRecovered)}</p>
                                        </div>
                                        <div className={`p-3 rounded-2xl border ${
                                            isPending ? 'bg-rose-50/80 border-rose-100' : 'bg-emerald-50/70 border-emerald-100'
                                        }`}>
                                            <p className={`text-[9px] font-black uppercase tracking-widest ${isPending ? 'text-rose-500' : 'text-emerald-600'}`}>
                                                Remaining
                                            </p>
                                            <p className={`text-base font-black mt-0.5 ${isPending ? 'text-rose-600' : 'text-emerald-600'}`}>
                                                {formatMoney(stu.remainingDue)}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Component Breakdown Pills */}
                                    {stu.totalClosingDue > 0 && (
                                        <div className="flex flex-wrap gap-2 text-[10px] font-black uppercase tracking-wider not-italic">
                                            {stu.closingAcademicDue > 0 && (
                                                <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#42A5F5]">
                                                    Academic: {formatMoney(stu.closingAcademicDue)}
                                                </span>
                                            )}
                                            {stu.closingExtraDue > 0 && (
                                                <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-600">
                                                    Fines/Extra: {formatMoney(stu.closingExtraDue)}
                                                </span>
                                            )}
                                            {stu.closingTransportDue > 0 && (
                                                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-600">
                                                    Bus: {formatMoney(stu.closingTransportDue)}
                                                </span>
                                            )}
                                            {stu.totalWaived > 0 && (
                                                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600">
                                                    Waived: {formatMoney(stu.totalWaived)}
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {stu.waiveReason && (
                                        <p className="text-[11px] font-semibold text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100 not-italic">
                                            Waive Note: {stu.waiveReason}
                                        </p>
                                    )}

                                    {/* Action Buttons */}
                                    <div className="flex flex-wrap items-center gap-2 pt-1 not-italic">
                                        {isPending && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => openCollectModal(stu)}
                                                    className="flex-1 min-w-[130px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white text-[11px] font-black uppercase tracking-wider shadow-sm flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                                                >
                                                    <IndianRupee size={14} /> Collect Due
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => handleWhatsAppReminder(stu)}
                                                    className="py-2.5 px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-500 text-emerald-600 hover:text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                                >
                                                    <MessageCircle size={14} /> Remind
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => { setWaiveTarget(stu); setWaiveReason(''); }}
                                                    className="py-2.5 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-500 text-rose-500 hover:text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                                >
                                                    <Ban size={13} /> Waive
                                                </button>
                                            </>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => openHistoryModal(stu)}
                                            className={`py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#42A5F5] text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 ${!isPending ? 'w-full' : ''}`}
                                        >
                                            <History size={14} /> Fee History & Receipts
                                        </button>
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ================================================================= */}
            {/* COLLECT ALUMNI DUE MODAL                                          */}
            {/* ================================================================= */}
            <AnimatePresence>
                {collectTarget && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => !collecting && setCollectTarget(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 20, opacity: 0 }}
                            className="relative z-10 w-full max-w-md bg-white rounded-[2.5rem] p-7 shadow-2xl border border-slate-200 space-y-5 not-italic"
                        >
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-xl font-black text-slate-800">Collect Alumni Due</h3>
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                                        {collectTarget.name} • Ex-Class {collectTarget.lastGrade}
                                    </p>
                                </div>
                                <button onClick={() => setCollectTarget(null)} className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:bg-rose-500 hover:text-white transition-all">
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-between">
                                <span className="text-xs font-black uppercase tracking-wider text-rose-600">Remaining Balance</span>
                                <span className="text-xl font-black text-rose-600">{formatMoney(collectTarget.remainingDue)}</span>
                            </div>

                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                    Amount Received (₹) *
                                </label>
                                <input
                                    type="number"
                                    min="1"
                                    max={collectTarget.remainingDue}
                                    value={collectAmount}
                                    onChange={(e) => setCollectAmount(e.target.value)}
                                    className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-black text-lg text-slate-800 outline-none focus:border-[#42A5F5]"
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                    Payment Mode
                                </label>
                                <div className="grid grid-cols-2 gap-2.5">
                                    {['Cash', 'Online'].map(mode => (
                                        <button
                                            key={mode}
                                            type="button"
                                            onClick={() => setCollectMode(mode)}
                                            className={`py-3 rounded-xl font-black text-xs uppercase tracking-wider border transition-all ${
                                                collectMode === mode
                                                    ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                            }`}
                                        >
                                            {mode}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                    Remarks / TC Note
                                </label>
                                <input
                                    type="text"
                                    value={collectRemarks}
                                    onChange={(e) => setCollectRemarks(e.target.value)}
                                    className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5]"
                                />
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    disabled={collecting}
                                    onClick={() => setCollectTarget(null)}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-600 font-black uppercase text-xs tracking-wider"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={collecting}
                                    onClick={handleCollectSubmit}
                                    className="flex-[1.6] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-blue-500/25 active:scale-95 transition-all"
                                >
                                    {collecting ? 'Recording...' : 'Confirm & Issue Receipt'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ================================================================= */}
            {/* WAIVE REMAINING DUE MODAL                                         */}
            {/* ================================================================= */}
            <AnimatePresence>
                {waiveTarget && (
                    <div className="fixed inset-0 z-[260] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => !waiving && setWaiveTarget(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 20, opacity: 0 }}
                            className="relative z-10 w-full max-w-sm bg-white rounded-[2.5rem] p-7 shadow-2xl border border-rose-100 text-center space-y-4 not-italic"
                        >
                            <div className="w-16 h-16 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center mx-auto">
                                <Ban size={28} />
                            </div>
                            <h3 className="text-xl font-black text-slate-800 uppercase">Waive Pending Due?</h3>
                            <p className="text-xs font-semibold text-slate-500 leading-relaxed">
                                Mark <strong className="text-slate-800 capitalize">{waiveTarget.name}</strong> as <strong>No-Dues Cleared</strong> by waiving remaining <strong className="text-rose-500">{formatMoney(waiveTarget.remainingDue)}</strong>?
                            </p>
                            <input
                                type="text"
                                value={waiveReason}
                                onChange={(e) => setWaiveReason(e.target.value)}
                                placeholder="Reason (e.g. Approved by Principal for TC)"
                                className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-xs text-slate-700 outline-none focus:border-[#42A5F5]"
                            />
                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    disabled={waiving}
                                    onClick={() => setWaiveTarget(null)}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-600 font-black uppercase text-xs tracking-wider"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={waiving}
                                    onClick={handleWaiveSubmit}
                                    className="flex-1 py-3.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-rose-500/25 active:scale-95 transition-all"
                                >
                                    {waiving ? 'Waiving...' : 'Yes, Waive'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ================================================================= */}
            {/* FULL ALUMNI PAYMENT HISTORY & RECEIPTS MODAL                      */}
            {/* ================================================================= */}
            <AnimatePresence>
                {historyTarget && (
                    <div className="fixed inset-0 z-[255] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setHistoryTarget(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.94, y: 20, opacity: 0 }}
                            className="relative z-10 w-full max-w-xl max-h-[85vh] bg-white rounded-[2.5rem] shadow-2xl border border-slate-200 flex flex-col overflow-hidden not-italic"
                        >
                            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between shrink-0">
                                <div>
                                    <h3 className="text-lg font-black text-slate-800 capitalize">
                                        {historyTarget.name} — Fee Ledger
                                    </h3>
                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                                        Ex-Class {historyTarget.lastGrade} • Batch {historyTarget.graduatedSession}
                                    </p>
                                </div>
                                <button onClick={() => setHistoryTarget(null)} className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:bg-rose-500 hover:text-white transition-all">
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-6 overflow-y-auto space-y-3">
                                {historyLoading ? (
                                    <div className="py-16 flex justify-center">
                                        <div className="w-8 h-8 border-4 border-slate-200 border-t-[#42A5F5] rounded-full animate-spin" />
                                    </div>
                                ) : (historyData.payments || []).length === 0 ? (
                                    <div className="py-14 text-center text-slate-400">
                                        <Clock size={36} className="mx-auto mb-2 opacity-40" />
                                        <p className="text-xs font-black uppercase tracking-widest">No Verified Payments Logged</p>
                                    </div>
                                ) : (
                                    historyData.payments.map(p => (
                                        <div key={p._id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-xs font-black text-slate-800">{p.feeCategory}</span>
                                                    <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#42A5F5] text-[9px] font-black uppercase">
                                                        {p.session}
                                                    </span>
                                                    <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[9px] font-black uppercase">
                                                        {p.paymentMode}
                                                    </span>
                                                </div>
                                                <p className="text-[10px] font-bold text-slate-400 mt-1">
                                                    {new Date(p.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                    {p.remarks ? ` • ${p.remarks}` : ''}
                                                </p>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-base font-black text-emerald-600">+{formatMoney(p.amountPaid)}</p>
                                                <button
                                                    type="button"
                                                    onClick={() => navigate(`/finance/receipt/${p._id}`)}
                                                    className="text-[10px] font-black uppercase text-[#42A5F5] hover:underline inline-flex items-center gap-1 mt-0.5"
                                                >
                                                    Receipt <ExternalLink size={10} />
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AlumniDues;