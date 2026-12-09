import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, Trash2, Calendar, FileText, AlertTriangle, Sparkles,
    Eye, Download, Printer, Search, Plus, Zap, FileUp, CheckCircle2,
    Clock, History, ChevronDown, X, ShieldCheck
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import Loader from '../../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const formatNiceDate = (val) => {
    if (!val) return 'TBA';
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const isPdfDataUrl = (url = '') =>
    typeof url === 'string' &&
    (url.startsWith('data:application/pdf') || url.toLowerCase().endsWith('.pdf'));

const AdminManageDatesheets = () => {
    const navigate = useNavigate();
    const sessionRef = useRef(null);

    const [publishedList, setPublishedList] = useState([]);
    const [availableBaseClasses, setAvailableBaseClasses] = useState([]);
    const [schoolMeta, setSchoolMeta] = useState({ schoolName: 'EduFlowAI Public School', schoolLogo: null });

    const [activeSession, setActiveSession] = useState('');
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionOpen, setIsSessionOpen] = useState(false);

    const [loading, setLoading] = useState(true);
    const [isDeleting, setIsDeleting] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'ai' | 'manual'

    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });
    const [deleteModal, setDeleteModal] = useState({ show: false, item: null });
    const [previewItem, setPreviewItem] = useState(null);

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    // Initial Meta Load (Sessions, Classes, School Branding)
    useEffect(() => {
        const initMeta = async () => {
            try {
                const [sessionRes, clsRes, schoolRes] = await Promise.all([
                    API.get('/users/general/session-info').catch(() => ({ data: {} })),
                    API.get('/notices/meta/classes').catch(() => ({ data: [] })),
                    API.get('/school/subscription-status').catch(() => ({ data: {} }))
                ]);

                const active = sessionRes.data?.activeSession || '2026-2027';
                const sessions = sessionRes.data?.allAvailableSessions?.length
                    ? sessionRes.data.allAvailableSessions
                    : [active];
                setActiveSession(active);
                setAvailableSessions(sessions);

                const rawClasses = Array.isArray(clsRes.data) ? clsRes.data : [];
                const baseOnly = [...new Set(rawClasses.map((c) => String(c).split('-')[0].trim().toUpperCase()))];
                setAvailableBaseClasses(baseOnly);

                const s = schoolRes.data?.school || schoolRes.data || {};
                if (s.schoolName) {
                    setSchoolMeta({
                        schoolName: s.schoolName,
                        schoolLogo: s.logo || null
                    });
                }
            } catch (err) {
                console.error('Manage Datesheet init error:', err);
            }
        };
        initMeta();
    }, []);

    // Fetch Datesheets whenever session changes
    useEffect(() => {
        if (!activeSession) return;
        fetchPublishedList(activeSession);
    }, [activeSession]);

    useEffect(() => {
        const handleOutside = (e) => {
            if (sessionRef.current && !sessionRef.current.contains(e.target)) {
                setIsSessionOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    const fetchPublishedList = async (sessionParam) => {
        try {
            setLoading(true);
            const { data } = await API.get(`/datesheet/all?session=${encodeURIComponent(sessionParam || activeSession)}`);
            setPublishedList(Array.isArray(data) ? data : []);
        } catch (err) {
            triggerToast('Failed to load published datesheets.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const executeDelete = async () => {
        if (!deleteModal.item?._id) return;
        setIsDeleting(true);
        try {
            await API.delete(`/datesheet/${deleteModal.item._id}`);
            setPublishedList((prev) => prev.filter((x) => x._id !== deleteModal.item._id));
            if (previewItem?._id === deleteModal.item._id) setPreviewItem(null);
            triggerToast('Datesheet deleted permanently 🗑️', 'success');
            setDeleteModal({ show: false, item: null });
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to delete datesheet.', 'error');
        } finally {
            setIsDeleting(false);
        }
    };

    // Export Official Landscape A4 PDF for Matrix Datesheets (or download attached file for Manual)
    const handleDownloadDatesheet = (ds) => {
        if (ds.isManual && ds.fileUrl) {
            const isPdf = isPdfDataUrl(ds.fileUrl);
            const ext = isPdf ? 'pdf' : 'png';
            const link = document.createElement('a');
            link.href = ds.fileUrl;
            link.download = `${(ds.title || 'Datesheet').replace(/[^a-z0-9]/gi, '_')}.${ext}`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            triggerToast('Datesheet document downloaded! 📄', 'success');
            return;
        }

        if (!Array.isArray(ds.schedule) || ds.schedule.length === 0) {
            return triggerToast('No schedule matrix available to export! ⚠️', 'error');
        }

        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();

        // Branded Header
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageW, 28, 'F');

        if (schoolMeta.schoolLogo && schoolMeta.schoolLogo.startsWith('data:image/')) {
            try {
                const fmt = schoolMeta.schoolLogo.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(schoolMeta.schoolLogo, fmt, 12, 4, 20, 20);
            } catch (_) { /* ignore */ }
        }

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.text(schoolMeta.schoolName.toUpperCase(), pageW / 2, 11, { align: 'center' });

        doc.setFontSize(11);
        doc.text(`${(ds.title || 'EXAMINATION').toUpperCase()} — OFFICIAL DATE SHEET`, pageW / 2, 18, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const classStr =
            ds.classes?.length === availableBaseClasses.length && availableBaseClasses.length > 0
                ? 'ALL CLASSES'
                : `CLASSES: ${(ds.classes || []).join(', ')}`;
        doc.text(
            `${classStr}   |   TIMING: ${ds.timing || 'TBA'}   |   RESULT DATE: ${formatNiceDate(ds.resultDate)}`,
            pageW / 2,
            24,
            { align: 'center' }
        );

        const head = [['CLASS', ...ds.schedule.map((col) => `${col.date}\n${col.day || ''}`)]];
        const body = (ds.classes || []).map((cls) => [
            `Class ${cls}`,
            ...ds.schedule.map((col) => col.classExams?.[cls] || '—')
        ]);

        autoTable(doc, {
            startY: 34,
            head,
            body,
            theme: 'grid',
            margin: { left: 12, right: 12 },
            headStyles: { fillColor: [30, 111, 217], textColor: [255, 255, 255], fontSize: 8.5, halign: 'center', valign: 'middle' },
            styles: { fontSize: 8.5, cellPadding: 3.5, halign: 'center', valign: 'middle', textColor: [30, 41, 59], lineColor: [148, 163, 184], lineWidth: 0.25 },
            columnStyles: { 0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 26 } }
        });

        let cursorY = doc.lastAutoTable.finalY + 8;
        if (cursorY > pageH - 48) {
            doc.addPage();
            cursorY = 20;
        }

        if (ds.notes) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9.5);
            doc.setTextColor(15, 23, 42);
            doc.text('INSTRUCTIONS:', 12, cursorY);
            cursorY += 5;

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(51, 65, 85);
            ds.notes.split('\n').filter((l) => l.trim()).slice(0, 5).forEach((line) => {
                doc.text(`• ${line.trim()}`, 14, cursorY);
                cursorY += 4.5;
            });
        }

        const signY = Math.max(cursorY + 16, pageH - 18);
        if (ds.signatures?.incharge?.startsWith('data:image/')) {
            try {
                const fmt = ds.signatures.incharge.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(ds.signatures.incharge, fmt, 18, signY - 16, 36, 13);
            } catch (_) { /* ignore */ }
        }
        if (ds.signatures?.principal?.startsWith('data:image/')) {
            try {
                const fmt = ds.signatures.principal.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(ds.signatures.principal, fmt, pageW - 54, signY - 16, 36, 13);
            } catch (_) { /* ignore */ }
        }

        doc.setDrawColor(100, 116, 139);
        doc.line(14, signY, 64, signY);
        doc.line(pageW - 64, signY, pageW - 14, signY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text('EXAMINATION INCHARGE', 39, signY + 5, { align: 'center' });
        doc.text('PRINCIPAL', pageW - 39, signY + 5, { align: 'center' });

        doc.save(`Datesheet_${(ds.title || 'Exam').replace(/[^a-z0-9]/gi, '_')}.pdf`);
        triggerToast('Official Datesheet PDF downloaded! 🖨️', 'success');
    };

    // ==================== STATS & FILTERED LIST ====================
    const stats = useMemo(() => {
        const aiCount = publishedList.filter((d) => !d.isManual).length;
        const manualCount = publishedList.filter((d) => d.isManual).length;
        const admitReadyCount = publishedList.filter((d) => Array.isArray(d.schedule) && d.schedule.length > 0).length;
        return { total: publishedList.length, aiCount, manualCount, admitReadyCount };
    }, [publishedList]);

    const filteredList = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return publishedList.filter((ds) => {
            if (typeFilter === 'ai' && ds.isManual) return false;
            if (typeFilter === 'manual' && !ds.isManual) return false;
            if (!q) return true;
            return (
                (ds.title || '').toLowerCase().includes(q) ||
                (ds.classes || []).some((c) => String(c).toLowerCase().includes(q)) ||
                (ds.timing || '').toLowerCase().includes(q)
            );
        });
    }, [publishedList, searchQuery, typeFilter]);

    if (loading && publishedList.length === 0) return <Loader />;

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
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-visible">
                <div className="max-w-6xl mx-auto relative z-20 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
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
                                <Sparkles size={11} /> Published Exam Schedules
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                Manage Datesheets
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                Preview live schedules, download official PDFs, or remove outdated exams
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        {/* Session Dropdown */}
                        {availableSessions.length > 0 && (
                            <div className="relative" ref={sessionRef}>
                                <button
                                    type="button"
                                    onClick={() => setIsSessionOpen(!isSessionOpen)}
                                    className="flex items-center gap-2 px-4 py-2.5 bg-white/20 hover:bg-white/30 border border-white/25 backdrop-blur-md rounded-xl text-xs font-black uppercase tracking-wider active:scale-95 transition-all"
                                >
                                    <History size={14} />
                                    <span>{activeSession}</span>
                                    <ChevronDown size={14} className={`transition-transform ${isSessionOpen ? 'rotate-180' : ''}`} />
                                </button>
                                <AnimatePresence>
                                    {isSessionOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: 8, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: 8, scale: 0.96 }}
                                            className="absolute right-0 mt-2 w-44 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden z-50"
                                        >
                                            {availableSessions.map((sess) => (
                                                <button
                                                    key={sess}
                                                    type="button"
                                                    onClick={() => { setActiveSession(sess); setIsSessionOpen(false); }}
                                                    className={`w-full text-left px-4 py-3 text-xs font-black transition-colors ${
                                                        activeSession === sess
                                                            ? 'bg-[#42A5F5] text-white'
                                                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                                    }`}
                                                >
                                                    Session {sess}
                                                </button>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        )}

                        <button
                            type="button"
                            onClick={() => navigate('/admin/datesheet')}
                            className="px-5 py-2.5 rounded-xl bg-white text-[#1E6FD9] hover:bg-blue-50 text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-1.5 active:scale-95 transition-all"
                        >
                            <Plus size={15} /> Create New
                        </button>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">

                {/* 1. KPI STRIP */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Published</p>
                            <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{stats.total}</p>
                        </div>
                        <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                            <Calendar size={20} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Auto Matrix</p>
                            <p className="text-2xl font-black text-[#42A5F5] mt-1">{stats.aiCount}</p>
                        </div>
                        <div className="p-3 rounded-2xl bg-sky-50 dark:bg-sky-500/15 text-sky-500">
                            <Zap size={20} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Manual Docs</p>
                            <p className="text-2xl font-black text-indigo-500 mt-1">{stats.manualCount}</p>
                        </div>
                        <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500">
                            <FileUp size={20} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Admit Card Ready</p>
                            <p className="text-2xl font-black text-emerald-500 mt-1">{stats.admitReadyCount}</p>
                        </div>
                        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500">
                            <ShieldCheck size={20} />
                        </div>
                    </div>
                </div>

                {/* 2. SEARCH + FILTER BAR */}
                <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Search by exam title, class, or timing..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                        />
                    </div>

                    <div className="bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl flex gap-1 self-start sm:self-auto">
                        {[
                            { id: 'all', label: `All (${stats.total})` },
                            { id: 'ai', label: `Auto (${stats.aiCount})` },
                            { id: 'manual', label: `Manual (${stats.manualCount})` }
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setTypeFilter(tab.id)}
                                className={`px-3.5 py-2 rounded-lg text-[11px] font-black uppercase transition-all ${
                                    typeFilter === tab.id
                                        ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                        : 'text-slate-500 dark:text-slate-400'
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* 3. PUBLISHED DATESHEETS LIST */}
                {filteredList.length === 0 ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-16 text-center">
                        <FileText size={46} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                        <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                            {publishedList.length === 0
                                ? `No datesheets published for Session ${activeSession}`
                                : 'No datesheets matched your search'}
                        </p>
                        {publishedList.length === 0 && (
                            <button
                                type="button"
                                onClick={() => navigate('/admin/datesheet')}
                                className="mt-4 px-5 py-2.5 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5"
                            >
                                <Plus size={14} /> Create First Datesheet
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <AnimatePresence mode="popLayout">
                            {filteredList.map((ds) => {
                                const hasMatrix = Array.isArray(ds.schedule) && ds.schedule.length > 0;
                                const isAllClasses =
                                    availableBaseClasses.length > 0 &&
                                    (ds.classes || []).length >= availableBaseClasses.length;

                                return (
                                    <motion.div
                                        layout
                                        key={ds._id}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.96 }}
                                        className="bg-white dark:bg-[#131C31] p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-lg hover:border-[#42A5F5] transition-all flex flex-col justify-between gap-4 relative overflow-hidden"
                                    >
                                        <div className={`absolute top-0 left-0 right-0 h-1 ${ds.isManual ? 'bg-indigo-500' : 'bg-[#42A5F5]'}`} />

                                        <div className="space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                                                        ds.isManual
                                                            ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                                                            : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                                    }`}>
                                                        {ds.isManual ? 'Manual Upload' : 'Auto Generated'}
                                                    </span>

                                                    <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${
                                                        hasMatrix
                                                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                                    }`}>
                                                        {hasMatrix ? <><CheckCircle2 size={10} /> Admit Card Ready</> : 'Document Only'}
                                                    </span>
                                                </div>

                                                <span className="text-[11px] font-bold text-slate-400">
                                                    {formatNiceDate(ds.createdAt)}
                                                </span>
                                            </div>

                                            <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight leading-snug">
                                                {ds.title}
                                            </h3>

                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                                                <span className="flex items-center gap-1.5">
                                                    <Clock size={13} className="text-[#42A5F5]" /> {ds.timing || 'Refer to Document'}
                                                </span>
                                                {hasMatrix && (
                                                    <span>• {ds.schedule.length} Exam Day(s)</span>
                                                )}
                                                {ds.resultDate && (
                                                    <span>• Result: {formatNiceDate(ds.resultDate)}</span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap gap-1.5">
                                                {isAllClasses ? (
                                                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-black uppercase">
                                                        All Classes ({ds.classes.length})
                                                    </span>
                                                ) : (
                                                    (ds.classes || []).slice(0, 8).map((c) => (
                                                        <span
                                                            key={c}
                                                            className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase"
                                                        >
                                                            Class {c}
                                                        </span>
                                                    ))
                                                )}
                                                {!isAllClasses && (ds.classes || []).length > 8 && (
                                                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 text-[10px] font-black">
                                                        +{ds.classes.length - 8} more
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Action Buttons */}
                                        <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                            <button
                                                type="button"
                                                onClick={() => setPreviewItem(ds)}
                                                className="flex-1 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                                            >
                                                <Eye size={14} /> Preview
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDownloadDatesheet(ds)}
                                                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                                            >
                                                {ds.isManual ? <><Download size={14} /> File</> : <><Printer size={14} /> PDF</>}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDeleteModal({ show: true, item: ds })}
                                                className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white transition-all"
                                                title="Delete datesheet"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </AnimatePresence>
                    </div>
                )}
            </div>

            {/* ==================== LIVE PREVIEW MODAL ==================== */}
            <AnimatePresence>
                {previewItem && (
                    <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 md:p-6">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setPreviewItem(null)}
                            className="absolute inset-0 bg-slate-950/75 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.94, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] w-full max-w-5xl max-h-[88vh] rounded-[2rem] shadow-2xl relative z-10 flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700"
                        >
                            {/* Modal Header */}
                            <div className="px-6 py-4 bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white flex items-center justify-between gap-3 shrink-0">
                                <div className="min-w-0">
                                    <h3 className="text-lg font-black uppercase truncate">{previewItem.title}</h3>
                                    <p className="text-xs font-semibold text-blue-100">
                                        {previewItem.isManual ? 'Manual Document' : 'Auto Matrix'} • Timing: {previewItem.timing || 'Refer to Document'}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => handleDownloadDatesheet(previewItem)}
                                        className="px-3.5 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-black uppercase flex items-center gap-1.5"
                                    >
                                        <Download size={14} /> Download
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPreviewItem(null)}
                                        className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white"
                                    >
                                        <X size={18} />
                                    </button>
                                </div>
                            </div>

                            {/* Modal Body */}
                            <div className="p-6 overflow-y-auto flex-1 space-y-6">
                                {/* Manual Uploaded File Preview */}
                                {previewItem.isManual && previewItem.fileUrl && (
                                    <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]">
                                        {isPdfDataUrl(previewItem.fileUrl) ? (
                                            <iframe
                                                src={previewItem.fileUrl}
                                                title={previewItem.title}
                                                className="w-full h-[55vh]"
                                            />
                                        ) : (
                                            <img
                                                src={previewItem.fileUrl}
                                                alt={previewItem.title}
                                                className="w-full max-h-[60vh] object-contain mx-auto"
                                            />
                                        )}
                                    </div>
                                )}

                                {/* Matrix Table Preview (for AI or Manual with Admit Card Mapping) */}
                                {Array.isArray(previewItem.schedule) && previewItem.schedule.length > 0 && (
                                    <div className="space-y-3">
                                        {previewItem.isManual && (
                                            <p className="text-xs font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                                Mapped Admit Card Matrix
                                            </p>
                                        )}
                                        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
                                            <table className="w-full border-collapse text-center text-xs">
                                                <thead>
                                                    <tr className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-700">
                                                        <th className="p-3 font-black uppercase text-slate-500 border-r border-slate-200 dark:border-slate-700">
                                                            Class \ Date
                                                        </th>
                                                        {previewItem.schedule.map((col, idx) => (
                                                            <th key={idx} className="p-3 border-r border-slate-200 dark:border-slate-700 last:border-r-0">
                                                                <div className="font-black text-[#42A5F5] whitespace-nowrap">{col.date}</div>
                                                                <div className="text-[10px] font-bold text-slate-400 uppercase">{col.day}</div>
                                                            </th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                                    {(previewItem.classes || []).map((cls) => (
                                                        <tr key={cls}>
                                                            <td className="p-3 font-black uppercase bg-slate-50/70 dark:bg-[#0B1120]/70 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                                                Class {cls}
                                                            </td>
                                                            {previewItem.schedule.map((col, idx) => (
                                                                <td key={idx} className="p-3 font-bold uppercase border-r border-slate-200 dark:border-slate-700 last:border-r-0">
                                                                    {col.classExams?.[cls] || '—'}
                                                                </td>
                                                            ))}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* Instructions */}
                                {previewItem.notes && (
                                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-1.5">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Instructions</p>
                                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                                            {previewItem.notes}
                                        </p>
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== DELETE CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {deleteModal.show && (
                    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => !isDeleting && setDeleteModal({ show: false, item: null })}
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
                            <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">Delete Datesheet?</h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
                                <strong>{deleteModal.item?.title}</strong> will be permanently removed from all Student, Teacher, and Admit Card portals.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => setDeleteModal({ show: false, item: null })}
                                    className="flex-1 py-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={executeDelete}
                                    className="flex-1 py-3.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase text-xs shadow-lg shadow-rose-500/25 flex items-center justify-center"
                                >
                                    {isDeleting ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'Delete'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminManageDatesheets;