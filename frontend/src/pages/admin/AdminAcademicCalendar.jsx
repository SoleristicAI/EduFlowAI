import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
    ArrowLeft, Calendar, Plus, Trash2, ChevronDown, RefreshCw, AlertTriangle,
    Layers, Text, History, Upload, Download, FileSpreadsheet, X, CheckCircle,
    Search, Edit3, Printer, LayoutGrid, List, Sparkles, ChevronLeft, ChevronRight,
    Clock, CalendarDays
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const EVENT_TYPES = ['Holiday', 'Exam', 'PTM', 'Event'];

const EVENT_THEME = {
    Holiday: {
        badge: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200/80 dark:border-rose-500/30',
        dot: 'bg-rose-500',
        pill: 'bg-rose-500 text-white'
    },
    Exam: {
        badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200/80 dark:border-amber-500/30',
        dot: 'bg-amber-500',
        pill: 'bg-amber-500 text-white'
    },
    PTM: {
        badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-200/80 dark:border-indigo-500/30',
        dot: 'bg-indigo-500',
        pill: 'bg-indigo-500 text-white'
    },
    Event: {
        badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-500/30',
        dot: 'bg-emerald-500',
        pill: 'bg-emerald-500 text-white'
    }
};

// Parse DD-MM-YYYY -> Date (local midnight)
const parseDMY = (dateStr) => {
    if (!dateStr) return null;
    const parts = String(dateStr).split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const dt = new Date(parts[2], parts[1] - 1, parts[0]);
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
};

const formatDMY = (dt) => {
    if (!dt) return '';
    return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
};

// Extract duration range from description if multi-day
const parseEventRange = (ev) => {
    const startDt = parseDMY(ev.date) || (ev.rawDate ? new Date(ev.rawDate) : null);
    if (startDt) startDt.setHours(0, 0, 0, 0);

    const match = (ev.description || '').match(/Duration:\s*From\s*([\d-]+)\s*To\s*([\d-]+)/i);
    const endDt = match ? parseDMY(match[2]) : startDt;
    if (endDt) endDt.setHours(0, 0, 0, 0);

    const cleanDesc = (ev.description || '')
        .replace(/\|?\s*Duration:\s*From\s*[\d-]+\s*To\s*[\d-]+/i, '')
        .trim();

    return {
        startDt,
        endDt: endDt || startDt,
        toDateStr: match ? match[2] : '',
        cleanDesc
    };
};

// Reusable Floating Date Picker
const MiniDatePicker = ({ label, value, onSelect, minDate, maxDate, allowPast = false }) => {
    const [open, setOpen] = useState(false);
    const [viewDate, setViewDate] = useState(() => parseDMY(value) || new Date());
    const boxRef = useRef(null);

    useEffect(() => {
        const handleOutside = (e) => {
            if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
        };
        if (open) document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [open]);

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDate = new Date(year, month + 1, 0).getDate();
    let startDay = firstDay.getDay();
    startDay = startDay === 0 ? 6 : startDay - 1;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return (
        <div className="relative" ref={boxRef}>
            <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                {label}
            </label>
            <button
                type="button"
                onClick={() => setOpen(!open)}
                className={`w-full px-4 py-3.5 rounded-2xl border bg-slate-50 dark:bg-[#0B1120] font-black text-sm flex items-center justify-between transition-all ${
                    open ? 'border-[#42A5F5] ring-4 ring-blue-500/10' : 'border-slate-200 dark:border-slate-700'
                }`}
            >
                <span className={value ? 'text-[#42A5F5]' : 'text-slate-400'}>
                    {value || 'Select Date (DD-MM-YYYY)'}
                </span>
                <Calendar size={17} className="text-[#42A5F5]" />
            </button>

            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                        className="absolute z-50 left-0 sm:right-0 sm:left-auto w-[310px] mt-2 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl p-4"
                    >
                        <div className="flex justify-between items-center mb-3">
                            <button
                                type="button"
                                onClick={() => setViewDate(new Date(year, month - 1, 1))}
                                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:text-[#42A5F5]"
                            >
                                <ChevronLeft size={16} />
                            </button>
                            <span className="font-black text-xs uppercase tracking-widest text-slate-800 dark:text-white">
                                {viewDate.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}
                            </span>
                            <button
                                type="button"
                                onClick={() => setViewDate(new Date(year, month + 1, 1))}
                                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:text-[#42A5F5]"
                            >
                                <ChevronRight size={16} />
                            </button>
                        </div>

                        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-black text-slate-400 mb-2 uppercase">
                            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => <span key={d}>{d}</span>)}
                        </div>

                        <div className="grid grid-cols-7 gap-1">
                            {Array.from({ length: startDay }).map((_, i) => <div key={`e-${i}`} />)}
                            {Array.from({ length: lastDate }, (_, i) => i + 1).map(d => {
                                const dt = new Date(year, month, d);
                                dt.setHours(0, 0, 0, 0);
                                const formatted = formatDMY(dt);
                                const disabled =
                                    (!allowPast && dt < today) ||
                                    (minDate && dt <= minDate) ||
                                    (maxDate && dt >= maxDate);
                                const selected = value === formatted;

                                return (
                                    <button
                                        key={d}
                                        type="button"
                                        disabled={disabled}
                                        onClick={() => { onSelect(formatted); setOpen(false); }}
                                        className={`h-9 rounded-xl text-xs font-black transition-all ${
                                            selected
                                                ? 'bg-[#42A5F5] text-white shadow-md'
                                                : disabled
                                                    ? 'opacity-25 cursor-not-allowed text-slate-400'
                                                    : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-[#42A5F5]'
                                        }`}
                                    >
                                        {d}
                                    </button>
                                );
                            })}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

const AdminAcademicCalendar = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [eventsList, setEventsList] = useState([]);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });

    // Workspace Views & Filters
    const [viewMode, setViewMode] = useState('list'); // 'list' | 'month' | 'form'
    const [categoryFilter, setCategoryFilter] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    const [calendarMonth, setCalendarMonth] = useState(() => new Date());
    const [selectedDayStr, setSelectedDayStr] = useState(null);

    // Form States (Create & Edit)
    const [editingEventId, setEditingEventId] = useState(null);
    const [durationMode, setDurationMode] = useState('single');
    const [formData, setFormData] = useState({
        title: '', description: '', eventType: 'Holiday', date: '', fromDate: '', toDate: ''
    });

    // Session Switcher
    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);
    const sessionRef = useRef(null);

    // Modals (Bulk CSV + Reset)
    const [showResetConfirm, setShowResetConfirm] = useState(false);
    const [showCsvModal, setShowCsvModal] = useState(false);
    const [isDraggingCsv, setIsDraggingCsv] = useState(false);
    const [csvFileName, setCsvFileName] = useState('');
    const [parsedCsvRows, setParsedCsvRows] = useState([]);
    const [isUploadingCsv, setIsUploadingCsv] = useState(false);
    const csvInputRef = useRef(null);

    useEffect(() => {
        const init = async () => {
            try {
                if (!activeSession) {
                    const sessionRes = await API.get('/users/general/session-info');
                    const active = sessionRes.data?.activeSession;
                    setActiveSession(active);
                    setAvailableSessions(sessionRes.data?.allAvailableSessions || [active]);
                    fetchCalendarEvents(active);
                } else {
                    fetchCalendarEvents(activeSession);
                }
            } catch (err) {
                console.error('Calendar init error:', err);
            }
        };
        init();
    }, [activeSession]);

    useEffect(() => {
        const handleOutside = (e) => {
            if (sessionRef.current && !sessionRef.current.contains(e.target)) setIsSessionDropdownOpen(false);
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3500);
    };

    const fetchCalendarEvents = async (sessionParam) => {
        const query = sessionParam || activeSession;
        if (!query) return;
        try {
            const { data } = await API.get(`/academic-calendar/all-events?session=${encodeURIComponent(query)}`);
            setEventsList(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error(err);
        }
    };

    // ==================== STATS & FILTERED EVENTS ====================
    const stats = useMemo(() => {
        const counts = { total: eventsList.length, Holiday: 0, Exam: 0, PTM: 0, Event: 0 };
        eventsList.forEach(ev => {
            if (counts[ev.eventType] !== undefined) counts[ev.eventType]++;
        });
        return counts;
    }, [eventsList]);

    const filteredEvents = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return eventsList.filter(ev => {
            if (categoryFilter !== 'ALL' && ev.eventType !== categoryFilter) return false;
            if (!q) return true;
            return (
                (ev.title || '').toLowerCase().includes(q) ||
                (ev.description || '').toLowerCase().includes(q) ||
                (ev.date || '').includes(q)
            );
        });
    }, [eventsList, categoryFilter, searchQuery]);

    // Group events by "Month Year" for clean timeline reading
    const groupedByMonth = useMemo(() => {
        const groups = {};
        filteredEvents.forEach(ev => {
            const dt = parseDMY(ev.date) || (ev.rawDate ? new Date(ev.rawDate) : null);
            const key = dt
                ? `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
                : '9999-99';
            const label = dt
                ? dt.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
                : 'Unscheduled';

            if (!groups[key]) groups[key] = { key, label, items: [] };
            groups[key].items.push(ev);
        });
        return Object.values(groups).sort((a, b) => a.key.localeCompare(b.key));
    }, [filteredEvents]);

    // ==================== CREATE / EDIT HANDLERS ====================
    const openCreateForm = (prefillDate = '') => {
        setEditingEventId(null);
        setDurationMode('single');
        setFormData({
            title: '',
            description: '',
            eventType: 'Holiday',
            date: prefillDate,
            fromDate: prefillDate,
            toDate: ''
        });
        setViewMode('form');
    };

    const openEditForm = (item) => {
        const { toDateStr, cleanDesc } = parseEventRange(item);
        setEditingEventId(item._id);
        setDurationMode(toDateStr ? 'multiple' : 'single');
        setFormData({
            title: item.title || '',
            description: cleanDesc,
            eventType: item.eventType || 'Event',
            date: item.date || '',
            fromDate: item.date || '',
            toDate: toDateStr || ''
        });
        setViewMode('form');
    };

    const handleFormSubmit = async (e) => {
        e.preventDefault();

        if (durationMode === 'single') {
            if (!formData.title.trim() || !formData.eventType || !formData.date) {
                return triggerToast('Please fill Title, Category, and Date! ⚠️', 'error');
            }
        } else {
            if (!formData.title.trim() || !formData.eventType || !formData.fromDate || !formData.toDate) {
                return triggerToast('Please select both From and To dates! ⚠️', 'error');
            }
        }

        setLoading(true);
        try {
            const finalPayload = {
                title: formData.title.trim(),
                eventType: formData.eventType,
                session: activeSession,
                description: durationMode === 'single'
                    ? formData.description.trim()
                    : `${formData.description.trim() ? formData.description.trim() + ' | ' : ''}Duration: From ${formData.fromDate} To ${formData.toDate}`,
                date: durationMode === 'single' ? formData.date : formData.fromDate
            };

            if (editingEventId) {
                await API.put(`/academic-calendar/${editingEventId}`, finalPayload);
                triggerToast('Academic Event Updated! ✅', 'success');
            } else {
                await API.post('/academic-calendar/declare', finalPayload);
                triggerToast('Academic Schedule Broadcasted! 📡', 'success');
            }

            setViewMode('list');
            setEditingEventId(null);
            setFormData({ title: '', description: '', eventType: 'Holiday', date: '', fromDate: '', toDate: '' });
            fetchCalendarEvents(activeSession);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to save event.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteEvent = async (id) => {
        if (!window.confirm('Are you sure you want to remove this schedule event?')) return;
        try {
            await API.delete(`/academic-calendar/${id}`);
            triggerToast('Event Deleted 🗑️', 'success');
            fetchCalendarEvents(activeSession);
        } catch (err) {
            triggerToast('Deletion failed.', 'error');
        }
    };

    const executeGlobalReset = async () => {
        setLoading(true);
        try {
            await API.delete(`/academic-calendar/actions/reset-year?session=${encodeURIComponent(activeSession)}`);
            triggerToast(`${activeSession} Calendar Wiped Out! 🧹`, 'success');
            setShowResetConfirm(false);
            fetchCalendarEvents(activeSession);
        } catch (err) {
            triggerToast('Reset failed.', 'error');
        } finally {
            setLoading(false);
        }
    };

    // ==================== EXPORT OFFICIAL ANNUAL CALENDAR PDF ====================
    const handleExportCalendarPDF = () => {
        if (eventsList.length === 0) {
            return triggerToast('No events in this session to export! ⚠️', 'error');
        }

        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
        const schoolTitle = currentUser?.schoolData?.schoolName || 'EduFlowAI Campus Portal';

        doc.setFillColor(30, 111, 217);
        doc.rect(0, 0, pageW, 26, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text(`${schoolTitle.toUpperCase()}`, 14, 11);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.text(`Official Academic Calendar  •  Session ${activeSession}`, 14, 18.5);
        doc.setFontSize(8.5);
        doc.text(`Total Scheduled: ${eventsList.length}`, pageW - 14, 18.5, { align: 'right' });

        const body = eventsList.map((ev, idx) => {
            const { toDateStr, cleanDesc } = parseEventRange(ev);
            const dateDisplay = toDateStr ? `${ev.date} to ${toDateStr}` : ev.date;
            return [idx + 1, dateDisplay, ev.eventType, ev.title, cleanDesc || '—'];
        });

        autoTable(doc, {
            startY: 32,
            head: [['#', 'Date / Duration', 'Category', 'Event Title', 'Details']],
            body,
            theme: 'grid',
            margin: { left: 12, right: 12, bottom: 16 },
            headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
            styles: { fontSize: 8.2, cellPadding: 3, textColor: [30, 41, 59], valign: 'middle' },
            columnStyles: {
                0: { cellWidth: 10, halign: 'center' },
                1: { cellWidth: 36, fontStyle: 'bold' },
                2: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
                3: { cellWidth: 50, fontStyle: 'bold' }
            },
            didParseCell: (data) => {
                if (data.section === 'body' && data.column.index === 2) {
                    const val = data.cell.raw;
                    if (val === 'Holiday') data.cell.styles.textColor = [225, 29, 72];
                    else if (val === 'Exam') data.cell.styles.textColor = [217, 119, 6];
                    else if (val === 'PTM') data.cell.styles.textColor = [79, 70, 229];
                    else if (val === 'Event') data.cell.styles.textColor = [5, 150, 105];
                }
            },
            didDrawPage: (hookData) => {
                doc.setFontSize(8);
                doc.setTextColor(148, 163, 184);
                doc.text(`EduFlowAI Academic Calendar • Session ${activeSession} • Page ${hookData.pageNumber}`, 12, pageH - 6);
                doc.text('Principal Signature: ___________________', pageW - 68, pageH - 6);
            }
        });

        doc.save(`Academic_Calendar_${activeSession || 'Session'}.pdf`);
        triggerToast('Official Calendar PDF Downloaded! 🖨️', 'success');
    };

    // ==================== CSV ENGINE ====================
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
        link.click();
        URL.revokeObjectURL(url);
        triggerToast('CSV Template Downloaded! 📄', 'success');
    };

    const splitCsvLine = (line) => {
        const result = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
                if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
                else { inQuotes = !inQuotes; }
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

    const normalizeCsvDate = (raw) => {
        if (!raw) return null;
        const cleaned = String(raw).trim().replace(/\//g, '-');
        const parts = cleaned.split('-');
        if (parts.length !== 3) return null;

        let day, month, year;
        if (parts[0].length === 4) [year, month, day] = parts.map(Number);
        else {
            [day, month, year] = parts.map(Number);
            if (year < 100) year += 2000;
        }

        if (!day || !month || !year || month < 1 || month > 12 || day < 1 || day > 31) return null;
        const dt = new Date(year, month - 1, day);
        if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null;

        return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
    };

    const processCsvFile = (file) => {
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.csv')) {
            return triggerToast('Please upload a valid .csv file! ⚠️', 'error');
        }

        setCsvFileName(file.name);
        const reader = new FileReader();
        reader.onload = (event) => {
            const rawText = String(event.target?.result || '').replace(/^\uFEFF/, '');
            const lines = rawText.split(/\r?\n/).filter(l => l.trim() !== '');
            if (lines.length < 2) {
                setParsedCsvRows([]);
                return triggerToast('CSV file is empty or missing rows! ⚠️', 'error');
            }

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
    };

    const handleBulkCsvUpload = async () => {
        const validRows = parsedCsvRows.filter(r => r.isValid);
        if (validRows.length === 0) return triggerToast('No valid rows to import! ⚠️', 'error');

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

            triggerToast(data.message || `${validRows.length} Events Imported! 📅`, 'success');
            closeCsvModal();
            fetchCalendarEvents(activeSession);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Bulk upload failed! ❌', 'error');
        } finally {
            setIsUploadingCsv(false);
        }
    };

    const closeCsvModal = () => {
        setShowCsvModal(false);
        setParsedCsvRows([]);
        setCsvFileName('');
    };

    const validCsvCount = parsedCsvRows.filter(r => r.isValid).length;
    const invalidCsvCount = parsedCsvRows.length - validCsvCount;

    // ==================== VISUAL MONTHLY GRID DATA ====================
    const monthGridCells = useMemo(() => {
        const y = calendarMonth.getFullYear();
        const m = calendarMonth.getMonth();
        const firstDay = new Date(y, m, 1);
        const daysInMonth = new Date(y, m + 1, 0).getDate();
        let startOffset = firstDay.getDay();
        startOffset = startOffset === 0 ? 6 : startOffset - 1; // Monday start

        const cells = [];
        for (let i = 0; i < startOffset; i++) cells.push(null);

        for (let d = 1; d <= daysInMonth; d++) {
            const dt = new Date(y, m, d);
            dt.setHours(0, 0, 0, 0);
            const dayStr = formatDMY(dt);

            const matched = eventsList.filter(ev => {
                const { startDt, endDt } = parseEventRange(ev);
                if (!startDt) return false;
                return dt >= startDt && dt <= (endDt || startDt);
            });

            cells.push({ day: d, dt, dayStr, events: matched, isSunday: dt.getDay() === 0 });
        }
        return cells;
    }, [calendarMonth, eventsList]);

    const todayMidnight = useMemo(() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
    }, []);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* ==================== EXECUTIVE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-visible">
                <div className="max-w-6xl mx-auto relative z-20 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => (viewMode === 'form' ? setViewMode('list') : navigate(-1))}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                <Sparkles size={11} /> Institutional Schedule Broadcast
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                {viewMode === 'form'
                                    ? (editingEventId ? 'Edit Calendar Event' : 'Declare New Schedule')
                                    : 'Academic Calendar Hub'}
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                Publish holidays, exams &amp; PTMs across Student, Teacher &amp; Attendance systems
                            </p>
                        </div>
                    </div>

                    {/* Right Controls: Session Dropdown + View Switcher + PDF */}
                    <div className="flex flex-wrap items-center gap-2.5">
                        {/* Session Dropdown */}
                        <div className="relative" ref={sessionRef}>
                            <button
                                type="button"
                                onClick={() => setIsSessionDropdownOpen(!isSessionDropdownOpen)}
                                className="flex items-center gap-2 px-4 py-2.5 bg-white/20 hover:bg-white/30 border border-white/25 backdrop-blur-md rounded-xl text-xs font-black uppercase tracking-wider active:scale-95 transition-all"
                            >
                                <History size={14} />
                                <span>{activeSession || 'Loading...'}</span>
                                <ChevronDown size={14} className={`transition-transform ${isSessionDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>

                            <AnimatePresence>
                                {isSessionDropdownOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: 8, scale: 0.96 }}
                                        className="absolute right-0 mt-2 w-44 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden z-50"
                                    >
                                        {availableSessions.map((session) => (
                                            <button
                                                key={session}
                                                type="button"
                                                onClick={() => {
                                                    setActiveSession(session);
                                                    setIsSessionDropdownOpen(false);
                                                }}
                                                className={`w-full text-left px-4 py-3 text-xs font-black transition-colors ${
                                                    activeSession === session
                                                        ? 'bg-[#42A5F5] text-white'
                                                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                                }`}
                                            >
                                                Session {session}
                                            </button>
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {viewMode !== 'form' && (
                            <>
                                <div className="bg-slate-900/20 backdrop-blur-md p-1 rounded-xl border border-white/20 flex gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setViewMode('list')}
                                        className={`px-3 py-2 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all ${
                                            viewMode === 'list' ? 'bg-white text-[#1E6FD9] shadow-sm' : 'text-white/85 hover:bg-white/10'
                                        }`}
                                    >
                                        <List size={14} /> Timeline
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setViewMode('month')}
                                        className={`px-3 py-2 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all ${
                                            viewMode === 'month' ? 'bg-white text-[#1E6FD9] shadow-sm' : 'text-white/85 hover:bg-white/10'
                                        }`}
                                    >
                                        <LayoutGrid size={14} /> Month Grid
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleExportCalendarPDF}
                                    className="px-4 py-2.5 rounded-xl bg-white text-[#1E6FD9] hover:bg-blue-50 text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-1.5 active:scale-95 transition-all"
                                >
                                    <Printer size={14} /> Export PDF
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">

                {viewMode !== 'form' ? (
                    <>
                        {/* 1. CLICKABLE CATEGORY KPI CARDS */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            {[
                                { id: 'ALL', label: 'Total Scheduled', value: stats.total, color: 'text-[#42A5F5]', dot: 'bg-[#42A5F5]' },
                                { id: 'Holiday', label: 'Holidays', value: stats.Holiday, color: 'text-rose-500', dot: 'bg-rose-500' },
                                { id: 'Exam', label: 'Examinations', value: stats.Exam, color: 'text-amber-500', dot: 'bg-amber-500' },
                                { id: 'PTM', label: 'PTMs & Events', value: stats.PTM + stats.Event, color: 'text-emerald-500', dot: 'bg-emerald-500' }
                            ].map((kpi) => (
                                <button
                                    key={kpi.id}
                                    type="button"
                                    onClick={() => setCategoryFilter(kpi.id === 'PTM' ? (categoryFilter === 'PTM' ? 'Event' : 'PTM') : kpi.id)}
                                    className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border text-left shadow-lg transition-all hover:-translate-y-0.5 ${
                                        categoryFilter === kpi.id
                                            ? 'border-[#42A5F5] ring-2 ring-blue-500/20'
                                            : 'border-slate-200/80 dark:border-slate-800'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{kpi.label}</span>
                                        <span className={`w-2.5 h-2.5 rounded-full ${kpi.dot}`} />
                                    </div>
                                    <p className={`text-3xl font-black mt-1.5 ${kpi.color}`}>{kpi.value}</p>
                                </button>
                            ))}
                        </div>

                        {/* 2. ACTION + FILTER BAR */}
                        <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="flex flex-wrap gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => openCreateForm('')}
                                    className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-blue-500/25 flex items-center gap-2 active:scale-95 transition-all"
                                >
                                    <Plus size={16} /> Declare Date
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowCsvModal(true)}
                                    className="px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-500/20 flex items-center gap-2 active:scale-95 transition-all"
                                >
                                    <FileSpreadsheet size={16} /> Bulk Upload CSV
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowResetConfirm(true)}
                                    className="px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                >
                                    <RefreshCw size={14} /> Reset Year
                                </button>
                            </div>

                            {viewMode === 'list' && (
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-lg">
                                    <div className="relative flex-1">
                                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            placeholder="Search event, date or note..."
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                        />
                                    </div>
                                    <div className="flex gap-1 bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl overflow-x-auto">
                                        {['ALL', ...EVENT_TYPES].map(type => (
                                            <button
                                                key={type}
                                                type="button"
                                                onClick={() => setCategoryFilter(type)}
                                                className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all whitespace-nowrap ${
                                                    categoryFilter === type
                                                        ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                                        : 'text-slate-500'
                                                }`}
                                            >
                                                {type}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* ==================== VIEW A: MONTH-GROUPED TIMELINE ==================== */}
                        {viewMode === 'list' && (
                            <div className="space-y-6">
                                {groupedByMonth.length === 0 ? (
                                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-16 text-center">
                                        <Calendar size={48} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                                        <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                                            No calendar events found for Session {activeSession}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setShowCsvModal(true)}
                                            className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-black uppercase tracking-wider"
                                        >
                                            <Upload size={14} /> Import Full Year via CSV
                                        </button>
                                    </div>
                                ) : (
                                    groupedByMonth.map(group => (
                                        <div key={group.key} className="space-y-3">
                                            <div className="flex items-center gap-3 px-1">
                                                <span className="text-xs font-black uppercase tracking-widest text-[#42A5F5] flex items-center gap-1.5">
                                                    <CalendarDays size={14} /> {group.label}
                                                </span>
                                                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                                                <span className="text-[10px] font-black uppercase text-slate-400">
                                                    {group.items.length} Event(s)
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                                {group.items.map(item => {
                                                    const { startDt, endDt, toDateStr, cleanDesc } = parseEventRange(item);
                                                    const isPast = endDt && endDt < todayMidnight;
                                                    const theme = EVENT_THEME[item.eventType] || EVENT_THEME.Event;

                                                    return (
                                                        <motion.div
                                                            layout
                                                            key={item._id}
                                                            initial={{ opacity: 0, y: 10 }}
                                                            animate={{ opacity: 1, y: 0 }}
                                                            className={`bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-lg transition-all flex flex-col justify-between gap-4 relative overflow-hidden ${
                                                                isPast ? 'opacity-75' : ''
                                                            }`}
                                                        >
                                                            <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${theme.dot}`} />

                                                            <div className="pl-2 space-y-2.5">
                                                                <div className="flex items-start justify-between gap-2">
                                                                    <h3 className="text-base font-black text-slate-800 dark:text-white leading-snug">
                                                                        {item.title}
                                                                    </h3>
                                                                    <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-black uppercase shrink-0 ${theme.badge}`}>
                                                                        {item.eventType}
                                                                    </span>
                                                                </div>

                                                                <div className="flex flex-wrap items-center gap-2 text-xs font-black text-[#42A5F5]">
                                                                    <span className="flex items-center gap-1.5">
                                                                        <Calendar size={13} />
                                                                        {toDateStr ? `${item.date} → ${toDateStr}` : item.date}
                                                                    </span>
                                                                    {isPast && (
                                                                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-400 text-[9px] uppercase">
                                                                            Completed
                                                                        </span>
                                                                    )}
                                                                </div>

                                                                {cleanDesc && (
                                                                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#0B1120] p-3 rounded-xl border border-slate-100 dark:border-slate-800 leading-relaxed">
                                                                        {cleanDesc}
                                                                    </p>
                                                                )}
                                                            </div>

                                                            <div className="pl-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openEditForm(item)}
                                                                    className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-600 dark:text-slate-300 hover:text-[#42A5F5] text-xs font-black uppercase flex items-center justify-center gap-1.5 transition-all"
                                                                >
                                                                    <Edit3 size={13} /> Edit
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteEvent(item._id)}
                                                                    className="flex-1 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-500 text-rose-500 hover:text-white text-xs font-black uppercase flex items-center justify-center gap-1.5 transition-all"
                                                                >
                                                                    <Trash2 size={13} /> Delete
                                                                </button>
                                                            </div>
                                                        </motion.div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

                        {/* ==================== VIEW B: VISUAL MONTHLY CALENDAR GRID ==================== */}
                        {viewMode === 'month' && (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-3">
                                        <button
                                            type="button"
                                            onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}
                                            className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:text-[#42A5F5]"
                                        >
                                            <ChevronLeft size={18} />
                                        </button>
                                        <h3 className="text-lg font-black uppercase tracking-tight text-slate-800 dark:text-white min-w-[170px] text-center">
                                            {calendarMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
                                        </h3>
                                        <button
                                            type="button"
                                            onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}
                                            className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:text-[#42A5F5]"
                                        >
                                            <ChevronRight size={18} />
                                        </button>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-black">
                                        {EVENT_TYPES.map(t => (
                                            <span key={t} className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                                <span className={`w-2.5 h-2.5 rounded-full ${EVENT_THEME[t].dot}`} /> {t}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-black uppercase tracking-widest text-slate-400">
                                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
                                        <div key={d} className={d === 'Sun' ? 'text-rose-400' : ''}>{d}</div>
                                    ))}
                                </div>

                                <div className="grid grid-cols-7 gap-2">
                                    {monthGridCells.map((cell, idx) => {
                                        if (!cell) return <div key={`empty-${idx}`} className="h-24 rounded-2xl bg-slate-50/40 dark:bg-[#0B1120]/30" />;
                                        const isToday = cell.dt.getTime() === todayMidnight.getTime();
                                        const isSelected = selectedDayStr === cell.dayStr;

                                        return (
                                            <div
                                                key={cell.dayStr}
                                                onClick={() => setSelectedDayStr(cell.dayStr)}
                                                className={`min-h-[92px] p-2 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                                                    isSelected
                                                        ? 'border-[#42A5F5] ring-2 ring-blue-500/20 bg-blue-50/40 dark:bg-blue-500/10'
                                                        : cell.isSunday
                                                            ? 'border-rose-100 dark:border-rose-500/15 bg-rose-50/30 dark:bg-rose-500/5'
                                                            : 'border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B1120] hover:border-[#42A5F5]'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className={`text-xs font-black w-6 h-6 rounded-lg flex items-center justify-center ${
                                                        isToday
                                                            ? 'bg-[#42A5F5] text-white'
                                                            : cell.isSunday
                                                                ? 'text-rose-500'
                                                                : 'text-slate-700 dark:text-slate-200'
                                                    }`}>
                                                        {cell.day}
                                                    </span>
                                                    {cell.dt >= todayMidnight && (
                                                        <button
                                                            type="button"
                                                            title={`Add event on ${cell.dayStr}`}
                                                            onClick={(e) => { e.stopPropagation(); openCreateForm(cell.dayStr); }}
                                                            className="w-5 h-5 rounded-md bg-white dark:bg-slate-800 text-slate-400 hover:text-[#42A5F5] flex items-center justify-center opacity-0 hover:opacity-100 sm:opacity-60"
                                                        >
                                                            <Plus size={11} />
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="space-y-1 mt-1">
                                                    {cell.events.slice(0, 2).map(ev => (
                                                        <div
                                                            key={ev._id}
                                                            className={`px-1.5 py-0.5 rounded-md text-[9px] font-black truncate ${EVENT_THEME[ev.eventType]?.pill || 'bg-slate-500 text-white'}`}
                                                        >
                                                            {ev.title}
                                                        </div>
                                                    ))}
                                                    {cell.events.length > 2 && (
                                                        <span className="text-[9px] font-black text-slate-400 block px-1">
                                                            +{cell.events.length - 2} more
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Selected Date Details Drawer */}
                                {selectedDayStr && (
                                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                            <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                                                Selected Date: <span className="text-[#42A5F5]">{selectedDayStr}</span>
                                            </p>
                                            <div className="flex flex-wrap gap-2 mt-2">
                                                {(monthGridCells.find(c => c?.dayStr === selectedDayStr)?.events || []).length > 0 ? (
                                                    monthGridCells.find(c => c?.dayStr === selectedDayStr).events.map(ev => (
                                                        <span
                                                            key={ev._id}
                                                            onClick={() => openEditForm(ev)}
                                                            className={`px-3 py-1.5 rounded-xl border text-xs font-black cursor-pointer flex items-center gap-1.5 ${EVENT_THEME[ev.eventType]?.badge}`}
                                                        >
                                                            {ev.title} <Edit3 size={11} />
                                                        </span>
                                                    ))
                                                ) : (
                                                    <span className="text-xs font-bold text-slate-400">No events on this date.</span>
                                                )}
                                            </div>
                                        </div>
                                        {parseDMY(selectedDayStr) >= todayMidnight && (
                                            <button
                                                type="button"
                                                onClick={() => openCreateForm(selectedDayStr)}
                                                className="px-4 py-2.5 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase flex items-center gap-1.5 self-start sm:self-auto"
                                            >
                                                <Plus size={14} /> Add on {selectedDayStr}
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                ) : (
                    /* ==================== DECLARE / EDIT FORM VIEW ==================== */
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-10 shadow-xl border border-slate-200/80 dark:border-slate-800 max-w-4xl mx-auto"
                    >
                        <div className="flex items-center justify-between pb-5 mb-6 border-b border-slate-100 dark:border-slate-800">
                            <div className="flex items-center gap-3">
                                <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                    <Calendar size={22} />
                                </div>
                                <div>
                                    <h2 className="text-lg font-black uppercase text-slate-800 dark:text-white">
                                        {editingEventId ? 'Modify Scheduled Event' : 'Broadcast New Academic Event'}
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Target Session: {activeSession}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setViewMode('list')}
                                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black uppercase text-slate-500 hover:text-rose-500"
                            >
                                Cancel
                            </button>
                        </div>

                        <form onSubmit={handleFormSubmit} className="space-y-6">
                            {/* Title */}
                            <div>
                                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                                    Event Title *
                                </label>
                                <div className="flex items-center bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 focus-within:border-[#42A5F5] rounded-2xl px-4 py-3.5 gap-3">
                                    <Layers size={18} className="text-[#42A5F5] shrink-0" />
                                    <input
                                        type="text"
                                        placeholder="e.g. Winter Vacation / Term 1 Exams"
                                        className="bg-transparent w-full font-bold text-sm outline-none text-slate-800 dark:text-white"
                                        value={formData.title}
                                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>

                            {/* Category 4-Pill Selector */}
                            <div>
                                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                                    Event Category *
                                </label>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    {EVENT_TYPES.map(type => {
                                        const active = formData.eventType === type;
                                        return (
                                            <button
                                                key={type}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, eventType: type })}
                                                className={`py-3 rounded-2xl border text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                                    active
                                                        ? `${EVENT_THEME[type].pill} border-transparent shadow-md`
                                                        : 'bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#42A5F5]'
                                                }`}
                                            >
                                                <span className={`w-2 h-2 rounded-full ${active ? 'bg-white' : EVENT_THEME[type].dot}`} />
                                                {type}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Duration Toggle */}
                            <div>
                                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                                    Duration Type
                                </label>
                                <div className="grid grid-cols-2 gap-3 p-1.5 bg-slate-100 dark:bg-[#0B1120] rounded-2xl border border-slate-200 dark:border-slate-800">
                                    {[
                                        { id: 'single', label: 'Single Day' },
                                        { id: 'multiple', label: 'Multiple Days Range' }
                                    ].map(d => (
                                        <button
                                            key={d.id}
                                            type="button"
                                            onClick={() => setDurationMode(d.id)}
                                            className={`py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                durationMode === d.id
                                                    ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                                    : 'text-slate-500'
                                            }`}
                                        >
                                            {d.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Date Pickers */}
                            {durationMode === 'single' ? (
                                <MiniDatePicker
                                    label="Target Date *"
                                    value={formData.date}
                                    allowPast={Boolean(editingEventId)}
                                    onSelect={(val) => setFormData({ ...formData, date: val })}
                                />
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <MiniDatePicker
                                        label="From Date *"
                                        value={formData.fromDate}
                                        allowPast={Boolean(editingEventId)}
                                        maxDate={parseDMY(formData.toDate)}
                                        onSelect={(val) => setFormData({ ...formData, fromDate: val })}
                                    />
                                    <MiniDatePicker
                                        label="To Date *"
                                        value={formData.toDate}
                                        allowPast={Boolean(editingEventId)}
                                        minDate={parseDMY(formData.fromDate)}
                                        onSelect={(val) => setFormData({ ...formData, toDate: val })}
                                    />
                                </div>
                            )}

                            {/* Description */}
                            <div>
                                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1 mb-1.5 block">
                                    Description / Instructions (Optional)
                                </label>
                                <div className="flex items-start bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 focus-within:border-[#42A5F5] rounded-2xl p-4 gap-3">
                                    <Text size={18} className="text-[#42A5F5] mt-0.5 shrink-0" />
                                    <textarea
                                        rows={3}
                                        placeholder="Add timings, special instructions, or exam notes..."
                                        className="bg-transparent w-full font-semibold text-sm outline-none text-slate-800 dark:text-white resize-none"
                                        value={formData.description}
                                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white font-black uppercase tracking-widest text-xs shadow-xl shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
                            >
                                {loading ? (
                                    <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                ) : (
                                    editingEventId ? 'Save Updated Event' : 'Broadcast Event to Campus'
                                )}
                            </button>
                        </form>
                    </motion.div>
                )}
            </div>

            {/* ==================== BULK CSV UPLOAD MODAL ==================== */}
            <AnimatePresence>
                {showCsvModal && (
                    <div className="fixed inset-0 z-[140] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={closeCsvModal}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.94, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] w-full max-w-3xl max-h-[90vh] rounded-[2rem] p-6 md:p-8 shadow-2xl relative z-10 flex flex-col border border-slate-200 dark:border-slate-700"
                        >
                            <button
                                type="button"
                                onClick={closeCsvModal}
                                className="absolute top-6 right-6 p-2 bg-slate-100 dark:bg-slate-800 hover:text-rose-500 text-slate-400 rounded-xl"
                            >
                                <X size={18} />
                            </button>

                            <div className="flex items-center gap-3.5 mb-5 pr-10">
                                <div className="p-3 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500 rounded-2xl">
                                    <FileSpreadsheet size={24} />
                                </div>
                                <div>
                                    <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">
                                        Bulk CSV Calendar Import
                                    </h2>
                                    <p className="text-xs font-bold text-slate-400">
                                        Session: <span className="text-[#42A5F5]">{activeSession}</span> • Categories: Holiday, Exam, PTM, Event
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 shrink-0">
                                <div className="p-5 rounded-2xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/25 flex flex-col justify-between gap-3">
                                    <div>
                                        <span className="text-[10px] font-black uppercase tracking-widest text-[#42A5F5]">Step 1 • Blueprint</span>
                                        <h4 className="text-sm font-black text-slate-800 dark:text-white mt-1">Download Sample CSV</h4>
                                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                                            Pre-filled sample with single &amp; multi-day dates (DD-MM-YYYY).
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleDownloadCsvTemplate}
                                        className="w-full py-2.5 px-4 bg-[#42A5F5] hover:bg-blue-600 text-white rounded-xl font-black uppercase text-xs flex items-center justify-center gap-2"
                                    >
                                        <Download size={14} /> Download Template
                                    </button>
                                </div>

                                <div
                                    onDragOver={(e) => { e.preventDefault(); setIsDraggingCsv(true); }}
                                    onDragLeave={() => setIsDraggingCsv(false)}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        setIsDraggingCsv(false);
                                        processCsvFile(e.dataTransfer.files?.[0]);
                                    }}
                                    className={`p-5 rounded-2xl border-2 border-dashed flex flex-col justify-between gap-3 transition-all ${
                                        isDraggingCsv
                                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15'
                                            : 'border-emerald-300 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/5'
                                    }`}
                                >
                                    <div>
                                        <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">Step 2 • Upload</span>
                                        <h4 className="text-sm font-black text-slate-800 dark:text-white mt-1 truncate">
                                            {csvFileName || 'Drop or Select Filled CSV'}
                                        </h4>
                                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                                            Title, EventType, Date, ToDate (optional), Description
                                        </p>
                                    </div>
                                    <input
                                        ref={csvInputRef}
                                        type="file"
                                        accept=".csv,text/csv"
                                        onChange={(e) => { processCsvFile(e.target.files?.[0]); e.target.value = ''; }}
                                        className="hidden"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => csvInputRef.current?.click()}
                                        className="w-full py-2.5 px-4 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-black uppercase text-xs flex items-center justify-center gap-2"
                                    >
                                        <Upload size={14} /> {csvFileName ? 'Choose Another File' : 'Browse CSV File'}
                                    </button>
                                </div>
                            </div>

                            {parsedCsvRows.length > 0 && (
                                <div className="flex-1 min-h-0 flex flex-col border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden mb-5">
                                    <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
                                        <span className="text-xs font-black uppercase text-slate-500">
                                            Preview ({parsedCsvRows.length} Rows)
                                        </span>
                                        <div className="flex items-center gap-2 text-[11px] font-black">
                                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                                <CheckCircle size={12} /> {validCsvCount} Valid
                                            </span>
                                            {invalidCsvCount > 0 && (
                                                <span className="px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center gap-1">
                                                    <AlertTriangle size={12} /> {invalidCsvCount} Invalid
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="overflow-y-auto max-h-56 divide-y divide-slate-100 dark:divide-slate-800">
                                        {parsedCsvRows.map((row) => (
                                            <div
                                                key={row.rowNumber}
                                                className={`px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                                                    row.isValid ? 'bg-white dark:bg-[#131C31]' : 'bg-rose-50/70 dark:bg-rose-500/10'
                                                }`}
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="text-[10px] font-black text-slate-400">#{row.rowNumber}</span>
                                                        <span className="font-black text-slate-800 dark:text-white truncate">{row.title || '—'}</span>
                                                        {row.eventType && (
                                                            <span className={`px-2 py-0.5 rounded-md border text-[9px] font-black uppercase ${EVENT_THEME[row.eventType]?.badge || 'bg-rose-100 text-rose-600'}`}>
                                                                {row.eventType}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {row.isValid ? (
                                                        <p className="text-[11px] font-semibold text-slate-400 truncate mt-0.5">{row.description || 'No description'}</p>
                                                    ) : (
                                                        <p className="text-[11px] font-bold text-rose-500 mt-0.5">⚠️ {row.errorText}</p>
                                                    )}
                                                </div>
                                                <span className="font-black text-[#42A5F5] shrink-0">
                                                    {row.date}{row.toDate ? ` → ${row.toDate}` : ''}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="flex gap-3 mt-auto shrink-0">
                                <button
                                    type="button"
                                    onClick={closeCsvModal}
                                    className="flex-1 py-3.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleBulkCsvUpload}
                                    disabled={isUploadingCsv || validCsvCount === 0}
                                    className="flex-[2] py-3.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-white rounded-xl font-black uppercase text-xs shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2"
                                >
                                    {isUploadingCsv ? (
                                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <>
                                            <Upload size={14} /> Import {validCsvCount > 0 ? `${validCsvCount} Events` : 'Schedule'}
                                        </>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== GLOBAL RESET CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {showResetConfirm && (
                    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setShowResetConfirm(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] w-full max-w-md rounded-[2rem] p-8 shadow-2xl relative z-10 text-center border border-rose-200 dark:border-rose-500/30"
                        >
                            <div className="w-16 h-16 bg-rose-50 dark:bg-rose-500/15 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-5">
                                <AlertTriangle size={30} />
                            </div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">
                                Reset Session {activeSession}?
                            </h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-3 mb-6 leading-relaxed bg-slate-50 dark:bg-[#0B1120] p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                                All holidays, exams, PTMs, and events declared for <strong>{activeSession}</strong> will be permanently deleted. Other sessions will remain untouched.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowResetConfirm(false)}
                                    className="flex-1 py-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={executeGlobalReset}
                                    disabled={loading}
                                    className="flex-1 py-3.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase text-xs shadow-lg shadow-rose-500/25 flex items-center justify-center"
                                >
                                    {loading ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'Wipe Session'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminAcademicCalendar;