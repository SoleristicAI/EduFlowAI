import React, { useState, useEffect, useRef } from 'react';
import {
    Users, Bot, Activity, PlusCircle, BarChart3, Megaphone, Headphones, ChevronDown,
    ClipboardList, Database, UserCheck, Calendar, ClipboardCheck,
    MessageSquare, Zap, Bus, Search, Bell, Moon, Sun, Plus, School,
    LayoutDashboard, CheckCircle, User, Settings, LogOut, Image as ImageIcon
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../api';
import Toast from '../components/Toast';

const AdminHome = ({ onSupportClick }) => {
    const navigate = useNavigate();
    const location = useLocation();

    // States
    const [isDarkMode, setIsDarkMode] = useState(false);
    const [showAddMenu, setShowAddMenu] = useState(false);
    const [showProfileMenu, setShowProfileMenu] = useState(false);
    const [searchMenuQuery, setSearchMenuQuery] = useState('');
    const [msg, setMsg] = useState('');
    const [globalSearch, setGlobalSearch] = useState('');
    const [searchResults, setSearchResults] = useState({ students: [], faculty: [], finance: [] });
    const [isSearching, setIsSearching] = useState(false);
    const searchRef = useRef(null);

    // Data States
    const [activeSession, setActiveSession] = useState('Loading...');
    const [liveStats, setLiveStats] = useState({ students: 0, teachers: 0, staff: 0 });

    // School Logo State
    const [schoolLogoImg, setSchoolLogoImg] = useState(null);
    const [hasLogo, setHasLogo] = useState(false);

    // Chart States
    const [chartData, setChartData] = useState({ totalCollected: 0, totalCombined: 0, totalPending: 0, defaulterCount: 0, monthly: [], daily: [] });
    const [chartFilter, setChartFilter] = useState('monthly'); // 'monthly' ya 'daily'
    const [isChartFilterOpen, setIsChartFilterOpen] = useState(false);
    const chartFilterRef = useRef(null);
    const [showLogoutModal, setShowLogoutModal] = useState(false);

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const adminName = currentUser.name || 'Admin';
    const defaultLogoPlaceholder = "https://cdn-icons-png.flaticon.com/512/8074/8074804.png";

    // Refs
    const addMenuRef = useRef(null);
    const profileMenuRef = useRef(null);

    // Initial Data & Theme Fetch
    useEffect(() => {
        const checkTheme = () => {
            const isDark = localStorage.getItem('theme') === 'dark' ||
                (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches);
            setIsDarkMode(isDark);
            if (isDark) {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }
        };
        checkTheme();

        const fetchInitData = async () => {
            try {
                const { data: sessionData } = await API.get('/users/admin/session-config');
                setActiveSession(sessionData.activeSession || '2025-2026');

                const { data: statsData } = await API.get('/users/admin/live-stats');
                setLiveStats({
                    students: statsData.totalStudents || 0,
                    teachers: statsData.totalTeachers || 0,
                    staff: statsData.totalStaff || 0
                });

                const { data: chartResponse } = await API.get('/fees/admin/dashboard-chart');
                setChartData({
                    totalCollected: chartResponse.totalCollected || 0,
                    totalCombined: chartResponse.totalCombined || 0,
                    totalPending: chartResponse.totalPending || 0,
                    defaulterCount: chartResponse.defaulterCount || 0,
                    monthly: chartResponse.chartMonthly || [],
                    daily: chartResponse.chartDaily || []
                });

                const { data: logoData } = await API.get('/school/logo');
                if (logoData.logo) {
                    setSchoolLogoImg(logoData.logo);
                    setHasLogo(true);
                } else {
                    setHasLogo(false);
                }
            } catch (err) {
                console.error("Failed to initialize dashboard data", err);
            }
        };
        fetchInitData();
    }, []);

    // Outside click for Dropdowns
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (addMenuRef.current && !addMenuRef.current.contains(event.target)) setShowAddMenu(false);
            if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) setShowProfileMenu(false);
            if (searchRef.current && !searchRef.current.contains(event.target)) setGlobalSearch('');
            if (chartFilterRef.current && !chartFilterRef.current.contains(event.target)) setIsChartFilterOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Global Search API Call (Debounced)
    useEffect(() => {
        if (globalSearch.length < 2) {
            setSearchResults({ students: [], faculty: [], finance: [] });
            return;
        }

        const delayDebounceFn = setTimeout(async () => {
            setIsSearching(true);
            try {
                // Backend endpoint jo sabhi users layega
                const { data } = await API.get(`/users/search?query=${globalSearch}`);

                // Categorize results based on roles
                const students = data.filter(u => u.role === 'student');
                const faculty = data.filter(u => u.role === 'teacher' || u.role === 'staff');
                const finance = data.filter(u => u.role === 'finance');

                setSearchResults({ students, faculty, finance });
            } catch (err) {
                console.error("Search failed");
            } finally {
                setIsSearching(false);
            }
        }, 500); // 500ms delay taaki har keypress par api call na ho

        return () => clearTimeout(delayDebounceFn);
    }, [globalSearch]);

    // Theme Toggle Function
    const toggleTheme = () => {
        setIsDarkMode((prev) => {
            const newTheme = !prev;
            if (newTheme) {
                document.documentElement.classList.add('dark');
                localStorage.setItem('theme', 'dark');
            } else {
                document.documentElement.classList.remove('dark');
                localStorage.setItem('theme', 'light');
            }
            return newTheme;
        });
    };

    const handleLogout = () => {
        const backup = localStorage.getItem('superadmin_backup');
        if (backup) {
            localStorage.setItem('user', backup);
            localStorage.removeItem('superadmin_backup');
            window.location.href = '/superadmin/dashboard';
        } else {
            localStorage.removeItem('user');
            window.location.reload();
        }
    };

    // --- MODULE LOGIC (SIDEBAR) ---
    const hasStandardFeatures = currentUser?.schoolData?.hasStandardFeatures !== false;
    const hasTransportAccess = currentUser?.schoolData?.hasTransportFeature || false;
    const hasLibraryAccess = currentUser?.schoolData?.hasLibraryFeature || false;

    let sidebarModules = [
        { id: 'dashboard', title: 'Dashboard', route: '/admin/dashboard', icon: <LayoutDashboard size={20} /> },
        { id: 'add-student', title: 'Classes & Students', route: '/admin/add-student', icon: <PlusCircle size={20} /> },
    ];

    if (hasStandardFeatures) {
        sidebarModules.push(
            { id: 'add-staff', title: 'Manage Staff', route: '/admin/add-teacher', icon: <Users size={20} /> },
            { id: 'attendance-report', title: 'Performance Reports', route: '/admin/attendance-report', icon: <BarChart3 size={20} /> },
            { id: 'notice', title: 'Publish Notice', route: '/admin/global-notice', icon: <Megaphone size={20} /> },
            { id: 'notice-feed', title: 'Notice Archive', route: '/notice-feed', icon: <ClipboardList size={20} /> },
            { id: 'timetable', title: 'Timetable Matrix', route: '/admin/timetable', icon: <Database size={20} /> },
            { id: 'edit-timetable', title: 'Edit Timetable', route: '/admin/edit-timetable', icon: <Database size={20} /> },
            { id: 'faculty-tracking', title: 'Faculty Schedule', route: '/admin/faculty-tracking', icon: <UserCheck size={20} /> },
            { id: 'datesheet-engine', title: 'Datesheet Engine', route: '/admin/datesheet', icon: <Calendar size={20} /> },
            { id: 'admit-card', title: 'Admit Cards', route: '/admin/admit-card', icon: <ClipboardCheck size={20} /> },
            { id: 'academic-calendar', title: 'Academic Calendar', route: '/admin/academic-calendar', icon: <Calendar size={20} /> },
            { id: 'feedback-engine', title: 'Feedback Engine', route: '/admin/feedback', icon: <MessageSquare size={20} /> },
            { id: 'manage-users', title: 'User Management', route: '/admin/manage-users', icon: <Users size={20} /> },
            { id: 'session-upgrade', title: 'Session Upgrade', route: '/admin/session-upgrade', icon: <Zap size={20} /> }
        );
    }

    if (hasTransportAccess) {
        sidebarModules.push({ id: 'transport-setup', title: 'Transport Fleet', route: '/admin/transport-setup', icon: <Bus size={20} /> });
    }

    if (hasLibraryAccess) {
        sidebarModules.push({ id: 'library-setup', title: 'Digital Library', route: '/admin/library-setup', icon: <Database size={20} /> });
    }

    const filteredSidebar = sidebarModules.filter(m => m.title.toLowerCase().includes(searchMenuQuery.toLowerCase()));

    return (
        <div className="flex h-screen bg-slate-50 dark:bg-[#0F172A] font-sans transition-colors duration-300">

            {/* ==================== LEFT SIDEBAR ==================== */}
            <aside className="w-64 bg-white dark:bg-[#1E293B] border-r border-slate-200 dark:border-slate-800 flex flex-col hidden lg:flex shrink-0 transition-colors duration-300">
                <div className="h-20 flex items-center px-6 border-b border-slate-200 dark:border-slate-800 shrink-0">
                    <span className="text-2xl font-black italic text-slate-800 dark:text-white flex items-center gap-2">
                        <School size={28} className="text-[#42A5F5]" /> EduFlowAI
                    </span>
                </div>

                <div className="p-4 shrink-0">
                    <div className="relative group">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#42A5F5] transition-colors" size={16} />
                        <input
                            type="text"
                            placeholder="Search menu..."
                            value={searchMenuQuery}
                            onChange={(e) => setSearchMenuQuery(e.target.value)}
                            className="w-full pl-9 pr-4 py-3 bg-slate-100 dark:bg-[#0F172A] rounded-xl text-sm font-bold text-slate-700 dark:text-slate-200 outline-none border border-transparent focus:border-[#42A5F5] transition-all"
                        />
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar px-3 pb-4">
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-3 mb-2 mt-2">Main Modules</div>
                    {filteredSidebar.map((module) => {
                        const isActive = location.pathname === module.route || (module.id === 'dashboard' && location.pathname === '/admin');
                        return (
                            <button
                                key={module.id}
                                onClick={() => navigate(module.route)}
                                className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl mb-1 text-sm font-bold transition-all active:scale-95 ${isActive
                                    ? 'bg-blue-50 dark:bg-[#42A5F5]/10 text-[#42A5F5]'
                                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                    }`}
                            >
                                {module.icon}
                                <span className="truncate">{module.title}</span>
                            </button>
                        );
                    })}
                </div>
            </aside>

            {/* ==================== MAIN CONTENT AREA ==================== */}
            <main className="flex-1 flex flex-col h-screen overflow-hidden">

                {/* --- TOP NAVBAR --- */}
                <header className="h-20 bg-white dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-6 shrink-0 transition-colors duration-300 relative z-30">

                    {/* 🔥 LIVE GLOBAL SEARCH BAR (Input + Dropdown Dono) 🔥 */}
                    <div className="relative w-64 md:w-96 hidden sm:block group" ref={searchRef}>
                        <Search className={`absolute left-4 top-1/2 -translate-y-1/2 transition-colors z-10 ${globalSearch ? 'text-[#42A5F5]' : 'text-slate-400'}`} size={16} />

                        {/* THE ACTUAL SEARCH INPUT */}
                        <input
                            type="text"
                            placeholder="Search students or staff..."
                            value={globalSearch}
                            onChange={(e) => setGlobalSearch(e.target.value)}
                            className="w-full pl-10 pr-10 py-2.5 bg-slate-100 dark:bg-[#0F172A] rounded-full text-sm font-bold text-slate-700 dark:text-slate-200 outline-none border border-transparent focus:border-[#42A5F5] transition-all relative z-0"
                        />
                        {isSearching && <div className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-slate-300 border-t-[#42A5F5] rounded-full animate-spin"></div>}

                        {/* SEARCH DROPDOWN */}
                        <AnimatePresence>
                            {globalSearch.length >= 2 && (
                                <motion.div
                                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                                    className="absolute left-0 top-12 w-[120%] bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 shadow-2xl rounded-2xl overflow-hidden z-50 max-h-[400px] overflow-y-auto custom-scrollbar"
                                >
                                    {/* AGAR SEARCHING CHAL RAHI HAI */}
                                    {isSearching && (
                                        <div className="p-6 text-center text-[#42A5F5] font-black uppercase tracking-widest text-xs italic">
                                            Scanning Database...
                                        </div>
                                    )}

                                    {/* AGAR KOI MATCH NAHI MILA */}
                                    {!isSearching && searchResults.students.length === 0 && searchResults.faculty.length === 0 && searchResults.finance.length === 0 && (
                                        <div className="p-8 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
                                            <div className="w-12 h-12 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center">
                                                <Search size={20} className="text-slate-300 dark:text-slate-600" />
                                            </div>
                                            <div>
                                                <p className="font-black text-slate-600 dark:text-slate-300 text-sm">No User Found</p>
                                                <p className="text-[10px] font-bold uppercase tracking-widest mt-1">Try another name or ID</p>
                                            </div>
                                        </div>
                                    )}

                                    {/* STUDENTS SECTION */}
                                    {!isSearching && searchResults.students.length > 0 && (
                                        <div className="mb-2">
                                            <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50 text-[10px] font-black text-slate-400 uppercase tracking-widest sticky top-0 backdrop-blur-md">Students</div>
                                            {searchResults.students.map(s => (
                                                <div key={s._id} onClick={() => { setGlobalSearch(''); navigate(`/admin/user-profile/${s._id}`); }} className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-blue-50 dark:hover:bg-[#42A5F5]/10 transition-colors">
                                                    <p className="text-[13px] font-bold text-slate-800 dark:text-slate-200">{s.name} • Class: {s.grade} • Adm: {s.admissionNo}</p>
                                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Enroll: {s.enrollmentNo}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* FACULTY SECTION */}
                                    {!isSearching && searchResults.faculty.length > 0 && (
                                        <div className="mb-2">
                                            <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50 text-[10px] font-black text-slate-400 uppercase tracking-widest sticky top-0 backdrop-blur-md">Faculty / Staff</div>
                                            {searchResults.faculty.map(f => (
                                                <div key={f._id} onClick={() => { setGlobalSearch(''); navigate(`/admin/user-profile/${f._id}`); }} className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors">
                                                    <p className="text-[13px] font-bold text-slate-800 dark:text-slate-200">{f.name} • EMP ID: {f.employeeId || f.enrollmentNo || 'N/A'}</p>
                                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Dept: {f.role} {f.assignedClass ? `• Class Tr: ${f.assignedClass}` : ''}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* FINANCE SECTION */}
                                    {!isSearching && searchResults.finance.length > 0 && (
                                        <div>
                                            <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50 text-[10px] font-black text-slate-400 uppercase tracking-widest sticky top-0 backdrop-blur-md">Finance Admin</div>
                                            {searchResults.finance.map(fin => (
                                                <div key={fin._id} onClick={() => { setGlobalSearch(''); navigate(`/admin/user-profile/${fin._id}`); }} className="px-4 py-3 cursor-pointer hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors">
                                                    <p className="text-[13px] font-bold text-slate-800 dark:text-slate-200">{fin.name} • EMP ID: {fin.employeeId || fin.enrollmentNo || 'N/A'}</p>
                                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Role: Accountant</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>

                    <div className="flex items-center gap-3 ml-auto">
                        <div className="hidden md:flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-full backdrop-blur-md">
                            <Calendar size={14} className="text-slate-500 dark:text-slate-400" />
                            <span className="text-xs font-black text-slate-600 dark:text-slate-300 tracking-wider uppercase">Session: {activeSession}</span>
                        </div>

                        {/* ADD NEW DROPDOWN */}
                        <div className="relative" ref={addMenuRef}>
                            <motion.button
                                whileTap={{ scale: 0.9 }}
                                onClick={() => setShowAddMenu(!showAddMenu)}
                                className="w-10 h-10 flex items-center justify-center bg-blue-50 dark:bg-[#42A5F5]/20 border border-blue-100 dark:border-[#42A5F5]/30 text-[#42A5F5] rounded-xl hover:bg-blue-100 transition-colors"
                            >
                                <Plus size={20} />
                            </motion.button>

                            <AnimatePresence>
                                {showAddMenu && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                        className="absolute right-0 top-14 w-64 bg-white dark:bg-[#1E293B] border border-slate-100 dark:border-slate-700 rounded-2xl shadow-xl p-4 z-50"
                                    >
                                        <p className="text-xs font-black text-slate-400 mb-3 tracking-widest uppercase">Add New Record</p>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div onClick={() => { navigate('/admin/add-student'); setShowAddMenu(false); }} className="flex flex-col items-center p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer border border-slate-100 dark:border-slate-700 transition-all">
                                                <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mb-2"><Users size={20} /></div>
                                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Students</span>
                                            </div>
                                            <div onClick={() => { navigate('/admin/add-teacher'); setShowAddMenu(false); }} className="flex flex-col items-center p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer border border-slate-100 dark:border-slate-700 transition-all">
                                                <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-2"><Bot size={20} /></div>
                                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Teachers</span>
                                            </div>
                                            {/* <div onClick={() => { navigate('/admin/add-staff'); setShowAddMenu(false); }} className="flex flex-col items-center p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer border border-slate-100 dark:border-slate-700 transition-all">
                                                <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mb-2"><UserCheck size={20} /></div>
                                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Staffs</span>
                                            </div> */}
                                            {/* <div onClick={() => { navigate('/admin/fees'); setShowAddMenu(false); }} className="flex flex-col items-center p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer border border-slate-100 dark:border-slate-700 transition-all">
                                                <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center mb-2"><Activity size={20} /></div>
                                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Fee Heads</span>
                                            </div> */}
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {/* Theme Toggle Button
                        <motion.button
                            whileTap={{ scale: 0.9 }}
                            onClick={toggleTheme}
                            className="w-10 h-10 flex items-center justify-center bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl backdrop-blur-md transition-all"
                        >
                            {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
                        </motion.button> */}

                        {/* 🔥 NAYA HEADPHONES BUTTON 🔥 */}
                        <motion.button
                            whileTap={{ scale: 0.9 }}
                            onClick={onSupportClick}
                            className="w-10 h-10 flex items-center justify-center bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl backdrop-blur-md transition-all"
                        >
                            <Headphones size={18} />
                        </motion.button>

                        {/* 🔥 BELL BUTTON MAIN NAVIGATION ADD KIYA 🔥 */}
                        <motion.button
                            whileTap={{ scale: 0.9 }}
                            onClick={() => navigate('/notice-feed')}
                            className="w-10 h-10 flex items-center justify-center bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl backdrop-blur-md transition-all relative"
                        >
                            <Bell size={18} />
                            <span className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full animate-pulse border border-white dark:border-slate-800"></span>
                        </motion.button>

                        {/* PROFILE MENU DROPDOWN */}
                        <div className="relative" ref={profileMenuRef}>
                            <motion.div
                                whileTap={{ scale: 0.95 }}
                                onClick={() => setShowProfileMenu(!showProfileMenu)}
                                className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 p-1 flex items-center justify-center overflow-hidden border-2 border-slate-300 dark:border-slate-600 cursor-pointer hover:border-[#42A5F5] dark:hover:border-[#42A5F5] transition-colors shadow-sm"
                            >
                                <img src={schoolLogoImg || defaultLogoPlaceholder} alt="School Logo" className="w-full h-full object-contain" />
                            </motion.div>

                            <AnimatePresence>
                                {showProfileMenu && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                        className="absolute right-0 top-14 w-56 bg-white dark:bg-[#1E293B] border border-slate-100 dark:border-slate-700 rounded-2xl shadow-xl py-2 z-50"
                                    >
                                        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700 mb-2">
                                            <p className="text-sm font-black text-slate-800 dark:text-white truncate capitalize">{adminName}</p>
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{currentUser?.role || 'Administrator'}</p>
                                        </div>

                                        <div className="px-2 space-y-1">
                                            {/* My Account (Navigates to /my-account) */}
                                            <button onClick={() => { navigate('/my-account'); setShowProfileMenu(false); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors text-left">
                                                <User size={16} className="text-slate-400" /> My Account
                                            </button>

                                            {/* Settings (Navigates to /settings) */}
                                            <button onClick={() => { navigate('/settings'); setShowProfileMenu(false); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors text-left">
                                                <Settings size={16} className="text-slate-400" /> Settings
                                            </button>

                                            <div className="h-px bg-slate-100 my-2 mx-2"></div>

                                            {/* Logout */}
                                            <button onClick={() => { setShowLogoutModal(true); setShowProfileMenu(false); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-black text-red-500 hover:bg-red-50 transition-colors text-left tracking-wide">
                                                <LogOut size={16} /> Logout
                                            </button>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                </header>

                {/* --- DASHBOARD CONTENT --- */}
                <div className="flex-1 overflow-y-auto custom-scrollbar p-6 lg:p-8">

                    {/* 🔥 YAHAN ADD KIYA HAI "UPDATE LOGO" BUTTON 🔥 */}
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                        <div>
                            <h1 className="text-2xl font-black text-slate-800 dark:text-white">Admin Dashboard</h1>
                            <p className="text-sm font-bold text-slate-500">Dashboard / Admin Dashboard</p>
                        </div>
                        <div className="flex flex-wrap gap-3">
                            <button onClick={() => navigate('/admin/add-student')} className="bg-[#42A5F5] hover:bg-blue-600 text-white px-5 py-2.5 rounded-xl font-black tracking-wider uppercase text-[11px] shadow-lg shadow-blue-500/30 active:scale-95 transition-all flex items-center gap-2">
                                <PlusCircle size={16} /> Add New Student
                            </button>

                            {/* NEW DEDICATED LOGO BUTTON */}
                            <button onClick={() => navigate('/admin/school-logo')} className="bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-5 py-2.5 rounded-xl font-black tracking-wider uppercase text-[11px] transition-all active:scale-95 border border-slate-200 dark:border-slate-700 flex items-center gap-2 shadow-sm">
                                <ImageIcon size={16} className={hasLogo ? "text-emerald-500" : "text-red-500"} />
                                {hasLogo ? 'Update Logo' : 'Upload Logo'}
                            </button>

                            <button onClick={() => navigate('/admin/fees')} className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white text-slate-700 px-5 py-2.5 rounded-xl font-black tracking-wider uppercase text-[11px] transition-all active:scale-95 border border-slate-200 dark:border-slate-700">
                                Fees Details
                            </button>
                        </div>
                    </div>

                    {/* THE WELCOME BANNER */}
                    <div className="bg-[#1E293B] rounded-[2.5rem] p-8 md:p-12 text-white relative overflow-hidden mb-8 shadow-2xl border border-slate-800">
                        <div className="absolute top-0 right-10 w-64 h-64 bg-blue-500/20 rounded-full blur-3xl"></div>
                        <div className="absolute -bottom-10 right-40 w-40 h-40 border-[20px] border-blue-500/20 rounded-2xl rotate-12"></div>
                        <div className="absolute top-10 right-20 w-10 h-10 border-4 border-yellow-400/50 rounded-full"></div>

                        <div className="relative z-10">
                            <h2 className="text-3xl md:text-4xl font-black tracking-tight mb-2 italic capitalize">Welcome Back, {adminName} 👋</h2>
                            <p className="text-blue-200 font-bold tracking-wide">Have a Good day at work</p>

                            <div className="mt-10 pt-6 border-t border-white/10 flex justify-between items-center text-[11px] font-black uppercase tracking-widest text-slate-400">
                                <p className="flex items-center gap-2"><Zap size={14} className="text-[#42A5F5]" /> Secured SuperAdmin Session</p>
                                <p className="flex items-center gap-2"><CheckCircle size={14} className="text-emerald-400" /> System Updated</p>
                            </div>
                        </div>
                    </div>

                    {!hasLogo && (
                        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-5 mb-8 flex justify-between items-center shadow-sm">
                            <div className="flex items-center gap-4">
                                <div className="p-3 bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 rounded-xl"><Megaphone size={24} /></div>
                                <div>
                                    <h4 className="font-black text-red-800 dark:text-red-300 uppercase tracking-widest text-sm">Upload School Logo</h4>
                                    <p className="text-xs font-bold text-red-600 dark:text-red-400 mt-1">Your institution logo is missing from invoices and reports.</p>
                                </div>
                            </div>
                            <button onClick={() => navigate('/admin/school-logo')} className="bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 rounded-xl font-black uppercase tracking-widest text-[11px] shadow-lg shadow-red-500/30 active:scale-95 transition-all">Upload Now</button>
                        </motion.div>
                    )}

                    {/* STATS CARDS */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <motion.div whileHover={{ y: -5 }} className="bg-white dark:bg-[#1E293B] rounded-[2rem] p-6 md:p-8 border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-5 transition-all">
                            <div className="w-20 h-20 bg-blue-50 dark:bg-blue-900/30 rounded-2xl flex items-center justify-center text-[#42A5F5]">
                                <Users size={36} />
                            </div>
                            <div>
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Students</p>
                                <h3 className="text-4xl font-black text-slate-800 dark:text-white leading-none">{liveStats.students.toLocaleString()}</h3>
                            </div>
                        </motion.div>

                        <motion.div whileHover={{ y: -5 }} className="bg-white dark:bg-[#1E293B] rounded-[2rem] p-6 md:p-8 border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-5 transition-all">
                            <div className="w-20 h-20 bg-emerald-50 dark:bg-emerald-900/30 rounded-2xl flex items-center justify-center text-emerald-500">
                                <Bot size={36} />
                            </div>
                            <div>
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Teachers</p>
                                <h3 className="text-4xl font-black text-slate-800 dark:text-white leading-none">{liveStats.teachers.toLocaleString()}</h3>
                            </div>
                        </motion.div>

                        {/* 🔥 3RD CARD: TOTAL STAFF 🔥 */}
                        <motion.div whileHover={{ y: -5 }} className="bg-white rounded-[2rem] p-6 md:p-8 border border-slate-100 shadow-sm flex items-center gap-5 transition-all">
                            <div className="w-20 h-20 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-500">
                                <UserCheck size={36} />
                            </div>
                            <div>
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Staff</p>
                                <h3 className="text-4xl font-black text-slate-800 leading-none">
                                    {liveStats.staff.toLocaleString()}
                                </h3>
                            </div>
                        </motion.div>
                    </div>

                    {/* 🔥 MASTER REVENUE CHART & PENDING DUES 🔥 */}
                    <div className="mt-8 bg-white dark:bg-[#1E293B] rounded-[2.5rem] p-6 md:p-8 shadow-xl border border-slate-100 dark:border-slate-800">
                        {/* Header & Controls */}
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                            <div>
                                <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white flex items-center gap-2">
                                    <Activity className="text-[#42A5F5]" size={24} /> Financial Trajectory
                                </h3>
                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                                    Current Session: {activeSession}
                                </p>
                            </div>

                            {/* 🔥 CUSTOM ANIMATED DROPDOWN FILTER 🔥 */}
                            <div className="relative group z-10" ref={chartFilterRef}>
                                <div
                                    onClick={() => setIsChartFilterOpen(!isChartFilterOpen)}
                                    className="flex items-center justify-between w-full md:w-56 bg-slate-50 border border-slate-200 text-slate-700 font-bold uppercase tracking-widest text-[11px] py-3 pl-5 pr-4 rounded-xl outline-none cursor-pointer hover:border-[#42A5F5] transition-all shadow-sm"
                                >
                                    <span>{chartFilter === 'monthly' ? 'Monthly Collection' : "Today's Collection"}</span>
                                    <motion.div animate={{ rotate: isChartFilterOpen ? 180 : 0 }} transition={{ duration: 0.2 }}>
                                        <ChevronDown size={16} className="text-slate-400" />
                                    </motion.div>
                                </div>

                                <AnimatePresence>
                                    {isChartFilterOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                            transition={{ duration: 0.15 }}
                                            className="absolute right-0 mt-2 w-full bg-white border border-slate-100 shadow-xl rounded-xl overflow-hidden z-50 p-1.5"
                                        >
                                            <div
                                                onClick={() => { setChartFilter('monthly'); setIsChartFilterOpen(false); }}
                                                className={`px-4 py-3 text-[11px] font-bold uppercase tracking-widest cursor-pointer rounded-lg transition-all active:scale-95 ${chartFilter === 'monthly' ? 'bg-blue-50 text-[#42A5F5]' : 'text-slate-600 hover:bg-slate-50'
                                                    }`}
                                            >
                                                Monthly Collection
                                            </div>
                                            <div
                                                onClick={() => { setChartFilter('daily'); setIsChartFilterOpen(false); }}
                                                className={`px-4 py-3 text-[11px] font-bold uppercase tracking-widest cursor-pointer rounded-lg transition-all active:scale-95 mt-1 ${chartFilter === 'daily' ? 'bg-blue-50 text-[#42A5F5]' : 'text-slate-600 hover:bg-slate-50'
                                                    }`}
                                            >
                                                Today's Collection
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
                            {/* Summary Left Panel */}
                            <div className="lg:col-span-1 space-y-4">
                                <div className="p-5 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/30 rounded-2xl">
                                    <p className="text-[10px] font-black text-blue-400 dark:text-blue-300 uppercase tracking-widest mb-1">Total Collected (Academics + Transport)</p>
                                    <h4 className="text-2xl font-black text-[#42A5F5]">₹{(chartData.totalCombined || 0).toLocaleString()}</h4>
                                </div>
                                <div className="p-5 bg-rose-50 dark:bg-rose-900/20 border border-rose-100 dark:border-rose-800/30 rounded-2xl">
                                    <p className="text-[10px] font-black text-rose-400 dark:text-rose-300 uppercase tracking-widest mb-1">Overall Pending Dues</p>
                                    <h4 className="text-2xl font-black text-rose-500">₹{chartData.totalPending.toLocaleString()}</h4>
                                </div>
                                <div className="p-5 bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800/30 rounded-2xl flex items-center justify-between">
                                    <div>
                                        <p className="text-[10px] font-black text-amber-500 dark:text-amber-400 uppercase tracking-widest mb-1">Defaulter Students</p>
                                        <h4 className="text-2xl font-black text-amber-600">{chartData.defaulterCount}</h4>
                                    </div>
                                    <Users size={32} className="text-amber-200 dark:text-amber-700/50" />
                                </div>
                            </div>

                            {/* The Actual Bar Chart */}
                            <div className="lg:col-span-3 h-72">
                                {chartData[chartFilter].length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={chartData[chartFilter]} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? '#334155' : '#E2E8F0'} />
                                            <XAxis
                                                dataKey="name"
                                                axisLine={false}
                                                tickLine={false}
                                                tick={{ fill: isDarkMode ? '#94A3B8' : '#64748B', fontSize: 11, fontWeight: 'bold' }}
                                                dy={10}
                                            />
                                            <YAxis
                                                axisLine={false}
                                                tickLine={false}
                                                tick={{ fill: isDarkMode ? '#94A3B8' : '#64748B', fontSize: 11, fontWeight: 'bold' }}
                                                tickFormatter={(val) => `₹${val >= 1000 ? (val / 1000) + 'k' : val}`}
                                            />
                                            <Tooltip
                                                cursor={{ fill: isDarkMode ? '#334155' : '#F1F5F9' }}
                                                contentStyle={{ borderRadius: '1rem', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', backgroundColor: isDarkMode ? '#1E293B' : '#FFF', color: isDarkMode ? '#FFF' : '#000', fontWeight: 'bold' }}
                                            />
                                            <Bar dataKey="amount" fill="#42A5F5" radius={[6, 6, 0, 0]} maxBarSize={40} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="w-full h-full flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl">
                                        <Activity size={32} className="text-slate-300 dark:text-slate-600 mb-2" />
                                        <p className="text-sm font-bold text-slate-400">No Revenue Data for Selected Timeline</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                </div>
            </main>

            {/* --- LOGOUT CONFIRMATION MODAL --- */}
            <AnimatePresence>
                {showLogoutModal && (
                    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                        {/* Backdrop (Blur & Strictly Unclickable) */}
                        <motion.div 
                            initial={{ opacity: 0 }} 
                            animate={{ opacity: 1 }} 
                            exit={{ opacity: 0 }} 
                            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
                        />

                        {/* Modal Box */}
                        <motion.div 
                            initial={{ scale: 0.9, y: 20, opacity: 0 }} 
                            animate={{ scale: 1, y: 0, opacity: 1 }} 
                            exit={{ scale: 0.9, y: 20, opacity: 0 }} 
                            className="bg-white w-full max-w-sm rounded-[2.5rem] p-8 shadow-2xl relative z-10 text-center border border-slate-100"
                        >
                            <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
                                <LogOut className="text-red-500" size={32} />
                            </div>
                            <h2 className="text-2xl font-black text-slate-800 mb-2 uppercase tracking-tight">Sign Out?</h2>
                            <p className="text-slate-500 font-bold mb-8 text-sm">
                                Are you sure you want to end your current session?
                            </p>

                            <div className="flex gap-4">
                                <button 
                                    onClick={handleLogout} 
                                    className="flex-1 bg-red-500 hover:bg-red-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-red-500/30 active:scale-95 transition-all"
                                >
                                    Confirm
                                </button>
                                <button 
                                    onClick={() => setShowLogoutModal(false)} 
                                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 py-4 rounded-2xl font-black uppercase tracking-widest active:scale-95 transition-all"
                                >
                                    Cancel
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

export default AdminHome;