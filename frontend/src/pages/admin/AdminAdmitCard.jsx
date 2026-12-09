import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, ClipboardCheck, Upload, ChevronDown, Check, X, FileSearch,
    Printer, ShieldAlert, ShieldCheck, Users, Search, Sparkles, Scissors,
    FileText, Ban, CheckCircle2, FolderKanban
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import Loader from '../../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { createPortal } from 'react-dom';

const DEFAULT_INSTRUCTIONS =
    '1. Students must report to the examination hall at least 15 minutes before the scheduled exam time.\n' +
    '2. Carrying both School ID Card and this printed Admit Card is mandatory.\n' +
    '3. Mobile phones, smartwatches, calculators, and unfair means are strictly prohibited.';

const getOrdinal = (rawGrade) => {
    const num = parseInt(String(rawGrade || '').split('-')[0].trim(), 10);
    if (isNaN(num)) return String(rawGrade || 'N/A');
    if (num % 100 >= 11 && num % 100 <= 13) return `${num}th`;
    switch (num % 10) {
        case 1: return `${num}st`;
        case 2: return `${num}nd`;
        case 3: return `${num}rd`;
        default: return `${num}th`;
    }
};

const extractStudentSubjects = (datesheet, studentGrade) => {
    if (!datesheet || !Array.isArray(datesheet.schedule)) return [];
    const exact = String(studentGrade || '').trim().toUpperCase();
    const base = exact.split('-')[0].trim();

    const list = [];
    datesheet.schedule.forEach((row, idx) => {
        if (!row.classExams) return;
        const entries = Object.entries(row.classExams);
        const hit =
            entries.find(([k]) => k.trim().toUpperCase() === exact) ||
            entries.find(([k]) => k.trim().toUpperCase() === base);
        const sub = hit ? String(hit[1] || '').trim() : '';
        if (!sub || sub === '-' || sub.toLowerCase() === 'no exam') return;

        const cleanCodePart = sub.replace(/\s+/g, '').substring(0, 3).toUpperCase();
        list.push({
            code: `EXM${cleanCodePart}${idx + 1}`,
            subject: sub.toUpperCase(),
            date: row.date || '',
            timing: datesheet.timing || ''
        });
    });
    return list;
};

// Reusable PDF Generator (Supports BOTH Compact 4-per-Page Horizontal Strips & Full Hall Tickets)
export const generateAdmitCardsBulkPDF = ({
    students,
    datesheet,
    schoolName,
    schoolLogo,
    batch,
    examType,
    instructions,
    layout = 'compact4' // 'compact4' (4 horizontal strips per A4) | 'standard2' (2 per A4)
}) => {
    if (!students || students.length === 0 || !datesheet) return;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth(); // 210mm
    const pageH = doc.internal.pageSize.getHeight(); // 297mm
    const issueDate = new Date().toLocaleDateString('en-GB');
    const inchargeSign = datesheet?.signatures?.incharge || null;

    if (layout === 'compact4') {
        // 4 Horizontal Cut-Out Strips stacked vertically on each A4 Portrait page
        const marginX = 10;
        const marginY = 8;
        const cardW = pageW - marginX * 2; // 190mm
        const slotH = (pageH - marginY * 2) / 4; // ~70.25mm per strip
        const cardH = slotH - 4; // 66.25mm card + 4mm cut gap

        students.forEach((stu, idx) => {
            const posOnPage = idx % 4;
            if (idx > 0 && posOnPage === 0) doc.addPage();

            const topY = marginY + posOnPage * slotH;

            // Outer Border
            doc.setDrawColor(43, 122, 159);
            doc.setLineWidth(0.55);
            doc.rect(marginX, topY, cardW, cardH);

            // Top Header Strip
            doc.setFillColor(241, 245, 249);
            doc.rect(marginX, topY, cardW, 13, 'F');
            doc.line(marginX, topY + 13, marginX + cardW, topY + 13);

            // Optional Circular/Square School Logo on Left
            let titleStartX = marginX + 4;
            if (schoolLogo && String(schoolLogo).startsWith('data:image/')) {
                try {
                    const fmt = schoolLogo.includes('png') ? 'PNG' : 'JPEG';
                    doc.addImage(schoolLogo, fmt, marginX + 2.5, topY + 1.5, 10, 10);
                    titleStartX = marginX + 15;
                } catch (_) { /* ignore */ }
            }

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.5);
            doc.setTextColor(227, 30, 36);
            doc.text(String(schoolName || 'SCHOOL').toUpperCase(), titleStartX, topY + 5.5);

            doc.setFontSize(7.8);
            doc.setTextColor(15, 23, 42);
            doc.text(
                `HALL TICKET  •  ${String(examType || '').toUpperCase()}  (${String(batch || '').toUpperCase()})`,
                titleStartX,
                topY + 10.5
            );

            // Right badge in header
            doc.setFontSize(7.2);
            doc.setTextColor(71, 85, 105);
            doc.text(`Issued: ${issueDate}`, marginX + cardW - 3, topY + 5.5, { align: 'right' });
            doc.setTextColor(30, 111, 217);
            doc.text(`Timing: ${datesheet.timing || 'TBA'}`, marginX + cardW - 3, topY + 10.5, { align: 'right' });

            // Student Photo Box on Right Side
            const photoW = 18;
            const photoH = 22;
            const photoX = marginX + cardW - photoW - 3;
            const photoY = topY + 15;
            doc.setDrawColor(148, 163, 184);
            doc.setLineWidth(0.3);
            doc.rect(photoX, photoY, photoW, photoH);

            if (stu.avatar && String(stu.avatar).startsWith('data:image/')) {
                try {
                    const fmt = stu.avatar.includes('png') ? 'PNG' : 'JPEG';
                    doc.addImage(stu.avatar, fmt, photoX + 0.5, photoY + 0.5, photoW - 1, photoH - 1);
                } catch (_) { /* ignore */ }
            } else {
                doc.setFontSize(6);
                doc.setTextColor(148, 163, 184);
                doc.text('PHOTO', photoX + photoW / 2, photoY + photoH / 2 + 1, { align: 'center' });
            }

            // Student Info Grid (Left of Photo)
            const infoW = cardW - photoW - 9;
            const infoX = marginX + 3;
            let rowY = topY + 18;

            doc.setFontSize(7.8);
            doc.setTextColor(15, 23, 42);
            doc.setFont('helvetica', 'bold');
            doc.text(`Name: ${String(stu.name || '').toUpperCase()}`, infoX, rowY);
            doc.text(`Class: ${stu.grade || 'N/A'}`, infoX + infoW * 0.68, rowY);

            rowY += 5;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.3);
            doc.text(`Enroll No: ${String(stu.enrollmentNo || 'N/A').toUpperCase()}`, infoX, rowY);
            doc.text(`Adm No: ${String(stu.admissionNo || 'N/A').toUpperCase()}`, infoX + infoW * 0.48, rowY);

            rowY += 5;
            doc.text(`Father: ${String(stu.fatherName || '-').toUpperCase()}`, infoX, rowY);
            doc.text(`Mother: ${String(stu.motherName || '-').toUpperCase()}`, infoX + infoW * 0.52, rowY);

            // Compact Horizontal Exam Schedule Strip
            const subjects = extractStudentSubjects(datesheet, stu.grade);
            const schedY = topY + 32;
            doc.setDrawColor(203, 213, 225);
            doc.line(marginX + 2, schedY - 1.5, photoX - 2, schedY - 1.5);

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.8);
            doc.setTextColor(30, 111, 217);
            doc.text('EXAM SCHEDULE:', infoX, schedY + 2);

            let chipX = infoX;
            let chipY = schedY + 6;
            const maxChipRight = marginX + cardW - 4;

            subjects.forEach((sub) => {
                const label = `${sub.date.slice(0, 5)}: ${sub.subject}`;
                const boxW = Math.min(44, doc.getTextWidth(label) + 4.5);
                if (chipX + boxW > maxChipRight) {
                    chipX = infoX;
                    chipY += 5.5;
                }
                if (chipY <= topY + cardH - 10) {
                    doc.setFillColor(248, 250, 252);
                    doc.setDrawColor(148, 163, 184);
                    doc.roundedRect(chipX, chipY - 3.3, boxW, 4.5, 0.8, 0.8, 'FD');
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(6.4);
                    doc.setTextColor(30, 41, 59);
                    doc.text(label, chipX + 2, chipY - 0.3);
                    chipX += boxW + 2;
                }
            });

            // Footer Signatures inside strip
            const footY = topY + cardH - 2.2;
            doc.setDrawColor(100, 116, 139);
            doc.line(marginX + 4, footY - 3.2, marginX + 42, footY - 3.2);
            doc.setFontSize(6.3);
            doc.setTextColor(71, 85, 105);
            doc.text('Student Signature', marginX + 23, footY, { align: 'center' });

            doc.text('Bring School ID Card + Hall Ticket', marginX + cardW / 2, footY, { align: 'center' });

            if (inchargeSign && String(inchargeSign).startsWith('data:image/')) {
                try {
                    const fmt = inchargeSign.includes('png') ? 'PNG' : 'JPEG';
                    doc.addImage(inchargeSign, fmt, marginX + cardW - 36, footY - 10.5, 22, 6.8);
                } catch (_) { /* ignore */ }
            }
            doc.line(marginX + cardW - 44, footY - 3.2, marginX + cardW - 4, footY - 3.2);
            doc.text('Controller of Exams', marginX + cardW - 24, footY, { align: 'center' });

            // Dashed Scissor Cut Line between strips
            if (posOnPage < 3 && idx < students.length - 1) {
                const cutY = topY + cardH + 2;
                doc.setDrawColor(148, 163, 184);
                doc.setLineDashPattern([2, 2], 0);
                doc.line(marginX, cutY, marginX + cardW, cutY);
                doc.setLineDashPattern([], 0);
            }
        });
    } else {
        // Standard Full-Width Hall Ticket (1 per page with full table & instructions)
        students.forEach((stu, idx) => {
            if (idx > 0) doc.addPage();
            const margin = 12;
            const boxW = pageW - margin * 2;

            doc.setDrawColor(43, 122, 159);
            doc.setLineWidth(0.8);
            doc.rect(margin, 12, boxW, 250);

            if (schoolLogo && String(schoolLogo).startsWith('data:image/')) {
                try {
                    const fmt = schoolLogo.includes('png') ? 'PNG' : 'JPEG';
                    doc.addImage(schoolLogo, fmt, margin + 5, 16, 20, 20);
                } catch (_) { /* ignore */ }
            }

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(17);
            doc.setTextColor(227, 30, 36);
            doc.text(String(schoolName || 'SCHOOL').toUpperCase(), pageW / 2, 24, { align: 'center' });

            doc.setFontSize(11);
            doc.setTextColor(15, 23, 42);
            doc.text(`HALL TICKET  •  ${String(examType || '').toUpperCase()} (${batch})`, pageW / 2, 32, { align: 'center' });

            autoTable(doc, {
                startY: 42,
                margin: { left: margin + 4, right: margin + 4 },
                theme: 'grid',
                styles: { fontSize: 8.5, cellPadding: 2.6, textColor: [15, 23, 42] },
                body: [
                    ['Admission No.:', String(stu.admissionNo || 'N/A').toUpperCase(), 'Enrollment No.:', String(stu.enrollmentNo || 'N/A').toUpperCase()],
                    ['Student Name:', { content: String(stu.name || '').toUpperCase(), colSpan: 3, styles: { fontStyle: 'bold' } }],
                    ["Father's Name:", String(stu.fatherName || '-').toUpperCase(), "Mother's Name:", String(stu.motherName || '-').toUpperCase()],
                    ['Class:', { content: `${getOrdinal(stu.grade)} (${stu.grade})`, styles: { fontStyle: 'bold', textColor: [227, 30, 36] } }, 'Date of Issue:', issueDate]
                ]
            });

            const subjects = extractStudentSubjects(datesheet, stu.grade);
            autoTable(doc, {
                startY: doc.lastAutoTable.finalY + 5,
                margin: { left: margin + 4, right: margin + 4 },
                theme: 'grid',
                headStyles: { fillColor: [43, 122, 159], textColor: [255, 255, 255], fontSize: 8.5, halign: 'center' },
                styles: { fontSize: 8.5, cellPadding: 2.8, halign: 'center', textColor: [15, 23, 42] },
                head: [['Exam Code', 'Subject Name', 'Date', 'Timing']],
                body: subjects.map((s) => [s.code, s.subject, s.date, s.timing])
            });

            const signY = Math.max(doc.lastAutoTable.finalY + 26, 215);
            if (inchargeSign && String(inchargeSign).startsWith('data:image/')) {
                try {
                    const fmt = inchargeSign.includes('png') ? 'PNG' : 'JPEG';
                    doc.addImage(inchargeSign, fmt, pageW - margin - 50, signY - 15, 34, 12);
                } catch (_) { /* ignore */ }
            }
            doc.line(margin + 10, signY, margin + 55, signY);
            doc.line(pageW - margin - 55, signY, pageW - margin - 10, signY);
            doc.setFontSize(8.5);
            doc.text('Candidate Signature', margin + 32.5, signY + 5, { align: 'center' });
            doc.text('Controller of Exams', pageW - margin - 32.5, signY + 5, { align: 'center' });

            const instList = Array.isArray(instructions) ? instructions : String(instructions || '').split('\n').filter(Boolean);
            if (instList.length > 0) {
                let iy = signY + 14;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(8.5);
                doc.text('INSTRUCTIONS TO CANDIDATES:', margin + 5, iy);
                iy += 4.5;
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7.8);
                instList.slice(0, 4).forEach((line) => {
                    doc.text(`• ${String(line).replace(/^\d+\.\s*/, '')}`, margin + 6, iy);
                    iy += 4;
                });
            }
        });
    }

    const safeExam = String(examType || 'AdmitCards').replace(/[^a-z0-9]/gi, '_');
    doc.save(`${safeExam}_${layout === 'compact4' ? '4PerPage_Strips' : 'HallTickets'}.pdf`);
};

const AdminAdmitCard = () => {
    const navigate = useNavigate();
    const dropdownRef = useRef(null);

    const [loading, setLoading] = useState(true);
    const [loadingRoster, setLoadingRoster] = useState(false);
    const [publishing, setPublishing] = useState(false);

    const [datesheets, setDatesheets] = useState([]);
    const [schoolProfile, setSchoolProfile] = useState({ name: 'EduFlowAI Public School', logo: null });
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);

    // Step View: 'config' | 'roster'
    const [step, setStep] = useState('config');
    const [publishModal, setPublishModal] = useState(false);

    const [formData, setFormData] = useState({
        datesheetId: '',
        datesheetTitle: '',
        batch: '2026 - 2027',
        examType: '',
        instructions: DEFAULT_INSTRUCTIONS,
        blockFeeDefaulters: false
    });

    // Roster & Hold Override State
    const [rosterStudents, setRosterStudents] = useState([]);
    const [exemptIds, setExemptIds] = useState([]); // Fee defaulter students explicitly ignored/allowed
    const [manualHolds, setManualHolds] = useState({}); // { studentId: "Reason" }
    const [rosterSearch, setRosterSearch] = useState('');
    const [rosterClassFilter, setRosterClassFilter] = useState('ALL');
    const [rosterStatusFilter, setRosterStatusFilter] = useState('ALL'); // ALL | ELIGIBLE | HELD | FEE_DUE
    const [printLayout, setPrintLayout] = useState('compact4'); // 'compact4' | 'standard2'

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    useEffect(() => {
        const handleOutside = (e) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                const [dsRes, logoRes, statusRes] = await Promise.all([
                    API.get('/admitcard/available-datesheets'),
                    API.get('/school/logo').catch(() => ({ data: {} })),
                    API.get('/school/subscription-status').catch(() => ({ data: {} }))
                ]);

                setDatesheets(Array.isArray(dsRes.data) ? dsRes.data : []);

                const sData = statusRes.data?.school || statusRes.data || {};
                let sName = sData.schoolName || 'EduFlowAI Public School';
                if (!sData.schoolName) {
                    try {
                        const u = JSON.parse(localStorage.getItem('user') || '{}');
                        sName = u.schoolId?.name || u.schoolName || sName;
                    } catch (_) { /* ignore */ }
                }

                setSchoolProfile({
                    name: sName,
                    logo: logoRes.data?.logo || sData.logo || null
                });
            } catch (err) {
                triggerToast('Failed to load datesheets.', 'error');
            } finally {
                setLoading(false);
            }
        };
        fetchInitialData();
    }, []);

    const selectedDs = useMemo(
        () => datesheets.find((ds) => ds._id === formData.datesheetId) || null,
        [datesheets, formData.datesheetId]
    );

    const handleOpenRosterAndPreview = async (e) => {
        e.preventDefault();
        if (!formData.datesheetId) return triggerToast('Please select a Datesheet! ⚠️', 'error');
        if (!formData.batch.trim() || !formData.examType.trim()) {
            return triggerToast('Please fill Academic Batch and Exam Type! ⚠️', 'error');
        }

        setLoadingRoster(true);
        try {
            const { data } = await API.get(`/admitcard/eligible-students/${formData.datesheetId}`);
            setRosterStudents(Array.isArray(data.students) ? data.students : []);
            setExemptIds([]);
            setManualHolds({});
            setRosterSearch('');
            setRosterClassFilter('ALL');
            setRosterStatusFilter('ALL');
            setStep('roster');
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to load student roster.', 'error');
        } finally {
            setLoadingRoster(false);
        }
    };

    // Determine effective Hold status for each student
    const evaluatedRoster = useMemo(() => {
        return rosterStudents.map((stu) => {
            const id = String(stu._id);
            const isExempt = exemptIds.includes(id);
            const manualReason = manualHolds[id];

            let isHeld = false;
            let holdReason = '';
            let holdSource = ''; // 'manual' | 'fee'

            if (manualReason !== undefined) {
                isHeld = true;
                holdReason = manualReason || 'On Hold — Contact Admin Office';
                holdSource = 'manual';
            } else if (formData.blockFeeDefaulters && stu.hasFeeDue && !isExempt) {
                isHeld = true;
                holdReason = `Pending Fee Dues (₹${stu.dueAmount.toLocaleString('en-IN')})`;
                holdSource = 'fee';
            }

            return { ...stu, isHeld, holdReason, holdSource, isExempt };
        });
    }, [rosterStudents, exemptIds, manualHolds, formData.blockFeeDefaulters]);

    const rosterStats = useMemo(() => {
        const total = evaluatedRoster.length;
        const held = evaluatedRoster.filter((s) => s.isHeld).length;
        const eligible = total - held;
        const feeDueTotal = evaluatedRoster.filter((s) => s.hasFeeDue).length;
        return { total, eligible, held, feeDueTotal };
    }, [evaluatedRoster]);

    const rosterClasses = useMemo(() => {
        return [...new Set(rosterStudents.map((s) => String(s.grade || '').trim()).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }, [rosterStudents]);

    const filteredRoster = useMemo(() => {
        const q = rosterSearch.trim().toLowerCase();
        return evaluatedRoster.filter((s) => {
            if (rosterClassFilter !== 'ALL' && s.grade !== rosterClassFilter) return false;
            if (rosterStatusFilter === 'ELIGIBLE' && s.isHeld) return false;
            if (rosterStatusFilter === 'HELD' && !s.isHeld) return false;
            if (rosterStatusFilter === 'FEE_DUE' && !s.hasFeeDue) return false;
            if (!q) return true;
            return (
                (s.name || '').toLowerCase().includes(q) ||
                (s.enrollmentNo || '').toLowerCase().includes(q) ||
                (s.admissionNo || '').toLowerCase().includes(q)
            );
        });
    }, [evaluatedRoster, rosterClassFilter, rosterStatusFilter, rosterSearch]);

    const handleToggleStudentHold = (stu) => {
        const id = String(stu._id);
        if (stu.isHeld) {
            // Unblock student: remove manual hold AND if they had fee due, mark exempt ("fees ignore")
            setManualHolds((prev) => {
                const copy = { ...prev };
                delete copy[id];
                return copy;
            });
            if (stu.hasFeeDue && !exemptIds.includes(id)) {
                setExemptIds((prev) => [...prev, id]);
            }
        } else {
            // Put student on hold
            setExemptIds((prev) => prev.filter((x) => x !== id));
            setManualHolds((prev) => ({
                ...prev,
                [id]: stu.hasFeeDue
                    ? `Pending Fee Dues (₹${stu.dueAmount.toLocaleString('en-IN')})`
                    : 'On Hold — Contact Examination Office'
            }));
        }
    };

    const handleReasonEdit = (studentId, newReason) => {
        setManualHolds((prev) => ({
            ...prev,
            [String(studentId)]: newReason
        }));
    };

    // Offline Bulk Print (Without Publishing to Students!)
    const handleOfflineBulkPrint = () => {
        const printable = filteredRoster.filter((s) => !s.isHeld);
        if (printable.length === 0) {
            return triggerToast('No eligible (unblocked) students to print! ⚠️', 'error');
        }

        generateAdmitCardsBulkPDF({
            students: printable,
            datesheet: selectedDs,
            schoolName: schoolProfile.name,
            schoolLogo: schoolProfile.logo,
            batch: formData.batch.trim(),
            examType: formData.examType.trim(),
            instructions: formData.instructions.split('\n').filter((l) => l.trim()),
            layout: printLayout
        });

        triggerToast(
            `Generated ${printable.length} Admit Card(s) in ${printLayout === 'compact4' ? '4-per-Page Strip' : 'Full'} PDF! 🖨️`,
            'success'
        );
    };

    // Publish Online to Students
    const handlePublish = async () => {
        setPublishing(true);
        try {
            const heldStudentsArray = Object.entries(manualHolds).map(([studentId, reason]) => ({
                studentId,
                reason: String(reason || '').trim() || 'On Hold — Contact Admin Office'
            }));

            await API.post('/admitcard/publish', {
                datesheetId: formData.datesheetId,
                batch: formData.batch.trim(),
                examType: formData.examType.trim(),
                instructions: formData.instructions.split('\n').filter((i) => i.trim() !== ''),
                blockFeeDefaulters: formData.blockFeeDefaulters,
                exemptStudents: exemptIds,
                heldStudents: heldStudentsArray
            });

            triggerToast('Admit Cards Published Live to Students! 🚀', 'success');
            setPublishModal(false);
            setStep('config');
            setFormData({
                datesheetId: '',
                datesheetTitle: '',
                batch: '2026 - 2027',
                examType: '',
                instructions: DEFAULT_INSTRUCTIONS,
                blockFeeDefaulters: false
            });
        } catch (err) {
            setPublishModal(false);
            triggerToast(err.response?.data?.message || 'Failed to publish.', 'error');
        } finally {
            setPublishing(false);
        }
    };

    if (loading) return <Loader />;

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
                <div className="max-w-6xl mx-auto relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => (step === 'roster' ? setStep('config') : navigate(-1))}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                <Sparkles size={11} /> Hall Ticket &amp; Gate Pass Engine
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                {step === 'roster' ? 'Fee Hold & Bulk Print Studio' : 'Admit Card Generator'}
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                {step === 'roster'
                                    ? 'Ignore/hold fee dues per student, print 4-per-page cut strips offline, or publish online'
                                    : 'Configure exam details, set fee dues rules, and generate printable or digital Hall Tickets'}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => navigate('/admin/manage-admit-cards')}
                        className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 self-start sm:self-auto transition-all"
                    >
                        <FolderKanban size={14} /> Manage Published
                    </button>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">
                <AnimatePresence mode="wait">

                    {/* ==================== STEP 1: CONFIGURATION FORM ==================== */}
                    {step === 'config' && (
                        <motion.div
                            key="config"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="bg-white dark:bg-[#131C31] p-6 md:p-8 rounded-[2rem] shadow-xl border border-slate-200/80 dark:border-slate-800 max-w-4xl mx-auto"
                        >
                            <div className="flex items-center gap-3 pb-4 mb-6 border-b border-slate-100 dark:border-slate-800">
                                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                    <ClipboardCheck size={20} />
                                </div>
                                <div>
                                    <h2 className="text-base font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                        Step 1: Exam &amp; Eligibility Configuration
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Only datesheets with mapped subject-date schedules appear below
                                    </p>
                                </div>
                            </div>

                            {datesheets.length === 0 ? (
                                <div className="text-center p-8 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl text-rose-500 font-bold text-sm">
                                    No eligible Datesheets found. Create an AI Datesheet or map subjects in Manual Datesheet first.
                                </div>
                            ) : (
                                <form onSubmit={handleOpenRosterAndPreview} className="space-y-5">
                                    {/* Datesheet Selector */}
                                    <div className="relative" ref={dropdownRef}>
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                                            Select Datesheet *
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                            className="w-full flex items-center justify-between px-4 py-3.5 bg-slate-50 dark:bg-[#0B1120] rounded-2xl border border-slate-200 dark:border-slate-700 font-bold text-sm text-slate-800 dark:text-white outline-none hover:border-[#42A5F5] transition-all"
                                        >
                                            <span className="truncate">
                                                {formData.datesheetTitle || 'Choose a Datesheet...'}
                                            </span>
                                            <ChevronDown size={18} className={`text-[#42A5F5] transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                                        </button>

                                        <AnimatePresence>
                                            {isDropdownOpen && (
                                                <motion.div
                                                    initial={{ opacity: 0, y: -6 }}
                                                    animate={{ opacity: 1, y: 4 }}
                                                    exit={{ opacity: 0, y: -6 }}
                                                    className="absolute z-50 w-full bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2 max-h-60 overflow-y-auto"
                                                >
                                                    {datesheets.map((ds) => (
                                                        <button
                                                            key={ds._id}
                                                            type="button"
                                                            onClick={() => {
                                                                setFormData({
                                                                    ...formData,
                                                                    datesheetId: ds._id,
                                                                    datesheetTitle: ds.title,
                                                                    examType: formData.examType || ds.title
                                                                });
                                                                setIsDropdownOpen(false);
                                                            }}
                                                            className={`w-full flex justify-between items-center px-4 py-3 rounded-xl font-bold text-xs uppercase transition-all mb-1 last:mb-0 ${
                                                                formData.datesheetId === ds._id
                                                                    ? 'bg-[#42A5F5] text-white'
                                                                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                                            }`}
                                                        >
                                                            <div className="text-left truncate pr-2">
                                                                <p>{ds.title}</p>
                                                                <p className={`text-[10px] mt-0.5 ${formData.datesheetId === ds._id ? 'text-blue-100' : 'text-slate-400'}`}>
                                                                    Classes: {(ds.classes || []).join(', ')}
                                                                </p>
                                                            </div>
                                                            {formData.datesheetId === ds._id && <Check size={16} />}
                                                        </button>
                                                    ))}
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="space-y-1.5">
                                            <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                                Academic Session / Batch *
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="e.g. 2026 - 2027"
                                                className={`${inputBase} uppercase`}
                                                value={formData.batch}
                                                onChange={(e) => setFormData({ ...formData, batch: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                                Exam Name / Title *
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="e.g. MID-TERM EXAMINATION"
                                                className={`${inputBase} uppercase`}
                                                value={formData.examType}
                                                onChange={(e) => setFormData({ ...formData, examType: e.target.value })}
                                                required
                                            />
                                        </div>
                                    </div>

                                    {/* Fee Defaulter Hold Toggle */}
                                    <button
                                        type="button"
                                        onClick={() => setFormData((p) => ({ ...p, blockFeeDefaulters: !p.blockFeeDefaulters }))}
                                        className={`w-full p-4 rounded-2xl border flex items-center justify-between gap-4 text-left transition-all ${
                                            formData.blockFeeDefaulters
                                                ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/30'
                                                : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3.5">
                                            <div className={`p-2.5 rounded-xl ${
                                                formData.blockFeeDefaulters
                                                    ? 'bg-amber-500 text-white'
                                                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                            }`}>
                                                <ShieldAlert size={18} />
                                            </div>
                                            <div>
                                                <p className="text-xs font-black uppercase text-slate-800 dark:text-white">
                                                    Auto-Hold Students with Pending Fee Dues
                                                </p>
                                                <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                                    Next step lets you ignore/exempt specific students or hold any student with custom reason
                                                </p>
                                            </div>
                                        </div>

                                        <div className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
                                            formData.blockFeeDefaulters ? 'bg-amber-500' : 'bg-slate-200 dark:bg-slate-700'
                                        }`}>
                                            <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                                                formData.blockFeeDefaulters ? 'translate-x-5' : 'translate-x-0'
                                            }`} />
                                        </div>
                                    </button>

                                    {/* Instructions */}
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 block">
                                            Instructions to Students (Pre-filled &amp; Editable)
                                        </label>
                                        <textarea
                                            rows={3}
                                            className={`${inputBase} resize-none leading-relaxed`}
                                            value={formData.instructions}
                                            onChange={(e) => setFormData({ ...formData, instructions: e.target.value })}
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={loadingRoster}
                                        className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white font-black uppercase tracking-widest text-xs shadow-xl shadow-blue-500/25 flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                                    >
                                        {loadingRoster ? (
                                            <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        ) : (
                                            <>
                                                <FileSearch size={17} /> Next: Manage Student Holds &amp; Print / Publish
                                            </>
                                        )}
                                    </button>
                                </form>
                            )}
                        </motion.div>
                    )}

                    {/* ==================== STEP 2: STUDENT FEE HOLD CONTROL + BULK PRINT / PUBLISH ==================== */}
                    {step === 'roster' && (
                        <motion.div
                            key="roster"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-6"
                        >
                            {/* 1. KPI Summary Strip */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Students</p>
                                    <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{rosterStats.total}</p>
                                </div>
                                <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Ready / Issued</p>
                                    <p className="text-2xl font-black text-emerald-500 mt-1">{rosterStats.eligible}</p>
                                </div>
                                <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">On Hold (Blocked)</p>
                                    <p className="text-2xl font-black text-rose-500 mt-1">{rosterStats.held}</p>
                                </div>
                                <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Fee Dues Found</p>
                                    <p className="text-2xl font-black text-amber-500 mt-1">{rosterStats.feeDueTotal}</p>
                                </div>
                            </div>

                            {/* 2. Offline Print vs Online Publish Action Bar */}
                            <div className="bg-white dark:bg-[#131C31] p-5 md:p-6 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                <div className="space-y-1.5">
                                    <p className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                        Print Format (For Offline Distribution Without Publishing)
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setPrintLayout('compact4')}
                                            className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase border flex items-center gap-1.5 transition-all ${
                                                printLayout === 'compact4'
                                                    ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                    : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                            }`}
                                        >
                                            <Scissors size={13} /> Compact Horizontal Strips (4 per A4 Page)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPrintLayout('standard2')}
                                            className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase border flex items-center gap-1.5 transition-all ${
                                                printLayout === 'standard2'
                                                    ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                    : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                            }`}
                                        >
                                            <FileText size={13} /> Standard Hall Tickets (Full)
                                        </button>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5">
                                    <button
                                        type="button"
                                        onClick={handleOfflineBulkPrint}
                                        className="px-5 py-3.5 rounded-2xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-2 active:scale-95 transition-all"
                                    >
                                        <Printer size={15} /> Print Offline PDF ({filteredRoster.filter((s) => !s.isHeld).length})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPublishModal(true)}
                                        className="px-5 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-105 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-500/20 flex items-center gap-2 active:scale-95 transition-all"
                                    >
                                        <Upload size={15} /> Publish to Students
                                    </button>
                                </div>
                            </div>

                            {/* 3. Filter & Quick Fee-Hold Controls */}
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                <div className="relative flex-1">
                                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search student by name, roll/enrollment, or admission no..."
                                        value={rosterSearch}
                                        onChange={(e) => setRosterSearch(e.target.value)}
                                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                    />
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <select
                                        value={rosterClassFilter}
                                        onChange={(e) => setRosterClassFilter(e.target.value)}
                                        className="bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-black outline-none"
                                    >
                                        <option value="ALL">All Classes</option>
                                        {rosterClasses.map((c) => (
                                            <option key={c} value={c}>Class {c}</option>
                                        ))}
                                    </select>

                                    <div className="bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl flex gap-1">
                                        {[
                                            { id: 'ALL', label: 'All' },
                                            { id: 'ELIGIBLE', label: 'Issued' },
                                            { id: 'HELD', label: 'On Hold' },
                                            { id: 'FEE_DUE', label: 'Fee Due' }
                                        ].map((tab) => (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setRosterStatusFilter(tab.id)}
                                                className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase ${
                                                    rosterStatusFilter === tab.id
                                                        ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                                        : 'text-slate-500'
                                                }`}
                                            >
                                                {tab.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* 4. Student Roster Table with 1-Click Ignore Fee / Hold Override */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">
                                                <th className="p-4">Student</th>
                                                <th className="p-4">Class</th>
                                                <th className="p-4">Fee Status</th>
                                                <th className="p-4">Admit Card Status / Hold Reason</th>
                                                <th className="p-4 text-right">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                                            {filteredRoster.length === 0 ? (
                                                <tr>
                                                    <td colSpan={5} className="p-10 text-center font-bold text-slate-400">
                                                        No students matched your filter.
                                                    </td>
                                                </tr>
                                            ) : (
                                                filteredRoster.map((stu) => (
                                                    <tr key={stu._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                                                        <td className="p-4">
                                                            <p className="font-black text-slate-800 dark:text-white uppercase">{stu.name}</p>
                                                            <p className="text-[11px] font-bold text-slate-400">
                                                                {stu.enrollmentNo || '—'} {stu.fatherName ? `• S/o ${stu.fatherName}` : ''}
                                                            </p>
                                                        </td>
                                                        <td className="p-4 font-black text-[#42A5F5]">{stu.grade}</td>
                                                        <td className="p-4">
                                                            {stu.hasFeeDue ? (
                                                                <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 font-black text-[10px] uppercase">
                                                                    Due: ₹{stu.dueAmount.toLocaleString('en-IN')}
                                                                </span>
                                                            ) : (
                                                                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black text-[10px] uppercase">
                                                                    Cleared
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="p-4">
                                                            {stu.isHeld ? (
                                                                <input
                                                                    type="text"
                                                                    value={manualHolds[String(stu._id)] ?? stu.holdReason}
                                                                    onChange={(e) => handleReasonEdit(stu._id, e.target.value)}
                                                                    className="w-full min-w-[210px] px-3 py-1.5 rounded-xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-300 font-bold text-xs outline-none"
                                                                />
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-black text-[11px] uppercase">
                                                                    <CheckCircle2 size={13} />
                                                                    {stu.isExempt ? 'Fee Ignored (Allowed)' : 'Issued'}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="p-4 text-right">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleToggleStudentHold(stu)}
                                                                className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                                                                    stu.isHeld
                                                                        ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                                                                        : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white'
                                                                }`}
                                                            >
                                                                {stu.isHeld
                                                                    ? (stu.hasFeeDue ? 'Ignore Fee & Allow' : 'Unblock')
                                                                    : 'Hold Card'}
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* ==================== PUBLISH CONFIRMATION MODAL (PORTAL OVER TOPBAR) ==================== */}
            {createPortal(
                <AnimatePresence>
                    {publishModal && (
                        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
                            <motion.div
                                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                onClick={() => !publishing && setPublishModal(false)}
                                className="fixed inset-0 bg-slate-950/70 backdrop-blur-md"
                            />
                            <motion.div
                                initial={{ scale: 0.92, y: 16, opacity: 0 }}
                                animate={{ scale: 1, y: 0, opacity: 1 }}
                                exit={{ scale: 0.92, y: 16, opacity: 0 }}
                                className="bg-white dark:bg-[#131C31] w-full max-w-sm rounded-[2rem] p-7 shadow-2xl relative z-10 text-center border border-slate-200 dark:border-slate-700"
                            >
                                <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-500/15 rounded-full flex items-center justify-center mx-auto mb-5">
                                    <Upload className="text-emerald-500" size={30} />
                                </div>
                                <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">Publish Online?</h2>
                                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
                                    <strong>{rosterStats.eligible}</strong> student(s) will immediately get their Admit Card, while{' '}
                                    <strong>{rosterStats.held}</strong> held student(s) will see the Hold notice.
                                </p>
                                <div className="flex gap-3">
                                    <button
                                        type="button"
                                        disabled={publishing}
                                        onClick={() => setPublishModal(false)}
                                        className="flex-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 py-3.5 rounded-xl font-black uppercase text-xs"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        disabled={publishing}
                                        onClick={handlePublish}
                                        className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white py-3.5 rounded-xl font-black uppercase text-xs shadow-lg flex items-center justify-center"
                                    >
                                        {publishing ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'Yes, Publish'}
                                    </button>
                                </div>
                            </motion.div>
                        </div>
                    )}
                </AnimatePresence>,
                document.body
            )}
            </div>
        </div>
    );
};

export default AdminAdmitCard;