import React, { useState, useEffect, useMemo } from 'react';
import {
    CreditCard, Calendar, Clock, CheckCircle, AlertCircle, MapPin, Bus,
    ArrowLeft, Download, X, Zap, History, ChevronDown, ArrowRight, Lock, BookOpen
} from 'lucide-react';
import API from '../../api';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Loader from '../../components/Loader';

const rawApiUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '';
const BASE_URL = rawApiUrl
    ? rawApiUrl.replace('/api', '')
    : (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'http://localhost:5000'
        : 'https://eduflowai-3a47.onrender.com');

const formatINR = (val) => `₹${(Number(val) || 0).toLocaleString('en-IN')}`;

const TransportFees = () => {
    const [summary, setSummary] = useState(null);
    const [showPendingModal, setShowPendingModal] = useState(false);
    const [monthFilter, setMonthFilter] = useState('ALL'); // ALL | PENDING | PAID | EXEMPTED

    const navigate = useNavigate();
    const location = useLocation();
    const urlParams = new URLSearchParams(location.search);
    const paymentStatus = urlParams.get('payment');
    const paidFeeId = urlParams.get('feeId');

    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);

    useEffect(() => {
        const fetchSummary = async () => {
            try {
                if (!activeSession) {
                    const sessionRes = await API.get('/users/general/session-info');
                    const sess = sessionRes.data.activeSession;
                    setActiveSession(sess);
                    setAvailableSessions(sessionRes.data.allAvailableSessions || [sess]);

                    const { data } = await API.get(`/fees/transport-summary?session=${encodeURIComponent(sess)}`);
                    setSummary(data);
                } else {
                    const { data } = await API.get(`/fees/transport-summary?session=${encodeURIComponent(activeSession)}`);
                    setSummary(data);
                }
            } catch (err) {
                console.error("Transport Summary Load Error:", err);
            }
        };
        fetchSummary();
    }, [activeSession]);

    const downloadReceipt = async (paymentId) => {
        try {
            const { data: p } = await API.get(`/fees/receipt/${paymentId}`);
            const doc = new jsPDF();

            doc.setFillColor(15, 23, 42);
            doc.rect(0, 0, 210, 45, 'F');
            doc.setTextColor(245, 158, 11);
            doc.setFontSize(24);
            doc.setFont("helvetica", "bold");
            doc.text(p.schoolId?.schoolName?.toUpperCase() || "EDUFLOWAI INSTITUTION", 105, 20, { align: "center" });

            doc.setTextColor(255, 255, 255);
            doc.setFontSize(10);
            doc.setFont("helvetica", "normal");
            doc.text("OFFICIAL TRANSPORT FEE RECEIPT", 105, 30, { align: "center" });
            doc.text(`${p.schoolId?.address || 'Digital Campus'}`, 105, 36, { align: "center" });

            doc.setTextColor(0, 0, 0);
            doc.setFontSize(10);
            doc.setFont("helvetica", "bold");
            doc.text(`Receipt ID: #REC-${String(p._id).slice(-6).toUpperCase()}`, 15, 60);
            doc.text(`Date: ${new Date(p.date).toLocaleDateString('en-GB')}`, 160, 60);

            autoTable(doc, {
                startY: 70,
                head: [['FIELD', 'STUDENT INFORMATION']],
                body: [
                    ['STUDENT NAME', p.student?.name || 'N/A'],
                    ['ENROLLMENT NO', p.student?.enrollmentNo || 'N/A'],
                    ['GRADE/CLASS', p.student?.grade || 'N/A'],
                    ['FEE COMPONENT', p.displayPurpose || p.feeCategory || 'Transport Fees'],
                    ['TRANSPORT ROUTE', p.remarks || 'N/A'],
                    ['PAYMENT MODE', p.paymentMode || 'N/A'],
                    ['BILLING MONTH', `${p.month} ${p.year}`]
                ],
                theme: 'grid',
                headStyles: { fillColor: [245, 158, 11], textColor: [255, 255, 255], fontStyle: 'bold' },
                styles: { fontSize: 10, cellPadding: 5 },
            });

            const finalY = doc.lastAutoTable.finalY + 15;
            doc.setDrawColor(245, 158, 11);
            doc.setLineWidth(1);
            doc.line(15, finalY, 195, finalY);

            doc.setFontSize(16);
            doc.text(`TOTAL PAID: INR ${Number(p.amountPaid || 0).toLocaleString('en-IN')}/-`, 15, finalY + 15);

            doc.setFontSize(9);
            doc.setTextColor(150);
            doc.setFont("helvetica", "italic");
            doc.text("This is a system-generated secure document. No physical signature is required.", 105, 280, { align: "center" });
            doc.text("© EduFlowAI Transport Network", 105, 285, { align: "center" });

            doc.save(`Transport_Receipt_${String(p._id).slice(-6)}.pdf`);
        } catch (err) {
            console.error("PDF Download Error:", err);
            alert("System could not generate PDF. Please check network.");
        }
    };

    const monthlyBreakdown = useMemo(() => {
        if (!Array.isArray(summary?.monthlyBreakdown)) return [];
        return summary.monthlyBreakdown;
    }, [summary]);

    const filteredMonths = useMemo(() => {
        if (monthFilter === 'PENDING') return monthlyBreakdown.filter((m) => m.pending > 0);
        if (monthFilter === 'PAID') return monthlyBreakdown.filter((m) => m.status === 'PAID');
        if (monthFilter === 'EXEMPTED') return monthlyBreakdown.filter((m) => m.status === 'EXEMPTED');
        return monthlyBreakdown;
    }, [monthlyBreakdown, monthFilter]);

    if (!summary) return <Loader />;

    const finalOutstanding = Number(summary.grandTotal || 0);
    const monthlyRate = Number(summary.monthlyRate || 0);
    const baseMonthlyRate = Number(summary.baseMonthlyRate ?? monthlyRate);
    const carryForwardPending = Number(summary.carryForwardPending || 0);
    const advanceMoney = Number(summary.advanceBalance || 0);

    const totalPaidSession = Number(summary.totalPaidSession ?? 0);
    const totalBilledSession = Number(
        summary.totalBilledSession ?? (totalPaidSession + finalOutstanding)
    );
    const paidPercent = totalBilledSession > 0
        ? Math.min(100, Math.round(((totalBilledSession - finalOutstanding) / totalBilledSession) * 100))
        : 100;

    const pendingMonthsCount = monthlyBreakdown.filter((m) => m.pending > 0).length;
    const paidMonthsCount = monthlyBreakdown.filter((m) => m.status === 'PAID').length;
    const exemptedMonthsCount = monthlyBreakdown.filter((m) => m.status === 'EXEMPTED').length;
    const isFeesDone = finalOutstanding <= 0;

    const lastDate = summary.lastActivity
        ? new Date(summary.lastActivity).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        : 'No activity';

    const today = new Date();
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    const deadlineStr = nextMonth.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const historyEntries = summary.paymentHistory ? Object.entries(summary.paymentHistory) : [];

    return (
        <div className="fixed inset-0 z-40 min-h-screen bg-[#F8FAFC] pb-20 font-sans text-slate-800 overflow-x-hidden overflow-y-auto overscroll-none">

            {/* --- MODAL FOR PENDING SCREENSHOT / UTR PREVIEW --- */}
            <AnimatePresence>
                {showPendingModal && summary.pendingSignal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[1000] flex items-center justify-center p-6 backdrop-blur-xl bg-black/60"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.9, y: 20 }}
                            className="bg-white w-full max-w-md rounded-[2.5rem] border border-[#DDE3EA] overflow-hidden shadow-2xl relative"
                        >
                            <button
                                onClick={() => setShowPendingModal(false)}
                                className="absolute top-6 right-6 z-10 p-2 bg-slate-100 rounded-full hover:bg-rose-500 hover:text-white transition-all"
                            >
                                <X size={18} />
                            </button>
                            <div className="p-8 space-y-6">
                                <h3 className="text-[18px] font-black text-amber-600 flex items-center gap-2 italic">
                                    <Clock size={20} /> Verification Pending
                                </h3>
                                {summary.pendingSignal.screenshot ? (
                                    <div className="aspect-[3/4] max-h-72 w-full bg-slate-100 rounded-3xl overflow-hidden border border-[#DDE3EA]">
                                        <img
                                            src={summary.pendingSignal.screenshot.startsWith('http')
                                                ? summary.pendingSignal.screenshot
                                                : `${BASE_URL}${summary.pendingSignal.screenshot}`}
                                            className="w-full h-full object-contain"
                                            alt="Payment Proof"
                                        />
                                    </div>
                                ) : (
                                    <div className="p-6 bg-amber-50 rounded-3xl border border-amber-200 text-center text-xs font-bold text-amber-700">
                                        UTR / Reference submitted — awaiting Finance Office approval.
                                    </div>
                                )}
                                <div className="bg-slate-50 p-5 rounded-2xl space-y-2 border border-[#DDE3EA]">
                                    <div className="flex justify-between text-[13px] font-bold">
                                        <span className="text-slate-500">Amount sent:</span>
                                        <span className="text-[#42A5F5] font-black">{formatINR(summary.pendingSignal.amount)}</span>
                                    </div>
                                    <div className="flex justify-between text-[13px] font-bold">
                                        <span className="text-slate-500">Status:</span>
                                        <span className="text-amber-600">Awaiting approval</span>
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* --- ORIGINAL BLUE CURVED HEADER (WEB ALIGNED) --- */}
            <div className="bg-[#42A5F5] text-white px-6 pt-10 pb-28 rounded-b-[3.5rem] shadow-lg relative">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50 rounded-b-[3.5rem] z-0" />

                <div className="max-w-6xl mx-auto flex justify-between items-center relative z-30">
                    <button
                        onClick={() => navigate(-1)}
                        className="bg-white/20 hover:bg-white/30 p-2.5 rounded-2xl active:scale-90 border border-white/15 text-white transition-all"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="flex flex-col items-center z-50">
                        <h1 className="text-3xl sm:text-5xl font-black italic tracking-tight capitalize">
                            Transport Fees
                        </h1>

                        {/* Glass Session Dropdown */}
                        <div className="relative mt-3">
                            <button
                                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                className="flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/25 border border-white/30 rounded-2xl backdrop-blur-sm active:scale-95 transition-all shadow-md"
                            >
                                <History size={14} className="text-white" />
                                <span className="text-[13px] font-black tracking-widest text-white">
                                    {activeSession || 'Loading...'}
                                </span>
                                <ChevronDown size={14} className={`text-white transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isDropdownOpen && (
                                    <>
                                        <div className="fixed inset-0 z-40" onClick={() => setIsDropdownOpen(false)} />
                                        <motion.div
                                            initial={{ opacity: 0, y: -10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -10 }}
                                            className="absolute top-full mt-2 w-full min-w-[150px] left-1/2 -translate-x-1/2 bg-white rounded-2xl shadow-2xl border border-blue-50 overflow-hidden z-50"
                                        >
                                            <div className="max-h-[160px] overflow-y-auto custom-scrollbar p-1">
                                                {availableSessions.map((session) => (
                                                    <div
                                                        key={session}
                                                        onClick={() => {
                                                            setActiveSession(session);
                                                            setIsDropdownOpen(false);
                                                            setSummary(null);
                                                        }}
                                                        className={`px-4 py-3 m-1 rounded-xl text-center cursor-pointer text-[13px] font-black italic transition-all ${
                                                            activeSession === session
                                                                ? 'bg-[#42A5F5] text-white shadow-md'
                                                                : 'text-slate-600 hover:bg-blue-50'
                                                        }`}
                                                    >
                                                        {session}
                                                    </div>
                                                ))}
                                            </div>
                                        </motion.div>
                                    </>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>

                    <div className="bg-white/20 p-2.5 rounded-2xl border border-white/15 text-white">
                        <Bus size={24} />
                    </div>
                </div>
            </div>

            {/* --- WEB RESPONSIVE BODY (OVERLAPPING HEADER) --- */}
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-20 relative z-20 space-y-6">

                {/* AUTO-VERIFIED SUCCESS BANNER */}
                {paymentStatus === 'success' && paidFeeId && (
                    <div className="bg-emerald-500 text-white p-6 rounded-[2.2rem] shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <CheckCircle size={30} className="shrink-0" />
                            <div>
                                <p className="text-lg font-black italic">Transport Payment Auto-Verified! ✅</p>
                                <p className="text-xs font-bold text-emerald-100">
                                    Your transport ledger & monthly bus status updated instantly via Eazypay.
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => downloadReceipt(paidFeeId)}
                            className="px-5 py-3 rounded-2xl bg-white text-emerald-600 font-black text-xs uppercase tracking-wider shadow-md flex items-center gap-2 self-start sm:self-auto"
                        >
                            <Download size={15} /> Download Slip
                        </button>
                    </div>
                )}

                {/* ACTIVE TRANSPORT CONCESSION BANNER */}
                {summary.concessionInfo && (
                    <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-5 sm:px-7 rounded-[2.2rem] text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <span className="px-3 py-1 rounded-full bg-white/20 text-[10px] font-black uppercase tracking-widest">
                                {summary.concessionInfo.category} Active
                            </span>
                            <p className="text-base sm:text-lg font-black italic mt-1.5">
                                Transport Fee Discount Applied
                            </p>
                            <p className="text-xs font-bold text-emerald-100 mt-1">
                                Monthly Bus Fee:{' '}
                                <span className="line-through opacity-75">{formatINR(baseMonthlyRate)}</span>{' '}
                                → <strong className="text-white">{formatINR(monthlyRate)}/mo</strong>
                                {summary.concessionInfo.mode === 'PERCENTAGE'
                                    ? ` (${summary.concessionInfo.value}% Off)`
                                    : summary.concessionInfo.discount > 0
                                        ? ` (Saves ${formatINR(summary.concessionInfo.discount)}/mo)`
                                        : ''}
                            </p>
                            {summary.concessionInfo.remarks && (
                                <p className="text-[11px] font-semibold text-emerald-50/90 mt-0.5">
                                    Note: {summary.concessionInfo.remarks}
                                </p>
                            )}
                        </div>
                        <CheckCircle size={32} className="opacity-40 shrink-0 hidden sm:block" />
                    </div>
                )}

                {/* 1. UNIFIED TOP SUMMARY & PAY CARD */}
                <div className="bg-white rounded-[2.5rem] border border-[#DDE3EA] shadow-lg p-6 sm:p-8">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                        {/* Left: Balance + Progress */}
                        <div className="lg:col-span-7 space-y-4">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <span className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wide ${
                                    isFeesDone
                                        ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                                        : 'bg-rose-50 text-rose-600 border border-rose-200'
                                }`}>
                                    {isFeesDone ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
                                    {isFeesDone
                                        ? 'Bus Fees Cleared'
                                        : pendingMonthsCount > 0
                                            ? `${pendingMonthsCount} Month${pendingMonthsCount > 1 ? 's' : ''} Pending`
                                            : 'Bus Dues Pending'}
                                </span>
                                <span className="text-xs font-bold text-slate-400">
                                    {summary.routeName} • {summary.stopName}
                                </span>
                                {advanceMoney > 0 && (
                                    <span className="px-3 py-1 rounded-full bg-emerald-500 text-white text-xs font-black">
                                        Surplus Advance: {formatINR(advanceMoney)}
                                    </span>
                                )}
                            </div>

                            <div>
                                <p className="text-xs font-black uppercase tracking-widest text-slate-400 italic">
                                    Total Transport Payable Now
                                </p>
                                <div className="flex flex-wrap items-baseline gap-3 mt-1">
                                    <h2 className={`text-4xl sm:text-5xl font-black italic tracking-tight ${isFeesDone ? 'text-emerald-500' : 'text-rose-500'}`}>
                                        {formatINR(finalOutstanding)}
                                    </h2>
                                    <span className="text-sm font-bold text-slate-500">
                                        Monthly Bus Tariff:{' '}
                                        {summary.concessionInfo && baseMonthlyRate > monthlyRate && (
                                            <span className="line-through text-slate-400 mr-1">{formatINR(baseMonthlyRate)}</span>
                                        )}
                                        <strong className="text-slate-800">{formatINR(monthlyRate)}/mo</strong>
                                    </span>
                                </div>
                            </div>

                            {/* Session Progress Bar */}
                            <div className="max-w-xl space-y-1.5 pt-1">
                                <div className="flex justify-between text-xs font-bold text-slate-500">
                                    <span>Paid this session: <strong className="text-emerald-600">{formatINR(totalPaidSession)}</strong></span>
                                    <span>Total billed: <strong className="text-slate-800">{formatINR(totalBilledSession)}</strong> ({paidPercent}%)</span>
                                </div>
                                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${isFeesDone ? 'bg-emerald-500' : 'bg-[#42A5F5]'}`}
                                        style={{ width: `${paidPercent}%` }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Right: Pay Action + Dates */}
                        <div className="lg:col-span-5 space-y-3">
                            {finalOutstanding > 0 ? (
                                summary.isActiveSession === false ? (
                                    <div className="w-full py-4 px-5 bg-slate-100 text-slate-500 rounded-2xl text-xs font-black flex items-center justify-center gap-2 border border-slate-200 uppercase tracking-wider">
                                        <Lock size={16} /> Payments Locked for Past Session
                                    </div>
                                ) : summary.pendingSignal ? (
                                    <button
                                        onClick={() => setShowPendingModal(true)}
                                        className="w-full py-4 px-5 bg-amber-500 hover:bg-amber-600 text-white rounded-2xl text-sm font-black flex items-center justify-center gap-2.5 shadow-lg active:scale-[0.99] transition-all"
                                    >
                                        <Zap size={18} fill="white" className="animate-pulse" />
                                        Verification Pending: {formatINR(summary.pendingSignal.amount)}
                                    </button>
                                ) : (
                                    <button
                                        onClick={() => navigate('/student/checkout', { state: { feeType: 'Transport' } })}
                                        className="w-full py-4 px-6 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-sm sm:text-base font-black shadow-xl shadow-rose-500/20 flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
                                    >
                                        <Bus size={18} />
                                        Pay Transport Fees • {formatINR(finalOutstanding)}
                                        <ArrowRight size={18} />
                                    </button>
                                )
                            ) : (
                                <div className="w-full py-4 px-5 bg-emerald-50 border border-emerald-200 rounded-2xl text-center">
                                    <p className="text-sm font-black text-emerald-700 italic">Transport Account Settled ✓</p>
                                    <p className="text-xs font-semibold text-emerald-600 mt-0.5">Next cycle starts {deadlineStr}</p>
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div className="bg-[#42A5F5]/10 border border-[#42A5F5]/20 rounded-2xl p-3.5">
                                    <p className="text-[10px] font-black uppercase tracking-wider text-[#1E6FD9]">Next Deadline</p>
                                    <p className="text-xs sm:text-sm font-black text-slate-800 mt-0.5">{deadlineStr}</p>
                                </div>
                                <div className="bg-slate-50 border border-[#DDE3EA] rounded-2xl p-3.5">
                                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Last Payment</p>
                                    <p className="text-xs sm:text-sm font-black text-slate-800 mt-0.5">{lastDate}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 2. TWO-COLUMN DESKTOP GRID (8 COLS LEFT + 4 COLS RIGHT) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT 8 COLUMNS: MONTH-BY-MONTH BUS TRACKER + RECEIPTS */}
                    <div className="lg:col-span-8 space-y-6">

                        {/* MONTH-BY-MONTH TRANSPORT STATUS */}
                        <div className="bg-white rounded-[2.5rem] border border-[#DDE3EA] shadow-sm p-6 sm:p-8">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-[#42A5F5]/10 rounded-2xl text-[#42A5F5]">
                                        <Calendar size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800 uppercase italic leading-tight">
                                            Month-by-Month Bus Status
                                        </h3>
                                        <p className="text-xs font-semibold text-slate-400">
                                            See which bus months are paid, pending, or vacation-exempt
                                        </p>
                                    </div>
                                </div>

                                <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-xl self-start">
                                    {[
                                        { id: 'ALL', label: `All (${monthlyBreakdown.length})` },
                                        { id: 'PENDING', label: `Pending (${pendingMonthsCount})` },
                                        { id: 'PAID', label: `Paid (${paidMonthsCount})` },
                                        ...(exemptedMonthsCount > 0
                                            ? [{ id: 'EXEMPTED', label: `Off (${exemptedMonthsCount})` }]
                                            : []),
                                    ].map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setMonthFilter(tab.id)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                                monthFilter === tab.id
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Previous Session Bus Backlog */}
                            {carryForwardPending > 0 && monthFilter !== 'PAID' && monthFilter !== 'EXEMPTED' && (
                                <div className="mt-4 p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3">
                                    <div>
                                        <p className="text-sm font-black text-rose-800">Previous Session Bus Backlog</p>
                                        <p className="text-xs font-semibold text-rose-600">Unpaid transport dues carried forward</p>
                                    </div>
                                    <span className="text-base font-black text-rose-600 shrink-0 italic">
                                        {formatINR(carryForwardPending)} Due
                                    </span>
                                </div>
                            )}

                            {/* Monthly Cards Grid */}
                            {filteredMonths.length > 0 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 mt-5">
                                    {filteredMonths.map((m) => {
                                        const isPaid = m.status === 'PAID';
                                        const isPartial = m.status === 'PARTIAL';
                                        const isExempted = m.status === 'EXEMPTED';
                                        return (
                                            <div
                                                key={m.fullMonth}
                                                className={`p-4 rounded-2xl border transition-all ${
                                                    isExempted
                                                        ? 'bg-slate-50 border-slate-200'
                                                        : isPaid
                                                            ? 'bg-emerald-50/60 border-emerald-200'
                                                            : isPartial
                                                                ? 'bg-amber-50/70 border-amber-200'
                                                                : 'bg-rose-50/60 border-rose-200'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-sm font-black text-slate-800">{m.label}</span>
                                                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                        isExempted
                                                            ? 'bg-slate-500 text-white'
                                                            : isPaid
                                                                ? 'bg-emerald-500 text-white'
                                                                : isPartial
                                                                    ? 'bg-amber-500 text-white'
                                                                    : 'bg-rose-500 text-white'
                                                    }`}>
                                                        {isExempted ? 'Fee Off' : isPaid ? 'Paid' : isPartial ? 'Partial' : 'Pending'}
                                                    </span>
                                                </div>

                                                <div className="mt-3 space-y-1 text-xs">
                                                    {isExempted ? (
                                                        <p className="text-slate-500 font-semibold pt-1">
                                                            Exempted by school (₹0 charged)
                                                        </p>
                                                    ) : (
                                                        <>
                                                            <div className="flex justify-between text-slate-500 font-semibold">
                                                                <span>Bus Fee</span>
                                                                <span className="font-bold text-slate-700">{formatINR(m.expected)}</span>
                                                            </div>
                                                            {isPartial && (
                                                                <div className="flex justify-between text-emerald-700 font-bold">
                                                                    <span>Paid</span>
                                                                    <span>{formatINR(m.paid)}</span>
                                                                </div>
                                                            )}
                                                            <div className={`flex justify-between pt-1.5 border-t font-black ${
                                                                isPaid
                                                                    ? 'border-emerald-200/70 text-emerald-700'
                                                                    : isPartial
                                                                        ? 'border-amber-200/70 text-amber-800'
                                                                        : 'border-rose-200/70 text-rose-600'
                                                            }`}>
                                                                <span>{isPaid ? 'Status' : 'Balance Due'}</span>
                                                                <span>{isPaid ? 'Cleared ✓' : formatINR(m.pending)}</span>
                                                            </div>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="py-10 text-center text-sm font-bold text-slate-400 italic">
                                    {monthFilter === 'PENDING'
                                        ? 'All monthly transport fees are cleared ✓'
                                        : 'No monthly bus billing records for this filter.'}
                                </div>
                            )}
                        </div>

                        {/* TRANSPORT RECEIPTS HISTORY */}
                        <div className="bg-white rounded-[2.5rem] border border-[#DDE3EA] shadow-sm p-6 sm:p-8">
                            <div className="flex items-center justify-between gap-3 pb-5 border-b border-slate-100">
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-[#42A5F5]/10 rounded-2xl text-[#42A5F5]">
                                        <Bus size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800 uppercase italic leading-tight">
                                            Transport Receipts
                                        </h3>
                                        <p className="text-xs font-semibold text-slate-400">
                                            Verified bus fee payments & downloadable PDF slips
                                        </p>
                                    </div>
                                </div>
                                <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-black">
                                    {historyEntries.reduce((acc, [, arr]) => acc + arr.length, 0)} Slips
                                </span>
                            </div>

                            {historyEntries.length > 0 ? (
                                <div className="mt-6 space-y-7">
                                    {historyEntries.map(([monthYear, records]) => (
                                        <div key={monthYear} className="space-y-3">
                                            <div className="flex items-center gap-3">
                                                <span className="text-xs font-black text-[#42A5F5] uppercase tracking-widest whitespace-nowrap">
                                                    {monthYear}
                                                </span>
                                                <div className="h-[1px] flex-1 bg-slate-100" />
                                            </div>

                                            <div className="space-y-2.5">
                                                {records.map((pay, idx) => (
                                                    <div
                                                        key={pay.id || idx}
                                                        className="bg-slate-50/70 hover:bg-white p-4 rounded-2xl border border-[#DDE3EA] flex flex-wrap justify-between items-center gap-3 transition-all"
                                                    >
                                                        <div className="flex items-center gap-3.5">
                                                            <div className="p-2.5 bg-blue-50 text-[#42A5F5] rounded-xl">
                                                                <Bus size={18} />
                                                            </div>
                                                            <div>
                                                                <p className="text-sm font-black text-slate-800 capitalize leading-tight">
                                                                    {pay.category?.toLowerCase() || 'Transport fee'}
                                                                </p>
                                                                <p className="text-xs font-semibold text-slate-400 capitalize mt-0.5">
                                                                    {new Date(pay.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} • {pay.mode?.toLowerCase() || 'online'} mode
                                                                </p>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-4">
                                                            <p className="text-base font-black text-emerald-600 italic">
                                                                + {formatINR(pay.amount)}
                                                            </p>
                                                            <button
                                                                onClick={() => downloadReceipt(pay.id)}
                                                                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white border border-blue-200 text-xs font-black uppercase transition-colors"
                                                            >
                                                                <Download size={14} /> Get Slip
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="py-14 text-center flex flex-col items-center opacity-50">
                                    <Bus size={40} className="text-slate-300 mb-3" />
                                    <p className="text-sm font-bold text-slate-400 italic">
                                        No transport payments yet
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* RIGHT 4 COLUMNS (STICKY): ROUTE DETAILS + BILLING RULES + ACADEMIC LINK */}
                    <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-6">

                        {/* ROUTE & STOP DETAILS CARD */}
                        <div className="bg-white rounded-[2.5rem] border border-[#DDE3EA] shadow-sm p-6 space-y-4">
                            <div className="flex items-center gap-3">
                                <div className="p-3 bg-blue-50 text-[#42A5F5] rounded-2xl">
                                    <MapPin size={20} />
                                </div>
                                <div>
                                    <h3 className="text-base font-black text-slate-800 uppercase italic">
                                        Route & Bus Details
                                    </h3>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Your assigned school transport plan
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-3 bg-slate-50/80 p-4 rounded-2xl border border-[#DDE3EA] text-xs">
                                <div className="flex justify-between gap-2">
                                    <span className="font-bold text-slate-400 uppercase">Pick / Drop Stop</span>
                                    <span className="font-black text-slate-800 text-right">{summary.stopName}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                    <span className="font-bold text-slate-400 uppercase">Bus Route</span>
                                    <span className="font-black text-slate-800 text-right">{summary.routeName}</span>
                                </div>
                                <div className="flex justify-between gap-2 pt-2 border-t border-slate-200/70">
                                    <span className="font-bold text-slate-400 uppercase">Monthly Rate</span>
                                    <span className="font-black text-[#42A5F5] text-sm">
                                        {summary.concessionInfo && baseMonthlyRate > monthlyRate && (
                                            <span className="line-through text-slate-400 text-xs mr-1.5">{formatINR(baseMonthlyRate)}</span>
                                        )}
                                        {formatINR(monthlyRate)}/mo
                                    </span>
                                </div>
                            </div>

                            <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 font-semibold leading-relaxed">
                                Billing follows the 15th-day joining rule, and school-exempted vacation months are automatically waived (₹0).
                            </div>
                        </div>

                        {/* SWITCH TO ACADEMIC FEES */}
                        <button
                            onClick={() => navigate('/student/fees')}
                            className="w-full bg-white p-5 rounded-[2.2rem] border border-[#DDE3EA] shadow-sm flex items-center justify-between group hover:border-[#42A5F5] hover:shadow-md transition-all active:scale-[0.98]"
                        >
                            <div className="flex items-center gap-4">
                                <div className="p-3.5 bg-blue-50 text-[#42A5F5] rounded-2xl group-hover:bg-[#42A5F5] group-hover:text-white transition-colors">
                                    <BookOpen size={20} />
                                </div>
                                <div className="text-left">
                                    <h3 className="text-base font-black text-slate-800 uppercase italic leading-tight">Academic Fees</h3>
                                    <p className="text-xs font-bold text-slate-400">Tuition, annual & extra charges</p>
                                </div>
                            </div>
                            <div className="p-2.5 bg-slate-50 text-slate-600 rounded-xl group-hover:text-[#42A5F5] group-hover:bg-blue-50 transition-colors">
                                <ArrowRight size={18} />
                            </div>
                        </button>

                        {/* SECURITY ASSURED CARD */}
                        <div className="p-7 bg-gradient-to-br from-[#42A5F5] to-blue-600 rounded-[2.5rem] shadow-lg relative overflow-hidden group">
                            <div className="absolute -top-2 -right-2 p-6 opacity-10 group-hover:rotate-12 transition-transform duration-700">
                                <CreditCard size={96} color="white" />
                            </div>
                            <div className="relative z-10 text-white">
                                <p className="text-[10px] font-black uppercase tracking-[0.3em] mb-1 opacity-85">
                                    Security Assured
                                </p>
                                <h4 className="text-lg font-black italic">
                                    Verified transport billing
                                </h4>
                                <p className="text-xs text-blue-100 font-medium mt-1">
                                    Every bus payment updates your monthly pass status and PDF slip instantly.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TransportFees;