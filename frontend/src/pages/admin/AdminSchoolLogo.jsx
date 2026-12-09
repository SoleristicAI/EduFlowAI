import React, { useState, useEffect, useRef } from 'react';
import {
    ArrowLeft, Image as ImageIcon, UploadCloud, Trash2, CheckCircle2,
    RefreshCw, AlertTriangle, Sparkles, Check, X, FileText, Receipt,
    Smartphone, Sun, Moon, Grid
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Loader from '../../components/Loader';
import Toast from '../../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';

const BASE_URL = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace('/api', '')
    : 'https://eduflowai-3a47.onrender.com';

const resolveLogoSrc = (val) => {
    if (!val) return null;
    if (val.startsWith('data:') || val.startsWith('http') || val.startsWith('blob:')) return val;
    return `${BASE_URL}${val.startsWith('/') ? '' : '/'}${val}`;
};

const AdminSchoolLogo = () => {
    const navigate = useNavigate();
    const fileInputRef = useRef(null);

    const [loading, setLoading] = useState(false);
    const [isFetching, setIsFetching] = useState(true);
    const [logo, setLogo] = useState(null);
    const [schoolMeta, setSchoolMeta] = useState({ schoolName: 'Your Institution', affiliationNo: '' });

    // Staged Draft & Preview States
    const [draftBase64, setDraftBase64] = useState(null);
    const [draftInfo, setDraftInfo] = useState(null); // { name, sizeKB, width, height }
    const [previewBg, setPreviewBg] = useState('light'); // 'light' | 'dark' | 'grid'
    const [isDragging, setIsDragging] = useState(false);
    const [justSaved, setJustSaved] = useState(false);

    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });
    const [deleteModal, setDeleteModal] = useState(false);

    useEffect(() => {
        const init = async () => {
            try {
                const [logoRes, schoolRes] = await Promise.all([
                    API.get('/school/logo'),
                    API.get('/school/subscription-status').catch(() => ({ data: {} }))
                ]);
                setLogo(logoRes.data?.logo || null);
                const s = schoolRes.data?.school || schoolRes.data || {};
                if (s.schoolName) {
                    setSchoolMeta({
                        schoolName: s.schoolName,
                        affiliationNo: s.affiliationNo || ''
                    });
                }
            } catch (err) {
                triggerToast('Failed to fetch school logo.', 'error');
            } finally {
                setIsFetching(false);
            }
        };
        init();
    }, []);

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    const stageImageFile = (file) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            return triggerToast('Please upload an image file only (PNG, JPG, WEBP)! 🚫', 'error');
        }
        if (file.size > 2 * 1024 * 1024) {
            return triggerToast('Image must be under 2MB! ⚠️', 'error');
        }

        const reader = new FileReader();
        reader.onloadend = () => {
            const base64 = String(reader.result || '');
            const img = new Image();
            img.onload = () => {
                setDraftBase64(base64);
                setDraftInfo({
                    name: file.name,
                    sizeKB: Math.round(file.size / 1024),
                    width: img.width,
                    height: img.height
                });
            };
            img.src = base64;
        };
        reader.readAsDataURL(file);
    };

    const handleFileChange = (e) => {
        stageImageFile(e.target.files?.[0]);
        e.target.value = '';
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        stageImageFile(e.dataTransfer.files?.[0]);
    };

    const handleSaveDraft = async () => {
        if (!draftBase64) return;
        setLoading(true);
        try {
            await API.post('/school/logo', { logoBase64: draftBase64 });
            setLogo(draftBase64);
            setDraftBase64(null);
            setDraftInfo(null);
            setJustSaved(true);
            triggerToast('Official school logo updated across all documents! ✅', 'success');
            setTimeout(() => setJustSaved(false), 2600);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Upload failed. Please try again.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const executeDelete = async () => {
        setLoading(true);
        try {
            await API.delete('/school/logo');
            setLogo(null);
            setDraftBase64(null);
            setDraftInfo(null);
            triggerToast('School logo removed successfully! 🗑️', 'success');
        } catch (err) {
            triggerToast('Failed to remove logo.', 'error');
        } finally {
            setLoading(false);
            setDeleteModal(false);
        }
    };

    if (isFetching) return <Loader />;

    const activePreviewSrc = draftBase64 || resolveLogoSrc(logo);

    const previewCanvasBg = {
        light: 'bg-white border-slate-200',
        dark: 'bg-slate-900 border-slate-700',
        grid: 'bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:14px_14px] bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'
    }[previewBg];

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* ==================== EXECUTIVE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <div className="max-w-5xl mx-auto relative z-10 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                <Sparkles size={11} /> Institutional Identity Studio
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                School Brand &amp; Logo
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                Appears automatically on Report Cards, Admit Cards, Fee Receipts &amp; Portals
                            </p>
                        </div>
                    </div>

                    <div className="hidden sm:flex p-3 bg-white/20 rounded-2xl border border-white/25">
                        <ImageIcon size={22} />
                    </div>
                </div>
            </div>

            {/* ==================== TWO-COLUMN BRAND WORKSPACE ==================== */}
            <div className="max-w-5xl mx-auto px-4 md:px-10 -mt-14 relative z-20">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

                    {/* LEFT PANEL: UPLOADER & TRANSPARENCY INSPECTOR */}
                    <div className="lg:col-span-7 bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-lg space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="text-base font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                    {draftBase64 ? 'Preview New Logo Draft' : 'Official School Emblem'}
                                </h2>
                                <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                    Recommended: 500×500px Transparent PNG • Max 2MB
                                </p>
                            </div>

                            {/* Background Inspector Switcher */}
                            {activePreviewSrc && (
                                <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl border border-slate-200 dark:border-slate-800">
                                    {[
                                        { id: 'light', icon: Sun, title: 'Light surface' },
                                        { id: 'dark', icon: Moon, title: 'Dark surface' },
                                        { id: 'grid', icon: Grid, title: 'Transparency grid' }
                                    ].map((bg) => {
                                        const Icon = bg.icon;
                                        return (
                                            <button
                                                key={bg.id}
                                                type="button"
                                                title={bg.title}
                                                onClick={() => setPreviewBg(bg.id)}
                                                className={`p-2 rounded-lg transition-all ${
                                                    previewBg === bg.id
                                                        ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                                        : 'text-slate-400 hover:text-slate-600'
                                                }`}
                                            >
                                                <Icon size={14} />
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png, image/jpeg, image/webp"
                            onChange={handleFileChange}
                            className="hidden"
                        />

                        {/* Success Banner Overlay */}
                        <AnimatePresence>
                            {justSaved && (
                                <motion.div
                                    initial={{ opacity: 0, y: -8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -8 }}
                                    className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-black flex items-center gap-2"
                                >
                                    <CheckCircle2 size={17} /> Logo saved &amp; synced live across your institution!
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* Main Canvas / Drag-and-Drop Zone */}
                        <div
                            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={handleDrop}
                            onClick={() => !activePreviewSrc && fileInputRef.current?.click()}
                            className={`rounded-3xl border-2 p-8 flex flex-col items-center justify-center min-h-[250px] transition-all relative ${
                                isDragging
                                    ? 'border-[#42A5F5] bg-blue-50/70 dark:bg-blue-500/10 border-dashed scale-[1.01]'
                                    : activePreviewSrc
                                        ? `${previewCanvasBg} border-solid`
                                        : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-[#0B1120] hover:border-[#42A5F5] cursor-pointer'
                            }`}
                        >
                            {activePreviewSrc ? (
                                <>
                                    {draftBase64 && (
                                        <span className="absolute top-3.5 left-3.5 px-2.5 py-1 rounded-lg bg-amber-500 text-white text-[10px] font-black uppercase tracking-wider shadow">
                                            Unsaved Draft
                                        </span>
                                    )}
                                    <img
                                        src={activePreviewSrc}
                                        alt="School Logo"
                                        className="max-w-[200px] max-h-[200px] object-contain drop-shadow-sm"
                                    />
                                    {draftInfo && (
                                        <p className="mt-4 text-[11px] font-bold text-slate-400 bg-slate-100/90 dark:bg-slate-800/90 px-3 py-1 rounded-full">
                                            {draftInfo.name} • {draftInfo.width}×{draftInfo.height}px • {draftInfo.sizeKB} KB
                                        </p>
                                    )}
                                </>
                            ) : (
                                <div className="text-center">
                                    <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] flex items-center justify-center mx-auto mb-4">
                                        <UploadCloud size={30} />
                                    </div>
                                    <p className="text-sm font-black text-slate-800 dark:text-white">
                                        Click to browse or drag &amp; drop school logo
                                    </p>
                                    <p className="text-xs font-semibold text-slate-400 mt-1">
                                        Supports PNG, JPG, WEBP up to 2MB
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Action Buttons */}
                        {draftBase64 ? (
                            <div className="flex flex-col sm:flex-row gap-3">
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => { setDraftBase64(null); setDraftInfo(null); }}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs tracking-wider flex items-center justify-center gap-1.5"
                                >
                                    <X size={15} /> Discard Draft
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={handleSaveDraft}
                                    className="flex-[1.8] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                >
                                    {loading ? (
                                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <>
                                            <Check size={16} /> Save Official Logo
                                        </>
                                    )}
                                </button>
                            </div>
                        ) : (
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => fileInputRef.current?.click()}
                                    className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                >
                                    {logo ? <><RefreshCw size={15} /> Change Logo</> : <><UploadCloud size={15} /> Upload Logo</>}
                                </button>

                                {logo && (
                                    <button
                                        type="button"
                                        onClick={() => setDeleteModal(true)}
                                        className="px-5 py-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white font-black text-xs uppercase flex items-center justify-center gap-1.5 transition-all active:scale-95"
                                    >
                                        <Trash2 size={16} /> <span className="hidden sm:inline">Remove</span>
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {/* RIGHT PANEL: LIVE DOCUMENT & APP MOCKUP PREVIEWS */}
                    <div className="lg:col-span-5 bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-lg space-y-5">
                        <div>
                            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                Live Document Previews
                            </h3>
                            <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                How your emblem renders across EduFlowAI outputs
                            </p>
                        </div>

                        {/* Mockup 1: Marksheet / Admit Card Header */}
                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                                <FileText size={11} className="text-[#42A5F5]" /> Admit Card / Result Header
                            </span>
                            <div className="bg-white rounded-xl p-3.5 border border-slate-200 flex items-center gap-3 shadow-xs">
                                <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 p-1">
                                    {activePreviewSrc ? (
                                        <img src={activePreviewSrc} alt="Preview" className="w-full h-full object-contain" />
                                    ) : (
                                        <ImageIcon size={18} className="text-slate-300" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-black text-slate-800 uppercase truncate">
                                        {schoolMeta.schoolName}
                                    </p>
                                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                                        {schoolMeta.affiliationNo ? `Affiliation No: ${schoolMeta.affiliationNo}` : 'Official Progress Report'}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Mockup 2: Fee Receipt Header */}
                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                                <Receipt size={11} className="text-emerald-500" /> Fee Receipt Stamp
                            </span>
                            <div className="bg-white rounded-xl p-3.5 border border-slate-200 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 p-1">
                                        {activePreviewSrc ? (
                                            <img src={activePreviewSrc} alt="Preview" className="w-full h-full object-contain" />
                                        ) : (
                                            <ImageIcon size={14} className="text-slate-300" />
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-[11px] font-black text-slate-800 truncate">{schoolMeta.schoolName}</p>
                                        <p className="text-[9px] font-bold text-emerald-600 uppercase">Paid Receipt • Verified</p>
                                    </div>
                                </div>
                                <span className="text-[10px] font-black text-slate-700 bg-slate-100 px-2 py-1 rounded-md shrink-0">
                                    ₹ 4,500
                                </span>
                            </div>
                        </div>

                        {/* Mockup 3: Mobile App / Portal Top Bar */}
                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                                <Smartphone size={11} className="text-indigo-500" /> Portal &amp; App Header Badge
                            </span>
                            <div className="bg-gradient-to-r from-[#42A5F5] to-blue-600 rounded-xl p-3 flex items-center gap-3 text-white shadow-sm">
                                <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center overflow-hidden shrink-0 p-1 shadow">
                                    {activePreviewSrc ? (
                                        <img src={activePreviewSrc} alt="Preview" className="w-full h-full object-contain" />
                                    ) : (
                                        <ImageIcon size={15} className="text-slate-300" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-black truncate">{schoolMeta.schoolName}</p>
                                    <p className="text-[9px] text-blue-100 font-bold uppercase tracking-wider">EduFlowAI Portal</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* ==================== DELETE CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {deleteModal && (
                    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setDeleteModal(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] w-full max-w-sm rounded-[2rem] p-7 shadow-2xl relative z-10 text-center border border-rose-200 dark:border-rose-500/30"
                        >
                            <div className="w-16 h-16 bg-rose-50 dark:bg-rose-500/15 rounded-full flex items-center justify-center mx-auto mb-5">
                                <AlertTriangle className="text-rose-500" size={30} />
                            </div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">Remove School Logo?</h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
                                Your logo will be removed from all future Admit Cards, Marksheets, and Fee Receipts until a new one is uploaded.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setDeleteModal(false)}
                                    className="flex-1 py-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={executeDelete}
                                    className="flex-1 py-3.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase text-xs shadow-lg shadow-rose-500/25 flex items-center justify-center"
                                >
                                    {loading ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'Delete'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminSchoolLogo;