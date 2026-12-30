import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
    Bus, Users, Navigation, AlertTriangle, MapPin, RadioReceiver,
    Settings, LocateFixed, CalendarDays, ShieldCheck, RefreshCw,
    Phone, QrCode, Wallet, Layers, Cpu, Smartphone, Gauge, CheckCircle2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import api from '../../api';
import socketService from '../../services/socketService';

const createBusPin = (label, isLive = true) =>
    new L.DivIcon({
        html: `
        <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
            <div style="background:${isLive ? '#10B981' : '#64748B'};color:#fff;padding:3px 8px;border-radius:999px;font-size:10px;font-weight:900;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.3);border:2px solid #fff;margin-bottom:3px;">
                ${label}
            </div>
            <div style="width:34px;height:34px;border-radius:50%;background:${isLive ? '#1E6FD9' : '#475569'};border:3px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,0.35);">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19 6 17.8 6H6c-1.2 0-2.3.8-2.6 1.8L2 12.8c-.1.4-.2.8-.2 1.2 0 .4.1.8.2 1.2.3 1.1.8 2.8.8 2.8h3"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>
            </div>
        </div>`,
        className: 'fleet-bus-pin',
        iconSize: [0, 0],
        iconAnchor: [0, 0]
    });

const FitFleetBounds = ({ points }) => {
    const map = useMap();
    useEffect(() => {
        if (!points || points.length === 0) return;
        if (points.length === 1) {
            map.setView([points[0].lat, points[0].lng], 15, { animate: true });
        } else {
            const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
            map.fitBounds(bounds, { padding: [45, 45], maxZoom: 16 });
        }
    }, [points.length]);
    return null;
};

const TransportDashboard = () => {
    const navigate = useNavigate();
    const currentUser = useMemo(() => {
        try {
            return JSON.parse(localStorage.getItem('user') || '{}');
        } catch {
            return {};
        }
    }, []);

    const [currentTime, setCurrentTime] = useState(new Date());
    const [activeTrips, setActiveTrips] = useState([]);
    const [liveCoordsMap, setLiveCoordsMap] = useState({}); // vehicleId -> { lat, lng, speedKmh, updatedAt }
    const [mapLayer, setMapLayer] = useState('hybrid'); // 'hybrid' | 'street'
    const [stats, setStats] = useState({
        totalDrivers: 0,
        totalVehicles: 0,
        totalRoutes: 0,
        totalStudents: 0,
        totalStaffRiders: 0,
        totalCapacity: 0,
        occupiedSeats: 0,
        activeTripsCount: 0,
        hardwareGpsCount: 0,
        complianceAlerts: []
    });
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date()), 1000);
        fetchDashboardData(false);

        const schoolId = currentUser?.schoolId?._id || currentUser?.schoolId;
        if (schoolId) {
            socketService.connect();
            socketService.joinFleetRoom(schoolId);
            socketService.onFleetLocationUpdate((data) => {
                if (!data?.vehicleId) return;
                setLiveCoordsMap((prev) => ({
                    ...prev,
                    [String(data.vehicleId)]: {
                        lat: data.latitude,
                        lng: data.longitude,
                        speedKmh: data.speedKmh ?? Number(((data.speed || 0) * 3.6).toFixed(1)),
                        updatedAt: data.timestamp || new Date().toISOString()
                    }
                }));
            });
        }

        const autoPoll = setInterval(() => fetchDashboardData(true), 20000);
        return () => {
            clearInterval(timer);
            clearInterval(autoPoll);
            socketService.offFleetLocationUpdate();
        };
    }, []);

    const fetchDashboardData = async (silent = false) => {
        try {
            if (!silent) setLoading(true);
            else setRefreshing(true);

            const [tripsRes, statsRes] = await Promise.all([
                api.get('/transport/trips/active'),
                api.get('/transport/stats')
            ]);
            const tripsList = tripsRes.data?.trips || [];
            setActiveTrips(tripsList);
            setStats((prev) => ({ ...prev, ...(statsRes.data || {}) }));

            // Seed initial lastLocation so map pins appear immediately without waiting for next socket tick
            const seeded = {};
            tripsList.forEach((t) => {
                const vid = t.vehicle?._id;
                const loc = t.lastLocation?.lat ? t.lastLocation : t.vehicle?.lastLocation;
                if (vid && loc?.lat && loc?.lng) {
                    seeded[String(vid)] = {
                        lat: loc.lat,
                        lng: loc.lng,
                        speedKmh: loc.speed || 0,
                        updatedAt: loc.updatedAt
                    };
                }
            });
            setLiveCoordsMap((prev) => ({ ...seeded, ...prev }));
        } catch (error) {
            console.error('Failed to fetch dashboard data', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const mapBusMarkers = useMemo(() => {
        return activeTrips
            .map((trip) => {
                const vid = String(trip.vehicle?._id || '');
                const live = liveCoordsMap[vid];
                if (!live?.lat || !live?.lng) return null;
                return { trip, vid, ...live };
            })
            .filter(Boolean);
    }, [activeTrips, liveCoordsMap]);

    const seatPct =
        stats.totalCapacity > 0
            ? Math.min(100, Math.round((stats.occupiedSeats / stats.totalCapacity) * 100))
            : 0;

    const quickModules = [
        { label: 'Manage Fleet & Routes', sub: 'Drivers, Buses, GPS & Stops', icon: Settings, color: 'bg-slate-900 text-white', path: '/transport/manage' },
        { label: 'Assign Students & Staff', sub: 'Bulk Tick + CSV Import', icon: Users, color: 'bg-[#42A5F5] text-white', path: '/transport/assign' },
        { label: 'Route Directory', sub: 'Boarding Lists & Export', icon: MapPin, color: 'bg-indigo-600 text-white', path: '/transport/route-students' },
        { label: 'Boarding Attendance', sub: 'Verify Daily Pickups/Drops', icon: CalendarDays, color: 'bg-emerald-500 text-white', path: '/transport/attendance-viewer' },
        { label: 'Fee Exemptions', sub: 'Disable Vacation Months', icon: ShieldCheck, color: 'bg-rose-500 text-white', path: '/transport/exemptions' }
    ];

    return (
        <div className="min-h-screen bg-[#F1F5F9] dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 pb-20 font-sans">
            <style>{`.fleet-bus-pin { transition: transform 3s linear !important; }`}</style>

            <div className="w-full px-4 sm:px-6 md:px-10 pt-5 space-y-6">
                {/* 1. COMMAND HEADER BAR */}
                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-5 md:px-7 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                            <Bus size={24} />
                        </div>
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-xl sm:text-2xl font-black italic uppercase tracking-tight text-slate-800 dark:text-white">
                                    Transport Command Desk
                                </h1>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    {activeTrips.length} Live Bus{activeTrips.length === 1 ? '' : 'es'}
                                </span>
                            </div>
                            <p className="text-xs font-bold text-slate-400 mt-0.5">
                                {currentTime.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })} • {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            onClick={() => fetchDashboardData(true)}
                            disabled={refreshing}
                            className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#42A5F5]"
                            title="Refresh Fleet"
                        >
                            <RefreshCw size={17} className={refreshing ? 'animate-spin text-[#42A5F5]' : ''} />
                        </button>
                        <button
                            onClick={() => navigate('/staff/my-attendance')}
                            className="px-4 py-2.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] border border-blue-200 dark:border-blue-500/30 text-xs font-black uppercase flex items-center gap-1.5"
                        >
                            <QrCode size={14} /> My Attendance
                        </button>
                        <button
                            onClick={() => navigate('/staff/my-payslips')}
                            className="px-4 py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 text-xs font-black uppercase flex items-center gap-1.5"
                        >
                            <Wallet size={14} /> My Payslips
                        </button>
                        <button
                            onClick={() => navigate('/transport/assign')}
                            className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5"
                        >
                            <Users size={15} /> Bulk Assign
                        </button>
                    </div>
                </div>

                {/* 2. TOP 4 FLEET KPI CARDS */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-[1.85rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Fleet Size</span>
                            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600"><Bus size={18} /></div>
                        </div>
                        <p className="text-3xl font-black mt-2">{stats.totalVehicles}</p>
                        <p className="text-[11px] font-bold text-slate-400 mt-1">
                            {stats.totalDrivers} Drivers • {stats.hardwareGpsCount} Hardware GPS
                        </p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-[1.85rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Active Riders</span>
                            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]"><Users size={18} /></div>
                        </div>
                        <p className="text-3xl font-black mt-2">{stats.occupiedSeats}</p>
                        <p className="text-[11px] font-bold text-slate-400 mt-1">
                            {stats.totalStudents} Students • {stats.totalStaffRiders} Staff
                        </p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-[1.85rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Seat Occupancy</span>
                            <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600"><Gauge size={18} /></div>
                        </div>
                        <p className="text-3xl font-black mt-2">{seatPct}%</p>
                        <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                                className={`h-full rounded-full ${seatPct > 90 ? 'bg-rose-500' : 'bg-[#42A5F5]'}`}
                                style={{ width: `${seatPct}%` }}
                            />
                        </div>
                        <p className="text-[10px] font-bold text-slate-400 mt-1">
                            {stats.occupiedSeats} / {stats.totalCapacity} Total Seats
                        </p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-[1.85rem] border border-slate-200/80 dark:border-slate-800 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Routes &amp; Health</span>
                            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600"><Navigation size={18} /></div>
                        </div>
                        <p className="text-3xl font-black mt-2">{stats.totalRoutes}</p>
                        <p className={`text-[11px] font-bold mt-1 ${(stats.complianceAlerts?.length || 0) > 0 ? 'text-rose-500' : 'text-emerald-600'}`}>
                            {(stats.complianceAlerts?.length || 0) > 0
                                ? `${stats.complianceAlerts.length} Doc Expiry Alert(s)`
                                : 'All Bus Docs Valid'}
                        </p>
                    </div>
                </div>

                {/* COMPLIANCE EXPIRY WARNING BANNER (IF ANY) */}
                {stats.complianceAlerts?.length > 0 && (
                    <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-3xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <AlertTriangle size={20} className="text-rose-500 shrink-0" />
                            <div>
                                <p className="text-xs font-black uppercase text-rose-700 dark:text-rose-300">
                                    Vehicle Compliance Alerts ({stats.complianceAlerts.length})
                                </p>
                                <p className="text-xs font-semibold text-rose-600/90 dark:text-rose-300/80 mt-0.5">
                                    {stats.complianceAlerts
                                        .slice(0, 3)
                                        .map((a) => `${a.vehicleNumber} (${a.docName} ${a.isExpired ? 'EXPIRED' : 'expiring soon'})`)
                                        .join(' • ')}
                                </p>
                            </div>
                        </div>
                        <button
                            onClick={() => navigate('/transport/manage')}
                            className="px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-black uppercase shrink-0"
                        >
                            Update Docs →
                        </button>
                    </div>
                )}

                {/* 3. QUICK MODULE LAUNCH STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {quickModules.map((m) => {
                        const Icon = m.icon;
                        return (
                            <motion.button
                                key={m.path}
                                whileHover={{ y: -2 }}
                                whileTap={{ scale: 0.98 }}
                                onClick={() => navigate(m.path)}
                                className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5] shadow-sm text-left flex items-center gap-3.5 transition-all"
                            >
                                <div className={`p-3 rounded-2xl shrink-0 shadow-sm ${m.color}`}>
                                    <Icon size={19} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-black text-slate-800 dark:text-white truncate">{m.label}</p>
                                    <p className="text-[10px] font-bold text-slate-400 truncate mt-0.5">{m.sub}</p>
                                </div>
                            </motion.button>
                        );
                    })}
                </div>

                {/* 4. MAIN WORKSPACE: 7-COL LIVE FLEET RADAR MAP + 5-COL ACTIVE TRIPS LIST */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* LEFT: LIVE MULTI-BUS FLEET RADAR */}
                    <div className="lg:col-span-7 bg-white dark:bg-[#131C31] rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
                        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600">
                                    <RadioReceiver size={18} className="animate-pulse" />
                                </div>
                                <div>
                                    <h2 className="text-sm font-black uppercase italic text-slate-800 dark:text-white">
                                        Live Fleet Radar
                                    </h2>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                        {mapBusMarkers.length} Bus{mapBusMarkers.length === 1 ? '' : 'es'} broadcasting GPS right now
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                                <button
                                    onClick={() => setMapLayer('hybrid')}
                                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase ${mapLayer === 'hybrid' ? 'bg-[#42A5F5] text-white' : 'text-slate-500'}`}
                                >
                                    Satellite
                                </button>
                                <button
                                    onClick={() => setMapLayer('street')}
                                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase ${mapLayer === 'street' ? 'bg-[#42A5F5] text-white' : 'text-slate-500'}`}
                                >
                                    Street Map
                                </button>
                            </div>
                        </div>

                        <div className="h-[430px] relative bg-slate-100 dark:bg-slate-900">
                            <MapContainer
                                center={mapBusMarkers.length > 0 ? [mapBusMarkers[0].lat, mapBusMarkers[0].lng] : [28.9931, 77.0151]}
                                zoom={mapBusMarkers.length > 0 ? 14 : 11}
                                maxZoom={22}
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
                                {mapBusMarkers.map((m) => (
                                    <Marker
                                        key={m.vid}
                                        position={[m.lat, m.lng]}
                                        icon={createBusPin(m.trip.vehicle?.vehicleNumber || 'BUS', true)}
                                    >
                                        <Popup>
                                            <div className="font-sans text-slate-800 space-y-1 min-w-[160px]">
                                                <p className="font-black text-sm uppercase">{m.trip.vehicle?.vehicleNumber}</p>
                                                <p className="text-xs font-bold text-slate-500">{m.trip.route?.routeName}</p>
                                                <p className="text-xs font-black text-emerald-600">{m.speedKmh || 0} km/h • {m.trip.tripType}</p>
                                                <button
                                                    onClick={() => navigate('/transport/live-tracking', {
                                                        state: {
                                                            vehicleId: m.trip.vehicle?._id,
                                                            vehicleNumber: m.trip.vehicle?.vehicleNumber,
                                                            routeName: m.trip.route?.routeName,
                                                            stops: m.trip.route?.stops || [],
                                                            driver: m.trip.driver,
                                                            initialLocation: { lat: m.lat, lng: m.lng, speedKmh: m.speedKmh }
                                                        }
                                                    })}
                                                    className="w-full mt-1 py-1.5 px-3 rounded-lg bg-[#42A5F5] text-white text-[10px] font-black uppercase"
                                                >
                                                    Open Full Tracker →
                                                </button>
                                            </div>
                                        </Popup>
                                    </Marker>
                                ))}
                                <FitFleetBounds points={mapBusMarkers} />
                            </MapContainer>

                            {mapBusMarkers.length === 0 && (
                                <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-[400] bg-slate-900/85 backdrop-blur-md text-white px-5 py-2.5 rounded-full text-xs font-black uppercase tracking-wider shadow-xl">
                                    No Live GPS Signal Yet — Pins appear automatically when trips start
                                </div>
                            )}
                        </div>
                    </div>

                    {/* RIGHT: ACTIVE TRIPS LIST */}
                    <div className="lg:col-span-5 bg-white dark:bg-[#131C31] rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
                            <div>
                                <h2 className="text-base font-black italic uppercase text-slate-800 dark:text-white">
                                    Active Trips ({activeTrips.length})
                                </h2>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                    Tap any bus for full live map &amp; stops
                                </p>
                            </div>
                            <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[10px] font-black uppercase">
                                Auto-Sync
                            </span>
                        </div>

                        {loading ? (
                            <div className="py-16 text-center text-xs font-black uppercase text-slate-400">
                                Scanning Active Trips...
                            </div>
                        ) : activeTrips.length === 0 ? (
                            <div className="py-16 text-center space-y-2">
                                <Bus size={42} className="mx-auto text-slate-300 dark:text-slate-700" />
                                <p className="text-sm font-black text-slate-500">No Active Trips Running</p>
                                <p className="text-xs font-semibold text-slate-400">
                                    Drivers can start Morning/Evening trips from the Driver App or Web Portal.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-3 max-h-[410px] overflow-y-auto pr-0.5">
                                {activeTrips.map((trip) => {
                                    const vid = String(trip.vehicle?._id || '');
                                    const live = liveCoordsMap[vid];
                                    const isHardware = trip.vehicle?.trackingMode === 'HARDWARE_GPS';
                                    return (
                                        <div
                                            key={trip._id}
                                            onClick={() => navigate('/transport/live-tracking', {
                                                state: {
                                                    vehicleId: trip.vehicle?._id,
                                                    vehicleNumber: trip.vehicle?.vehicleNumber,
                                                    routeName: trip.route?.routeName,
                                                    stops: trip.route?.stops || [],
                                                    driver: trip.driver,
                                                    tripType: trip.tripType,
                                                    initialLocation: live || null
                                                }
                                            })}
                                            className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] hover:bg-blue-50/50 dark:hover:bg-blue-500/10 border border-slate-200/70 dark:border-slate-800 hover:border-[#42A5F5] cursor-pointer transition-all space-y-3"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <h3 className="font-black text-slate-800 dark:text-white text-sm uppercase">
                                                            {trip.vehicle?.vehicleNumber || 'Unknown'}
                                                        </h3>
                                                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[9px] font-black uppercase">
                                                            {trip.tripType}
                                                        </span>
                                                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase inline-flex items-center gap-1 ${
                                                            isHardware ? 'bg-violet-100 text-violet-700' : 'bg-blue-100 text-[#1E6FD9]'
                                                        }`}>
                                                            {isHardware ? <Cpu size={9} /> : <Smartphone size={9} />}
                                                            {isHardware ? 'GPS Device' : 'Phone GPS'}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs font-bold text-slate-500 mt-1">
                                                        Route: {trip.route?.routeName || 'N/A'} • {trip.route?.stops?.length || 0} Stops
                                                    </p>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className="text-sm font-black text-emerald-600">
                                                        {live ? `${live.speedKmh || 0} km/h` : 'Waiting'}
                                                    </p>
                                                    <span className="text-[10px] font-black text-[#42A5F5] uppercase flex items-center justify-end gap-0.5">
                                                        <LocateFixed size={11} /> Track
                                                    </span>
                                                </div>
                                            </div>

                                            {trip.driver?.name && (
                                                <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs font-bold text-slate-500">
                                                    <span>Driver: {trip.driver.name}</span>
                                                    {trip.driver.phone && (
                                                        <a
                                                            href={`tel:${trip.driver.phone}`}
                                                            onClick={(e) => e.stopPropagation()}
                                                            className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-[10px] font-black inline-flex items-center gap-1"
                                                        >
                                                            <Phone size={10} /> Call
                                                        </a>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TransportDashboard;