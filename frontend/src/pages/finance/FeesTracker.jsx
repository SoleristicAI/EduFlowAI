import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Search, ChevronRight, Users, GraduationCap, ArrowLeft, Layers,
    ChevronDown, RefreshCw, ShieldCheck, History, CheckCircle2,
    AlertCircle, IndianRupee, Bus, Phone, FileText, Loader2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../../api';

const sortGrades = (list = []) => {
    const getVal = (g) => {
        const s = String(g || '').toUpperCase().trim();
        if (s.includes('NUR')) return -3;
        if (s.includes('LKG')) return -2;
        if (s.includes('UKG')) return -1;
        if (s.includes('PREP')) return 0;
        const m = s.match(/\d+/);
        return m ? parseInt(m[0], 10) : 999;
    };
    return [...list].sort((a, b) => getVal(a) - getVal(b) || String(a).localeCompare(String(b)));
};

const FeesTracker = () => {
    const navigate = useNavigate();
    const sessionRef = useRef(null);

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    const [activeSession, setActiveSession] = useState('');
    const [latestSession, setLatestSession] = useState('');
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionOpen, setIsSessionOpen] = useState(false);

    const [classes, setClasses] = useState([]);
    const [selectedClass, setSelectedClass] = useState('');
    const [students, setStudents] = useState([]);
    const [duesInfo, setDuesInfo] = useState({ totalClassPending: 0, defaultersCount: 0, duesMap: {} });

    const [loadingClasses, setLoadingClasses] = useState(true);
    const [loadingStudents, setLoadingStudents] = useState(false);

    const [search, setSearch] = useState('');
    const [duesFilter, setDuesFilter] = useState('ALL'); // 'ALL' | 'PENDING' | 'CLEARED'
    const [isMobileClassOpen, setIsMobileClassOpen] = useState(false);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    useEffect(() => {
        const handleOutside = (e) => {
            if (sessionRef.current && !sessionRef.current.contains(e.target)) {
                setIsSessionOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    const isViewingActiveSession = !activeSession || !latestSession || activeSession === latestSession;

    const loadClassStudents = async (grade, sessionParam, isCurrentSess) => {
        if (!grade) {
            setStudents([]);
            setDuesInfo({ totalClassPending: 0, defaultersCount: 0, duesMap: {} });
            return;
        }
        setLoadingStudents(true);
        setSelectedClass(grade);
        setIsMobileClassOpen(false);
        setDuesFilter('ALL');

        try {
            const sessQuery = sessionParam ? `?session=${encodeURIComponent(sessionParam)}` : '';
            const requests = [
                API.get(`/fees/tracker/students/${encodeURIComponent(grade)}${sessQuery}`)
            ];

            // Fetch live pending dues map only when viewing the current active session
            if (isCurrentSess) {
                requests.push(
                    API.get(`/fees/admin/class-dues-summary/${encodeURIComponent(grade)}`)
                        .catch(() => ({ data: { totalClassPending: 0, defaultersCount: 0, duesMap: {} } }))
                );
            }

            const [stuRes, duesRes] = await Promise.all(requests);
            const sortedStudents = [...(stuRes.data || [])].sort((a, b) =>
                String(a.name || '').localeCompare(String(b.name || ''))
            );
            setStudents(sortedStudents);

            if (isCurrentSess && duesRes?.data) {
                setDuesInfo({
                    totalClassPending: Number(duesRes.data.totalClassPending) || 0,
                    defaultersCount: Number(duesRes.data.defaultersCount) || 0,
                    duesMap: duesRes.data.duesMap || {}
                });
            } else {
                setDuesInfo({ totalClassPending: 0, defaultersCount: 0, duesMap: {} });
            }
        } catch (err) {
            console.error('Failed to load class students', err);
            setStudents([]);
            setDuesInfo({ totalClassPending: 0, defaultersCount: 0, duesMap: {} });
        } finally {
            setLoadingStudents(false);
        }
    };

    const loadTrackerForSession = async (sessionParam = null, currentActiveRef = null) => {
        setLoadingClasses(true);
        try {
            let targetSess = sessionParam;
            let currActive = currentActiveRef || latestSession;

            if (!targetSess) {
                const { data: sData } = await API.get('/users/general/session-info');
                targetSess = sData.activeSession;
                currActive = sData.activeSession;
                setActiveSession(targetSess);
                setLatestSession(currActive);
                setAvailableSessions(sData.allAvailableSessions || [targetSess]);
            }

            const { data: clsList } = await API.get(
                `/fees/tracker/classes?session=${encodeURIComponent(targetSess)}`
            );
            const sortedClasses = sortGrades(clsList || []);
            setClasses(sortedClasses);

            const nextClass = sortedClasses.includes(selectedClass)
                ? selectedClass
                : (sortedClasses[0] || '');

            const isCurr = targetSess === currActive;
            if (nextClass) {
                await loadClassStudents(nextClass, targetSess, isCurr);
            } else {
                setSelectedClass('');
                setStudents([]);
                setDuesInfo({ totalClassPending: 0, defaultersCount: 0, duesMap: {} });
            }
        } catch (err) {
            console.error('Tracker init error', err);
        } finally {
            setLoadingClasses(false);
        }
    };

    useEffect(() => {
        loadTrackerForSession();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const filteredStudents = useMemo(() => {
        const q = search.trim().toLowerCase();
        return students.filter((s) => {
            const stuDue = duesInfo.duesMap[s._id]?.totalPending || 0;
            const matchFilter =
                !isViewingActiveSession || duesFilter === 'ALL'
                    ? true
                    : duesFilter === 'PENDING'
                        ? stuDue > 0
                        : stuDue <= 0;

            const matchSearch =
                !q ||
                String(s.name || '').toLowerCase().includes(q) ||
                String(s.enrollmentNo || '').toLowerCase().includes(q) ||
                String(s.admissionNo || '').toLowerCase().includes(q) ||
                String(s.phone || '').toLowerCase().includes(q);

            return matchFilter && matchSearch;
        });
    }, [students, search, duesFilter, duesInfo, isViewingActiveSession]);

    const clearedCount = Math.max(0, students.length - (duesInfo.defaultersCount || 0));
    const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

    return (
        <div
            className={`min-h-screen bg-[#F1F5F9] text-slate-800 pb-28 font-sans italic overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}
        >
            {/* FULL-WIDTH CURVED BLUE HEADER */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-visible">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50 rounded-b-[4rem]" />

                <div className="w-full flex flex-wrap justify-between items-center gap-4 relative z-40">
                    {/* Back */}
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    {/* Title */}
                    <div className="text-center flex-1 min-w-[200px]">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Fees Tracker
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1 not-italic flex items-center justify-center gap-1.5">
                            <ShieldCheck size={13} />
                            {isAdmin ? 'Admin Ledger Directory' : 'Finance Ledger Directory'} • Session {activeSession || ''}
                        </p>
                    </div>

                    {/* Session Dropdown + Refresh */}
                    <div className="flex items-center gap-2.5 not-italic" ref={sessionRef}>
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setIsSessionOpen(!isSessionOpen)}
                                className="flex items-center gap-2 px-4 py-3 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-white text-xs font-black uppercase tracking-wider transition-all active:scale-95"
                            >
                                <History size={15} />
                                <span>{activeSession || 'Session'}</span>
                                <ChevronDown size={15} className={`transition-transform ${isSessionOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isSessionOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        className="absolute top-full right-0 mt-2 w-44 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-[200]"
                                    >
                                        {availableSessions.map((sess) => (
                                            <button
                                                key={sess}
                                                type="button"
                                                onClick={() => {
                                                    setActiveSession(sess);
                                                    setIsSessionOpen(false);
                                                    loadTrackerForSession(sess, latestSession);
                                                }}
                                                className={`w-full px-4 py-3 text-left text-xs font-black flex items-center justify-between transition-all ${
                                                    activeSession === sess
                                                        ? 'bg-[#42A5F5] text-white'
                                                        : 'text-slate-700 hover:bg-blue-50'
                                                }`}
                                            >
                                                <span>{sess}</span>
                                                {activeSession === sess && <CheckCircle2 size={14} />}
                                            </button>
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        <button
                            type="button"
                            onClick={() => loadTrackerForSession(activeSession, latestSession)}
                            disabled={loadingClasses || loadingStudents}
                            title="Refresh Directory"
                            className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                        >
                            <RefreshCw size={20} className={loadingClasses || loadingStudents ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>
            </div>

            {/* FULL-WIDTH MAIN CONTENT */}
            <div className="w-full px-4 md:px-10 -mt-12 relative z-20 space-y-6 not-italic">

                {/* 4-CARD KPI SUMMARY STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5]">
                            <Layers size={22} />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Selected Class</p>
                            <p className="text-2xl font-black text-slate-800">
                                {selectedClass ? `Class ${selectedClass}` : 'None'}
                            </p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-indigo-50 text-indigo-600">
                            <Users size={22} />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Students Listed</p>
                            <p className="text-2xl font-black text-slate-800">{students.length}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-rose-50 text-rose-500">
                            <AlertCircle size={22} />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                {isViewingActiveSession ? 'Pending / Cleared' : 'Archive Mode'}
                            </p>
                            {isViewingActiveSession ? (
                                <p className="text-2xl font-black text-slate-800">
                                    <span className="text-rose-500">{duesInfo.defaultersCount}</span>
                                    <span className="text-slate-300 mx-1.5">/</span>
                                    <span className="text-emerald-600">{clearedCount}</span>
                                </p>
                            ) : (
                                <p className="text-sm font-black text-amber-600 mt-1">Past Ledger View</p>
                            )}
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-amber-50 text-amber-600">
                            <IndianRupee size={22} />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Class Pending Total</p>
                            <p className={`text-2xl font-black ${duesInfo.totalClassPending > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                {isViewingActiveSession ? formatMoney(duesInfo.totalClassPending) : 'Archived'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* MAIN 12-COLUMN DESKTOP WORKSPACE */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT SIDEBAR (3 COLS ON DESKTOP): CLASS DIRECTORY */}
                    <div className="lg:col-span-3 lg:sticky lg:top-6">
                        {/* Mobile / Tablet Dropdown */}
                        <div className="lg:hidden bg-white p-5 rounded-[2rem] border border-slate-200/80 shadow-sm">
                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-2 block">
                                Select Class ({classes.length})
                            </label>
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setIsMobileClassOpen(!isMobileClassOpen)}
                                    className="w-full px-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-black text-slate-800 flex items-center justify-between"
                                >
                                    <span>{selectedClass ? `Class ${selectedClass}` : 'Choose Class'}</span>
                                    <ChevronDown size={18} className={`text-[#42A5F5] transition-transform ${isMobileClassOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {isMobileClassOpen && (
                                    <div className="absolute left-0 right-0 mt-2 bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-64 overflow-y-auto p-1.5 z-50">
                                        {classes.map((cls) => (
                                            <button
                                                key={cls}
                                                type="button"
                                                onClick={() => loadClassStudents(cls, activeSession, isViewingActiveSession)}
                                                className={`w-full px-4 py-3 rounded-xl text-left text-sm font-bold flex items-center justify-between ${
                                                    selectedClass === cls ? 'bg-blue-50 text-[#1E6FD9]' : 'text-slate-700 hover:bg-slate-50'
                                                }`}
                                            >
                                                <span>Class {cls}</span>
                                                {selectedClass === cls && <CheckCircle2 size={15} />}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Desktop Vertical Class List */}
                        <div className="hidden lg:block bg-white p-5 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-3">
                            <div className="flex items-center justify-between px-2 pb-2 border-b border-slate-100">
                                <h2 className="text-xs font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                                    <Layers size={14} className="text-[#42A5F5]" /> Classes
                                </h2>
                                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1E6FD9] text-[10px] font-black">
                                    {classes.length}
                                </span>
                            </div>

                            {loadingClasses ? (
                                <div className="py-10 flex justify-center">
                                    <Loader2 size={24} className="text-[#42A5F5] animate-spin" />
                                </div>
                            ) : classes.length === 0 ? (
                                <p className="text-xs font-bold text-slate-400 text-center py-6">
                                    No classes found
                                </p>
                            ) : (
                                <div className="space-y-1.5 max-h-[62vh] overflow-y-auto pr-1">
                                    {classes.map((cls) => {
                                        const active = selectedClass === cls;
                                        return (
                                            <button
                                                key={cls}
                                                type="button"
                                                onClick={() => loadClassStudents(cls, activeSession, isViewingActiveSession)}
                                                className={`w-full px-4 py-3 rounded-2xl text-left text-sm font-black flex items-center justify-between transition-all active:scale-[0.98] ${
                                                    active
                                                        ? 'bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white shadow-md shadow-blue-500/20'
                                                        : 'bg-slate-50 text-slate-700 hover:bg-blue-50/70 hover:text-[#1E6FD9]'
                                                }`}
                                            >
                                                <span>Class {cls}</span>
                                                <ChevronRight size={16} className={active ? 'text-white' : 'text-slate-300'} />
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* RIGHT WORKSPACE (9 COLS ON DESKTOP): SEARCH + STUDENT CARDS GRID */}
                    <div className="lg:col-span-9 space-y-5">

                        {/* SEARCH & FILTER BAR */}
                        <div className="bg-white p-4 md:p-5 rounded-[2rem] border border-slate-200/80 shadow-sm flex flex-col md:flex-row items-stretch md:items-center gap-3">
                            <div className="relative flex-1">
                                <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Search student by name, enrollment no., admission no. or phone..."
                                    className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                />
                            </div>

                            {isViewingActiveSession && (
                                <div className="flex items-center gap-1.5 bg-slate-50 p-1.5 rounded-xl border border-slate-200/80 shrink-0">
                                    {[
                                        { id: 'ALL', label: `All (${students.length})` },
                                        { id: 'PENDING', label: `Pending (${duesInfo.defaultersCount})` },
                                        { id: 'CLEARED', label: `Cleared (${clearedCount})` }
                                    ].map((f) => (
                                        <button
                                            key={f.id}
                                            type="button"
                                            onClick={() => setDuesFilter(f.id)}
                                            className={`px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all ${
                                                duesFilter === f.id
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'text-slate-500 hover:bg-white'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* STUDENT LIST / GRID */}
                        {loadingStudents ? (
                            <div className="bg-white rounded-[2.25rem] py-20 border border-slate-200/80 flex flex-col items-center gap-3">
                                <Loader2 size={32} className="text-[#42A5F5] animate-spin" />
                                <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                                    Loading Class {selectedClass} Records...
                                </p>
                            </div>
                        ) : !selectedClass ? (
                            <div className="bg-white rounded-[2.25rem] p-16 border border-dashed border-slate-300 text-center space-y-3">
                                <GraduationCap size={48} className="mx-auto text-blue-200" />
                                <h3 className="text-lg font-black text-slate-700">Select a Class to Track Student Fees</h3>
                                <p className="text-xs font-semibold text-slate-400">
                                    Pick any class from the left directory to inspect pending balances and open full ledgers.
                                </p>
                            </div>
                        ) : filteredStudents.length === 0 ? (
                            <div className="bg-white rounded-[2.25rem] p-16 border border-dashed border-slate-300 text-center space-y-2">
                                <Users size={42} className="mx-auto text-slate-300" />
                                <h3 className="text-base font-black text-slate-600">No Matching Students Found</h3>
                                <p className="text-xs font-semibold text-slate-400">
                                    Try clearing the search query or switching the dues filter.
                                </p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                {filteredStudents.map((s) => {
                                    const dueObj = duesInfo.duesMap[s._id];
                                    const totalPending = Number(dueObj?.totalPending) || 0;
                                    const hasDue = isViewingActiveSession && totalPending > 0;

                                    return (
                                        <motion.div
                                            key={s._id}
                                            initial={{ opacity: 0, y: 8 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            onClick={() => navigate(`/finance/student-ledger/${s._id}`)}
                                            className="bg-white p-5 rounded-[2rem] border border-slate-200/80 hover:border-[#42A5F5] shadow-sm hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between gap-4"
                                        >
                                            {/* Top Row: Identity + Dues Pill */}
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="flex items-center gap-3.5 min-w-0">
                                                    <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5] group-hover:bg-[#42A5F5] group-hover:text-white transition-colors shrink-0">
                                                        <GraduationCap size={22} />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <h3 className="text-base font-black text-slate-800 group-hover:text-[#1E6FD9] transition-colors truncate capitalize">
                                                            {s.name}
                                                        </h3>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mt-0.5 truncate">
                                                            Adm: {s.admissionNo || 'N/A'} • ID: {s.enrollmentNo || 'N/A'}
                                                        </p>
                                                        {s.phone && (
                                                            <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1 mt-1">
                                                                <Phone size={11} className="text-[#42A5F5]" /> {s.phone}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                {isViewingActiveSession && (
                                                    <div className="text-right shrink-0">
                                                        {hasDue ? (
                                                            <span className="inline-block px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-black">
                                                                {formatMoney(totalPending)} Due
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-black uppercase">
                                                                <CheckCircle2 size={13} /> Cleared
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Breakdown Mini-Tags (Only if pending) */}
                                            {hasDue && dueObj && (
                                                <div className="flex flex-wrap gap-1.5 text-[10px] font-black">
                                                    {dueObj.academicPending > 0 && (
                                                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600">
                                                            Academic: {formatMoney(dueObj.academicPending)}
                                                        </span>
                                                    )}
                                                    {dueObj.extraChargesPending > 0 && (
                                                        <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-600">
                                                            Fines: {formatMoney(dueObj.extraChargesPending)}
                                                        </span>
                                                    )}
                                                    {dueObj.transportPending > 0 && (
                                                        <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700">
                                                            Bus: {formatMoney(dueObj.transportPending)}
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {/* Bottom Quick Action Row */}
                                            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            navigate(`/finance/student-ledger/${s._id}`);
                                                        }}
                                                        className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-[#42A5F5] text-[#1E6FD9] hover:text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                                    >
                                                        <FileText size={13} /> Academic Ledger
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            navigate(`/finance/transport-ledger/${s._id}`);
                                                        }}
                                                        className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-500 text-amber-700 hover:text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                                    >
                                                        <Bus size={13} /> Bus
                                                    </button>
                                                </div>
                                                <ChevronRight size={18} className="text-slate-300 group-hover:text-[#42A5F5] transition-colors" />
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                </div>
            </div>
        </div>
    );
};

export default FeesTracker;