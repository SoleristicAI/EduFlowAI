import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Calendar, FileDown, CheckCircle, Download, FileText,
    CalendarDays, Clock, Eye, Sparkles, AlertCircle, BookOpen,
    Search, GraduationCap, Layers, Filter
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Loader from '../../components/Loader';
import Toast from '../../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const BASE_URL = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace('/api', '')
    : 'https://eduflowai-3a47.onrender.com';

const resolveUrl = (url = '') => {
    if (!url) return '';
    if (url.startsWith('data:') || url.startsWith('http') || url.startsWith('blob:')) return url;
    return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
};

const isPdfUrl = (url = '') =>
    typeof url === 'string' &&
    (url.startsWith('data:application/pdf') || url.toLowerCase().endsWith('.pdf'));

const parseDMY = (dmy) => {
    if (!dmy) return null;
    const parts = String(dmy).split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const dt = new Date(parts[2], parts[1] - 1, parts[0]);
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
};

const formatNiceDate = (val) => {
    if (!val) return 'TBA';
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getExamForClass = (classExams, cls) => {
    if (!classExams) return '-';
    if (classExams[cls] !== undefined) return classExams[cls];
    const target = String(cls).trim().toUpperCase();
    const hit = Object.entries(classExams).find(([k]) => k.trim().toUpperCase() === target);
    return hit ? hit[1] : '-';
};

const TeacherDatesheet = () => {
    const navigate = useNavigate();

    // Logged-in teacher metadata for smart highlighting
    const teacher = useMemo(() => {
        try {
            return JSON.parse(localStorage.getItem('user') || '{}');
        } catch {
            return {};
        }
    }, []);

    const teacherAssignedBase = useMemo(() => {
        const raw = String(teacher?.assignedClass || '').trim().toUpperCase();
        return raw ? raw.split('-')[0].trim() : '';
    }, [teacher]);

    // Exact mapping from teacher's live timetable: { "10-A": ["MATH"], "10": ["MATH"] }
    const [myTimetableMap, setMyTimetableMap] = useState({});

    const [datesheets, setDatesheets] = useState([]);
    const [availableBaseClasses, setAvailableBaseClasses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });

    // View & Filter States
    const [currentView, setCurrentView] = useState('list'); // 'list' | 'view'
    const [selectedDatesheet, setSelectedDatesheet] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [focusedClass, setFocusedClass] = useState('ALL'); // 'ALL' | specific class
    const [highlightMySubjects, setHighlightMySubjects] = useState(true);

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    useEffect(() => {
        const init = async () => {
            try {
                setLoading(true);
                const [dsRes, clsRes, schedRes] = await Promise.all([
                    API.get('/datesheet/teacher-datesheets'),
                    API.get('/notices/meta/classes').catch(() => ({ data: [] })),
                    API.get('/timetable/teacher/personal-schedule').catch(() => ({ data: { schedule: [] } }))
                ]);

                setDatesheets(Array.isArray(dsRes.data) ? dsRes.data : []);

                const rawClasses = Array.isArray(clsRes.data) ? clsRes.data : [];
                const baseOnly = [...new Set(rawClasses.map((c) => String(c).split('-')[0].trim().toUpperCase()))];
                setAvailableBaseClasses(baseOnly);

                // Build exact Class -> Subjects map from teacher's actual timetable
                const mapSets = {};
                const personalDays = Array.isArray(schedRes.data?.schedule) ? schedRes.data.schedule : [];
                personalDays.forEach((dayNode) => {
                    (dayNode.periods || []).forEach((p) => {
                        const sub = String(p.subject || '').trim().toUpperCase();
                        const exactGrade = String(p.grade || '').trim().toUpperCase();
                        if (!sub || sub === 'BREAK' || !exactGrade) return;

                        const baseGrade = exactGrade.split('-')[0].trim();

                        if (!mapSets[exactGrade]) mapSets[exactGrade] = new Set();
                        mapSets[exactGrade].add(sub);

                        // Base class bhi store karo kyunki datesheet aksar base class ("10") pe hoti hai
                        if (baseGrade && baseGrade !== exactGrade) {
                            if (!mapSets[baseGrade]) mapSets[baseGrade] = new Set();
                            mapSets[baseGrade].add(sub);
                        }
                    });
                });

                const finalMap = {};
                Object.keys(mapSets).forEach((g) => {
                    finalMap[g] = Array.from(mapSets[g]);
                });
                setMyTimetableMap(finalMap);
            } catch (err) {
                triggerToast('Failed to load institutional schedules.', 'error');
            } finally {
                setLoading(false);
            }
        };
        init();
    }, []);

    const filteredDatesheets = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return datesheets;
        return datesheets.filter((ds) =>
            (ds.title || '').toLowerCase().includes(q) ||
            (ds.classes || []).some((c) => String(c).toLowerCase().includes(q)) ||
            (ds.timing || '').toLowerCase().includes(q)
        );
    }, [datesheets, searchQuery]);

    const handleSelectDatesheet = (ds) => {
        setSelectedDatesheet(ds);
        setFocusedClass('ALL');
        setCurrentView('view');
    };

    const handleBack = () => {
        if (currentView !== 'list') {
            setCurrentView('list');
            setSelectedDatesheet(null);
        } else {
            navigate(-1);
        }
    };

    const isMySubject = (cls, subjectName) => {
        if (!cls || !subjectName) return false;
        const cleanSub = String(subjectName).trim().toUpperCase();
        if (!cleanSub || cleanSub === '-' || cleanSub === 'NO EXAM') return false;

        const normCls = String(cls).trim().toUpperCase();
        const allowedSubjects = myTimetableMap[normCls];
        if (!allowedSubjects || allowedSubjects.length === 0) return false;

        return allowedSubjects.some(
            (s) => cleanSub === s || cleanSub.includes(s) || s.includes(cleanSub)
        );
    };

    // Next exam day across the selected datesheet
    const nextExamDay = useMemo(() => {
        if (!selectedDatesheet || !Array.isArray(selectedDatesheet.schedule)) return null;
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        for (const row of selectedDatesheet.schedule) {
            const dt = parseDMY(row.date);
            if (dt && dt.getTime() >= today.getTime()) {
                return {
                    ...row,
                    isToday: dt.getTime() === today.getTime()
                };
            }
        }
        return null;
    }, [selectedDatesheet]);

    // Download Handler: Fixed Base64 Manual Download + Crisp Landscape A4 Vector PDF for Matrix
    const handleDownload = () => {
        if (!selectedDatesheet) return;

        if (selectedDatesheet.isManual && selectedDatesheet.fileUrl) {
            const resolved = resolveUrl(selectedDatesheet.fileUrl);
            const ext = isPdfUrl(selectedDatesheet.fileUrl) ? 'pdf' : 'png';
            const safeTitle = (selectedDatesheet.title || 'Datesheet').replace(/[^a-z0-9]/gi, '_');

            const link = document.createElement('a');
            link.href = resolved;
            link.download = `${safeTitle}_Datesheet.${ext}`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            triggerToast('Datesheet download started! ⬇️', 'success');
            return;
        }

        if (!Array.isArray(selectedDatesheet.schedule) || selectedDatesheet.schedule.length === 0) {
            return triggerToast('No schedule data available to export! ⚠️', 'error');
        }

        const dsClasses = focusedClass === 'ALL'
            ? (selectedDatesheet.classes || [])
            : [focusedClass];

        const doc = new jsPDF({
            orientation: dsClasses.length > 3 ? 'landscape' : 'portrait',
            unit: 'mm',
            format: 'a4'
        });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const schoolName = selectedDatesheet.schoolName || 'EduFlowAI Public School';

        // Branded Header
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageW, 28, 'F');

        if (selectedDatesheet.schoolLogo && selectedDatesheet.schoolLogo.startsWith('data:image/')) {
            try {
                const fmt = selectedDatesheet.schoolLogo.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(selectedDatesheet.schoolLogo, fmt, 12, 4, 20, 20);
            } catch (_) { /* ignore */ }
        }

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text(schoolName.toUpperCase(), pageW / 2, 11, { align: 'center' });

        doc.setFontSize(11);
        doc.text(`${(selectedDatesheet.title || 'EXAMINATION').toUpperCase()} — MASTER SCHEDULE`, pageW / 2, 18, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const scopeLabel = focusedClass === 'ALL' ? `ALL CLASSES (${dsClasses.length})` : `CLASS ${focusedClass}`;
        doc.text(
            `${scopeLabel}   |   TIMING: ${selectedDatesheet.timing || 'TBA'}   |   RESULT: ${formatNiceDate(selectedDatesheet.resultDate)}`,
            pageW / 2,
            24,
            { align: 'center' }
        );

        const head = [['DATE & DAY', ...dsClasses.map((c) => `CLASS ${c}`)]];
        const body = selectedDatesheet.schedule.map((row) => [
            `${row.date}\n${row.day || ''}`,
            ...dsClasses.map((cls) => {
                const val = getExamForClass(row.classExams, cls);
                return !val || val === '-' ? '—' : String(val).toUpperCase();
            })
        ]);

        autoTable(doc, {
            startY: 34,
            head,
            body,
            theme: 'grid',
            margin: { left: 12, right: 12 },
            headStyles: {
                fillColor: [30, 111, 217],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                fontSize: 8.5,
                halign: 'center',
                valign: 'middle'
            },
            styles: {
                fontSize: 8.2,
                cellPadding: 3,
                halign: 'center',
                valign: 'middle',
                textColor: [30, 41, 59],
                lineColor: [148, 163, 184],
                lineWidth: 0.25
            },
            columnStyles: {
                0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 30 }
            }
        });

        let cursorY = doc.lastAutoTable.finalY + 8;
        if (cursorY > pageH - 50) {
            doc.addPage();
            cursorY = 20;
        }

        // Instructions
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text('IMPORTANT INSTRUCTIONS:', 12, cursorY);
        cursorY += 5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);

        const noteLines = [
            `• Examination Timing: ${selectedDatesheet.timing || 'Refer to school notice'}.`,
            selectedDatesheet.resultDate ? `• Result Declaration: ${formatNiceDate(selectedDatesheet.resultDate)}.` : null,
            ...(selectedDatesheet.notes || '')
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .map((l) => `• ${l.replace(/^\d+\.\s*/, '')}`)
        ].filter(Boolean);

        noteLines.slice(0, 6).forEach((line) => {
            const wrapped = doc.splitTextToSize(line, pageW - 24);
            doc.text(wrapped, 14, cursorY);
            cursorY += wrapped.length * 4.5 + 0.5;
        });

        // Signatures
        const signY = Math.max(cursorY + 18, pageH - 18);
        if (selectedDatesheet.signatures?.incharge?.startsWith('data:image/')) {
            try {
                const fmt = selectedDatesheet.signatures.incharge.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(selectedDatesheet.signatures.incharge, fmt, 18, signY - 16, 36, 13);
            } catch (_) { /* ignore */ }
        }
        if (selectedDatesheet.signatures?.principal?.startsWith('data:image/')) {
            try {
                const fmt = selectedDatesheet.signatures.principal.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(selectedDatesheet.signatures.principal, fmt, pageW - 54, signY - 16, 36, 13);
            } catch (_) { /* ignore */ }
        }

        doc.setDrawColor(100, 116, 139);
        doc.line(14, signY, 64, signY);
        doc.line(pageW - 64, signY, pageW - 14, signY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text('EXAMINATION INCHARGE', 39, signY + 5, { align: 'center' });
        doc.text('PRINCIPAL', pageW - 39, signY + 5, { align: 'center' });

        const safeTitle = (selectedDatesheet.title || 'Master_Schedule').replace(/[^a-z0-9]/gi, '_');
        doc.save(`${safeTitle}_${focusedClass === 'ALL' ? 'Master' : `Class_${focusedClass}`}.pdf`);
        triggerToast('Master Schedule PDF Downloaded! ✅', 'success');
    };

    if (loading) return <Loader />;

    const manualFileSrc = selectedDatesheet?.isManual ? resolveUrl(selectedDatesheet.fileUrl) : '';
    const manualIsPdf = selectedDatesheet?.isManual ? isPdfUrl(selectedDatesheet.fileUrl) : false;
    const hasMatrix = Array.isArray(selectedDatesheet?.schedule) && selectedDatesheet.schedule.length > 0;
    const visibleClasses = selectedDatesheet
        ? (focusedClass === 'ALL' ? (selectedDatesheet.classes || []) : [focusedClass])
        : [];

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden fixed inset-0 overflow-y-auto overscroll-none">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* ==================== HEADER (Preserved #42A5F5 Color & Teacher Icon Style) ==================== */}
            <div className="bg-[#42A5F5] px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3.5rem] md:rounded-b-[4rem] shadow-xl relative z-10 overflow-hidden">
                <div className="max-w-6xl mx-auto relative z-10">
                    <div className="flex justify-between items-center gap-3">
                        <button
                            type="button"
                            onClick={handleBack}
                            className="p-3 bg-white hover:bg-blue-50 rounded-2xl text-[#42A5F5] shadow-md active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={22} />
                        </button>

                        <div className="text-center min-w-0 px-2">
                            <h1 className="text-3xl md:text-4xl font-black italic tracking-tight text-white capitalize truncate">
                                Date Sheet
                            </h1>
                            <p className="text-xs md:text-sm font-black uppercase tracking-[0.2em] text-white/90 mt-1 truncate">
                                {currentView === 'view' && selectedDatesheet
                                    ? selectedDatesheet.title
                                    : 'Examination Schedule'}
                            </p>
                        </div>

                        <div className="p-3 bg-white rounded-2xl text-[#42A5F5] shadow-sm shrink-0">
                            <CalendarDays size={22} />
                        </div>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT (Responsive Phone & Laptop) ==================== */}
            <div className="px-4 md:px-10 -mt-12 relative z-20 max-w-6xl mx-auto">
                <AnimatePresence mode="wait">

                    {/* ==================== VIEW 1: DATESHEET LIST ==================== */}
                    {currentView === 'list' && (
                        <motion.div
                            key="list"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-5"
                        >
                            {/* Search & Teacher Context Strip */}
                            {datesheets.length > 0 && (
                                <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="relative flex-1 max-w-md">
                                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            placeholder="Search exam title or class..."
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                        />
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-black">
                                        {teacherAssignedBase && (
                                            <span className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] uppercase flex items-center gap-1.5">
                                                <GraduationCap size={13} /> My Class: {teacher.assignedClass}
                                            </span>
                                        )}
                                        <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase">
                                            {filteredDatesheets.length} Schedule(s)
                                        </span>
                                    </div>
                                </div>
                            )}

                            {filteredDatesheets.length === 0 ? (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2.5rem] p-12 md:p-16 text-center shadow-xl border border-slate-200/80 dark:border-slate-800 max-w-lg mx-auto">
                                    <Calendar size={56} className="mx-auto text-blue-200 dark:text-slate-700 mb-4" />
                                    <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">
                                        {datesheets.length === 0 ? 'No Schedules Published' : 'No Matching Datesheets'}
                                    </h2>
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-2">
                                        {datesheets.length === 0
                                            ? 'Examination schedules published by administration will appear here.'
                                            : 'Try searching with a different exam title or class.'}
                                    </p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                    {filteredDatesheets.map((ds, index) => {
                                        const isAllClasses =
                                            availableBaseClasses.length > 0 &&
                                            (ds.classes || []).length >= availableBaseClasses.length;
                                        const includesMyClass =
                                            teacherAssignedBase &&
                                            (ds.classes || []).some((c) => String(c).trim().toUpperCase() === teacherAssignedBase);
                                        const examDays = Array.isArray(ds.schedule) ? ds.schedule.length : 0;

                                        return (
                                            <motion.div
                                                key={ds._id}
                                                initial={{ opacity: 0, y: 12 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{ delay: Math.min(index * 0.05, 0.25) }}
                                                whileHover={{ y: -4 }}
                                                whileTap={{ scale: 0.98 }}
                                                onClick={() => handleSelectDatesheet(ds)}
                                                className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500/60 shadow-lg hover:shadow-xl cursor-pointer transition-all flex flex-col justify-between gap-4 relative overflow-hidden group"
                                            >
                                                <div className={`absolute top-0 left-0 right-0 h-1.5 ${ds.isManual ? 'bg-indigo-500' : 'bg-gradient-to-r from-emerald-400 to-teal-500'
                                                    }`} />

                                                <div className="space-y-3.5">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-500/25 shrink-0 group-hover:scale-105 transition-transform">
                                                            <FileText size={22} />
                                                        </div>
                                                        <div className="flex flex-wrap justify-end gap-1.5">
                                                            {includesMyClass && (
                                                                <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase">
                                                                    My Class
                                                                </span>
                                                            )}
                                                            <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-black uppercase">
                                                                {ds.isManual ? 'Document' : 'Master Matrix'}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div>
                                                        <h2 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight leading-snug group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                                                            {ds.title}
                                                        </h2>
                                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                                                            <span className="flex items-center gap-1">
                                                                <Clock size={12} className="text-[#42A5F5]" /> {ds.timing || 'Refer to Document'}
                                                            </span>
                                                            {examDays > 0 && <span>• {examDays} Day(s)</span>}
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-wrap gap-1.5">
                                                        {isAllClasses ? (
                                                            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase">
                                                                All Classes ({ds.classes.length})
                                                            </span>
                                                        ) : (
                                                            (ds.classes || []).slice(0, 6).map((c) => (
                                                                <span
                                                                    key={c}
                                                                    className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${String(c).toUpperCase() === teacherAssignedBase
                                                                            ? 'bg-[#42A5F5] text-white'
                                                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                                                        }`}
                                                                >
                                                                    Class {c}
                                                                </span>
                                                            ))
                                                        )}
                                                        {!isAllClasses && (ds.classes || []).length > 6 && (
                                                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-400 text-[10px] font-black">
                                                                +{ds.classes.length - 6}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-black">
                                                    <span className="text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                                                        <Eye size={14} /> Inspect &amp; Download
                                                    </span>
                                                    <span className="text-[11px] font-bold text-slate-400">
                                                        {formatNiceDate(ds.createdAt)}
                                                    </span>
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </div>
                            )}
                        </motion.div>
                    )}

                    {/* ==================== VIEW 2: FULL MASTER MATRIX & DOWNLOAD VIEW ==================== */}
                    {currentView === 'view' && selectedDatesheet && (
                        <motion.div
                            key="view"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-5"
                        >
                            {/* Top Summary + Download Action Card */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 shadow-xl border border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                <div className="flex items-start sm:items-center gap-4">
                                    <div className="w-14 h-14 bg-blue-50 dark:bg-blue-500/15 rounded-2xl flex items-center justify-center text-[#42A5F5] border border-blue-100 dark:border-blue-500/25 shrink-0 relative">
                                        <FileDown size={26} />
                                        <span className="absolute -bottom-1.5 -right-1.5 bg-emerald-500 text-white p-1 rounded-full border-2 border-white dark:border-[#131C31]">
                                            <CheckCircle size={11} />
                                        </span>
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase">
                                                Faculty Access
                                            </span>
                                            <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                                                <Clock size={12} /> {selectedDatesheet.timing || 'Refer to Document'}
                                            </span>
                                        </div>
                                        <h2 className="text-lg md:text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight mt-1">
                                            {selectedDatesheet.title}
                                        </h2>
                                        {selectedDatesheet.resultDate && (
                                            <p className="text-xs font-bold text-slate-400 mt-0.5">
                                                Result Declaration: <span className="text-[#42A5F5]">{formatNiceDate(selectedDatesheet.resultDate)}</span>
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleDownload}
                                    className="w-full lg:w-auto px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white font-black uppercase tracking-wider text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all shrink-0"
                                >
                                    <Download size={17} />
                                    {selectedDatesheet.isManual
                                        ? 'Download Document'
                                        : focusedClass === 'ALL'
                                            ? 'Download Master PDF'
                                            : `Download Class ${focusedClass} PDF`}
                                </button>
                            </div>

                            {/* Next Exam Day Banner */}
                            {nextExamDay && (
                                <div className="bg-gradient-to-r from-emerald-500 to-teal-600 text-white rounded-3xl p-4 md:px-6 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 rounded-xl bg-white/20 shrink-0">
                                            <Sparkles size={18} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-100">
                                                {nextExamDay.isToday ? 'Examination Day Today' : 'Next Upcoming Examination Day'}
                                            </p>
                                            <p className="text-sm font-black">
                                                {nextExamDay.date} ({nextExamDay.day}) • {selectedDatesheet.timing || 'Check timing'}
                                            </p>
                                        </div>
                                    </div>
                                    {teacherAssignedBase && nextExamDay.classExams && (
                                        <span className="px-3.5 py-1.5 rounded-xl bg-white/20 text-xs font-black uppercase self-start sm:self-auto">
                                            Class {teacherAssignedBase}: {getExamForClass(nextExamDay.classExams, teacherAssignedBase)}
                                        </span>
                                    )}
                                </div>
                            )}

                            {/* Manual Document Preview (PDF or Image) */}
                            {selectedDatesheet.isManual && manualFileSrc && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-4 md:p-6 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-3">
                                    <span className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5 px-1">
                                        <FileText size={14} className="text-[#42A5F5]" /> Official Uploaded Datesheet
                                    </span>
                                    <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]">
                                        {manualIsPdf ? (
                                            <iframe
                                                src={manualFileSrc}
                                                title={selectedDatesheet.title}
                                                className="w-full h-[60vh] md:h-[68vh]"
                                            />
                                        ) : (
                                            <img
                                                src={manualFileSrc}
                                                alt={selectedDatesheet.title}
                                                className="w-full max-h-[70vh] object-contain mx-auto"
                                            />
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Interactive Master Matrix Table (AI or Mapped Manual) */}
                            {hasMatrix && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-4">
                                    {/* Matrix Controls: Class Filter Pills + Highlight My Subjects Toggle */}
                                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
                                            <Filter size={14} className="text-slate-400 shrink-0" />
                                            <button
                                                type="button"
                                                onClick={() => setFocusedClass('ALL')}
                                                className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase whitespace-nowrap transition-all ${focusedClass === 'ALL'
                                                        ? 'bg-[#42A5F5] text-white shadow-sm'
                                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-[#42A5F5]'
                                                    }`}
                                            >
                                                All Classes ({(selectedDatesheet.classes || []).length})
                                            </button>
                                            {(selectedDatesheet.classes || []).map((cls) => {
                                                const active = focusedClass === cls;
                                                const isAssigned = String(cls).toUpperCase() === teacherAssignedBase;
                                                return (
                                                    <button
                                                        key={cls}
                                                        type="button"
                                                        onClick={() => setFocusedClass(cls)}
                                                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase whitespace-nowrap transition-all flex items-center gap-1 ${active
                                                                ? 'bg-[#42A5F5] text-white shadow-sm'
                                                                : isAssigned
                                                                    ? 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border border-blue-200 dark:border-blue-500/30'
                                                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                                            }`}
                                                    >
                                                        Class {cls}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {Object.keys(myTimetableMap).length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setHighlightMySubjects((p) => !p)}
                                                className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border flex items-center gap-1.5 self-start lg:self-auto shrink-0 transition-all ${highlightMySubjects
                                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-500/30'
                                                        : 'bg-slate-50 dark:bg-[#0B1120] text-slate-500 border-slate-200 dark:border-slate-700'
                                                    }`}
                                            >
                                                <BookOpen size={13} /> Highlight My Subjects
                                            </button>
                                        )}
                                    </div>

                                    {/* Responsive Matrix Table */}
                                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                                        <table className="w-full border-collapse text-center text-xs">
                                            <thead>
                                                <tr className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800">
                                                    <th className="p-3.5 font-black uppercase text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 sticky left-0 z-10 bg-slate-50 dark:bg-[#0B1120] min-w-[118px]">
                                                        Date &amp; Day
                                                    </th>
                                                    {visibleClasses.map((cls) => {
                                                        const isAssigned = String(cls).toUpperCase() === teacherAssignedBase;
                                                        return (
                                                            <th
                                                                key={cls}
                                                                className={`p-3.5 font-black uppercase border-r border-slate-200 dark:border-slate-800 last:border-r-0 min-w-[125px] ${isAssigned
                                                                        ? 'bg-blue-50/80 dark:bg-blue-500/15 text-[#42A5F5]'
                                                                        : 'text-slate-700 dark:text-slate-200'
                                                                    }`}
                                                            >
                                                                Class {cls}
                                                                {isAssigned && (
                                                                    <span className="block text-[9px] text-[#42A5F5] mt-0.5">
                                                                        (My Class)
                                                                    </span>
                                                                )}
                                                            </th>
                                                        );
                                                    })}
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                                {selectedDatesheet.schedule.map((row, rIdx) => {
                                                    const dt = parseDMY(row.date);
                                                    const today = new Date();
                                                    today.setHours(0, 0, 0, 0);
                                                    const isToday = dt && dt.getTime() === today.getTime();

                                                    return (
                                                        <tr
                                                            key={rIdx}
                                                            className={isToday ? 'bg-emerald-50/40 dark:bg-emerald-500/5' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'}
                                                        >
                                                            <td className="p-3 border-r border-slate-200 dark:border-slate-800 sticky left-0 z-10 bg-white dark:bg-[#131C31]">
                                                                <p className={`font-black whitespace-nowrap ${isToday ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#42A5F5]'}`}>
                                                                    {row.date}
                                                                </p>
                                                                <p className="text-[10px] font-bold uppercase text-slate-400">
                                                                    {row.day}
                                                                </p>
                                                            </td>
                                                            {visibleClasses.map((cls) => {
                                                                const rawVal = getExamForClass(row.classExams, cls);
                                                                const isEmpty = !rawVal || rawVal === '-' || String(rawVal).toLowerCase() === 'no exam';
                                                                const mySubMatch = highlightMySubjects && isMySubject(cls, rawVal);

                                                                return (
                                                                    <td
                                                                        key={cls}
                                                                        className={`p-3 font-black uppercase border-r border-slate-200 dark:border-slate-800 last:border-r-0 ${mySubMatch
                                                                                ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                                                                : isEmpty
                                                                                    ? 'text-slate-300 dark:text-slate-600 font-semibold'
                                                                                    : 'text-slate-700 dark:text-slate-200'
                                                                            }`}
                                                                    >
                                                                        {isEmpty ? '—' : rawVal}
                                                                    </td>
                                                                );
                                                            })}
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* Instructions Card */}
                            {selectedDatesheet.notes && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                                    <h4 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                                        <AlertCircle size={14} className="text-[#42A5F5]" /> Examination Instructions
                                    </h4>
                                    <ul className="space-y-1.5 text-xs md:text-sm font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
                                        {(selectedDatesheet.notes || '')
                                            .split('\n')
                                            .filter((l) => l.trim())
                                            .map((line, i) => (
                                                <li key={i} className="flex items-start gap-2">
                                                    <span className="text-[#42A5F5] font-black">•</span>
                                                    <span>{line.trim().replace(/^\d+\.\s*/, '')}</span>
                                                </li>
                                            ))}
                                    </ul>
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
};

export default TeacherDatesheet;