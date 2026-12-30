import React, { useState, useEffect } from 'react';
import {
    ShieldCheck, AlertCircle, Trash2, Lock, Plus, ArrowLeft, ShieldAlert
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import Toast from '../../components/Toast';

const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

const TransportExemptions = () => {
    const navigate = useNavigate();
    const currentYear = new Date().getFullYear();
    const [exemptions, setExemptions] = useState([]);
    const [selectedMonth, setSelectedMonth] = useState('');
    const [selectedYear, setSelectedYear] = useState(currentYear);
    const [loading, setLoading] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
    };

    const fetchExemptions = async () => {
        try {
            const { data } = await api.get('/fees/settings/transport-exempt');
            setExemptions(Array.isArray(data) ? data : []);
        } catch {
            showToast('Failed to load exemptions', 'error');
        }
    };

    useEffect(() => {
        fetchExemptions();
    }, []);

    const handleAddExemption = async () => {
        setLoading(true);
        try {
            await api.post('/fees/settings/transport-exempt', {
                monthIndex: Number(selectedMonth),
                year: Number(selectedYear)
            });
            showToast(`Transport fees disabled for ${MONTHS[Number(selectedMonth)]} ${selectedYear}!`);
            setShowConfirm(false);
            setSelectedMonth('');
            fetchExemptions();
        } catch (err) {
            showToast(err.response?.data?.message || 'Operation failed', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleRemove = async (id) => {
        try {
            await api.delete(`/fees/settings/transport-exempt/${id}`);
            showToast('Exemption reverted! Fees active again.');
            fetchExemptions();
        } catch (err) {
            showToast(err.response?.data?.message || '24-Hour undo window expired!', 'error');
        }
    };

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] -mt-px pb-24 font-sans text-slate-800 dark:text-slate-100">
            {toast.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast({ show: false, message: '', type: 'success' })} />}

            <div className="bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9] dark:from-[#1E3A8A] dark:to-[#3B82F6] text-white px-5 md:px-10 pt-8 pb-20 rounded-b-[3rem] shadow-lg">
                <div className="max-w-5xl mx-auto flex items-center gap-4">
                    <button onClick={() => navigate(-1)} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white">
                        <ArrowLeft size={20} />
                    </button>
                    <div>
                        <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">Transport Fee Exemptions</h1>
                        <p className="text-xs font-bold text-blue-100 mt-0.5">Pause Bus Fees for Vacation Months (Students &amp; Staff Payroll)</p>
                    </div>
                </div>
            </div>

            <div className="max-w-5xl mx-auto px-4 md:px-8 -mt-12 relative z-20 space-y-5">
                <div className="bg-white dark:bg-[#131C31] p-6 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-start gap-4">
                    <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 shrink-0">
                        <ShieldAlert size={24} />
                    </div>
                    <div>
                        <h2 className="text-base font-black">Exempt Vacation / Closed Months</h2>
                        <p className="text-xs font-semibold text-slate-400 mt-1">
                            Exempted months charge ₹0 transport fee for students AND skip automatic staff transport payroll deduction. Reversible within 24 hours.
                        </p>
                    </div>
                </div>

                <div className="bg-white dark:bg-[#131C31] p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row gap-3">
                    <select
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        className="flex-1 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                    >
                        <option value="">Select Month to Exempt...</option>
                        {MONTHS.map((m, idx) => (
                            <option key={m} value={idx}>{m}</option>
                        ))}
                    </select>
                    <select
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(Number(e.target.value))}
                        className="sm:w-32 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-black"
                    >
                        {[currentYear - 1, currentYear, currentYear + 1].map((yr) => (
                            <option key={yr} value={yr}>{yr}</option>
                        ))}
                    </select>
                    <button
                        onClick={() => {
                            if (selectedMonth === '') return showToast('Select a month first!', 'error');
                            setShowConfirm(true);
                        }}
                        className="px-6 py-3.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md"
                    >
                        <Plus size={15} /> Disable Fees
                    </button>
                </div>

                <div className="bg-white dark:bg-[#131C31] p-6 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                    <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                        <ShieldCheck size={16} className="text-[#42A5F5]" /> Active Exemptions ({exemptions.length})
                    </h3>

                    {exemptions.length === 0 ? (
                        <p className="py-10 text-center text-xs font-bold text-slate-400">No exempted months configured.</p>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {exemptions.map((ex) => {
                                const isExpired = (Date.now() - new Date(ex.createdAt).getTime()) / (1000 * 60 * 60) > 24;
                                return (
                                    <div key={ex._id} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-sm font-black">{MONTHS[ex.monthIndex]} {ex.year}</p>
                                            <p className="text-[11px] font-semibold text-slate-400">
                                                Added {new Date(ex.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                                            </p>
                                        </div>
                                        {isExpired ? (
                                            <span className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 text-[10px] font-black uppercase inline-flex items-center gap-1">
                                                <Lock size={12} /> Locked
                                            </span>
                                        ) : (
                                            <button
                                                onClick={() => handleRemove(ex._id)}
                                                className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white text-[11px] font-black uppercase inline-flex items-center gap-1"
                                            >
                                                <Trash2 size={13} /> Revert
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {showConfirm && (
                <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                    <div onClick={() => setShowConfirm(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <div className="relative z-10 bg-white dark:bg-[#131C31] rounded-[2.2rem] p-7 max-w-sm w-full shadow-2xl text-center space-y-4">
                        <AlertCircle size={40} className="mx-auto text-rose-500" />
                        <h3 className="text-lg font-black">Disable Bus Fees?</h3>
                        <p className="text-xs font-semibold text-slate-400">
                            Exempt <span className="text-rose-500 font-black">{MONTHS[Number(selectedMonth)]} {selectedYear}</span> from transport billing? Undo is available for 24 hours.
                        </p>
                        <div className="flex gap-3">
                            <button onClick={() => setShowConfirm(false)} className="flex-1 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black uppercase">Cancel</button>
                            <button disabled={loading} onClick={handleAddExemption} className="flex-1 py-3 rounded-xl bg-rose-500 text-white text-xs font-black uppercase">
                                {loading ? 'Saving...' : 'Confirm'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default TransportExemptions;