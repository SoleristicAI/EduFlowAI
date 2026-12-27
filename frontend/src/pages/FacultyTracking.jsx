import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Search, BookOpen, ChevronRight, Hash,
    Users, Sparkles, Radio, Clock, CheckCircle2, Filter
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Loader from '../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const parseTimeToMinutes = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
    const [time, modifier] = timeStr.trim().toUpperCase().split(' ');
    let [hours, minutes] = time.split(':').map(Number);
    if (modifier === 'PM' && hours !== 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return hours * 60 + (minutes || 0);
};

const FacultyTracking = () => {
    const navigate = useNavigate();
    const [teachers, setTeachers] = useState([]);
    const [todaySchedule, setTodaySchedule] = useState({});
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'live' | 'free'
    const [subjectFilter, setSubjectFilter] = useState('ALL');
    const [nowMins, setNowMins] = useState(() => {
        const d = new Date();
        return d.getHours() * 60 + d.getMinutes();
    });

    const todayName = WEEKDAYS[new Date().getDay()];
    const isSunday = todayName === 'Sunday';

    // Keep live clock updated every 60 seconds
    useEffect(() => {
        const timer = setInterval(() => {
            const d = new Date();
            setNowMins(d.getHours() * 60 + d.getMinutes());
        }, 60000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        const fetchAll = async () => {
            try {
                setLoading(true);
                const requests = [API.get('/timetable/teachers-list')];
                if (!isSunday) {
                    requests.push(API.get(`/timetable/school/day/${todayName}`).catch(() => ({ data: {} })));
                }
                const [teachersRes, dayRes] = await Promise.all(requests);
                setTeachers(Array.isArray(teachersRes.data) ? teachersRes.data : []);
                setTodaySchedule(dayRes?.data || {});
            } catch (err) {
                console.error('Faculty Tracking Load Error:', err);
            } finally {
                setLoading(false);
            }
        };
        fetchAll();
    }, [todayName, isSunday]);

    // Build live status & today's period count per teacher
    const facultyWithLiveStatus = useMemo(() => {
        const map = {}; // empId -> { todayPeriods: [], activeSlot: null, nextSlot: null }

        Object.keys(todaySchedule).forEach((grade) => {
            (todaySchedule[grade] || []).forEach((p) => {
                if (!p.teacherEmpId || p.teacherEmpId === 'BREAK') return;
                if (!map[p.teacherEmpId]) {
                    map[p.teacherEmpId] = { todayPeriods: [], activeSlot: null, nextSlot: null };
                }
                const startM = parseTimeToMinutes(p.startTime);
                const endM = parseTimeToMinutes(p.endTime);
                const slot = { ...p, grade, startM, endM };
                map[p.teacherEmpId].todayPeriods.push(slot);

                if (!isSunday && startM > 0 && endM > 0 && nowMins >= startM && nowMins < endM) {
                    map[p.teacherEmpId].activeSlot = slot;
                }
            });
        });

        // Sort each teacher's periods and find upcoming slot
        Object.values(map).forEach((entry) => {
            entry.todayPeriods.sort((a, b) => a.startM - b.startM);
            entry.nextSlot = entry.todayPeriods.find((s) => s.startM > nowMins) || null;
        });

        return teachers.map((t) => {
            const info = map[t.employeeId] || { todayPeriods: [], activeSlot: null, nextSlot: null };
            const arrangementCount = info.todayPeriods.filter((s) => s.isArrangement).length;
            return {
                ...t,
                subjects: Array.isArray(t.subjects) ? t.subjects : [],
                todayCount: info.todayPeriods.length,
                arrangementCount,
                activeSlot: info.activeSlot,
                nextSlot: info.nextSlot,
                isLive: Boolean(info.activeSlot)
            };
        });
    }, [teachers, todaySchedule, nowMins, isSunday]);

    const allSubjects = useMemo(() => {
        const set = new Set();
        teachers.forEach((t) => (t.subjects || []).forEach((s) => s && set.add(s.trim())));
        return Array.from(set).sort();
    }, [teachers]);

    const stats = useMemo(() => {
        const liveCount = facultyWithLiveStatus.filter((t) => t.isLive).length;
        const totalTodaySlots = facultyWithLiveStatus.reduce((acc, t) => acc + t.todayCount, 0);
        return {
            total: facultyWithLiveStatus.length,
            liveCount,
            freeCount: Math.max(0, facultyWithLiveStatus.length - liveCount),
            totalTodaySlots
        };
    }, [facultyWithLiveStatus]);

    const filteredTeachers = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return facultyWithLiveStatus
            .filter((t) => {
                if (statusFilter === 'live' && !t.isLive) return false;
                if (statusFilter === 'free' && t.isLive) return false;
                if (subjectFilter !== 'ALL' && !t.subjects.some((s) => s.trim().toLowerCase() === subjectFilter.toLowerCase())) {
                    return false;
                }
                if (!q) return true;
                return (
                    (t.name || '').toLowerCase().includes(q) ||
                    (t.employeeId || '').toLowerCase().includes(q) ||
                    t.subjects.some((s) => s.toLowerCase().includes(q))
                );
            })
            .sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.todayCount - a.todayCount);
    }, [facultyWithLiveStatus, searchTerm, statusFilter, subjectFilter]);

    if (loading) return <Loader />;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {/* ==================== EXECUTIVE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <div className="max-w-6xl mx-auto relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                <Sparkles size={11} /> Live Faculty Schedule Radar
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                Faculty Timetables
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                {isSunday
                                    ? 'Sunday Weekly Off — Click any teacher to inspect their Mon–Sat schedule'
                                    : `Live campus tracking for ${todayName} • Tap any teacher for full weekly matrix`}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 self-start md:self-auto">
                        <span className="px-4 py-2 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 text-xs font-black uppercase tracking-wider flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${isSunday ? 'bg-amber-300' : 'bg-emerald-300 animate-pulse'}`} />
                            {todayName}
                        </span>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">

                {/* 1. LIVE KPI STRIP */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Faculty</p>
                            <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{stats.total}</p>
                        </div>
                        <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                            <Users size={20} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">In Class Now</p>
                            <p className="text-2xl font-black text-emerald-500 mt-1">{isSunday ? 0 : stats.liveCount}</p>
                        </div>
                        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500">
                            <Radio size={20} className={!isSunday && stats.liveCount > 0 ? 'animate-pulse' : ''} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Free Right Now</p>
                            <p className="text-2xl font-black text-[#42A5F5] mt-1">{stats.freeCount}</p>
                        </div>
                        <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500">
                            <CheckCircle2 size={20} />
                        </div>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Today's Periods</p>
                            <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{stats.totalTodaySlots}</p>
                        </div>
                        <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-500">
                            <Clock size={20} />
                        </div>
                    </div>
                </div>

                {/* 2. SEARCH + FILTER CONTROL BAR */}
                <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="relative flex-1">
                        <Search className="text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" size={17} />
                        <input
                            type="text"
                            placeholder="Search by teacher name, EMP ID, or subject..."
                            className="w-full bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700/80 rounded-2xl pl-11 pr-4 py-3 text-sm font-bold text-slate-700 dark:text-white placeholder-slate-400 outline-none focus:border-[#42A5F5]"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        {/* Status Filter Pills */}
                        <div className="bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl flex gap-1">
                            {[
                                { id: 'all', label: 'All' },
                                { id: 'live', label: 'In Class' },
                                { id: 'free', label: 'Free Now' }
                            ].map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setStatusFilter(tab.id)}
                                    className={`px-3.5 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                                        statusFilter === tab.id
                                            ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        {/* Subject Dropdown Filter */}
                        {allSubjects.length > 0 && (
                            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700/80 rounded-xl px-3 py-2">
                                <Filter size={13} className="text-slate-400" />
                                <select
                                    value={subjectFilter}
                                    onChange={(e) => setSubjectFilter(e.target.value)}
                                    className="bg-transparent text-xs font-black text-slate-700 dark:text-slate-200 outline-none"
                                >
                                    <option value="ALL">All Subjects</option>
                                    {allSubjects.map((sub) => (
                                        <option key={sub} value={sub}>{sub}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>
                </div>

                {/* 3. FACULTY DIRECTORY CARDS */}
                {filteredTeachers.length === 0 ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-16 text-center">
                        <Users size={44} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                        <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                            No faculty members matched your filter
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <AnimatePresence mode="popLayout">
                            {filteredTeachers.map((teacher, idx) => {
                                const initials = (teacher.name || 'T')
                                    .split(' ')
                                    .map((w) => w[0])
                                    .join('')
                                    .toUpperCase()
                                    .substring(0, 2);

                                return (
                                    <motion.div
                                        layout
                                        initial={{ opacity: 0, y: 12 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.96 }}
                                        transition={{ delay: Math.min(idx * 0.025, 0.25) }}
                                        key={teacher.employeeId}
                                        onClick={() =>
                                            navigate(`/admin/faculty-schedule/${teacher.employeeId}`, {
                                                state: { teacher }
                                            })
                                        }
                                        className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all cursor-pointer group flex flex-col justify-between gap-4 ${
                                            teacher.isLive
                                                ? 'border-emerald-300 dark:border-emerald-500/40 ring-1 ring-emerald-500/15'
                                                : 'border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex items-center gap-3.5 min-w-0">
                                                <div className={`w-13 h-13 w-12 h-12 rounded-2xl flex items-center justify-center font-black text-base shrink-0 transition-colors ${
                                                    teacher.isLive
                                                        ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/25'
                                                        : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] group-hover:bg-[#42A5F5] group-hover:text-white'
                                                }`}>
                                                    {initials}
                                                </div>
                                                <div className="min-w-0">
                                                    <h3 className="text-[15px] font-black text-slate-800 dark:text-white capitalize truncate group-hover:text-[#42A5F5] transition-colors">
                                                        {teacher.name}
                                                    </h3>
                                                    <p className="text-[11px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1 mt-0.5">
                                                        <Hash size={11} /> {teacher.employeeId}
                                                    </p>
                                                </div>
                                            </div>

                                            {/* Live Status Pill */}
                                            {!isSunday && (
                                                teacher.isLive ? (
                                                    <span className={`px-2.5 py-1 rounded-xl border text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 ${
                                                        teacher.activeSlot.isArrangement
                                                            ? 'bg-purple-50 dark:bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-200 dark:border-purple-500/30'
                                                            : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                                                    }`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full animate-ping ${teacher.activeSlot.isArrangement ? 'bg-purple-500' : 'bg-emerald-500'}`} />
                                                        In {teacher.activeSlot.grade}{teacher.activeSlot.isArrangement ? ' • Sub' : ''}
                                                    </span>
                                                ) : (
                                                    <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-black uppercase tracking-wider shrink-0">
                                                        Free
                                                    </span>
                                                )
                                            )}
                                        </div>

                                        {/* Subject Tags */}
                                        <div className="flex flex-wrap gap-1.5">
                                            {teacher.subjects.length > 0 ? (
                                                teacher.subjects.slice(0, 3).map((sub, sIdx) => (
                                                    <span
                                                        key={sIdx}
                                                        className="px-2.5 py-1 rounded-lg bg-blue-50/70 dark:bg-blue-500/10 text-[#42A5F5] text-[10px] font-black uppercase tracking-wider flex items-center gap-1"
                                                    >
                                                        <BookOpen size={10} /> {sub}
                                                    </span>
                                                ))
                                            ) : (
                                                <span className="text-[11px] font-semibold text-slate-400">No subjects assigned</span>
                                            )}
                                            {teacher.subjects.length > 3 && (
                                                <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px] font-black">
                                                    +{teacher.subjects.length - 3}
                                                </span>
                                            )}
                                        </div>

                                        {/* Bottom Meta Bar */}
                                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                                                {teacher.isLive ? (
                                                    <span className={`font-black ${teacher.activeSlot.isArrangement ? 'text-purple-600 dark:text-purple-300' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                                        {teacher.activeSlot.isArrangement
                                                            ? `Arrangement (${teacher.activeSlot.subject}) • For ${teacher.activeSlot.originalTeacherName || 'Absent'}`
                                                            : `${teacher.activeSlot.subject} • till ${teacher.activeSlot.endTime}`}
                                                    </span>
                                                ) : teacher.nextSlot ? (
                                                    <span>
                                                        Next: <strong className="text-slate-700 dark:text-slate-200">{teacher.nextSlot.grade}</strong> at {teacher.nextSlot.startTime}
                                                        {teacher.nextSlot.isArrangement ? ' (Sub)' : ''}
                                                    </span>
                                                ) : (
                                                    <span>
                                                        {isSunday
                                                            ? 'View Mon–Sat matrix'
                                                            : `${teacher.todayCount} period(s) today${teacher.arrangementCount > 0 ? ` • ${teacher.arrangementCount} Sub` : ''}`}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-400 group-hover:bg-[#42A5F5] group-hover:text-white transition-all shrink-0">
                                                <ChevronRight size={15} />
                                            </div>
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </AnimatePresence>
                    </div>
                )}
            </div>
        </div>
    );
};

export default FacultyTracking;