import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, Calendar, ChevronLeft, ChevronRight, Sparkles, Copy,
    CheckCircle2, Clock, BookOpen, Edit3, Trash2, X, Check, Wand2,
    FileText, UploadCloud, Download, Plus, Users, ExternalLink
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

const PLAN_TYPES = [
    'New Topic',
    'Exercise / Practice',
    'Revision',
    'Class Test',
    'Lab / Activity',
    'Doubt Clearing'
];

const CUSTOM_SCOPES = ['Daily', 'Weekly', 'Monthly', 'Unit / Chapter', 'Exam Prep', 'General'];

const QUICK_TOPIC_PRESETS = [
    { label: 'Next Exercise', type: 'Exercise / Practice', topic: 'Solve Textbook Exercise Questions & Numericals', hw: 'Complete remaining exercise questions in fair notebook' },
    { label: 'Chapter Revision', type: 'Revision', topic: 'Full Chapter Quick Revision & Important Q&A', hw: 'Revise chapter notes for upcoming test' },
    { label: 'Oral / Class Test', type: 'Class Test', topic: 'Short Written / Oral Assessment of Completed Unit', hw: 'Prepare next chapter reading' },
    { label: 'Doubt Session', type: 'Doubt Clearing', topic: 'Notebook Checking & Student Doubt Resolution', hw: 'Complete pending classwork & corrections' }
];

const TeachingPlannerHub = ({ mode = 'manage' }) => {
    const navigate = useNavigate();
    const isManage = mode === 'manage';

    // Top-level Tab: 'periods' | 'custom'
    const [mainTab, setMainTab] = useState('periods');

    const todayStr = getTodayLocal();
    const [selectedDate, setSelectedDate] = useState(todayStr);
    const [loading, setLoading] = useState(true);
    const [busyAction, setBusyAction] = useState('');

    // Tab 1: Period Planner Data
    const [dayName, setDayName] = useState('');
    const [summary, setSummary] = useState({});
    const [slots, setSlots] = useState([]);
    const [grades, setGrades] = useState([]);
    const [teachers, setTeachers] = useState([]);

    const [gradeFilter, setGradeFilter] = useState('');
    const [teacherFilter, setTeacherFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');

    // Tab 1: Assign Period Modal
    const [activeSlot, setActiveSlot] = useState(null);
    const [form, setForm] = useState({
        planType: 'New Topic',
        chapterName: '',
        targetTopic: '',
        instructions: '',
        homeworkSuggestion: ''
    });

    // Tab 2: Custom Teacher Plans & PDFs Data
    const [customLoading, setCustomLoading] = useState(false);
    const [customPlans, setCustomPlans] = useState([]);
    const [customTeacherFilter, setCustomTeacherFilter] = useState('');
    const [customScopeFilter, setCustomScopeFilter] = useState('ALL');

    // Tab 2: Send New Custom Plan / PDF Modal
    const [showCustomModal, setShowCustomModal] = useState(false);
    const [customForm, setCustomForm] = useState({
        teacherIds: [],
        title: '',
        planScope: 'Weekly',
        grade: '',
        subject: '',
        validFrom: todayStr,
        validTo: '',
        description: ''
    });
    const [selectedFile, setSelectedFile] = useState(null);
    const fileInputRef = useRef(null);

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
    };

    // Fetch Tab 1 (Period Planner)
    const fetchPeriodData = async () => {
        try {
            setLoading(true);
            if (isManage) {
                const params = new URLSearchParams({ date: selectedDate });
                if (gradeFilter) params.set('grade', gradeFilter);
                if (teacherFilter) params.set('teacherId', teacherFilter);
                const { data } = await API.get(`/teaching-plans/board?${params.toString()}`);
                setDayName(data.dayName || '');
                setSummary(data.summary || {});
                setSlots(data.slots || []);
                setGrades(data.grades || []);
                setTeachers(data.teachers || []);
            } else {
                const { data } = await API.get(`/teaching-plans/my-plans?date=${selectedDate}`);
                setDayName(data.dayName || '');
                setSummary(data.summary || {});
                setSlots(data.periods || []);
            }
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to load teaching planner', 'error');
        } finally {
            setLoading(false);
        }
    };

    // Fetch Tab 2 (Custom Plans & PDFs)
    const fetchCustomPlans = async () => {
        try {
            setCustomLoading(true);
            if (isManage) {
                const params = new URLSearchParams();
                if (customTeacherFilter) params.set('teacherId', customTeacherFilter);
                if (customScopeFilter !== 'ALL') params.set('scope', customScopeFilter);
                const { data } = await API.get(`/teaching-plans/custom/list?${params.toString()}`);
                setCustomPlans(data.plans || []);
                if (Array.isArray(data.teachers) && data.teachers.length > 0) setTeachers(data.teachers);
                if (Array.isArray(data.grades) && data.grades.length > 0) setGrades(data.grades);
            } else {
                const { data } = await API.get('/teaching-plans/custom/my');
                setCustomPlans(data.plans || []);
            }
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to load custom plans & PDFs', 'error');
        } finally {
            setCustomLoading(false);
        }
    };

    useEffect(() => {
        fetchPeriodData();
    }, [selectedDate, gradeFilter, teacherFilter, mode]);

    useEffect(() => {
        fetchCustomPlans();
    }, [customTeacherFilter, customScopeFilter, mode]);

    // Tab 1 Handlers
    const openAssignModal = (slot, prefillLast = false) => {
        const existing = slot.plan;
        const hint = slot.lastHint;
        setActiveSlot(slot);
        setForm({
            planType: existing?.planType || 'New Topic',
            chapterName: existing?.chapterName || (prefillLast ? hint?.chapterName || '' : ''),
            targetTopic: existing?.targetTopic || (prefillLast ? hint?.topic || '' : ''),
            instructions: existing?.instructions || '',
            homeworkSuggestion: existing?.homeworkSuggestion || ''
        });
    };

    const handleSavePlan = async (e) => {
        e.preventDefault();
        if (!activeSlot || !form.targetTopic.trim()) {
            return showToast('Target Topic is required!', 'error');
        }
        try {
            setBusyAction('save');
            const { data } = await API.post('/teaching-plans/assign', {
                date: selectedDate,
                grade: activeSlot.grade,
                subject: activeSlot.subject,
                periodIndex: activeSlot.periodIndex,
                startTime: activeSlot.startTime,
                endTime: activeSlot.endTime,
                room: activeSlot.room,
                teacherId: activeSlot.teacherId,
                ...form
            });
            showToast(data.message || 'Teaching plan assigned!');
            setActiveSlot(null);
            fetchPeriodData();
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to save plan', 'error');
        } finally {
            setBusyAction('');
        }
    };

    const handleCopyPreviousDay = async () => {
        try {
            setBusyAction('copy');
            const { data } = await API.post('/teaching-plans/copy-previous', {
                targetDate: selectedDate,
                gradeFilter
            });
            showToast(data.message || 'Copied previous day plans!');
            fetchPeriodData();
        } catch (err) {
            showToast(err.response?.data?.message || 'Copy failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

    const handleDeletePlan = async (planId) => {
        try {
            await API.delete(`/teaching-plans/${planId}`);
            showToast('Plan removed');
            fetchPeriodData();
        } catch {
            showToast('Failed to delete plan', 'error');
        }
    };

    const handleMarkPeriodStatus = async (planId, nextStatus) => {
        try {
            setBusyAction(planId);
            const { data } = await API.put(`/teaching-plans/complete/${planId}`, {
                status: nextStatus,
                syncToTeachingLog: nextStatus === 'Completed'
            });
            showToast(data.message || `Updated to ${nextStatus}`);
            fetchPeriodData();
        } catch (err) {
            showToast(err.response?.data?.message || 'Update failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

    // Tab 2 Handlers (Custom Plans & Direct PDF Upload)
    const toggleTargetTeacher = (tid) => {
        setCustomForm((prev) => {
            const exists = prev.teacherIds.includes(tid);
            return {
                ...prev,
                teacherIds: exists
                    ? prev.teacherIds.filter((id) => id !== tid)
                    : [...prev.teacherIds, tid]
            };
        });
    };

    const handleCreateCustomPlan = async (e) => {
        e.preventDefault();
        if (customForm.teacherIds.length === 0) {
            return showToast('Please select at least one teacher!', 'error');
        }
        if (!customForm.title.trim()) {
            return showToast('Please enter a Plan Title!', 'error');
        }
        if (!customForm.description.trim() && !selectedFile) {
            return showToast('Write instructions/notes OR upload a PDF/file!', 'error');
        }

        try {
            setBusyAction('customSave');
            const fd = new FormData();
            fd.append('teacherIds', JSON.stringify(customForm.teacherIds));
            fd.append('title', customForm.title.trim());
            fd.append('planScope', customForm.planScope);
            fd.append('grade', customForm.grade.trim());
            fd.append('subject', customForm.subject.trim());
            fd.append('validFrom', customForm.validFrom);
            fd.append('validTo', customForm.validTo);
            fd.append('description', customForm.description.trim());
            if (selectedFile) fd.append('file', selectedFile);

            const { data } = await API.post('/teaching-plans/custom/create', fd);
            showToast(data.message || 'Planner & PDF sent to teacher!');
            setShowCustomModal(false);
            setCustomForm({
                teacherIds: [],
                title: '',
                planScope: 'Weekly',
                grade: '',
                subject: '',
                validFrom: todayStr,
                validTo: '',
                description: ''
            });
            setSelectedFile(null);
            fetchCustomPlans();
        } catch (err) {
            showToast(err.response?.data?.message || 'Upload failed', 'error');
        } finally {
            setBusyAction('');
        }
    };

    const handleDeleteCustomPlan = async (id) => {
        try {
            await API.delete(`/teaching-plans/custom/${id}`);
            showToast('Custom plan deleted');
            fetchCustomPlans();
        } catch {
            showToast('Delete failed', 'error');
        }
    };

    const handleUpdateCustomStatus = async (planId, nextStatus) => {
        try {
            setBusyAction(planId);
            const { data } = await API.put(`/teaching-plans/custom/status/${planId}`, {
                status: nextStatus
            });
            showToast(data.message || `Marked as ${nextStatus}`);
            fetchCustomPlans();
        } catch {
            showToast('Failed to update status', 'error');
        } finally {
            setBusyAction('');
        }
    };

    const visibleSlots = useMemo(() => {
        return slots.filter((s) => {
            if (statusFilter === 'UNPLANNED') return !s.plan;
            if (statusFilter === 'PLANNED') return Boolean(s.plan);
            if (statusFilter === 'COMPLETED') return s.plan?.status === 'Completed';
            return true;
        });
    }, [slots, statusFilter]);

    const pendingCustomCount = customPlans.filter((p) => p.status !== 'Completed').length;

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
            <div className="bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9] dark:from-[#1E3A8A] dark:to-[#3B82F6] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1">
                                <Sparkles size={11} /> {isManage ? 'Planner & PDF Studio' : 'Assigned By School'}
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">
                                {isManage ? 'Teaching Planner & PDF Briefs' : 'My Teaching Plans & PDFs'}
                            </h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                {isManage
                                    ? 'Period-wise targets + direct custom plans & PDFs for individual teachers'
                                    : 'View your period targets, detailed planner notes & uploaded PDFs'}
                            </p>
                        </div>
                    </div>

                    {mainTab === 'periods' ? (
                        <div className="inline-flex items-center gap-1.5 bg-white/20 backdrop-blur-md border border-white/25 p-1.5 rounded-2xl self-start md:self-auto">
                            <button onClick={() => setSelectedDate((d) => shiftDateStr(d, -1))} className="p-2 rounded-xl hover:bg-white/20">
                                <ChevronLeft size={16} />
                            </button>
                            <label className="relative flex items-center gap-2 px-3 py-1 cursor-pointer text-xs font-black">
                                <Calendar size={14} />
                                <span>{selectedDate === todayStr ? `Today • ${selectedDate}` : `${selectedDate} (${dayName.slice(0, 3)})`}</span>
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                />
                            </label>
                            <button onClick={() => setSelectedDate((d) => shiftDateStr(d, 1))} className="p-2 rounded-xl hover:bg-white/20">
                                <ChevronRight size={16} />
                            </button>
                        </div>
                    ) : isManage ? (
                        <button
                            onClick={() => setShowCustomModal(true)}
                            className="px-5 py-3 rounded-2xl bg-white text-[#1E6FD9] text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-2 active:scale-95 transition-all self-start md:self-auto"
                        >
                            <Plus size={16} /> Send Plan / Upload PDF
                        </button>
                    ) : null}
                </div>
            </div>

            {/* WORKSPACE */}
            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">

                {/* 2-TAB SWITCHER */}
                <div className="bg-white dark:bg-[#131C31] p-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-md flex flex-wrap gap-2">
                    <button
                        onClick={() => setMainTab('periods')}
                        className={`flex-1 min-w-[170px] py-3 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                            mainTab === 'periods'
                                ? 'bg-[#42A5F5] text-white shadow-md'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                    >
                        <Calendar size={15} />
                        <span>Daily Period Planner</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] ${mainTab === 'periods' ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>
                            {summary.totalPeriods || 0}
                        </span>
                    </button>

                    <button
                        onClick={() => setMainTab('custom')}
                        className={`flex-1 min-w-[170px] py-3 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                            mainTab === 'custom'
                                ? 'bg-[#42A5F5] text-white shadow-md'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                    >
                        <FileText size={15} />
                        <span>Teacher Plans &amp; PDFs</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] ${mainTab === 'custom' ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>
                            {customPlans.length}
                        </span>
                    </button>
                </div>

                {/* ========================================================== */}
                {/* TAB 1: DAILY PERIOD PLANNER (TIMETABLE-SYNCED)             */}
                {/* ========================================================== */}
                {mainTab === 'periods' && (
                    <div className="space-y-5">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-slate-400">Scheduled Periods</p>
                                <p className="text-2xl font-black text-[#42A5F5] mt-1">{summary.totalPeriods || 0}</p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-slate-400">{isManage ? 'Planned' : 'Assigned'}</p>
                                <p className="text-2xl font-black text-indigo-500 mt-1">
                                    {isManage ? (summary.plannedCount || 0) : (summary.assignedCount || 0)}
                                </p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-slate-400">{isManage ? 'Unplanned' : 'Pending'}</p>
                                <p className="text-2xl font-black text-amber-500 mt-1">
                                    {isManage ? (summary.unplannedCount || 0) : (summary.pendingCount || 0)}
                                </p>
                            </div>
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                <p className="text-[10px] font-black uppercase text-slate-400">Taught / Done</p>
                                <p className="text-2xl font-black text-emerald-500 mt-1">{summary.completedCount || 0}</p>
                            </div>
                        </div>

                        <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                                {isManage && (
                                    <>
                                        <select
                                            value={gradeFilter}
                                            onChange={(e) => setGradeFilter(e.target.value)}
                                            className="px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black"
                                        >
                                            <option value="">All Classes ({grades.length})</option>
                                            {grades.map((g) => (
                                                <option key={g} value={g}>Class {g}</option>
                                            ))}
                                        </select>
                                        <select
                                            value={teacherFilter}
                                            onChange={(e) => setTeacherFilter(e.target.value)}
                                            className="px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black"
                                        >
                                            <option value="">All Faculty ({teachers.length})</option>
                                            {teachers.map((t) => (
                                                <option key={t._id} value={t._id}>{t.name} ({t.employeeId})</option>
                                            ))}
                                        </select>
                                    </>
                                )}

                                <div className="flex flex-wrap gap-1.5">
                                    {[
                                        { id: 'ALL', label: 'All' },
                                        { id: 'UNPLANNED', label: isManage ? 'Unplanned' : 'No Plan' },
                                        { id: 'PLANNED', label: isManage ? 'Planned' : 'Assigned' },
                                        { id: 'COMPLETED', label: 'Taught ✓' }
                                    ].map((f) => (
                                        <button
                                            key={f.id}
                                            onClick={() => setStatusFilter(f.id)}
                                            className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase ${
                                                statusFilter === f.id
                                                    ? 'bg-[#42A5F5] text-white'
                                                    : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {isManage && (
                                <button
                                    disabled={busyAction === 'copy' || slots.length === 0}
                                    onClick={handleCopyPreviousDay}
                                    className="px-4 py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-500 text-indigo-600 dark:text-indigo-300 hover:text-white border border-indigo-200 dark:border-indigo-500/30 text-xs font-black uppercase flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                                >
                                    <Copy size={14} /> {busyAction === 'copy' ? 'Auto-Filling...' : 'Auto-Fill From Previous Day'}
                                </button>
                            )}
                        </div>

                        {loading ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl p-16 text-center text-xs font-black uppercase text-slate-400">
                                Loading Timetable Slots...
                            </div>
                        ) : dayName === 'Sunday' ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center space-y-2">
                                <Calendar size={38} className="mx-auto text-[#42A5F5]" />
                                <h3 className="text-lg font-black">Sunday — Weekly Off</h3>
                                <p className="text-xs font-semibold text-slate-400">Switch to Monday or use "Teacher Plans &amp; PDFs" tab to send flexible plans anytime.</p>
                            </div>
                        ) : visibleSlots.length === 0 ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center space-y-2">
                                <BookOpen size={38} className="mx-auto text-slate-300 dark:text-slate-600" />
                                <h3 className="text-lg font-black">No Matching Periods</h3>
                                <p className="text-xs font-semibold text-slate-400">Timetable periods for {dayName} will appear here automatically.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {visibleSlots.map((slot, i) => {
                                    const pl = slot.plan;
                                    const isDone = pl?.status === 'Completed';
                                    return (
                                        <div
                                            key={`${slot.grade}-${slot.periodIndex}-${slot.subject}-${i}`}
                                            className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border shadow-sm space-y-3.5 ${
                                                isDone
                                                    ? 'border-emerald-300 dark:border-emerald-500/40'
                                                    : pl
                                                        ? 'border-blue-200 dark:border-blue-500/35'
                                                        : 'border-slate-200/80 dark:border-slate-800'
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[10px] font-black">
                                                        P{slot.periodIndex}
                                                    </span>
                                                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[10px] font-black uppercase">
                                                        Class {slot.grade}
                                                    </span>
                                                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-black uppercase">
                                                        {slot.subject}
                                                    </span>
                                                    {slot.isArrangement && (
                                                        <span className="px-2.5 py-1 rounded-lg bg-purple-600 text-white text-[10px] font-black uppercase">
                                                            Sub
                                                        </span>
                                                    )}
                                                </div>

                                                <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${
                                                    isDone
                                                        ? 'bg-emerald-100 text-emerald-700'
                                                        : pl
                                                            ? 'bg-blue-100 text-[#1E6FD9]'
                                                            : 'bg-amber-100 text-amber-700'
                                                }`}>
                                                    {isDone ? 'Taught ✓' : pl ? pl.planType : 'Unplanned'}
                                                </span>
                                            </div>

                                            <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                                                <Clock size={12} /> {slot.startTime} - {slot.endTime}
                                                {slot.room && slot.room !== 'N/A' ? ` • Room ${slot.room}` : ''}
                                                {isManage ? ` • ${slot.teacherName}` : ''}
                                                {slot.coveringFor ? ` • For ${slot.coveringFor}` : ''}
                                            </p>

                                            {pl ? (
                                                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 space-y-1.5">
                                                    {pl.chapterName && (
                                                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                                            Chapter: {pl.chapterName}
                                                        </p>
                                                    )}
                                                    <p className="text-sm font-black text-slate-800 dark:text-white">{pl.targetTopic}</p>
                                                    {pl.instructions && (
                                                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Note: {pl.instructions}</p>
                                                    )}
                                                    {pl.homeworkSuggestion && (
                                                        <p className="text-xs font-bold text-[#1E6FD9] dark:text-[#42A5F5]">Suggested HW: {pl.homeworkSuggestion}</p>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/20 text-xs font-bold text-amber-700 dark:text-amber-300">
                                                    {isManage
                                                        ? (slot.lastHint
                                                            ? `Last covered (${slot.lastHint.date}): "${slot.lastHint.topic}"`
                                                            : 'No plan assigned yet for this period.')
                                                        : 'No specific period target assigned yet.'}
                                                </div>
                                            )}

                                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                                {isManage ? (
                                                    <>
                                                        {!pl && slot.lastHint && (
                                                            <button
                                                                onClick={() => openAssignModal(slot, true)}
                                                                className="px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[11px] font-black uppercase flex items-center gap-1"
                                                            >
                                                                <Wand2 size={13} /> Continue Last Topic
                                                            </button>
                                                        )}
                                                        {pl && (
                                                            <button
                                                                onClick={() => handleDeletePlan(pl._id)}
                                                                className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white"
                                                                title="Delete Plan"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        )}
                                                        <button
                                                            onClick={() => openAssignModal(slot, false)}
                                                            className="px-4 py-2 rounded-xl bg-[#42A5F5] hover:bg-blue-600 text-white text-[11px] font-black uppercase flex items-center gap-1.5 shadow-sm"
                                                        >
                                                            <Edit3 size={13} /> {pl ? 'Edit Plan' : 'Assign Plan'}
                                                        </button>
                                                    </>
                                                ) : (
                                                    pl && (
                                                        <button
                                                            disabled={busyAction === pl._id}
                                                            onClick={() => handleMarkPeriodStatus(pl._id, isDone ? 'Assigned' : 'Completed')}
                                                            className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase flex items-center gap-1.5 shadow-sm ${
                                                                isDone
                                                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 border border-emerald-200 dark:border-emerald-500/30'
                                                                    : 'bg-emerald-500 hover:bg-emerald-600 text-white'
                                                            }`}
                                                        >
                                                            <CheckCircle2 size={15} />
                                                            {isDone ? 'Taught (Tap to Undo)' : 'Mark Taught & Sync Log'}
                                                        </button>
                                                    )
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 2: FLEXIBLE CUSTOM TEACHER PLANS & DIRECT PDF BRIEFS   */}
                {/* ========================================================== */}
                {mainTab === 'custom' && (
                    <div className="space-y-5">
                        {/* Toolbar */}
                        <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                                {isManage ? (
                                    <>
                                        <select
                                            value={customTeacherFilter}
                                            onChange={(e) => setCustomTeacherFilter(e.target.value)}
                                            className="px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black"
                                        >
                                            <option value="">All Teachers ({teachers.length})</option>
                                            {teachers.map((t) => (
                                                <option key={t._id} value={t._id}>{t.name} ({t.employeeId})</option>
                                            ))}
                                        </select>
                                        <select
                                            value={customScopeFilter}
                                            onChange={(e) => setCustomScopeFilter(e.target.value)}
                                            className="px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black"
                                        >
                                            <option value="ALL">All Types</option>
                                            {CUSTOM_SCOPES.map((sc) => (
                                                <option key={sc} value={sc}>{sc}</option>
                                            ))}
                                        </select>
                                    </>
                                ) : (
                                    <p className="text-xs font-black uppercase tracking-wider text-slate-500">
                                        {pendingCustomCount > 0
                                            ? `${pendingCustomCount} Active Planner(s) / PDF(s) Assigned To You`
                                            : 'All Assigned Plans & PDFs Completed!'}
                                    </p>
                                )}
                            </div>

                            {isManage && (
                                <button
                                    onClick={() => setShowCustomModal(true)}
                                    className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-2"
                                >
                                    <UploadCloud size={15} /> Assign Custom Plan / Upload PDF
                                </button>
                            )}
                        </div>

                        {customLoading ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl p-16 text-center text-xs font-black uppercase text-slate-400">
                                Loading Teacher Plans &amp; PDFs...
                            </div>
                        ) : customPlans.length === 0 ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center space-y-3">
                                <FileText size={42} className="mx-auto text-[#42A5F5]" />
                                <h3 className="text-lg font-black">No Custom Plans or PDFs Yet</h3>
                                <p className="text-xs font-semibold text-slate-400 max-w-md mx-auto">
                                    {isManage
                                        ? 'Click "Assign Custom Plan / Upload PDF" above to send any teacher a flexible weekly/monthly plan, syllabus notes, or a direct PDF file.'
                                        : 'Custom lesson plans and PDF briefs assigned to you by Admin / Coordinator will appear here.'}
                                </p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {customPlans.map((cp) => {
                                    const isDone = cp.status === 'Completed';
                                    return (
                                        <div
                                            key={cp._id}
                                            className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border shadow-sm space-y-3.5 ${
                                                isDone
                                                    ? 'border-emerald-300 dark:border-emerald-500/40'
                                                    : 'border-slate-200/80 dark:border-slate-800'
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-black uppercase">
                                                        {cp.planScope}
                                                    </span>
                                                    {cp.grade && (
                                                        <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[10px] font-black uppercase">
                                                            Class {cp.grade}
                                                        </span>
                                                    )}
                                                    {cp.subject && (
                                                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase">
                                                            {cp.subject}
                                                        </span>
                                                    )}
                                                </div>

                                                <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${
                                                    isDone
                                                        ? 'bg-emerald-100 text-emerald-700'
                                                        : cp.status === 'In Progress'
                                                            ? 'bg-blue-100 text-[#1E6FD9]'
                                                            : 'bg-amber-100 text-amber-700'
                                                }`}>
                                                    {cp.status}
                                                </span>
                                            </div>

                                            <div>
                                                <h3 className="text-base font-black text-slate-900 dark:text-white">{cp.title}</h3>
                                                <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                                    {isManage
                                                        ? `Assigned to: ${cp.teacherId?.name || 'Teacher'} (${cp.teacherId?.employeeId || 'EMP'})`
                                                        : `Assigned by: ${cp.assignedBy?.name || 'School Admin'}`}
                                                    {cp.validFrom ? ` • ${cp.validFrom}${cp.validTo ? ` → ${cp.validTo}` : ''}` : ''}
                                                </p>
                                            </div>

                                            {cp.description && (
                                                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                                                    {cp.description}
                                                </div>
                                            )}

                                            {cp.attachmentUrl && (
                                                <a
                                                    href={cp.attachmentUrl}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 hover:bg-blue-100/80 transition-colors"
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <div className="p-2 rounded-xl bg-[#42A5F5] text-white shrink-0">
                                                            <FileText size={16} />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <p className="text-xs font-black text-[#1E6FD9] dark:text-[#42A5F5] truncate">
                                                                {cp.attachmentName || 'Planner Document'}
                                                            </p>
                                                            <p className="text-[10px] font-bold text-slate-500 uppercase">
                                                                {(cp.attachmentType || 'FILE').toUpperCase()} • Click to View / Download
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <ExternalLink size={16} className="text-[#42A5F5] shrink-0" />
                                                </a>
                                            )}

                                            <div className="flex items-center justify-end gap-2 pt-1">
                                                {isManage ? (
                                                    <button
                                                        onClick={() => handleDeleteCustomPlan(cp._id)}
                                                        className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white text-[11px] font-black uppercase flex items-center gap-1.5"
                                                    >
                                                        <Trash2 size={13} /> Delete
                                                    </button>
                                                ) : (
                                                    <button
                                                        disabled={busyAction === cp._id}
                                                        onClick={() => handleUpdateCustomStatus(cp._id, isDone ? 'Assigned' : 'Completed')}
                                                        className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase flex items-center gap-1.5 ${
                                                            isDone
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 border border-emerald-200'
                                                                : 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-sm'
                                                        }`}
                                                    >
                                                        <CheckCircle2 size={15} />
                                                        {isDone ? 'Completed ✓ (Undo)' : 'Mark Completed'}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* ==================== MODAL 1: ASSIGN PERIOD PLAN ==================== */}
            {activeSlot && (
                <div className="fixed inset-0 z-[260] flex items-center justify-center p-4">
                    <div onClick={() => setActiveSlot(null)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <form onSubmit={handleSavePlan} className="relative z-10 w-full max-w-lg bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-base font-black text-slate-800 dark:text-white">
                                    Assign Plan • Class {activeSlot.grade} ({activeSlot.subject})
                                </h3>
                                <p className="text-[11px] font-bold text-slate-400">
                                    P{activeSlot.periodIndex} ({activeSlot.startTime} - {activeSlot.endTime}) • {activeSlot.teacherName}
                                </p>
                            </div>
                            <button type="button" onClick={() => setActiveSlot(null)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800">
                                <X size={16} />
                            </button>
                        </div>

                        <div>
                            <p className="text-[10px] font-black uppercase text-slate-400 mb-1.5">1-Tap Quick Templates</p>
                            <div className="flex flex-wrap gap-1.5">
                                {activeSlot.lastHint && (
                                    <button
                                        type="button"
                                        onClick={() => setForm((f) => ({
                                            ...f,
                                            chapterName: activeSlot.lastHint.chapterName || f.chapterName,
                                            targetTopic: `Continue: ${activeSlot.lastHint.topic}`
                                        }))}
                                        className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-[11px] font-black"
                                    >
                                        ✨ Continue Last Topic
                                    </button>
                                )}
                                {QUICK_TOPIC_PRESETS.map((pr) => (
                                    <button
                                        key={pr.label}
                                        type="button"
                                        onClick={() => setForm((f) => ({
                                            ...f,
                                            planType: pr.type,
                                            targetTopic: pr.topic,
                                            homeworkSuggestion: pr.hw
                                        }))}
                                        className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[11px] font-black"
                                    >
                                        {pr.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <p className="text-[10px] font-black uppercase text-slate-400 mb-1.5">Activity Type</p>
                            <div className="flex flex-wrap gap-1.5">
                                {PLAN_TYPES.map((t) => (
                                    <button
                                        key={t}
                                        type="button"
                                        onClick={() => setForm({ ...form, planType: t })}
                                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black ${
                                            form.planType === t
                                                ? 'bg-[#42A5F5] text-white'
                                                : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400'
                                        }`}
                                    >
                                        {t}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="space-y-3">
                            <input
                                type="text"
                                placeholder="Chapter / Unit (Optional)"
                                value={form.chapterName}
                                onChange={(e) => setForm({ ...form, chapterName: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                            <textarea
                                required
                                rows={2}
                                placeholder="What should be taught in this period? *"
                                value={form.targetTopic}
                                onChange={(e) => setForm({ ...form, targetTopic: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold resize-none"
                            />
                            <input
                                type="text"
                                placeholder="Special Instructions (Optional)"
                                value={form.instructions}
                                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                            <input
                                type="text"
                                placeholder="Suggested Homework (Optional)"
                                value={form.homeworkSuggestion}
                                onChange={(e) => setForm({ ...form, homeworkSuggestion: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={busyAction === 'save'}
                            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest shadow-md flex items-center justify-center gap-2"
                        >
                            <Check size={16} /> {busyAction === 'save' ? 'Saving...' : 'Save & Notify Teacher'}
                        </button>
                    </form>
                </div>
            )}

            {/* ==================== MODAL 2: SEND CUSTOM PLAN / UPLOAD PDF ==================== */}
            {showCustomModal && (
                <div className="fixed inset-0 z-[260] flex items-center justify-center p-4">
                    <div onClick={() => setShowCustomModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <form onSubmit={handleCreateCustomPlan} className="relative z-10 w-full max-w-xl bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-base font-black text-slate-800 dark:text-white">
                                    Send Custom Planner / PDF to Teacher(s)
                                </h3>
                                <p className="text-[11px] font-bold text-slate-400">
                                    Write flexible instructions and/or attach any PDF / Image (Max 15MB)
                                </p>
                            </div>
                            <button type="button" onClick={() => setShowCustomModal(false)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800">
                                <X size={16} />
                            </button>
                        </div>

                        {/* Select 1 or Multiple Teachers */}
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                                    <Users size={12} /> Select Teacher(s) * ({customForm.teacherIds.length} Selected)
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setCustomForm((f) => ({
                                        ...f,
                                        teacherIds: f.teacherIds.length === teachers.length ? [] : teachers.map((t) => t._id)
                                    }))}
                                    className="text-[10px] font-black uppercase text-[#42A5F5] hover:underline"
                                >
                                    {customForm.teacherIds.length === teachers.length ? 'Clear All' : 'Select All'}
                                </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700">
                                {teachers.map((t) => {
                                    const active = customForm.teacherIds.includes(t._id);
                                    return (
                                        <button
                                            key={t._id}
                                            type="button"
                                            onClick={() => toggleTargetTeacher(t._id)}
                                            className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all ${
                                                active
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'bg-white dark:bg-[#131C31] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                            }`}
                                        >
                                            {t.name} ({t.employeeId})
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Scope Chips */}
                        <div className="flex flex-wrap gap-1.5">
                            {CUSTOM_SCOPES.map((sc) => (
                                <button
                                    key={sc}
                                    type="button"
                                    onClick={() => setCustomForm({ ...customForm, planScope: sc })}
                                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black ${
                                        customForm.planScope === sc
                                            ? 'bg-indigo-600 text-white'
                                            : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400'
                                    }`}
                                >
                                    {sc}
                                </button>
                            ))}
                        </div>

                        <input
                            type="text"
                            required
                            placeholder="Planner Title * (e.g. January Maths Syllabus Plan / Board Revision Sheet)"
                            value={customForm.title}
                            onChange={(e) => setCustomForm({ ...customForm, title: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                        />

                        <div className="grid grid-cols-2 gap-3">
                            <input
                                type="text"
                                placeholder="Class (Optional, e.g. 10-A)"
                                value={customForm.grade}
                                onChange={(e) => setCustomForm({ ...customForm, grade: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                            <input
                                type="text"
                                placeholder="Subject (Optional, e.g. Physics)"
                                value={customForm.subject}
                                onChange={(e) => setCustomForm({ ...customForm, subject: e.target.value })}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                            />
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">From Date (Optional)</label>
                                <input
                                    type="date"
                                    value={customForm.validFrom}
                                    onChange={(e) => setCustomForm({ ...customForm, validFrom: e.target.value })}
                                    className="w-full p-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">To Date (Optional)</label>
                                <input
                                    type="date"
                                    value={customForm.validTo}
                                    onChange={(e) => setCustomForm({ ...customForm, validTo: e.target.value })}
                                    className="w-full p-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold"
                                />
                            </div>
                        </div>

                        <textarea
                            rows={4}
                            placeholder="Write detailed plan, topics, guidelines or anything freely here (Optional if uploading PDF)..."
                            value={customForm.description}
                            onChange={(e) => setCustomForm({ ...customForm, description: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold resize-y"
                        />

                        {/* Direct PDF / Image Upload Box */}
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pdf,.doc,.docx,image/*"
                            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                            className="hidden"
                        />
                        <div
                            onClick={() => fileInputRef.current?.click()}
                            className="cursor-pointer p-4 rounded-2xl border-2 border-dashed border-blue-300 dark:border-blue-500/40 bg-blue-50/50 dark:bg-blue-500/10 flex items-center justify-between gap-3 hover:border-[#42A5F5] transition-colors"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <UploadCloud size={24} className="text-[#42A5F5] shrink-0" />
                                <div className="min-w-0">
                                    <p className="text-xs font-black text-slate-800 dark:text-white truncate">
                                        {selectedFile ? selectedFile.name : 'Click to Upload PDF, Word Doc or Image (Optional)'}
                                    </p>
                                    <p className="text-[10px] font-bold text-slate-400">
                                        {selectedFile
                                            ? `${(selectedFile.size / 1024).toFixed(0)} KB • Ready to attach`
                                            : 'Max 15MB • Teachers can open & download directly'}
                                    </p>
                                </div>
                            </div>
                            {selectedFile && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedFile(null);
                                    }}
                                    className="p-1.5 rounded-lg bg-rose-100 text-rose-600"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>

                        <button
                            type="submit"
                            disabled={busyAction === 'customSave'}
                            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest shadow-md flex items-center justify-center gap-2"
                        >
                            <Check size={16} />
                            {busyAction === 'customSave'
                                ? 'Uploading & Sending...'
                                : `Send Planner${selectedFile ? ' + PDF' : ''} to ${customForm.teacherIds.length || 0} Teacher(s)`}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
};

export default TeachingPlannerHub;