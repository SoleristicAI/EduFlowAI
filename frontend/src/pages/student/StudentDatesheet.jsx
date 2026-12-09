import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Calendar, FileDown, CalendarDays, CheckCircle, Download,
    UserCheck, FileText, Check, Clock, ShieldCheck, Lock, Unlock,
    Sparkles, AlertCircle, BookOpen, Eye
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

const StudentDatesheet = ({ user: propUser }) => {
    const navigate = useNavigate();

    // Safe user resolution (prop or localStorage fallback)
    const user = useMemo(() => {
        if (propUser && propUser.enrollmentNo) return propUser;
        try {
            return JSON.parse(localStorage.getItem('user') || '{}');
        } catch {
            return propUser || {};
        }
    }, [propUser]);

    const [datesheets, setDatesheets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });

    // UI View Controller: 'list' | 'vault' | 'success' | 'download'
    const [currentView, setCurrentView] = useState('list');
    const [selectedDatesheet, setSelectedDatesheet] = useState(null);

    // Verification Form State
    const [authData, setAuthData] = useState({
        name: '',
        phone: '',
        enrollmentNo: ''
    });

    const studentExactGrade = String(user?.grade || '').trim().toUpperCase();
    const studentBaseGrade = studentExactGrade.split('-')[0].trim();

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    useEffect(() => {
        const fetchMyDatesheets = async () => {
            try {
                setLoading(true);
                const { data } = await API.get('/datesheet/my-datesheet');
                setDatesheets(Array.isArray(data) ? data : []);
            } catch (err) {
                triggerToast('Failed to load datesheets.', 'error');
            } finally {
                setLoading(false);
            }
        };
        fetchMyDatesheets();
    }, []);

    const isVerifiedFor = (dsId) => {
        if (!user?.enrollmentNo || !dsId) return false;
        return localStorage.getItem(`datesheet_verified_${user.enrollmentNo}_${dsId}`) === 'true';
    };

    const handleSelectDatesheet = (ds) => {
        setSelectedDatesheet(ds);
        if (isVerifiedFor(ds._id)) {
            setCurrentView('download');
        } else {
            setAuthData({ name: '', phone: '', enrollmentNo: '' });
            setCurrentView('vault');
        }
    };

    // Strict Student Identity Verification
    const handleValidationSubmit = (e) => {
        e.preventDefault();

        const nameMatch = authData.name.trim().toLowerCase() === String(user?.name || '').trim().toLowerCase();
        const phoneMatch = authData.phone.replace(/\D/g, '') === String(user?.phone || '').replace(/\D/g, '');
        const enrollMatch = authData.enrollmentNo.trim().toLowerCase() === String(user?.enrollmentNo || '').trim().toLowerCase();

        if (nameMatch && phoneMatch && enrollMatch) {
            localStorage.setItem(`datesheet_verified_${user.enrollmentNo}_${selectedDatesheet._id}`, 'true');
            setCurrentView('success');
            setTimeout(() => {
                setCurrentView('download');
            }, 1600);
        } else {
            triggerToast('Verification Failed! Name, Phone, or Enrollment No. did not match. ⚠️', 'error');
        }
    };

    // Extract this student's class-specific rows from selectedDatesheet.schedule
    const myExamRows = useMemo(() => {
        if (!selectedDatesheet || !Array.isArray(selectedDatesheet.schedule)) return [];

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        return selectedDatesheet.schedule.map((col) => {
            let subject = '-';
            if (col.classExams) {
                // Case-insensitive lookup for exact grade ("10-A") or base grade ("10")
                const entries = Object.entries(col.classExams);
                const exactHit = entries.find(([k]) => k.trim().toUpperCase() === studentExactGrade);
                const baseHit = entries.find(([k]) => k.trim().toUpperCase() === studentBaseGrade);
                subject = exactHit?.[1] || baseHit?.[1] || '-';
            }

            const isNoExam = !subject || subject === '-' || String(subject).trim().toLowerCase() === 'no exam';
            const dt = parseDMY(col.date);
            let state = 'upcoming';
            if (dt) {
                if (dt.getTime() < today.getTime()) state = 'completed';
                else if (dt.getTime() === today.getTime()) state = 'today';
            }

            return {
                date: col.date,
                day: col.day || '',
                subject: isNoExam ? 'NO EXAM' : String(subject).trim(),
                isNoExam,
                dt,
                state
            };
        });
    }, [selectedDatesheet, studentExactGrade, studentBaseGrade]);

    const nextUpcomingExam = useMemo(() => {
        return myExamRows.find((r) => !r.isNoExam && (r.state === 'today' || r.state === 'upcoming')) || null;
    }, [myExamRows]);

    // Clean Download Handler (Fixed Base64 Manual Download + Crisp Vector PDF for Matrix)
    const handleDownload = () => {
        if (!selectedDatesheet) return;

        if (selectedDatesheet.isManual && selectedDatesheet.fileUrl) {
            const resolved = resolveUrl(selectedDatesheet.fileUrl);
            const isPdf = isPdfUrl(selectedDatesheet.fileUrl);
            const ext = isPdf ? 'pdf' : 'png';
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

        // Crisp Portrait A4 Vector PDF via jsPDF
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const schoolName = selectedDatesheet.schoolName || 'EduFlowAI Public School';

        // Header Banner
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageW, 30, 'F');

        if (selectedDatesheet.schoolLogo && selectedDatesheet.schoolLogo.startsWith('data:image/')) {
            try {
                const fmt = selectedDatesheet.schoolLogo.includes('png') ? 'PNG' : 'JPEG';
                doc.addImage(selectedDatesheet.schoolLogo, fmt, 14, 5, 20, 20);
            } catch (_) { /* ignore */ }
        }

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text(schoolName.toUpperCase(), pageW / 2, 12, { align: 'center' });

        doc.setFontSize(11);
        doc.text(`${(selectedDatesheet.title || 'EXAMINATION').toUpperCase()} — DATE SHEET`, pageW / 2, 19, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(
            `CLASS: ${studentBaseGrade || 'N/A'}   |   TIMING: ${selectedDatesheet.timing || 'TBA'}`,
            pageW / 2,
            25.5,
            { align: 'center' }
        );

        // Student Info Strip
        autoTable(doc, {
            startY: 36,
            theme: 'grid',
            margin: { left: 14, right: 14 },
            styles: { fontSize: 8.5, cellPadding: 2.8, textColor: [30, 41, 59] },
            body: [[
                { content: 'Student Name', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
                String(user?.name || 'N/A').toUpperCase(),
                { content: 'Roll / Class', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
                `${user?.enrollmentNo || 'N/A'}  (${user?.grade || 'N/A'})`
            ]]
        });

        // Subject-Date Schedule Table
        autoTable(doc, {
            startY: doc.lastAutoTable.finalY + 6,
            theme: 'grid',
            margin: { left: 14, right: 14 },
            headStyles: { fillColor: [30, 111, 217], textColor: [255, 255, 255], fontSize: 9.5, halign: 'center' },
            styles: { fontSize: 9.5, cellPadding: 3.8, halign: 'center', valign: 'middle', textColor: [30, 41, 59] },
            columnStyles: {
                0: { cellWidth: 38, fontStyle: 'bold' },
                1: { cellWidth: 34 },
                2: { fontStyle: 'bold' }
            },
            head: [['Date', 'Day', 'Subject']],
            body: myExamRows.map((row) => [row.date, row.day, row.isNoExam ? 'No Exam' : row.subject]),
            didParseCell: (data) => {
                if (data.section === 'body' && data.column.index === 2 && data.cell.raw === 'No Exam') {
                    data.cell.styles.textColor = [148, 163, 184];
                    data.cell.styles.fontStyle = 'italic';
                }
            }
        });

        let cursorY = doc.lastAutoTable.finalY + 10;
        if (cursorY > pageH - 55) {
            doc.addPage();
            cursorY = 20;
        }

        // Kindly Note / Instructions
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        doc.text('IMPORTANT INSTRUCTIONS:', 14, cursorY);
        cursorY += 5.5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);

        const instructions = [
            `• Examination Timing: ${selectedDatesheet.timing || 'Refer to school notice'}.`,
            selectedDatesheet.resultDate ? `• Result Declaration: ${formatNiceDate(selectedDatesheet.resultDate)}.` : null,
            ...(selectedDatesheet.notes || '')
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .map((l) => `• ${l.replace(/^\d+\.\s*/, '')}`)
        ].filter(Boolean);

        instructions.forEach((line) => {
            const wrapped = doc.splitTextToSize(line, pageW - 28);
            doc.text(wrapped, 14, cursorY);
            cursorY += wrapped.length * 4.5 + 1;
        });

        // Signatures Footer
        const signY = Math.max(cursorY + 20, pageH - 20);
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

        const safeTitle = (selectedDatesheet.title || 'Schedule').replace(/[^a-z0-9]/gi, '_');
        doc.save(`${safeTitle}_Class_${studentBaseGrade || 'Exam'}.pdf`);
        triggerToast('Official Datesheet PDF Downloaded! ✅', 'success');
    };

    const handleBack = () => {
        if (currentView !== 'list') {
            setCurrentView('list');
            setSelectedDatesheet(null);
        } else {
            navigate(-1);
        }
    };

    if (loading) return <Loader />;

    const manualFileSrc = selectedDatesheet?.isManual ? resolveUrl(selectedDatesheet.fileUrl) : '';
    const manualIsPdf = selectedDatesheet?.isManual ? isPdfUrl(selectedDatesheet.fileUrl) : false;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden fixed inset-0 overflow-y-auto overscroll-none">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* ==================== HEADER (Preserved Size & Proportions, Responsive Inner Width) ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3.5rem] md:rounded-b-[4rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-600/20 to-transparent pointer-events-none" />

                <div className="max-w-5xl mx-auto relative z-10">
                    <div className="flex justify-between items-center">
                        <button
                            type="button"
                            onClick={handleBack}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm"
                        >
                            <ArrowLeft size={22} />
                        </button>

                        <div className="flex items-center gap-2">
                            {user?.grade && (
                                <span className="px-3.5 py-1.5 rounded-xl bg-white/15 border border-white/25 text-xs font-black uppercase tracking-wider">
                                    Class {user.grade}
                                </span>
                            )}
                            <div className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white shadow-sm">
                                <CalendarDays size={22} />
                            </div>
                        </div>
                    </div>

                    <div className="text-center mt-3">
                        <h1 className="text-3xl md:text-4xl font-black tracking-tight capitalize">
                            Date Sheet
                        </h1>
                        <p className="text-xs md:text-sm font-black uppercase tracking-[0.2em] text-blue-100 mt-1.5">
                            {currentView === 'download' && selectedDatesheet
                                ? selectedDatesheet.title
                                : 'Examination Schedule'}
                        </p>
                    </div>
                </div>
            </div>

            {/* ==================== ADAPTIVE BODY (Phone: Compact | Laptop: Wide & Balanced) ==================== */}
            <div className="px-4 md:px-10 -mt-12 relative z-20 max-w-5xl mx-auto">
                <AnimatePresence mode="wait">

                    {/* ==================== VIEW 1: PUBLISHED DATESHEETS LIST ==================== */}
                    {currentView === 'list' && (
                        <motion.div
                            key="list"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                        >
                            {datesheets.length === 0 ? (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2.5rem] p-12 md:p-16 text-center shadow-xl border border-slate-200/80 dark:border-slate-800 max-w-lg mx-auto">
                                    <Calendar size={56} className="mx-auto text-blue-200 dark:text-slate-700 mb-4" />
                                    <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">
                                        No Exams Scheduled Yet
                                    </h2>
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-2">
                                        Published examination datesheets for Class {user?.grade || 'your class'} will appear here.
                                    </p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                    {datesheets.map((ds, index) => {
                                        const unlocked = isVerifiedFor(ds._id);
                                        const examCount = Array.isArray(ds.schedule) ? ds.schedule.length : 0;

                                        return (
                                            <motion.div
                                                key={ds._id}
                                                initial={{ opacity: 0, y: 14 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{ delay: Math.min(index * 0.06, 0.3) }}
                                                whileHover={{ y: -4 }}
                                                whileTap={{ scale: 0.98 }}
                                                onClick={() => handleSelectDatesheet(ds)}
                                                className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500/60 shadow-lg hover:shadow-xl cursor-pointer transition-all flex flex-col justify-between gap-5 relative overflow-hidden group"
                                            >
                                                <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-400 to-teal-500" />

                                                <div className="space-y-4">
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-500/25 shrink-0 group-hover:scale-105 transition-transform">
                                                            <FileText size={22} />
                                                        </div>
                                                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1 border ${
                                                            unlocked
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                                                                : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border-blue-200 dark:border-blue-500/30'
                                                        }`}>
                                                            {unlocked ? <><Unlock size={10} /> Verified</> : <><Lock size={10} /> Verify</>}
                                                        </span>
                                                    </div>

                                                    <div>
                                                        <h2 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight leading-snug group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                                                            {ds.title}
                                                        </h2>
                                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                                                            <span className="flex items-center gap-1">
                                                                <Clock size={12} className="text-[#42A5F5]" /> {ds.timing || 'Refer to Document'}
                                                            </span>
                                                            {examCount > 0 && (
                                                                <span>• {examCount} Exam Day(s)</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-black">
                                                    <span className="text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                                                        <Eye size={14} /> {unlocked ? 'View & Download' : 'Verify & Access'}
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

                    {/* ==================== VIEW 2: IDENTITY VERIFICATION VAULT ==================== */}
                    {currentView === 'vault' && (
                        <motion.div
                            key="vault"
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            className="max-w-md mx-auto bg-white dark:bg-[#131C31] rounded-[2.5rem] p-6 md:p-8 shadow-2xl border border-slate-200/80 dark:border-slate-800"
                        >
                            <div className="w-16 h-16 bg-gradient-to-br from-[#42A5F5] to-[#1E6FD9] rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-lg shadow-blue-500/25">
                                <UserCheck className="text-white" size={28} />
                            </div>

                            <h2 className="text-xl font-black text-center text-slate-800 dark:text-white uppercase tracking-tight">
                                Verify Your Identity
                            </h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 text-center mt-1.5 mb-6 leading-relaxed">
                                Enter your student credentials once to unlock
                                <span className="block text-[#42A5F5] font-black uppercase mt-1">
                                    {selectedDatesheet?.title}
                                </span>
                            </p>

                            <form onSubmit={handleValidationSubmit} className="space-y-4">
                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 ml-1">
                                        Student Full Name *
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Enter your full name"
                                        className="w-full bg-slate-50 dark:bg-[#0B1120] px-4 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10 uppercase transition-all"
                                        value={authData.name}
                                        onChange={(e) => setAuthData({ ...authData, name: e.target.value })}
                                        required
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 ml-1">
                                        Registered Phone Number *
                                    </label>
                                    <input
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={10}
                                        placeholder="10-digit mobile number"
                                        className="w-full bg-slate-50 dark:bg-[#0B1120] px-4 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10 transition-all"
                                        value={authData.phone}
                                        onChange={(e) => setAuthData({ ...authData, phone: e.target.value.replace(/\D/g, '') })}
                                        required
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 ml-1">
                                        Enrollment / Roll Number *
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. STU001"
                                        className="w-full bg-slate-50 dark:bg-[#0B1120] px-4 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10 uppercase transition-all"
                                        value={authData.enrollmentNo}
                                        onChange={(e) => setAuthData({ ...authData, enrollmentNo: e.target.value })}
                                        required
                                    />
                                </div>

                                <button
                                    type="submit"
                                    className="w-full py-4 mt-2 bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] hover:brightness-105 text-white rounded-2xl font-black uppercase tracking-widest text-xs shadow-xl shadow-blue-500/25 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                                >
                                    <ShieldCheck size={16} /> Verify &amp; Unlock Schedule
                                </button>
                            </form>
                        </motion.div>
                    )}

                    {/* ==================== VIEW 3: SUCCESS ANIMATION ==================== */}
                    {currentView === 'success' && (
                        <motion.div
                            key="success"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="max-w-md mx-auto bg-white dark:bg-[#131C31] rounded-[2.5rem] py-16 px-8 shadow-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col items-center text-center"
                        >
                            <motion.div
                                initial={{ scale: 0 }}
                                animate={{ scale: [0, 1.15, 1] }}
                                transition={{ duration: 0.45, type: 'spring' }}
                                className="w-28 h-28 bg-emerald-50 dark:bg-emerald-500/15 rounded-full flex items-center justify-center border-4 border-emerald-200 dark:border-emerald-500/30 shadow-xl"
                            >
                                <Check size={54} className="text-emerald-500" strokeWidth={3} />
                            </motion.div>
                            <h2 className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-6 uppercase tracking-widest">
                                Identity Verified
                            </h2>
                            <p className="text-xs font-semibold text-slate-400 mt-1">
                                Opening your examination schedule...
                            </p>
                        </motion.div>
                    )}

                    {/* ==================== VIEW 4: FULL ON-SCREEN SCHEDULE + 1-CLICK DOWNLOAD ==================== */}
                    {currentView === 'download' && selectedDatesheet && (
                        <motion.div
                            key="download"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-5"
                        >
                            {/* Top Summary & Download Bar */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 shadow-xl border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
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
                                                Verified Access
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
                                    className="w-full md:w-auto px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] hover:brightness-105 text-white font-black uppercase tracking-wider text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all shrink-0"
                                >
                                    <Download size={17} /> Download {selectedDatesheet.isManual ? 'Document' : 'PDF'}
                                </button>
                            </div>

                            {/* Next Upcoming Exam Highlight Banner */}
                            {nextUpcomingExam && (
                                <div className="bg-gradient-to-r from-emerald-500 to-teal-600 text-white rounded-3xl p-4 md:px-6 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 rounded-xl bg-white/20 shrink-0">
                                            <Sparkles size={18} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-100">
                                                {nextUpcomingExam.state === 'today' ? 'Exam Scheduled Today' : 'Next Upcoming Exam'}
                                            </p>
                                            <p className="text-sm md:text-base font-black uppercase">
                                                {nextUpcomingExam.subject}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="px-3.5 py-1.5 rounded-xl bg-white/20 text-xs font-black uppercase self-start sm:self-auto">
                                        {nextUpcomingExam.date} ({nextUpcomingExam.day})
                                    </span>
                                </div>
                            )}

                            {/* Manual Uploaded File Viewer */}
                            {selectedDatesheet.isManual && manualFileSrc && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-4 md:p-6 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-3">
                                    <div className="flex items-center justify-between px-1">
                                        <span className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                            <FileText size={14} className="text-[#42A5F5]" /> Official Datesheet Document
                                        </span>
                                    </div>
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

                            {/* Class-Specific Exam Schedule Table (For AI or Mapped Manual Datesheets) */}
                            {myExamRows.length > 0 && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-7 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-4">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                            <BookOpen size={16} className="text-[#42A5F5]" /> Class {studentBaseGrade} Exam Schedule
                                        </h3>
                                        <span className="text-xs font-bold text-slate-400">
                                            {myExamRows.filter((r) => !r.isNoExam).length} Subject(s)
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {myExamRows.map((row, idx) => (
                                            <div
                                                key={idx}
                                                className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                                                    row.isNoExam
                                                        ? 'bg-slate-50/70 dark:bg-[#0B1120]/50 border-slate-200/60 dark:border-slate-800 opacity-60'
                                                        : row.state === 'today'
                                                            ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40'
                                                            : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200/80 dark:border-slate-800'
                                                }`}
                                            >
                                                <div className="flex items-center gap-3.5 min-w-0">
                                                    <div className={`px-3 py-2 rounded-xl text-center min-w-[88px] shrink-0 border ${
                                                        row.state === 'today'
                                                            ? 'bg-emerald-500 text-white border-emerald-500'
                                                            : 'bg-white dark:bg-[#131C31] text-[#42A5F5] border-slate-200 dark:border-slate-700'
                                                    }`}>
                                                        <p className="text-xs font-black whitespace-nowrap">{row.date}</p>
                                                        <p className={`text-[10px] font-bold uppercase ${row.state === 'today' ? 'text-emerald-100' : 'text-slate-400'}`}>
                                                            {row.day.slice(0, 3)}
                                                        </p>
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className={`text-sm font-black uppercase truncate ${
                                                            row.isNoExam ? 'text-slate-400 italic' : 'text-slate-800 dark:text-white'
                                                        }`}>
                                                            {row.isNoExam ? 'No Exam' : row.subject}
                                                        </p>
                                                        <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                                            {selectedDatesheet.timing || 'Check school notice'}
                                                        </p>
                                                    </div>
                                                </div>

                                                {!row.isNoExam && (
                                                    <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                                                        row.state === 'today'
                                                            ? 'bg-emerald-500 text-white'
                                                            : row.state === 'completed'
                                                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                                                : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                                    }`}>
                                                        {row.state === 'today' ? 'Today' : row.state === 'completed' ? 'Done' : 'Upcoming'}
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Important Instructions Card */}
                            {selectedDatesheet.notes && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                                    <h4 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                                        <AlertCircle size={14} className="text-[#42A5F5]" /> Kindly Note / Instructions
                                    </h4>
                                    <ul className="space-y-1.5 text-xs md:text-sm font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
                                        {(selectedDatesheet.notes || '')
                                            .split('\n')
                                            .filter((line) => line.trim())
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

export default StudentDatesheet;