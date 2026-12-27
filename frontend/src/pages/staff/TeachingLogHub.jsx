import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, BookOpenCheck, Calendar, CheckCircle2, Plus, Save,
    Sparkles, Trash2, Check, Clock, RefreshCw, X, BookOpen,
    ChevronLeft, ChevronRight, Edit3, AlertCircle, UserCheck, Shuffle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';

const getTodayLocal = () => new Date().toLocaleDateString('en-CA');

const shiftDateStr = (dateStr, delta) => {
    const dt = new Date(`${dateStr}T00:00:00`);
    dt.setDate(dt.getDate() + delta);
    return dt.toLocaleDateString('en-CA');
};

const TeachingLogHub = ({ user, mode = 'teacher' }) => {
    const navigate = useNavigate();
    const isAudit = mode === 'audit';
    const todayStr = getTodayLocal();

    const [selectedDate, setSelectedDate] = useState(todayStr);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // Teacher Mode state
    const [myData, setMyData] = useState({
        dayName: '',
        summary: {},
        scheduledPeriods: [],
        extraLogs: [],
        meta: { grades: [], subjects: [] }
    });

    // Audit Mode state
    const [auditData, setAuditData] = useState({
        dayName: '',
        summary: {},
        classCoverage: [],
        teachers: [],
        scheduledSlots: [],
        extraLogs: [],
        subjects: []
    });

    const [gradeFilter, setGradeFilter] = useState('');
    const [teacherFilter, setTeacherFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | PENDING | LOGGED

    // Log Modal State
    const [showModal, setShowModal] = useState(false);
    const [isLockedFromTimetable, setIsLockedFromTimetable] = useState(true);
    const [form, setForm] = useState({
        grade: '',
        subject: '',
        startTime: '',
        endTime: '',
        periodIndex: 0,
        room: '',
        teacherId: '',
        teacherName: '',
        chapterName: '',
        topicTaught: '',
        teachingStatus: 'Ongoing',
        homeworkText: '',
        syncToDiary: true,
        remarks: ''
    });

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3000);
    };

    const fetchLogs = async () => {
        try {
            setLoading(true);
            if (isAudit) {
                const params = new URLSearchParams({ date: selectedDate });
                if (gradeFilter) params.set('grade', gradeFilter);
                if (teacherFilter) params.set('teacherId', teacherFilter);
                const { data } = await API.get(`/teaching-logs/audit?${params.toString()}`);
                setAuditData(data);
            } else {
                const { data } = await API.get(`/teaching-logs/my-logs?date=${selectedDate}`);
                setMyData(data);
            }
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to load teaching logs', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchLogs();
    }, [selectedDate, isAudit, gradeFilter, teacherFilter]);

    // Open Modal Pre-Filled & Locked from Timetable Period Card
    const openSlotModal = (slot) => {
        const existing = slot.log || null;
        setIsLockedFromTimetable(true);
        setForm({
            grade: slot.grade || '',
            subject: slot.subject || '',
            startTime: slot.startTime || '',
            endTime: slot.endTime || '',
            periodIndex: slot.periodIndex || 0,
            room: slot.room || '',
            teacherId: slot.teacherId || existing?.teacherId?._id || '',
            teacherName: slot.teacherName || existing?.teacherId?.name || user?.name || '',
            chapterName: existing?.chapterName || '',
            topicTaught: existing?.topicTaught || '',
            teachingStatus: existing?.teachingStatus || 'Ongoing',
            homeworkText: existing?.homeworkText || '',
            syncToDiary: existing ? Boolean(existing.homeworkSynced) : true,
            remarks: existing?.remarks || ''
        });
        setShowModal(true);
    };

    // Open Modal for an Optional Extra / Unscheduled Class (Dropdown-based)
    const openExtraClassModal = () => {
        const gradesList = isAudit
            ? (auditData.classCoverage || []).map((c) => c.grade)
            : (myData.meta?.grades || []);
        const subjectsList = isAudit ? (auditData.subjects || []) : (myData.meta?.subjects || []);
        setIsLockedFromTimetable(false);
        setForm({
            grade: gradeFilter || gradesList[0] || '',
            subject: subjectsList[0] || '',
            startTime: 'Extra Period',
            endTime: '',
            periodIndex: 0,
            room: '',
            teacherId: teacherFilter || '',
            teacherName: user?.name || '',
            chapterName: '',
            topicTaught: '',
            teachingStatus: 'Ongoing',
            homeworkText: '',
            syncToDiary: true,
            remarks: ''
        });
        setShowModal(true);
    };

    const handleSaveLog = async (e) => {
        e.preventDefault();
        if (!form.grade.trim() || !form.subject.trim() || !form.topicTaught.trim()) {
            return showToast('Class, Subject & Topic Taught are required!', 'error');
        }
        try {
            setSaving(true);
            const { data } = await API.post('/teaching-logs/log', {
                date: selectedDate,
                grade: form.grade,
                subject: form.subject,
                periodIndex: form.periodIndex,
                startTime: form.startTime,
                endTime: form.endTime,
                teacherId: form.teacherId || undefined,
                chapterName: form.chapterName,
                topicTaught: form.topicTaught,
                teachingStatus: form.teachingStatus,
                homeworkText: form.homeworkText,
                syncToDiary: form.syncToDiary,
                remarks: form.remarks
            });
            showToast(data.message || 'Teaching log saved! ✅');
            setShowModal(false);
            fetchLogs();
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to save log', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleVerify = async (logId, nextState) => {
        try {
            const { data } = await API.put(`/teaching-logs/verify/${logId}`, { isVerified: nextState });
            showToast(data.message || 'Verification updated! ✅');
            fetchLogs();
        } catch {
            showToast('Verification failed', 'error');
        }
    };

    const handleDelete = async (logId) => {
        try {
            await API.delete(`/teaching-logs/${logId}`);
            showToast('Log removed 🗑️');
            fetchLogs();
        } catch {
            showToast('Failed to delete log', 'error');
        }
    };

    const activeDayName = isAudit ? auditData.dayName : myData.dayName;

    // Filter Teacher's scheduled periods
    const filteredMyPeriods = useMemo(() => {
        const list = myData.scheduledPeriods || [];
        if (statusFilter === 'PENDING') return list.filter((p) => !p.log);
        if (statusFilter === 'LOGGED') return list.filter((p) => Boolean(p.log));
        return list;
    }, [myData.scheduledPeriods, statusFilter]);

    // Filter & group Audit slots by Class
    const groupedAuditByClass = useMemo(() => {
        const list = (auditData.scheduledSlots || []).filter((s) => {
            if (statusFilter === 'PENDING') return !s.log;
            if (statusFilter === 'LOGGED') return Boolean(s.log);
            return true;
        });

        const map = {};
        list.forEach((slot) => {
            if (!map[slot.grade]) map[slot.grade] = [];
            map[slot.grade].push(slot);
        });
        return Object.entries(map).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
    }, [auditData.scheduledSlots, statusFilter]);

    const availableGrades = isAudit
        ? (auditData.classCoverage || []).map((c) => c.grade)
        : (myData.meta?.grades || []);
    const availableSubjects = isAudit ? (auditData.subjects || []) : (myData.meta?.subjects || []);
    const extraLogs = isAudit ? (auditData.extraLogs || []) : (myData.extraLogs || []);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 pb-24 font-sans">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* BLUE CURVED HEADER */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">
                                {isAudit ? 'Daily Teaching Audit Board' : 'My Teaching Log'}
                            </h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                {isAudit
                                    ? `Timetable-Synced Class Logs (${activeDayName || 'Day'}) • Tap any pending period to fill or verify`
                                    : `Your Timetable Periods (${activeDayName || 'Day'}) • Tap a period to log topic & sync Class Diary`}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        {/* Date Stepper */}
                        <div className="inline-flex items-center gap-1 bg-white/20 backdrop-blur-md border border-white/25 p-1 rounded-2xl">
                            <button
                                onClick={() => setSelectedDate((d) => shiftDateStr(d, -1))}
                                className="p-2 rounded-xl hover:bg-white/20"
                                title="Previous Day"
                            >
                                <ChevronLeft size={16} />
                            </button>
                            <label className="relative flex items-center gap-2 px-2.5 py-1 cursor-pointer text-xs font-black">
                                <Calendar size={14} />
                                <span>{selectedDate === todayStr ? `Today • ${selectedDate}` : selectedDate}</span>
                                <input
                                    type="date"
                                    max={todayStr}
                                    value={selectedDate}
                                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                />
                            </label>
                            <button
                                disabled={selectedDate >= todayStr}
                                onClick={() => setSelectedDate((d) => shiftDateStr(d, 1))}
                                className="p-2 rounded-xl hover:bg-white/20 disabled:opacity-30"
                                title="Next Day"
                            >
                                <ChevronRight size={16} />
                            </button>
                        </div>

                        <button
                            onClick={openExtraClassModal}
                            className="px-4 py-2.5 rounded-2xl bg-white text-[#1E6FD9] hover:bg-blue-50 text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5"
                        >
                            <Plus size={15} /> Extra Class
                        </button>
                    </div>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">

                {/* ==================== SUMMARY KPI STRIP ==================== */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {isAudit ? (
                        <>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-slate-400">Scheduled Periods</p>
                                <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{auditData.summary?.expectedPeriods || 0}</p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-emerald-200/80 dark:border-emerald-500/25 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-emerald-600">Logged</p>
                                <p className="text-2xl font-black text-emerald-600 mt-1">{auditData.summary?.totalLogs || 0}</p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-amber-200/80 dark:border-amber-500/25 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-amber-600">Pending Entry</p>
                                <p className="text-2xl font-black text-amber-600 mt-1">{auditData.summary?.pendingPeriods || 0}</p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-blue-200/80 dark:border-blue-500/25 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-[#1E6FD9] dark:text-[#42A5F5]">Verified / Diary Synced</p>
                                <p className="text-2xl font-black text-[#1E6FD9] dark:text-[#42A5F5] mt-1">
                                    {auditData.summary?.verifiedLogs || 0} <span className="text-sm text-slate-400">/ {auditData.summary?.homeworkSyncedCount || 0} HW</span>
                                </p>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-slate-400">My Periods ({activeDayName})</p>
                                <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{myData.summary?.totalPeriods || 0}</p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-emerald-200/80 dark:border-emerald-500/25 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-emerald-600">Completed Logs</p>
                                <p className="text-2xl font-black text-emerald-600 mt-1">{myData.summary?.loggedPeriods || 0}</p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-amber-200/80 dark:border-amber-500/25 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-amber-600">Pending To Log</p>
                                <p className="text-2xl font-black text-amber-600 mt-1">{myData.summary?.pendingPeriods || 0}</p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-blue-200/80 dark:border-blue-500/25 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-[#1E6FD9] dark:text-[#42A5F5]">Extra Classes</p>
                                <p className="text-2xl font-black text-[#1E6FD9] dark:text-[#42A5F5] mt-1">{myData.summary?.extraLogsCount || 0}</p>
                            </div>
                        </>
                    )}
                </div>

                {/* ==================== FILTER BAR ==================== */}
                <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            {[
                                { id: 'ALL', label: 'All Periods' },
                                { id: 'PENDING', label: 'Pending Only' },
                                { id: 'LOGGED', label: 'Logged Only' }
                            ].map((st) => (
                                <button
                                    key={st.id}
                                    type="button"
                                    onClick={() => setStatusFilter(st.id)}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                        statusFilter === st.id
                                            ? 'bg-[#42A5F5] text-white shadow-sm'
                                            : 'bg-slate-50 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                                    }`}
                                >
                                    {st.label}
                                </button>
                            ))}
                        </div>

                        {isAudit && (
                            <div className="flex flex-wrap items-center gap-2">
                                <select
                                    value={gradeFilter}
                                    onChange={(e) => setGradeFilter(e.target.value)}
                                    className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black"
                                >
                                    <option value="">All Classes</option>
                                    {(auditData.classCoverage || []).map((c) => (
                                        <option key={c.grade} value={c.grade}>
                                            Class {c.grade} ({c.loggedCount}/{c.expectedPeriods})
                                        </option>
                                    ))}
                                </select>
                                <select
                                    value={teacherFilter}
                                    onChange={(e) => setTeacherFilter(e.target.value)}
                                    className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black"
                                >
                                    <option value="">All Faculty</option>
                                    {(auditData.teachers || []).map((t) => (
                                        <option key={t._id} value={t._id}>
                                            {t.name} ({t.employeeId || 'Staff'})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>

                    {/* Quick Class Coverage Pills (Audit Mode) */}
                    {isAudit && (auditData.classCoverage || []).length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                            {auditData.classCoverage.map((c) => (
                                <button
                                    key={c.grade}
                                    type="button"
                                    onClick={() => setGradeFilter(gradeFilter === c.grade ? '' : c.grade)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all ${
                                        gradeFilter === c.grade
                                            ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                            : c.expectedPeriods > 0 && c.loggedCount === c.expectedPeriods
                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                                                : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                >
                                    Class {c.grade}: {c.loggedCount}/{c.expectedPeriods}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* ==================== MAIN CONTENT ==================== */}
                {loading ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-3xl p-16 text-center text-xs font-black uppercase text-slate-400">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-[#42A5F5]" />
                        Syncing Timetable &amp; Teaching Logs...
                    </div>
                ) : activeDayName === 'Sunday' ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center space-y-2">
                        <Calendar size={42} className="mx-auto text-[#42A5F5]" />
                        <h3 className="text-lg font-black text-slate-800 dark:text-white">Sunday — Weekly Off</h3>
                        <p className="text-xs font-semibold text-slate-400">
                            No regular timetable classes are scheduled on Sunday. Switch the date above to view or log any working day.
                        </p>
                    </div>
                ) : !isAudit ? (
                    /* ==================== TEACHER TIMETABLE PERIOD CARDS ==================== */
                    filteredMyPeriods.length === 0 ? (
                        <div className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center space-y-2">
                            <BookOpenCheck size={42} className="mx-auto text-slate-300" />
                            <h3 className="text-base font-black text-slate-700 dark:text-slate-200">
                                {(myData.scheduledPeriods || []).length === 0
                                    ? `No Timetable Periods Assigned for ${activeDayName}`
                                    : 'No Periods Match This Filter'}
                            </h3>
                            <p className="text-xs font-semibold text-slate-400">
                                {(myData.scheduledPeriods || []).length === 0
                                    ? 'Once Admin uploads your class timetable, all your daily periods will appear here automatically.'
                                    : 'Switch to All Periods to view your complete day.'}
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {filteredMyPeriods.map((p, idx) => {
                                const log = p.log;
                                return (
                                    <div
                                        key={`${p.grade}-${p.startTime}-${idx}`}
                                        className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border shadow-sm flex flex-col justify-between gap-4 transition-all ${
                                            log
                                                ? 'border-emerald-200 dark:border-emerald-500/30'
                                                : 'border-amber-200/90 dark:border-amber-500/30'
                                        }`}
                                    >
                                        <div className="space-y-2.5">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="px-2.5 py-1 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-black uppercase">
                                                        P{p.periodIndex || idx + 1}
                                                    </span>
                                                    <span className="px-3 py-1 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-xs font-black uppercase">
                                                        Class {p.grade}
                                                    </span>
                                                    <span className="px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-black uppercase">
                                                        {p.subject}
                                                    </span>
                                                    {p.isArrangement && (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-purple-50 text-purple-700 text-[10px] font-black uppercase">
                                                            <Shuffle size={11} /> Arrangement
                                                        </span>
                                                    )}
                                                </div>

                                                {log ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase shrink-0">
                                                        <CheckCircle2 size={12} /> Logged
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 text-[10px] font-black uppercase shrink-0">
                                                        <AlertCircle size={12} /> Pending
                                                    </span>
                                                )}
                                            </div>

                                            <p className="text-xs font-bold text-slate-400 flex flex-wrap items-center gap-2">
                                                <span className="inline-flex items-center gap-1">
                                                    <Clock size={12} /> {p.startTime} - {p.endTime}
                                                </span>
                                                {p.room && p.room !== 'N/A' && <span>• Room {p.room}</span>}
                                                {p.coveringFor && <span className="text-purple-500">• Covering for {p.coveringFor}</span>}
                                            </p>

                                            {log ? (
                                                <div className="space-y-2 pt-1">
                                                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <p className="text-[10px] font-black uppercase text-slate-400">
                                                                {log.chapterName ? `Chapter: ${log.chapterName}` : 'Topic Covered'}
                                                            </p>
                                                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#1E6FD9] text-[9px] font-black uppercase">
                                                                {log.teachingStatus}
                                                            </span>
                                                        </div>
                                                        <p className="text-sm font-black text-slate-800 dark:text-white mt-1">
                                                            {log.topicTaught}
                                                        </p>
                                                    </div>

                                                    {log.homeworkText && (
                                                        <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                                            <span className="text-[10px] font-black uppercase text-[#1E6FD9] dark:text-[#42A5F5] flex items-center gap-1 mb-0.5">
                                                                <BookOpen size={11} /> Homework {log.homeworkSynced ? '• Synced to Student Diary ✓' : ''}
                                                            </span>
                                                            {log.homeworkText}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-500/10 border border-dashed border-amber-200 dark:border-amber-500/30 text-xs font-bold text-amber-800 dark:text-amber-300">
                                                    No teaching log recorded for this period yet. Select the button below to log the topic — Class and Subject are pre-filled.
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                            {log?.isVerified ? (
                                                <span className="text-[11px] font-black text-emerald-600 flex items-center gap-1">
                                                    <Check size={13} /> Verified by {log.verifiedBy?.name || 'Admin'}
                                                </span>
                                            ) : (
                                                <span className="text-[11px] font-bold text-slate-400">
                                                    {log ? 'Awaiting Audit Review' : 'Not submitted yet'}
                                                </span>
                                            )}

                                            <div className="flex items-center gap-2">
                                                {log && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(log._id)}
                                                        className="p-2 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white transition-all"
                                                        title="Delete Log"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => openSlotModal(p)}
                                                    className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 ${
                                                        log
                                                            ? 'bg-blue-50 text-[#1E6FD9] hover:bg-[#42A5F5] hover:text-white'
                                                            : 'bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white shadow-md'
                                                    }`}
                                                >
                                                    <Edit3 size={13} /> {log ? 'Edit Log' : 'Log What Was Taught'}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )
                ) : (
                    /* ==================== AUDIT MODE: CLASS-WISE TIMETABLE PERIOD BOARD ==================== */
                    groupedAuditByClass.length === 0 ? (
                        <div className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center space-y-2">
                            <BookOpenCheck size={42} className="mx-auto text-slate-300" />
                            <h3 className="text-base font-black text-slate-700 dark:text-slate-200">
                                {(auditData.scheduledSlots || []).length === 0
                                    ? `No Timetable Uploaded for ${activeDayName}`
                                    : 'No Periods Match Your Active Filters'}
                            </h3>
                            <p className="text-xs font-semibold text-slate-400">
                                Upload the school timetable first so every class period appears here automatically.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-6">
                            {groupedAuditByClass.map(([clsGrade, slots]) => {
                                const clsLogged = slots.filter((s) => Boolean(s.log)).length;
                                return (
                                    <div key={clsGrade} className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm p-5 space-y-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                                            <div className="flex items-center gap-2.5">
                                                <span className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase">
                                                    Class {clsGrade}
                                                </span>
                                                <span className="text-xs font-bold text-slate-400">
                                                    {activeDayName} • {slots.length} Period(s)
                                                </span>
                                            </div>
                                            <span className={`px-3 py-1 rounded-full text-[11px] font-black uppercase ${
                                                clsLogged === slots.length
                                                    ? 'bg-emerald-100 text-emerald-700'
                                                    : 'bg-amber-100 text-amber-700'
                                            }`}>
                                                {clsLogged} / {slots.length} Logged
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                                            {slots.map((slot) => {
                                                const log = slot.log;
                                                return (
                                                    <div
                                                        key={slot.slotKey}
                                                        className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 ${
                                                            log
                                                                ? 'bg-slate-50/70 dark:bg-[#0B1120] border-emerald-200/80 dark:border-emerald-500/25'
                                                                : 'bg-white dark:bg-[#0B1120] border-amber-200/80 dark:border-amber-500/25'
                                                        }`}
                                                    >
                                                        <div className="space-y-2">
                                                            <div className="flex items-start justify-between gap-2">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-black">
                                                                        P{slot.periodIndex}
                                                                    </span>
                                                                    <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-black uppercase">
                                                                        {slot.subject}
                                                                    </span>
                                                                    <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                                                                        <Clock size={11} /> {slot.startTime} - {slot.endTime}
                                                                    </span>
                                                                </div>

                                                                {log ? (
                                                                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[9.5px] font-black uppercase shrink-0">
                                                                        {log.teachingStatus}
                                                                    </span>
                                                                ) : (
                                                                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[9.5px] font-black uppercase shrink-0">
                                                                        Pending
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                                                                <UserCheck size={13} className="text-[#42A5F5]" />
                                                                <span>{slot.teacherName}</span>
                                                                {slot.teacherEmpId && <span className="text-slate-400">({slot.teacherEmpId})</span>}
                                                                {slot.isArrangement && (
                                                                    <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 text-[9.5px] font-black uppercase">
                                                                        Arrangement • For {slot.originalTeacherName}
                                                                    </span>
                                                                )}
                                                            </p>

                                                            {log && (
                                                                <div className="space-y-1.5 pt-1">
                                                                    {log.chapterName && (
                                                                        <p className="text-[10px] font-black uppercase text-slate-400">
                                                                            Chapter: {log.chapterName}
                                                                        </p>
                                                                    )}
                                                                    <p className="text-sm font-black text-slate-800 dark:text-white">
                                                                        {log.topicTaught}
                                                                    </p>
                                                                    {log.homeworkText && (
                                                                        <p className="text-xs font-semibold text-[#1E6FD9] dark:text-[#42A5F5] bg-blue-50/70 dark:bg-blue-500/10 p-2.5 rounded-xl">
                                                                            HW: {log.homeworkText} {log.homeworkSynced ? '• Diary ✓' : ''}
                                                                        </p>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200/60 dark:border-slate-800">
                                                            <span className="text-[10px] font-bold text-slate-400 uppercase">
                                                                {log
                                                                    ? (log.entryMode === 'CoordinatorRegister' ? 'Filled via Register' : 'Submitted by Teacher')
                                                                    : 'Not filled yet'}
                                                            </span>

                                                            <div className="flex items-center gap-1.5">
                                                                {log && (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleVerify(log._id, !log.isVerified)}
                                                                            className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase flex items-center gap-1 transition-all ${
                                                                                log.isVerified
                                                                                    ? 'bg-emerald-500 text-white'
                                                                                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white'
                                                                            }`}
                                                                        >
                                                                            <Check size={12} /> {log.isVerified ? 'Verified' : 'Verify'}
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleDelete(log._id)}
                                                                            className="p-1.5 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-500 hover:text-white"
                                                                        >
                                                                            <Trash2 size={13} />
                                                                        </button>
                                                                    </>
                                                                )}

                                                                <button
                                                                    type="button"
                                                                    onClick={() => openSlotModal(slot)}
                                                                    className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase flex items-center gap-1 transition-all ${
                                                                        log
                                                                            ? 'bg-blue-50 text-[#1E6FD9] hover:bg-[#42A5F5] hover:text-white'
                                                                            : 'bg-[#42A5F5] hover:bg-blue-600 text-white shadow-sm'
                                                                    }`}
                                                                >
                                                                    <Edit3 size={12} /> {log ? 'Edit' : 'Fill Log'}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )
                )}

                {/* EXTRA / UNSCHEDULED LOGS (IF ANY) */}
                {extraLogs.length > 0 && (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">
                            Extra / Unscheduled Classes ({extraLogs.length})
                        </h3>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            {extraLogs.map((log) => (
                                <div key={log._id} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-black text-[#1E6FD9]">
                                            Class {log.grade} • {log.subject}
                                        </span>
                                        <button onClick={() => handleDelete(log._id)} className="text-rose-500 p-1"><Trash2 size={13} /></button>
                                    </div>
                                    <p className="text-sm font-black text-slate-800 dark:text-white">{log.topicTaught}</p>
                                    {log.homeworkText && (
                                        <p className="text-xs font-semibold text-slate-500">HW: {log.homeworkText}</p>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* ==================== LOG MODAL (AUTO-FILLED FROM TIMETABLE) ==================== */}
            {showModal && (
                <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                    <div onClick={() => !saving && setShowModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <form
                        onSubmit={handleSaveLog}
                        className="relative z-10 w-full max-w-lg bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
                    >
                        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <h3 className="text-base font-black text-slate-800 dark:text-white flex items-center gap-2">
                                <Sparkles size={17} className="text-[#42A5F5]" />
                                {isLockedFromTimetable ? 'Log Timetable Period' : 'Log Extra Class'} ({selectedDate})
                            </h3>
                            <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400">
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-6 space-y-3.5 max-h-[75vh] overflow-y-auto">
                            {isLockedFromTimetable ? (
                                /* AUTO-FILLED & LOCKED TIMETABLE SUMMARY BANNER */
                                <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        {form.periodIndex > 0 && (
                                            <span className="px-2 py-0.5 rounded-lg bg-[#1E6FD9] text-white text-[10px] font-black uppercase">
                                                Period {form.periodIndex}
                                            </span>
                                        )}
                                        <span className="text-sm font-black text-slate-900 dark:text-white">
                                            Class {form.grade} • {form.subject}
                                        </span>
                                    </div>
                                    <p className="text-xs font-bold text-[#1E6FD9] dark:text-[#42A5F5]">
                                        {form.startTime}{form.endTime ? ` - ${form.endTime}` : ''}
                                        {form.room && form.room !== 'N/A' ? ` • Room ${form.room}` : ''}
                                        {form.teacherName ? ` • ${form.teacherName}` : ''}
                                    </p>
                                </div>
                            ) : (
                                /* EXTRA CLASS DROPDOWNS (NO BLIND TYPING) */
                                <>
                                    {isAudit && (auditData.teachers || []).length > 0 && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Faculty</label>
                                            <select
                                                value={form.teacherId}
                                                onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
                                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                            >
                                                <option value="">Myself ({user?.name})</option>
                                                {auditData.teachers.map((t) => (
                                                    <option key={t._id} value={t._id}>{t.name} ({t.employeeId || 'Staff'})</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}

                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Class *</label>
                                            {availableGrades.length > 0 ? (
                                                <select
                                                    required
                                                    value={form.grade}
                                                    onChange={(e) => setForm({ ...form, grade: e.target.value })}
                                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                                >
                                                    <option value="">Select Class</option>
                                                    {availableGrades.map((g) => (
                                                        <option key={g} value={g}>Class {g}</option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <input
                                                    type="text"
                                                    required
                                                    placeholder="e.g. 10-A"
                                                    value={form.grade}
                                                    onChange={(e) => setForm({ ...form, grade: e.target.value })}
                                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                                />
                                            )}
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Subject *</label>
                                            {availableSubjects.length > 0 ? (
                                                <select
                                                    required
                                                    value={form.subject}
                                                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                                >
                                                    <option value="">Select Subject</option>
                                                    {availableSubjects.map((s) => (
                                                        <option key={s} value={s}>{s}</option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <input
                                                    type="text"
                                                    required
                                                    placeholder="e.g. Mathematics"
                                                    value={form.subject}
                                                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                                />
                                            )}
                                        </div>
                                    </div>
                                </>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Chapter / Unit</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Ch. 4 Quadratic Eq."
                                        value={form.chapterName}
                                        onChange={(e) => setForm({ ...form, chapterName: e.target.value })}
                                        className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Progress Status</label>
                                    <select
                                        value={form.teachingStatus}
                                        onChange={(e) => setForm({ ...form, teachingStatus: e.target.value })}
                                        className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                    >
                                        <option value="Started">Started</option>
                                        <option value="Ongoing">Ongoing</option>
                                        <option value="Completed">Completed</option>
                                        <option value="Revision">Revision</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Topic Taught Today *</label>
                                <textarea
                                    required
                                    rows={2}
                                    placeholder="Enter the topic covered in this class..."
                                    value={form.topicTaught}
                                    onChange={(e) => setForm({ ...form, topicTaught: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold resize-none"
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Homework (Optional)</label>
                                <textarea
                                    rows={2}
                                    placeholder="e.g. Solve Exercise 4.2 Q1 to Q5"
                                    value={form.homeworkText}
                                    onChange={(e) => setForm({ ...form, homeworkText: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold resize-none"
                                />
                                <label className="inline-flex items-center gap-2 mt-2 text-xs font-bold text-[#1E6FD9] dark:text-[#42A5F5] cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={form.syncToDiary}
                                        onChange={(e) => setForm({ ...form, syncToDiary: e.target.checked })}
                                        className="rounded"
                                    />
                                    Auto-sync homework to Student Class Diary
                                </label>
                            </div>
                        </div>

                        <div className="px-6 py-4 bg-slate-50 dark:bg-[#0B1120] border-t border-slate-100 dark:border-slate-800 flex gap-3">
                            <button
                                type="button"
                                onClick={() => setShowModal(false)}
                                className="flex-1 py-3 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={saving}
                                className="flex-[1.6] py-3 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-2"
                            >
                                <Save size={15} /> {saving ? 'Saving...' : 'Save Teaching Log'}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default TeachingLogHub;