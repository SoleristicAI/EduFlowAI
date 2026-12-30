import React, { useState, useEffect, useRef } from 'react';
import {
    Bus, Navigation, Sun, Moon, Square, CheckCircle2, XCircle,
    MapPin, RadioReceiver, Cpu, Smartphone, QrCode, Wallet, Save,
    Users, RefreshCw, Phone
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import socketService from '../../services/socketService';
import Loader from '../../components/Loader';
import Toast from '../../components/Toast';

const DriverHome = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);

    const [vehicle, setVehicle] = useState(null);
    const [route, setRoute] = useState(null);
    const [activeTrip, setActiveTrip] = useState(null);

    // GPS Broadcasting state
    const [gpsStatus, setGpsStatus] = useState('IDLE'); // IDLE | BROADCASTING | HARDWARE | ERROR
    const [lastCoords, setLastCoords] = useState(null);
    const watchIdRef = useRef(null);
    const lastRestPingRef = useRef(0);

    const wakeLockRef = useRef(null);
    const heartbeatTimerRef = useRef(null);
    const latestCoordsRef = useRef(null);

    const requestWakeLock = async () => {
        try {
            if ('wakeLock' in navigator && !wakeLockRef.current) {
                wakeLockRef.current = await navigator.wakeLock.request('screen');
                wakeLockRef.current.addEventListener('release', () => {
                    wakeLockRef.current = null;
                });
            }
        } catch {}
    };

    const releaseWakeLock = async () => {
        try {
            if (wakeLockRef.current) {
                await wakeLockRef.current.release();
                wakeLockRef.current = null;
            }
        } catch {}
    };

    // Boarding Attendance Panel
    const [showAttendance, setShowAttendance] = useState(false);
    const [loadingAtt, setLoadingAtt] = useState(false);
    const [stopGroups, setStopGroups] = useState([]);
    const [selectedStopIdx, setSelectedStopIdx] = useState(0);
    const [stopStatuses, setStopStatuses] = useState({}); // stopName -> { userId: 'Present'|'Absent' }
    const [savingStop, setSavingStop] = useState(false);

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3400);
    };

    const stopBrowserGps = () => {
        if (watchIdRef.current !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
        }
        if (heartbeatTimerRef.current) {
            clearInterval(heartbeatTimerRef.current);
            heartbeatTimerRef.current = null;
        }
        latestCoordsRef.current = null;
        releaseWakeLock();
        setGpsStatus('IDLE');
    };

    const startBrowserGps = (vehObj) => {
        if (!vehObj?._id) return;
        if (vehObj.trackingMode === 'HARDWARE_GPS') {
            setGpsStatus('HARDWARE');
            return;
        }
        if (!navigator.geolocation) {
            setGpsStatus('ERROR');
            return showToast('GPS not supported on this browser.', 'error');
        }

        socketService.connect();
        socketService.joinBusRoom(vehObj._id);
        setGpsStatus('BROADCASTING');

        requestWakeLock();
        if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = setInterval(() => {
         const c = latestCoordsRef.current;
         if (!c || !vehObj?._id) return;
         if (Date.now() - lastRestPingRef.current < 10000) return;
         lastRestPingRef.current = Date.now();
         api.post('/transport/trips/location', {
             vehicleId: vehObj._id,
             latitude: c.lat,
             longitude: c.lng,
             speed: c.speed,
             heading: c.heading
         }).catch(() => {});
     }, 12000);

        watchIdRef.current = navigator.geolocation.watchPosition(
            (pos) => {
                const { latitude, longitude, speed, heading } = pos.coords;
                const safeSpeed = speed && speed > 0 ? speed : 0;
                latestCoordsRef.current = { lat: latitude, lng: longitude, speed: safeSpeed, heading: heading || 0 };
                setLastCoords({
                    lat: latitude,
                    lng: longitude,
                    speedKmh: Number((safeSpeed * 3.6).toFixed(1)),
                    at: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                });

                socketService.sendLocation({
                    vehicleId: vehObj._id,
                    latitude,
                    longitude,
                    speed: safeSpeed,
                    heading: heading || 0,
                    speedUnit: 'mps'
                });

                // Periodic REST backup every 12s for flaky mobile networks
                const now = Date.now();
                if (now - lastRestPingRef.current > 12000) {
                    lastRestPingRef.current = now;
                    api.post('/transport/trips/location', {
                        vehicleId: vehObj._id,
                        latitude,
                        longitude,
                        speed: safeSpeed,
                        heading: heading || 0
                    }).catch(() => {});
                }
            },
            () => {
                setGpsStatus('ERROR');
                showToast('Allow Location Permission (GPS) in browser settings to broadcast!', 'error');
            },
            { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
        );
    };

    const fetchAssignment = async () => {
        setLoading(true);
        try {
            const { data } = await api.get('/transport/driver/my-assignment');
            setVehicle(data.vehicle || null);
            setRoute(data.route || null);
            setActiveTrip(data.activeTrip || null);
            if (data.activeTrip && data.vehicle) {
                startBrowserGps(data.vehicle);
            }
        } catch {
            setVehicle(null);
            setRoute(null);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAssignment();
        return () => stopBrowserGps();
    }, []);

    useEffect(() => {
        const onVis = () => {
            if (
                document.visibilityState === 'visible' &&
                activeTrip &&
                vehicle &&
                vehicle.trackingMode !== 'HARDWARE_GPS'
            ) {
                requestWakeLock();
                socketService.connect();
                socketService.joinBusRoom(vehicle._id);
                if (watchIdRef.current === null) {
                    startBrowserGps(vehicle);
                }
            }
        };
        document.addEventListener('visibilitychange', onVis);
        return () => document.removeEventListener('visibilitychange', onVis);
    }, [activeTrip, vehicle]);

    const handleStartTrip = async (tripType) => {
        if (!vehicle || !route) return showToast('Bus & Route assignment required!', 'error');
        setBusy(true);
        try {
            const { data } = await api.post('/transport/trips/start', {
                vehicleId: vehicle._id,
                routeId: route._id,
                tripType
            });
            setActiveTrip(data.trip);
            startBrowserGps(vehicle);
            showToast(`${tripType} Trip Started! Students & Staff notified.`);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to start trip', 'error');
        } finally {
            setBusy(false);
        }
    };

    const handleEndTrip = async () => {
        if (!activeTrip?._id) return;
        if (!window.confirm('End current trip and stop live tracking?')) return;
        setBusy(true);
        try {
            await api.put(`/transport/trips/end/${activeTrip._id}`);
            stopBrowserGps();
            setActiveTrip(null);
            setShowAttendance(false);
            showToast('Trip ended safely!');
        } catch {
            showToast('Failed to end trip', 'error');
        } finally {
            setBusy(false);
        }
    };

    const openBoardingAttendance = async () => {
        if (!route || !activeTrip) return;
        setShowAttendance(true);
        setLoadingAtt(true);
        try {
            const { data } = await api.get(`/transport/driver/attendance-list/${route._id}?tripType=${activeTrip.tripType}`);
            const groups = Array.isArray(data?.groupedData) ? data.groupedData : [];
            setStopGroups(groups);
            setSelectedStopIdx(0);

            const initialMap = {};
            groups.forEach((g) => {
                const map = {};
                (g.students || []).forEach((s) => {
                    const saved = (g.savedRecords || []).find((r) => String(r.studentId) === String(s._id));
                    map[s._id] = saved ? saved.status : 'Present';
                });
                initialMap[g.stopName] = map;
            });
            setStopStatuses(initialMap);
        } catch {
            showToast('Failed to load boarding list', 'error');
        } finally {
            setLoadingAtt(false);
        }
    };

    const handleSaveStopAttendance = async (group) => {
        const statusMap = stopStatuses[group.stopName] || {};
        const records = (group.students || []).map((s) => ({
            studentId: s._id,
            status: statusMap[s._id] || 'Present'
        }));
        if (records.length === 0) return showToast('No riders assigned to this stop.', 'error');

        setSavingStop(true);
        try {
            const { data } = await api.post('/transport/driver/save-attendance', {
                tripId: activeTrip._id,
                routeId: route._id,
                tripType: activeTrip.tripType,
                stopName: group.stopName,
                records
            });
            showToast(data.message || `Saved & alerts sent for ${group.stopName}!`);
            setStopGroups((prev) =>
                prev.map((g) => (g.stopName === group.stopName ? { ...g, isSavedToday: true } : g))
            );
        } catch {
            showToast('Failed to save stop attendance', 'error');
        } finally {
            setSavingStop(false);
        }
    };

    if (loading) return <Loader />;

    const currentStopGroup = stopGroups[selectedStopIdx] || null;
    const isHardwareMode = vehicle?.trackingMode === 'HARDWARE_GPS';

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-24 font-sans text-slate-800 dark:text-slate-100">
            {toast.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast({ show: false, message: '', type: 'success' })} />}

            <div className="max-w-3xl mx-auto px-4 pt-5 space-y-5">
                {/* 1. LIVE ASSIGNMENT CARD */}
                <div className={`rounded-[2.2rem] p-6 text-white shadow-xl ${
                    activeTrip
                        ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                        : vehicle
                            ? 'bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9]'
                            : 'bg-gradient-to-br from-rose-500 to-rose-600'
                }`}>
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-white/80">
                                {vehicle ? "Today's Fleet Assignment" : 'No Bus Assigned'}
                            </p>
                            <h1 className="text-2xl sm:text-3xl font-black uppercase mt-1 flex items-center gap-2">
                                <Bus size={26} /> {vehicle?.vehicleNumber || 'UNASSIGNED'}
                            </h1>
                            <p className="text-xs font-bold text-white/90 mt-1 flex items-center gap-1.5">
                                <Navigation size={13} /> Route: {route?.routeName || 'Pending'} ({route?.stops?.length || 0} Stops)
                            </p>
                        </div>

                        {activeTrip && (
                            <span className="px-3.5 py-1.5 rounded-full bg-white text-emerald-600 text-xs font-black uppercase inline-flex items-center gap-1.5 shadow">
                                <RadioReceiver size={14} className="animate-pulse" /> {activeTrip.tripType} LIVE
                            </span>
                        )}
                    </div>

                    <div className="mt-4 pt-4 border-t border-white/20 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15">
                            {isHardwareMode ? <Cpu size={13} /> : <Smartphone size={13} />}
                            {isHardwareMode ? 'Bus Hardware GPS Active (Phone GPS Off)' : 'Driver Phone GPS Mode'}
                        </span>
                        {lastCoords && !isHardwareMode && activeTrip && (
                            <span className="text-[11px] text-white/90">
                                {lastCoords.speedKmh} km/h • Synced {lastCoords.at}
                            </span>
                        )}
                    </div>
                </div>

                {/* QUICK SELF-SERVICE BAR */}
                <div className="grid grid-cols-2 gap-3">
                    <button
                        onClick={() => navigate('/staff/my-attendance')}
                        className="p-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2 text-xs font-black uppercase text-[#1E6FD9] dark:text-[#42A5F5]"
                    >
                        <QrCode size={16} /> My QR Attendance
                    </button>
                    <button
                        onClick={() => navigate('/staff/my-payslips')}
                        className="p-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2 text-xs font-black uppercase text-indigo-600 dark:text-indigo-400"
                    >
                        <Wallet size={16} /> My Payslips
                    </button>
                </div>

                {/* 2. TRIP CONTROLS */}
                {!vehicle || !route ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-10 text-center border border-slate-200 dark:border-slate-800">
                        <p className="text-sm font-black uppercase">Contact Transport Manager</p>
                        <p className="text-xs font-semibold text-slate-400 mt-1">
                            You need both a Bus and a Route assigned before starting a trip.
                        </p>
                    </div>
                ) : !activeTrip ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <button
                            disabled={busy}
                            onClick={() => handleStartTrip('MORNING')}
                            className="p-6 rounded-[2rem] bg-white dark:bg-[#131C31] border-2 border-amber-300/70 hover:border-amber-500 shadow-sm text-left flex items-center gap-4 active:scale-95 transition-all"
                        >
                            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-500"><Sun size={28} /></div>
                            <div>
                                <p className="text-base font-black uppercase text-amber-600">Morning Pickups</p>
                                <p className="text-xs font-semibold text-slate-400">Start Home → School Trip</p>
                            </div>
                        </button>

                        <button
                            disabled={busy}
                            onClick={() => handleStartTrip('EVENING')}
                            className="p-6 rounded-[2rem] bg-white dark:bg-[#131C31] border-2 border-indigo-300/70 hover:border-indigo-500 shadow-sm text-left flex items-center gap-4 active:scale-95 transition-all"
                        >
                            <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500"><Moon size={28} /></div>
                            <div>
                                <p className="text-base font-black uppercase text-indigo-600">Evening Drops</p>
                                <p className="text-xs font-semibold text-slate-400">Start School → Home Trip</p>
                            </div>
                        </button>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                                onClick={openBoardingAttendance}
                                className="py-4 px-5 rounded-2xl bg-[#42A5F5] hover:bg-blue-600 text-white text-xs font-black uppercase tracking-wider shadow-lg flex items-center justify-center gap-2"
                            >
                                <Users size={18} /> Mark Stop Attendance ({activeTrip.tripType})
                            </button>
                            <button
                                disabled={busy}
                                onClick={handleEndTrip}
                                className="py-4 px-5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 border-2 border-rose-300 hover:bg-rose-500 hover:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2"
                            >
                                <Square size={16} /> End Trip
                            </button>
                        </div>

                        {/* BUILT-IN STOP-BY-STOP BOARDING ATTENDANCE */}
                        {showAttendance && (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
                                <div className="flex items-center justify-between">
                                    <h2 className="text-sm font-black uppercase">
                                        {activeTrip.tripType === 'MORNING' ? 'Pickup Boarding Sheet' : 'Drop Confirmation Sheet'}
                                    </h2>
                                    <button onClick={openBoardingAttendance} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800">
                                        <RefreshCw size={14} className={loadingAtt ? 'animate-spin' : ''} />
                                    </button>
                                </div>

                                {loadingAtt ? (
                                    <p className="py-10 text-center text-xs font-bold text-slate-400">Loading stops...</p>
                                ) : stopGroups.length === 0 ? (
                                    <p className="py-10 text-center text-xs font-bold text-slate-400">No stops found on this route.</p>
                                ) : (
                                    <>
                                        {/* Stop Tabs */}
                                        <div className="flex gap-2 overflow-x-auto pb-1">
                                            {stopGroups.map((g, idx) => (
                                                <button
                                                    key={g.stopName}
                                                    onClick={() => setSelectedStopIdx(idx)}
                                                    className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase shrink-0 flex items-center gap-1.5 ${
                                                        selectedStopIdx === idx
                                                            ? 'bg-[#42A5F5] text-white'
                                                            : g.isSavedToday
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700'
                                                                : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500'
                                                    }`}
                                                >
                                                    <MapPin size={12} /> {g.stopName} ({g.students?.length || 0}) {g.isSavedToday ? '✓' : ''}
                                                </button>
                                            ))}
                                        </div>

                                        {currentStopGroup && (
                                            <div className="space-y-3">
                                                {(currentStopGroup.students || []).length === 0 ? (
                                                    <p className="py-8 text-center text-xs font-bold text-slate-400">
                                                        No students or staff assigned to {currentStopGroup.stopName}.
                                                    </p>
                                                ) : (
                                                    <>
                                                        <div className="space-y-2">
                                                            {currentStopGroup.students.map((st) => {
                                                                const status = stopStatuses[currentStopGroup.stopName]?.[st._id] || 'Present';
                                                                return (
                                                                    <div key={st._id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                                                        <div className="min-w-0">
                                                                            <p className="text-sm font-black capitalize truncate">{st.name}</p>
                                                                            <p className="text-[11px] font-bold text-slate-400">
                                                                                {st.role === 'student' ? `Class ${st.grade}` : st.role.toUpperCase()}
                                                                                {st.phone ? ` • ${st.phone}` : ''}
                                                                            </p>
                                                                        </div>
                                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                                            {st.phone && (
                                                                                <a href={`tel:${st.phone}`} className="p-2 rounded-xl bg-blue-50 text-[#42A5F5]">
                                                                                    <Phone size={14} />
                                                                                </a>
                                                                            )}
                                                                            <button
                                                                                onClick={() => setStopStatuses((prev) => ({
                                                                                    ...prev,
                                                                                    [currentStopGroup.stopName]: {
                                                                                        ...(prev[currentStopGroup.stopName] || {}),
                                                                                        [st._id]: 'Present'
                                                                                    }
                                                                                }))}
                                                                                className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase ${
                                                                                    status === 'Present' ? 'bg-emerald-500 text-white' : 'bg-white dark:bg-slate-800 text-slate-400'
                                                                                }`}
                                                                            >
                                                                                {activeTrip.tripType === 'MORNING' ? 'Picked' : 'Dropped'}
                                                                            </button>
                                                                            <button
                                                                                onClick={() => setStopStatuses((prev) => ({
                                                                                    ...prev,
                                                                                    [currentStopGroup.stopName]: {
                                                                                        ...(prev[currentStopGroup.stopName] || {}),
                                                                                        [st._id]: 'Absent'
                                                                                    }
                                                                                }))}
                                                                                className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase ${
                                                                                    status === 'Absent' ? 'bg-rose-500 text-white' : 'bg-white dark:bg-slate-800 text-slate-400'
                                                                                }`}
                                                                            >
                                                                                Absent
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>

                                                        <button
                                                            disabled={savingStop}
                                                            onClick={() => handleSaveStopAttendance(currentStopGroup)}
                                                            className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 shadow-md"
                                                        >
                                                            <Save size={15} />
                                                            {savingStop
                                                                ? 'Saving & Sending Alerts...'
                                                                : `Save ${currentStopGroup.stopName} & Send In-App Alerts`}
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default DriverHome;