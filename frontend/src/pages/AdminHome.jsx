import React, { useState, useEffect, useRef } from 'react';
import {
    Users, Bot, Activity, PlusCircle, BarChart3, Megaphone, Headphones, ChevronDown,
    ClipboardList, Database, UserCheck, Calendar, ClipboardCheck,
    MessageSquare, Zap, Bus, Search, Bell, Moon, Sun, Plus, School,
    LayoutDashboard, CheckCircle, User, Settings, LogOut, Image as ImageIcon,
    BookOpen, ArrowUpRight, X, Sparkles, Edit3, Wallet, Clock, ChevronLeft, ChevronRight, Phone, Mail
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

    // 🔥 UPCOMING ACADEMIC CALENDAR STATES 🔥
    const [upcomingEvents, setUpcomingEvents] = useState([]);
    const [eventFilter, setEventFilter] = useState('ALL');

    // 🔥 DEFAULTER SPOTLIGHT MODAL STATES 🔥
    const [showDefaulterSpotlight, setShowDefaulterSpotlight] = useState(false);
    const [defaultersList, setDefaultersList] = useState([]);
    const [currentDefaulterIdx, setCurrentDefaulterIdx] = useState(0);
    const [loadingDefaulters, setLoadingDefaulters] = useState(false);

    // 🔥 UPCOMING EVENT SPOTLIGHT MODAL STATE 🔥
    const [selectedEvent, setSelectedEvent] = useState(null);
    // 🔥 STAFF SPOTLIGHT MODAL STATES 🔥
    const [showStaffSpotlight, setShowStaffSpotlight] = useState(false);
    const [staffList, setStaffList] = useState([]);
    const [currentStaffIdx, setCurrentStaffIdx] = useState(0);
    const [staffRoleFilter, setStaffRoleFilter] = useState('ALL');
    const [loadingStaff, setLoadingStaff] = useState(false);

    const openStaffSpotlight = async () => {
        setShowStaffSpotlight(true);
        setCurrentStaffIdx(0);
        setStaffRoleFilter('ALL');
        setLoadingStaff(true);
        try {
            const { data } = await API.get('/users/admin/all-staff');
            setStaffList(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error("Failed to fetch staff list:", err);
            setStaffList([]);
        } finally {
            setLoadingStaff(false);
        }
    };

    // 🔥 LIVE ATTENDANCE PULSE STATE 🔥
    const [attendancePulse, setAttendancePulse] = useState({
        attendancePercentage: 0,
        presentCount: 0,
        absentCount: 0,
        onLeaveCount: 0,
        markedClassesCount: 0,
        totalClasses: 0,
        unmarkedClasses: [],
        pendingLeavesCount: 0,
        lowAttendanceCount: 0
    });

    const openDefaulterSpotlight = async () => {
        setShowDefaulterSpotlight(true);
        setCurrentDefaulterIdx(0);
        setLoadingDefaulters(true);
        try {
            const { data } = await API.get('/fees/admin/executive-overview');
            setDefaultersList(data.defaulters || []);
        } catch (err) {
            console.error("Failed to fetch defaulters list:", err);
            setDefaultersList([]);
        } finally {
            setLoadingDefaulters(false);
        }
    };

    // 🔥 CUSTOM FLEXIBLE SIDEBAR SCROLL INDICATOR STATES 🔥
    const sidebarScrollRef = useRef(null);
    const scrollTimeoutRef = useRef(null);
    const [scrollThumb, setScrollThumb] = useState({ visible: false, top: 0, height: 48 });
    const [isSidebarScrolling, setIsSidebarScrolling] = useState(false);

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const adminName = currentUser.name || 'Admin';
    const defaultLogoPlaceholder = "https://cdn-icons-png.flaticon.com/512/8074/8074804.png";

    // Dynamic Greeting & Today Date
    const hour = new Date().getHours();
    const greetingText = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
    const todayFormatted = new Date().toLocaleDateString('en-IN', {
        weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
    });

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

                // 🔥 FETCH UPCOMING ACADEMIC CALENDAR EVENTS 🔥
                try {
                    const currentSess = sessionData.activeSession || '2026-2027';
                    const { data: calEvents } = await API.get(`/academic-calendar/all-events?session=${currentSess}`);

                    const today = new Date();
                    today.setHours(0, 0, 0, 0);

                    const upcoming = (calEvents || [])
                        .map(ev => {
                            let dt = null;
                            if (ev.date && ev.date.includes('-')) {
                                const [d, m, y] = ev.date.split('-').map(Number);
                                dt = new Date(y, m - 1, d);
                            } else if (ev.rawDate) {
                                dt = new Date(ev.rawDate);
                            }
                            if (!dt || isNaN(dt.getTime())) return null;
                            dt.setHours(0, 0, 0, 0);
                            const daysLeft = Math.round((dt - today) / (1000 * 60 * 60 * 24));
                            return { ...ev, parsedDate: dt, daysLeft };
                        })
                        .filter(ev => ev && ev.daysLeft >= 0)
                        .sort((a, b) => a.parsedDate - b.parsedDate);

                    setUpcomingEvents(upcoming);
                } catch (calErr) {
                    console.error("Calendar preview fetch failed", calErr);
                }

                // 🔥 FETCH TODAY'S LIVE ATTENDANCE PULSE 🔥
                try {
                    const todayLocal = new Date().toLocaleDateString('en-CA');
                    const { data: attRes } = await API.get(`/attendance/admin/live-monitor?date=${todayLocal}`);
                    if (attRes?.summary) {
                        setAttendancePulse(attRes.summary);
                    }
                } catch (attErr) {
                    console.error("Live attendance pulse fetch failed", attErr);
                }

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
                const { data } = await API.get(`/users/search?query=${globalSearch}`);
                const students = data.filter(u => u.role === 'student');
                const faculty = data.filter(u => u.role === 'teacher' || u.role === 'staff');
                const finance = data.filter(u => u.role === 'finance');

                setSearchResults({ students, faculty, finance });
            } catch (err) {
                console.error("Search failed");
            } finally {
                setIsSearching(false);
            }
        }, 500);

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

    // --- CATEGORIZED SIDEBAR MODULE LOGIC ---
    const hasStandardFeatures = currentUser?.schoolData?.hasStandardFeatures !== false;
    const hasTransportAccess = currentUser?.schoolData?.hasTransportFeature || false;
    const hasLibraryAccess = currentUser?.schoolData?.hasLibraryFeature || false;

    const sidebarCategories = [
        {
            category: 'Overview',
            items: [
                { id: 'dashboard', title: 'Dashboard', route: '/admin/dashboard', icon: <LayoutDashboard size={18} /> },
            ]
        },
        {
            category: 'People & Directory',
            items: [
                { id: 'add-student', title: 'Classes & Students', route: '/admin/add-student', icon: <PlusCircle size={18} /> },
                ...(hasStandardFeatures ? [
                    { id: 'add-staff', title: 'Manage Staff', route: '/admin/add-teacher', icon: <Users size={18} /> },
                    { id: 'manage-users', title: 'User Management', route: '/admin/manage-users', icon: <UserCheck size={18} /> },
                ] : [])
            ]
        },
        ...(hasStandardFeatures ? [
            {
                category: 'Academics & Exams',
                items: [
                    { id: 'attendance-report', title: 'Performance Reports', route: '/admin/attendance-report', icon: <BarChart3 size={18} /> },
                    { id: 'timetable', title: 'Timetable Matrix', route: '/admin/timetable', icon: <Database size={18} /> },
                    { id: 'edit-timetable', title: 'Edit Timetable', route: '/admin/edit-timetable', icon: <Edit3 size={18} /> },
                    { id: 'faculty-tracking', title: 'Faculty Schedule', route: '/admin/faculty-tracking', icon: <ClipboardList size={18} /> },
                    { id: 'datesheet-engine', title: 'Datesheet Engine', route: '/admin/datesheet', icon: <Calendar size={18} /> },
                    { id: 'admit-card', title: 'Admit Cards', route: '/admin/admit-card', icon: <ClipboardCheck size={18} /> },
                    { id: 'academic-calendar', title: 'Academic Calendar', route: '/admin/academic-calendar', icon: <Calendar size={18} /> },
                ]
            },
            {
                category: 'Communication',
                items: [
                    { id: 'notice', title: 'Publish Notice', route: '/admin/global-notice', icon: <Megaphone size={18} /> },
                    { id: 'notice-feed', title: 'Notice Archive', route: '/notice-feed', icon: <Bell size={18} /> },
                    { id: 'feedback-engine', title: 'Feedback Engine', route: '/admin/feedback', icon: <MessageSquare size={18} /> },
                ]
            }
        ] : []),
        {
            category: 'Campus & System',
            items: [
                ...(hasTransportAccess ? [{ id: 'transport-setup', title: 'Transport Fleet', route: '/admin/transport-setup', icon: <Bus size={18} /> }] : []),
                ...(hasLibraryAccess ? [{ id: 'library-setup', title: 'Digital Library', route: '/admin/library-setup', icon: <BookOpen size={18} /> }] : []),
                ...(hasStandardFeatures ? [{ id: 'session-upgrade', title: 'Session Upgrade', route: '/admin/session-upgrade', icon: <Zap size={18} /> }] : []),
            ]
        }
    ];

    // Filter categories by menu search query (hide empty categories)
    const filteredCategories = sidebarCategories
        .map(cat => ({
            ...cat,
            items: cat.items.filter(m => m.title.toLowerCase().includes(searchMenuQuery.toLowerCase()))
        }))
        .filter(cat => cat.items.length > 0);

    // 🔥 SMOOTH FLEXIBLE SCROLL INDICATOR ENGINE 🔥
    const updateSidebarScrollThumb = () => {
        const el = sidebarScrollRef.current;
        if (!el) return;

        const { scrollTop, scrollHeight, clientHeight } = el;
        if (scrollHeight <= clientHeight + 2) {
            setScrollThumb({ visible: false, top: 0, height: 0 });
            return;
        }

        const padding = 12;
        const trackHeight = Math.max(0, clientHeight - padding * 2);
        const thumbHeight = Math.max(40, (clientHeight / scrollHeight) * trackHeight);
        const maxScroll = scrollHeight - clientHeight;
        const maxTop = Math.max(0, trackHeight - thumbHeight);
        const thumbTop = maxScroll > 0 ? (scrollTop / maxScroll) * maxTop : 0;

        setScrollThumb({ visible: true, top: padding + thumbTop, height: thumbHeight });
    };

    const handleSidebarScroll = () => {
        updateSidebarScrollThumb();
        setIsSidebarScrolling(true);
        if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
        scrollTimeoutRef.current = setTimeout(() => {
            setIsSidebarScrolling(false);
        }, 700);
    };

    useEffect(() => {
        updateSidebarScrollThumb();
        window.addEventListener('resize', updateSidebarScrollThumb);
        return () => {
            window.removeEventListener('resize', updateSidebarScrollThumb);
            if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
        };
    }, [searchMenuQuery, hasStandardFeatures, hasTransportAccess, hasLibraryAccess]);

    return (
        <div className="flex h-screen bg-[#F4F7FB] dark:bg-[#0B1120] font-sans transition-colors duration-300 overflow-hidden">

            {/* 🔥 SCOPED SCROLLBAR CLEANUP (Removes ugly dark native scrollbar completely) 🔥 */}
            <style>{`
                .sidebar-hide-native-scroll {
                    -ms-overflow-style: none;
                    scrollbar-width: none;
                }
                .sidebar-hide-native-scroll::-webkit-scrollbar {
                    display: none;
                    width: 0;
                    height: 0;
                }
                .dashboard-smooth-scroll {
                    scrollbar-width: thin;
                    scrollbar-color: rgba(148, 163, 184, 0.35) transparent;
                }
                .dashboard-smooth-scroll::-webkit-scrollbar {
                    width: 6px;
                }
                .dashboard-smooth-scroll::-webkit-scrollbar-track {
                    background: transparent;
                }
                .dashboard-smooth-scroll::-webkit-scrollbar-thumb {
                    background: rgba(148, 163, 184, 0.35);
                    border-radius: 9999px;
                }
                .dashboard-smooth-scroll::-webkit-scrollbar-thumb:hover {
                    background: rgba(66, 165, 245, 0.65);
                }
            `}</style>

            {/* ==================== LEFT SIDEBAR (ENHANCED & CATEGORIZED) ==================== */}
            <aside className="w-72 bg-white dark:bg-[#131C31] border-r border-slate-200/80 dark:border-slate-800/80 flex-col hidden lg:flex shrink-0 transition-colors duration-300 shadow-[4px_0_24px_rgba(15,23,42,0.03)] relative z-20">

                {/* Brand Header */}
                <div className="h-20 flex items-center justify-between px-6 border-b border-slate-100 dark:border-slate-800/80 shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#42A5F5] to-blue-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/25">
                            <School size={22} />
                        </div>
                        <div>
                            <span className="text-xl font-black italic text-slate-800 dark:text-white tracking-tight block leading-none">
                                EduFlowAI
                            </span>
                            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#42A5F5] mt-1 block">
                                Admin Console
                            </span>
                        </div>
                    </div>
                </div>

                {/* Sidebar Search */}
                <div className="px-4 pt-5 pb-3 shrink-0">
                    <div className="relative group">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#42A5F5] transition-colors" size={15} />
                        <input
                            type="text"
                            placeholder="Filter modules..."
                            value={searchMenuQuery}
                            onChange={(e) => setSearchMenuQuery(e.target.value)}
                            className="w-full pl-10 pr-9 py-2.5 bg-slate-100/80 dark:bg-[#0B1120] rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 placeholder:text-slate-400 outline-none border border-slate-200/60 dark:border-slate-800 focus:border-[#42A5F5] focus:bg-white dark:focus:bg-[#0F172A] transition-all"
                        />
                        {searchMenuQuery && (
                            <button
                                onClick={() => setSearchMenuQuery('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Categorized Menu + Custom Floating Smooth Scroll Indicator */}
                <div className="relative flex-1 min-h-0">
                    <div
                        ref={sidebarScrollRef}
                        onScroll={handleSidebarScroll}
                        className="h-full overflow-y-auto sidebar-hide-native-scroll px-4 pt-2 pb-8 space-y-6"
                    >
                        {filteredCategories.length === 0 ? (
                            <div className="py-12 text-center">
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">No module found</p>
                            </div>
                        ) : (
                            filteredCategories.map((group) => (
                                <div key={group.category} className="space-y-1.5">
                                    {/* Category Header */}
                                    <div className="flex items-center gap-2 px-3 mb-2">
                                        <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-[0.18em] whitespace-nowrap">
                                            {group.category}
                                        </span>
                                        <div className="h-px flex-1 bg-slate-100 dark:bg-slate-800/80" />
                                    </div>

                                    {/* Category Items */}
                                    {group.items.map((module) => {
                                        const isActive = location.pathname === module.route || (module.id === 'dashboard' && location.pathname === '/admin');
                                        return (
                                            <button
                                                key={module.id}
                                                onClick={() => navigate(module.route)}
                                                className={`group relative w-full flex items-center gap-3.5 px-3.5 py-3 rounded-2xl text-[13px] font-bold transition-all duration-200 active:scale-[0.98] ${isActive
                                                    ? 'bg-gradient-to-r from-[#42A5F5]/15 via-blue-500/10 to-transparent text-[#42A5F5] shadow-[inset_0_0_0_1px_rgba(66,165,245,0.2)]'
                                                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100'
                                                    }`}
                                            >
                                                {/* Active Glowing Left Pill */}
                                                {isActive && (
                                                    <motion.span
                                                        layoutId="activeSidebarPill"
                                                        className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#42A5F5] shadow-[0_0_10px_rgba(66,165,245,0.8)]"
                                                    />
                                                )}

                                                <span className={`p-1.5 rounded-xl transition-colors ${isActive
                                                    ? 'bg-[#42A5F5] text-white shadow-sm shadow-blue-500/30'
                                                    : 'bg-slate-100/90 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 group-hover:text-[#42A5F5] group-hover:bg-blue-50 dark:group-hover:bg-[#42A5F5]/15'
                                                    }`}>
                                                    {module.icon}
                                                </span>
                                                <span className="truncate flex-1 text-left tracking-tight">{module.title}</span>
                                                {isActive && <span className="w-1.5 h-1.5 rounded-full bg-[#42A5F5]" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            ))
                        )}
                    </div>

                    {/* 🔥 CUSTOM SMOOTH FLEXIBLE SCROLL LINE (Moves fluidly with scroll) 🔥 */}
                    {scrollThumb.visible && (
                        <div className="pointer-events-none absolute top-0 right-1.5 bottom-0 w-1.5 flex justify-center">
                            {/* Subtle Faint Track */}
                            <div className="w-[2px] h-[calc(100%-24px)] my-3 rounded-full bg-slate-200/50 dark:bg-slate-800/60" />
                            {/* Dynamic Flexible Glowing Pill */}
                            <motion.div
                                animate={{
                                    y: scrollThumb.top,
                                    height: scrollThumb.height,
                                    width: isSidebarScrolling ? 4.5 : 3,
                                    opacity: isSidebarScrolling ? 1 : 0.55
                                }}
                                transition={{
                                    y: { type: 'spring', stiffness: 420, damping: 36, mass: 0.4 },
                                    height: { duration: 0.2 },
                                    width: { duration: 0.2 },
                                    opacity: { duration: 0.25 }
                                }}
                                className={`absolute top-0 rounded-full ${isSidebarScrolling
                                    ? 'bg-gradient-to-b from-[#42A5F5] to-blue-600 shadow-[0_0_10px_rgba(66,165,245,0.65)]'
                                    : 'bg-slate-300 dark:bg-slate-600'
                                    }`}
                            />
                        </div>
                    )}
                </div>

                {/* Bottom Session Footer Strip */}
                <div className="p-4 border-t border-slate-100 dark:border-slate-800/80 shrink-0">
                    <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/60 dark:border-slate-800">
                        <div className="flex items-center gap-2 min-w-0">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                            <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider truncate">
                                {activeSession}
                            </span>
                        </div>
                        <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            Live
                        </span>
                    </div>
                </div>
            </aside>

            {/* ==================== MAIN CONTENT AREA ==================== */}
            <main className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">

                {/* --- TOP NAVBAR (GLASSMORPHIC) --- */}
                <header className="h-20 bg-white/85 dark:bg-[#131C31]/85 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between px-6 lg:px-8 shrink-0 transition-colors duration-300 relative z-30">

                    {/* 🔥 LIVE GLOBAL SEARCH BAR (Input + Dropdown Dono) 🔥 */}
                    <div className="relative w-64 md:w-[420px] hidden sm:block group" ref={searchRef}>
                        <Search className={`absolute left-4 top-1/2 -translate-y-1/2 transition-colors z-10 ${globalSearch ? 'text-[#42A5F5]' : 'text-slate-400 group-focus-within:text-[#42A5F5]'}`} size={16} />

                        <input
                            type="text"
                            placeholder="Search students, teachers, IDs..."
                            value={globalSearch}
                            onChange={(e) => setGlobalSearch(e.target.value)}
                            className="w-full pl-11 pr-10 py-2.5 bg-slate-100/90 dark:bg-[#0B1120] rounded-2xl text-sm font-bold text-slate-700 dark:text-slate-200 placeholder:text-slate-400 outline-none border border-slate-200/60 dark:border-slate-800 focus:border-[#42A5F5] focus:bg-white dark:focus:bg-[#0F172A] focus:ring-4 focus:ring-blue-500/10 transition-all relative z-0"
                        />
                        {isSearching && (
                            <div className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-slate-300 border-t-[#42A5F5] rounded-full animate-spin"></div>
                        )}
                        {!isSearching && globalSearch && (
                            <button
                                onClick={() => setGlobalSearch('')}
                                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                            >
                                <X size={15} />
                            </button>
                        )}

                        {/* SEARCH DROPDOWN */}
                        <AnimatePresence>
                            {globalSearch.length >= 2 && (
                                <motion.div
                                    initial={{ opacity: 0, y: 10, scale: 0.98 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: 6 }}
                                    className="absolute left-0 top-13 w-full md:w-[115%] bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 shadow-2xl rounded-2xl overflow-hidden z-50 max-h-[400px] overflow-y-auto dashboard-smooth-scroll"
                                >
                                    {isSearching && (
                                        <div className="p-6 text-center text-[#42A5F5] font-black uppercase tracking-widest text-xs italic">
                                            Scanning Database...
                                        </div>
                                    )}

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

                                    {!isSearching && searchResults.students.length > 0 && (
                                        <div className="mb-2">
                                            <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/80 text-[10px] font-black text-slate-400 uppercase tracking-widest sticky top-0 backdrop-blur-md">Students</div>
                                            {searchResults.students.map(s => (
                                                <div key={s._id} onClick={() => { setGlobalSearch(''); navigate(`/admin/user-profile/${s._id}`); }} className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-blue-50 dark:hover:bg-[#42A5F5]/10 transition-colors">
                                                    <p className="text-[13px] font-bold text-slate-800 dark:text-slate-200">{s.name} • Class: {s.grade} • Adm: {s.admissionNo}</p>
                                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Enroll: {s.enrollmentNo}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {!isSearching && searchResults.faculty.length > 0 && (
                                        <div className="mb-2">
                                            <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/80 text-[10px] font-black text-slate-400 uppercase tracking-widest sticky top-0 backdrop-blur-md">Faculty / Staff</div>
                                            {searchResults.faculty.map(f => (
                                                <div key={f._id} onClick={() => { setGlobalSearch(''); navigate(`/admin/user-profile/${f._id}`); }} className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors">
                                                    <p className="text-[13px] font-bold text-slate-800 dark:text-slate-200">{f.name} • EMP ID: {f.employeeId || f.enrollmentNo || 'N/A'}</p>
                                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Dept: {f.role} {f.assignedClass ? `• Class Tr: ${f.assignedClass}` : ''}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {!isSearching && searchResults.finance.length > 0 && (
                                        <div>
                                            <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/80 text-[10px] font-black text-slate-400 uppercase tracking-widest sticky top-0 backdrop-blur-md">Finance Admin</div>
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
                        <div className="hidden md:flex items-center gap-2 px-4 py-2 bg-blue-50/80 dark:bg-[#42A5F5]/10 border border-blue-100 dark:border-[#42A5F5]/20 rounded-xl backdrop-blur-md">
                            <Calendar size={14} className="text-[#42A5F5]" />
                            <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 tracking-wider uppercase">Session: {activeSession}</span>
                        </div>

                        {/* ADD NEW DROPDOWN */}
                        <div className="relative" ref={addMenuRef}>
                            <motion.button
                                whileTap={{ scale: 0.92 }}
                                onClick={() => setShowAddMenu(!showAddMenu)}
                                className="w-10 h-10 flex items-center justify-center bg-gradient-to-br from-[#42A5F5] to-blue-600 text-white rounded-xl shadow-md shadow-blue-500/25 hover:brightness-105 transition-all"
                            >
                                <Plus size={20} />
                            </motion.button>

                            <AnimatePresence>
                                {showAddMenu && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                        className="absolute right-0 top-14 w-64 bg-white dark:bg-[#1E293B] border border-slate-200/80 dark:border-slate-700 rounded-2xl shadow-2xl p-4 z-50"
                                    >
                                        <p className="text-[10px] font-black text-slate-400 mb-3 tracking-widest uppercase">Add New Record</p>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div onClick={() => { navigate('/admin/add-student'); setShowAddMenu(false); }} className="flex flex-col items-center p-3.5 rounded-xl hover:bg-blue-50/70 dark:hover:bg-slate-800 cursor-pointer border border-slate-100 dark:border-slate-700 hover:border-blue-200 transition-all">
                                                <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-[#42A5F5] flex items-center justify-center mb-2"><Users size={18} /></div>
                                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Students</span>
                                            </div>
                                            <div onClick={() => { navigate('/admin/add-teacher'); setShowAddMenu(false); }} className="flex flex-col items-center p-3.5 rounded-xl hover:bg-emerald-50/70 dark:hover:bg-slate-800 cursor-pointer border border-slate-100 dark:border-slate-700 hover:border-emerald-200 transition-all">
                                                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2"><Bot size={18} /></div>
                                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Teachers</span>
                                            </div>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {/* HEADPHONES SUPPORT BUTTON */}
                        <motion.button
                            whileTap={{ scale: 0.92 }}
                            onClick={onSupportClick}
                            title="Support Desk"
                            className="w-10 h-10 flex items-center justify-center bg-slate-100/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10 hover:text-[#42A5F5] rounded-xl transition-all"
                        >
                            <Headphones size={18} />
                        </motion.button>

                        {/* BELL NOTICE BUTTON */}
                        <motion.button
                            whileTap={{ scale: 0.92 }}
                            onClick={() => navigate('/notice-feed')}
                            title="Notice Feed"
                            className="w-10 h-10 flex items-center justify-center bg-slate-100/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/10 hover:text-[#42A5F5] rounded-xl transition-all relative"
                        >
                            <Bell size={18} />
                            <span className="absolute top-2 right-2 w-2 h-2 bg-rose-500 rounded-full animate-pulse ring-2 ring-white dark:ring-slate-900"></span>
                        </motion.button>

                        {/* PROFILE MENU DROPDOWN */}
                        <div className="relative" ref={profileMenuRef}>
                            <motion.div
                                whileTap={{ scale: 0.95 }}
                                onClick={() => setShowProfileMenu(!showProfileMenu)}
                                className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 p-1 flex items-center justify-center overflow-hidden border-2 border-slate-200 dark:border-slate-700 cursor-pointer hover:border-[#42A5F5] dark:hover:border-[#42A5F5] transition-colors shadow-sm"
                            >
                                <img src={schoolLogoImg || defaultLogoPlaceholder} alt="School Logo" className="w-full h-full object-contain" />
                            </motion.div>

                            <AnimatePresence>
                                {showProfileMenu && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                        className="absolute right-0 top-14 w-56 bg-white dark:bg-[#1E293B] border border-slate-200/80 dark:border-slate-700 rounded-2xl shadow-2xl py-2 z-50"
                                    >
                                        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700 mb-2">
                                            <p className="text-sm font-black text-slate-800 dark:text-white truncate capitalize">{adminName}</p>
                                            <p className="text-[10px] font-bold text-[#42A5F5] uppercase tracking-widest mt-0.5">{currentUser?.role || 'Administrator'}</p>
                                        </div>

                                        <div className="px-2 space-y-1">
                                            <button onClick={() => { navigate('/my-account'); setShowProfileMenu(false); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-left">
                                                <User size={16} className="text-slate-400" /> My Account
                                            </button>

                                            <button onClick={() => { navigate('/settings'); setShowProfileMenu(false); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-left">
                                                <Settings size={16} className="text-slate-400" /> Settings
                                            </button>

                                            <div className="h-px bg-slate-100 dark:bg-slate-700 my-2 mx-2"></div>

                                            <button onClick={() => { setShowLogoutModal(true); setShowProfileMenu(false); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-black text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors text-left tracking-wide">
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
                <div className="flex-1 overflow-y-auto dashboard-smooth-scroll p-6 lg:p-8 space-y-7">

                    {/* PAGE TITLE & QUICK ACTION BUTTONS */}
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div>
                            <div className="flex items-center gap-2.5">
                                <h1 className="text-2xl md:text-3xl font-black tracking-tight text-slate-800 dark:text-white">
                                    Admin Dashboard
                                </h1>
                                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-[#42A5F5]/15 text-[#42A5F5] text-[10px] font-black uppercase tracking-wider">
                                    <Sparkles size={11} /> Control Center
                                </span>
                            </div>
                            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">
                                Dashboard / Executive Overview • {todayFormatted}
                            </p>
                        </div>

                        <div className="flex flex-wrap gap-2.5">
                            <button
                                onClick={() => navigate('/admin/add-student')}
                                className="bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white px-5 py-2.5 rounded-xl font-black tracking-wider uppercase text-[11px] shadow-lg shadow-blue-500/25 active:scale-95 transition-all flex items-center gap-2"
                            >
                                <PlusCircle size={16} /> Add New Student
                            </button>

                            <button
                                onClick={() => navigate('/admin/school-logo')}
                                className="bg-white dark:bg-[#131C31] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 px-5 py-2.5 rounded-xl font-black tracking-wider uppercase text-[11px] transition-all active:scale-95 border border-slate-200/80 dark:border-slate-700 flex items-center gap-2 shadow-sm"
                            >
                                <ImageIcon size={16} className={hasLogo ? "text-emerald-500" : "text-rose-500"} />
                                {hasLogo ? 'Update Logo' : 'Upload Logo'}
                            </button>

                            <button
                                onClick={() => navigate('/admin/fees')}
                                className="bg-white dark:bg-[#131C31] hover:bg-blue-50 dark:hover:bg-slate-800 text-slate-700 dark:text-white hover:text-[#42A5F5] px-5 py-2.5 rounded-xl font-black tracking-wider uppercase text-[11px] transition-all active:scale-95 border border-slate-200/80 dark:border-slate-700 flex items-center gap-2 shadow-sm"
                            >
                                <Wallet size={15} className="text-[#42A5F5]" /> Fees Details
                            </button>
                        </div>
                    </div>

                    {/* 🔥 EXECUTIVE WELCOME BANNER 🔥 */}
                    <div className="bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#0F2544] rounded-[2.25rem] p-8 md:p-10 text-white relative overflow-hidden shadow-2xl shadow-slate-900/15 border border-slate-700/60">
                        {/* Ambient Mesh Orbs */}
                        <div className="absolute -top-16 right-8 w-72 h-72 bg-[#42A5F5]/25 rounded-full blur-3xl pointer-events-none"></div>
                        <div className="absolute -bottom-20 left-1/3 w-64 h-64 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none"></div>
                        <div className="absolute -bottom-10 right-32 w-40 h-40 border-[16px] border-[#42A5F5]/15 rounded-3xl rotate-12 pointer-events-none"></div>
                        <div className="absolute top-8 right-16 w-8 h-8 border-[3px] border-amber-400/50 rounded-full pointer-events-none"></div>

                        <div className="relative z-10">
                            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 backdrop-blur-md text-[11px] font-black uppercase tracking-widest text-blue-200 mb-4">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                {greetingText} • {todayFormatted}
                            </div>

                            <h2 className="text-3xl md:text-4xl font-black tracking-tight mb-2 italic capitalize">
                                Welcome Back, {adminName} 👋
                            </h2>
                            <p className="text-blue-200/90 font-semibold tracking-wide text-sm md:text-base max-w-xl">
                                Have a productive day managing your campus operations, staff, and live financial metrics.
                            </p>

                            <div className="mt-8 pt-5 border-t border-white/10 flex flex-wrap justify-between items-center gap-4 text-[11px] font-black uppercase tracking-widest text-slate-300">
                                <p className="flex items-center gap-2">
                                    <Zap size={14} className="text-[#42A5F5]" /> Secured Admin Session • {activeSession}
                                </p>
                                <p className="flex items-center gap-2 text-emerald-300">
                                    <CheckCircle size={14} className="text-emerald-400" /> All Systems Operational
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* MISSING LOGO ALERT */}
                    {!hasLogo && (
                        <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-2xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-sm"
                        >
                            <div className="flex items-center gap-4">
                                <div className="p-3 bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 rounded-xl shrink-0">
                                    <Megaphone size={22} />
                                </div>
                                <div>
                                    <h4 className="font-black text-rose-800 dark:text-rose-300 uppercase tracking-widest text-xs">Upload School Logo</h4>
                                    <p className="text-xs font-bold text-rose-600/90 dark:text-rose-400 mt-1">
                                        Your institution logo is missing from invoices, receipts, and reports.
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => navigate('/admin/school-logo')}
                                className="bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 rounded-xl font-black uppercase tracking-widest text-[11px] shadow-lg shadow-rose-500/25 active:scale-95 transition-all shrink-0"
                            >
                                Upload Now
                            </button>
                        </motion.div>
                    )}

                    {/* 🔥 EXECUTIVE KPI STATS CARDS (3-COLUMN) 🔥 */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {/* Card 1: Total Students */}
                        <motion.div
                            whileHover={{ y: -4 }}
                            className="relative overflow-hidden bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-7 border border-slate-200/70 dark:border-slate-800 shadow-sm hover:shadow-xl hover:border-blue-200 dark:hover:border-blue-500/30 flex items-center gap-5 transition-all"
                        >
                            <div className="absolute -right-5 -bottom-5 text-blue-500/[0.04] dark:text-blue-400/[0.05] pointer-events-none">
                                <Users size={110} />
                            </div>
                            <div className="w-16 h-16 bg-gradient-to-br from-blue-50 to-blue-100/80 dark:from-blue-500/20 dark:to-blue-600/10 ring-1 ring-blue-200/60 dark:ring-blue-500/20 rounded-2xl flex items-center justify-center text-[#42A5F5] shrink-0">
                                <Users size={30} />
                            </div>
                            <div className="relative z-10">
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Total Students</p>
                                <h3 className="text-4xl font-black text-slate-800 dark:text-white leading-none mt-1.5">
                                    {(liveStats.students || 0).toLocaleString()}
                                </h3>
                                <p className="text-[11px] font-bold text-[#42A5F5] mt-1.5">Active Enrolled</p>
                            </div>
                        </motion.div>

                        {/* Card 2: Total Teachers */}
                        <motion.div
                            whileHover={{ y: -4 }}
                            className="relative overflow-hidden bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-7 border border-slate-200/70 dark:border-slate-800 shadow-sm hover:shadow-xl hover:border-emerald-200 dark:hover:border-emerald-500/30 flex items-center gap-5 transition-all"
                        >
                            <div className="absolute -right-5 -bottom-5 text-emerald-500/[0.04] dark:text-emerald-400/[0.05] pointer-events-none">
                                <Bot size={110} />
                            </div>
                            <div className="w-16 h-16 bg-gradient-to-br from-emerald-50 to-emerald-100/80 dark:from-emerald-500/20 dark:to-emerald-600/10 ring-1 ring-emerald-200/60 dark:ring-emerald-500/20 rounded-2xl flex items-center justify-center text-emerald-500 shrink-0">
                                <Bot size={30} />
                            </div>
                            <div className="relative z-10">
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Total Teachers</p>
                                <h3 className="text-4xl font-black text-slate-800 dark:text-white leading-none mt-1.5">
                                    {(liveStats.teachers || 0).toLocaleString()}
                                </h3>
                                <p className="text-[11px] font-bold text-emerald-500 mt-1.5">Teaching Faculty</p>
                            </div>
                        </motion.div>

                        {/* Card 3: Total Staff (Dark Mode Fixed + Upgraded) */}
                        <motion.div
                            whileHover={{ y: -4 }}
                            onClick={openStaffSpotlight}
                            className="group cursor-pointer relative overflow-hidden bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-7 border border-slate-200/70 dark:border-slate-800 shadow-sm hover:shadow-xl hover:border-amber-300 dark:hover:border-amber-500/40 flex items-center gap-5 transition-all"
                        >
                            <div className="absolute -right-5 -bottom-5 text-amber-500/[0.05] dark:text-amber-400/[0.05] pointer-events-none">
                                <UserCheck size={110} />
                            </div>
                            <div className="w-16 h-16 bg-gradient-to-br from-amber-50 to-amber-100/80 dark:from-amber-500/20 dark:to-amber-600/10 ring-1 ring-amber-200/60 dark:ring-amber-500/20 rounded-2xl flex items-center justify-center text-amber-500 shrink-0">
                                <UserCheck size={30} />
                            </div>
                            <div className="relative z-10 flex-1">
                                <div className="flex items-center justify-between">
                                    <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Total Staff</p>
                                    <ArrowUpRight size={15} className="text-amber-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                                </div>
                                <h3 className="text-4xl font-black text-slate-800 dark:text-white leading-none mt-1.5">
                                    {(liveStats.staff || 0).toLocaleString()}
                                </h3>
                                <p className="text-[11px] font-bold text-amber-500 mt-1.5">Click to View Profiles</p>
                            </div>
                        </motion.div>
                    </div>

                    {/* 🔥 MASTER REVENUE CHART & PENDING DUES 🔥 */}
                    <div className="bg-white dark:bg-[#131C31] rounded-[2.25rem] p-6 md:p-8 shadow-sm border border-slate-200/70 dark:border-slate-800">
                        {/* Header & Controls */}
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                            <div className="flex items-center gap-3.5">
                                <div className="p-3 rounded-2xl bg-blue-50 dark:bg-[#42A5F5]/15 text-[#42A5F5]">
                                    <Activity size={22} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white tracking-tight">
                                        Financial Trajectory
                                    </h3>
                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                                        Current Session: {activeSession}
                                    </p>
                                </div>
                            </div>

                            {/* CUSTOM ANIMATED DROPDOWN FILTER */}
                            <div className="relative group z-10" ref={chartFilterRef}>
                                <div
                                    onClick={() => setIsChartFilterOpen(!isChartFilterOpen)}
                                    className="flex items-center justify-between w-full md:w-56 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold uppercase tracking-widest text-[11px] py-3 pl-5 pr-4 rounded-xl outline-none cursor-pointer hover:border-[#42A5F5] transition-all shadow-sm"
                                >
                                    <span>{chartFilter === 'monthly' ? 'Monthly Collection' : "Today's Collection"}</span>
                                    <motion.div animate={{ rotate: isChartFilterOpen ? 180 : 0 }} transition={{ duration: 0.2 }}>
                                        <ChevronDown size={16} className="text-[#42A5F5]" />
                                    </motion.div>
                                </div>

                                <AnimatePresence>
                                    {isChartFilterOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                            transition={{ duration: 0.15 }}
                                            className="absolute right-0 mt-2 w-full bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 shadow-2xl rounded-xl overflow-hidden z-50 p-1.5"
                                        >
                                            <div
                                                onClick={() => { setChartFilter('monthly'); setIsChartFilterOpen(false); }}
                                                className={`px-4 py-3 text-[11px] font-bold uppercase tracking-widest cursor-pointer rounded-lg transition-all active:scale-95 ${chartFilter === 'monthly'
                                                    ? 'bg-blue-50 dark:bg-[#42A5F5]/15 text-[#42A5F5]'
                                                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                                    }`}
                                            >
                                                Monthly Collection
                                            </div>
                                            <div
                                                onClick={() => { setChartFilter('daily'); setIsChartFilterOpen(false); }}
                                                className={`px-4 py-3 text-[11px] font-bold uppercase tracking-widest cursor-pointer rounded-lg transition-all active:scale-95 mt-1 ${chartFilter === 'daily'
                                                    ? 'bg-blue-50 dark:bg-[#42A5F5]/15 text-[#42A5F5]'
                                                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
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
                                <div className="p-5 bg-gradient-to-br from-blue-50/90 to-white dark:from-blue-950/30 dark:to-[#0F172A] border border-blue-100 dark:border-blue-800/40 rounded-2xl">
                                    <p className="text-[10px] font-black text-blue-500 dark:text-blue-300 uppercase tracking-widest mb-1.5">
                                        Total Collected (Acad + Bus)
                                    </p>
                                    <h4 className="text-2xl font-black text-[#42A5F5]">
                                        ₹{(chartData.totalCombined || 0).toLocaleString()}
                                    </h4>
                                </div>

                                <div
                                    onClick={() => navigate('/admin/fees')}
                                    className="group cursor-pointer p-5 bg-gradient-to-br from-rose-50/90 to-white dark:from-rose-950/30 dark:to-[#0F172A] border border-rose-100 dark:border-rose-800/40 hover:border-rose-300 rounded-2xl transition-all"
                                >
                                    <div className="flex items-center justify-between mb-1.5">
                                        <p className="text-[10px] font-black text-rose-500 dark:text-rose-300 uppercase tracking-widest">
                                            Overall Pending Dues
                                        </p>
                                        <ArrowUpRight size={14} className="text-rose-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                                    </div>
                                    <h4 className="text-2xl font-black text-rose-500">
                                        ₹{(chartData.totalPending || 0).toLocaleString()}
                                    </h4>
                                </div>

                                <div
                                    onClick={openDefaulterSpotlight}
                                    className="group cursor-pointer p-5 bg-gradient-to-br from-amber-50/90 to-white dark:from-amber-950/30 dark:to-[#0F172A] border border-amber-100 dark:border-amber-800/40 hover:border-amber-300 rounded-2xl flex items-center justify-between transition-all"
                                >
                                    <div>
                                        <p className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-widest mb-1.5">
                                            Defaulter Students
                                        </p>
                                        <h4 className="text-2xl font-black text-amber-600 dark:text-amber-400">
                                            {chartData.defaulterCount || 0}
                                        </h4>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-amber-100/80 dark:bg-amber-500/15 text-amber-500 group-hover:scale-105 transition-transform">
                                        <Users size={22} />
                                    </div>
                                </div>
                            </div>

                            {/* The Actual Bar Chart (With Vertical Blue Gradient) */}
                            <div className="lg:col-span-3 h-72 bg-slate-50/60 dark:bg-[#0B1120]/60 rounded-3xl p-4 border border-slate-100 dark:border-slate-800/70">
                                {chartData[chartFilter]?.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={chartData[chartFilter]} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                            <defs>
                                                <linearGradient id="revenueBarGradient" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="0%" stopColor="#42A5F5" stopOpacity={1} />
                                                    <stop offset="100%" stopColor="#2563EB" stopOpacity={0.8} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? '#1E293B' : '#E2E8F0'} />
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
                                                cursor={{ fill: isDarkMode ? '#1E293B' : '#EFF6FF' }}
                                                formatter={(value) => [`₹${Number(value || 0).toLocaleString('en-IN')}`, 'Collected']}
                                                contentStyle={{
                                                    borderRadius: '1rem',
                                                    border: isDarkMode ? '1px solid #334155' : '1px solid #E2E8F0',
                                                    boxShadow: '0 10px 25px rgba(0,0,0,0.12)',
                                                    backgroundColor: isDarkMode ? '#1E293B' : '#FFF',
                                                    color: isDarkMode ? '#FFF' : '#0F172A',
                                                    fontWeight: 'bold'
                                                }}
                                            />
                                            <Bar dataKey="amount" fill="url(#revenueBarGradient)" radius={[8, 8, 2, 2]} maxBarSize={42} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="w-full h-full flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                                        <Activity size={32} className="text-slate-300 dark:text-slate-600 mb-2" />
                                        <p className="text-sm font-bold text-slate-400">No Revenue Data for Selected Timeline</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* 🔥 TODAY'S LIVE ATTENDANCE & LEAVES PULSE (WITH SUNDAY / HOLIDAY MODE) 🔥 */}
                    <div className="bg-white dark:bg-[#131C31] rounded-[2.25rem] p-6 md:p-8 shadow-sm border border-slate-200/70 dark:border-slate-800">
                        {/* Header */}
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                            <div className="flex items-center gap-3.5">
                                <div className={`p-3 rounded-2xl ${attendancePulse.isHolidayPaused
                                    ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-500'
                                    : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                    }`}>
                                    {attendancePulse.isHolidayPaused ? <Sun size={22} /> : <ClipboardCheck size={22} />}
                                </div>
                                <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white tracking-tight">
                                            Today's Attendance Pulse
                                        </h3>
                                        {attendancePulse.isHolidayPaused ? (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100/80 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase tracking-wider">
                                                <Sun size={11} /> {attendancePulse.isSunday ? 'Sunday Off' : 'Holiday'}
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                                        {attendancePulse.isHolidayPaused
                                            ? `${todayFormatted} • ${attendancePulse.holidayTitle || 'Campus Closed'}`
                                            : `${todayFormatted} • ${attendancePulse.markedClassesCount} of ${attendancePulse.totalClasses} Classes Marked`}
                                    </p>
                                </div>
                            </div>

                            <button
                                onClick={() => navigate('/admin/attendance-monitor')}
                                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white text-[11px] font-black uppercase tracking-widest shadow-md shadow-blue-500/20 transition-all active:scale-95"
                            >
                                Full Attendance Monitor <ArrowUpRight size={15} />
                            </button>
                        </div>

                        {/* Layout: Holiday Banner vs Live Working Day Pulse */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                            {attendancePulse.isHolidayPaused ? (
                                /* 🌴 SUNDAY / HOLIDAY CALM BANNER (Spans Left + Middle) */
                                <div className="lg:col-span-9 relative overflow-hidden p-6 md:p-7 rounded-3xl bg-gradient-to-br from-amber-50/90 via-orange-50/60 to-rose-50/60 dark:from-amber-950/25 dark:via-slate-900 dark:to-[#0B1120] border border-amber-200/70 dark:border-amber-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
                                    <div className="absolute -right-6 -bottom-6 text-amber-500/10 pointer-events-none">
                                        <Sun size={140} />
                                    </div>

                                    <div className="flex items-center gap-5 relative z-10">
                                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-lg shadow-amber-500/25 shrink-0">
                                            <Sun size={32} />
                                        </div>
                                        <div>
                                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                                No Attendance Scheduled Today
                                            </span>
                                            <h4 className="text-xl md:text-2xl font-black text-slate-800 dark:text-white tracking-tight">
                                                {attendancePulse.holidayTitle || 'Sunday Weekly Off'}
                                            </h4>
                                            <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1 max-w-lg">
                                                {attendancePulse.holidaySubtitle || 'Campus is closed today. Attendance registers will resume automatically on the next working day.'}
                                            </p>
                                        </div>
                                    </div>

                                    <button
                                        onClick={() => navigate('/admin/attendance-monitor')}
                                        className="relative z-10 px-4 py-3 rounded-2xl bg-white dark:bg-[#131C31] border border-amber-200 dark:border-amber-500/30 hover:border-[#42A5F5] text-slate-700 dark:text-slate-200 text-[11px] font-black uppercase tracking-wider shadow-sm flex items-center gap-1.5 shrink-0 transition-all active:scale-95"
                                    >
                                        Check Past Dates <ArrowUpRight size={14} className="text-[#42A5F5]" />
                                    </button>
                                </div>
                            ) : (
                                <>
                                    {/* Left: Percentage Ring + Present/Absent/Leave */}
                                    <div
                                        onClick={() => navigate('/admin/attendance-monitor?tab=classes')}
                                        className="lg:col-span-5 cursor-pointer group p-5 rounded-3xl bg-slate-50/80 dark:bg-[#0B1120]/70 border border-slate-200/70 dark:border-slate-800 hover:border-[#42A5F5]/60 flex items-center gap-5 transition-all"
                                    >
                                        <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                                            <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                                                <circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" strokeWidth="10" className="text-slate-200 dark:text-slate-800" />
                                                <circle
                                                    cx="50" cy="50" r="40" fill="none" stroke="currentColor" strokeWidth="10"
                                                    strokeLinecap="round"
                                                    strokeDasharray={251.3}
                                                    strokeDashoffset={251.3 - (251.3 * Math.min(100, attendancePulse.attendancePercentage || 0)) / 100}
                                                    className={`transition-all duration-700 ${
                                                        (attendancePulse.attendancePercentage || 0) >= 80 ? 'text-emerald-500'
                                                            : (attendancePulse.attendancePercentage || 0) >= 60 ? 'text-amber-500'
                                                                : 'text-rose-500'
                                                    }`}
                                                />
                                            </svg>
                                            <span className="absolute text-lg font-black text-slate-800 dark:text-white">
                                                {attendancePulse.attendancePercentage || 0}%
                                            </span>
                                        </div>

                                        <div className="flex-1 grid grid-cols-3 gap-2 text-center">
                                            <div className="p-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-emerald-100 dark:border-emerald-500/20">
                                                <p className="text-[9px] font-black uppercase text-emerald-500">Present</p>
                                                <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">{attendancePulse.presentCount || 0}</p>
                                            </div>
                                            <div
                                                onClick={(e) => { e.stopPropagation(); navigate('/admin/attendance-monitor?tab=absentees'); }}
                                                className="p-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-rose-100 dark:border-rose-500/20 hover:border-rose-400 transition-all"
                                            >
                                                <p className="text-[9px] font-black uppercase text-rose-500">Absent</p>
                                                <p className="text-lg font-black text-rose-500">{attendancePulse.absentCount || 0}</p>
                                            </div>
                                            <div
                                                onClick={(e) => { e.stopPropagation(); navigate('/admin/attendance-monitor?tab=absentees'); }}
                                                className="p-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-amber-100 dark:border-amber-500/20 hover:border-amber-400 transition-all"
                                            >
                                                <p className="text-[9px] font-black uppercase text-amber-500">Leave</p>
                                                <p className="text-lg font-black text-amber-500">{attendancePulse.onLeaveCount || 0}</p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Middle: Class Submission Progress + Unmarked Pills */}
                                    <div
                                        onClick={() => navigate('/admin/attendance-monitor?tab=classes')}
                                        className="lg:col-span-4 cursor-pointer p-5 rounded-3xl bg-slate-50/80 dark:bg-[#0B1120]/70 border border-slate-200/70 dark:border-slate-800 hover:border-[#42A5F5]/60 space-y-3 transition-all"
                                    >
                                        <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider">
                                            <span className="text-slate-500 dark:text-slate-400">Register Submission</span>
                                            <span className="text-[#42A5F5]">
                                                {attendancePulse.markedClassesCount || 0} / {attendancePulse.totalClasses || 0}
                                            </span>
                                        </div>

                                        <div className="w-full h-2.5 bg-slate-200/80 dark:bg-slate-800 rounded-full overflow-hidden">
                                            <div
                                                style={{
                                                    width: `${attendancePulse.totalClasses > 0 ? Math.round((attendancePulse.markedClassesCount / attendancePulse.totalClasses) * 100) : 0}%`
                                                }}
                                                className="h-full bg-gradient-to-r from-[#42A5F5] to-emerald-500 rounded-full transition-all duration-700"
                                            />
                                        </div>

                                        {(attendancePulse.unmarkedClasses || []).length > 0 ? (
                                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                                <span className="text-[10px] font-black uppercase tracking-wider text-rose-500 mr-1">Pending:</span>
                                                {attendancePulse.unmarkedClasses.slice(0, 4).map(cls => (
                                                    <span key={cls} className="px-2 py-0.5 rounded-md bg-rose-100/80 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] font-black uppercase">
                                                        {cls}
                                                    </span>
                                                ))}
                                                {attendancePulse.unmarkedClasses.length > 4 && (
                                                    <span className="text-[10px] font-black text-slate-400">
                                                        +{attendancePulse.unmarkedClasses.length - 4} more
                                                    </span>
                                                )}
                                            </div>
                                        ) : (
                                            <p className="text-xs font-black text-emerald-500 uppercase tracking-wider pt-1 flex items-center gap-1.5">
                                                <CheckCircle size={14} /> All Classes Submitted Today
                                            </p>
                                        )}
                                    </div>
                                </>
                            )}

                            {/* Right: Quick Action Redirect Tiles (Always Active — Even on Sunday!) */}
                            <div className="lg:col-span-3 grid grid-cols-2 lg:grid-cols-1 gap-3">
                                <div
                                    onClick={() => navigate('/admin/attendance-monitor?tab=leaves')}
                                    className="cursor-pointer group p-3.5 px-4 rounded-2xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 hover:border-[#42A5F5] flex items-center justify-between transition-all"
                                >
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Pending Leaves</p>
                                        <p className="text-xl font-black text-[#42A5F5] mt-0.5">{attendancePulse.pendingLeavesCount || 0}</p>
                                    </div>
                                    <ArrowUpRight size={16} className="text-[#42A5F5] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                                </div>

                                <div
                                    onClick={() => navigate('/admin/attendance-monitor?tab=chronic')}
                                    className="cursor-pointer group p-3.5 px-4 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 hover:border-amber-400 flex items-center justify-between transition-all"
                                >
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Below 75% Alert</p>
                                        <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{attendancePulse.lowAttendanceCount || 0}</p>
                                    </div>
                                    <ArrowUpRight size={16} className="text-amber-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 🔥 UPCOMING ACADEMIC SCHEDULE (HOLIDAYS, EXAMS, PTMs & EVENTS) 🔥 */}
                    <div className="bg-white dark:bg-[#131C31] rounded-[2.25rem] p-6 md:p-8 shadow-sm border border-slate-200/70 dark:border-slate-800">
                        {/* Header & Filter Pills */}
                        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6">
                            <div className="flex items-center gap-3.5">
                                <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500">
                                    <Calendar size={22} />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white tracking-tight">
                                            Upcoming Schedule
                                        </h3>
                                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500 text-[10px] font-black uppercase tracking-wider">
                                            {upcomingEvents.length} Upcoming
                                        </span>
                                    </div>
                                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                                        Holidays, Exams, PTMs & Campus Events • {activeSession}
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-between lg:justify-end">
                                {/* Category Filter Pills */}
                                <div className="flex flex-wrap gap-1.5 bg-slate-100/80 dark:bg-[#0B1120] p-1.5 rounded-2xl border border-slate-200/60 dark:border-slate-800">
                                    {['ALL', 'Holiday', 'Exam', 'PTM', 'Event'].map((type) => (
                                        <button
                                            key={type}
                                            onClick={() => setEventFilter(type)}
                                            className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${eventFilter === type
                                                ? 'bg-[#42A5F5] text-white shadow-sm'
                                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                                                }`}
                                        >
                                            {type === 'ALL' ? 'All' : type}
                                        </button>
                                    ))}
                                </div>

                                <button
                                    onClick={() => navigate('/admin/academic-calendar')}
                                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-[#42A5F5] text-slate-700 dark:text-slate-200 hover:text-white text-[11px] font-black uppercase tracking-wider transition-all active:scale-95"
                                >
                                    Manage Calendar <ArrowUpRight size={14} />
                                </button>
                            </div>
                        </div>

                        {/* Upcoming Events Grid */}
                        {(() => {
                            const filtered = eventFilter === 'ALL'
                                ? upcomingEvents
                                : upcomingEvents.filter(ev => ev.eventType === eventFilter);

                            const typeStyles = {
                                Holiday: {
                                    dateBox: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-500/20',
                                    badge: 'bg-rose-100/80 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400'
                                },
                                Exam: {
                                    dateBox: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-500/20',
                                    badge: 'bg-amber-100/80 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400'
                                },
                                PTM: {
                                    dateBox: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-500/20',
                                    badge: 'bg-indigo-100/80 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                                },
                                Event: {
                                    dateBox: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-500/20',
                                    badge: 'bg-emerald-100/80 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                }
                            };

                            if (filtered.length === 0) {
                                return (
                                    <div className="py-12 px-6 rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center">
                                        <Calendar size={34} className="text-slate-300 dark:text-slate-600 mb-3" />
                                        <p className="text-sm font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                                            No Upcoming {eventFilter === 'ALL' ? 'Events' : `${eventFilter}s`} Scheduled
                                        </p>
                                        <p className="text-xs font-semibold text-slate-400 mt-1">
                                            Add single events or import the full session schedule via CSV.
                                        </p>
                                        <button
                                            onClick={() => navigate('/admin/academic-calendar')}
                                            className="mt-4 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#42A5F5] hover:bg-blue-600 text-white text-[11px] font-black uppercase tracking-widest shadow-md shadow-blue-500/20 transition-all active:scale-95"
                                        >
                                            <Plus size={14} /> Open Calendar Hub
                                        </button>
                                    </div>
                                );
                            }

                            return (
                                <>
                                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                        {filtered.slice(0, 6).map((ev) => {
                                            const style = typeStyles[ev.eventType] || typeStyles.Event;
                                            const dayNum = String(ev.parsedDate.getDate()).padStart(2, '0');
                                            const monthShort = ev.parsedDate.toLocaleDateString('en-IN', { month: 'short' });
                                            const weekdayShort = ev.parsedDate.toLocaleDateString('en-IN', { weekday: 'short' });

                                            const countdownLabel =
                                                ev.daysLeft === 0 ? 'Today' :
                                                ev.daysLeft === 1 ? 'Tomorrow' :
                                                `In ${ev.daysLeft} Days`;

                                            return (
                                                <motion.div
                                                    key={ev._id}
                                                    whileHover={{ y: -3 }}
                                                    onClick={() => setSelectedEvent(ev)}
                                                    className="cursor-pointer group p-4 rounded-2xl bg-slate-50/70 dark:bg-[#0B1120]/70 border border-slate-200/70 dark:border-slate-800 hover:border-[#42A5F5]/60 hover:bg-white dark:hover:bg-[#1E293B]/60 hover:shadow-md flex items-start gap-4 transition-all"
                                                >
                                                    {/* Date Tile */}
                                                    <div className={`w-16 py-2.5 rounded-2xl border flex flex-col items-center justify-center shrink-0 ${style.dateBox}`}>
                                                        <span className="text-[10px] font-black uppercase tracking-widest leading-none">
                                                            {monthShort}
                                                        </span>
                                                        <span className="text-2xl font-black leading-tight mt-0.5">
                                                            {dayNum}
                                                        </span>
                                                        <span className="text-[9px] font-bold uppercase opacity-75">
                                                            {weekdayShort}
                                                        </span>
                                                    </div>

                                                    {/* Event Info */}
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                                            <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${style.badge}`}>
                                                                {ev.eventType}
                                                            </span>
                                                            <span className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider ${ev.daysLeft <= 2 ? 'text-rose-500' : 'text-slate-400'}`}>
                                                                <Clock size={10} /> {countdownLabel}
                                                            </span>
                                                        </div>

                                                        <h4 className="text-sm font-black text-slate-800 dark:text-white capitalize truncate group-hover:text-[#42A5F5] transition-colors">
                                                            {ev.title}
                                                        </h4>

                                                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                                                            {ev.description || `Scheduled on ${ev.date}`}
                                                        </p>
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </div>

                                    {filtered.length > 6 && (
                                        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex justify-center">
                                            <button
                                                onClick={() => navigate('/admin/academic-calendar')}
                                                className="text-xs font-black uppercase tracking-widest text-[#42A5F5] hover:text-blue-600 flex items-center gap-1.5 transition-colors"
                                            >
                                                View All {filtered.length} Upcoming Events <ArrowUpRight size={14} />
                                            </button>
                                        </div>
                                    )}
                                </>
                            );
                        })()}
                    </div>

                </div>
            </main>

            {/* 🔥 FULL-SCREEN DEFAULTER SPOTLIGHT MODAL (ONE BY ONE VIEWER) 🔥 */}
            <AnimatePresence>
                {showDefaulterSpotlight && (
                    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 md:p-8">
                        {/* Heavy Blur Backdrop */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowDefaulterSpotlight(false)}
                            className="absolute inset-0 bg-slate-950/75 backdrop-blur-xl"
                        />

                        {/* Spotlight Container */}
                        <motion.div
                            initial={{ opacity: 0, scale: 0.94, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.94, y: 20 }}
                            className="relative z-10 w-full max-w-4xl bg-white dark:bg-[#131C31] border border-slate-200/80 dark:border-slate-700/80 rounded-[2.5rem] shadow-2xl overflow-hidden"
                        >
                            {/* Top Bar */}
                            <div className="px-6 md:px-8 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                                    <h3 className="text-sm md:text-base font-black uppercase tracking-widest text-slate-800 dark:text-white">
                                        Defaulter Student Status
                                    </h3>
                                    {!loadingDefaulters && defaultersList.length > 0 && (
                                        <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-black tracking-wider">
                                            {currentDefaulterIdx + 1} / {defaultersList.length}
                                        </span>
                                    )}
                                </div>

                                <button
                                    onClick={() => setShowDefaulterSpotlight(false)}
                                    className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-rose-500 hover:text-white transition-all active:scale-90"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            {/* Body */}
                            <div className="p-6 md:p-10 min-h-[380px] flex items-center justify-center">
                                {loadingDefaulters ? (
                                    <div className="flex flex-col items-center gap-4 py-12">
                                        <div className="w-12 h-12 border-4 border-slate-200 dark:border-slate-700 border-t-[#42A5F5] rounded-full animate-spin" />
                                        <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">
                                            Loading Defaulters...
                                        </p>
                                    </div>
                                ) : defaultersList.length === 0 ? (
                                    <div className="text-center py-12">
                                        <CheckCircle size={56} className="mx-auto text-emerald-500 mb-4" />
                                        <h4 className="text-2xl font-black text-slate-800 dark:text-white">Zero Defaulters!</h4>
                                        <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mt-2">
                                            All students have cleared their fees.
                                        </p>
                                    </div>
                                ) : (() => {
                                    const std = defaultersList[currentDefaulterIdx];
                                    const monthlyAcd = std.academicMonthlyPending ?? Math.max(0, (std.academicPending || 0) - (std.oneTimePending || 0));
                                    const oneTimeDue = std.oneTimePending || 0;
                                    const transportDue = std.transportPending || 0;
                                    const statusTag =
                                        std.pendingMonths === 0 ? 'One-Time Fee Due' :
                                        std.pendingMonths === 1 ? '1 Month Pending' :
                                        `${std.pendingMonths} Months Pending`;

                                    return (
                                        <AnimatePresence mode="wait">
                                            <motion.div
                                                key={std._id}
                                                initial={{ opacity: 0, x: 35 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                exit={{ opacity: 0, x: -35 }}
                                                transition={{ duration: 0.22 }}
                                                className="w-full grid grid-cols-1 md:grid-cols-12 gap-8 items-center"
                                            >
                                                {/* LEFT: BIG STUDENT PHOTO */}
                                                <div className="md:col-span-5 flex flex-col items-center">
                                                    <div className="relative w-52 h-52 md:w-64 md:h-64 rounded-[2.25rem] p-2 bg-gradient-to-br from-rose-500/20 via-amber-400/20 to-[#42A5F5]/20 shadow-xl">
                                                        <img
                                                            src={std.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                                            alt={std.name}
                                                            onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                            className="w-full h-full object-cover rounded-[1.85rem] bg-slate-100 dark:bg-slate-800"
                                                        />
                                                        <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap px-4 py-1.5 rounded-full bg-rose-500 text-white text-[11px] font-black uppercase tracking-widest shadow-lg">
                                                            {statusTag}
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* RIGHT: IDENTITY + PENDING BREAKDOWN */}
                                                <div className="md:col-span-7 space-y-5">
                                                    <div>
                                                        <h2 className="text-3xl md:text-4xl font-black text-slate-800 dark:text-white capitalize tracking-tight leading-tight">
                                                            {std.name}
                                                        </h2>
                                                        <div className="flex flex-wrap items-center gap-2.5 mt-3">
                                                            <span className="px-3.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black uppercase tracking-wider">
                                                                Class {std.grade}
                                                            </span>
                                                            <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-black uppercase tracking-wider">
                                                                Roll / ID: {std.enrollmentNo}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* Pending Breakdown (Kis cheej ka kitna hai) */}
                                                    <div className="space-y-2.5">
                                                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                                                            Pending Fee Breakdown
                                                        </p>
                                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                            <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20">
                                                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Monthly Academic</p>
                                                                <p className="text-lg font-black text-[#42A5F5] mt-1">₹{monthlyAcd.toLocaleString('en-IN')}</p>
                                                            </div>
                                                            <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20">
                                                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">One-Time / Annual</p>
                                                                <p className="text-lg font-black text-amber-600 dark:text-amber-400 mt-1">₹{oneTimeDue.toLocaleString('en-IN')}</p>
                                                            </div>
                                                            <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20">
                                                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Bus / Transport</p>
                                                                <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">₹{transportDue.toLocaleString('en-IN')}</p>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Total Pending Highlight */}
                                                    <div className="p-5 rounded-2xl bg-gradient-to-r from-rose-500 to-red-600 text-white flex items-center justify-between shadow-lg shadow-rose-500/25">
                                                        <div>
                                                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-rose-100">
                                                                Total Pending Amount
                                                            </p>
                                                            <p className="text-3xl md:text-4xl font-black mt-0.5">
                                                                ₹{(std.totalPending || 0).toLocaleString('en-IN')}
                                                            </p>
                                                        </div>
                                                        <Wallet size={36} className="text-white/30" />
                                                    </div>
                                                </div>
                                            </motion.div>
                                        </AnimatePresence>
                                    );
                                })()}
                            </div>

                            {/* Bottom Navigation Bar (Previous & Next) */}
                            {!loadingDefaulters && defaultersList.length > 0 && (
                                <div className="px-6 md:px-8 py-5 bg-slate-50 dark:bg-[#0B1120] border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
                                    <button
                                        onClick={() => setCurrentDefaulterIdx(prev => Math.max(0, prev - 1))}
                                        disabled={currentDefaulterIdx === 0}
                                        className="px-6 py-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black uppercase tracking-widest text-xs flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#42A5F5] transition-all active:scale-95"
                                    >
                                        <ChevronLeft size={16} /> Previous
                                    </button>

                                    <p className="hidden sm:block text-xs font-black uppercase tracking-widest text-slate-400">
                                        Student {currentDefaulterIdx + 1} of {defaultersList.length}
                                    </p>

                                    <button
                                        onClick={() => {
                                            if (currentDefaulterIdx < defaultersList.length - 1) {
                                                setCurrentDefaulterIdx(prev => prev + 1);
                                            } else {
                                                setCurrentDefaulterIdx(0); // Last ke baad wapas 1st par loop
                                            }
                                        }}
                                        className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 text-white font-black uppercase tracking-widest text-xs flex items-center gap-2 shadow-lg shadow-blue-500/25 transition-all active:scale-95"
                                    >
                                        {currentDefaulterIdx < defaultersList.length - 1 ? 'Next Defaulter' : 'Back to First'} <ChevronRight size={16} />
                                    </button>
                                </div>
                            )}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* 🔥 FULL-SCREEN EVENT SPOTLIGHT MODAL (CATEGORY-THEMED + BLURRED) 🔥 */}
            <AnimatePresence>
                {selectedEvent && (() => {
                    const themeMap = {
                        Holiday: {
                            banner: 'from-rose-500 via-pink-600 to-orange-500',
                            calHeader: 'bg-gradient-to-r from-rose-500 to-orange-500',
                            softBg: 'bg-rose-50 dark:bg-rose-500/15',
                            border: 'border-rose-200/80 dark:border-rose-500/30',
                            text: 'text-rose-600 dark:text-rose-400',
                            pill: 'bg-rose-500 text-white',
                            subtitle: 'Campus Holiday • Scheduled Break',
                            icon: <Sun size={22} />,
                            watermark: <Sun size={190} />
                        },
                        Exam: {
                            banner: 'from-amber-500 via-orange-500 to-amber-600',
                            calHeader: 'bg-gradient-to-r from-amber-500 to-orange-500',
                            softBg: 'bg-amber-50 dark:bg-amber-500/15',
                            border: 'border-amber-200/80 dark:border-amber-500/30',
                            text: 'text-amber-600 dark:text-amber-400',
                            pill: 'bg-amber-500 text-white',
                            subtitle: 'Academic Examination • Assessment',
                            icon: <ClipboardCheck size={22} />,
                            watermark: <ClipboardCheck size={190} />
                        },
                        PTM: {
                            banner: 'from-indigo-500 via-blue-600 to-violet-600',
                            calHeader: 'bg-gradient-to-r from-indigo-500 to-violet-600',
                            softBg: 'bg-indigo-50 dark:bg-indigo-500/15',
                            border: 'border-indigo-200/80 dark:border-indigo-500/30',
                            text: 'text-indigo-600 dark:text-indigo-400',
                            pill: 'bg-indigo-500 text-white',
                            subtitle: 'Parent-Teacher Meeting • Interaction',
                            icon: <Users size={22} />,
                            watermark: <Users size={190} />
                        },
                        Event: {
                            banner: 'from-emerald-500 via-teal-500 to-cyan-600',
                            calHeader: 'bg-gradient-to-r from-emerald-500 to-teal-500',
                            softBg: 'bg-emerald-50 dark:bg-emerald-500/15',
                            border: 'border-emerald-200/80 dark:border-emerald-500/30',
                            text: 'text-emerald-600 dark:text-emerald-400',
                            pill: 'bg-emerald-500 text-white',
                            subtitle: 'Campus Event • Institutional Activity',
                            icon: <Sparkles size={22} />,
                            watermark: <Sparkles size={190} />
                        }
                    };

                    const theme = themeMap[selectedEvent.eventType] || themeMap.Event;
                    const evDate = selectedEvent.parsedDate || new Date();
                    const dayNum = String(evDate.getDate()).padStart(2, '0');
                    const monthLong = evDate.toLocaleDateString('en-IN', { month: 'long' });
                    const weekdayLong = evDate.toLocaleDateString('en-IN', { weekday: 'long' });
                    const yearNum = evDate.getFullYear();

                    const countdownText =
                        selectedEvent.daysLeft === 0 ? 'Happening Today!' :
                        selectedEvent.daysLeft === 1 ? 'Starts Tomorrow' :
                        `In ${selectedEvent.daysLeft} Days`;

                    // Multi-day duration string ko clean alag nikalo agar description mein ho
                    const rawDesc = selectedEvent.description || '';
                    const durationMatch = rawDesc.match(/Duration:\s*From\s*([\d-]+)\s*To\s*([\d-]+)/i);
                    const durationRange = durationMatch ? `${durationMatch[1]}  →  ${durationMatch[2]}` : null;
                    const cleanDesc = rawDesc
                        .replace(/\|?\s*Duration:\s*From\s*[\d-]+\s*To\s*[\d-]+/i, '')
                        .trim();

                    // Prev / Next navigation index
                    const currentEventIdx = upcomingEvents.findIndex(e => e._id === selectedEvent._id);

                    return (
                        <div className="fixed inset-0 z-[230] flex items-center justify-center p-4 md:p-8">
                            {/* Heavy Blur Backdrop */}
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => setSelectedEvent(null)}
                                className="absolute inset-0 bg-slate-950/75 backdrop-blur-xl"
                            />

                            {/* Spotlight Card */}
                            <motion.div
                                initial={{ opacity: 0, scale: 0.92, y: 24 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.92, y: 24 }}
                                transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                                className="relative z-10 w-full max-w-4xl bg-white dark:bg-[#131C31] border border-slate-200/80 dark:border-slate-700/80 rounded-[2.5rem] shadow-2xl overflow-hidden"
                            >
                                {/* Category-Themed Top Hero Strip */}
                                <div className={`relative bg-gradient-to-r ${theme.banner} px-6 md:px-10 py-6 text-white overflow-hidden`}>
                                    <div className="absolute -right-8 -top-10 opacity-15 pointer-events-none rotate-12">
                                        {theme.watermark}
                                    </div>

                                    <div className="relative z-10 flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-3.5">
                                            <div className="p-3 bg-white/20 backdrop-blur-md rounded-2xl border border-white/30 shadow-sm">
                                                {theme.icon}
                                            </div>
                                            <div>
                                                <span className="inline-block px-3 py-0.5 rounded-full bg-black/20 text-[10px] font-black uppercase tracking-[0.2em]">
                                                    {selectedEvent.eventType}
                                                </span>
                                                <p className="text-xs font-bold text-white/90 uppercase tracking-widest mt-1">
                                                    {theme.subtitle}
                                                </p>
                                            </div>
                                        </div>

                                        <button
                                            onClick={() => setSelectedEvent(null)}
                                            className="p-2.5 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/30 text-white transition-all active:scale-90"
                                        >
                                            <X size={20} />
                                        </button>
                                    </div>
                                </div>

                                {/* Main Body */}
                                <AnimatePresence mode="wait">
                                    <motion.div
                                        key={selectedEvent._id}
                                        initial={{ opacity: 0, x: 25 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: -25 }}
                                        transition={{ duration: 0.2 }}
                                        className="p-6 md:p-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-center"
                                    >
                                        {/* LEFT: BIG SCULPTED CALENDAR CARD */}
                                        <div className="md:col-span-5 flex flex-col items-center">
                                            <div className="w-56 md:w-64 rounded-[2.25rem] bg-white dark:bg-[#0B1120] border-2 border-slate-100 dark:border-slate-800 shadow-2xl overflow-hidden text-center">
                                                {/* Calendar Rings + Month Top Bar */}
                                                <div className={`${theme.calHeader} py-4 px-5 text-white relative`}>
                                                    <div className="flex justify-center gap-12 mb-1.5">
                                                        <span className="w-3 h-3 rounded-full bg-white/35 ring-2 ring-white/50" />
                                                        <span className="w-3 h-3 rounded-full bg-white/35 ring-2 ring-white/50" />
                                                    </div>
                                                    <p className="text-sm font-black uppercase tracking-[0.25em]">
                                                        {monthLong}
                                                    </p>
                                                </div>

                                                {/* Giant Date Number */}
                                                <div className="py-7 px-5">
                                                    <p className="text-7xl font-black text-slate-800 dark:text-white leading-none tracking-tight">
                                                        {dayNum}
                                                    </p>
                                                    <p className={`text-sm font-black uppercase tracking-widest mt-3 ${theme.text}`}>
                                                        {weekdayLong}
                                                    </p>
                                                    <p className="text-xs font-bold text-slate-400 tracking-[0.2em] mt-1">
                                                        {yearNum}
                                                    </p>
                                                </div>

                                                {/* Countdown Strip */}
                                                <div className={`py-3 px-4 ${theme.softBg} border-t ${theme.border} flex items-center justify-center gap-2`}>
                                                    <Clock size={14} className={theme.text} />
                                                    <span className={`text-xs font-black uppercase tracking-widest ${theme.text}`}>
                                                        {countdownText}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* RIGHT: FULL EVENT DETAILS */}
                                        <div className="md:col-span-7 space-y-5">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2 mb-2.5">
                                                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${theme.pill}`}>
                                                        {selectedEvent.eventType}
                                                    </span>
                                                    <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 text-[10px] font-black uppercase tracking-widest">
                                                        Session {activeSession}
                                                    </span>
                                                </div>

                                                <h2 className="text-3xl md:text-4xl font-black text-slate-800 dark:text-white capitalize tracking-tight leading-tight">
                                                    {selectedEvent.title}
                                                </h2>
                                            </div>

                                            {/* Date / Duration Pill Row */}
                                            <div className="flex flex-wrap gap-3">
                                                <div className={`px-4 py-2.5 rounded-2xl ${theme.softBg} border ${theme.border} flex items-center gap-2`}>
                                                    <Calendar size={15} className={theme.text} />
                                                    <span className={`text-xs font-black uppercase tracking-wider ${theme.text}`}>
                                                        {durationRange ? `Duration: ${durationRange}` : `Date: ${selectedEvent.date}`}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Description / Instructions Box */}
                                            <div className="p-5 rounded-3xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800">
                                                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">
                                                    Schedule Notes & Details
                                                </p>
                                                <p className="text-sm md:text-base font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
                                                    {cleanDesc || `Official ${selectedEvent.eventType.toLowerCase()} scheduled on ${selectedEvent.date} for the ${activeSession} academic session.`}
                                                </p>
                                            </div>
                                        </div>
                                    </motion.div>
                                </AnimatePresence>

                                {/* Bottom Footer Bar (Prev / Manage / Next) */}
                                <div className="px-6 md:px-8 py-4 bg-slate-50 dark:bg-[#0B1120] border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                        {upcomingEvents.length > 1 && (
                                            <>
                                                <button
                                                    onClick={() => {
                                                        const prevIdx = currentEventIdx > 0 ? currentEventIdx - 1 : upcomingEvents.length - 1;
                                                        setSelectedEvent(upcomingEvents[prevIdx]);
                                                    }}
                                                    className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black uppercase tracking-wider text-xs flex items-center gap-1.5 hover:border-[#42A5F5] transition-all active:scale-95"
                                                >
                                                    <ChevronLeft size={15} /> Prev
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        const nextIdx = currentEventIdx < upcomingEvents.length - 1 ? currentEventIdx + 1 : 0;
                                                        setSelectedEvent(upcomingEvents[nextIdx]);
                                                    }}
                                                    className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black uppercase tracking-wider text-xs flex items-center gap-1.5 hover:border-[#42A5F5] transition-all active:scale-95"
                                                >
                                                    Next <ChevronRight size={15} />
                                                </button>
                                            </>
                                        )}
                                    </div>

                                    <button
                                        onClick={() => {
                                            setSelectedEvent(null);
                                            navigate('/admin/academic-calendar');
                                        }}
                                        className={`px-6 py-3 rounded-2xl bg-gradient-to-r ${theme.banner} text-white font-black uppercase tracking-widest text-xs shadow-lg flex items-center gap-2 hover:brightness-105 transition-all active:scale-95`}
                                    >
                                        Manage in Calendar <ArrowUpRight size={15} />
                                    </button>
                                </div>
                            </motion.div>
                        </div>
                    );
                })()}
            </AnimatePresence>

            {/* 🔥 FULL-SCREEN STAFF SPOTLIGHT MODAL (ONE BY ONE VIEWER) 🔥 */}
            <AnimatePresence>
                {showStaffSpotlight && (() => {
                    const roleMeta = {
                        teacher: { label: 'Teacher', badge: 'bg-emerald-500 text-white', soft: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30', ring: 'from-emerald-400/30 via-teal-400/20 to-[#42A5F5]/20' },
                        finance: { label: 'Accountant', badge: 'bg-blue-600 text-white', soft: 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border-blue-200 dark:border-blue-500/30', ring: 'from-blue-500/30 via-indigo-400/20 to-cyan-400/20' },
                        librarian: { label: 'Librarian', badge: 'bg-indigo-500 text-white', soft: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30', ring: 'from-indigo-500/30 via-purple-400/20 to-blue-400/20' },
                        transport_incharge: { label: 'Transport Incharge', badge: 'bg-amber-500 text-white', soft: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30', ring: 'from-amber-400/30 via-orange-400/20 to-yellow-400/20' },
                        driver: { label: 'Bus Driver', badge: 'bg-orange-500 text-white', soft: 'bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-500/30', ring: 'from-orange-500/30 via-amber-400/20 to-rose-400/20' },
                        staff: { label: 'Campus Staff', badge: 'bg-slate-700 text-white', soft: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700', ring: 'from-slate-400/30 via-blue-400/20 to-slate-500/20' }
                    };

                    const availableRoles = ['ALL', ...Array.from(new Set(staffList.map(s => s.role)))];
                    const filteredStaff = staffRoleFilter === 'ALL'
                        ? staffList
                        : staffList.filter(s => s.role === staffRoleFilter);
                    const safeIdx = Math.min(currentStaffIdx, Math.max(0, filteredStaff.length - 1));
                    const member = filteredStaff[safeIdx];
                    const meta = member ? (roleMeta[member.role] || roleMeta.staff) : roleMeta.staff;

                    return (
                        <div className="fixed inset-0 z-[225] flex items-center justify-center p-4 md:p-8">
                            {/* Heavy Blur Backdrop */}
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => setShowStaffSpotlight(false)}
                                className="absolute inset-0 bg-slate-950/75 backdrop-blur-xl"
                            />

                            {/* Spotlight Container */}
                            <motion.div
                                initial={{ opacity: 0, scale: 0.94, y: 20 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.94, y: 20 }}
                                className="relative z-10 w-full max-w-4xl bg-white dark:bg-[#131C31] border border-slate-200/80 dark:border-slate-700/80 rounded-[2.5rem] shadow-2xl overflow-hidden"
                            >
                                {/* Top Bar */}
                                <div className="px-6 md:px-8 py-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-3">
                                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                                        <h3 className="text-sm md:text-base font-black uppercase tracking-widest text-slate-800 dark:text-white">
                                            Campus Staff Profiles
                                        </h3>
                                        {!loadingStaff && filteredStaff.length > 0 && (
                                            <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-black tracking-wider">
                                                {safeIdx + 1} / {filteredStaff.length}
                                            </span>
                                        )}
                                    </div>

                                    <button
                                        onClick={() => setShowStaffSpotlight(false)}
                                        className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-rose-500 hover:text-white transition-all active:scale-90"
                                    >
                                        <X size={20} />
                                    </button>
                                </div>

                                {/* Role Filter Strip (Shows only if multiple roles exist) */}
                                {!loadingStaff && availableRoles.length > 2 && (
                                    <div className="px-6 md:px-8 py-3 bg-slate-50/70 dark:bg-[#0B1120]/60 border-b border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                                        {availableRoles.map(role => (
                                            <button
                                                key={role}
                                                onClick={() => { setStaffRoleFilter(role); setCurrentStaffIdx(0); }}
                                                className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                                                    staffRoleFilter === role
                                                        ? 'bg-[#42A5F5] text-white shadow-sm'
                                                        : 'bg-white dark:bg-[#131C31] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                                }`}
                                            >
                                                {role === 'ALL' ? `All (${staffList.length})` : (roleMeta[role]?.label || role)}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {/* Body */}
                                <div className="p-6 md:p-10 min-h-[370px] flex items-center justify-center">
                                    {loadingStaff ? (
                                        <div className="flex flex-col items-center gap-4 py-12">
                                            <div className="w-12 h-12 border-4 border-slate-200 dark:border-slate-700 border-t-amber-500 rounded-full animate-spin" />
                                            <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">
                                                Loading Staff Profiles...
                                            </p>
                                        </div>
                                    ) : !member ? (
                                        <div className="text-center py-12">
                                            <UserCheck size={56} className="mx-auto text-slate-300 dark:text-slate-600 mb-4" />
                                            <h4 className="text-2xl font-black text-slate-800 dark:text-white">No Staff Found</h4>
                                            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mt-2">
                                                Add teachers or staff members to view them here.
                                            </p>
                                        </div>
                                    ) : (() => {
                                        const staffIdCode = member.employeeId || member.customId || 'N/A';
                                        const subjectsText = Array.isArray(member.subjects)
                                            ? member.subjects.filter(Boolean).join(', ')
                                            : (member.subjects || '');

                                        return (
                                            <AnimatePresence mode="wait">
                                                <motion.div
                                                    key={member._id}
                                                    initial={{ opacity: 0, x: 35 }}
                                                    animate={{ opacity: 1, x: 0 }}
                                                    exit={{ opacity: 0, x: -35 }}
                                                    transition={{ duration: 0.22 }}
                                                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-8 items-center"
                                                >
                                                    {/* LEFT: BIG STAFF PHOTO */}
                                                    <div className="md:col-span-5 flex flex-col items-center">
                                                        <div className={`relative w-52 h-52 md:w-64 md:h-64 rounded-[2.25rem] p-2 bg-gradient-to-br ${meta.ring} shadow-xl`}>
                                                            <img
                                                                src={member.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                                                alt={member.name}
                                                                onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                                className="w-full h-full object-cover rounded-[1.85rem] bg-slate-100 dark:bg-slate-800"
                                                            />
                                                            <span className={`absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-widest shadow-lg ${meta.badge}`}>
                                                                {meta.label}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* RIGHT: PROFILE DETAILS */}
                                                    <div className="md:col-span-7 space-y-5">
                                                        <div>
                                                            <h2 className="text-3xl md:text-4xl font-black text-slate-800 dark:text-white capitalize tracking-tight leading-tight">
                                                                {member.name}
                                                            </h2>
                                                            <div className="flex flex-wrap items-center gap-2.5 mt-3">
                                                                <span className={`px-3.5 py-1.5 rounded-xl border text-xs font-black uppercase tracking-wider ${meta.soft}`}>
                                                                    ID: {staffIdCode}
                                                                </span>
                                                                {member.assignedClass && (
                                                                    <span className="px-3.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black uppercase tracking-wider">
                                                                        Class Teacher: {member.assignedClass}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>

                                                        {/* Contact & Assignment Info */}
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-center gap-3">
                                                                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500 shrink-0">
                                                                    <Phone size={16} />
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Phone</p>
                                                                    <p className="text-sm font-black text-slate-700 dark:text-slate-200 truncate">
                                                                        {member.phone || 'Not Added'}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-center gap-3">
                                                                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] shrink-0">
                                                                    <Mail size={16} />
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Email</p>
                                                                    <p className="text-sm font-black text-slate-700 dark:text-slate-200 truncate">
                                                                        {member.email || 'Not Added'}
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {subjectsText && (
                                                            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800">
                                                                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-1">
                                                                    Subjects / Specialization
                                                                </p>
                                                                <p className="text-sm font-bold text-slate-700 dark:text-slate-200 capitalize">
                                                                    {subjectsText}
                                                                </p>
                                                            </div>
                                                        )}

                                                        <button
                                                            onClick={() => {
                                                                setShowStaffSpotlight(false);
                                                                navigate(`/admin/user-profile/${member._id}`);
                                                            }}
                                                            className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-[#42A5F5] text-slate-700 dark:text-slate-200 hover:text-white font-black uppercase tracking-widest text-[11px] transition-all active:scale-95"
                                                        >
                                                            View Full Profile <ArrowUpRight size={14} />
                                                        </button>
                                                    </div>
                                                </motion.div>
                                            </AnimatePresence>
                                        );
                                    })()}
                                </div>

                                {/* Bottom Navigation Bar (Previous & Next) */}
                                {!loadingStaff && filteredStaff.length > 0 && (
                                    <div className="px-6 md:px-8 py-5 bg-slate-50 dark:bg-[#0B1120] border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
                                        <button
                                            onClick={() => setCurrentStaffIdx(prev => Math.max(0, prev - 1))}
                                            disabled={safeIdx === 0}
                                            className="px-6 py-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black uppercase tracking-widest text-xs flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#42A5F5] transition-all active:scale-95"
                                        >
                                            <ChevronLeft size={16} /> Previous
                                        </button>

                                        <p className="hidden sm:block text-xs font-black uppercase tracking-widest text-slate-400">
                                            Staff {safeIdx + 1} of {filteredStaff.length}
                                        </p>

                                        <button
                                            onClick={() => {
                                                if (safeIdx < filteredStaff.length - 1) {
                                                    setCurrentStaffIdx(safeIdx + 1);
                                                } else {
                                                    setCurrentStaffIdx(0);
                                                }
                                            }}
                                            className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-white font-black uppercase tracking-widest text-xs flex items-center gap-2 shadow-lg shadow-amber-500/25 transition-all active:scale-95"
                                        >
                                            {safeIdx < filteredStaff.length - 1 ? 'Next Staff' : 'Back to First'} <ChevronRight size={16} />
                                        </button>
                                    </div>
                                )}
                            </motion.div>
                        </div>
                    );
                })()}
            </AnimatePresence>

            {/* --- LOGOUT CONFIRMATION MODAL --- */}
            <AnimatePresence>
                {showLogoutModal && (
                    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
                        />

                        <motion.div
                            initial={{ scale: 0.9, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.9, y: 20, opacity: 0 }}
                            className="bg-white dark:bg-[#1E293B] w-full max-w-sm rounded-[2.5rem] p-8 shadow-2xl relative z-10 text-center border border-slate-100 dark:border-slate-700"
                        >
                            <div className="w-20 h-20 bg-rose-50 dark:bg-rose-500/15 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
                                <LogOut className="text-rose-500" size={32} />
                            </div>
                            <h2 className="text-2xl font-black text-slate-800 dark:text-white mb-2 uppercase tracking-tight">Sign Out?</h2>
                            <p className="text-slate-500 dark:text-slate-400 font-bold mb-8 text-sm">
                                Are you sure you want to end your current session?
                            </p>

                            <div className="flex gap-4">
                                <button
                                    onClick={handleLogout}
                                    className="flex-1 bg-rose-500 hover:bg-rose-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs shadow-lg shadow-rose-500/30 active:scale-95 transition-all"
                                >
                                    Confirm
                                </button>
                                <button
                                    onClick={() => setShowLogoutModal(false)}
                                    className="flex-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 py-4 rounded-2xl font-black uppercase tracking-widest text-xs active:scale-95 transition-all"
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