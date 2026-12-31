import React, { useState, useEffect, useRef } from 'react';
import {
    Users, Bot, PlusCircle, BarChart3, Megaphone, Headphones,
    ClipboardList, Database, UserCheck, Calendar, ClipboardCheck,
    MessageSquare, Zap, Bus, Search, Bell, Plus, School,
    LayoutDashboard, CheckCircle, User, Settings, LogOut,
    BookOpen, X, Edit3, Trophy, Menu, Percent, Wallet, Receipt, Moon, Sun, GraduationCap, ShieldCheck, QrCode, Shuffle
} from 'lucide-react';
import { getAdminDarkMode, setAdminDarkMode, applyAdminThemeToDom } from '../utils/adminTheme';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../api';
import { unregisterWebPush } from '../utils/webPushService';
import '../styles/adminDarkMode.css';

const AdminShell = ({ onSupportClick, children }) => {
    const navigate = useNavigate();
    const location = useLocation();

    // Navbar & Drawer States
    const [showAddMenu, setShowAddMenu] = useState(false);
    const [showProfileMenu, setShowProfileMenu] = useState(false);
    const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
    const [searchMenuQuery, setSearchMenuQuery] = useState('');
    const [globalSearch, setGlobalSearch] = useState('');
    const [searchResults, setSearchResults] = useState({ students: [], faculty: [], finance: [] });
    const [isSearching, setIsSearching] = useState(false);
    const [showLogoutModal, setShowLogoutModal] = useState(false);

    // 🔥 ADMIN DARK MODE STATE 🔥
    const [isDarkMode, setIsDarkMode] = useState(() => getAdminDarkMode());

    useEffect(() => {
        applyAdminThemeToDom(isDarkMode);
        return () => {
            // Admin layout se bahar nikalte hi (logout / role switch) dark class clean
            document.documentElement.classList.remove('dark');
        };
    }, [isDarkMode]);

    const handleToggleDarkMode = () => {
        const next = !isDarkMode;
        setIsDarkMode(next);
        setAdminDarkMode(next);
    };

    // Header Live Data
    const [activeSession, setActiveSession] = useState('Loading...');
    const [schoolLogoImg, setSchoolLogoImg] = useState(null);

    // Custom Flexible Sidebar Scroll States
    const sidebarScrollRef = useRef(null);
    const scrollTimeoutRef = useRef(null);
    const contentScrollRef = useRef(null);
    const [scrollThumb, setScrollThumb] = useState({ visible: false, top: 0, height: 48 });
    const [isSidebarScrolling, setIsSidebarScrolling] = useState(false);

    // Dropdown Refs
    const searchRef = useRef(null);
    const addMenuRef = useRef(null);
    const profileMenuRef = useRef(null);

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const adminName = currentUser.name || 'Admin';
    const defaultLogoPlaceholder = "https://cdn-icons-png.flaticon.com/512/8074/8074804.png";

    // Fetch Session & School Logo (re-syncs if returning to dashboard after logo/session update)
    const fetchShellMeta = async () => {
        try {
            const [sessionRes, logoRes] = await Promise.all([
                API.get('/users/admin/session-config'),
                API.get('/school/logo')
            ]);
            setActiveSession(sessionRes.data?.activeSession || '2026-2027');
            setSchoolLogoImg(logoRes.data?.logo || null);
        } catch (err) {
            console.error("Failed to sync admin shell meta", err);
        }
    };

    useEffect(() => {
        fetchShellMeta();
    }, []);

    // Scroll content pane back to top & close mobile drawer on route change
    useEffect(() => {
        if (contentScrollRef.current) {
            contentScrollRef.current.scrollTop = 0;
        }
        setMobileDrawerOpen(false);
        if (['/', '/dashboard', '/admin/dashboard'].includes(location.pathname)) {
            fetchShellMeta();
        }
    }, [location.pathname]);

    // Outside click for Dropdowns
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (addMenuRef.current && !addMenuRef.current.contains(event.target)) setShowAddMenu(false);
            if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) setShowProfileMenu(false);
            if (searchRef.current && !searchRef.current.contains(event.target)) setGlobalSearch('');
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Debounced Global Search
    useEffect(() => {
        if (globalSearch.length < 2) {
            setSearchResults({ students: [], faculty: [], finance: [] });
            return;
        }
        const delayDebounceFn = setTimeout(async () => {
            setIsSearching(true);
            try {
                const { data } = await API.get(`/users/search?query=${globalSearch}`);
                setSearchResults({
                    students: data.filter(u => u.role === 'student'),
                    faculty: data.filter(u => ['teacher', 'coordinator', 'staff'].includes(u.role)),
                    finance: data.filter(u => u.role === 'finance')
                });
            } catch (err) {
                console.error("Search failed");
            } finally {
                setIsSearching(false);
            }
        }, 450);

        return () => clearTimeout(delayDebounceFn);
    }, [globalSearch]);

    const handleLogout = async () => {
        await unregisterWebPush();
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

    // Categorized Sidebar Modules
    const hasStandardFeatures = currentUser?.schoolData?.hasStandardFeatures !== false;
    const hasTransportAccess = currentUser?.schoolData?.hasTransportFeature || false;
    const hasLibraryAccess = currentUser?.schoolData?.hasLibraryFeature || false;

    const sidebarCategories = [
        {
            category: 'Overview',
            items: [
                { id: 'dashboard', title: 'Dashboard', route: '/admin/dashboard', icon: <LayoutDashboard size={18} /> },
                ...(hasStandardFeatures ? [
                    { id: 'attendance-monitor', title: 'Live Attendance Hub', route: '/admin/attendance-monitor', icon: <CheckCircle size={18} /> },
                    { id: 'academic-performance', title: 'Academic Insights', route: '/admin/academic-performance', icon: <Trophy size={18} /> },
                ] : [])
            ]
        },
        {
            category: 'Finance & Fees',
            items: [
                { id: 'admin-fees', title: 'Fees Details', route: '/admin/fees', icon: <Wallet size={18} /> },
                { id: 'admin-gateway', title: 'Payment Gateway', route: '/admin/gateway', icon: <ShieldCheck size={18} /> },
                { id: 'admin-concessions', title: 'Discounts & Scholarships', route: '/admin/concessions', icon: <Percent size={18} /> },
                { id: 'admin-extra-charges', title: 'Extra Charges & Fines', route: '/admin/extra-charges', icon: <Receipt size={18} /> },
                { id: 'admin-alumni-dues', title: 'Alumni Dues & TC', route: '/admin/alumni-dues', icon: <GraduationCap size={18} /> },
            ]
        },
        {
            category: 'Staff & Payroll',
            items: [
                { id: 'staff-attendance', title: 'Staff Attendance & QR', route: '/staff/attendance', icon: <QrCode size={18} /> },
                { id: 'staff-arrangements', title: 'Morning Arrangements', route: '/staff/arrangements', icon: <Shuffle size={18} /> },
                { id: 'teaching-planner', title: 'Teaching Planner & PDFs', route: '/teaching-planner', icon: <ClipboardList size={18} /> },
                { id: 'teaching-audit', title: 'Daily Teaching Logs', route: '/teaching-logs/audit', icon: <BookOpen size={18} /> },
                { id: 'staff-payroll', title: 'Payroll & Approvals', route: '/payroll', icon: <Wallet size={18} /> },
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
        ...(hasTransportAccess ? [
            {
                category: 'Transport & Fleet',
                items: [
                    { id: 'transport-setup', title: 'Transport Command & Policy', route: '/admin/transport-setup', icon: <Bus size={18} /> },
                    { id: 'transport-manage', title: 'Manage Fleet & Routes', route: '/transport/manage', icon: <Settings size={18} /> },
                    { id: 'transport-assign', title: 'Bulk Assign Riders', route: '/transport/assign', icon: <Users size={18} /> },
                    { id: 'transport-directory', title: 'Route Directory', route: '/transport/route-students', icon: <ClipboardList size={18} /> },
                    { id: 'transport-attendance', title: 'Bus Boarding Logs', route: '/transport/attendance-viewer', icon: <CheckCircle size={18} /> },
                    { id: 'transport-exemptions', title: 'Fee Exemptions', route: '/transport/exemptions', icon: <ShieldCheck size={18} /> },
                ]
            }
        ] : []),
        {
            category: 'Campus & System',
            items: [
                ...(hasLibraryAccess ? [{ id: 'library-setup', title: 'Digital Library', route: '/admin/library-setup', icon: <BookOpen size={18} /> }] : []),
                ...(hasStandardFeatures ? [{ id: 'session-upgrade', title: 'Session Upgrade', route: '/admin/session-upgrade', icon: <Zap size={18} /> }] : []),
            ]
        }
    ];

    const filteredCategories = sidebarCategories
        .map(cat => ({
            ...cat,
            items: cat.items.filter(m => m.title.toLowerCase().includes(searchMenuQuery.toLowerCase()))
        }))
        .filter(cat => cat.items.length > 0);

    // Smooth Flexible Sidebar Scroll Indicator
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
        scrollTimeoutRef.current = setTimeout(() => setIsSidebarScrolling(false), 700);
    };

    useEffect(() => {
        updateSidebarScrollThumb();
        window.addEventListener('resize', updateSidebarScrollThumb);
        return () => {
            window.removeEventListener('resize', updateSidebarScrollThumb);
            if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
        };
    }, [searchMenuQuery, hasStandardFeatures, hasTransportAccess, hasLibraryAccess]);

    const isModuleActive = (module) => {
        if (module.id === 'dashboard') {
            return ['/', '/dashboard', '/admin', '/admin/dashboard'].includes(location.pathname);
        }
        return location.pathname === module.route || location.pathname.startsWith(`${module.route}/`);
    };

    const renderSidebarNav = (isMobile = false) => (
        <>
            {/* Brand Header */}
            <div className="h-20 flex items-center justify-between px-6 border-b border-slate-100 dark:border-slate-800/80 shrink-0">
                <div onClick={() => navigate('/admin/dashboard')} className="flex items-center gap-3 cursor-pointer">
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
                {isMobile && (
                    <button onClick={() => setMobileDrawerOpen(false)} className="p-2 rounded-xl bg-slate-100 text-slate-500">
                        <X size={18} />
                    </button>
                )}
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
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>
            </div>

            {/* Categorized Menu + Custom Floating Scroll Indicator */}
            <div className="relative flex-1 min-h-0">
                <div
                    ref={isMobile ? null : sidebarScrollRef}
                    onScroll={isMobile ? undefined : handleSidebarScroll}
                    className="h-full overflow-y-auto sidebar-hide-native-scroll px-4 pt-2 pb-8 space-y-6"
                >
                    {filteredCategories.length === 0 ? (
                        <div className="py-12 text-center">
                            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">No module found</p>
                        </div>
                    ) : (
                        filteredCategories.map((group) => (
                            <div key={group.category} className="space-y-1.5">
                                <div className="flex items-center gap-2 px-3 mb-2">
                                    <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-[0.18em] whitespace-nowrap">
                                        {group.category}
                                    </span>
                                    <div className="h-px flex-1 bg-slate-100 dark:bg-slate-800/80" />
                                </div>

                                {group.items.map((module) => {
                                    const active = isModuleActive(module);
                                    return (
                                        <button
                                            key={module.id}
                                            onClick={() => navigate(module.route)}
                                            className={`group relative w-full flex items-center gap-3.5 px-3.5 py-3 rounded-2xl text-[13px] font-bold transition-all duration-200 active:scale-[0.98] ${active
                                                    ? 'bg-gradient-to-r from-[#42A5F5]/15 via-blue-500/10 to-transparent text-[#42A5F5] shadow-[inset_0_0_0_1px_rgba(66,165,245,0.2)]'
                                                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100'
                                                }`}
                                        >
                                            {active && !isMobile && (
                                                <motion.span
                                                    layoutId="activeSidebarPill"
                                                    className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#42A5F5] shadow-[0_0_10px_rgba(66,165,245,0.8)]"
                                                />
                                            )}

                                            <span className={`p-1.5 rounded-xl transition-colors ${active
                                                    ? 'bg-[#42A5F5] text-white shadow-sm shadow-blue-500/30'
                                                    : 'bg-slate-100/90 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 group-hover:text-[#42A5F5] group-hover:bg-blue-50 dark:group-hover:bg-[#42A5F5]/15'
                                                }`}>
                                                {module.icon}
                                            </span>
                                            <span className="truncate flex-1 text-left tracking-tight">{module.title}</span>
                                            {active && <span className="w-1.5 h-1.5 rounded-full bg-[#42A5F5]" />}
                                        </button>
                                    );
                                })}
                            </div>
                        ))
                    )}
                </div>

                {/* Custom Flexible Glowing Scroll Line */}
                {!isMobile && scrollThumb.visible && (
                    <div className="pointer-events-none absolute top-0 right-1.5 bottom-0 w-1.5 flex justify-center">
                        <div className="w-[2px] h-[calc(100%-24px)] my-3 rounded-full bg-slate-200/50 dark:bg-slate-800/60" />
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

            {/* Bottom Session Strip */}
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
        </>
    );

    return (
        <div className={`${isDarkMode ? 'admin-dark-shell' : ''} flex h-screen w-full bg-[#F4F7FB] dark:bg-[#0B1120] font-sans transition-colors duration-300 overflow-hidden`}>

            {/* 🔥 SCOPED SCROLLBAR + LEGACY FULL-SCREEN PAGE CONTAINMENT FIX 🔥 */}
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
                /* Keeps legacy pages using 'fixed inset-0 min-h-screen' cleanly inside the middle panel without covering sidebar/navbar */
                .admin-outlet-stage > .min-h-screen.fixed.inset-0,
                .admin-outlet-stage > .fixed.inset-0.overflow-y-auto {
                    position: relative !important;
                    inset: auto !important;
                    width: 100% !important;
                    height: auto !important;
                    min-height: 100% !important;
                    overflow-y: visible !important;
                }
                    /* Admin ke andar Loader sirf beech wale panel mein aayega (Sidebar & Top Navbar fix rahenge) */
                .admin-outlet-stage .eduflow-loader-overlay {
                    position: fixed !important;
                    top: 5rem !important;
                    right: 0 !important;
                    bottom: 0 !important;
                    left: 0 !important;
                    z-index: 25 !important;
                }
                    .admin-outlet-stage > div:first-child {
                    margin-top: -1px !important;
                }
                @media (min-width: 1024px) {
                    .admin-outlet-stage .eduflow-loader-overlay {
                        left: 18rem !important;
                    }
                }
            `}</style>

            {/* ==================== FIXED LEFT SIDEBAR (DESKTOP) ==================== */}
            <aside className="print:hidden w-72 bg-white dark:bg-[#131C31] border-r border-slate-200/80 dark:border-slate-800/80 flex-col hidden lg:flex shrink-0 transition-colors duration-300 shadow-[4px_0_24px_rgba(15,23,42,0.03)] relative z-20">
                {renderSidebarNav(false)}
            </aside>

            {/* ==================== MOBILE SLIDE-OVER SIDEBAR ==================== */}
            <AnimatePresence>
                {mobileDrawerOpen && (
                    <div className="fixed inset-0 z-[180] lg:hidden flex">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setMobileDrawerOpen(false)}
                            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
                        />
                        <motion.aside
                            initial={{ x: '-100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '-100%' }}
                            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                            className="relative z-10 w-72 max-w-[85vw] h-full bg-white dark:bg-[#131C31] flex flex-col shadow-2xl"
                        >
                            {renderSidebarNav(true)}
                        </motion.aside>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== RIGHT COLUMN: FIXED TOP NAVBAR + SWAPPING CONTENT ==================== */}
            <div className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">

                {/* --- FIXED TOP NAVBAR --- */}
                <header className="print:hidden h-20 bg-white/85 dark:bg-[#131C31]/85 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between px-4 sm:px-6 lg:px-8 shrink-0 transition-colors duration-300 relative z-30">

                    <div className="flex items-center gap-3">
                        {/* Mobile Menu Trigger */}
                        <button
                            onClick={() => setMobileDrawerOpen(true)}
                            className="lg:hidden w-10 h-10 flex items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:text-[#42A5F5] transition-colors"
                        >
                            <Menu size={20} />
                        </button>

                        {/* LIVE GLOBAL SEARCH BAR */}
                        <div className="relative w-56 sm:w-72 md:w-[420px] hidden sm:block group" ref={searchRef}>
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

                        {/* 🔥 DARK / LIGHT MODE TOGGLE BUTTON 🔥 */}
                        <motion.button
                            whileTap={{ scale: 0.92 }}
                            onClick={handleToggleDarkMode}
                            title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                            className={`h-10 px-3 flex items-center justify-center gap-2 rounded-xl border transition-all ${isDarkMode
                                    ? 'bg-amber-500/15 border-amber-400/30 text-amber-300 hover:bg-amber-500/25'
                                    : 'bg-slate-100/90 border-slate-200/70 text-slate-600 hover:bg-slate-200/80 hover:text-[#42A5F5]'
                                }`}
                        >
                            <AnimatePresence mode="wait" initial={false}>
                                <motion.span
                                    key={isDarkMode ? 'sun' : 'moon'}
                                    initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
                                    animate={{ rotate: 0, opacity: 1, scale: 1 }}
                                    exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
                                    transition={{ duration: 0.18 }}
                                    className="flex items-center"
                                >
                                    {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
                                </motion.span>
                            </AnimatePresence>
                            <span className="hidden xl:inline text-[11px] font-black uppercase tracking-wider">
                                {isDarkMode ? 'Light' : 'Dark'}
                            </span>
                        </motion.button>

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
                                className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 p-1 flex items-center justify-center overflow-hidden border-2 border-slate-200 dark:border-slate-700 cursor-pointer hover:border-[#42A5F5] transition-colors shadow-sm"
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

                {/* --- SWAPPING MIDDLE CONTENT AREA --- */}
                <main
                    ref={contentScrollRef}
                    className="admin-outlet-stage flex-1 overflow-y-auto overflow-x-hidden dashboard-smooth-scroll relative"
                >
                    {children}
                </main>
            </div>

            {/* --- LOGOUT CONFIRMATION MODAL --- */}
            <AnimatePresence>
                {showLogoutModal && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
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
        </div>
    );
};

// Role-Safe Wrapper: Admin ke liye persistent shell, baaki roles ke liye normal <main>
const AdminLayout = ({ isAdmin, fallbackClassName, onSupportClick, children }) => {
    if (!isAdmin) {
        return <main className={fallbackClassName}>{children}</main>;
    }
    return <AdminShell onSupportClick={onSupportClick}>{children}</AdminShell>;
};

export default AdminLayout;