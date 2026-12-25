import React, { useState, useEffect, useRef } from 'react';
import {
    ArrowLeft, Calendar, CheckCircle, XCircle, Clock,
    ChevronLeft, ChevronDown, ChevronRight, Lock
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../api';
import Loader from '../components/Loader';

const GlassDropdown = ({ options, value, onChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        if (isOpen) document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isOpen]);

    return (
        <div ref={dropdownRef} className="relative z-[100]">
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="bg-white/20 p-2.5 px-4 rounded-2xl border border-white/30 text-white font-black text-sm flex items-center gap-2 backdrop-blur-md shadow-xl hover:bg-white/30 active:scale-95 transition-all"
            >
                {value || 'Select'}
                <ChevronDown size={16} className={`transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute right-0 mt-2 w-36 bg-white border border-slate-100 shadow-2xl rounded-2xl overflow-hidden z-[100]"
                    >
                        {options.map((opt) => (
                            <div
                                key={opt}
                                onClick={() => {
                                    onChange(opt);
                                    setIsOpen(false);
                                }}
                                className={`p-3 px-4 text-sm font-black cursor-pointer transition-colors ${
                                    value === opt ? 'bg-[#42A5F5] text-white' : 'hover:bg-slate-50 text-slate-700'
                                }`}
                            >
                                {opt}
                            </div>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

const StudentAttendance = () => {
    const navigate = useNavigate();
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [currentMonth, setCurrentMonth] = useState(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
    const [selectedDateLog, setSelectedDateLog] = useState(null);
    const [activeSession, setActiveSession] = useState('');
    const [availableSessions, setAvailableSessions] = useState([]);

    useEffect(() => {
        const fetchStats = async () => {
            try {
                setLoading(true);
                let sessionToFetch = activeSession;
                if (!sessionToFetch) {
                    const sessionRes = await API.get('/users/general/session-info');
                    const realSession = sessionRes.data.activeSession;
                    setAvailableSessions(sessionRes.data.allAvailableSessions || [realSession]);
                    sessionToFetch = realSession;
                    setActiveSession(realSession);
                }

                const { data } = await API.get(
                    `/attendance/student-stats?month=${currentMonth}&session=${encodeURIComponent(sessionToFetch)}`
                );
                setStats(data);
            } catch (err) {
                console.error('History Sync Failed', err);
            } finally {
                setLoading(false);
            }
        };
        fetchStats();
    }, [currentMonth, activeSession]);

    const changeMonth = (offset) => {
        const [yr, mo] = currentMonth.split('-').map(Number);
        const date = new Date(yr, mo - 1 + offset, 1);
        const nextMonthStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        setCurrentMonth(nextMonthStr);
        setSelectedDateLog(null);
    };

    const getLogForDate = (day) => {
        if (!stats?.history) return null;
        const [year, month] = currentMonth.split('-');
        const dateStr = `${year}-${month}-${String(day).padStart(2, '0')}`;
        return stats.history.find((log) => String(log.date).split('T')[0] === dateStr) || null;
    };

    const handleDateClick = (day) => {
        const log = getLogForDate(day);
        const [year, month] = currentMonth.split('-');
        const formattedDate = new Date(Number(year), Number(month) - 1, day).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            weekday: 'long'
        });

        setSelectedDateLog({
            ...(log || { status: 'Not Taken' }),
            day,
            formattedDate
        });
    };

    if (loading) return <Loader />;

    const leaveDays = Number(stats?.leaveDays || 0);

    return (
        <div className="fixed inset-0 z-40 min-h-screen bg-[#F8FAFC] pb-24 font-sans text-slate-800 text-[15px] overflow-x-hidden overflow-y-auto overscroll-none">
            {/* Header Section */}
            <div className="bg-[#42A5F5] text-white px-6 pt-8 pb-16 rounded-b-[3.5rem] shadow-lg relative overflow-visible text-center">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-500/40 to-transparent pointer-events-none rounded-b-[3.5rem]" />

                <div className="max-w-4xl mx-auto relative">
                    {/* Back Button */}
                    <button
                        type="button"
                        onClick={() => navigate('/')}
                        className="absolute top-0 left-0 z-50 bg-white/20 hover:bg-white/30 p-2.5 rounded-2xl border border-white/20 text-white active:scale-90 transition-all"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    {/* Session Filter */}
                    <div className="absolute top-0 right-0 z-50">
                        <GlassDropdown
                            options={availableSessions}
                            value={activeSession}
                            onChange={(val) => {
                                setSelectedDateLog(null);
                                setActiveSession(val);
                            }}
                        />
                    </div>

                    {/* Attendance Circle */}
                    <div className="relative inline-block mt-10 sm:mt-6 z-10">
                        <div className="w-32 h-32 rounded-full border-[6px] border-white/20 flex items-center justify-center relative bg-white/10 backdrop-blur-sm">
                            <div className="text-3xl font-black text-white tracking-tighter">
                                {stats?.percentage ?? 0}%
                            </div>
                            <div className="absolute inset-0 rounded-full border-[6px] border-white shadow-[0_0_20px_rgba(255,255,255,0.3)]" />
                        </div>
                    </div>

                    <h2 className="mt-4 text-[20px] font-black italic text-white/95 relative z-10 capitalize">
                        Attendance Percentage %
                    </h2>
                </div>
            </div>

            <div className="max-w-4xl mx-auto px-4 sm:px-6 -mt-8 relative z-20 space-y-5">
                {/* 1. 4-CARD STATS ROW (TOTAL / PRESENT / LATE / ABSENT) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                        {
                            label: 'Total Days',
                            value: stats?.totalDays ?? 0,
                            bg: 'bg-white',
                            border: 'border-[#DDE3EA]',
                            color: 'text-slate-700',
                            icon: <Calendar size={18} className="text-blue-500" />
                        },
                        {
                            label: 'Present Days',
                            value: stats?.presentDays ?? 0,
                            bg: 'bg-[#E0F2F1]',
                            border: 'border-emerald-200',
                            color: 'text-emerald-700',
                            icon: <CheckCircle size={18} className="text-emerald-600" />
                        },
                        {
                            label: 'Late Days',
                            value: stats?.lateDays ?? 0,
                            bg: 'bg-amber-50',
                            border: 'border-amber-200',
                            color: 'text-amber-700',
                            icon: <Clock size={18} className="text-amber-600" />
                        },
                        {
                            label: 'Absent Days',
                            value: stats?.absentDays ?? 0,
                            bg: 'bg-[#FFEBEE]',
                            border: 'border-rose-200',
                            color: 'text-rose-700',
                            icon: <XCircle size={18} className="text-rose-600" />
                        }
                    ].map((item, i) => (
                        <div
                            key={i}
                            className={`${item.bg} ${item.border} p-4 rounded-[2rem] border shadow-sm flex flex-col items-center justify-center group active:scale-95 transition-all h-28`}
                        >
                            <div className="mb-1 group-hover:scale-110 transition-transform">{item.icon}</div>
                            <span className={`text-2xl font-black ${item.color}`}>{item.value}</span>
                            <p className="text-xs font-bold text-slate-500 italic">{item.label}</p>
                        </div>
                    ))}
                </div>

                {/* Approved Leaves Strip (only when > 0) */}
                {leaveDays > 0 && (
                    <div className="flex justify-center">
                        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-black">
                            <Lock size={14} />
                            Approved Leaves: {leaveDays} day{leaveDays > 1 ? 's' : ''} (excluded from absent)
                        </div>
                    </div>
                )}

                {/* 2. MONTH NAVIGATOR */}
                <div className="bg-white p-4 sm:p-5 rounded-[2rem] border border-[#DDE3EA] flex items-center justify-between shadow-sm">
                    <button
                        type="button"
                        onClick={() => changeMonth(-1)}
                        className="p-2 text-slate-400 hover:text-[#42A5F5] transition-colors"
                    >
                        <ChevronLeft size={26} />
                    </button>
                    <div className="flex items-center gap-2">
                        <Calendar size={20} className="text-[#42A5F5]" />
                        <span className="text-base font-black text-slate-700 italic capitalize">
                            {new Date(`${currentMonth}-01T00:00:00`).toLocaleString('default', {
                                month: 'long',
                                year: 'numeric'
                            })}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => changeMonth(1)}
                        className="p-2 text-slate-400 hover:text-[#42A5F5] transition-colors"
                    >
                        <ChevronRight size={26} />
                    </button>
                </div>

                {/* 3. CALENDAR BOARD + LEGEND */}
                <div className="bg-white rounded-[3rem] p-5 sm:p-8 shadow-xl border border-[#E2E8F0]">
                    <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-black text-slate-400 mb-4 uppercase tracking-widest">
                        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                            <span key={d}>{d}</span>
                        ))}
                    </div>

                    <div className="grid grid-cols-7 gap-2 md:gap-3">
                        {(() => {
                            const [year, month] = currentMonth.split('-').map(Number);
                            const firstDay = new Date(year, month - 1, 1);
                            const lastDate = new Date(year, month, 0).getDate();

                            let startDay = firstDay.getDay();
                            startDay = startDay === 0 ? 6 : startDay - 1;

                            const days = [];
                            for (let i = 0; i < startDay; i++) {
                                days.push(<div key={`empty-${i}`} className="p-3" />);
                            }

                            for (let d = 1; d <= lastDate; d++) {
                                const log = getLogForDate(d);

                                let cellStyle = 'text-slate-600 bg-slate-50 border border-slate-100 hover:border-[#42A5F5]';
                                let dotColor = '';

                                if (log) {
                                    if (log.status === 'Present') {
                                        cellStyle = 'bg-emerald-50 text-emerald-700 border border-emerald-200 font-black relative';
                                        dotColor = 'bg-emerald-500';
                                    } else if (log.status === 'Late') {
                                        cellStyle = 'bg-amber-50 text-amber-700 border border-amber-200 font-black relative';
                                        dotColor = 'bg-amber-500';
                                    } else if (log.status === 'Absent') {
                                        cellStyle = 'bg-rose-50 text-rose-700 border border-rose-200 font-black relative';
                                        dotColor = 'bg-rose-500';
                                    } else if (log.status === 'On Leave') {
                                        cellStyle = 'bg-indigo-50 text-indigo-700 border border-indigo-200 font-black relative';
                                        dotColor = 'bg-indigo-500';
                                    }
                                }

                                const isSelected = selectedDateLog?.day === d;
                                if (isSelected) {
                                    cellStyle += ' ring-4 ring-offset-1 ring-blue-300 scale-105 z-10 shadow-md';
                                }

                                days.push(
                                    <button
                                        key={d}
                                        type="button"
                                        onClick={() => handleDateClick(d)}
                                        className={`p-3 md:p-4 rounded-2xl text-sm md:text-base font-black transition-all flex justify-center items-center ${cellStyle}`}
                                    >
                                        {d}
                                        {log && dotColor && (
                                            <span className={`absolute bottom-1.5 w-1.5 h-1.5 rounded-full ${dotColor}`} />
                                        )}
                                    </button>
                                );
                            }
                            return days;
                        })()}
                    </div>

                    {/* Color Legend */}
                    <div className="flex flex-wrap items-center justify-center gap-4 mt-6 pt-4 border-t border-slate-100 text-xs font-bold text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Present
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Late (Attended)
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Absent
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> On Leave
                        </span>
                    </div>
                </div>

                {/* 4. SELECTED DATE DETAILS CARD */}
                <AnimatePresence>
                    {selectedDateLog && (
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 20 }}
                            className="bg-white rounded-[2.8rem] p-6 md:p-8 shadow-2xl border-4 border-blue-50 relative overflow-hidden"
                        >
                            <div className="relative z-10 text-center">
                                <p className="text-[11px] font-black text-slate-500 uppercase tracking-widest mb-1">
                                    {selectedDateLog.formattedDate}
                                </p>

                                {selectedDateLog.status === 'Not Taken' ? (
                                    <>
                                        <div className="w-16 h-16 bg-slate-50 border border-slate-100 text-slate-500 rounded-full flex items-center justify-center mx-auto mb-4 mt-4">
                                            <Calendar size={30} />
                                        </div>
                                        <h2 className="text-2xl font-black text-slate-600 uppercase tracking-wide mb-2">
                                            No Record
                                        </h2>
                                        <p className="text-sm font-semibold text-slate-500 bg-slate-50 px-4 py-2.5 rounded-2xl inline-block">
                                            Attendance was not registered for this day.
                                        </p>
                                    </>
                                ) : selectedDateLog.status === 'Late' ? (
                                    <>
                                        <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 mt-4 shadow-inner bg-amber-50 text-amber-500 border border-amber-200">
                                            <Clock size={38} />
                                        </div>
                                        <h2 className="text-3xl font-black uppercase tracking-wide mb-2 text-amber-600">
                                            Late Arrival
                                        </h2>
                                        <p className="text-sm font-semibold text-slate-500 italic">
                                            Marked Late • Counted as Present in Attendance %
                                        </p>
                                    </>
                                ) : selectedDateLog.status === 'On Leave' ? (
                                    <>
                                        <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 mt-4 shadow-inner bg-indigo-50 text-indigo-500 border border-indigo-200">
                                            <Lock size={38} />
                                        </div>
                                        <h2 className="text-3xl font-black uppercase tracking-wide mb-2 text-indigo-600">
                                            On Leave
                                        </h2>
                                        <p className="text-sm font-semibold text-slate-400 italic">
                                            Approved by Administration
                                        </p>
                                    </>
                                ) : (
                                    <>
                                        <div
                                            className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 mt-4 shadow-inner ${
                                                selectedDateLog.status === 'Present'
                                                    ? 'bg-emerald-50 text-emerald-500 border border-emerald-200'
                                                    : 'bg-rose-50 text-rose-500 border border-rose-200'
                                            }`}
                                        >
                                            {selectedDateLog.status === 'Present' ? (
                                                <CheckCircle size={38} />
                                            ) : (
                                                <XCircle size={38} />
                                            )}
                                        </div>
                                        <h2
                                            className={`text-3xl font-black uppercase tracking-wide mb-2 ${
                                                selectedDateLog.status === 'Present'
                                                    ? 'text-emerald-600'
                                                    : 'text-rose-600'
                                            }`}
                                        >
                                            {selectedDateLog.status}
                                        </h2>
                                        <p className="text-sm font-semibold text-slate-400 italic">
                                            Verified by EduFlowAI System
                                        </p>
                                    </>
                                )}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
};

export default StudentAttendance;