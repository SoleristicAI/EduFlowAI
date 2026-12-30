import React, { useEffect, useState, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import api from '../../api';
import socketService from '../../services/socketService';
import {
    ArrowLeft, Gauge, RadioReceiver, Phone, MapPin, Navigation, Clock
} from 'lucide-react';

const RecenterMap = ({ lat, lng, autoFollow }) => {
    const map = useMap();
    useEffect(() => {
        if (autoFollow && lat && lng) map.setView([lat, lng], 16, { animate: true });
    }, [lat, lng, autoFollow, map]);
    return null;
};

const busIcon = new L.DivIcon({
    html: `<div style="background:#10B981;width:42px;height:42px;border-radius:50%;border:3px solid #fff;box-shadow:0 6px 16px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19 6 17.8 6H6c-1.2 0-2.3.8-2.6 1.8L2 12.8c-.1.4-.2.8-.2 1.2 0 .4.1.8.2 1.2.3 1.1.8 2.8.8 2.8h3"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>
    </div>`,
    className: 'bus-smooth-glide',
    iconSize: [42, 42],
    iconAnchor: [21, 21]
});

const createStopIcon = (idx) =>
    new L.DivIcon({
        html: `<div style="width:24px;height:24px;border-radius:50%;background:#1E6FD9;color:#fff;font-size:10px;font-weight:900;border:2.5px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;">${idx + 1}</div>`,
        className: '',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
    });

const LiveTracking = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const navState = location.state || {};
    const { vehicleId, vehicleNumber } = navState;

    const [routeMeta, setRouteMeta] = useState({
        routeName: navState.routeName || '',
        stops: navState.stops || [],
        driver: navState.driver || null,
        tripType: navState.tripType || ''
    });
    const [busLocation, setBusLocation] = useState(
        navState.initialLocation?.lat ? navState.initialLocation : null
    );
    const [nextStop, setNextStop] = useState(null);
    const [mapLayer, setMapLayer] = useState('hybrid');
    const [autoFollow, setAutoFollow] = useState(true);

    useEffect(() => {
        if (!vehicleId) {
            navigate('/transport/dashboard');
            return;
        }

        // Hydrate route stops + last known GPS if navigated directly without full state
        if (!navState.stops?.length || !navState.initialLocation?.lat) {
            api.get('/transport/trips/active')
                .then(({ data }) => {
                    const match = (data?.trips || []).find((t) => String(t.vehicle?._id) === String(vehicleId));
                    if (match) {
                        setRouteMeta({
                            routeName: match.route?.routeName || '',
                            stops: match.route?.stops || [],
                            driver: match.driver || null,
                            tripType: match.tripType || ''
                        });
                        const loc = match.lastLocation?.lat ? match.lastLocation : match.vehicle?.lastLocation;
                        if (loc?.lat && loc?.lng) {
                            setBusLocation({ lat: loc.lat, lng: loc.lng, speedKmh: loc.speed || 0, updatedAt: loc.updatedAt });
                        }
                    }
                })
                .catch(() => {});
        }

        socketService.connect();
        socketService.joinBusRoom(vehicleId);
        socketService.onReceiveLocation((data) => {
            setBusLocation({
                lat: data.latitude,
                lng: data.longitude,
                speedKmh: data.speedKmh ?? Number(((data.speed || 0) * 3.6).toFixed(1)),
                updatedAt: data.timestamp || new Date().toISOString()
            });
            if (data.nextStop) setNextStop(data.nextStop);
        });

        return () => {
            socketService.offReceiveLocation();
        };
    }, [vehicleId, navigate]);

    const pinnedStops = useMemo(
        () => (routeMeta.stops || []).filter((s) => typeof s.location?.lat === 'number' && typeof s.location?.lng === 'number'),
        [routeMeta.stops]
    );
    const polylinePositions = useMemo(
        () => pinnedStops.map((s) => [s.location.lat, s.location.lng]),
        [pinnedStops]
    );

    const mapCenter = busLocation
        ? [busLocation.lat, busLocation.lng]
        : polylinePositions.length > 0
            ? polylinePositions[0]
            : [28.9931, 77.0151];

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] p-4 md:p-6 font-sans text-slate-800 dark:text-slate-100 space-y-4">
            <style>{`.bus-smooth-glide { transition: transform 4.5s linear !important; }`}</style>

            {/* TOP BAR */}
            <div className="max-w-7xl mx-auto bg-white dark:bg-[#131C31] p-4 md:px-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <button onClick={() => navigate(-1)} className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50">
                        <ArrowLeft size={19} />
                    </button>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-lg md:text-xl font-black uppercase">{vehicleNumber || 'Live Bus'}</h1>
                            {routeMeta.tripType && (
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase">
                                    {routeMeta.tripType}
                                </span>
                            )}
                        </div>
                        <p className="text-xs font-bold text-slate-400">
                            {routeMeta.routeName || 'Live Fleet Tracker'} {routeMeta.driver?.name ? `• Driver: ${routeMeta.driver.name}` : ''}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        onClick={() => setAutoFollow(!autoFollow)}
                        className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase ${autoFollow ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}
                    >
                        {autoFollow ? 'Auto-Follow ON' : 'Auto-Follow OFF'}
                    </button>
                    <button
                        onClick={() => setMapLayer(mapLayer === 'hybrid' ? 'street' : 'hybrid')}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-black uppercase"
                    >
                        {mapLayer === 'hybrid' ? 'Street Map' : 'Satellite'}
                    </button>
                    {routeMeta.driver?.phone && (
                        <a href={`tel:${routeMeta.driver.phone}`} className="px-3.5 py-2 rounded-xl bg-[#42A5F5] text-white text-[11px] font-black uppercase inline-flex items-center gap-1.5">
                            <Phone size={13} /> Call Driver
                        </a>
                    )}
                </div>
            </div>

            {/* MAIN SPLIT: MAP + STOPS TIMELINE */}
            <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-8 h-[68vh] min-h-[420px] bg-slate-200 dark:bg-slate-900 rounded-[2.5rem] overflow-hidden border-4 border-white dark:border-slate-800 shadow-xl relative">
                    <MapContainer center={mapCenter} zoom={15} maxZoom={22} style={{ height: '100%', width: '100%' }}>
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
                        {polylinePositions.length >= 2 && (
                            <Polyline positions={polylinePositions} pathOptions={{ color: '#42A5F5', weight: 5, opacity: 0.85, dashArray: '10, 6' }} />
                        )}
                        {pinnedStops.map((st, idx) => (
                            <Marker key={idx} position={[st.location.lat, st.location.lng]} icon={createStopIcon(idx)}>
                                <Popup>
                                    <div className="font-sans text-xs font-bold text-slate-800">
                                        <p className="font-black uppercase">{idx + 1}. {st.stopName}</p>
                                        <p className="text-slate-500">Pick: {st.pickupTime || '--'} • Drop: {st.dropTime || '--'}</p>
                                    </div>
                                </Popup>
                            </Marker>
                        ))}
                        {busLocation && (
                            <>
                                <Marker position={[busLocation.lat, busLocation.lng]} icon={busIcon}>
                                    <Popup>
                                        <div className="font-sans text-xs font-bold text-slate-800">
                                            <p className="font-black uppercase">{vehicleNumber}</p>
                                            <p className="text-emerald-600">{busLocation.speedKmh || 0} km/h</p>
                                        </div>
                                    </Popup>
                                </Marker>
                                <RecenterMap lat={busLocation.lat} lng={busLocation.lng} autoFollow={autoFollow} />
                            </>
                        )}
                    </MapContainer>

                    {/* FLOATING TELEMETRY PILL */}
                    <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[400] bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-md px-5 py-3 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 flex items-center gap-5 max-w-[92%]">
                        <div className="flex items-center gap-2.5">
                            <Gauge size={20} className="text-emerald-500" />
                            <div>
                                <p className="text-[9px] font-black uppercase text-slate-400">Speed</p>
                                <p className="text-base font-black leading-none">{busLocation ? `${busLocation.speedKmh || 0} km/h` : 'Waiting...'}</p>
                            </div>
                        </div>
                        {nextStop && (
                            <div className="pl-4 border-l border-slate-200 dark:border-slate-700">
                                <p className="text-[9px] font-black uppercase text-slate-400">Nearest Stop</p>
                                <p className="text-xs font-black text-[#42A5F5] truncate max-w-[170px]">
                                    {nextStop.stopName} (~{nextStop.etaMins} min)
                                </p>
                            </div>
                        )}
                        <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-600 text-[10px] font-black uppercase">
                            <RadioReceiver size={12} className="animate-pulse" /> {busLocation ? 'Live' : 'Connecting'}
                        </span>
                    </div>
                </div>

                {/* RIGHT: ROUTE STOPS TIMELINE */}
                <div className="lg:col-span-4 bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3 max-h-[68vh] overflow-y-auto">
                    <h2 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                        <Navigation size={14} className="text-[#42A5F5]" /> Route Stops ({routeMeta.stops?.length || 0})
                    </h2>
                    {(routeMeta.stops || []).length === 0 ? (
                        <p className="py-10 text-center text-xs font-bold text-slate-400">No stop coordinates configured on this route.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {routeMeta.stops.map((st, idx) => (
                                <div key={idx} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className="w-7 h-7 rounded-xl bg-[#42A5F5] text-white text-xs font-black flex items-center justify-center shrink-0">
                                            {idx + 1}
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-xs font-black uppercase truncate">{st.stopName}</p>
                                            <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1.5 mt-0.5">
                                                <Clock size={10} /> {st.pickupTime || '--'} • {st.dropTime || '--'}
                                            </p>
                                        </div>
                                    </div>
                                    {st.location?.lat && <MapPin size={14} className="text-emerald-500 shrink-0" />}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default LiveTracking;