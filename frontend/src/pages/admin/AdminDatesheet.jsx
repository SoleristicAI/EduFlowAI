import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, Calendar as CalendarIcon, Clock, Upload, Zap, Printer,
    Check, FileUp, AlertTriangle, FileCheck, Trash2, Plus, CheckCircle2,
    Sparkles, RefreshCw, Edit3, FolderKanban, Wand2, FileText, X, ShieldCheck, Shuffle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const TITLE_PRESETS = [
    'UNIT TEST - I',
    'MID-TERM EXAMINATION',
    'HALF YEARLY EXAMINATION',
    'PRE-BOARD EXAMINATION',
    'ANNUAL FINAL EXAMINATION'
];

const TIMING_PRESETS = [
    '08:30 AM - 11:30 AM',
    '09:00 AM - 12:00 PM',
    '09:00 AM - 12:30 PM',
    '10:00 AM - 01:00 PM'
];

const DEFAULT_NOTES =
    '1. Students must report to the examination hall at least 15 minutes before the scheduled timing.\n' +
    '2. Carrying school ID card and Admit Card is compulsory for every exam.\n' +
    '3. Electronic gadgets, smartwatches, and unfair means are strictly prohibited.';

// Helpers: Timezone-safe YYYY-MM-DD <-> DD-MM-YYYY
const isoToLocalDate = (iso) => {
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return null;
    const dt = new Date(y, m - 1, d);
    dt.setHours(0, 0, 0, 0);
    return dt;
};

const isoToDMY = (iso) => {
    const dt = isoToLocalDate(iso);
    if (!dt) return '';
    return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
};

const dmyToIso = (dmy) => {
    if (!dmy) return '';
    const [d, m, y] = dmy.split('-').map(Number);
    if (!d || !m || !y) return '';
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

const dmyToTimestamp = (dmy) => {
    const iso = dmyToIso(dmy);
    const dt = isoToLocalDate(iso);
    return dt ? dt.getTime() : 0;
};

const formatDisplayDate = (iso) => {
    const dt = isoToLocalDate(iso);
    if (!dt) return 'TBA';
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const AdminDatesheet = () => {
    const navigate = useNavigate();
    const manualFileRef = useRef(null);

    const [loading, setLoading] = useState(false);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });
    const [activeTab, setActiveTab] = useState('ai'); // 'ai' | 'manual'
    const [publishConfirmModal, setPublishConfirmModal] = useState({ show: false, type: '' });

    const [availableClasses, setAvailableClasses] = useState([]);
    const [schoolMeta, setSchoolMeta] = useState({
        schoolName: 'EduFlowAI Public School',
        schoolLogo: null
    });

    // ==================== TAB 1: AI GENERATOR STATE ====================
    const [formData, setFormData] = useState({
        title: '',
        classes: [],
        startDate: '',
        resultDate: '',
        gapDays: 1,
        timing: '09:00 AM - 12:00 PM',
        skipHolidays: true,
        notes: DEFAULT_NOTES,
        signatures: { incharge: '', principal: '' }
    });

    const [generatedSchedule, setGeneratedSchedule] = useState(null);
    const [skippedHolidays, setSkippedHolidays] = useState([]);

    // ==================== TAB 2: MANUAL UPLOAD + FAST MATRIX WIZARD ====================
    const [manualData, setManualData] = useState({
        title: '',
        timing: '09:00 AM - 12:00 PM',
        fileData: '',
        fileName: '',
        signatures: { incharge: '' }
    });
    const [isDraggingFile, setIsDraggingFile] = useState(false);

    // Easy per-class subject-date mapper: { "10": [{ subject: "ENGLISH", dateIso: "2026-12-15" }] }
    const [activeManualClass, setActiveManualClass] = useState('');
    const [loadingSubjects, setLoadingSubjects] = useState(false);
    const [classSubjectRows, setClassSubjectRows] = useState({});
    const [lockedManualClasses, setLockedManualClasses] = useState([]);
    const [customSubjectInput, setCustomSubjectInput] = useState('');
    const [autoFillStart, setAutoFillStart] = useState('');
    const [autoFillGap, setAutoFillGap] = useState(1);

    const [manualTargetClasses, setManualTargetClasses] = useState([]);
    const [enableManualAdmitCard, setEnableManualAdmitCard] = useState(false);

    const toggleManualTargetClass = (cls) => {
        setManualTargetClasses((prev) =>
            prev.includes(cls)
                ? prev.filter((c) => c !== cls)
                : [...prev, cls].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        );
    };

    const handleSelectAllManualClasses = () => {
        setManualTargetClasses((prev) =>
            prev.length === availableClasses.length ? [] : [...availableClasses]
        );
    };

    useEffect(() => {
        const init = async () => {
            try {
                const savedUser = JSON.parse(localStorage.getItem('user') || '{}');
                const isAdmin = savedUser?.role === 'admin';

                const [clsRes, schoolRes, logoRes] = await Promise.all([
                    API.get('/notices/meta/classes'),
                    isAdmin
                        ? API.get('/school/subscription-status').catch(() => ({ data: {} }))
                        : Promise.resolve({ data: { school: savedUser?.schoolData || {} } }),
                    !isAdmin
                        ? API.get('/school/logo').catch(() => ({ data: {} }))
                        : Promise.resolve({ data: {} })
                ]);

                const rawClasses = Array.isArray(clsRes.data) ? clsRes.data : [];
                const baseOnly = [...new Set(rawClasses.map((c) => String(c).split('-')[0].trim().toUpperCase()))];
                baseOnly.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
                setAvailableClasses(baseOnly);

                const s = schoolRes.data?.school || schoolRes.data || {};
                const resolvedName = s.schoolName || savedUser?.schoolData?.schoolName || 'EduFlowAI Public School';
                const resolvedLogo = s.logo || logoRes.data?.logo || savedUser?.schoolData?.logo || null;
                setSchoolMeta({
                    schoolName: resolvedName,
                    schoolLogo: resolvedLogo
                });
            } catch (err) {
                triggerToast('Failed to load classes.', 'error');
            }
        };
        init();
    }, []);

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    // ==================== AI TAB HANDLERS ====================
    const toggleClassAI = (cls) => {
        setFormData((prev) => ({
            ...prev,
            classes: prev.classes.includes(cls)
                ? prev.classes.filter((c) => c !== cls)
                : [...prev.classes, cls].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        }));
    };

    const handleSelectAllAI = () => {
        setFormData((prev) => ({
            ...prev,
            classes: prev.classes.length === availableClasses.length ? [] : [...availableClasses]
        }));
    };

    const handleImageRead = (file, callback) => {
        if (!file) return;
        const reader = new FileReader();
        reader.onloadend = () => callback(String(reader.result || ''));
        reader.readAsDataURL(file);
    };

    const handleGenerate = async (e) => {
        if (e) e.preventDefault();
        if (!formData.title.trim()) return triggerToast('Please enter Exam Datesheet Title! ⚠️', 'error');
        if (formData.classes.length === 0) return triggerToast('Select at least one class! ⚠️', 'error');
        if (!formData.startDate) return triggerToast('Select Exam Starting Date! ⚠️', 'error');
        if (!formData.resultDate) return triggerToast('Select Result Declaration Date! ⚠️', 'error');
        if (!formData.timing.trim()) return triggerToast('Enter Exam Timing! ⚠️', 'error');

        setLoading(true);
        try {
            const { data } = await API.post('/datesheet/generate-preview', {
                title: formData.title.trim(),
                classes: formData.classes,
                startDate: formData.startDate,
                resultDate: formData.resultDate,
                gapDays: formData.gapDays === 'random' ? 'random' : (Number(formData.gapDays) || 0),
                timing: formData.timing.trim(),
                skipHolidays: formData.skipHolidays,
                notes: formData.notes,
                signatures: formData.signatures
            });

            setGeneratedSchedule(data.schedule || []);
            setSkippedHolidays(data.skippedHolidays || []);
            if (data.schoolName || data.schoolLogo) {
                setSchoolMeta((prev) => ({
                    schoolName: data.schoolName || prev.schoolName,
                    schoolLogo: data.schoolLogo || prev.schoolLogo
                }));
            }
            triggerToast('Datesheet Preview Ready! You can edit any cell before publishing ✨', 'success');
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Generation failed.', 'error');
        } finally {
            setLoading(false);
        }
    };

    // Inline Edit inside AI Preview Table
    const handleEditPreviewCell = (colIdx, cls, value) => {
        setGeneratedSchedule((prev) =>
            prev.map((col, idx) =>
                idx === colIdx
                    ? { ...col, classExams: { ...col.classExams, [cls]: value } }
                    : col
            )
        );
    };

    const handleEditPreviewDate = (colIdx, newIso) => {
        const dt = isoToLocalDate(newIso);
        if (!dt) return;
        const formatted = isoToDMY(newIso);
        const dayName = dt.toLocaleDateString('en-GB', { weekday: 'long' });

        setGeneratedSchedule((prev) =>
            prev.map((col, idx) =>
                idx === colIdx ? { ...col, date: formatted, day: dayName } : col
            )
        );
    };

    // ==================== OFFICIAL LANDSCAPE A4 PDF EXPORT ====================
    const handleExportPDF = () => {
        if (!generatedSchedule || generatedSchedule.length === 0) return;

        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();

        // Top Institutional Header
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageW, 28, 'F');

        // Optional School Logo if Base64
        if (schoolMeta.schoolLogo && schoolMeta.schoolLogo.startsWith('data:image/')) {
            try {
                const imgType = schoolMeta.schoolLogo.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(schoolMeta.schoolLogo, imgType, 12, 4, 20, 20);
            } catch (_) { /* ignore non-compatible image */ }
        }

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.text(schoolMeta.schoolName.toUpperCase(), pageW / 2, 11, { align: 'center' });

        doc.setFontSize(11);
        doc.text(`${formData.title.toUpperCase()} — OFFICIAL DATE SHEET`, pageW / 2, 18, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const classLabel =
            formData.classes.length === availableClasses.length
                ? 'ALL CLASSES'
                : `CLASSES: ${formData.classes.join(', ')}`;
        doc.text(
            `${classLabel}   |   TIMING: ${formData.timing}   |   RESULT DATE: ${formatDisplayDate(formData.resultDate)}`,
            pageW / 2,
            24,
            { align: 'center' }
        );

        // Datesheet Matrix Table
        const head = [[
            'CLASS',
            ...generatedSchedule.map((col) => `${col.date}\n${col.day}`)
        ]];

        const body = formData.classes.map((cls) => [
            `Class ${cls}`,
            ...generatedSchedule.map((col) => col.classExams[cls] || '—')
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
                fontSize: 8.5,
                cellPadding: 3.5,
                halign: 'center',
                valign: 'middle',
                textColor: [30, 41, 59],
                lineColor: [148, 163, 184],
                lineWidth: 0.25
            },
            columnStyles: {
                0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 26 }
            }
        });

        let cursorY = doc.lastAutoTable.finalY + 8;
        if (cursorY > pageH - 52) {
            doc.addPage();
            cursorY = 20;
        }

        // Kindly Note Box
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text('IMPORTANT INSTRUCTIONS:', 12, cursorY);
        cursorY += 5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        const noteLines = [
            `• Examination Timing: Strictly ${formData.timing}.`,
            `• Result Declaration Date: ${formatDisplayDate(formData.resultDate)}.`,
            ...formData.notes.split('\n').filter((l) => l.trim()).map((l) => `• ${l.trim().replace(/^\d+\.\s*/, '')}`)
        ];

        noteLines.slice(0, 6).forEach((line) => {
            doc.text(line, 14, cursorY);
            cursorY += 4.5;
        });

        // Signatures Area
        const signY = Math.max(cursorY + 18, pageH - 18);
        if (formData.signatures.incharge && formData.signatures.incharge.startsWith('data:image/')) {
            try {
                const fmt = formData.signatures.incharge.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(formData.signatures.incharge, fmt, 18, signY - 16, 36, 13);
            } catch (_) { /* ignore */ }
        }
        if (formData.signatures.principal && formData.signatures.principal.startsWith('data:image/')) {
            try {
                const fmt = formData.signatures.principal.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(formData.signatures.principal, fmt, pageW - 54, signY - 16, 36, 13);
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

        const safeTitle = formData.title.replace(/[^a-z0-9]/gi, '_');
        doc.save(`Datesheet_${safeTitle}.pdf`);
        triggerToast('Official Datesheet PDF Downloaded! 🖨️', 'success');
    };

    // ==================== MANUAL WIZARD HANDLERS (SUPER EASY MODE) ====================
    const handleSelectManualClass = async (cls) => {
        setActiveManualClass(cls);
        setCustomSubjectInput('');

        if (classSubjectRows[cls]) return; // Already loaded/edited

        setLoadingSubjects(true);
        try {
            const { data } = await API.get(`/datesheet/class-subjects/${encodeURIComponent(cls)}`);
            const subs = Array.isArray(data) && data.length > 0
                ? data
                : ['ENGLISH', 'MATHEMATICS', 'SCIENCE', 'SOCIAL SCIENCE', 'HINDI'];

            setClassSubjectRows((prev) => ({
                ...prev,
                [cls]: subs.map((s) => ({ subject: s, dateIso: '' }))
            }));
        } catch (err) {
            setClassSubjectRows((prev) => ({
                ...prev,
                [cls]: ['ENGLISH', 'MATHEMATICS', 'SCIENCE', 'SOCIAL SCIENCE', 'HINDI'].map((s) => ({ subject: s, dateIso: '' }))
            }));
        } finally {
            setLoadingSubjects(false);
        }
    };

    const handleManualRowDateChange = (cls, idx, isoDate) => {
        const dt = isoToLocalDate(isoDate);
        if (dt && dt.getDay() === 0) {
            return triggerToast('Selected date is a Sunday! Please pick a working day ⚠️', 'error');
        }
        setClassSubjectRows((prev) => ({
            ...prev,
            [cls]: (prev[cls] || []).map((row, i) => (i === idx ? { ...row, dateIso: isoDate } : row))
        }));
    };

    const handleAutoFillManualClassDates = () => {
        if (!activeManualClass) return;
        if (!autoFillStart) return triggerToast('Pick a Start Date for Auto-Fill first! ⚠️', 'error');

        const startDt = isoToLocalDate(autoFillStart);
        if (!startDt) return;
        const isRandom = autoFillGap === 'random';
        const fixedGap = Math.max(0, Math.min(30, Number(autoFillGap) || 0));
        const cur = new Date(startDt.getTime());

        setClassSubjectRows((prev) => {
            const rows = prev[activeManualClass] || [];
            const updated = rows.map((row) => {
                while (cur.getDay() === 0) cur.setDate(cur.getDate() + 1);
                const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
                const nextGap = isRandom ? Math.floor(Math.random() * 3) : fixedGap;
                cur.setDate(cur.getDate() + nextGap + 1);
                return { ...row, dateIso: iso };
            });
            return { ...prev, [activeManualClass]: updated };
        });

        triggerToast(
            isRandom
                ? `Auto-filled with random gaps (0–2d) for Class ${activeManualClass}! 🎲`
                : `Auto-filled dates (${fixedGap}d gap) for Class ${activeManualClass}! ⚡`,
            'success'
        );
    };

    const handleAddCustomSubject = () => {
        const clean = customSubjectInput.trim().toUpperCase();
        if (!activeManualClass || !clean) return;
        const existing = classSubjectRows[activeManualClass] || [];
        if (existing.some((r) => r.subject === clean)) {
            return triggerToast(`${clean} is already in Class ${activeManualClass}!`, 'error');
        }
        setClassSubjectRows((prev) => ({
            ...prev,
            [activeManualClass]: [...existing, { subject: clean, dateIso: '' }]
        }));
        setCustomSubjectInput('');
    };

    const handleRemoveManualSubjectRow = (cls, idx) => {
        setClassSubjectRows((prev) => ({
            ...prev,
            [cls]: (prev[cls] || []).filter((_, i) => i !== idx)
        }));
    };

    const handleLockManualClass = () => {
        if (!activeManualClass) return;
        const rows = (classSubjectRows[activeManualClass] || []).filter((r) => r.dateIso);
        if (rows.length === 0) {
            return triggerToast(`Assign at least one exam date for Class ${activeManualClass}! ⚠️`, 'error');
        }

        // Prevent duplicate date within the SAME class
        const seenDates = new Set();
        for (const r of rows) {
            if (seenDates.has(r.dateIso)) {
                return triggerToast(`Class ${activeManualClass} has two exams on ${isoToDMY(r.dateIso)}! ⚠️`, 'error');
            }
            seenDates.add(r.dateIso);
        }

        if (!lockedManualClasses.includes(activeManualClass)) {
            setLockedManualClasses((prev) =>
                [...prev, activeManualClass].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
            );
        }
        triggerToast(`Class ${activeManualClass} locked (${rows.length} exams)! ✅`, 'success');
        setActiveManualClass('');
    };

    const handleUnlockManualClass = (cls) => {
        setActiveManualClass(cls);
    };

    const handleRemoveLockedClass = (cls) => {
        setLockedManualClasses((prev) => prev.filter((c) => c !== cls));
    };

    // Compile masterSchedule matrix dynamically from lockedManualClasses
    const compiledManualSchedule = useMemo(() => {
        const dateMap = {}; // "DD-MM-YYYY" -> { date, day, classExams: {} }
        lockedManualClasses.forEach((cls) => {
            (classSubjectRows[cls] || []).forEach((row) => {
                if (!row.dateIso || !row.subject) return;
                const dmy = isoToDMY(row.dateIso);
                const dt = isoToLocalDate(row.dateIso);
                const dayName = dt ? dt.toLocaleDateString('en-GB', { weekday: 'long' }) : '';
                if (!dateMap[dmy]) {
                    dateMap[dmy] = { date: dmy, day: dayName, classExams: {} };
                }
                dateMap[dmy].classExams[cls] = row.subject.trim().toUpperCase();
            });
        });

        return Object.values(dateMap).sort((a, b) => dmyToTimestamp(a.date) - dmyToTimestamp(b.date));
    }, [lockedManualClasses, classSubjectRows]);

    const handleManualDocFile = (file) => {
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
            return triggerToast('File size must be under 5MB! ⚠️', 'error');
        }
        handleImageRead(file, (base64) => {
            setManualData((prev) => ({ ...prev, fileData: base64, fileName: file.name }));
        });
    };

    const finalManualClasses = useMemo(() => {
        const merged = enableManualAdmitCard
            ? [...manualTargetClasses, ...lockedManualClasses]
            : [...manualTargetClasses];
        return Array.from(new Set(merged)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }, [enableManualAdmitCard, manualTargetClasses, lockedManualClasses]);

    const isManualReady = enableManualAdmitCard
        ? (
            manualData.title.trim() !== '' &&
            manualData.timing.trim() !== '' &&
            manualData.fileData !== '' &&
            lockedManualClasses.length > 0 &&
            compiledManualSchedule.length > 0
        )
        : (
            manualData.title.trim() !== '' &&
            manualData.fileData !== '' &&
            manualTargetClasses.length > 0
        );

    // ==================== PUBLISH EXECUTION ====================
    const executePublish = async () => {
        setLoading(true);
        try {
            if (publishConfirmModal.type === 'ai') {
                await API.post('/datesheet/save', {
                    title: formData.title.trim(),
                    classes: formData.classes,
                    startDate: formData.startDate,
                    resultDate: formData.resultDate,
                    gapDays: formData.gapDays === 'random' ? 0 : (Number(formData.gapDays) || 0),
                    timing: formData.timing.trim(),
                    notes: formData.notes,
                    signatures: formData.signatures,
                    schedule: generatedSchedule
                });

                setFormData({
                    title: '',
                    classes: [],
                    startDate: '',
                    resultDate: '',
                    gapDays: 1,
                    timing: '09:00 AM - 12:00 PM',
                    skipHolidays: true,
                    notes: DEFAULT_NOTES,
                    signatures: { incharge: '', principal: '' }
                });
                setGeneratedSchedule(null);
                setSkippedHolidays([]);
            } else {
                await API.post('/datesheet/save-manual', {
                    title: manualData.title.trim(),
                    timing: manualData.timing.trim() || 'Refer to Document',
                    fileData: manualData.fileData,
                    classes: finalManualClasses,
                    schedule: enableManualAdmitCard ? compiledManualSchedule : [],
                    signatures: manualData.signatures
                });

                setManualData({
                    title: '',
                    timing: '09:00 AM - 12:00 PM',
                    fileData: '',
                    fileName: '',
                    signatures: { incharge: '' }
                });
                setManualTargetClasses([]);
                setEnableManualAdmitCard(false);
                setLockedManualClasses([]);
                setClassSubjectRows({});
                setActiveManualClass('');
            }

            setPublishConfirmModal({ show: false, type: '' });
            triggerToast('Datesheet Published Live to Students & Teachers! 🚀', 'success');
        } catch (err) {
            setPublishConfirmModal({ show: false, type: '' });
            triggerToast(err.response?.data?.message || 'Publish failed.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const inputBase =
        'w-full px-4 py-3.5 bg-slate-50 dark:bg-[#0B1120] rounded-2xl border border-slate-200 dark:border-slate-700/80 outline-none text-sm font-bold text-slate-800 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-[#0F172A] focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10 transition-all';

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
                <div className="max-w-6xl mx-auto relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => (generatedSchedule ? setGeneratedSchedule(null) : navigate(-1))}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                <Sparkles size={11} /> Examination Control Studio
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                {generatedSchedule ? 'Review & Edit Datesheet' : 'Datesheet Engine'}
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                {generatedSchedule
                                    ? 'Click any subject or date cell to tweak before exporting PDF or publishing'
                                    : 'Auto-generate holiday-free exam schedules or upload a document with Admit Card matrix'}
                            </p>
                        </div>
                    </div>

                    {!generatedSchedule && (
                        <div className="flex flex-wrap items-center gap-2.5">
                            <div className="bg-slate-900/20 backdrop-blur-md p-1 rounded-xl border border-white/20 flex gap-1">
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('ai')}
                                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all ${activeTab === 'ai' ? 'bg-white text-[#1E6FD9] shadow-sm' : 'text-white/85 hover:bg-white/10'
                                        }`}
                                >
                                    <Zap size={14} /> Auto Generator
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('manual')}
                                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all ${activeTab === 'manual' ? 'bg-white text-[#1E6FD9] shadow-sm' : 'text-white/85 hover:bg-white/10'
                                        }`}
                                >
                                    <FileUp size={14} /> Manual Upload
                                </button>
                            </div>

                            <button
                                type="button"
                                onClick={() => navigate('/admin/manage-datesheets')}
                                className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                            >
                                <FolderKanban size={14} /> Manage Published
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">

                {/* ==================== TAB 1: AUTO GENERATOR FORM ==================== */}
                {activeTab === 'ai' && !generatedSchedule && (
                    <motion.form
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        onSubmit={handleGenerate}
                        className="space-y-6"
                    >
                        {/* Step 1: Exam Identity & Class Selection */}
                        <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-lg space-y-5">
                            <div className="space-y-2">
                                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                    1. Examination Title *
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g. MID-TERM EXAMINATION 2026-27"
                                    className={`${inputBase} uppercase`}
                                    value={formData.title}
                                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                    required
                                />
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {TITLE_PRESETS.map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setFormData({ ...formData, title: preset })}
                                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-600 dark:text-slate-300 hover:text-[#42A5F5] text-[10px] font-black uppercase transition-all"
                                        >
                                            + {preset}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Instant Class Chips */}
                            <div className="space-y-2.5 pt-2">
                                <div className="flex items-center justify-between px-1">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                        2. Select Classes ({formData.classes.length} / {availableClasses.length} Selected) *
                                    </label>
                                    <button
                                        type="button"
                                        onClick={handleSelectAllAI}
                                        className="text-xs font-black text-[#42A5F5] hover:underline uppercase"
                                    >
                                        {formData.classes.length === availableClasses.length ? 'Clear All' : 'Select All Classes'}
                                    </button>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    {availableClasses.map((cls) => {
                                        const selected = formData.classes.includes(cls);
                                        return (
                                            <button
                                                key={cls}
                                                type="button"
                                                onClick={() => toggleClassAI(cls)}
                                                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase border flex items-center gap-1.5 transition-all active:scale-95 ${selected
                                                        ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-md shadow-blue-500/20'
                                                        : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                                    }`}
                                            >
                                                {selected && <Check size={13} />} Class {cls}
                                            </button>
                                        );
                                    })}
                                    {availableClasses.length === 0 && (
                                        <p className="text-xs font-bold text-slate-400">No classes found yet.</p>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Step 2: Dates, Gap, Holiday Guard & Timing */}
                        <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                        Exam Start Date *
                                    </label>
                                    <input
                                        type="date"
                                        min={todayIso()}
                                        className={inputBase}
                                        value={formData.startDate}
                                        onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                                        required
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                        Result Declaration Date *
                                    </label>
                                    <input
                                        type="date"
                                        min={formData.startDate || todayIso()}
                                        className={inputBase}
                                        value={formData.resultDate}
                                        onChange={(e) => setFormData({ ...formData, resultDate: e.target.value })}
                                        required
                                    />
                                </div>

                               <div className="space-y-1.5">
                                    <div className="flex items-center justify-between px-1">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                            Preparation Gap (Days)
                                        </label>
                                        {formData.gapDays === 'random' && (
                                            <span className="text-[10px] font-black text-indigo-500 uppercase">
                                                0–2d Mix
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {[0, 1, 2, 3].map((g) => {
                                            const active = formData.gapDays !== 'random' && formData.gapDays !== '' && Number(formData.gapDays) === g;
                                            return (
                                                <button
                                                    key={g}
                                                    type="button"
                                                    onClick={() => setFormData({ ...formData, gapDays: g })}
                                                    className={`px-3 py-3 rounded-xl text-xs font-black border transition-all ${
                                                        active
                                                            ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                            : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                                    }`}
                                                >
                                                    {g === 0 ? 'None' : `${g}d`}
                                                </button>
                                            );
                                        })}

                                        {/* Random Gap Button */}
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, gapDays: 'random' })}
                                            className={`px-3 py-3 rounded-xl text-xs font-black border flex items-center gap-1 transition-all ${
                                                formData.gapDays === 'random'
                                                    ? 'bg-indigo-500 text-white border-indigo-500 shadow-sm'
                                                    : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                            }`}
                                        >
                                            <Shuffle size={12} /> Random
                                        </button>

                                        {/* Manual Custom Days Input */}
                                        <div className={`flex items-center px-2.5 py-2.5 rounded-xl border bg-slate-50 dark:bg-[#0B1120] transition-all ${
                                            formData.gapDays !== 'random' && Number(formData.gapDays) > 3
                                                ? 'border-[#42A5F5] ring-2 ring-blue-500/15'
                                                : 'border-slate-200 dark:border-slate-700'
                                        }`}>
                                            <input
                                                type="number"
                                                min={0}
                                                max={30}
                                                placeholder="Days"
                                                value={formData.gapDays === 'random' ? '' : formData.gapDays}
                                                onChange={(e) => {
                                                    const raw = e.target.value.replace(/\D/g, '').slice(0, 2);
                                                    setFormData({ ...formData, gapDays: raw === '' ? '' : Math.min(30, Number(raw)) });
                                                }}
                                                onBlur={() => {
                                                    if (formData.gapDays === '') setFormData({ ...formData, gapDays: 0 });
                                                }}
                                                className="w-11 bg-transparent text-center text-xs font-black text-[#42A5F5] placeholder-slate-400 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                            />
                                            <span className="text-[10px] font-black text-slate-400">d</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Timing + Holiday Auto-Skip Toggle */}
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end pt-1">
                                <div className="lg:col-span-7 space-y-2">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 flex items-center gap-1.5">
                                        <Clock size={12} /> Examination Timing *
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. 09:00 AM - 12:00 PM"
                                        className={`${inputBase} uppercase`}
                                        value={formData.timing}
                                        onChange={(e) => setFormData({ ...formData, timing: e.target.value })}
                                        required
                                    />
                                    <div className="flex flex-wrap gap-1.5">
                                        {TIMING_PRESETS.map((t) => (
                                            <button
                                                key={t}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, timing: t })}
                                                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:text-[#42A5F5] text-[10px] font-black text-slate-500 dark:text-slate-400"
                                            >
                                                {t}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="lg:col-span-5">
                                    <button
                                        type="button"
                                        onClick={() => setFormData((prev) => ({ ...prev, skipHolidays: !prev.skipHolidays }))}
                                        className={`w-full p-4 rounded-2xl border flex items-center justify-between gap-3 transition-all ${formData.skipHolidays
                                                ? 'bg-emerald-50/80 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                                                : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-700 text-slate-500'
                                            }`}
                                    >
                                        <div className="text-left">
                                            <p className="text-xs font-black uppercase">Auto-Skip School Holidays</p>
                                            <p className="text-[10px] font-semibold opacity-80">Skips Sundays &amp; Calendar Holidays</p>
                                        </div>
                                        <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${formData.skipHolidays ? 'bg-emerald-500 text-white' : 'bg-slate-200 dark:bg-slate-700'
                                            }`}>
                                            {formData.skipHolidays && <Check size={14} />}
                                        </div>
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Step 3: Instructions & Optional Signatures */}
                        <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                    Instructions / Kindly Note (Pre-filled &amp; Editable)
                                </label>
                                <textarea
                                    rows={3}
                                    className={`${inputBase} resize-none leading-relaxed`}
                                    value={formData.notes}
                                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {[
                                    { key: 'incharge', label: 'Exam Incharge Signature (Optional)' },
                                    { key: 'principal', label: 'Principal Signature (Optional)' }
                                ].map((sig) => (
                                    <div key={sig.key} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-[11px] font-black uppercase text-slate-500 dark:text-slate-400">{sig.label}</p>
                                            {formData.signatures[sig.key] ? (
                                                <div className="mt-2 flex items-center gap-2">
                                                    <img src={formData.signatures[sig.key]} alt={sig.key} className="h-9 bg-white px-2 py-1 rounded-lg border border-slate-200 object-contain" />
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData((prev) => ({ ...prev, signatures: { ...prev.signatures, [sig.key]: '' } }))}
                                                        className="text-[10px] font-black text-rose-500 hover:underline"
                                                    >
                                                        Remove
                                                    </button>
                                                </div>
                                            ) : (
                                                <p className="text-[10px] font-semibold text-slate-400 mt-0.5">PNG / Transparent image</p>
                                            )}
                                        </div>
                                        <label className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] hover:bg-[#42A5F5] hover:text-white text-[11px] font-black uppercase cursor-pointer shrink-0 transition-all">
                                            Upload
                                            <input
                                                type="file"
                                                accept="image/*"
                                                hidden
                                                onChange={(e) => handleImageRead(e.target.files?.[0], (b64) =>
                                                    setFormData((prev) => ({ ...prev, signatures: { ...prev.signatures, [sig.key]: b64 } }))
                                                )}
                                            />
                                        </label>
                                    </div>
                                ))}
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white font-black uppercase tracking-widest text-xs shadow-xl shadow-blue-500/25 flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                            >
                                {loading ? (
                                    <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                ) : (
                                    <>
                                        <Zap size={17} /> Generate Editable Datesheet Preview
                                    </>
                                )}
                            </button>
                        </div>
                    </motion.form>
                )}

                {/* ==================== TAB 1 PREVIEW: LIVE EDITABLE MATRIX + PDF ==================== */}
                {generatedSchedule && (
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-5"
                    >
                        {/* Preview Action Strip */}
                        <div className="bg-white dark:bg-[#131C31] rounded-3xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black flex items-center gap-1.5">
                                    <Edit3 size={13} /> Click any cell to edit directly
                                </span>
                                {skippedHolidays.length > 0 && (
                                    <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-black flex items-center gap-1.5">
                                        <ShieldCheck size={13} /> Skipped {skippedHolidays.length} holiday(s): {skippedHolidays.slice(0, 2).join(', ')}
                                    </span>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => handleGenerate()}
                                    className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-700 dark:text-slate-200 hover:text-[#42A5F5] text-xs font-black uppercase flex items-center gap-1.5 transition-all"
                                >
                                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Re-Shuffle
                                </button>
                                <button
                                    type="button"
                                    onClick={handleExportPDF}
                                    className="px-4 py-2.5 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white text-xs font-black uppercase flex items-center gap-1.5 transition-all"
                                >
                                    <Printer size={14} /> Export PDF
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPublishConfirmModal({ show: true, type: 'ai' })}
                                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-xs font-black uppercase shadow-md shadow-emerald-500/20 flex items-center gap-1.5 active:scale-95 transition-all"
                                >
                                    <Upload size={14} /> Publish Live
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setGeneratedSchedule(null)}
                                    className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white text-xs font-black uppercase transition-all"
                                >
                                    Back
                                </button>
                            </div>
                        </div>

                        {/* Official Document Card */}
                        <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 shadow-xl border border-slate-200 dark:border-slate-800 space-y-6">
                            <div className="text-center pb-5 border-b border-slate-200 dark:border-slate-800">
                                <h2 className="text-xl md:text-2xl font-black uppercase tracking-tight text-slate-900 dark:text-white">
                                    {schoolMeta.schoolName}
                                </h2>
                                <p className="text-sm md:text-base font-black text-[#42A5F5] uppercase mt-1">
                                    {formData.title} — Date Sheet
                                </p>
                                <p className="text-xs font-bold text-slate-400 mt-1">
                                    Timing: {formData.timing} • Result Date: {formatDisplayDate(formData.resultDate)}
                                </p>
                            </div>

                            {/* Editable Matrix Table */}
                            <div className="overflow-x-auto">
                                <table className="w-full border-collapse text-center text-xs">
                                    <thead>
                                        <tr className="bg-slate-50 dark:bg-[#0B1120] border-y border-slate-200 dark:border-slate-800">
                                            <th className="p-3 font-black uppercase text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 sticky left-0 bg-slate-50 dark:bg-[#0B1120] min-w-[100px]">
                                                Class \ Date
                                            </th>
                                            {generatedSchedule.map((col, colIdx) => (
                                                <th key={colIdx} className="p-3 border-r border-slate-200 dark:border-slate-800 min-w-[140px]">
                                                    <input
                                                        type="date"
                                                        value={dmyToIso(col.date)}
                                                        onChange={(e) => handleEditPreviewDate(colIdx, e.target.value)}
                                                        className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-black text-[#42A5F5] outline-none cursor-pointer"
                                                    />
                                                    <div className="text-[10px] font-black uppercase text-slate-400 mt-1">
                                                        {col.day}
                                                    </div>
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                        {formData.classes.map((cls) => (
                                            <tr key={cls} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                                                <td className="p-3 font-black uppercase text-slate-800 dark:text-white border-r border-slate-200 dark:border-slate-800 sticky left-0 bg-white dark:bg-[#131C31]">
                                                    Class {cls}
                                                </td>
                                                {generatedSchedule.map((col, colIdx) => (
                                                    <td key={colIdx} className="p-2 border-r border-slate-200 dark:border-slate-800">
                                                        <input
                                                            type="text"
                                                            value={col.classExams[cls] || ''}
                                                            onChange={(e) => handleEditPreviewCell(colIdx, cls, e.target.value.toUpperCase())}
                                                            className="w-full text-center px-2 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-transparent focus:border-[#42A5F5] focus:bg-white dark:focus:bg-[#131C31] text-xs font-black uppercase text-slate-700 dark:text-slate-200 outline-none transition-all"
                                                        />
                                                    </td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </motion.div>
                )}

                {/* ==================== TAB 2: MANUAL UPLOAD (OPTIONAL ADMIT CARD MATRIX) ==================== */}
                {activeTab === 'manual' && !generatedSchedule && (
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-6"
                    >
                        {/* Step 1: Title, Target Classes & Document Upload (Enough to Publish!) */}
                        <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-lg space-y-5">
                            <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500">
                                    <FileUp size={18} />
                                </div>
                                <div>
                                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                        Step 1: Upload Official Datesheet (PDF / Image)
                                    </h2>
                                    <p className="text-[11px] font-semibold text-slate-400">
                                        Enter the title, select target classes, upload the file, and publish directly.
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                        Datesheet Title *
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. HALF YEARLY EXAMINATION"
                                        className={`${inputBase} uppercase`}
                                        value={manualData.title}
                                        onChange={(e) => setManualData({ ...manualData, title: e.target.value })}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                        Exam Timing {enableManualAdmitCard ? '*' : '(Optional)'}
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. 09:00 AM - 12:30 PM"
                                        className={`${inputBase} uppercase`}
                                        value={manualData.timing}
                                        onChange={(e) => setManualData({ ...manualData, timing: e.target.value })}
                                    />
                                </div>
                            </div>

                            {/* Target Classes Chips (Directly inside Step 1) */}
                            <div className="space-y-2.5">
                                <div className="flex items-center justify-between px-1">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                        Target Classes ({manualTargetClasses.length} / {availableClasses.length} Selected) *
                                    </label>
                                    <button
                                        type="button"
                                        onClick={handleSelectAllManualClasses}
                                        className="text-xs font-black text-indigo-500 hover:underline uppercase"
                                    >
                                        {manualTargetClasses.length === availableClasses.length ? 'Clear All' : 'Select All Classes'}
                                    </button>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {availableClasses.map((cls) => {
                                        const selected = manualTargetClasses.includes(cls);
                                        return (
                                            <button
                                                key={cls}
                                                type="button"
                                                onClick={() => toggleManualTargetClass(cls)}
                                                className={`px-4 py-2 rounded-xl text-xs font-black uppercase border flex items-center gap-1.5 transition-all active:scale-95 ${
                                                    selected
                                                        ? 'bg-indigo-500 text-white border-indigo-500 shadow-md shadow-indigo-500/20'
                                                        : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                                }`}
                                            >
                                                {selected && <Check size={13} />} Class {cls}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Drag & Drop File Upload */}
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                <div className="lg:col-span-8">
                                    <input
                                        ref={manualFileRef}
                                        type="file"
                                        accept="image/*,application/pdf"
                                        hidden
                                        onChange={(e) => {
                                            handleManualDocFile(e.target.files?.[0]);
                                            e.target.value = '';
                                        }}
                                    />
                                    <div
                                        onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
                                        onDragLeave={() => setIsDraggingFile(false)}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            setIsDraggingFile(false);
                                            handleManualDocFile(e.dataTransfer.files?.[0]);
                                        }}
                                        onClick={() => !manualData.fileData && manualFileRef.current?.click()}
                                        className={`rounded-2xl border-2 border-dashed p-5 flex items-center justify-between gap-4 transition-all ${
                                            manualData.fileData
                                                ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-500/10'
                                                : isDraggingFile
                                                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10'
                                                    : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] hover:border-indigo-400 cursor-pointer'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3.5 min-w-0">
                                            <div className={`p-3 rounded-xl shrink-0 ${
                                                manualData.fileData
                                                    ? 'bg-emerald-500 text-white'
                                                    : 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500'
                                            }`}>
                                                {manualData.fileData ? <FileCheck size={22} /> : <FileText size={22} />}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-black text-slate-800 dark:text-white truncate">
                                                    {manualData.fileData ? (manualData.fileName || 'Official Datesheet Attached') : 'Click or drop PDF / Image Datesheet *'}
                                                </p>
                                                <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                                    {manualData.fileData ? 'File ready to publish to students' : 'Supports PDF, PNG, JPG up to 5MB'}
                                                </p>
                                            </div>
                                        </div>

                                        {manualData.fileData ? (
                                            <button
                                                type="button"
                                                onClick={() => setManualData((prev) => ({ ...prev, fileData: '', fileName: '' }))}
                                                className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white text-[11px] font-black uppercase shrink-0"
                                            >
                                                Remove
                                            </button>
                                        ) : (
                                            <span className="px-4 py-2 rounded-xl bg-indigo-500 text-white text-xs font-black uppercase shrink-0">
                                                Browse
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Optional Controller Signature */}
                                <div className="lg:col-span-4 p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-[10px] font-black uppercase text-slate-400">Controller Sign (Optional)</p>
                                        {manualData.signatures.incharge ? (
                                            <img src={manualData.signatures.incharge} alt="Sign" className="h-8 mt-1.5 bg-white px-2 py-0.5 rounded border object-contain" />
                                        ) : (
                                            <p className="text-[11px] font-semibold text-slate-400 mt-1">For Admit Cards</p>
                                        )}
                                    </div>
                                    <label className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500 text-[10px] font-black uppercase cursor-pointer shrink-0">
                                        {manualData.signatures.incharge ? 'Change' : 'Upload'}
                                        <input
                                            type="file"
                                            accept="image/*"
                                            hidden
                                            onChange={(e) => handleImageRead(e.target.files?.[0], (b64) =>
                                                setManualData((prev) => ({ ...prev, signatures: { incharge: b64 } }))
                                            )}
                                        />
                                    </label>
                                </div>
                            </div>
                        </div>

                        {/* Step 2: OPTIONAL Admit Card Matrix Toggle & Collapsible Wizard */}
                        <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                            <button
                                type="button"
                                onClick={() => setEnableManualAdmitCard((prev) => !prev)}
                                className="w-full flex items-center justify-between gap-4 text-left"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className={`p-2.5 rounded-xl transition-colors ${
                                        enableManualAdmitCard
                                            ? 'bg-indigo-500 text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                    }`}>
                                        <CalendarIcon size={18} />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                                Step 2: Map Dates for Auto Admit Cards
                                            </h3>
                                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-black uppercase">
                                                Optional
                                            </span>
                                        </div>
                                        <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                            Turn ON only if you want auto Admit Cards generated from this upload; otherwise leave OFF and publish directly
                                        </p>
                                    </div>
                                </div>

                                {/* Switch Pill */}
                                <div className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
                                    enableManualAdmitCard ? 'bg-indigo-500' : 'bg-slate-200 dark:bg-slate-700'
                                }`}>
                                    <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                                        enableManualAdmitCard ? 'translate-x-5' : 'translate-x-0'
                                    }`} />
                                </div>
                            </button>

                            <AnimatePresence>
                                {enableManualAdmitCard && (
                                    <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="overflow-hidden pt-4 border-t border-slate-100 dark:border-slate-800 space-y-5"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                                Select a class below to assign subject dates:
                                            </p>
                                            <span className="px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-black uppercase">
                                                {lockedManualClasses.length} Class(es) Locked
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                            {(manualTargetClasses.length > 0 ? manualTargetClasses : availableClasses).map((cls) => {
                                                const isLocked = lockedManualClasses.includes(cls);
                                                const isActive = activeManualClass === cls;
                                                return (
                                                    <button
                                                        key={cls}
                                                        type="button"
                                                        onClick={() => handleSelectManualClass(cls)}
                                                        className={`px-4 py-2 rounded-xl text-xs font-black uppercase border flex items-center gap-1.5 transition-all ${
                                                            isActive
                                                                ? 'bg-indigo-500 text-white border-indigo-500 shadow-md'
                                                                : isLocked
                                                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-500/30'
                                                                    : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                                        }`}
                                                    >
                                                        {isLocked && <CheckCircle2 size={13} />} Class {cls}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {activeManualClass && (
                                            <div className="p-5 rounded-3xl bg-slate-50 dark:bg-[#0B1120] border border-indigo-200/70 dark:border-indigo-500/30 space-y-4">
                                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                                                    <h4 className="text-sm font-black uppercase text-indigo-600 dark:text-indigo-400">
                                                        Mapping Subjects for Class {activeManualClass}
                                                    </h4>

                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <input
                                                            type="date"
                                                            min={todayIso()}
                                                            value={autoFillStart}
                                                            onChange={(e) => setAutoFillStart(e.target.value)}
                                                            className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => setAutoFillGap(autoFillGap === 'random' ? 1 : 'random')}
                                                            className={`px-2.5 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1 transition-all ${
                                                                autoFillGap === 'random'
                                                                    ? 'bg-indigo-500 text-white border-indigo-500'
                                                                    : 'bg-white dark:bg-[#131C31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                                            }`}
                                                        >
                                                            <Shuffle size={12} /> Random
                                                        </button>
                                                        {autoFillGap !== 'random' && (
                                                            <div className="flex items-center px-2 py-1 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700">
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    max={30}
                                                                    value={autoFillGap}
                                                                    onChange={(e) => {
                                                                        const v = e.target.value.replace(/\D/g, '').slice(0, 2);
                                                                        setAutoFillGap(v === '' ? '' : Math.min(30, Number(v)));
                                                                    }}
                                                                    onBlur={() => { if (autoFillGap === '') setAutoFillGap(0); }}
                                                                    className="w-9 bg-transparent text-center text-xs font-black text-indigo-500 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                />
                                                                <span className="text-[10px] font-black text-slate-400">d gap</span>
                                                            </div>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={handleAutoFillManualClassDates}
                                                            className="px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-black uppercase flex items-center gap-1.5 transition-all"
                                                        >
                                                            <Wand2 size={13} /> Auto-Fill Dates
                                                        </button>
                                                    </div>
                                                </div>

                                                {loadingSubjects ? (
                                                    <p className="text-xs font-bold text-slate-400 py-6 text-center">Loading timetable subjects...</p>
                                                ) : (
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                        {(classSubjectRows[activeManualClass] || []).map((row, idx) => (
                                                            <div
                                                                key={idx}
                                                                className="p-3 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2.5"
                                                            >
                                                                <span className="text-xs font-black uppercase text-slate-800 dark:text-white truncate flex-1">
                                                                    {row.subject}
                                                                </span>
                                                                <input
                                                                    type="date"
                                                                    min={todayIso()}
                                                                    value={row.dateIso}
                                                                    onChange={(e) => handleManualRowDateChange(activeManualClass, idx, e.target.value)}
                                                                    className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold text-indigo-600 dark:text-indigo-400 outline-none"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRemoveManualSubjectRow(activeManualClass, idx)}
                                                                    className="p-1.5 text-slate-400 hover:text-rose-500"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}

                                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                                                    <div className="flex gap-2 flex-1 max-w-sm">
                                                        <input
                                                            type="text"
                                                            placeholder="Add custom subject (e.g. COMPUTER)"
                                                            value={customSubjectInput}
                                                            onChange={(e) => setCustomSubjectInput(e.target.value)}
                                                            className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-bold uppercase outline-none"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={handleAddCustomSubject}
                                                            className="px-3.5 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 text-white text-xs font-black uppercase flex items-center gap-1"
                                                        >
                                                            <Plus size={13} /> Add
                                                        </button>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        onClick={handleLockManualClass}
                                                        className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                                                    >
                                                        <Check size={15} /> Lock Class {activeManualClass}
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {lockedManualClasses.length > 0 && (
                                            <div className="flex flex-wrap gap-2">
                                                {lockedManualClasses.map((cls) => (
                                                    <span
                                                        key={cls}
                                                        className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-black"
                                                    >
                                                        <button type="button" onClick={() => handleUnlockManualClass(cls)} className="hover:underline">
                                                            Class {cls} ({(classSubjectRows[cls] || []).filter((r) => r.dateIso).length} exams)
                                                        </button>
                                                        <button type="button" onClick={() => handleRemoveLockedClass(cls)} className="text-emerald-500 hover:text-rose-500">
                                                            <X size={13} />
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {/* Direct Publish Action */}
                        <button
                            type="button"
                            disabled={!isManualReady || loading}
                            onClick={() => setPublishConfirmModal({ show: true, type: 'manual' })}
                            className="w-full py-4 rounded-2xl bg-gradient-to-r from-indigo-500 to-blue-600 hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black uppercase tracking-widest text-xs shadow-xl shadow-indigo-500/20 flex items-center justify-center gap-2 transition-all"
                        >
                            <Upload size={17} />
                            {enableManualAdmitCard
                                ? `Publish Datesheet + Admit Card Matrix (${finalManualClasses.length} Class${finalManualClasses.length === 1 ? '' : 'es'})`
                                : `Publish Datesheet Document (${finalManualClasses.length} Class${finalManualClasses.length === 1 ? '' : 'es'})`}
                        </button>
                    </motion.div>
                )}
            </div>

            {/* ==================== PUBLISH CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {publishConfirmModal.show && (
                    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setPublishConfirmModal({ show: false, type: '' })}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] w-full max-w-sm rounded-[2rem] p-7 shadow-2xl relative z-10 text-center border border-slate-200 dark:border-slate-700"
                        >
                            <div className="w-16 h-16 bg-blue-50 dark:bg-blue-500/15 rounded-full flex items-center justify-center mx-auto mb-5">
                                <AlertTriangle className="text-[#42A5F5]" size={30} />
                            </div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">Publish Datesheet?</h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
                                This {publishConfirmModal.type === 'ai' ? 'generated' : 'manual'} datesheet will immediately appear on Student, Teacher &amp; Admit Card portals.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setPublishConfirmModal({ show: false, type: '' })}
                                    className="flex-1 py-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={executePublish}
                                    className="flex-1 py-3.5 rounded-xl bg-[#42A5F5] hover:bg-blue-600 text-white font-black uppercase text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center"
                                >
                                    {loading ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'Yes, Publish'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminDatesheet;