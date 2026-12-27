import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, UserCheck, Zap, Eye, EyeOff, UploadCloud, Download,
    User, Mail, Lock, Phone, BookOpen, Fingerprint,
    Users, MapPin, CalendarDays, Check, ChevronLeft, ChevronRight,
    Sparkles, Wand2, FileSpreadsheet, AlertTriangle, RotateCcw,
    ShieldCheck, CheckCircle2, Briefcase, IndianRupee, ChevronDown, X
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { PERMISSION_CATALOG, DEFAULT_COORDINATOR_PERMISSIONS, EMPTY_PERMISSIONS } from '../utils/permissions';

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

const QUICK_SUBJECTS = [
    'Mathematics', 'Science', 'English', 'Hindi',
    'Social Studies', 'Computer', 'Physics', 'Chemistry', 'Biology'
];

const INITIAL_TEACHER = {
    name: '',
    email: '',
    registeredEmail: '',
    password: '',
    subjects: '',
    assignedClass: '',
    fatherName: '',
    motherName: '',
    dob: '',
    gender: 'Male',
    religion: '',
    phone: '',
    address: { pincode: '', district: '', state: '', fullAddress: '' }
};

const AddTeacher = () => {
    const navigate = useNavigate();
    const bulkInputRef = useRef(null);

    const [activeMode, setActiveMode] = useState('single'); // 'single' | 'bulk'
    const [loading, setLoading] = useState(false);
    const [showPass, setShowPass] = useState(false);
    const [confirmPass, setConfirmPass] = useState('');
    const [selectedRole, setSelectedRole] = useState('teacher'); // 'teacher' | 'coordinator' | 'finance'
    const isFinance = selectedRole === 'finance';
    const isCoordinator = selectedRole === 'coordinator';
    const [designation, setDesignation] = useState('Academic Coordinator');
    const [permissions, setPermissions] = useState(EMPTY_PERMISSIONS);
    const [allSchoolClasses, setAllSchoolClasses] = useState([]);
    const [allowedClasses, setAllowedClasses] = useState([]); // empty = All Classes
    const [isClassDropdownOpen, setIsClassDropdownOpen] = useState(false);
    const [msg, setMsg] = useState('');

    // Bulk CSV States
    const [isDragging, setIsDragging] = useState(false);
    const [bulkErrors, setBulkErrors] = useState([]);
    const [bulkSuccessCount, setBulkSuccessCount] = useState(0);

    // Custom Calendar States
    const [isCalOpen, setIsCalOpen] = useState(false);
    const [calView, setCalView] = useState('days'); // 'days' | 'years'
    const [calDate, setCalDate] = useState(new Date(1992, 0, 1));

    const [teacherData, setTeacherData] = useState(INITIAL_TEACHER);
    const [financeExists, setFinanceExists] = useState(false);
    const [availableClasses, setAvailableClasses] = useState([]);

    useEffect(() => {
        const checkFinance = async () => {
            try {
                const { data } = await API.get('/users/check-finance-exists');
                setFinanceExists(Boolean(data?.exists));
            } catch (err) {
                console.error('Finance check failed');
            }
        };
        checkFinance();
    }, []);

    useEffect(() => {
        const fetchAvailable = async () => {
            try {
                const { data } = await API.get('/users/available-classes');
                setAvailableClasses(Array.isArray(data) ? data : []);
            } catch (err) {
                console.error('Classes fetch failed');
            }
        };
        if (!isFinance) fetchAvailable();
    }, [isFinance]);

    useEffect(() => {
        const fetchAllGrades = async () => {
            try {
                const { data } = await API.get('/users/grades/all');
                setAllSchoolClasses(Array.isArray(data) ? data : []);
            } catch {
                console.error('All classes fetch failed');
            }
        };
        fetchAllGrades();
    }, []);

    const handleRoleSwitch = (nextRole) => {
        setSelectedRole(nextRole);
        if (nextRole === 'coordinator') {
            setPermissions(DEFAULT_COORDINATOR_PERMISSIONS);
        } else {
            setPermissions(EMPTY_PERMISSIONS);
        }
    };

    const toggleAllowedClass = (cls) => {
        setAllowedClasses((prev) =>
            prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
        );
    };

    // --- Parsed Subject Tags ---
    const parsedSubjects = useMemo(() => {
        return (teacherData.subjects || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean);
    }, [teacherData.subjects]);

    const handleToggleQuickSubject = (subject) => {
        const lowerSet = parsedSubjects.map(s => s.toLowerCase());
        let nextList;
        if (lowerSet.includes(subject.toLowerCase())) {
            nextList = parsedSubjects.filter(s => s.toLowerCase() !== subject.toLowerCase());
        } else {
            nextList = [...parsedSubjects, subject];
        }
        setTeacherData(prev => ({ ...prev, subjects: nextList.join(', ') }));
    };

    // --- Live Completion Progress ---
    const completionPct = useMemo(() => {
        const checks = [
            teacherData.email.trim(),
            GMAIL_REGEX.test(teacherData.registeredEmail.trim()),
            teacherData.password.length >= 6,
            confirmPass && confirmPass === teacherData.password,
            teacherData.name.trim(),
            teacherData.phone.length === 10,
            teacherData.fatherName.trim(),
            teacherData.motherName.trim(),
            teacherData.religion.trim(),
            teacherData.dob,
            teacherData.address.fullAddress.trim(),
            teacherData.address.pincode.length === 6,
            teacherData.address.district.trim(),
            teacherData.address.state.trim()
        ];
        const done = checks.filter(Boolean).length;
        return Math.round((done / checks.length) * 100);
    }, [teacherData, confirmPass]);

    // --- Password Strength Indicator ---
    const passwordStrength = useMemo(() => {
        const p = teacherData.password || '';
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
    }, [teacherData.password]);

    // --- Calculated Age from DOB ---
    const calculatedAge = useMemo(() => {
        if (!teacherData.dob) return null;
        const dob = new Date(teacherData.dob);
        if (isNaN(dob.getTime())) return null;
        const today = new Date();
        let age = today.getFullYear() - dob.getFullYear();
        const m = today.getMonth() - dob.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
        return age >= 0 ? age : null;
    }, [teacherData.dob]);

    // --- Smart Helpers ---
    const handleSuggestLoginId = () => {
        const cleanName = (teacherData.name || '')
            .replace(/^(dr\.?|mr\.?|mrs\.?|ms\.?|prof\.?)\s+/i, '')
            .trim()
            .split(/\s+/)[0]
            ?.toLowerCase()
            .replace(/[^a-z0-9]/g, '');

        if (!cleanName) {
            return setMsg('Enter Faculty Full Name first to auto-suggest a Login ID! ⚠️');
        }
        const suggested = isFinance
            ? `finance.${cleanName}@eduflow.ai`
            : isCoordinator
                ? `coord.${cleanName}@eduflow.ai`
                : `${cleanName}.faculty@eduflow.ai`;
        setTeacherData(prev => ({ ...prev, email: suggested }));
    };

    const handleGeneratePassword = () => {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
        let pass = 'Fac@';
        for (let i = 0; i < 6; i++) {
            pass += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        setTeacherData(prev => ({ ...prev, password: pass }));
        setConfirmPass(pass);
        setShowPass(true);
    };

    const handleResetForm = () => {
        setTeacherData(INITIAL_TEACHER);
        setConfirmPass('');
        setShowPass(false);
        setSelectedRole('teacher');
        setPermissions(EMPTY_PERMISSIONS);
        setAllowedClasses([]);
        setDesignation('Academic Coordinator');
        setMsg('Form cleared.');
    };

    // --- PDF Generator ---
    const generateCredentialsPDF = (credentialsList) => {
        if (!credentialsList || credentialsList.length === 0) return;
        const doc = new jsPDF();
        doc.setFontSize(18);
        doc.setTextColor(66, 165, 245);
        doc.text('EduFlowAI - Faculty Identity & Access Matrix', 14, 20);
        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text('CONFIDENTIAL: Handover these credentials to the respective personnel.', 14, 28);

        const hasRegEmail = credentialsList.some(u => u.registeredEmail);
        const head = hasRegEmail
            ? [['S.No', 'Faculty Name', 'Role', 'Login ID', 'Registered Gmail', 'Password']]
            : [['S.No', 'Faculty Name', 'Role', 'Login ID', 'Password']];

        const body = credentialsList.map((user, index) =>
            hasRegEmail
                ? [index + 1, user.name, user.role, user.email, user.registeredEmail || '-', user.password]
                : [index + 1, user.name, user.role, user.email, user.password]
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

        doc.save(`Faculty_Credentials_Batch_${Date.now()}.pdf`);
    };

    // --- Download CSV Template ---
    const handleDownloadTemplate = () => {
        const csvContent =
            'name,role,designation,registeredEmail,subjects,assignedClass,fatherName,motherName,dob,gender,religion,phone,pincode,district,state,fullAddress\n' +
            'Ravi Kumar,teacher,,ravi.kumar@gmail.com,"Mathematics,Physics",10-A,Deshwal,Neeta,1990-05-15,Male,Hindu,9876543210,110001,Delhi,Delhi,Noida Sec 15\n' +
            'Sunita Sharma,coordinator,Senior Wing Coordinator,sunita.sharma@gmail.com,English,11-B,Rajesh,Kamla,1988-08-20,Female,Hindu,9876543211,110001,Delhi,Delhi,Noida Sec 18';
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'EduFlowAI_Faculty_Template.csv';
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
            const { data } = await API.post('/auth/bulk-register-teachers', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            const syncedCount = data.credentials?.length || 0;
            setBulkSuccessCount(syncedCount);

            if (data.credentials && data.credentials.length > 0) {
                generateCredentialsPDF(data.credentials);
            }

            if (data.errors && data.errors.length > 0) {
                setBulkErrors(data.errors);
                setMsg(`Imported ${syncedCount} staff member(s) with ${data.errors.length} skipped row(s). ⚠️`);
            } else {
                setMsg(data.message || `${syncedCount} faculty enrolled & credentials PDF downloaded! ✅`);
                setTimeout(() => navigate('/admin/manage-users'), 2500);
            }
        } catch (err) {
            console.error(err);
            setMsg(err.response?.data?.message || 'Faculty CSV import failed! Please verify file format.');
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

    // --- Manual Add Form ---
    const handleAddTeacher = async (e) => {
        e.preventDefault();

        const cleanLoginId = (teacherData.email || '').trim().toLowerCase();
        const cleanRegEmail = (teacherData.registeredEmail || '').trim().toLowerCase();

        if (!cleanLoginId) {
            return setMsg('Please enter a Login ID! ⚠️');
        }
        if (!GMAIL_REGEX.test(cleanRegEmail)) {
            return setMsg('Please enter a valid @gmail.com Registered Email ID! ⚠️');
        }
        if (teacherData.password.length < 6) {
            return setMsg('Password must be at least 6 characters long! ⚠️');
        }
        if (teacherData.password !== confirmPass) {
            return setMsg('Passwords do not match! ⚠️');
        }
        if (teacherData.phone.length !== 10) {
            return setMsg('Mobile number must be exactly 10 digits! ⚠️');
        }
        if (!teacherData.dob) {
            return setMsg('Please select Date of Birth! ⚠️');
        }
        if (teacherData.address.pincode.length !== 6) {
            return setMsg('Pincode must be exactly 6 digits! ⚠️');
        }

        setLoading(true);
        try {
            if (isCoordinator) {
                const { data } = await API.post('/users/add-coordinator', {
                    name: teacherData.name.trim(),
                    email: cleanLoginId,
                    registeredEmail: cleanRegEmail,
                    password: teacherData.password,
                    phone: teacherData.phone,
                    dob: teacherData.dob,
                    gender: teacherData.gender,
                    fatherName: teacherData.fatherName.trim(),
                    motherName: teacherData.motherName.trim(),
                    religion: teacherData.religion.trim(),
                    designation: designation.trim() || 'Academic Coordinator',
                    subjects: parsedSubjects,
                    assignedClass: teacherData.assignedClass?.trim().toUpperCase() || null,
                    allowedClasses,
                    permissions,
                    fullAddress: teacherData.address.fullAddress.trim(),
                    district: teacherData.address.district.trim(),
                    state: teacherData.address.state.trim(),
                    pincode: teacherData.address.pincode.trim()
                });
                setMsg(data.message || 'Coordinator Authorized Successfully! ✅');
                setTimeout(() => navigate('/admin/manage-users'), 1800);
                return;
            }

            const currentUser = JSON.parse(localStorage.getItem('user'));
            const processedData = {
                ...teacherData,
                name: teacherData.name.trim(),
                fatherName: teacherData.fatherName.trim(),
                motherName: teacherData.motherName.trim(),
                religion: teacherData.religion.trim(),
                email: cleanLoginId,
                registeredEmail: cleanRegEmail,
                role: isFinance ? 'finance' : 'teacher',
                schoolId: currentUser?.schoolId,
                assignedClass: isFinance ? null : (teacherData.assignedClass?.trim().toUpperCase() || null),
                subjects: isFinance ? [] : parsedSubjects
            };

            const { data } = await API.post('/auth/register', processedData);

            // Agar teacher ko koi extra power di hai toh turant sync karo
            const hasAnyDelegated = !isFinance && Object.values(permissions).some(Boolean);
            if (hasAnyDelegated && data?._id) {
                await API.put(`/users/permissions/${data._id}`, {
                    permissions,
                    allowedClasses
                });
            }

            setMsg(`${isFinance ? 'Finance Officer' : 'Faculty Member'} Active: EMP ID ${data.generatedId} ✅`);
            setTimeout(() => navigate('/admin/manage-users'), 1800);
        } catch (err) {
            console.error('Faculty Enrollment Error:', err);
            setMsg(err.response?.data?.message || 'Error adding faculty member.');
        } finally {
            setLoading(false);
        }
    };

    // --- Custom Calendar Logic (Dynamic 18 to 70 yrs range) ---
    const daysInMonth = new Date(calDate.getFullYear(), calDate.getMonth() + 1, 0).getDate();
    const firstDayOfMonth = new Date(calDate.getFullYear(), calDate.getMonth(), 1).getDay();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const blankDays = Array(firstDayOfMonth).fill(null);
    const monthDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
    const currentYear = new Date().getFullYear();
    const maxBirthYear = currentYear - 18;
    const yearsArray = Array.from({ length: maxBirthYear - 1950 + 1 }, (_, i) => 1950 + i).reverse();

    const handleDayClick = (day) => {
        const formattedMonth = String(calDate.getMonth() + 1).padStart(2, '0');
        const formattedDay = String(day).padStart(2, '0');
        setTeacherData(prev => ({
            ...prev,
            dob: `${calDate.getFullYear()}-${formattedMonth}-${formattedDay}`
        }));
        setIsCalOpen(false);
    };

    const isInvalidGmail =
        Boolean(teacherData.registeredEmail) && !GMAIL_REGEX.test(teacherData.registeredEmail);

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
                                    <Sparkles size={11} /> Faculty &amp; Staff Onboarding
                                </div>
                                <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                    Enroll Faculty &amp; Finance
                                </h1>
                                <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                    Register teaching staff, assign classes &amp; subjects, or batch-import via CSV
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
                                <UserCheck size={14} /> Single Entry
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
                                            Add an entire department in one upload. Employee IDs, Login IDs &amp; secure passwords are generated automatically — and a printable PDF sheet downloads right after sync.
                                        </p>

                                        <div className="pt-1">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                                                Required Columns
                                            </p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {['name', 'role (teacher/coordinator/finance)', 'designation', 'registeredEmail (@gmail)', 'subjects', 'assignedClass', 'fatherName', 'motherName', 'dob', 'gender', 'phone', 'address'].map(col => (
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
                                            <h3 className="text-lg font-black text-slate-800 dark:text-white">Upload Filled Faculty CSV</h3>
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
                                                <p className="text-sm font-black text-slate-700 dark:text-white">Syncing faculty &amp; generating PDF...</p>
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
                                                <CheckCircle2 size={16} /> Successfully enrolled {bulkSuccessCount} staff member(s) &amp; exported PDF!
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

                            {/* Bulk Row Errors Panel */}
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
                            onSubmit={handleAddTeacher}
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
                                            <span className="text-slate-500 dark:text-slate-400">Onboarding Readiness</span>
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

                            {/* SECTION 1: ROLE & PROFESSIONAL IDENTITY */}
                            <div className={`bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6 relative ${isClassDropdownOpen ? 'z-50' : 'z-20'}`}>
                                <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                    <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                        <Briefcase size={18} />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                            1. Role &amp; Professional Identity
                                        </h3>
                                        <p className="text-[11px] font-semibold text-slate-400">Select access role, subjects &amp; optional class charge</p>
                                    </div>
                                </div>

                                {/* 3-Card Role Selector (Teacher / Coordinator / Finance) */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                                    <button
                                        type="button"
                                        onClick={() => handleRoleSwitch('teacher')}
                                        className={`p-4 rounded-2xl border text-left flex items-center gap-3 transition-all ${
                                            selectedRole === 'teacher'
                                                ? 'bg-blue-50/80 dark:bg-blue-500/15 border-[#42A5F5] shadow-sm'
                                                : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 hover:border-slate-300'
                                        }`}
                                    >
                                        <div className={`p-2.5 rounded-xl ${selectedRole === 'teacher' ? 'bg-[#42A5F5] text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>
                                            <BookOpen size={18} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-black text-slate-800 dark:text-white">Teacher</p>
                                            <p className="text-[11px] font-semibold text-slate-400">Class, Marks &amp; Diary</p>
                                        </div>
                                        {selectedRole === 'teacher' && <CheckCircle2 size={17} className="text-[#42A5F5] shrink-0" />}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => handleRoleSwitch('coordinator')}
                                        className={`p-4 rounded-2xl border text-left flex items-center gap-3 transition-all ${
                                            isCoordinator
                                                ? 'bg-indigo-50/80 dark:bg-indigo-500/15 border-indigo-500 shadow-sm'
                                                : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 hover:border-slate-300'
                                        }`}
                                    >
                                        <div className={`p-2.5 rounded-xl ${isCoordinator ? 'bg-indigo-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>
                                            <ShieldCheck size={18} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-black text-slate-800 dark:text-white">Coordinator</p>
                                            <p className="text-[11px] font-semibold text-slate-400">Staff Att., Proxy &amp; Ops</p>
                                        </div>
                                        {isCoordinator && <CheckCircle2 size={17} className="text-indigo-500 shrink-0" />}
                                    </button>

                                    <button
                                        type="button"
                                        disabled={financeExists}
                                        onClick={() => !financeExists && handleRoleSwitch('finance')}
                                        className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-all ${
                                            financeExists
                                                ? 'bg-amber-50/50 dark:bg-amber-500/5 border-amber-200/80 dark:border-amber-500/20 opacity-75 cursor-not-allowed'
                                                : isFinance
                                                    ? 'bg-emerald-50/80 dark:bg-emerald-500/15 border-emerald-500 shadow-sm'
                                                    : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 hover:border-slate-300'
                                        }`}
                                    >
                                        <div className={`p-2.5 rounded-xl ${
                                            financeExists
                                                ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-600'
                                                : isFinance
                                                    ? 'bg-emerald-500 text-white'
                                                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                        }`}>
                                            <IndianRupee size={18} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <p className="text-sm font-black text-slate-800 dark:text-white">Finance Officer</p>
                                                {financeExists && (
                                                    <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 text-[9px] font-black uppercase">
                                                        Deployed
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] font-semibold text-slate-400">
                                                {financeExists ? 'Finance account already active for school' : 'Fee Setup, Ledgers, Receipts & Reports'}
                                            </p>
                                        </div>
                                        {isFinance && !financeExists && <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />}
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                            Full Name *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="e.g. MR. Ravi Kumar"
                                            className={`${inputBase} uppercase`}
                                            value={teacherData.name}
                                            onChange={(e) => setTeacherData({ ...teacherData, name: e.target.value })}
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 flex items-center gap-1.5">
                                            <Phone size={12} /> Mobile Number (10 Digits) *
                                        </label>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            placeholder="10-digit mobile number"
                                            maxLength={10}
                                            className={inputBase}
                                            value={teacherData.phone}
                                            onChange={(e) => setTeacherData({ ...teacherData, phone: e.target.value.replace(/\D/g, '') })}
                                            required
                                        />
                                    </div>
                                </div>

                                {/* Teaching Fields (For Both Teacher & Coordinator): Subjects & Class Teacher */}
                                {!isFinance && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                                        <div className="space-y-2">
                                            <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 flex items-center gap-1.5">
                                                <BookOpen size={12} /> Assigned Subjects (Comma Separated)
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="e.g. Mathematics, Physics"
                                                className={`${inputBase} uppercase`}
                                                value={teacherData.subjects}
                                                onChange={(e) => setTeacherData({ ...teacherData, subjects: e.target.value })}
                                            />
                                            {/* Quick-Tap Subject Chips */}
                                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                                                {QUICK_SUBJECTS.map(sub => {
                                                    const selected = parsedSubjects.some(s => s.toLowerCase() === sub.toLowerCase());
                                                    return (
                                                        <button
                                                            key={sub}
                                                            type="button"
                                                            onClick={() => handleToggleQuickSubject(sub)}
                                                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all ${
                                                                selected
                                                                    ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                                    : 'bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                                            }`}
                                                        >
                                                            {selected ? '✓ ' : '+ '}{sub}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Vacant Class Teacher Dropdown */}
                                        <div className="space-y-2 relative">
                                            <div className="flex items-center justify-between px-1">
                                                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                                    Assign Class Teacher (Optional)
                                                </label>
                                                <span className="text-[10px] font-black text-[#42A5F5]">
                                                    {availableClasses.length} Vacant
                                                </span>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => { setIsCalOpen(false); setIsClassDropdownOpen(!isClassDropdownOpen); }}
                                                className={`w-full px-4 py-3.5 bg-slate-50 dark:bg-[#0B1120] rounded-2xl border flex items-center justify-between transition-all ${
                                                    isClassDropdownOpen
                                                        ? 'border-[#42A5F5] ring-4 ring-blue-500/10 bg-white dark:bg-[#0F172A]'
                                                        : 'border-slate-200 dark:border-slate-700/80'
                                                }`}
                                            >
                                                <span className={`text-sm font-black uppercase ${teacherData.assignedClass ? 'text-[#42A5F5]' : 'text-slate-400'}`}>
                                                    {teacherData.assignedClass ? `Class ${teacherData.assignedClass}` : 'Subject Teacher Only (None)'}
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    {teacherData.assignedClass && (
                                                        <span
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setTeacherData(prev => ({ ...prev, assignedClass: '' }));
                                                            }}
                                                            className="p-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-500 hover:text-rose-500"
                                                        >
                                                            <X size={12} />
                                                        </span>
                                                    )}
                                                    <ChevronDown size={18} className={`text-slate-400 transition-transform ${isClassDropdownOpen ? 'rotate-180' : ''}`} />
                                                </div>
                                            </button>

                                            <AnimatePresence>
                                                {isClassDropdownOpen && (
                                                    <>
                                                        <div className="fixed inset-0 z-[110]" onClick={() => setIsClassDropdownOpen(false)} />
                                                        <motion.div
                                                            initial={{ opacity: 0, y: -8, scale: 0.98 }}
                                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                                            exit={{ opacity: 0, y: -8, scale: 0.98 }}
                                                            className="absolute left-0 right-0 top-[76px] z-[120] bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden max-h-60 overflow-y-auto"
                                                        >
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setTeacherData(prev => ({ ...prev, assignedClass: '' }));
                                                                    setIsClassDropdownOpen(false);
                                                                }}
                                                                className="w-full text-left px-4 py-3 text-xs font-black uppercase text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-700/70"
                                                            >
                                                                None (Subject Teacher Only)
                                                            </button>
                                                            {availableClasses.length > 0 ? (
                                                                availableClasses.map((cls) => (
                                                                    <button
                                                                        type="button"
                                                                        key={cls}
                                                                        onClick={() => {
                                                                            setTeacherData(prev => ({ ...prev, assignedClass: cls }));
                                                                            setIsClassDropdownOpen(false);
                                                                        }}
                                                                        className={`w-full text-left px-4 py-3 text-xs font-black uppercase flex items-center justify-between border-b border-slate-100 dark:border-slate-700/60 last:border-none transition-colors ${
                                                                            teacherData.assignedClass === cls
                                                                                ? 'bg-blue-50 dark:bg-blue-500/20 text-[#42A5F5]'
                                                                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                                                        }`}
                                                                    >
                                                                        <span>Class {cls}</span>
                                                                        {teacherData.assignedClass === cls && <Check size={14} />}
                                                                    </button>
                                                                ))
                                                            ) : (
                                                                <div className="px-4 py-4 text-center text-xs font-bold text-slate-400">
                                                                    All classes already have a Class Teacher
                                                                </div>
                                                            )}
                                                        </motion.div>
                                                    </>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    </div>
                                )}

                                {/* Coordinator Designation + Delegated Powers (For Coordinator OR Teacher) */}
                                {!isFinance && (
                                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
                                        {isCoordinator && (
                                            <div className="space-y-1.5">
                                                <label className="text-[11px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider ml-1">
                                                    Coordinator Designation / Wing Title
                                                </label>
                                                <input
                                                    type="text"
                                                    placeholder="e.g. Primary Wing Coordinator / Vice Principal"
                                                    className={inputBase}
                                                    value={designation}
                                                    onChange={(e) => setDesignation(e.target.value)}
                                                />
                                            </div>
                                        )}

                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between px-1">
                                                <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                                                    <Zap size={13} className="text-[#42A5F5]" />
                                                    {isCoordinator ? 'Coordinator Operational Powers' : 'Optional Delegated Powers (Admin Can Toggle Later Too)'}
                                                </label>
                                                <span className="text-[10px] font-black text-[#42A5F5]">
                                                    {Object.values(permissions).filter(Boolean).length} Enabled
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                {PERMISSION_CATALOG.map((perm) => {
                                                    const active = Boolean(permissions[perm.key]);
                                                    return (
                                                        <button
                                                            key={perm.key}
                                                            type="button"
                                                            onClick={() => setPermissions((prev) => ({ ...prev, [perm.key]: !prev[perm.key] }))}
                                                            className={`p-3.5 rounded-2xl border text-left flex items-start justify-between gap-3 transition-all ${
                                                                active
                                                                    ? 'bg-blue-50/80 dark:bg-blue-500/15 border-[#42A5F5]'
                                                                    : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800 hover:border-slate-300'
                                                            }`}
                                                        >
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-black text-slate-800 dark:text-white">{perm.label}</p>
                                                                <p className="text-[10.5px] font-semibold text-slate-400 mt-0.5 leading-snug">{perm.desc}</p>
                                                            </div>
                                                            <span className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                                                active ? 'bg-[#42A5F5] text-white' : 'bg-slate-200 dark:bg-slate-700'
                                                            }`}>
                                                                {active && <Check size={12} />}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Wing Class Scope (when Proxy Attendance or Teaching Audit enabled) */}
                                        {(isCoordinator || permissions.proxyAttendance || permissions.viewTeachingLogs) && allSchoolClasses.length > 0 && (
                                            <div className="space-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                                                        Class / Wing Scope
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setAllowedClasses([])}
                                                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                                                            allowedClasses.length === 0
                                                                ? 'bg-[#42A5F5] text-white'
                                                                : 'bg-white dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700'
                                                        }`}
                                                    >
                                                        {allowedClasses.length === 0 ? '✓ All Classes' : 'Reset to All'}
                                                    </button>
                                                </div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {allSchoolClasses.map((cls) => {
                                                        const active = allowedClasses.includes(cls);
                                                        return (
                                                            <button
                                                                key={cls}
                                                                type="button"
                                                                onClick={() => toggleAllowedClass(cls)}
                                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border transition-all ${
                                                                    active
                                                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                                                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                                                }`}
                                                            >
                                                                Class {cls}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* SECTION 2: PORTAL CREDENTIALS & OTP RECOVERY */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-blue-200/70 dark:border-blue-500/20 shadow-sm space-y-5 relative z-10">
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
                                            <Fingerprint size={12} /> {isFinance ? 'Finance Login ID *' : 'Faculty Login ID *'}
                                        </label>
                                        <input
                                            type="email"
                                            name="faculty_portal_login_id"
                                            autoComplete="new-password"
                                            placeholder={isFinance ? 'e.g. finance@eduflow.ai' : 'e.g. ravi.faculty@eduflow.ai'}
                                            className={inputBase}
                                            value={teacherData.email}
                                            onChange={(e) => setTeacherData({ ...teacherData, email: e.target.value.replace(/\s/g, '').toLowerCase() })}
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
                                            name="faculty_recovery_gmail"
                                            autoComplete="new-password"
                                            placeholder="e.g. ravikumar@gmail.com"
                                            className={`${inputBase} ${
                                                isInvalidGmail ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15' : ''
                                            }`}
                                            value={teacherData.registeredEmail}
                                            onChange={(e) => setTeacherData({ ...teacherData, registeredEmail: e.target.value.replace(/\s/g, '').toLowerCase() })}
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
                                                name="faculty_account_password"
                                                autoComplete="new-password"
                                                placeholder="••••••••"
                                                className={`${inputBase} pr-12`}
                                                value={teacherData.password}
                                                onChange={(e) => setTeacherData({ ...teacherData, password: e.target.value })}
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
                                        {teacherData.password && (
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
                                                name="faculty_account_confirm_password"
                                                autoComplete="new-password"
                                                placeholder="••••••••"
                                                className={`${inputBase} pr-12 ${
                                                    confirmPass && teacherData.password !== confirmPass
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
                                        {confirmPass && teacherData.password !== confirmPass && (
                                            <p className="text-[11px] text-rose-500 font-black ml-1">Passwords do not match! ⚠️</p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* SECTION 3: PERSONAL & DEMOGRAPHICS */}
                            <div className={`bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5 relative ${isCalOpen ? 'z-50' : 'z-10'}`}>
                                <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                    <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500">
                                        <Users size={18} />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                            3. Personal &amp; Demographics
                                        </h3>
                                        <p className="text-[11px] font-semibold text-slate-400">Family names, gender &amp; date of birth</p>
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
                                            value={teacherData.fatherName}
                                            onChange={(e) => setTeacherData({ ...teacherData, fatherName: e.target.value })}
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
                                            value={teacherData.motherName}
                                            onChange={(e) => setTeacherData({ ...teacherData, motherName: e.target.value })}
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
                                                const active = teacherData.gender === opt;
                                                return (
                                                    <button
                                                        key={opt}
                                                        type="button"
                                                        onClick={() => setTeacherData({ ...teacherData, gender: opt })}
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
                                            value={teacherData.religion}
                                            onChange={(e) => setTeacherData({ ...teacherData, religion: e.target.value })}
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
                                        onClick={() => { setIsClassDropdownOpen(false); setIsCalOpen(!isCalOpen); }}
                                        className={`w-full px-4 py-3.5 bg-slate-50 dark:bg-[#0B1120] rounded-2xl border flex items-center justify-between transition-all ${
                                            isCalOpen
                                                ? 'border-[#42A5F5] ring-4 ring-blue-500/10 bg-white dark:bg-[#0F172A]'
                                                : 'border-slate-200 dark:border-slate-700/80'
                                        }`}
                                    >
                                        <span className={`text-sm font-black tracking-wide ${teacherData.dob ? 'text-[#42A5F5]' : 'text-slate-400'}`}>
                                            {teacherData.dob
                                                ? new Date(teacherData.dob).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
                                                : 'SELECT DATE OF BIRTH'}
                                        </span>
                                        <CalendarDays size={19} className={teacherData.dob ? 'text-[#42A5F5]' : 'text-slate-400'} />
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
                                                                    const isSelected = teacherData.dob === dateVal;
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
                                        <p className="text-[11px] font-semibold text-slate-400">Permanent staff contact location</p>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                                        Full Address *
                                    </label>
                                    <textarea
                                        placeholder="House No, Street, Colony, Landmark..."
                                        className={`${inputBase} uppercase h-24 resize-none`}
                                        value={teacherData.address.fullAddress}
                                        onChange={(e) => setTeacherData({
                                            ...teacherData,
                                            address: { ...teacherData.address, fullAddress: e.target.value }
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
                                            value={teacherData.address.pincode}
                                            onChange={(e) => setTeacherData({
                                                ...teacherData,
                                                address: { ...teacherData.address, pincode: e.target.value.replace(/\D/g, '') }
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
                                            value={teacherData.address.district}
                                            onChange={(e) => setTeacherData({
                                                ...teacherData,
                                                address: { ...teacherData.address, district: e.target.value }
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
                                            value={teacherData.address.state}
                                            onChange={(e) => setTeacherData({
                                                ...teacherData,
                                                address: { ...teacherData.address, state: e.target.value }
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
                                className={`w-full py-4 rounded-2xl hover:brightness-105 disabled:opacity-50 text-white font-black text-sm uppercase tracking-widest shadow-xl flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all ${
                                    isFinance
                                        ? 'bg-gradient-to-r from-emerald-500 to-teal-600 shadow-emerald-500/25'
                                        : 'bg-gradient-to-r from-[#42A5F5] to-blue-600 shadow-blue-500/25'
                                }`}
                            >
                                {loading ? (
                                    <>
                                        <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        <span>Authorizing Account...</span>
                                    </>
                                ) : (
                                    <>
                                        <Check size={18} />
                                        <span>{isFinance ? 'Authorize Finance Officer' : isCoordinator ? 'Authorize Coordinator Account' : 'Enroll Faculty & Sync Account'}</span>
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

export default AddTeacher;