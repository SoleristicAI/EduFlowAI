import React, { useState, useEffect, useRef } from 'react';
import {
    ArrowLeft, Calendar, Plus, Trash2, ChevronDown, RefreshCw, AlertTriangle,
    Layers, Text, History, Upload, Download, FileSpreadsheet, X, CheckCircle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';

const AdminAcademicCalendar = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [eventsList, setEventsClasses] = useState([]);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });

    // --- VIEW STATE ENGINE ---
    const [viewMode, setViewMode] = useState('list');
    const [durationMode, setDurationMode] = useState('single');

    // Modals & Custom Picker States
    const [showResetConfirm, setShowResetConfirm] = useState(false);
    const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);

    // 🔥 CSV BULK UPLOAD MODAL STATES 🔥
    const [showCsvModal, setShowCsvModal] = useState(false);
    const [csvFileName, setCsvFileName] = useState('');
    const [parsedCsvRows, setParsedCsvRows] = useState([]);
    const [isUploadingCsv, setIsUploadingCsv] = useState(false);
    const csvInputRef = useRef(null);

    // Separate calendar open states
    const [isCalendarOpen, setIsDateCalendarOpen] = useState(false);
    const [isFromCalendarOpen, setIsFromCalendarOpen] = useState(false);
    const [isToCalendarOpen, setIsToCalendarOpen] = useState(false);

    const [viewDate, setViewDate] = useState(new Date());

    // Form Context
    const [formData, setFormData] = useState({ title: '', description: '', eventType: '', date: '', fromDate: '', toDate: '' });

    const typeRef = useRef(null);
    const dateRef = useRef(null);
    const fromDateRef = useRef(null);
    const toDateRef = useRef(null);

    const eventColorMap = {
        'Holiday': { badge: 'bg-red-50 text-red-600 border-red-100', dot: 'bg-red-500' },
        'Exam': { badge: 'bg-amber-50 text-amber-600 border-amber-100', dot: 'bg-amber-500' },
        'PTM': { badge: 'bg-indigo-50 text-indigo-600 border-indigo-100', dot: 'bg-indigo-500' },
        'Event': { badge: 'bg-emerald-50 text-emerald-600 border-emerald-100', dot: 'bg-emerald-500' }
    };

    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);

    useEffect(() => {
        const init = async () => {
            if (!activeSession) {
                const sessionRes = await API.get('/users/general/session-info');
                setActiveSession(sessionRes.data.activeSession);
                setAvailableSessions(sessionRes.data.allAvailableSessions);
                fetchCalendarEvents(sessionRes.data.activeSession);
            } else {
                fetchCalendarEvents(activeSession);
            }
        };
        init();

        const handleOutsideClick = (e) => {
            if (typeRef.current && !typeRef.current.contains(e.target)) setIsTypeDropdownOpen(false);
            if (dateRef.current && !dateRef.current.contains(e.target)) setIsDateCalendarOpen(false);
            if (fromDateRef.current && !fromDateRef.current.contains(e.target)) setIsFromCalendarOpen(false);
            if (toDateRef.current && !toDateRef.current.contains(e.target)) setIsToCalendarOpen(false);
        };
        document.addEventListener("mousedown", handleOutsideClick);
        return () => document.removeEventListener("mousedown", handleOutsideClick);
    }, [activeSession, viewMode]);

    const triggerToast = (message, type = "success") => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3500);
    };

    const fetchCalendarEvents = async (sessionParam) => {
        const query = sessionParam || activeSession;
        if (!query) return;
        try {
            const { data } = await API.get(`/academic-calendar/all-events?session=${query}`);
            setEventsClasses(data);
        } catch (err) { console.error(err); }
    };

    // =========================================================================
    // 🔥 CSV TEMPLATE DOWNLOADER & SMART PARSER ENGINE 🔥
    // =========================================================================
    const handleDownloadCsvTemplate = () => {
        const startYear = activeSession?.split('-')[0] || new Date().getFullYear();
        const endYear = activeSession?.split('-')[1] || (Number(startYear) + 1);

        const csvRows = [
            ['Title', 'EventType', 'Date', 'ToDate', 'Description'],
            ['New Academic Session Begins', 'Event', `01-04-${startYear}`, '', 'First day of school for all classes'],
            ['Summer Vacation', 'Holiday', `15-05-${startYear}`, `30-06-${startYear}`, 'School closed for summer break'],
            ['Independence Day Celebration', 'Holiday', `15-08-${startYear}`, '', 'Flag hoisting at 8:00 AM'],
            ['Half Yearly Examinations', 'Exam', `15-09-${startYear}`, `30-09-${startYear}`, 'Term 1 exams for Classes 1 to 12'],
            ['Parent Teacher Meeting (Term 1)', 'PTM', `10-10-${startYear}`, '', 'Timings: 9:00 AM to 1:00 PM'],
            ['Winter Vacation', 'Holiday', `25-12-${startYear}`, `05-01-${endYear}`, 'School reopens on 6th January'],
            ['Annual Final Examinations', 'Exam', `01-03-${endYear}`, `18-03-${endYear}`, 'Final session assessment']
        ];

        const csvContent = csvRows
            .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
            .join('\n');

        const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Academic_Calendar_Template_${activeSession || 'Session'}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        triggerToast("CSV Template Downloaded! Fill & Upload 📄", "success");
    };

    // RFC-4180 CSV line splitter (handles commas inside quotes cleanly)
    const splitCsvLine = (line) => {
        const result = [];
        let current = '';
        let inQuotes = false;

        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
                if (inQuotes && line[i + 1] === '"') {
                    current += '"';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (char === ',' && !inQuotes) {
                result.push(current.trim());
                current = '';
            } else {
                current += char;
            }
        }
        result.push(current.trim());
        return result;
    };

    // Flexible Date Validator (supports DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD)
    const normalizeCsvDate = (raw) => {
        if (!raw) return null;
        const cleaned = String(raw).trim().replace(/\//g, '-');
        const parts = cleaned.split('-');
        if (parts.length !== 3) return null;

        let day, month, year;
        if (parts[0].length === 4) {
            [year, month, day] = parts.map(Number);
        } else {
            [day, month, year] = parts.map(Number);
            if (year < 100) year += 2000;
        }

        if (!day || !month || !year || month < 1 || month > 12 || day < 1 || day > 31) return null;
        const dt = new Date(year, month - 1, day);
        if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null;

        return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
    };

    const handleCsvFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.name.toLowerCase().endsWith('.csv')) {
            return triggerToast("Please upload a valid .csv file! ⚠️", "error");
        }

        setCsvFileName(file.name);
        const reader = new FileReader();

        reader.onload = (event) => {
            const rawText = String(event.target?.result || '').replace(/^\uFEFF/, '');
            const lines = rawText.split(/\r?\n/).filter(l => l.trim() !== '');

            if (lines.length < 2) {
                setParsedCsvRows([]);
                return triggerToast("CSV file is empty or missing data rows! ⚠️", "error");
            }

            // Detect column indexes flexibly from Header row
            const headers = splitCsvLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
            const titleIdx = headers.findIndex(h => h.includes('title') || h.includes('name') || h.includes('event'));
            const typeIdx = headers.findIndex(h => h.includes('type') || h.includes('category'));
            const dateIdx = headers.findIndex(h => h === 'date' || h === 'fromdate' || h === 'startdate');
            const toDateIdx = headers.findIndex(h => h === 'todate' || h === 'enddate');
            const descIdx = headers.findIndex(h => h.includes('desc') || h.includes('note') || h.includes('detail'));

            const validTypeMap = { holiday: 'Holiday', exam: 'Exam', ptm: 'PTM', event: 'Event' };
            const rows = [];

            for (let i = 1; i < lines.length; i++) {
                const cols = splitCsvLine(lines[i]);
                const title = cols[titleIdx >= 0 ? titleIdx : 0] || '';
                const rawType = cols[typeIdx >= 0 ? typeIdx : 1] || '';
                const rawDate = cols[dateIdx >= 0 ? dateIdx : 2] || '';
                const rawToDate = toDateIdx >= 0 ? (cols[toDateIdx] || '') : (cols[3] || '');
                const description = descIdx >= 0 ? (cols[descIdx] || '') : (cols[4] || '');

                if (!title && !rawType && !rawDate) continue;

                const normalizedType = validTypeMap[rawType.trim().toLowerCase()] || '';
                const normalizedDate = normalizeCsvDate(rawDate);
                const normalizedToDate = rawToDate ? normalizeCsvDate(rawToDate) : '';

                const errors = [];
                if (!title) errors.push('Missing Title');
                if (!normalizedType) errors.push('Type must be Holiday/Exam/PTM/Event');
                if (!normalizedDate) errors.push('Invalid Date (use DD-MM-YYYY)');

                rows.push({
                    rowNumber: i + 1,
                    title,
                    eventType: normalizedType || rawType,
                    date: normalizedDate || rawDate,
                    toDate: normalizedToDate || '',
                    description,
                    isValid: errors.length === 0,
                    errorText: errors.join(', ')
                });
            }

            setParsedCsvRows(rows);
        };

        reader.readAsText(file);
        e.target.value = ''; // Reset input so same file can be re-selected
    };

    const handleBulkCsvUpload = async () => {
        const validRows = parsedCsvRows.filter(r => r.isValid);
        if (validRows.length === 0) {
            return triggerToast("No valid rows to import! Fix CSV errors first ⚠️", "error");
        }

        setIsUploadingCsv(true);
        try {
            const { data } = await API.post('/academic-calendar/bulk-declare', {
                session: activeSession,
                events: validRows.map(r => ({
                    title: r.title,
                    eventType: r.eventType,
                    date: r.date,
                    toDate: r.toDate,
                    description: r.description
                }))
            });

            triggerToast(data.message || `${validRows.length} Events Imported! 📅`, "success");
            setShowCsvModal(false);
            setParsedCsvRows([]);
            setCsvFileName('');
            fetchCalendarEvents(activeSession);
        } catch (err) {
            triggerToast(err.response?.data?.message || "Bulk upload failed! ❌", "error");
        } finally {
            setIsUploadingCsv(false);
        }
    };

    const closeCsvModal = () => {
        setShowCsvModal(false);
        setParsedCsvRows([]);
        setCsvFileName('');
    };

    const handleFormSubmit = async (e) => {
        e.preventDefault();

        if (durationMode === 'single') {
            if (!formData.title || !formData.eventType || !formData.date) {
                return triggerToast("Please fill all compulsory fields! ⚠️", "error");
            }
        } else {
            if (!formData.title || !formData.eventType || !formData.fromDate || !formData.toDate) {
                return triggerToast("Please select both From and To dates! ⚠️", "error");
            }
        }

        setLoading(true);
        try {
            const finalPayload = {
                title: formData.title,
                eventType: formData.eventType,
                description: durationMode === 'single'
                    ? formData.description
                    : `${formData.description ? formData.description + ' | ' : ''}Duration: From ${formData.fromDate} To ${formData.toDate}`,
                date: durationMode === 'single' ? formData.date : formData.fromDate
            };

            await API.post('/academic-calendar/declare', finalPayload);
            triggerToast("Academic Schedule Broadcasted! 📡", "success");
            setViewMode('list');
            setFormData({ title: '', description: '', eventType: '', date: '', fromDate: '', toDate: '' });
            setDurationMode('single');
            fetchCalendarEvents();
        } catch (err) {
            triggerToast(err.response?.data?.message || "Failed to save event.", "error");
        } finally { setLoading(false); }
    };

    const handleDeleteEvent = async (id) => {
        if (!window.confirm("Are you sure you want to remove this schedule event?")) return;
        try {
            await API.delete(`/academic-calendar/${id}`);
            triggerToast("Event Deleted 🗑️", "success");
            fetchCalendarEvents();
        } catch (err) { triggerToast("Deletion failed.", "error"); }
    };

    const executeGlobalReset = async () => {
        setLoading(true);
        try {
            await API.delete(`/academic-calendar/actions/reset-year?session=${activeSession}`);
            triggerToast(`${activeSession} Calendar Wiped out! 🧹`, "success");
            setShowResetConfirm(false);
            fetchCalendarEvents();
        } catch (err) { triggerToast("Reset failed.", "error"); }
        finally { setLoading(false); }
    };

    // Helper to compare dates strictly
    const parseDateStr = (dateStr) => {
        if (!dateStr) return null;
        const [d, m, y] = dateStr.split('-');
        const dt = new Date(y, m - 1, d);
        dt.setHours(0, 0, 0, 0);
        return dt;
    };

    const validCsvCount = parsedCsvRows.filter(r => r.isValid).length;
    const invalidCsvCount = parsedCsvRows.length - validCsvCount;

    return (
        <div className="min-h-screen bg-[#F8FAFC] pb-24 font-sans italic text-slate-800 text-[15px] overflow-x-hidden fixed inset-0 overflow-y-auto">
            {showToast.show && <Toast message={showToast.message} type={showToast.type} onClose={() => setShowToast({ show: false, message: '', type: '' })} />}

            {/* BASE HEADER */}
            <div className="relative text-white px-6 pt-12 pb-24">

                {/* 1. Background Layers - Sent to Back (z-0) */}
                <div className="absolute inset-0 bg-[#42A5F5] rounded-b-[4rem] shadow-lg z-0"></div>
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50 rounded-b-[4rem] z-0"></div>

                {/* 2. Top Row Content - Brought to Front (z-[100]) */}
                <div className="flex justify-between items-center gap-2 relative z-[100]">

                    {/* Back Button */}
                    <button
                        onClick={() => {
                            if (viewMode === 'declare') setViewMode('list');
                            else navigate(-1);
                        }}
                        className="p-2 md:p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    {/* Center Content */}
                    <div className="text-center absolute left-1/2 -translate-x-1/2 flex flex-col items-center">
                        <h1 className="text-4xl md:text-4xl font-black italic tracking-tight capitalize whitespace-nowrap">
                            {viewMode === 'declare' ? 'New Schedule' : 'Calendar Hub'}
                        </h1>

                        {/* 🔥 SESSION GLASS DROPDOWN 🔥 */}
                        <div className="relative mt-2">
                            <button
                                onClick={() => setIsSessionDropdownOpen(!isSessionDropdownOpen)}
                                className="flex items-center gap-2 px-4 py-2 bg-white/20 border border-white/30 backdrop-blur-sm shadow-sm rounded-full active:scale-95 transition-all"
                            >
                                <History size={14} className="text-white hidden md:block" />
                                <span className="text-[12px] md:text-[14px] font-black tracking-widest text-white uppercase">{activeSession || 'Loading...'}</span>
                                <ChevronDown size={14} className={`text-white transition-transform ${isSessionDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isSessionDropdownOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -10 }}
                                        className="absolute top-full mt-2 w-full min-w-[150px] left-1/2 -translate-x-1/2 bg-white rounded-2xl shadow-xl border border-blue-50 overflow-hidden z-[100]"
                                    >
                                        {availableSessions.map((session) => (
                                            <div
                                                key={session}
                                                onClick={() => {
                                                    setActiveSession(session);
                                                    setIsSessionDropdownOpen(false);
                                                }}
                                                className={`px-4 py-4 text-center cursor-pointer text-[13px] font-black italic transition-all ${activeSession === session ? 'bg-[#42A5F5] text-white' : 'text-slate-600 hover:bg-blue-50'}`}
                                            >
                                                {session}
                                            </div>
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>

                    {/* Right Icon */}
                    <div className="p-2 md:p-3 bg-white/20 rounded-2xl border border-white/30 text-white shadow-sm">
                        <Calendar size={24} />
                    </div>

                </div>
            </div>

            {/* MAIN PORTAL AREA */}
            <div className="px-5 -mt-10 relative z-20 space-y-6 max-w-7xl mx-auto">

                {/* VIEW 1: LIST & TIMELINE LOGS */}
                {viewMode === 'list' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
                        <div className="flex flex-col lg:flex-row gap-3 justify-between items-center bg-white p-5 rounded-[2.5rem] shadow-lg border border-[#E2E8F0]">
                            <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
                                <button onClick={() => setViewMode('declare')} className="w-full sm:w-auto bg-[#42A5F5] text-white px-7 py-4 rounded-2xl font-black uppercase tracking-widest text-xs md:text-sm flex items-center justify-center gap-2 hover:bg-blue-600 transition-all shadow-md active:scale-95">
                                    <Plus size={19} /> Declare New Date
                                </button>

                                {/* 🔥 NEW: BULK CSV UPLOAD BUTTON 🔥 */}
                                <button onClick={() => setShowCsvModal(true)} className="w-full sm:w-auto bg-emerald-500 text-white px-7 py-4 rounded-2xl font-black uppercase tracking-widest text-xs md:text-sm flex items-center justify-center gap-2 hover:bg-emerald-600 transition-all shadow-md shadow-emerald-500/20 active:scale-95">
                                    <FileSpreadsheet size={19} /> Bulk Upload CSV
                                </button>
                            </div>

                            <button onClick={() => setShowResetConfirm(true)} className="w-full lg:w-auto bg-red-50 text-red-500 hover:bg-red-500 hover:text-white px-7 py-4 rounded-2xl font-black uppercase tracking-widest text-xs md:text-sm flex items-center justify-center gap-2 transition-all shadow-sm active:scale-95">
                                <RefreshCw size={17} /> Reset Academic Year
                            </button>
                        </div>

                        <div>
                            <h2 className="text-lg md:text-xl font-black uppercase tracking-widest text-slate-500 ml-2 mb-4">Calendar Timeline Logs</h2>

                            {eventsList.length === 0 ? (
                                <div className="bg-white p-12 md:p-20 rounded-[3.5rem] border border-dashed border-slate-300 text-center shadow-sm">
                                    <Calendar size={64} className="text-blue-200 mx-auto mb-4" />
                                    <p className="text-slate-400 font-bold text-[16px] md:text-lg">No calendar schedules declared for this cycle.</p>
                                    <button
                                        onClick={() => setShowCsvModal(true)}
                                        className="mt-5 inline-flex items-center gap-2 px-6 py-3 bg-emerald-50 text-emerald-600 hover:bg-emerald-500 hover:text-white rounded-2xl font-black uppercase text-xs tracking-widest transition-all"
                                    >
                                        <Upload size={15} /> Import Full Year via CSV
                                    </button>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {eventsList.map((item) => (
                                        <motion.div key={item._id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-white p-6 rounded-[2.5rem] shadow-md border border-[#E2E8F0] flex flex-col justify-between hover:shadow-xl transition-all">
                                            <div className="flex items-start gap-4 mb-4">
                                                <div className={`w-2 h-full min-h-[4rem] rounded-full ${eventColorMap[item.eventType]?.dot || 'bg-slate-400'} shrink-0`} />
                                                <div className="flex-1">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <h3 className="text-xl font-black text-slate-800 uppercase tracking-wide leading-tight">{item.title}</h3>
                                                        <span className={`px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-widest whitespace-nowrap ${eventColorMap[item.eventType]?.badge}`}>
                                                            {item.eventType}
                                                        </span>
                                                    </div>
                                                    <p className="text-[#42A5F5] font-black text-sm mt-2 uppercase tracking-widest flex items-center gap-2">
                                                        <Calendar size={14} /> {item.date}
                                                    </p>
                                                </div>
                                            </div>
                                            {item.description && <p className="text-slate-500 text-sm font-medium bg-slate-50 p-3 rounded-2xl border border-slate-100 mb-4">{item.description}</p>}
                                            <button onClick={() => handleDeleteEvent(item._id)} className="w-full p-3 bg-red-50 text-red-500 rounded-2xl hover:bg-red-500 hover:text-white transition-all shadow-sm font-black uppercase text-xs tracking-widest flex justify-center items-center gap-2 mt-auto">
                                                <Trash2 size={16} /> Remove Schedule
                                            </button>
                                        </motion.div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}

                {/* VIEW 2: FULL PAGE FORM MODAL-FREE VIEW */}
                {viewMode === 'declare' && (
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-white w-full rounded-[3.5rem] p-8 md:p-12 shadow-2xl border border-[#E2E8F0] relative z-10">
                        <div className="flex items-center gap-3 mb-8 pb-6 border-b border-slate-100">
                            <div className="p-4 bg-blue-50 rounded-full text-[#42A5F5]">
                                <Calendar size={28} />
                            </div>
                            <div>
                                <h2 className="text-2xl md:text-3xl font-black text-slate-800 uppercase tracking-wide">Schedule Holidays</h2>
                                <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Publish to All Dashboards</p>
                            </div>
                        </div>

                        <form onSubmit={handleFormSubmit} className="space-y-6 md:space-y-8">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                                {/* Title Input */}
                                <div>
                                    <label className="text-xs font-black text-slate-400 uppercase ml-2 mb-3 block tracking-widest">Event Header Title *</label>
                                    <div className="flex items-center bg-slate-50 border-2 border-slate-200 focus-within:border-[#42A5F5] rounded-3xl p-5 gap-4 transition-all">
                                        <Layers size={20} className="text-[#42A5F5]" />
                                        <input type="text" placeholder="e.g. Winter Vacation" className="bg-transparent w-full font-bold text-lg outline-none text-slate-700" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
                                    </div>
                                </div>

                                {/* Event Category Classification */}
                                <div className="relative" ref={typeRef}>
                                    <label className="text-xs font-black text-slate-400 uppercase ml-2 mb-3 block tracking-widest">Classification Category *</label>
                                    <button type="button" onClick={() => setIsTypeDropdownOpen(!isTypeDropdownOpen)} className="w-full flex items-center justify-between bg-slate-50 p-5 border-2 border-slate-200 rounded-3xl font-black text-slate-700 outline-none uppercase text-lg hover:border-[#42A5F5] transition-all">
                                        <span>{formData.eventType || "Select Classification"}</span>
                                        <ChevronDown size={20} className="text-[#42A5F5]" />
                                    </button>
                                    <AnimatePresence>
                                        {isTypeDropdownOpen && (
                                            <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} className="absolute z-50 w-full mt-2 bg-white border-2 border-[#42A5F5] rounded-3xl shadow-2xl p-2">
                                                {['Holiday', 'Exam', 'PTM', 'Event'].map((type) => (
                                                    <button key={type} type="button" onClick={() => { setFormData({ ...formData, eventType: type }); setIsTypeDropdownOpen(false); }} className="w-full text-left px-5 py-4 rounded-2xl font-black text-sm uppercase tracking-wide text-slate-700 hover:bg-blue-50 hover:text-[#42A5F5] transition-all">
                                                        {type}
                                                    </button>
                                                ))}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>

                                {/* DURATION SELECTOR */}
                                <div className="md:col-span-2">
                                    <label className="text-xs font-black text-slate-400 uppercase ml-2 mb-3 block tracking-widest">Duration Type</label>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div onClick={() => setDurationMode('single')} className={`cursor-pointer p-4 rounded-2xl border-2 text-center transition-all ${durationMode === 'single' ? 'border-[#42A5F5] bg-blue-50/50 text-[#42A5F5] font-black' : 'border-slate-200 bg-slate-50 text-slate-500 font-bold'}`}>
                                            <span className="text-sm uppercase tracking-widest">Single Day</span>
                                        </div>
                                        <div onClick={() => setDurationMode('multiple')} className={`cursor-pointer p-4 rounded-2xl border-2 text-center transition-all ${durationMode === 'multiple' ? 'border-[#42A5F5] bg-blue-50/50 text-[#42A5F5] font-black' : 'border-slate-200 bg-slate-50 text-slate-500 font-bold'}`}>
                                            <span className="text-sm uppercase tracking-widest">Multiple Days</span>
                                        </div>
                                    </div>
                                </div>

                                {/* TIMELINES RENDERING */}
                                {durationMode === 'single' ? (
                                    <div className="relative md:col-span-2 lg:col-span-1" ref={dateRef}>
                                        <label className="text-xs font-black text-slate-400 uppercase ml-2 mb-3 block tracking-widest">Calendar Target Date *</label>
                                        <button type="button" onClick={() => setIsDateCalendarOpen(!isCalendarOpen)} className="w-full bg-slate-50 p-5 rounded-3xl border-2 border-slate-200 hover:border-[#42A5F5] font-black text-slate-700 text-left uppercase text-lg flex items-center justify-between transition-all">
                                            {formData.date || "Choose Date"} <Calendar size={20} className="text-[#42A5F5]" />
                                        </button>
                                        <AnimatePresence>
                                            {isCalendarOpen && (
                                                <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} className="absolute z-50 right-0 min-w-[320px] mt-2 bg-white border-2 border-[#42A5F5] rounded-[2rem] shadow-2xl p-5">
                                                    <div className="flex justify-between items-center mb-4">
                                                        <button type="button" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))} className="font-black text-slate-700 p-2 bg-slate-100 rounded-full hover:bg-[#42A5F5] hover:text-white transition-all">←</button>
                                                        <span className="font-black text-[#42A5F5] text-sm uppercase tracking-widest">{viewDate.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</span>
                                                        <button type="button" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))} className="font-black text-slate-700 p-2 bg-slate-100 rounded-full hover:bg-[#42A5F5] hover:text-white transition-all">→</button>
                                                    </div>
                                                    <div className="grid grid-cols-7 gap-1 text-center text-xs font-black text-slate-400 mb-3 uppercase">
                                                        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(d => (<span key={d}>{d}</span>))}
                                                    </div>
                                                    <div className="grid grid-cols-7 gap-2">
                                                        {(() => {
                                                            const year = viewDate.getFullYear(); const month = viewDate.getMonth(); const firstDay = new Date(year, month, 1); const lastDate = new Date(year, month + 1, 0).getDate();
                                                            let startDay = firstDay.getDay(); startDay = startDay === 0 ? 6 : startDay - 1;
                                                            const today = new Date(); today.setHours(0, 0, 0, 0);
                                                            const days = [];
                                                            for (let i = 0; i < startDay; i++) days.push(<div key={`empty-${i}`}></div>);
                                                            for (let d = 1; d <= lastDate; d++) {
                                                                const tempDate = new Date(year, month, d); tempDate.setHours(0, 0, 0, 0);
                                                                const isPast = tempDate < today;
                                                                const formattedVal = tempDate.toLocaleDateString('en-GB').replace(/\//g, '-');
                                                                days.push(
                                                                    <button type="button" key={d} disabled={isPast} onClick={() => { if (!isPast) { setFormData({ ...formData, date: formattedVal }); setIsDateCalendarOpen(false); } }} className={`p-3 rounded-2xl text-sm font-black transition-all ${isPast ? "opacity-20 cursor-not-allowed bg-slate-50 text-slate-300" : "text-slate-700 hover:bg-[#42A5F5] hover:text-white shadow-sm"}`}>
                                                                        {d}
                                                                    </button>
                                                                );
                                                            }
                                                            return days;
                                                        })()}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                ) : (
                                    <>
                                        {/* From Date Calendar */}
                                        <div className="relative" ref={fromDateRef}>
                                            <label className="text-xs font-black text-slate-400 uppercase ml-2 mb-3 block tracking-widest">From Date *</label>
                                            <button type="button" onClick={() => setIsFromCalendarOpen(!isFromCalendarOpen)} className="w-full bg-slate-50 p-5 rounded-3xl border-2 border-slate-200 hover:border-[#42A5F5] font-black text-slate-700 text-left uppercase text-lg flex items-center justify-between transition-all">
                                                {formData.fromDate || "Start Date"} <Calendar size={20} className="text-[#42A5F5]" />
                                            </button>
                                            <AnimatePresence>
                                                {isFromCalendarOpen && (
                                                    <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} className="absolute z-50 right-0 min-w-[320px] mt-2 bg-white border-2 border-[#42A5F5] rounded-[2rem] shadow-2xl p-5">
                                                        <div className="flex justify-between items-center mb-4">
                                                            <button type="button" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))} className="font-black text-slate-700 p-2 bg-slate-100 rounded-full hover:bg-[#42A5F5] hover:text-white transition-all">←</button>
                                                            <span className="font-black text-[#42A5F5] text-sm uppercase tracking-widest">{viewDate.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</span>
                                                            <button type="button" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))} className="font-black text-slate-700 p-2 bg-slate-100 rounded-full hover:bg-[#42A5F5] hover:text-white transition-all">→</button>
                                                        </div>
                                                        <div className="grid grid-cols-7 gap-1 text-center text-xs font-black text-slate-400 mb-3 uppercase">
                                                            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(d => (<span key={d}>{d}</span>))}
                                                        </div>
                                                        <div className="grid grid-cols-7 gap-2">
                                                            {(() => {
                                                                const year = viewDate.getFullYear(); const month = viewDate.getMonth(); const firstDay = new Date(year, month, 1); const lastDate = new Date(year, month + 1, 0).getDate();
                                                                let startDay = firstDay.getDay(); startDay = startDay === 0 ? 6 : startDay - 1;
                                                                const today = new Date(); today.setHours(0, 0, 0, 0);
                                                                const toD = parseDateStr(formData.toDate);
                                                                const days = [];
                                                                for (let i = 0; i < startDay; i++) days.push(<div key={`empty-${i}`}></div>);
                                                                for (let d = 1; d <= lastDate; d++) {
                                                                    const tempDate = new Date(year, month, d); tempDate.setHours(0, 0, 0, 0);
                                                                    const isDisabled = tempDate < today || (toD && tempDate >= toD);
                                                                    const formattedVal = tempDate.toLocaleDateString('en-GB').replace(/\//g, '-');
                                                                    days.push(
                                                                        <button type="button" key={d} disabled={isDisabled} onClick={() => { if (!isDisabled) { setFormData({ ...formData, fromDate: formattedVal }); setIsFromCalendarOpen(false); } }} className={`p-3 rounded-2xl text-sm font-black transition-all ${isDisabled ? "opacity-20 cursor-not-allowed bg-slate-50 text-slate-300" : "text-slate-700 hover:bg-[#42A5F5] hover:text-white shadow-sm"}`}>
                                                                            {d}
                                                                        </button>
                                                                    );
                                                                }
                                                                return days;
                                                            })()}
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>

                                        {/* To Date Calendar */}
                                        <div className="relative" ref={toDateRef}>
                                            <label className="text-xs font-black text-slate-400 uppercase ml-2 mb-3 block tracking-widest">To Date *</label>
                                            <button type="button" onClick={() => setIsToCalendarOpen(!isToCalendarOpen)} className="w-full bg-slate-50 p-5 rounded-3xl border-2 border-slate-200 hover:border-[#42A5F5] font-black text-slate-700 text-left uppercase text-lg flex items-center justify-between transition-all">
                                                {formData.toDate || "End Date"} <Calendar size={20} className="text-[#42A5F5]" />
                                            </button>
                                            <AnimatePresence>
                                                {isToCalendarOpen && (
                                                    <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} className="absolute z-50 right-0 min-w-[320px] mt-2 bg-white border-2 border-[#42A5F5] rounded-[2rem] shadow-2xl p-5">
                                                        <div className="flex justify-between items-center mb-4">
                                                            <button type="button" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))} className="font-black text-slate-700 p-2 bg-slate-100 rounded-full hover:bg-[#42A5F5] hover:text-white transition-all">←</button>
                                                            <span className="font-black text-[#42A5F5] text-sm uppercase tracking-widest">{viewDate.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</span>
                                                            <button type="button" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))} className="font-black text-slate-700 p-2 bg-slate-100 rounded-full hover:bg-[#42A5F5] hover:text-white transition-all">→</button>
                                                        </div>
                                                        <div className="grid grid-cols-7 gap-1 text-center text-xs font-black text-slate-400 mb-3 uppercase">
                                                            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(d => (<span key={d}>{d}</span>))}
                                                        </div>
                                                        <div className="grid grid-cols-7 gap-2">
                                                            {(() => {
                                                                const year = viewDate.getFullYear(); const month = viewDate.getMonth(); const firstDay = new Date(year, month, 1); const lastDate = new Date(year, month + 1, 0).getDate();
                                                                let startDay = firstDay.getDay(); startDay = startDay === 0 ? 6 : startDay - 1;
                                                                const today = new Date(); today.setHours(0, 0, 0, 0);
                                                                const fromD = parseDateStr(formData.fromDate);
                                                                const days = [];
                                                                for (let i = 0; i < startDay; i++) days.push(<div key={`empty-${i}`}></div>);
                                                                for (let d = 1; d <= lastDate; d++) {
                                                                    const tempDate = new Date(year, month, d); tempDate.setHours(0, 0, 0, 0);
                                                                    const isDisabled = tempDate < today || (fromD && tempDate <= fromD);
                                                                    const formattedVal = tempDate.toLocaleDateString('en-GB').replace(/\//g, '-');
                                                                    days.push(
                                                                        <button type="button" key={d} disabled={isDisabled} onClick={() => { if (!isDisabled) { setFormData({ ...formData, toDate: formattedVal }); setIsToCalendarOpen(false); } }} className={`p-3 rounded-2xl text-sm font-black transition-all ${isDisabled ? "opacity-20 cursor-not-allowed bg-slate-50 text-slate-300" : "text-slate-700 hover:bg-[#42A5F5] hover:text-white shadow-sm"}`}>
                                                                            {d}
                                                                        </button>
                                                                    );
                                                                }
                                                                return days;
                                                            })()}
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div>
                                <label className="text-xs font-black text-slate-400 uppercase ml-2 mb-3 block tracking-widest">Context Description (Optional)</label>
                                <div className="flex items-start bg-slate-50 border-2 border-slate-200 focus-within:border-[#42A5F5] rounded-3xl p-5 gap-4 transition-all">
                                    <Text size={20} className="text-[#42A5F5] mt-1" />
                                    <textarea rows="4" placeholder="Add detailed schedule instructions, timings, or prerequisites here..." className="bg-transparent w-full font-bold outline-none text-slate-700 resize-none text-lg leading-relaxed" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
                                </div>
                            </div>

                            <button type="submit" disabled={loading} className="w-full md:w-auto md:min-w-[300px] ml-auto bg-[#42A5F5] text-white py-5 px-10 rounded-[2.5rem] font-black uppercase tracking-widest text-sm shadow-xl hover:bg-blue-600 active:scale-95 transition-all border-b-4 border-blue-700 flex justify-center items-center mt-4">
                                {loading ? <span className="w-6 h-6 border-4 border-white/30 border-t-white rounded-full animate-spin"></span> : "Broadcast Event"}
                            </button>
                        </form>
                    </motion.div>
                )}
            </div>

            {/* ========================================================================= */}
            {/* 🔥 BULK CSV UPLOAD MODAL (TEMPLATE DOWNLOAD + PREVIEW + IMPORT) 🔥        */}
            {/* ========================================================================= */}
            <AnimatePresence>
                {showCsvModal && (
                    <div className="fixed inset-0 z-[140] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={closeCsvModal}
                            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
                        />

                        <motion.div
                            initial={{ scale: 0.92, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 20, opacity: 0 }}
                            className="bg-white w-full max-w-3xl max-h-[90vh] rounded-[2.5rem] p-6 md:p-8 shadow-2xl relative z-10 flex flex-col border border-slate-100"
                        >
                            <button
                                onClick={closeCsvModal}
                                className="absolute top-6 right-6 p-2.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-500 text-slate-500 rounded-full transition-colors"
                            >
                                <X size={20} />
                            </button>

                            {/* Modal Header */}
                            <div className="flex items-center gap-4 mb-6 pr-10">
                                <div className="p-3.5 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100 shrink-0">
                                    <FileSpreadsheet size={26} />
                                </div>
                                <div>
                                    <h2 className="text-2xl font-black text-slate-800 uppercase tracking-tight">
                                        Bulk CSV Calendar Import
                                    </h2>
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest not-italic mt-0.5">
                                        Target Session: <span className="text-[#42A5F5]">{activeSession}</span> • Types: Holiday, Exam, PTM, Event
                                    </p>
                                </div>
                            </div>

                            {/* Step 1 & Step 2 Controls */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 shrink-0">
                                {/* Download Template Card */}
                                <div className="p-5 rounded-3xl bg-blue-50/60 border-2 border-blue-100 flex flex-col justify-between gap-3">
                                    <div>
                                        <span className="text-[10px] font-black uppercase tracking-widest text-[#42A5F5] not-italic">Step 1 • Format Guide</span>
                                        <h4 className="text-base font-black text-slate-800 mt-1">Download Sample CSV</h4>
                                        <p className="text-xs font-semibold text-slate-500 not-italic mt-1">
                                            Pre-filled with Holidays, Exams, PTMs & multi-day date ranges (DD-MM-YYYY).
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleDownloadCsvTemplate}
                                        className="w-full py-3 px-4 bg-[#42A5F5] hover:bg-blue-600 text-white rounded-2xl font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 shadow-md transition-all active:scale-95"
                                    >
                                        <Download size={15} /> Download Template
                                    </button>
                                </div>

                                {/* Upload CSV Card */}
                                <div className="p-5 rounded-3xl bg-emerald-50/60 border-2 border-dashed border-emerald-300 flex flex-col justify-between gap-3">
                                    <div>
                                        <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 not-italic">Step 2 • Select File</span>
                                        <h4 className="text-base font-black text-slate-800 mt-1 truncate">
                                            {csvFileName || 'Upload Filled CSV'}
                                        </h4>
                                        <p className="text-xs font-semibold text-slate-500 not-italic mt-1">
                                            Columns: Title, EventType, Date, ToDate (optional), Description.
                                        </p>
                                    </div>
                                    <input
                                        ref={csvInputRef}
                                        type="file"
                                        accept=".csv,text/csv"
                                        onChange={handleCsvFileChange}
                                        className="hidden"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => csvInputRef.current?.click()}
                                        className="w-full py-3 px-4 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 shadow-md transition-all active:scale-95"
                                    >
                                        <Upload size={15} /> {csvFileName ? 'Choose Another File' : 'Select CSV File'}
                                    </button>
                                </div>
                            </div>

                            {/* Step 3: Live Preview Table */}
                            {parsedCsvRows.length > 0 && (
                                <div className="flex-1 min-h-0 flex flex-col border border-slate-200 rounded-3xl overflow-hidden mb-5 not-italic">
                                    <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                                        <span className="text-xs font-black uppercase tracking-widest text-slate-600">
                                            Preview ({parsedCsvRows.length} Rows Detected)
                                        </span>
                                        <div className="flex items-center gap-2 text-[11px] font-black uppercase">
                                            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 flex items-center gap-1">
                                                <CheckCircle size={12} /> {validCsvCount} Valid
                                            </span>
                                            {invalidCsvCount > 0 && (
                                                <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-600 flex items-center gap-1">
                                                    <AlertTriangle size={12} /> {invalidCsvCount} Invalid
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="overflow-y-auto max-h-60 divide-y divide-slate-100">
                                        {parsedCsvRows.map((row) => (
                                            <div
                                                key={row.rowNumber}
                                                className={`px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${row.isValid ? 'bg-white' : 'bg-rose-50/70'}`}
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="text-[10px] font-black text-slate-400">#{row.rowNumber}</span>
                                                        <span className="font-black text-slate-800 truncate">{row.title || '—'}</span>
                                                        {row.eventType && (
                                                            <span className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase ${eventColorMap[row.eventType]?.badge || 'bg-rose-100 text-rose-600 border-rose-200'}`}>
                                                                {row.eventType}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {row.isValid ? (
                                                        <p className="text-[11px] font-semibold text-slate-500 mt-0.5 truncate">
                                                            {row.description || 'No description'}
                                                        </p>
                                                    ) : (
                                                        <p className="text-[11px] font-bold text-rose-600 mt-0.5">
                                                            ⚠️ {row.errorText}
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="text-left sm:text-right shrink-0">
                                                    <span className="font-black text-[#42A5F5]">
                                                        {row.date}{row.toDate ? ` → ${row.toDate}` : ''}
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Footer Buttons */}
                            <div className="flex gap-3 mt-auto shrink-0">
                                <button
                                    type="button"
                                    onClick={closeCsvModal}
                                    className="flex-1 py-4 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-2xl font-black uppercase tracking-widest text-xs transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleBulkCsvUpload}
                                    disabled={isUploadingCsv || validCsvCount === 0}
                                    className="flex-[2] py-4 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl font-black uppercase tracking-widest text-xs shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-all active:scale-95"
                                >
                                    {isUploadingCsv ? (
                                        <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <>
                                            <Upload size={15} /> Publish {validCsvCount > 0 ? `${validCsvCount} Events` : 'Schedule'}
                                        </>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* --- GLOBAL RESET CONFIRMATION MODAL --- */}
            <AnimatePresence>
                {showResetConfirm && (
                    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowResetConfirm(false)} className="absolute inset-0 bg-slate-900/60 backdrop-blur-md" />
                        <motion.div initial={{ scale: 0.9, y: 20, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} exit={{ scale: 0.9, y: 20, opacity: 0 }} className="bg-white w-full max-w-md rounded-[3rem] p-8 md:p-10 shadow-2xl relative z-10 text-center border-4 border-red-50">
                            <div className="w-20 h-20 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
                                <AlertTriangle size={36} />
                            </div>
                            <h2 className="text-3xl font-black text-slate-800 mb-3 uppercase tracking-wide">Danger Zone</h2>
                            <p className="text-slate-500 font-bold text-[15px] mb-8 leading-relaxed bg-slate-50 p-4 rounded-2xl border border-slate-100">
                                Wipe out the entire institutional academic calendar? All holidays, exams, and matching logs will be permanently deleted!
                            </p>
                            <div className="flex flex-col sm:flex-row gap-4">
                                <button onClick={executeGlobalReset} disabled={loading} className="flex-1 bg-red-500 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-red-600 shadow-lg border-b-4 border-red-700 flex justify-center items-center transition-all">
                                    {loading ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span> : "Wipe All"}
                                </button>
                                <button onClick={() => setShowResetConfirm(false)} className="flex-1 bg-slate-100 text-slate-600 py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-200 transition-all">Cancel</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminAcademicCalendar;