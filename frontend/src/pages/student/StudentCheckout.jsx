import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    ArrowLeft, School, User, CreditCard, ChevronRight,
    Phone, ShieldCheck, Sparkles, AlertCircle, Calendar
} from 'lucide-react';
import API from '../../api';
import Loader from '../../components/Loader';

const StudentCheckout = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const feeType = location.state?.feeType || 'Academic';

    const [summary, setSummary] = useState(null);
    const [gatewayOptions, setGatewayOptions] = useState(null);
    const [payableAmount, setPayableAmount] = useState(0);
    const [paymentNote, setPaymentNote] = useState('Full Outstanding Balance');
    const [amountError, setAmountError] = useState('');

    useEffect(() => {
        const fetchAll = async () => {
            try {
                const endpoint = feeType === 'Transport' ? '/fees/transport-summary' : '/fees/student-summary';
                const [sumRes, optRes] = await Promise.all([
                    API.get(endpoint),
                    API.get('/fees/gateway/student-options')
                ]);
                setSummary(sumRes.data);
                setGatewayOptions(optRes.data);
                setPayableAmount(Number(sumRes.data?.grandTotal) || 0);
            } catch (err) {
                console.error('Checkout Load Error', err);
            }
        };
        fetchAll();
    }, [feeType]);

    const pendingMonths = useMemo(() => {
        if (!Array.isArray(summary?.monthlyBreakdown)) return [];
        return summary.monthlyBreakdown.filter((m) => Number(m.pending) > 0);
    }, [summary]);

    if (!summary || !gatewayOptions) return <Loader />;

    const totalDue = Math.max(0, Number(summary.grandTotal) || 0);
    const carryForwardPending = Number(summary.carryForwardPending || 0);
    const allowPartial = gatewayOptions.allowPartialPayment !== false;
    const minAmount = Math.min(totalDue, Number(gatewayOptions.minPartialAmount) || 500);
    const remainingAfterPay = Math.max(0, totalDue - (Number(payableAmount) || 0));

    const quickPicks = [];
    if (totalDue > 0) quickPicks.push({ label: 'Full Due', amount: totalDue, note: 'Full Outstanding Balance' });
    if (feeType !== 'Transport' && allowPartial) {
        if ((summary.monthlyOutstanding || 0) > 0 && summary.monthlyOutstanding < totalDue) {
            quickPicks.push({ label: 'Monthly Dues', amount: summary.monthlyOutstanding, note: 'Monthly Tuition Fees' });
        }
        if ((summary.oneTimeOutstanding || 0) > 0 && summary.oneTimeOutstanding < totalDue) {
            quickPicks.push({ label: 'One-Time Only', amount: summary.oneTimeOutstanding, note: 'Annual One-Time Charges' });
        }
        if ((summary.extraChargesOutstanding || 0) > 0 && summary.extraChargesOutstanding < totalDue) {
            quickPicks.push({ label: 'Extra Charges', amount: summary.extraChargesOutstanding, note: 'Extra Charges & Fines' });
        }
        if ((summary.totalFeesStructure || 0) > 0 && summary.totalFeesStructure < totalDue) {
            quickPicks.push({ label: '1 Month Fee', amount: summary.totalFeesStructure, note: '1 Month Installment' });
        }
    } else if (feeType === 'Transport' && allowPartial) {
        if ((summary.monthlyRate || 0) > 0 && summary.monthlyRate < totalDue) {
            quickPicks.push({ label: '1 Month Bus', amount: summary.monthlyRate, note: '1 Month Transport Fee' });
        }
    }

    const handleProceed = () => {
        const num = Math.round(Number(payableAmount));
        if (!num || num <= 0) return setAmountError('Please enter a valid amount greater than ₹0.');
        if (!allowPartial && num !== totalDue) return setAmountError(`Full due of ₹${totalDue.toLocaleString('en-IN')} is required.`);
        if (allowPartial && num < minAmount) return setAmountError(`Minimum payable amount is ₹${minAmount.toLocaleString('en-IN')}.`);
        if (num > totalDue) return setAmountError(`Amount cannot exceed total pending due (₹${totalDue.toLocaleString('en-IN')}).`);

        setAmountError('');
        navigate('/student/payment-methods', {
            state: {
                feeType,
                payableAmount: num,
                fullOutstanding: totalDue,
                paymentNote
            }
        });
    };

    return (
        <div className="fixed inset-0 z-40 min-h-screen bg-[#F4F7FB] pb-24 font-sans text-slate-800 overflow-y-auto overscroll-none">
            {/* Header */}
            <div className="bg-gradient-to-br from-[#42A5F5] to-[#1E6FD9] text-white px-6 pt-10 pb-24 rounded-b-[3.5rem] shadow-lg">
                <div className="max-w-2xl mx-auto flex justify-between items-center">
                    <button onClick={() => navigate(-1)} className="bg-white/20 hover:bg-white/30 p-2.5 rounded-2xl border border-white/25 active:scale-90 transition-all">
                        <ArrowLeft size={22} />
                    </button>
                    <div className="text-center">
                        <h1 className="text-3xl font-black italic tracking-tight">Fee Checkout</h1>
                        <p className="text-xs font-bold text-blue-100 uppercase tracking-widest mt-1">
                            {feeType} Fee Settlement
                        </p>
                    </div>
                    <div className="bg-white/20 p-2.5 rounded-2xl border border-white/25">
                        <CreditCard size={22} />
                    </div>
                </div>
            </div>

            <div className="px-4 sm:px-6 -mt-14 space-y-5 max-w-2xl mx-auto relative z-20">

                {/* Student & School Compact Card */}
                <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-lg space-y-4">
                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-3">
                            <div className="p-3 bg-blue-50 text-[#42A5F5] rounded-2xl"><User size={20} /></div>
                            <div>
                                <p className="text-base font-black text-slate-800 capitalize">{summary.studentName}</p>
                                <p className="text-xs font-bold text-slate-400">
                                    Class {summary.grade} • {summary.enrollmentNo}
                                </p>
                            </div>
                        </div>
                        <span className="px-3 py-1 rounded-xl bg-blue-50 text-[#1E6FD9] text-[10px] font-black uppercase">
                            {feeType}
                        </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs font-bold text-slate-500">
                        <div className="flex items-center gap-2"><School size={14} className="text-[#42A5F5] shrink-0" /> <span className="truncate">{summary.schoolName}</span></div>
                        <div className="flex items-center gap-2"><Phone size={14} className="text-[#42A5F5] shrink-0" /> <span>{summary.mobile || 'N/A'}</span></div>
                    </div>
                </div>

                {/* Itemized Pending Breakdown + Pending Months Clarity */}
                <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm space-y-3.5">
                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">Pending Dues Breakdown</p>

                    {feeType !== 'Transport' ? (
                        <div className="space-y-2 text-sm font-bold">
                            <div className="flex justify-between">
                                <span className="text-slate-500">Monthly &amp; Backlog Dues</span>
                                <span className="text-slate-800">₹{(summary.monthlyOutstanding || 0).toLocaleString('en-IN')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-slate-500">One-Time Yearly Charges</span>
                                <span className="text-slate-800">₹{(summary.oneTimeOutstanding || 0).toLocaleString('en-IN')}</span>
                            </div>
                            {(summary.extraChargesOutstanding || 0) > 0 && (
                                <div className="flex justify-between">
                                    <span className="text-slate-500">Extra Charges &amp; Fines</span>
                                    <span className="text-indigo-600">₹{(summary.extraChargesOutstanding || 0).toLocaleString('en-IN')}</span>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="flex justify-between text-sm font-bold">
                            <span className="text-slate-500">Transport Pending ({summary.routeName})</span>
                            <span className="text-slate-800">₹{totalDue.toLocaleString('en-IN')}</span>
                        </div>
                    )}

                    {/* Pending Months Chips */}
                    {(pendingMonths.length > 0 || carryForwardPending > 0) && (
                        <div className="pt-2.5 border-t border-slate-100 space-y-2">
                            <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                <Calendar size={13} className="text-rose-500" />
                                Pending Months Included ({pendingMonths.length})
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {carryForwardPending > 0 && (
                                    <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black">
                                        Prev. Session: ₹{carryForwardPending.toLocaleString('en-IN')}
                                    </span>
                                )}
                                {pendingMonths.map((m) => (
                                    <span
                                        key={m.fullMonth}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black border ${
                                            m.status === 'PARTIAL'
                                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                : 'bg-rose-50 text-rose-600 border-rose-200'
                                        }`}
                                    >
                                        {m.label} • ₹{Number(m.pending).toLocaleString('en-IN')}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="pt-3 border-t border-slate-100 flex justify-between items-center">
                        <span className="text-sm font-black text-slate-800 uppercase">Total Outstanding</span>
                        <span className="text-xl font-black text-[#1E6FD9]">₹{totalDue.toLocaleString('en-IN')}</span>
                    </div>
                </div>

                {/* FLEXIBLE AMOUNT SELECTOR */}
                <div className="bg-slate-900 text-white p-6 sm:p-7 rounded-[2.2rem] shadow-2xl space-y-5">
                    <div>
                        <span className="text-[10px] font-black uppercase tracking-widest text-[#42A5F5] flex items-center gap-1">
                            <Sparkles size={12} /> {allowPartial ? 'Flexible Payment Enabled' : 'Full Settlement'}
                        </span>
                        <h2 className="text-lg font-black mt-1">How much would you like to pay now?</h2>
                    </div>

                    {/* Quick Pick Chips */}
                    {quickPicks.length > 1 && (
                        <div className="flex flex-wrap gap-2">
                            {quickPicks.map((qp) => {
                                const selected = Number(payableAmount) === qp.amount;
                                return (
                                    <button
                                        key={qp.label}
                                        type="button"
                                        onClick={() => {
                                            setPayableAmount(qp.amount);
                                            setPaymentNote(qp.note);
                                            setAmountError('');
                                        }}
                                        className={`px-3.5 py-2 rounded-xl text-xs font-black border transition-all ${
                                            selected
                                                ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        {qp.label} (₹{qp.amount.toLocaleString('en-IN')})
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Editable Amount Box */}
                    <div className="bg-slate-950 rounded-2xl p-4 border border-slate-700 flex items-center gap-3">
                        <span className="text-3xl font-black text-[#42A5F5]">₹</span>
                        <input
                            type="number"
                            disabled={!allowPartial}
                            value={payableAmount}
                            onChange={(e) => {
                                setPayableAmount(e.target.value);
                                setPaymentNote('Partial / Custom Fee Payment');
                                setAmountError('');
                            }}
                            className="w-full bg-transparent text-3xl font-black text-white outline-none disabled:opacity-80"
                            placeholder="Enter amount"
                        />
                    </div>

                    {amountError && (
                        <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-2">
                            <AlertCircle size={15} /> {amountError}
                        </div>
                    )}

                    <div className="flex justify-between text-xs font-bold text-slate-400 pt-1">
                        <span>{allowPartial ? `Min: ₹${minAmount.toLocaleString('en-IN')}` : 'Full payment required'}</span>
                        <span>Balance after this payment: <strong className="text-emerald-400">₹{remainingAfterPay.toLocaleString('en-IN')}</strong></span>
                    </div>
                </div>

                {/* Proceed Button */}
                <button
                    type="button"
                    disabled={totalDue <= 0}
                    onClick={handleProceed}
                    className="w-full py-5 bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white rounded-[2rem] font-black uppercase tracking-widest text-sm flex items-center justify-center gap-2.5 shadow-xl shadow-blue-500/25 active:scale-95 transition-all disabled:opacity-50"
                >
                    <ShieldCheck size={20} />
                    Proceed to Pay ₹{(Number(payableAmount) || 0).toLocaleString('en-IN')}
                    <ChevronRight size={20} />
                </button>
            </div>
        </div>
    );
};

export default StudentCheckout;