import React, { useState, useEffect, useRef } from 'react';
import {
    Wallet, Users, Clock, IndianRupee, TrendingUp, Plus, ArrowRight,
    Zap, CheckCircle, Layers, ShieldCheck, Megaphone, History,
    ChevronDown, Percent, Award, FileText, Sparkles, ArrowUpRight, Receipt, GraduationCap
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import API from '../../api';

const FinanceDashboard = ({ searchQuery = '' }) => {
    const [stats, setStats] = useState({
        collectedToday: 0,
        collectedMonth: 0,
        recentPayments: [],
        pendingCount: 0
    });
    const [concessionSummary, setConcessionSummary] = useState({
        totalStudents: 0,
        totalMonthlyWaived: 0
    });
    const [showAllSlips, setShowAllSlips] = useState(false);
    const [newPaymentAlert, setNewPaymentAlert] = useState(null);

    const navigate = useNavigate();
    const user = JSON.parse(localStorage.getItem('user')) || {};

    // Session States
    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);
    const sessionDropdownRef = useRef(null);
    const latestPaymentIdRef = useRef(null);

    const todayFormatted = new Date().toLocaleDateString('en-IN', {
        weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
    });

    // Outside click for session dropdown
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (sessionDropdownRef.current && !sessionDropdownRef.current.contains(e.target)) {
                setIsSessionDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        const initSession = async () => {
            try {
                const sessionRes = await API.get('/users/general/session-info');
                const sess = sessionRes.data.activeSession;
                setActiveSession(sess);
                setAvailableSessions(sessionRes.data.allAvailableSessions || [sess]);
                fetchStats(sess);
            } catch (e) {
                console.log(e);
            }
        };
        initSession();
    }, []);

    const fetchStats = async (sessionParam = activeSession) => {
        if (!sessionParam) return;
        try {
            const [{ data }, { data: summaryData }] = await Promise.all([
                API.get('/users/finance/stats'),
                API.get(`/fees/reports/summary?session=${sessionParam}`)
            ]);

            const historyList = summaryData.history || [];

            if (latestPaymentIdRef.current && historyList.length > 0) {
                const latestNewId = historyList[0]._id;
                if (latestNewId !== latestPaymentIdRef.current) {
                    setNewPaymentAlert({
                        studentName: historyList[0].student?.name,
                        grade: historyList[0].student?.grade,
                        amount: historyList[0].amountPaid
                    });
                    setTimeout(() => setNewPaymentAlert(null), 7000);
                }
            }

            if (historyList.length > 0) {
                latestPaymentIdRef.current = historyList[0]._id;
            }

            setStats({
                ...data,
                recentPayments: historyList.map(p => ({
                    _id: p._id,
                    studentName: p.student?.name || 'Unknown',
                    grade: p.student?.grade || 'N/A',
                    amount: p.amountPaid,
                    paymentMode: p.paymentMode,
                    feeType: p.feeType || 'Academic',
                    date: new Date(p.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
                    time: new Date(p.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                }))
            });

            // Live Concessions & Scholarships count (Isolated try/catch so it never blocks main stats)
            try {
                const { data: concRes } = await API.get(`/fees/concessions/list?session=${sessionParam}`);
                if (concRes?.stats) {
                    setConcessionSummary({
                        totalStudents: concRes.stats.totalStudents || 0,
                        totalMonthlyWaived: concRes.stats.totalMonthlyWaived || 0
                    });
                }
            } catch (concErr) {
                // Silent fallback if concessions endpoint isn't initialized yet
            }
        } catch (err) {
            console.error("Stats sync error:", err);
        }
    };

    useEffect(() => {
        if (!activeSession) return;
        const interval = setInterval(() => fetchStats(activeSession), 10000);
        return () => clearInterval(interval);
    }, [activeSession]);

    // Finance Control Center Modules
    const financeModules = [
        {
            label: "Collect Fee Payment",
            subtitle: "Cash / UPI entry & instant receipt",
            tag: "Counter",
            icon: <Wallet size={22} />,
            accent: "bg-blue-50 text-[#42A5F5] group-hover:bg-[#42A5F5] group-hover:text-white",
            path: '/finance/add-payment'
        },
        {
            label: "Discounts & Scholarships",
            subtitle: concessionSummary.totalStudents > 0
                ? `${concessionSummary.totalStudents} active • ₹${concessionSummary.totalMonthlyWaived.toLocaleString('en-IN')}/mo waived`
                : "Grant % off, fixed discount or custom fee",
            tag: "Concessions",
            highlight: true,
            icon: <Percent size={22} />,
            accent: "bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white",
            path: '/finance/concessions'
        },
        {
            label: "Extra Charges & Fines",
            subtitle: "ID cards, class fees & student fines",
            tag: "Ad-Hoc",
            icon: <Receipt size={22} />,
            accent: "bg-rose-50 text-rose-500 group-hover:bg-rose-500 group-hover:text-white",
            path: '/finance/extra-charges'
        },
        {
            label: "Alumni Dues & TC",
            subtitle: "Recover passed-out student dues",
            tag: "Clearance",
            icon: <GraduationCap size={22} />,
            accent: "bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white",
            path: '/finance/alumni-dues'
        },
        {
            label: "Students Fees Tracker",
            subtitle: "Class-wise ledgers & pending dues",
            tag: "Ledgers",
            icon: <Users size={22} />,
            accent: "bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white",
            path: '/finance/fees-tracker'
        },
        {
            label: "Class Fee Structure",
            subtitle: "Configure monthly & one-time heads",
            tag: "Setup",
            icon: <Layers size={22} />,
            accent: "bg-indigo-50 text-indigo-600 group-hover:bg-indigo-500 group-hover:text-white",
            path: '/finance/fee-setup'
        },
        {
            label: "Online Payments & UPI",
            subtitle: "Verify screenshots & configure QR",
            tag: "Gateway",
            badgeCount: stats.pendingCount || 0,
            icon: <ShieldCheck size={22} />,
            accent: "bg-teal-50 text-teal-600 group-hover:bg-teal-500 group-hover:text-white",
            path: '/finance/gateway'
        },
        {
            label: "Fee Reports & Analytics",
            subtitle: "Class-wise summary & audit trail",
            tag: "Reports",
            icon: <FileText size={22} />,
            accent: "bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white",
            path: '/finance/reports'
        },
        {
            label: "Fees Notice Hub",
            subtitle: "Broadcast fee alerts to students",
            tag: "Notices",
            icon: <Megaphone size={22} />,
            accent: "bg-rose-50 text-rose-500 group-hover:bg-rose-500 group-hover:text-white",
            path: '/finance/fees-notice'
        }
    ];

    const filteredModules = financeModules.filter(m =>
        m.label.toLowerCase().includes((searchQuery || '').toLowerCase()) ||
        m.subtitle.toLowerCase().includes((searchQuery || '').toLowerCase())
    );

    return (
        <div className="min-h-screen bg-[#F4F7FB] text-slate-800 font-sans pb-24">

            {/* FLOATING INCOMING PAYMENT NOTIFICATION */}
            <AnimatePresence>
                {newPaymentAlert && (
                    <motion.div
                        initial={{ y: -100, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -100, opacity: 0 }}
                        className="fixed top-6 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-md bg-white border-2 border-[#42A5F5] p-5 rounded-[2rem] shadow-2xl backdrop-blur-xl flex items-center gap-4"
                    >
                        <div className="p-3 bg-[#42A5F5] rounded-2xl text-white animate-pulse">
                            <Zap size={20} fill="white" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <h4 className="text-[10px] font-black uppercase tracking-widest text-[#42A5F5] mb-0.5">
                                Incoming Online Payment
                            </h4>
                            <p className="text-sm font-black text-slate-700 truncate capitalize">
                                {newPaymentAlert.studentName}
                            </p>
                            <p className="text-[11px] text-slate-400 font-bold capitalize">
                                Class {newPaymentAlert.grade} • Received now
                            </p>
                        </div>
                        <div className="text-right shrink-0">
                            <p className="text-base font-black text-slate-800 italic">
                                ₹{Number(newPaymentAlert.amount || 0).toLocaleString('en-IN')}
                            </p>
                            <div className="flex items-center justify-end gap-1 text-[9px] text-emerald-500 font-black uppercase">
                                <CheckCircle size={10} /> Verified
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* MAIN DESKTOP CONTAINER */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 space-y-6">

                {/* ==================== EXECUTIVE HERO BANNER ==================== */}
                <div className="bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#0E3A66] rounded-[2.25rem] p-6 md:p-8 text-white relative shadow-2xl shadow-slate-900/10 border border-slate-700/60">
                    {/* Ambient Glow */}
                    <div className="absolute -top-12 right-8 w-64 h-64 bg-[#42A5F5]/20 rounded-full blur-3xl pointer-events-none" />
                    <div className="absolute right-8 bottom-4 opacity-[0.07] pointer-events-none hidden md:block">
                        <IndianRupee size={135} />
                    </div>

                    <div className="relative z-20 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                        <div>
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-black uppercase tracking-widest text-blue-200 mb-3">
                                <Sparkles size={11} className="text-[#42A5F5]" />
                                Finance Command Desk • {todayFormatted}
                            </div>
                            <h1 className="text-2xl sm:text-3xl md:text-4xl font-black italic tracking-tight capitalize leading-tight">
                                Welcome, {user?.name || 'Accountant'}
                            </h1>
                            <p className="text-xs sm:text-sm font-semibold text-blue-200/85 mt-1.5 max-w-xl">
                                Manage fee collections, student concessions & scholarships, class structures, and live UPI verifications from one desk.
                            </p>
                        </div>

                        {/* Right Controls: Session Dropdown + Primary Actions */}
                        <div className="flex flex-wrap items-center gap-3">
                            {/* Session Switcher */}
                            <div className="relative" ref={sessionDropdownRef}>
                                <button
                                    onClick={() => setIsSessionDropdownOpen(!isSessionDropdownOpen)}
                                    className="flex items-center gap-2 px-4 py-3 bg-white/10 hover:bg-white/20 border border-white/20 rounded-2xl backdrop-blur-md text-xs font-black tracking-widest uppercase transition-all active:scale-95"
                                >
                                    <History size={14} className="text-[#42A5F5]" />
                                    <span>{activeSession || 'Loading...'}</span>
                                    <ChevronDown size={14} className={`transition-transform ${isSessionDropdownOpen ? 'rotate-180' : ''}`} />
                                </button>

                                <AnimatePresence>
                                    {isSessionDropdownOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                            className="absolute top-full mt-2 w-44 right-0 bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden z-[100] p-1.5"
                                        >
                                            {availableSessions.map((session) => (
                                                <div
                                                    key={session}
                                                    onClick={() => {
                                                        setActiveSession(session);
                                                        setIsSessionDropdownOpen(false);
                                                        latestPaymentIdRef.current = null;
                                                        fetchStats(session);
                                                    }}
                                                    className={`px-4 py-2.5 rounded-xl cursor-pointer text-center text-xs font-black tracking-wider transition-all ${
                                                        activeSession === session
                                                            ? 'bg-[#42A5F5] text-white'
                                                            : 'text-slate-600 hover:bg-blue-50'
                                                    }`}
                                                >
                                                    {session}
                                                </div>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>

                            <button
                                onClick={() => navigate('/finance/concessions')}
                                className="px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-black uppercase tracking-wider text-xs shadow-lg shadow-emerald-500/25 flex items-center gap-2 active:scale-95 transition-all"
                            >
                                <Percent size={15} /> Grant Discount
                            </button>

                            <button
                                onClick={() => navigate('/finance/add-payment')}
                                className="px-5 py-3 rounded-2xl bg-[#42A5F5] hover:bg-blue-500 text-white font-black uppercase tracking-wider text-xs shadow-lg shadow-blue-500/30 flex items-center gap-2 active:scale-95 transition-all"
                            >
                                <Plus size={16} strokeWidth={3} /> Collect Fee
                            </button>
                        </div>
                    </div>
                </div>

                {/* ==================== TOP 4 LIVE KPI CARDS ==================== */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* KPI 1: Today's Collection */}
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/finance/add-payment')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.75rem] border border-slate-200/80 hover:border-[#42A5F5] shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="w-13 h-13 p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5] shrink-0">
                                <Wallet size={24} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Today's Collection</p>
                                <h3 className="text-2xl font-black text-slate-800 leading-tight mt-0.5 truncate">
                                    ₹{(stats.collectedToday || 0).toLocaleString('en-IN')}
                                </h3>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-[#42A5F5] shrink-0 transition-colors" />
                    </motion.div>

                    {/* KPI 2: Monthly Collection */}
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/finance/reports')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.75rem] border border-slate-200/80 hover:border-emerald-400 shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="w-13 h-13 p-3.5 rounded-2xl bg-emerald-50 text-emerald-600 shrink-0">
                                <TrendingUp size={24} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Monthly Collection</p>
                                <h3 className="text-2xl font-black text-slate-800 leading-tight mt-0.5 truncate">
                                    ₹{(stats.collectedMonth || 0).toLocaleString('en-IN')}
                                </h3>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-emerald-500 shrink-0 transition-colors" />
                    </motion.div>

                    {/* KPI 3: Active Discounts & Scholarships */}
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/finance/concessions')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.75rem] border border-slate-200/80 hover:border-emerald-400 shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="w-13 h-13 p-3.5 rounded-2xl bg-teal-50 text-teal-600 shrink-0">
                                <Award size={24} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Active Discounts</p>
                                <h3 className="text-2xl font-black text-slate-800 leading-tight mt-0.5">
                                    {concessionSummary.totalStudents}{' '}
                                    <span className="text-xs font-bold text-emerald-600">
                                        {concessionSummary.totalMonthlyWaived > 0
                                            ? `(₹${concessionSummary.totalMonthlyWaived.toLocaleString('en-IN')}/mo)`
                                            : 'Students'}
                                    </span>
                                </h3>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-teal-500 shrink-0 transition-colors" />
                    </motion.div>

                    {/* KPI 4: Pending UPI Verifications */}
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/finance/gateway')}
                        className={`cursor-pointer group bg-white p-5 rounded-[1.75rem] border shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3 ${
                            (stats.pendingCount || 0) > 0
                                ? 'border-rose-200 hover:border-rose-400'
                                : 'border-slate-200/80 hover:border-[#42A5F5]'
                        }`}
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className={`w-13 h-13 p-3.5 rounded-2xl shrink-0 relative ${
                                (stats.pendingCount || 0) > 0 ? 'bg-rose-50 text-rose-500' : 'bg-slate-100 text-slate-500'
                            }`}>
                                <ShieldCheck size={24} />
                                {(stats.pendingCount || 0) > 0 && (
                                    <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                                )}
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Pending Approvals</p>
                                <h3 className={`text-2xl font-black leading-tight mt-0.5 ${
                                    (stats.pendingCount || 0) > 0 ? 'text-rose-500' : 'text-slate-800'
                                }`}>
                                    {stats.pendingCount || 0}
                                </h3>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-rose-500 shrink-0 transition-colors" />
                    </motion.div>
                </div>

                {/* ==================== MAIN DESKTOP 2-PANEL WORKSPACE ==================== */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT PANEL (7 COLS): FINANCE COMMAND MODULES */}
                    <div className="lg:col-span-7 space-y-4">
                        <div className="flex items-center justify-between px-1">
                            <div>
                                <h2 className="text-lg font-black italic uppercase tracking-tight text-slate-800">
                                    Finance Modules
                                </h2>
                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                                    Quick Access Control Panel
                                </p>
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-500">
                                {filteredModules.length} Modules
                            </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {filteredModules.map((mod, idx) => (
                                <motion.div
                                    key={mod.path}
                                    whileHover={{ y: -3 }}
                                    whileTap={{ scale: 0.98 }}
                                    onClick={() => navigate(mod.path)}
                                    className={`cursor-pointer group bg-white p-5 rounded-[2rem] border shadow-sm hover:shadow-lg transition-all relative overflow-hidden flex flex-col justify-between gap-4 ${
                                        mod.highlight
                                            ? 'border-emerald-200/90 hover:border-emerald-400 bg-gradient-to-br from-white to-emerald-50/40'
                                            : 'border-slate-200/80 hover:border-[#42A5F5]'
                                    }`}
                                >
                                    {/* Red Notification Badge for Pending Online Verifications */}
                                    {mod.badgeCount > 0 && (
                                        <span className="absolute top-4 right-4 bg-rose-500 text-white min-w-[26px] h-[26px] px-1.5 rounded-full flex items-center justify-center text-[11px] font-black shadow-md border-2 border-white animate-pulse">
                                            {mod.badgeCount}
                                        </span>
                                    )}

                                    <div className="flex items-start justify-between gap-3">
                                        <div className={`p-3.5 rounded-2xl transition-all duration-200 ${mod.accent}`}>
                                            {mod.icon}
                                        </div>
                                        {!mod.badgeCount && (
                                            <span className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg ${
                                                mod.highlight
                                                    ? 'bg-emerald-100 text-emerald-700'
                                                    : 'bg-slate-100 text-slate-500'
                                            }`}>
                                                {mod.tag}
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex items-end justify-between gap-2">
                                        <div className="min-w-0">
                                            <h3 className="text-base font-black text-slate-800 group-hover:text-[#42A5F5] transition-colors truncate">
                                                {mod.label}
                                            </h3>
                                            <p className="text-xs font-semibold text-slate-400 mt-0.5 line-clamp-1">
                                                {mod.subtitle}
                                            </p>
                                        </div>
                                        <ArrowRight
                                            size={16}
                                            className="text-slate-300 group-hover:text-[#42A5F5] group-hover:translate-x-1 transition-all shrink-0 mb-0.5"
                                        />
                                    </div>
                                </motion.div>
                            ))}
                        </div>
                    </div>

                    {/* RIGHT PANEL (5 COLS): LIVE RECENT TRANSACTIONS */}
                    <div className="lg:col-span-5 bg-white rounded-[2.25rem] border border-slate-200/80 p-6 shadow-sm">
                        <div className="flex items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-blue-50 text-[#42A5F5]">
                                    <Clock size={18} />
                                </div>
                                <div>
                                    <h3 className="text-base font-black italic uppercase tracking-tight text-slate-800">
                                        Recent Transactions
                                    </h3>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                        Session {activeSession || '...'} • Live Feed
                                    </p>
                                </div>
                            </div>

                            <button
                                onClick={() => navigate('/finance/reports')}
                                className="text-[11px] font-black uppercase tracking-wider text-[#42A5F5] hover:underline flex items-center gap-1"
                            >
                                All <ArrowUpRight size={13} />
                            </button>
                        </div>

                        <div className="space-y-3">
                            {stats.recentPayments.length > 0 ? (
                                <>
                                    {(showAllSlips
                                        ? stats.recentPayments
                                        : stats.recentPayments.slice(0, 5)
                                    ).map((p, i) => (
                                        <div
                                            key={p._id || i}
                                            onClick={() => navigate(`/finance/receipt/${p._id}`)}
                                            className="p-4 rounded-2xl bg-slate-50/90 hover:bg-blue-50/50 border border-slate-100 hover:border-[#42A5F5]/40 flex items-center justify-between gap-3 cursor-pointer transition-all group"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <p className="text-sm font-black text-slate-800 truncate capitalize group-hover:text-[#42A5F5] transition-colors">
                                                        {p.studentName}
                                                    </p>
                                                    <span className="text-[9px] bg-[#42A5F5]/10 px-2 py-0.5 rounded-full text-[#42A5F5] font-black uppercase">
                                                        {p.paymentMode || 'CASH'}
                                                    </span>
                                                    {p.feeType === 'Transport' && (
                                                        <span className="text-[9px] bg-amber-100 px-2 py-0.5 rounded-full text-amber-700 font-black uppercase">
                                                            Bus
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[11px] font-bold text-slate-400 mt-1">
                                                    Class {p.grade} • {p.date}{p.time ? ` at ${p.time}` : ''}
                                                </p>
                                            </div>

                                            <div className="text-right shrink-0">
                                                <p className="text-base font-black text-emerald-600 italic">
                                                    +₹{(p.amount || 0).toLocaleString('en-IN')}
                                                </p>
                                                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                                                    Receipt →
                                                </p>
                                            </div>
                                        </div>
                                    ))}

                                    {stats.recentPayments.length > 5 && (
                                        <button
                                            onClick={() => setShowAllSlips(!showAllSlips)}
                                            className="w-full mt-2 bg-blue-50 hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 active:scale-95 transition-all"
                                        >
                                            {showAllSlips ? "Show Less ▲" : `Show All (${stats.recentPayments.length}) ▼`}
                                        </button>
                                    )}
                                </>
                            ) : (
                                <div className="py-16 text-center flex flex-col items-center">
                                    <div className="p-4 rounded-full bg-slate-50 text-slate-300 mb-3">
                                        <IndianRupee size={32} />
                                    </div>
                                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                                        No Recent Transactions
                                    </p>
                                    <p className="text-[11px] font-semibold text-slate-400 mt-1">
                                        Verified payments for {activeSession} will appear here live.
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

export default FinanceDashboard;