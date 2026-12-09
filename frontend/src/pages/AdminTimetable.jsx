import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
    ArrowLeft, Plus, Trash2, Save, Calendar, Clock, UploadCloud,
    Download, FileSpreadsheet, Sparkles, Copy, Coffee, Check,
    AlertTriangle, CheckCircle2, Users, Search, ChevronDown, ArrowRight
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Helper: Add minutes to "09:00 AM" -> "09:45 AM"
const addMinutesToTime = (timeStr, minsToAdd = 45) => {
    if (!timeStr || !timeStr.includes(':')) return '09:45 AM';
    const [time, modifier] = timeStr.split(' ');
    let [h, m] = time.split(':').map(Number);
    if (modifier === 'PM' && h !== 12) h += 12;
    if (modifier === 'AM' && h === 12) h = 0;

    let total = (h * 60 + (m || 0) + minsToAdd) % (24 * 60);
    const outH24 = Math.floor(total / 60);
    const outM = total % 60;
    const outMod = outH24 >= 12 ? 'PM' : 'AM';
    let outH12 = outH24 % 12;
    if (outH12 === 0) outH12 = 12;

    return `${String(outH12).padStart(2, '0')}:${String(outM).padStart(2, '0')} ${outMod}`;
};

// Lightweight RFC-safe CSV line parser
const parseCSVText = (text) => {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim());
    if (lines.length < 2) return [];

    const parseLine = (line) => {
        const result = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
                inQuotes = !inQuotes;
            } else if (ch === ',' && !inQuotes) {
                result.push(cur.trim());
                cur = '';
            } else {
                cur += ch;
            }
        }
        result.push(cur.trim());
        return result;
    };

    const headers = parseLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const findVal = (vals, keys) => {
        for (const k of keys) {
            const idx = headers.indexOf(k);
            if (idx !== -1 && vals[idx] !== undefined) return vals[idx];
        }
        return '';
    };

    return lines.slice(1).map((line) => {
        const vals = parseLine(line);
        return {
            grade: findVal(vals, ['grade', 'class', 'classname']),
            day: findVal(vals, ['day', 'weekday']),
            startTime: findVal(vals, ['starttime', 'start', 'from']),
            endTime: findVal(vals, ['endtime', 'end', 'to']),
            subject: findVal(vals, ['subject', 'subjectname']),
            teacherEmpId: findVal(vals, ['teacherempid', 'empid', 'teacher', 'teacherid']),
            room: findVal(vals, ['room', 'roomno']) || 'N/A'
        };
    }).filter(r => r.grade || r.subject || r.day);
};

const AdminTimetable = () => {
    const navigate = useNavigate();
    const csvInputRef = useRef(null);

    const [activeMode, setActiveMode] = useState('builder'); // 'builder' | 'bulk'
    const [grade, setGrade] = useState('');
    const [selectedDays, setSelectedDays] = useState(['Monday']);
    const [slotDuration, setSlotDuration] = useState(45);
    const [msg, setMsg] = useState('');
    const [loading, setLoading] = useState(false);

    const [teachers, setTeachers] = useState([]);
    const [availableGrades, setAvailableGrades] = useState([]);
    const [configuredGrades, setConfiguredGrades] = useState([]);

    const [periods, setPeriods] = useState([
        { startTime: '08:30 AM', endTime: '09:15 AM', subject: '', room: '', teacherEmpId: '' }
    ]);

    const [activeTeacherDropdown, setActiveTeacherDropdown] = useState(null);
    const [activeSubjectDropdown, setActiveSubjectDropdown] = useState(null);

    // Bulk CSV States
    const [isDragging, setIsDragging] = useState(false);
    const [csvFileName, setCsvFileName] = useState('');
    const [csvRows, setCsvRows] = useState([]);
    const [importMode, setImportMode] = useState('replace'); // 'replace' | 'merge'
    const [importResult, setImportResult] = useState(null);
    const [teacherSearch, setTeacherSearch] = useState('');

    useEffect(() => {
        const init = async () => {
            try {
                const [gradesRes, configuredRes, teachersRes] = await Promise.all([
                    API.get('/timetable/meta/student-grades'),
                    API.get('/timetable/grades/list').catch(() => ({ data: [] })),
                    API.get('/timetable/teachers-list')
                ]);
                setAvailableGrades(Array.isArray(gradesRes.data) ? gradesRes.data : []);
                setConfiguredGrades(Array.isArray(configuredRes.data) ? configuredRes.data : []);
                setTeachers(Array.isArray(teachersRes.data) ? teachersRes.data : []);
            } catch (err) {
                console.error('Timetable init error', err);
            }
        };
        init();
    }, []);

    const primaryDay = selectedDays[0] || 'Monday';

    const fetchAvailability = async (index, currentDay, startTime, endTime) => {
        if (!startTime || !endTime || !currentDay) return;
        try {
            const { data } = await API.post('/timetable/meta/available-resources', {
                day: currentDay,
                startTime,
                endTime,
                excludeGrade: grade
            });
            setPeriods(prev => prev.map((p, i) =>
                i === index
                    ? { ...p, teacherStatuses: data.teacherStatuses || {}, occupiedRooms: data.occupiedRooms || [] }
                    : p
            ));
        } catch (err) {
            console.error('Availability check failed');
        }
    };

    const toggleDay = (d) => {
        setSelectedDays(prev => {
            if (prev.includes(d)) {
                return prev.length === 1 ? prev : prev.filter(x => x !== d);
            }
            return [...prev, d];
        });
    };

   const addPeriod = (isBreak = false) => {
        const last = periods[periods.length - 1];
        const nextStart = last?.endTime || '08:30 AM';
        const parsedMins = Math.max(5, Math.min(180, Number(slotDuration) || 45));
        const nextEnd = addMinutesToTime(nextStart, isBreak ? 20 : parsedMins);
        const newSlot = isBreak
            ? { startTime: nextStart, endTime: nextEnd, subject: 'BREAK', room: 'N/A', teacherEmpId: 'BREAK' }
            : { startTime: nextStart, endTime: nextEnd, subject: '', room: last?.room || '', teacherEmpId: '' };

        const nextIndex = periods.length;
        setPeriods(prev => [...prev, newSlot]);
        if (!isBreak) {
            fetchAvailability(nextIndex, primaryDay, nextStart, nextEnd);
        }
    };

    const removePeriod = (index) => {
        setPeriods(prev => prev.filter((_, i) => i !== index));
    };

    const updateTime = (index, field, type, value) => {
        setPeriods(prev => {
            const next = [...prev];
            const currentStr = next[index][field] || '08:30 AM';
            let [time, modifier] = currentStr.split(' ');
            let [hour, minute] = time.split(':');

            if (type === 'hour') hour = value.slice(0, 2);
            if (type === 'minute') minute = value.slice(0, 2);
            if (type === 'period') modifier = value;

            next[index] = { ...next[index], [field]: `${hour}:${minute} ${modifier}` };
            if (type === 'period') {
                fetchAvailability(index, primaryDay, next[index].startTime, next[index].endTime);
            }
            return next;
        });
    };

    const validateTimeOnBlur = (index, field, type) => {
        setPeriods(prev => {
            const next = [...prev];
            let [time, modifier] = (next[index][field] || '08:30 AM').split(' ');
            let [hour, minute] = time.split(':');

            if (type === 'hour') {
                const hr = parseInt(hour, 10);
                hour = isNaN(hr) || hr < 1 ? '01' : hr > 12 ? '12' : String(hr).padStart(2, '0');
            }
            if (type === 'minute') {
                const min = parseInt(minute, 10);
                minute = isNaN(min) || min < 0 ? '00' : min > 59 ? '59' : String(min).padStart(2, '0');
            }

            next[index] = { ...next[index], [field]: `${hour}:${minute} ${modifier}` };
            fetchAvailability(index, primaryDay, next[index].startTime, next[index].endTime);
            return next;
        });
    };

    const handleSaveBuilder = async () => {
        if (!grade) return setMsg('Please select a Class first! ⚠️');
        if (periods.length === 0) return setMsg('Add at least one period slot! ⚠️');

        const incomplete = periods.some(p => !p.startTime || !p.endTime || !p.subject || !p.teacherEmpId);
        if (incomplete) return setMsg('Please fill Time, Teacher, and Subject for every slot! ⚠️');

        setLoading(true);
        try {
            const { data } = await API.post('/timetable/upload-multi-day', {
                grade: grade.trim().toUpperCase(),
                days: selectedDays,
                periods: periods.map(p => ({
                    startTime: p.startTime,
                    endTime: p.endTime,
                    subject: p.subject.trim().toUpperCase(),
                    room: (p.room || 'N/A').trim().toUpperCase() || 'N/A',
                    teacherEmpId: p.teacherEmpId
                }))
            });

            setMsg(data.message || `Timetable saved for Class ${grade}! ✅`);
            if (!configuredGrades.includes(grade.toUpperCase())) {
                setConfiguredGrades(prev => [...prev, grade.toUpperCase()]);
            }
        } catch (err) {
            setMsg(err.response?.data?.message || 'Failed to save timetable! ❌');
        } finally {
            setLoading(false);
        }
    };

    // ==================== BULK CSV HANDLERS ====================
    const handleDownloadBlueprint = () => {
        const sampleEmp1 = teachers[0]?.employeeId || 'EMP001';
        const sampleEmp2 = teachers[1]?.employeeId || sampleEmp1;
        const sampleGrade = availableGrades[0] || '10-A';

        const csvContent =
            'grade,day,startTime,endTime,subject,teacherEmpId,room\n' +
            `${sampleGrade},Monday,08:30 AM,09:15 AM,MATHEMATICS,${sampleEmp1},R-101\n` +
            `${sampleGrade},Monday,09:15 AM,10:00 AM,SCIENCE,${sampleEmp2},R-101\n` +
            `${sampleGrade},Monday,10:00 AM,10:20 AM,BREAK,BREAK,N/A\n` +
            `${sampleGrade},Tuesday,08:30 AM,09:15 AM,MATHEMATICS,${sampleEmp1},R-101`;

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'EduFlowAI_Timetable_Template.csv';
        a.click();
        window.URL.revokeObjectURL(url);
    };

    const handleReadCSVFile = (file) => {
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.csv')) {
            return setMsg('Please upload a .CSV file only! ⚠️');
        }
        setCsvFileName(file.name);
        setImportResult(null);

        const reader = new FileReader();
        reader.onload = (ev) => {
            const parsed = parseCSVText(String(ev.target?.result || ''));
            if (parsed.length === 0) {
                setMsg('CSV file is empty or missing valid columns! ⚠️');
                setCsvRows([]);
                return;
            }
            setCsvRows(parsed);
            setMsg(`Loaded ${parsed.length} slot(s) for preview. Click "Import Timetable" to sync.`);
        };
        reader.readAsText(file);
    };

    const handleExecuteBulkImport = async () => {
        if (csvRows.length === 0) return setMsg('Upload a CSV file first! ⚠️');
        setLoading(true);
        setImportResult(null);
        try {
            const { data } = await API.post('/timetable/bulk-csv-import', {
                rows: csvRows,
                mode: importMode
            });
            setImportResult(data);
            setMsg(data.message || 'Bulk timetable imported! ✅');
            if (data.affectedClasses?.length) {
                setConfiguredGrades(prev => Array.from(new Set([...prev, ...data.affectedClasses])));
            }
        } catch (err) {
            setMsg(err.response?.data?.message || 'Bulk import failed! ❌');
        } finally {
            setLoading(false);
        }
    };

    const filteredTeachersRef = useMemo(() => {
        const q = teacherSearch.trim().toLowerCase();
        if (!q) return teachers;
        return teachers.filter(t =>
            (t.name || '').toLowerCase().includes(q) ||
            (t.employeeId || '').toLowerCase().includes(q) ||
            (t.subjects || []).some(s => s.toLowerCase().includes(q))
        );
    }, [teachers, teacherSearch]);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {/* ==================== EXECUTIVE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <div className="max-w-6xl mx-auto relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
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
                                <Sparkles size={11} /> Timetable Creation Studio
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                Build &amp; Import Timetables
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                Create a class schedule with multi-day replication or bulk-upload via CSV
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <div className="bg-slate-900/20 backdrop-blur-md p-1.5 rounded-2xl border border-white/20 flex gap-1.5">
                            <button
                                type="button"
                                onClick={() => setActiveMode('builder')}
                                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all ${
                                    activeMode === 'builder' ? 'bg-white text-[#1E6FD9] shadow-md' : 'text-white/85 hover:bg-white/10'
                                }`}
                            >
                                <Clock size={14} /> Class Builder
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveMode('bulk')}
                                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all ${
                                    activeMode === 'bulk' ? 'bg-white text-[#1E6FD9] shadow-md' : 'text-white/85 hover:bg-white/10'
                                }`}
                            >
                                <FileSpreadsheet size={14} /> Bulk CSV Import
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={() => navigate('/admin/edit-timetable')}
                            className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                        >
                            Master Matrix <ArrowRight size={14} />
                        </button>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN WORKSPACE ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20">
                <AnimatePresence mode="wait">
                    {activeMode === 'bulk' ? (
                        /* ==================== TAB 2: BULK CSV IMPORTER ==================== */
                        <motion.div
                            key="bulk"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-6"
                        >
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                                {/* Left: Blueprint & Upload Zone */}
                                <div className="lg:col-span-7 bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-lg space-y-5">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div>
                                            <h3 className="text-base font-black text-slate-800 dark:text-white flex items-center gap-2">
                                                <UploadCloud size={20} className="text-[#42A5F5]" /> Upload Timetable CSV
                                            </h3>
                                            <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                                Supports multiple classes &amp; all 6 weekdays in one file
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleDownloadBlueprint}
                                            className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] hover:bg-blue-100 dark:hover:bg-blue-500/25 text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all"
                                        >
                                            <Download size={14} /> Template (.CSV)
                                        </button>
                                    </div>

                                    <input
                                        ref={csvInputRef}
                                        type="file"
                                        accept=".csv"
                                        hidden
                                        onChange={(e) => {
                                            handleReadCSVFile(e.target.files?.[0]);
                                            e.target.value = '';
                                        }}
                                    />

                                    <div
                                        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                                        onDragLeave={() => setIsDragging(false)}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            setIsDragging(false);
                                            handleReadCSVFile(e.dataTransfer.files?.[0]);
                                        }}
                                        onClick={() => csvInputRef.current?.click()}
                                        className={`rounded-3xl border-2 border-dashed p-8 text-center cursor-pointer transition-all ${
                                            isDragging
                                                ? 'border-[#42A5F5] bg-blue-50/70 dark:bg-blue-500/10'
                                                : 'border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-[#0B1120] hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] flex items-center justify-center mx-auto mb-3">
                                            <FileSpreadsheet size={28} />
                                        </div>
                                        <p className="text-sm font-black text-slate-800 dark:text-white">
                                            {csvFileName ? `Selected: ${csvFileName} (${csvRows.length} slots)` : 'Click to browse or drag & drop CSV file here'}
                                        </p>
                                        <p className="text-[11px] font-semibold text-slate-400 mt-1">
                                            Columns: grade, day, startTime, endTime, subject, teacherEmpId (or Name), room
                                        </p>
                                    </div>

                                    {/* Import Mode Toggle + Action */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                                        <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                                            <button
                                                type="button"
                                                onClick={() => setImportMode('replace')}
                                                className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all ${
                                                    importMode === 'replace' ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm' : 'text-slate-500'
                                                }`}
                                            >
                                                Replace Matching Days
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setImportMode('merge')}
                                                className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all ${
                                                    importMode === 'merge' ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm' : 'text-slate-500'
                                                }`}
                                            >
                                                Append to Existing
                                            </button>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={loading || csvRows.length === 0}
                                            onClick={handleExecuteBulkImport}
                                            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#42A5F5] to-blue-600 disabled:opacity-40 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                        >
                                            {loading ? (
                                                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                            ) : (
                                                <Check size={15} />
                                            )}
                                            Import {csvRows.length || ''} Slots
                                        </button>
                                    </div>
                                </div>

                                {/* Right: Live Faculty EMP ID Cheat Sheet */}
                                <div className="lg:col-span-5 bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-lg flex flex-col">
                                    <div className="flex items-center justify-between mb-3">
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                            <Users size={16} className="text-[#42A5F5]" /> Faculty EMP ID Reference
                                        </h3>
                                        <span className="text-[10px] font-black text-slate-400 uppercase">Tap ID to Copy</span>
                                    </div>

                                    <div className="relative mb-3">
                                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            placeholder="Search faculty or subject..."
                                            value={teacherSearch}
                                            onChange={(e) => setTeacherSearch(e.target.value)}
                                            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                        />
                                    </div>

                                    <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1 flex-1">
                                        {filteredTeachersRef.map(t => (
                                            <div
                                                key={t.employeeId}
                                                onClick={() => {
                                                    navigator.clipboard?.writeText(t.employeeId);
                                                    setMsg(`Copied ${t.employeeId} (${t.name})`);
                                                }}
                                                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 hover:border-[#42A5F5] cursor-pointer flex items-center justify-between gap-2 transition-all"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-xs font-black text-slate-800 dark:text-white truncate">{t.name}</p>
                                                    <p className="text-[10px] font-semibold text-slate-400 truncate">
                                                        {(t.subjects || []).join(', ') || 'No subjects'}
                                                    </p>
                                                </div>
                                                <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black shrink-0 flex items-center gap-1">
                                                    {t.employeeId} <Copy size={10} />
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Import Result Banner & Conflicts */}
                            {importResult && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400">
                                            <CheckCircle2 size={20} />
                                            <span className="text-sm font-black">
                                                Saved {importResult.savedSlots} slots across {importResult.affectedClasses?.length || 0} class(es)
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => navigate('/admin/edit-timetable')}
                                            className="text-xs font-black text-[#42A5F5] hover:underline"
                                        >
                                            Inspect in Master Matrix →
                                        </button>
                                    </div>

                                    {importResult.errors?.length > 0 && (
                                        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                                            <p className="text-xs font-black text-rose-500 uppercase flex items-center gap-1.5">
                                                <AlertTriangle size={14} /> Skipped / Conflicting Rows ({importResult.errors.length})
                                            </p>
                                            <div className="max-h-48 overflow-y-auto space-y-1.5">
                                                {importResult.errors.map((e, i) => (
                                                    <div key={i} className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-xs font-bold text-rose-600 dark:text-rose-300">
                                                        Row {e.row}: {e.reason}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Live CSV Preview Table before Save */}
                            {csvRows.length > 0 && (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                    <div className="flex items-center justify-between mb-4">
                                        <h4 className="text-xs font-black uppercase tracking-widest text-slate-400">
                                            Live CSV Preview ({csvRows.length} rows)
                                        </h4>
                                        <button
                                            type="button"
                                            onClick={() => { setCsvRows([]); setCsvFileName(''); setImportResult(null); }}
                                            className="text-xs font-black text-rose-500 hover:underline"
                                        >
                                            Clear Preview
                                        </button>
                                    </div>
                                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                                        <table className="w-full text-left text-xs">
                                            <thead className="sticky top-0 bg-slate-50 dark:bg-[#0B1120] text-[10px] font-black uppercase text-slate-400">
                                                <tr>
                                                    <th className="p-3">#</th>
                                                    <th className="p-3">Class</th>
                                                    <th className="p-3">Day</th>
                                                    <th className="p-3">Time Slot</th>
                                                    <th className="p-3">Subject</th>
                                                    <th className="p-3">Teacher</th>
                                                    <th className="p-3">Room</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-bold">
                                                {csvRows.slice(0, 60).map((r, i) => (
                                                    <tr key={i} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                                        <td className="p-3 text-slate-400">{i + 1}</td>
                                                        <td className="p-3 uppercase text-[#42A5F5]">{r.grade}</td>
                                                        <td className="p-3">{r.day}</td>
                                                        <td className="p-3 whitespace-nowrap">{r.startTime} - {r.endTime}</td>
                                                        <td className="p-3 uppercase">{r.subject}</td>
                                                        <td className="p-3">{r.teacherEmpId}</td>
                                                        <td className="p-3 uppercase text-slate-400">{r.room}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </motion.div>
                    ) : (
                        /* ==================== TAB 1: SINGLE CLASS QUICK BUILDER ==================== */
                        <motion.div
                            key="builder"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-6"
                        >
                            {/* Top Configuration Card */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 border border-slate-200/80 dark:border-slate-800 shadow-lg space-y-5">
                                {/* Row 1: Class Chips + Slot Duration */}
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                    <div className="flex-1 min-w-0">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                                            1. Select Target Class
                                        </p>
                                        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                                            {availableGrades.map(g => {
                                                const active = grade === g;
                                                const hasTT = configuredGrades.includes(g.toUpperCase());
                                                return (
                                                    <button
                                                        key={g}
                                                        type="button"
                                                        onClick={() => setGrade(g)}
                                                        className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase whitespace-nowrap border flex items-center gap-1.5 transition-all ${
                                                            active
                                                                ? 'bg-[#42A5F5] text-white border-[#42A5F5] shadow-md shadow-blue-500/25'
                                                                : 'bg-slate-50 dark:bg-[#0B1120] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                                        }`}
                                                    >
                                                        {g}
                                                        {hasTT && (
                                                            <span
                                                                title="Timetable exists"
                                                                className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : 'bg-emerald-500'}`}
                                                            />
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <div className="shrink-0">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                                            Auto Slot Length (Mins)
                                        </p>
                                        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl">
                                            {[30, 35, 40, 45, 60].map(m => (
                                                <button
                                                    key={m}
                                                    type="button"
                                                    onClick={() => setSlotDuration(m)}
                                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition-all ${
                                                        Number(slotDuration) === m
                                                            ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                                            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                                                    }`}
                                                >
                                                    {m}m
                                                </button>
                                            ))}
                                            <div className="flex items-center bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 ml-0.5">
                                                <input
                                                    type="number"
                                                    min={5}
                                                    max={180}
                                                    placeholder="Min"
                                                    value={slotDuration}
                                                    onChange={(e) => setSlotDuration(e.target.value.replace(/\D/g, '').slice(0, 3))}
                                                    onBlur={() => {
                                                        const n = Number(slotDuration);
                                                        if (!n || n < 5) setSlotDuration(30);
                                                        else if (n > 180) setSlotDuration(180);
                                                    }}
                                                    className="w-10 bg-transparent text-center text-xs font-black text-[#42A5F5] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                />
                                                <span className="text-[10px] font-black text-slate-400">m</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Row 2: Multi-Day Replication Selector */}
                                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                    <div>
                                        <div className="flex items-center gap-3 mb-2">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                                2. Apply Schedule To Days ({selectedDays.length} Selected)
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedDays(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])}
                                                className="text-[10px] font-black text-[#42A5F5] hover:underline uppercase"
                                            >
                                                Mon–Fri
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedDays([...ALL_DAYS])}
                                                className="text-[10px] font-black text-emerald-500 hover:underline uppercase"
                                            >
                                                All 6 Days
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {ALL_DAYS.map(d => {
                                                const active = selectedDays.includes(d);
                                                return (
                                                    <button
                                                        key={d}
                                                        type="button"
                                                        onClick={() => toggleDay(d)}
                                                        className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
                                                            active
                                                                ? 'bg-blue-50 dark:bg-blue-500/20 text-[#42A5F5] border-[#42A5F5]'
                                                                : 'bg-slate-50 dark:bg-[#0B1120] text-slate-500 border-slate-200 dark:border-slate-700'
                                                        }`}
                                                    >
                                                        {d.slice(0, 3)}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => addPeriod(false)}
                                            className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-[#42A5F5] text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                        >
                                            <Plus size={15} /> Add Period
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => addPeriod(true)}
                                            className="px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                        >
                                            <Coffee size={15} /> Break
                                        </button>
                                        <button
                                            type="button"
                                            disabled={loading}
                                            onClick={handleSaveBuilder}
                                            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 flex items-center gap-2 active:scale-95 transition-all"
                                        >
                                            <Save size={15} /> {loading ? 'Saving...' : `Publish (${selectedDays.length}d)`}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Period Builder Cards */}
                            {!grade ? (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-20 text-center">
                                    <Calendar className="mx-auto text-slate-300 dark:text-slate-600 mb-3" size={48} />
                                    <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                                        Select a class above to build its period chain
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {periods.map((p, index) => {
                                        const isBreak = p.teacherEmpId === 'BREAK' || p.subject === 'BREAK';
                                        const selectedTeacher = teachers.find(t => t.employeeId === p.teacherEmpId);
                                        const isRoomBusy = p.room && p.room !== 'N/A' && (p.occupiedRooms || []).some(r => r.toUpperCase() === p.room.toUpperCase());

                                        return (
                                            <div
                                                key={index}
                                                className={`bg-white dark:bg-[#131C31] p-4 md:p-5 rounded-3xl border shadow-sm transition-all relative ${
                                                    (activeTeacherDropdown === index || activeSubjectDropdown === index) ? 'z-40' : 'z-10'
                                                } ${
                                                    isBreak
                                                        ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50/40 dark:bg-amber-500/5'
                                                        : 'border-slate-200/80 dark:border-slate-800'
                                                }`}
                                            >
                                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
                                                    {/* Slot Badge */}
                                                    <div className="lg:col-span-1 flex items-center justify-between lg:justify-start gap-2">
                                                        <span className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase ${
                                                            isBreak ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-600' : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                                        }`}>
                                                            {isBreak ? 'BRK' : `P${index + 1}`}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => removePeriod(index)}
                                                            className="lg:hidden p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>

                                                    {/* Time Range Inputs */}
                                                    <div className="lg:col-span-4 flex items-center gap-2">
                                                        {['startTime', 'endTime'].map((field, fIdx) => (
                                                            <React.Fragment key={field}>
                                                                <div className="flex-1 bg-slate-50 dark:bg-[#0B1120] px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-0.5">
                                                                    <input
                                                                        type="number"
                                                                        className="w-8 bg-transparent text-center text-sm font-black text-[#42A5F5] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                        value={p[field] ? p[field].split(':')[0] : ''}
                                                                        onChange={(e) => updateTime(index, field, 'hour', e.target.value)}
                                                                        onBlur={() => validateTimeOnBlur(index, field, 'hour')}
                                                                    />
                                                                    <span className="font-black text-slate-400">:</span>
                                                                    <input
                                                                        type="number"
                                                                        className="w-8 bg-transparent text-center text-sm font-black text-[#42A5F5] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                        value={p[field] ? p[field].split(':')[1]?.split(' ')[0] : ''}
                                                                        onChange={(e) => updateTime(index, field, 'minute', e.target.value)}
                                                                        onBlur={() => validateTimeOnBlur(index, field, 'minute')}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const mod = p[field]?.includes('AM') ? 'PM' : 'AM';
                                                                            updateTime(index, field, 'period', mod);
                                                                        }}
                                                                        className="ml-1 text-[10px] font-black px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                                                    >
                                                                        {p[field]?.split(' ')[1] || 'AM'}
                                                                    </button>
                                                                </div>
                                                                {fIdx === 0 && <span className="text-slate-400 font-black">-</span>}
                                                            </React.Fragment>
                                                        ))}
                                                    </div>

                                                    {isBreak ? (
                                                        <div className="lg:col-span-6 flex items-center gap-2 text-amber-600 dark:text-amber-400 font-black text-xs uppercase tracking-wider px-2">
                                                            <Coffee size={16} /> Scheduled Recess / Lunch Break
                                                        </div>
                                                    ) : (
                                                        <>
                                                            {/* Teacher Dropdown */}
                                                            <div className="lg:col-span-3 relative">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const opening = activeTeacherDropdown !== index;
                                                                        setActiveSubjectDropdown(null);
                                                                        setActiveTeacherDropdown(opening ? index : null);
                                                                        if (opening) fetchAvailability(index, primaryDay, p.startTime, p.endTime);
                                                                    }}
                                                                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0B1120] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-black uppercase"
                                                                >
                                                                    <span className={`truncate ${selectedTeacher ? 'text-slate-800 dark:text-white' : 'text-slate-400'}`}>
                                                                        {selectedTeacher ? selectedTeacher.name : 'Select Teacher'}
                                                                    </span>
                                                                    <ChevronDown size={14} className="text-slate-400 shrink-0" />
                                                                </button>

                                                                <AnimatePresence>
                                                                    {activeTeacherDropdown === index && (
                                                                        <>
                                                                            <div className="fixed inset-0 z-40" onClick={() => setActiveTeacherDropdown(null)} />
                                                                            <motion.div
                                                                                initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}
                                                                                className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl z-50 overflow-hidden max-h-52 overflow-y-auto"
                                                                            >
                                                                                {teachers.map(t => {
                                                                                    const tStatus = p.teacherStatuses?.[t.employeeId] || 'Free';
                                                                                    const isFree = tStatus === 'Free';
                                                                                    return (
                                                                                        <button
                                                                                            type="button"
                                                                                            key={t.employeeId}
                                                                                            onClick={() => {
                                                                                                setPeriods(prev => prev.map((slot, i) =>
                                                                                                    i === index
                                                                                                        ? { ...slot, teacherEmpId: t.employeeId, subject: t.subjects?.length === 1 ? t.subjects[0] : '' }
                                                                                                        : slot
                                                                                                ));
                                                                                                setActiveTeacherDropdown(null);
                                                                                            }}
                                                                                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left border-b border-slate-100 dark:border-slate-700/60 hover:bg-slate-50 dark:hover:bg-slate-800"
                                                                                        >
                                                                                            <div className="min-w-0">
                                                                                                <p className="text-xs font-black text-slate-800 dark:text-white truncate">{t.name}</p>
                                                                                                <p className="text-[10px] font-semibold text-slate-400 truncate">
                                                                                                    {(t.subjects || []).join(', ') || t.employeeId}
                                                                                                </p>
                                                                                            </div>
                                                                                            <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase shrink-0 ${
                                                                                                isFree ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600' : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                                                            }`}>
                                                                                                {tStatus}
                                                                                            </span>
                                                                                        </button>
                                                                                    );
                                                                                })}
                                                                            </motion.div>
                                                                        </>
                                                                    )}
                                                                </AnimatePresence>
                                                            </div>

                                                            {/* Subject Dropdown */}
                                                            <div className="lg:col-span-2 relative">
                                                                <button
                                                                    type="button"
                                                                    disabled={!p.teacherEmpId}
                                                                    onClick={() => {
                                                                        setActiveTeacherDropdown(null);
                                                                        setActiveSubjectDropdown(activeSubjectDropdown === index ? null : index);
                                                                    }}
                                                                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0B1120] disabled:opacity-45 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-black uppercase"
                                                                >
                                                                    <span className={`truncate ${p.subject ? 'text-slate-800 dark:text-white' : 'text-slate-400'}`}>
                                                                        {p.subject || 'Subject'}
                                                                    </span>
                                                                    <ChevronDown size={14} className="text-slate-400 shrink-0" />
                                                                </button>

                                                                <AnimatePresence>
                                                                    {activeSubjectDropdown === index && (
                                                                        <>
                                                                            <div className="fixed inset-0 z-40" onClick={() => setActiveSubjectDropdown(null)} />
                                                                            <motion.div
                                                                                initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}
                                                                                className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl z-50 overflow-hidden"
                                                                            >
                                                                                {(selectedTeacher?.subjects || []).map(sub => (
                                                                                    <button
                                                                                        type="button"
                                                                                        key={sub}
                                                                                        onClick={() => {
                                                                                            setPeriods(prev => prev.map((slot, i) => i === index ? { ...slot, subject: sub } : slot));
                                                                                            setActiveSubjectDropdown(null);
                                                                                        }}
                                                                                        className="w-full text-left px-3.5 py-2.5 text-xs font-black uppercase text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-700/60 last:border-none"
                                                                                    >
                                                                                        {sub}
                                                                                    </button>
                                                                                ))}
                                                                            </motion.div>
                                                                        </>
                                                                    )}
                                                                </AnimatePresence>
                                                            </div>

                                                            {/* Room Input */}
                                                            <div className="lg:col-span-1">
                                                                <input
                                                                    type="text"
                                                                    placeholder="Room"
                                                                    value={p.room}
                                                                    onChange={(e) => setPeriods(prev => prev.map((slot, i) => i === index ? { ...slot, room: e.target.value } : slot))}
                                                                    className={`w-full px-2.5 py-2.5 bg-slate-50 dark:bg-[#0B1120] rounded-xl border text-xs font-black text-center uppercase outline-none ${
                                                                        isRoomBusy ? 'border-rose-400 text-rose-500' : 'border-slate-200 dark:border-slate-700 focus:border-[#42A5F5]'
                                                                    }`}
                                                                />
                                                            </div>
                                                        </>
                                                    )}

                                                    {/* Delete Desktop Button */}
                                                    <div className="hidden lg:flex lg:col-span-1 justify-end">
                                                        <button
                                                            type="button"
                                                            onClick={() => removePeriod(index)}
                                                            className="p-2.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-all"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {msg && <Toast message={msg} onClose={() => setMsg('')} />}
        </div>
    );
};

export default AdminTimetable;