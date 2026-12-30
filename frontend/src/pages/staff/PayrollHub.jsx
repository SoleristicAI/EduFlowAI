import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Wallet, Users, TrendingUp, IndianRupee, CheckCircle2,
    Clock, Lock, ShieldCheck, RefreshCw, Send, Check, Ban, Plus,
    CreditCard, X, AlertTriangle, Trash2, Sparkles
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';

const getCurrentMonthLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const ROLE_LABELS = {
    teacher: 'Teacher',
    coordinator: 'Coordinator',
    finance: 'Finance',
    librarian: 'Librarian',
    transport_incharge: 'Transport',
    driver: 'Driver'
};

const formatINR = (val) => `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;

const PayrollHub = ({ user }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const isAdmin = user?.role === 'admin';

    const initialTab = new URLSearchParams(location.search).get('tab') || 'sheet';
    const [activeTab, setActiveTab] = useState(initialTab);
    const [month, setMonth] = useState(getCurrentMonthLocal());
    const [loading, setLoading] = useState(true);
    const [busyAction, setBusyAction] = useState('');

    // Data States
    const [sheet, setSheet] = useState(null);
    const [roster, setRoster] = useState(null);
    const [advances, setAdvances] = useState([]);
    const [proposals, setProposals] = useState([]);

    // Modals
    const [payModalRow, setPayModalRow] = useState(null);
    const [payForm, setPayForm] = useState({ paymentMode: 'Bank Transfer', transactionRef: '' });

    const [editStaff, setEditStaff] = useState(null);
    const [salaryForm, setSalaryForm] = useState({
        baseSalary: '',
        paidLeaveAllowance: '',
        accountHolder: '',
        bankName: '',
        accountNumber: '',
        ifscCode: '',
        upiId: '',
        reason: ''
    });

    const [showAdvanceModal, setShowAdvanceModal] = useState(false);
    const [advanceForm, setAdvanceForm] = useState({
        staffId: '',
        amount: '',
        deductInMonth: getCurrentMonthLocal(),
        paymentMode: 'Cash',
        reason: 'Mid-Month Salary Advance'
    });

    const [showProposalModal, setShowProposalModal] = useState(false);
    const [proposalForm, setProposalForm] = useState({
        staffId: '',
        proposalType: 'BaseSalaryChange',
        proposedSalary: '',
        adjustmentAmount: '',
        targetMonth: getCurrentMonthLocal(),
        reason: ''
    });

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3300);
    };

    const fetchAll = async (targetMonth = month) => {
        try {
            setLoading(true);
            const [sheetRes, rosterRes, advRes, propRes] = await Promise.all([
                API.get(`/payroll/sheet?month=${targetMonth}`),
                API.get('/payroll/staff-salaries'),
                API.get(`/payroll/advances?month=${targetMonth}`),
                API.get('/payroll/proposals')
            ]);
            setSheet(sheetRes.data);
            setRoster(rosterRes.data);
            setAdvances(Array.isArray(advRes.data) ? advRes.data : []);
            setProposals(Array.isArray(propRes.data) ? propRes.data : []);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to load payroll data', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAll(month);
    }, [month]);

    // 1. Auto-Generate Payroll from Staff Attendance + Advances + Approved Bonuses
    const handleGeneratePayroll = async () => {
        try {
            setBusyAction('generate');
            const { data } = await API.post('/payroll/generate', { month });
            showToast(data.message || 'Payroll calculated! ✅');
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Generation failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

    // 2. Finance Submit Drafts for Admin Approval
    const handleSubmitApproval = async () => {
        try {
            setBusyAction('submit');
            const { data } = await API.post('/payroll/submit-for-approval', { month });
            showToast(data.message || 'Sent to Admin for approval! 📩');
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Submission failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

    // 3. Admin Approve & Lock (Single or Full Month)
    const handleApprove = async (payrollId = null) => {
        try {
            setBusyAction(payrollId || 'approveAll');
            const { data } = await API.put('/payroll/approve', payrollId ? { payrollId } : { month });
            showToast(data.message || 'Approved & Locked! ✅');
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Approval failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

    // 4. Mark Paid
    const handleConfirmPaid = async (e) => {
        e.preventDefault();
        if (!payModalRow) return;
        try {
            setBusyAction(payModalRow._id);
            const { data } = await API.put(`/payroll/pay/${payModalRow._id}`, payForm);
            showToast(data.message || 'Salary marked Paid! ✅');
            setPayModalRow(null);
            setPayForm({ paymentMode: 'Bank Transfer', transactionRef: '' });
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Payment failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

  // 5. Save Base Salary / Bank Profile
    const openSalaryEdit = (st) => {
        const pendingBase = (st.pendingProposals || []).find((p) => p.proposalType === 'BaseSalaryChange');
        setEditStaff(st);
        setSalaryForm({
            baseSalary: pendingBase ? pendingBase.proposedSalary : (st.baseSalary || ''),
            paidLeaveAllowance: st.paidLeaveAllowance ?? '',
            accountHolder: st.bankDetails?.accountHolder || st.name || '',
            bankName: st.bankDetails?.bankName || '',
            accountNumber: st.bankDetails?.accountNumber || '',
            ifscCode: st.bankDetails?.ifscCode || '',
            upiId: st.bankDetails?.upiId || '',
            reason: pendingBase?.reason || ''
        });
    };

    const handleSaveStaffSalary = async (e) => {
        e.preventDefault();
        if (!editStaff) return;
        try {
            setBusyAction('saveSalary');
            const payload = {
                bankDetails: {
                    accountHolder: salaryForm.accountHolder,
                    bankName: salaryForm.bankName,
                    accountNumber: salaryForm.accountNumber,
                    ifscCode: salaryForm.ifscCode,
                    upiId: salaryForm.upiId
                },
                reason: salaryForm.reason
            };
            if (salaryForm.baseSalary !== '' && salaryForm.baseSalary !== null) {
                payload.baseSalary = Number(salaryForm.baseSalary);
            }
            if (isAdmin || !editStaff.isSelf) {
                payload.paidLeaveAllowance = salaryForm.paidLeaveAllowance === '' ? null : Number(salaryForm.paidLeaveAllowance);
            }

            const { data } = await API.put(`/payroll/staff-salary/${editStaff._id}`, payload);
            showToast(data.message || 'Salary profile updated!');
            setEditStaff(null);
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Update failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

    // 6. Record Mid-Month Advance
    const handleCreateAdvance = async (e) => {
        e.preventDefault();
        try {
            setBusyAction('advance');
            const { data } = await API.post('/payroll/advances', advanceForm);
            showToast(data.message || 'Advance recorded! ✅');
            setShowAdvanceModal(false);
            setAdvanceForm({
                staffId: '',
                amount: '',
                deductInMonth: month,
                paymentMode: 'Cash',
                reason: 'Mid-Month Salary Advance'
            });
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to record advance', 'error');
        } finally {
            setBusyAction('');
        }
    };

    const handleApproveAdvance = async (advId) => {
        try {
            const { data } = await API.put(`/payroll/advances/${advId}/approve`);
            showToast(data.message || 'Advance approved! ✅');
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Approval failed', 'error');
        }
    };

    const handleCancelAdvance = async (advId) => {
        try {
            await API.delete(`/payroll/advances/${advId}`);
            showToast('Advance cancelled 🗑️');
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Cancel failed', 'error');
        }
    };

    // 7. Create & Review Salary / Bonus / Deduction Proposal
    const handleCreateProposal = async (e) => {
        e.preventDefault();
        try {
            setBusyAction('proposal');
            const { data } = await API.post('/payroll/proposals', proposalForm);
            showToast(data.message || 'Proposal submitted! ✅');
            setShowProposalModal(false);
            setProposalForm({
                staffId: '',
                proposalType: 'BaseSalaryChange',
                proposedSalary: '',
                adjustmentAmount: '',
                targetMonth: month,
                reason: ''
            });
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Proposal failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

    const handleReviewProposal = async (id, status) => {
        try {
            const { data } = await API.put(`/payroll/proposals/${id}/review`, { status });
            showToast(data.message || `Proposal ${status}! ✅`);
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Review failed', 'error');
        }
    };

    const summary = sheet?.summary || {};
    const cashflow = sheet?.cashflow || {};
    const rows = sheet?.rows || [];
    const staffList = roster?.staff || [];

    const pendingProposalsCount = useMemo(
        () => proposals.filter((p) => p.status === 'Pending').length,
        [proposals]
    );

    const pendingApprovalsTotal =
        (summary.pendingApprovalCount || 0) +
        pendingProposalsCount +
        (summary.pendingSelfAdvancesCount || 0);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 pb-24 font-sans">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* BLUE CURVED HEADER */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1">
                                <ShieldCheck size={11} /> {isAdmin ? 'Admin Approval & Control' : 'Finance Payroll Desk'}
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">
                                Staff Payroll &amp; Cashflow Hub
                            </h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                Attendance Auto-Sync • Advances • Increments • Maker-Checker Approval Lock
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <input
                            type="month"
                            value={month}
                            onChange={(e) => e.target.value && setMonth(e.target.value)}
                            className="px-4 py-2.5 rounded-2xl bg-white/20 border border-white/25 text-xs font-black text-white outline-none"
                        />
                        <button
                            onClick={() => fetchAll(month)}
                            className="p-2.5 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/25"
                            title="Refresh"
                        >
                            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">

                {/* NET CASHFLOW BANNER: FEES COLLECTED VS STAFF SALARIES */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-emerald-200/80 dark:border-emerald-500/25 shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-wider text-emerald-600">Fees Collected ({month})</p>
                        <p className="text-2xl font-black text-emerald-600 mt-1">{formatINR(cashflow.feesCollectedMonth)}</p>
                        <p className="text-[11px] font-semibold text-slate-400 mt-0.5">Verified fee inflow</p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-blue-200/80 dark:border-blue-500/25 shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-wider text-[#1E6FD9] dark:text-[#42A5F5]">Payroll Committed</p>
                        <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{formatINR(cashflow.salariesCommittedMonth)}</p>
                        <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                            Paid: {formatINR(cashflow.salariesPaidMonth)} ({summary.paidCount || 0}/{summary.totalStaffRows || 0})
                        </p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-indigo-200/80 dark:border-indigo-500/25 shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-wider text-indigo-600">Net Surplus (Projected)</p>
                        <p className={`text-2xl font-black mt-1 ${(cashflow.netProjectedSurplus || 0) >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-500'}`}>
                            {formatINR(cashflow.netProjectedSurplus)}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-400 mt-0.5">Fees minus staff salaries</p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-amber-200/80 dark:border-amber-500/25 shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-wider text-amber-600">Pending Admin Approvals</p>
                        <p className="text-2xl font-black text-amber-600 mt-1">{pendingApprovalsTotal}</p>
                        <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                            {summary.pendingApprovalCount || 0} Slips • {pendingProposalsCount} Revisions
                        </p>
                    </div>
                </div>

                {/* TAB BAR */}
                <div className="bg-white dark:bg-[#131C31] p-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-wrap gap-2">
                    {[
                        { id: 'sheet', label: 'Monthly Payroll Sheet', icon: Wallet, count: rows.length },
                        { id: 'salaries', label: 'Salary Setup & Bank', icon: Users, count: staffList.length },
                        { id: 'advances', label: 'Advances / Loans', icon: CreditCard, count: advances.filter(a => a.status !== 'Cancelled').length },
                        { id: 'proposals', label: 'Increments & Cuts', icon: TrendingUp, count: pendingProposalsCount }
                    ].map((t) => {
                        const Icon = t.icon;
                        const active = activeTab === t.id;
                        return (
                            <button
                                key={t.id}
                                onClick={() => setActiveTab(t.id)}
                                className={`flex-1 min-w-[150px] py-3 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    active
                                        ? 'bg-[#42A5F5] text-white shadow-md'
                                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                            >
                                <Icon size={15} />
                                <span>{t.label}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] ${active ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                                    {t.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* ========================================================== */}
                {/* TAB 1: MONTHLY PAYROLL SHEET                               */}
                {/* ========================================================== */}
                {activeTab === 'sheet' && (
                    <div className="space-y-4">
                        {/* Action Toolbar */}
                        <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-2">
                                <Sparkles size={15} className="text-[#42A5F5]" />
                                <span>
                                    Rules: {roster?.rules?.lateToHalfDayRatio ?? 3} Late = 1 Half-Day • {roster?.rules?.paidLeavesPerMonth ?? 1} Paid Leave/mo • {roster?.rules?.workingDaysPerMonth ?? 26} Working Days Basis
                                </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    disabled={busyAction === 'generate'}
                                    onClick={handleGeneratePayroll}
                                    className="px-4 py-2.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] border border-blue-200 dark:border-blue-500/30 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 hover:bg-[#42A5F5] hover:text-white transition-all"
                                >
                                    <RefreshCw size={14} className={busyAction === 'generate' ? 'animate-spin' : ''} />
                                    {rows.length > 0 ? 'Recalculate Drafts' : 'Generate Month Payroll'}
                                </button>

                                {!isAdmin && (summary.draftCount || 0) > 0 && (
                                    <button
                                        disabled={busyAction === 'submit'}
                                        onClick={handleSubmitApproval}
                                        className="px-5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md"
                                    >
                                        <Send size={14} /> Submit Drafts to Admin ({summary.draftCount})
                                    </button>
                                )}

                                {isAdmin && ((summary.draftCount || 0) + (summary.pendingApprovalCount || 0)) > 0 && (
                                    <button
                                        disabled={busyAction === 'approveAll'}
                                        onClick={() => handleApprove(null)}
                                        className="px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md"
                                    >
                                        <CheckCircle2 size={15} /> Approve &amp; Lock All
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Rows */}
                        {loading ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl p-16 text-center text-xs font-black uppercase text-slate-400">
                                Loading Payroll Register...
                            </div>
                        ) : rows.length === 0 ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border-2 border-dashed border-slate-200 dark:border-slate-800 p-14 text-center space-y-3">
                                <Wallet size={42} className="mx-auto text-[#42A5F5]" />
                                <h3 className="text-lg font-black text-slate-800 dark:text-white">No Payroll Generated for {month}</h3>
                                <p className="text-xs font-semibold text-slate-400 max-w-md mx-auto">
                                    First verify staff base salaries in the Salary Setup tab, then click Generate Month Payroll to auto-calculate salaries from staff attendance &amp; advances.
                                </p>
                                <button
                                    onClick={handleGeneratePayroll}
                                    className="px-6 py-3 rounded-2xl bg-[#42A5F5] text-white text-xs font-black uppercase tracking-wider shadow-md"
                                >
                                    Generate {month} Payroll Now
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {rows.map((r) => {
                                    const att = r.attendanceBreakdown || {};
                                    const ded = r.deductions || {};
                                    const totalDed = (ded.attendanceDeduction || 0) + (ded.advanceDeduction || 0) + (ded.transportDeduction || 0) + (ded.otherDeduction || 0);
                                    const badgeCls = r.status === 'Paid'
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : r.status === 'Approved'
                                            ? 'bg-blue-100 text-[#1E6FD9]'
                                            : r.status === 'Pending Approval'
                                                ? 'bg-amber-100 text-amber-700'
                                                : 'bg-slate-100 text-slate-600';

                                    return (
                                        <div
                                            key={r._id}
                                            className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3.5"
                                        >
                                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                                <div className="flex items-center gap-3.5 min-w-0">
                                                    <img
                                                        src={r.staffId?.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                                        alt={r.staffId?.name}
                                                        onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                        className="w-12 h-12 rounded-2xl object-cover bg-slate-100 shrink-0"
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <h4 className="font-black text-slate-800 dark:text-white text-sm capitalize">
                                                                {r.staffId?.name || 'Staff'}
                                                            </h4>
                                                            <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[10px] font-black uppercase">
                                                                {ROLE_LABELS[r.staffId?.role] || r.staffId?.role}
                                                            </span>
                                                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${badgeCls}`}>
                                                                {r.status}
                                                            </span>
                                                            {r.isSelf && (
                                                                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[10px] font-black uppercase">
                                                                    Your Own Row
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-[11px] font-bold text-slate-400 mt-1">
                                                            P:{att.present || 0} • Late:{att.late || 0} • HD:{att.halfDay || 0} • Abs:{att.absent || 0} • Leave:{(att.paidLeave || 0) + (att.unpaidLeave || 0)}
                                                            {att.latePenaltyHalfDays > 0 && ` • Late Cut: ${att.latePenaltyHalfDays} HD`}
                                                        </p>

                                                        {Number(ded.transportDeduction || 0) > 0 && (
                                                            <p className="text-[11px] font-bold text-rose-500 mt-0.5">
                                                                Bus Fee Cut: -{formatINR(ded.transportDeduction)}
                                                                {ded.transportDeductionNote ? ` (${ded.transportDeductionNote})` : ''}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Numbers + Action */}
                                                <div className="flex flex-wrap items-center gap-4 justify-between lg:justify-end">
                                                    <div className="grid grid-cols-3 gap-3 text-right">
                                                        <div>
                                                            <p className="text-[9px] font-black uppercase text-slate-400">Gross</p>
                                                            <p className="text-xs font-black text-slate-700 dark:text-slate-200">{formatINR(r.baseSalary)}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[9px] font-black uppercase text-rose-400">Cut / Adv</p>
                                                            <p className="text-xs font-black text-rose-500">-{formatINR(totalDed)}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[9px] font-black uppercase text-emerald-500">Net Pay</p>
                                                            <p className="text-base font-black text-emerald-600">{formatINR(r.netPayable)}</p>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-2">
                                                        {isAdmin && ['Draft', 'Pending Approval'].includes(r.status) && (
                                                            <button
                                                                disabled={busyAction === r._id}
                                                                onClick={() => handleApprove(r._id)}
                                                                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-black uppercase flex items-center gap-1"
                                                            >
                                                                <Check size={14} /> Approve
                                                            </button>
                                                        )}

                                                        {r.status === 'Approved' && (
                                                            r.canMarkPaid ? (
                                                                <button
                                                                    onClick={() => {
                                                                        setPayModalRow(r);
                                                                        setPayForm({ paymentMode: 'Bank Transfer', transactionRef: '' });
                                                                    }}
                                                                    className="px-4 py-2 rounded-xl bg-[#42A5F5] hover:bg-blue-600 text-white text-[11px] font-black uppercase flex items-center gap-1.5 shadow-sm"
                                                                >
                                                                    <IndianRupee size={13} /> Mark Paid
                                                                </button>
                                                            ) : (
                                                                <span className="px-3 py-2 rounded-xl bg-amber-50 text-amber-700 text-[10px] font-black uppercase flex items-center gap-1">
                                                                    <Lock size={12} /> Admin Pays Self
                                                                </span>
                                                            )
                                                        )}

                                                        {r.status === 'Paid' && (
                                                            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase">
                                                                {r.payslipNumber} • {r.paymentMode}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 2: STAFF SALARY ROSTER & BANK DETAILS                  */}
                {/* ========================================================== */}
                {activeTab === 'salaries' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {staffList.map((st) => (
                            <div
                                key={st._id}
                                className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <img
                                            src={st.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                            alt={st.name}
                                            onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                            className="w-12 h-12 rounded-2xl object-cover bg-slate-100 shrink-0"
                                        />
                                        <div className="min-w-0">
                                            <h4 className="font-black text-slate-800 dark:text-white capitalize truncate">{st.name}</h4>
                                            <p className="text-[11px] font-bold text-slate-400 uppercase">
                                                {ROLE_LABELS[st.role] || st.role} • {st.employeeId || st.customId || 'N/A'}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <p className="text-[10px] font-black uppercase text-slate-400">Monthly Gross</p>
                                        <p className="text-lg font-black text-emerald-600">{formatINR(st.baseSalary)}</p>
                                        {st.pendingProposals?.some((p) => p.proposalType === 'BaseSalaryChange') && (
                                            <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-700 text-[9px] font-black uppercase">
                                                Pending: {formatINR(st.pendingProposals.find((p) => p.proposalType === 'BaseSalaryChange')?.proposedSalary)}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                    <span className="text-[11px] font-bold text-slate-400">
                                        {st.bankDetails?.upiId || st.bankDetails?.bankName || st.bankDetails?.accountNumber
                                            ? `Payout: ${[st.bankDetails.bankName, st.bankDetails.upiId].filter(Boolean).join(' • ') || st.bankDetails.accountNumber}`
                                            : 'Bank / UPI not added'}
                                    </span>

                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => openSalaryEdit(st)}
                                            className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[11px] font-black uppercase"
                                        >
                                            Set Salary &amp; Bank
                                        </button>
                                        {!isAdmin && st.baseSalary > 0 && (
                                            <button
                                                onClick={() => {
                                                    setProposalForm({
                                                        staffId: st._id,
                                                        proposalType: 'BaseSalaryChange',
                                                        proposedSalary: st.baseSalary,
                                                        adjustmentAmount: '',
                                                        targetMonth: month,
                                                        reason: ''
                                                    });
                                                    setShowProposalModal(true);
                                                }}
                                                className="px-3.5 py-2 rounded-xl bg-amber-50 text-amber-700 text-[11px] font-black uppercase"
                                            >
                                                Propose Change
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 3: MID-MONTH ADVANCES / LOANS                          */}
                {/* ========================================================== */}
                {activeTab === 'advances' && (
                    <div className="space-y-4">
                        <div className="flex justify-end">
                            <button
                                onClick={() => {
                                    setAdvanceForm((f) => ({ ...f, deductInMonth: month }));
                                    setShowAdvanceModal(true);
                                }}
                                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-2"
                            >
                                <Plus size={16} /> Record Salary Advance
                            </button>
                        </div>

                        {advances.length === 0 ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center text-xs font-black uppercase text-slate-400">
                                No salary advances scheduled for deduction in {month}.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {advances.map((adv) => (
                                    <div key={adv._id} className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-4">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h4 className="font-black text-slate-800 dark:text-white capitalize">{adv.staffId?.name}</h4>
                                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                    adv.status === 'Deducted'
                                                        ? 'bg-emerald-100 text-emerald-700'
                                                        : adv.status === 'Pending Approval'
                                                            ? 'bg-amber-100 text-amber-700'
                                                            : adv.status === 'Cancelled'
                                                                ? 'bg-slate-200 text-slate-500'
                                                                : 'bg-blue-100 text-[#1E6FD9]'
                                                }`}>
                                                    {adv.status}
                                                </span>
                                            </div>
                                            <p className="text-xs font-bold text-slate-400 mt-1">
                                                {adv.reason} • {adv.paymentMode} • Deduct: {adv.deductInMonth}
                                            </p>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="text-lg font-black text-rose-500">{formatINR(adv.amount)}</span>
                                            {isAdmin && adv.status === 'Pending Approval' && (
                                                <button
                                                    onClick={() => handleApproveAdvance(adv._id)}
                                                    className="p-2 rounded-xl bg-emerald-500 text-white"
                                                    title="Approve Self-Advance"
                                                >
                                                    <Check size={14} />
                                                </button>
                                            )}
                                            {['Active', 'Pending Approval'].includes(adv.status) && (
                                                <button
                                                    onClick={() => handleCancelAdvance(adv._id)}
                                                    className="p-2 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white"
                                                    title="Cancel Advance"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 4: INCREMENTS, BONUSES & DEDUCTIONS (MAKER-CHECKER)    */}
                {/* ========================================================== */}
                {activeTab === 'proposals' && (
                    <div className="space-y-4">
                        <div className="flex justify-end">
                            <button
                                onClick={() => {
                                    setProposalForm((p) => ({ ...p, targetMonth: month }));
                                    setShowProposalModal(true);
                                }}
                                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-2"
                            >
                                <Plus size={16} /> {isAdmin ? 'Apply Revision / Bonus' : 'Propose Revision / Bonus'}
                            </button>
                        </div>

                        {proposals.length === 0 ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center text-xs font-black uppercase text-slate-400">
                                No salary increment, bonus, or deduction proposals yet.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {proposals.map((p) => (
                                    <div key={p._id} className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <h4 className="font-black text-slate-800 dark:text-white capitalize">{p.staffId?.name}</h4>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase">
                                                    {p.proposalType === 'BaseSalaryChange'
                                                        ? (Number(p.currentSalary) === 0
                                                            ? `Initial Salary Setup: ${formatINR(p.proposedSalary)} / mo`
                                                            : `Base Salary: ${formatINR(p.currentSalary)} → ${formatINR(p.proposedSalary)}`)
                                                        : `${p.proposalType}: ${formatINR(p.adjustmentAmount)} (${p.targetMonth})`}
                                                </p>
                                            </div>
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                                                p.status === 'Approved'
                                                    ? 'bg-emerald-100 text-emerald-700'
                                                    : p.status === 'Rejected'
                                                        ? 'bg-rose-100 text-rose-700'
                                                        : 'bg-amber-100 text-amber-700'
                                            }`}>
                                                {p.status}
                                            </span>
                                        </div>

                                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0B1120] p-3 rounded-2xl">
                                            {p.reason}
                                        </p>

                                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                                            <span>Proposed by: {p.proposedBy?.name || 'Staff'}</span>
                                            {p.isSelfProposal && <span className="text-amber-600 flex items-center gap-1"><AlertTriangle size={12} /> Self Proposal</span>}
                                        </div>

                                        {p.status === 'Pending' && isAdmin && (
                                            <div className="flex gap-2 pt-1">
                                                <button
                                                    onClick={() => handleReviewProposal(p._id, 'Approved')}
                                                    className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase flex items-center justify-center gap-1"
                                                >
                                                    <Check size={14} /> Approve
                                                </button>
                                                <button
                                                    onClick={() => handleReviewProposal(p._id, 'Rejected')}
                                                    className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black uppercase flex items-center justify-center gap-1"
                                                >
                                                    <Ban size={14} /> Reject
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* MODAL 1: MARK SALARY PAID */}
            {payModalRow && (
                <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
                    <div onClick={() => setPayModalRow(null)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <form onSubmit={handleConfirmPaid} className="relative z-10 w-full max-w-md bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-black text-slate-800 dark:text-white">Disburse Salary</h3>
                            <button type="button" onClick={() => setPayModalRow(null)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                        </div>
                        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25">
                            <p className="text-xs font-black text-slate-600 dark:text-slate-300 capitalize">{payModalRow.staffId?.name}</p>
                            <p className="text-2xl font-black text-emerald-600 mt-0.5">{formatINR(payModalRow.netPayable)}</p>
                            {payModalRow.staffId?.bankDetails?.upiId && (
                                <p className="text-[11px] font-bold text-slate-500 mt-1">UPI: {payModalRow.staffId.bankDetails.upiId}</p>
                            )}
                            {payModalRow.staffId?.bankDetails?.accountNumber && (
                                <p className="text-[11px] font-bold text-slate-500">
                                    A/C: {payModalRow.staffId.bankDetails.accountNumber} ({payModalRow.staffId.bankDetails.ifscCode})
                                </p>
                            )}
                        </div>
                        <div>
                            <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Payment Mode</label>
                            <select
                                value={payForm.paymentMode}
                                onChange={(e) => setPayForm({ ...payForm, paymentMode: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            >
                                <option value="Bank Transfer">Bank Transfer (NEFT / IMPS)</option>
                                <option value="UPI">UPI</option>
                                <option value="Cash">Cash</option>
                                <option value="Cheque">Cheque</option>
                            </select>
                        </div>
                        <div>
                            <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">UTR / Transaction Reference (Optional)</label>
                            <input
                                type="text"
                                placeholder="e.g. UTR123456789"
                                value={payForm.transactionRef}
                                onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={busyAction === payModalRow._id}
                            className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-widest shadow-md"
                        >
                            {busyAction === payModalRow._id ? 'Processing...' : 'Confirm Paid & Publish Payslip'}
                        </button>
                    </form>
                </div>
            )}

{/* MODAL 2: EDIT STAFF SALARY & BANK */}
            {editStaff && (
                <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
                    <div onClick={() => setEditStaff(null)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <form onSubmit={handleSaveStaffSalary} className="relative z-10 w-full max-w-lg bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-black text-slate-800 dark:text-white capitalize">
                                Salary &amp; Payout — {editStaff.name}
                            </h3>
                            <button type="button" onClick={() => setEditStaff(null)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                        </div>

                        {!isAdmin && (
                            <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-[11px] font-bold text-[#1E6FD9] dark:text-[#42A5F5]">
                                Bank &amp; UPI details save immediately. Any salary entered or changed here goes to School Admin for approval.
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Monthly Base Salary (₹)</label>
                                <input
                                    type="number"
                                    min="0"
                                    placeholder="e.g. 25000"
                                    value={salaryForm.baseSalary}
                                    onChange={(e) => setSalaryForm({ ...salaryForm, baseSalary: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Paid Leaves / Month</label>
                                <input
                                    type="number"
                                    min="0"
                                    placeholder="School default"
                                    disabled={!isAdmin && editStaff.isSelf}
                                    value={salaryForm.paidLeaveAllowance}
                                    onChange={(e) => setSalaryForm({ ...salaryForm, paidLeaveAllowance: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold disabled:opacity-50"
                                />
                            </div>
                            <div className="col-span-2">
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Account Holder Name</label>
                                <input
                                    type="text"
                                    placeholder="Name as per bank passbook"
                                    value={salaryForm.accountHolder}
                                    onChange={(e) => setSalaryForm({ ...salaryForm, accountHolder: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Bank Name</label>
                                <input
                                    type="text"
                                    placeholder="e.g. SBI, HDFC"
                                    value={salaryForm.bankName}
                                    onChange={(e) => setSalaryForm({ ...salaryForm, bankName: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Account Number</label>
                                <input
                                    type="text"
                                    placeholder="Bank A/C Number"
                                    value={salaryForm.accountNumber}
                                    onChange={(e) => setSalaryForm({ ...salaryForm, accountNumber: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">IFSC Code</label>
                                <input
                                    type="text"
                                    placeholder="e.g. SBIN0001234"
                                    value={salaryForm.ifscCode}
                                    onChange={(e) => setSalaryForm({ ...salaryForm, ifscCode: e.target.value.toUpperCase() })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">UPI ID</label>
                                <input
                                    type="text"
                                    placeholder="e.g. staff@okaxis"
                                    value={salaryForm.upiId}
                                    onChange={(e) => setSalaryForm({ ...salaryForm, upiId: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            {!isAdmin && (
                                <div className="col-span-2">
                                    <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Note for Admin Approval (Optional)</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Initial salary setup / Annual increment"
                                        value={salaryForm.reason}
                                        onChange={(e) => setSalaryForm({ ...salaryForm, reason: e.target.value })}
                                        className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                    />
                                </div>
                            )}
                        </div>

                        <button
                            type="submit"
                            disabled={busyAction === 'saveSalary'}
                            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest shadow-md"
                        >
                            {busyAction === 'saveSalary'
                                ? 'Saving...'
                                : (isAdmin ? 'Save Salary & Bank Profile' : 'Save Bank & Send Salary to Admin')}
                        </button>
                    </form>
                </div>
            )}

            {/* MODAL 3: RECORD SALARY ADVANCE */}
            {showAdvanceModal && (
                <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
                    <div onClick={() => setShowAdvanceModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <form onSubmit={handleCreateAdvance} className="relative z-10 w-full max-w-md bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-black text-slate-800 dark:text-white">Record Staff Advance</h3>
                            <button type="button" onClick={() => setShowAdvanceModal(false)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                        </div>
                        <select
                            required
                            value={advanceForm.staffId}
                            onChange={(e) => setAdvanceForm({ ...advanceForm, staffId: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                        >
                            <option value="">Select Staff Member *</option>
                            {staffList.map((s) => (
                                <option key={s._id} value={s._id}>{s.name} ({ROLE_LABELS[s.role] || s.role})</option>
                            ))}
                        </select>
                        <div className="grid grid-cols-2 gap-3">
                            <input
                                type="number"
                                required
                                min="1"
                                placeholder="Amount (₹) *"
                                value={advanceForm.amount}
                                onChange={(e) => setAdvanceForm({ ...advanceForm, amount: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                            <input
                                type="month"
                                required
                                value={advanceForm.deductInMonth}
                                onChange={(e) => setAdvanceForm({ ...advanceForm, deductInMonth: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                        </div>
                        <select
                            value={advanceForm.paymentMode}
                            onChange={(e) => setAdvanceForm({ ...advanceForm, paymentMode: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                        >
                            <option value="Cash">Cash</option>
                            <option value="UPI">UPI</option>
                            <option value="Bank Transfer">Bank Transfer</option>
                        </select>
                        <input
                            type="text"
                            placeholder="Reason"
                            value={advanceForm.reason}
                            onChange={(e) => setAdvanceForm({ ...advanceForm, reason: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                        />
                        <button
                            type="submit"
                            disabled={busyAction === 'advance'}
                            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest"
                        >
                            {busyAction === 'advance' ? 'Saving...' : 'Save Advance Entry'}
                        </button>
                    </form>
                </div>
            )}

            {/* MODAL 4: SALARY REVISION / BONUS / DEDUCTION PROPOSAL */}
            {showProposalModal && (
                <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
                    <div onClick={() => setShowProposalModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <form onSubmit={handleCreateProposal} className="relative z-10 w-full max-w-md bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-black text-slate-800 dark:text-white">
                                {isAdmin ? 'Salary Revision / Bonus' : 'Submit Proposal to Admin'}
                            </h3>
                            <button type="button" onClick={() => setShowProposalModal(false)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                        </div>
                        <select
                            required
                            value={proposalForm.staffId}
                            onChange={(e) => setProposalForm({ ...proposalForm, staffId: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                        >
                            <option value="">Select Staff Member *</option>
                            {staffList.map((s) => (
                                <option key={s._id} value={s._id}>{s.name} — Current: {formatINR(s.baseSalary)}</option>
                            ))}
                        </select>
                        <select
                            value={proposalForm.proposalType}
                            onChange={(e) => setProposalForm({ ...proposalForm, proposalType: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                        >
                            <option value="BaseSalaryChange">Base Salary Increment / Revision</option>
                            <option value="Bonus">One-Time Bonus / Incentive</option>
                            <option value="Deduction">One-Time Deduction / Fine</option>
                        </select>

                        {proposalForm.proposalType === 'BaseSalaryChange' ? (
                            <input
                                type="number"
                                required
                                min="0"
                                placeholder="New Proposed Monthly Salary (₹) *"
                                value={proposalForm.proposedSalary}
                                onChange={(e) => setProposalForm({ ...proposalForm, proposedSalary: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                        ) : (
                            <div className="grid grid-cols-2 gap-3">
                                <input
                                    type="number"
                                    required
                                    min="1"
                                    placeholder="Amount (₹) *"
                                    value={proposalForm.adjustmentAmount}
                                    onChange={(e) => setProposalForm({ ...proposalForm, adjustmentAmount: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                                <input
                                    type="month"
                                    required
                                    value={proposalForm.targetMonth}
                                    onChange={(e) => setProposalForm({ ...proposalForm, targetMonth: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                        )}

                        <textarea
                            required
                            rows={2}
                            placeholder="Reason / justification *"
                            value={proposalForm.reason}
                            onChange={(e) => setProposalForm({ ...proposalForm, reason: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold resize-none"
                        />

                        <button
                            type="submit"
                            disabled={busyAction === 'proposal'}
                            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest"
                        >
                            {busyAction === 'proposal' ? 'Submitting...' : (isAdmin ? 'Apply Directly' : 'Send to Admin for Approval')}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
};

export default PayrollHub;