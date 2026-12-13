import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
    User, Calendar, CreditCard, Layers, ChevronDown, ArrowLeft, CheckCircle2,
    Bus, BookOpen, AlertCircle, Search, Banknote, Smartphone, Landmark,
    FileText, Copy, Check, Calculator, Sparkles, Loader2, RefreshCw, ShieldCheck, Receipt
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import API from '../../api';
import Toast from '../../components/Toast';

const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

const PAYMENT_MODES = [
    { id: 'Cash', label: 'Cash', icon: Banknote, desc: 'Counter Cash' },
    { id: 'UPI', label: 'UPI / QR', icon: Smartphone, desc: 'Scan & Pay' },
    { id: 'Bank Transfer', label: 'Bank', icon: Landmark, desc: 'NEFT / IMPS' },
    { id: 'Cheque', label: 'Cheque', icon: FileText, desc: 'DD / Cheque' }
];

const AddPayment = () => {
    const navigate = useNavigate();
    const wrapperRef = useRef(null);
    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    const [msg, setMsg] = useState('');
    const [classes, setClasses] = useState([]);
    const [students, setStudents] = useState([]);
    const [studentSearch, setStudentSearch] = useState('');
    const [loadingStudents, setLoadingStudents] = useState(false);
    const [loadingHint, setLoadingHint] = useState(false);

    const [openClass, setOpenClass] = useState(false);
    const [openStudent, setOpenStudent] = useState(false);
    const [isMonthOpen, setIsMonthOpen] = useState(false);

    const [gateway, setGateway] = useState({
        schoolName: 'School Fee Counter',
        upiId: '',
        merchantName: '',
        bankDetails: null
    });
    const [copiedKey, setCopiedKey] = useState('');

    const [feeType, setFeeType] = useState('Academic');
    const [studentFeeHint, setStudentFeeHint] = useState(null);

    const [cashTendered, setCashTendered] = useState('');
    const [utrRef, setUtrRef] = useState('');
    const [chequeNo, setChequeNo] = useState('');
    const [chequeBank, setChequeBank] = useState('');

    const [formData, setFormData] = useState({
        grade: '',
        enrollmentNo: '',
        paymentMode: 'Cash',
        feeCategory: '',
        amountPaid: '',
        day: new Date().getDate(),
        month: new Date().toLocaleString('default', { month: 'long' }),
        year: new Date().getFullYear(),
        remarks: ''
    });

    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
                setOpenClass(false);
                setOpenStudent(false);
                setIsMonthOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const fetchGateway = async () => {
        try {
            const { data } = await API.get('/fees/gateway/config');
            setGateway({
                schoolName: data?.schoolName || 'School Fee Counter',
                upiId: data?.upi?.upiId || '',
                merchantName: data?.upi?.merchantName || data?.schoolName || 'School Fee Counter',
                bankDetails: data?.bankDetails?.accountNumber ? data.bankDetails : null
            });
        } catch {
            try {
                const { data } = await API.get('/fees/settings/penalty');
                if (data?.paymentSettings?.upiId) {
                    setGateway((prev) => ({
                        ...prev,
                        upiId: data.paymentSettings.upiId,
                        merchantName: data.paymentSettings.merchantName || prev.merchantName
                    }));
                }
            } catch (err) {
                console.error('Failed to fetch gateway config', err);
            }
        }
    };

    const fetchClasses = async () => {
        try {
            const { data } = await API.get('/fees/setup/classes');
            const getVal = (g) => {
                const str = String(g).toUpperCase().trim();
                if (str.includes('NUR')) return -3;
                if (str.includes('LKG')) return -2;
                if (str.includes('UKG')) return -1;
                if (str.includes('PREP')) return 0;
                const match = str.match(/\d+/);
                return match ? parseInt(match[0], 10) : 999;
            };
            const sorted = [...(data || [])].sort((a, b) => {
                const diff = getVal(a) - getVal(b);
                return diff === 0 ? String(a).localeCompare(String(b)) : diff;
            });
            setClasses(sorted);
        } catch (err) {
            console.error('Failed to load classes', err);
        }
    };

    useEffect(() => {
        fetchGateway();
        fetchClasses();
    }, []);

    const handleResetCounter = () => {
        setFormData({
            grade: '',
            enrollmentNo: '',
            paymentMode: 'Cash',
            feeCategory: '',
            amountPaid: '',
            day: new Date().getDate(),
            month: new Date().toLocaleString('default', { month: 'long' }),
            year: new Date().getFullYear(),
            remarks: ''
        });
        setStudents([]);
        setStudentSearch('');
        setStudentFeeHint(null);
        setCashTendered('');
        setUtrRef('');
        setChequeNo('');
        setChequeBank('');
        setFeeType('Academic');
        fetchGateway();
        fetchClasses();
    };

    const handleClassChange = async (grade) => {
        setFormData((prev) => ({
            ...prev,
            grade,
            enrollmentNo: '',
            feeCategory: '',
            amountPaid: '',
            remarks: ''
        }));
        setStudentSearch('');
        setStudentFeeHint(null);
        setCashTendered('');
        setLoadingStudents(true);
        try {
            const resStudents = await API.get(`/fees/setup/students/${encodeURIComponent(grade)}`);
            setStudents(resStudents.data || []);
        } catch (err) {
            console.error('Failed to load students', err);
            setStudents([]);
        } finally {
            setLoadingStudents(false);
        }
    };

    const selectedStudent = useMemo(
        () => students.find((s) => s.enrollmentNo === formData.enrollmentNo) || null,
        [students, formData.enrollmentNo]
    );

    const filteredStudents = useMemo(() => {
        const q = studentSearch.trim().toLowerCase();
        if (!q) return students;
        return students.filter(
            (s) =>
                String(s.name || '').toLowerCase().includes(q) ||
                String(s.enrollmentNo || '').toLowerCase().includes(q)
        );
    }, [students, studentSearch]);

    useEffect(() => {
        const fetchStudentDues = async (studentId) => {
            setLoadingHint(true);
            try {
                if (feeType === 'Transport') {
                    const { data } = await API.get(`/fees/audit-transport/${studentId}`);
                    const grandTotal = Number(data?.grandTotal) || 0;
                    setStudentFeeHint({
                        type: 'Transport',
                        grandTotal,
                        monthlyRate: Number(data?.monthlyRate) || 0,
                        baseMonthlyRate: Number(data?.baseMonthlyRate) || 0,
                        routeName: data?.routeName || 'Not Assigned',
                        stopName: data?.stopName || 'N/A',
                        concessionInfo: data?.concessionInfo || null
                    });
                    setFormData((prev) => ({
                        ...prev,
                        amountPaid: grandTotal > 0 ? String(grandTotal) : '',
                        feeCategory: 'Transport Monthly Fee'
                    }));
                } else {
                    const { data } = await API.get(`/fees/audit/${studentId}`);
                    const grandTotal = Number(data?.grandTotal) || 0;
                    setStudentFeeHint({
                        type: 'Academic',
                        monthlyOutstanding: Number(data?.monthlyOutstanding) || 0,
                        oneTimeOutstanding: Number(data?.oneTimeOutstanding) || 0,
                        extraChargesOutstanding: Number(data?.extraChargesOutstanding) || 0,
                        monthlyRate: Number(data?.totalFeesStructure) || 0,
                        grandTotal,
                        advanceBalance: Number(data?.advanceBalance) || 0,
                        concessionInfo: data?.concessionInfo || null
                    });
                    setFormData((prev) => ({
                        ...prev,
                        amountPaid: '',
                        feeCategory: 'Academic Fee Collection'
                    }));
                }
            } catch (err) {
                console.error('Failed to fetch student fee hint', err);
                setStudentFeeHint(null);
            } finally {
                setLoadingHint(false);
            }
        };

        if (selectedStudent?._id) {
            fetchStudentDues(selectedStudent._id);
        } else {
            setStudentFeeHint(null);
        }
    }, [feeType, selectedStudent]);

    const numericAmount = Math.max(0, Number(formData.amountPaid) || 0);
    const currentGrandDue = Number(studentFeeHint?.grandTotal) || 0;
    const remainingAfterPayment = Math.max(0, currentGrandDue - numericAmount);
    const surplusAfterPayment = Math.max(0, numericAmount - currentGrandDue);
    const cashChange = Math.max(0, (Number(cashTendered) || 0) - numericAmount);

    const quickChips = useMemo(() => {
        if (!studentFeeHint) return [];
        const chips = [];
        if (studentFeeHint.grandTotal > 0) {
            chips.push({
                label: 'Full Due',
                amount: studentFeeHint.grandTotal,
                category: feeType === 'Transport' ? 'Full Transport Dues' : 'Full Fee Settlement'
            });
        }
        if (studentFeeHint.type === 'Academic') {
            if (studentFeeHint.monthlyOutstanding > 0 && studentFeeHint.monthlyOutstanding !== studentFeeHint.grandTotal) {
                chips.push({ label: 'Monthly Due', amount: studentFeeHint.monthlyOutstanding, category: 'Monthly Tuition Fee' });
            }
            if (studentFeeHint.oneTimeOutstanding > 0 && studentFeeHint.oneTimeOutstanding !== studentFeeHint.grandTotal) {
                chips.push({ label: 'One-Time Due', amount: studentFeeHint.oneTimeOutstanding, category: 'Annual One-Time Charges' });
            }
            if (studentFeeHint.extraChargesOutstanding > 0 && studentFeeHint.extraChargesOutstanding !== studentFeeHint.grandTotal) {
                chips.push({ label: 'Extra / Fines', amount: studentFeeHint.extraChargesOutstanding, category: 'Extra Charges & Fines' });
            }
            if (studentFeeHint.monthlyRate > 0 && studentFeeHint.monthlyRate !== studentFeeHint.monthlyOutstanding && studentFeeHint.monthlyRate !== studentFeeHint.grandTotal) {
                chips.push({ label: '1 Month Fee', amount: studentFeeHint.monthlyRate, category: 'Monthly Tuition Fee' });
            }
        } else if (studentFeeHint.monthlyRate > 0 && studentFeeHint.monthlyRate !== studentFeeHint.grandTotal) {
            chips.push({ label: '1 Month Bus', amount: studentFeeHint.monthlyRate, category: 'Transport Monthly Fee' });
        }
        return chips;
    }, [studentFeeHint, feeType]);

    const copyText = (val, key) => {
        navigator.clipboard?.writeText(val);
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(''), 1800);
    };

    const upiQrValue = useMemo(() => {
        if (!gateway.upiId) return '';
        const note = `${feeType} Fee - ${selectedStudent?.name || formData.enrollmentNo || 'Student'}`.slice(0, 45);
        return `upi://pay?pa=${encodeURIComponent(gateway.upiId)}&pn=${encodeURIComponent(gateway.merchantName || gateway.schoolName)}&am=${numericAmount || 0}&cu=INR&tn=${encodeURIComponent(note)}`;
    }, [gateway, feeType, selectedStudent, formData.enrollmentNo, numericAmount]);

    const buildCompiledRemarks = () => {
        const parts = [];
        if (formData.paymentMode === 'UPI' && utrRef.trim()) {
            parts.push(`UTR: ${utrRef.trim().toUpperCase()}`);
        }
        if (formData.paymentMode === 'Bank Transfer' && utrRef.trim()) {
            parts.push(`BANK REF/UTR: ${utrRef.trim().toUpperCase()}`);
        }
        if (formData.paymentMode === 'Cheque') {
            if (chequeNo.trim()) parts.push(`CHEQUE #: ${chequeNo.trim()}`);
            if (chequeBank.trim()) parts.push(`BANK: ${chequeBank.trim()}`);
        }
        if (formData.remarks.trim()) {
            parts.push(formData.remarks.trim());
        }
        return parts.join(' | ');
    };

    const handlePaymentClick = (e) => {
        e.preventDefault();
        if (!formData.grade) return setMsg('Please select a class first.');
        if (!formData.enrollmentNo) return setMsg('Please select a student.');
        if (!numericAmount || numericAmount <= 0) return setMsg('Please enter a valid amount greater than ₹0.');
        if (formData.paymentMode === 'Cheque' && !chequeNo.trim()) {
            return setMsg('Please enter the Cheque / DD Number.');
        }
        setShowConfirmModal(true);
    };

    const confirmAndSubmitPayment = async () => {
        setIsSubmitting(true);
        try {
            const compiledRemarks = buildCompiledRemarks();
            const finalCategory =
                formData.feeCategory.trim() ||
                (feeType === 'Transport' ? 'Transport Monthly Fee' : 'Counter Fee Collection');

            const payload = {
                ...formData,
                amountPaid: numericAmount,
                feeType,
                feeCategory: finalCategory,
                remarks: compiledRemarks
            };

            const { data } = await API.post('/users/finance/add-payment', payload);
            setMsg('Payment recorded & receipt generated! ✅');
            setShowConfirmModal(false);

            setTimeout(() => {
                navigate(`/finance/receipt/${data.feeRecord._id}`);
            }, 1400);
        } catch (err) {
            setMsg(err?.response?.data?.message || 'Failed to record payment ❌');
            setShowConfirmModal(false);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div
            ref={wrapperRef}
            className={`min-h-screen bg-[#F1F5F9] text-slate-800 pb-28 font-sans italic overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}
        >
            {/* FULL-WIDTH CURVED BLUE HEADER (EXACT SAME AS FeeConcessions) */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50" />
                <div className="w-full flex justify-between items-center relative z-10">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="text-center">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Collect Walk-In Fee
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1 not-italic flex items-center justify-center gap-1.5">
                            <ShieldCheck size={13} />
                            {isAdmin ? 'Admin Counter POS' : 'Finance Counter POS'} • Cash, UPI QR, Bank &amp; Cheque
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={handleResetCounter}
                        title="Reset Counter Form"
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <RefreshCw size={22} />
                    </button>
                </div>
            </div>

            {/* FULL-WIDTH MAIN CONTENT OVERLAPPING HEADER */}
            <form
                onSubmit={handlePaymentClick}
                className="w-full px-4 md:px-10 -mt-12 relative z-20 not-italic"
            >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT COLUMN (7 COLS ON DESKTOP): STUDENT, MODE & LOGISTICS */}
                    <div className="lg:col-span-7 space-y-6">

                        {/* CARD 1: CLASS + SEARCHABLE STUDENT + FEE TYPE */}
                        <div className="bg-white p-6 md:p-7 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-5">
                            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                                <div>
                                    <h2 className="text-base font-black text-slate-800 uppercase tracking-wide italic">
                                        1. Student &amp; Fee Account
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Pick class and search student by name or enrollment number
                                    </p>
                                </div>
                                {selectedStudent && (
                                    <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black uppercase">
                                        Selected
                                    </span>
                                )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* CLASS DROPDOWN */}
                                <div>
                                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1.5 mb-2">
                                        <Layers size={13} className="text-[#42A5F5]" /> Select Class
                                    </label>
                                    <div className="relative">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setOpenClass(!openClass);
                                                setOpenStudent(false);
                                                setIsMonthOpen(false);
                                            }}
                                            className="w-full bg-slate-50 hover:bg-slate-100/70 px-4 py-3.5 rounded-2xl border border-slate-200 flex justify-between items-center text-sm text-slate-800 font-bold transition-all"
                                        >
                                            <span>{formData.grade || 'Choose Class'}</span>
                                            <ChevronDown size={18} className={`text-slate-400 transition-transform ${openClass ? 'rotate-180 text-[#42A5F5]' : ''}`} />
                                        </button>
                                        <AnimatePresence>
                                            {openClass && (
                                                <motion.div
                                                    initial={{ opacity: 0, y: -8 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    exit={{ opacity: 0, y: -8 }}
                                                    className="absolute z-50 w-full mt-2 bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-60 overflow-y-auto p-1.5"
                                                >
                                                    {classes.map((c) => (
                                                        <div
                                                            key={c}
                                                            onClick={() => {
                                                                handleClassChange(c);
                                                                setOpenClass(false);
                                                            }}
                                                            className={`px-4 py-3 rounded-xl cursor-pointer text-sm font-bold transition-colors ${formData.grade === c ? 'bg-blue-50 text-[#1E6FD9]' : 'text-slate-700 hover:bg-slate-50'}`}
                                                        >
                                                            {c}
                                                        </div>
                                                    ))}
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                </div>

                                {/* STUDENT SEARCHABLE DROPDOWN */}
                                <div>
                                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1.5 mb-2">
                                        <User size={13} className="text-[#42A5F5]" /> Select Student
                                    </label>
                                    <div className="relative">
                                        <button
                                            type="button"
                                            disabled={!formData.grade || loadingStudents}
                                            onClick={() => {
                                                setOpenStudent(!openStudent);
                                                setOpenClass(false);
                                                setIsMonthOpen(false);
                                            }}
                                            className="w-full bg-slate-50 hover:bg-slate-100/70 disabled:opacity-50 px-4 py-3.5 rounded-2xl border border-slate-200 flex justify-between items-center text-sm text-slate-800 font-bold transition-all"
                                        >
                                            <span className="truncate pr-2">
                                                {loadingStudents
                                                    ? 'Loading students...'
                                                    : selectedStudent
                                                        ? `${selectedStudent.name} (${selectedStudent.enrollmentNo})`
                                                        : formData.grade
                                                            ? 'Search or Pick Student'
                                                            : 'Pick Class First'}
                                            </span>
                                            <ChevronDown size={18} className={`text-slate-400 shrink-0 transition-transform ${openStudent ? 'rotate-180 text-[#42A5F5]' : ''}`} />
                                        </button>

                                        <AnimatePresence>
                                            {openStudent && (
                                                <motion.div
                                                    initial={{ opacity: 0, y: -8 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    exit={{ opacity: 0, y: -8 }}
                                                    className="absolute z-50 w-full mt-2 bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
                                                >
                                                    <div className="p-2.5 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                                                        <Search size={15} className="text-slate-400 shrink-0" />
                                                        <input
                                                            type="text"
                                                            autoFocus
                                                            value={studentSearch}
                                                            onChange={(e) => setStudentSearch(e.target.value)}
                                                            placeholder="Search name or enrollment no..."
                                                            className="w-full bg-transparent text-xs font-bold text-slate-700 outline-none"
                                                        />
                                                    </div>
                                                    <div className="max-h-60 overflow-y-auto p-1.5">
                                                        {filteredStudents.length > 0 ? (
                                                            filteredStudents.map((s) => (
                                                                <div
                                                                    key={s._id}
                                                                    onClick={() => {
                                                                        setFormData((prev) => ({ ...prev, enrollmentNo: s.enrollmentNo }));
                                                                        setOpenStudent(false);
                                                                        setStudentSearch('');
                                                                    }}
                                                                    className={`px-3.5 py-2.5 rounded-xl cursor-pointer transition-all flex items-center justify-between ${formData.enrollmentNo === s.enrollmentNo ? 'bg-blue-50 text-[#1E6FD9]' : 'hover:bg-slate-50 text-slate-700'}`}
                                                                >
                                                                    <div>
                                                                        <p className="text-sm font-black capitalize">{s.name}</p>
                                                                        <p className="text-[11px] font-bold text-slate-400 uppercase">{s.enrollmentNo}</p>
                                                                    </div>
                                                                    {formData.enrollmentNo === s.enrollmentNo && <CheckCircle2 size={16} className="text-[#42A5F5]" />}
                                                                </div>
                                                            ))
                                                        ) : (
                                                            <div className="p-5 text-center text-xs font-bold text-slate-400">
                                                                No matching student found
                                                            </div>
                                                        )}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                </div>
                            </div>

                            {/* FEE TYPE TOGGLE */}
                            <div className="pt-2 border-t border-slate-100">
                                <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1 block mb-2.5">
                                    Fee Category Account
                                </label>
                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setFeeType('Academic')}
                                        className={`py-3.5 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 border transition-all ${feeType === 'Academic' ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-md shadow-blue-500/20' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-white'}`}
                                    >
                                        <BookOpen size={16} /> Academic Fees
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFeeType('Transport')}
                                        className={`py-3.5 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 border transition-all ${feeType === 'Transport' ? 'bg-amber-500 text-white border-amber-500 shadow-md shadow-amber-500/20' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-white'}`}
                                    >
                                        <Bus size={16} /> Transport / Bus
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* CARD 2: PAYMENT MODE (CASH / UPI QR / BANK / CHEQUE) */}
                        <div className="bg-white p-6 md:p-7 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-5">
                            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                                <div>
                                    <h2 className="text-base font-black text-slate-800 uppercase tracking-wide italic flex items-center gap-2">
                                        <CreditCard size={17} className="text-[#42A5F5]" /> 2. Payment Mode at Counter
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Choose how the parent is paying right now
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {PAYMENT_MODES.map((m) => {
                                    const Icon = m.icon;
                                    const active = formData.paymentMode === m.id;
                                    return (
                                        <button
                                            key={m.id}
                                            type="button"
                                            onClick={() => setFormData((prev) => ({ ...prev, paymentMode: m.id }))}
                                            className={`p-4 rounded-2xl border flex flex-col items-center gap-1.5 transition-all active:scale-95 ${active ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-lg shadow-blue-500/20' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-white'}`}
                                        >
                                            <Icon size={20} />
                                            <span className="text-xs font-black uppercase">{m.label}</span>
                                            <span className={`text-[10px] font-semibold ${active ? 'text-blue-100' : 'text-slate-400'}`}>{m.desc}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* MODE-SPECIFIC INTERACTIVE PANEL */}
                            <AnimatePresence mode="wait">
                                {formData.paymentMode === 'Cash' && (
                                    <motion.div
                                        key="cash-panel"
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        className="p-5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-3"
                                    >
                                        <div className="flex items-center gap-2 text-xs font-black text-emerald-700 uppercase">
                                            <Calculator size={15} /> Cash Received &amp; Return Change Helper (Optional)
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                                            <input
                                                type="number"
                                                placeholder="Cash Given by Parent (₹)"
                                                value={cashTendered}
                                                onChange={(e) => setCashTendered(e.target.value)}
                                                className="px-4 py-3.5 rounded-xl bg-white border border-emerald-200 text-sm font-black text-slate-800 outline-none focus:border-emerald-500"
                                            />
                                            <div className="px-4 py-2.5 rounded-xl bg-white border border-emerald-200 flex items-center justify-between">
                                                <span className="text-[11px] font-black uppercase text-slate-400">Return Change</span>
                                                <span className="text-lg font-black text-emerald-600">
                                                    ₹{cashChange.toLocaleString('en-IN')}
                                                </span>
                                            </div>
                                        </div>
                                    </motion.div>
                                )}

                                {formData.paymentMode === 'UPI' && (
                                    <motion.div
                                        key="upi-panel"
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        className="p-5 rounded-2xl bg-blue-50/70 border border-blue-200/80"
                                    >
                                        {gateway.upiId ? (
                                            <div className="flex flex-col sm:flex-row items-center gap-6">
                                                <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm shrink-0">
                                                    <QRCodeSVG value={upiQrValue} size={155} fgColor="#0f172a" />
                                                </div>
                                                <div className="flex-1 space-y-2.5 text-center sm:text-left w-full">
                                                    <span className="inline-block px-3 py-1 rounded-lg bg-[#42A5F5] text-white text-[10px] font-black uppercase">
                                                        Live Counter QR • ₹{numericAmount.toLocaleString('en-IN')}
                                                    </span>
                                                    <h4 className="text-base font-black text-slate-800">{gateway.merchantName}</h4>
                                                    <div className="flex items-center justify-center sm:justify-start gap-2 text-xs font-bold text-slate-600">
                                                        <span>UPI: {gateway.upiId}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => copyText(gateway.upiId, 'upi')}
                                                            className="text-[#1E6FD9] font-black flex items-center gap-1"
                                                        >
                                                            {copiedKey === 'upi' ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                                                        </button>
                                                    </div>
                                                    <p className="text-[11px] font-semibold text-slate-500">
                                                        Ask the parent to scan this QR. Once confirmed on your soundbox/phone, enter UTR (optional) and issue receipt.
                                                    </p>
                                                    <input
                                                        type="text"
                                                        placeholder="12-Digit UPI UTR / Ref No. (Optional)"
                                                        value={utrRef}
                                                        onChange={(e) => setUtrRef(e.target.value)}
                                                        className="w-full px-4 py-3 rounded-xl bg-white border border-blue-200 text-xs font-black text-slate-800 outline-none focus:border-[#42A5F5]"
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="text-center py-4 space-y-2">
                                                <AlertCircle size={28} className="mx-auto text-rose-500" />
                                                <p className="text-xs font-black text-rose-600 uppercase">School UPI ID Not Configured</p>
                                                <button
                                                    type="button"
                                                    onClick={() => navigate('/finance/gateway')}
                                                    className="px-4 py-2 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase"
                                                >
                                                    Setup UPI in Finance Gateway
                                                </button>
                                            </div>
                                        )}
                                    </motion.div>
                                )}

                                {formData.paymentMode === 'Bank Transfer' && (
                                    <motion.div
                                        key="bank-panel"
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        className="p-5 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 space-y-3"
                                    >
                                        {gateway.bankDetails ? (
                                            <div className="p-4 rounded-xl bg-white border border-indigo-100 text-xs font-bold grid sm:grid-cols-3 gap-3">
                                                <div>
                                                    <span className="text-[10px] uppercase text-slate-400 block">Account Holder</span>
                                                    <span className="text-slate-800 font-black">{gateway.bankDetails.accountHolder}</span>
                                                </div>
                                                <div>
                                                    <span className="text-[10px] uppercase text-slate-400 block">Bank Name</span>
                                                    <span className="text-slate-800 font-black">{gateway.bankDetails.bankName}</span>
                                                </div>
                                                <div>
                                                    <span className="text-[10px] uppercase text-slate-400 block">A/C &amp; IFSC</span>
                                                    <span className="text-[#1E6FD9] font-black">{gateway.bankDetails.accountNumber} • {gateway.bankDetails.ifscCode}</span>
                                                </div>
                                            </div>
                                        ) : (
                                            <p className="text-xs font-bold text-indigo-700">
                                                Tip: Save school Bank Account &amp; IFSC in Finance Gateway to display them here automatically.
                                            </p>
                                        )}
                                        <input
                                            type="text"
                                            placeholder="Enter NEFT / IMPS / RTGS Reference Number"
                                            value={utrRef}
                                            onChange={(e) => setUtrRef(e.target.value)}
                                            className="w-full px-4 py-3.5 rounded-xl bg-white border border-indigo-200 text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
                                        />
                                    </motion.div>
                                )}

                                {formData.paymentMode === 'Cheque' && (
                                    <motion.div
                                        key="cheque-panel"
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        className="p-5 rounded-2xl bg-amber-50/70 border border-amber-200/80 grid sm:grid-cols-2 gap-3"
                                    >
                                        <input
                                            type="text"
                                            required
                                            placeholder="Cheque / DD Number *"
                                            value={chequeNo}
                                            onChange={(e) => setChequeNo(e.target.value)}
                                            className="px-4 py-3.5 rounded-xl bg-white border border-amber-200 text-sm font-bold text-slate-800 outline-none focus:border-amber-500"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Issuing Bank Name (e.g. SBI, HDFC)"
                                            value={chequeBank}
                                            onChange={(e) => setChequeBank(e.target.value)}
                                            className="px-4 py-3.5 rounded-xl bg-white border border-amber-200 text-sm font-bold text-slate-800 outline-none focus:border-amber-500"
                                        />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {/* CARD 3: RECEIPT DATE, PURPOSE & REMARKS */}
                        <div className="bg-white p-6 md:p-7 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-4">
                            <h2 className="text-base font-black text-slate-800 uppercase tracking-wide italic flex items-center gap-2 border-b border-slate-100 pb-3">
                                <Calendar size={17} className="text-[#42A5F5]" /> 3. Receipt Date &amp; Notes
                            </h2>

                            <div className="grid grid-cols-3 gap-3">
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">Day</label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={31}
                                        value={formData.day}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, day: e.target.value }))}
                                        className="w-full bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-sm font-black text-center text-slate-800 outline-none focus:border-[#42A5F5]"
                                    />
                                </div>

                                <div className="relative">
                                    <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">Month</label>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsMonthOpen(!isMonthOpen);
                                            setOpenClass(false);
                                            setOpenStudent(false);
                                        }}
                                        className="w-full bg-slate-50 p-3.5 rounded-2xl border border-slate-200 flex justify-between items-center text-sm font-black text-slate-800"
                                    >
                                        <span className="truncate">{formData.month}</span>
                                        <ChevronDown size={16} className={`text-[#42A5F5] shrink-0 transition-transform ${isMonthOpen ? 'rotate-180' : ''}`} />
                                    </button>
                                    <AnimatePresence>
                                        {isMonthOpen && (
                                            <motion.div
                                                initial={{ opacity: 0, y: -6 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: -6 }}
                                                className="absolute top-full left-0 right-0 z-50 bg-white rounded-2xl border border-slate-200 shadow-2xl p-1.5 mt-1.5 max-h-56 overflow-y-auto"
                                            >
                                                {MONTHS.map((m) => (
                                                    <div
                                                        key={m}
                                                        onClick={() => {
                                                            setFormData((prev) => ({ ...prev, month: m }));
                                                            setIsMonthOpen(false);
                                                        }}
                                                        className={`px-3 py-2.5 rounded-xl cursor-pointer text-xs font-black flex justify-between items-center ${formData.month === m ? 'bg-blue-50 text-[#1E6FD9]' : 'text-slate-600 hover:bg-slate-50'}`}
                                                    >
                                                        {m}
                                                        {formData.month === m && <CheckCircle2 size={14} />}
                                                    </div>
                                                ))}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>

                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">Year</label>
                                    <input
                                        type="number"
                                        value={formData.year}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, year: e.target.value }))}
                                        className="w-full bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-sm font-black text-center text-slate-800 outline-none focus:border-[#42A5F5]"
                                    />
                                </div>
                            </div>

                            <div className="grid sm:grid-cols-2 gap-3 pt-1">
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">Receipt Purpose</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Monthly Tuition Fee"
                                        value={formData.feeCategory}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, feeCategory: e.target.value }))}
                                        className="w-full px-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">Counter Remarks / Paid By</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Paid by Father at office"
                                        value={formData.remarks}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, remarks: e.target.value }))}
                                        className="w-full px-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* RIGHT COLUMN (5 COLS ON DESKTOP, STICKY): LIVE DUES + COLLECTION SUMMARY */}
                    <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-5">
                        <div className="bg-white p-6 md:p-7 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-5">
                            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                                <div>
                                    <h2 className="text-base font-black text-slate-800 uppercase tracking-wide italic flex items-center gap-2">
                                        <Sparkles size={17} className="text-[#42A5F5]" /> Live Fee Settlement
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400">
                                        {selectedStudent
                                            ? `${selectedStudent.name} • Class ${formData.grade}`
                                            : 'Select a student on the left to load live dues'}
                                    </p>
                                </div>
                                {loadingHint && <Loader2 size={18} className="text-[#42A5F5] animate-spin" />}
                            </div>

                            {!selectedStudent ? (
                                <div className="py-12 px-4 rounded-3xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-3">
                                    <Receipt size={42} className="mx-auto text-blue-200" />
                                    <p className="text-sm font-black text-slate-700">Counter Ready for Walk-In Fee</p>
                                    <p className="text-xs font-semibold text-slate-400 max-w-xs mx-auto">
                                        Choose a class and student to auto-load Monthly Dues, One-Time Charges, Extra Fines, and active Scholarships.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    {/* LIVE DUES BREAKDOWN */}
                                    {studentFeeHint && (
                                        <div className="space-y-3">
                                            {studentFeeHint.type === 'Academic' ? (
                                                <div className="grid grid-cols-2 gap-3 text-xs">
                                                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                                                        <p className="text-[10px] font-black uppercase text-slate-400">Monthly Due</p>
                                                        <p className={`text-lg font-black mt-0.5 ${studentFeeHint.monthlyOutstanding > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                                            ₹{studentFeeHint.monthlyOutstanding.toLocaleString('en-IN')}
                                                        </p>
                                                    </div>
                                                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                                                        <p className="text-[10px] font-black uppercase text-slate-400">One-Time Due</p>
                                                        <p className={`text-lg font-black mt-0.5 ${studentFeeHint.oneTimeOutstanding > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                                                            ₹{studentFeeHint.oneTimeOutstanding.toLocaleString('en-IN')}
                                                        </p>
                                                    </div>
                                                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                                                        <p className="text-[10px] font-black uppercase text-slate-400">Extra / Fines</p>
                                                        <p className={`text-lg font-black mt-0.5 ${studentFeeHint.extraChargesOutstanding > 0 ? 'text-indigo-600' : 'text-emerald-600'}`}>
                                                            ₹{studentFeeHint.extraChargesOutstanding.toLocaleString('en-IN')}
                                                        </p>
                                                    </div>
                                                    <div className="p-3.5 rounded-2xl bg-slate-900 text-white">
                                                        <p className="text-[10px] font-black uppercase text-blue-300">Total Pending</p>
                                                        <p className="text-lg font-black mt-0.5">
                                                            ₹{studentFeeHint.grandTotal.toLocaleString('en-IN')}
                                                        </p>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-3">
                                                    <div>
                                                        <p className="text-[10px] font-black uppercase text-amber-700">Bus Route / Stop</p>
                                                        <p className="text-sm font-black text-slate-800">{studentFeeHint.routeName} • {studentFeeHint.stopName}</p>
                                                        <p className="text-[11px] font-bold text-slate-500">Rate: ₹{studentFeeHint.monthlyRate.toLocaleString('en-IN')}/mo</p>
                                                    </div>
                                                    <div className="text-right">
                                                        <p className="text-[10px] font-black uppercase text-amber-700">Pending</p>
                                                        <p className="text-xl font-black text-amber-600">₹{studentFeeHint.grandTotal.toLocaleString('en-IN')}</p>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Active Concession Badge */}
                                            {studentFeeHint.concessionInfo && (
                                                <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                                                    <CheckCircle2 size={15} className="shrink-0" />
                                                    <span className="font-black">{studentFeeHint.concessionInfo.category} Active</span>
                                                    {studentFeeHint.type === 'Academic' && studentFeeHint.concessionInfo.monthly?.isApplied && (
                                                        <span>
                                                            (Monthly: <span className="line-through opacity-60">₹{studentFeeHint.concessionInfo.monthly.original}</span> → ₹{studentFeeHint.concessionInfo.monthly.final}/mo)
                                                        </span>
                                                    )}
                                                    {studentFeeHint.type === 'Transport' && (
                                                        <span>
                                                            (Bus: <span className="line-through opacity-60">₹{studentFeeHint.baseMonthlyRate}</span> → ₹{studentFeeHint.monthlyRate}/mo)
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {/* 1-TAP QUICK FILL CHIPS */}
                                            {quickChips.length > 0 && (
                                                <div>
                                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                                                        1-Tap Quick Fill
                                                    </p>
                                                    <div className="flex flex-wrap gap-2">
                                                        {quickChips.map((chip) => {
                                                            const isSel = numericAmount === chip.amount;
                                                            return (
                                                                <button
                                                                    key={chip.label}
                                                                    type="button"
                                                                    onClick={() => setFormData((prev) => ({ ...prev, amountPaid: String(chip.amount), feeCategory: chip.category }))}
                                                                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all active:scale-95 ${isSel ? 'bg-[#42A5F5] text-white border-[#42A5F5]' : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#42A5F5]'}`}
                                                                >
                                                                    {chip.label}: ₹{chip.amount.toLocaleString('en-IN')}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* AMOUNT INPUT */}
                                    <div>
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                            Amount Collecting Now (₹)
                                        </label>
                                        <div className="relative">
                                            <span className={`absolute left-5 top-1/2 -translate-y-1/2 font-black text-3xl ${feeType === 'Transport' ? 'text-amber-500' : 'text-[#42A5F5]'}`}>
                                                ₹
                                            </span>
                                            <input
                                                type="number"
                                                min={1}
                                                required
                                                placeholder="0"
                                                value={formData.amountPaid}
                                                onChange={(e) => setFormData((prev) => ({ ...prev, amountPaid: e.target.value }))}
                                                className="w-full bg-slate-50 focus:bg-white py-5 pl-12 pr-5 rounded-2xl border-2 border-slate-200 focus:border-[#42A5F5] text-3xl font-black text-slate-800 outline-none transition-all"
                                            />
                                        </div>
                                    </div>

                                    {/* LIVE AFTER-PAYMENT BALANCE */}
                                    {studentFeeHint && numericAmount > 0 && (
                                        <div className="p-4 rounded-2xl bg-slate-900 text-white text-xs font-bold flex items-center justify-between gap-2">
                                            <span className="text-slate-300">After Collection:</span>
                                            {surplusAfterPayment > 0 ? (
                                                <span className="text-emerald-400 font-black">
                                                    Cleared + ₹{surplusAfterPayment.toLocaleString('en-IN')} Advance
                                                </span>
                                            ) : remainingAfterPayment === 0 ? (
                                                <span className="text-emerald-400 font-black">
                                                    ₹0 Balance (Fully Cleared ✅)
                                                </span>
                                            ) : (
                                                <span className="text-amber-300 font-black">
                                                    Remaining Due: ₹{remainingAfterPayment.toLocaleString('en-IN')}
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {/* SUBMIT BUTTON */}
                                    <button
                                        type="submit"
                                        className={`w-full text-white py-4.5 py-5 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl active:scale-[0.98] transition-all flex items-center justify-center gap-2 ${feeType === 'Transport' ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-amber-500/25' : 'bg-gradient-to-r from-[#42A5F5] to-blue-600 shadow-blue-500/25'}`}
                                    >
                                        <CheckCircle2 size={19} />
                                        Record ₹{numericAmount.toLocaleString('en-IN')} &amp; Issue Slip
                                    </button>
                                </>
                            )}
                        </div>
                    </div>

                </div>
            </form>

            {/* ================= CONFIRMATION MODAL ================= */}
            <AnimatePresence>
                {showConfirmModal && (
                    <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 not-italic">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                            onClick={() => !isSubmitting && setShowConfirmModal(false)}
                        />

                        <motion.div
                            initial={{ opacity: 0, scale: 0.92, y: 16 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.92, y: 16 }}
                            className="relative bg-white rounded-[2.5rem] w-full max-w-md p-8 shadow-2xl z-10 border border-slate-200"
                        >
                            <div className="text-center mb-5">
                                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-3 ${feeType === 'Transport' ? 'bg-amber-50 text-amber-500' : 'bg-blue-50 text-[#42A5F5]'}`}>
                                    <CheckCircle2 size={34} />
                                </div>
                                <h2 className="text-2xl font-black text-slate-800 italic">Confirm Counter Receipt</h2>
                                <p className="text-xs font-semibold text-slate-400 mt-1">
                                    Verify details before generating official digital slip
                                </p>
                            </div>

                            <div className="bg-slate-50 p-4 rounded-2xl space-y-2.5 text-xs font-bold border border-slate-200/80 mb-6">
                                <div className="flex justify-between">
                                    <span className="text-slate-400 uppercase">Student</span>
                                    <span className="text-slate-800 font-black capitalize">{selectedStudent?.name}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-400 uppercase">Class &amp; Enrollment</span>
                                    <span className="text-slate-800 font-black">{formData.grade} • {formData.enrollmentNo}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-400 uppercase">Fee Type &amp; Mode</span>
                                    <span className="text-[#1E6FD9] font-black">{feeType} • {formData.paymentMode}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-400 uppercase">Date</span>
                                    <span className="text-slate-800 font-black">{formData.day} {formData.month} {formData.year}</span>
                                </div>
                                {buildCompiledRemarks() && (
                                    <div className="flex justify-between gap-3">
                                        <span className="text-slate-400 uppercase shrink-0">Reference</span>
                                        <span className="text-slate-700 font-black text-right truncate">{buildCompiledRemarks()}</span>
                                    </div>
                                )}
                                <div className="pt-2.5 mt-1 border-t border-slate-200 flex justify-between items-center">
                                    <span className="text-slate-600 uppercase font-black">Amount Collecting</span>
                                    <span className={`text-2xl font-black ${feeType === 'Transport' ? 'text-amber-600' : 'text-[#1E6FD9]'}`}>
                                        ₹{numericAmount.toLocaleString('en-IN')}
                                    </span>
                                </div>
                            </div>

                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmModal(false)}
                                    disabled={isSubmitting}
                                    className="flex-1 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-2xl font-black uppercase text-xs tracking-wider transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={confirmAndSubmitPayment}
                                    disabled={isSubmitting}
                                    className={`flex-1 py-3.5 text-white rounded-2xl font-black uppercase text-xs tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all ${feeType === 'Transport' ? 'bg-amber-500 hover:bg-amber-600' : 'bg-[#42A5F5] hover:bg-blue-600'}`}
                                >
                                    {isSubmitting ? <><Loader2 size={15} className="animate-spin" /> Saving...</> : 'Confirm & Issue Slip'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {msg && <Toast message={msg} onClose={() => setMsg('')} />}
        </div>
    );
};

export default AddPayment;