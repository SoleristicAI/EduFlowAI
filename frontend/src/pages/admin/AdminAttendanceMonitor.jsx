import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Calendar, CheckCircle2, XCircle, Clock, Users, AlertTriangle,
    RefreshCw, Search, MessageCircle, FileText, Lock, ChevronLeft, ChevronRight,
    Layers, ShieldCheck, X, Eye, UserX, TrendingDown, Check, Ban, Sun
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../../api';

const getTodayLocal = () => new Date().toLocaleDateString('en-CA');

const AdminAttendanceMonitor = () => {
    const navigate = useNavigate();
    const location = useLocation();

    // Support jumping directly to a specific tab from AdminHome (?tab=leaves / absentees / chronic)
    const initialTab = new URLSearchParams(location.search).get('tab') || 'classes';
    const [activeTab, setActiveTab] = useState(initialTab);

    const [selectedDate, setSelectedDate] = useState(getTodayLocal());
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState(null);

    // Tab-specific filters
    const [classStatusFilter, setClassStatusFilter] = useState('ALL'); // ALL | MARKED | PENDING
    const [absentSearch, setAbsentSearch] = useState('');
    const [absentStatusFilter, setAbsentStatusFilter] = useState('ALL'); // ALL | Absent | On Leave
    const [leaveStatusFilter, setLeaveStatusFilter] = useState('ALL'); // ALL | Pending | Confirmed | Rejected

    // Modals
    const [inspectClass, setInspectClass] = useState(null);
    const [viewDocUrl, setViewDocUrl] = useState('');
    const [updatingLeaveId, setUpdatingLeaveId] = useState(null);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const todayStr = getTodayLocal();
    const backendOrigin = (API.defaults.baseURL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
    };

    const fetchLiveAttendance = async (dateParam = selectedDate) => {
        try {
            setLoading(true);
            const { data: res } = await API.get(`/attendance/admin/live-monitor?date=${dateParam}`);
            setData(res);
        } catch (err) {
            console.error("Failed to fetch live attendance monitor:", err);
            triggerToast("Failed to sync live attendance data ❌", "error");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchLiveAttendance(selectedDate);
    }, [selectedDate]);

    const shiftDate = (days) => {
        const dt = new Date(selectedDate + 'T00:00:00');
        dt.setDate(dt.getDate() + days);
        const nextStr = dt.toLocaleDateString('en-CA');
        if (nextStr > todayStr) return;
        setSelectedDate(nextStr);
    };

    // Admin Direct Leave Confirm / Reject
    const handleLeaveAction = async (leaveId, newStatus) => {
        try {
            setUpdatingLeaveId(leaveId);
            await API.put(`/leaves/update-status/${leaveId}`, { status: newStatus });
            triggerToast(newStatus === 'Confirmed' ? 'Leave Confirmed! ✅' : 'Leave Rejected! ❌', newStatus === 'Confirmed' ? 'success' : 'error');
            fetchLiveAttendance(selectedDate);
        } catch (err) {
            console.error(err);
            triggerToast("Failed to update leave status ❌", "error");
        } finally {
            setUpdatingLeaveId(null);
        }
    };

    // WhatsApp Helpers
    const pingTeacherWhatsApp = (cls) => {
        if (!cls.teacherPhone) return triggerToast(`No phone number saved for ${cls.teacherName}`, "error");
        const cleanPhone = cls.teacherPhone.replace(/\D/g, '').slice(-10);
        const formattedDate = new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        const msg = `Hello ${cls.teacherName},\n\nReminder from ${data?.schoolName || 'Admin Office'}: Attendance for *Class ${cls.grade}* (${formattedDate}) has not been submitted yet. Kindly mark it on EduFlowAI at the earliest.`;
        window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
    };

    const pingParentWhatsApp = (student, mode = 'absent') => {
        if (!student.phone) return triggerToast(`No parent phone saved for ${student.name}`, "error");
        const cleanPhone = student.phone.replace(/\D/g, '').slice(-10);
        const formattedDate = new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

        const msg = mode === 'chronic'
            ? `Dear Parent of ${student.name} (Class ${student.grade}),\n\nThis is an attendance alert from ${data?.schoolName || 'School Administration'}. Your child's current attendance is *${student.percentage}%* (${student.presentDays}/${student.workingDays} days), which is below the required 75% norm. Kindly ensure regular attendance.`
            : mode === 'late'
                ? `Dear Parent of ${student.name} (Class ${student.grade}),\n\nGreetings from ${data?.schoolName || 'School Administration'}. Your child arrived *Late* to school on ${formattedDate} (attendance has been marked). Kindly ensure timely arrival going forward.`
                : `Dear Parent of ${student.name} (Class ${student.grade}),\n\nGreetings from ${data?.schoolName || 'School Administration'}. Your child was marked *Absent* on ${formattedDate} without an approved leave application. Kindly inform the class teacher if everything is well.`;

        window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
    };

    // Filtered Lists
    const filteredClasses = useMemo(() => {
        if (!data?.classMatrix) return [];
        if (classStatusFilter === 'MARKED') return data.classMatrix.filter(c => c.isMarked);
        if (classStatusFilter === 'PENDING') return data.classMatrix.filter(c => !c.isMarked);
        return data.classMatrix;
    }, [data, classStatusFilter]);

    const filteredAbsentees = useMemo(() => {
        if (!data?.absenteesList) return [];
        return data.absenteesList.filter(item => {
            const matchSearch =
                item.name?.toLowerCase().includes(absentSearch.toLowerCase()) ||
                item.grade?.toLowerCase().includes(absentSearch.toLowerCase()) ||
                item.enrollmentNo?.toLowerCase().includes(absentSearch.toLowerCase());
            const matchStatus = absentStatusFilter === 'ALL' || item.status === absentStatusFilter;
            return matchSearch && matchStatus;
        });
    }, [data, absentSearch, absentStatusFilter]);

    const filteredLeaves = useMemo(() => {
        if (!data?.leaveRequests) return [];
        if (leaveStatusFilter === 'ALL') return data.leaveRequests;
        return data.leaveRequests.filter(l => l.status === leaveStatusFilter);
    }, [data, leaveStatusFilter]);

    const summary = data?.summary || {};
    const displayDateLong = new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-IN', {
        weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
    });

    return (
        <div className="min-h-screen bg-[#F1F5F9] dark:bg-slate-950 text-slate-800 dark:text-slate-100 pb-28 font-sans italic overflow-x-hidden">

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

            {/* 🔥 FULL-WIDTH CURVED BLUE HEADER 🔥 */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative z-20 overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50" />

                <div className="w-full flex justify-between items-center relative z-10">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="text-center flex flex-col items-center">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Attendance Hub
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1 not-italic flex items-center gap-1.5">
                            <ShieldCheck size={13} /> Live Campus Presence & Leave Command • {data?.session || ''}
                        </p>

                        {/* DATE SWITCHER BAR */}
                        <div className="mt-4 inline-flex items-center gap-2 bg-white/20 backdrop-blur-md border border-white/30 p-1.5 rounded-2xl shadow-md not-italic">
                            <button
                                onClick={() => shiftDate(-1)}
                                className="p-2 rounded-xl hover:bg-white/20 transition-all active:scale-90"
                                title="Previous Day"
                            >
                                <ChevronLeft size={16} />
                            </button>

                            <label className="relative flex items-center gap-2 px-3 py-1 cursor-pointer">
                                <Calendar size={14} />
                                <span className="text-xs font-black uppercase tracking-wider">
                                    {selectedDate === todayStr ? `Today • ${displayDateLong}` : displayDateLong}
                                </span>
                                <input
                                    type="date"
                                    max={todayStr}
                                    value={selectedDate}
                                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                />
                            </label>

                            <button
                                onClick={() => shiftDate(1)}
                                disabled={selectedDate >= todayStr}
                                className="p-2 rounded-xl hover:bg-white/20 disabled:opacity-30 transition-all active:scale-90"
                                title="Next Day"
                            >
                                <ChevronRight size={16} />
                            </button>
                        </div>
                    </div>

                    <button
                        onClick={() => fetchLiveAttendance(selectedDate)}
                        disabled={loading}
                        title="Sync Live Attendance"
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm hover:bg-white/30"
                    >
                        <RefreshCw size={22} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* MAIN CONTENT CONTAINER */}
            <div className="w-full px-4 md:px-10 -mt-12 relative z-30 space-y-6">

                {loading && !data ? (
                    <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] py-32 flex flex-col items-center justify-center gap-4 shadow-sm border border-slate-200 dark:border-slate-800">
                        <div className="w-12 h-12 border-4 border-slate-200 dark:border-slate-800 border-t-[#42A5F5] rounded-full animate-spin" />
                        <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400 animate-pulse">
                            Compiling Campus Attendance Registers...
                        </p>
                    </div>
                ) : (
                    <>
                        {/* ========================================================== */}
                        {/* HERO ROW: ATTENDANCE PULSE + ACTION COUNTERS               */}
                        {/* ========================================================== */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

                            {/* LEFT: LIVE ATTENDANCE RING OR HOLIDAY BANNER */}
                            {summary.isHolidayPaused ? (
                                <motion.div
                                    initial={{ opacity: 0, y: 15 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className={`lg:col-span-7 relative overflow-hidden bg-gradient-to-br text-white p-7 md:p-8 rounded-[2.5rem] shadow-xl flex flex-col sm:flex-row items-center justify-between gap-6 ${
                                        summary.offDayType === 'PTM'
                                            ? 'from-indigo-500 via-purple-600 to-violet-600 shadow-purple-500/20'
                                            : 'from-amber-500 via-orange-500 to-rose-500 shadow-orange-500/20'
                                    }`}
                                >
                                    <div className="absolute -right-8 -top-8 opacity-15 pointer-events-none">
                                        {summary.offDayType === 'PTM' ? <Users size={180} /> : <Sun size={180} />}
                                    </div>

                                    <div className="flex items-center gap-5 relative z-10">
                                        <div className="w-20 h-20 rounded-3xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center shrink-0 shadow-lg">
                                            {summary.offDayType === 'PTM' ? <Users size={38} /> : <Sun size={40} />}
                                        </div>
                                        <div>
                                            <span className="inline-block px-3 py-1 rounded-full bg-black/20 text-[10px] font-black uppercase tracking-[0.2em] not-italic mb-2">
                                                {summary.offDayType === 'PTM'
                                                    ? 'PTM Day • Academic Calendar'
                                                    : summary.isSunday
                                                        ? 'Weekly Off • Sunday'
                                                        : 'Declared Holiday'}
                                            </span>
                                            <h3 className="text-2xl md:text-3xl font-black tracking-tight leading-tight">
                                                {summary.holidayTitle || 'Sunday Weekly Off'}
                                            </h3>
                                            <p className="text-xs md:text-sm font-bold text-white/90 mt-1.5 not-italic max-w-md">
                                                {summary.holidaySubtitle || 'Campus is closed on this date. Attendance registers are not required.'}
                                            </p>
                                        </div>
                                    </div>

                                    <button
                                        onClick={() => shiftDate(-1)}
                                        className="relative z-10 px-5 py-3.5 rounded-2xl bg-white text-orange-600 hover:bg-orange-50 font-black uppercase text-xs tracking-widest shadow-lg flex items-center gap-2 shrink-0 transition-all active:scale-95 not-italic"
                                    >
                                        <ChevronLeft size={16} /> Previous Day
                                    </button>
                                </motion.div>
                            ) : (
                                <motion.div
                                    initial={{ opacity: 0, y: 15 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="lg:col-span-7 bg-white dark:bg-slate-900 p-7 rounded-[2.5rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-center gap-7"
                                >
                                    {/* Circular Progress Ring */}
                                    <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                                        <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                                            <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="12" className="text-slate-100 dark:text-slate-800" />
                                            <circle
                                                cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="12"
                                                strokeLinecap="round"
                                                strokeDasharray={314.16}
                                                strokeDashoffset={314.16 - (314.16 * Math.min(100, summary.attendancePercentage || 0)) / 100}
                                                className={`transition-all duration-700 ${
                                                    (summary.attendancePercentage || 0) >= 80 ? 'text-emerald-500'
                                                        : (summary.attendancePercentage || 0) >= 60 ? 'text-amber-500'
                                                            : 'text-rose-500'
                                                }`}
                                            />
                                        </svg>
                                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                                            <span className="text-3xl font-black text-slate-800 dark:text-white leading-none">
                                                {summary.attendancePercentage || 0}%
                                            </span>
                                            <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 mt-1 not-italic">
                                                Present Rate
                                            </span>
                                        </div>
                                    </div>

                                    {/* Stats Breakdown */}
                                    <div className="flex-1 w-full space-y-4">
                                        <div className="flex items-center justify-between flex-wrap gap-2">
                                            <div>
                                                <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400">
                                                    Campus Presence Summary
                                                </p>
                                                <h3 className="text-2xl font-black text-slate-800 dark:text-white mt-0.5">
                                                    {summary.totalStudents || 0} Active Students
                                                </h3>
                                            </div>
                                            <span className="px-3.5 py-1.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black uppercase tracking-wider not-italic">
                                                {summary.markedClassesCount || 0} / {summary.totalClasses || 0} Classes Marked
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 not-italic">
                                            <div className="p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20">
                                                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Present</p>
                                                <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{summary.presentCount || 0}</p>
                                            </div>
                                            <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20">
                                                <p className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">Late</p>
                                                <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{summary.lateCount || 0}</p>
                                            </div>
                                            <div className="p-3.5 rounded-2xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/20">
                                                <p className="text-[10px] font-black uppercase tracking-wider text-rose-500">Absent</p>
                                                <p className="text-2xl font-black text-rose-500 mt-0.5">{summary.absentCount || 0}</p>
                                            </div>
                                            <div className="p-3.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20">
                                                <p className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">On Leave</p>
                                                <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-0.5">{summary.onLeaveCount || 0}</p>
                                            </div>
                                        </div>
                                    </div>
                                </motion.div>
                            )}

                            {/* RIGHT: ADMIN ATTENTION CARDS */}
                            <motion.div
                                initial={{ opacity: 0, y: 15 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.05 }}
                                className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3.5"
                            >
                                {/* Pending Classes Alert */}
                                <div
                                    onClick={() => { setActiveTab('classes'); setClassStatusFilter('PENDING'); }}
                                    className="cursor-pointer bg-white dark:bg-slate-900 p-4 px-5 rounded-[1.75rem] border border-slate-200/80 dark:border-slate-800 hover:border-rose-300 shadow-sm flex items-center justify-between transition-all"
                                >
                                    <div className="flex items-center gap-3.5">
                                        <div className={`p-3 rounded-2xl ${(summary.unmarkedClassesCount || 0) > 0 ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-500' : 'bg-emerald-50 text-emerald-500'}`}>
                                            <Clock size={20} />
                                        </div>
                                        <div className="not-italic">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Unmarked Classes</p>
                                            <p className="text-sm font-black text-slate-700 dark:text-slate-200">
                                                {summary.isHolidayPaused
                                                    ? `${summary.offDayType || 'Holiday'} • No Registers Due`
                                                    : (summary.unmarkedClassesCount || 0) > 0
                                                        ? 'Awaiting Teacher Entry'
                                                        : 'All Registers Submitted ✅'}
                                            </p>
                                        </div>
                                    </div>
                                    <span className={`text-2xl font-black ${(summary.unmarkedClassesCount || 0) > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                                        {summary.unmarkedClassesCount || 0}
                                    </span>
                                </div>

                                {/* Pending Leave Requests */}
                                <div
                                    onClick={() => { setActiveTab('leaves'); setLeaveStatusFilter('Pending'); }}
                                    className="cursor-pointer bg-white dark:bg-slate-900 p-4 px-5 rounded-[1.75rem] border border-slate-200/80 dark:border-slate-800 hover:border-blue-300 shadow-sm flex items-center justify-between transition-all"
                                >
                                    <div className="flex items-center gap-3.5">
                                        <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                            <FileText size={20} />
                                        </div>
                                        <div className="not-italic">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Pending Leave Requests</p>
                                            <p className="text-sm font-black text-slate-700 dark:text-slate-200">Across All Classes</p>
                                        </div>
                                    </div>
                                    <span className="text-2xl font-black text-[#42A5F5]">
                                        {summary.pendingLeavesCount || 0}
                                    </span>
                                </div>

                                {/* Low Attendance <75% */}
                                <div
                                    onClick={() => setActiveTab('chronic')}
                                    className="cursor-pointer bg-white dark:bg-slate-900 p-4 px-5 rounded-[1.75rem] border border-slate-200/80 dark:border-slate-800 hover:border-amber-300 shadow-sm flex items-center justify-between transition-all"
                                >
                                    <div className="flex items-center gap-3.5">
                                        <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-500">
                                            <TrendingDown size={20} />
                                        </div>
                                        <div className="not-italic">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Low Attendance Alert</p>
                                            <p className="text-sm font-black text-slate-700 dark:text-slate-200">Students Below 75% Norm</p>
                                        </div>
                                    </div>
                                    <span className="text-2xl font-black text-amber-500">
                                        {summary.lowAttendanceCount || 0}
                                    </span>
                                </div>
                            </motion.div>
                        </div>

                        {/* ========================================================== */}
                        {/* TAB BAR                                                    */}
                        {/* ========================================================== */}
                        <div className="flex flex-wrap gap-2 bg-white dark:bg-slate-900 p-2 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                            {[
                                { id: 'classes', label: 'Class-Wise Matrix', icon: Layers, count: data?.classMatrix?.length || 0 },
                                { id: 'absentees', label: 'Absent / Late / Leave', icon: UserX, count: data?.absenteesList?.length || 0 },
                                { id: 'leaves', label: 'School Leave Hub', icon: FileText, count: summary.pendingLeavesCount || 0 },
                                { id: 'chronic', label: 'Below 75% Radar', icon: TrendingDown, count: summary.lowAttendanceCount || 0 }
                            ].map(tab => {
                                const Icon = tab.icon;
                                const isActive = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`flex-1 min-w-[150px] py-3.5 px-4 rounded-[1.5rem] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                            isActive
                                                ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/25'
                                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                        }`}
                                    >
                                        <Icon size={15} />
                                        <span>{tab.label}</span>
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] not-italic ${
                                            isActive ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                        }`}>
                                            {tab.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* ========================================================== */}
                        {/* TAB 1: CLASS-WISE LIVE MATRIX                              */}
                        {/* ========================================================== */}
                        {activeTab === 'classes' && (
                            summary.isHolidayPaused ? (
                                <motion.div
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className="bg-white dark:bg-slate-900 p-12 md:p-16 rounded-[2.5rem] border border-amber-200/80 dark:border-amber-500/20 text-center space-y-4 shadow-sm"
                                >
                                    <div className="w-20 h-20 rounded-3xl bg-amber-50 dark:bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                                        <Sun size={40} />
                                    </div>
                                    <h3 className="text-2xl font-black text-slate-800 dark:text-white">
                                        {summary.holidayTitle || 'Sunday Weekly Off'}
                                    </h3>
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest max-w-md mx-auto not-italic">
                                        No class attendance registers are expected on {displayDateLong}. Switch to a previous working day to inspect class sheets.
                                    </p>
                                    <button
                                        onClick={() => shiftDate(-1)}
                                        className="mt-2 inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[#42A5F5] hover:bg-blue-600 text-white font-black uppercase text-xs tracking-widest shadow-lg shadow-blue-500/25 transition-all active:scale-95 not-italic"
                                    >
                                        <ChevronLeft size={16} /> View Previous Day's Registers
                                    </button>
                                </motion.div>
                            ) : (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                                <div className="flex flex-wrap gap-2">
                                    {[
                                        { id: 'ALL', label: `All Classes (${data?.classMatrix?.length || 0})` },
                                        { id: 'MARKED', label: `Marked (${summary.markedClassesCount || 0})` },
                                        { id: 'PENDING', label: `Not Marked (${summary.unmarkedClassesCount || 0})` }
                                    ].map(f => (
                                        <button
                                            key={f.id}
                                            onClick={() => setClassStatusFilter(f.id)}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all not-italic ${
                                                classStatusFilter === f.id
                                                    ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                                                    : 'bg-white dark:bg-slate-900 text-slate-500 border border-slate-200 dark:border-slate-800'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                                    {filteredClasses.map(cls => (
                                        <div
                                            key={cls.grade}
                                            className={`bg-white dark:bg-slate-900 p-6 rounded-[2rem] border shadow-sm flex flex-col justify-between gap-4 transition-all ${
                                                cls.isMarked
                                                    ? 'border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5]/60'
                                                    : 'border-rose-200 dark:border-rose-500/30 bg-rose-50/20 dark:bg-rose-950/10'
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-base ${
                                                        cls.isMarked
                                                            ? 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                                            : 'bg-rose-100 dark:bg-rose-500/20 text-rose-500'
                                                    }`}>
                                                        {cls.grade}
                                                    </div>
                                                    <div>
                                                        <h4 className="text-lg font-black text-slate-800 dark:text-white">
                                                            Class {cls.grade}
                                                        </h4>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                            Tr: {cls.teacherName} • {cls.totalStudents} Std
                                                        </p>
                                                    </div>
                                                </div>

                                                {cls.isMarked ? (
                                                    <span className="px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider not-italic">
                                                        {cls.percentage}%
                                                    </span>
                                                ) : (
                                                    <span className="px-3 py-1 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] font-black uppercase tracking-wider not-italic animate-pulse">
                                                        Pending
                                                    </span>
                                                )}
                                            </div>

                                            {cls.isMarked ? (
                                                <>
                                                    <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                        <div
                                                            style={{ width: `${cls.percentage}%` }}
                                                            className={`h-full rounded-full transition-all duration-500 ${
                                                                cls.percentage >= 80 ? 'bg-emerald-500' : cls.percentage >= 60 ? 'bg-amber-500' : 'bg-rose-500'
                                                            }`}
                                                        />
                                                    </div>

                                                    <div className="grid grid-cols-4 gap-2 text-center not-italic">
                                                        <div className="p-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10">
                                                            <p className="text-[9px] font-black uppercase text-emerald-600">Present</p>
                                                            <p className="text-base font-black text-emerald-600">{cls.present}</p>
                                                        </div>
                                                        <div className="p-2 rounded-xl bg-amber-50/70 dark:bg-amber-500/10">
                                                            <p className="text-[9px] font-black uppercase text-amber-600">Late</p>
                                                            <p className="text-base font-black text-amber-600">{cls.late || 0}</p>
                                                        </div>
                                                        <div className="p-2 rounded-xl bg-rose-50/70 dark:bg-rose-500/10">
                                                            <p className="text-[9px] font-black uppercase text-rose-500">Absent</p>
                                                            <p className="text-base font-black text-rose-500">{cls.absent}</p>
                                                        </div>
                                                        <div className="p-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10">
                                                            <p className="text-[9px] font-black uppercase text-indigo-600">Leave</p>
                                                            <p className="text-base font-black text-indigo-600">{cls.onLeave}</p>
                                                        </div>
                                                    </div>

                                                    <button
                                                        onClick={() => setInspectClass(cls)}
                                                        className="w-full py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-[#42A5F5] text-slate-700 dark:text-slate-200 hover:text-white font-black uppercase text-[11px] tracking-widest flex items-center justify-center gap-2 transition-all active:scale-95 not-italic"
                                                    >
                                                        <Eye size={14} /> View Attendance Sheet
                                                    </button>
                                                </>
                                            ) : (
                                                <div className="space-y-3 not-italic">
                                                    <p className="text-xs font-bold text-rose-500/90 bg-rose-50 dark:bg-rose-500/10 p-3 rounded-xl">
                                                        Attendance register has not been submitted for {displayDateLong}.
                                                    </p>
                                                    <div className="flex gap-2">
                                                        <button
                                                            onClick={() => pingTeacherWhatsApp(cls)}
                                                            className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black uppercase text-[10px] tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95"
                                                        >
                                                            <MessageCircle size={13} /> Ping Teacher
                                                        </button>
                                                        <button
                                                            onClick={() => setInspectClass(cls)}
                                                            className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-[10px] tracking-wider hover:bg-slate-200 transition-all"
                                                        >
                                                            Roster
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </motion.div>
                            )
                        )}

                        {/* ========================================================== */}
                        {/* TAB 2: ABSENTEES & ON-LEAVE RADAR                          */}
                        {/* ========================================================== */}
                        {activeTab === 'absentees' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                                <div className="bg-white dark:bg-slate-900 p-4 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row gap-3">
                                    <div className="relative flex-1">
                                        <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            value={absentSearch}
                                            onChange={(e) => setAbsentSearch(e.target.value)}
                                            placeholder="Search student by name, class, or ID..."
                                            className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5] not-italic"
                                        />
                                    </div>
                                    <div className="flex gap-2 not-italic">
                                        {['ALL', 'Absent', 'Late', 'On Leave'].map(st => (
                                            <button
                                                key={st}
                                                onClick={() => setAbsentStatusFilter(st)}
                                                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                    absentStatusFilter === st
                                                        ? 'bg-[#42A5F5] text-white shadow-sm'
                                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300'
                                                }`}
                                            >
                                                {st === 'ALL' ? 'All' : st}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {filteredAbsentees.length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                        <CheckCircle2 size={44} className="mx-auto text-emerald-500 mb-3" />
                                        <p className="text-lg font-black text-slate-700 dark:text-slate-200">Zero Matching Absentees!</p>
                                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">
                                            Everyone in marked classes is present for {displayDateLong}.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {filteredAbsentees.map(stu => (
                                            <div
                                                key={`${stu._id}-${stu.status}`}
                                                className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-4"
                                            >
                                                <div className="flex items-center gap-4 min-w-0">
                                                    <img
                                                        src={stu.avatar}
                                                        alt={stu.name}
                                                        onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                        className="w-14 h-14 rounded-2xl object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <h4 className="text-base font-black text-slate-800 dark:text-white capitalize truncate">
                                                                {stu.name}
                                                            </h4>
                                                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider not-italic ${
                                                                stu.status === 'Late'
                                                                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400'
                                                                    : stu.status === 'On Leave'
                                                                        ? 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                                                                        : 'bg-rose-100 dark:bg-rose-500/20 text-rose-600'
                                                            }`}>
                                                                {stu.status}
                                                            </span>
                                                        </div>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mt-1 not-italic">
                                                            Class {stu.grade} • ID: {stu.enrollmentNo}
                                                        </p>
                                                    </div>
                                                </div>

                                                {stu.status === 'Absent' || stu.status === 'Late' ? (
                                                    <button
                                                        onClick={() => pingParentWhatsApp(stu, stu.status === 'Late' ? 'late' : 'absent')}
                                                        className={`px-3.5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 shrink-0 not-italic ${
                                                            stu.status === 'Late'
                                                                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 hover:bg-amber-500 hover:text-white'
                                                                : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500 hover:text-white'
                                                        }`}
                                                    >
                                                        <MessageCircle size={13} /> Inform Parent
                                                    </button>
                                                ) : (
                                                    <span className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shrink-0 not-italic">
                                                        <Lock size={12} /> Approved
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 3: SCHOOL-WIDE LEAVE HUB (ADMIN OVERRIDE READY)        */}
                        {/* ========================================================== */}
                        {activeTab === 'leaves' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                                <div className="flex flex-wrap gap-2">
                                    {['ALL', 'Pending', 'Confirmed', 'Rejected'].map(st => (
                                        <button
                                            key={st}
                                            onClick={() => setLeaveStatusFilter(st)}
                                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all not-italic ${
                                                leaveStatusFilter === st
                                                    ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                                                    : 'bg-white dark:bg-slate-900 text-slate-500 border border-slate-200 dark:border-slate-800'
                                            }`}
                                        >
                                            {st === 'ALL' ? 'All Applications' : st}
                                        </button>
                                    ))}
                                </div>

                                {filteredLeaves.length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center text-slate-400 font-bold uppercase text-xs tracking-widest">
                                        No leave applications found in this category.
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                        {filteredLeaves.map(lv => {
                                            const fromFmt = new Date(lv.fromDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
                                            const toFmt = lv.toDate ? new Date(lv.toDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : null;
                                            const docFullUrl = lv.document?.startsWith('http') ? lv.document : `${backendOrigin}${lv.document}`;

                                            return (
                                                <div
                                                    key={lv._id}
                                                    className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4"
                                                >
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="flex items-center gap-3.5">
                                                            <img
                                                                src={lv.avatar}
                                                                alt={lv.studentName}
                                                                onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                                className="w-12 h-12 rounded-2xl object-cover bg-slate-100 dark:bg-slate-800"
                                                            />
                                                            <div>
                                                                <h4 className="text-base font-black text-slate-800 dark:text-white capitalize">
                                                                    {lv.studentName}
                                                                </h4>
                                                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider not-italic">
                                                                    Class {lv.grade} • ID: {lv.enrollmentNo}
                                                                </p>
                                                            </div>
                                                        </div>

                                                        <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider not-italic ${
                                                            lv.status === 'Confirmed'
                                                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600'
                                                                : lv.status === 'Rejected'
                                                                    ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-600'
                                                                    : 'bg-amber-100 dark:bg-amber-500/20 text-amber-600'
                                                        }`}>
                                                            {lv.status}
                                                        </span>
                                                    </div>

                                                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-2 not-italic">
                                                        <div>
                                                            <p className="text-xs font-black text-[#42A5F5] uppercase tracking-wider">{lv.reason}</p>
                                                            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5">
                                                                {lv.leaveType === 'Multiple Days' && toFmt ? `${fromFmt} → ${toFmt}` : fromFmt}
                                                            </p>
                                                        </div>

                                                        {lv.document && (
                                                            <button
                                                                onClick={() => setViewDocUrl(docFullUrl)}
                                                                className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#42A5F5] text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 hover:border-[#42A5F5] transition-all"
                                                            >
                                                                <FileText size={13} /> {lv.documentType || 'View Doc'}
                                                            </button>
                                                        )}
                                                    </div>

                                                    {lv.status === 'Pending' && (
                                                        <div className="flex gap-3 pt-1 not-italic">
                                                            <button
                                                                disabled={updatingLeaveId === lv._id}
                                                                onClick={() => handleLeaveAction(lv._id, 'Confirmed')}
                                                                className="flex-1 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black uppercase text-xs tracking-wider flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95"
                                                            >
                                                                <Check size={15} /> Confirm
                                                            </button>
                                                            <button
                                                                disabled={updatingLeaveId === lv._id}
                                                                onClick={() => handleLeaveAction(lv._id, 'Rejected')}
                                                                className="flex-1 py-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase text-xs tracking-wider flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95"
                                                            >
                                                                <Ban size={15} /> Reject
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* ========================================================== */}
                        {/* TAB 4: CHRONIC LOW ATTENDANCE RADAR (< 75%)                */}
                        {/* ========================================================== */}
                        {activeTab === 'chronic' && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                                {(data?.lowAttendanceStudents || []).length === 0 ? (
                                    <div className="bg-white dark:bg-slate-900 p-16 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                        <CheckCircle2 size={44} className="mx-auto text-emerald-500 mb-3" />
                                        <p className="text-lg font-black text-slate-700 dark:text-slate-200">All Students Above 75%!</p>
                                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">
                                            No chronic low-attendance alerts for the {data?.session} session.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {data.lowAttendanceStudents.map(stu => (
                                            <div
                                                key={stu._id}
                                                className="bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-4"
                                            >
                                                <div className="flex items-center gap-4 min-w-0">
                                                    <img
                                                        src={stu.avatar}
                                                        alt={stu.name}
                                                        onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                        className="w-14 h-14 rounded-2xl object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                                                    />
                                                    <div className="min-w-0">
                                                        <h4 className="text-base font-black text-slate-800 dark:text-white capitalize truncate">
                                                            {stu.name}
                                                        </h4>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mt-0.5 not-italic">
                                                            Class {stu.grade} • ID: {stu.enrollmentNo}
                                                        </p>
                                                        <p className="text-[11px] font-black text-slate-500 dark:text-slate-400 mt-1 not-italic">
                                                            Present: <span className="text-emerald-500">{stu.presentDays}</span> / {stu.workingDays} days • Leave: <span className="text-amber-500">{stu.leaveDays}</span>
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="flex flex-col items-end gap-2 shrink-0 not-italic">
                                                    <span className="text-xl font-black text-rose-500">{stu.percentage}%</span>
                                                    <button
                                                        onClick={() => pingParentWhatsApp(stu, 'chronic')}
                                                        className="px-3.5 py-2 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                                    >
                                                        <MessageCircle size={13} /> Alert Parent
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </motion.div>
                        )}
                    </>
                )}
            </div>

            {/* ========================================================== */}
            {/* MODAL 1: CLASS ATTENDANCE SHEET INSPECTOR                  */}
            {/* ========================================================== */}
            <AnimatePresence>
                {inspectClass && (
                    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setInspectClass(null)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.94, opacity: 0, y: 20 }}
                            className="relative z-10 w-full max-w-2xl max-h-[85vh] bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
                        >
                            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                <div>
                                    <h3 className="text-xl font-black text-slate-800 dark:text-white">
                                        Class {inspectClass.grade} Register
                                    </h3>
                                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400 not-italic">
                                        {displayDateLong} • Class Tr: {inspectClass.teacherName}
                                    </p>
                                </div>
                                <button onClick={() => setInspectClass(null)} className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-rose-500 hover:text-white transition-all">
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="overflow-y-auto p-5 divide-y divide-slate-100 dark:divide-slate-800">
                                {(inspectClass.studentsSheet || []).map(stu => (
                                    <div key={stu._id} className="py-3.5 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <img
                                                src={stu.avatar}
                                                alt={stu.name}
                                                onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                className="w-10 h-10 rounded-xl object-cover bg-slate-100 dark:bg-slate-800"
                                            />
                                            <div className="min-w-0">
                                                <p className="text-sm font-black text-slate-800 dark:text-white capitalize truncate">{stu.name}</p>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase not-italic">{stu.enrollmentNo}</p>
                                            </div>
                                        </div>

                                        <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider not-italic ${
                                            stu.status === 'Present'
                                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600'
                                                : stu.status === 'Late'
                                                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400'
                                                    : stu.status === 'Absent'
                                                        ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-600'
                                                        : stu.status === 'On Leave'
                                                            ? 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                                        }`}>
                                            {stu.status}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ========================================================== */}
            {/* MODAL 2: LEAVE DOCUMENT VIEWER                             */}
            {/* ========================================================== */}
            <AnimatePresence>
                {viewDocUrl && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 md:p-8">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setViewDocUrl('')}
                            className="absolute inset-0 bg-slate-950/75 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.94, opacity: 0 }}
                            className="relative z-10 w-full max-w-4xl h-[85vh] bg-white dark:bg-slate-900 rounded-[2rem] shadow-2xl overflow-hidden flex flex-col"
                        >
                            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between not-italic">
                                <h3 className="text-base font-black text-slate-800 dark:text-white uppercase tracking-wider">
                                    Leave Attachment Preview
                                </h3>
                                <div className="flex items-center gap-3">
                                    <a
                                        href={viewDocUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="px-4 py-2 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase tracking-wider"
                                    >
                                        Open / Download
                                    </a>
                                    <button onClick={() => setViewDocUrl('')} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-rose-500 hover:text-white">
                                        <X size={18} />
                                    </button>
                                </div>
                            </div>
                            <iframe src={viewDocUrl} title="Leave Document" className="w-full flex-1 bg-slate-100" />
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminAttendanceMonitor;