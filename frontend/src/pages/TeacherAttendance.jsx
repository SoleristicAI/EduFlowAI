import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
    ArrowLeft, CheckCircle2, XCircle, Clock, Save, Calendar, RefreshCcw,
    AlertCircle, FileText, Lock, Search, CheckCheck, ChevronLeft, ChevronRight,
    Users, Sparkles
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';
import Loader from '../components/Loader';
import { AnimatePresence, motion } from 'framer-motion';

const getLocalDate = (date = new Date()) => {
    const d = new Date(date);
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const dy = String(d.getDate()).padStart(2, '0');
    return `${yr}-${mo}-${dy}`;
};

const shiftDateStr = (dateStr, deltaDays) => {
    const d = new Date(`${dateStr}T00:00:00`);
    d.setDate(d.getDate() + deltaDays);
    return getLocalDate(d);
};

const TeacherAttendance = ({ user }) => {
    const navigate = useNavigate();
    const dateRef = useRef(null);

    const today = getLocalDate();
    const [assignedClass, setAssignedClass] = useState(user?.assignedClass || null);
    const [selectedGrade, setSelectedGrade] = useState(user?.assignedClass || '');
    const [availableClasses, setAvailableClasses] = useState([]);
    const [canProxy, setCanProxy] = useState(false);
    const [isProxyMode, setIsProxyMode] = useState(false);
    const [sessionStartDate, setSessionStartDate] = useState(null);
    const [selectedDate, setSelectedDate] = useState(today);
    const [viewDate, setViewDate] = useState(new Date());
    const [isDateOpen, setIsDateOpen] = useState(false);

    const [students, setStudents] = useState([]);
    const [savedSnapshot, setSavedSnapshot] = useState('');
    const [isUpdateMode, setIsUpdateMode] = useState(false);
    const [loading, setLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [showToast, setShowToast] = useState(false);
    const [toastMsg, setToastMsg] = useState('');

    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | Present | Late | Absent | On Leave
    const [pendingCount, setPendingCount] = useState(0);

    const [offDayInfo, setOffDayInfo] = useState({
        isOffDay: false,
        type: null,
        title: '',
        reason: ''
    });
    const [blockedDatesMap, setBlockedDatesMap] = useState({});

    const isSundaySelected = new Date(`${selectedDate}T00:00:00`).getDay() === 0;
    const activeOffDay = offDayInfo.isOffDay
        ? offDayInfo
        : (isSundaySelected
            ? {
                isOffDay: true,
                type: 'Sunday',
                title: 'Sunday — Weekly Off',
                reason: 'School is closed on Sunday. Attendance cannot be marked.'
            }
            : { isOffDay: false, type: null, title: '', reason: '' });
    const isFutureDate = selectedDate > today;
    const isLockedDay = isFutureDate || activeOffDay.isOffDay;
    const sessionStartStr = sessionStartDate ? getLocalDate(sessionStartDate) : null;

    const serializeStatuses = (list) =>
        list.map((s) => `${s.id}:${s.onLeave ? 'On Leave' : s.status}`).join('|');

    useEffect(() => {
        const fetchData = async () => {
            try {
                setLoading(true);
                const gradeQuery = selectedGrade ? `&grade=${encodeURIComponent(selectedGrade)}` : '';
                const { data: resp } = await API.get(`/attendance/my-students?date=${selectedDate}${gradeQuery}`);
                const resolvedClass = resp.assignedClass || assignedClass;
                if (resolvedClass && resolvedClass !== assignedClass) {
                    setAssignedClass(resolvedClass);
                }
                if (!selectedGrade && resolvedClass) {
                    setSelectedGrade(resolvedClass);
                }
                setAvailableClasses(Array.isArray(resp.availableClasses) ? resp.availableClasses : []);
                setCanProxy(Boolean(resp.canProxy));
                setIsProxyMode(Boolean(resp.isProxyMode));

                if (!resolvedClass) {
                    setLoading(false);
                    return;
                }

                const { data: existing } = await API.get(
                    `/attendance/view?grade=${encodeURIComponent(resolvedClass)}&date=${selectedDate}`
                );

                const stdList = [...(resp.students || [])].sort((a, b) =>
                    (a.enrollmentNo || '').localeCompare(b.enrollmentNo || '', undefined, {
                        numeric: true,
                        sensitivity: 'base'
                    })
                );

                setSessionStartDate(resp.sessionStartDate || null);

                if (resp.offDayInfo) {
                    setOffDayInfo(resp.offDayInfo);
                } else {
                    setOffDayInfo({ isOffDay: false, type: null, title: '', reason: '' });
                }

                if (Array.isArray(resp.blockedDates)) {
                    const map = {};
                    resp.blockedDates.forEach((b) => {
                        if (b?.date) map[b.date] = b;
                    });
                    setBlockedDatesMap(map);
                }

                let formattedData = [];
                if (existing && Array.isArray(existing.records) && existing.records.length > 0) {
                    formattedData = stdList.map((s) => {
                        const record = existing.records.find(
                            (r) => String(r.studentId || r.student) === String(s._id)
                        );
                        const isOnLeave = Boolean(s.onLeave || record?.onLeave || record?.status === 'On Leave');
                        return {
                            id: s._id,
                            name: s.name,
                            roll: s.enrollmentNo || 'N/A',
                            status: isOnLeave ? 'On Leave' : (record?.status || 'Present'),
                            onLeave: isOnLeave
                        };
                    });
                    setIsUpdateMode(true);
                    setSavedSnapshot(serializeStatuses(formattedData));
                } else {
                    formattedData = stdList.map((s) => ({
                        id: s._id,
                        name: s.name,
                        roll: s.enrollmentNo || 'N/A',
                        status: s.onLeave ? 'On Leave' : 'Present',
                        onLeave: Boolean(s.onLeave)
                    }));
                    setIsUpdateMode(false);
                    setSavedSnapshot('');
                }
                setStudents(formattedData);
            } catch (err) {
                if (err.response?.status === 404) {
                    setAssignedClass(null);
                }
                console.error('Fetch attendance error:', err);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [selectedDate, selectedGrade]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dateRef.current && !dateRef.current.contains(event.target)) {
                setIsDateOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        const fetchPendingCount = async () => {
            try {
                const { data } = await API.get('/leaves/pending-count');
                setPendingCount(Number(data?.count) || 0);
            } catch {
                console.error('Error fetching pending leave count');
            }
        };
        fetchPendingCount();
        const handleFocus = () => fetchPendingCount();
        window.addEventListener('focus', handleFocus);
        return () => window.removeEventListener('focus', handleFocus);
    }, []);

    const setStudentStatus = (id, nextStatus) => {
        setStudents((prev) =>
            prev.map((s) => (s.id === id && !s.onLeave ? { ...s, status: nextStatus } : s))
        );
    };

    const handleMarkAllPresent = () => {
        setStudents((prev) =>
            prev.map((s) => (s.onLeave ? s : { ...s, status: 'Present' }))
        );
    };

    const canGoPrev = !sessionStartStr || shiftDateStr(selectedDate, -1) >= sessionStartStr;
    const canGoNext = shiftDateStr(selectedDate, 1) <= today;

    const handleStepDate = (delta) => {
        const next = shiftDateStr(selectedDate, delta);
        if (next > today) return;
        if (sessionStartStr && next < sessionStartStr) return;
        setSelectedDate(next);
        setViewDate(new Date(`${next}T00:00:00`));
    };

    const counts = useMemo(() => {
        const present = students.filter((s) => s.status === 'Present').length;
        const late = students.filter((s) => s.status === 'Late').length;
        const absent = students.filter((s) => s.status === 'Absent').length;
        const onLeave = students.filter((s) => s.onLeave || s.status === 'On Leave').length;
        const attended = present + late;
        const working = attended + absent;
        const pct = working > 0 ? Math.round((attended / working) * 100) : 0;
        return { present, late, absent, onLeave, attended, pct };
    }, [students]);

    const hasUnsavedChanges = useMemo(() => {
        if (!isUpdateMode) return students.length > 0;
        return serializeStatuses(students) !== savedSnapshot;
    }, [students, savedSnapshot, isUpdateMode]);

    const filteredStudents = useMemo(() => {
        return students.filter((s) => {
            const matchSearch =
                s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                String(s.roll).toLowerCase().includes(searchQuery.toLowerCase());
            if (!matchSearch) return false;
            if (statusFilter === 'ALL') return true;
            if (statusFilter === 'On Leave') return s.onLeave || s.status === 'On Leave';
            return s.status === statusFilter;
        });
    }, [students, searchQuery, statusFilter]);

    const handleSubmit = async () => {
        if (students.length === 0 || isLockedDay) return;
        setIsSaving(true);
        try {
            const records = students.map((s) => ({
                studentId: s.id,
                name: s.name,
                status: s.onLeave ? 'On Leave' : s.status,
                onLeave: s.onLeave
            }));
            await API.post('/attendance/mark', {
                grade: assignedClass,
                date: selectedDate,
                records
            });
            setToastMsg(isUpdateMode ? 'Attendance updated successfully!' : 'Attendance marked successfully!');
            setIsUpdateMode(true);
            setSavedSnapshot(serializeStatuses(students));
            setShowToast(true);
        } catch (err) {
            alert(err.response?.data?.message || 'Submission failed!');
        } finally {
            setIsSaving(false);
        }
    };

    if (loading) return <Loader />;

    if (!assignedClass) {
        return (
            <div className="fixed inset-0 z-40 min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center text-center p-10 gap-4">
                <div className="p-5 rounded-3xl bg-blue-50 text-[#42A5F5]">
                    <Users size={36} />
                </div>
                <p className="text-slate-500 font-black text-lg uppercase italic tracking-wider leading-relaxed">
                    No class assigned to you! <br />
                    <span className="text-[#42A5F5] text-xs not-italic">Contact admin to assign you a class.</span>
                </p>
                <button
                    onClick={() => navigate(-1)}
                    className="px-6 py-3 rounded-2xl bg-[#42A5F5] text-white font-black text-xs uppercase shadow-md"
                >
                    Go Back
                </button>
            </div>
        );
    }

    const formattedSelectedDate = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });

    const isToday = selectedDate === today;

    return (
        <div className="fixed inset-0 z-40 min-h-screen bg-[#F4F7FB] pb-36 font-sans text-slate-800 overflow-x-hidden overflow-y-auto overscroll-none">
            {showToast && (
                <Toast
                    message={toastMsg}
                    type="success"
                    onClose={() => setShowToast(false)}
                />
            )}

            {/* =============================================================== */}
            {/* 1. CLEAN BLUE CURVED HEADER (NO CRAMMED CARDS INSIDE)           */}
            {/* =============================================================== */}
            <div className="bg-[#42A5F5] text-white px-6 pt-10 pb-28 rounded-b-[3.5rem] shadow-lg relative">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-500/40 to-transparent pointer-events-none rounded-b-[3.5rem]" />

                <div className="max-w-6xl mx-auto flex justify-between items-center relative z-10">
                    <button
                        onClick={() => navigate(-1)}
                        className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl active:scale-90 border border-white/20 text-white transition-all"
                        aria-label="Go Back"
                    >
                        <ArrowLeft size={22} />
                    </button>

                    <div className="text-center">
                        <h1 className="text-3xl sm:text-4xl font-black italic tracking-tight">
                            Class Attendance
                        </h1>
                        <p className="text-xs sm:text-sm font-bold text-blue-100 mt-1 tracking-wide">
                            Class {assignedClass} • {students.length} Students Enrolled
                        </p>
                    </div>

                    <div className="bg-white/20 p-3 rounded-2xl border border-white/20 text-white">
                        <Calendar size={22} />
                    </div>
                </div>
            </div>

            {/* =============================================================== */}
            {/* 2. MAIN WORKSPACE (CLEANLY OVERLAPPING BELOW BLUE HEADER)       */}
            {/* =============================================================== */}
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-18 relative z-20 space-y-5">

                {/* A. OVERVIEW, DATE NAVIGATOR & LIVE KPI CARD */}
                <div className={`bg-white rounded-[2.2rem] border border-[#DDE3EA] shadow-lg p-5 sm:p-6 space-y-5 relative ${isDateOpen ? 'z-30' : 'z-10'}`}>
                    {/* Top Row: Status + Date Switcher + Leave Requests */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <h2 className="text-lg sm:text-xl font-black text-slate-900 italic uppercase">
                                    Class {assignedClass} Register
                                </h2>
                                {canProxy && availableClasses.length > 1 && (
                                    <select
                                        value={selectedGrade || assignedClass || ''}
                                        onChange={(e) => setSelectedGrade(e.target.value)}
                                        className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-black text-[#1E6FD9] outline-none cursor-pointer"
                                    >
                                        {availableClasses.map((cls) => (
                                            <option key={cls} value={cls}>Class {cls}</option>
                                        ))}
                                    </select>
                                )}
                                {isProxyMode && (
                                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black uppercase">
                                        Register / Proxy Mode
                                    </span>
                                )}
                                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wide ${
                                    activeOffDay.isOffDay
                                        ? activeOffDay.type === 'PTM'
                                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : isUpdateMode
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${
                                        activeOffDay.isOffDay
                                            ? (activeOffDay.type === 'PTM' ? 'bg-purple-500' : 'bg-rose-500')
                                            : (isUpdateMode ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse')
                                    }`} />
                                    {activeOffDay.isOffDay
                                        ? `${activeOffDay.type} • Locked`
                                        : (isUpdateMode ? 'Saved • Edit Mode' : 'Not Marked Yet')}
                                </span>
                                {isToday && (
                                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1E6FD9] text-[10px] font-black uppercase">
                                        Today
                                    </span>
                                )}
                            </div>
                            <p className="text-xs font-semibold text-slate-400">
                                {formattedSelectedDate} • Tap P, L or A on any student card to mark instantly
                            </p>
                        </div>

                        {/* Right Controls: Date Stepper + Calendar + Leaves */}
                        <div className="flex flex-wrap items-center gap-2.5">
                            {/* Date Stepper Group */}
                            <div ref={dateRef} className="relative flex items-center bg-slate-50 border border-[#DDE3EA] rounded-2xl p-1">
                                <button
                                    type="button"
                                    disabled={!canGoPrev}
                                    onClick={() => handleStepDate(-1)}
                                    title="Previous Day"
                                    className="p-2 rounded-xl text-slate-600 hover:bg-white hover:text-[#42A5F5] disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                >
                                    <ChevronLeft size={16} />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setIsDateOpen(!isDateOpen)}
                                    className="px-3 py-1.5 rounded-xl hover:bg-white text-xs sm:text-sm font-black text-[#1E6FD9] flex items-center gap-2 transition-all"
                                >
                                    <Calendar size={14} />
                                    <span>
                                        {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-GB', {
                                            day: '2-digit',
                                            month: 'short',
                                            year: 'numeric'
                                        })}
                                    </span>
                                </button>

                                <button
                                    type="button"
                                    disabled={!canGoNext}
                                    onClick={() => handleStepDate(1)}
                                    title="Next Day"
                                    className="p-2 rounded-xl text-slate-600 hover:bg-white hover:text-[#42A5F5] disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                >
                                    <ChevronRight size={16} />
                                </button>

                                {/* Calendar Dropdown */}
                                <AnimatePresence>
                                    {isDateOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: 10, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: 10, scale: 0.96 }}
                                            className="absolute right-0 top-full mt-3 z-[120] bg-white border border-slate-200 rounded-3xl shadow-2xl p-5 w-72"
                                        >
                                            <div className="flex justify-between items-center mb-3">
                                                <button
                                                    type="button"
                                                    onClick={() => setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                                                    className="p-1.5 rounded-xl hover:bg-blue-50 text-[#42A5F5]"
                                                >
                                                    <ChevronLeft size={18} />
                                                </button>
                                                <span className="font-black text-sm text-slate-800">
                                                    {viewDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
                                                    className="p-1.5 rounded-xl hover:bg-blue-50 text-[#42A5F5]"
                                                >
                                                    <ChevronRight size={18} />
                                                </button>
                                            </div>

                                            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-400 mb-2">
                                                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                                                    <span key={d}>{d}</span>
                                                ))}
                                            </div>

                                            {(() => {
                                                const year = viewDate.getFullYear();
                                                const month = viewDate.getMonth();
                                                const firstDay = new Date(year, month, 1);
                                                const lastDate = new Date(year, month + 1, 0).getDate();
                                                let startDay = firstDay.getDay();
                                                startDay = startDay === 0 ? 6 : startDay - 1;

                                                const days = [];
                                                for (let i = 0; i < startDay; i++) {
                                                    days.push(<div key={`empty-${i}`} />);
                                                }
                                                for (let day = 1; day <= lastDate; day++) {
                                                    const tempDate = new Date(year, month, day);
                                                    const formatted = getLocalDate(tempDate);
                                                    const isSelected = formatted === selectedDate;
                                                    const isFuture = formatted > today;
                                                    const isPastSession = sessionStartStr && formatted < sessionStartStr;
                                                    const blockedEntry = blockedDatesMap[formatted] || null;
                                                    const isSunday = tempDate.getDay() === 0;
                                                    const isCalendarOff = isSunday || Boolean(blockedEntry);
                                                    const isDisabled = isFuture || isPastSession || isCalendarOff;

                                                    const dayTooltip = blockedEntry
                                                        ? `${blockedEntry.type}: ${blockedEntry.title}`
                                                        : isSunday
                                                            ? 'Sunday (Weekly Off)'
                                                            : '';

                                                    const offStyle = blockedEntry?.type === 'PTM'
                                                        ? 'bg-purple-100 text-purple-700 opacity-75 cursor-not-allowed'
                                                        : blockedEntry?.type === 'Holiday'
                                                            ? 'bg-rose-100 text-rose-600 opacity-75 cursor-not-allowed'
                                                            : isSunday
                                                                ? 'bg-slate-100 text-slate-400 opacity-60 cursor-not-allowed'
                                                                : isDisabled
                                                                    ? 'opacity-25 cursor-not-allowed'
                                                                    : 'hover:bg-blue-50';

                                                    days.push(
                                                        <button
                                                            key={day}
                                                            type="button"
                                                            disabled={isDisabled}
                                                            title={dayTooltip}
                                                            onClick={() => {
                                                                setSelectedDate(formatted);
                                                                setIsDateOpen(false);
                                                            }}
                                                            className={`h-8 rounded-xl text-xs font-black transition-all ${isSelected
                                                                ? 'bg-[#42A5F5] text-white shadow-sm'
                                                                : 'text-slate-700'
                                                                } ${!isSelected ? offStyle : ''}`}
                                                        >
                                                            {day}
                                                        </button>
                                                    );
                                                }
                                                return <div className="grid grid-cols-7 gap-1">{days}</div>;
                                            })()}

                                            <div className="flex items-center justify-center gap-3 mt-3 text-[10px] font-bold text-slate-400">
                                                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-200 inline-block" /> Holiday</span>
                                                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-purple-200 inline-block" /> PTM</span>
                                                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-slate-200 inline-block" /> Sun</span>
                                            </div>

                                            <div className="flex gap-2 mt-4 pt-3 border-t border-slate-100">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedDate(today);
                                                        setViewDate(new Date());
                                                        setIsDateOpen(false);
                                                    }}
                                                    className="flex-1 py-2 bg-blue-50 hover:bg-blue-100 text-[#1E6FD9] rounded-xl font-black uppercase text-[11px] transition-colors"
                                                >
                                                    Jump to Today
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setIsDateOpen(false)}
                                                    className="px-4 py-2 bg-slate-900 text-white rounded-xl font-black uppercase text-[11px]"
                                                >
                                                    Done
                                                </button>
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>

                            {/* Leave Requests Button */}
                            <button
                                type="button"
                                onClick={() => navigate('/teacher/leave-requests')}
                                className="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 rounded-2xl border border-amber-200 flex items-center gap-2 transition-all active:scale-95"
                            >
                                <FileText size={16} className="text-amber-600" />
                                <span className="text-xs font-black text-amber-900">Leave Requests</span>
                                <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black flex items-center justify-center ${pendingCount > 0 ? 'bg-rose-500 text-white' : 'bg-white text-slate-500'
                                    }`}>
                                    {pendingCount}
                                </span>
                            </button>

                            {/* Direct Top Submit / Update Button */}
                            {!isLockedDay && students.length > 0 && (
                                <button
                                    type="button"
                                    onClick={handleSubmit}
                                    disabled={isSaving}
                                    className={`px-5 py-2.5 rounded-2xl text-white font-black text-xs uppercase tracking-wider shadow-md flex items-center gap-2 active:scale-95 transition-all disabled:opacity-50 ${hasUnsavedChanges
                                        ? 'bg-[#42A5F5] hover:bg-blue-600 shadow-blue-500/25'
                                        : 'bg-slate-900 hover:bg-slate-800'
                                        }`}
                                >
                                    {isSaving ? (
                                        'Saving...'
                                    ) : (
                                        <>
                                            {isUpdateMode ? <RefreshCcw size={15} /> : <Save size={15} />}
                                            {isUpdateMode ? 'Update' : 'Submit'}
                                        </>
                                    )}
                                </button>
                            )}

                        </div>
                    </div>

                    {/* 4 Live Stat Cards + Attendance Progress Bar */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <button
                            type="button"
                            onClick={() => setStatusFilter(statusFilter === 'Present' ? 'ALL' : 'Present')}
                            className={`p-4 rounded-2xl border text-left transition-all ${statusFilter === 'Present'
                                ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-500/15'
                                : 'bg-emerald-50/50 border-emerald-200/70 hover:border-emerald-300'
                                }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">Present</span>
                                <CheckCircle2 size={16} className="text-emerald-600" />
                            </div>
                            <p className="text-2xl font-black text-emerald-700 mt-1">{counts.present}</p>
                        </button>

                        <button
                            type="button"
                            onClick={() => setStatusFilter(statusFilter === 'Late' ? 'ALL' : 'Late')}
                            className={`p-4 rounded-2xl border text-left transition-all ${statusFilter === 'Late'
                                ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/15'
                                : 'bg-amber-50/50 border-amber-200/70 hover:border-amber-300'
                                }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black uppercase tracking-wider text-amber-700">Late</span>
                                <Clock size={16} className="text-amber-600" />
                            </div>
                            <div className="flex items-baseline gap-1.5 mt-1">
                                <p className="text-2xl font-black text-amber-700">{counts.late}</p>
                                <span className="text-[10px] font-bold text-amber-600/80">(Attended)</span>
                            </div>
                        </button>

                        <button
                            type="button"
                            onClick={() => setStatusFilter(statusFilter === 'Absent' ? 'ALL' : 'Absent')}
                            className={`p-4 rounded-2xl border text-left transition-all ${statusFilter === 'Absent'
                                ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-500/15'
                                : 'bg-rose-50/50 border-rose-200/70 hover:border-rose-300'
                                }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black uppercase tracking-wider text-rose-700">Absent</span>
                                <XCircle size={16} className="text-rose-600" />
                            </div>
                            <p className="text-2xl font-black text-rose-700 mt-1">{counts.absent}</p>
                        </button>

                        <button
                            type="button"
                            onClick={() => setStatusFilter(statusFilter === 'On Leave' ? 'ALL' : 'On Leave')}
                            className={`p-4 rounded-2xl border text-left transition-all ${statusFilter === 'On Leave'
                                ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-500/15'
                                : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                                }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black uppercase tracking-wider text-slate-600">On Leave</span>
                                <Lock size={15} className="text-indigo-500" />
                            </div>
                            <p className="text-2xl font-black text-slate-700 mt-1">{counts.onLeave}</p>
                        </button>
                    </div>

                    {/* Attendance Percentage Bar */}
                    <div className="flex items-center gap-3 pt-1">
                        <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-gradient-to-r from-emerald-500 to-[#42A5F5] rounded-full transition-all duration-500"
                                style={{ width: `${counts.pct}%` }}
                            />
                        </div>
                        <span className="text-xs font-black text-slate-600 shrink-0">
                            {counts.pct}% Attendance ({counts.attended}/{students.length - counts.onLeave} working)
                        </span>
                    </div>
                </div>

                {/* B. REGISTER SECTION */}
                {isLockedDay ? (
                    <div className={`bg-white rounded-[2.2rem] border-2 border-dashed shadow-sm p-10 sm:p-12 text-center space-y-3 ${
                        activeOffDay.type === 'PTM'
                            ? 'border-purple-200'
                            : activeOffDay.type === 'Sunday'
                                ? 'border-blue-200'
                                : 'border-rose-200'
                    }`}>
                        <div className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center ${
                            activeOffDay.type === 'PTM'
                                ? 'bg-purple-50 text-purple-600'
                                : activeOffDay.type === 'Sunday'
                                    ? 'bg-blue-50 text-[#42A5F5]'
                                    : 'bg-rose-50 text-rose-500'
                        }`}>
                            {isFutureDate ? <AlertCircle size={34} /> : <Lock size={32} />}
                        </div>

                        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-slate-100 text-slate-600">
                            {isFutureDate
                                ? 'Future Date'
                                : activeOffDay.type === 'PTM'
                                    ? 'PTM Day • Academic Calendar'
                                    : activeOffDay.type === 'Holiday'
                                        ? 'School Holiday • Academic Calendar'
                                        : 'Weekly Off'}
                        </div>

                        <h3 className="text-xl sm:text-2xl font-black text-slate-800 uppercase italic">
                            {isFutureDate ? 'Future Date Locked' : activeOffDay.title}
                        </h3>

                        <p className="text-xs sm:text-sm font-semibold text-slate-500 max-w-md mx-auto leading-relaxed">
                            {isFutureDate
                                ? 'Attendance cannot be marked for future dates. Switch back to today or select a past working day.'
                                : activeOffDay.reason || 'Attendance marking is locked for this date.'}
                        </p>

                        {!isToday && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSelectedDate(today);
                                    setViewDate(new Date());
                                }}
                                className="mt-2 px-6 py-2.5 rounded-2xl bg-[#42A5F5] hover:bg-blue-600 text-white font-black text-xs uppercase tracking-wider shadow-sm transition-all"
                            >
                                Jump to Today
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        {/* SEARCH, FILTER PILLS & BULK ACTION TOOLBAR */}
                        <div className="bg-white rounded-3xl border border-[#DDE3EA] shadow-xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            {/* Search Input */}
                            <div className="relative flex-1 max-w-md">
                                <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    placeholder="Search student by name or enrollment no..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full bg-slate-50 border border-[#DDE3EA] py-2.5 pl-10 pr-9 rounded-2xl text-sm font-semibold text-slate-800 outline-none focus:border-[#42A5F5] focus:bg-white transition-all"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-500"
                                    >
                                        <XCircle size={17} />
                                    </button>
                                )}
                            </div>

                            {/* Filter Pills + Mark All Present */}
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="inline-flex bg-slate-100 p-1 rounded-xl gap-0.5 flex-wrap">
                                    {[
                                        { id: 'ALL', label: `All (${students.length})` },
                                        { id: 'Present', label: `Present (${counts.present})` },
                                        { id: 'Late', label: `Late (${counts.late})` },
                                        { id: 'Absent', label: `Absent (${counts.absent})` },
                                        ...(counts.onLeave > 0 ? [{ id: 'On Leave', label: `Leave (${counts.onLeave})` }] : [])
                                    ].map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setStatusFilter(tab.id)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${statusFilter === tab.id
                                                ? 'bg-white text-slate-900 shadow-xs'
                                                : 'text-slate-500 hover:text-slate-800'
                                                }`}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>

                                <button
                                    type="button"
                                    onClick={handleMarkAllPresent}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-black inline-flex items-center gap-1.5 transition-colors active:scale-95"
                                >
                                    <CheckCheck size={15} /> All Present
                                </button>
                            </div>
                        </div>

                        {/* STUDENT ROLL-CALL GRID */}
                        {filteredStudents.length === 0 ? (
                            <div className="bg-white rounded-3xl border border-[#DDE3EA] py-14 text-center space-y-2">
                                <p className="text-slate-400 font-black uppercase text-sm italic">
                                    No matching students found
                                </p>
                                {statusFilter !== 'ALL' && (
                                    <button
                                        type="button"
                                        onClick={() => setStatusFilter('ALL')}
                                        className="text-xs font-bold text-[#42A5F5] hover:underline"
                                    >
                                        Show all students
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                                {filteredStudents.map((student, idx) => {
                                    const isPresent = student.status === 'Present';
                                    const isLate = student.status === 'Late';
                                    const isAbsent = student.status === 'Absent';

                                    const cardAccent = student.onLeave
                                        ? 'border-indigo-200 bg-indigo-50/20'
                                        : isAbsent
                                            ? 'border-rose-200 bg-rose-50/25'
                                            : isLate
                                                ? 'border-amber-200 bg-amber-50/30'
                                                : 'border-[#DDE3EA] bg-white hover:border-blue-200';

                                    return (
                                        <div
                                            key={student.id}
                                            className={`p-4 rounded-3xl border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-all ${cardAccent}`}
                                        >
                                            {/* Left: Serial + Avatar + Name + Roll */}
                                            <div className="flex items-center gap-3.5 min-w-0">
                                                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black text-sm shrink-0 ${student.onLeave
                                                    ? 'bg-indigo-100 text-indigo-600'
                                                    : isAbsent
                                                        ? 'bg-rose-100 text-rose-600'
                                                        : isLate
                                                            ? 'bg-amber-100 text-amber-700'
                                                            : 'bg-blue-50 text-[#42A5F5]'
                                                    }`}>
                                                    {student.name.substring(0, 2).toUpperCase()}
                                                </div>

                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[10px] font-black text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-md shrink-0">
                                                            #{idx + 1}
                                                        </span>
                                                        <h3 className="font-extrabold text-slate-800 text-sm sm:text-[15px] capitalize truncate">
                                                            {student.name}
                                                        </h3>
                                                    </div>
                                                    <div className="flex items-center gap-2 mt-1">
                                                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider truncate">
                                                            {student.roll}
                                                        </span>
                                                        <span className={`text-[10px] font-black uppercase ${student.onLeave
                                                            ? 'text-indigo-600'
                                                            : isAbsent
                                                                ? 'text-rose-600'
                                                                : isLate
                                                                    ? 'text-amber-600'
                                                                    : 'text-emerald-600'
                                                            }`}>
                                                            • {student.onLeave ? 'Approved Leave' : student.status}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Right: 3-Way Interactive P / Late / A Switch */}
                                            {student.onLeave ? (
                                                <div className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl font-black text-xs uppercase bg-indigo-50 text-indigo-600 border border-indigo-200 shrink-0">
                                                    <Lock size={13} /> On Leave
                                                </div>
                                            ) : (
                                                <div className="grid grid-cols-3 bg-slate-100/90 p-1 rounded-2xl gap-1 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => setStudentStatus(student.id, 'Present')}
                                                        className={`px-3 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all active:scale-95 ${isPresent
                                                            ? 'bg-emerald-500 text-white shadow-sm'
                                                            : 'text-slate-500 hover:bg-white'
                                                            }`}
                                                    >
                                                        <CheckCircle2 size={13} /> Present
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setStudentStatus(student.id, 'Late')}
                                                        className={`px-3 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all active:scale-95 ${isLate
                                                            ? 'bg-amber-500 text-white shadow-sm'
                                                            : 'text-slate-500 hover:bg-white'
                                                            }`}
                                                    >
                                                        <Clock size={13} /> Late
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setStudentStatus(student.id, 'Absent')}
                                                        className={`px-3 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all active:scale-95 ${isAbsent
                                                            ? 'bg-rose-500 text-white shadow-sm'
                                                            : 'text-slate-500 hover:bg-white'
                                                            }`}
                                                    >
                                                        <XCircle size={13} /> Absent
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* BOTTOM SUBMIT / UPDATE CARD (SCROLLABLE & ABOVE BOTTOM NAV) */}
                        {students.length > 0 && (
                            <div className="bg-white rounded-[2rem] border border-[#DDE3EA] p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
                                <div className="flex items-center gap-2 text-xs font-black flex-wrap">
                                    <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100">
                                        {counts.present} Present
                                    </span>
                                    <span className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-100">
                                        {counts.late} Late
                                    </span>
                                    <span className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-100">
                                        {counts.absent} Absent
                                    </span>
                                    {hasUnsavedChanges && (
                                        <span className="inline-flex items-center gap-1.5 text-amber-600 font-bold pl-1">
                                            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                                            {isUpdateMode ? 'Unsaved changes' : 'Ready to submit'}
                                        </span>
                                    )}
                                </div>

                                <button
                                    type="button"
                                    onClick={handleSubmit}
                                    disabled={isSaving}
                                    className={`w-full sm:w-auto px-8 py-4 rounded-2xl text-white font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50 ${hasUnsavedChanges
                                        ? 'bg-[#42A5F5] hover:bg-blue-600 shadow-blue-500/25'
                                        : 'bg-slate-900 hover:bg-slate-800'
                                        }`}
                                >
                                    {isSaving ? (
                                        'Saving Register...'
                                    ) : (
                                        <>
                                            {isUpdateMode ? <RefreshCcw size={16} /> : <Save size={16} />}
                                            {isUpdateMode ? 'Update Attendance' : 'Submit Attendance'}
                                        </>
                                    )}
                                </button>
                            </div>
                        )}

                        {/* Micro Info Footer */}
                        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-400 pt-1">
                            <Sparkles size={14} className="text-amber-500" />
                            <span>
                                Students marked <strong className="text-amber-600">Late</strong> are counted as present in attendance percentage and can be edited anytime.
                            </span>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default TeacherAttendance;