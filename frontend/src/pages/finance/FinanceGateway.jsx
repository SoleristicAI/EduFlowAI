import React, { useState, useEffect } from 'react';
import {
    ShieldCheck, Eye, CheckCircle, User, X, Zap, Landmark, Smartphone,
    Phone, UserCheck, ArrowLeft, History, ChevronDown, Copy, Check,
    Sliders, Lock, KeyRound, Save, AlertCircle, Edit3, FlaskConical,
    Loader2, RotateCcw
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Loader from '../../components/Loader';

const isLocalEnv =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

const rawApiUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '';
const BASE_URL = rawApiUrl
    ? rawApiUrl.replace('/api', '')
    : (isLocalEnv
        ? 'http://localhost:5000'
        : 'https://eduflowai-3a47.onrender.com');

const EMPTY_CONFIG = {
    eazypay: { isEnabled: false, mode: 'LIVE', merchantId: '', submerchantId: '45', aesKey: '', hasAesKey: false },
    upi: { isActive: false, upiId: '', merchantName: '' },
    bankDetails: { isEnabled: false, accountHolder: '', bankName: '', accountNumber: '', ifscCode: '' },
    flexibleRules: { allowPartialPayment: true, minPartialAmount: 500 }
};

const FinanceGateway = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('eazypay'); // 'eazypay' | 'upi' | 'bank' | 'rules'
    const [testingPanelOpen, setTestingPanelOpen] = useState(false);
    const [copiedCb, setCopiedCb] = useState(false);

    const [callbackUrl, setCallbackUrl] = useState('');
    const [savedConfig, setSavedConfig] = useState(EMPTY_CONFIG);
    const [draftConfig, setDraftConfig] = useState(EMPTY_CONFIG);

    // Per-tab independent edit & inline saving states
    const [editMode, setEditMode] = useState({
        eazypay: false,
        upi: false,
        bank: false,
        rules: false
    });
    const [savingTab, setSavingTab] = useState(null); // 'eazypay' | 'upi' | 'bank' | 'rules' | 'testing' | null

    const [pendingList, setPendingList] = useState([]);
    const [resolvedList, setResolvedList] = useState([]);
    const [feedLoading, setFeedLoading] = useState(false);
    const [selectedSignal, setSelectedSignal] = useState(null);
    const [isZoomed, setIsZoomed] = useState(false);
    const [toast, setToast] = useState({ show: false, msg: '', isError: false });

    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionOpen, setIsSessionOpen] = useState(false);

    const triggerToast = (msg, isError = false) => {
        setToast({ show: true, msg, isError });
        setTimeout(() => setToast({ show: false, msg: '', isError: false }), 3500);
    };

    const normalizeConfig = (d = {}) => ({
        eazypay: {
            isEnabled: Boolean(d.eazypay?.isEnabled),
            mode: d.eazypay?.mode || 'LIVE',
            merchantId: d.eazypay?.merchantId || '',
            submerchantId: d.eazypay?.submerchantId || '45',
            aesKey: '',
            hasAesKey: Boolean(d.eazypay?.hasAesKey)
        },
        upi: {
            isActive: Boolean(d.upi?.isActive),
            upiId: d.upi?.upiId || '',
            merchantName: d.upi?.merchantName || ''
        },
        bankDetails: {
            isEnabled: Boolean(d.bankDetails?.isEnabled),
            accountHolder: d.bankDetails?.accountHolder || '',
            bankName: d.bankDetails?.bankName || '',
            accountNumber: d.bankDetails?.accountNumber || '',
            ifscCode: d.bankDetails?.ifscCode || ''
        },
        flexibleRules: {
            allowPartialPayment: d.flexibleRules?.allowPartialPayment !== false,
            minPartialAmount: Number(d.flexibleRules?.minPartialAmount) || 500
        }
    });

    const fetchFeedOnly = async (sessionParam) => {
        try {
            setFeedLoading(true);
            const { data } = await API.get(`/fees/gateway/activity-feed?session=${encodeURIComponent(sessionParam || '')}`);
            setPendingList(data?.pending || []);
            setResolvedList(data?.resolved || []);
        } catch {
            triggerToast('Failed to refresh activity feed.', true);
        } finally {
            setFeedLoading(false);
        }
    };

    const loadInitialTerminal = async (sessionParam) => {
        try {
            setLoading(true);
            const [cfgRes, feedRes] = await Promise.all([
                API.get('/fees/gateway/config'),
                API.get(`/fees/gateway/activity-feed?session=${encodeURIComponent(sessionParam || '')}`)
            ]);

            const d = cfgRes.data || {};
            const norm = normalizeConfig(d);
            setCallbackUrl(d.callbackUrl || '');
            setSavedConfig(norm);
            setDraftConfig(norm);

            // Auto open edit mode only for unconfigured channels; configured channels start in Saved state
            setEditMode({
                eazypay: !norm.eazypay.merchantId && !norm.eazypay.hasAesKey,
                upi: !norm.upi.upiId,
                bank: !norm.bankDetails.accountNumber,
                rules: false
            });

            // If localhost and sandbox was previously left active, open Testing view automatically
            if (isLocalEnv && norm.eazypay.isEnabled && norm.eazypay.mode === 'SANDBOX') {
                setTestingPanelOpen(true);
            }

            setPendingList(feedRes.data?.pending || []);
            setResolvedList(feedRes.data?.resolved || []);
        } catch {
            triggerToast('Failed to sync Finance Terminal.', true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const init = async () => {
            try {
                const { data } = await API.get('/users/general/session-info');
                setActiveSession(data.activeSession);
                setAvailableSessions(data.allAvailableSessions || [data.activeSession]);
                await loadInitialTerminal(data.activeSession);
            } catch {
                await loadInitialTerminal('');
            }
        };
        init();
    }, []);

    // Independent per-tab save (NO full page reload, inline loader only inside that box)
    const handleSaveSection = async (tabKey) => {
        setSavingTab(tabKey);
        try {
            const payload = {
                eazypay: { ...savedConfig.eazypay },
                upi: { ...savedConfig.upi },
                bankDetails: { ...savedConfig.bankDetails },
                flexibleRules: { ...savedConfig.flexibleRules }
            };

            if (tabKey === 'eazypay') {
                const safeMode = draftConfig.eazypay.mode === 'UAT' ? 'UAT' : 'LIVE';
                payload.eazypay = { ...draftConfig.eazypay, mode: safeMode };
            } else if (tabKey === 'upi') {
                payload.upi = { ...draftConfig.upi };
            } else if (tabKey === 'bank') {
                payload.bankDetails = { ...draftConfig.bankDetails };
            } else if (tabKey === 'rules') {
                payload.flexibleRules = { ...draftConfig.flexibleRules };
            }

            const { data } = await API.post('/fees/gateway/config', payload);

            // Sync fresh saved config silently without showing full-page loader
            const { data: fresh } = await API.get('/fees/gateway/config');
            const norm = normalizeConfig(fresh);
            setSavedConfig(norm);
            setDraftConfig((prev) => ({
                ...prev,
                eazypay: tabKey === 'eazypay' ? norm.eazypay : prev.eazypay,
                upi: tabKey === 'upi' ? norm.upi : prev.upi,
                bankDetails: tabKey === 'bank' ? norm.bankDetails : prev.bankDetails,
                flexibleRules: tabKey === 'rules' ? norm.flexibleRules : prev.flexibleRules
            }));

            setEditMode((prev) => ({ ...prev, [tabKey]: false }));
            triggerToast(data.message || 'Settings saved successfully! ✅');
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to save settings.', true);
        } finally {
            setSavingTab(null);
        }
    };

    // Cancel edit on a single tab and restore last saved values
    const handleCancelEdit = (tabKey) => {
        setDraftConfig((prev) => ({
            ...prev,
            eazypay: tabKey === 'eazypay' ? { ...savedConfig.eazypay } : prev.eazypay,
            upi: tabKey === 'upi' ? { ...savedConfig.upi } : prev.upi,
            bankDetails: tabKey === 'bank' ? { ...savedConfig.bankDetails } : prev.bankDetails,
            flexibleRules: tabKey === 'rules' ? { ...savedConfig.flexibleRules } : prev.flexibleRules
        }));
        setEditMode((prev) => ({ ...prev, [tabKey]: false }));
    };

    // Exclusive Local Sandbox Testing toggle (turns off live UPI/Bank while Sandbox is ON)
    const handleToggleSandboxMode = async (enableSandbox) => {
        if (!isLocalEnv) return;
        setSavingTab('testing');
        try {
            const payload = enableSandbox
                ? {
                    eazypay: { ...savedConfig.eazypay, isEnabled: true, mode: 'SANDBOX' },
                    upi: { ...savedConfig.upi, isActive: false },
                    bankDetails: { ...savedConfig.bankDetails, isEnabled: false },
                    flexibleRules: { ...savedConfig.flexibleRules }
                }
                : {
                    eazypay: { ...savedConfig.eazypay, isEnabled: false, mode: 'LIVE' },
                    upi: { ...savedConfig.upi },
                    bankDetails: { ...savedConfig.bankDetails },
                    flexibleRules: { ...savedConfig.flexibleRules }
                };

            await API.post('/fees/gateway/config', payload);
            const { data: fresh } = await API.get('/fees/gateway/config');
            const norm = normalizeConfig(fresh);
            setSavedConfig(norm);
            setDraftConfig(norm);

            if (!enableSandbox) {
                setTestingPanelOpen(false);
                triggerToast('Sandbox Test Mode turned OFF. Normal tabs unlocked! ✅');
            } else {
                triggerToast('Sandbox Test Mode ACTIVE! Live UPI & Bank paused for testing.');
            }
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to update Test Mode.', true);
        } finally {
            setSavingTab(null);
        }
    };

    const handleAuditAction = async (feeId, action) => {
        try {
            const route = action === 'verify' ? '/fees/audit/verify-payment' : '/fees/audit/reject-payment';
            const { data } = await API.post(route, { feeId });
            if (data.success) {
                triggerToast(action === 'verify' ? 'Payment Approved & Ledger Updated! ✅' : 'Payment Rejected.');
                setSelectedSignal(null);
                await fetchFeedOnly(activeSession);
            }
        } catch {
            triggerToast('Action failed. Please retry.', true);
        }
    };

    const copyCallback = () => {
        navigator.clipboard?.writeText(callbackUrl);
        setCopiedCb(true);
        setTimeout(() => setCopiedCb(false), 2000);
    };

    if (loading) return <Loader />;

    const isSandboxActive = isLocalEnv && savedConfig.eazypay.isEnabled && savedConfig.eazypay.mode === 'SANDBOX';
    const otherTabsLocked = isLocalEnv && (testingPanelOpen || isSandboxActive);

    const getInputCls = (isEditable) =>
        `w-full px-4 py-3.5 rounded-2xl border font-bold text-sm outline-none transition-all ${
            isEditable
                ? 'bg-slate-50 border-slate-200 text-slate-800 focus:bg-white focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10'
                : 'bg-slate-100/80 border-slate-200/70 text-slate-600 cursor-not-allowed'
        }`;

    // Reusable Header bar inside each settings tab (Top Edit / Cancel button)
    const renderTabTopBar = (tabKey, title, subtitle) => {
        const isEditing = editMode[tabKey];
        const isSavingThis = savingTab === tabKey;
        return (
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                    <h3 className="text-sm font-black text-slate-800 uppercase tracking-wide">{title}</h3>
                    <p className="text-[11px] font-semibold text-slate-400">{subtitle}</p>
                </div>

                {!isEditing ? (
                    <button
                        type="button"
                        disabled={Boolean(savingTab)}
                        onClick={() => setEditMode((p) => ({ ...p, [tabKey]: true }))}
                        className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-[#42A5F5] text-[#1E6FD9] hover:text-white text-xs font-black uppercase flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
                    >
                        <Edit3 size={13} /> Edit
                    </button>
                ) : (
                    <button
                        type="button"
                        disabled={isSavingThis}
                        onClick={() => handleCancelEdit(tabKey)}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-500 text-xs font-black uppercase flex items-center gap-1 transition-all shrink-0"
                    >
                        <RotateCcw size={12} /> Cancel
                    </button>
                )}
            </div>
        );
    };

    // Reusable Footer inside each settings tab (Save button OR Saved badge)
    const renderTabFooter = (tabKey, saveLabel) => {
        const isEditing = editMode[tabKey];
        const isSavingThis = savingTab === tabKey;

        if (!isEditing) {
            return (
                <div className="w-full py-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2">
                    <CheckCircle size={16} /> Saved
                </div>
            );
        }

        return (
            <button
                type="button"
                disabled={isSavingThis}
                onClick={() => handleSaveSection(tabKey)}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-70"
            >
                {isSavingThis ? (
                    <>
                        <Loader2 size={16} className="animate-spin" /> Saving...
                    </>
                ) : (
                    <>
                        <Save size={16} /> {saveLabel}
                    </>
                )}
            </button>
        );
    };

    return (
        <div className="min-h-screen bg-[#F4F7FB] text-slate-800 p-4 sm:p-6 pb-28 font-sans fixed inset-0 overflow-y-auto overscroll-none">

            {/* Toast */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0, x: '-50%' }}
                        animate={{ y: 20, opacity: 1, x: '-50%' }}
                        exit={{ y: -80, opacity: 0, x: '-50%' }}
                        className={`fixed top-0 left-1/2 z-[9999] px-6 py-3.5 rounded-2xl shadow-2xl font-black text-xs sm:text-sm text-white flex items-center gap-2.5 ${toast.isError ? 'bg-rose-500' : 'bg-emerald-500'}`}
                    >
                        {toast.isError ? <AlertCircle size={18} /> : <CheckCircle size={18} />}
                        <span>{toast.msg}</span>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="max-w-7xl mx-auto space-y-6">
                {/* Header */}
                <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white p-6 sm:p-8 rounded-[2.2rem] shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 transition-all active:scale-95"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-3 py-1 rounded-full">
                                School Finance Payment Hub
                            </span>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-1.5">
                                Eazypay &amp; Direct Collection Setup
                            </h1>
                            <p className="text-xs sm:text-sm text-blue-100 font-semibold mt-0.5">
                                Configure each payment channel independently — ICICI Eazypay, UPI, Bank &amp; Flexible Rules
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {isSandboxActive ? (
                            <span className="px-3.5 py-2 rounded-xl text-[11px] font-black uppercase border bg-amber-400/25 border-amber-300/60 text-amber-100 flex items-center gap-1.5">
                                <FlaskConical size={13} /> Local Test Mode Active
                            </span>
                        ) : (
                            <>
                                <span className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase border ${savedConfig.eazypay.isEnabled ? 'bg-emerald-500/25 border-emerald-300/40 text-white' : 'bg-white/10 border-white/20 text-blue-100'}`}>
                                    Eazypay: {savedConfig.eazypay.isEnabled ? savedConfig.eazypay.mode : 'OFF'}
                                </span>
                                <span className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase border ${savedConfig.upi.isActive ? 'bg-emerald-500/25 border-emerald-300/40 text-white' : 'bg-white/10 border-white/20 text-blue-100'}`}>
                                    UPI: {savedConfig.upi.isActive ? 'ON' : 'OFF'}
                                </span>
                                <span className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase border ${savedConfig.bankDetails.isEnabled ? 'bg-emerald-500/25 border-emerald-300/40 text-white' : 'bg-white/10 border-white/20 text-blue-100'}`}>
                                    Bank: {savedConfig.bankDetails.isEnabled ? 'ON' : 'OFF'}
                                </span>
                            </>
                        )}
                    </div>
                </div>

                {/* Main Split Grid */}
                <div className="grid lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT: MULTI-CHANNEL INDEPENDENT GATEWAY CONFIGURATION */}
                    <div className="lg:col-span-5 space-y-4">

                        {/* LOCALHOST-ONLY SEPARATE TEST MODE BUTTON */}
                        {isLocalEnv && (
                            <div className="bg-slate-900 text-white p-4 rounded-2xl border border-slate-700 shadow-lg flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <div className={`p-2.5 rounded-xl ${otherTabsLocked ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-amber-400'}`}>
                                        <FlaskConical size={18} />
                                    </div>
                                    <div>
                                        <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                                            Localhost Developer Testing
                                        </p>
                                        <p className="text-[11px] font-semibold text-slate-400">
                                            {otherTabsLocked ? 'Other tabs locked while Testing Mode is open' : 'Hidden automatically on live domain'}
                                        </p>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => {
                                        if (testingPanelOpen) {
                                            if (isSandboxActive) {
                                                handleToggleSandboxMode(false);
                                            } else {
                                                setTestingPanelOpen(false);
                                            }
                                        } else {
                                            setTestingPanelOpen(true);
                                        }
                                    }}
                                    className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider shrink-0 transition-all active:scale-95 ${
                                        testingPanelOpen
                                            ? 'bg-rose-500 hover:bg-rose-600 text-white'
                                            : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                    }`}
                                >
                                    {testingPanelOpen ? 'Exit Test' : 'Test Mode'}
                                </button>
                            </div>
                        )}

                        {/* SETTINGS CARD BOX */}
                        <div className="bg-white rounded-[2rem] border border-slate-200/80 shadow-sm overflow-hidden relative">

                            {/* INLINE BOX LOADER OVERLAY (Only covers this card while saving, no full page reload!) */}
                            <AnimatePresence>
                                {savingTab && (
                                    <motion.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        className="absolute inset-0 z-30 bg-white/80 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2.5"
                                    >
                                        <Loader2 size={32} className="text-[#42A5F5] animate-spin" />
                                        <p className="text-xs font-black uppercase tracking-widest text-[#1E6FD9]">
                                            Saving Settings...
                                        </p>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* 4 Channel Tabs (Disabled / Locked when Local Testing is open) */}
                            <div className="grid grid-cols-4 gap-1 p-2 bg-slate-50 border-b border-slate-200/80">
                                {[
                                    { id: 'eazypay', label: 'Eazypay', icon: Zap, activeDot: savedConfig.eazypay.isEnabled && savedConfig.eazypay.mode !== 'SANDBOX' },
                                    { id: 'upi', label: 'UPI', icon: Smartphone, activeDot: savedConfig.upi.isActive },
                                    { id: 'bank', label: 'Bank', icon: Landmark, activeDot: savedConfig.bankDetails.isEnabled },
                                    { id: 'rules', label: 'Flexible', icon: Sliders, activeDot: savedConfig.flexibleRules.allowPartialPayment }
                                ].map((t) => {
                                    const Icon = t.icon;
                                    const active = !otherTabsLocked && activeTab === t.id;
                                    return (
                                        <button
                                            key={t.id}
                                            type="button"
                                            disabled={otherTabsLocked}
                                            onClick={() => setActiveTab(t.id)}
                                            className={`relative py-2.5 px-2 rounded-xl text-[11px] font-black uppercase flex flex-col items-center gap-1 transition-all ${
                                                otherTabsLocked
                                                    ? 'opacity-35 cursor-not-allowed text-slate-400'
                                                    : active
                                                        ? 'bg-[#42A5F5] text-white shadow-sm'
                                                        : 'text-slate-500 hover:bg-white'
                                            }`}
                                        >
                                            {t.activeDot && !otherTabsLocked && (
                                                <span className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${active ? 'bg-emerald-300' : 'bg-emerald-500'}`} />
                                            )}
                                            {otherTabsLocked ? <Lock size={14} /> : <Icon size={16} />}
                                            <span>{t.label}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="p-6 space-y-5">

                                {/* EXCLUSIVE LOCAL TESTING PANEL (When Test Mode Button Clicked) */}
                                {otherTabsLocked ? (
                                    <div className="space-y-5">
                                        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-black uppercase text-amber-700 flex items-center gap-1.5">
                                                    <FlaskConical size={15} /> Sandbox Testing Mode
                                                </span>
                                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${isSandboxActive ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-600'}`}>
                                                    {isSandboxActive ? 'ON' : 'OFF'}
                                                </span>
                                            </div>
                                            <p className="text-xs font-semibold text-amber-800/80 leading-relaxed">
                                                Activating Sandbox lets you test instant Eazypay auto-verification and PDF receipts locally without ICICI Bank credentials. All live channels (UPI, Bank, Live Eazypay) stay paused until you exit Testing Mode.
                                            </p>
                                        </div>

                                        {isSandboxActive ? (
                                            <div className="space-y-3">
                                                <div className="w-full py-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2">
                                                    <CheckCircle size={16} /> Sandbox Active &amp; Saved
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => handleToggleSandboxMode(false)}
                                                    className="w-full py-4 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-black text-xs uppercase tracking-widest shadow-lg active:scale-95 transition-all"
                                                >
                                                    Turn OFF Testing &amp; Unlock All Tabs
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="space-y-3">
                                                <button
                                                    type="button"
                                                    onClick={() => handleToggleSandboxMode(true)}
                                                    className="w-full py-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-amber-300 font-black text-xs uppercase tracking-widest shadow-lg flex items-center justify-center gap-2 active:scale-95 transition-all"
                                                >
                                                    <FlaskConical size={16} /> Activate Sandbox Testing
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setTestingPanelOpen(false)}
                                                    className="w-full py-3 rounded-2xl bg-slate-100 text-slate-600 font-black text-xs uppercase tracking-wider"
                                                >
                                                    Back to Normal Tabs
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <>
                                        {/* TAB 1: ICICI EAZYPAY */}
                                        {activeTab === 'eazypay' && (
                                            <div className="space-y-4">
                                                {renderTabTopBar('eazypay', 'ICICI Eazypay', 'Auto-verified UPI, Cards & NetBanking')}

                                                <div className="flex items-center justify-between p-4 rounded-2xl bg-blue-50/70 border border-blue-100">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800">Enable Eazypay Gateway</p>
                                                        <p className="text-[11px] font-semibold text-slate-500">Direct settlement to school bank account</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={!editMode.eazypay}
                                                        onClick={() => setDraftConfig((p) => ({
                                                            ...p,
                                                            eazypay: {
                                                                ...p.eazypay,
                                                                isEnabled: !p.eazypay.isEnabled,
                                                                mode: p.eazypay.mode === 'SANDBOX' ? 'LIVE' : p.eazypay.mode
                                                            }
                                                        }))}
                                                        className={`w-12 h-7 rounded-full p-1 transition-colors ${!editMode.eazypay ? 'opacity-60 cursor-not-allowed' : ''} ${draftConfig.eazypay.isEnabled && draftConfig.eazypay.mode !== 'SANDBOX' ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                                    >
                                                        <div className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${draftConfig.eazypay.isEnabled && draftConfig.eazypay.mode !== 'SANDBOX' ? 'translate-x-5' : 'translate-x-0'}`} />
                                                    </button>
                                                </div>

                                                <div>
                                                    <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1.5 block">ICICI Environment</label>
                                                    <div className="grid grid-cols-2 gap-2">
                                                        {[
                                                            { id: 'LIVE', label: 'ICICI Live' },
                                                            { id: 'UAT', label: 'ICICI UAT' }
                                                        ].map((m) => {
                                                            const activeMode = draftConfig.eazypay.mode === 'UAT' ? 'UAT' : 'LIVE';
                                                            return (
                                                                <button
                                                                    key={m.id}
                                                                    type="button"
                                                                    disabled={!editMode.eazypay}
                                                                    onClick={() => setDraftConfig((p) => ({ ...p, eazypay: { ...p.eazypay, mode: m.id } }))}
                                                                    className={`py-2.5 rounded-xl text-xs font-black border transition-all ${!editMode.eazypay ? 'opacity-70 cursor-not-allowed' : ''} ${activeMode === m.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
                                                                >
                                                                    {m.label}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>

                                                <div>
                                                    <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">Eazypay Merchant ID (ICID)</label>
                                                    <input
                                                        type="text"
                                                        disabled={!editMode.eazypay}
                                                        placeholder="e.g. 384920"
                                                        value={draftConfig.eazypay.merchantId}
                                                        onChange={(e) => setDraftConfig((p) => ({ ...p, eazypay: { ...p.eazypay, merchantId: e.target.value } }))}
                                                        className={getInputCls(editMode.eazypay)}
                                                    />
                                                </div>

                                                <div className="grid grid-cols-2 gap-3">
                                                    <div>
                                                        <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">Submerchant ID</label>
                                                        <input
                                                            type="text"
                                                            disabled={!editMode.eazypay}
                                                            placeholder="45"
                                                            value={draftConfig.eazypay.submerchantId}
                                                            onChange={(e) => setDraftConfig((p) => ({ ...p, eazypay: { ...p.eazypay, submerchantId: e.target.value } }))}
                                                            className={getInputCls(editMode.eazypay)}
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">
                                                            AES Key (16 chars)
                                                        </label>
                                                        <input
                                                            type="password"
                                                            disabled={!editMode.eazypay}
                                                            maxLength={16}
                                                            placeholder={draftConfig.eazypay.hasAesKey ? '•••••••••••• (Saved)' : '16-char ICICI Key'}
                                                            value={draftConfig.eazypay.aesKey}
                                                            onChange={(e) => setDraftConfig((p) => ({ ...p, eazypay: { ...p.eazypay, aesKey: e.target.value } }))}
                                                            className={getInputCls(editMode.eazypay)}
                                                        />
                                                    </div>
                                                </div>

                                                <div className="p-3.5 rounded-2xl bg-slate-900 text-white space-y-1.5">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[10px] font-black uppercase tracking-wider text-blue-300 flex items-center gap-1">
                                                            <KeyRound size={11} /> Return URL (Submit to ICICI Bank)
                                                        </span>
                                                        <button type="button" onClick={copyCallback} className="text-[10px] font-black text-emerald-400 flex items-center gap-1">
                                                            {copiedCb ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                                                        </button>
                                                    </div>
                                                    <p className="text-[11px] font-mono text-slate-300 break-all">{callbackUrl}</p>
                                                </div>

                                                {renderTabFooter('eazypay', 'Save Eazypay Settings')}
                                            </div>
                                        )}

                                        {/* TAB 2: DIRECT UPI */}
                                        {activeTab === 'upi' && (
                                            <div className="space-y-4">
                                                {renderTabTopBar('upi', 'Direct UPI (Zero MDR)', 'Same-phone UPI App Launch + QR + UTR')}

                                                <div className="flex items-center justify-between p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800">Enable Direct UPI</p>
                                                        <p className="text-[11px] font-semibold text-slate-500">Parents pay directly to school VPA</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={!editMode.upi}
                                                        onClick={() => setDraftConfig((p) => ({ ...p, upi: { ...p.upi, isActive: !p.upi.isActive } }))}
                                                        className={`w-12 h-7 rounded-full p-1 transition-colors ${!editMode.upi ? 'opacity-60 cursor-not-allowed' : ''} ${draftConfig.upi.isActive ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                                    >
                                                        <div className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${draftConfig.upi.isActive ? 'translate-x-5' : 'translate-x-0'}`} />
                                                    </button>
                                                </div>

                                                <div>
                                                    <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">School UPI ID (VPA)</label>
                                                    <input
                                                        type="text"
                                                        disabled={!editMode.upi}
                                                        placeholder="e.g. schoolname@icici"
                                                        value={draftConfig.upi.upiId}
                                                        onChange={(e) => setDraftConfig((p) => ({ ...p, upi: { ...p.upi, upiId: e.target.value } }))}
                                                        className={getInputCls(editMode.upi)}
                                                    />
                                                </div>

                                                <div>
                                                    <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">Account / Merchant Name</label>
                                                    <input
                                                        type="text"
                                                        disabled={!editMode.upi}
                                                        placeholder="e.g. DPS Public School"
                                                        value={draftConfig.upi.merchantName}
                                                        onChange={(e) => setDraftConfig((p) => ({ ...p, upi: { ...p.upi, merchantName: e.target.value } }))}
                                                        className={getInputCls(editMode.upi)}
                                                    />
                                                </div>

                                                {renderTabFooter('upi', 'Save UPI Settings')}
                                            </div>
                                        )}

                                        {/* TAB 3: BANK ACCOUNT (NEFT / IMPS) */}
                                        {activeTab === 'bank' && (
                                            <div className="space-y-4">
                                                {renderTabTopBar('bank', 'Bank Transfer (NEFT / IMPS)', 'Parents transfer to school bank & submit UTR')}

                                                <div className="flex items-center justify-between p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800">Enable Bank Transfer</p>
                                                        <p className="text-[11px] font-semibold text-slate-500">Show Account No. &amp; IFSC on checkout</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={!editMode.bank}
                                                        onClick={() => setDraftConfig((p) => ({ ...p, bankDetails: { ...p.bankDetails, isEnabled: !p.bankDetails.isEnabled } }))}
                                                        className={`w-12 h-7 rounded-full p-1 transition-colors ${!editMode.bank ? 'opacity-60 cursor-not-allowed' : ''} ${draftConfig.bankDetails.isEnabled ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                                    >
                                                        <div className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${draftConfig.bankDetails.isEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                                    </button>
                                                </div>

                                                <div>
                                                    <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">Account Holder Name</label>
                                                    <input
                                                        type="text"
                                                        disabled={!editMode.bank}
                                                        placeholder="e.g. EduFlow Public School Trust"
                                                        value={draftConfig.bankDetails.accountHolder}
                                                        onChange={(e) => setDraftConfig((p) => ({ ...p, bankDetails: { ...p.bankDetails, accountHolder: e.target.value } }))}
                                                        className={getInputCls(editMode.bank)}
                                                    />
                                                </div>

                                                <div>
                                                    <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">Bank Name</label>
                                                    <input
                                                        type="text"
                                                        disabled={!editMode.bank}
                                                        placeholder="e.g. ICICI Bank"
                                                        value={draftConfig.bankDetails.bankName}
                                                        onChange={(e) => setDraftConfig((p) => ({ ...p, bankDetails: { ...p.bankDetails, bankName: e.target.value } }))}
                                                        className={getInputCls(editMode.bank)}
                                                    />
                                                </div>

                                                <div className="grid grid-cols-2 gap-3">
                                                    <div>
                                                        <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">Account Number</label>
                                                        <input
                                                            type="text"
                                                            disabled={!editMode.bank}
                                                            placeholder="Account No."
                                                            value={draftConfig.bankDetails.accountNumber}
                                                            onChange={(e) => setDraftConfig((p) => ({ ...p, bankDetails: { ...p.bankDetails, accountNumber: e.target.value } }))}
                                                            className={getInputCls(editMode.bank)}
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">IFSC Code</label>
                                                        <input
                                                            type="text"
                                                            disabled={!editMode.bank}
                                                            placeholder="ICIC0001234"
                                                            value={draftConfig.bankDetails.ifscCode}
                                                            onChange={(e) => setDraftConfig((p) => ({ ...p, bankDetails: { ...p.bankDetails, ifscCode: e.target.value.toUpperCase() } }))}
                                                            className={`${getInputCls(editMode.bank)} uppercase`}
                                                        />
                                                    </div>
                                                </div>

                                                {renderTabFooter('bank', 'Save Bank Details')}
                                            </div>
                                        )}

                                        {/* TAB 4: FLEXIBLE PARENT PAYMENT RULES */}
                                        {activeTab === 'rules' && (
                                            <div className="space-y-4">
                                                {renderTabTopBar('rules', 'Flexible Fee Rules', 'Control partial / custom parent payments')}

                                                <div className="flex items-center justify-between p-4 rounded-2xl bg-amber-50/70 border border-amber-100">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800">Allow Partial Payments</p>
                                                        <p className="text-[11px] font-semibold text-slate-500">Parents can pay any custom amount toward dues</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={!editMode.rules}
                                                        onClick={() => setDraftConfig((p) => ({ ...p, flexibleRules: { ...p.flexibleRules, allowPartialPayment: !p.flexibleRules.allowPartialPayment } }))}
                                                        className={`w-12 h-7 rounded-full p-1 transition-colors ${!editMode.rules ? 'opacity-60 cursor-not-allowed' : ''} ${draftConfig.flexibleRules.allowPartialPayment ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                                    >
                                                        <div className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${draftConfig.flexibleRules.allowPartialPayment ? 'translate-x-5' : 'translate-x-0'}`} />
                                                    </button>
                                                </div>

                                                {draftConfig.flexibleRules.allowPartialPayment && (
                                                    <div>
                                                        <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">
                                                            Minimum Partial Amount (₹)
                                                        </label>
                                                        <input
                                                            type="number"
                                                            min={1}
                                                            disabled={!editMode.rules}
                                                            value={draftConfig.flexibleRules.minPartialAmount}
                                                            onChange={(e) => setDraftConfig((p) => ({ ...p, flexibleRules: { ...p.flexibleRules, minPartialAmount: Number(e.target.value) } }))}
                                                            className={getInputCls(editMode.rules)}
                                                        />
                                                        <p className="text-[11px] font-semibold text-slate-400 mt-1.5 ml-1">
                                                            If total pending due is less than this, parents can pay the exact remaining balance.
                                                        </p>
                                                    </div>
                                                )}

                                                {renderTabFooter('rules', 'Save Flexible Rules')}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* RIGHT: UNIFIED AUDIT QUEUE + AUTO-VERIFIED EAZYPAY HISTORY */}
                    <div className="lg:col-span-7 space-y-6">
                        {/* Pending Manual Approvals */}
                        <div className="bg-white rounded-[2rem] p-6 border border-slate-200/80 shadow-sm relative">
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                                <div>
                                    <h2 className="text-lg font-black text-slate-800 uppercase">Pending Approvals (UPI / Bank)</h2>
                                    <p className="text-xs font-semibold text-slate-400">Eazypay payments auto-verify — only manual proofs appear here</p>
                                </div>
                                <span className="px-3.5 py-1.5 rounded-full bg-rose-50 text-rose-600 text-xs font-black uppercase">
                                    {pendingList.length} Pending
                                </span>
                            </div>

                            {feedLoading ? (
                                <div className="py-12 flex items-center justify-center">
                                    <Loader2 size={26} className="text-[#42A5F5] animate-spin" />
                                </div>
                            ) : pendingList.length === 0 ? (
                                <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                    <CheckCircle size={32} className="mx-auto text-emerald-400 mb-2" />
                                    <p className="text-xs font-black uppercase text-slate-400">All Caught Up — Zero Pending Proofs</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {pendingList.map((item) => (
                                        <div
                                            key={item._id}
                                            onClick={() => setSelectedSignal(item)}
                                            className="p-4 rounded-2xl bg-slate-50 hover:bg-blue-50/40 border border-slate-200/80 hover:border-[#42A5F5] flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-all"
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="p-3 rounded-xl bg-white border border-slate-200 text-[#42A5F5]">
                                                    <User size={20} />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-black text-slate-800 capitalize">{item.student?.name}</p>
                                                    <p className="text-[11px] font-bold text-slate-400">
                                                        {item.student?.grade} • {item.paymentMode} {item.utrNumber ? `• UTR: ${item.utrNumber}` : ''}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <div className="text-right">
                                                    <p className="text-lg font-black text-slate-800">₹{(item.amountPaid || 0).toLocaleString('en-IN')}</p>
                                                    <span className="text-[10px] font-black uppercase text-amber-600">Review Proof</span>
                                                </div>
                                                <Eye size={18} className="text-[#42A5F5]" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Resolved Online Transactions (Eazypay Auto + Manual Verified) */}
                        <div className="bg-white rounded-[2rem] p-6 border border-slate-200/80 shadow-sm">
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                                <h2 className="text-lg font-black text-slate-800 uppercase">Online Collection Ledger</h2>

                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setIsSessionOpen(!isSessionOpen)}
                                        className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-50 text-[#1E6FD9] text-xs font-black uppercase"
                                    >
                                        <History size={14} /> {activeSession || 'Session'} <ChevronDown size={14} />
                                    </button>
                                    {isSessionOpen && (
                                        <div className="absolute right-0 mt-2 w-40 bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden z-50">
                                            {availableSessions.map((s) => (
                                                <button
                                                    key={s}
                                                    type="button"
                                                    onClick={() => {
                                                        setActiveSession(s);
                                                        setIsSessionOpen(false);
                                                        fetchFeedOnly(s);
                                                    }}
                                                    className={`w-full px-4 py-2.5 text-left text-xs font-black ${activeSession === s ? 'bg-[#42A5F5] text-white' : 'text-slate-600 hover:bg-blue-50'}`}
                                                >
                                                    {s}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {feedLoading ? (
                                <div className="py-12 flex items-center justify-center">
                                    <Loader2 size={26} className="text-[#42A5F5] animate-spin" />
                                </div>
                            ) : resolvedList.length === 0 ? (
                                <p className="text-center py-10 text-xs font-black uppercase text-slate-400">No online transactions yet</p>
                            ) : (
                                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                                    {resolvedList.map((item) => (
                                        <div
                                            key={item._id}
                                            onClick={() => setSelectedSignal(item)}
                                            className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:border-blue-200"
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className={`p-2.5 rounded-xl ${item.status === 'Verified' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-500'}`}>
                                                    {item.status === 'Verified' ? <CheckCircle size={18} /> : <X size={18} />}
                                                </div>
                                                <div>
                                                    <p className="text-sm font-black text-slate-800 capitalize">{item.student?.name}</p>
                                                    <p className="text-[11px] font-bold text-slate-400">
                                                        {item.student?.grade} • {item.gateway === 'Eazypay' ? 'Eazypay Auto' : item.paymentMode} • Ref: {(item.gatewayTxnId || item.utrNumber || item._id.slice(-8)).toUpperCase()}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-base font-black text-slate-800">₹{(item.amountPaid || 0).toLocaleString('en-IN')}</p>
                                                <span className={`text-[10px] font-black uppercase ${item.status === 'Verified' ? 'text-emerald-600' : 'text-rose-500'}`}>
                                                    {item.verifiedBy === 'Eazypay-Auto' ? 'Auto-Verified ⚡' : item.status}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Proof Review Modal */}
            <AnimatePresence>
                {selectedSignal && (
                    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md">
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.94, opacity: 0 }}
                            className="bg-white w-full max-w-3xl max-h-[90vh] rounded-[2rem] overflow-hidden shadow-2xl flex flex-col md:flex-row relative"
                        >
                            <button
                                type="button"
                                onClick={() => setSelectedSignal(null)}
                                className="absolute top-4 right-4 z-20 p-2 bg-slate-100 hover:bg-rose-500 hover:text-white rounded-full"
                            >
                                <X size={18} />
                            </button>

                            <div className="md:w-1/2 bg-slate-50 p-6 flex items-center justify-center">
                                {selectedSignal.paymentScreenshot ? (
                                    <img
                                        src={selectedSignal.paymentScreenshot.startsWith('http') ? selectedSignal.paymentScreenshot : `${BASE_URL}${selectedSignal.paymentScreenshot}`}
                                        onClick={() => setIsZoomed(true)}
                                        className="max-h-[65vh] object-contain rounded-2xl border border-slate-200 cursor-zoom-in"
                                        alt="Payment Proof"
                                    />
                                ) : (
                                    <div className="text-center p-8 space-y-2">
                                        <ShieldCheck size={48} className="mx-auto text-[#42A5F5]" />
                                        <p className="text-sm font-black text-slate-700 uppercase">Digital Gateway / UTR Record</p>
                                        <p className="text-xs font-bold text-slate-500">
                                            Ref / UTR: {selectedSignal.gatewayTxnId || selectedSignal.utrNumber || 'N/A'}
                                        </p>
                                    </div>
                                )}
                            </div>

                            <div className="md:w-1/2 p-6 space-y-4 overflow-y-auto">
                                <h3 className="text-base font-black text-[#42A5F5] uppercase">Transaction Details</h3>
                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1 text-xs font-bold">
                                    <p className="text-sm font-black text-slate-800 capitalize">{selectedSignal.student?.name}</p>
                                    <p className="text-slate-500">{selectedSignal.student?.grade} • {selectedSignal.student?.enrollmentNo}</p>
                                    <p className="text-slate-500 flex items-center gap-1.5 pt-1"><UserCheck size={13} /> {selectedSignal.student?.fatherName || '—'}</p>
                                    <p className="text-slate-500 flex items-center gap-1.5"><Phone size={13} /> {selectedSignal.student?.phone || '—'}</p>
                                </div>

                                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center">
                                    <p className="text-[10px] font-black uppercase text-emerald-600">Amount ({selectedSignal.feeType})</p>
                                    <p className="text-3xl font-black text-slate-800">₹{(selectedSignal.amountPaid || 0).toLocaleString('en-IN')}</p>
                                    {(selectedSignal.utrNumber || selectedSignal.gatewayTxnId) && (
                                        <p className="text-xs font-black text-[#1E6FD9] mt-1">
                                            UTR / TXN: {selectedSignal.gatewayTxnId || selectedSignal.utrNumber}
                                        </p>
                                    )}
                                </div>

                                {selectedSignal.status === 'Pending' && (
                                    <div className="space-y-2.5 pt-2">
                                        <button
                                            type="button"
                                            onClick={() => handleAuditAction(selectedSignal._id, 'verify')}
                                            className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs uppercase tracking-widest"
                                        >
                                            Approve &amp; Update Ledger
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleAuditAction(selectedSignal._id, 'reject')}
                                            className="w-full py-3.5 rounded-2xl bg-rose-50 text-rose-600 hover:bg-rose-500 hover:text-white font-black text-xs uppercase tracking-widest"
                                        >
                                            Reject Payment
                                        </button>
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Fullscreen Image Zoom */}
            {isZoomed && selectedSignal?.paymentScreenshot && (
                <div
                    onClick={() => setIsZoomed(false)}
                    className="fixed inset-0 z-[2000] bg-slate-950/95 flex items-center justify-center p-6 cursor-zoom-out"
                >
                    <img
                        src={selectedSignal.paymentScreenshot.startsWith('http') ? selectedSignal.paymentScreenshot : `${BASE_URL}${selectedSignal.paymentScreenshot}`}
                        className="max-w-[95vw] max-h-[88vh] object-contain rounded-2xl"
                        alt="Zoomed Proof"
                    />
                </div>
            )}
        </div>
    );
};

export default FinanceGateway;