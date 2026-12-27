import React, { useState, useEffect } from 'react';
import {
    ArrowLeft, Shuffle, Calendar, CheckCircle2, Clock, Trash2,
    UserCheck, RefreshCw, Sparkles, AlertCircle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';

const getTodayLocal = () => new Date().toLocaleDateString('en-CA');

const MorningArrangements = () => {
    const navigate = useNavigate();
    const [selectedDate, setSelectedDate] = useState(getTodayLocal());
    const [loading, setLoading] = useState(true);
    const [board, setBoard] = useState(null);
    const [assigningKey, setAssigningKey] = useState('');
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3000);
    };

    const fetchBoard = async (dateVal = selectedDate) => {
        try {
            setLoading(true);
            const { data } = await API.get(`/staff-ops/arrangements/suggestions?date=${dateVal}`);
            setBoard(data);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to load arrangement board', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchBoard(selectedDate);
    }, [selectedDate]);

    const handleAssign = async (slot, substituteTeacherId) => {
        if (!substituteTeacherId) return;
        const key = `${slot.grade}-${slot.startTime}`;
        try {
            setAssigningKey(key);
            const { data } = await API.post('/staff-ops/arrangements/assign', {
                date: selectedDate,
                grade: slot.grade,
                periodIndex: slot.periodIndex,
                startTime: slot.startTime,
                endTime: slot.endTime,
                subject: slot.subject,
                room: slot.room,
                absentTeacherId: slot.absentTeacherId,
                substituteTeacherId
            });
            showToast(data.message || 'Arrangement assigned! ✅');
            fetchBoard(selectedDate);
        } catch (err) {
            showToast(err.response?.data?.message || 'Assignment failed', 'error');
        } finally {
            setAssigningKey('');
        }
    };

    const handleRemove = async (arrangementId) => {
        try {
            await API.delete(`/staff-ops/arrangements/${arrangementId}`);
            showToast('Arrangement removed 🗑️');
            fetchBoard(selectedDate);
        } catch {
            showToast('Failed to remove arrangement', 'error');
        }
    };

    const slots = board?.slots || [];

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 pb-24 font-sans">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* HEADER */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">
                                Morning Arrangements
                            </h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                Smart Free-Teacher Matcher for Absent Faculty Periods • {board?.dayName || ''}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                        <label className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/20 border border-white/25 text-xs font-black cursor-pointer">
                            <Calendar size={14} />
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                                className="bg-transparent outline-none text-white"
                            />
                        </label>
                        <button
                            onClick={() => fetchBoard(selectedDate)}
                            className="p-3 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/25"
                        >
                            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">
                {/* Summary Strip */}
                <div className="grid grid-cols-3 gap-3.5">
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                        <p className="text-[10px] font-black uppercase text-rose-500 tracking-wider">Absent / On-Leave Teachers</p>
                        <p className="text-3xl font-black text-slate-900 dark:text-white mt-1">{board?.absentTeachersCount || 0}</p>
                    </div>
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                        <p className="text-[10px] font-black uppercase text-amber-600 tracking-wider">Periods Needing Cover</p>
                        <p className="text-3xl font-black text-slate-900 dark:text-white mt-1">{board?.totalPeriodsNeeded || 0}</p>
                    </div>
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                        <p className="text-[10px] font-black uppercase text-emerald-600 tracking-wider">Arrangements Assigned</p>
                        <p className="text-3xl font-black text-emerald-600 mt-1">{board?.assignedCount || 0}</p>
                    </div>
                </div>

                {loading ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-16 text-center text-xs font-black uppercase text-slate-400">
                        Scanning Timetables &amp; Free Faculty Slots...
                    </div>
                ) : slots.length === 0 ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-slate-200/80 dark:border-slate-800 p-14 text-center space-y-3">
                        <CheckCircle2 size={46} className="mx-auto text-emerald-500" />
                        <h3 className="text-xl font-black text-slate-800 dark:text-white">
                            Zero Uncovered Periods!
                        </h3>
                        <p className="text-xs font-semibold text-slate-400 max-w-md mx-auto">
                            Either all scheduled teachers are present today or Staff Attendance hasn’t marked anyone Absent/On Leave yet.
                        </p>
                        <button
                            onClick={() => navigate('/staff/attendance')}
                            className="px-5 py-2.5 rounded-2xl bg-[#42A5F5] text-white text-xs font-black uppercase tracking-wider"
                        >
                            Open Staff Attendance
                        </button>
                    </div>
                ) : (
                    <div className="space-y-3.5">
                        {slots.map((slot) => {
                            const key = `${slot.grade}-${slot.startTime}`;
                            const isAssigned = Boolean(slot.assigned);
                            return (
                                <div
                                    key={key}
                                    className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                                        isAssigned
                                            ? 'border-emerald-200 dark:border-emerald-500/30'
                                            : 'border-amber-200 dark:border-amber-500/30'
                                    }`}
                                >
                                    <div className="space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="px-3 py-1 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-xs font-black uppercase">
                                                Class {slot.grade}
                                            </span>
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black text-slate-600 dark:text-slate-300">
                                                <Clock size={12} /> {slot.startTime} - {slot.endTime}
                                            </span>
                                            <span className="px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-black uppercase">
                                                {slot.subject}
                                            </span>
                                            {slot.room && (
                                                <span className="text-xs font-bold text-slate-400">Room: {slot.room}</span>
                                            )}
                                        </div>
                                        <p className="text-xs font-bold text-rose-500 flex items-center gap-1.5">
                                            <AlertCircle size={13} /> Absent: {slot.absentTeacherName} ({slot.absentStatus})
                                        </p>
                                    </div>

                                    {isAssigned ? (
                                        <div className="flex items-center gap-3 shrink-0">
                                            <div className="px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-black flex items-center gap-2">
                                                <UserCheck size={15} />
                                                <span>Assigned: {slot.assigned.substituteTeacherName}</span>
                                            </div>
                                            <button
                                                onClick={() => handleRemove(slot.assigned._id)}
                                                className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white transition-all"
                                                title="Remove Arrangement"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="flex items-center gap-2 shrink-0 min-w-[260px]">
                                            <select
                                                disabled={assigningKey === key || slot.freeTeachers.length === 0}
                                                defaultValue=""
                                                onChange={(e) => handleAssign(slot, e.target.value)}
                                                className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-800 dark:text-white outline-none focus:border-[#42A5F5]"
                                            >
                                                <option value="" disabled>
                                                    {slot.freeTeachers.length > 0
                                                        ? `Select Free Teacher (${slot.freeTeachers.length} free)`
                                                        : 'No free teacher in this slot'}
                                                </option>
                                                {slot.freeTeachers.map((ft) => (
                                                    <option key={ft._id} value={ft._id}>
                                                        {ft.teachesSubject ? '★ ' : ''}{ft.name} ({ft.employeeId || 'Staff'}){ft.teachesSubject ? ` — ${slot.subject} Match` : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-400 pt-2">
                    <Sparkles size={13} className="text-[#42A5F5]" />
                    <span>Teachers marked with ★ teach the same subject and are free during that period.</span>
                </div>
            </div>
        </div>
    );
};

export default MorningArrangements;