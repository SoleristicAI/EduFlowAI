import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ShieldCheck, Eye, CheckCircle2, User, X, Zap, Landmark, Smartphone,
    Phone, UserCheck, ArrowLeft, History, ChevronDown, Copy, Check,
    Sliders, Lock, KeyRound, Save, AlertCircle, Edit3, FlaskConical,
    Loader2, RotateCcw, RefreshCw, Search, Wallet, Clock, ExternalLink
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

const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

const AdminGateway = () => {
    const navigate = useNavigate();
    const sessionRef = useRef(null);

    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('eazypay'); // 'eazypay' | 'upi' | 'bank' | 'rules'
    const [testingPanelOpen, setTestingPanelOpen] = useState(false);
    const [copiedCb, setCopiedCb] = useState(false);
    const [showCallbackBox, setShowCallbackBox] = useState(false);

    const [callbackUrl, setCallbackUrl] = useState('');
    const [savedConfig, setSavedConfig] = useState(EMPTY_CONFIG);
    const [draftConfig, setDraftConfig] = useState(EMPTY_CONFIG);

    const [editMode, setEditMode] = useState({
        eazypay: false,
        upi: false,
        bank: false,
        rules: false
    });
    const [savingTab, setSavingTab] = useState(null);

    const [pendingList, setPendingList] = useState([]);
    const [resolvedList, setResolvedList] = useState([]);
    const [feedLoading, setFeedLoading] = useState(false);
    const [actionLoading, setActionLoading] = useState(false);

    // Admin Audit Filters
    const [ledgerSearch, setLedgerSearch] = useState('');
    const [ledgerFilter, setLedgerFilter] = useState('ALL'); // 'ALL' | 'EAZYPAY' | 'MANUAL' | 'REJECTED'

    const [selectedSignal, setSelectedSignal] = useState(null);
    const [isZoomed, setIsZoomed] = useState(false);
    const [toast, setToast] = useState({ show: false, msg: '', isError: false });

    // Session Travel States (Same as AdminFeesDetails)
    const [selectedSession, setSelectedSession] = useState(null);
    const [liveSession, setLiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionOpen, setIsSessionOpen] = useState(false);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    useEffect(() => {
        const handleOutside = (e) => {
            if (sessionRef.current && !sessionRef.current.contains(e.target)) {
                setIsSessionOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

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
            const { data } = await API.get(
                `/fees/gateway/activity-feed?session=${encodeURIComponent(sessionParam || '')}`
            );
            setPendingList(data?.pending || []);
            setResolvedList(data?.resolved || []);
        } catch {
            triggerToast('Failed to refresh online collection feed.', true);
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

            setEditMode({
                eazypay: !norm.eazypay.merchantId && !norm.eazypay.hasAesKey,
                upi: !norm.upi.upiId,
                bank: !norm.bankDetails.accountNumber,
                rules: false
            });

            if (isLocalEnv && norm.eazypay.isEnabled && norm.eazypay.mode === 'SANDBOX') {
                setTestingPanelOpen(true);
            }

            setPendingList(feedRes.data?.pending || []);
            setResolvedList(feedRes.data?.resolved || []);
        } catch {
            triggerToast('Failed to load Payment Gateway Hub.', true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const init = async () => {
            try {
                const { data } = await API.get('/users/general/session-info');
                setSelectedSession(data.activeSession);
                setLiveSession(data.activeSession);
                setAvailableSessions(data.allAvailableSessions || [data.activeSession]);
                await loadInitialTerminal(data.activeSession);
            } catch {
                await loadInitialTerminal('');
            }
        };
        init();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Independent per-tab save (inline box loader only, no full page reload)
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
            triggerToast(data.message || 'Gateway settings saved! ✅');
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to save settings.', true);
        } finally {
            setSavingTab(null);
        }
    };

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
                triggerToast('Sandbox Test Mode turned OFF. All tabs unlocked! ✅');
            } else {
                triggerToast('Sandbox Test Mode ACTIVE! Live UPI & Bank paused for testing.');
            }
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to toggle Test Mode.', true);
        } finally {
            setSavingTab(null);
        }
    };

    const handleAuditAction = async (feeId, action) => {
        setActionLoading(true);
        try {
            const route = action === 'verify' ? '/fees/audit/verify-payment' : '/fees/audit/reject-payment';
            const { data } = await API.post(route, { feeId });
            if (data.success) {
                triggerToast(action === 'verify' ? 'Payment Approved & Student Ledger Updated! ✅' : 'Payment Rejected.');
                setSelectedSignal(null);
                await fetchFeedOnly(selectedSession);
            }
        } catch (err) {
            triggerToast(err?.response?.data?.message || 'Action failed. Please retry.', true);
        } finally {
            setActionLoading(false);
        }
    };

    const copyCallback = () => {
        navigator.clipboard?.writeText(callbackUrl);
        setCopiedCb(true);
        setTimeout(() => setCopiedCb(false), 2000);
    };

    const kpi = useMemo(() => {
        const activeChannelsCount =
            (savedConfig.eazypay.isEnabled && savedConfig.eazypay.mode !== 'SANDBOX' ? 1 : 0) +
            (savedConfig.upi.isActive ? 1 : 0) +
            (savedConfig.bankDetails.isEnabled ? 1 : 0);

        const pendingAmount = pendingList.reduce((sum, item) => sum + (Number(item.amountPaid) || 0), 0);
        const verifiedRows = resolvedList.filter((r) => r.status === 'Verified');
        const verifiedOnlineTotal = verifiedRows.reduce((sum, item) => sum + (Number(item.amountPaid) || 0), 0);
        const autoVerifiedCount = verifiedRows.filter((r) => r.gateway === 'Eazypay').length;

        return {
            activeChannelsCount,
            pendingAmount,
            verifiedOnlineTotal,
            verifiedCount: verifiedRows.length,
            autoVerifiedCount
        };
    }, [savedConfig, pendingList, resolvedList]);

    const filteredResolved = useMemo(() => {
        const q = ledgerSearch.trim().toLowerCase();
        return resolvedList.filter((item) => {
            if (ledgerFilter === 'EAZYPAY' && item.gateway !== 'Eazypay') return false;
            if (ledgerFilter === 'MANUAL' && item.gateway === 'Eazypay') return false;
            if (ledgerFilter === 'REJECTED' && item.status !== 'Rejected') return false;

            if (q) {
                const hay = `${item.student?.name || ''} ${item.student?.grade || ''} ${item.gatewayTxnId || ''} ${item.utrNumber || ''} ${item._id || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [resolvedList, ledgerSearch, ledgerFilter]);

    if (loading) return <Loader />;

    const isArchivedSession = Boolean(liveSession && selectedSession && selectedSession !== liveSession);
    const isSandboxActive = isLocalEnv && savedConfig.eazypay.isEnabled && savedConfig.eazypay.mode === 'SANDBOX';
    const otherTabsLocked = isLocalEnv && (testingPanelOpen || isSandboxActive);

    const getInputCls = (isEditable) =>
        `w-full px-4 py-3.5 rounded-2xl border font-bold text-sm outline-none transition-all not-italic ${
            isEditable
                ? 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10'
                : 'bg-slate-100/80 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
        }`;

    const renderTabTopBar = (tabKey, title, subtitle) => {
        const isEditing = editMode[tabKey];
        const isSavingThis = savingTab === tabKey;
        return (
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 not-italic">
                <div>
                    <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-wide italic">{title}</h3>
                    <p className="text-[11px] font-semibold text-slate-400">{subtitle}</p>
                </div>

                {!isEditing ? (
                    <button
                        type="button"
                        disabled={Boolean(savingTab)}
                        onClick={() => setEditMode((p) => ({ ...p, [tabKey]: true }))}
                        className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-[#42A5F5]/15 hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white text-xs font-black uppercase flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
                    >
                        <Edit3 size={13} /> Edit
                    </button>
                ) : (
                    <button
                        type="button"
                        disabled={isSavingThis}
                        onClick={() => handleCancelEdit(tabKey)}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-slate-500 dark:text-slate-300 hover:text-rose-500 text-xs font-black uppercase flex items-center gap-1 transition-all shrink-0"
                    >
                        <RotateCcw size={12} /> Cancel
                    </button>
                )}
            </div>
        );
    };

    const renderTabFooter = (tabKey, saveLabel) => {
        const isEditing = editMode[tabKey];
        const isSavingThis = savingTab === tabKey;

        if (!isEditing) {
            return (
                <div className="w-full py-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 not-italic">
                    <CheckCircle2 size={16} /> Saved &amp; Active
                </div>
            );
        }

        return (
            <button
                type="button"
                disabled={isSavingThis}
                onClick={() => handleSaveSection(tabKey)}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-70 not-italic"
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
        <div className="min-h-screen bg-[#F1F5F9] dark:bg-slate-950 text-slate-800 dark:text-slate-100 pb-28 font-sans italic overflow-x-hidden">

            {/* TOAST NOTIFICATION (Same as AdminFeesDetails) */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0 }}
                        animate={{ y: 24, opacity: 1 }}
                        exit={{ y: -80, opacity: 0 }}
                        className={`fixed top-0 left-1/2 -translate-x-1/2 z-[9999] px-7 py-4 rounded-full shadow-2xl font-black text-xs uppercase tracking-wider flex items-center gap-3 not-italic ${
                            toast.isError ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-white'
                        }`}
                    >
                        {toast.isError ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
                        <span>{toast.msg}</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 🔥 CURVED BLUE HEADER (EXACT SAME AS AdminFeesDetails) 🔥 */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-12 pb-24 rounded-b-[4rem] shadow-lg relative z-30">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50 rounded-b-[4rem]" />

                <div className="w-full flex justify-between items-center relative z-10">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="flex flex-col items-center text-center">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Payment Gateway
                        </h1>

                        {/* PREMIUM GLASS SESSION DROPDOWN */}
                        <div className="relative mt-3" ref={sessionRef}>
                            <button
                                type="button"
                                onClick={() => setIsSessionOpen(!isSessionOpen)}
                                className="flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl backdrop-blur-sm active:scale-95 transition-all shadow-md not-italic"
                            >
                                <History size={14} className="text-white" />
                                <span className="text-[12px] font-black tracking-widest uppercase text-white">
                                    {selectedSession || 'Loading...'}
                                </span>
                                {isArchivedSession ? (
                                    <span className="px-2 py-0.5 bg-amber-400 text-slate-900 rounded-full text-[9px] font-black uppercase tracking-wider">
                                        Archived
                                    </span>
                                ) : (
                                    <span className="px-2 py-0.5 bg-emerald-400 text-slate-900 rounded-full text-[9px] font-black uppercase tracking-wider">
                                        Live
                                    </span>
                                )}
                                <ChevronDown size={14} className={`text-white transition-transform duration-200 ${isSessionOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isSessionOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -8, scale: 0.96 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                                        className="absolute top-full mt-2 w-56 left-1/2 -translate-x-1/2 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-blue-100 dark:border-slate-700 p-2 z-[100] space-y-1 not-italic"
                                    >
                                        {(availableSessions.length > 0 ? availableSessions : [selectedSession || '2026-2027']).map((s) => {
                                            const isLive = s === liveSession;
                                            const isSelected = s === selectedSession;
                                            return (
                                                <div
                                                    key={s}
                                                    onClick={() => {
                                                        setSelectedSession(s);
                                                        setIsSessionOpen(false);
                                                        fetchFeedOnly(s);
                                                    }}
                                                    className={`px-3.5 py-2.5 rounded-xl cursor-pointer flex items-center justify-between text-xs font-black tracking-wider transition-all ${
                                                        isSelected
                                                            ? 'bg-[#42A5F5] text-white shadow-sm'
                                                            : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
                                                    }`}
                                                >
                                                    <span>{s}</span>
                                                    <span className={`text-[9px] uppercase px-2 py-0.5 rounded-full ${
                                                        isSelected
                                                            ? 'bg-white/25 text-white'
                                                            : isLive
                                                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                                    }`}>
                                                        {isLive ? 'Current' : 'Archive'}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => fetchFeedOnly(selectedSession)}
                        disabled={feedLoading}
                        title="Sync Gateway Feed"
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm hover:bg-white/30"
                    >
                        <RefreshCw size={22} className={feedLoading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* ================= FULL-WIDTH BODY (SAME SPACING AS AdminFeesDetails) ================= */}
            <div className="w-full px-4 md:px-10 mt-8 relative z-20 space-y-6">

                {/* 4-CARD KPI SUMMARY STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 not-italic">
                    <div className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Active Channels</p>
                            <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">
                                {isSandboxActive ? 'Sandbox' : `${kpi.activeChannelsCount} / 3 Live`}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                {isSandboxActive
                                    ? 'Local Test Mode ON'
                                    : `${savedConfig.eazypay.isEnabled ? 'Eazypay ' : ''}${savedConfig.upi.isActive ? 'UPI ' : ''}${savedConfig.bankDetails.isEnabled ? 'Bank' : ''}`.trim() || 'None active'}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-[#42A5F5]/15 text-[#42A5F5]">
                            <Zap size={22} />
                        </div>
                    </div>

                    <div className={`bg-white dark:bg-slate-900 p-5 rounded-[2rem] border shadow-sm flex items-center justify-between gap-3 ${
                        pendingList.length > 0
                            ? 'border-rose-200 dark:border-rose-500/30'
                            : 'border-slate-200/80 dark:border-slate-800'
                    }`}>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Pending Approvals</p>
                            <p className={`text-2xl font-black mt-1 ${pendingList.length > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                                {pendingList.length} Proof{pendingList.length === 1 ? '' : 's'}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                {pendingList.length > 0 ? `Worth ${formatMoney(kpi.pendingAmount)}` : 'Queue clear'}
                            </p>
                        </div>
                        <div className={`p-3.5 rounded-2xl ${
                            pendingList.length > 0
                                ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                        }`}>
                            <Clock size={22} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                Online Verified ({selectedSession})
                            </p>
                            <p className="text-2xl font-black text-emerald-500 mt-1">
                                {formatMoney(kpi.verifiedOnlineTotal)}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                {kpi.verifiedCount} Txns • {kpi.autoVerifiedCount} Auto ⚡
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500">
                            <Wallet size={22} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Parent Fee Rule</p>
                            <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">
                                {savedConfig.flexibleRules.allowPartialPayment ? 'Flexible' : 'Full Only'}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                {savedConfig.flexibleRules.allowPartialPayment
                                    ? `Min Partial: ${formatMoney(savedConfig.flexibleRules.minPartialAmount)}`
                                    : 'Exact total balance required'}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-500">
                            <Sliders size={22} />
                        </div>
                    </div>
                </div>

                {/* MAIN 12-COL SPLIT WORKSPACE */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT COLUMN (5 COLS): INDEPENDENT GATEWAY SETTINGS */}
                    <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">

                        {/* LOCALHOST-ONLY DEVELOPER TESTING BAR */}
                        {isLocalEnv && (
                            <div className="bg-slate-900 dark:bg-slate-900 text-white p-4 rounded-[1.75rem] border border-slate-700 shadow-lg flex items-center justify-between gap-3 not-italic">
                                <div className="flex items-center gap-3">
                                    <div className={`p-2.5 rounded-xl ${otherTabsLocked ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-amber-400'}`}>
                                        <FlaskConical size={18} />
                                    </div>
                                    <div>
                                        <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                                            Localhost Developer Testing
                                        </p>
                                        <p className="text-[11px] font-semibold text-slate-400">
                                            {otherTabsLocked ? 'Other tabs locked while Testing Mode is active' : 'Auto-hidden on live domain'}
                                        </p>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => {
                                        if (testingPanelOpen) {
                                            if (isSandboxActive) handleToggleSandboxMode(false);
                                            else setTestingPanelOpen(false);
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

                        {/* 4-TAB SETTINGS CARD */}
                        <div className="bg-white dark:bg-slate-900 rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden relative">
                            {/* Inline Box Loader Overlay */}
                            <AnimatePresence>
                                {savingTab && (
                                    <motion.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        className="absolute inset-0 z-30 bg-white/85 dark:bg-slate-900/85 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2.5 not-italic"
                                    >
                                        <Loader2 size={32} className="text-[#42A5F5] animate-spin" />
                                        <p className="text-xs font-black uppercase tracking-widest text-[#42A5F5]">
                                            Saving Configuration...
                                        </p>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* Channel Tabs */}
                            <div className="grid grid-cols-4 gap-1 p-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-800 not-italic">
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
                                                        ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/25'
                                                        : 'text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800'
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

                            <div className="p-6 space-y-5 not-italic">
                                {otherTabsLocked ? (
                                    <div className="space-y-5">
                                        <div className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-black uppercase text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                                                    <FlaskConical size={15} /> Sandbox Testing Mode
                                                </span>
                                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${isSandboxActive ? 'bg-emerald-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>
                                                    {isSandboxActive ? 'ON' : 'OFF'}
                                                </span>
                                            </div>
                                            <p className="text-xs font-semibold text-amber-800/80 dark:text-amber-200/80 leading-relaxed">
                                                Test instant Eazypay auto-verification &amp; PDF receipts locally without ICICI Bank credentials. All live tabs remain locked until you exit Testing Mode.
                                            </p>
                                        </div>

                                        {isSandboxActive ? (
                                            <div className="space-y-3">
                                                <div className="w-full py-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2">
                                                    <CheckCircle2 size={16} /> Sandbox Active &amp; Saved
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
                                                    className="w-full py-4 rounded-2xl bg-slate-900 dark:bg-amber-400 hover:brightness-110 text-amber-300 dark:text-slate-950 font-black text-xs uppercase tracking-widest shadow-lg flex items-center justify-center gap-2 active:scale-95 transition-all"
                                                >
                                                    <FlaskConical size={16} /> Activate Sandbox Testing
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setTestingPanelOpen(false)}
                                                    className="w-full py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black text-xs uppercase tracking-wider"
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
                                                {renderTabTopBar('eazypay', 'ICICI Eazypay', 'Direct-to-bank auto-verified gateway')}

                                                <div className="flex items-center justify-between p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800 dark:text-white">Enable Eazypay Gateway</p>
                                                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">UPI, Cards &amp; NetBanking auto-settlement</p>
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
                                                        className={`w-12 h-7 rounded-full p-1 transition-colors ${!editMode.eazypay ? 'opacity-60 cursor-not-allowed' : ''} ${draftConfig.eazypay.isEnabled && draftConfig.eazypay.mode !== 'SANDBOX' ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`}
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
                                                                    className={`py-2.5 rounded-xl text-xs font-black border transition-all ${!editMode.eazypay ? 'opacity-70 cursor-not-allowed' : ''} ${
                                                                        activeMode === m.id
                                                                            ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                                                    }`}
                                                                >
                                                                    {m.label}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>

                                                <div>
                                                    <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">Merchant ID (ICID)</label>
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
                                                        <label className="text-[11px] font-black uppercase text-slate-400 ml-1 mb-1 block">AES Key (16 chars)</label>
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

                                                {/* Collapsible Bank Return URL */}
                                                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 overflow-hidden">
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowCallbackBox(!showCallbackBox)}
                                                        className="w-full px-4 py-3 flex items-center justify-between text-[11px] font-black uppercase text-slate-600 dark:text-slate-300"
                                                    >
                                                        <span className="flex items-center gap-1.5">
                                                            <KeyRound size={12} className="text-[#42A5F5]" /> ICICI Bank Whitelist URL
                                                        </span>
                                                        <ChevronDown size={14} className={`transition-transform ${showCallbackBox ? 'rotate-180' : ''}`} />
                                                    </button>
                                                    {showCallbackBox && (
                                                        <div className="px-4 pb-3.5 pt-2 bg-slate-900 text-white space-y-1.5">
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-[10px] font-bold text-blue-300">Share once with ICICI RM</span>
                                                                <button type="button" onClick={copyCallback} className="text-[10px] font-black text-emerald-400 flex items-center gap-1">
                                                                    {copiedCb ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                                                                </button>
                                                            </div>
                                                            <p className="text-[11px] font-mono text-slate-300 break-all">{callbackUrl}</p>
                                                        </div>
                                                    )}
                                                </div>

                                                {renderTabFooter('eazypay', 'Save Eazypay Settings')}
                                            </div>
                                        )}

                                        {/* TAB 2: DIRECT UPI */}
                                        {activeTab === 'upi' && (
                                            <div className="space-y-4">
                                                {renderTabTopBar('upi', 'Direct UPI (Zero MDR)', 'Same-phone UPI App Launch + QR + UTR')}

                                                <div className="flex items-center justify-between p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800 dark:text-white">Enable Direct UPI</p>
                                                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Zero transaction fee to school VPA</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={!editMode.upi}
                                                        onClick={() => setDraftConfig((p) => ({ ...p, upi: { ...p.upi, isActive: !p.upi.isActive } }))}
                                                        className={`w-12 h-7 rounded-full p-1 transition-colors ${!editMode.upi ? 'opacity-60 cursor-not-allowed' : ''} ${draftConfig.upi.isActive ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`}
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

                                        {/* TAB 3: BANK TRANSFER */}
                                        {activeTab === 'bank' && (
                                            <div className="space-y-4">
                                                {renderTabTopBar('bank', 'Bank Transfer (NEFT / IMPS)', 'Direct bank account details for parents')}

                                                <div className="flex items-center justify-between p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800 dark:text-white">Enable Bank Transfer</p>
                                                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Show Account No. &amp; IFSC on parent app</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={!editMode.bank}
                                                        onClick={() => setDraftConfig((p) => ({ ...p, bankDetails: { ...p.bankDetails, isEnabled: !p.bankDetails.isEnabled } }))}
                                                        className={`w-12 h-7 rounded-full p-1 transition-colors ${!editMode.bank ? 'opacity-60 cursor-not-allowed' : ''} ${draftConfig.bankDetails.isEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`}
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
                                                        placeholder="e.g. ICICI Bank / SBI / HDFC"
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

                                        {/* TAB 4: FLEXIBLE FEE RULES */}
                                        {activeTab === 'rules' && (
                                            <div className="space-y-4">
                                                {renderTabTopBar('rules', 'Flexible Parent Rules', 'Control partial / installment fee payments')}

                                                <div className="flex items-center justify-between p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800 dark:text-white">Allow Partial Payments</p>
                                                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Parents can pay any custom amount toward dues</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={!editMode.rules}
                                                        onClick={() => setDraftConfig((p) => ({ ...p, flexibleRules: { ...p.flexibleRules, allowPartialPayment: !p.flexibleRules.allowPartialPayment } }))}
                                                        className={`w-12 h-7 rounded-full p-1 transition-colors ${!editMode.rules ? 'opacity-60 cursor-not-allowed' : ''} ${draftConfig.flexibleRules.allowPartialPayment ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`}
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
                                                            If total remaining balance is less than this, parents can pay the exact due.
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

                    {/* RIGHT COLUMN (7 COLS): PENDING APPROVALS + ONLINE AUDIT LEDGER */}
                    <div className="lg:col-span-7 space-y-6 not-italic">

                        {/* 1. PENDING MANUAL VERIFICATIONS */}
                        <div className="bg-white dark:bg-slate-900 rounded-[2.25rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
                                <div>
                                    <h2 className="text-base font-black text-slate-800 dark:text-white uppercase italic">
                                        Pending Manual Approvals (UPI / Bank)
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400">
                                        ICICI Eazypay payments auto-verify — review manual UTR &amp; screenshot proofs here
                                    </p>
                                </div>
                                <span className={`px-3.5 py-1.5 rounded-full text-xs font-black uppercase ${
                                    pendingList.length > 0
                                        ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-500 border border-rose-200 dark:border-rose-500/30'
                                        : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                }`}>
                                    {pendingList.length} Pending
                                </span>
                            </div>

                            {feedLoading ? (
                                <div className="py-12 flex items-center justify-center">
                                    <Loader2 size={26} className="text-[#42A5F5] animate-spin" />
                                </div>
                            ) : pendingList.length === 0 ? (
                                <div className="text-center py-10 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
                                    <CheckCircle2 size={32} className="mx-auto text-emerald-500 mb-2" />
                                    <p className="text-xs font-black uppercase text-slate-400">All Caught Up — Zero Pending Proofs</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {pendingList.map((item) => (
                                        <div
                                            key={item._id}
                                            onClick={() => setSelectedSignal(item)}
                                            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 hover:bg-blue-50/50 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 hover:border-[#42A5F5] flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-all"
                                        >
                                            <div className="flex items-center gap-3.5">
                                                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#42A5F5]">
                                                    <User size={19} />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-black text-slate-800 dark:text-white capitalize">{item.student?.name}</p>
                                                    <p className="text-[11px] font-bold text-slate-400">
                                                        Class {item.student?.grade} • {item.paymentMode} {item.utrNumber ? `• UTR: ${item.utrNumber}` : ''}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <div className="text-right">
                                                    <p className="text-lg font-black text-slate-800 dark:text-white">{formatMoney(item.amountPaid)}</p>
                                                    <span className="text-[10px] font-black uppercase text-amber-500">Inspect Proof</span>
                                                </div>
                                                <Eye size={18} className="text-[#42A5F5]" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* 2. ONLINE COLLECTION AUDIT LEDGER */}
                        <div className="bg-white dark:bg-slate-900 rounded-[2.25rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                                <div>
                                    <h2 className="text-base font-black text-slate-800 dark:text-white uppercase italic">
                                        Online Collection Audit Ledger
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Session {selectedSession} • Eazypay Auto-Verified &amp; Approved Online Proofs
                                    </p>
                                </div>

                                <div className="flex flex-wrap gap-1.5 bg-slate-50 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700">
                                    {[
                                        { id: 'ALL', label: 'All' },
                                        { id: 'EAZYPAY', label: 'Eazypay ⚡' },
                                        { id: 'MANUAL', label: 'UPI / Bank' },
                                        { id: 'REJECTED', label: 'Rejected' }
                                    ].map((f) => (
                                        <button
                                            key={f.id}
                                            type="button"
                                            onClick={() => setLedgerFilter(f.id)}
                                            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                                                ledgerFilter === f.id
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Search Bar */}
                            <div className="relative">
                                <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={ledgerSearch}
                                    onChange={(e) => setLedgerSearch(e.target.value)}
                                    placeholder="Search by student name, class, UTR or Eazypay TXN ID..."
                                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#42A5F5]"
                                />
                            </div>

                            {feedLoading ? (
                                <div className="py-12 flex items-center justify-center">
                                    <Loader2 size={26} className="text-[#42A5F5] animate-spin" />
                                </div>
                            ) : filteredResolved.length === 0 ? (
                                <p className="text-center py-10 text-xs font-black uppercase text-slate-400">
                                    No matching online transactions found
                                </p>
                            ) : (
                                <div className="space-y-2.5 max-h-[450px] overflow-y-auto pr-1">
                                    {filteredResolved.map((item) => (
                                        <div
                                            key={item._id}
                                            onClick={() => setSelectedSignal(item)}
                                            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 hover:bg-blue-50/40 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-700/80 hover:border-[#42A5F5]/60 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-all"
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className={`p-2.5 rounded-xl shrink-0 ${
                                                    item.status === 'Verified'
                                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                                        : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                }`}>
                                                    {item.status === 'Verified' ? <CheckCircle2 size={18} /> : <X size={18} />}
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-sm font-black text-slate-800 dark:text-white capitalize truncate">
                                                        {item.student?.name}
                                                    </p>
                                                    <p className="text-[11px] font-bold text-slate-400 truncate">
                                                        Class {item.student?.grade} • {item.gateway === 'Eazypay' ? 'Eazypay Auto' : item.paymentMode} • Ref: {(item.gatewayTxnId || item.utrNumber || item._id.slice(-8)).toUpperCase()}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3 ml-auto">
                                                <div className="text-right">
                                                    <p className="text-base font-black text-slate-800 dark:text-white">{formatMoney(item.amountPaid)}</p>
                                                    <span className={`text-[10px] font-black uppercase ${item.status === 'Verified' ? 'text-emerald-500' : 'text-rose-500'}`}>
                                                        {item.verifiedBy === 'Eazypay-Auto' ? 'Auto-Verified ⚡' : item.status}
                                                    </span>
                                                </div>
                                                {item.status === 'Verified' && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            navigate(`/finance/receipt/${item._id}`);
                                                        }}
                                                        title="Open Official Receipt"
                                                        className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#42A5F5] text-[#42A5F5]"
                                                    >
                                                        <ExternalLink size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* ================= PROOF REVIEW MODAL ================= */}
            <AnimatePresence>
                {selectedSignal && (
                    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md not-italic">
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.94, opacity: 0 }}
                            className="bg-white dark:bg-slate-900 w-full max-w-3xl max-h-[90vh] rounded-[2.25rem] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl flex flex-col md:flex-row relative"
                        >
                            <button
                                type="button"
                                onClick={() => setSelectedSignal(null)}
                                className="absolute top-4 right-4 z-20 p-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-500 hover:text-white rounded-full transition-colors"
                            >
                                <X size={18} />
                            </button>

                            <div className="md:w-1/2 bg-slate-50 dark:bg-slate-950/60 p-6 flex items-center justify-center">
                                {selectedSignal.paymentScreenshot ? (
                                    <img
                                        src={selectedSignal.paymentScreenshot.startsWith('http') ? selectedSignal.paymentScreenshot : `${BASE_URL}${selectedSignal.paymentScreenshot}`}
                                        onClick={() => setIsZoomed(true)}
                                        className="max-h-[65vh] object-contain rounded-2xl border border-slate-200 dark:border-slate-700 cursor-zoom-in"
                                        alt="Payment Proof"
                                    />
                                ) : (
                                    <div className="text-center p-8 space-y-2">
                                        <ShieldCheck size={48} className="mx-auto text-[#42A5F5]" />
                                        <p className="text-sm font-black text-slate-700 dark:text-slate-200 uppercase">Digital Gateway / UTR Record</p>
                                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                            Ref / UTR: {selectedSignal.gatewayTxnId || selectedSignal.utrNumber || 'N/A'}
                                        </p>
                                    </div>
                                )}
                            </div>

                            <div className="md:w-1/2 p-6 space-y-4 overflow-y-auto">
                                <h3 className="text-base font-black text-[#42A5F5] uppercase italic">Admin Audit Details</h3>
                                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1 text-xs font-bold">
                                    <p className="text-sm font-black text-slate-800 dark:text-white capitalize">{selectedSignal.student?.name}</p>
                                    <p className="text-slate-500 dark:text-slate-400">Class {selectedSignal.student?.grade} • {selectedSignal.student?.enrollmentNo}</p>
                                    <p className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 pt-1"><UserCheck size={13} className="text-[#42A5F5]" /> {selectedSignal.student?.fatherName || '—'}</p>
                                    <p className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5"><Phone size={13} className="text-[#42A5F5]" /> {selectedSignal.student?.phone || '—'}</p>
                                </div>

                                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-center">
                                    <p className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">Amount ({selectedSignal.feeType})</p>
                                    <p className="text-3xl font-black text-slate-900 dark:text-white">{formatMoney(selectedSignal.amountPaid)}</p>
                                    {(selectedSignal.utrNumber || selectedSignal.gatewayTxnId) && (
                                        <p className="text-xs font-black text-[#42A5F5] mt-1">
                                            UTR / TXN: {selectedSignal.gatewayTxnId || selectedSignal.utrNumber}
                                        </p>
                                    )}
                                </div>

                                {selectedSignal.status === 'Pending' && (
                                    <div className="space-y-2.5 pt-2">
                                        <button
                                            type="button"
                                            disabled={actionLoading}
                                            onClick={() => handleAuditAction(selectedSignal._id, 'verify')}
                                            className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-60"
                                        >
                                            {actionLoading ? <Loader2 size={15} className="animate-spin" /> : 'Approve & Update Ledger'}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={actionLoading}
                                            onClick={() => handleAuditAction(selectedSignal._id, 'reject')}
                                            className="w-full py-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500 hover:text-white font-black text-xs uppercase tracking-widest disabled:opacity-60"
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

export default AdminGateway;