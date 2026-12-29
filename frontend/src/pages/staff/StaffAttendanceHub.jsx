import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, QrCode, Users, FileText, Settings, CheckCircle2,
    Lock, Save, RefreshCw, ChevronLeft, ChevronRight, Calendar,
    Check, Ban, ShieldAlert, CheckCheck, Copy, Sparkles, Maximize2, Minimize2
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';

const getTodayLocal = () => new Date().toLocaleDateString('en-CA');

const shiftDateStr = (dateStr, delta) => {
    const dt = new Date(`${dateStr}T00:00:00`);
    dt.setDate(dt.getDate() + delta);
    return dt.toLocaleDateString('en-CA');
};

const ROLE_LABELS = {
    teacher: 'Teacher',
    coordinator: 'Coordinator',
    finance: 'Finance',
    librarian: 'Librarian',
    transport_incharge: 'Transport',
    driver: 'Driver'
};

const StaffAttendanceHub = ({ user }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const isAdmin = user?.role === 'admin';

    const initialTab = new URLSearchParams(location.search).get('tab') || 'register';
    const [activeTab, setActiveTab] = useState(initialTab);

    const todayStr = getTodayLocal();
    const [selectedDate, setSelectedDate] = useState(todayStr);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // Register states
    const [sheetData, setSheetData] = useState(null);
    const [rows, setRows] = useState([]);
    const [roleFilter, setRoleFilter] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');

    // Dynamic Rotating QR + Fullscreen Kiosk + Live Scan Banner
    const [qrData, setQrData] = useState(null);
    const [qrCountdown, setQrCountdown] = useState(0);
    const [loadingQr, setLoadingQr] = useState(false);
    const [kioskFullscreen, setKioskFullscreen] = useState(false);
    const [recentQrScans, setRecentQrScans] = useState([]);
    const [liveScanAlert, setLiveScanAlert] = useState(null);
    const knownQrSigsRef = useRef(new Set());
    const seededQrRef = useRef(false);

    // Staff Leaves states
    const [leaves, setLeaves] = useState([]);
    const [leaveFilter, setLeaveFilter] = useState('Pending');
    const [reviewingId, setReviewingId] = useState(null);

    // Settings states (Admin)
    const [settings, setSettings] = useState({
        checkInCutOff: '08:15',
        halfDayCutOff: '10:30',
        lateToHalfDayRatio: 3,
        paidLeavesPerMonth: 1,
        workingDaysPerMonth: 26
    });
    const [savingSettings, setSavingSettings] = useState(false);

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
    };

    const fetchSheet = async (dateVal = selectedDate) => {
        try {
            setLoading(true);
            const { data } = await API.get(`/staff-ops/attendance/sheet?date=${dateVal}`);
            setSheetData(data);
            setRows(data?.sheet || []);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to load staff register', 'error');
        } finally {
            setLoading(false);
        }
    };

    const fetchLeaves = async () => {
        try {
            const { data } = await API.get('/staff-ops/leaves/list?scope=all');
            setLeaves(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Staff leaves load error:', err);
        }
    };

    const fetchSettings = async () => {
        try {
            const { data } = await API.get('/staff-ops/settings');
            if (data?.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
        } catch {}
    };

    const fetchQrToken = async () => {
        try {
            setLoadingQr(true);
            const { data } = await API.get('/staff-ops/qr/token');
            setQrData(data);
            setQrCountdown(Number(data?.expiresInSec) || 45);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to generate QR', 'error');
        } finally {
            setLoadingQr(false);
        }
    };

    const pollTodayQrScans = async () => {
        try {
            const { data } = await API.get(`/staff-ops/attendance/sheet?date=${todayStr}`);
            const qrRows = (data?.sheet || []).filter((r) => r.markedVia === 'QR' && r.isMarked);

            let newlyScanned = null;
            qrRows.forEach((r) => {
                const sig = `${r.staffId}|${r.status}|${r.checkInTime || ''}|${r.checkOutTime || ''}`;
                if (seededQrRef.current && !knownQrSigsRef.current.has(sig)) {
                    newlyScanned = {
                        name: r.name,
                        status: r.status,
                        isOut: Boolean(r.checkOutTime),
                        role: ROLE_LABELS[r.role] || r.role
                    };
                }
                knownQrSigsRef.current.add(sig);
            });
            seededQrRef.current = true;
            setRecentQrScans(qrRows);

            if (newlyScanned) {
                setLiveScanAlert(newlyScanned);
                setTimeout(() => {
                    setLiveScanAlert((curr) => (curr === newlyScanned ? null : curr));
                }, 5500);
            }
        } catch {}
    };

    useEffect(() => {
        fetchSheet(selectedDate);
    }, [selectedDate]);

    useEffect(() => {
        fetchLeaves();
        fetchSettings();
    }, []);

    // Live 45-second QR rotation + 3.5s scan detection polling
    useEffect(() => {
        if (activeTab !== 'qr' && !kioskFullscreen) return;
        fetchQrToken();
        pollTodayQrScans();

        const timer = setInterval(() => {
            setQrCountdown((prev) => {
                if (prev <= 1) {
                    fetchQrToken();
                    return 45;
                }
                return prev - 1;
            });
        }, 1000);

        const poll = setInterval(() => {
            pollTodayQrScans();
        }, 3500);

        return () => {
            clearInterval(timer);
            clearInterval(poll);
        };
    }, [activeTab, kioskFullscreen]);

    const setRowStatus = (staffId, nextStatus) => {
        setRows((prev) =>
            prev.map((r) => (r.staffId === staffId && !r.isSelfLocked ? { ...r, status: nextStatus } : r))
        );
    };

    const handleMarkAllPresent = () => {
        setRows((prev) =>
            prev.map((r) =>
                r.isSelfLocked || r.onApprovedLeave
                    ? r
                    : { ...r, status: r.status === 'Not Marked' ? 'Present' : r.status }
            )
        );
    };

    const handleSaveRegister = async () => {
        const recordsToSave = rows
            .filter((r) => !r.isSelfLocked && r.status && r.status !== 'Not Marked')
            .map((r) => ({ staffId: r.staffId, status: r.status, remarks: r.remarks || '' }));

        if (recordsToSave.length === 0) {
            return showToast('Mark at least one staff member before saving!', 'error');
        }

        try {
            setSaving(true);
            const { data } = await API.post('/staff-ops/attendance/mark', {
                date: selectedDate,
                records: recordsToSave
            });
            showToast(data.message || 'Staff attendance saved!');
            fetchSheet(selectedDate);
        } catch (err) {
            showToast(err.response?.data?.message || 'Save failed', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleReviewLeave = async (leaveId, status, isPaid = true) => {
        try {
            setReviewingId(leaveId);
            const { data } = await API.put(`/staff-ops/leaves/review/${leaveId}`, { status, isPaid });
            showToast(data.message || `Leave ${status}!`);
            fetchLeaves();
            fetchSheet(selectedDate);
        } catch (err) {
            showToast(err.response?.data?.message || 'Action failed', 'error');
        } finally {
            setReviewingId(null);
        }
    };

    const handleSaveSettings = async (e) => {
        e.preventDefault();
        try {
            setSavingSettings(true);
            const { data } = await API.put('/staff-ops/settings', settings);
            showToast(data.message || 'Rules updated!');
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to save rules', 'error');
        } finally {
            setSavingSettings(false);
        }
    };

    const filteredRows = useMemo(() => {
        const q = searchQuery.toLowerCase().trim();
        return rows.filter((r) => {
            if (roleFilter !== 'ALL' && r.role !== roleFilter) return false;
            if (!q) return true;
            return (
                r.name?.toLowerCase().includes(q) ||
                r.employeeId?.toLowerCase().includes(q) ||
                r.role?.toLowerCase().includes(q)
            );
        });
    }, [rows, roleFilter, searchQuery]);

    const filteredLeaves = useMemo(() => {
        if (leaveFilter === 'ALL') return leaves;
        return leaves.filter((l) => l.status === leaveFilter);
    }, [leaves, leaveFilter]);

    const pendingLeavesCount = leaves.filter((l) => l.status === 'Pending').length;
    const isOffDay = Boolean(sheetData?.offDayInfo?.isOffDay);

    const liveCounts = useMemo(() => ({
        present: rows.filter((r) => r.status === 'Present').length,
        late: rows.filter((r) => r.status === 'Late').length,
        halfDay: rows.filter((r) => r.status === 'Half-Day').length,
        absent: rows.filter((r) => r.status === 'Absent').length,
        leave: rows.filter((r) => r.status === 'Paid Leave' || r.status === 'Unpaid Leave').length
    }), [rows]);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 pb-24 font-sans">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* ==================== FULL-SCREEN QR KIOSK OVERLAY ==================== */}
            {kioskFullscreen && (
                <div className="fixed inset-0 z-[300] bg-slate-950 text-white flex flex-col items-center justify-between p-6 md:p-10 overflow-y-auto">
                    <div className="w-full max-w-4xl flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-black uppercase tracking-wider">
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                            Live Kiosk • {recentQrScans.length} Scanned Today
                        </span>
                        <button
                            type="button"
                            onClick={() => setKioskFullscreen(false)}
                            className="px-4 py-2 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-black uppercase flex items-center gap-2"
                        >
                            <Minimize2 size={15} /> Exit Full Screen
                        </button>
                    </div>

                    <div className="text-center space-y-2 my-4">
                        <h2 className="text-3xl md:text-4xl font-black italic tracking-tight">
                            {qrData?.schoolName || 'Campus'} Staff Attendance Kiosk
                        </h2>
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                            Scan from EduFlowAI App or Mobile Browser to Mark Check-In / Check-Out
                        </p>
                    </div>

                    {liveScanAlert && (
                        <div className="w-full max-w-xl mb-4 p-4 rounded-3xl bg-emerald-500 text-white shadow-2xl shadow-emerald-500/30 flex items-center gap-4 animate-bounce">
                            <CheckCircle2 size={34} className="shrink-0" />
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-100">
                                    {liveScanAlert.isOut ? 'CHECK-OUT RECORDED ✓' : 'ATTENDANCE MARKED ✓'}
                                </p>
                                <p className="text-xl font-black capitalize">
                                    {liveScanAlert.name} • {liveScanAlert.status}
                                </p>
                            </div>
                        </div>
                    )}

                    <div className="p-6 md:p-8 rounded-[2.5rem] bg-white shadow-2xl shadow-blue-500/25">
                        {loadingQr || !qrData?.qrPayload ? (
                            <div className="w-72 h-72 md:w-80 md:h-80 flex items-center justify-center">
                                <RefreshCw size={40} className="animate-spin text-[#42A5F5]" />
                            </div>
                        ) : (
                            <img
                                src={`https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=12&data=${encodeURIComponent(qrData.qrPayload)}`}
                                alt="Fullscreen Staff Check-In QR"
                                className="w-72 h-72 md:w-80 md:h-80 rounded-2xl"
                            />
                        )}
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                        <span className="px-5 py-2.5 rounded-full bg-[#42A5F5] text-white text-sm font-black tracking-wider">
                            AUTO-ROTATES IN {qrCountdown}s
                        </span>
                        <button
                            type="button"
                            onClick={fetchQrToken}
                            className="px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-black uppercase flex items-center gap-1.5"
                        >
                            <RefreshCw size={14} /> Rotate Now
                        </button>
                    </div>

                    <p className="mt-4 text-xs font-bold text-slate-400">
                        Late After: {qrData?.checkInCutOff || settings.checkInCutOff} IST • Half-Day After: {qrData?.halfDayCutOff || settings.halfDayCutOff} IST
                    </p>
                </div>
            )}

            {/* BLUE CURVED HEADER */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">
                                Staff Attendance &amp; QR Hub
                            </h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                Daily Staff Roll Call • Rotating Anti-Proxy QR Desk • Leave Approvals
                            </p>
                        </div>
                    </div>

                    {/* Date Stepper */}
                    <div className="inline-flex items-center gap-1.5 bg-white/20 backdrop-blur-md border border-white/25 p-1.5 rounded-2xl self-start md:self-auto">
                        <button
                            onClick={() => setSelectedDate((d) => shiftDateStr(d, -1))}
                            className="p-2 rounded-xl hover:bg-white/20"
                        >
                            <ChevronLeft size={16} />
                        </button>
                        <label className="relative flex items-center gap-2 px-3 py-1 cursor-pointer text-xs font-black">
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
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            </div>

            {/* WORKSPACE */}
            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">

                {/* TAB NAVIGATION BAR */}
                <div className="bg-white dark:bg-[#131C31] p-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-md flex flex-wrap gap-2">
                    {[
                        { id: 'register', label: 'Staff Register', icon: Users, count: rows.length },
                        { id: 'qr', label: 'Live QR Desk', icon: QrCode },
                        { id: 'leaves', label: 'Staff Leaves', icon: FileText, count: pendingLeavesCount },
                        ...(isAdmin ? [{ id: 'rules', label: 'Cut-Off & Payroll Rules', icon: Settings }] : [])
                    ].map((tab) => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`flex-1 min-w-[140px] py-3 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    active
                                        ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/20'
                                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                            >
                                <Icon size={15} />
                                <span>{tab.label}</span>
                                {tab.count !== undefined && (
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] ${active ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                                        {tab.count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* ========================================================== */}
                {/* TAB 1: DAILY STAFF ATTENDANCE REGISTER                     */}
                {/* ========================================================== */}
                {activeTab === 'register' && (
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                            {[
                                { label: 'Present', val: liveCounts.present, cls: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/25' },
                                { label: 'Late', val: liveCounts.late, cls: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/25' },
                                { label: 'Half-Day', val: liveCounts.halfDay, cls: 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-500/25' },
                                { label: 'Absent', val: liveCounts.absent, cls: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/25' },
                                { label: 'On Leave', val: liveCounts.leave, cls: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/25' }
                            ].map((st) => (
                                <div key={st.label} className={`p-4 rounded-2xl border ${st.cls}`}>
                                    <p className="text-[10px] font-black uppercase tracking-wider opacity-80">{st.label}</p>
                                    <p className="text-2xl font-black mt-0.5">{st.val}</p>
                                </div>
                            ))}
                        </div>

                        {isOffDay ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border-2 border-dashed border-rose-200 dark:border-rose-500/30 p-12 text-center space-y-2">
                                <Lock size={34} className="mx-auto text-rose-500" />
                                <h3 className="text-xl font-black uppercase italic">{sheetData.offDayInfo.title}</h3>
                                <p className="text-xs font-semibold text-slate-400">
                                    Campus is closed on this date. Staff attendance is paused automatically. (Note: PTM days remain open for staff.)
                                </p>
                            </div>
                        ) : (
                            <>
                                <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-2 flex-1">
                                        <input
                                            type="text"
                                            placeholder="Search staff name or EMP ID..."
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="flex-1 min-w-[200px] px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5]"
                                        />
                                        <select
                                            value={roleFilter}
                                            onChange={(e) => setRoleFilter(e.target.value)}
                                            className="px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase outline-none"
                                        >
                                            <option value="ALL">All Roles</option>
                                            {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                                                <option key={k} value={k}>{lbl}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={handleMarkAllPresent}
                                            className="px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 text-xs font-black uppercase flex items-center gap-1.5"
                                        >
                                            <CheckCheck size={15} /> Fill Unmarked Present
                                        </button>
                                        <button
                                            type="button"
                                            disabled={saving}
                                            onClick={handleSaveRegister}
                                            className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-2 active:scale-95 transition-all disabled:opacity-50"
                                        >
                                            <Save size={15} /> {saving ? 'Saving...' : 'Save Register'}
                                        </button>
                                    </div>
                                </div>

                                {loading ? (
                                    <div className="bg-white dark:bg-[#131C31] rounded-3xl p-16 text-center text-xs font-black uppercase text-slate-400">
                                        Loading Staff Register...
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {filteredRows.map((st) => {
                                            const checkInStr = st.checkInTime
                                                ? new Date(st.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                                                : null;
                                            const checkOutStr = st.checkOutTime
                                                ? new Date(st.checkOutTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                                                : null;

                                            return (
                                                <div
                                                    key={st.staffId}
                                                    className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
                                                >
                                                    <div className="flex items-center gap-3.5 min-w-0">
                                                        <img
                                                            src={st.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                                            alt={st.name}
                                                            onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                            className="w-12 h-12 rounded-2xl object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                                                        />
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <h4 className="font-black text-slate-800 dark:text-white text-sm capitalize truncate">
                                                                    {st.name}
                                                                </h4>
                                                                <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[10px] font-black uppercase">
                                                                    {ROLE_LABELS[st.role] || st.role}
                                                                </span>
                                                                <span className="text-[10px] font-bold text-slate-400">{st.employeeId}</span>
                                                                {st.markedVia === 'QR' && (
                                                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black">
                                                                        QR {checkInStr ? `• In ${checkInStr}` : ''}{checkOutStr ? ` / Out ${checkOutStr}` : ''}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {st.remarks && (
                                                                <p className="text-[11px] font-semibold text-slate-400 mt-0.5 truncate">{st.remarks}</p>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {st.isSelfLocked ? (
                                                        <div className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-black shrink-0">
                                                            <ShieldAlert size={14} />
                                                            <span>Self Locked ({st.status}) • Admin / QR Only</span>
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                                            {[
                                                                { id: 'Present', label: 'P', activeCls: 'bg-emerald-500 text-white shadow-sm' },
                                                                { id: 'Late', label: 'Late', activeCls: 'bg-amber-500 text-white shadow-sm' },
                                                                { id: 'Half-Day', label: 'Half', activeCls: 'bg-orange-500 text-white shadow-sm' },
                                                                { id: 'Absent', label: 'Absent', activeCls: 'bg-rose-500 text-white shadow-sm' },
                                                                { id: 'Paid Leave', label: 'CL/SL', activeCls: 'bg-indigo-500 text-white shadow-sm' },
                                                                { id: 'Unpaid Leave', label: 'LWP', activeCls: 'bg-slate-700 text-white shadow-sm' }
                                                            ].map((btn) => {
                                                                const active = st.status === btn.id;
                                                                return (
                                                                    <button
                                                                        key={btn.id}
                                                                        type="button"
                                                                        onClick={() => setRowStatus(st.staffId, btn.id)}
                                                                        className={`px-3 py-2 rounded-xl text-[11px] font-black transition-all active:scale-95 ${
                                                                            active
                                                                                ? btn.activeCls
                                                                                : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                                                                        }`}
                                                                    >
                                                                        {btn.label}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 2: LIVE DYNAMIC ROTATING QR CHECK-IN DESK              */}
                {/* ========================================================== */}
                {activeTab === 'qr' && (
                    <div className="max-w-3xl mx-auto space-y-5">
                        {liveScanAlert && (
                            <div className="p-4 rounded-3xl bg-emerald-500 text-white shadow-lg flex items-center gap-3.5">
                                <CheckCircle2 size={28} className="shrink-0" />
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-emerald-100">
                                        {liveScanAlert.isOut ? 'Check-Out Recorded' : 'Attendance Marked'}
                                    </p>
                                    <p className="text-base font-black capitalize">
                                        {liveScanAlert.name} ({liveScanAlert.role}) • {liveScanAlert.status}
                                    </p>
                                </div>
                            </div>
                        )}

                        <div className="bg-white dark:bg-[#131C31] rounded-[2.5rem] border border-slate-200/80 dark:border-slate-800 shadow-lg p-6 md:p-10 text-center space-y-6">
                            <div className="space-y-1.5">
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-black uppercase tracking-wider">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Anti-Proxy Dynamic QR • Auto-Rotates Every 45s
                                </span>
                                <h2 className="text-2xl font-black text-slate-900 dark:text-white italic">
                                    {qrData?.schoolName || 'Campus'} Staff Check-In Kiosk
                                </h2>
                                <p className="text-xs font-semibold text-slate-400">
                                    Open Full-Screen Kiosk at reception / staffroom. Scans appear live with teacher name confirmation.
                                </p>
                            </div>

                            <div className="inline-flex flex-col items-center p-6 rounded-[2rem] bg-slate-50 dark:bg-[#0B1120] border-2 border-blue-200 dark:border-blue-500/30 shadow-inner">
                                {loadingQr || !qrData?.qrPayload ? (
                                    <div className="w-64 h-64 flex items-center justify-center">
                                        <RefreshCw size={32} className="animate-spin text-[#42A5F5]" />
                                    </div>
                                ) : (
                                    <img
                                        onClick={() => setKioskFullscreen(true)}
                                        src={`https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=10&data=${encodeURIComponent(qrData.qrPayload)}`}
                                        alt="Staff Check-In QR"
                                        className="w-64 h-64 rounded-2xl bg-white p-2 shadow-sm cursor-pointer hover:scale-[1.02] transition-transform"
                                        title="Click for Full-Screen Kiosk"
                                    />
                                )}

                                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => setKioskFullscreen(true)}
                                        className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black uppercase flex items-center gap-1.5 shadow-md"
                                    >
                                        <Maximize2 size={14} /> Full-Screen Kiosk
                                    </button>
                                    <span className="px-4 py-2 rounded-full bg-[#42A5F5] text-white text-xs font-black">
                                        Refreshes in {qrCountdown}s
                                    </span>
                                    <button
                                        type="button"
                                        onClick={fetchQrToken}
                                        className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#42A5F5]"
                                        title="Rotate Now"
                                    >
                                        <RefreshCw size={15} />
                                    </button>
                                    {qrData?.qrPayload && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                navigator.clipboard.writeText(qrData.qrPayload);
                                                showToast('QR Token copied for manual check-in!');
                                            }}
                                            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-black text-slate-600 dark:text-slate-300 flex items-center gap-1"
                                        >
                                            <Copy size={13} /> Copy Token
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3 text-left max-w-md mx-auto">
                                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25">
                                    <p className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">Late After (IST)</p>
                                    <p className="text-lg font-black text-amber-800 dark:text-amber-300">{qrData?.checkInCutOff || settings.checkInCutOff}</p>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25">
                                    <p className="text-[10px] font-black uppercase text-rose-700 dark:text-rose-400">Half-Day After (IST)</p>
                                    <p className="text-lg font-black text-rose-800 dark:text-rose-300">{qrData?.halfDayCutOff || settings.halfDayCutOff}</p>
                                </div>
                            </div>
                        </div>

                        {/* TODAY'S LIVE QR SCANS LIST */}
                        {recentQrScans.length > 0 && (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">
                                    Today&apos;s Live QR Check-Ins ({recentQrScans.length})
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {recentQrScans.map((r) => (
                                        <div key={r.staffId} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-sm font-black text-slate-800 dark:text-white capitalize truncate">{r.name}</p>
                                                <p className="text-[10px] font-bold text-slate-400 uppercase">{ROLE_LABELS[r.role] || r.role} • {r.employeeId}</p>
                                            </div>
                                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${
                                                r.status === 'Present' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                                            }`}>
                                                {r.status}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 3: STAFF LEAVE APPLICATIONS                            */}
                {/* ========================================================== */}
                {activeTab === 'leaves' && (
                    <div className="space-y-4">
                        <div className="flex flex-wrap gap-2">
                            {['Pending', 'Approved', 'Rejected', 'ALL'].map((st) => (
                                <button
                                    key={st}
                                    onClick={() => setLeaveFilter(st)}
                                    className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider ${
                                        leaveFilter === st
                                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                                            : 'bg-white dark:bg-[#131C31] text-slate-500 border border-slate-200 dark:border-slate-800'
                                    }`}
                                >
                                    {st}
                                </button>
                            ))}
                        </div>

                        {filteredLeaves.length === 0 ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center text-xs font-black uppercase text-slate-400">
                                No {leaveFilter.toLowerCase()} staff leave applications found.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {filteredLeaves.map((lv) => (
                                    <div key={lv._id} className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3.5">
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <h4 className="font-black text-slate-800 dark:text-white capitalize">
                                                    {lv.staffId?.name || 'Staff Member'}
                                                </h4>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase">
                                                    {ROLE_LABELS[lv.staffId?.role] || lv.staffId?.role} • {lv.staffId?.employeeId || 'N/A'}
                                                </p>
                                            </div>
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                                                lv.status === 'Approved'
                                                    ? 'bg-emerald-100 text-emerald-700'
                                                    : lv.status === 'Rejected'
                                                        ? 'bg-rose-100 text-rose-700'
                                                        : 'bg-amber-100 text-amber-700'
                                            }`}>
                                                {lv.status}
                                            </span>
                                        </div>

                                        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 space-y-1">
                                            <p className="text-xs font-black text-[#1E6FD9] dark:text-[#42A5F5]">
                                                {lv.leaveType} • {lv.totalDays} day(s) ({lv.fromDate}{lv.toDate !== lv.fromDate ? ` → ${lv.toDate}` : ''})
                                            </p>
                                            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{lv.reason}</p>
                                        </div>

                                        {lv.status === 'Pending' && (
                                            lv.canApprove ? (
                                                <div className="flex flex-wrap gap-2">
                                                    <button
                                                        disabled={reviewingId === lv._id}
                                                        onClick={() => handleReviewLeave(lv._id, 'Approved', true)}
                                                        className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-black uppercase flex items-center justify-center gap-1"
                                                    >
                                                        <Check size={14} /> Approve (Paid)
                                                    </button>
                                                    <button
                                                        disabled={reviewingId === lv._id}
                                                        onClick={() => handleReviewLeave(lv._id, 'Approved', false)}
                                                        className="flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black uppercase"
                                                    >
                                                        Approve (Unpaid)
                                                    </button>
                                                    <button
                                                        disabled={reviewingId === lv._id}
                                                        onClick={() => handleReviewLeave(lv._id, 'Rejected', false)}
                                                        className="py-2.5 px-4 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-black uppercase flex items-center gap-1"
                                                    >
                                                        <Ban size={14} /> Reject
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[11px] font-black flex items-center gap-1.5">
                                                    <Lock size={13} />
                                                    <span>
                                                        {lv.requiresAdminApproval
                                                            ? 'Requires Principal / School Admin Approval'
                                                            : 'Self-Approval Locked'}
                                                    </span>
                                                </div>
                                            )
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 4: ADMIN CUT-OFF & SALARY DEDUCTION RULES              */}
                {/* ========================================================== */}
                {activeTab === 'rules' && isAdmin && (
                    <form onSubmit={handleSaveSettings} className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm p-6 md:p-8 max-w-2xl space-y-5">
                        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                <Sparkles size={18} />
                            </div>
                            <div>
                                <h3 className="text-base font-black text-slate-800 dark:text-white">
                                    School Staff Timing &amp; Payroll Rules
                                </h3>
                                <p className="text-xs font-semibold text-slate-400">
                                    Used automatically by QR Check-In and Monthly Payroll Calculation
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Late Cut-Off Time (IST)</label>
                                <input
                                    type="time"
                                    value={settings.checkInCutOff}
                                    onChange={(e) => setSettings({ ...settings, checkInCutOff: e.target.value })}
                                    className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Half-Day Cut-Off Time (IST)</label>
                                <input
                                    type="time"
                                    value={settings.halfDayCutOff}
                                    onChange={(e) => setSettings({ ...settings, halfDayCutOff: e.target.value })}
                                    className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Late Penalty Rule (N Lates = 1 Half-Day)</label>
                                <input
                                    type="number"
                                    min="0"
                                    max="15"
                                    value={settings.lateToHalfDayRatio}
                                    onChange={(e) => setSettings({ ...settings, lateToHalfDayRatio: Number(e.target.value) })}
                                    className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                                <p className="text-[10px] text-slate-400 mt-1 font-semibold">Set 0 to disable late deduction.</p>
                            </div>
                            <div>
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Free Paid Leaves / Month (CL/SL)</label>
                                <input
                                    type="number"
                                    min="0"
                                    max="10"
                                    value={settings.paidLeavesPerMonth}
                                    onChange={(e) => setSettings({ ...settings, paidLeavesPerMonth: Number(e.target.value) })}
                                    className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Working Days Basis for Per-Day Salary Rate</label>
                                <input
                                    type="number"
                                    min="20"
                                    max="31"
                                    value={settings.workingDaysPerMonth}
                                    onChange={(e) => setSettings({ ...settings, workingDaysPerMonth: Number(e.target.value) })}
                                    className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={savingSettings}
                            className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest shadow-md flex items-center gap-2"
                        >
                            <Save size={16} /> {savingSettings ? 'Saving...' : 'Save School Rules'}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
};

export default StaffAttendanceHub;