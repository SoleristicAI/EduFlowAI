import React, { useState, useEffect, useRef } from 'react';
import {
    ArrowLeft, QrCode, Camera, CheckCircle2, Clock, Calendar, FileText,
    Shuffle, Send, X, RefreshCw
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';

const getCurrentMonthLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const getTodayLocal = () => new Date().toLocaleDateString('en-CA');

const MyStaffAttendance = () => {
    const navigate = useNavigate();
    const [month, setMonth] = useState(getCurrentMonthLocal());
    const [loading, setLoading] = useState(true);
    const [history, setHistory] = useState(null);
    const [myLeaves, setMyLeaves] = useState([]);
    const [myDuties, setMyDuties] = useState([]);

    // QR Scan states
    const [qrInput, setQrInput] = useState('');
    const [scanning, setScanning] = useState(false);
    const [cameraActive, setCameraActive] = useState(false);
    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const rafRef = useRef(null);

    // Leave Apply Modal
    const [showLeaveModal, setShowLeaveModal] = useState(false);
    const [leaveForm, setLeaveForm] = useState({
        leaveType: 'Casual Leave',
        fromDate: getTodayLocal(),
        toDate: getTodayLocal(),
        reason: ''
    });
    const [submittingLeave, setSubmittingLeave] = useState(false);

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3300);
    };

    const fetchAll = async (targetMonth = month) => {
        try {
            setLoading(true);
            const [histRes, leavesRes, dutiesRes] = await Promise.all([
                API.get(`/staff-ops/attendance/my-history?month=${targetMonth}`),
                API.get('/staff-ops/leaves/list?scope=my'),
                API.get(`/staff-ops/arrangements/my-duties?date=${getTodayLocal()}`)
            ]);
            setHistory(histRes.data);
            setMyLeaves(Array.isArray(leavesRes.data) ? leavesRes.data : []);
            setMyDuties(dutiesRes.data?.duties || []);
        } catch (err) {
            showToast('Failed to load your attendance data', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAll(month);
    }, [month]);

    useEffect(() => {
        return () => stopCamera();
    }, []);

    const submitQrPayload = async (payload) => {
        if (!payload?.trim() || scanning) return;
        try {
            setScanning(true);
            const { data } = await API.post('/staff-ops/qr/scan', { qrPayload: payload.trim() });
            showToast(data.message || 'Check-In Recorded! ✅');
            setQrInput('');
            stopCamera();
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Invalid or Expired QR Code', 'error');
        } finally {
            setScanning(false);
        }
    };

    const stopCamera = () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        }
        setCameraActive(false);
    };

    const startCameraScanner = async () => {
        if (!('BarcodeDetector' in window)) {
            return showToast('Camera QR scan requires Chrome/Edge or Mobile App. Use Token Paste below!', 'error');
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
            streamRef.current = stream;
            setCameraActive(true);
            setTimeout(() => {
                if (!videoRef.current) return;
                videoRef.current.srcObject = stream;
                videoRef.current.play();
                const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
                const tick = async () => {
                    if (!videoRef.current || !streamRef.current) return;
                    try {
                        const codes = await detector.detect(videoRef.current);
                        if (codes.length > 0 && codes[0].rawValue) {
                            await submitQrPayload(codes[0].rawValue);
                            return;
                        }
                    } catch {}
                    rafRef.current = requestAnimationFrame(tick);
                };
                rafRef.current = requestAnimationFrame(tick);
            }, 150);
        } catch {
            showToast('Camera permission denied. Paste QR token manually below.', 'error');
        }
    };

    const handleApplyLeave = async (e) => {
        e.preventDefault();
        try {
            setSubmittingLeave(true);
            const { data } = await API.post('/staff-ops/leaves/apply', leaveForm);
            showToast(data.message || 'Leave application submitted! ✅');
            setShowLeaveModal(false);
            setLeaveForm({ leaveType: 'Casual Leave', fromDate: getTodayLocal(), toDate: getTodayLocal(), reason: '' });
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to apply leave', 'error');
        } finally {
            setSubmittingLeave(false);
        }
    };

    const todayRec = history?.todayRecord || null;
    const sum = history?.summary || {};
    const records = history?.records || [];

    return (
        <div className="min-h-screen bg-[#F4F7FB] text-slate-800 pb-28 font-sans">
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
                        <button onClick={() => navigate(-1)} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25">
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">My Attendance &amp; Leaves</h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">QR Check-In / Out • Arrangement Duties • Leave Requests</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                        <input
                            type="month"
                            value={month}
                            onChange={(e) => e.target.value && setMonth(e.target.value)}
                            className="px-3.5 py-2.5 rounded-2xl bg-white/20 border border-white/25 text-xs font-black text-white outline-none"
                        />
                        <button
                            onClick={() => setShowLeaveModal(true)}
                            className="px-4 py-2.5 rounded-2xl bg-white text-[#1E6FD9] text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5"
                        >
                            <FileText size={14} /> Apply Leave
                        </button>
                    </div>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-5">

                {/* 1. TODAY'S QR CHECK-IN / CHECK-OUT CARD */}
                <div className="bg-white rounded-[2.2rem] border border-[#DDE3EA] shadow-md p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="p-3 rounded-2xl bg-blue-50 text-[#1E6FD9]">
                                <QrCode size={22} />
                            </div>
                            <div>
                                <h2 className="text-base font-black text-slate-900">Today&apos;s Status ({history?.todayIST || getTodayLocal()})</h2>
                                <p className="text-xs font-bold text-slate-400">
                                    {todayRec
                                        ? `Marked ${todayRec.status}${todayRec.checkInTime ? ` • In: ${new Date(todayRec.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}${todayRec.checkOutTime ? ` • Out: ${new Date(todayRec.checkOutTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                                        : 'Not checked in yet. Scan campus QR at reception/staffroom.'}
                                </p>
                            </div>
                        </div>

                        <button
                            onClick={cameraActive ? stopCamera : startCameraScanner}
                            className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-2"
                        >
                            <Camera size={16} /> {cameraActive ? 'Close Camera' : 'Scan Office QR'}
                        </button>
                    </div>

                    {cameraActive && (
                        <div className="rounded-3xl overflow-hidden bg-slate-950 max-w-sm mx-auto border-2 border-[#42A5F5]">
                            <video ref={videoRef} playsInline muted className="w-full h-64 object-cover" />
                        </div>
                    )}

                    {/* Token Paste Fallback */}
                    <div className="flex gap-2">
                        <input
                            type="text"
                            placeholder="Or paste live QR Token (EDUFLOW_STAFF_QR|...)"
                            value={qrInput}
                            onChange={(e) => setQrInput(e.target.value)}
                            className="flex-1 px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-bold outline-none focus:border-[#42A5F5]"
                        />
                        <button
                            disabled={scanning || !qrInput.trim()}
                            onClick={() => submitQrPayload(qrInput)}
                            className="px-5 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-black uppercase disabled:opacity-40"
                        >
                            {scanning ? 'Verifying...' : 'Check In / Out'}
                        </button>
                    </div>
                </div>

                {/* 2. TODAY'S ARRANGEMENT DUTIES (IF ASSIGNED) */}
                {myDuties.length > 0 && (
                    <div className="bg-indigo-50/80 rounded-[2rem] border border-indigo-200 p-5 space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-widest text-indigo-700 flex items-center gap-2">
                            <Shuffle size={15} /> Today&apos;s Substitution / Arrangement Duties ({myDuties.length})
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {myDuties.map((d) => (
                                <div key={d._id} className="bg-white p-4 rounded-2xl border border-indigo-100 flex items-center justify-between">
                                    <div>
                                        <p className="text-sm font-black text-slate-800">Class {d.grade} • {d.subject}</p>
                                        <p className="text-xs font-bold text-slate-400">Covering for {d.absentTeacherName}{d.room ? ` • Room ${d.room}` : ''}</p>
                                    </div>
                                    <span className="px-3 py-1 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-black">
                                        {d.startTime}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* 3. MONTHLY SUMMARY COUNTS */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                        { label: 'Present', val: sum.present || 0, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                        { label: 'Late', val: sum.late || 0, cls: 'bg-amber-50 text-amber-700 border-amber-200' },
                        { label: 'Half-Day', val: sum.halfDay || 0, cls: 'bg-orange-50 text-orange-700 border-orange-200' },
                        { label: 'Absent', val: sum.absent || 0, cls: 'bg-rose-50 text-rose-700 border-rose-200' },
                        { label: 'Leaves', val: (sum.paidLeave || 0) + (sum.unpaidLeave || 0), cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' }
                    ].map((tile) => (
                        <div key={tile.label} className={`p-4 rounded-2xl border ${tile.cls}`}>
                            <p className="text-[10px] font-black uppercase">{tile.label}</p>
                            <p className="text-2xl font-black mt-0.5">{tile.val}</p>
                        </div>
                    ))}
                </div>

                {/* 4. TWO COLUMNS: DAILY LOG + MY LEAVE REQUESTS */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7 bg-white rounded-[2rem] border border-[#DDE3EA] p-5 space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                            <Calendar size={14} /> Attendance Log ({month})
                        </h3>
                        {loading ? (
                            <p className="py-10 text-center text-xs font-bold text-slate-400"><RefreshCw size={18} className="animate-spin mx-auto" /></p>
                        ) : records.length === 0 ? (
                            <p className="py-10 text-center text-xs font-bold text-slate-400">No attendance entries recorded for {month}.</p>
                        ) : (
                            <div className="divide-y divide-slate-100">
                                {records.map((r) => (
                                    <div key={r._id} className="py-3 flex items-center justify-between gap-2">
                                        <div>
                                            <p className="text-sm font-black text-slate-800">{r.date}</p>
                                            <p className="text-[11px] font-semibold text-slate-400">
                                                Via {r.markedVia}{r.checkInTime ? ` • In ${new Date(r.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}
                                            </p>
                                        </div>
                                        <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                                            r.status === 'Present'
                                                ? 'bg-emerald-100 text-emerald-700'
                                                : r.status === 'Late'
                                                    ? 'bg-amber-100 text-amber-700'
                                                    : r.status === 'Absent'
                                                        ? 'bg-rose-100 text-rose-700'
                                                        : 'bg-indigo-100 text-indigo-700'
                                        }`}>
                                            {r.status}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="lg:col-span-5 bg-white rounded-[2rem] border border-[#DDE3EA] p-5 space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                            <FileText size={14} /> My Leave Requests ({myLeaves.length})
                        </h3>
                        {myLeaves.length === 0 ? (
                            <p className="py-10 text-center text-xs font-bold text-slate-400">No leave requests submitted.</p>
                        ) : (
                            <div className="space-y-2.5">
                                {myLeaves.map((lv) => (
                                    <div key={lv._id} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-black text-[#1E6FD9]">{lv.leaveType} ({lv.totalDays}d)</span>
                                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                lv.status === 'Approved' ? 'bg-emerald-100 text-emerald-700' : lv.status === 'Rejected' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                                            }`}>
                                                {lv.status}
                                            </span>
                                        </div>
                                        <p className="text-[11px] font-bold text-slate-500">{lv.fromDate}{lv.toDate !== lv.fromDate ? ` → ${lv.toDate}` : ''}</p>
                                        <p className="text-xs font-semibold text-slate-600">{lv.reason}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* APPLY LEAVE MODAL */}
            {showLeaveModal && (
                <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                    <div onClick={() => setShowLeaveModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <form onSubmit={handleApplyLeave} className="relative z-10 w-full max-w-md bg-white rounded-[2.2rem] p-6 border border-slate-200 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-black text-slate-800">Apply for Staff Leave</h3>
                            <button type="button" onClick={() => setShowLeaveModal(false)} className="p-1.5 rounded-xl bg-slate-100"><X size={16} /></button>
                        </div>
                        <select
                            value={leaveForm.leaveType}
                            onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold"
                        >
                            <option value="Casual Leave">Casual Leave (CL)</option>
                            <option value="Sick Leave">Sick Leave (SL)</option>
                            <option value="Half Day">Half Day</option>
                            <option value="Emergency">Emergency Leave</option>
                            <option value="Unpaid">Unpaid Leave (LWP)</option>
                        </select>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">From Date</label>
                                <input
                                    type="date"
                                    required
                                    value={leaveForm.fromDate}
                                    onChange={(e) => setLeaveForm({ ...leaveForm, fromDate: e.target.value, toDate: e.target.value > leaveForm.toDate ? e.target.value : leaveForm.toDate })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">To Date</label>
                                <input
                                    type="date"
                                    required
                                    min={leaveForm.fromDate}
                                    value={leaveForm.toDate}
                                    onChange={(e) => setLeaveForm({ ...leaveForm, toDate: e.target.value })}
                                    className="w-full p-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold"
                                />
                            </div>
                        </div>
                        <textarea
                            required
                            rows={3}
                            placeholder="Reason for leave *"
                            value={leaveForm.reason}
                            onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold resize-none"
                        />
                        <button
                            type="submit"
                            disabled={submittingLeave}
                            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2"
                        >
                            <Send size={14} /> {submittingLeave ? 'Submitting...' : 'Submit Leave Request'}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
};

export default MyStaffAttendance;