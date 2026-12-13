import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    ArrowLeft, CheckCircle2, AlertCircle, History, Bus, MapPin, Calendar,
    ChevronDown, RefreshCw, ShieldCheck, Receipt, Phone, User, Award,
    PlusCircle, Percent, BookOpen, ChevronRight, ExternalLink, Wallet
} from 'lucide-react';
import API from '../../api';
import Loader from '../../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';

const TransportLedger = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const dropdownRef = useRef(null);

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    const [audit, setAudit] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [modeFilter, setModeFilter] = useState('ALL');

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    useEffect(() => {
        const handleOutside = (e) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    const fetchAudit = async (sessionOverride = null) => {
        try {
            setLoading(true);
            let targetSess = sessionOverride || activeSession;

            if (!targetSess) {
                const sessionRes = await API.get('/users/general/session-info');
                targetSess = sessionRes.data.activeSession;
                setActiveSession(targetSess);
                setAvailableSessions(sessionRes.data.allAvailableSessions || [targetSess]);
            }

            const { data } = await API.get(`/fees/audit-transport/${id}?session=${encodeURIComponent(targetSess)}`);
            setAudit(data);
        } catch (err) {
            console.error('Transport ledger decrypt error', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAudit();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    const { totalSessionPaid, totalTxnCount, availableModes, filteredHistoryEntries } = useMemo(() => {
        const histObj = audit?.paymentHistory || {};
        let paidSum = 0;
        let count = 0;
        const modeSet = new Set();

        Object.values(histObj).forEach((records) => {
            (records || []).forEach((r) => {
                paidSum += Number(r.amount) || 0;
                count += 1;
                if (r.mode) modeSet.add(r.mode);
            });
        });

        const filteredEntries = Object.entries(histObj)
            .map(([monthYear, records]) => {
                const list = (records || []).filter((r) =>
                    modeFilter === 'ALL' ? true : String(r.mode || '').toLowerCase() === modeFilter.toLowerCase()
                );
                return [monthYear, list];
            })
            .filter(([, list]) => list.length > 0);

        return {
            totalSessionPaid: paidSum,
            totalTxnCount: count,
            availableModes: ['ALL', ...Array.from(modeSet)],
            filteredHistoryEntries: filteredEntries
        };
    }, [audit, modeFilter]);

    if (loading) return <Loader />;

    if (!audit) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-[#F1F5F9] p-6">
                <AlertCircle size={52} className="text-rose-400 mb-4" />
                <p className="text-sm font-black uppercase tracking-widest text-slate-500">
                    Transport Ledger Data Not Found
                </p>
                <button
                    type="button"
                    onClick={() => navigate(-1)}
                    className="mt-5 px-6 py-3 bg-amber-500 text-white rounded-2xl font-black text-xs uppercase tracking-wider active:scale-95"
                >
                    Go Back
                </button>
            </div>
        );
    }

    const pendingDue = Number(audit?.grandTotal) || 0;
    const advanceBalance = Number(audit?.advanceBalance) || 0;
    const monthlyRate = Number(audit?.monthlyRate) || 0;
    const baseMonthlyRate = Number(audit?.baseMonthlyRate) || 0;
    const isFeesDone = pendingDue <= 0;
    const isBusRemoved = String(audit?.routeName || '').toLowerCase().includes('removed') ||
        String(audit?.routeName || '').toLowerCase().includes('not assigned');
    const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

    return (
        <div
            className={`min-h-screen bg-[#F1F5F9] text-slate-800 pb-28 font-sans italic overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}
        >
            {/* FULL-WIDTH CURVED AMBER HEADER */}
            <div className="bg-gradient-to-br from-amber-500 via-amber-500 to-orange-500 text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-visible">
                <div className="absolute inset-0 bg-gradient-to-t from-orange-600/30 to-transparent pointer-events-none rounded-b-[4rem]" />

                <div className="w-full flex flex-wrap justify-between items-center gap-4 relative z-40">
                    {/* Back */}
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    {/* Center Title */}
                    <div className="text-center flex-1 min-w-[220px]">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize truncate">
                            {audit?.student?.name || 'Transport Ledger'}
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-100 mt-1.5 not-italic flex flex-wrap items-center justify-center gap-2">
                            <span className="inline-flex items-center gap-1">
                                <ShieldCheck size={13} /> {isAdmin ? 'Admin Bus Audit' : 'Finance Transport Ledger'}
                            </span>
                            <span>•</span>
                            <span>Class {audit?.student?.grade || 'N/A'}</span>
                            <span>•</span>
                            <span>ID: {audit?.student?.enrollmentNo || audit?.student?.admissionNo || 'N/A'}</span>
                        </p>
                    </div>

                    {/* Session Dropdown + Refresh */}
                    <div className="flex items-center gap-2.5 not-italic" ref={dropdownRef}>
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                className="flex items-center gap-2 px-4 py-3 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-white text-xs font-black uppercase tracking-wider transition-all active:scale-95"
                            >
                                <History size={15} />
                                <span>{activeSession || 'Session'}</span>
                                <ChevronDown size={15} className={`transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isDropdownOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        className="absolute top-full right-0 mt-2 w-44 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-[200]"
                                    >
                                        {availableSessions.map((session) => (
                                            <button
                                                key={session}
                                                type="button"
                                                onClick={() => {
                                                    setActiveSession(session);
                                                    setIsDropdownOpen(false);
                                                    setModeFilter('ALL');
                                                    fetchAudit(session);
                                                }}
                                                className={`w-full px-4 py-3 text-left text-xs font-black transition-all flex items-center justify-between ${
                                                    activeSession === session
                                                        ? 'bg-amber-500 text-white'
                                                        : 'text-slate-700 hover:bg-amber-50'
                                                }`}
                                            >
                                                <span>{session}</span>
                                                {activeSession === session && <CheckCircle2 size={14} />}
                                            </button>
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        <button
                            type="button"
                            onClick={() => fetchAudit(activeSession)}
                            title="Refresh Transport Ledger"
                            className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                        >
                            <RefreshCw size={20} />
                        </button>
                    </div>
                </div>
            </div>

            {/* FULL-WIDTH MAIN CONTENT */}
            <div className="w-full px-4 md:px-10 -mt-12 relative z-20 space-y-6 not-italic">

                {/* ARCHIVED SESSION BANNER */}
                {audit?.isActiveSession === false && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-800 px-5 py-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold shadow-sm">
                        <div className="flex items-center gap-2">
                            <History size={16} className="text-amber-600 shrink-0" />
                            <span>
                                Viewing archived transport session <strong className="font-black">{audit.targetSession}</strong> (Time-frozen record).
                            </span>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-amber-200/70 text-[10px] font-black uppercase">Read-Only</span>
                    </div>
                )}

                {/* 4-COLUMN EXECUTIVE TRANSPORT KPI STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* KPI 1: Pending Transport Dues / Cleared */}
                    <div className={`p-6 rounded-[2rem] border shadow-sm flex items-center justify-between gap-4 ${
                        isFeesDone
                            ? 'bg-emerald-500 text-white border-emerald-400'
                            : 'bg-white border-rose-200'
                    }`}>
                        <div>
                            <p className={`text-[10px] font-black uppercase tracking-widest ${isFeesDone ? 'text-emerald-100' : 'text-slate-400'}`}>
                                {isFeesDone ? (advanceBalance > 0 ? 'Cleared • Surplus Credit' : 'Transport Status') : 'Pending Bus Dues'}
                            </p>
                            <p className={`text-3xl font-black tracking-tight mt-1 ${isFeesDone ? 'text-white' : 'text-rose-600'}`}>
                                {isFeesDone ? (advanceBalance > 0 ? `+ ${formatMoney(advanceBalance)}` : '₹0') : formatMoney(pendingDue)}
                            </p>
                            <p className={`text-[11px] font-bold mt-1 ${isFeesDone ? 'text-emerald-100' : 'text-rose-500'}`}>
                                {isFeesDone ? 'Transport Clear ✅' : 'Dues Pending'}
                            </p>
                        </div>
                        <div className={`p-3.5 rounded-2xl ${isFeesDone ? 'bg-white/20 text-white' : 'bg-rose-50 text-rose-500'}`}>
                            {isFeesDone ? <CheckCircle2 size={24} /> : <AlertCircle size={24} />}
                        </div>
                    </div>

                    {/* KPI 2: Monthly Bus Rate */}
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-4">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                Monthly Bus Tariff
                            </p>
                            <p className="text-3xl font-black tracking-tight text-amber-600 mt-1">
                                {formatMoney(monthlyRate)}
                                <span className="text-xs font-bold text-slate-400">/mo</span>
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-1">
                                {audit?.concessionInfo
                                    ? `Standard: ${formatMoney(baseMonthlyRate)}/mo`
                                    : 'Includes exempt-month rules'}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-amber-50 text-amber-500">
                            <Bus size={24} />
                        </div>
                    </div>

                    {/* KPI 3: Assigned Route & Stop */}
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-4">
                        <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                Assigned Route
                            </p>
                            <p className={`text-lg font-black truncate mt-1 capitalize ${isBusRemoved ? 'text-slate-500' : 'text-slate-800'}`}>
                                {audit?.routeName || 'Not Assigned'}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 truncate mt-1">
                                Stop: {audit?.stopName || 'N/A'}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-orange-50 text-orange-500 shrink-0">
                            <MapPin size={24} />
                        </div>
                    </div>

                    {/* KPI 4: Collected in Session */}
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-4">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                Collected ({audit?.targetSession})
                            </p>
                            <p className="text-3xl font-black tracking-tight text-emerald-600 mt-1">
                                {formatMoney(totalSessionPaid)}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-1">
                                {totalTxnCount} Verified Receipt{totalTxnCount === 1 ? '' : 's'}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-600">
                            <Wallet size={24} />
                        </div>
                    </div>
                </div>

                {/* MAIN 12-COLUMN WORKSPACE */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT COLUMN (4 COLS): ROUTE DOSSIER + QUICK ACTIONS */}
                    <div className="lg:col-span-4 space-y-6">

                        {/* 1. STUDENT & TRANSPORT PROFILE */}
                        <div className="bg-white p-6 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-4">
                            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-600">
                                        <User size={20} />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-black uppercase tracking-wide text-slate-800 italic">
                                            Bus Pass Profile
                                        </h2>
                                        <p className="text-[11px] font-bold text-slate-400">
                                            Session {audit?.targetSession}
                                        </p>
                                    </div>
                                </div>
                                <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                    isFeesDone ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600'
                                }`}>
                                    {isFeesDone ? 'Clear' : 'Pending'}
                                </span>
                            </div>

                            <div className="grid grid-cols-2 gap-3 text-xs">
                                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                    <p className="text-[10px] font-black uppercase text-slate-400">Admission No</p>
                                    <p className="font-black text-slate-800 mt-0.5">{audit?.student?.admissionNo || 'N/A'}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                    <p className="text-[10px] font-black uppercase text-slate-400">Enrollment No</p>
                                    <p className="font-black text-slate-800 mt-0.5">{audit?.student?.enrollmentNo || 'N/A'}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                    <p className="text-[10px] font-black uppercase text-slate-400">Father&apos;s Name</p>
                                    <p className="font-black text-slate-800 capitalize mt-0.5 truncate">{audit?.student?.fatherName || 'N/A'}</p>
                                </div>
                                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                    <p className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                                        <Phone size={10} /> Contact
                                    </p>
                                    <p className="font-black text-slate-800 mt-0.5">{audit?.student?.phone || 'N/A'}</p>
                                </div>
                            </div>

                            {/* Route & Stop Card */}
                            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex items-center gap-3.5">
                                <div className="p-3 rounded-xl bg-amber-500 text-white shrink-0">
                                    <Bus size={18} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-amber-700">
                                        Route &amp; Pickup Stop
                                    </p>
                                    <p className="text-sm font-black text-slate-800 capitalize truncate">
                                        {audit?.routeName} • {audit?.stopName}
                                    </p>
                                </div>
                            </div>

                            {/* Active Transport Concession Badge */}
                            {audit?.concessionInfo && (
                                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1">
                                    <div className="flex items-center gap-2 text-emerald-700 font-black text-xs uppercase">
                                        <Award size={15} /> {audit.concessionInfo.category} Active
                                    </div>
                                    <p className="text-xs font-bold text-emerald-700/90">
                                        Bus Fee: <span className="line-through opacity-60">{formatMoney(baseMonthlyRate)}</span> → <strong className="font-black">{formatMoney(monthlyRate)}/mo</strong>
                                    </p>
                                    {audit.concessionInfo.remarks && (
                                        <p className="text-[11px] font-semibold text-emerald-700/75">
                                            Note: {audit.concessionInfo.remarks}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* 2. FINANCE QUICK CONTROLS */}
                        <div className="bg-white p-6 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-3">
                            <h2 className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1 mb-1">
                                Transport Quick Actions
                            </h2>

                            <button
                                type="button"
                                onClick={() => navigate('/finance/add-payment')}
                                className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white flex items-center justify-between shadow-md shadow-amber-500/20 hover:brightness-105 active:scale-[0.98] transition-all"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="p-2 rounded-xl bg-white/20"><PlusCircle size={18} /></div>
                                    <div className="text-left">
                                        <p className="text-xs font-black uppercase tracking-wider">Collect Transport Fee</p>
                                        <p className="text-[11px] font-semibold text-amber-100">Record Cash, UPI QR, Bank or Cheque</p>
                                    </div>
                                </div>
                                <ChevronRight size={18} />
                            </button>

                            <button
                                type="button"
                                onClick={() => navigate(`/finance/concessions?studentId=${id}`)}
                                className={`w-full p-3.5 rounded-2xl border flex items-center justify-between transition-all active:scale-[0.98] ${
                                    audit?.concessionInfo
                                        ? 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400'
                                        : 'bg-slate-50 border-slate-200/80 hover:border-amber-400 hover:bg-white'
                                }`}
                            >
                                <div className="flex items-center gap-3">
                                    <div className={`p-2 rounded-xl ${audit?.concessionInfo ? 'bg-emerald-500 text-white' : 'bg-amber-100 text-amber-600'}`}>
                                        <Percent size={17} />
                                    </div>
                                    <div className="text-left">
                                        <p className="text-xs font-black uppercase text-slate-800">
                                            {audit?.concessionInfo ? 'Edit Bus Discount' : 'Grant Bus Concession'}
                                        </p>
                                        <p className="text-[11px] font-semibold text-slate-500">
                                            {audit?.concessionInfo ? `${audit.concessionInfo.category} active` : 'Set % off, fixed discount, or custom ₹'}
                                        </p>
                                    </div>
                                </div>
                                <ChevronRight size={17} className="text-slate-400" />
                            </button>

                            <button
                                type="button"
                                onClick={() => navigate(`/finance/student-ledger/${id}`)}
                                className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-[#42A5F5] hover:bg-white flex items-center justify-between transition-all active:scale-[0.98]"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="p-2 rounded-xl bg-blue-100 text-[#42A5F5]"><BookOpen size={17} /></div>
                                    <div className="text-left">
                                        <p className="text-xs font-black uppercase text-slate-800">Academic Fee Ledger</p>
                                        <p className="text-[11px] font-semibold text-slate-500">Switch to tuition, annual &amp; fines audit</p>
                                    </div>
                                </div>
                                <ChevronRight size={17} className="text-slate-400" />
                            </button>
                        </div>
                    </div>

                    {/* RIGHT COLUMN (8 COLS): VERIFIED TRANSPORT PAYMENT STATEMENT */}
                    <div className="lg:col-span-8">
                        <div className="bg-white p-6 md:p-7 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-6">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-600">
                                        <Receipt size={20} />
                                    </div>
                                    <div>
                                        <h2 className="text-lg font-black text-slate-800 uppercase italic">
                                            Verified Transport Statement
                                        </h2>
                                        <p className="text-xs font-semibold text-slate-400">
                                            All confirmed bus fee receipts in session {audit?.targetSession}
                                        </p>
                                    </div>
                                </div>

                                {availableModes.length > 2 && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {availableModes.map((m) => (
                                            <button
                                                key={m}
                                                type="button"
                                                onClick={() => setModeFilter(m)}
                                                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                                                    modeFilter === m
                                                        ? 'bg-amber-500 text-white border-amber-500'
                                                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:border-amber-400'
                                                }`}
                                            >
                                                {m}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {filteredHistoryEntries.length > 0 ? (
                                <div className="space-y-6">
                                    {filteredHistoryEntries.map(([monthYear, records]) => {
                                        const monthSubtotal = records.reduce((s, r) => s + (Number(r.amount) || 0), 0);
                                        return (
                                            <div key={monthYear} className="space-y-3">
                                                <div className="flex items-center justify-between gap-3 px-2">
                                                    <span className="text-xs font-black uppercase tracking-widest text-amber-600">
                                                        {monthYear}
                                                    </span>
                                                    <div className="h-[1px] flex-1 bg-slate-100" />
                                                    <span className="text-xs font-black text-slate-500">
                                                        Subtotal: {formatMoney(monthSubtotal)}
                                                    </span>
                                                </div>

                                                <div className="space-y-2.5">
                                                    {records.map((h, idx) => (
                                                        <div
                                                            key={h.id || idx}
                                                            className="p-4 rounded-2xl bg-slate-50 hover:bg-amber-50/40 border border-slate-200/70 hover:border-amber-400/70 flex flex-wrap items-center justify-between gap-4 transition-all"
                                                        >
                                                            <div className="flex items-center gap-3.5 min-w-[200px] flex-1">
                                                                <div className="p-3 rounded-xl bg-white border border-slate-200/80 text-amber-500 shrink-0">
                                                                    <Bus size={18} />
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <p className="text-sm font-black text-slate-800 capitalize truncate">
                                                                        {h.category?.toLowerCase() || 'Transport monthly fee'}
                                                                    </p>
                                                                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-bold text-slate-400">
                                                                        <span className="inline-flex items-center gap-1">
                                                                            <Calendar size={11} />
                                                                            {new Date(h.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                                        </span>
                                                                        <span>•</span>
                                                                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 uppercase text-[10px] font-black">
                                                                            {h.mode || 'Cash'}
                                                                        </span>
                                                                        {h.id && (
                                                                            <span className="uppercase text-[10px]">
                                                                                #REC-{String(h.id).slice(-6).toUpperCase()}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            <div className="flex items-center gap-4 ml-auto">
                                                                <div className="text-right">
                                                                    <p className="text-lg font-black text-emerald-600">
                                                                        + {formatMoney(h.amount)}
                                                                    </p>
                                                                    <p className="text-[10px] font-black uppercase text-emerald-500/80">
                                                                        Verified
                                                                    </p>
                                                                </div>

                                                                {h.id && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => navigate(`/finance/receipt/${h.id}`)}
                                                                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-500 text-amber-600 hover:text-white border border-slate-200 hover:border-amber-500 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                                                    >
                                                                        <ExternalLink size={13} /> Slip
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="text-center py-16 bg-slate-50 rounded-3xl border border-dashed border-slate-200 space-y-2">
                                    <Bus size={40} className="mx-auto text-slate-300" />
                                    <p className="text-sm font-black text-slate-500">
                                        {modeFilter === 'ALL' ? 'No Transport Payments Logged Yet' : `No ${modeFilter} Transport Payments Found`}
                                    </p>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Bus fees recorded at the counter or verified online will appear here.
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                </div>
            </div>
        </div>
    );
};

export default TransportLedger;