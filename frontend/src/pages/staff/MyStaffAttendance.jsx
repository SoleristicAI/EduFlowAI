import React, { useState, useEffect, useRef } from 'react';
import {
    ArrowLeft, QrCode, Camera, CheckCircle2, Calendar, FileText,
    Shuffle, Send, X, RefreshCw, Image as ImageIcon
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import jsQR from 'jsqr';
import API from '../../api';
import Toast from '../../components/Toast';

const getCurrentMonthLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const getTodayLocal = () => new Date().toLocaleDateString('en-CA');

const MyStaffAttendance = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [month, setMonth] = useState(getCurrentMonthLocal());
    const [loading, setLoading] = useState(true);
    const [history, setHistory] = useState(null);
    const [myLeaves, setMyLeaves] = useState([]);
    const [myDuties, setMyDuties] = useState([]);

    // QR Scan states
    const [qrInput, setQrInput] = useState('');
    const [scanning, setScanning] = useState(false);
    const [cameraActive, setCameraActive] = useState(false);
    const [scanSuccessPopup, setScanSuccessPopup] = useState(null);
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const streamRef = useRef(null);
    const rafRef = useRef(null);
    const photoInputRef = useRef(null);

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
        } catch {
            showToast('Failed to load your attendance data', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAll(month);
    }, [month]);

    useEffect(() => {
    if (new URLSearchParams(location.search).get('autoScan') === '1') {
        startCameraScanner();
    }
}, []);

    useEffect(() => {
        return () => stopCamera();
    }, []);

    const stopCamera = () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setCameraActive(false);
    };

    const submitQrPayload = async (payload) => {
        if (!payload?.trim() || scanning) return;
        try {
            setScanning(true);
            const { data } = await API.post('/staff-ops/qr/scan', { qrPayload: payload.trim() });
            setQrInput('');
            stopCamera();
            setScanSuccessPopup({
                status: data?.record?.status || 'Present',
                message: data.message || 'Attendance Marked Successfully!'
            });
            fetchAll(month);
        } catch (err) {
            showToast(err.response?.data?.message || 'Invalid or Expired QR Code', 'error');
        } finally {
            setScanning(false);
        }
    };

    const startCameraScanner = async () => {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            return showToast(
                'Live camera requires HTTPS (e.g. eduflowai.uk). Use "Scan Photo" or paste QR token below.',
                'error'
            );
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                },
                audio: false
            });
            streamRef.current = stream;
            setCameraActive(true);

            setTimeout(async () => {
                const video = videoRef.current;
                if (!video) return;
                video.srcObject = stream;
                video.setAttribute('playsinline', 'true');
                try {
                    await video.play();
                } catch {}

                const scanFrame = () => {
                    if (!videoRef.current || !streamRef.current) return;
                    const v = videoRef.current;
                    const canvas = canvasRef.current;
                    if (canvas && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
                        canvas.width = v.videoWidth;
                        canvas.height = v.videoHeight;
                        const ctx = canvas.getContext('2d', { willReadFrequently: true });
                        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                        const code = jsQR(imageData.data, imageData.width, imageData.height, {
                            inversionAttempts: 'dontInvert'
                        });
                        if (code?.data) {
                            submitQrPayload(code.data);
                            return;
                        }
                    }
                    rafRef.current = requestAnimationFrame(scanFrame);
                };
                rafRef.current = requestAnimationFrame(scanFrame);
            }, 180);
        } catch (err) {
            showToast('Camera permission denied. Allow camera in browser settings or use Scan Photo.', 'error');
        }
    };

    // Fallback: Snap a photo of the QR on any phone browser (works even if live stream is restricted)
    const handlePhotoQrCapture = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => {
            const canvas = canvasRef.current || document.createElement('canvas');
            const maxDim = 1000;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' });
            URL.revokeObjectURL(url);
            if (code?.data) {
                submitQrPayload(code.data);
            } else {
                showToast('Could not detect QR in photo. Hold closer and try again.', 'error');
            }
        };
        img.src = url;
    };

    const handleApplyLeave = async (e) => {
        e.preventDefault();
        try {
            setSubmittingLeave(true);
            const { data } = await API.post('/staff-ops/leaves/apply', leaveForm);
            showToast(data.message || 'Leave request sent to School Admin for approval!');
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
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 pb-28 font-sans">
            {toast.show && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast({ show: false, message: '', type: 'success' })}
                />
            )}

            <canvas ref={canvasRef} className="hidden" />
            <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoQrCapture}
                className="hidden"
            />

            {/* SCAN SUCCESS POPUP */}
            {scanSuccessPopup && (
                <div className="fixed inset-0 z-[260] flex items-center justify-center p-4">
                    <div onClick={() => setScanSuccessPopup(null)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <div className="relative z-10 w-full max-w-sm bg-white dark:bg-[#131C31] rounded-[2.2rem] p-7 text-center border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4">
                        <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-500 flex items-center justify-center mx-auto">
                            <CheckCircle2 size={38} />
                        </div>
                        <h3 className="text-xl font-black text-slate-800 dark:text-white">Attendance Marked!</h3>
                        <span className="inline-block px-3.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-black uppercase">
                            {scanSuccessPopup.status}
                        </span>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {scanSuccessPopup.message}
                        </p>
                        <button
                            onClick={() => setScanSuccessPopup(null)}
                            className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-wider"
                        >
                            Done
                        </button>
                    </div>
                </div>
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
                <div className="bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-[#DDE3EA] dark:border-slate-800 shadow-md p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5]">
                                <QrCode size={22} />
                            </div>
                            <div>
                                <h2 className="text-base font-black text-slate-900 dark:text-white">
                                    Today&apos;s Status ({history?.todayIST || getTodayLocal()})
                                </h2>
                                <p className="text-xs font-bold text-slate-400">
                                    {todayRec
                                        ? `Marked ${todayRec.status}${todayRec.checkInTime ? ` • In: ${new Date(todayRec.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}${todayRec.checkOutTime ? ` • Out: ${new Date(todayRec.checkOutTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                                        : 'Not checked in yet. Scan campus QR at reception/staffroom.'}
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            <button
                                onClick={cameraActive ? stopCamera : startCameraScanner}
                                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-2"
                            >
                                <Camera size={16} /> {cameraActive ? 'Close Camera' : 'Scan Office QR'}
                            </button>
                            <button
                                type="button"
                                onClick={() => photoInputRef.current?.click()}
                                className="px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black uppercase flex items-center gap-1.5"
                                title="Take a quick camera photo of the QR"
                            >
                                <ImageIcon size={15} /> Snap QR
                            </button>
                        </div>
                    </div>

                    {cameraActive && (
                        <div className="relative rounded-3xl overflow-hidden bg-slate-950 max-w-sm mx-auto border-2 border-[#42A5F5]">
                            <video ref={videoRef} playsInline muted autoPlay className="w-full h-72 object-cover" />
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <div className="w-48 h-48 rounded-3xl border-4 border-[#42A5F5]/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                            </div>
                        </div>
                    )}

                    {/* Token Paste Fallback */}
                    <div className="flex gap-2">
                        <input
                            type="text"
                            placeholder="Or paste live QR Token (EDUFLOW_STAFF_QR|...)"
                            value={qrInput}
                            onChange={(e) => setQrInput(e.target.value)}
                            className="flex-1 px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                        />
                        <button
                            disabled={scanning || !qrInput.trim()}
                            onClick={() => submitQrPayload(qrInput)}
                            className="px-5 py-2.5 rounded-2xl bg-slate-900 dark:bg-[#42A5F5] text-white text-xs font-black uppercase disabled:opacity-40"
                        >
                            {scanning ? 'Verifying...' : 'Check In / Out'}
                        </button>
                    </div>
                </div>

                {/* 2. TODAY'S ARRANGEMENT DUTIES */}
                {myDuties.length > 0 && (
                    <div className="bg-indigo-50/80 dark:bg-indigo-500/10 rounded-[2rem] border border-indigo-200 dark:border-indigo-500/25 p-5 space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-widest text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
                            <Shuffle size={15} /> Today&apos;s Substitution / Arrangement Duties ({myDuties.length})
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {myDuties.map((d) => (
                                <div key={d._id} className="bg-white dark:bg-[#131C31] p-4 rounded-2xl border border-indigo-100 dark:border-slate-800 flex items-center justify-between">
                                    <div>
                                        <p className="text-sm font-black text-slate-800 dark:text-white">Class {d.grade} • {d.subject}</p>
                                        <p className="text-xs font-bold text-slate-400">Covering for {d.absentTeacherName}{d.room ? ` • Room ${d.room}` : ''}</p>
                                    </div>
                                    <span className="px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-black">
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
                        { label: 'Present', val: sum.present || 0, cls: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/25' },
                        { label: 'Late', val: sum.late || 0, cls: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/25' },
                        { label: 'Half-Day', val: sum.halfDay || 0, cls: 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-500/25' },
                        { label: 'Absent', val: sum.absent || 0, cls: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/25' },
                        { label: 'Leaves', val: (sum.paidLeave || 0) + (sum.unpaidLeave || 0), cls: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/25' }
                    ].map((tile) => (
                        <div key={tile.label} className={`p-4 rounded-2xl border ${tile.cls}`}>
                            <p className="text-[10px] font-black uppercase">{tile.label}</p>
                            <p className="text-2xl font-black mt-0.5">{tile.val}</p>
                        </div>
                    ))}
                </div>

                {/* 4. TWO COLUMNS: DAILY LOG + MY LEAVE REQUESTS */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7 bg-white dark:bg-[#131C31] rounded-[2rem] border border-[#DDE3EA] dark:border-slate-800 p-5 space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                            <Calendar size={14} /> Attendance Log ({month})
                        </h3>
                        {loading ? (
                            <p className="py-10 text-center text-xs font-bold text-slate-400"><RefreshCw size={18} className="animate-spin mx-auto" /></p>
                        ) : records.length === 0 ? (
                            <p className="py-10 text-center text-xs font-bold text-slate-400">No attendance entries recorded for {month}.</p>
                        ) : (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                {records.map((r) => (
                                    <div key={r._id} className="py-3 flex items-center justify-between gap-2">
                                        <div>
                                            <p className="text-sm font-black text-slate-800 dark:text-white">{r.date}</p>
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

                    <div className="lg:col-span-5 bg-white dark:bg-[#131C31] rounded-[2rem] border border-[#DDE3EA] dark:border-slate-800 p-5 space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                            <FileText size={14} /> My Leave Requests ({myLeaves.length})
                        </h3>
                        {myLeaves.length === 0 ? (
                            <p className="py-10 text-center text-xs font-bold text-slate-400">No leave requests submitted.</p>
                        ) : (
                            <div className="space-y-2.5">
                                {myLeaves.map((lv) => (
                                    <div key={lv._id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 space-y-1">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-black text-[#1E6FD9] dark:text-[#42A5F5]">{lv.leaveType} ({lv.totalDays}d)</span>
                                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                lv.status === 'Approved' ? 'bg-emerald-100 text-emerald-700' : lv.status === 'Rejected' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                                            }`}>
                                                {lv.status}
                                            </span>
                                        </div>
                                        <p className="text-[11px] font-bold text-slate-500">{lv.fromDate}{lv.toDate !== lv.fromDate ? ` → ${lv.toDate}` : ''}</p>
                                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{lv.reason}</p>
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
                    <form onSubmit={handleApplyLeave} className="relative z-10 w-full max-w-md bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-black text-slate-800 dark:text-white">Apply for Staff Leave</h3>
                            <button type="button" onClick={() => setShowLeaveModal(false)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                        </div>
                        <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[11px] font-bold text-[#1E6FD9] dark:text-[#42A5F5]">
                            Your leave request will go to School Admin / Principal for approval first.
                        </div>
                        <select
                            value={leaveForm.leaveType}
                            onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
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
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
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
                                    className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold"
                                />
                            </div>
                        </div>
                        <textarea
                            required
                            rows={3}
                            placeholder="Reason for leave *"
                            value={leaveForm.reason}
                            onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                            className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold resize-none"
                        />
                        <button
                            type="submit"
                            disabled={submittingLeave}
                            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2"
                        >
                            <Send size={14} /> {submittingLeave ? 'Submitting...' : 'Submit Leave for Approval'}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
};

export default MyStaffAttendance;