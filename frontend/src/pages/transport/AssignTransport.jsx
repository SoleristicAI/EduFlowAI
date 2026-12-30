import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Search, Users, CheckCircle2, Save, X, ArrowLeft, MapPin, IndianRupee,
    RefreshCw, AlertCircle, Trash2, Calendar, UploadCloud, Download,
    Bus, FileSpreadsheet, UserCheck, CheckSquare, Square, Briefcase, GraduationCap
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import Toast from '../../components/Toast';

const parseCsvText = (rawText) => {
    const lines = String(rawText || '')
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

    return lines.map((line) => {
        const cols = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
                if (inQuotes && line[i + 1] === '"') {
                    cur += '"';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch === ',' && !inQuotes) {
                cols.push(cur.trim());
                cur = '';
            } else {
                cur += ch;
            }
        }
        cols.push(cur.trim());
        return cols;
    });
};

const downloadCsv = (filename, content) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
};

const sortGrades = (gradesList) => {
    const getVal = (g) => {
        const str = String(g).toUpperCase().trim();
        if (str.includes('PLAY') || str.includes('PRE')) return -4;
        if (str.includes('NUR')) return -3;
        if (str.includes('LKG') || str.includes('KG1')) return -2;
        if (str.includes('UKG') || str.includes('KG2')) return -1;
        if (str.includes('PREP')) return 0;
        const match = str.match(/\d+/);
        return match ? parseInt(match[0], 10) : 999;
    };
    return [...gradesList].filter(Boolean).sort((a, b) => getVal(a) - getVal(b) || a.localeCompare(b));
};

const ROLE_LABELS = {
    teacher: 'Teacher',
    coordinator: 'Coordinator',
    finance: 'Finance',
    librarian: 'Librarian',
    staff: 'Staff'
};

const AssignTransport = () => {
    const navigate = useNavigate();

    // Target Route + Stop + Date for Bulk Action
    const [routes, setRoutes] = useState([]);
    const [selectedRouteId, setSelectedRouteId] = useState('');
    const [selectedStopName, setSelectedStopName] = useState('');
    const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);

    // Mode: 'students' | 'staff'
    const [riderTab, setRiderTab] = useState('students');
    const [classes, setClasses] = useState([]);
    const [selectedClass, setSelectedClass] = useState('');
    const [staffRoleFilter, setStaffRoleFilter] = useState('ALL');
    const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | UNASSIGNED | THIS_ROUTE | OTHER_ROUTE
    const [searchQuery, setSearchQuery] = useState('');

    // Roster Data
    const [students, setStudents] = useState([]);
    const [staffList, setStaffList] = useState([]);
    const [loadingRoster, setLoadingRoster] = useState(false);

    // Multi-Select Bulk State
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [saving, setSaving] = useState(false);
    const [removingId, setRemovingId] = useState('');

    // CSV Bulk Import Modal
    const [csvModal, setCsvModal] = useState({ open: false, rows: [], importing: false, result: null });
    const csvRef = useRef(null);

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3400);
    };

    const fetchInitial = async () => {
        try {
            const [rRes, cRes, sRes] = await Promise.all([
                api.get('/transport/routes'),
                api.get('/users/grades/all'),
                api.get('/transport/staff-list')
            ]);
            const rList = Array.isArray(rRes.data) ? rRes.data : [];
            const cList = sortGrades(Array.isArray(cRes.data) ? cRes.data : []);
            setRoutes(rList);
            setClasses(cList);
            setStaffList(Array.isArray(sRes.data) ? sRes.data : []);

            if (rList.length > 0 && !selectedRouteId) {
                setSelectedRouteId(rList[0]._id);
                if (rList[0].stops?.length > 0) setSelectedStopName(rList[0].stops[0].stopName);
            }
            if (cList.length > 0 && !selectedClass) {
                setSelectedClass(cList[0]);
            }
        } catch {
            showToast('Failed to load routes & classes', 'error');
        }
    };

    const fetchStudents = async (grade = selectedClass) => {
        if (!grade) return;
        setLoadingRoster(true);
        try {
            const { data } = await api.get(`/users/students/${encodeURIComponent(grade)}`);
            setStudents(Array.isArray(data) ? data : []);
        } catch {
            showToast('Failed to fetch students', 'error');
        } finally {
            setLoadingRoster(false);
        }
    };

    const fetchStaff = async () => {
        setLoadingRoster(true);
        try {
            const { data } = await api.get('/transport/staff-list');
            setStaffList(Array.isArray(data) ? data : []);
        } catch {
            showToast('Failed to fetch staff', 'error');
        } finally {
            setLoadingRoster(false);
        }
    };

    useEffect(() => {
        fetchInitial();
    }, []);

    useEffect(() => {
        if (riderTab === 'students' && selectedClass) {
            setSelectedIds(new Set());
            fetchStudents(selectedClass);
        }
    }, [riderTab, selectedClass]);

    const activeRoute = useMemo(
        () => routes.find((r) => r._id === selectedRouteId) || null,
        [routes, selectedRouteId]
    );

    const activeStopObj = useMemo(
        () => (activeRoute?.stops || []).find((s) => s.stopName === selectedStopName) || null,
        [activeRoute, selectedStopName]
    );

    const handleRouteChange = (rid) => {
        setSelectedRouteId(rid);
        const found = routes.find((r) => r._id === rid);
        setSelectedStopName(found?.stops?.[0]?.stopName || '');
    };

    const activeList = riderTab === 'students' ? students : staffList;

    const filteredRoster = useMemo(() => {
        const q = searchQuery.toLowerCase().trim();
        return activeList.filter((item) => {
            if (riderTab === 'staff' && staffRoleFilter !== 'ALL' && item.role !== staffRoleFilter) {
                return false;
            }
            const curRouteId = item.transportRoute?._id || item.transportRoute || null;
            if (statusFilter === 'UNASSIGNED' && curRouteId) return false;
            if (statusFilter === 'THIS_ROUTE' && String(curRouteId) !== String(selectedRouteId)) return false;
            if (statusFilter === 'OTHER_ROUTE' && (!curRouteId || String(curRouteId) === String(selectedRouteId))) return false;

            if (!q) return true;
            return (
                item.name?.toLowerCase().includes(q) ||
                item.enrollmentNo?.toLowerCase().includes(q) ||
                item.employeeId?.toLowerCase().includes(q) ||
                item.phone?.includes(q) ||
                item.address?.fullAddress?.toLowerCase().includes(q) ||
                item.transportStop?.stopName?.toLowerCase().includes(q)
            );
        });
    }, [activeList, riderTab, staffRoleFilter, statusFilter, selectedRouteId, searchQuery]);

    const toggleOne = (id) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const toggleSelectAllVisible = () => {
        const visIds = filteredRoster.map((u) => u._id);
        const allSelected = visIds.length > 0 && visIds.every((id) => selectedIds.has(id));
        if (allSelected) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(visIds));
        }
    };

    const selectUnassignedVisible = () => {
        const ids = filteredRoster.filter((u) => !u.transportRoute).map((u) => u._id);
        setSelectedIds(new Set(ids));
    };

    const handleBulkAssign = async () => {
        if (!activeRoute) return showToast('Select a bus route first!', 'error');
        if (!activeStopObj) return showToast('Select a boarding stop first!', 'error');
        if (selectedIds.size === 0) return showToast('Tick at least one student or staff member!', 'error');

        const assignments = Array.from(selectedIds).map((id) => ({
            studentId: id,
            stopName: activeStopObj.stopName,
            stopPrice: Number(activeStopObj.monthlyFee ?? activeStopObj.monthlyPrice ?? 0) || 0,
            startDate
        }));

        setSaving(true);
        try {
            const { data } = await api.put('/transport/assign-students', {
                routeId: activeRoute._id,
                assignments
            });
            showToast(data.message || `Assigned ${assignments.length} member(s)!`);
            setSelectedIds(new Set());
            const [rRes] = await Promise.all([
                api.get('/transport/routes'),
                riderTab === 'students' ? fetchStudents(selectedClass) : fetchStaff()
            ]);
            setRoutes(Array.isArray(rRes.data) ? rRes.data : []);
        } catch (err) {
            showToast(err.response?.data?.message || 'Bulk assignment failed', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleRemoveOne = async (u) => {
        setRemovingId(u._id);
        try {
            await api.put(`/transport/remove-student/${u._id}`);
            showToast(`Transport removed for ${u.name}`);
            const [rRes] = await Promise.all([
                api.get('/transport/routes'),
                riderTab === 'students' ? fetchStudents(selectedClass) : fetchStaff()
            ]);
            setRoutes(Array.isArray(rRes.data) ? rRes.data : []);
        } catch {
            showToast('Failed to remove transport', 'error');
        } finally {
            setRemovingId('');
        }
    };

    // ==================== BULK CSV IMPORT ====================
    const handleDownloadAssignmentTemplate = () => {
        const sampleRoute = activeRoute?.routeName || 'NORTH CITY ROUTE';
        const sampleStop = activeStopObj?.stopName || 'SECTOR 15 CHOWK';
        downloadCsv(
            'transport_assign_bulk_template.csv',
            `Identifier(EnrollNo_EmpID_Email_or_Phone),RouteName,StopName,StartDate(YYYY-MM-DD)\nSTU10A001,${sampleRoute},${sampleStop},${startDate}\nEMP001,${sampleRoute},${sampleStop},${startDate}`
        );
    };

    const handlePickCsv = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const parsed = parseCsvText(ev.target?.result || '');
            if (parsed.length < 2) return showToast('CSV needs a header + at least 1 row', 'error');
            const rows = parsed
                .slice(1)
                .filter((r) => r[0] && r[1] && r[2])
                .map((r) => ({
                    identifier: r[0],
                    routeName: r[1],
                    stopName: r[2],
                    startDate: r[3] || startDate
                }));
            setCsvModal((p) => ({ ...p, rows, result: null }));
        };
        reader.readAsText(file);
    };

    const handleRunCsvImport = async () => {
        if (csvModal.rows.length === 0) return;
        setCsvModal((p) => ({ ...p, importing: true, result: null }));
        try {
            const { data } = await api.post('/transport/bulk-import-assignments', { rows: csvModal.rows });
            setCsvModal((p) => ({ ...p, importing: false, result: data }));
            showToast(data.message || 'CSV import completed!');
            fetchInitial();
            if (selectedClass) fetchStudents(selectedClass);
        } catch (err) {
            setCsvModal((p) => ({ ...p, importing: false }));
            showToast(err.response?.data?.message || 'CSV import failed', 'error');
        }
    };

    const busCap = activeRoute?.vehicle?.seatingCapacity || 0;
    const busOcc = activeRoute?.occupiedSeats || 0;
    const projectedNew = Array.from(selectedIds).filter((id) => {
        const u = activeList.find((x) => x._id === id);
        const curR = u?.transportRoute?._id || u?.transportRoute;
        return String(curR) !== String(selectedRouteId);
    }).length;
    const willExceedCapacity = busCap > 0 && busOcc + projectedNew > busCap;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] -mt-px pb-32 font-sans text-slate-800 dark:text-slate-100">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* HEADER */}
            <div className="bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9] dark:from-[#1E3A8A] dark:to-[#3B82F6] text-white px-5 md:px-10 pt-8 pb-20 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button onClick={() => navigate(-1)} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white">
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">
                                Bulk Transport Assignment
                            </h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                Assign Students &amp; Staff in 1 Click • Checkbox Multi-Select • CSV Bulk Upload
                            </p>
                        </div>
                    </div>

                    <button
                        onClick={() => setCsvModal({ open: true, rows: [], importing: false, result: null })}
                        className="px-5 py-2.5 rounded-2xl bg-white text-[#1E6FD9] text-xs font-black uppercase shadow-md flex items-center gap-2 self-start md:self-auto"
                    >
                        <UploadCloud size={16} /> Bulk Import CSV
                    </button>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-12 relative z-20 space-y-5">
                {/* 1. DESTINATION ROUTE + STOP + DATE CONTROL BAR */}
                <div className="bg-white dark:bg-[#131C31] p-5 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-md space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                        <div className="md:col-span-4">
                            <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">1. Target Bus Route</label>
                            <select
                                value={selectedRouteId}
                                onChange={(e) => handleRouteChange(e.target.value)}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase"
                            >
                                <option value="">Select Route...</option>
                                {routes.map((r) => (
                                    <option key={r._id} value={r._id}>
                                        {r.routeName} ({r.vehicle?.vehicleNumber || 'No Bus'} • {r.occupiedSeats || 0}/{r.vehicle?.seatingCapacity || '?'} Seats)
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="md:col-span-4">
                            <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">2. Boarding Stop &amp; Rate</label>
                            <select
                                value={selectedStopName}
                                onChange={(e) => setSelectedStopName(e.target.value)}
                                disabled={!activeRoute}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase"
                            >
                                {(activeRoute?.stops || []).length === 0 ? (
                                    <option value="">No stops configured</option>
                                ) : (
                                    activeRoute.stops.map((st, i) => (
                                        <option key={i} value={st.stopName}>
                                            {st.stopName} — ₹{st.monthlyFee || st.monthlyPrice || 0}/mo ({st.pickupTime || '--'})
                                        </option>
                                    ))
                                )}
                            </select>
                        </div>

                        <div className="md:col-span-2">
                            <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">3. Join Date</label>
                            <input
                                type="date"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold"
                            />
                        </div>

                        <div className="md:col-span-2">
                            <div className={`p-3 rounded-2xl border text-center ${
                                willExceedCapacity
                                    ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 text-rose-600'
                                    : 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30 text-[#1E6FD9] dark:text-[#42A5F5]'
                            }`}>
                                <p className="text-[9px] font-black uppercase">Bus Occupancy</p>
                                <p className="text-sm font-black">
                                    {busOcc + projectedNew} / {busCap || '—'} Seats
                                </p>
                            </div>
                        </div>
                    </div>

                    {willExceedCapacity && (
                        <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-black text-rose-600 flex items-center gap-2">
                            <AlertCircle size={15} />
                            Warning: Selected riders ({busOcc + projectedNew}) exceed bus seating capacity ({busCap})!
                        </div>
                    )}
                </div>

                {/* 2. RIDER TYPE SWITCHER + CLASS / ROLE + SEARCH BAR */}
                <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3.5">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="flex gap-2 bg-slate-100 dark:bg-[#0B1120] p-1 rounded-2xl w-fit">
                            <button
                                onClick={() => { setRiderTab('students'); setSelectedIds(new Set()); }}
                                className={`px-4 py-2 rounded-xl text-xs font-black uppercase flex items-center gap-1.5 ${
                                    riderTab === 'students' ? 'bg-[#42A5F5] text-white shadow' : 'text-slate-500'
                                }`}
                            >
                                <GraduationCap size={15} /> Students
                            </button>
                            <button
                                onClick={() => { setRiderTab('staff'); setSelectedIds(new Set()); }}
                                className={`px-4 py-2 rounded-xl text-xs font-black uppercase flex items-center gap-1.5 ${
                                    riderTab === 'staff' ? 'bg-[#42A5F5] text-white shadow' : 'text-slate-500'
                                }`}
                            >
                                <Briefcase size={15} /> Teachers &amp; Staff ({staffList.length})
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                            <div className="relative flex-1 min-w-[200px] max-w-md">
                                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    placeholder={`Search ${riderTab} by name, ID, phone or address...`}
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                />
                            </div>

                            <select
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                                className="px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black"
                            >
                                <option value="ALL">All Status</option>
                                <option value="UNASSIGNED">Unassigned Only</option>
                                <option value="THIS_ROUTE">On Selected Route</option>
                                <option value="OTHER_ROUTE">On Other Routes</option>
                            </select>
                        </div>
                    </div>

                    {/* Class Pills OR Staff Role Pills */}
                    {riderTab === 'students' ? (
                        <div className="flex gap-1.5 overflow-x-auto pb-1">
                            {classes.map((cls) => (
                                <button
                                    key={cls}
                                    onClick={() => setSelectedClass(cls)}
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase shrink-0 transition-all ${
                                        selectedClass === cls
                                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                                            : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500 hover:text-[#42A5F5]'
                                    }`}
                                >
                                    Class {cls}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="flex flex-wrap gap-1.5">
                            {['ALL', 'teacher', 'coordinator', 'finance', 'librarian', 'staff'].map((r) => (
                                <button
                                    key={r}
                                    onClick={() => setStaffRoleFilter(r)}
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase ${
                                        staffRoleFilter === r
                                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                                            : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500'
                                    }`}
                                >
                                    {r === 'ALL' ? 'All Roles' : ROLE_LABELS[r]}
                                </button>
                            ))}
                        </div>
                    )}

                    {/* Quick Bulk Selection Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                onClick={toggleSelectAllVisible}
                                className="px-3.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[11px] font-black uppercase"
                            >
                                {filteredRoster.length > 0 && filteredRoster.every((u) => selectedIds.has(u._id))
                                    ? 'Unselect All'
                                    : `Select All (${filteredRoster.length})`}
                            </button>
                            <button
                                onClick={selectUnassignedVisible}
                                className="px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 text-[11px] font-black uppercase"
                            >
                                Select Unassigned Only
                            </button>
                            {selectedIds.size > 0 && (
                                <button
                                    onClick={() => setSelectedIds(new Set())}
                                    className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 text-[11px] font-black uppercase"
                                >
                                    Clear ({selectedIds.size})
                                </button>
                            )}
                        </div>
                        <span className="text-[11px] font-bold text-slate-400">
                            Showing {filteredRoster.length} of {activeList.length}
                        </span>
                    </div>
                </div>

                {/* 3. MULTI-SELECT ROSTER GRID */}
                {loadingRoster ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-3xl p-16 text-center text-xs font-black uppercase text-slate-400">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-[#42A5F5]" />
                        Loading Roster...
                    </div>
                ) : filteredRoster.length === 0 ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center text-xs font-black uppercase text-slate-400">
                        No matching {riderTab} found.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                        {filteredRoster.map((u) => {
                            const checked = selectedIds.has(u._id);
                            const existingRoute = u.transportRoute;
                            const isOnSelected = String(existingRoute?._id || existingRoute) === String(selectedRouteId);

                            return (
                                <div
                                    key={u._id}
                                    onClick={() => toggleOne(u._id)}
                                    className={`cursor-pointer p-4 rounded-3xl border-2 transition-all flex flex-col justify-between gap-3 ${
                                        checked
                                            ? 'bg-blue-50/70 dark:bg-blue-500/15 border-[#42A5F5] shadow-md'
                                            : isOnSelected
                                                ? 'bg-emerald-50/40 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30'
                                                : 'bg-white dark:bg-[#131C31] border-slate-200/80 dark:border-slate-800 hover:border-blue-200'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2.5">
                                        <div className="flex items-start gap-3 min-w-0">
                                            <div className={`mt-0.5 shrink-0 ${checked ? 'text-[#42A5F5]' : 'text-slate-300 dark:text-slate-600'}`}>
                                                {checked ? <CheckSquare size={21} /> : <Square size={21} />}
                                            </div>
                                            <div className="min-w-0">
                                                <h4 className="font-black text-sm text-slate-800 dark:text-white capitalize truncate">
                                                    {u.name}
                                                </h4>
                                                <p className="text-[11px] font-bold text-slate-400 truncate">
                                                    {riderTab === 'students'
                                                        ? `${u.enrollmentNo || 'N/A'} • Class ${u.grade}`
                                                        : `${u.employeeId || 'Staff'} • ${ROLE_LABELS[u.role] || u.role}`}
                                                </p>
                                            </div>
                                        </div>

                                        {existingRoute && (
                                            <button
                                                type="button"
                                                disabled={removingId === u._id}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleRemoveOne(u);
                                                }}
                                                title="Remove Transport"
                                                className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white shrink-0"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        )}
                                    </div>

                                    <div className="space-y-1">
                                        {existingRoute ? (
                                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                                                isOnSelected
                                                    ? 'bg-emerald-100 text-emerald-700'
                                                    : 'bg-amber-100 text-amber-700'
                                            }`}>
                                                <Bus size={11} />
                                                {existingRoute.routeName || 'Assigned'} • {u.transportStop?.stopName || 'Stop'} (₹{u.transportStop?.price || 0})
                                            </span>
                                        ) : (
                                            <p className="text-[11px] font-semibold text-slate-400 truncate flex items-center gap-1">
                                                <MapPin size={11} /> {u.address?.fullAddress || 'No address saved'}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* STICKY BOTTOM BULK ASSIGN BAR */}
            <AnimatePresence>
                {selectedIds.size > 0 && (
                    <motion.div
                        initial={{ y: 120, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 120, opacity: 0 }}
                        className="fixed bottom-4 left-4 right-4 z-[180] max-w-4xl mx-auto bg-slate-900 dark:bg-[#1E293B] text-white p-4 sm:px-6 rounded-3xl shadow-2xl border border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                        <div>
                            <p className="text-sm font-black">
                                {selectedIds.size} {riderTab === 'students' ? 'Student(s)' : 'Staff Member(s)'} Selected
                            </p>
                            <p className="text-[11px] font-bold text-slate-300">
                                → {activeRoute?.routeName || 'No Route'} • {activeStopObj?.stopName || 'No Stop'} (₹{activeStopObj?.monthlyFee || 0}/mo) from {startDate}
                            </p>
                        </div>

                        <button
                            disabled={saving || !activeRoute || !activeStopObj}
                            onClick={handleBulkAssign}
                            className="px-6 py-3 rounded-2xl bg-[#42A5F5] hover:bg-blue-500 text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg disabled:opacity-40"
                        >
                            <Save size={16} /> {saving ? 'Assigning...' : `Assign ${selectedIds.size} Now`}
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ==================== BULK CSV IMPORT MODAL ==================== */}
            <AnimatePresence>
                {csvModal.open && (
                    <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                        <div onClick={() => !csvModal.importing && setCsvModal((p) => ({ ...p, open: false }))} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                        <div className="relative z-10 w-full max-w-xl bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]"><FileSpreadsheet size={20} /></div>
                                    <div>
                                        <h3 className="text-base font-black uppercase">Bulk Assign via CSV</h3>
                                        <p className="text-[11px] font-bold text-slate-400">Matches Student Roll No, Staff EMP ID, Email or Phone automatically</p>
                                    </div>
                                </div>
                                <button disabled={csvModal.importing} onClick={() => setCsvModal((p) => ({ ...p, open: false }))} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={handleDownloadAssignmentTemplate}
                                    className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 text-xs font-black uppercase flex items-center gap-1.5"
                                >
                                    <Download size={14} /> Sample CSV
                                </button>
                                <input ref={csvRef} type="file" accept=".csv,text/csv" onChange={handlePickCsv} className="hidden" />
                                <button
                                    type="button"
                                    disabled={csvModal.importing}
                                    onClick={() => csvRef.current?.click()}
                                    className="px-4 py-2.5 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase flex items-center gap-1.5"
                                >
                                    <UploadCloud size={14} /> Upload CSV File
                                </button>
                            </div>

                            {csvModal.rows.length > 0 && (
                                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-1.5">
                                    <p className="text-xs font-black text-[#1E6FD9] dark:text-[#42A5F5]">
                                        {csvModal.rows.length} rider(s) ready to assign (preview):
                                    </p>
                                    <div className="max-h-36 overflow-y-auto text-[11px] font-mono space-y-1 text-slate-600 dark:text-slate-300">
                                        {csvModal.rows.slice(0, 8).map((r, i) => (
                                            <div key={i} className="truncate">
                                                {i + 1}. {r.identifier} → {r.routeName} ({r.stopName})
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {csvModal.result && (
                                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 space-y-2">
                                    <p className="text-xs font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                        <CheckCircle2 size={15} /> {csvModal.result.message}
                                    </p>
                                    {csvModal.result.errors?.length > 0 && (
                                        <div className="max-h-32 overflow-y-auto text-[11px] font-semibold text-rose-600 space-y-1">
                                            {csvModal.result.errors.map((e, i) => <p key={i}>• {e}</p>)}
                                        </div>
                                    )}
                                </div>
                            )}

                            <button
                                type="button"
                                disabled={csvModal.importing || csvModal.rows.length === 0}
                                onClick={handleRunCsvImport}
                                className="w-full py-3.5 rounded-2xl bg-slate-900 dark:bg-[#42A5F5] text-white text-xs font-black uppercase tracking-widest disabled:opacity-40"
                            >
                                {csvModal.importing ? 'Assigning...' : `Assign ${csvModal.rows.length} Rider(s) Now`}
                            </button>
                        </div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AssignTransport;