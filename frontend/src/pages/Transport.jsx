import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, CalendarDays, Bus, MapPin, User, Phone, CheckCircle2,
    XCircle, ChevronLeft, ChevronRight, Navigation, Maximize2, X, Bell,
    Clock, Gauge, Wallet, RadioReceiver
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import API from '../api';
import socketService from '../services/socketService';
import Loader from '../components/Loader';
import Toast from '../components/Toast';

const getDistanceMeters = (lat1, lon1, lat2, lon2) => {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const busIcon = new L.DivIcon({
    html: `<div style="background:#10B981;width:40px;height:40px;border-radius:50%;border:3px solid #fff;box-shadow:0 6px 14px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
        <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19 6 17.8 6H6c-1.2 0-2.3.8-2.6 1.8L2 12.8c-.1.4-.2.8-.2 1.2 0 .4.1.8.2 1.2.3 1.1.8 2.8.8 2.8h3"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>
    </div>`,
    className: 'bus-smooth-glide',
    iconSize: [40, 40],
    iconAnchor: [20, 20]
});

const makeStopPin = (idx, isMyStop) =>
    new L.DivIcon({
        html: `<div style="width:${isMyStop ? 30 : 22}px;height:${isMyStop ? 30 : 22}px;border-radius:50%;background:${isMyStop ? '#F59E0B' : '#1E6FD9'};color:#fff;font-size:10px;font-weight:900;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">${isMyStop ? '★' : idx + 1}</div>`,
        className: '',
        iconSize: [isMyStop ? 30 : 22, isMyStop ? 30 : 22],
        iconAnchor: [isMyStop ? 15 : 11, isMyStop ? 15 : 11]
    });

const RecenterBus = ({ lat, lng }) => {
    const map = useMap();
    useEffect(() => {
        if (lat && lng) map.setView([lat, lng], 16, { animate: true });
    }, [lat, lng, map]);
    return null;
};

const Transport = () => {
    const navigate = useNavigate();
    const currentUser = useMemo(() => {
        try {
            return JSON.parse(localStorage.getItem('user') || '{}');
        } catch {
            return {};
        }
    }, []);

    const [activeTab, setActiveTab] = useState('LIVE'); // 'LIVE' | 'ATTENDANCE'
    const [loading, setLoading] = useState(true);
    const [mapLayer, setMapLayer] = useState('hybrid');
    const [isFullscreen, setIsFullscreen] = useState(false);

    const [busData, setBusData] = useState(null);
    const [liveLocation, setLiveLocation] = useState(null);
    const [alerts, setAlerts] = useState([]);
    const [attendanceData, setAttendanceData] = useState(null);
    const [currentMonth, setCurrentMonth] = useState(new Date().toISOString().slice(0, 7));

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 4500);
    };

    const fetchMyBus = async () => {
        try {
            const { data } = await API.get('/transport/my-bus');
            setBusData(data);
            setAlerts(Array.isArray(data?.todayAlerts) ? data.todayAlerts : []);
            const initialLoc = data?.activeTrip?.lastLocation?.lat
                ? data.activeTrip.lastLocation
                : data?.vehicle?.lastLocation?.lat
                    ? data.vehicle.lastLocation
                    : null;
            if (initialLoc?.lat && initialLoc?.lng) {
                setLiveLocation({
                    lat: initialLoc.lat,
                    lng: initialLoc.lng,
                    speedKmh: initialLoc.speed || 0,
                    updatedAt: initialLoc.updatedAt
                });
            }
            API.put('/transport/my-alerts/read').catch(() => {});
        } catch {
            setBusData(null);
        } finally {
            setLoading(false);
        }
    };

    const fetchMyAttendance = async (month = currentMonth) => {
        try {
            const { data } = await API.get(`/transport/my-attendance?month=${month}`);
            setAttendanceData(data);
        } catch {
            setAttendanceData({ presentDays: 0, absentDays: 0, history: [] });
        }
    };

    useEffect(() => {
        fetchMyBus();
    }, []);

    useEffect(() => {
        if (activeTab === 'ATTENDANCE') fetchMyAttendance(currentMonth);
    }, [activeTab, currentMonth]);

    useEffect(() => {
        if (!busData?.vehicle?._id) return;
        socketService.connect();
        socketService.joinBusRoom(busData.vehicle._id);
        if (currentUser?._id) socketService.joinUserRoom(currentUser._id);

        socketService.onReceiveLocation((data) => {
            setLiveLocation({
                lat: data.latitude,
                lng: data.longitude,
                speedKmh: data.speedKmh ?? Number(((data.speed || 0) * 3.6).toFixed(1)),
                updatedAt: data.timestamp || new Date().toISOString()
            });
        });

        socketService.onTransportAlert((alert) => {
            setAlerts((prev) => [alert, ...prev.filter((a) => a._id !== alert._id)]);
            showToast(`${alert.title}: ${alert.message}`, 'success');
        });

        return () => {
            socketService.offReceiveLocation();
            socketService.offTransportAlert();
        };
    }, [busData?.vehicle?._id, currentUser?._id]);

    const myStopName = busData?.stop?.stopName || '';
    const pinnedStops = useMemo(
        () => (busData?.stops || []).filter((s) => typeof s.location?.lat === 'number' && typeof s.location?.lng === 'number'),
        [busData?.stops]
    );
    const polylinePts = useMemo(
        () => pinnedStops.map((s) => [s.location.lat, s.location.lng]),
        [pinnedStops]
    );

    const myStopObj = useMemo(
        () => (busData?.stops || []).find((s) => s.stopName === myStopName) || null,
        [busData?.stops, myStopName]
    );

    // Live ETA calculation to user's own stop
    const myStopEta = useMemo(() => {
        if (!liveLocation?.lat || !myStopObj?.location?.lat) return null;
        const dist = getDistanceMeters(
            liveLocation.lat,
            liveLocation.lng,
            myStopObj.location.lat,
            myStopObj.location.lng
        );
        const effSpeed = liveLocation.speedKmh > 8 ? liveLocation.speedKmh : 22;
        const mins = Math.max(1, Math.round((dist / 1000 / effSpeed) * 60));
        return { distKm: (dist / 1000).toFixed(1), mins };
    }, [liveLocation, myStopObj]);

    const changeMonth = (delta) => {
        const dt = new Date(`${currentMonth}-01T00:00:00`);
        dt.setMonth(dt.getMonth() + delta);
        setCurrentMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
    };

    const getDayStatus = (day) => {
        if (!attendanceData?.history) return null;
        const [y, m] = currentMonth.split('-');
        const dateStr = `${y}-${m}-${String(day).padStart(2, '0')}`;
        const logs = attendanceData.history.filter((l) => l.date === dateStr);
        if (logs.length === 0) return null;
        return logs.find((l) => l.tripType === 'MORNING')?.status || logs[0].status;
    };

    const mapCenter = liveLocation
        ? [liveLocation.lat, liveLocation.lng]
        : myStopObj?.location?.lat
            ? [myStopObj.location.lat, myStopObj.location.lng]
            : polylinePts.length > 0
                ? polylinePts[0]
                : [28.9931, 77.0151];

    if (loading) return <Loader />;

    const renderMap = (interactive = true) => (
        <MapContainer
            center={mapCenter}
            zoom={15}
            maxZoom={22}
            scrollWheelZoom={interactive}
            style={{ height: '100%', width: '100%' }}
        >
            <TileLayer
                url={
                    mapLayer === 'hybrid'
                        ? 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'
                        : 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}'
                }
                attribution="&copy; Google Maps"
                maxZoom={22}
                maxNativeZoom={20}
            />
            {polylinePts.length >= 2 && (
                <Polyline positions={polylinePts} pathOptions={{ color: '#42A5F5', weight: 5, opacity: 0.85, dashArray: '10, 6' }} />
            )}
            {pinnedStops.map((st, idx) => (
                <Marker key={idx} position={[st.location.lat, st.location.lng]} icon={makeStopPin(idx, st.stopName === myStopName)}>
                    <Popup>
                        <div className="font-sans text-xs font-bold text-slate-800">
                            <p className="font-black uppercase">{st.stopName}{st.stopName === myStopName ? ' (YOUR STOP)' : ''}</p>
                            <p className="text-slate-500">Pick: {st.pickupTime || '--'} • Drop: {st.dropTime || '--'}</p>
                        </div>
                    </Popup>
                </Marker>
            ))}
            {liveLocation && (
                <>
                    <Marker position={[liveLocation.lat, liveLocation.lng]} icon={busIcon}>
                        <Popup>
                            <div className="font-sans text-xs font-bold text-slate-800">
                                <p className="font-black uppercase">{busData?.vehicle?.vehicleNumber}</p>
                                <p className="text-emerald-600">{liveLocation.speedKmh || 0} km/h</p>
                            </div>
                        </Popup>
                    </Marker>
                    <RecenterBus lat={liveLocation.lat} lng={liveLocation.lng} />
                </>
            )}
        </MapContainer>
    );

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-24 font-sans text-slate-800 dark:text-slate-100">
            <style>{`.bus-smooth-glide { transition: transform 4.5s linear !important; }`}</style>
            {toast.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast({ show: false, message: '', type: 'success' })} />}

            {/* HEADER */}
            <div className="bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9] dark:from-[#1E3A8A] dark:to-[#3B82F6] text-white px-5 md:px-10 pt-8 pb-20 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button onClick={() => navigate(-1)} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white">
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">My School Transport</h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                Live Bus Location • Stop ETA • Picked-Up &amp; Dropped Alerts
                            </p>
                        </div>
                    </div>

                    {busData && (
                        <div className="flex gap-2 bg-white/15 p-1 rounded-2xl border border-white/25 self-start sm:self-auto">
                            <button
                                onClick={() => setActiveTab('LIVE')}
                                className={`px-4 py-2 rounded-xl text-xs font-black uppercase flex items-center gap-1.5 ${activeTab === 'LIVE' ? 'bg-white text-[#1E6FD9]' : 'text-white'}`}
                            >
                                <Bus size={14} /> Live Bus
                            </button>
                            <button
                                onClick={() => setActiveTab('ATTENDANCE')}
                                className={`px-4 py-2 rounded-xl text-xs font-black uppercase flex items-center gap-1.5 ${activeTab === 'ATTENDANCE' ? 'bg-white text-[#1E6FD9]' : 'text-white'}`}
                            >
                                <CalendarDays size={14} /> Boarding Log
                            </button>
                        </div>
                    )}
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-12 relative z-20 space-y-5">
                {!busData ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2.5rem] p-14 text-center border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
                        <Bus size={46} className="mx-auto text-slate-300" />
                        <h2 className="text-xl font-black">No Bus Assigned</h2>
                        <p className="text-xs font-bold text-slate-400">
                            Contact your School Transport Office to get a route &amp; stop assigned.
                        </p>
                    </div>
                ) : activeTab === 'LIVE' ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                        {/* LEFT 7 COLS: LIVE MAP + ETA STRIP */}
                        <div className="lg:col-span-7 space-y-4">
                            <div className="bg-white dark:bg-[#131C31] rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
                                <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5">
                                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                                            busData.activeTrip
                                                ? 'bg-emerald-100 text-emerald-700'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                        }`}>
                                            <RadioReceiver size={12} className={busData.activeTrip ? 'animate-pulse' : ''} />
                                            {busData.activeTrip ? `${busData.activeTrip.tripType} Trip Live` : 'Trip Offline'}
                                        </span>
                                        {myStopEta && busData.activeTrip && (
                                            <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                                                ~{myStopEta.mins} min ({myStopEta.distKm} km) to {myStopName}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <button onClick={() => setMapLayer(mapLayer === 'hybrid' ? 'street' : 'hybrid')} className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[10px] font-black uppercase">
                                            {mapLayer === 'hybrid' ? 'Street' : 'Satellite'}
                                        </button>
                                        <button onClick={() => setIsFullscreen(true)} className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]" title="Full Screen Map">
                                            <Maximize2 size={15} />
                                        </button>
                                    </div>
                                </div>

                                <div className="h-[380px] sm:h-[440px] relative bg-slate-100 dark:bg-slate-900">
                                    {renderMap(true)}
                                    {liveLocation && (
                                        <div className="absolute bottom-4 left-4 z-[400] bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-md px-4 py-2 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 flex items-center gap-2">
                                            <Gauge size={16} className="text-emerald-500" />
                                            <span className="text-xs font-black">{liveLocation.speedKmh || 0} km/h</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* TODAY'S LIVE ALERTS FEED */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3">
                                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                                    <Bell size={14} className="text-amber-500" /> Today&apos;s Live Transport Alerts ({alerts.length})
                                </h3>
                                {alerts.length === 0 ? (
                                    <p className="py-6 text-center text-xs font-bold text-slate-400">
                                        Alerts for Bus Start, ~5 Min Approaching, Picked Up &amp; Dropped Safely will appear here automatically.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {alerts.map((al) => (
                                            <div key={al._id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
                                                <div>
                                                    <p className="text-xs font-black text-[#1E6FD9] dark:text-[#42A5F5]">{al.title}</p>
                                                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">{al.message}</p>
                                                </div>
                                                <span className="text-[10px] font-bold text-slate-400 shrink-0">
                                                    {al.createdAt ? new Date(al.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ''}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* RIGHT 5 COLS: BUS INFO + STAFF FEE PILL + ROUTE STOPS */}
                        <div className="lg:col-span-5 space-y-4">
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-3">
                                        <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]"><Bus size={24} /></div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase text-slate-400">Assigned Bus</p>
                                            <h2 className="text-xl font-black uppercase">{busData.vehicle?.vehicleNumber || 'Pending'}</h2>
                                        </div>
                                    </div>
                                    <span className="px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-black uppercase">
                                        {busData.route}
                                    </span>
                                </div>

                                <div className="space-y-2.5">
                                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3">
                                            <User size={18} className="text-teal-500" />
                                            <div>
                                                <p className="text-[10px] font-black uppercase text-slate-400">Bus Driver</p>
                                                <p className="text-sm font-black capitalize">{busData.driver?.name || 'Not Assigned'}</p>
                                            </div>
                                        </div>
                                        {busData.driver?.phone && (
                                            <a href={`tel:${busData.driver.phone}`} className="px-3.5 py-2 rounded-xl bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5">
                                                <Phone size={13} /> Call
                                            </a>
                                        )}
                                    </div>

                                    <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/25 flex items-center gap-3">
                                        <MapPin size={18} className="text-amber-600 shrink-0" />
                                        <div>
                                            <p className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">Your Boarding Stop</p>
                                            <p className="text-sm font-black uppercase">{myStopName || 'Not Assigned'}</p>
                                            {myStopObj && (
                                                <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                                                    Pickup: {myStopObj.pickupTime || '--'} • Drop: {myStopObj.dropTime || '--'}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {busData.staffFeeSummary && (
                                        <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/25 flex items-center gap-3">
                                            <Wallet size={18} className="text-[#42A5F5] shrink-0" />
                                            <div>
                                                <p className="text-[10px] font-black uppercase text-slate-400">Staff Transport Payroll Policy</p>
                                                <p className="text-xs font-black text-[#1E6FD9] dark:text-[#42A5F5] mt-0.5">
                                                    {busData.staffFeeSummary.label}
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* ROUTE STOPS LIST */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-2.5">
                                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                                    <Navigation size={14} className="text-[#42A5F5]" /> Route Stops ({busData.stops?.length || 0})
                                </h3>
                                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                                    {(busData.stops || []).map((st, idx) => {
                                        const mine = st.stopName === myStopName;
                                        return (
                                            <div key={idx} className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${mine ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300' : 'bg-slate-50 dark:bg-[#0B1120] border-slate-100 dark:border-slate-800'}`}>
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <span className={`w-6 h-6 rounded-lg text-[10px] font-black flex items-center justify-center shrink-0 ${mine ? 'bg-amber-500 text-white' : 'bg-[#42A5F5] text-white'}`}>
                                                        {mine ? '★' : idx + 1}
                                                    </span>
                                                    <p className="text-xs font-black uppercase truncate">{st.stopName}</p>
                                                </div>
                                                <span className="text-[10px] font-bold text-slate-400 shrink-0">
                                                    {st.pickupTime || '--'}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    /* BOARDING ATTENDANCE CALENDAR TAB */
                    <div className="max-w-2xl mx-auto bg-white dark:bg-[#131C31] rounded-[2.2rem] border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-5">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-3">
                                <CheckCircle2 size={24} className="text-emerald-500" />
                                <div>
                                    <p className="text-[10px] font-black uppercase text-emerald-600">Boarded</p>
                                    <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400">{attendanceData?.presentDays || 0}</p>
                                </div>
                            </div>
                            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center gap-3">
                                <XCircle size={24} className="text-rose-500" />
                                <div>
                                    <p className="text-[10px] font-black uppercase text-rose-600">Missed</p>
                                    <p className="text-2xl font-black text-rose-700 dark:text-rose-400">{attendanceData?.absentDays || 0}</p>
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-between">
                            <button onClick={() => changeMonth(-1)} className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"><ChevronLeft size={18} /></button>
                            <span className="text-sm font-black uppercase">
                                {new Date(`${currentMonth}-01T00:00:00`).toLocaleString('en-IN', { month: 'long', year: 'numeric' })}
                            </span>
                            <button onClick={() => changeMonth(1)} className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"><ChevronRight size={18} /></button>
                        </div>

                        <div className="grid grid-cols-7 gap-2 text-center text-[10px] font-black text-slate-400 uppercase">
                            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d}>{d}</span>)}
                        </div>
                        <div className="grid grid-cols-7 gap-2">
                            {(() => {
                                const [year, month] = currentMonth.split('-').map(Number);
                                const firstDay = new Date(year, month - 1, 1);
                                const lastDate = new Date(year, month, 0).getDate();
                                let startDay = firstDay.getDay();
                                startDay = startDay === 0 ? 6 : startDay - 1;
                                const cells = [];
                                for (let i = 0; i < startDay; i++) cells.push(<div key={`e-${i}`} />);
                                for (let d = 1; d <= lastDate; d++) {
                                    const st = getDayStatus(d);
                                    cells.push(
                                        <div key={d} className={`aspect-square rounded-2xl border flex items-center justify-center text-xs font-black ${
                                            st === 'Present'
                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 border-emerald-200'
                                                : st === 'Absent'
                                                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 border-rose-200'
                                                    : 'bg-slate-50 dark:bg-[#0B1120] text-slate-400 border-slate-100 dark:border-slate-800'
                                        }`}>
                                            {d}
                                        </div>
                                    );
                                }
                                return cells;
                            })()}
                        </div>
                    </div>
                )}
            </div>

            {/* FULLSCREEN MAP OVERLAY */}
            {isFullscreen && (
                <div className="fixed inset-0 z-[300] bg-slate-950 flex flex-col">
                    <div className="absolute top-5 left-5 right-5 z-[500] flex items-center justify-between pointer-events-none">
                        <button onClick={() => setIsFullscreen(false)} className="pointer-events-auto p-3 rounded-2xl bg-white text-slate-800 shadow-xl">
                            <X size={20} />
                        </button>
                        <div className="pointer-events-auto px-4 py-2 rounded-full bg-white/95 text-slate-800 text-xs font-black uppercase shadow-xl">
                            {busData?.vehicle?.vehicleNumber} • {liveLocation ? `${liveLocation.speedKmh || 0} km/h` : 'Live Map'}
                        </div>
                        <button onClick={() => setMapLayer(mapLayer === 'hybrid' ? 'street' : 'hybrid')} className="pointer-events-auto px-3.5 py-2.5 rounded-2xl bg-white text-slate-800 text-xs font-black uppercase shadow-xl">
                            {mapLayer === 'hybrid' ? 'Street' : 'Satellite'}
                        </button>
                    </div>
                    <div className="flex-1">{renderMap(true)}</div>
                </div>
            )}
        </div>
    );
};

export default Transport;