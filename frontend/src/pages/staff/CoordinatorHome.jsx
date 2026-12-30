import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Users, CheckSquare, QrCode, Shuffle, BookOpenCheck, CalendarDays,
    Calendar, FileText, Wallet, Clock, CheckCircle2, AlertCircle,
    ArrowRight, ArrowUpRight, Sparkles, Megaphone, RefreshCw,
    ShieldCheck, Layers, Bell, ClipboardCheck, MessageSquare, Zap,
    Radio, FilePlus, Video, BarChart3, MessageCircle, BookOpen, Send
} from 'lucide-react';
import { motion } from 'framer-motion';
import API from '../../api';
import { hasPermission } from '../../utils/permissions';

const CoordinatorHome = ({ user, searchQuery = '' }) => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [summary, setSummary] = useState(null);
    const [pendingLeaves, setPendingLeaves] = useState([]);
    const [recentNotices, setRecentNotices] = useState([]);
    const [studentLeavesCount, setStudentLeavesCount] = useState(0);
    const [supportCount, setSupportCount] = useState(0);
    const [myDuties, setMyDuties] = useState([]);

    const fetchDashboard = async (manual = false) => {
        try {
            if (manual) setRefreshing(true);
            else setLoading(true);

            const [sumRes, leavesRes, noticeRes, stuLeaveRes, supportRes, dutiesRes] = await Promise.all([
                API.get('/staff-ops/coordinator/home-summary').catch(() => ({ data: null })),
                API.get('/staff-ops/leaves/list?scope=all').catch(() => ({ data: [] })),
                API.get('/notices/my-notices').catch(() => ({ data: null })),
                user?.assignedClass
                    ? API.get('/leaves/pending-count').catch(() => ({ data: { count: 0 } }))
                    : Promise.resolve({ data: { count: 0 } }),
                API.get('/support/pending-count').catch(() => ({ data: { count: 0 } })),
                API.get('/staff-ops/arrangements/my-duties').catch(() => ({ data: { duties: [] } }))
            ]);

            if (sumRes?.data) setSummary(sumRes.data);

            const allLeaves = Array.isArray(leavesRes?.data) ? leavesRes.data : [];
            setPendingLeaves(allLeaves.filter((l) => l.status === 'Pending').slice(0, 4));

            const noticeList = noticeRes?.data?.notices || noticeRes?.data?.data || [];
            setRecentNotices(Array.isArray(noticeList) ? noticeList.slice(0, 3) : []);

            setStudentLeavesCount(Number(stuLeaveRes?.data?.count) || 0);
            setSupportCount(Number(supportRes?.data?.count) || 0);
            setMyDuties(Array.isArray(dutiesRes?.data?.duties) ? dutiesRes.data.duties : []);
        } catch (err) {
            console.error('Coordinator dashboard error:', err);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        fetchDashboard(false);
        const onFocus = () => fetchDashboard(true);
        window.addEventListener('focus', onFocus);
        return () => window.removeEventListener('focus', onFocus);
    }, []);

    const todayFormatted = new Date().toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });

    const staff = summary?.staff || {};
    const stuClasses = summary?.studentClasses || {};
    const unmarked = stuClasses.unmarkedClasses || [];
    const staffPresentCount = (staff.present || 0) + (staff.late || 0) + (staff.halfDay || 0);
    const staffPresentPct = staff.total > 0 ? Math.round((staffPresentCount / staff.total) * 100) : 0;
    const classMarkedPct = stuClasses.total > 0 ? Math.round(((stuClasses.marked || 0) / stuClasses.total) * 100) : 0;

    // 1. OPERATIONS & ADMIN-DELEGATED CONTROLS
    const operationsModules = useMemo(
        () =>
            [
                hasPermission(user, 'manageStaffAttendance') && {
                    title: 'Staff Attendance & QR',
                    subtitle: 'Daily roll call, 45s rotating QR & staff leaves',
                    tag: 'Daily Ops',
                    highlight: true,
                    icon: <QrCode size={21} />,
                    path: '/staff/attendance',
                    badge: summary?.pendingStaffLeaves || 0,
                    accent: 'bg-blue-50 text-[#1E6FD9] group-hover:bg-[#42A5F5] group-hover:text-white'
                },
                hasPermission(user, 'proxyAttendance') && {
                    title: 'Proxy Class Attendance',
                    subtitle: user?.assignedClass
                        ? `Class ${user.assignedClass} + Proxy register for all classes`
                        : 'Enter student attendance from classroom register',
                    tag: 'Register',
                    icon: <CheckSquare size={21} />,
                    path: '/teacher/attendance',
                    badge: unmarked.length,
                    accent: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white'
                },
                hasPermission(user, 'manageArrangements') && {
                    title: 'Morning Arrangements',
                    subtitle: 'Auto-match free teachers for absent periods',
                    tag: 'Substitution',
                    icon: <Shuffle size={21} />,
                    path: '/staff/arrangements',
                    accent: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white'
                },
                hasPermission(user, 'viewTeachingLogs') && {
                    title: 'Daily Teaching Audit',
                    subtitle: 'Review topics taught & student diary sync',
                    tag: 'Audit',
                    icon: <BookOpenCheck size={21} />,
                    path: '/teaching-logs/audit',
                    accent: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white'
                },

                hasPermission(user, 'manageTeachingPlans') && {
                    title: 'Teaching Planner & PDFs',
                    subtitle: 'Assign daily targets & upload PDF briefs to teachers',
                    tag: 'Planner',
                    highlight: true,
                    icon: <ClipboardCheck size={21} />,
                    path: '/teaching-planner',
                    accent: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white'
                },
                // Always-ON for Coordinator
                {
                    title: 'Faculty Schedule',
                    subtitle: 'Live radar of who is in class or free right now',
                    tag: 'Live Radar',
                    icon: <Radio size={21} />,
                    path: '/admin/faculty-tracking',
                    accent: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white'
                },
                hasPermission(user, 'manageTimetable') && {
                    title: 'Timetable Matrix',
                    subtitle: 'Build, edit & sync school class timetables',
                    tag: 'Delegated',
                    icon: <CalendarDays size={21} />,
                    path: '/admin/timetable',
                    accent: 'bg-violet-50 text-violet-600 group-hover:bg-violet-500 group-hover:text-white'
                },
                hasPermission(user, 'manageDatesheet') && {
                    title: 'Manage Datesheets',
                    subtitle: 'Generate & publish official exam schedules',
                    tag: 'Delegated',
                    icon: <Calendar size={21} />,
                    path: '/admin/datesheet',
                    accent: 'bg-rose-50 text-rose-600 group-hover:bg-rose-500 group-hover:text-white'
                },
                hasPermission(user, 'manageAdmitCards') && {
                    title: 'Admit Cards',
                    subtitle: 'Generate hall tickets & manage fee-due holds',
                    tag: 'Delegated',
                    icon: <ClipboardCheck size={21} />,
                    path: '/admin/admit-card',
                    accent: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white'
                },
                hasPermission(user, 'manageCalendar') && {
                    title: 'Manage Calendar',
                    subtitle: 'Declare holidays, PTMs, exams & annual events',
                    tag: 'Delegated',
                    icon: <Calendar size={21} />,
                    path: '/admin/academic-calendar',
                    accent: 'bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white'
                },
                hasPermission(user, 'manageNotices') && {
                    title: 'Publish Global Notice',
                    subtitle: 'Send circulars to all campus, staff & drivers',
                    tag: 'Delegated',
                    icon: <Megaphone size={21} />,
                    path: '/admin/global-notice',
                    accent: 'bg-orange-50 text-orange-600 group-hover:bg-orange-500 group-hover:text-white'
                },
                hasPermission(user, 'manageFeedback') && {
                    title: 'Feedback Engine',
                    subtitle: 'Launch feedback polls & view faculty ratings',
                    tag: 'Delegated',
                    icon: <MessageSquare size={21} />,
                    path: '/admin/feedback',
                    accent: 'bg-teal-50 text-teal-600 group-hover:bg-teal-500 group-hover:text-white'
                },
                hasPermission(user, 'manageSessionUpgrade') && {
                    title: 'Session Upgrade',
                    subtitle: 'Promote students & transition academic session',
                    tag: 'Delegated',
                    icon: <Zap size={21} />,
                    path: '/admin/session-upgrade',
                    accent: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white'
                }
            ].filter(Boolean),
        [user, summary?.pendingStaffLeaves, unmarked.length]
    );

    // 2. MY TEACHING WORKSPACE (All Teacher Modules for Teaching Coordinators & Class Teachers)
    const teachingModules = useMemo(
        () =>
            [
                !hasPermission(user, 'proxyAttendance') && user?.assignedClass && {
                    title: `Class ${user.assignedClass} Attendance`,
                    subtitle: 'Mark daily Present, Late & Absent for your class',
                    tag: 'Class Teacher',
                    icon: <CheckSquare size={21} />,
                    path: '/teacher/attendance',
                    accent: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white'
                },
                user?.assignedClass && {
                    title: 'Student Leave Requests',
                    subtitle: `Approve or decline leaves for Class ${user.assignedClass}`,
                    tag: 'Class Teacher',
                    badge: studentLeavesCount,
                    icon: <FileText size={21} />,
                    path: '/teacher/leave-requests',
                    accent: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white'
                },
                user?.assignedClass && {
                    title: `Class ${user.assignedClass} List`,
                    subtitle: 'Student directory, contact & parent profiles',
                    tag: 'Class Teacher',
                    icon: <Users size={21} />,
                    path: '/teacher/students',
                    accent: 'bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white'
                },
                {
                    title: 'My Teaching Schedule',
                    subtitle: 'Your personal daily periods & classrooms',
                    tag: 'Timetable',
                    icon: <CalendarDays size={21} />,
                    path: '/timetable',
                    accent: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-500 group-hover:text-white'
                },
                {
                    title: 'My Teaching Plans',
                    subtitle: 'View assigned daily targets & planner PDFs',
                    tag: 'Planner',
                    icon: <BookOpen size={21} />,
                    path: '/my-teaching-plan',
                    accent: 'bg-blue-50 text-[#1E6FD9] group-hover:bg-[#42A5F5] group-hover:text-white'
                },
                {
                    title: 'My Teaching Log',
                    subtitle: 'Log topics you taught & auto-sync Class Diary',
                    tag: 'Class Diary',
                    icon: <BookOpenCheck size={21} />,
                    path: '/teaching-logs',
                    accent: 'bg-teal-50 text-teal-600 group-hover:bg-teal-500 group-hover:text-white'
                },
                {
                    title: 'Assignments',
                    subtitle: 'Create homework & grade student submissions',
                    tag: 'Homework',
                    icon: <FilePlus size={21} />,
                    path: '/teacher/assignments',
                    accent: 'bg-violet-50 text-violet-600 group-hover:bg-violet-500 group-hover:text-white'
                },
                {
                    title: 'Syllabus',
                    subtitle: 'Upload subject syllabus & track chapters',
                    tag: 'Curriculum',
                    icon: <Layers size={21} />,
                    path: '/teacher/upload-syllabus',
                    accent: 'bg-cyan-50 text-cyan-600 group-hover:bg-cyan-500 group-hover:text-white'
                },
                {
                    title: 'Exam Results',
                    subtitle: 'Upload subject marks & student report cards',
                    tag: 'Marks',
                    icon: <BarChart3 size={21} />,
                    path: '/teacher/results',
                    accent: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white'
                },
                {
                    title: 'Live Class',
                    subtitle: 'Host & manage online classes for students',
                    tag: 'Online',
                    icon: <Video size={21} />,
                    path: '/teacher/live-class',
                    accent: 'bg-rose-50 text-rose-600 group-hover:bg-rose-500 group-hover:text-white'
                },
                {
                    title: 'Support Center',
                    subtitle: 'Resolve student doubts & academic queries',
                    tag: 'Help Desk',
                    badge: supportCount,
                    icon: <MessageCircle size={21} />,
                    path: '/teacher/support',
                    accent: 'bg-pink-50 text-pink-600 group-hover:bg-pink-500 group-hover:text-white'
                },
                !hasPermission(user, 'manageDatesheet') && {
                    title: 'Exam Datesheet',
                    subtitle: 'View published exam schedules & timings',
                    tag: 'Exams',
                    icon: <Calendar size={21} />,
                    path: '/teacher/datesheet',
                    accent: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white'
                },
                !hasPermission(user, 'manageCalendar') && {
                    title: 'Academic Calendar',
                    subtitle: 'View declared holidays, PTMs & events',
                    tag: 'Calendar',
                    icon: <Calendar size={21} />,
                    path: '/teacher/calendar',
                    accent: 'bg-blue-50 text-blue-600 group-hover:bg-blue-500 group-hover:text-white'
                }
            ].filter(Boolean),
        [user, studentLeavesCount, supportCount]
    );

    // 3. COMMUNICATION & STAFF SELF SERVICE
    const selfServiceModules = useMemo(
        () => [
            {
                title: 'Send Notice',
                subtitle: 'Message classes, students, teachers or Admin directly',
                tag: 'Broadcast',
                icon: <Send size={21} />,
                path: '/teacher/notices',
                accent: 'bg-blue-50 text-[#1E6FD9] group-hover:bg-[#42A5F5] group-hover:text-white'
            },
            {
                title: 'Notice Board',
                subtitle: 'School-wide announcements & official circulars',
                tag: 'Circulars',
                icon: <Megaphone size={21} />,
                path: '/notice-feed',
                accent: 'bg-orange-50 text-orange-500 group-hover:bg-orange-500 group-hover:text-white'
            },
            {
                title: 'My Bus & Tracking',
                subtitle: 'Live GPS, stop ETA & staff transport policy',
                tag: 'Transport',
                icon: <Bus size={21} />,
                path: '/transport',
                accent: 'bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white'
            },
            {
                title: 'My Attendance & QR',
                subtitle: 'Self QR check-in/out, duties & leave apply',
                tag: 'Self Service',
                icon: <Clock size={21} />,
                path: '/staff/my-attendance',
                accent: 'bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white'
            },
            {
                title: 'My Salary Payslips',
                subtitle: 'View approved salary breakdown & download PDF',
                tag: 'Payroll',
                icon: <Wallet size={21} />,
                path: '/staff/my-payslips',
                accent: 'bg-teal-50 text-teal-600 group-hover:bg-teal-500 group-hover:text-white'
            }
        ],
        []
    );

    const filterList = (list) => {
        const q = (searchQuery || '').trim().toLowerCase();
        if (!q) return list;
        return list.filter((m) => `${m.title} ${m.subtitle} ${m.tag}`.toLowerCase().includes(q));
    };

    const filteredOps = useMemo(() => filterList(operationsModules), [operationsModules, searchQuery]);
    const filteredTeaching = useMemo(() => filterList(teachingModules), [teachingModules, searchQuery]);
    const filteredSelf = useMemo(() => filterList(selfServiceModules), [selfServiceModules, searchQuery]);

    const totalVisible = filteredOps.length + filteredTeaching.length + filteredSelf.length;

    const wingScopeLabel = user?.allowedClasses?.length > 0
        ? user.allowedClasses.map((c) => `Class ${c}`).join(', ')
        : 'All School Classes';

    const renderModuleGrid = (list) => (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {list.map((mod) => (
                <motion.div
                    key={`${mod.title}-${mod.path}`}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => navigate(mod.path)}
                    className={`cursor-pointer group bg-white p-5 rounded-[2rem] border shadow-sm hover:shadow-lg transition-all relative overflow-hidden flex flex-col justify-between gap-4 min-h-[148px] ${mod.highlight
                        ? 'border-blue-200/90 hover:border-[#42A5F5] bg-gradient-to-br from-white to-blue-50/40'
                        : 'border-slate-200/80 hover:border-[#42A5F5]'
                        }`}
                >
                    {mod.badge > 0 && (
                        <span className="absolute top-4 right-4 bg-rose-500 text-white min-w-[26px] h-[26px] px-1.5 rounded-full flex items-center justify-center text-[11px] font-black shadow-md border-2 border-white">
                            {mod.badge}
                        </span>
                    )}

                    <div className="flex items-start justify-between gap-3">
                        <div className={`p-3.5 rounded-2xl transition-all duration-200 ${mod.accent}`}>
                            {mod.icon}
                        </div>
                        {!mod.badge && (
                            <span className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg ${mod.highlight
                                ? 'bg-blue-100 text-[#1E6FD9]'
                                : 'bg-slate-100 text-slate-500'
                                }`}>
                                {mod.tag}
                            </span>
                        )}
                    </div>

                    <div className="flex items-end justify-between gap-2">
                        <div className="min-w-0">
                            <h3 className="text-[15px] font-black text-slate-800 group-hover:text-[#1E6FD9] transition-colors truncate">
                                {mod.title}
                            </h3>
                            <p className="text-xs font-semibold text-slate-400 mt-0.5 line-clamp-2">
                                {mod.subtitle}
                            </p>
                        </div>
                        <ArrowRight
                            size={16}
                            className="text-slate-300 group-hover:text-[#42A5F5] group-hover:translate-x-1 transition-all shrink-0 mb-0.5"
                        />
                    </div>
                </motion.div>
            ))}
        </div>
    );

    return (
        <div className="min-h-screen bg-[#F1F5F9] text-slate-800 font-sans pb-16">
            <div className="w-full px-4 sm:px-6 md:px-10 pt-5 space-y-6">

                {/* ==================== 1. FULL-WIDTH COMMAND STRIP ==================== */}
                <div className="bg-white rounded-[2rem] px-5 py-4 md:px-7 md:py-5 border border-slate-200/80 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-3.5">
                        <div className="p-3 rounded-2xl bg-blue-50 text-[#1E6FD9]">
                            <ShieldCheck size={22} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h1 className="text-lg sm:text-xl font-black italic tracking-tight text-slate-800 uppercase">
                                    Operations Command Center
                                </h1>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[#1E6FD9] text-[10px] font-black uppercase">
                                    {user?.designation || 'Academic Coordinator'}
                                </span>
                                {user?.assignedClass && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-black uppercase">
                                        Class Teacher • {user.assignedClass}
                                    </span>
                                )}
                                {summary?.offDayInfo?.isOffDay ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-600 text-[10px] font-black uppercase">
                                        <Sparkles size={11} /> {summary.offDayInfo.title}
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-black uppercase">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                        Live Desk
                                    </span>
                                )}
                            </div>
                            <p className="text-xs font-bold text-slate-400 mt-0.5">
                                {todayFormatted} • Session {summary?.session || '...'} • Scope: {wingScopeLabel}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => fetchDashboard(true)}
                            disabled={refreshing || loading}
                            title="Refresh Live Data"
                            className="p-2.5 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-600 hover:text-[#42A5F5] transition-all active:scale-90"
                        >
                            <RefreshCw size={17} className={refreshing || loading ? 'animate-spin text-[#42A5F5]' : ''} />
                        </button>

                        {(hasPermission(user, 'proxyAttendance') || user?.assignedClass) && (
                            <button
                                type="button"
                                onClick={() => navigate('/teacher/attendance')}
                                className="px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 active:scale-95 transition-all"
                            >
                                <CheckSquare size={14} /> {hasPermission(user, 'proxyAttendance') ? 'Proxy Attendance' : `Class ${user.assignedClass} Attendance`}
                            </button>
                        )}

                        {hasPermission(user, 'manageArrangements') && (
                            <button
                                type="button"
                                onClick={() => navigate('/staff/arrangements')}
                                className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-indigo-500/20 flex items-center gap-1.5 active:scale-95 transition-all"
                            >
                                <Shuffle size={14} /> Arrangements
                            </button>
                        )}

                        {hasPermission(user, 'manageStaffAttendance') && (
                            <button
                                type="button"
                                onClick={() => navigate('/staff/attendance?tab=qr')}
                                className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] hover:brightness-105 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-blue-500/25 flex items-center gap-1.5 active:scale-95 transition-all"
                            >
                                <QrCode size={15} /> Launch Staff QR
                            </button>
                        )}
                    </div>
                </div>

                {/* ==================== 2. TOP 4 LIVE KPI CARDS ==================== */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/staff/attendance')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.85rem] border border-slate-200/80 hover:border-[#42A5F5] shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5] shrink-0">
                                <Users size={23} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Staff Present Today
                                </p>
                                <h3 className="text-2xl font-black text-slate-800 leading-tight mt-0.5">
                                    {staffPresentCount}{' '}
                                    <span className="text-sm font-bold text-slate-400">/ {staff.total || 0}</span>
                                </h3>
                                <p className="text-[11px] font-bold text-[#1E6FD9] mt-0.5">
                                    {staffPresentPct}% • {staff.late || 0} Late • {staff.absent || 0} Absent
                                </p>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-[#42A5F5] shrink-0" />
                    </motion.div>

                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/teacher/attendance')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.85rem] border border-slate-200/80 hover:border-emerald-400 shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-600 shrink-0">
                                <CheckCircle2 size={23} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Class Registers Marked
                                </p>
                                <h3 className="text-2xl font-black text-emerald-700 leading-tight mt-0.5">
                                    {stuClasses.marked || 0}{' '}
                                    <span className="text-sm font-bold text-slate-400">/ {stuClasses.total || 0}</span>
                                </h3>
                                <p className="text-[11px] font-bold text-emerald-600 mt-0.5">
                                    {unmarked.length > 0 ? `${unmarked.length} class pending` : '100% synced today'}
                                </p>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-emerald-500 shrink-0" />
                    </motion.div>

                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/staff/arrangements')}
                        className="cursor-pointer group bg-white p-5 rounded-[1.85rem] border border-slate-200/80 hover:border-indigo-400 shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="p-3.5 rounded-2xl bg-indigo-50 text-indigo-600 shrink-0">
                                <Shuffle size={23} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Morning Arrangements
                                </p>
                                <h3 className="text-2xl font-black text-indigo-700 leading-tight mt-0.5">
                                    {summary?.todayArrangementsCount || 0}
                                </h3>
                                <p className="text-[11px] font-bold text-indigo-500 mt-0.5">
                                    Substitutions active today
                                </p>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-indigo-500 shrink-0" />
                    </motion.div>

                    <motion.div
                        whileHover={{ y: -3 }}
                        onClick={() => navigate('/staff/attendance?tab=leaves')}
                        className={`cursor-pointer group bg-white p-5 rounded-[1.85rem] border shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3 ${(summary?.pendingStaffLeaves || 0) > 0
                            ? 'border-amber-200 hover:border-amber-400'
                            : 'border-slate-200/80 hover:border-[#42A5F5]'
                            }`}
                    >
                        <div className="flex items-center gap-4 min-w-0">
                            <div className="p-3.5 rounded-2xl bg-amber-50 text-amber-600 shrink-0 relative">
                                <FileText size={23} />
                                {(summary?.pendingStaffLeaves || 0) > 0 && (
                                    <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                                )}
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Pending Staff Leaves
                                </p>
                                <h3 className="text-2xl font-black text-amber-600 leading-tight mt-0.5">
                                    {summary?.pendingStaffLeaves || 0}
                                </h3>
                                <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                    Awaiting review
                                </p>
                            </div>
                        </div>
                        <ArrowUpRight size={16} className="text-slate-300 group-hover:text-amber-500 shrink-0" />
                    </motion.div>
                </div>

                {/* TODAY'S PERSONAL ARRANGEMENT DUTIES (IF ASSIGNED TO COORDINATOR) */}
                {myDuties.length > 0 && (
                    <div className="bg-gradient-to-r from-indigo-50 via-purple-50/70 to-blue-50 rounded-[2rem] border border-indigo-200 shadow-sm p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 rounded-xl bg-indigo-600 text-white">
                                    <Shuffle size={16} />
                                </div>
                                <h3 className="text-xs font-black uppercase tracking-wider text-indigo-900">
                                    Your Substitution Duties Today ({myDuties.length})
                                </h3>
                            </div>
                            <button
                                onClick={() => navigate('/timetable')}
                                className="text-xs font-black text-indigo-700 hover:underline"
                            >
                                Open My Schedule →
                            </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            {myDuties.map((d) => (
                                <div key={d._id} className="bg-white rounded-2xl p-3.5 border border-indigo-100 flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-xs font-black text-slate-800 truncate">
                                            Class {d.grade} • {d.subject}
                                        </p>
                                        <p className="text-[11px] font-bold text-slate-400 truncate">
                                            {d.startTime}{d.endTime ? ` – ${d.endTime}` : ''} • For {d.absentTeacherName || 'Absent'}
                                        </p>
                                    </div>
                                    <button
                                        onClick={() => navigate('/teaching-logs')}
                                        className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white text-[10px] font-black uppercase shrink-0 transition-all"
                                    >
                                        Log
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ==================== 3. MAIN 12-COL SPLIT WORKSPACE ==================== */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT PANEL (8 COLS): 3 ORGANIZED MODULE GROUPS */}
                    <div className="lg:col-span-8 space-y-7">
                        {totalVisible === 0 ? (
                            <div className="bg-white rounded-[2.25rem] p-14 border border-dashed border-slate-300 text-center space-y-2">
                                <Layers size={40} className="mx-auto text-slate-300" />
                                <p className="text-sm font-black text-slate-600">No Matching Module Found</p>
                                <p className="text-xs font-semibold text-slate-400">Clear the top search bar to see all modules.</p>
                            </div>
                        ) : (
                            <>
                                {/* SECTION A: OPERATIONS & DELEGATED CONTROLS */}
                                {filteredOps.length > 0 && (
                                    <div className="space-y-3.5">
                                        <div className="flex items-center justify-between px-1">
                                            <div>
                                                <h2 className="text-base font-black italic uppercase tracking-tight text-slate-800 flex items-center gap-2">
                                                    <Layers size={17} className="text-[#42A5F5]" /> Operations &amp; Delegated Controls
                                                </h2>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                                                    Daily Campus Operations &amp; Assigned Admin Powers
                                                </p>
                                            </div>
                                            <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-500">
                                                {filteredOps.length} Modules
                                            </span>
                                        </div>
                                        {renderModuleGrid(filteredOps)}
                                    </div>
                                )}

                                {/* SECTION B: MY TEACHING WORKSPACE (ALL TEACHER TOOLS) */}
                                {filteredTeaching.length > 0 && (
                                    <div className="space-y-3.5">
                                        <div className="flex items-center justify-between px-1">
                                            <div>
                                                <h2 className="text-base font-black italic uppercase tracking-tight text-slate-800 flex items-center gap-2">
                                                    <BookOpen size={17} className="text-emerald-600" /> My Teaching Workspace
                                                </h2>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                                                    {user?.assignedClass
                                                        ? `Class ${user.assignedClass} Charge • Assignments, Syllabus, Marks & Schedule`
                                                        : 'Assignments, Syllabus, Exam Results, Live Class & Personal Schedule'}
                                                </p>
                                            </div>
                                            <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-500">
                                                {filteredTeaching.length} Modules
                                            </span>
                                        </div>
                                        {renderModuleGrid(filteredTeaching)}
                                    </div>
                                )}

                                {/* SECTION C: COMMUNICATION & SELF SERVICE */}
                                {filteredSelf.length > 0 && (
                                    <div className="space-y-3.5">
                                        <div className="flex items-center justify-between px-1">
                                            <div>
                                                <h2 className="text-base font-black italic uppercase tracking-tight text-slate-800 flex items-center gap-2">
                                                    <Wallet size={17} className="text-indigo-600" /> Communication &amp; Self Service
                                                </h2>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                                                    Broadcasts, Personal Attendance QR &amp; Monthly Payslips
                                                </p>
                                            </div>
                                            <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-500">
                                                {filteredSelf.length} Modules
                                            </span>
                                        </div>
                                        {renderModuleGrid(filteredSelf)}
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {/* RIGHT PANEL (4 COLS, STICKY): LIVE CAMPUS PULSE & ACTION QUEUE */}
                    <div className="lg:col-span-4 lg:sticky lg:top-6 space-y-4">

                        {/* Card A: Today's Completion Pulse */}
                        <div className="bg-white rounded-[2.25rem] border border-slate-200/80 p-5 shadow-sm space-y-4">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-black italic uppercase tracking-tight text-slate-800">
                                    Today&apos;s Live Pulse
                                </h3>
                                <span className="text-[10px] font-black uppercase text-[#42A5F5]">
                                    {summary?.date || todayFormatted}
                                </span>
                            </div>

                            {/* Staff Progress */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs font-black">
                                    <span className="text-slate-600">Staff Presence</span>
                                    <span className="text-[#1E6FD9]">{staffPresentPct}%</span>
                                </div>
                                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] transition-all duration-500"
                                        style={{ width: `${staffPresentPct}%` }}
                                    />
                                </div>
                                <div className="grid grid-cols-4 gap-1.5 pt-1 text-center">
                                    <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                                        <p className="text-[9px] font-black uppercase">P</p>
                                        <p className="text-sm font-black">{staff.present || 0}</p>
                                    </div>
                                    <div className="p-2 rounded-xl bg-amber-50 text-amber-700">
                                        <p className="text-[9px] font-black uppercase">Late</p>
                                        <p className="text-sm font-black">{staff.late || 0}</p>
                                    </div>
                                    <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
                                        <p className="text-[9px] font-black uppercase">Abs</p>
                                        <p className="text-sm font-black">{staff.absent || 0}</p>
                                    </div>
                                    <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                                        <p className="text-[9px] font-black uppercase">Leave</p>
                                        <p className="text-sm font-black">{staff.onLeave || 0}</p>
                                    </div>
                                </div>
                            </div>

                            {/* Class Attendance Progress */}
                            <div className="space-y-1.5 pt-2 border-t border-slate-100">
                                <div className="flex items-center justify-between text-xs font-black">
                                    <span className="text-slate-600">Student Registers Synced</span>
                                    <span className="text-emerald-600">{classMarkedPct}%</span>
                                </div>
                                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                                        style={{ width: `${classMarkedPct}%` }}
                                    />
                                </div>
                            </div>

                            {/* Unmarked Classes Chips */}
                            {unmarked.length > 0 && !summary?.offDayInfo?.isOffDay && (
                                <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-black uppercase text-rose-700 flex items-center gap-1">
                                            <AlertCircle size={13} /> Unmarked Classes ({unmarked.length})
                                        </span>
                                        <button
                                            onClick={() => navigate('/teacher/attendance')}
                                            className="text-[10px] font-black uppercase text-rose-600 hover:underline"
                                        >
                                            Mark →
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {unmarked.slice(0, 8).map((cls) => (
                                            <span
                                                key={cls}
                                                className="px-2 py-0.5 rounded-lg bg-white border border-rose-200 text-rose-600 text-[10px] font-black"
                                            >
                                                Class {cls}
                                            </span>
                                        ))}
                                        {unmarked.length > 8 && (
                                            <span className="text-[10px] font-bold text-rose-500">+{unmarked.length - 8}</span>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Card B: Pending Staff Leave Queue */}
                        <div className="bg-white rounded-[2.25rem] border border-slate-200/80 p-5 shadow-sm space-y-3">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-black italic uppercase tracking-tight text-slate-800">
                                    Pending Staff Leaves
                                </h3>
                                <button
                                    onClick={() => navigate('/staff/attendance?tab=leaves')}
                                    className="text-[11px] font-black uppercase text-[#42A5F5] hover:underline flex items-center gap-0.5"
                                >
                                    Review <ArrowUpRight size={13} />
                                </button>
                            </div>

                            {pendingLeaves.length === 0 ? (
                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-center text-xs font-bold text-slate-400">
                                    All staff leave requests are cleared.
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {pendingLeaves.map((lv) => (
                                        <div
                                            key={lv._id}
                                            onClick={() => navigate('/staff/attendance?tab=leaves')}
                                            className="cursor-pointer p-3 rounded-2xl bg-slate-50 hover:bg-blue-50/50 border border-slate-100 hover:border-blue-200 transition-all"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-xs font-black text-slate-800 capitalize truncate">
                                                    {lv.staffId?.name || 'Staff Member'}
                                                </p>
                                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[9px] font-black uppercase shrink-0">
                                                    {lv.totalDays}d • {lv.leaveType}
                                                </span>
                                            </div>
                                            <p className="text-[11px] font-semibold text-slate-400 mt-0.5 truncate">
                                                {lv.fromDate} • {lv.reason}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Card C: Latest School Notices */}
                        <div className="bg-white rounded-[2.25rem] border border-slate-200/80 p-5 shadow-sm space-y-3">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-black italic uppercase tracking-tight text-slate-800 flex items-center gap-1.5">
                                    <Bell size={15} className="text-orange-500" /> Campus Notices
                                </h3>
                                <button
                                    onClick={() => navigate('/notice-feed')}
                                    className="text-[11px] font-black uppercase text-[#42A5F5] hover:underline"
                                >
                                    All →
                                </button>
                            </div>

                            {recentNotices.length === 0 ? (
                                <p className="text-xs font-bold text-slate-400 text-center py-3">
                                    No recent circulars.
                                </p>
                            ) : (
                                <div className="space-y-2">
                                    {recentNotices.map((n, idx) => (
                                        <div
                                            key={n._id || idx}
                                            onClick={() => navigate('/notice-feed')}
                                            className="cursor-pointer p-3 rounded-2xl bg-slate-50 hover:bg-orange-50/50 border border-slate-100 transition-all"
                                        >
                                            <p className="text-xs font-black text-slate-800 truncate">{n.title}</p>
                                            <p className="text-[10px] font-semibold text-slate-400 mt-0.5 line-clamp-1">
                                                {n.content}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CoordinatorHome;