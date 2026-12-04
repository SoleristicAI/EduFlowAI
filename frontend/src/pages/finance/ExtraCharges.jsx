import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Plus, Search, Trash2, CheckCircle2, AlertTriangle,
    Users, Layers, School, Receipt, Calendar, RefreshCw, X,
    ShieldCheck, Sparkles, ChevronDown, CheckSquare, Square, Tag
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../../api';

const CHARGE_CATEGORIES = [
    'Fine / Penalty',
    'ID Card',
    'Assignment / Project',
    'Trip / Event',
    'Uniform / Books',
    'Exam / Form',
    'Miscellaneous'
];

const QUICK_PRESETS = [
    { label: 'ID Card ₹100', title: 'School ID Card Fee', category: 'ID Card', amount: '100', reason: 'New academic session student ID card & lanyard' },
    { label: 'Discipline Fine', title: 'Disciplinary Fine', category: 'Fine / Penalty', amount: '200', reason: 'Campus code of conduct violation' },
    { label: 'Assignment / Project', title: 'Assignment & Project Material', category: 'Assignment / Project', amount: '150', reason: 'Class practical / assignment workbook charges' },
    { label: 'School Trip', title: 'Educational Excursion Fee', category: 'Trip / Event', amount: '500', reason: 'Scheduled campus outing & activity pass' }
];

const ExtraCharges = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    const [loading, setLoading] = useState(true);
    const [listData, setListData] = useState({ session: '', stats: {}, batches: [] });
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('ALL');
    const [expandedBatchId, setExpandedBatchId] = useState(null);

    // Modal & Targeting States
    const [showModal, setShowModal] = useState(false);
    const [targetType, setTargetType] = useState('STUDENTS'); // 'STUDENTS' | 'CLASSES' | 'SCHOOL'
    const [classes, setClasses] = useState([]);
    const [selectedClasses, setSelectedClasses] = useState([]); // For 'CLASSES' mode

    // Specific Students Mode (supports multi-select from a class)
    const [activeClassForStudents, setActiveClassForStudents] = useState('');
    const [classStudents, setClassStudents] = useState([]);
    const [loadingStudents, setLoadingStudents] = useState(false);
    const [studentPickerSearch, setStudentPickerSearch] = useState('');
    const [selectedStudentIds, setSelectedStudentIds] = useState([]);
    const [lockedStudentInfo, setLockedStudentInfo] = useState(null); // For ?studentId= direct jump

    // Charge Details Form
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState('ID Card');
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [appliedDate, setAppliedDate] = useState(new Date().toISOString().split('T')[0]);
    const [saving, setSaving] = useState(false);

    // Custom Revoke Confirmation Modal
    const [deleteTarget, setDeleteTarget] = useState(null); // { mode: 'single' | 'batch', id, label, subtext }
    const [deleting, setDeleting] = useState(false);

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

    const fetchChargesList = async () => {
        try {
            setLoading(true);
            const { data } = await API.get('/fees/extra-charges/list');
            setListData(data);
        } catch (err) {
            console.error(err);
            triggerToast('Failed to load extra charges ❌', 'error');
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
        fetchChargesList();
        fetchClasses();
    }, []);

    // Direct jump support from StudentLedger: /finance/extra-charges?studentId=xxx
    useEffect(() => {
        const qStudentId = new URLSearchParams(location.search).get('studentId');
        if (qStudentId) {
            openModalForSingleStudent(qStudentId);
        }
    }, [location.search]);

    const openModalForSingleStudent = async (stuId) => {
        resetForm();
        setTargetType('STUDENTS');
        setSelectedStudentIds([stuId]);
        setShowModal(true);
        try {
            const { data } = await API.get(`/fees/concessions/student/${stuId}`);
            if (data?.student) {
                setLockedStudentInfo(data.student);
            }
        } catch (_) {}
    };

    const resetForm = () => {
        setTargetType('STUDENTS');
        setSelectedClasses([]);
        setActiveClassForStudents('');
        setClassStudents([]);
        setStudentPickerSearch('');
        setSelectedStudentIds([]);
        setLockedStudentInfo(null);
        setTitle('');
        setCategory('ID Card');
        setAmount('');
        setReason('');
        setAppliedDate(new Date().toISOString().split('T')[0]);
    };

    const openNewModal = () => {
        resetForm();
        setShowModal(true);
    };

    const handleFetchClassStudents = async (grade) => {
        setActiveClassForStudents(grade);
        setStudentPickerSearch('');
        setSelectedStudentIds([]);
        setLockedStudentInfo(null);
        if (!grade) return setClassStudents([]);
        try {
            setLoadingStudents(true);
            const { data } = await API.get(`/fees/concessions/students/${encodeURIComponent(grade)}`);
            setClassStudents(data || []);
        } catch (_) {
            setClassStudents([]);
        } finally {
            setLoadingStudents(false);
        }
    };

    const toggleStudentId = (id) => {
        setSelectedStudentIds(prev =>
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        );
    };

    const toggleClassChip = (cls) => {
        setSelectedClasses(prev =>
            prev.includes(cls) ? prev.filter(c => c !== cls) : [...prev, cls]
        );
    };

    const filteredPickerStudents = useMemo(() => {
        const q = studentPickerSearch.toLowerCase().trim();
        if (!q) return classStudents;
        return classStudents.filter(s =>
            s.name?.toLowerCase().includes(q) ||
            s.enrollmentNo?.toLowerCase().includes(q)
        );
    }, [classStudents, studentPickerSearch]);

    const handleSelectAllVisibleStudents = () => {
        const visibleIds = filteredPickerStudents.map(s => s._id);
        const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedStudentIds.includes(id));
        if (allSelected) {
            setSelectedStudentIds(prev => prev.filter(id => !visibleIds.includes(id)));
        } else {
            setSelectedStudentIds(prev => Array.from(new Set([...prev, ...visibleIds])));
        }
    };

    const handleCreateCharge = async () => {
        if (!title.trim()) return triggerToast('Enter a charge title (e.g. ID Card Fee, Fine)! ⚠️', 'error');
        if (!amount || Number(amount) <= 0) return triggerToast('Enter a valid ₹ amount! ⚠️', 'error');

        if (targetType === 'STUDENTS' && selectedStudentIds.length === 0) {
            return triggerToast('Select at least one student! ⚠️', 'error');
        }
        if (targetType === 'CLASSES' && selectedClasses.length === 0) {
            return triggerToast('Select at least one class! ⚠️', 'error');
        }

        try {
            setSaving(true);
            const { data } = await API.post('/fees/extra-charges/create', {
                targetType,
                selectedClasses,
                studentIds: selectedStudentIds,
                title: title.trim(),
                category,
                amount: Number(amount),
                reason: reason.trim(),
                appliedDate
            });
            triggerToast(data.message || 'Extra charge applied! ✅', 'success');
            setShowModal(false);
            fetchChargesList();
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to apply charge ❌', 'error');
        } finally {
            setSaving(false);
        }
    };

    const executeDelete = async () => {
        if (!deleteTarget) return;
        try {
            setDeleting(true);
            const url = deleteTarget.mode === 'batch'
                ? `/fees/extra-charges/batch/${deleteTarget.id}`
                : `/fees/extra-charges/${deleteTarget.id}`;
            const { data } = await API.delete(url);
            triggerToast(data.message || 'Removed successfully 🔄', 'success');
            setDeleteTarget(null);
            fetchChargesList();
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to remove ❌', 'error');
        } finally {
            setDeleting(false);
        }
    };

    const filteredBatches = useMemo(() => {
        return (listData.batches || []).filter(b => {
            const matchCat = categoryFilter === 'ALL' || b.category === categoryFilter;
            const q = searchQuery.toLowerCase().trim();
            if (!q) return matchCat;
            const matchMeta =
                b.title?.toLowerCase().includes(q) ||
                b.reason?.toLowerCase().includes(q) ||
                b.targetLabel?.toLowerCase().includes(q) ||
                b.category?.toLowerCase().includes(q);
            const matchStu = (b.students || []).some(s =>
                s.name?.toLowerCase().includes(q) ||
                s.grade?.toLowerCase().includes(q) ||
                s.enrollmentNo?.toLowerCase().includes(q)
            );
            return matchCat && (matchMeta || matchStu);
        });
    }, [listData, categoryFilter, searchQuery]);

    const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
    const stats = listData.stats || {};

    const categoryBadgeColor = (cat) => {
        if (cat === 'Fine / Penalty') return 'bg-rose-100 text-rose-700';
        if (cat === 'ID Card') return 'bg-blue-100 text-[#42A5F5]';
        if (cat === 'Assignment / Project') return 'bg-indigo-100 text-indigo-700';
        if (cat === 'Trip / Event') return 'bg-emerald-100 text-emerald-700';
        return 'bg-amber-100 text-amber-700';
    };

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
                            Extra Charges & Fines
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1 not-italic flex items-center justify-center gap-1.5">
                            <ShieldCheck size={13} />
                            {isAdmin ? 'Admin Authority' : 'Finance Office'} • Session {listData.session || ''}
                        </p>
                    </div>

                    <button
                        onClick={fetchChargesList}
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
                        <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5]"><Receipt size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Extra Billed</p>
                            <p className="text-2xl font-black text-slate-800">{formatMoney(stats.totalAmountBilled)}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-indigo-50 text-indigo-600"><Users size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Students Charged</p>
                            <p className="text-2xl font-black text-indigo-600">{stats.affectedStudents || 0}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-rose-50 text-rose-500"><AlertTriangle size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Fines Logged</p>
                            <p className="text-2xl font-black text-rose-500">{stats.totalFinesCount || 0}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-amber-50 text-amber-600"><Tag size={22} /></div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Active Charge Batches</p>
                            <p className="text-2xl font-black text-amber-600">{stats.totalBatches || 0}</p>
                        </div>
                    </div>
                </div>

                {/* ACTION BAR */}
                <div className="bg-white p-4 md:p-5 rounded-[2rem] border border-slate-200/80 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center gap-3 not-italic">
                    <div className="relative flex-1">
                        <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search charge title, student name, class, or reason..."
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
                            {CHARGE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>

                        <button
                            onClick={openNewModal}
                            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white font-black uppercase text-xs tracking-widest shadow-md shadow-blue-500/25 flex items-center gap-2 active:scale-95 transition-all"
                        >
                            <Plus size={16} /> Add Charge / Fine
                        </button>
                    </div>
                </div>

                {/* ACTIVE CHARGES LIST */}
                {loading ? (
                    <div className="bg-white rounded-[2.5rem] py-24 flex flex-col items-center gap-4">
                        <div className="w-10 h-10 border-4 border-slate-200 border-t-[#42A5F5] rounded-full animate-spin" />
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">Syncing Extra Charges...</p>
                    </div>
                ) : filteredBatches.length === 0 ? (
                    <div className="bg-white p-16 rounded-[2.5rem] border border-dashed border-slate-300 text-center space-y-4">
                        <Receipt size={48} className="mx-auto text-blue-200" />
                        <h3 className="text-xl font-black text-slate-700">No Extra Charges or Fines Logged Yet</h3>
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest not-italic max-w-md mx-auto">
                            Add ID card fees, disciplinary fines, or class assignment charges for specific students, classes, or the whole school.
                        </p>
                        <button
                            onClick={openNewModal}
                            className="mt-2 inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[#42A5F5] text-white font-black uppercase text-xs tracking-widest shadow-md active:scale-95 transition-all not-italic"
                        >
                            <Plus size={15} /> Create First Charge
                        </button>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {filteredBatches.map(batch => {
                            const isExpanded = expandedBatchId === batch.batchId;
                            return (
                                <motion.div
                                    key={batch.batchId}
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="bg-white rounded-[2.25rem] border border-slate-200/80 shadow-sm overflow-hidden transition-all"
                                >
                                    <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                        <div className="space-y-1.5 flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h4 className="text-lg font-black text-slate-800 capitalize">{batch.title}</h4>
                                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider not-italic ${categoryBadgeColor(batch.category)}`}>
                                                    {batch.category}
                                                </span>
                                                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-black uppercase tracking-wider not-italic">
                                                    {batch.targetLabel || `${batch.students.length} Student(s)`}
                                                </span>
                                            </div>

                                            {batch.reason && (
                                                <p className="text-xs font-semibold text-slate-500 not-italic">
                                                    Reason: {batch.reason}
                                                </p>
                                            )}

                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                Date: {new Date(batch.appliedDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} • Added by {batch.addedByName} ({batch.addedByRole})
                                            </p>
                                        </div>

                                        <div className="flex items-center gap-3 shrink-0 not-italic">
                                            <div className="text-right pr-2">
                                                <p className="text-xl font-black text-[#42A5F5]">
                                                    {formatMoney(batch.amountPerStudent)}
                                                    <span className="text-[10px] font-bold text-slate-400"> / student</span>
                                                </p>
                                                {batch.students.length > 1 && (
                                                    <p className="text-[10px] font-black text-slate-500 uppercase">
                                                        Total: {formatMoney(batch.totalBatchAmount)} ({batch.students.length} students)
                                                    </p>
                                                )}
                                            </div>

                                            <button
                                                onClick={() => setExpandedBatchId(isExpanded ? null : batch.batchId)}
                                                className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#42A5F5] text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                            >
                                                <span>Students ({batch.students.length})</span>
                                                <ChevronDown size={14} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                            </button>

                                            <button
                                                onClick={() => setDeleteTarget({
                                                    mode: 'batch',
                                                    id: batch.batchId,
                                                    label: batch.title,
                                                    subtext: `This will waive & remove ${formatMoney(batch.amountPerStudent)} from all ${batch.students.length} student(s) in this batch.`
                                                })}
                                                title="Revoke Entire Batch"
                                                className="p-2.5 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white transition-all"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* EXPANDABLE AFFECTED STUDENTS LIST (Individual Waive Support) */}
                                    <AnimatePresence>
                                        {isExpanded && (
                                            <motion.div
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: 'auto', opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                className="overflow-hidden border-t border-slate-100 bg-slate-50/70 not-italic"
                                            >
                                                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto">
                                                    {batch.students.map(stu => (
                                                        <div
                                                            key={stu.chargeId}
                                                            className="p-3 px-4 rounded-2xl bg-white border border-slate-200/70 flex items-center justify-between gap-2"
                                                        >
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-black text-slate-800 capitalize truncate">{stu.name}</p>
                                                                <p className="text-[10px] font-bold text-slate-400 uppercase">
                                                                    Class {stu.grade} • {stu.enrollmentNo}
                                                                </p>
                                                            </div>
                                                            <button
                                                                onClick={() => setDeleteTarget({
                                                                    mode: 'single',
                                                                    id: stu.chargeId,
                                                                    label: `${batch.title} — ${stu.name}`,
                                                                    subtext: `Remove ${formatMoney(stu.amount)} charge only from ${stu.name}'s account?`
                                                                })}
                                                                title="Waive for this student"
                                                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white text-[10px] font-black uppercase transition-all shrink-0"
                                                            >
                                                                Waive
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </motion.div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ================================================================= */}
            {/* CREATE EXTRA CHARGE / FINE MODAL                                  */}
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
                            className="relative z-10 w-full max-w-2xl max-h-[92vh] bg-white rounded-[2.5rem] shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
                        >
                            {/* Modal Header */}
                            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between shrink-0">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 rounded-2xl bg-blue-50 text-[#42A5F5]">
                                        <Sparkles size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-black text-slate-800">Add Extra Charge or Fine</h3>
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 not-italic">
                                            Instantly adds to student fee balance with reason breakdown
                                        </p>
                                    </div>
                                </div>
                                <button onClick={() => setShowModal(false)} className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:bg-rose-500 hover:text-white transition-all">
                                    <X size={18} />
                                </button>
                            </div>

                            {/* Modal Body */}
                            <div className="p-6 overflow-y-auto space-y-5 not-italic">

                                {/* STEP 1: TARGET SCOPE SELECTOR */}
                                {!lockedStudentInfo ? (
                                    <div>
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-2 block">
                                            1. Apply To (Choose Target)
                                        </label>
                                        <div className="grid grid-cols-3 gap-2.5">
                                            {[
                                                { id: 'STUDENTS', label: 'Specific Students', icon: Users },
                                                { id: 'CLASSES', label: 'Specific Class(es)', icon: Layers },
                                                { id: 'SCHOOL', label: 'Whole School', icon: School }
                                            ].map(t => {
                                                const Icon = t.icon;
                                                const active = targetType === t.id;
                                                return (
                                                    <button
                                                        key={t.id}
                                                        type="button"
                                                        onClick={() => setTargetType(t.id)}
                                                        className={`py-3 px-2 rounded-2xl border text-[11px] font-black uppercase tracking-wider flex flex-col items-center gap-1.5 transition-all ${
                                                            active
                                                                ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-md shadow-blue-500/20'
                                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#42A5F5]'
                                                        }`}
                                                    >
                                                        <Icon size={17} />
                                                        <span className="text-center leading-tight">{t.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-between">
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-[#42A5F5]">Selected Student</p>
                                            <p className="text-base font-black text-slate-800 capitalize">{lockedStudentInfo.name}</p>
                                            <p className="text-[11px] font-bold text-slate-500 uppercase">
                                                Class {lockedStudentInfo.grade} • ID: {lockedStudentInfo.enrollmentNo}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => { setLockedStudentInfo(null); setSelectedStudentIds([]); }}
                                            className="text-[10px] font-black uppercase text-slate-500 underline"
                                        >
                                            Change
                                        </button>
                                    </div>
                                )}

                                {/* MODE A: SPECIFIC STUDENTS (MULTI-SELECT FROM A CLASS) */}
                                {!lockedStudentInfo && targetType === 'STUDENTS' && (
                                    <div className="p-4 rounded-3xl bg-slate-50 border border-slate-200/80 space-y-3">
                                        <div className="flex flex-col sm:flex-row gap-2.5">
                                            <select
                                                value={activeClassForStudents}
                                                onChange={(e) => handleFetchClassStudents(e.target.value)}
                                                className="flex-1 p-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5]"
                                            >
                                                <option value="">Choose Class to pick student(s)...</option>
                                                {classes.map(c => <option key={c} value={c}>Class {c}</option>)}
                                            </select>

                                            {classStudents.length > 0 && (
                                                <input
                                                    type="text"
                                                    value={studentPickerSearch}
                                                    onChange={(e) => setStudentPickerSearch(e.target.value)}
                                                    placeholder="Filter student..."
                                                    className="flex-1 p-3 rounded-xl bg-white border border-slate-200 font-bold text-sm outline-none focus:border-[#42A5F5]"
                                                />
                                            )}
                                        </div>

                                        {loadingStudents ? (
                                            <p className="text-xs font-bold text-slate-400 text-center py-4">Loading students...</p>
                                        ) : classStudents.length > 0 ? (
                                            <>
                                                <div className="flex items-center justify-between px-1">
                                                    <span className="text-[11px] font-black text-[#42A5F5] uppercase tracking-wider">
                                                        {selectedStudentIds.length} Student(s) Selected
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={handleSelectAllVisibleStudents}
                                                        className="text-[11px] font-black uppercase text-slate-500 hover:text-[#42A5F5]"
                                                    >
                                                        {filteredPickerStudents.every(s => selectedStudentIds.includes(s._id)) ? 'Clear All' : 'Select All'}
                                                    </button>
                                                </div>

                                                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                                                    {filteredPickerStudents.map(stu => {
                                                        const checked = selectedStudentIds.includes(stu._id);
                                                        return (
                                                            <div
                                                                key={stu._id}
                                                                onClick={() => toggleStudentId(stu._id)}
                                                                className={`cursor-pointer p-3 rounded-xl border flex items-center justify-between transition-all ${
                                                                    checked
                                                                        ? 'bg-blue-50 border-[#42A5F5]'
                                                                        : 'bg-white border-slate-200/70 hover:border-blue-300'
                                                                }`}
                                                            >
                                                                <div className="flex items-center gap-3 min-w-0">
                                                                    {checked
                                                                        ? <CheckSquare size={18} className="text-[#42A5F5] shrink-0" />
                                                                        : <Square size={18} className="text-slate-300 shrink-0" />}
                                                                    <div className="min-w-0">
                                                                        <p className="text-xs font-black text-slate-800 capitalize truncate">{stu.name}</p>
                                                                        <p className="text-[10px] font-bold text-slate-400 uppercase">{stu.enrollmentNo}</p>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </>
                                        ) : activeClassForStudents ? (
                                            <p className="text-xs font-bold text-slate-400 text-center py-4">No active students in this class.</p>
                                        ) : null}
                                    </div>
                                )}

                                {/* MODE B: SPECIFIC CLASS(ES) (MULTI-CHIP SELECT) */}
                                {!lockedStudentInfo && targetType === 'CLASSES' && (
                                    <div className="p-4 rounded-3xl bg-slate-50 border border-slate-200/80 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[11px] font-black text-[#42A5F5] uppercase tracking-wider">
                                                Select 1 or More Classes ({selectedClasses.length} chosen)
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedClasses(selectedClasses.length === classes.length ? [] : [...classes])}
                                                className="text-[11px] font-black uppercase text-slate-500 hover:text-[#42A5F5]"
                                            >
                                                {selectedClasses.length === classes.length ? 'Clear All' : 'Select All'}
                                            </button>
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                            {classes.map(cls => {
                                                const active = selectedClasses.includes(cls);
                                                return (
                                                    <button
                                                        key={cls}
                                                        type="button"
                                                        onClick={() => toggleClassChip(cls)}
                                                        className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase border transition-all ${
                                                            active
                                                                ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-sm'
                                                                : 'bg-white text-slate-600 border-slate-200 hover:border-[#42A5F5]'
                                                        }`}
                                                    >
                                                        Class {cls}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* MODE C: WHOLE SCHOOL INFO */}
                                {!lockedStudentInfo && targetType === 'SCHOOL' && (
                                    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center gap-3 text-amber-800">
                                        <School size={22} className="shrink-0 text-amber-600" />
                                        <p className="text-xs font-bold leading-relaxed">
                                            This charge will be applied to <strong>all active students across every class</strong> for the current academic session.
                                        </p>
                                    </div>
                                )}

                                {/* QUICK PRESETS */}
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-2">
                                        Quick Presets (Optional)
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        {QUICK_PRESETS.map(p => (
                                            <button
                                                key={p.label}
                                                type="button"
                                                onClick={() => {
                                                    setTitle(p.title);
                                                    setCategory(p.category);
                                                    setAmount(p.amount);
                                                    setReason(p.reason);
                                                }}
                                                className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white text-[11px] font-black uppercase transition-all"
                                            >
                                                {p.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* CHARGE DETAILS */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                            Charge Title *
                                        </label>
                                        <input
                                            type="text"
                                            value={title}
                                            onChange={(e) => setTitle(e.target.value)}
                                            placeholder="e.g. ID Card Fee, Window Damage Fine"
                                            className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-800 outline-none focus:border-[#42A5F5]"
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                            Category
                                        </label>
                                        <select
                                            value={category}
                                            onChange={(e) => setCategory(e.target.value)}
                                            className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5]"
                                        >
                                            {CHARGE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                            Amount Per Student (₹) *
                                        </label>
                                        <div className="relative">
                                            <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-[#42A5F5]">₹</span>
                                            <input
                                                type="number"
                                                min="1"
                                                value={amount}
                                                onChange={(e) => setAmount(e.target.value)}
                                                placeholder="e.g. 100"
                                                className="w-full pl-9 pr-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-black text-sm text-slate-800 outline-none focus:border-[#42A5F5]"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                            Charge Date
                                        </label>
                                        <input
                                            type="date"
                                            value={appliedDate}
                                            onChange={(e) => setAppliedDate(e.target.value)}
                                            className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5]"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                        Reason / Details (Shown clearly to Student & Parents)
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={reason}
                                        onChange={(e) => setReason(e.target.value)}
                                        placeholder="e.g. Broke classroom desk on 28 Nov / Monthly ID card issue..."
                                        className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm text-slate-700 outline-none focus:border-[#42A5F5] resize-none"
                                    />
                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex gap-3 shrink-0 not-italic">
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => setShowModal(false)}
                                    className="flex-1 py-3.5 rounded-2xl bg-white border border-slate-200 text-slate-600 font-black uppercase text-xs tracking-wider"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={handleCreateCharge}
                                    className="flex-[2] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 disabled:opacity-40 text-white font-black uppercase text-xs tracking-widest shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                >
                                    {saving ? 'Applying...' : <><CheckCircle2 size={16} /> Apply Charge to Accounts</>}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ================================================================= */}
            {/* CUSTOM CENTERED BLURRED WAIVE / DELETE CONFIRMATION MODAL         */}
            {/* ================================================================= */}
            <AnimatePresence>
                {deleteTarget && (
                    <div className="fixed inset-0 z-[260] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => !deleting && setDeleteTarget(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />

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
                                {deleteTarget.mode === 'batch' ? 'Revoke Batch?' : 'Waive Charge?'}
                            </h3>

                            <p className="text-sm font-black text-rose-500 mt-2 capitalize">
                                {deleteTarget.label}
                            </p>

                            <p className="text-xs font-semibold text-slate-500 mt-3 leading-relaxed bg-slate-50 border border-slate-100 rounded-2xl p-3">
                                {deleteTarget.subtext}
                            </p>

                            <div className="flex gap-3 mt-7">
                                <button
                                    type="button"
                                    disabled={deleting}
                                    onClick={() => setDeleteTarget(null)}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-black uppercase tracking-widest text-xs transition-all active:scale-95"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={deleting}
                                    onClick={executeDelete}
                                    className="flex-1 py-3.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase tracking-widest text-xs shadow-lg shadow-rose-500/30 flex items-center justify-center gap-2 transition-all active:scale-95"
                                >
                                    {deleting ? (
                                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        'Yes, Remove'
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

export default ExtraCharges;