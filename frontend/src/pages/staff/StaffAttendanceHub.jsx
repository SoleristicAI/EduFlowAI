import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, QrCode, Users, FileText, Settings, CheckCircle2,
    Lock, Save, RefreshCw, ChevronLeft, ChevronRight, Calendar,
    Check, Ban, ShieldAlert, CheckCheck, Copy, Sparkles, Maximize2,
    Minimize2, History, Edit3, ListChecks, X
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

const fmtTimeIST = (iso) => {
    if (!iso) return '';
    try {
        return new Date(iso).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });
    } catch {
        return '';
    }
};

const ROLE_LABELS = {
    teacher: 'Teacher',
    coordinator: 'Coordinator',
    finance: 'Finance',
    librarian: 'Librarian',
    transport_incharge: 'Transport',
    driver: 'Driver'
};

const STATUS_BADGE = {
    Present: 'bg-emerald-100 text-emerald-700',
    Late: 'bg-amber-100 text-amber-700',
    'Half-Day': 'bg-orange-100 text-orange-700',
    Absent: 'bg-rose-100 text-rose-700',
    'Paid Leave': 'bg-indigo-100 text-indigo-700',
    'Unpaid Leave': 'bg-slate-200 text-slate-700',
    'Not Marked': 'bg-slate-100 text-slate-500'
};

const StaffAttendanceHub = ({ user }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const isAdmin = user?.role === 'admin';
    const todayStr = getTodayLocal();

    const queryTab = new URLSearchParams(location.search).get('tab') || 'today';
    const [activeTab, setActiveTab] = useState(
        queryTab === 'qr' || queryTab === 'register'
            ? 'today'
            : ['history', 'leaves', 'rules'].includes(queryTab)
                ? queryTab
                : 'today'
    );
    const [todayMode, setTodayMode] = useState(queryTab === 'qr' ? 'qr' : 'manual');
    const [todaySubmitted, setTodaySubmitted] = useState(false);

    // Today's data
    const [loadingToday, setLoadingToday] = useState(true);
    const [savingToday, setSavingToday] = useState(false);
    const [todaySheetData, setTodaySheetData] = useState(null);
    const [todayRows, setTodayRows] = useState([]);
    const [todayRoleFilter, setTodayRoleFilter] = useState('ALL');
    const [todaySearch, setTodaySearch] = useState('');
    const [submitConfirmModal, setSubmitConfirmModal] = useState(false);

    // Live QR + Fullscreen Kiosk
    const [qrData, setQrData] = useState(null);
    const [qrCountdown, setQrCountdown] = useState(45);
    const [loadingQr, setLoadingQr] = useState(false);
    const [kioskFullscreen, setKioskFullscreen] = useState(false);
    const [liveScanAlert, setLiveScanAlert] = useState(null);
    const knownQrSigsRef = useRef(new Set());
    const seededQrRef = useRef(false);

    // History & Edit tab
    const [historyDate, setHistoryDate] = useState(todayStr);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [savingHistory, setSavingHistory] = useState(false);
    const [historyEditing, setHistoryEditing] = useState(false);
    const [historySheetData, setHistorySheetData] = useState(null);
    const [historyRows, setHistoryRows] = useState([]);
    const [historySearch, setHistorySearch] = useState('');
    const [historyRoleFilter, setHistoryRoleFilter] = useState('ALL');

    // Leaves tab
    const [leaves, setLeaves] = useState([]);
    const [leaveFilter, setLeaveFilter] = useState('Pending');
    const [reviewingId, setReviewingId] = useState(null);

    // Admin Rules tab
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
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3300);
    };

    const fetchTodaySheet = async (silent = false) => {
        try {
            if (!silent) setLoadingToday(true);
            const { data } = await API.get(`/staff-ops/attendance/sheet?date=${todayStr}`);
            const sheetList = data?.sheet || [];

            // Detect newly scanned QR entries for live banner
            let newlyScanned = null;
            sheetList
                .filter((r) => r.markedVia === 'QR' && r.isMarked)
                .forEach((r) => {
                    const sig = `${r.staffId}|${r.status}|${r.checkInTime || ''}|${r.checkOutTime || ''}`;
                    if (seededQrRef.current && !knownQrSigsRef.current.has(sig)) {
                        newlyScanned = {
                            name: r.name,
                            status: r.status,
                            isOut: Boolean(r.checkOutTime),
                            time: fmtTimeIST(r.checkOutTime || r.checkInTime),
                            role: ROLE_LABELS[r.role] || r.role
                        };
                    }
                    knownQrSigsRef.current.add(sig);
                });
            seededQrRef.current = true;

            setTodaySheetData(data);
            setTodayRows(sheetList);

            if (!silent) {
                const editable = sheetList.filter((r) => !r.isSelfLocked);
                const allDone =
                    editable.length > 0 && editable.every((r) => r.status && r.status !== 'Not Marked');
                if (allDone && queryTab !== 'qr') {
                    setTodaySubmitted(true);
                }
            }

            if (newlyScanned) {
                setLiveScanAlert(newlyScanned);
                setTimeout(() => {
                    setLiveScanAlert((curr) => (curr === newlyScanned ? null : curr));
                }, 5500);
            }
        } catch (err) {
            if (!silent) {
                showToast(err.response?.data?.message || 'Failed to load staff register', 'error');
            }
        } finally {
            if (!silent) setLoadingToday(false);
        }
    };

    const fetchHistorySheet = async (dateVal = historyDate, silent = false) => {
        try {
            if (!silent) setLoadingHistory(true);
            const { data } = await API.get(`/staff-ops/attendance/sheet?date=${dateVal}`);
            setHistorySheetData(data);
            setHistoryRows(data?.sheet || []);
        } catch (err) {
            if (!silent) showToast('Failed to load saved attendance history', 'error');
        } finally {
            if (!silent) setLoadingHistory(false);
        }
    };

    const fetchLeaves = async () => {
        try {
            const { data } = await API.get('/staff-ops/leaves/list?scope=all');
            setLeaves(Array.isArray(data) ? data : []);
        } catch {}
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

    useEffect(() => {
        fetchTodaySheet(false);
        fetchHistorySheet(todayStr, true);
        fetchLeaves();
        fetchSettings();
    }, []);

    useEffect(() => {
        if (activeTab === 'history') {
            fetchHistorySheet(historyDate, false);
        }
    }, [historyDate, activeTab]);

    // Live 45s QR Rotation + 3.5s Live Scan Polling (only while Today -> QR is open & not submitted)
    const isQrLiveRunning = (activeTab === 'today' && todayMode === 'qr' && !todaySubmitted) || kioskFullscreen;
    useEffect(() => {
        if (!isQrLiveRunning) return;
        fetchQrToken();
        fetchTodaySheet(true);

        const tick = setInterval(() => {
            setQrCountdown((prev) => {
                if (prev <= 1) {
                    fetchQrToken();
                    return 45;
                }
                return prev - 1;
            });
        }, 1000);

        const poll = setInterval(() => {
            fetchTodaySheet(true);
        }, 3500);

        return () => {
            clearInterval(tick);
            clearInterval(poll);
        };
    }, [isQrLiveRunning]);

    const setTodayRowStatus = (staffId, nextStatus) => {
        setTodayRows((prev) =>
            prev.map((r) => (r.staffId === staffId && !r.isSelfLocked ? { ...r, status: nextStatus } : r))
        );
    };

    const setHistoryRowStatus = (staffId, nextStatus) => {
        setHistoryRows((prev) =>
            prev.map((r) => (r.staffId === staffId && !r.isSelfLocked ? { ...r, status: nextStatus } : r))
        );
    };

    const handleMarkAllTodayPresent = () => {
        setTodayRows((prev) =>
            prev.map((r) =>
                r.isSelfLocked || r.onApprovedLeave
                    ? r
                    : { ...r, status: r.status === 'Not Marked' ? 'Present' : r.status }
            )
        );
    };

    const executeTodaySubmit = async (markRemainingAbsent = false) => {
        const records = [];
        todayRows.forEach((r) => {
            if (r.isSelfLocked) return;
            if (r.status === 'Not Marked') {
                if (markRemainingAbsent) {
                    records.push({ staffId: r.staffId, status: 'Absent', remarks: 'Did not scan QR' });
                }
            } else {
                records.push({ staffId: r.staffId, status: r.status, remarks: r.remarks || '' });
            }
        });

        if (records.length === 0 && todayRows.every((r) => r.status === 'Not Marked')) {
            return showToast('Mark or scan at least one staff member first!', 'error');
        }

        try {
            setSavingToday(true);
            setSubmitConfirmModal(false);
            if (records.length > 0) {
                await API.post('/staff-ops/attendance/mark', { date: todayStr, records });
            }
            setKioskFullscreen(false);
            await fetchTodaySheet(true);
            await fetchHistorySheet(historyDate, true);
            setTodaySubmitted(true);
            showToast("Today's staff attendance submitted & saved!");
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to submit attendance', 'error');
        } finally {
            setSavingToday(false);
        }
    };

    const handleTriggerSubmitToday = () => {
        const unmarkedCount = todayRows.filter((r) => !r.isSelfLocked && r.status === 'Not Marked').length;
        if (todayMode === 'qr' && unmarkedCount > 0) {
            setSubmitConfirmModal(true);
        } else {
            executeTodaySubmit(false);
        }
    };

    const handleSaveHistoryUpdates = async () => {
        const records = historyRows
            .filter((r) => !r.isSelfLocked && r.status && r.status !== 'Not Marked')
            .map((r) => ({ staffId: r.staffId, status: r.status, remarks: r.remarks || '' }));

        if (records.length === 0) {
            return showToast('No records to save!', 'error');
        }
        try {
            setSavingHistory(true);
            const { data } = await API.post('/staff-ops/attendance/mark', {
                date: historyDate,
                records
            });
            showToast(data.message || 'Attendance updated!');
            setHistoryEditing(false);
            await fetchHistorySheet(historyDate, true);
            if (historyDate === todayStr) await fetchTodaySheet(true);
        } catch (err) {
            showToast(err.response?.data?.message || 'Update failed', 'error');
        } finally {
            setSavingHistory(false);
        }
    };

    const handleReviewLeave = async (leaveId, status, isPaid = true) => {
        try {
            setReviewingId(leaveId);
            const { data } = await API.put(`/staff-ops/leaves/review/${leaveId}`, { status, isPaid });
            showToast(data.message || `Leave ${status}!`);
            fetchLeaves();
            fetchTodaySheet(true);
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

    const filteredTodayRows = useMemo(() => {
        const q = todaySearch.toLowerCase().trim();
        return todayRows.filter((r) => {
            if (todayRoleFilter !== 'ALL' && r.role !== todayRoleFilter) return false;
            if (!q) return true;
            return (
                r.name?.toLowerCase().includes(q) ||
                r.employeeId?.toLowerCase().includes(q) ||
                r.role?.toLowerCase().includes(q)
            );
        });
    }, [todayRows, todayRoleFilter, todaySearch]);

    const scannedTodayRows = useMemo(() => {
        return todayRows
            .filter((r) => r.markedVia === 'QR' && r.isMarked)
            .sort((a, b) => String(b.checkInTime || '').localeCompare(String(a.checkInTime || '')));
    }, [todayRows]);

    const filteredHistoryRows = useMemo(() => {
        const q = historySearch.toLowerCase().trim();
        return historyRows.filter((r) => {
            if (historyRoleFilter !== 'ALL' && r.role !== historyRoleFilter) return false;
            if (!q) return true;
            return (
                r.name?.toLowerCase().includes(q) ||
                r.employeeId?.toLowerCase().includes(q) ||
                r.role?.toLowerCase().includes(q)
            );
        });
    }, [historyRows, historyRoleFilter, historySearch]);

    const todayCounts = useMemo(() => ({
        present: todayRows.filter((r) => r.status === 'Present').length,
        late: todayRows.filter((r) => r.status === 'Late').length,
        halfDay: todayRows.filter((r) => r.status === 'Half-Day').length,
        absent: todayRows.filter((r) => r.status === 'Absent').length,
        leave: todayRows.filter((r) => r.status === 'Paid Leave' || r.status === 'Unpaid Leave').length,
        marked: todayRows.filter((r) => r.status !== 'Not Marked').length,
        unmarkedEditable: todayRows.filter((r) => !r.isSelfLocked && r.status === 'Not Marked').length
    }), [todayRows]);

    const filteredLeaves = useMemo(
        () => (leaveFilter === 'ALL' ? leaves : leaves.filter((l) => l.status === leaveFilter)),
        [leaves, leaveFilter]
    );

    const pendingLeavesCount = leaves.filter((l) => l.status === 'Pending').length;
    const todayIsOffDay = Boolean(todaySheetData?.offDayInfo?.isOffDay);
    const historyIsOffDay = Boolean(historySheetData?.offDayInfo?.isOffDay);

    const renderEditableRow = (st, onStatusChange) => {
        const inT = fmtTimeIST(st.checkInTime);
        const outT = fmtTimeIST(st.checkOutTime);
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
                                    QR {inT ? `• In ${inT}` : ''}{outT ? ` / Out ${outT}` : ''}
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
                                    onClick={() => onStatusChange(st.staffId, btn.id)}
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
    };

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
                            Live Kiosk • {scannedTodayRows.length} / {todayRows.length} Scanned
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
                        <div className="w-full max-w-xl mb-4 p-4 rounded-3xl bg-emerald-500 text-white shadow-2xl shadow-emerald-500/30 flex items-center gap-4">
                            <CheckCircle2 size={34} className="shrink-0" />
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-100">
                                    {liveScanAlert.isOut ? 'CHECK-OUT RECORDED ✓' : 'ATTENDANCE MARKED ✓'}
                                </p>
                                <p className="text-xl font-black capitalize">
                                    {liveScanAlert.name} • {liveScanAlert.status} {liveScanAlert.time ? `(${liveScanAlert.time})` : ''}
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
                                Unified Manual &amp; Live QR Desk • Saved Daily History • Leave Approvals
                            </p>
                        </div>
                    </div>

                    <span className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/20 border border-white/25 text-xs font-black self-start md:self-auto">
                        <Calendar size={14} />
                        {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                    </span>
                </div>
            </div>

            {/* WORKSPACE */}
            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">

                {/* MAIN TAB BAR */}
                <div className="bg-white dark:bg-[#131C31] p-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-md flex flex-wrap gap-2">
                    {[
                        { id: 'today', label: "Today's Attendance", icon: Users, count: `${todayCounts.marked}/${todayRows.length}` },
                        { id: 'history', label: 'History & Edit', icon: History },
                        { id: 'leaves', label: 'Staff Leaves', icon: FileText, count: pendingLeavesCount },
                        ...(isAdmin ? [{ id: 'rules', label: 'Rules', icon: Settings }] : [])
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
                {/* TAB 1: UNIFIED TODAY (MANUAL LIST + LIVE QR + SUBMIT LOCK) */}
                {/* ========================================================== */}
                {activeTab === 'today' && (
                    <div className="space-y-4">
                        {loadingToday ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl p-16 text-center text-xs font-black uppercase text-slate-400">
                                Loading Today&apos;s Staff Register...
                            </div>
                        ) : todayIsOffDay ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border-2 border-dashed border-rose-200 dark:border-rose-500/30 p-12 text-center space-y-2">
                                <Lock size={34} className="mx-auto text-rose-500" />
                                <h3 className="text-xl font-black uppercase italic">{todaySheetData?.offDayInfo?.title || 'Campus Closed'}</h3>
                                <p className="text-xs font-semibold text-slate-400">
                                    Staff attendance is paused on Sundays and declared holidays.
                                </p>
                            </div>
                        ) : todaySubmitted ? (
                            /* SUBMITTED SUMMARY STATE — QR & LIST COLLAPSED + UPDATE BUTTON */
                            <div className="space-y-5">
                                <div className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border-2 border-emerald-200 dark:border-emerald-500/40 p-6 md:p-8 shadow-sm text-center space-y-5">
                                    <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-500 flex items-center justify-center mx-auto">
                                        <CheckCircle2 size={38} />
                                    </div>
                                    <div>
                                        <h2 className="text-2xl font-black italic text-slate-900 dark:text-white">
                                            Today&apos;s Attendance Submitted!
                                        </h2>
                                        <p className="text-xs font-bold text-slate-400 mt-1">
                                            {todayStr} • {todayCounts.marked} of {todayRows.length} Staff Saved
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 max-w-3xl mx-auto">
                                        {[
                                            { label: 'Present', val: todayCounts.present, cls: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
                                            { label: 'Late', val: todayCounts.late, cls: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400' },
                                            { label: 'Half-Day', val: todayCounts.halfDay, cls: 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400' },
                                            { label: 'Absent', val: todayCounts.absent, cls: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400' },
                                            { label: 'On Leave', val: todayCounts.leave, cls: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400' }
                                        ].map((s) => (
                                            <div key={s.label} className={`p-3.5 rounded-2xl ${s.cls}`}>
                                                <p className="text-[10px] font-black uppercase opacity-80">{s.label}</p>
                                                <p className="text-2xl font-black">{s.val}</p>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                                        <button
                                            type="button"
                                            onClick={() => setTodaySubmitted(false)}
                                            className="px-6 py-3 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-2"
                                        >
                                            <Edit3 size={15} /> Update Attendance (Manual / QR)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('history')}
                                            className="px-5 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black uppercase flex items-center gap-1.5"
                                        >
                                            <History size={15} /> View Past History
                                        </button>
                                    </div>
                                </div>

                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">
                                        Today&apos;s Saved Log ({todayRows.length})
                                    </h3>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                        {todayRows.map((r) => {
                                            const inT = fmtTimeIST(r.checkInTime);
                                            const outT = fmtTimeIST(r.checkOutTime);
                                            return (
                                                <div key={r.staffId} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-black capitalize truncate">{r.name}</p>
                                                        <p className="text-[11px] font-bold text-slate-400">
                                                            {ROLE_LABELS[r.role] || r.role} • {r.markedVia || 'Unmarked'}
                                                            {inT ? ` • In ${inT}` : ''}{outT ? ` / Out ${outT}` : ''}
                                                        </p>
                                                    </div>
                                                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${STATUS_BADGE[r.status] || STATUS_BADGE['Not Marked']}`}>
                                                        {r.status}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            /* ACTIVE MARKING WORKSPACE WITH IN-TAB MANUAL vs LIVE QR SWITCHER */
                            <div className="space-y-4">
                                <div className="bg-white dark:bg-[#131C31] p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs grid grid-cols-2 gap-2 max-w-md">
                                    <button
                                        type="button"
                                        onClick={() => setTodayMode('manual')}
                                        className={`py-2.5 px-4 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-2 transition-all ${
                                            todayMode === 'manual'
                                                ? 'bg-slate-900 dark:bg-[#42A5F5] text-white shadow'
                                                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                                        }`}
                                    >
                                        <ListChecks size={15} /> Manual List
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setTodayMode('qr')}
                                        className={`py-2.5 px-4 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-2 transition-all ${
                                            todayMode === 'qr'
                                                ? 'bg-slate-900 dark:bg-[#42A5F5] text-white shadow'
                                                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                                        }`}
                                    >
                                        <QrCode size={15} /> Live QR Desk
                                    </button>
                                </div>

                                {todayMode === 'manual' ? (
                                    <div className="space-y-4">
                                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                            {[
                                                { label: 'Present', val: todayCounts.present, cls: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/25' },
                                                { label: 'Late', val: todayCounts.late, cls: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/25' },
                                                { label: 'Half-Day', val: todayCounts.halfDay, cls: 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-500/25' },
                                                { label: 'Absent', val: todayCounts.absent, cls: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/25' },
                                                { label: 'On Leave', val: todayCounts.leave, cls: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/25' }
                                            ].map((st) => (
                                                <div key={st.label} className={`p-4 rounded-2xl border ${st.cls}`}>
                                                    <p className="text-[10px] font-black uppercase tracking-wider opacity-80">{st.label}</p>
                                                    <p className="text-2xl font-black mt-0.5">{st.val}</p>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                            <div className="flex flex-wrap items-center gap-2 flex-1">
                                                <input
                                                    type="text"
                                                    placeholder="Search staff name or EMP ID..."
                                                    value={todaySearch}
                                                    onChange={(e) => setTodaySearch(e.target.value)}
                                                    className="flex-1 min-w-[200px] px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5]"
                                                />
                                                <select
                                                    value={todayRoleFilter}
                                                    onChange={(e) => setTodayRoleFilter(e.target.value)}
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
                                                    onClick={handleMarkAllTodayPresent}
                                                    className="px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 text-xs font-black uppercase flex items-center gap-1.5"
                                                >
                                                    <CheckCheck size={15} /> Fill Unmarked Present
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={savingToday}
                                                    onClick={handleTriggerSubmitToday}
                                                    className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-2 active:scale-95 transition-all disabled:opacity-50"
                                                >
                                                    <CheckCircle2 size={15} /> {savingToday ? 'Submitting...' : "Submit Today's Attendance"}
                                                </button>
                                            </div>
                                        </div>

                                        <div className="space-y-3">
                                            {filteredTodayRows.map((st) => renderEditableRow(st, setTodayRowStatus))}
                                        </div>
                                    </div>
                                ) : (
                                    /* LIVE QR DESK MODE (LIST HIDES -> QR + LIVE COUNT + SCAN TIME LOG + SUBMIT BUTTON) */
                                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                                        <div className="lg:col-span-6 bg-white dark:bg-[#131C31] rounded-[2.4rem] border border-slate-200/80 dark:border-slate-800 shadow-md p-6 md:p-8 text-center space-y-5">
                                            {liveScanAlert && (
                                                <div className="p-3.5 rounded-2xl bg-emerald-500 text-white shadow-md flex items-center gap-3 text-left">
                                                    <CheckCircle2 size={24} className="shrink-0" />
                                                    <div>
                                                        <p className="text-[10px] font-black uppercase text-emerald-100">
                                                            {liveScanAlert.isOut ? 'Check-Out Recorded' : 'Attendance Marked'}
                                                        </p>
                                                        <p className="text-sm font-black capitalize">
                                                            {liveScanAlert.name} • {liveScanAlert.status} {liveScanAlert.time ? `(${liveScanAlert.time})` : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="px-3.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-black uppercase">
                                                    Scanned: {scannedTodayRows.length} / {todayRows.length}
                                                </span>
                                                <span className="px-3.5 py-1 rounded-full bg-[#42A5F5] text-white text-xs font-black">
                                                    Rotates in {qrCountdown}s
                                                </span>
                                            </div>

                                            <div className="inline-flex flex-col items-center p-5 rounded-[2rem] bg-slate-50 dark:bg-[#0B1120] border-2 border-blue-200 dark:border-blue-500/30">
                                                {loadingQr || !qrData?.qrPayload ? (
                                                    <div className="w-60 h-60 flex items-center justify-center">
                                                        <RefreshCw size={32} className="animate-spin text-[#42A5F5]" />
                                                    </div>
                                                ) : (
                                                    <img
                                                        onClick={() => setKioskFullscreen(true)}
                                                        src={`https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=10&data=${encodeURIComponent(qrData.qrPayload)}`}
                                                        alt="Staff Check-In QR"
                                                        className="w-60 h-60 rounded-2xl bg-white p-2 cursor-pointer"
                                                    />
                                                )}
                                                <div className="mt-4 flex flex-wrap justify-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setKioskFullscreen(true)}
                                                        className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black uppercase flex items-center gap-1.5"
                                                    >
                                                        <Maximize2 size={13} /> Full-Screen
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={fetchQrToken}
                                                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-black flex items-center gap-1"
                                                    >
                                                        <RefreshCw size={13} /> Rotate
                                                    </button>
                                                    {qrData?.qrPayload && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                navigator.clipboard.writeText(qrData.qrPayload);
                                                                showToast('Live QR Token copied!');
                                                            }}
                                                            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-black flex items-center gap-1"
                                                        >
                                                            <Copy size={13} /> Copy
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            <p className="text-xs font-bold text-slate-400">
                                                Late After: {qrData?.checkInCutOff || settings.checkInCutOff} IST • Half-Day After: {qrData?.halfDayCutOff || settings.halfDayCutOff} IST
                                            </p>
                                        </div>

                                        {/* RIGHT SIDE: LIVE SCANNED NAMES + EXACT TIME + SUBMIT ATTENDANCE */}
                                        <div className="lg:col-span-6 bg-white dark:bg-[#131C31] rounded-[2.4rem] border border-slate-200/80 dark:border-slate-800 shadow-sm p-6 space-y-4">
                                            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                                                <div>
                                                    <h3 className="text-sm font-black uppercase">
                                                        Live Scanned Today ({scannedTodayRows.length})
                                                    </h3>
                                                    <p className="text-[11px] font-semibold text-slate-400">
                                                        Names &amp; exact scan times update every 3.5 seconds
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => fetchTodaySheet(true)}
                                                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
                                                >
                                                    <RefreshCw size={15} />
                                                </button>
                                            </div>

                                            {scannedTodayRows.length === 0 ? (
                                                <div className="py-12 text-center text-xs font-bold text-slate-400">
                                                    Waiting for staff to scan the QR code — names &amp; timestamps will appear here automatically.
                                                </div>
                                            ) : (
                                                <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                                                    {scannedTodayRows.map((r) => {
                                                        const inT = fmtTimeIST(r.checkInTime);
                                                        const outT = fmtTimeIST(r.checkOutTime);
                                                        return (
                                                            <div key={r.staffId} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                                                <div className="min-w-0">
                                                                    <p className="text-sm font-black capitalize truncate">{r.name}</p>
                                                                    <p className="text-[11px] font-bold text-slate-400">
                                                                        {ROLE_LABELS[r.role] || r.role} • In: {inT || '--'}{outT ? ` • Out: ${outT}` : ''}
                                                                    </p>
                                                                </div>
                                                                <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${STATUS_BADGE[r.status] || STATUS_BADGE['Not Marked']}`}>
                                                                    {r.status}
                                                                </span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            <button
                                                type="button"
                                                disabled={savingToday}
                                                onClick={handleTriggerSubmitToday}
                                                className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-widest shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                                            >
                                                <CheckCircle2 size={16} />
                                                {savingToday
                                                    ? 'Submitting...'
                                                    : `Submit Today's Attendance (${scannedTodayRows.length} Scanned)`}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 2: SAVED DAILY HISTORY & UPDATE ANY DATE               */}
                {/* ========================================================== */}
                {activeTab === 'history' && (
                    <div className="space-y-4">
                        <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-[#0B1120] p-1 rounded-2xl border border-slate-200 dark:border-slate-700">
                                    <button
                                        onClick={() => {
                                            setHistoryDate((d) => shiftDateStr(d, -1));
                                            setHistoryEditing(false);
                                        }}
                                        className="p-2 rounded-xl hover:bg-white dark:hover:bg-slate-800"
                                    >
                                        <ChevronLeft size={16} />
                                    </button>
                                    <input
                                        type="date"
                                        max={todayStr}
                                        value={historyDate}
                                        onChange={(e) => {
                                            if (e.target.value) {
                                                setHistoryDate(e.target.value);
                                                setHistoryEditing(false);
                                            }
                                        }}
                                        className="bg-transparent text-xs font-black px-2 outline-none"
                                    />
                                    <button
                                        disabled={historyDate >= todayStr}
                                        onClick={() => {
                                            setHistoryDate((d) => shiftDateStr(d, 1));
                                            setHistoryEditing(false);
                                        }}
                                        className="p-2 rounded-xl hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30"
                                    >
                                        <ChevronRight size={16} />
                                    </button>
                                </div>

                                <input
                                    type="text"
                                    placeholder="Search staff..."
                                    value={historySearch}
                                    onChange={(e) => setHistorySearch(e.target.value)}
                                    className="px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                                />
                                <select
                                    value={historyRoleFilter}
                                    onChange={(e) => setHistoryRoleFilter(e.target.value)}
                                    className="px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase"
                                >
                                    <option value="ALL">All Roles</option>
                                    {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                                        <option key={k} value={k}>{lbl}</option>
                                    ))}
                                </select>
                            </div>

                            {!historyIsOffDay && (
                                <div className="flex items-center gap-2">
                                    {historyEditing ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setHistoryEditing(false);
                                                    fetchHistorySheet(historyDate, true);
                                                }}
                                                className="px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-black uppercase"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="button"
                                                disabled={savingHistory}
                                                onClick={handleSaveHistoryUpdates}
                                                className="px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase flex items-center gap-1.5"
                                            >
                                                <Save size={14} /> {savingHistory ? 'Saving...' : 'Save Updates'}
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setHistoryEditing(true)}
                                            className="px-5 py-2.5 rounded-2xl bg-[#42A5F5] text-white text-xs font-black uppercase flex items-center gap-1.5 shadow-sm"
                                        >
                                            <Edit3 size={14} /> Update This Date
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {loadingHistory ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl p-16 text-center text-xs font-black uppercase text-slate-400">
                                Loading Saved Record...
                            </div>
                        ) : historyIsOffDay ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border-2 border-dashed border-rose-200 dark:border-rose-500/30 p-12 text-center">
                                <h3 className="text-lg font-black uppercase">{historySheetData?.offDayInfo?.title || 'Campus Off Day'}</h3>
                                <p className="text-xs font-semibold text-slate-400 mt-1">No staff register on holidays or Sundays.</p>
                            </div>
                        ) : historyEditing ? (
                            <div className="space-y-3">
                                {filteredHistoryRows.map((st) => renderEditableRow(st, setHistoryRowStatus))}
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {filteredHistoryRows.map((r) => {
                                    const inT = fmtTimeIST(r.checkInTime);
                                    const outT = fmtTimeIST(r.checkOutTime);
                                    return (
                                        <div key={r.staffId} className="bg-white dark:bg-[#131C31] p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-sm font-black capitalize truncate">{r.name}</p>
                                                <p className="text-[11px] font-bold text-slate-400">
                                                    {ROLE_LABELS[r.role] || r.role} • {r.markedVia || 'Not Marked'}
                                                    {inT ? ` • In ${inT}` : ''}{outT ? ` / Out ${outT}` : ''}
                                                </p>
                                            </div>
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${STATUS_BADGE[r.status] || STATUS_BADGE['Not Marked']}`}>
                                                {r.status}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 3: STAFF LEAVES                                        */}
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
                                                        <Check size={14} /> Paid
                                                    </button>
                                                    <button
                                                        disabled={reviewingId === lv._id}
                                                        onClick={() => handleReviewLeave(lv._id, 'Approved', false)}
                                                        className="flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black uppercase"
                                                    >
                                                        Unpaid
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
                                                    <span>Requires Principal / School Admin Approval</span>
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
                {/* TAB 4: ADMIN RULES                                         */}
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
                                <input type="time" value={settings.checkInCutOff} onChange={(e) => setSettings({ ...settings, checkInCutOff: e.target.value })} className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                            </div>
                            <div>
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Half-Day Cut-Off Time (IST)</label>
                                <input type="time" value={settings.halfDayCutOff} onChange={(e) => setSettings({ ...settings, halfDayCutOff: e.target.value })} className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                            </div>
                            <div>
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Late Penalty (N Lates = 1 Half-Day)</label>
                                <input type="number" min="0" max="15" value={settings.lateToHalfDayRatio} onChange={(e) => setSettings({ ...settings, lateToHalfDayRatio: Number(e.target.value) })} className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                            </div>
                            <div>
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Free Paid Leaves / Month (CL/SL)</label>
                                <input type="number" min="0" max="10" value={settings.paidLeavesPerMonth} onChange={(e) => setSettings({ ...settings, paidLeavesPerMonth: Number(e.target.value) })} className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                            </div>
                            <div className="sm:col-span-2">
                                <label className="text-[11px] font-black uppercase text-slate-500 block mb-1.5">Working Days Basis for Per-Day Salary Rate</label>
                                <input type="number" min="20" max="31" value={settings.workingDaysPerMonth} onChange={(e) => setSettings({ ...settings, workingDaysPerMonth: Number(e.target.value) })} className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                            </div>
                        </div>

                        <button type="submit" disabled={savingSettings} className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest shadow-md flex items-center gap-2">
                            <Save size={16} /> {savingSettings ? 'Saving...' : 'Save School Rules'}
                        </button>
                    </form>
                )}
            </div>

            {/* SUBMIT QR CONFIRM MODAL (IF SOME STAFF HAVEN'T SCANNED YET) */}
            {submitConfirmModal && (
                <div className="fixed inset-0 z-[260] flex items-center justify-center p-4">
                    <div onClick={() => setSubmitConfirmModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <div className="relative z-10 bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 max-w-md w-full border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-black">Submit Today&apos;s Attendance?</h3>
                            <button onClick={() => setSubmitConfirmModal(false)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                        </div>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {todayCounts.marked} staff marked. <strong>{todayCounts.unmarkedEditable}</strong> staff haven&apos;t scanned yet. How do you want to submit?
                        </p>
                        <div className="flex flex-col gap-2">
                            <button
                                onClick={() => executeTodaySubmit(true)}
                                className="w-full py-3 rounded-2xl bg-[#42A5F5] hover:bg-blue-600 text-white text-xs font-black uppercase"
                            >
                                Mark Remaining {todayCounts.unmarkedEditable} Absent &amp; Submit
                            </button>
                            <button
                                onClick={() => executeTodaySubmit(false)}
                                className="w-full py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black uppercase"
                            >
                                Keep Remaining Unmarked &amp; Submit
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default StaffAttendanceHub;