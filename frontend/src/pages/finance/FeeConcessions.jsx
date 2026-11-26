import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Percent, IndianRupee, Search, Plus, Trash2, Edit3,
    CheckCircle2, AlertTriangle, Award, Users, Bus, Zap, Clock,
    ChevronDown, X, ShieldCheck, RefreshCw, Sparkles
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../../api';

const CATEGORIES = [
    'Scholarship',
    'Sibling Discount',
    'Staff Ward',
    'Financial Aid',
    'Merit Award',
    'Custom Negotiated',
    'Other'
];

const MODES = [
    { id: 'NONE', label: 'Standard (No Change)' },
    { id: 'PERCENTAGE', label: '% Discount' },
    { id: 'FIXED_DISCOUNT', label: '₹ Fixed Off' },
    { id: 'CUSTOM_AMOUNT', label: 'Set Exact ₹' }
];

const calcLiveFee = (base, rule) => {
    const b = Math.max(0, Number(base) || 0);
    if (!rule || rule.mode === 'NONE') return { final: b, saved: 0 };
    const v = Math.max(0, Number(rule.value) || 0);
    let final = b;
    if (rule.mode === 'PERCENTAGE') final = Math.max(0, Math.round(b - (b * Math.min(100, v)) / 100));
    else if (rule.mode === 'FIXED_DISCOUNT') final = Math.max(0, b - v);
    else if (rule.mode === 'CUSTOM_AMOUNT') final = Math.max(0, v);
    return { final, saved: Math.max(0, b - final) };
};

const FeeConcessions = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    const [loading, setLoading] = useState(true);
    const [listData, setListData] = useState({ session: '', stats: {}, concessions: [] });
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('ALL');

    // Modal / Form States
    const [showModal, setShowModal] = useState(false);
    const [classes, setClasses] = useState([]);
    const [students, setStudents] = useState([]);
    const [selectedClass, setSelectedClass] = useState('');
    const [selectedStudentId, setSelectedStudentId] = useState('');
    const [previewData, setPreviewData] = useState(null);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [saving, setSaving] = useState(false);
    const [isEditingExisting, setIsEditingExisting] = useState(false);
    // 🔥 CUSTOM REVOKE CONFIRMATION MODAL STATES 🔥
    const [revokeTarget, setRevokeTarget] = useState(null);
    const [revoking, setRevoking] = useState(false);

    // Concession Form Payload
    const [category, setCategory] = useState('Scholarship');
    const [remarks, setRemarks] = useState('');
    const [monthlyRule, setMonthlyRule] = useState({ mode: 'NONE', value: '' });
    const [oneTimeRule, setOneTimeRule] = useState({ mode: 'NONE', value: '' });
    const [transportRule, setTransportRule] = useState({ mode: 'NONE', value: '' });

    // Toast
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3400);
    };

    const sortGrades = (list) => {
        const getVal = (g) => {
            const s = String(g).toUpperCase().trim();
            if (s.includes('NUR')) return -3;
            if (s.includes('LKG')) return -2;
            if (s.includes('UKG')) return -1;
            if (s.includes('PREP')) return 0;
            const m = s.match(/\d+/);
            return m ? parseInt(m[0], 10) : 999;
        };
        return [...list].sort((a, b) => getVal(a) - getVal(b) || a.localeCompare(b));
    };

    const fetchConcessionsList = async () => {
        try {
            setLoading(true);
            const { data } = await API.get('/fees/concessions/list');
            setListData(data);
        } catch (err) {
            console.error(err);
            triggerToast('Failed to load concessions list ❌', 'error');
        } finally {
            setLoading(false);
        }
    };

    const fetchClasses = async () => {
        try {
            const { data } = await API.get('/fees/concessions/classes');
            setClasses(sortGrades(data || []));
        } catch (err) {
            console.error(err);
        }
    };

    useEffect(() => {
        fetchConcessionsList();
        fetchClasses();
    }, []);

    // Support direct ?studentId=xxx jump from StudentLedger!
    useEffect(() => {
        const qStudentId = new URLSearchParams(location.search).get('studentId');
        if (qStudentId) {
            openModalForStudent(qStudentId);
        }
    }, [location.search]);

    const handleClassSelect = async (grade) => {
        setSelectedClass(grade);
        setSelectedStudentId('');
        setPreviewData(null);
        if (!grade) return setStudents([]);
        try {
            const { data } = await API.get(`/fees/concessions/students/${encodeURIComponent(grade)}`);
            setStudents(data || []);
        } catch (err) {
            setStudents([]);
        }
    };

    const loadStudentPreview = async (stuId) => {
        if (!stuId) return;
        setLoadingPreview(true);
        try {
            const { data } = await API.get(`/fees/concessions/student/${stuId}`);
            setPreviewData(data);
            setSelectedStudentId(stuId);
            if (data.concession) {
                setCategory(data.concession.category || 'Scholarship');
                setRemarks(data.concession.remarks || '');
                setMonthlyRule({
                    mode: data.concession.monthlyAcademic?.mode || 'NONE',
                    value: data.concession.monthlyAcademic?.value ?? ''
                });
                setOneTimeRule({
                    mode: data.concession.oneTimeAcademic?.mode || 'NONE',
                    value: data.concession.oneTimeAcademic?.value ?? ''
                });
                setTransportRule({
                    mode: data.concession.transport?.mode || 'NONE',
                    value: data.concession.transport?.value ?? ''
                });
            } else {
                setCategory('Scholarship');
                setRemarks('');
                setMonthlyRule({ mode: 'NONE', value: '' });
                setOneTimeRule({ mode: 'NONE', value: '' });
                setTransportRule({ mode: 'NONE', value: '' });
            }
        } catch (err) {
            triggerToast('Could not fetch student fee profile ❌', 'error');
        } finally {
            setLoadingPreview(false);
        }
    };

    const openNewModal = () => {
        setIsEditingExisting(false);
        setSelectedClass('');
        setSelectedStudentId('');
        setStudents([]);
        setPreviewData(null);
        setCategory('Scholarship');
        setRemarks('');
        setMonthlyRule({ mode: 'NONE', value: '' });
        setOneTimeRule({ mode: 'NONE', value: '' });
        setTransportRule({ mode: 'NONE', value: '' });
        setShowModal(true);
    };

    const openModalForStudent = async (stuId) => {
        setIsEditingExisting(true);
        setShowModal(true);
        await loadStudentPreview(stuId);
    };

    const handleSaveConcession = async () => {
        if (!selectedStudentId) return triggerToast('Select a student first! ⚠️', 'error');
        if (monthlyRule.mode === 'NONE' && oneTimeRule.mode === 'NONE' && transportRule.mode === 'NONE') {
            return triggerToast('Apply at least one discount or custom fee rule! ⚠️', 'error');
        }

        try {
            setSaving(true);
            const { data } = await API.post('/fees/concessions/save', {
                studentId: selectedStudentId,
                category,
                remarks,
                monthlyAcademic: { mode: monthlyRule.mode, value: Number(monthlyRule.value) || 0 },
                oneTimeAcademic: { mode: oneTimeRule.mode, value: Number(oneTimeRule.value) || 0 },
                transport: { mode: transportRule.mode, value: Number(transportRule.value) || 0 }
            });
            triggerToast(data.message || 'Concession Saved! ✅', 'success');
            setShowModal(false);
            fetchConcessionsList();
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to save concession ❌', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleRevoke = (item) => {
        setRevokeTarget(item);
    };

    const confirmRevoke = async () => {
        if (!revokeTarget) return;
        try {
            setRevoking(true);
            const { data } = await API.delete(`/fees/concessions/${revokeTarget._id}`);
            triggerToast(data.message || 'Concession revoked 🔄', 'success');
            setRevokeTarget(null);
            fetchConcessionsList();
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to revoke concession ❌', 'error');
        } finally {
            setRevoking(false);
        }
    };

    // Quick Preset Helpers
    const applyQuickPreset = (pct, catLabel) => {
        setCategory(catLabel);
        setMonthlyRule({ mode: 'PERCENTAGE', value: pct });
        if (pct === 100) {
            setOneTimeRule({ mode: 'PERCENTAGE', value: 100 });
        }
    };

    const filteredList = useMemo(() => {
        return (listData.concessions || []).filter(item => {
            const matchCat = categoryFilter === 'ALL' || item.category === categoryFilter;
            const q = searchQuery.toLowerCase();
            const matchSearch = !q ||
                item.student?.name?.toLowerCase().includes(q) ||
                item.student?.grade?.toLowerCase().includes(q) ||
                item.student?.enrollmentNo?.toLowerCase().includes(q) ||
                item.remarks?.toLowerCase().includes(q);
            return matchCat && matchSearch;
        });
    }, [listData, categoryFilter, searchQuery]);

    const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
    const stats = listData.stats || {};

    // Live Preview Math inside Modal
    const liveMonthly = calcLiveFee(previewData?.baseFees?.monthlyAcademic, monthlyRule);
    const liveOneTime = calcLiveFee(previewData?.baseFees?.oneTimeAcademic, oneTimeRule);
    const liveTransport = calcLiveFee(previewData?.baseFees?.transport, transportRule);

    const renderRuleEditor = ({ title, icon, accent, baseAmount, rule, setRule, liveResult, suffix }) => (
        <div className="p-5 rounded-3xl bg-slate-50 border border-slate-200/80 space-y-3.5 not-italic">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <div className={`p-2 rounded-xl ${accent}`}>{icon}</div>
                    <div>
                        <p className="text-xs font-black uppercase tracking-wider text-slate-700">{title}</p>
                        <p className="text-[11px] font-bold text-slate-400">Standard Fee: {formatMoney(baseAmount)}{suffix}</p>
                    </div>
                </div>
                <div className="text-right">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">New Effective</p>
                    <p className={`text-lg font-black ${liveResult.saved > 0 ? 'text-emerald-600' : 'text-slate-800'}`}>
                        {formatMoney(liveResult.final)}{suffix}
                    </p>
                </div>
            </div>

            {/* Mode Pills */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MODES.map(m => (
                    <button
                        key={m.id}
                        type="button"
                        onClick={() => setRule({ mode: m.id, value: m.id === 'NONE' ? '' : rule.value })}
                        className={`py-2 px-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border ${
                            rule.mode === m.id
                                ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-sm'
                                : 'bg-white text-slate-500 border-slate-200 hover:border-[#42A5F5]'
                        }`}
                    >
                        {m.label}
                    </button>
                ))}
            </div>

            {/* Value Input */}
            {rule.mode !== 'NONE' && (
                <div className="flex items-center gap-3">
                    <div className="relative flex-1">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-[#42A5F5] text-sm">
                            {rule.mode === 'PERCENTAGE' ? '%' : '₹'}
                        </span>
                        <input
                            type="number"
                            min="0"
                            max={rule.mode === 'PERCENTAGE' ? 100 : undefined}
                            value={rule.value}
                            onChange={(e) => setRule({ ...rule, value: e.target.value })}
                            placeholder={
                                rule.mode === 'PERCENTAGE' ? 'e.g. 50 for 50% off' :
                                rule.mode === 'FIXED_DISCOUNT' ? 'e.g. 500 off' :
                                'e.g. 2000 exact fee'
                            }
                            className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white border border-slate-200 focus:border-[#42A5F5] font-black text-slate-800 text-sm outline-none"
                        />
                    </div>
                    {liveResult.saved > 0 && (
                        <span className="px-3.5 py-2.5 rounded-2xl bg-emerald-100 text-emerald-700 text-xs font-black whitespace-nowrap">
                            Saves {formatMoney(liveResult.saved)}
                        </span>
                    )}
                </div>
            )}
        </div>
    );

    return (
        <div className={`min-h-screen bg-[#F1F5F9] text-slate-800 pb-28 font-sans italic overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}>

            {/* TOAST */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0 }}
                        animate={{ y: 24, opacity: 1 }}
                        exit={{ y: -80, opacity: 0 }}
                        className={`fixed top-0 left-1/2 -translate-x-1/2 z-[9999] px-7 py-4 rounded-full shadow-2xl font-black text-xs uppercase tracking-wider flex items-center gap-3 not-italic ${
                            toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                        }`}
                    >
                        {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                        {toast.message}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* CURVED BLUE HEADER */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50" />
                <div className="w-full flex justify-between items-center relative z-10">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="text-center">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Concessions & Scholarships
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1 not-italic flex items-center justify-center gap-1.5">
                            <ShieldCheck size={13} />
                            {isAdmin ? 'Admin Authority' : 'Finance Office'} • Session {listData.session || ''}
                        </p>
                    </div>

                    <button
                        onClick={fetchConcessionsList}
                        disabled={loading}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <RefreshCw size={22} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* MAIN CONTENT */}
            <div className="w-full px-4 md:px-10 -mt-12 relative z-20 space-y-6">

                {/* KPI SUMMARY STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 not-italic">
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5]"><Users size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Students on Discount</p>
                            <p className="text-2xl font-black text-slate-800">{stats.totalStudents || 0}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-600"><Percent size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Monthly Academic Waived</p>
                            <p className="text-2xl font-black text-emerald-600">{formatMoney(stats.totalMonthlyWaived)}/mo</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-amber-50 text-amber-500"><Zap size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">One-Time Waived</p>
                            <p className="text-2xl font-black text-amber-600">{formatMoney(stats.totalOneTimeWaived)}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-indigo-50 text-indigo-500"><Bus size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Transport Waived</p>
                            <p className="text-2xl font-black text-indigo-600">{formatMoney(stats.totalTransportWaived)}/mo</p>
                        </div>
                    </div>
                </div>

                {/* ACTION BAR: SEARCH + CATEGORY FILTER + ADD NEW */}
                <div className="bg-white p-4 md:p-5 rounded-[2rem] border border-slate-200/80 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center gap-3 not-italic">
                    <div className="relative flex-1">
                        <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search student name, class, enrollment no, or remark..."
                            className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold outline-none focus:border-[#42A5F5]"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-black uppercase tracking-wider text-slate-700 outline-none focus:border-[#42A5F5]"
                        >
                            <option value="ALL">All Categories</option>
                            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>

                        <button
                            onClick={openNewModal}
                            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white font-black uppercase text-xs tracking-widest shadow-md shadow-blue-500/25 flex items-center gap-2 active:scale-95 transition-all"
                        >
                            <Plus size={16} /> Grant Discount / Custom Fee
                        </button>
                    </div>
                </div>

                {/* ACTIVE CONCESSIONS LIST */}
                {loading ? (
                    <div className="bg-white rounded-[2.5rem] py-24 flex flex-col items-center gap-4">
                        <div className="w-10 h-10 border-4 border-slate-200 border-t-[#42A5F5] rounded-full animate-spin" />
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">Syncing Fee Concessions...</p>
                    </div>
                ) : filteredList.length === 0 ? (
                    <div className="bg-white p-16 rounded-[2.5rem] border border-dashed border-slate-300 text-center space-y-4">
                        <Award size={48} className="mx-auto text-blue-200" />
                        <h3 className="text-xl font-black text-slate-700">No Active Discounts or Custom Fees Yet</h3>
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest not-italic max-w-md mx-auto">
                            Grant scholarships, sibling discounts, or set custom monthly fees for individual students here.
                        </p>
                        <button
                            onClick={openNewModal}
                            className="mt-2 inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[#42A5F5] text-white font-black uppercase text-xs tracking-widest shadow-md active:scale-95 transition-all not-italic"
                        >
                            <Plus size={15} /> Assign First Concession
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        {filteredList.map(item => {
                            const { monthly, oneTime, transport } = item.computed || {};
                            return (
                                <motion.div
                                    key={item._id}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="bg-white p-6 rounded-[2.25rem] border border-slate-200/80 shadow-sm hover:border-[#42A5F5]/60 transition-all space-y-4"
                                >
                                    {/* Top Row */}
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h4 className="text-lg font-black text-slate-800 capitalize">
                                                    {item.student?.name}
                                                </h4>
                                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase tracking-wider not-italic">
                                                    {item.category}
                                                </span>
                                            </div>
                                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mt-1 not-italic">
                                                Class {item.student?.grade} • ID: {item.student?.enrollmentNo} • By {item.grantedByName} ({item.grantedByRole})
                                            </p>
                                        </div>

                                        <div className="flex gap-2 shrink-0">
                                            <button
                                                onClick={() => openModalForStudent(item.student._id)}
                                                title="Edit Concession"
                                                className="p-2.5 rounded-xl bg-blue-50 text-[#42A5F5] hover:bg-[#42A5F5] hover:text-white transition-all"
                                            >
                                                <Edit3 size={16} />
                                            </button>
                                            <button
                                                onClick={() => handleRevoke(item)}
                                                title="Revoke Concession"
                                                className="p-2.5 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white transition-all"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Fee Comparison Chips */}
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 not-italic">
                                        {monthly?.isApplied && (
                                            <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100">
                                                <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Monthly Academic</p>
                                                <div className="flex items-baseline gap-1.5 mt-1">
                                                    <span className="text-xs font-bold text-slate-400 line-through">{formatMoney(monthly.original)}</span>
                                                    <span className="text-base font-black text-[#42A5F5]">{formatMoney(monthly.final)}</span>
                                                </div>
                                                <p className="text-[10px] font-black text-emerald-600 mt-0.5">
                                                    {monthly.mode === 'PERCENTAGE' ? `${monthly.value}% Off` : `Saves ${formatMoney(monthly.discount)}/mo`}
                                                </p>
                                            </div>
                                        )}

                                        {oneTime?.isApplied && (
                                            <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-100">
                                                <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">One-Time Yearly</p>
                                                <div className="flex items-baseline gap-1.5 mt-1">
                                                    <span className="text-xs font-bold text-slate-400 line-through">{formatMoney(oneTime.original)}</span>
                                                    <span className="text-base font-black text-amber-600">{formatMoney(oneTime.final)}</span>
                                                </div>
                                                <p className="text-[10px] font-black text-emerald-600 mt-0.5">
                                                    {oneTime.mode === 'PERCENTAGE' ? `${oneTime.value}% Off` : `Saves ${formatMoney(oneTime.discount)}`}
                                                </p>
                                            </div>
                                        )}

                                        {transport?.isApplied && (
                                            <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                                                <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Bus / Transport</p>
                                                <div className="flex items-baseline gap-1.5 mt-1">
                                                    <span className="text-xs font-bold text-slate-400 line-through">{formatMoney(transport.original)}</span>
                                                    <span className="text-base font-black text-emerald-600">{formatMoney(transport.final)}</span>
                                                </div>
                                                <p className="text-[10px] font-black text-emerald-600 mt-0.5">
                                                    {transport.mode === 'PERCENTAGE' ? `${transport.value}% Off` : `Saves ${formatMoney(transport.discount)}/mo`}
                                                </p>
                                            </div>
                                        )}
                                    </div>

                                    {item.remarks && (
                                        <p className="text-xs font-semibold text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-100 not-italic">
                                            Note: {item.remarks}
                                        </p>
                                    )}
                                </motion.div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ================================================================= */}
            {/* GRANT / EDIT CONCESSION MODAL (WITH LIVE BEFORE-AFTER CALCULATOR) */}
            {/* ================================================================= */}
            <AnimatePresence>
                {showModal && (
                    <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => !saving && setShowModal(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />

                        <motion.div
                            initial={{ scale: 0.94, opacity: 0, y: 20 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.94, opacity: 0, y: 20 }}
                            className="relative z-10 w-full max-w-2xl max-h-[90vh] bg-white rounded-[2.5rem] shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
                        >
                            {/* Modal Header */}
                            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between shrink-0">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 rounded-2xl bg-blue-50 text-[#42A5F5]">
                                        <Sparkles size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-black text-slate-800">
                                            {isEditingExisting ? 'Update Student Concession' : 'Assign Custom Fee / Discount'}
                                        </h3>
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 not-italic">
                                            Auto-syncs to Student App, Ledgers & Admin Dashboard
                                        </p>
                                    </div>
                                </div>
                                <button onClick={() => setShowModal(false)} className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:bg-rose-500 hover:text-white transition-all">
                                    <X size={18} />
                                </button>
                            </div>

                            {/* Modal Body */}
                            <div className="p-6 overflow-y-auto space-y-5">

                                {/* Class + Student Selector (only when creating fresh) */}
                                {!isEditingExisting && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 not-italic">
                                        <div>
                                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">1. Select Class</label>
                                            <select
                                                value={selectedClass}
                                                onChange={(e) => handleClassSelect(e.target.value)}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5]"
                                            >
                                                <option value="">Choose Class...</option>
                                                {classes.map(c => <option key={c} value={c}>Class {c}</option>)}
                                            </select>
                                        </div>

                                        <div>
                                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">2. Select Student</label>
                                            <select
                                                value={selectedStudentId}
                                                disabled={!selectedClass}
                                                onChange={(e) => loadStudentPreview(e.target.value)}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5] disabled:opacity-40"
                                            >
                                                <option value="">Choose Student...</option>
                                                {students.map(s => (
                                                    <option key={s._id} value={s._id}>
                                                        {s.name} ({s.enrollmentNo})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                )}

                                {loadingPreview && (
                                    <div className="py-10 flex flex-col items-center gap-3">
                                        <div className="w-8 h-8 border-4 border-slate-200 border-t-[#42A5F5] rounded-full animate-spin" />
                                        <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Fetching Student Fee Structure...</p>
                                    </div>
                                )}

                                {previewData && !loadingPreview && (
                                    <>
                                        {/* Selected Student Strip */}
                                        <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-100 flex items-center justify-between gap-3 not-italic">
                                            <div>
                                                <p className="text-base font-black text-slate-800 capitalize">{previewData.student?.name}</p>
                                                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                                    Class {previewData.student?.grade} • ID: {previewData.student?.enrollmentNo}
                                                </p>
                                            </div>
                                            <span className="px-3 py-1 rounded-full bg-white text-[#42A5F5] text-[10px] font-black uppercase tracking-wider border border-blue-100">
                                                Session {previewData.session}
                                            </span>
                                        </div>

                                        {/* Quick Presets */}
                                        <div className="not-italic">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-2">
                                                Quick One-Tap Presets
                                            </p>
                                            <div className="flex flex-wrap gap-2">
                                                <button type="button" onClick={() => applyQuickPreset(25, 'Sibling Discount')} className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white text-[11px] font-black uppercase transition-all">
                                                    25% Sibling Off
                                                </button>
                                                <button type="button" onClick={() => applyQuickPreset(50, 'Scholarship')} className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-500 text-emerald-600 hover:text-white text-[11px] font-black uppercase transition-all">
                                                    50% Scholarship
                                                </button>
                                                <button type="button" onClick={() => applyQuickPreset(100, 'Staff Ward')} className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-500 text-amber-600 hover:text-white text-[11px] font-black uppercase transition-all">
                                                    100% Free (Staff / RTE)
                                                </button>
                                            </div>
                                        </div>

                                        {/* Category & Remarks */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 not-italic">
                                            <div>
                                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">Concession Category</label>
                                                <select
                                                    value={category}
                                                    onChange={(e) => setCategory(e.target.value)}
                                                    className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5]"
                                                >
                                                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">Reason / Principal Note</label>
                                                <input
                                                    type="text"
                                                    value={remarks}
                                                    onChange={(e) => setRemarks(e.target.value)}
                                                    placeholder="e.g. Approved by Principal, 2nd Child..."
                                                    className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5]"
                                                />
                                            </div>
                                        </div>

                                        {/* Rule 1: Monthly Academic */}
                                        {renderRuleEditor({
                                            title: 'Monthly Academic Fee',
                                            icon: <Clock size={16} />,
                                            accent: 'bg-blue-100 text-[#42A5F5]',
                                            baseAmount: previewData.baseFees?.monthlyAcademic || 0,
                                            rule: monthlyRule,
                                            setRule: setMonthlyRule,
                                            liveResult: liveMonthly,
                                            suffix: '/mo'
                                        })}

                                        {/* Rule 2: One-Time / Admission */}
                                        {renderRuleEditor({
                                            title: 'One-Time / Admission Fee',
                                            icon: <Zap size={16} />,
                                            accent: 'bg-amber-100 text-amber-600',
                                            baseAmount: previewData.baseFees?.oneTimeAcademic || 0,
                                            rule: oneTimeRule,
                                            setRule: setOneTimeRule,
                                            liveResult: liveOneTime,
                                            suffix: '/yr'
                                        })}

                                        {/* Rule 3: Transport / Bus (Only if student has bus assigned) */}
                                        {(previewData.baseFees?.transport || 0) > 0 && renderRuleEditor({
                                            title: 'Transport / Bus Fee',
                                            icon: <Bus size={16} />,
                                            accent: 'bg-emerald-100 text-emerald-600',
                                            baseAmount: previewData.baseFees?.transport || 0,
                                            rule: transportRule,
                                            setRule: setTransportRule,
                                            liveResult: liveTransport,
                                            suffix: '/mo'
                                        })}
                                    </>
                                )}
                            </div>

                            {/* Modal Footer */}
                            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex gap-3 shrink-0 not-italic">
                                <button
                                    type="button"
                                    onClick={() => setShowModal(false)}
                                    className="flex-1 py-3.5 rounded-2xl bg-white border border-slate-200 text-slate-600 font-black uppercase text-xs tracking-wider"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={saving || !previewData}
                                    onClick={handleSaveConcession}
                                    className="flex-[2] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 disabled:opacity-40 text-white font-black uppercase text-xs tracking-widest shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                >
                                    {saving ? 'Applying...' : <><CheckCircle2 size={16} /> Save & Apply Concession</>}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
            {/* ================================================================= */}
            {/* 🔥 CUSTOM REVOKE CONFIRMATION MODAL (CENTERED + BLURRED) 🔥       */}
            {/* ================================================================= */}
            <AnimatePresence>
                {revokeTarget && (
                    <div className="fixed inset-0 z-[260] flex items-center justify-center p-4">
                        {/* Blur Backdrop */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => !revoking && setRevokeTarget(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />

                        {/* Modal Card */}
                        <motion.div
                            initial={{ scale: 0.9, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.9, y: 20, opacity: 0 }}
                            className="relative z-10 w-full max-w-sm bg-white rounded-[2.5rem] p-8 shadow-2xl border border-rose-100 text-center not-italic"
                        >
                            <div className="w-20 h-20 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-5 shadow-inner">
                                <Trash2 size={32} />
                            </div>

                            <h3 className="text-2xl font-black text-slate-800 uppercase tracking-tight">
                                Revoke Discount?
                            </h3>

                            <p className="text-sm font-semibold text-slate-500 mt-3 leading-relaxed">
                                Remove <span className="font-black text-rose-500">{revokeTarget.category}</span> for{' '}
                                <span className="font-black text-slate-800 capitalize">{revokeTarget.student?.name}</span>
                                {revokeTarget.student?.grade ? ` (Class ${revokeTarget.student.grade})` : ''}?
                            </p>

                            <p className="text-[11px] font-bold text-slate-400 bg-slate-50 border border-slate-100 rounded-2xl p-3 mt-4">
                                Student will immediately return to the standard class fee structure.
                            </p>

                            <div className="flex gap-3 mt-7">
                                <button
                                    type="button"
                                    disabled={revoking}
                                    onClick={() => setRevokeTarget(null)}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-black uppercase tracking-widest text-xs transition-all active:scale-95 disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={revoking}
                                    onClick={confirmRevoke}
                                    className="flex-1 py-3.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase tracking-widest text-xs shadow-lg shadow-rose-500/30 flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-60"
                                >
                                    {revoking ? (
                                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        'Yes, Revoke'
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default FeeConcessions;