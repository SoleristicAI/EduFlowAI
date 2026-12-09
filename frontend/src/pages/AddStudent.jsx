import React, { useState, useMemo, useRef } from 'react';
import {
    ArrowLeft, Zap, Eye, EyeOff, UploadCloud, Download,
    User, Mail, Lock, Phone, BookOpen, Fingerprint,
    Users, MapPin, CalendarDays, Check, ChevronLeft, ChevronRight,
    Sparkles, Wand2, FileSpreadsheet, AlertTriangle, RotateCcw,
    ShieldCheck, CheckCircle2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

const INITIAL_STUDENT = {
    name: '',
    email: '',
    registeredEmail: '',
    password: '',
    grade: '',
    fatherName: '',
    motherName: '',
    dob: '',
    gender: 'Male',
    religion: '',
    admissionNo: '',
    phone: '',
    address: { pincode: '', district: '', state: '', fullAddress: '' }
};

const AddStudent = () => {
    const navigate = useNavigate();
    const bulkInputRef = useRef(null);

    const [activeMode, setActiveMode] = useState('single'); // 'single' | 'bulk'
    const [loading, setLoading] = useState(false);
    const [showPass, setShowPass] = useState(false);
    const [confirmPass, setConfirmPass] = useState('');
    const [msg, setMsg] = useState('');

    // Bulk CSV States
    const [isDragging, setIsDragging] = useState(false);
    const [bulkErrors, setBulkErrors] = useState([]);
    const [bulkSuccessCount, setBulkSuccessCount] = useState(0);

    // Custom Calendar States
    const [isCalOpen, setIsCalOpen] = useState(false);
    const [calView, setCalView] = useState('days'); // 'days' | 'years'
    const [calDate, setCalDate] = useState(new Date(2012, 0, 1));

    const [studentData, setStudentData] = useState(INITIAL_STUDENT);

    // --- Live Form Completion Progress ---
    const completionPct = useMemo(() => {
        const checks = [
            studentData.email.trim(),
            GMAIL_REGEX.test(studentData.registeredEmail.trim()),
            studentData.password.length >= 6,
            confirmPass && confirmPass === studentData.password,
            studentData.name.trim(),
            studentData.phone.length === 10,
            studentData.grade.trim(),
            studentData.admissionNo.trim(),
            studentData.fatherName.trim(),
            studentData.motherName.trim(),
            studentData.religion.trim(),
            studentData.dob,
            studentData.address.fullAddress.trim(),
            studentData.address.pincode.length === 6,
            studentData.address.district.trim(),
            studentData.address.state.trim()
        ];
        const done = checks.filter(Boolean).length;
        return Math.round((done / checks.length) * 100);
    }, [studentData, confirmPass]);

    // --- Password Strength Indicator ---
    const passwordStrength = useMemo(() => {
        const p = studentData.password || '';
        if (!p) return { score: 0, label: '', color: 'bg-slate-200' };
        let score = 0;
        if (p.length >= 6) score++;
        if (p.length >= 8) score++;
        if (/[A-Z]/.test(p) && /[0-9]/.test(p)) score++;
        if (/[^A-Za-z0-9]/.test(p)) score++;

        if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-rose-500' };
        if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
        if (score === 3) return { score: 3, label: 'Good', color: 'bg-[#42A5F5]' };
        return { score: 4, label: 'Strong', color: 'bg-emerald-500' };
    }, [studentData.password]);

    // --- Calculated Age from DOB ---
    const calculatedAge = useMemo(() => {
        if (!studentData.dob) return null;
        const dob = new Date(studentData.dob);
        if (isNaN(dob.getTime())) return null;
        const today = new Date();
        let age = today.getFullYear() - dob.getFullYear();
        const m = today.getMonth() - dob.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
        return age >= 0 ? age : null;
    }, [studentData.dob]);

    // --- Smart Helpers ---
    const handleSuggestLoginId = () => {
        const firstWord = (studentData.name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const cleanGrade = (studentData.grade || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!firstWord) {
            return setMsg('Enter Student Full Name first to auto-suggest a Login ID! ⚠️');
        }
        const suffix = cleanGrade || Math.floor(100 + Math.random() * 900);
        setStudentData(prev => ({ ...prev, email: `${firstWord}.${suffix}@eduflow.ai` }));
    };

    const handleGeneratePassword = () => {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
        let pass = 'Edu@';
        for (let i = 0; i < 6; i++) {
            pass += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        setStudentData(prev => ({ ...prev, password: pass }));
        setConfirmPass(pass);
        setShowPass(true);
    };

    const handleResetForm = () => {
        setStudentData(INITIAL_STUDENT);
        setConfirmPass('');
        setShowPass(false);
        setMsg('Form cleared.');
    };

    // --- PDF Generator ---
    const generateCredentialsPDF = (credentialsList) => {
        if (!credentialsList || credentialsList.length === 0) return;
        const doc = new jsPDF();
        doc.setFontSize(18);
        doc.setTextColor(66, 165, 245);
        doc.text('EduFlowAI - Student Identity & Access Matrix', 14, 20);
        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text('CONFIDENTIAL: Handover these credentials to the respective students/parents.', 14, 28);

        const hasRegEmail = credentialsList.some(u => u.registeredEmail);
        const head = hasRegEmail
            ? [['S.No', 'Student Name', 'Class', 'Login ID', 'Registered Gmail', 'Password']]
            : [['S.No', 'Student Name', 'Class', 'Login ID', 'Password']];

        const body = credentialsList.map((user, index) =>
            hasRegEmail
                ? [index + 1, user.name, user.grade, user.email, user.registeredEmail || '-', user.password]
                : [index + 1, user.name, user.grade, user.email, user.password]
        );

        autoTable(doc, {
            startY: 35,
            head,
            body,
            headStyles: { fillColor: [66, 165, 245], textColor: [255, 255, 255], fontStyle: 'bold' },
            bodyStyles: { textColor: [50, 50, 50] },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            styles: { fontSize: 9, cellPadding: 4 }
        });

        doc.save(`Student_Credentials_Batch_${Date.now()}.pdf`);
    };

    // --- Download CSV Blueprint ---
    const handleDownloadTemplate = () => {
        const csvContent =
            'name,grade,registeredEmail,fatherName,motherName,dob,gender,religion,phone,admissionNo,pincode,district,state,fullAddress\n' +
            'Rahul Kumar,10-C,parent.rahul@gmail.com,Sunil Kumar,Anita Devi,2012-05-15,Male,Hindu,9876543210,ADM001,110001,Delhi,Delhi,Noida Sec 15';
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'EduFlowAI_Student_Template.csv';
        a.click();
        window.URL.revokeObjectURL(url);
    };

    // --- Bulk CSV Upload ---
    const processBulkFile = async (file) => {
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.csv')) {
            return setMsg('Please upload a valid .CSV file only! ⚠️');
        }

        const formData = new FormData();
        formData.append('file', file);

        setLoading(true);
        setBulkErrors([]);
        setBulkSuccessCount(0);
        try {
            const { data } = await API.post('/auth/bulk-register-students', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            const syncedCount = data.credentials?.length || 0;
            setBulkSuccessCount(syncedCount);

            if (data.credentials && data.credentials.length > 0) {
                generateCredentialsPDF(data.credentials);
            }

            if (data.errors && data.errors.length > 0) {
                setBulkErrors(data.errors);
                setMsg(`Imported ${syncedCount} students with ${data.errors.length} skipped row(s). ⚠️`);
            } else {
                setMsg(data.message || `${syncedCount} students enrolled & credentials PDF downloaded! ✅`);
                setTimeout(() => navigate('/admin/manage-users'), 2500);
            }
        } catch (err) {
            console.error(err);
            setMsg(err.response?.data?.message || 'Bulk CSV import failed! Please check your file format.');
        } finally {
            setLoading(false);
            if (bulkInputRef.current) bulkInputRef.current.value = '';
        }
    };

    const handleBulkDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        processBulkFile(file);
    };

    // --- Manual Student Enrollment ---
    const handleAddStudent = async (e) => {
        e.preventDefault();

        const cleanLoginId = (studentData.email || '').trim().toLowerCase();
        const cleanRegEmail = (studentData.registeredEmail || '').trim().toLowerCase();

        if (!cleanLoginId) {
            return setMsg('Please enter a Student Login ID! ⚠️');
        }
        if (!GMAIL_REGEX.test(cleanRegEmail)) {
            return setMsg('Please enter a valid @gmail.com Registered Email ID! ⚠️');
        }
        if (studentData.password.length < 6) {
            return setMsg('Password must be at least 6 characters long! ⚠️');
        }
        if (studentData.password !== confirmPass) {
            return setMsg('Passwords do not match! ⚠️');
        }
        if (studentData.phone.length !== 10) {
            return setMsg('Mobile number must be exactly 10 digits! ⚠️');
        }
        if (!studentData.dob) {
            return setMsg('Please select Date of Birth! ⚠️');
        }
        if (studentData.address.pincode.length !== 6) {
            return setMsg('Pincode must be exactly 6 digits! ⚠️');
        }

        setLoading(true);
        try {
            const currentUser = JSON.parse(localStorage.getItem('user'));
            const processedData = {
                ...studentData,
                name: studentData.name.trim(),
                grade: studentData.grade.trim().toUpperCase(),
                admissionNo: studentData.admissionNo.trim().toUpperCase(),
                fatherName: studentData.fatherName.trim(),
                motherName: studentData.motherName.trim(),
                religion: studentData.religion.trim(),
                email: cleanLoginId,
                registeredEmail: cleanRegEmail,
                role: 'student',
                schoolId: currentUser?.schoolId
            };

            const { data } = await API.post('/users/add-student', processedData);
            setMsg(data.message || `Student enrolled: ID ${data.student?.enrollmentNo} ✅`);
            setTimeout(() => navigate('/admin/manage-users'), 1800);
        } catch (err) {
            console.error('Enrollment Error:', err);
            setMsg(err.response?.data?.message || 'Error adding student. Please verify details.');
        } finally {
            setLoading(false);
        }
    };

    // --- Custom Calendar Logic ---
    const daysInMonth = new Date(calDate.getFullYear(), calDate.getMonth() + 1, 0).getDate();
    const firstDayOfMonth = new Date(calDate.getFullYear(), calDate.getMonth(), 1).getDay();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const blankDays = Array(firstDayOfMonth).fill(null);
    const monthDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
    const currentYear = new Date().getFullYear();
    const yearsArray = Array.from({ length: currentYear - 1995 + 1 }, (_, i) => 1995 + i).reverse();

    const handleDayClick = (day) => {
        const formattedMonth = String(calDate.getMonth() + 1).padStart(2, '0');
        const formattedDay = String(day).padStart(2, '0');
        setStudentData(prev => ({
            ...prev,
            dob: `${calDate.getFullYear()}-${formattedMonth}-${formattedDay}`
        }));
        setIsCalOpen(false);
    };

    const isInvalidGmail =
        Boolean(studentData.registeredEmail) && !GMAIL_REGEX.test(studentData.registeredEmail);

    const inputBase =
        'w-full px-4 py-3.5 bg-slate-50 dark:bg-[#0B1120] rounded-2xl border border-slate-200 dark:border-slate-700/80 outline-none text-sm font-bold text-slate-800 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-[#0F172A] focus:border-[#42A5F5] focus:ring-4 focus:ring-blue-500/10 transition-all';

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {/* ==================== EXECUTIVE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-20 -right-20 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <div className="max-w-5xl mx-auto relative z-10">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                        <div className="flex items-center gap-4">
                            <button
                                type="button"
                                onClick={() => navigate(-1)}
                                className="p-3 bg-white/20 hover:bg-white/30 border border-white/25 rounded-2xl text-white active:scale-95 transition-all shrink-0"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <div>
                                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                    <Sparkles size={11} /> Student Admissions Desk
                                </div>
                                <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                    Enroll New Student
                                </h1>
                                <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                    Register students individually or import an entire class via CSV
                                </p>
                            </div>
                        </div>

                        {/* Segmented Mode Switcher */}
                        <div className="bg-slate-900/20 backdrop-blur-md p-1.5 rounded-2xl border border-white/20 flex gap-1.5 self-start md:self-auto">
                            <button
                                type="button"
                                onClick={() => setActiveMode('single')}
                                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all ${
                                    activeMode === 'single'
                                        ? 'bg-white text-[#1E6FD9] shadow-md'
                                        : 'text-white/85 hover:bg-white/10'
                                }`}
                            >
                                <User size={14} /> Single Entry
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveMode('bulk')}
                                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all ${
                                    activeMode === 'bulk'
                                        ? 'bg-white text-[#1E6FD9] shadow-md'
                                        : 'text-white/85 hover:bg-white/10'
                                }`}
                            >
                                <Zap size={14} /> Bulk CSV Import
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-5xl mx-auto px-4 md:px-10 -mt-14 relative z-20">
                <AnimatePresence mode="wait">
                    {activeMode === 'bulk' ? (
                        /* ==================== BULK CSV IMPORT WORKSPACE ==================== */
                        <motion.div
                            key="bulk"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-6"
                        >
                            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                                {/* Left: Step 1 Template Guide */}
                                <div className="lg:col-span-2 bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-7 border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-col justify-between space-y-6">
                                    <div className="space-y-4">
                                        <div className="flex items-center gap-3">
                                            <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                                <FileSpreadsheet size={22} />
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-black uppercase tracking-widest text-[#42A5F5]">Step 1</p>
                                                <h3 className="text-lg font-black text-slate-800 dark:text-white">Download CSV Blueprint</h3>
                                            </div>
                                        </div>

                                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
                                            Fill student details in the official template. Login IDs, roll numbers &amp; secure passwords are generated automatically — and a printable PDF sheet downloads right after sync.
                                        </p>

                                        <div className="pt-1">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                                                Required Columns
                                            </p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {['name', 'grade', 'registeredEmail (@gmail)', 'fatherName', 'motherName', 'dob', 'gender', 'phone', 'admissionNo', 'address'].map(col => (
                                                    <span
                                                        key={col}
                                                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-black text-slate-600 dark:text-slate-300"
                                                    >
                                                        {col}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleDownloadTemplate}
                                        className="w-full py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-[#42A5F5] border border-slate-200 dark:border-slate-700 font-black uppercase text-xs tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all"
                                    >
                                        <Download size={16} /> Download Template (.CSV)
                                    </button>
                                </div>

                                {/* Right: Step 2 Drag & Drop Upload Zone */}
                                <div className="lg:col-span-3 bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-7 border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-col justify-between space-y-5">
                                    <div className="flex items-center gap-3">
                                        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500">
                                            <UploadCloud size={22} />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-500">Step 2</p>
                                            <h3 className="text-lg font-black text-slate-800 dark:text-white">Upload Filled CSV Sheet</h3>
                                        </div>
                                    </div>

                                    <input
                                        ref={bulkInputRef}
                                        type="file"
                                        hidden
                                        accept=".csv"
                                        onChange={(e) => processBulkFile(e.target.files?.[0])}
                                        disabled={loading}
                                    />

                                    <div
                                        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                                        onDragLeave={() => setIsDragging(false)}
                                        onDrop={handleBulkDrop}
                                        onClick={() => !loading && bulkInputRef.current?.click()}
                                        className={`flex-1 min-h-[210px] rounded-3xl border-2 border-dashed p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                                            isDragging
                                                ? 'border-[#42A5F5] bg-blue-50/70 dark:bg-blue-500/10 scale-[1.01]'
                                                : 'border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-[#0B1120] hover:border-[#42A5F5]'
                                        } ${loading ? 'opacity-60 pointer-events-none' : ''}`}
                                    >
                                        {loading ? (
                                            <div className="space-y-3">
                                                <div className="w-12 h-12 border-4 border-[#42A5F5]/30 border-t-[#42A5F5] rounded-full animate-spin mx-auto" />
                                                <p className="text-sm font-black text-slate-700 dark:text-white">Syncing students &amp; generating PDF...</p>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] flex items-center justify-center mb-4">
                                                    <UploadCloud size={30} />
                                                </div>
                                                <p className="text-base font-black text-slate-800 dark:text-white">
                                                    Click to browse or drag your CSV file here
                                                </p>
                                                <p className="text-xs font-semibold text-slate-400 mt-1">
                                                    Credentials PDF will auto-download once batch import completes
                                                </p>
                                            </>
                                        )}
                                    </div>

                                    {bulkSuccessCount > 0 && (
                                        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 flex items-center justify-between gap-3">
                                            <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                                                <CheckCircle2 size={16} /> Successfully enrolled {bulkSuccessCount} student(s) &amp; exported PDF!
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => navigate('/admin/manage-users')}
                                                className="text-xs font-black text-emerald-700 dark:text-emerald-300 underline shrink-0"
                                            >
                                                View Users
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Bulk Row Errors Box (Visible cleanly in UI instead of console-only) */}
                            {bulkErrors.length > 0 && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-rose-200 dark:border-rose-500/30 shadow-sm">
                                    <div className="flex items-center gap-2 text-rose-500 mb-3">
                                        <AlertTriangle size={18} />
                                        <h4 className="text-sm font-black uppercase tracking-wider">
                                            Skipped Rows ({bulkErrors.length})
                                        </h4>
                                    </div>
                                    <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                                        {bulkErrors.map((errItem, idx) => (
                                            <div key={idx} className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-500/10 text-xs font-bold text-rose-700 dark:text-rose-300">
                                                {typeof errItem === 'string'
                                                    ? errItem
                                                    : `Row ${errItem.row || idx + 1} (${errItem.name || 'Unknown'}): ${errItem.error || errItem.message || JSON.stringify(errItem)}`}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </motion.div>
                    ) : (
                        /* ==================== SINGLE MANUAL ENROLLMENT WORKSPACE ==================== */
                        <motion.form
                            key="single"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            onSubmit={handleAddStudent}
                            autoComplete="off"
                            className="space-y-6"
                        >
                            {/* Hidden anti-autofill traps */}
                            <input type="text" style={{ display: 'none' }} readOnly />
                            <input type="password" style={{ display: 'none' }} readOnly />

                            {/* Progress Bar Strip */}
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl p-4 md:px-6 border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center gap-3 flex-1">
                                    <ShieldCheck size={20} className={completionPct === 100 ? 'text-emerald-500' : 'text-[#42A5F5]'} />
                                    <div className="flex-1 max-w-md">
                                        <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider mb-1">
                                            <span className="text-slate-500 dark:text-slate-400">Enrollment Readiness</span>
                                            <span className={completionPct === 100 ? 'text-emerald-500' : 'text-[#42A5F5]'}>{completionPct}%</span>
                                        </div>
                                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full rounded-full transition-all duration-300 ${
                                                    completionPct === 100 ? 'bg-emerald-500' : 'bg-[#42A5F5]'
                                                }`}
                                                style={{ width: `${completionPct}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleResetForm}
                                    className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 self-end sm:self-auto transition-all"
                                >
                                    <RotateCcw size={13} /> Clear Form
                                </button>
                            </div>

                            {/* SECTION 1: STUDENT & ACADEMIC IDENTITY */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                                <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                    <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                        <User size={18} />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                            1. Student &amp; Academic Identity
                                        </h3>
                                        <p className="text-[11px] font-semibold text-slate-400">Core enrollment details &amp; class assignment</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Student Full Name *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="e.g. Rahul Sharma"
                                            className={`${inputBase} uppercase`}
                                            value={studentData.name}
                                            onChange={(e) => setStudentData({ ...studentData, name: e.target.value })}
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 flex items-center gap-1.5">
                                            <Phone size={12} /> Parent Mobile (10 Digits) *
                                        </label>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            placeholder="10-digit mobile number"
                                            maxLength={10}
                                            className={inputBase}
                                            value={studentData.phone}
                                            onChange={(e) => setStudentData({ ...studentData, phone: e.target.value.replace(/\D/g, '') })}
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 flex items-center gap-1.5">
                                            <BookOpen size={12} /> Target Class / Section *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="e.g. 10-A"
                                            className={`${inputBase} uppercase`}
                                            value={studentData.grade}
                                            onChange={(e) => setStudentData({ ...studentData, grade: e.target.value })}
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Admission Number *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="e.g. ADM-2026-001"
                                            className={`${inputBase} uppercase`}
                                            value={studentData.admissionNo}
                                            onChange={(e) => setStudentData({ ...studentData, admissionNo: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* SECTION 2: PORTAL CREDENTIALS & RECOVERY GMAIL */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-blue-200/70 dark:border-blue-500/20 shadow-sm space-y-5">
                                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                            <Lock size={18} />
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                                2. Portal Credentials &amp; OTP Recovery
                                            </h3>
                                            <p className="text-[11px] font-semibold text-slate-400">Sign-in ID, verified Gmail &amp; account password</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={handleSuggestLoginId}
                                            className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] hover:bg-blue-100 dark:hover:bg-blue-500/25 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                        >
                                            <Wand2 size={12} /> Suggest ID
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleGeneratePassword}
                                            className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                        >
                                            <Sparkles size={12} /> Auto Password
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 flex items-center gap-1.5">
                                            <Fingerprint size={12} /> Student Login ID *
                                        </label>
                                        <input
                                            type="email"
                                            name="student_portal_login_id"
                                            autoComplete="new-password"
                                            placeholder="e.g. rahul.10a@eduflow.ai"
                                            className={inputBase}
                                            value={studentData.email}
                                            onChange={(e) => setStudentData({ ...studentData, email: e.target.value.replace(/\s/g, '').toLowerCase() })}
                                            required
                                        />
                                        <p className="text-[11px] text-slate-400 font-semibold ml-1">Used to sign in on Web &amp; Mobile app.</p>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-[#42A5F5] uppercase tracking-wider ml-1 flex items-center gap-1.5">
                                            <Mail size={12} /> Registered Email ID (Gmail Only) *
                                        </label>
                                        <input
                                            type="email"
                                            name="student_recovery_gmail"
                                            autoComplete="new-password"
                                            placeholder="e.g. parentname@gmail.com"
                                            className={`${inputBase} ${
                                                isInvalidGmail ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15' : ''
                                            }`}
                                            value={studentData.registeredEmail}
                                            onChange={(e) => setStudentData({ ...studentData, registeredEmail: e.target.value.replace(/\s/g, '').toLowerCase() })}
                                            required
                                        />
                                        {isInvalidGmail ? (
                                            <p className="text-[11px] text-rose-500 font-black ml-1">Must be a valid @gmail.com address! ⚠️</p>
                                        ) : (
                                            <p className="text-[11px] text-slate-400 font-semibold ml-1">6-digit Forgot Password OTP is delivered here.</p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between px-1">
                                            <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                                Set Password (Min 6) *
                                            </label>
                                            {passwordStrength.label && (
                                                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                                    {passwordStrength.label}
                                                </span>
                                            )}
                                        </div>
                                        <div className="relative">
                                            <input
                                                type={showPass ? 'text' : 'password'}
                                                name="student_account_password"
                                                autoComplete="new-password"
                                                placeholder="••••••••"
                                                className={`${inputBase} pr-12`}
                                                value={studentData.password}
                                                onChange={(e) => setStudentData({ ...studentData, password: e.target.value })}
                                                required
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowPass(!showPass)}
                                                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#42A5F5]"
                                            >
                                                {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                                            </button>
                                        </div>
                                        {studentData.password && (
                                            <div className="flex gap-1.5 pt-1 px-1">
                                                {[1, 2, 3, 4].map(lvl => (
                                                    <div
                                                        key={lvl}
                                                        className={`h-1 flex-1 rounded-full transition-all ${
                                                            passwordStrength.score >= lvl ? passwordStrength.color : 'bg-slate-200 dark:bg-slate-800'
                                                        }`}
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Confirm Password *
                                        </label>
                                        <div className="relative">
                                            <input
                                                type={showPass ? 'text' : 'password'}
                                                name="student_account_confirm_password"
                                                autoComplete="new-password"
                                                placeholder="••••••••"
                                                className={`${inputBase} pr-12 ${
                                                    confirmPass && studentData.password !== confirmPass
                                                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                                                        : ''
                                                }`}
                                                value={confirmPass}
                                                onChange={(e) => setConfirmPass(e.target.value)}
                                                required
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowPass(!showPass)}
                                                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#42A5F5]"
                                            >
                                                {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                                            </button>
                                        </div>
                                        {confirmPass && studentData.password !== confirmPass && (
                                            <p className="text-[11px] text-rose-500 font-black ml-1">Passwords do not match! ⚠️</p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* SECTION 3: FAMILY & DEMOGRAPHICS */}
                            <div className={`bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5 relative ${isCalOpen ? 'z-50' : 'z-10'}`}>
                                <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                    <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500">
                                        <Users size={18} />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                            3. Family &amp; Demographics
                                        </h3>
                                        <p className="text-[11px] font-semibold text-slate-400">Parent details, gender &amp; date of birth</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Father's Name *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Full Name"
                                            className={`${inputBase} uppercase`}
                                            value={studentData.fatherName}
                                            onChange={(e) => setStudentData({ ...studentData, fatherName: e.target.value })}
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Mother's Name *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Full Name"
                                            className={`${inputBase} uppercase`}
                                            value={studentData.motherName}
                                            onChange={(e) => setStudentData({ ...studentData, motherName: e.target.value })}
                                            required
                                        />
                                    </div>

                                    {/* Instant 3-Pill Gender Selector */}
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Gender *
                                        </label>
                                        <div className="grid grid-cols-3 gap-2 p-1.5 bg-slate-50 dark:bg-[#0B1120] rounded-2xl border border-slate-200 dark:border-slate-700/80">
                                            {['Male', 'Female', 'Other'].map(opt => {
                                                const active = studentData.gender === opt;
                                                return (
                                                    <button
                                                        key={opt}
                                                        type="button"
                                                        onClick={() => setStudentData({ ...studentData, gender: opt })}
                                                        className={`py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                            active
                                                                ? 'bg-[#42A5F5] text-white shadow-sm'
                                                                : 'text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800'
                                                        }`}
                                                    >
                                                        {opt}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Religion *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="e.g. Hindu"
                                            className={`${inputBase} uppercase`}
                                            value={studentData.religion}
                                            onChange={(e) => setStudentData({ ...studentData, religion: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>

                                {/* Floating DOB Calendar */}
                                <div className="space-y-1.5 relative pt-1">
                                    <div className="flex items-center justify-between px-1">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                            <CalendarDays size={12} /> Date of Birth *
                                        </label>
                                        {calculatedAge !== null && (
                                            <span className="text-[11px] font-black text-[#42A5F5] bg-blue-50 dark:bg-blue-500/15 px-2.5 py-0.5 rounded-full">
                                                Age: {calculatedAge} yrs
                                            </span>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setIsCalOpen(!isCalOpen)}
                                        className={`w-full px-4 py-3.5 bg-slate-50 dark:bg-[#0B1120] rounded-2xl border flex items-center justify-between transition-all ${
                                            isCalOpen
                                                ? 'border-[#42A5F5] ring-4 ring-blue-500/10 bg-white dark:bg-[#0F172A]'
                                                : 'border-slate-200 dark:border-slate-700/80'
                                        }`}
                                    >
                                        <span className={`text-sm font-black tracking-wide ${studentData.dob ? 'text-[#42A5F5]' : 'text-slate-400'}`}>
                                            {studentData.dob
                                                ? new Date(studentData.dob).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
                                                : 'SELECT DATE OF BIRTH'}
                                        </span>
                                        <CalendarDays size={19} className={studentData.dob ? 'text-[#42A5F5]' : 'text-slate-400'} />
                                    </button>

                                    <AnimatePresence>
                                        {isCalOpen && (
                                            <>
                                                <div className="fixed inset-0 z-[110]" onClick={() => setIsCalOpen(false)} />
                                                <motion.div
                                                    initial={{ opacity: 0, y: -8, scale: 0.98 }}
                                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                                                    className="absolute left-0 w-full sm:w-[360px] top-[106%] z-[120] bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl p-5"
                                                >
                                                    <div className="flex justify-between items-center mb-4">
                                                        {calView === 'days' ? (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setCalDate(new Date(calDate.getFullYear(), calDate.getMonth() - 1, 1))}
                                                                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:text-[#42A5F5]"
                                                                >
                                                                    <ChevronLeft size={18} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setCalView('years')}
                                                                    className="text-sm font-black uppercase text-slate-800 dark:text-white hover:text-[#42A5F5] px-3 py-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                                                                >
                                                                    {monthNames[calDate.getMonth()]} {calDate.getFullYear()} ▾
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setCalDate(new Date(calDate.getFullYear(), calDate.getMonth() + 1, 1))}
                                                                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:text-[#42A5F5]"
                                                                >
                                                                    <ChevronRight size={18} />
                                                                </button>
                                                            </>
                                                        ) : (
                                                            <div className="w-full flex items-center justify-between">
                                                                <span className="text-xs font-black uppercase tracking-widest text-slate-400">Select Birth Year</span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setCalView('days')}
                                                                    className="text-xs font-black text-[#42A5F5]"
                                                                >
                                                                    Back
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {calView === 'days' ? (
                                                        <>
                                                            <div className="grid grid-cols-7 gap-1 mb-2">
                                                                {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
                                                                    <div key={d} className="text-center text-[10px] font-black text-slate-400 uppercase">{d}</div>
                                                                ))}
                                                            </div>
                                                            <div className="grid grid-cols-7 gap-1.5">
                                                                {blankDays.map((_, i) => <div key={`b-${i}`} />)}
                                                                {monthDays.map(day => {
                                                                    const dateVal = `${calDate.getFullYear()}-${String(calDate.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                                                                    const isSelected = studentData.dob === dateVal;
                                                                    return (
                                                                        <button
                                                                            type="button"
                                                                            key={day}
                                                                            onClick={() => handleDayClick(day)}
                                                                            className={`h-9 rounded-xl text-xs font-black transition-all ${
                                                                                isSelected
                                                                                    ? 'bg-[#42A5F5] text-white shadow-md'
                                                                                    : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-[#42A5F5]'
                                                                            }`}
                                                                        >
                                                                            {day}
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <div className="grid grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
                                                            {yearsArray.map(yr => (
                                                                <button
                                                                    type="button"
                                                                    key={yr}
                                                                    onClick={() => {
                                                                        setCalDate(new Date(yr, calDate.getMonth(), 1));
                                                                        setCalView('days');
                                                                    }}
                                                                    className={`py-2.5 rounded-xl text-xs font-black transition-all ${
                                                                        calDate.getFullYear() === yr
                                                                            ? 'bg-[#42A5F5] text-white'
                                                                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-[#42A5F5]'
                                                                    }`}
                                                                >
                                                                    {yr}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}
                                                </motion.div>
                                            </>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </div>

                            {/* SECTION 4: RESIDENTIAL ADDRESS */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5 relative z-0">
                                <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-500">
                                        <MapPin size={18} />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                            4. Residential Address
                                        </h3>
                                        <p className="text-[11px] font-semibold text-slate-400">Home location for records &amp; transport pickup</p>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                        Full Address *
                                    </label>
                                    <textarea
                                        placeholder="House No, Street, Colony, Landmark..."
                                        className={`${inputBase} uppercase h-24 resize-none`}
                                        value={studentData.address.fullAddress}
                                        onChange={(e) => setStudentData({
                                            ...studentData,
                                            address: { ...studentData.address, fullAddress: e.target.value }
                                        })}
                                        required
                                    />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Pincode (6 Digits) *
                                        </label>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            placeholder="6 Digits"
                                            maxLength={6}
                                            className={inputBase}
                                            value={studentData.address.pincode}
                                            onChange={(e) => setStudentData({
                                                ...studentData,
                                                address: { ...studentData.address, pincode: e.target.value.replace(/\D/g, '') }
                                            })}
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            District *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="District"
                                            className={`${inputBase} uppercase`}
                                            value={studentData.address.district}
                                            onChange={(e) => setStudentData({
                                                ...studentData,
                                                address: { ...studentData.address, district: e.target.value }
                                            })}
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            State *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="State"
                                            className={`${inputBase} uppercase`}
                                            value={studentData.address.state}
                                            onChange={(e) => setStudentData({
                                                ...studentData,
                                                address: { ...studentData.address, state: e.target.value }
                                            })}
                                            required
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* SUBMIT ACTION */}
                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full py-4.5 py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white font-black text-sm uppercase tracking-widest shadow-xl shadow-blue-500/25 flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                            >
                                {loading ? (
                                    <>
                                        <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        <span>Enrolling Student...</span>
                                    </>
                                ) : (
                                    <>
                                        <Check size={18} />
                                        <span>Enroll Student &amp; Sync Account</span>
                                    </>
                                )}
                            </button>
                        </motion.form>
                    )}
                </AnimatePresence>
            </div>

            {msg && <Toast message={msg} onClose={() => setMsg('')} />}
        </div>
    );
};

export default AddStudent;