import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Printer, Layers, Calendar, ArrowLeft, History, ChevronDown,
    RefreshCw, ShieldCheck, Search, Receipt, Wallet, CreditCard,
    Bus, BookOpen, ExternalLink, CheckCircle2, X, FileSpreadsheet,
    TrendingUp
} from 'lucide-react';
import API from '../../api';
import { useNavigate } from 'react-router-dom';
import Loader from '../../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';

const sortClassWise = (list = []) => {
    const getVal = (g) => {
        const s = String(g || '').toUpperCase().trim();
        if (s.includes('NUR')) return -3;
        if (s.includes('LKG')) return -2;
        if (s.includes('UKG')) return -1;
        if (s.includes('PREP')) return 0;
        const m = s.match(/\d+/);
        return m ? parseInt(m[0], 10) : 999;
    };
    return [...list].sort((a, b) => getVal(a._id) - getVal(b._id) || String(a._id).localeCompare(String(b._id)));
};

const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

const FeeReports = () => {
    const navigate = useNavigate();
    const sessionRef = useRef(null);

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    const [loading, setLoading] = useState(true);
    const [report, setReport] = useState({
        totalCollected: 0,
        transactionCount: 0,
        classWise: [],
        history: [],
        schoolName: '',
        schoolAddress: ''
    });

    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);

    // Interactive Audit Filters
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedClass, setSelectedClass] = useState('ALL');
    const [selectedFeeType, setSelectedFeeType] = useState('ALL');
    const [selectedMode, setSelectedMode] = useState('ALL');
    const [selectedMonth, setSelectedMonth] = useState('ALL');

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    useEffect(() => {
        const handleOutside = (e) => {
            if (sessionRef.current && !sessionRef.current.contains(e.target)) {
                setIsSessionDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    const fetchReport = async (sessionParam = activeSession) => {
        if (!sessionParam) return;
        try {
            setLoading(true);
            const [statsRes, reportRes] = await Promise.all([
                API.get('/users/finance/stats').catch(() => ({ data: {} })),
                API.get(`/fees/reports/summary?session=${encodeURIComponent(sessionParam)}`)
            ]);

            setReport({
                totalCollected: Number(reportRes.data?.totalCollected) || 0,
                transactionCount: Number(reportRes.data?.transactionCount) || 0,
                classWise: sortClassWise(reportRes.data?.classWise || []),
                history: reportRes.data?.history || [],
                schoolName: statsRes.data?.schoolName || 'School Account',
                schoolAddress: statsRes.data?.schoolAddress || ''
            });
        } catch (err) {
            console.error('Report fetch error', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const initSession = async () => {
            try {
                const sessionRes = await API.get('/users/general/session-info');
                const active = sessionRes.data.activeSession;
                setActiveSession(active);
                setAvailableSessions(sessionRes.data.allAvailableSessions || [active]);
                fetchReport(active);
            } catch (e) {
                console.error(e);
                setLoading(false);
            }
        };
        initSession();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Derive Analytics, Filter Options & Filtered Rows
    const {
        academicTotal,
        transportTotal,
        cashTotal,
        digitalTotal,
        modeBreakdown,
        availableModes,
        availableMonths,
        filteredHistory,
        filteredTotal
    } = useMemo(() => {
        const rows = report.history || [];
        let acad = 0;
        let trans = 0;
        let cash = 0;
        let digital = 0;
        const modeMap = {};
        const monthSet = new Set();

        rows.forEach((fee) => {
            const amt = Number(fee.amountPaid) || 0;
            if (fee.feeType === 'Transport') trans += amt;
            else acad += amt;

            const modeLabel = fee.paymentMode || 'Cash';
            if (modeLabel.toLowerCase() === 'cash') cash += amt;
            else digital += amt;

            if (!modeMap[modeLabel]) modeMap[modeLabel] = { mode: modeLabel, total: 0, count: 0 };
            modeMap[modeLabel].total += amt;
            modeMap[modeLabel].count += 1;

            if (fee.month && fee.year) monthSet.add(`${fee.month} ${fee.year}`);
        });

        const q = searchQuery.trim().toLowerCase();
        const filtered = rows.filter((fee) => {
            const grade = String(fee.recordedGrade || fee.student?.grade || '');
            const feeType = fee.feeType === 'Transport' ? 'Transport' : 'Academic';
            const mode = fee.paymentMode || 'Cash';
            const mKey = fee.month && fee.year ? `${fee.month} ${fee.year}` : '';

            if (selectedClass !== 'ALL' && grade !== selectedClass) return false;
            if (selectedFeeType !== 'ALL' && feeType !== selectedFeeType) return false;
            if (selectedMode !== 'ALL' && mode !== selectedMode) return false;
            if (selectedMonth !== 'ALL' && mKey !== selectedMonth) return false;

            if (q) {
                const recId = `rec-${String(fee._id || '').slice(-6)}`.toLowerCase();
                const match =
                    String(fee.student?.name || '').toLowerCase().includes(q) ||
                    String(fee.student?.enrollmentNo || '').toLowerCase().includes(q) ||
                    String(fee.feeCategory || '').toLowerCase().includes(q) ||
                    String(fee.utrNumber || '').toLowerCase().includes(q) ||
                    String(fee.gatewayTxnId || '').toLowerCase().includes(q) ||
                    recId.includes(q);
                if (!match) return false;
            }
            return true;
        });

        const fTotal = filtered.reduce((sum, f) => sum + (Number(f.amountPaid) || 0), 0);
        const sortedModes = Object.values(modeMap).sort((a, b) => b.total - a.total);

        return {
            academicTotal: acad,
            transportTotal: trans,
            cashTotal: cash,
            digitalTotal: digital,
            modeBreakdown: sortedModes,
            availableModes: sortedModes.map((m) => m.mode),
            availableMonths: Array.from(monthSet),
            filteredHistory: filtered,
            filteredTotal: fTotal
        };
    }, [report.history, searchQuery, selectedClass, selectedFeeType, selectedMode, selectedMonth]);

    const hasActiveFilters =
        Boolean(searchQuery.trim()) ||
        selectedClass !== 'ALL' ||
        selectedFeeType !== 'ALL' ||
        selectedMode !== 'ALL' ||
        selectedMonth !== 'ALL';

    const clearAllFilters = () => {
        setSearchQuery('');
        setSelectedClass('ALL');
        setSelectedFeeType('ALL');
        setSelectedMode('ALL');
        setSelectedMonth('ALL');
    };

    const handleExportCSV = () => {
        if (!filteredHistory.length) return;
        const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

        const headers = [
            'Receipt ID',
            'Date',
            'Student Name',
            'Enrollment No',
            'Class',
            'Fee Type',
            'Category',
            'Payment Mode',
            'Reference / UTR',
            'Amount (INR)'
        ];

        const csvRows = [
            headers.map(escapeCell).join(','),
            ...filteredHistory.map((fee) => {
                const dt = fee.date || fee.createdAt;
                const ref = fee.gatewayTxnId || fee.utrNumber || '';
                return [
                    `REC-${String(fee._id || '').slice(-6).toUpperCase()}`,
                    dt ? new Date(dt).toLocaleDateString('en-GB') : '',
                    fee.student?.name || 'Unknown',
                    fee.recordedEnrollmentNo || fee.student?.enrollmentNo || '',
                    fee.recordedGrade || fee.student?.grade || '',
                    fee.feeType || 'Academic',
                    fee.feeCategory || 'General Fee',
                    fee.paymentMode || 'Cash',
                    ref,
                    Number(fee.amountPaid) || 0
                ].map(escapeCell).join(',');
            })
        ];

        const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Fee_Collection_Report_${activeSession || 'Session'}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    if (loading) return <Loader />;

    const avgReceipt = filteredHistory.length > 0 ? Math.round(filteredTotal / filteredHistory.length) : 0;
    const maxClassTotal = Math.max(1, ...report.classWise.map((c) => Number(c.total) || 0));

    return (
        <div
            className={`min-h-screen bg-[#F1F5F9] text-slate-800 pb-28 font-sans italic overflow-x-hidden print:bg-white print:text-black print:pb-0 print:static print:inset-auto print:overflow-visible print:h-auto ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}
        >
            {/* PRINT STYLES */}
            <style
                dangerouslySetInnerHTML={{
                    __html: `
                    @media print {
                        @page { margin: 14mm; size: A4 portrait; }
                        body { -webkit-print-color-adjust: exact; print-color-adjust: exact; background: #fff !important; }
                        .no-print { display: none !important; }
                    }
                `
                }}
            />

            {/* ================= OFFICIAL PRINT-ONLY LETTERHEAD ================= */}
            <div className="hidden print:block border-b-2 border-slate-900 pb-5 mb-6 text-center not-italic">
                <h1 className="text-3xl font-black uppercase tracking-tight text-slate-900">
                    {report.schoolName || 'EduFlowAI Institution'}
                </h1>
                {report.schoolAddress && (
                    <p className="text-xs font-semibold text-slate-600 mt-1">{report.schoolAddress}</p>
                )}
                <div className="mt-4 inline-block bg-slate-900 text-white px-6 py-1.5 text-[11px] font-black uppercase tracking-widest">
                    Official Fee Collection Report • Session {activeSession}
                </div>
                <div className="flex justify-between text-[11px] font-bold text-slate-600 mt-4 pt-3 border-t border-slate-300">
                    <span>Generated On: {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                    <span>
                        Scope: {selectedClass !== 'ALL' ? `Class ${selectedClass}` : 'All Classes'} • {selectedFeeType} • {selectedMode}
                    </span>
                    <span>Total Listed: {formatMoney(filteredTotal)} ({filteredHistory.length} Receipts)</span>
                </div>
            </div>

            {/* ================= FULL-WIDTH CURVED BLUE HEADER (SCREEN ONLY) ================= */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-visible print:hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50 rounded-b-[4rem]" />

                <div className="w-full flex flex-wrap justify-between items-center gap-4 relative z-40">
                    {/* Left: Back Button */}
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    {/* Center: Title */}
                    <div className="text-center flex-1 min-w-[220px]">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Fee Collection Reports
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1.5 not-italic flex flex-wrap items-center justify-center gap-2">
                            <span className="inline-flex items-center gap-1">
                                <ShieldCheck size={13} /> {isAdmin ? 'Admin Financial Statement' : 'Finance Audit Statement'}
                            </span>
                            {report.schoolName && (
                                <>
                                    <span>•</span>
                                    <span>{report.schoolName}</span>
                                </>
                            )}
                        </p>
                    </div>

                    {/* Right: Session Dropdown + CSV + Print + Refresh */}
                    <div className="flex flex-wrap items-center gap-2 not-italic" ref={sessionRef}>
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setIsSessionDropdownOpen(!isSessionDropdownOpen)}
                                className="flex items-center gap-2 px-4 py-3 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-white text-xs font-black uppercase tracking-wider transition-all active:scale-95"
                            >
                                <History size={15} />
                                <span>{activeSession || 'Session'}</span>
                                <ChevronDown size={15} className={`transition-transform ${isSessionDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isSessionDropdownOpen && (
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
                                                    setIsSessionDropdownOpen(false);
                                                    clearAllFilters();
                                                    fetchReport(session);
                                                }}
                                                className={`w-full px-4 py-3 text-left text-xs font-black flex items-center justify-between transition-all ${
                                                    activeSession === session
                                                        ? 'bg-[#42A5F5] text-white'
                                                        : 'text-slate-700 hover:bg-blue-50'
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
                            onClick={handleExportCSV}
                            disabled={filteredHistory.length === 0}
                            title="Export Excel / CSV"
                            className="px-4 py-3 bg-white/20 hover:bg-white/30 disabled:opacity-40 border border-white/30 rounded-2xl text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                        >
                            <FileSpreadsheet size={16} />
                            <span className="hidden sm:inline">CSV</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => window.print()}
                            title="Print / Save PDF Report"
                            className="px-4 py-3 bg-white text-[#1E6FD9] hover:bg-blue-50 rounded-2xl text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 transition-all active:scale-95"
                        >
                            <Printer size={16} />
                            <span className="hidden sm:inline">Print</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => fetchReport(activeSession)}
                            title="Refresh Report"
                            className="p-3 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-white transition-all active:scale-90"
                        >
                            <RefreshCw size={18} />
                        </button>
                    </div>
                </div>
            </div>

            {/* ================= MAIN CONTENT ================= */}
            <div className="w-full px-4 md:px-10 -mt-12 relative z-20 space-y-6 not-italic print:mt-0 print:px-0">

                {/* 4-CARD EXECUTIVE KPI STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-3">
                    {/* KPI 1: Total Collected */}
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3 print:rounded-lg print:border-slate-400 print:p-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 print:text-slate-600">
                                {hasActiveFilters ? 'Filtered Total' : 'Total Fees Received'}
                            </p>
                            <p className="text-3xl font-black tracking-tight text-[#1E6FD9] mt-1 print:text-xl print:text-black">
                                {formatMoney(hasActiveFilters ? filteredTotal : report.totalCollected)}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-1">
                                {hasActiveFilters
                                    ? `Session Total: ${formatMoney(report.totalCollected)}`
                                    : `Session ${activeSession}`}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5] print:hidden">
                            <Wallet size={24} />
                        </div>
                    </div>

                    {/* KPI 2: Receipts Count & Average */}
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3 print:rounded-lg print:border-slate-400 print:p-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 print:text-slate-600">
                                Verified Receipts
                            </p>
                            <p className="text-3xl font-black tracking-tight text-slate-800 mt-1 print:text-xl">
                                {filteredHistory.length}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-1">
                                Avg Receipt: {formatMoney(avgReceipt)}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-600 print:hidden">
                            <Receipt size={24} />
                        </div>
                    </div>

                    {/* KPI 3: Academic vs Transport */}
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3 print:rounded-lg print:border-slate-400 print:p-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 print:text-slate-600">
                                Academic / Transport
                            </p>
                            <p className="text-xl font-black text-slate-800 mt-1.5 print:text-base">
                                {formatMoney(academicTotal)}
                            </p>
                            <p className="text-[11px] font-bold text-amber-600 mt-1 flex items-center gap-1">
                                <Bus size={12} className="print:hidden" /> Bus: {formatMoney(transportTotal)}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-amber-50 text-amber-500 print:hidden">
                            <BookOpen size={24} />
                        </div>
                    </div>

                    {/* KPI 4: Digital vs Cash */}
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3 print:rounded-lg print:border-slate-400 print:p-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 print:text-slate-600">
                                Cash vs Digital Split
                            </p>
                            <p className="text-xl font-black text-emerald-600 mt-1.5 print:text-base print:text-black">
                                {formatMoney(digitalTotal)}
                                <span className="text-[10px] font-black uppercase text-slate-400 ml-1">Online</span>
                            </p>
                            <p className="text-[11px] font-bold text-slate-500 mt-1">
                                Cash Counter: {formatMoney(cashTotal)}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-indigo-50 text-indigo-600 print:hidden">
                            <CreditCard size={24} />
                        </div>
                    </div>
                </div>

                {/* MAIN 12-COLUMN ANALYTICS & TRANSACTIONS WORKSPACE */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start print:block print:space-y-6">

                    {/* LEFT COLUMN (4 COLS): CLASS-WISE & MODE BREAKDOWN */}
                    <div className="lg:col-span-4 space-y-6 print:space-y-4">

                        {/* CLASS-WISE SUMMARY */}
                        <div className="bg-white p-6 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-4 print:rounded-lg print:border-slate-400 print:p-4">
                            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-2 rounded-xl bg-blue-50 text-[#42A5F5] print:hidden">
                                        <Layers size={18} />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-black uppercase tracking-wide text-slate-800 italic">
                                            Class-Wise Collection
                                        </h2>
                                        <p className="text-[11px] font-semibold text-slate-400 print:hidden">
                                            Click any class to filter receipts
                                        </p>
                                    </div>
                                </div>
                                {selectedClass !== 'ALL' && (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedClass('ALL')}
                                        className="text-[10px] font-black uppercase text-rose-500 hover:underline print:hidden"
                                    >
                                        Reset
                                    </button>
                                )}
                            </div>

                            {report.classWise.length === 0 ? (
                                <p className="text-xs font-bold text-slate-400 text-center py-8">
                                    No class-wise collection data yet
                                </p>
                            ) : (
                                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1 print:max-h-none print:overflow-visible print:grid print:grid-cols-3 print:gap-2 print:space-y-0">
                                    {report.classWise.map((item) => {
                                        const isSelected = selectedClass === String(item._id);
                                        const pct = Math.min(100, Math.round(((Number(item.total) || 0) / maxClassTotal) * 100));
                                        return (
                                            <button
                                                key={item._id}
                                                type="button"
                                                onClick={() => setSelectedClass(isSelected ? 'ALL' : String(item._id))}
                                                className={`w-full text-left p-3.5 rounded-2xl border transition-all print:p-2 print:rounded-lg print:border-slate-300 ${
                                                    isSelected
                                                        ? 'bg-blue-50 border-[#42A5F5] shadow-sm'
                                                        : 'bg-slate-50/80 border-slate-100 hover:border-blue-200 hover:bg-white'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between text-xs font-black mb-1.5">
                                                    <span className={isSelected ? 'text-[#1E6FD9]' : 'text-slate-700'}>
                                                        Class {item._id}
                                                        <span className="text-[10px] font-bold text-slate-400 ml-1.5">
                                                            ({item.count})
                                                        </span>
                                                    </span>
                                                    <span className="text-slate-900">{formatMoney(item.total)}</span>
                                                </div>
                                                <div className="w-full h-1.5 bg-slate-200/70 rounded-full overflow-hidden print:hidden">
                                                    <div
                                                        className={`h-full rounded-full transition-all ${isSelected ? 'bg-[#1E6FD9]' : 'bg-[#42A5F5]'}`}
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* PAYMENT MODE BREAKDOWN */}
                        {modeBreakdown.length > 0 && (
                            <div className="bg-white p-6 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-4 print:hidden">
                                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                                    <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                                        <TrendingUp size={18} />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-black uppercase tracking-wide text-slate-800 italic">
                                            Collection By Mode
                                        </h2>
                                        <p className="text-[11px] font-semibold text-slate-400">
                                            Tap a mode to filter transactions
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    {modeBreakdown.map((m) => {
                                        const isSel = selectedMode === m.mode;
                                        return (
                                            <button
                                                key={m.mode}
                                                type="button"
                                                onClick={() => setSelectedMode(isSel ? 'ALL' : m.mode)}
                                                className={`w-full px-4 py-3 rounded-2xl border flex items-center justify-between text-xs transition-all ${
                                                    isSel
                                                        ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                                                        : 'bg-slate-50 border-slate-100 hover:bg-white text-slate-700'
                                                }`}
                                            >
                                                <span className="font-black uppercase">
                                                    {m.mode}
                                                    <span className="text-[10px] font-bold text-slate-400 ml-1.5">
                                                        ({m.count})
                                                    </span>
                                                </span>
                                                <span className="font-black text-slate-900">{formatMoney(m.total)}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* RIGHT COLUMN (8 COLS): FILTER BAR + MASTER PAYMENT TABLE */}
                    <div className="lg:col-span-8 space-y-5">

                        {/* SEARCH & FILTER BAR (SCREEN ONLY) */}
                        <div className="bg-white p-4 md:p-5 rounded-[2rem] border border-slate-200/80 shadow-sm space-y-3 print:hidden">
                            <div className="flex flex-col md:flex-row gap-3">
                                <div className="relative flex-1">
                                    <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder="Search student, enrollment no., receipt ID, or UTR..."
                                        className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                    />
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    <select
                                        value={selectedFeeType}
                                        onChange={(e) => setSelectedFeeType(e.target.value)}
                                        className="px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-black uppercase text-slate-700 outline-none focus:border-[#42A5F5]"
                                    >
                                        <option value="ALL">All Types</option>
                                        <option value="Academic">Academic</option>
                                        <option value="Transport">Transport</option>
                                    </select>

                                    <select
                                        value={selectedMode}
                                        onChange={(e) => setSelectedMode(e.target.value)}
                                        className="px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-black uppercase text-slate-700 outline-none focus:border-[#42A5F5]"
                                    >
                                        <option value="ALL">All Modes</option>
                                        {availableModes.map((m) => (
                                            <option key={m} value={m}>{m}</option>
                                        ))}
                                    </select>

                                    {availableMonths.length > 0 && (
                                        <select
                                            value={selectedMonth}
                                            onChange={(e) => setSelectedMonth(e.target.value)}
                                            className="px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-black uppercase text-slate-700 outline-none focus:border-[#42A5F5]"
                                        >
                                            <option value="ALL">All Months</option>
                                            {availableMonths.map((m) => (
                                                <option key={m} value={m}>{m}</option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                            </div>

                            {hasActiveFilters && (
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                                    <span className="font-bold text-slate-500">
                                        Showing <strong className="text-slate-800">{filteredHistory.length}</strong> of {report.history.length} receipts • Subtotal: <strong className="text-[#1E6FD9]">{formatMoney(filteredTotal)}</strong>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={clearAllFilters}
                                        className="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-black uppercase flex items-center gap-1"
                                    >
                                        <X size={13} /> Clear Filters
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* MASTER PAYMENTS LEDGER TABLE */}
                        <div className="bg-white rounded-[2.25rem] border border-slate-200/80 shadow-sm overflow-hidden print:rounded-lg print:border-slate-400">
                            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between print:bg-slate-100 print:border-slate-400">
                                <div className="flex items-center gap-2">
                                    <Receipt size={17} className="text-[#42A5F5] print:hidden" />
                                    <h3 className="text-sm font-black uppercase tracking-wide text-slate-800 italic">
                                        All Verified Payments ({filteredHistory.length})
                                    </h3>
                                </div>
                                <span className="text-xs font-black text-[#1E6FD9] print:text-black">
                                    Total: {formatMoney(filteredTotal)}
                                </span>
                            </div>

                            {filteredHistory.length === 0 ? (
                                <div className="py-16 text-center space-y-2 px-4">
                                    <Receipt size={40} className="mx-auto text-slate-300" />
                                    <p className="text-sm font-black text-slate-500">No Matching Payment Records</p>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Try adjusting your search or filter selections.
                                    </p>
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead className="bg-slate-50 text-[10px] uppercase font-black tracking-wider text-slate-400 border-b border-slate-100 print:text-black print:border-slate-400">
                                            <tr>
                                                <th className="py-4 px-5">Date / Receipt</th>
                                                <th className="py-4 px-5">Student &amp; Class</th>
                                                <th className="py-4 px-5">Type &amp; Mode</th>
                                                <th className="py-4 px-5 text-right">Amount</th>
                                                <th className="py-4 px-5 text-right print:hidden">Slip</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 print:divide-slate-300">
                                            {filteredHistory.map((fee) => {
                                                const isTransport = fee.feeType === 'Transport';
                                                const dt = fee.date || fee.createdAt;
                                                const refCode = fee.gatewayTxnId || fee.utrNumber || '';
                                                return (
                                                    <tr
                                                        key={fee._id}
                                                        className="hover:bg-blue-50/30 transition-colors print:text-black"
                                                    >
                                                        <td className="py-4 px-5 whitespace-nowrap">
                                                            <p className="font-black text-slate-700 flex items-center gap-1.5">
                                                                <Calendar size={12} className="text-slate-400 print:hidden" />
                                                                {dt ? new Date(dt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                                                            </p>
                                                            <p className="text-[10px] font-bold text-slate-400 uppercase mt-0.5">
                                                                #REC-{String(fee._id || '').slice(-6).toUpperCase()}
                                                            </p>
                                                        </td>

                                                        <td className="py-4 px-5">
                                                            <p className="text-sm font-black text-slate-800 capitalize">
                                                                {fee.student?.name || 'Unknown Student'}
                                                            </p>
                                                            <p className="text-[11px] font-bold text-slate-400 uppercase mt-0.5">
                                                                Class {fee.recordedGrade || fee.student?.grade || 'N/A'}
                                                                {(fee.recordedEnrollmentNo || fee.student?.enrollmentNo) &&
                                                                    ` • ${fee.recordedEnrollmentNo || fee.student?.enrollmentNo}`}
                                                            </p>
                                                        </td>

                                                        <td className="py-4 px-5">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                                                                    isTransport
                                                                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                                                        : 'bg-blue-50 text-[#1E6FD9] border border-blue-200'
                                                                }`}>
                                                                    {isTransport ? 'Transport' : 'Academic'}
                                                                </span>
                                                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-black uppercase">
                                                                    {fee.paymentMode || 'Cash'}
                                                                </span>
                                                            </div>
                                                            <p className="text-[11px] font-semibold text-slate-500 mt-1 truncate max-w-[200px]">
                                                                {fee.feeCategory || 'General Fee'}
                                                                {refCode ? ` • ${refCode}` : ''}
                                                            </p>
                                                        </td>

                                                        <td className="py-4 px-5 text-right whitespace-nowrap">
                                                            <span className="text-base font-black text-emerald-600 print:text-black">
                                                                {formatMoney(fee.amountPaid)}
                                                            </span>
                                                        </td>

                                                        <td className="py-4 px-5 text-right whitespace-nowrap print:hidden">
                                                            <button
                                                                type="button"
                                                                onClick={() => navigate(`/finance/receipt/${fee._id}`)}
                                                                className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-[#42A5F5] text-[#1E6FD9] hover:text-white border border-slate-200 hover:border-[#42A5F5] text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 transition-all active:scale-95"
                                                            >
                                                                <ExternalLink size={12} /> Slip
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                        <tfoot>
                                            <tr className="bg-slate-900 text-white print:bg-slate-100 print:text-black print:border-t-2 print:border-black">
                                                <td colSpan={3} className="py-4 px-5 text-xs font-black uppercase tracking-widest">
                                                    Grand Total ({filteredHistory.length} Verified Receipts)
                                                </td>
                                                <td className="py-4 px-5 text-right text-lg font-black whitespace-nowrap">
                                                    {formatMoney(filteredTotal)}
                                                </td>
                                                <td className="print:hidden" />
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* ================= OFFICIAL PRINT-ONLY SIGNATURES ================= */}
            <div className="hidden print:flex justify-between mt-24 px-8 not-italic">
                <div className="text-center">
                    <div className="w-52 border-b-2 border-slate-900 mb-2" />
                    <p className="text-[11px] font-black uppercase tracking-wider">Finance Officer / Accountant</p>
                </div>
                <div className="text-center">
                    <div className="w-52 border-b-2 border-slate-900 mb-2" />
                    <p className="text-[11px] font-black uppercase tracking-wider">Principal / Authorized Stamp</p>
                </div>
            </div>
        </div>
    );
};

export default FeeReports;