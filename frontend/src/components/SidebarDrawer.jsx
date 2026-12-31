import React, { useState, useEffect } from 'react';
import { Wallet, FileText, PieChart, AlertCircle, Clock, PlusCircle, MapPin, ArrowRightLeft, User, ShieldCheck, HelpCircle, Zap, Settings, LayoutDashboard, Bell, Bus, MessageSquare, ClipboardCheck, Users, X, Cpu, ChevronRight, LogOut, CreditCard, Layers, Check, CheckSquare, CalendarDays, Video, Bot, Megaphone, MessageCircle, Calendar, TrendingUp, GraduationCap, Book, Database, ClipboardList, BarChart3, BookOpen, BookOpenCheck, QrCode, Shuffle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import '../App.css';
import { hasPermission } from '../utils/permissions';
import { unregisterWebPush } from '../utils/webPushService';
const SidebarDrawer = ({ isOpen, onClose, user }) => {
    const navigate = useNavigate();
    // --- DAY 134: BACKGROUND SCROLL LOCK PROTOCOL ---
    useEffect(() => {
        if (isOpen) {
            // Background scroll disable
            document.body.style.overflow = 'hidden';
        } else {
            // Background scroll enable
            document.body.style.overflow = 'unset';
        }
        // Cleanup function: Agar component unmount ho jaye toh scroll wapas on ho jaye
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [isOpen]);
    const [showConfirm, setShowConfirm] = useState(false);
    // 🔥 THE SECRET BIRTHDAY CHECK 🔥
    const today = new Date();
    const dobDate = user?.dob ? new Date(user.dob) : null;
    const isBirthday = user?.role === 'student' && dobDate && today.getMonth() === dobDate.getMonth() && today.getDate() === dobDate.getDate();
    // if (!isOpen) return null;
    const hasTransportAccess = user?.schoolData?.hasTransportFeature || false;

    const BASE_URL = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace('/api', '') : "http://localhost:5000";

    // 👇🔥 YEH NAYA FUNCTION ADD KAR 🔥👇
    const getImageUrl = (path) => {
        if (!path) return null;
        if (path.startsWith('http')) return path;
        return `${BASE_URL}${path}`;
    };

    const handleLogout = async () => {
        await unregisterWebPush();
        const backup = localStorage.getItem('superadmin_backup');

        if (backup) {
            localStorage.setItem('user', backup);
            localStorage.removeItem('superadmin_backup');

            window.location.replace('/superadmin/dashboard');
        } else {
            localStorage.removeItem('user');

            window.location.replace('/login');
        }
    };

    const handleNavigation = (path) => {
        navigate(path);
        onClose();
    };
    const menuItems = user?.role === 'superadmin' ? [
        { icon: <LayoutDashboard size={20} />, label: 'Executive Hub', color: 'text-neon', path: '/superadmin/dashboard' },
        { icon: <User size={20} />, label: 'Master Account', color: 'text-neon', path: '/superadmin/account' },
        { icon: <ShieldCheck size={20} />, label: 'Technical Logs', color: 'text-cyan-400', path: '/superadmin/technical-logs' },
        { icon: <Settings size={20} />, label: 'Settings', color: 'text-white/40', path: '/settings' },
    ] : user?.role === 'finance' ? [
        { icon: <User size={20} />, label: 'My Account', color: 'text-white/40', path: '/my-account' },
        { icon: <LayoutDashboard size={20} />, label: 'Dashboard', color: 'text-neon', path: '/finance/dashboard' },
        { icon: <PlusCircle size={20} />, label: 'Add Payment', color: 'text-cyan-400', path: '/finance/add-payment' },
        { icon: <FileText size={20} />, label: 'Finance Reports', color: 'text-neon', path: '/finance/reports' },
        { icon: <Users size={20} />, label: 'Fees Tracker', color: 'text-orange-400', path: '/finance/fees-tracker' },
        { icon: <Layers size={20} />, label: 'Fee Setup', color: 'text-neon', path: '/finance/fee-setup' },
        { icon: <ShieldCheck size={20} />, label: 'Payment Gateway', color: 'text-emerald-400', path: '/finance/gateway' },
        { icon: <ShieldCheck size={20} />, label: 'Setting', color: 'text-neon', path: '/settings' },
    ] : user?.role === 'admin' ? [
        { icon: <User size={20} />, label: 'My Account', color: 'text-white/40', path: '/my-account' },
        { icon: <PlusCircle size={20} />, label: 'Add Student', color: 'text-[#42A5F5]', path: '/admin/add-student' },
        { icon: <Users size={20} />, label: 'Manage Staff', color: 'text-indigo-500', path: '/admin/add-teacher' },
        { icon: <Users size={20} />, label: 'User Control', color: 'text-[#42A5F5]', path: '/admin/manage-users' },
        { icon: <Database size={20} />, label: 'Timetable', color: 'text-[#42A5F5]', path: '/admin/timetable' },
        { icon: <Database size={20} />, label: 'Edit Timetable', color: 'text-rose-500', path: '/admin/edit-timetable' },
        { icon: <Calendar size={20} />, label: 'Datesheet', color: 'text-violet-500', path: '/admin/datesheet' },
        { icon: <ClipboardCheck size={20} />, label: 'Admit Card', color: 'text-indigo-500', path: '/admin/admit-card' },
        { icon: <CalendarDays size={20} />, label: 'Academic Calendar', color: 'text-rose-500', path: '/admin/calendar' },
        { icon: <Megaphone size={20} />, label: 'Publish Notice', color: 'text-orange-500', path: '/admin/global-notice' },
        { icon: <ClipboardList size={20} />, label: 'Notice Archive', color: 'text-rose-500', path: '/notice-feed' },
        { icon: <MessageSquare size={20} />, label: 'Feedback Engine', color: 'text-teal-500', path: '/admin/feedback' },
        { icon: <BarChart3 size={20} />, label: 'Performance', color: 'text-cyan-500', path: '/admin/attendance-report' },
        { icon: <Zap size={20} />, label: 'Session Upgrade', color: 'text-emerald-500', path: '/admin/session-config' },
        { icon: <ShieldCheck size={20} />, label: 'Settings', color: 'text-[#42A5F5]', path: '/settings' },
    ] : user?.role === 'teacher' ? [
        { icon: <User size={20} />, label: 'My Account', color: 'text-white/40', path: '/my-account' },
        { icon: <LayoutDashboard size={20} />, label: 'Dashboard', color: 'text-neon', path: '/teacher/dashboard' },
        { icon: <CheckSquare size={20} />, label: 'Attendance', color: 'text-neon', path: '/teacher/attendance' },
        { icon: <CalendarDays size={20} />, label: 'Schedule', color: 'text-neon', path: '/timetable' },
        { icon: <PlusCircle size={20} />, label: 'Assignments', color: 'text-neon', path: '/teacher/assignments' },
        { icon: <Users size={20} />, label: 'Class List', color: 'text-neon', path: '/teacher/students' },
        { icon: <Video size={20} />, label: 'Live Class', color: 'text-neon', path: '/teacher/live-class' },
        { icon: <Bot size={20} />, label: 'Broadcast', color: 'text-neon', path: '/teacher/notices' },
        { icon: <Megaphone size={20} />, label: 'Notice Feed', color: 'text-neon', path: '/notice-feed' },
        { icon: <MessageCircle size={20} />, label: 'Support', color: 'text-neon', path: '/teacher/support' },
        { icon: <Layers size={20} />, label: 'Syllabus', color: 'text-neon', path: '/teacher/upload-syllabus' },
        { icon: <ShieldCheck size={20} />, label: 'Setting', color: 'text-neon', path: '/settings' },
        { icon: <Calendar size={20} />, label: 'Date Sheet', color: 'text-[#42A5F5]', path: '/teacher/datesheet' },
    ] : user?.role === 'student' ? [
        { icon: <User size={20} />, label: 'My Account', color: 'text-neon', path: '/my-account' },
        { icon: <HelpCircle size={20} />, label: 'Support', color: 'text-neon', path: '/support' },
        { icon: <ShieldCheck size={20} />, label: 'Setting', color: 'text-neon', path: '/settings' },
        { icon: <Calendar size={20} />, label: 'Attendance', path: '/attendance' },
        { icon: <Clock size={20} />, label: 'TimeTable', path: '/timetable' },
        { icon: <BookOpen size={20} />, label: 'Class Diary', path: '/class-diary' },
        { icon: <CreditCard size={20} />, label: 'Fees', path: '/student/fees' },
        { icon: <Megaphone size={20} />, label: 'Notices', path: '/notice-feed' },
        { icon: <FileText size={20} />, label: 'Assignments', path: '/assignments' },
        { icon: <Bell size={20} />, label: 'ERP Notices', path: '/notices' },
        { icon: <TrendingUp size={20} />, label: 'Performance', path: '/performance' },
        { icon: <Calendar size={20} />, label: 'Calendar', path: '/holidays' },
        { icon: <Users size={20} />, label: 'Mentorship', path: '/mentors' },
        { icon: <ClipboardList size={20} />, label: 'Leave Request', path: '/leave' },
        { icon: <BookOpen size={20} />, label: 'My Subjects', path: '/my-subjects' },
        { icon: <Book size={20} />, label: 'Library', path: '/library' },
        { icon: <Bus size={20} />, label: 'Bus Tracker', path: '/transport' },
        { icon: <Video size={20} />, label: 'Live Class', path: '/live-class' },
        { icon: <MessageSquare size={20} />, label: 'Feedback', path: '/feedback' },
        { icon: <BookOpen size={20} />, label: 'Syllabus', path: '/syllabus' },
        { icon: <Calendar size={20} />, label: 'Date Sheet', path: '/exam-datesheet' },
        { icon: <ClipboardCheck size={20} />, label: 'Admit Card', path: '/admit-card' },
        { icon: <BarChart3 size={20} />, label: 'Results', path: '/exam-results' }
    ] : [
        { icon: <User size={20} />, label: 'My Account', color: 'text-neon', path: '/my-account' },
        { icon: <ShieldCheck size={20} />, label: 'Security', color: 'text-neon', path: '/settings' },
        { icon: <Settings size={20} />, label: 'Settings', color: 'text-white/40', path: '/settings' },
    ];

    return (
        <>
            <AnimatePresence>
                {isOpen && (
                    <div className="fixed inset-0 z-[100] flex">
                        {/* Dashboard Overlay / Blur (Fixed Smooth Fade) */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.3 }}
                            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
                            onClick={onClose}
                        />

                        {/* Sidebar Menu Main Container (Fixed CSS Conflict) */}
                        <motion.div
                            initial={{ x: "-100%" }}
                            animate={{ x: 0 }}
                            exit={{ x: "-100%" }}
                            transition={{ duration: 0.3, ease: "easeOut" }}
                            // 🔥 FIX: 'transition-all' hata kar 'transition-colors' kar diya taaki slide animation se na lade!
                            className={`relative w-70 h-full shadow-[20px_0_60px_rgba(0,0,0,0.2)] flex flex-col border-r border-slate-100 italic overflow-hidden transition-colors duration-1000 ${isBirthday ? 'bg-gradient-to-br from-rose-50 via-fuchsia-50 to-amber-50' : 'bg-[#F8FAFC]'}`}
                        >

                            {/* --- STEP 1: PREMIUM DYNAMIC HEADER (Fixed at Top) --- */}
                            <div className={`p-3 pb-4 rounded-br-[2rem] relative shadow-lg shrink-0 transition-all duration-1000 ${isBirthday ? 'bg-gradient-to-r from-fuchsia-500 via-rose-500 to-orange-400' : 'bg-gradient-to-br from-[#42A5F5] to-[#1E88E5]'}`}>
                                <div className="flex items-center gap-4 mb-6">
                                    <div className="w-15 h-15 bg-white p-1 rounded-full shadow-xl">
                                        <div className="w-full h-full rounded-full overflow-hidden bg-slate-100 flex items-center justify-center">
                                            {/* 👇🔥 YAHAN MASTER FIX LAG GAYA 🔥👇 */}
                                            {user?.avatar ? (
                                                <img
                                                    src={getImageUrl(user.avatar)}
                                                    alt="profile"
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <User size={22} className="text-[#42A5F5]" />
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex-1 overflow-hidden text-left">
                                        <h2 className="text-[20px] font-black text-white truncate drop-shadow-sm">
                                            {user?.name?.split(' ').map(n => n.charAt(0).toUpperCase() + n.slice(1).toLowerCase()).join(' ')}
                                        </h2>
                                        <p className="text-[14px] font-bold text-white/80 tracking-wider">
                                            {user?.role === 'student' ? user?.enrollmentNo : user?.employeeId || 'ID: 001'}
                                        </p>
                                    </div>
                                    {/* <button onClick={onClose} className="bg-white/20 p-2 rounded-xl backdrop-blur-md text-white active:scale-90 transition-all">
                                <ChevronRight size={20} className="rotate-180" />
                            </button> */}
                                </div>

                                {/* --- ACTION BUTTONS (ACCOUNT, SUPPORT, LOGOUT) --- */}
                                <div className="grid grid-cols-3 gap-2 bg-white/10 backdrop-blur-md p-2 rounded-xl border border-white/20">

                                    <button onClick={() => handleNavigation('/my-account')} className="flex flex-col items-center gap-1 group">
                                        <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all"><User size={18} /></div>
                                        <span className="text-[11px] font-bold text-white">My Account</span>
                                    </button>
                                    {user?.role === 'student' && (
                                        <button onClick={() => handleNavigation('/support')} className="flex flex-col items-center gap-1 group">
                                            <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all">
                                                <HelpCircle size={18} />
                                            </div>
                                            <span className="text-[11px] font-bold text-white">Support</span>
                                        </button>
                                    )}
                                    {user?.role === 'teacher' && (
                                        <button onClick={() => handleNavigation('/teacher/support')} className="flex flex-col items-center gap-1 group">
                                            <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all">
                                                <MessageCircle size={18} />
                                            </div>
                                            <span className="text-[11px] font-bold text-white italic">Help desk</span>
                                        </button>
                                    )}
                                    {user?.role === 'coordinator' && (
                                        <button onClick={() => handleNavigation('/staff/attendance')} className="flex flex-col items-center gap-1 group">
                                            <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all">
                                                <QrCode size={18} />
                                            </div>
                                            <span className="text-[11px] font-bold text-white italic">Staff QR</span>
                                        </button>
                                    )}
                                    {user?.role === 'finance' && (
                                        <>
                                            <button onClick={() => handleNavigation('/finance/add-payment')} className="flex flex-col items-center gap-1 group">
                                                <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all">
                                                    <PlusCircle size={18} />
                                                </div>
                                                <span className="text-[11px] font-bold text-white italic">Add Payment</span>
                                            </button>
                                        </>
                                    )}

                                    {user?.role === 'admin' && (
                                        <button onClick={() => handleNavigation('/notice-feed')} className="flex flex-col items-center gap-1 group">
                                            <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all">
                                                <ClipboardList size={18} />
                                            </div>
                                            <span className="text-[11px] font-bold text-white italic">Notices</span>
                                        </button>
                                    )}

                                    {user?.role === 'transport_incharge' && (
                                        <button onClick={() => handleNavigation('/transport/manage')} className="flex flex-col items-center gap-1 group">
                                            <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all">
                                                <Bus size={18} />
                                            </div>
                                            <span className="text-[11px] font-bold text-white italic">Routes</span>
                                        </button>
                                    )}

                                    {user?.role === 'driver' && (
                                        <button onClick={() => handleNavigation('/driver/home')} className="flex flex-col items-center gap-1 group">
                                            <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all">
                                                <Bus size={18} />
                                            </div>
                                            <span className="text-[11px] font-bold text-white italic">My Bus</span>
                                        </button>
                                    )}

                                    {user?.role === 'librarian' && (
                                        <button onClick={() => handleNavigation('/library/issue')} className="flex flex-col items-center gap-1 group">
                                            <div className="bg-white text-[#42A5F5] p-2.5 rounded-full shadow-md active:scale-90 transition-all">
                                                <ArrowRightLeft size={18} />
                                            </div>
                                            <span className="text-[11px] font-bold text-white italic">Issue Book</span>
                                        </button>
                                    )}

                                    <button onClick={() => handleNavigation('/settings')} className="flex flex-col items-center gap-1 group">
                                        <div className="bg-white text-red-500 p-2.5 rounded-full shadow-md active:scale-90 transition-all"><Settings size={18} /></div>
                                        <span className="text-[11px] font-bold text-white">Settings</span>
                                    </button>
                                </div>
                            </div>

                            {/* --- SCROLLABLE CONTENT AREA --- */}
                            <div className="flex-1 overflow-y-auto pb-12 custom-scrollbar">
                                {user?.role === 'student' && (
                                    <>
                                        {/* --- STEP 2: DAILY ROUTINE WITH SNAKE BORDER --- */}
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.5rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Daily Routine</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* ATTENDANCE MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/attendance')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Calendar size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Attendance</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* TIMETABLE MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/timetable')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Clock size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">TimeTable</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/class-diary')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <BookOpen size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Class Diary</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* live class */}
                                                    <button
                                                        onClick={() => handleNavigation('/live-class')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Video size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Live Class</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.5rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Academic Center</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* Syllabus Module */}
                                                    <button
                                                        onClick={() => handleNavigation('/syllabus')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <BookOpen size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Syllabus</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Assignment Module */}
                                                    <button
                                                        onClick={() => handleNavigation('/assignments')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <FileText size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Assignment</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* My Subjects Module */}
                                                    <button
                                                        onClick={() => handleNavigation('/my-subjects')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <BookOpenCheck size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">My Subjects</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Library Module */}
                                                    <button
                                                        onClick={() => handleNavigation('/library')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Book size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Library</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Examination Hub</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* Datesheet MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/exam-datesheet')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Calendar size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Date Sheet</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Admit Card MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admit-card')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <ClipboardCheck size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Admit Card</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Results MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/exam-results')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <BarChart3 size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Results</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Performance MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/performance')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <TrendingUp size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Performance</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>


                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Campus & Support</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* Fees MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/student/fees')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <CreditCard size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Fees</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Bus Tracker MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/transport')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Bus size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Bus Tracker</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Leave Request MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/leave')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <ClipboardList size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Leave Request</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Mentorship MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/mentors')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Users size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Mentorship</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Communication & Updates</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* Notices MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/notice-feed')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Megaphone size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Notices</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* ERP Notices MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/notices')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Bell size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">ERP Notices</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Holidays MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/holidays')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Calendar size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Calendar</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* Feedback MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/student/feedback')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <MessageSquare size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Feedback</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}

                                {user?.role === 'teacher' && (
                                    <>
                                        {/* Academic Management */}
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Academic Management</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* CLASS ATTENDANCE MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/teacher/attendance')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <CheckSquare size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Class Attendance</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* TEACHER ASSIGNMENT MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/teacher/assignments')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <PlusCircle size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Assignments</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* CLASS SYLLABUS UPLOAD */}
                                                    <button
                                                        onClick={() => handleNavigation('/teacher/upload-syllabus')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Layers size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Syllabus</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* DATE SHEET UPLOAD */}
                                                    <button
                                                        onClick={() => handleNavigation('/teacher/datesheet')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Calendar size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Date Sheet</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        {/* Class Management */}
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Class Management</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* CLASS LIST MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/teacher/students')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Users size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Class list</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* TEACHER TIMETABLE MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/timetable')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <CalendarDays size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Schedule</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* LIVE CLASS MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/teacher/live-class')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Video size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Live class</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        {/* Communication with students */}
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Communication</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* BROADCAST MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/teacher/notices')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Bot size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Broadcast</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* NOTICE-FEED MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/notice-feed')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Megaphone size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Notice feed</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/teacher/support')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <MessageCircle size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Support center</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        {/* Staff Self-Service (Teaching Log, QR Attendance & Payslips) */}
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">My Staff Portal</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    <button
                                                        onClick={() => handleNavigation('/my-teaching-plan')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <BookOpen size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">My Teaching Plans</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/teaching-logs')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <BookOpenCheck size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Daily Teaching Log</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/staff/my-attendance')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <QrCode size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">My Attendance &amp; QR</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/staff/my-payslips')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Wallet size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">My Payslips</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/transport')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Bus size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">My Bus &amp; GPS</span>
                                                        </div>
                                                        <ChevronRight className="text-black group-hover/item:translate-x-1 transition-transform" size={20} />
                                                    </button>

                                                </div>
                                            </div>
                                        </div>

                                        {/* Delegated Admin Powers (Auto-shown when assigned by Admin) */}
                                        {(() => {
                                            const teacherDelegated = [
                                                hasPermission(user, 'manageStaffAttendance') && { label: 'Staff Attendance & QR', path: '/staff/attendance', icon: <QrCode size={20} /> },
                                                hasPermission(user, 'manageArrangements') && { label: 'Morning Arrangements', path: '/staff/arrangements', icon: <Shuffle size={20} /> },
                                                hasPermission(user, 'viewTeachingLogs') && { label: 'Teaching Audit', path: '/teaching-logs/audit', icon: <BookOpenCheck size={20} /> },
                                                hasPermission(user, 'manageTeachingPlans') && { label: 'Teaching Planner & PDFs', path: '/teaching-planner', icon: <ClipboardList size={20} /> },
                                                hasPermission(user, 'manageTimetable') && { label: 'Manage Timetable', path: '/admin/timetable', icon: <Database size={20} /> },
                                                hasPermission(user, 'manageTimetable') && { label: 'Edit Timetable', path: '/admin/edit-timetable', icon: <Database size={20} /> },
                                                hasPermission(user, 'manageDatesheet') && { label: 'Manage Datesheet', path: '/admin/datesheet', icon: <Calendar size={20} /> },
                                                hasPermission(user, 'manageAdmitCards') && { label: 'Admit Cards', path: '/admin/admit-card', icon: <ClipboardCheck size={20} /> },
                                                hasPermission(user, 'manageCalendar') && { label: 'Academic Calendar', path: '/admin/academic-calendar', icon: <CalendarDays size={20} /> },
                                                hasPermission(user, 'manageNotices') && { label: 'Publish Notice', path: '/admin/global-notice', icon: <Megaphone size={20} /> },
                                                hasPermission(user, 'manageFeedback') && { label: 'Feedback Engine', path: '/admin/feedback', icon: <MessageSquare size={20} /> },
                                                hasPermission(user, 'manageSessionUpgrade') && { label: 'Session Upgrade', path: '/admin/session-upgrade', icon: <Zap size={20} /> }
                                            ].filter(Boolean);

                                            if (teacherDelegated.length === 0) return null;

                                            return (
                                                <div className="mt-4 px-5">
                                                    <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                                        <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                            <div
                                                                className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                                style={{
                                                                    background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                                }}
                                                            />
                                                            <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                        </div>

                                                        <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">
                                                            Delegated Powers
                                                        </p>

                                                        <div className="space-y-3.5 relative z-10">
                                                            {teacherDelegated.map((item) => (
                                                                <button
                                                                    key={item.path}
                                                                    onClick={() => handleNavigation(item.path)}
                                                                    className="w-full flex items-center justify-between group/item"
                                                                >
                                                                    <div className="flex items-center gap-4 text-left">
                                                                        <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                            {item.icon}
                                                                        </div>
                                                                        <span className="font-bold text-slate-700 text-[15px] italic">
                                                                            {item.label}
                                                                        </span>
                                                                    </div>
                                                                    <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </>
                                )}

                                {user?.role === 'coordinator' && (() => {
                                    const coordinatorGroups = [
                                        {
                                            title: 'Daily Operations',
                                            items: [
                                                { label: 'Dashboard', path: '/coordinator/dashboard', icon: <LayoutDashboard size={20} /> },
                                                hasPermission(user, 'manageStaffAttendance') && { label: 'Staff Attendance & QR', path: '/staff/attendance', icon: <QrCode size={20} /> },
                                                hasPermission(user, 'proxyAttendance') && { label: 'Proxy Class Attendance', path: '/teacher/attendance', icon: <CheckSquare size={20} /> },
                                                hasPermission(user, 'manageArrangements') && { label: 'Morning Arrangements', path: '/staff/arrangements', icon: <Shuffle size={20} /> }
                                            ].filter(Boolean)
                                        },
                                        {
                                            title: 'Academic & Schedules',
                                            items: [
                                                { label: 'Faculty Schedule', path: '/admin/faculty-tracking', icon: <ClipboardList size={20} /> },
                                                hasPermission(user, 'viewTeachingLogs') && { label: 'Teaching Audit', path: '/teaching-logs/audit', icon: <BookOpenCheck size={20} /> },
                                                hasPermission(user, 'manageTeachingPlans') && { label: 'Teaching Planner & PDFs', path: '/teaching-planner', icon: <ClipboardList size={20} /> },
                                                hasPermission(user, 'manageTimetable') && { label: 'Manage Timetable', path: '/admin/timetable', icon: <Database size={20} /> },
                                                hasPermission(user, 'manageTimetable') && { label: 'Edit Timetable', path: '/admin/edit-timetable', icon: <Database size={20} /> },
                                                hasPermission(user, 'manageDatesheet') && { label: 'Manage Datesheet', path: '/admin/datesheet', icon: <Calendar size={20} /> },
                                                hasPermission(user, 'manageAdmitCards') && { label: 'Admit Cards', path: '/admin/admit-card', icon: <ClipboardCheck size={20} /> },
                                                hasPermission(user, 'manageCalendar') && { label: 'Academic Calendar', path: '/admin/academic-calendar', icon: <CalendarDays size={20} /> },
                                                hasPermission(user, 'manageNotices') && { label: 'Publish Notice', path: '/admin/global-notice', icon: <Megaphone size={20} /> },
                                                hasPermission(user, 'manageFeedback') && { label: 'Feedback Engine', path: '/admin/feedback', icon: <MessageSquare size={20} /> },
                                                hasPermission(user, 'manageSessionUpgrade') && { label: 'Session Upgrade', path: '/admin/session-upgrade', icon: <Zap size={20} /> }
                                            ].filter(Boolean)
                                        },
                                        {
                                            title: 'My Teaching',
                                            items: [
                                                !hasPermission(user, 'proxyAttendance') && user?.assignedClass && { label: `Class ${user.assignedClass} Attendance`, path: '/teacher/attendance', icon: <CheckSquare size={20} /> },
                                                user?.assignedClass && { label: `Class ${user.assignedClass} List`, path: '/teacher/students', icon: <Users size={20} /> },
                                                user?.assignedClass && { label: 'Student Leaves', path: '/teacher/leave-requests', icon: <FileText size={20} /> },
                                                { label: 'My Schedule', path: '/timetable', icon: <CalendarDays size={20} /> },
                                                { label: 'My Teaching Plans', path: '/my-teaching-plan', icon: <BookOpen size={20} /> },
                                                { label: 'My Teaching Log', path: '/teaching-logs', icon: <BookOpenCheck size={20} /> },
                                                { label: 'Assignments', path: '/teacher/assignments', icon: <PlusCircle size={20} /> },
                                                { label: 'Syllabus', path: '/teacher/upload-syllabus', icon: <Layers size={20} /> },
                                                { label: 'Live Class', path: '/teacher/live-class', icon: <Video size={20} /> },
                                                { label: 'Exam Results', path: '/teacher/results', icon: <BarChart3 size={20} /> },
                                                { label: 'Support Center', path: '/teacher/support', icon: <MessageCircle size={20} /> },
                                                !hasPermission(user, 'manageDatesheet') && { label: 'Exam Datesheet', path: '/teacher/datesheet', icon: <Calendar size={20} /> },
                                                !hasPermission(user, 'manageCalendar') && { label: 'Academic Calendar', path: '/teacher/calendar', icon: <CalendarDays size={20} /> }
                                            ].filter(Boolean)
                                        },
                                        {
                                            title: 'Self Service & Notices',
                                            items: [
                                                { label: 'My Attendance & QR', path: '/staff/my-attendance', icon: <Clock size={20} /> },
                                                { label: 'My Payslips', path: '/staff/my-payslips', icon: <Wallet size={20} /> },
                                                { label: 'My Bus & GPS', path: '/transport', icon: <Bus size={20} /> },
                                                { label: 'Send Notice', path: '/teacher/notices', icon: <Bot size={20} /> },
                                                { label: 'Notice Board', path: '/notice-feed', icon: <Megaphone size={20} /> }
                                            ]
                                        }
                                    ].filter((g) => g.items.length > 0);

                                    return (
                                        <>
                                            {coordinatorGroups.map((group) => (
                                                <div key={group.title} className="mt-4 px-5">
                                                    <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                                        {/* --- RED SNAKE PERIMETER ANIMATION --- */}
                                                        <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                            <div
                                                                className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                                style={{
                                                                    background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                                }}
                                                            />
                                                            <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                        </div>

                                                        <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">
                                                            {group.title}
                                                        </p>

                                                        <div className="space-y-3.5 relative z-10">
                                                            {group.items.map((item) => (
                                                                <button
                                                                    key={item.path}
                                                                    onClick={() => handleNavigation(item.path)}
                                                                    className="w-full flex items-center justify-between group/item"
                                                                >
                                                                    <div className="flex items-center gap-4 text-left">
                                                                        <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                            {item.icon}
                                                                        </div>
                                                                        <span className="font-bold text-slate-700 text-[15px] italic">
                                                                            {item.label}
                                                                        </span>
                                                                    </div>
                                                                    <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </>
                                    );
                                })()}

                                {user?.role === 'admin' && (
                                    <>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />

                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Personnel Management</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/*add student module*/}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/add-student')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <PlusCircle size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Add Student</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* add staff module */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/add-teacher')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <PlusCircle size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Manage Staff</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                    {/* users module */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/manage-users')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Users size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">User Control</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-6 ml-2 italic text-left relative z-10">Scheduling System</p>

                                                <div className="space-y-6 relative z-10">
                                                    {/* timetable MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/timetable')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Database size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Timetable</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* edit timetable MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/edit-timetable')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Database size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Edit Timetable</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* datesheet MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/datesheet')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Calendar size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Datesheet</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* academic calendar MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/academic-calendar')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <CalendarDays size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Academic Calendar</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* teaching planner MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/teaching-planner')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <ClipboardList size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Teaching Planner &amp; PDFs</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Communication Hub</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* publish notice MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/global-notice')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Megaphone size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Publish Notice</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* notice view MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/notice-feed')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <ClipboardList size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Notice Archive</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* feedback portal MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/feedback')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <MessageSquare size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Feedback Portal</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Analytics & Reports</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* performance MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/attendance-report')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <BarChart3 size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Performance</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                                {/* --- SNAKE PERIMETER ANIMATION --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Exams & System</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/* admit card MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/admit-card')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <ClipboardCheck size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Admit Cards</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* session upgrade MODULE */}
                                                    <button
                                                        onClick={() => handleNavigation('/admin/session-upgrade')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <TrendingUp size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Session Upgrade</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}

                                {/* 🔥 TRANSPORT FLEET MODULE (ADMIN) 🔥 */}
                                {user?.role === 'admin' && hasTransportAccess && (
                                    <div className="mt-4 px-5">
                                        <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                            <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                <div className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]" style={{ background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)' }} />
                                                <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                            </div>

                                            <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Premium Modules</p>

                                            <div className="space-y-3.5 relative z-10">
                                                <button onClick={() => handleNavigation('/admin/transport-setup')} className="w-full flex items-center justify-between group/item">
                                                    <div className="flex items-center gap-4 text-left">
                                                        <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                            <Bus size={20} />
                                                        </div>
                                                        <span className="font-bold text-slate-700 text-[15px] italic">Transport Fleet</span>
                                                    </div>
                                                    <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {user?.role === 'finance' && (
                                    <>
                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Payments</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/*Payments module*/}
                                                    <button
                                                        onClick={() => handleNavigation('/finance/add-payment')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <PlusCircle size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Add Payment</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* Payment Gateway */}
                                                    <button
                                                        onClick={() => handleNavigation('/finance/gateway')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <ShieldCheck size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Payment Gateway</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Reports & Tracking</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    {/*Payments module*/}
                                                    <button
                                                        onClick={() => handleNavigation('/finance/reports')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <FileText size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Finance Reports</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    {/* Payment Gateway */}
                                                    <button
                                                        onClick={() => handleNavigation('/finance/fees-tracker')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Users size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Fees Tracker</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">

                                                {/* --- SNAKE PERIMETER ANIMATION (Precision Border Only) --- */}
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    {/* Rotating Gradient (Sirf kinaro par dikhega) */}
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    {/* Inner Mask (Isne beech ka color chupa diya taaki sirf border bache) */}
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Setup / Configuration</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    <button
                                                        onClick={() => handleNavigation('/finance/fee-setup')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <ShieldCheck size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Fee Setup</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/payroll')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Wallet size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">Staff Payroll</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="mt-4 px-5">
                                            <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                                <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                    <div
                                                        className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                        style={{
                                                            background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                        }}
                                                    />
                                                    <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                </div>

                                                <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">Self Service</p>

                                                <div className="space-y-3.5 relative z-10">
                                                    <button
                                                        onClick={() => handleNavigation('/staff/my-attendance')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <QrCode size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">My Attendance &amp; QR</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/staff/my-payslips')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <FileText size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">My Payslips</span>
                                                        </div>
                                                        <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleNavigation('/transport')}
                                                        className="w-full flex items-center justify-between group/item"
                                                    >
                                                        <div className="flex items-center gap-4 text-left">
                                                            <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                <Bus size={20} />
                                                            </div>
                                                            <span className="font-bold text-slate-700 text-[15px] italic">My Bus &amp; GPS</span>
                                                        </div>
                                                        <ChevronRight className="text-black group-hover/item:translate-x-1 transition-transform" size={20} />
                                                    </button>

                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}
                                {/* 🔥 TRANSPORT INCHARGE MODULE (CATEGORIZED + RED SNAKE) 🔥 */}
                                {user?.role === 'transport_incharge' && (() => {
                                    const transportGroups = [
                                        {
                                            title: 'Fleet & Routes',
                                            items: [
                                                { label: 'Live Dashboard', path: '/transport/dashboard', icon: <LayoutDashboard size={20} /> },
                                                { label: 'Manage Routes', path: '/transport/manage', icon: <Bus size={20} /> }
                                            ]
                                        },
                                        {
                                            title: 'Students & Operations',
                                            items: [
                                                { label: 'Assign Students', path: '/transport/assign', icon: <Users size={20} /> },
                                                { label: 'Route Directory', path: '/transport/route-students', icon: <MapPin size={20} /> },
                                                { label: 'Bus Attendance', path: '/transport/attendance-viewer', icon: <ClipboardCheck size={20} /> },
                                                { label: 'Fee Exemptions', path: '/transport/exemptions', icon: <CreditCard size={20} /> }
                                            ]
                                        },
                                        {
                                            title: 'Self Service & Notices',
                                            items: [
                                                { label: 'My Attendance & QR', path: '/staff/my-attendance', icon: <QrCode size={20} /> },
                                                { label: 'My Payslips', path: '/staff/my-payslips', icon: <Wallet size={20} /> },
                                                { label: 'Notice Board', path: '/notice-feed', icon: <Megaphone size={20} /> }
                                            ]
                                        }
                                    ];

                                    return (
                                        <>
                                            {transportGroups.map((group) => (
                                                <div key={group.title} className="mt-4 px-5">
                                                    <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                                        <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                            <div
                                                                className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                                style={{
                                                                    background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                                }}
                                                            />
                                                            <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                        </div>

                                                        <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">
                                                            {group.title}
                                                        </p>

                                                        <div className="space-y-3.5 relative z-10">
                                                            {group.items.map((item) => (
                                                                <button
                                                                    key={item.path}
                                                                    onClick={() => handleNavigation(item.path)}
                                                                    className="w-full flex items-center justify-between group/item"
                                                                >
                                                                    <div className="flex items-center gap-4 text-left">
                                                                        <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                            {item.icon}
                                                                        </div>
                                                                        <span className="font-bold text-slate-700 text-[15px] italic">
                                                                            {item.label}
                                                                        </span>
                                                                    </div>
                                                                    <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </>
                                    );
                                })()}

                                {/* 🔥 LIBRARIAN MODULE (CATEGORIZED + RED SNAKE) 🔥 */}
                                {user?.role === 'librarian' && (() => {
                                    const libraryGroups = [
                                        {
                                            title: 'Library Core',
                                            items: [
                                                { label: 'Dashboard', path: '/librarian/dashboard', icon: <LayoutDashboard size={20} /> },
                                                { label: 'Book Catalogue', path: '/library/catalogue', icon: <BookOpen size={20} /> },
                                                { label: 'Issue & Return', path: '/library/issue', icon: <ArrowRightLeft size={20} /> }
                                            ]
                                        },
                                        {
                                            title: 'Members & Analytics',
                                            items: [
                                                { label: 'Defaulters', path: '/library/overdue', icon: <AlertCircle size={20} /> },
                                                { label: 'Members', path: '/library/members', icon: <Users size={20} /> },
                                                { label: 'Audit Reports', path: '/library/reports', icon: <FileText size={20} /> },
                                                { label: 'Library Settings', path: '/library/settings', icon: <Settings size={20} /> }
                                            ]
                                        },
                                        {
                                            title: 'Self Service & Notices',
                                            items: [
                                                { label: 'My Attendance & QR', path: '/staff/my-attendance', icon: <QrCode size={20} /> },
                                                { label: 'My Payslips', path: '/staff/my-payslips', icon: <Wallet size={20} /> },
                                                { label: 'My Bus & GPS', path: '/transport', icon: <Bus size={20}/> },
                                                { label: 'Notice Board', path: '/notice-feed', icon: <Megaphone size={20} /> }
                                            ]
                                        }
                                    ];

                                    return (
                                        <>
                                            {libraryGroups.map((group) => (
                                                <div key={group.title} className="mt-4 px-5">
                                                    <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                                        <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                            <div
                                                                className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                                style={{
                                                                    background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                                }}
                                                            />
                                                            <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                        </div>

                                                        <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">
                                                            {group.title}
                                                        </p>

                                                        <div className="space-y-3.5 relative z-10">
                                                            {group.items.map((item) => (
                                                                <button
                                                                    key={item.path}
                                                                    onClick={() => handleNavigation(item.path)}
                                                                    className="w-full flex items-center justify-between group/item"
                                                                >
                                                                    <div className="flex items-center gap-4 text-left">
                                                                        <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                            {item.icon}
                                                                        </div>
                                                                        <span className="font-bold text-slate-700 text-[15px] italic">
                                                                            {item.label}
                                                                        </span>
                                                                    </div>
                                                                    <ChevronRight size={20} className="text-black group-hover/item:translate-x-1 transition-transform" />
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </>
                                    );
                                })()}

                                {user?.role === 'driver' && (() => {
                                    const driverGroups = [
                                        {
                                            title: 'Driver Portal',
                                            items: [
                                                { label: 'My Bus & Trips', path: '/driver/home', icon: <Bus size={20} /> },
                                                { label: 'Notice Board', path: '/notice-feed', icon: <Megaphone size={20} /> }
                                            ]
                                        },
                                        {
                                            title: 'Self Service',
                                            items: [
                                                { label: 'My Attendance & QR', path: '/staff/my-attendance', icon: <QrCode size={20} /> },
                                                { label: 'My Payslips', path: '/staff/my-payslips', icon: <Wallet size={20} /> }
                                            ]
                                        }
                                    ];

                                    return (
                                        <>
                                            {driverGroups.map((group) => (
                                                <div key={group.title} className="mt-4 px-5">
                                                    <div className="relative bg-white rounded-[2.4rem] p-3.5 shadow-md border border-slate-100 overflow-hidden group">
                                                        <div className="absolute inset-0 pointer-events-none z-0 rounded-[2.4rem] overflow-hidden">
                                                            <div
                                                                className="absolute inset-[-100%] animate-[snake-rotate_4s_linear_infinite]"
                                                                style={{
                                                                    background: 'conic-gradient(from 0deg, transparent 0%, #ef4444 25%, transparent 50%, #ef4444 75%, transparent 100%)',
                                                                }}
                                                            />
                                                            <div className="absolute inset-[2px] bg-white rounded-[2.4rem] z-10" />
                                                        </div>

                                                        <p className="text-[15px] font-bold text-slate-400 uppercase tracking-widest mb-3.5 ml-2 italic text-left relative z-10">
                                                            {group.title}
                                                        </p>

                                                        <div className="space-y-3.5 relative z-10">
                                                            {group.items.map((item) => (
                                                                <button
                                                                    key={item.path}
                                                                    onClick={() => handleNavigation(item.path)}
                                                                    className="w-full flex items-center justify-between group/item"
                                                                >
                                                                    <div className="flex items-center gap-4 text-left">
                                                                        <div className="bg-red-50 text-red-500 p-3 rounded-2xl border border-red-100 group-hover/item:scale-110 transition-all">
                                                                            {item.icon}
                                                                        </div>
                                                                        <span className="font-bold text-slate-700 text-[15px] italic">
                                                                            {item.label}
                                                                        </span>
                                                                    </div>
                                                                    <ChevronRight className="text-black group-hover/item:translate-x-1 transition-transform" size={20} />
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </>
                                    );
                                })()}
                            </div>
                            <div className="p-4 border-t border-neon/10">
                                <button
                                    onClick={() => setShowConfirm(true)}
                                    className="w-full bg-red-500/10 text-red-500 py-3 rounded-2xl font-black flex items-center justify-center gap-2 border border-red-500/20 hover:bg-red-500/20 transition-all active:scale-95 backdrop-blur-md uppercase text-[15px] tracking-[0.2em] italic"
                                >
                                    <LogOut size={25} />
                                    <span>Logout</span>
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>


            {/* --- LOGOUT CONFIRMATION MODAL (CENTERED & BLURRED) --- */}
            {/* --- STEP 3: PREMIUM LIGHT THEME LOGOUT MODAL --- */}
            <AnimatePresence>
                {showConfirm && (
                    <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
                        {/* Soft Backdrop Blur (Light Theme) */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowConfirm(false)}
                            className="absolute inset-0 bg-slate-900/40 backdrop-blur-md"
                        />

                        {/* Modal Box (Puffy White Design) */}
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0, y: 20 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.9, opacity: 0, y: 20 }}
                            className="relative w-full max-w-sm bg-white border border-slate-100 p-10 rounded-[3.5rem] shadow-[0_20px_60px_rgba(0,0,0,0.15)] text-center font-sans overflow-hidden"
                        >
                            {/* Top Soft Red Accent Line */}
                            <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-red-100 via-red-400 to-red-100"></div>

                            {/* Animated Warning Icon */}
                            <div className="p-6 bg-red-50 rounded-full inline-block mb-6 border border-red-100 shadow-inner">
                                <AlertCircle size={48} className="text-red-500 animate-pulse" />
                            </div>

                            <h3 className="text-2xl font-black text-slate-800 tracking-tight">Confirm Logout</h3>
                            <p className="text[15px] font-bold text-slate-400 mt-3 leading-relaxed">
                                Are you sure you want to logout?
                            </p>

                            <div className="grid grid-cols-2 gap-4 mt-10">
                                {/* "No" Button (Cancel) */}
                                <button
                                    onClick={() => setShowConfirm(false)}
                                    className="py-5 bg-slate-50 border border-slate-200 rounded-3xl text-sm font-black text-slate-500 hover:bg-slate-100 active:scale-95 transition-all uppercase tracking-widest"
                                >
                                    No
                                </button>
                                {/* "Yes" Button (Confirm) */}
                                <button
                                    onClick={handleLogout}
                                    className="py-5 bg-red-500 text-white rounded-3xl text-sm font-black shadow-[0_15px_30px_rgba(239,68,68,0.3)] hover:bg-red-600 active:scale-95 transition-all uppercase tracking-widest"
                                >
                                    Yes
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </>
    );
};

export default SidebarDrawer;