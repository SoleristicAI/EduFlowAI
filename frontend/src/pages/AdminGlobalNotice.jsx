import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Send, Users, GraduationCap, Globe, Check, AlertTriangle, X,
    Bus, UserCheck, Search, CheckSquare, Square, Sparkles, Megaphone, ShieldCheck
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';

const CATEGORIES = [
    { id: 'General', label: 'General', color: 'bg-blue-50 text-[#42A5F5] border-blue-200' },
    { id: 'Urgent', label: 'Urgent', color: 'bg-rose-50 text-rose-600 border-rose-200' },
    { id: 'Holiday', label: 'Holiday', color: 'bg-emerald-50 text-emerald-600 border-emerald-200' },
    { id: 'Exam', label: 'Exam', color: 'bg-amber-50 text-amber-600 border-amber-200' },
    { id: 'Event', label: 'Event', color: 'bg-indigo-50 text-indigo-600 border-indigo-200' },
    { id: 'Transport', label: 'Transport', color: 'bg-orange-50 text-orange-600 border-orange-200' },
    { id: 'Library', label: 'Library', color: 'bg-purple-50 text-purple-600 border-purple-200' }
];

const QUICK_TEMPLATES = [
    { label: 'Holiday Notice', title: 'School Holiday Announcement', category: 'Holiday', content: 'Dear Parents & Students,\n\nPlease be informed that the school will remain closed tomorrow. Regular classes will resume as per schedule.\n\nRegards,\nSchool Administration' },
    { label: 'PTM Invite', title: 'Parent-Teacher Meeting (PTM)', category: 'Event', content: 'Dear Parents,\n\nYou are cordially invited to attend the scheduled Parent-Teacher Meeting from 9:00 AM to 1:00 PM to discuss your ward\'s academic progress.\n\nRegards,\nPrincipal Office' },
    { label: 'Staff Meeting', title: 'Mandatory Staff Briefing', category: 'Urgent', content: 'All faculty and staff members are requested to assemble in the conference hall at 2:30 PM today for an important academic & operational briefing.' },
    { label: 'Bus Route Alert', title: 'Transport Timing Update', category: 'Transport', content: 'Attention Drivers & Transport Team,\n\nPlease ensure morning pickup starts 15 minutes early tomorrow and follow the updated highway diversion safely.' }
];

const ROLE_META = {
    teacher: { label: 'Teacher', badge: 'bg-emerald-100 text-emerald-700' },
    coordinator: { label: 'Coordinator', badge: 'bg-indigo-100 text-indigo-700' },
    finance: { label: 'Finance', badge: 'bg-blue-100 text-[#42A5F5]' },
    librarian: { label: 'Librarian', badge: 'bg-purple-100 text-purple-700' },
    transport_incharge: { label: 'Transport Incharge', badge: 'bg-amber-100 text-amber-700' },
    staff: { label: 'Campus Staff', badge: 'bg-slate-200 text-slate-700' },
    driver: { label: 'Bus Driver', badge: 'bg-orange-100 text-orange-700' }
};

const AdminGlobalNotice = () => {
    const navigate = useNavigate();

    // Meta Directories
    const [availableClasses, setAvailableClasses] = useState([]);
    const [staffList, setStaffList] = useState([]);
    const [driversList, setDriversList] = useState([]);

    // Primary Targeting Mode: 'all' | 'classes' | 'students' | 'staff' | 'drivers'
    const [targetMode, setTargetMode] = useState('all');

    // Mode: Classes
    const [selectedClasses, setSelectedClasses] = useState([]);

    // Mode: Specific Students (Supports picking 1/2/3+ students even across classes!)
    const [activeStudentClass, setActiveStudentClass] = useState('');
    const [classStudents, setClassStudents] = useState([]);
    const [loadingStudents, setLoadingStudents] = useState(false);
    const [studentSearch, setStudentSearch] = useState('');
    const [selectedStudentsMap, setSelectedStudentsMap] = useState({}); // { [id]: { _id, name, grade, enrollmentNo } }

    // Mode: Staff (Teachers + Librarian + Transport Incharge + Finance)
    const [staffSubMode, setStaffSubMode] = useState('all'); // 'all' | 'specific'
    const [staffRoleFilter, setStaffRoleFilter] = useState('ALL');
    const [staffSearch, setStaffSearch] = useState('');
    const [selectedStaffIds, setSelectedStaffIds] = useState([]);

    // Mode: Drivers
    const [driverSubMode, setDriverSubMode] = useState('all'); // 'all' | 'specific'
    const [driverSearch, setDriverSearch] = useState('');
    const [selectedDriverIds, setSelectedDriverIds] = useState([]);

    // Notice Content
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [category, setCategory] = useState('General');

    // UI States
    const [loading, setLoading] = useState(false);
    const [showConfirmation, setShowConfirmation] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3400);
    };

    useEffect(() => {
        window.scrollTo(0, 0);
        const fetchMeta = async () => {
            try {
                const [classRes, staffRes, driverRes] = await Promise.all([
                    API.get('/notices/meta/classes'),
                    API.get('/notices/meta/staff'),
                    API.get('/notices/meta/drivers')
                ]);
                setAvailableClasses(classRes.data || []);
                setStaffList(staffRes.data || []);
                setDriversList(driverRes.data || []);
            } catch (err) {
                console.error('Meta Sync Error', err);
            }
        };
        fetchMeta();
    }, []);

    // Load students when a class is chosen in Specific Students mode
    const handleStudentClassChange = async (grade) => {
        setActiveStudentClass(grade);
        setStudentSearch('');
        if (!grade) return setClassStudents([]);
        try {
            setLoadingStudents(true);
            const { data } = await API.get(`/notices/meta/students/${encodeURIComponent(grade)}`);
            setClassStudents(data || []);
        } catch (_) {
            setClassStudents([]);
        } finally {
            setLoadingStudents(false);
        }
    };

    const toggleClass = (cls) => {
        setSelectedClasses(prev => prev.includes(cls) ? prev.filter(c => c !== cls) : [...prev, cls]);
    };

    const toggleStudent = (stu) => {
        setSelectedStudentsMap(prev => {
            const copy = { ...prev };
            if (copy[stu._id]) delete copy[stu._id];
            else copy[stu._id] = stu;
            return copy;
        });
    };

    const toggleStaffId = (id) => {
        setSelectedStaffIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const toggleDriverId = (id) => {
        setSelectedDriverIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    // Filtered Lists
    const filteredClassStudents = useMemo(() => {
        const q = studentSearch.toLowerCase().trim();
        if (!q) return classStudents;
        return classStudents.filter(s =>
            s.name?.toLowerCase().includes(q) ||
            s.enrollmentNo?.toLowerCase().includes(q)
        );
    }, [classStudents, studentSearch]);

    const filteredStaff = useMemo(() => {
        const q = staffSearch.toLowerCase().trim();
        return staffList.filter(m => {
            const matchRole = staffRoleFilter === 'ALL' || m.role === staffRoleFilter;
            if (!q) return matchRole;
            const roleLabel = ROLE_META[m.role]?.label || m.role || '';
            return matchRole && (
                m.name?.toLowerCase().includes(q) ||
                roleLabel.toLowerCase().includes(q) ||
                m.assignedClass?.toLowerCase().includes(q)
            );
        });
    }, [staffList, staffRoleFilter, staffSearch]);

    const filteredDrivers = useMemo(() => {
        const q = driverSearch.toLowerCase().trim();
        if (!q) return driversList;
        return driversList.filter(d =>
            d.name?.toLowerCase().includes(q) ||
            d.phone?.toLowerCase().includes(q) ||
            d.customId?.toLowerCase().includes(q)
        );
    }, [driversList, driverSearch]);

    const selectedStudentsList = useMemo(() => Object.values(selectedStudentsMap), [selectedStudentsMap]);

    // Build Clean Payload & Human-Readable Recipient Summary
    const buildBroadcastPayload = () => {
        if (targetMode === 'all') {
            return {
                audience: 'all',
                targetGrade: 'All',
                targetUsers: [],
                targetSummary: 'Everyone (All Campus)'
            };
        }

        if (targetMode === 'classes') {
            const isAll = availableClasses.length > 0 && selectedClasses.length === availableClasses.length;
            const summary = isAll
                ? 'All Classes'
                : selectedClasses.length <= 3
                    ? selectedClasses.map(c => `Class ${c}`).join(', ')
                    : `${selectedClasses.length} Selected Classes`;
            return {
                audience: 'specific_grade',
                targetGrade: isAll ? 'All' : selectedClasses,
                targetUsers: [],
                targetSummary: summary
            };
        }

        if (targetMode === 'students') {
            const ids = selectedStudentsList.map(s => s._id);
            const summary = selectedStudentsList.length === 1
                ? `${selectedStudentsList[0].name} (Class ${selectedStudentsList[0].grade})`
                : selectedStudentsList.length <= 3
                    ? `${selectedStudentsList.length} Students: ${selectedStudentsList.map(s => s.name).join(', ')}`
                    : `${selectedStudentsList.length} Selected Students`;
            return {
                audience: 'specific_students',
                targetGrade: 'All',
                targetUsers: ids,
                targetSummary: summary
            };
        }

        if (targetMode === 'staff') {
            if (staffSubMode === 'all') {
                return {
                    audience: 'teachers',
                    targetGrade: 'All',
                    targetUsers: [],
                    targetSummary: 'All Staff (Teachers, Librarian, Transport & Finance)'
                };
            }
            const chosen = staffList.filter(m => selectedStaffIds.includes(m._id));
            const summary = chosen.length === 1
                ? `${chosen[0].name} (${ROLE_META[chosen[0].role]?.label || chosen[0].role})`
                : chosen.length <= 2
                    ? chosen.map(m => `${m.name} (${ROLE_META[m.role]?.label || m.role})`).join(', ')
                    : `${chosen.length} Selected Staff Members`;
            return {
                audience: 'specific_staff',
                targetGrade: 'All',
                targetUsers: selectedStaffIds,
                targetSummary: summary
            };
        }

        // targetMode === 'drivers'
        if (driverSubMode === 'all') {
            return {
                audience: 'drivers',
                targetGrade: 'All',
                targetUsers: [],
                targetSummary: 'All Bus Drivers'
            };
        }
        const chosenDrivers = driversList.filter(d => selectedDriverIds.includes(d._id));
        const summary = chosenDrivers.length === 1
            ? `Driver: ${chosenDrivers[0].name}`
            : chosenDrivers.length <= 2
                ? `Drivers: ${chosenDrivers.map(d => d.name).join(', ')}`
                : `${chosenDrivers.length} Selected Drivers`;
        return {
            audience: 'specific_drivers',
            targetGrade: 'All',
            targetUsers: selectedDriverIds,
            targetSummary: summary
        };
    };

    const currentPayload = buildBroadcastPayload();

    const handleReviewClick = (e) => {
        e.preventDefault();
        if (!title.trim() || !content.trim()) {
            return triggerToast('Please enter both Notice Title and Message! ⚠️', 'error');
        }
        if (targetMode === 'classes' && selectedClasses.length === 0) {
            return triggerToast('Please select at least one class! ⚠️', 'error');
        }
        if (targetMode === 'students' && selectedStudentsList.length === 0) {
            return triggerToast('Please select at least one student! ⚠️', 'error');
        }
        if (targetMode === 'staff' && staffSubMode === 'specific' && selectedStaffIds.length === 0) {
            return triggerToast('Please select at least one staff member! ⚠️', 'error');
        }
        if (targetMode === 'drivers' && driverSubMode === 'specific' && selectedDriverIds.length === 0) {
            return triggerToast('Please select at least one driver! ⚠️', 'error');
        }
        setShowConfirmation(true);
    };

    const confirmBroadcast = async () => {
        setShowConfirmation(false);
        setLoading(true);
        try {
            await API.post('/notices/create', {
                title: title.trim(),
                content: content.trim(),
                category,
                ...currentPayload
            });
            triggerToast('Notice published & delivered! 🚀', 'success');
            setTimeout(() => navigate('/notice-feed'), 1300);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to publish notice ❌', 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-28 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* ==================== CENTERED BLURRED CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {showConfirmation && (
                    <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setShowConfirmation(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 18, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 18, opacity: 0 }}
                            className="relative z-10 w-full max-w-md bg-white dark:bg-[#131C31] p-7 rounded-[2.5rem] shadow-2xl border border-slate-200 dark:border-slate-700"
                        >
                            <button
                                type="button"
                                onClick={() => setShowConfirmation(false)}
                                className="absolute top-6 right-6 p-2 bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-500 rounded-xl transition-colors"
                            >
                                <X size={18} />
                            </button>

                            <div className="w-16 h-16 bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] rounded-2xl flex items-center justify-center mx-auto mb-5">
                                <Send size={28} />
                            </div>

                            <h3 className="text-xl font-black text-center text-slate-800 dark:text-white">
                                Confirm Notice Broadcast
                            </h3>

                            <div className="mt-4 p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-2.5 text-xs">
                                <div className="flex items-start justify-between gap-3">
                                    <span className="font-bold text-slate-400 uppercase shrink-0">Recipient</span>
                                    <span className="font-black text-[#42A5F5] text-right">{currentPayload.targetSummary}</span>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                    <span className="font-bold text-slate-400 uppercase">Category</span>
                                    <span className="font-black text-slate-700 dark:text-slate-200">{category}</span>
                                </div>
                                <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
                                    <p className="font-black text-slate-800 dark:text-white text-sm truncate">{title}</p>
                                    <p className="text-slate-500 dark:text-slate-400 font-semibold mt-1 line-clamp-2">{content}</p>
                                </div>
                            </div>

                            <div className="flex gap-3 mt-6">
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmation(false)}
                                    className="flex-1 py-3.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-2xl font-black uppercase text-xs tracking-wider"
                                >
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    onClick={confirmBroadcast}
                                    className="flex-[1.5] py-3.5 bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white rounded-2xl font-black uppercase text-xs tracking-wider shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                >
                                    Publish Now <Send size={14} />
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== CURVED BLUE HEADER ==================== */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[3.5rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-500/40 to-transparent pointer-events-none" />
                <div className="max-w-5xl mx-auto flex items-center justify-between gap-4 relative z-10">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all"
                        >
                            <ArrowLeft size={22} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-4xl font-black italic tracking-tight">
                                Publish Notice
                            </h1>
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-blue-100 mt-0.5 flex items-center gap-1.5">
                                <ShieldCheck size={13} /> Targeted Campus Broadcast Center
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => navigate('/notice-feed')}
                        className="px-4 py-2.5 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 active:scale-95 transition-all"
                    >
                        <Megaphone size={15} />
                        <span className="hidden sm:inline">Notice Board</span>
                    </button>
                </div>
            </div>

            {/* ==================== MAIN COMPOSER ==================== */}
            <div className="max-w-5xl mx-auto px-4 md:px-8 -mt-14 relative z-20">
                <form onSubmit={handleReviewClick} className="space-y-6">

                    {/* STEP 1: TARGET AUDIENCE SELECTOR (5 SMART MODES) */}
                    <div className="bg-white dark:bg-[#131C31] p-6 md:p-7 rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h2 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                    1. Select Target Audience
                                </h2>
                                <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                    Send globally, class-wise, to specific students, staff (incl. librarian & transport), or drivers.
                                </p>
                            </div>
                            <span className="px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[11px] font-black">
                                To: {currentPayload.targetSummary}
                            </span>
                        </div>

                        {/* 5 Mode Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                            {[
                                { id: 'all', label: 'All Campus', sub: 'Everyone', icon: Globe },
                                { id: 'classes', label: 'Classes', sub: '1 / Multi / All', icon: GraduationCap },
                                { id: 'students', label: 'Students', sub: 'Pick Specific', icon: UserCheck },
                                { id: 'staff', label: 'Staff & Faculty', sub: 'Teachers / Lib / Bus', icon: Users },
                                { id: 'drivers', label: 'Drivers', sub: 'All or Specific', icon: Bus }
                            ].map(mode => {
                                const Icon = mode.icon;
                                const active = targetMode === mode.id;
                                return (
                                    <button
                                        key={mode.id}
                                        type="button"
                                        onClick={() => setTargetMode(mode.id)}
                                        className={`p-4 rounded-2xl border-2 text-left flex flex-col gap-1.5 transition-all active:scale-95 ${
                                            active
                                                ? 'bg-[#42A5F5] border-[#42A5F5] text-white shadow-lg shadow-blue-500/25'
                                                : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        <Icon size={20} className={active ? 'text-white' : 'text-[#42A5F5]'} />
                                        <span className="text-xs font-black uppercase tracking-wider leading-tight mt-1">
                                            {mode.label}
                                        </span>
                                        <span className={`text-[10px] font-bold ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                                            {mode.sub}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* ==================== MODE: CLASSES PICKER ==================== */}
                        {targetMode === 'classes' && (
                            <motion.div
                                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                                className="p-5 rounded-3xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-3"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-black uppercase tracking-wider text-[#42A5F5]">
                                        Choose Classes ({selectedClasses.length} / {availableClasses.length} Selected)
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedClasses(selectedClasses.length === availableClasses.length ? [] : [...availableClasses])}
                                        className="text-xs font-black uppercase text-slate-500 hover:text-[#42A5F5]"
                                    >
                                        {selectedClasses.length === availableClasses.length ? 'Clear All' : 'Select All Classes'}
                                    </button>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    {availableClasses.map(cls => {
                                        const active = selectedClasses.includes(cls);
                                        return (
                                            <button
                                                key={cls}
                                                type="button"
                                                onClick={() => toggleClass(cls)}
                                                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase border transition-all flex items-center gap-1.5 ${
                                                    active
                                                        ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-sm'
                                                        : 'bg-white dark:bg-[#131C31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                                }`}
                                            >
                                                {active && <Check size={13} />}
                                                <span>Class {cls}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </motion.div>
                        )}

                        {/* ==================== MODE: SPECIFIC STUDENTS PICKER ==================== */}
                        {targetMode === 'students' && (
                            <motion.div
                                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                                className="p-5 rounded-3xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-4"
                            >
                                {/* Selected Students Chips (Persists even if you switch class!) */}
                                {selectedStudentsList.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-600">
                                                Selected Students ({selectedStudentsList.length})
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedStudentsMap({})}
                                                className="text-[11px] font-black uppercase text-rose-500 hover:underline"
                                            >
                                                Clear Selected
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {selectedStudentsList.map(stu => (
                                                <span
                                                    key={stu._id}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#42A5F5] text-white text-xs font-black"
                                                >
                                                    <span className="capitalize">{stu.name}</span>
                                                    <span className="text-[10px] opacity-80">({stu.grade})</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleStudent(stu)}
                                                        className="ml-0.5 hover:bg-white/20 rounded-full p-0.5"
                                                    >
                                                        <X size={12} />
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Class Dropdown + Student Search */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <select
                                        value={activeStudentClass}
                                        onChange={(e) => handleStudentClassChange(e.target.value)}
                                        className="p-3.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5]"
                                    >
                                        <option value="">Choose Class to pick students...</option>
                                        {availableClasses.map(c => <option key={c} value={c}>Class {c}</option>)}
                                    </select>

                                    <div className="relative">
                                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            disabled={!activeStudentClass}
                                            value={studentSearch}
                                            onChange={(e) => setStudentSearch(e.target.value)}
                                            placeholder="Search student name or ID..."
                                            className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5] disabled:opacity-45"
                                        />
                                    </div>
                                </div>

                                {loadingStudents ? (
                                    <p className="text-xs font-bold text-slate-400 text-center py-4">Loading students...</p>
                                ) : classStudents.length > 0 ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                                        {filteredClassStudents.map(stu => {
                                            const checked = Boolean(selectedStudentsMap[stu._id]);
                                            return (
                                                <div
                                                    key={stu._id}
                                                    onClick={() => toggleStudent(stu)}
                                                    className={`cursor-pointer p-3 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                                                        checked
                                                            ? 'bg-blue-50 dark:bg-blue-500/15 border-[#42A5F5]'
                                                            : 'bg-white dark:bg-[#131C31] border-slate-200/70 dark:border-slate-700 hover:border-blue-300'
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        {checked
                                                            ? <CheckSquare size={18} className="text-[#42A5F5] shrink-0" />
                                                            : <Square size={18} className="text-slate-300 shrink-0" />}
                                                        <div className="min-w-0">
                                                            <p className="text-xs font-black text-slate-800 dark:text-white capitalize truncate">
                                                                {stu.name}
                                                            </p>
                                                            <p className="text-[10px] font-bold text-slate-400 uppercase">
                                                                {stu.enrollmentNo || 'N/A'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : activeStudentClass ? (
                                    <p className="text-xs font-bold text-slate-400 text-center py-4">No active students in Class {activeStudentClass}.</p>
                                ) : null}
                            </motion.div>
                        )}

                        {/* ==================== MODE: STAFF & FACULTY PICKER (Teachers + Librarian + Transport + Finance) ==================== */}
                        {targetMode === 'staff' && (
                            <motion.div
                                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                                className="p-5 rounded-3xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-4"
                            >
                                {/* All Staff vs Pick Specific Toggle */}
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setStaffSubMode('all')}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                staffSubMode === 'all'
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'bg-white dark:bg-[#131C31] text-slate-500 border border-slate-200 dark:border-slate-700'
                                            }`}
                                        >
                                            All Staff ({staffList.length})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setStaffSubMode('specific')}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                staffSubMode === 'specific'
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'bg-white dark:bg-[#131C31] text-slate-500 border border-slate-200 dark:border-slate-700'
                                            }`}
                                        >
                                            Pick Specific ({selectedStaffIds.length})
                                        </button>
                                    </div>

                                    {staffSubMode === 'all' && (
                                        <span className="text-[11px] font-bold text-slate-400">
                                            Includes Teachers, Librarian, Transport Incharge & Finance Office
                                        </span>
                                    )}
                                </div>

                                {staffSubMode === 'specific' && (
                                    <>
                                        {/* Role Filter Pills + Search */}
                                        <div className="flex flex-col sm:flex-row gap-2.5">
                                            <div className="relative flex-1">
                                                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                                <input
                                                    type="text"
                                                    value={staffSearch}
                                                    onChange={(e) => setStaffSearch(e.target.value)}
                                                    placeholder="Search teacher, librarian, transport incharge..."
                                                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                                />
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {[
                                                    { id: 'ALL', label: 'All' },
                                                    { id: 'teacher', label: 'Teachers' },
                                                    { id: 'coordinator', label: 'Coordinators' },
                                                    { id: 'librarian', label: 'Librarian' },
                                                    { id: 'transport_incharge', label: 'Transport' },
                                                    { id: 'finance', label: 'Finance' }
                                                ].map(r => (
                                                    <button
                                                        key={r.id}
                                                        type="button"
                                                        onClick={() => setStaffRoleFilter(r.id)}
                                                        className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                                                            staffRoleFilter === r.id
                                                                ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900'
                                                                : 'bg-white dark:bg-[#131C31] text-slate-500 border border-slate-200 dark:border-slate-700'
                                                        }`}
                                                    >
                                                        {r.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Staff Multi-Select List with Role Badges */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                                            {filteredStaff.length === 0 ? (
                                                <p className="col-span-full text-xs font-bold text-slate-400 text-center py-6">
                                                    No staff members found in this filter.
                                                </p>
                                            ) : filteredStaff.map(member => {
                                                const checked = selectedStaffIds.includes(member._id);
                                                const rMeta = ROLE_META[member.role] || ROLE_META.staff;
                                                return (
                                                    <div
                                                        key={member._id}
                                                        onClick={() => toggleStaffId(member._id)}
                                                        className={`cursor-pointer p-3 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                                                            checked
                                                                ? 'bg-blue-50 dark:bg-blue-500/15 border-[#42A5F5]'
                                                                : 'bg-white dark:bg-[#131C31] border-slate-200/70 dark:border-slate-700 hover:border-blue-300'
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            {checked
                                                                ? <CheckSquare size={18} className="text-[#42A5F5] shrink-0" />
                                                                : <Square size={18} className="text-slate-300 shrink-0" />}
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-black text-slate-800 dark:text-white capitalize truncate">
                                                                    {member.name}
                                                                </p>
                                                                <p className="text-[10px] font-bold text-slate-400 truncate">
                                                                    {member.assignedClass ? `Class Teacher: ${member.assignedClass}` : (member.employeeId || member.customId || 'Staff')}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider shrink-0 ${rMeta.badge}`}>
                                                            {rMeta.label}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </>
                                )}
                            </motion.div>
                        )}

                        {/* ==================== MODE: DRIVERS PICKER ==================== */}
                        {targetMode === 'drivers' && (
                            <motion.div
                                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                                className="p-5 rounded-3xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setDriverSubMode('all')}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                driverSubMode === 'all'
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'bg-white dark:bg-[#131C31] text-slate-500 border border-slate-200 dark:border-slate-700'
                                            }`}
                                        >
                                            All Drivers ({driversList.length})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDriverSubMode('specific')}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                driverSubMode === 'specific'
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'bg-white dark:bg-[#131C31] text-slate-500 border border-slate-200 dark:border-slate-700'
                                            }`}
                                        >
                                            Pick Specific ({selectedDriverIds.length})
                                        </button>
                                    </div>
                                </div>

                                {driverSubMode === 'specific' && (
                                    <>
                                        <div className="relative">
                                            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                            <input
                                                type="text"
                                                value={driverSearch}
                                                onChange={(e) => setDriverSearch(e.target.value)}
                                                placeholder="Search driver name, ID or phone..."
                                                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                                            {filteredDrivers.length === 0 ? (
                                                <p className="col-span-full text-xs font-bold text-slate-400 text-center py-6">
                                                    No bus drivers found.
                                                </p>
                                            ) : filteredDrivers.map(drv => {
                                                const checked = selectedDriverIds.includes(drv._id);
                                                return (
                                                    <div
                                                        key={drv._id}
                                                        onClick={() => toggleDriverId(drv._id)}
                                                        className={`cursor-pointer p-3 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                                                            checked
                                                                ? 'bg-orange-50 dark:bg-orange-500/15 border-orange-400'
                                                                : 'bg-white dark:bg-[#131C31] border-slate-200/70 dark:border-slate-700 hover:border-orange-300'
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            {checked
                                                                ? <CheckSquare size={18} className="text-orange-500 shrink-0" />
                                                                : <Square size={18} className="text-slate-300 shrink-0" />}
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-black text-slate-800 dark:text-white capitalize truncate">
                                                                    {drv.name}
                                                                </p>
                                                                <p className="text-[10px] font-bold text-slate-400">
                                                                    {drv.phone || drv.customId || 'Driver'}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <span className="px-2 py-0.5 rounded-lg bg-orange-100 text-orange-700 text-[9px] font-black uppercase shrink-0">
                                                            Driver
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </>
                                )}
                            </motion.div>
                        )}
                    </div>

                    {/* STEP 2: NOTICE CATEGORY, QUICK TEMPLATES & CONTENT */}
                    <div className="bg-white dark:bg-[#131C31] p-6 md:p-7 rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                2. Compose Announcement
                            </h2>
                            <div className="flex flex-wrap gap-1.5">
                                {QUICK_TEMPLATES.map(tpl => (
                                    <button
                                        key={tpl.label}
                                        type="button"
                                        onClick={() => {
                                            setTitle(tpl.title);
                                            setCategory(tpl.category);
                                            setContent(tpl.content);
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all"
                                    >
                                        <Sparkles size={11} /> {tpl.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Category Pills */}
                        <div className="flex flex-wrap gap-2">
                            {CATEGORIES.map(c => {
                                const active = category === c.id;
                                return (
                                    <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => setCategory(c.id)}
                                        className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
                                            active
                                                ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-sm'
                                                : 'bg-slate-50 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        {c.label}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Title Input */}
                        <div>
                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                Notice Title *
                            </label>
                            <input
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="e.g. URGENT: Winter Timings Update / School Holiday"
                                className="w-full p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-black text-slate-800 dark:text-white outline-none focus:border-[#42A5F5] transition-all"
                                required
                            />
                        </div>

                        {/* Message Content */}
                        <div>
                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-1.5 block">
                                Full Announcement Message *
                            </label>
                            <textarea
                                rows="6"
                                value={content}
                                onChange={(e) => setContent(e.target.value)}
                                placeholder="Write clear instructions, dates, timings, or details here..."
                                className="w-full p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 leading-relaxed outline-none focus:border-[#42A5F5] transition-all resize-none"
                                required
                            />
                        </div>

                        {/* Publish Button */}
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-4.5 py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white font-black uppercase text-xs tracking-[0.18em] shadow-xl shadow-blue-500/25 flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                        >
                            {loading ? 'Broadcasting...' : <>Review & Publish Notice <Send size={16} /></>}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AdminGlobalNotice;