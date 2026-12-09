import React, { useState, useMemo } from 'react';
import {
    ArrowLeft, Lock, ShieldCheck, KeyRound, Eye, EyeOff,
    CheckCircle2, AlertTriangle, Check, Sparkles, Loader2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import { motion, AnimatePresence } from 'framer-motion';

const ChangePassword = () => {
    const navigate = useNavigate();

    // Detect if opened inside AdminLayout vs standalone Student/Teacher/Staff view
    const isAdminLayout = useMemo(() => {
        try {
            const u = JSON.parse(localStorage.getItem('user') || '{}');
            return u?.role === 'admin';
        } catch {
            return false;
        }
    }, []);

    const [passwords, setPasswords] = useState({ old: '', new: '', confirm: '' });

    const [showOld, setShowOld] = useState(false);
    const [showNew, setShowNew] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);

    const [loading, setLoading] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
    };

    // Live Password Strength Computation
    const strength = useMemo(() => {
        const p = passwords.new || '';
        if (!p) return { score: 0, label: '', color: 'bg-slate-200', textColor: 'text-slate-400' };
        let score = 0;
        if (p.length >= 6) score++;
        if (p.length >= 8) score++;
        if (/[A-Z]/.test(p) && /[0-9]/.test(p)) score++;
        if (/[^A-Za-z0-9]/.test(p)) score++;

        if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-rose-500', textColor: 'text-rose-500' };
        if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500', textColor: 'text-amber-500' };
        if (score === 3) return { score: 3, label: 'Good', color: 'bg-[#42A5F5]', textColor: 'text-[#42A5F5]' };
        return { score: 4, label: 'Strong', color: 'bg-emerald-500', textColor: 'text-emerald-500' };
    }, [passwords.new]);

    const checks = useMemo(() => ({
        minLength: passwords.new.length >= 6,
        notSameAsOld: Boolean(passwords.new) && passwords.new !== passwords.old,
        matchesConfirm: Boolean(passwords.confirm) && passwords.new === passwords.confirm,
        hasMix: /[A-Za-z]/.test(passwords.new) && /[0-9]/.test(passwords.new)
    }), [passwords]);

    const handleUpdate = async (e) => {
        e.preventDefault();

        if (!passwords.old || !passwords.new || !passwords.confirm) {
            return triggerToast('All password fields are required! ⚠️', 'error');
        }
        if (passwords.new.length < 6) {
            return triggerToast('New password must be at least 6 characters long! ⚠️', 'error');
        }
        if (passwords.new === passwords.old) {
            return triggerToast('New password must be different from your current password! ⚠️', 'error');
        }
        if (passwords.new !== passwords.confirm) {
            return triggerToast('New passwords do not match! ⚠️', 'error');
        }

        setLoading(true);
        try {
            const { data } = await API.put('/auth/change-password', {
                oldPassword: passwords.old,
                newPassword: passwords.new
            });

            triggerToast(data?.message || 'Password updated successfully! 🛡️', 'success');
            setPasswords({ old: '', new: '', confirm: '' });

            setTimeout(() => {
                if (window.history.length > 1) {
                    navigate(-1);
                } else {
                    navigate('/settings', { replace: true });
                }
            }, 1800);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to update password. Please verify current password.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const inputBase =
        'w-full bg-slate-50 dark:bg-[#0B1120] py-3.5 pl-12 pr-12 rounded-2xl border border-slate-200 dark:border-slate-700/80 font-bold text-sm text-slate-800 dark:text-white placeholder-slate-400 outline-none focus:border-[#42A5F5] focus:bg-white dark:focus:bg-[#0F172A] focus:ring-4 focus:ring-blue-500/10 transition-all';

    return (
        <div
            className={`min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden ${
                isAdminLayout
                    ? 'relative w-full'
                    : 'fixed inset-0 z-30 overflow-y-auto overscroll-none'
            }`}
        >
            {/* ==================== TOAST OVERLAY ==================== */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0 }}
                        animate={{ y: 20, opacity: 1 }}
                        exit={{ y: -80, opacity: 0 }}
                        className={`fixed top-0 left-1/2 -translate-x-1/2 z-[150] px-6 py-3.5 rounded-2xl font-black text-xs sm:text-sm shadow-2xl flex items-center gap-2.5 max-w-[92vw] ${
                            toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                        }`}
                    >
                        {toast.type === 'success' ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertTriangle size={18} className="shrink-0" />}
                        <span>{toast.message}</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ==================== HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <ShieldCheck className="absolute -right-6 bottom-0 text-white/10 pointer-events-none" size={180} />

                <div className="max-w-xl mx-auto relative z-10 flex items-center gap-4">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                    >
                        <ArrowLeft size={20} />
                    </button>
                    <div>
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                            <Sparkles size={11} /> Account Security
                        </div>
                        <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                            Change Password
                        </h1>
                        <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                            Keep your EduFlowAI account protected with a strong password
                        </p>
                    </div>
                </div>
            </div>

            {/* ==================== FORM CARD ==================== */}
            <div className="max-w-xl mx-auto px-4 md:px-6 -mt-14 relative z-20">
                <motion.form
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    onSubmit={handleUpdate}
                    className="bg-white dark:bg-[#131C31] p-6 md:p-8 rounded-[2rem] shadow-xl border border-slate-200/80 dark:border-slate-800 space-y-5"
                >
                    {/* 1. CURRENT PASSWORD */}
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                            Current Password *
                        </label>
                        <div className="relative">
                            <Lock size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type={showOld ? 'text' : 'password'}
                                autoComplete="current-password"
                                placeholder="Enter current password"
                                className={inputBase}
                                value={passwords.old}
                                onChange={(e) => setPasswords({ ...passwords, old: e.target.value })}
                                disabled={loading}
                                required
                            />
                            <button
                                type="button"
                                onClick={() => setShowOld(!showOld)}
                                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#42A5F5] transition-colors"
                            >
                                {showOld ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                        </div>
                    </div>

                    {/* 2. NEW PASSWORD + STRENGTH BAR */}
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between px-1">
                            <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                New Password *
                            </label>
                            {strength.label && (
                                <span className={`text-[10px] font-black uppercase tracking-wider ${strength.textColor}`}>
                                    {strength.label}
                                </span>
                            )}
                        </div>
                        <div className="relative">
                            <KeyRound size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type={showNew ? 'text' : 'password'}
                                autoComplete="new-password"
                                placeholder="Minimum 6 characters"
                                className={inputBase}
                                value={passwords.new}
                                onChange={(e) => setPasswords({ ...passwords, new: e.target.value })}
                                disabled={loading}
                                required
                            />
                            <button
                                type="button"
                                onClick={() => setShowNew(!showNew)}
                                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#42A5F5] transition-colors"
                            >
                                {showNew ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                        </div>

                        {/* 4-Segment Strength Bar */}
                        {passwords.new && (
                            <div className="flex gap-1.5 pt-1 px-1">
                                {[1, 2, 3, 4].map((lvl) => (
                                    <div
                                        key={lvl}
                                        className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                                            strength.score >= lvl ? strength.color : 'bg-slate-200 dark:bg-slate-800'
                                        }`}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {/* 3. CONFIRM NEW PASSWORD */}
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                            Confirm New Password *
                        </label>
                        <div className="relative">
                            <ShieldCheck size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type={showConfirm ? 'text' : 'password'}
                                autoComplete="new-password"
                                placeholder="Re-enter new password"
                                className={`${inputBase} ${
                                    passwords.confirm && passwords.new !== passwords.confirm
                                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                                        : passwords.confirm && passwords.new === passwords.confirm
                                            ? 'border-emerald-400 focus:border-emerald-500'
                                            : ''
                                }`}
                                value={passwords.confirm}
                                onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
                                disabled={loading}
                                required
                            />
                            <button
                                type="button"
                                onClick={() => setShowConfirm(!showConfirm)}
                                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#42A5F5] transition-colors"
                            >
                                {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                        </div>
                        {passwords.confirm && passwords.new !== passwords.confirm && (
                            <p className="text-[11px] font-black text-rose-500 ml-1">
                                Passwords do not match!
                            </p>
                        )}
                    </div>

                    {/* LIVE REQUIREMENTS CHECKLIST */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                            { ok: checks.minLength, label: 'At least 6 characters' },
                            { ok: checks.hasMix, label: 'Letters & numbers (recommended)' },
                            { ok: checks.notSameAsOld, label: 'Different from current password' },
                            { ok: checks.matchesConfirm, label: 'Matches confirm password' }
                        ].map((rule, idx) => (
                            <div key={idx} className="flex items-center gap-2 text-xs font-bold">
                                <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                    rule.ok
                                        ? 'bg-emerald-500 text-white'
                                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                                }`}>
                                    <Check size={10} strokeWidth={3} />
                                </span>
                                <span className={rule.ok ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400'}>
                                    {rule.label}
                                </span>
                            </div>
                        ))}
                    </div>

                    {/* SUBMIT BUTTON */}
                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white font-black uppercase tracking-widest text-xs shadow-xl shadow-blue-500/25 flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                    >
                        {loading ? (
                            <>
                                <Loader2 size={17} className="animate-spin" />
                                <span>Updating Password...</span>
                            </>
                        ) : (
                            <>
                                <ShieldCheck size={17} />
                                <span>Update Password</span>
                            </>
                        )}
                    </button>
                </motion.form>
            </div>
        </div>
    );
};

export default ChangePassword;