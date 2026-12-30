import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
    Wallet, Users, Clock, IndianRupee, TrendingUp, Plus, ArrowRight,
    Zap, CheckCircle, Layers, ShieldCheck, Megaphone, History,
    ChevronDown, Percent, Award, FileText, ArrowUpRight, Receipt,
    GraduationCap, RefreshCw, CheckCircle2, Sparkles, QrCode, Bus
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import API from '../../api';

const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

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
    const [slipFilter, setSlipFilter] = useState('ALL'); // 'ALL' | 'Academic' | 'Transport'
    const [newPaymentAlert, setNewPaymentAlert] = useState(null);
    const [refreshing, setRefreshing] = useState(false);

    const navigate = useNavigate();

    // Session States
    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);
    const sessionDropdownRef = useRef(null);
    const latestPaymentIdRef = useRef(null);

    const todayFormatted = new Date().toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });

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
                console.error(e);
            }
        };
        initSession();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const fetchStats = async (sessionParam = activeSession, manual = false) => {
        if (!sessionParam) return;
        if (manual) setRefreshing(true);
        try {
            const [{ data }, { data: summaryData }] = await Promise.all([
                API.get('/users/finance/stats'),
                API.get(`/fees/reports/summary?session=${encodeURIComponent(sessionParam)}`)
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

            // Sync exact pending approvals count (including UTR-only proofs from gateway feed)
            let exactPendingCount = data.pendingCount || 0;
            try {
                const { data: feedRes } = await API.get(
                    `/fees/gateway/activity-feed?session=${encodeURIComponent(sessionParam)}`
                );
                if (Array.isArray(feedRes?.pending)) {
                    exactPendingCount = feedRes.pending.length;
                }
            } catch {
                // Keep stats fallback
            }

            setStats({
                ...data,
                pendingCount: exactPendingCount,
                recentPayments: historyList.map((p) => ({
                    _id: p._id,
                    studentName: p.student?.name || 'Unknown',
                    grade: p.student?.grade || 'N/A',
                    amount: Number(p.amountPaid) || 0,
                    paymentMode: p.paymentMode || 'Cash',
                    feeType: p.feeType || 'Academic',
                    date: new Date(p.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
                    time: new Date(p.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                }))
            });

            // Live Concessions & Scholarships count
            try {
                const { data: concRes } = await API.get(
                    `/fees/concessions/list?session=${encodeURIComponent(sessionParam)}`
                );
                if (concRes?.stats) {
                    setConcessionSummary({
                        totalStudents: concRes.stats.totalStudents || 0,
                        totalMonthlyWaived: concRes.stats.totalMonthlyWaived || 0
                    });
                }
            } catch {
                // Silent fallback
            }
        } catch (err) {
            console.error('Stats sync error:', err);
        } finally {
            if (manual) setRefreshing(false);
        }
    };

    useEffect(() => {
        if (!activeSession) return;
        const interval = setInterval(() => fetchStats(activeSession), 10000);
        return () => clearInterval(interval);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeSession]);

    // 9 Finance Control Center Modules (Forms an exact 3x3 grid on desktop!)
    const financeModules = useMemo(
        () => [
            {
                label: 'Collect Walk-In Fee',
                subtitle: 'Counter Cash, UPI QR, Bank & Cheque',
                tag: 'POS Counter',
                icon: <Wallet size={21} />,
                accent: 'bg-blue-50 text-[#42A5F5] group-hover:bg-[#42A5F5] group-hover:text-white',
                path: '/finance/add-payment'
            },
            {
                label: 'Discounts & Scholarships',
                subtitle:
                    concessionSummary.totalStudents > 0
                        ? `${concessionSummary.totalStudents} active • ${formatMoney(concessionSummary.totalMonthlyWaived)}/mo off`
                        : 'Grant % off, fixed discount or custom fee',
                tag: 'Concessions',
                highlight: true,
                icon: <Percent size={21} />,
                accent: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white',
                path: '/finance/concessions'
            },
            {
                label: 'Extra Charges & Fines',
                subtitle: 'ID cards, events, fines & bulk charges',
                tag: 'Ad-Hoc',
                icon: <Receipt size={21} />,
                accent: 'bg-rose-50 text-rose-500 group-hover:bg-rose-500 group-hover:text-white',
                path: '/finance/extra-charges'
            },
            {
                label: 'Students Fees Tracker',
                subtitle: 'Class-wise ledgers & live pending dues',
                tag: 'Ledgers',
                icon: <Users size={21} />,
                accent: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white',
                path: '/finance/fees-tracker'
            },
            {
                label: 'Class Fee Structure',
                subtitle: 'Custom fields, bulk clone & CSV import',
                tag: 'Setup',
                icon: <Layers size={21} />,
                accent: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-500 group-hover:text-white',
                path: '/finance/fee-setup'
            },
            {
                label: 'Eazypay, UPI & Bank Hub',
                subtitle: 'Gateway setup, UTR & proof approvals',
                tag: 'Gateway',
                badgeCount: stats.pendingCount || 0,
                icon: <ShieldCheck size={21} />,
                accent: 'bg-teal-50 text-teal-600 group-hover:bg-teal-500 group-hover:text-white',
                path: '/finance/gateway'
            },
            {
                label: 'Fee Reports & Analytics',
                subtitle: 'Class summary, CSV export & print audit',
                tag: 'Reports',
                icon: <FileText size={21} />,
                accent: 'bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white',
                path: '/finance/reports'
            },
            {
                label: 'Fees Notice Hub',
                subtitle: 'Broadcast reminders & class defaulters',
                tag: 'Notices',
                icon: <Megaphone size={21} />,
                accent: 'bg-orange-50 text-orange-500 group-hover:bg-orange-500 group-hover:text-white',
                path: '/finance/fees-notice'
            },
            {
                label: 'Alumni Dues & TC',
                subtitle: 'Recover or waive passed-out dues',
                tag: 'Clearance',
                icon: <GraduationCap size={21} />,
                accent: 'bg-violet-50 text-violet-600 group-hover:bg-violet-600 group-hover:text-white',
                path: '/finance/alumni-dues'
            },
            {
                label: 'Staff Payroll & Salaries',
                subtitle: 'Auto payroll, advances, revisions & payouts',
                tag: 'Payroll',
                highlight: true,
                icon: <IndianRupee size={21} />,
                accent: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white',
                path: '/payroll'
            },
            {
                label: 'My Attendance & QR',
                subtitle: 'Daily QR check-in & staff leave apply',
                tag: 'Self Service',
                icon: <QrCode size={21} />,
                accent: 'bg-blue-50 text-[#1E6FD9] group-hover:bg-[#42A5F5] group-hover:text-white',
                path: '/staff/my-attendance'
            },
            {
                label: 'My Salary Payslips',
                subtitle: 'Download your own approved salary PDFs',
                tag: 'Payslips',
                icon: <FileText size={21} />,
                accent: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white',
                path: '/staff/my-payslips'
            },
            {
                label: 'My Bus & GPS',
                subtitle: 'Live bus tracking, stop ETA & fee status',
                tag: 'Transport',
                icon: <Bus size={21} />,
                accent: 'bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white',
                path: '/transport'
            }
        ],
        [concessionSummary, stats.pendingCount]
    );

    const filteredModules = useMemo(() => {
        const q = (searchQuery || '').trim().toLowerCase();
        if (!q) return financeModules;
        return financeModules.filter(
            (m) =>
                m.label.toLowerCase().includes(q) ||
                m.subtitle.toLowerCase().includes(q) ||
                m.tag.toLowerCase().includes(q)
        );
    }, [financeModules, searchQuery]);

    const filteredRecentPayments = useMemo(() => {
        const list = stats.recentPayments || [];
        if (slipFilter === 'ALL') return list;
        return list.filter((p) => (p.feeType === 'Transport' ? 'Transport' : 'Academic') === slipFilter);
    }, [stats.recentPayments, slipFilter]);

    return (
        <div className="min-h-screen bg-[#F1F5F9] text-slate-800 font-sans pb-24">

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
                                Incoming Payment Captured
                            </h4>
                            <p className="text-sm font-black text-slate-700 truncate capitalize">
                                {newPaymentAlert.studentName}
                            </p>
                            <p className="text-[11px] text-slate-400 font-bold capitalize">
                                Class {newPaymentAlert.grade} • Just now
                            </p>
                        </div>
                        <div className="text-right shrink-0">
                            <p className="text-base font-black text-slate-800 italic">
                                {formatMoney(newPaymentAlert.amount)}
                            </p>
                            <div className="flex items-center justify-end gap-1 text-[9px] text-emerald-500 font-black uppercase">
                                <CheckCircle size={10} /> Verified
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* FULL-WIDTH DESKTOP/LAPTOP CONTAINER (Sits cleanly right under Navbar) */}
            <div className="w-full px-4 sm:px-6 md:px-10 pt-5 space-y-6">

                {/* ==================== COMPACT COMMAND STRIP (NO DUPLICATE GREETING) ==================== */}
                <div className="bg-white rounded-[2rem] px-5 py-4 md:px-7 md:py-5 border border-slate-200/80 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4 relative z-40">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="p-3 rounded-2xl bg-blue-50 text-[#42A5F5]">
                            <Sparkles size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h1 className="text-lg sm:text-xl font-black italic tracking-tight text-slate-800 uppercase">
                                    Finance Command Desk
                                </h1>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-black uppercase">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live Sync
                                </span>
                            </div>
                            <p className="text-xs font-bold text-slate-400 mt-0.5">
                                {todayFormatted} • Session {activeSession || 'Loading...'}
                            </p>
                        </div>
                    </div>

                    {/* Right Action Controls */}
                    <div className="flex flex-wrap items-center gap-2.5">
                        {/* Session Switcher */}
                        <div className="relative" ref={sessionDropdownRef}>
                            <button
                                type="button"
                                onClick={() => setIsSessionDropdownOpen(!isSessionDropdownOpen)}
                                className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-[#42A5F5] rounded-2xl text-xs font-black tracking-wider uppercase text-slate-700 transition-all active:scale-95"
                            >
                                <History size={14} className="text-[#42A5F5]" />
                                <span>{activeSession || 'Session'}</span>
                                <ChevronDown size={14} className={`text-slate-400 transition-transform ${isSessionDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isSessionDropdownOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                        className="absolute top-full mt-2 w-44 right-0 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-[200] p-1.5"
                                    >
                                        {availableSessions.map((session) => (
                                            <button
                                                key={session}
                                                type="button"
                                                onClick={() => {
                                                    setActiveSession(session);
                                                    setIsSessionDropdownOpen(false);
                                                    latestPaymentIdRef.current = null;
                                                    fetchStats(session, true);
                                                }}
                                                className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-black tracking-wider flex items-center justify-between transition-all ${
                                                    activeSession === session
                                                        ? 'bg-[#42A5F5] text-white'
                                                        : 'text-slate-600 hover:bg-blue-50'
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
                            onClick={() => fetchStats(activeSession, true)}
                            disabled={refreshing}
                            title="Refresh Live Figures"
                            className="p-2.5 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-600 hover:text-[#42A5F5] transition-all active:scale-90"
                        >
                            <RefreshCw size={17} className={refreshing ? 'animate-spin text-[#42A5F5]' : ''} />
                        </button>

                        <button
                            type="button"
                            onClick={() => navigate('/payroll')}
                            className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-indigo-500/20 flex items-center gap-1.5 active:scale-95 transition-all"
                        >
                            <IndianRupee size={14} /> Staff Payroll
                        </button>

                        <button
                            type="button"
                            onClick={() => navigate('/finance/concessions')}
                            className="px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 active:scale-95 transition-all"
                        >
                            <Percent size={14} /> Grant Discount
                        </button>

                        <button
                            type="button"
                            onClick={() => navigate('/finance/add-payment')}
                            className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-blue-500/25 flex items-center gap-1.5 active:scale-95 transition-all"
                        >
                            <Plus size={15} strokeWidth={3} /> Collect Fee
                        </button>
                    </div>
                </div>

                {/* ==================== TOP 4 LIVE KPI CARDS ==================== */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 relative z-20">
                    {/* KPI 1: Today's Collection */}
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/finance/add-payment')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.85rem] border border-slate-200/80 hover:border-[#42A5F5] shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5] shrink-0">
                                <Wallet size={23} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Today&apos;s Collection
                                </p>
                                <h3 className="text-2xl font-black text-slate-800 leading-tight mt-0.5 truncate">
                                    {formatMoney(stats.collectedToday)}
                                </h3>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-[#42A5F5] shrink-0 transition-colors" />
                    </motion.div>

                    {/* KPI 2: Monthly Collection */}
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/finance/reports')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.85rem] border border-slate-200/80 hover:border-emerald-400 shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-600 shrink-0">
                                <TrendingUp size={23} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Monthly Collection
                                </p>
                                <h3 className="text-2xl font-black text-slate-800 leading-tight mt-0.5 truncate">
                                    {formatMoney(stats.collectedMonth)}
                                </h3>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-emerald-500 shrink-0 transition-colors" />
                    </motion.div>

                    {/* KPI 3: Active Discounts & Scholarships */}
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/finance/concessions')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.85rem] border border-slate-200/80 hover:border-teal-400 shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="p-3.5 rounded-2xl bg-teal-50 text-teal-600 shrink-0">
                                <Award size={23} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Active Discounts
                                </p>
                                <h3 className="text-2xl font-black text-slate-800 leading-tight mt-0.5 truncate">
                                    {concessionSummary.totalStudents}{' '}
                                    <span className="text-xs font-bold text-emerald-600">
                                        {concessionSummary.totalMonthlyWaived > 0
                                            ? `(${formatMoney(concessionSummary.totalMonthlyWaived)}/mo)`
                                            : 'Students'}
                                    </span>
                                </h3>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-teal-500 shrink-0 transition-colors" />
                    </motion.div>

                    {/* KPI 4: Pending UPI / Bank Approvals */}
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/finance/gateway')}
                        className={`cursor-pointer group bg-white p-5 rounded-[1.85rem] border shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3 ${
                            (stats.pendingCount || 0) > 0
                                ? 'border-rose-200 hover:border-rose-400'
                                : 'border-slate-200/80 hover:border-[#42A5F5]'
                        }`}
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className={`p-3.5 rounded-2xl shrink-0 relative ${
                                (stats.pendingCount || 0) > 0 ? 'bg-rose-50 text-rose-500' : 'bg-slate-100 text-slate-500'
                            }`}>
                                <ShieldCheck size={23} />
                                {(stats.pendingCount || 0) > 0 && (
                                    <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                                )}
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Pending Approvals
                                </p>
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

                {/* ==================== MAIN FULL-WIDTH 12-COL WORKSPACE ==================== */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT PANEL (8 COLS): BALANCED 3×3 FINANCE COMMAND MODULES */}
                    <div className="lg:col-span-8 space-y-4">
                        <div className="flex items-center justify-between px-1">
                            <div>
                                <h2 className="text-lg font-black italic uppercase tracking-tight text-slate-800">
                                    Finance Modules
                                </h2>
                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                                    {searchQuery.trim()
                                        ? `Showing matches for "${searchQuery.trim()}"`
                                        : 'Accounts & Fee Control Center'}
                                </p>
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-500">
                                {filteredModules.length} of {financeModules.length} Modules
                            </span>
                        </div>

                        {filteredModules.length === 0 ? (
                            <div className="bg-white rounded-[2.25rem] p-14 border border-dashed border-slate-300 text-center space-y-2">
                                <Layers size={40} className="mx-auto text-slate-300" />
                                <p className="text-sm font-black text-slate-600">No Matching Finance Module</p>
                                <p className="text-xs font-semibold text-slate-400">
                                    Try clearing the search bar in the top header.
                                </p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                                {filteredModules.map((mod) => (
                                    <motion.div
                                        key={mod.path}
                                        whileHover={{ y: -3 }}
                                        whileTap={{ scale: 0.98 }}
                                        onClick={() => navigate(mod.path)}
                                        className={`cursor-pointer group bg-white p-5 rounded-[2rem] border shadow-sm hover:shadow-lg transition-all relative overflow-hidden flex flex-col justify-between gap-4 min-h-[150px] ${
                                            mod.highlight
                                                ? 'border-emerald-200/90 hover:border-emerald-400 bg-gradient-to-br from-white to-emerald-50/40'
                                                : 'border-slate-200/80 hover:border-[#42A5F5]'
                                        }`}
                                    >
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
                                                <h3 className="text-[15px] font-black text-slate-800 group-hover:text-[#1E6FD9] transition-colors truncate">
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
                        )}
                    </div>

                    {/* RIGHT PANEL (4 COLS, STICKY): LIVE RECENT TRANSACTIONS */}
                    <div className="lg:col-span-4 lg:sticky lg:top-6 bg-white rounded-[2.25rem] border border-slate-200/80 p-6 shadow-sm space-y-4">
                        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-blue-50 text-[#42A5F5]">
                                    <Clock size={18} />
                                </div>
                                <div>
                                    <h3 className="text-base font-black italic uppercase tracking-tight text-slate-800">
                                        Recent Receipts
                                    </h3>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                        Session {activeSession || '...'} • Live Feed
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => navigate('/finance/reports')}
                                className="text-[11px] font-black uppercase tracking-wider text-[#42A5F5] hover:underline flex items-center gap-1"
                            >
                                All <ArrowUpRight size={13} />
                            </button>
                        </div>

                        {/* Quick Academic / Bus Filter Pills */}
                        <div className="grid grid-cols-3 gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200/70">
                            {[
                                { id: 'ALL', label: 'All' },
                                { id: 'Academic', label: 'Academic' },
                                { id: 'Transport', label: 'Bus' }
                            ].map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setSlipFilter(tab.id)}
                                    className={`py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                                        slipFilter === tab.id
                                            ? 'bg-[#42A5F5] text-white shadow-sm'
                                            : 'text-slate-500 hover:bg-white'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-0.5">
                            {filteredRecentPayments.length > 0 ? (
                                <>
                                    {(showAllSlips
                                        ? filteredRecentPayments
                                        : filteredRecentPayments.slice(0, 6)
                                    ).map((p, i) => (
                                        <div
                                            key={p._id || i}
                                            onClick={() => navigate(`/finance/receipt/${p._id}`)}
                                            className="p-3.5 rounded-2xl bg-slate-50/90 hover:bg-blue-50/50 border border-slate-100 hover:border-[#42A5F5]/40 flex items-center justify-between gap-3 cursor-pointer transition-all group"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <p className="text-sm font-black text-slate-800 truncate capitalize group-hover:text-[#1E6FD9] transition-colors">
                                                        {p.studentName}
                                                    </p>
                                                    <span className="text-[9px] bg-[#42A5F5]/10 px-2 py-0.5 rounded-full text-[#1E6FD9] font-black uppercase">
                                                        {p.paymentMode}
                                                    </span>
                                                    {p.feeType === 'Transport' && (
                                                        <span className="text-[9px] bg-amber-100 px-2 py-0.5 rounded-full text-amber-700 font-black uppercase">
                                                            Bus
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                                    Class {p.grade} • {p.date}
                                                    {p.time ? ` at ${p.time}` : ''}
                                                </p>
                                            </div>

                                            <div className="text-right shrink-0">
                                                <p className="text-sm font-black text-emerald-600 italic">
                                                    +{formatMoney(p.amount)}
                                                </p>
                                                <p className="text-[9px] font-black uppercase tracking-wider text-slate-400 group-hover:text-[#42A5F5]">
                                                    Slip →
                                                </p>
                                            </div>
                                        </div>
                                    ))}

                                    {filteredRecentPayments.length > 6 && (
                                        <button
                                            type="button"
                                            onClick={() => setShowAllSlips(!showAllSlips)}
                                            className="w-full mt-2 bg-blue-50 hover:bg-[#42A5F5] text-[#1E6FD9] hover:text-white py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 active:scale-95 transition-all"
                                        >
                                            {showAllSlips
                                                ? 'Show Less ▲'
                                                : `Show All (${filteredRecentPayments.length}) ▼`}
                                        </button>
                                    )}
                                </>
                            ) : (
                                <div className="py-14 text-center flex flex-col items-center">
                                    <div className="p-4 rounded-full bg-slate-50 text-slate-300 mb-3">
                                        <IndianRupee size={30} />
                                    </div>
                                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                                        No Recent Receipts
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