import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Send, GraduationCap, UserCheck, Check, CheckSquare,
    Square, Search, Sparkles, Megaphone, X, Users, ShieldCheck
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';

const TEACHER_CATEGORIES = [
    { id: 'General', label: 'General' },
    { id: 'Exam', label: 'Exam / Test' },
    { id: 'Urgent', label: 'Urgent' },
    { id: 'Event', label: 'Activity / Event' },
    { id: 'Holiday', label: 'Holiday' }
];

const QUICK_TEMPLATES = [
    {
        label: 'Class Test',
        title: 'Upcoming Class Test Reminder',
        category: 'Exam',
        content: 'Dear Students,\n\nA class test will be conducted tomorrow on the recently completed chapters. Please revise your notes and bring your test notebooks.'
    },
    {
        label: 'Notebook Check',
        title: 'Homework & Notebook Submission',
        category: 'General',
        content: 'All students are informed to complete their pending classwork and homework notebooks and submit them tomorrow morning for checking.'
    },
    {
        label: 'Faculty Briefing',
        title: 'Academic Coordination Update',
        category: 'Urgent',
        content: 'Dear Faculty Members,\n\nPlease assemble in the staffroom during recess for a short academic coordination briefing regarding attendance registers and syllabus tracking.'
    },
    {
        label: 'Admin Report',
        title: 'Daily Campus Operations Update',
        category: 'General',
        content: 'Respected Principal / Admin,\n\nSharing today\'s campus academic and staff arrangement summary for your review and kind approval.'
    }
];

const TeacherNotices = () => {
    const navigate = useNavigate();
    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const userRole = (currentUser?.role || '').toLowerCase();
    const isCoordinator = userRole === 'coordinator';
    const teacherAssignedClass = currentUser?.assignedClass || '';

    // Meta & Targeting States
    const [classes, setClasses] = useState([]);
    const [teachersList, setTeachersList] = useState([]);
    const [targetMode, setTargetMode] = useState('classes'); // 'classes' | 'students' | 'teachers' | 'admin'
    const [selectedClasses, setSelectedClasses] = useState([]);

    // Specific Students Mode
    const [activeStudentClass, setActiveStudentClass] = useState('');
    const [classStudents, setClassStudents] = useState([]);
    const [loadingStudents, setLoadingStudents] = useState(false);
    const [studentSearch, setStudentSearch] = useState('');
    const [selectedStudentsMap, setSelectedStudentsMap] = useState({});

    // Coordinator -> Teachers Mode
    const [teacherSubMode, setTeacherSubMode] = useState('all'); // 'all' | 'specific'
    const [teacherSearch, setTeacherSearch] = useState('');
    const [selectedTeacherIds, setSelectedTeacherIds] = useState([]);

    // Notice Content States
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [category, setCategory] = useState('General');

    // UI States
    const [loading, setLoading] = useState(false);
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
    };

    useEffect(() => {
        const fetchMeta = async () => {
            try {
                const calls = [API.get('/notices/meta/classes')];
                if (isCoordinator) calls.push(API.get('/notices/meta/teachers'));

                const [classRes, teachersRes] = await Promise.all(calls);
                const list = Array.isArray(classRes.data) ? classRes.data : [];
                setClasses(list);

                if (teachersRes?.data) {
                    const onlyTeachers = (Array.isArray(teachersRes.data) ? teachersRes.data : []).filter(
                        (t) => t.role === 'teacher' && t._id !== currentUser._id
                    );
                    setTeachersList(onlyTeachers);
                }

                if (teacherAssignedClass) {
                    const matched = list.find(
                        c => String(c).trim().toLowerCase() === String(teacherAssignedClass).trim().toLowerCase()
                    );
                    if (matched) setSelectedClasses([matched]);
                }
            } catch (err) {
                console.error('Meta Fetch Error:', err);
                triggerToast('Failed to load recipients ❌', 'error');
            }
        };
        fetchMeta();
    }, [teacherAssignedClass, isCoordinator, currentUser._id]);

    const handleStudentClassChange = async (grade) => {
        setActiveStudentClass(grade);
        setStudentSearch('');
        if (!grade) return setClassStudents([]);
        try {
            setLoadingStudents(true);
            const { data } = await API.get(`/notices/meta/students/${encodeURIComponent(grade)}`);
            setClassStudents(Array.isArray(data) ? data : []);
        } catch (_) {
            setClassStudents([]);
        } finally {
            setLoadingStudents(false);
        }
    };

    const toggleClass = (cls) => {
        setSelectedClasses(prev =>
            prev.includes(cls) ? prev.filter(c => c !== cls) : [...prev, cls]
        );
    };

    const toggleStudent = (stu) => {
        setSelectedStudentsMap(prev => {
            const copy = { ...prev };
            if (copy[stu._id]) delete copy[stu._id];
            else copy[stu._id] = stu;
            return copy;
        });
    };

    const toggleTeacherId = (id) => {
        setSelectedTeacherIds(prev =>
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        );
    };

    const selectedStudentsList = useMemo(
        () => Object.values(selectedStudentsMap),
        [selectedStudentsMap]
    );

    const filteredClassStudents = useMemo(() => {
        const q = studentSearch.toLowerCase().trim();
        if (!q) return classStudents;
        return classStudents.filter(s =>
            s.name?.toLowerCase().includes(q) ||
            s.enrollmentNo?.toLowerCase().includes(q)
        );
    }, [classStudents, studentSearch]);

    const filteredTeachers = useMemo(() => {
        const q = teacherSearch.toLowerCase().trim();
        if (!q) return teachersList;
        return teachersList.filter(t =>
            t.name?.toLowerCase().includes(q) ||
            t.employeeId?.toLowerCase().includes(q) ||
            t.assignedClass?.toLowerCase().includes(q)
        );
    }, [teachersList, teacherSearch]);

    const buildPayload = () => {
        if (targetMode === 'classes') {
            const isAll = classes.length > 0 && selectedClasses.length === classes.length;
            const summary = isAll
                ? 'All Classes'
                : selectedClasses.length === 0
                    ? 'No class selected'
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
            const summary = selectedStudentsList.length === 0
                ? 'No student selected'
                : selectedStudentsList.length === 1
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

        if (targetMode === 'teachers') {
            if (teacherSubMode === 'all') {
                return {
                    audience: 'specific_staff',
                    targetGrade: 'All',
                    targetUsers: teachersList.map(t => t._id),
                    targetSummary: `All Teachers (${teachersList.length})`
                };
            }
            const chosen = teachersList.filter(t => selectedTeacherIds.includes(t._id));
            const summary = chosen.length === 0
                ? 'No teacher selected'
                : chosen.length === 1
                    ? `${chosen[0].name} (Teacher)`
                    : chosen.length <= 3
                        ? `Teachers: ${chosen.map(t => t.name).join(', ')}`
                        : `${chosen.length} Selected Teachers`;

            return {
                audience: 'specific_staff',
                targetGrade: 'All',
                targetUsers: selectedTeacherIds,
                targetSummary: summary
            };
        }

        // targetMode === 'admin' (Direct private notice to School Admin / Principal)
        return {
            audience: 'direct_admin',
            targetGrade: 'All',
            targetUsers: [],
            targetSummary: 'Principal / School Admin (Direct)'
        };
    };

    const currentPayload = buildPayload();

    const handleReviewClick = (e) => {
        e.preventDefault();
        if (!title.trim() || !content.trim()) {
            return triggerToast('Please enter both Subject and Notice Message! ⚠️', 'error');
        }
        if (targetMode === 'classes' && selectedClasses.length === 0) {
            return triggerToast('Please select at least one target class! ⚠️', 'error');
        }
        if (targetMode === 'students' && selectedStudentsList.length === 0) {
            return triggerToast('Please select at least one student! ⚠️', 'error');
        }
        if (targetMode === 'teachers') {
            if (teacherSubMode === 'all' && teachersList.length === 0) {
                return triggerToast('No teachers found in school directory! ⚠️', 'error');
            }
            if (teacherSubMode === 'specific' && selectedTeacherIds.length === 0) {
                return triggerToast('Please select at least one teacher! ⚠️', 'error');
            }
        }
        setShowConfirmModal(true);
    };

    const confirmAndSend = async () => {
        setShowConfirmModal(false);
        setLoading(true);
        try {
            await API.post('/notices/create', {
                title: title.trim(),
                content: content.trim(),
                category,
                ...currentPayload
            });
            triggerToast('Notice published successfully! 📡', 'success');
            setTimeout(() => navigate('/notice-feed'), 1300);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to post notice ❌', 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#F4F7FB] pb-28 font-sans text-slate-800 overflow-x-hidden overscroll-none fixed inset-0 overflow-y-auto">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* ==================== CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {showConfirmModal && (
                    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setShowConfirmModal(false)}
                            className="absolute inset-0 bg-slate-950/65 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 18, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 18, opacity: 0 }}
                            className="relative z-10 w-full max-w-md bg-white p-7 rounded-[2.5rem] shadow-2xl border border-slate-200"
                        >
                            <button
                                type="button"
                                onClick={() => setShowConfirmModal(false)}
                                className="absolute top-6 right-6 p-2 bg-slate-100 text-slate-400 hover:text-rose-500 rounded-xl transition-colors"
                            >
                                <X size={18} />
                            </button>

                            <div className="w-16 h-16 bg-blue-50 text-[#42A5F5] rounded-2xl flex items-center justify-center mx-auto mb-4">
                                <Send size={26} />
                            </div>

                            <h3 className="text-xl font-black text-center text-slate-800">
                                Confirm Notice Send?
                            </h3>

                            <div className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-2 text-xs">
                                <div className="flex items-start justify-between gap-3">
                                    <span className="font-bold text-slate-400 uppercase shrink-0">To</span>
                                    <span className="font-black text-[#42A5F5] text-right">{currentPayload.targetSummary}</span>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                    <span className="font-bold text-slate-400 uppercase">Category</span>
                                    <span className="font-black text-slate-700">{category}</span>
                                </div>
                                <div className="pt-2 border-t border-slate-200/70">
                                    <p className="font-black text-slate-800 text-sm truncate">{title}</p>
                                    <p className="text-slate-500 font-semibold mt-1 line-clamp-2">{content}</p>
                                </div>
                            </div>

                            <div className="flex gap-3 mt-6">
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmModal(false)}
                                    className="flex-1 py-3.5 bg-slate-100 text-slate-600 rounded-2xl font-black uppercase text-xs tracking-wider"
                                >
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    onClick={confirmAndSend}
                                    className="flex-[1.5] py-3.5 bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white rounded-2xl font-black uppercase text-xs tracking-wider shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                >
                                    Send Now <Send size={14} />
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== HEADER ==================== */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[3.5rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-500/40 to-transparent pointer-events-none" />
                <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 relative z-10">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all"
                        >
                            <ArrowLeft size={22} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-4xl font-black italic tracking-tight">
                                {isCoordinator ? 'Coordinator Broadcast' : 'Class Updates'}
                            </h1>
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-blue-100 mt-0.5">
                                {isCoordinator
                                    ? 'Send Notices To Classes, Students, Teachers Or Admin'
                                    : 'Send Notices To Classes Or Specific Students'}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => navigate('/notice-feed')}
                        className="px-4 py-2.5 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 active:scale-95 transition-all"
                    >
                        <Megaphone size={16} />
                        <span className="hidden sm:inline">My Notices</span>
                    </button>
                </div>
            </div>

            {/* ==================== COMPOSER FORM ==================== */}
            <div className="max-w-4xl mx-auto px-4 md:px-8 -mt-14 relative z-20">
                <form onSubmit={handleReviewClick} className="space-y-6">

                    {/* STEP 1: TARGET SELECTION */}
                    <div className="bg-white p-6 md:p-7 rounded-[2.25rem] shadow-sm border border-[#DDE3EA] space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
                                    1. Choose Recipients
                                </h2>
                                <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                    {isCoordinator
                                        ? 'Target any class, specific students, teaching faculty, or message Admin directly.'
                                        : 'Broadcast to whole class(es) or message specific student(s) privately.'}
                                </p>
                            </div>
                            <span className="px-3 py-1 rounded-full bg-blue-50 text-[#42A5F5] text-[11px] font-black">
                                To: {currentPayload.targetSummary}
                            </span>
                        </div>

                        {/* Mode Toggle Cards (2 for Teacher, 4 for Coordinator) */}
                        <div className={`grid gap-3 ${isCoordinator ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-2'}`}>
                            <button
                                type="button"
                                onClick={() => setTargetMode('classes')}
                                className={`p-4 rounded-2xl border-2 text-left flex items-center gap-3 transition-all active:scale-95 ${
                                    targetMode === 'classes'
                                        ? 'bg-[#42A5F5] border-[#42A5F5] text-white shadow-lg shadow-blue-500/20'
                                        : 'bg-slate-50 border-slate-200/80 text-slate-600 hover:border-[#42A5F5]'
                                }`}
                            >
                                <div className={`p-2.5 rounded-xl shrink-0 ${targetMode === 'classes' ? 'bg-white/20 text-white' : 'bg-blue-50 text-[#42A5F5]'}`}>
                                    <GraduationCap size={19} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-black uppercase tracking-wider truncate">Class(es)</p>
                                    <p className={`text-[10px] font-bold truncate ${targetMode === 'classes' ? 'text-blue-100' : 'text-slate-400'}`}>
                                        1 / Multi / All
                                    </p>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setTargetMode('students');
                                    if (!activeStudentClass && teacherAssignedClass) {
                                        const matched = classes.find(
                                            c => String(c).trim().toLowerCase() === String(teacherAssignedClass).trim().toLowerCase()
                                        );
                                        if (matched) handleStudentClassChange(matched);
                                    }
                                }}
                                className={`p-4 rounded-2xl border-2 text-left flex items-center gap-3 transition-all active:scale-95 ${
                                    targetMode === 'students'
                                        ? 'bg-[#42A5F5] border-[#42A5F5] text-white shadow-lg shadow-blue-500/20'
                                        : 'bg-slate-50 border-slate-200/80 text-slate-600 hover:border-[#42A5F5]'
                                }`}
                            >
                                <div className={`p-2.5 rounded-xl shrink-0 ${targetMode === 'students' ? 'bg-white/20 text-white' : 'bg-blue-50 text-[#42A5F5]'}`}>
                                    <UserCheck size={19} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-black uppercase tracking-wider truncate">Students</p>
                                    <p className={`text-[10px] font-bold truncate ${targetMode === 'students' ? 'text-blue-100' : 'text-slate-400'}`}>
                                        Pick Specific
                                    </p>
                                </div>
                            </button>

                            {isCoordinator && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setTargetMode('teachers')}
                                        className={`p-4 rounded-2xl border-2 text-left flex items-center gap-3 transition-all active:scale-95 ${
                                            targetMode === 'teachers'
                                                ? 'bg-[#42A5F5] border-[#42A5F5] text-white shadow-lg shadow-blue-500/20'
                                                : 'bg-slate-50 border-slate-200/80 text-slate-600 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        <div className={`p-2.5 rounded-xl shrink-0 ${targetMode === 'teachers' ? 'bg-white/20 text-white' : 'bg-blue-50 text-[#42A5F5]'}`}>
                                            <Users size={19} />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-black uppercase tracking-wider truncate">Teachers</p>
                                            <p className={`text-[10px] font-bold truncate ${targetMode === 'teachers' ? 'text-blue-100' : 'text-slate-400'}`}>
                                                All or Specific
                                            </p>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setTargetMode('admin')}
                                        className={`p-4 rounded-2xl border-2 text-left flex items-center gap-3 transition-all active:scale-95 ${
                                            targetMode === 'admin'
                                                ? 'bg-[#1E6FD9] border-[#1E6FD9] text-white shadow-lg shadow-blue-500/20'
                                                : 'bg-slate-50 border-slate-200/80 text-slate-600 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        <div className={`p-2.5 rounded-xl shrink-0 ${targetMode === 'admin' ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-600'}`}>
                                            <ShieldCheck size={19} />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-black uppercase tracking-wider truncate">Admin</p>
                                            <p className={`text-[10px] font-bold truncate ${targetMode === 'admin' ? 'text-blue-100' : 'text-slate-400'}`}>
                                                Direct Private
                                            </p>
                                        </div>
                                    </button>
                                </>
                            )}
                        </div>

                        {/* MODE A: CLASS CHIPS */}
                        {targetMode === 'classes' && (
                            <motion.div
                                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                                className="p-4 rounded-3xl bg-slate-50 border border-slate-200/80 space-y-3"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-black uppercase tracking-wider text-[#42A5F5]">
                                        Select Target Class(es) ({selectedClasses.length})
                                    </span>
                                    {classes.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setSelectedClasses(selectedClasses.length === classes.length ? [] : [...classes])}
                                            className="text-[11px] font-black uppercase text-slate-500 hover:text-[#42A5F5]"
                                        >
                                            {selectedClasses.length === classes.length ? 'Clear All' : 'Select All'}
                                        </button>
                                    )}
                                </div>

                                {classes.length === 0 ? (
                                    <p className="text-xs font-bold text-slate-400 py-4 text-center">No active classes found.</p>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {classes.map(cls => {
                                            const active = selectedClasses.includes(cls);
                                            const isOwnClass = teacherAssignedClass &&
                                                String(cls).trim().toLowerCase() === String(teacherAssignedClass).trim().toLowerCase();
                                            return (
                                                <button
                                                    key={cls}
                                                    type="button"
                                                    onClick={() => toggleClass(cls)}
                                                    className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase border transition-all flex items-center gap-1.5 ${
                                                        active
                                                            ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-sm'
                                                            : 'bg-white text-slate-600 border-slate-200 hover:border-[#42A5F5]'
                                                    }`}
                                                >
                                                    {active && <Check size={13} />}
                                                    <span>Class {cls}</span>
                                                    {isOwnClass && (
                                                        <span className={`text-[9px] px-1.5 py-0.5 rounded-md ${active ? 'bg-white/25 text-white' : 'bg-blue-50 text-[#42A5F5]'}`}>
                                                            Mine
                                                        </span>
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* MODE B: SPECIFIC STUDENTS MULTI-SELECT */}
                        {targetMode === 'students' && (
                            <motion.div
                                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                                className="p-4 rounded-3xl bg-slate-50 border border-slate-200/80 space-y-4"
                            >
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

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <select
                                        value={activeStudentClass}
                                        onChange={(e) => handleStudentClassChange(e.target.value)}
                                        className="p-3.5 rounded-xl bg-white border border-slate-200 text-sm font-bold text-slate-700 outline-none focus:border-[#42A5F5]"
                                    >
                                        <option value="">Choose Class to pick students...</option>
                                        {classes.map(c => <option key={c} value={c}>Class {c}</option>)}
                                    </select>

                                    <div className="relative">
                                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            disabled={!activeStudentClass}
                                            value={studentSearch}
                                            onChange={(e) => setStudentSearch(e.target.value)}
                                            placeholder="Search student name or ID..."
                                            className="w-full pl-9 pr-4 py-3.5 rounded-xl bg-white border border-slate-200 text-sm font-bold outline-none focus:border-[#42A5F5] disabled:opacity-45"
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
                                                            ? 'bg-blue-50 border-[#42A5F5]'
                                                            : 'bg-white border-slate-200/70 hover:border-blue-300'
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        {checked
                                                            ? <CheckSquare size={18} className="text-[#42A5F5] shrink-0" />
                                                            : <Square size={18} className="text-slate-300 shrink-0" />}
                                                        <div className="min-w-0">
                                                            <p className="text-xs font-black text-slate-800 capitalize truncate">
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

                        {/* MODE C: COORDINATOR -> TEACHERS PICKER (All or Specific) */}
                        {isCoordinator && targetMode === 'teachers' && (
                            <motion.div
                                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                                className="p-4 rounded-3xl bg-slate-50 border border-slate-200/80 space-y-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setTeacherSubMode('all')}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                teacherSubMode === 'all'
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'bg-white text-slate-500 border border-slate-200'
                                            }`}
                                        >
                                            All Teachers ({teachersList.length})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setTeacherSubMode('specific')}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                teacherSubMode === 'specific'
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'bg-white text-slate-500 border border-slate-200'
                                            }`}
                                        >
                                            Pick Specific ({selectedTeacherIds.length})
                                        </button>
                                    </div>
                                    <span className="text-[11px] font-bold text-slate-400">
                                        Delivered strictly to Teaching Faculty only
                                    </span>
                                </div>

                                {teacherSubMode === 'specific' && (
                                    <>
                                        <div className="relative">
                                            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                            <input
                                                type="text"
                                                value={teacherSearch}
                                                onChange={(e) => setTeacherSearch(e.target.value)}
                                                placeholder="Search teacher name, EMP ID or class..."
                                                className="w-full pl-9 pr-3 py-3 rounded-xl bg-white border border-slate-200 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                                            {filteredTeachers.length === 0 ? (
                                                <p className="col-span-full text-xs font-bold text-slate-400 text-center py-4">
                                                    No teachers found.
                                                </p>
                                            ) : filteredTeachers.map(t => {
                                                const checked = selectedTeacherIds.includes(t._id);
                                                return (
                                                    <div
                                                        key={t._id}
                                                        onClick={() => toggleTeacherId(t._id)}
                                                        className={`cursor-pointer p-3 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                                                            checked
                                                                ? 'bg-blue-50 border-[#42A5F5]'
                                                                : 'bg-white border-slate-200/70 hover:border-blue-300'
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            {checked
                                                                ? <CheckSquare size={18} className="text-[#42A5F5] shrink-0" />
                                                                : <Square size={18} className="text-slate-300 shrink-0" />}
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-black text-slate-800 capitalize truncate">
                                                                    {t.name}
                                                                </p>
                                                                <p className="text-[10px] font-bold text-slate-400 uppercase">
                                                                    {t.employeeId || 'Faculty'}{t.assignedClass ? ` • CT: ${t.assignedClass}` : ''}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </>
                                )}
                            </motion.div>
                        )}

                        {/* MODE D: COORDINATOR -> DIRECT TO ADMIN */}
                        {isCoordinator && targetMode === 'admin' && (
                            <motion.div
                                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                                className="p-4 rounded-3xl bg-blue-50/70 border border-blue-200 flex items-center gap-3.5"
                            >
                                <div className="p-3 rounded-2xl bg-[#1E6FD9] text-white shrink-0">
                                    <ShieldCheck size={20} />
                                </div>
                                <div>
                                    <p className="text-xs font-black uppercase text-[#1E6FD9]">
                                        Direct Message to School Principal / Admin
                                    </p>
                                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                                        This notice will be delivered privately to the School Admin&apos;s Notice Board only. No students or teachers will see it.
                                    </p>
                                </div>
                            </motion.div>
                        )}
                    </div>

                    {/* STEP 2: MESSAGE COMPOSER */}
                    <div className="bg-white p-6 md:p-7 rounded-[2.25rem] shadow-sm border border-[#DDE3EA] space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
                                2. Write Notice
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
                                        className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all"
                                    >
                                        <Sparkles size={11} /> {tpl.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Category Pills */}
                        <div className="flex flex-wrap gap-2">
                            {TEACHER_CATEGORIES.map(c => {
                                const active = category === c.id;
                                return (
                                    <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => setCategory(c.id)}
                                        className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
                                            active
                                                ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-sm'
                                                : 'bg-slate-50 text-slate-500 border-slate-200 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        {c.label}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Subject Input */}
                        <div>
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                Subject / Title *
                            </label>
                            <input
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="e.g. Maths Class Test Tomorrow"
                                className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-200 text-sm font-black text-slate-800 outline-none focus:border-[#42A5F5] focus:bg-white transition-all"
                                required
                            />
                        </div>

                        {/* Details Textarea */}
                        <div>
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                Notice Message *
                            </label>
                            <textarea
                                rows="5"
                                value={content}
                                onChange={(e) => setContent(e.target.value)}
                                placeholder="Write clear instructions or updates here..."
                                className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-200 text-sm font-semibold text-slate-700 leading-relaxed outline-none focus:border-[#42A5F5] focus:bg-white transition-all resize-none"
                                required
                            />
                        </div>

                        {/* Submit Button */}
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white py-4 rounded-2xl font-black uppercase text-xs tracking-[0.18em] shadow-xl shadow-blue-500/25 flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                        >
                            {loading ? 'Sending...' : <><Send size={16} /> Review &amp; Send Notice</>}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default TeacherNotices;