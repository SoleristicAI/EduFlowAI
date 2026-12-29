import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, UserCheck, Edit3, Trash2, X, GraduationCap, Mail, Search,
    Database, Check, AlertCircle, Phone, Camera, Users, ArrowUpRight,
    PlusCircle, RefreshCw, ShieldCheck, BookOpen, Zap
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';
import { PERMISSION_CATALOG, EMPTY_PERMISSIONS, countActivePermissions } from '../utils/permissions';

const BASE_URL = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace('/api', '')
    : 'https://eduflowai-3a47.onrender.com';

const ROLE_META = {
    teacher: { label: 'Teacher', badge: 'bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-200 dark:border-violet-500/30' },
    coordinator: { label: 'Coordinator', badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30' },
    finance: { label: 'Finance', badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30' },
    librarian: { label: 'Librarian', badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30' },
    transport_incharge: { label: 'Transport Incharge', badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-500/30' },
    driver: { label: 'Bus Driver', badge: 'bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-200 dark:border-orange-500/30' },
    staff: { label: 'Staff', badge: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700' },
    student: { label: 'Student', badge: 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border-blue-200 dark:border-blue-500/30' }
};

const sortGradesList = (grades) => {
    const getWeight = (g) => {
        const gl = String(g || '').toLowerCase().trim();
        if (gl.includes('play') || gl.includes('pre')) return -4;
        if (gl.includes('nur')) return -3;
        if (gl.includes('lkg') || gl.includes('kg1')) return -2;
        if (gl.includes('ukg') || gl.includes('kg2')) return -1;
        if (gl.includes('prep')) return 0;
        const match = gl.match(/\d+/);
        return match ? parseInt(match[0], 10) : 999;
    };
    return [...grades].filter(Boolean).sort((a, b) => getWeight(a) - getWeight(b) || a.localeCompare(b));
};

const getAvatarUrl = (avatar) => {
    if (!avatar) return 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
    if (avatar.startsWith('http')) return avatar;
    return `${BASE_URL}${avatar}`;
};

const getSequenceId = (u) => {
    if (!u) return 'N/A';
    if (u.role === 'student' || (!u.role && u.enrollmentNo)) return u.enrollmentNo || 'N/A';
    return u.employeeId || u.customId || 'N/A';
};

const ManageUsers = () => {
    const navigate = useNavigate();

    // Modes & Filters
    const [viewMode, setViewMode] = useState('staff'); // 'staff' | 'students'
    const [staffRoleFilter, setStaffRoleFilter] = useState('ALL');
    const [availableGrades, setAvailableGrades] = useState([]);
    const [selectedGrade, setSelectedGrade] = useState('');
    const [searchTerm, setSearchTerm] = useState('');

    // Data & Loading
    const [usersList, setUsersList] = useState([]);
    const [listLoading, setListLoading] = useState(true);
    const [freeClasses, setFreeClasses] = useState([]);

    // Edit Modal States
    const [editingUser, setEditingUser] = useState(null);
    const [subjectsInput, setSubjectsInput] = useState('');
    const [avatarFile, setAvatarFile] = useState(null);
    const [avatarPreview, setAvatarPreview] = useState(null);
    const [isSaving, setIsSaving] = useState(false);
    const avatarInputRef = useRef(null);

    // Delete Modal States
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // Delegation / Permissions Modal States
    const [permUser, setPermUser] = useState(null);
    const [permDraft, setPermDraft] = useState(EMPTY_PERMISSIONS);
    const [permClasses, setPermClasses] = useState([]);
    const [permDesignation, setPermDesignation] = useState('');
    const [allSchoolGrades, setAllSchoolGrades] = useState([]);
    const [savingPerms, setSavingPerms] = useState(false);

    const openPermissionsModal = async (u) => {
        setPermUser(u);
        setPermDraft({
            proxyAttendance: Boolean(u.permissions?.proxyAttendance ?? (u.role === 'coordinator')),
            manageStaffAttendance: Boolean(u.permissions?.manageStaffAttendance ?? (u.role === 'coordinator')),
            manageArrangements: Boolean(u.permissions?.manageArrangements ?? (u.role === 'coordinator')),
            viewTeachingLogs: Boolean(u.permissions?.viewTeachingLogs ?? (u.role === 'coordinator')),
            manageTeachingPlans: Boolean(u.permissions?.manageTeachingPlans),
            manageTimetable: Boolean(u.permissions?.manageTimetable),
            manageDatesheet: Boolean(u.permissions?.manageDatesheet),
            manageAdmitCards: Boolean(u.permissions?.manageAdmitCards),
            manageCalendar: Boolean(u.permissions?.manageCalendar),
            manageNotices: Boolean(u.permissions?.manageNotices),
            manageFeedback: Boolean(u.permissions?.manageFeedback),
            manageSessionUpgrade: Boolean(u.permissions?.manageSessionUpgrade)
        });
        setPermClasses(Array.isArray(u.allowedClasses) ? u.allowedClasses : []);
        setPermDesignation(u.designation || '');
        if (allSchoolGrades.length === 0) {
            try {
                const { data } = await API.get('/users/grades/all');
                setAllSchoolGrades(sortGradesList(Array.isArray(data) ? data : []));
            } catch {}
        }
    };

    const handleSavePermissions = async () => {
        if (!permUser) return;
        setSavingPerms(true);
        try {
            const { data } = await API.put(`/users/permissions/${permUser._id}`, {
                permissions: permDraft,
                allowedClasses: permClasses,
                designation: permDesignation
            });
            triggerToast(data.message || 'Powers updated! ✅', 'success');
            setPermUser(null);
            fetchAllStaff();
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to update powers ❌', 'error');
        } finally {
            setSavingPerms(false);
        }
    };

    // Toast
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3300);
    };

    const fetchAllStaff = async () => {
        setListLoading(true);
        try {
            const { data } = await API.get('/users/admin/all-staff');
            setUsersList(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Staff fetch error:', err);
            triggerToast('Failed to load staff directory ❌', 'error');
            setUsersList([]);
        } finally {
            setListLoading(false);
        }
    };

    const fetchStudents = async (grade) => {
        if (!grade) {
            setUsersList([]);
            return;
        }
        setListLoading(true);
        try {
            const { data } = await API.get(`/users/students/${encodeURIComponent(grade)}`);
            setUsersList(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Student fetch error:', err);
            triggerToast('Failed to load students ❌', 'error');
            setUsersList([]);
        } finally {
            setListLoading(false);
        }
    };

    const fetchGrades = async () => {
        try {
            const { data } = await API.get('/timetable/meta/student-grades');
            const sorted = sortGradesList(Array.isArray(data) ? data : []);
            setAvailableGrades(sorted);
            if (sorted.length > 0) {
                const target = selectedGrade && sorted.includes(selectedGrade) ? selectedGrade : sorted[0];
                setSelectedGrade(target);
                await fetchStudents(target);
            } else {
                setUsersList([]);
                setListLoading(false);
            }
        } catch (err) {
            console.error('Grades fetch failed:', err);
            setListLoading(false);
        }
    };

    useEffect(() => {
        window.scrollTo(0, 0);
        fetchAllStaff();
    }, []);

    const handleSwitchMode = (mode) => {
        if (mode === viewMode) return;
        setViewMode(mode);
        setSearchTerm('');
        setStaffRoleFilter('ALL');
        if (mode === 'staff') {
            fetchAllStaff();
        } else {
            fetchGrades();
        }
    };

    // Open Edit Modal & fetch free classes if teacher
    const openEditModal = async (u) => {
        const cloned = {
            ...u,
            role: u.role || (viewMode === 'students' ? 'student' : 'staff'),
            address: {
                fullAddress: u.address?.fullAddress || '',
                district: u.address?.district || '',
                state: u.address?.state || '',
                pincode: u.address?.pincode || ''
            }
        };
        setEditingUser(cloned);
        setSubjectsInput(Array.isArray(u.subjects) ? u.subjects.join(', ') : (u.subjects || ''));
        setAvatarFile(null);
        setAvatarPreview(getAvatarUrl(u.avatar));

        if (['teacher', 'coordinator'].includes(u.role)) {
            try {
                const { data } = await API.get('/users/available-classes');
                setFreeClasses(sortGradesList(Array.isArray(data) ? data : []));
            } catch (_) {
                setFreeClasses([]);
            }
        }
    };

    const closeEditModal = () => {
        if (isSaving) return;
        if (avatarFile && avatarPreview) URL.revokeObjectURL(avatarPreview);
        setEditingUser(null);
        setAvatarFile(null);
        setAvatarPreview(null);
    };

    const handleAvatarPick = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            return triggerToast('Please select an image file only! 🚫', 'error');
        }
        if (file.size > 5 * 1024 * 1024) {
            return triggerToast('Image must be under 5MB! ⚠️', 'error');
        }
        if (avatarFile && avatarPreview) URL.revokeObjectURL(avatarPreview);
        setAvatarFile(file);
        setAvatarPreview(URL.createObjectURL(file));
        e.target.value = '';
    };

    const handleUpdate = async (e) => {
        e.preventDefault();
        if (!editingUser) return;

        setIsSaving(true);
        try {
            const payload = new FormData();
            payload.append('name', (editingUser.name || '').trim());
            if (['student', 'teacher', 'coordinator', 'finance'].includes(editingUser.role)) {
                const cleanRegEmail = (editingUser.registeredEmail || '').trim().toLowerCase();
                if (cleanRegEmail && !/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(cleanRegEmail)) {
                    setIsSaving(false);
                    return triggerToast('Registered Email must end with @gmail.com! ⚠️', 'error');
                }
                payload.append('registeredEmail', cleanRegEmail);
            }
            payload.append('phone', (editingUser.phone || '').trim());
            payload.append('gender', editingUser.gender || '');
            if (editingUser.dob) payload.append('dob', editingUser.dob.split('T')[0]);

            if (editingUser.role !== 'driver') {
                payload.append('fatherName', editingUser.fatherName || '');
                payload.append('motherName', editingUser.motherName || '');
                payload.append('religion', editingUser.religion || '');
            }

            if (['teacher', 'coordinator'].includes(editingUser.role)) {
                payload.append('subjects', subjectsInput);
                payload.append('assignedClass', editingUser.assignedClass || '');
            }

            payload.append('fullAddress', editingUser.address?.fullAddress || '');
            payload.append('district', editingUser.address?.district || '');
            payload.append('state', editingUser.address?.state || '');
            payload.append('pincode', editingUser.address?.pincode || '');

            if (avatarFile) {
                payload.append('avatar', avatarFile);
            }

            const { data } = await API.put(`/users/update/${editingUser._id}`, payload);
            triggerToast(data.message || 'Profile updated successfully! ✅', 'success');
            closeEditModal();

            if (viewMode === 'staff') fetchAllStaff();
            else fetchStudents(selectedGrade);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Update failed ❌', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const confirmDelete = async () => {
        if (!deleteTarget) return;
        setIsDeleting(true);
        try {
            await API.delete(`/users/delete/${deleteTarget._id}`);
            setUsersList(prev => prev.filter(u => u._id !== deleteTarget._id));
            triggerToast(`${deleteTarget.name} removed permanently 🗑️`, 'success');
            setDeleteTarget(null);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Delete failed ❌', 'error');
        } finally {
            setIsDeleting(false);
        }
    };

    // Dynamic Staff Role Counts
    const staffRoleCounts = useMemo(() => {
        if (viewMode !== 'staff') return {};
        const counts = { ALL: usersList.length };
        usersList.forEach(u => {
            counts[u.role] = (counts[u.role] || 0) + 1;
        });
        return counts;
    }, [usersList, viewMode]);

    // Live Search & Filter
    const filteredUsers = useMemo(() => {
        const q = searchTerm.toLowerCase().trim();
        return usersList.filter(u => {
            if (viewMode === 'staff' && staffRoleFilter !== 'ALL' && u.role !== staffRoleFilter) {
                return false;
            }
            if (!q) return true;
            const idStr = getSequenceId(u).toLowerCase();
            return (
                u.name?.toLowerCase().includes(q) ||
                idStr.includes(q) ||
                u.admissionNo?.toLowerCase().includes(q) ||
                u.phone?.toLowerCase().includes(q) ||
                u.email?.toLowerCase().includes(q) ||
                u.assignedClass?.toLowerCase().includes(q)
            );
        });
    }, [usersList, viewMode, staffRoleFilter, searchTerm]);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] -mt-px pb-28 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* ==================== CURVED BLUE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] to-[#1E88E5] text-white px-6 md:px-10 pt-8 pb-24 rounded-b-[3.5rem] shadow-lg relative overflow-hidden">
                <div className="max-w-6xl mx-auto relative z-10 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <button
                                onClick={() => navigate(-1)}
                                className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl border border-white/30 text-white transition-all active:scale-90"
                            >
                                <ArrowLeft size={22} />
                            </button>
                            <div>
                                <h1 className="text-2xl md:text-4xl font-black italic tracking-tight">
                                    User Management
                                </h1>
                                <p className="text-[11px] font-black text-blue-100 uppercase tracking-[0.18em] mt-0.5 flex items-center gap-1.5">
                                    <ShieldCheck size={13} /> Campus Identity & Personnel Directory
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2.5">
                            <button
                                type="button"
                                onClick={() => navigate(viewMode === 'staff' ? '/admin/add-teacher' : '/admin/add-student')}
                                className="px-4 py-2.5 bg-white text-[#42A5F5] hover:bg-blue-50 rounded-2xl text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 active:scale-95 transition-all"
                            >
                                <PlusCircle size={15} />
                                <span>Add {viewMode === 'staff' ? 'Staff' : 'Student'}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => viewMode === 'staff' ? fetchAllStaff() : fetchStudents(selectedGrade)}
                                className="p-2.5 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all"
                                title="Refresh list"
                            >
                                <RefreshCw size={19} className={listLoading ? 'animate-spin' : ''} />
                            </button>
                        </div>
                    </div>

                    {/* Segmented Switcher */}
                    <div className="flex bg-white/20 p-1.5 rounded-2xl max-w-md backdrop-blur-md border border-white/30 shadow-inner">
                        <button
                            type="button"
                            onClick={() => handleSwitchMode('staff')}
                            className={`flex-1 py-3 rounded-xl font-black uppercase text-xs tracking-widest transition-all flex items-center justify-center gap-2 ${
                                viewMode === 'staff'
                                    ? 'bg-white text-[#42A5F5] shadow-md'
                                    : 'text-white hover:bg-white/10'
                            }`}
                        >
                            <UserCheck size={16} /> All Staff
                        </button>
                        <button
                            type="button"
                            onClick={() => handleSwitchMode('students')}
                            className={`flex-1 py-3 rounded-xl font-black uppercase text-xs tracking-widest transition-all flex items-center justify-center gap-2 ${
                                viewMode === 'students'
                                    ? 'bg-white text-[#42A5F5] shadow-md'
                                    : 'text-white hover:bg-white/10'
                            }`}
                        >
                            <GraduationCap size={16} /> Students
                        </button>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">

                {/* FILTER & SEARCH BAR CARD */}
                <div className="bg-white dark:bg-[#131C31] p-4 md:p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                        <div className="relative flex-1">
                            <Search className="text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" size={17} />
                            <input
                                type="text"
                                placeholder={
                                    viewMode === 'staff'
                                        ? 'Search staff by name, ID, phone, email, or assigned class...'
                                        : 'Search student by name, enrollment ID, admission no, or phone...'
                                }
                                className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>
                        <span className="px-4 py-3 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black uppercase tracking-wider text-center shrink-0">
                            {filteredUsers.length} {viewMode === 'staff' ? 'Staff' : 'Students'} Shown
                        </span>
                    </div>

                    {/* Role Filter Pills (Staff Mode) OR Class Pills (Student Mode) */}
                    {viewMode === 'staff' ? (
                        <div className="flex flex-wrap gap-2">
                            {[
                                { id: 'ALL', label: 'All Staff' },
                                { id: 'teacher', label: 'Teachers' },
                                { id: 'coordinator', label: 'Coordinators' },
                                { id: 'finance', label: 'Finance' },
                                { id: 'librarian', label: 'Librarian' },
                                { id: 'transport_incharge', label: 'Transport' },
                                { id: 'driver', label: 'Drivers' }
                            ].map(pill => {
                                const count = staffRoleCounts[pill.id] || 0;
                                if (pill.id !== 'ALL' && count === 0) return null;
                                const active = staffRoleFilter === pill.id;
                                return (
                                    <button
                                        key={pill.id}
                                        type="button"
                                        onClick={() => setStaffRoleFilter(pill.id)}
                                        className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                                            active
                                                ? 'bg-[#42A5F5] text-white shadow-sm'
                                                : 'bg-slate-50 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        {pill.label} ({count})
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="flex gap-2 overflow-x-auto pb-1">
                            {availableGrades.length === 0 ? (
                                <p className="text-xs font-bold text-slate-400">No active student classes found.</p>
                            ) : availableGrades.map(g => {
                                const active = selectedGrade === g;
                                return (
                                    <button
                                        key={g}
                                        type="button"
                                        onClick={() => {
                                            setSelectedGrade(g);
                                            fetchStudents(g);
                                        }}
                                        className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all shrink-0 ${
                                            active
                                                ? 'bg-[#42A5F5] text-white shadow-sm'
                                                : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        Class {g}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* USERS GRID */}
                {listLoading ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 py-24 flex flex-col items-center gap-3">
                        <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-[#42A5F5] rounded-full animate-spin" />
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                            Loading {viewMode === 'staff' ? 'Staff Directory' : `Class ${selectedGrade} Roster`}...
                        </p>
                    </div>
                ) : filteredUsers.length === 0 ? (
                    <div className="text-center py-20 bg-white dark:bg-[#131C31] rounded-[2.25rem] border border-dashed border-slate-300 dark:border-slate-700">
                        <Users className="mx-auto text-slate-300 dark:text-slate-600 mb-3" size={44} />
                        <p className="text-base font-black text-slate-600 dark:text-slate-300">No Matching Accounts Found</p>
                        <p className="text-xs font-semibold text-slate-400 mt-1">
                            Try adjusting your search or filter selection.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {filteredUsers.map((u) => {
                            const resolvedRole = u.role || (viewMode === 'students' ? 'student' : 'staff');
                            const rMeta = ROLE_META[resolvedRole] || ROLE_META.staff;
                            const seqId = getSequenceId(u);

                            return (
                                <motion.div
                                    key={u._id}
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="bg-white dark:bg-[#131C31] p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5]/60 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3.5 min-w-0">
                                            <img
                                                src={getAvatarUrl(u.avatar)}
                                                alt={u.name}
                                                onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0"
                                            />
                                            <div className="min-w-0">
                                                <h4 className="font-black text-slate-800 dark:text-white text-base capitalize truncate">
                                                    {u.name}
                                                </h4>
                                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider">
                                                        {seqId}
                                                    </span>
                                                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider ${rMeta.badge}`}>
                                                        {resolvedRole === 'student' ? `Class ${u.grade}` : rMeta.label}
                                                    </span>
                                                    {['teacher', 'coordinator'].includes(u.role) && u.assignedClass && (
                                                        <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase">
                                                            CT: {u.assignedClass}
                                                        </span>
                                                    )}

                                                    {['teacher', 'coordinator'].includes(resolvedRole) && countActivePermissions(u) > 0 && (
                                                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-black uppercase inline-flex items-center gap-1">
                                                            <Zap size={10} /> {countActivePermissions(u)} Powers
                                                        </span>
                                                    )}

                                                    {['student', 'teacher', 'coordinator', 'finance'].includes(resolvedRole) && !u.registeredEmail && (
                                                        <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-500/15 text-rose-500 text-[10px] font-black uppercase">
                                                            Gmail Pending
                                                        </span>
                                                    )}

                                                </div>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => navigate(`/admin/user-profile/${u._id}`)}
                                            title="View Full Profile"
                                            className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-400 hover:text-[#42A5F5] hover:bg-blue-50 transition-all shrink-0"
                                        >
                                            <ArrowUpRight size={17} />
                                        </button>
                                    </div>

                                    {/* Contact Quick Strip */}
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
                                        {u.phone && (
                                            <span className="inline-flex items-center gap-1.5">
                                                <Phone size={12} className="text-emerald-500" /> {u.phone}
                                            </span>
                                        )}
                                        {u.email && (
                                            <span className="inline-flex items-center gap-1.5 truncate max-w-[230px]">
                                                <Mail size={12} className="text-[#42A5F5] shrink-0" />
                                                <span className="truncate">{u.email}</span>
                                            </span>
                                        )}
                                        {resolvedRole === 'student' && u.admissionNo && (
                                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400">
                                                Adm: {u.admissionNo}
                                            </span>
                                        )}
                                    </div>

                                    {/* Action Buttons */}
                                    <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => openEditModal(u)}
                                            className="flex-1 py-2.5 px-4 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] hover:bg-[#42A5F5] hover:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95"
                                        >
                                            <Edit3 size={14} /> Edit Profile
                                        </button>

                                        {['teacher', 'coordinator'].includes(resolvedRole) && (
                                            <button
                                                type="button"
                                                onClick={() => openPermissionsModal(u)}
                                                className="py-2.5 px-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95"
                                            >
                                                <Zap size={14} /> Powers
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => setDeleteTarget(u)}
                                            className="py-2.5 px-4 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95"
                                        >
                                            <Trash2 size={14} /> Delete
                                        </button>
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ==================== UPGRADED EDIT PROFILE MODAL ==================== */}
            <AnimatePresence>
                {editingUser && (
                    <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={closeEditModal}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0, y: 20 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.94, opacity: 0, y: 20 }}
                            className="relative z-10 w-full max-w-2xl max-h-[92vh] bg-white dark:bg-[#131C31] rounded-[2.5rem] shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden"
                        >
                            {/* Modal Header */}
                            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                        <Edit3 size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800 dark:text-white">
                                            Edit Profile
                                        </h3>
                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                                            {(ROLE_META[editingUser.role]?.label || editingUser.role)} • {getSequenceId(editingUser)}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={closeEditModal}
                                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-500 transition-colors"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            {/* Modal Form Body */}
                            <form onSubmit={handleUpdate} className="flex flex-col flex-1 min-h-0">
                                <div className="p-6 overflow-y-auto space-y-5 flex-1">

                                    {/* Identity Strip + Avatar Upload */}
                                    <div className="p-4 rounded-3xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row items-center gap-4">
                                        <div className="relative shrink-0">
                                            <img
                                                src={avatarPreview || getAvatarUrl(editingUser.avatar)}
                                                alt="Avatar"
                                                onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                className="w-20 h-20 rounded-2xl object-cover border-2 border-[#42A5F5]"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => avatarInputRef.current?.click()}
                                                title="Change Photo"
                                                className="absolute -bottom-2 -right-2 p-2 rounded-xl bg-[#42A5F5] hover:bg-blue-600 text-white shadow-md active:scale-90 transition-all"
                                            >
                                                <Camera size={14} />
                                            </button>
                                            <input
                                                ref={avatarInputRef}
                                                type="file"
                                                accept="image/*"
                                                onChange={handleAvatarPick}
                                                className="hidden"
                                            />
                                        </div>

                                        <div className="flex-1 min-w-0 text-center sm:text-left space-y-1">
                                            <p className="text-xs font-black text-slate-400 uppercase tracking-wider">
                                                {['student', 'teacher', 'coordinator', 'finance'].includes(editingUser.role)
                                                    ? 'Login ID (Read-Only)'
                                                    : 'Registered Email (Read-Only)'}
                                            </p>
                                            <p className="text-sm font-black text-slate-700 dark:text-slate-200 break-all">
                                                {editingUser.email || 'N/A'}
                                            </p>
                                            <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                                                <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase">
                                                    ID: {getSequenceId(editingUser)}
                                                </span>
                                                {editingUser.role === 'student' && (
                                                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase">
                                                        Adm No: {editingUser.admissionNo || 'N/A'}
                                                    </span>
                                                )}
                                                {avatarFile && (
                                                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase">
                                                        New Photo Staged ✓
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Editable Fields Grid */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                                Full Name *
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                value={editingUser.name || ''}
                                                onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                            />
                                        </div>

                                        <div>
                                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                                Mobile Number
                                            </label>
                                            <input
                                                type="text"
                                                value={editingUser.phone || ''}
                                                onChange={(e) => setEditingUser({ ...editingUser, phone: e.target.value })}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                            />
                                        </div>

                                        {['student', 'teacher', 'coordinator', 'finance'].includes(editingUser.role) && (
                                            <div className="sm:col-span-2">
                                                <label className="text-[10px] font-black text-[#42A5F5] uppercase tracking-widest ml-1 mb-1.5 block">
                                                    Registered Email ID (Gmail Only — For OTP Reset)
                                                </label>
                                                <input
                                                    type="email"
                                                    placeholder="e.g. user@gmail.com"
                                                    value={editingUser.registeredEmail || ''}
                                                    onChange={(e) => setEditingUser({ ...editingUser, registeredEmail: e.target.value.replace(/\s/g, '').toLowerCase() })}
                                                    className={`w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border text-sm font-bold text-slate-800 dark:text-white outline-none ${
                                                        editingUser.registeredEmail && !/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(editingUser.registeredEmail)
                                                            ? 'border-rose-400 focus:border-rose-500'
                                                            : 'border-slate-200 dark:border-slate-700 focus:border-[#42A5F5]'
                                                    }`}
                                                />
                                                {editingUser.registeredEmail && !/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(editingUser.registeredEmail) && (
                                                    <p className="text-[11px] font-black text-rose-500 mt-1 ml-1">
                                                        Must be a valid @gmail.com address! ⚠️
                                                    </p>
                                                )}
                                            </div>
                                        )}

                                        {editingUser.role !== 'driver' && (
                                            <>
                                                <div>
                                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                                        Father's Name
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={editingUser.fatherName || ''}
                                                        onChange={(e) => setEditingUser({ ...editingUser, fatherName: e.target.value })}
                                                        className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                                    />
                                                </div>

                                                <div>
                                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                                        Mother's Name
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={editingUser.motherName || ''}
                                                        onChange={(e) => setEditingUser({ ...editingUser, motherName: e.target.value })}
                                                        className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                                    />
                                                </div>
                                            </>
                                        )}

                                        <div>
                                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                                Date of Birth
                                            </label>
                                            <input
                                                type="date"
                                                value={editingUser.dob ? editingUser.dob.split('T')[0] : ''}
                                                onChange={(e) => setEditingUser({ ...editingUser, dob: e.target.value })}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                            />
                                        </div>

                                        <div>
                                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                                Gender
                                            </label>
                                            <select
                                                value={editingUser.gender || ''}
                                                onChange={(e) => setEditingUser({ ...editingUser, gender: e.target.value })}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                            >
                                                <option value="">Select Gender</option>
                                                <option value="Male">Male</option>
                                                <option value="Female">Female</option>
                                                <option value="Other">Other</option>
                                            </select>
                                        </div>

                                        {editingUser.role !== 'driver' && (
                                            <div className="sm:col-span-2">
                                                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                                    Religion
                                                </label>
                                                <input
                                                    type="text"
                                                    value={editingUser.religion || ''}
                                                    onChange={(e) => setEditingUser({ ...editingUser, religion: e.target.value })}
                                                    className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                                />
                                            </div>
                                        )}

                                        {/* Teacher & Coordinator Teaching Controls */}
                                     {['teacher', 'coordinator'].includes(editingUser.role) && (
                                            <>
                                                <div>
                                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                                        Subjects (Comma separated)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={subjectsInput}
                                                        onChange={(e) => setSubjectsInput(e.target.value)}
                                                        placeholder="e.g. Maths, Science"
                                                        className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                                    />
                                                </div>

                                                <div>
                                                    <label className="text-[10px] font-black text-[#42A5F5] uppercase tracking-widest ml-1 mb-1.5 block">
                                                        Assigned Class Teacher
                                                    </label>
                                                    <select
                                                        value={editingUser.assignedClass || ''}
                                                        onChange={(e) => setEditingUser({ ...editingUser, assignedClass: e.target.value })}
                                                        className="w-full p-3.5 rounded-2xl bg-blue-50/60 dark:bg-[#0B1120] border border-blue-200 dark:border-blue-500/30 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                                    >
                                                        <option value="">Not Assigned (Unassign)</option>
                                                        {editingUser.assignedClass && (
                                                            <option value={editingUser.assignedClass}>
                                                                Class {editingUser.assignedClass} (Current)
                                                            </option>
                                                        )}
                                                        {freeClasses
                                                            .filter(g => g !== editingUser.assignedClass)
                                                            .map(g => (
                                                                <option key={g} value={g}>Class {g}</option>
                                                            ))}
                                                    </select>
                                                </div>
                                            </>
                                        )}
                                    </div>

                                    {/* Address Section */}
                                    <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">
                                            Address Details
                                        </p>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <input
                                                type="text"
                                                placeholder="Pincode"
                                                value={editingUser.address?.pincode || ''}
                                                onChange={(e) => setEditingUser({ ...editingUser, address: { ...editingUser.address, pincode: e.target.value } })}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5]"
                                            />
                                            <input
                                                type="text"
                                                placeholder="District"
                                                value={editingUser.address?.district || ''}
                                                onChange={(e) => setEditingUser({ ...editingUser, address: { ...editingUser.address, district: e.target.value } })}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5]"
                                            />
                                            <input
                                                type="text"
                                                placeholder="State"
                                                value={editingUser.address?.state || ''}
                                                onChange={(e) => setEditingUser({ ...editingUser, address: { ...editingUser.address, state: e.target.value } })}
                                                className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5]"
                                            />
                                        </div>
                                        <textarea
                                            rows={2}
                                            placeholder="Full residential address..."
                                            value={editingUser.address?.fullAddress || ''}
                                            onChange={(e) => setEditingUser({ ...editingUser, address: { ...editingUser.address, fullAddress: e.target.value } })}
                                            className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5] resize-none"
                                        />
                                    </div>
                                </div>

                                {/* Modal Footer */}
                                <div className="px-6 py-4 bg-slate-50 dark:bg-[#0B1120] border-t border-slate-100 dark:border-slate-800 flex gap-3 shrink-0">
                                    <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={closeEditModal}
                                        className="flex-1 py-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-black uppercase text-xs tracking-wider"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSaving}
                                        className="flex-[1.8] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 disabled:opacity-50 text-white font-black uppercase text-xs tracking-widest shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                    >
                                        {isSaving ? 'Saving Changes...' : <><Check size={16} /> Save Profile</>}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== DELETE CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {deleteTarget && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => !isDeleting && setDeleteTarget(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, opacity: 0, y: 18 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.92, opacity: 0, y: 18 }}
                            className="relative z-10 w-full max-w-sm bg-white dark:bg-[#131C31] border border-rose-200 dark:border-rose-500/30 p-8 rounded-[2.5rem] shadow-2xl text-center"
                        >
                            <div className="w-16 h-16 bg-rose-50 dark:bg-rose-500/15 rounded-full flex items-center justify-center mx-auto mb-5">
                                <AlertCircle size={32} className="text-rose-500" />
                            </div>
                            <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase">
                                Delete Identity?
                            </h3>
                            <p className="text-sm font-black text-rose-500 mt-2 capitalize">
                                {deleteTarget.name}
                            </p>
                            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-0.5">
                                {(ROLE_META[deleteTarget.role]?.label || deleteTarget.role)} • {getSequenceId(deleteTarget)}
                            </p>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-3 bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 rounded-2xl p-3">
                                This account will be permanently deleted and cannot be restored.
                            </p>
                            <div className="flex gap-3 mt-6">
                                <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => setDeleteTarget(null)}
                                    className="flex-1 py-3.5 bg-slate-100 dark:bg-slate-800 rounded-2xl text-xs font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={confirmDelete}
                                    className="flex-1 py-3.5 bg-rose-500 hover:bg-rose-600 text-white rounded-2xl text-xs font-black shadow-lg shadow-rose-500/25 uppercase tracking-wider active:scale-95 transition-all"
                                >
                                    {isDeleting ? 'Deleting...' : 'Yes, Delete'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== DELEGATED POWERS MODAL ==================== */}
            <AnimatePresence>
                {permUser && (
                    <div className="fixed inset-0 z-[245] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => !savingPerms && setPermUser(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0, y: 20 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.94, opacity: 0, y: 20 }}
                            className="relative z-10 w-full max-w-xl max-h-[90vh] bg-white dark:bg-[#131C31] rounded-[2.5rem] shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden"
                        >
                            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                                        <Zap size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800 dark:text-white">
                                            Delegate Powers
                                        </h3>
                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                                            {permUser.name} • {ROLE_META[permUser.role]?.label || permUser.role}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={savingPerms}
                                    onClick={() => setPermUser(null)}
                                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-500"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-6 overflow-y-auto space-y-4 flex-1">
                                <div>
                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                                        Designation / Role Title (Optional)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Primary Wing Coordinator / Exam Incharge"
                                        value={permDesignation}
                                        onChange={(e) => setPermDesignation(e.target.value)}
                                        className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                    />
                                </div>

                                <div className="space-y-2.5">
                                    {PERMISSION_CATALOG.map((item) => {
                                        const enabled = Boolean(permDraft[item.key]);
                                        return (
                                            <button
                                                key={item.key}
                                                type="button"
                                                onClick={() => setPermDraft((p) => ({ ...p, [item.key]: !p[item.key] }))}
                                                className={`w-full p-4 rounded-2xl border text-left flex items-center justify-between gap-4 transition-all ${
                                                    enabled
                                                        ? 'bg-blue-50/80 dark:bg-blue-500/15 border-[#42A5F5]'
                                                        : 'bg-slate-50 dark:bg-[#0B1120] border-slate-200 dark:border-slate-800'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-sm font-black text-slate-800 dark:text-white">{item.label}</p>
                                                    <p className="text-xs font-semibold text-slate-400 mt-0.5">{item.desc || item.description}</p>
                                                </div>
                                                <div className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${enabled ? 'bg-[#42A5F5]' : 'bg-slate-300 dark:bg-slate-700'}`}>
                                                    <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>

                                {allSchoolGrades.length > 0 && (
                                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-2.5">
                                        <div className="flex items-center justify-between">
                                            <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                                                Class / Wing Scope (For Proxy &amp; Logs)
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => setPermClasses([])}
                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                                                    permClasses.length === 0 ? 'bg-[#42A5F5] text-white' : 'bg-white dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700'
                                                }`}
                                            >
                                                {permClasses.length === 0 ? '✓ All Classes' : 'Allow All'}
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {allSchoolGrades.map((g) => {
                                                const active = permClasses.includes(g);
                                                return (
                                                    <button
                                                        key={g}
                                                        type="button"
                                                        onClick={() => setPermClasses((prev) => prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g])}
                                                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border transition-all ${
                                                            active
                                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                                        }`}
                                                    >
                                                        Class {g}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="px-6 py-4 bg-slate-50 dark:bg-[#0B1120] border-t border-slate-100 dark:border-slate-800 flex gap-3">
                                <button
                                    type="button"
                                    disabled={savingPerms}
                                    onClick={() => setPermUser(null)}
                                    className="flex-1 py-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={savingPerms}
                                    onClick={handleSavePermissions}
                                    className="flex-[1.8] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white font-black uppercase text-xs tracking-widest shadow-lg flex items-center justify-center gap-2 active:scale-95 transition-all"
                                >
                                    {savingPerms ? 'Saving...' : <><Check size={16} /> Save Delegated Powers</>}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

        </div>
    );
};

export default ManageUsers;