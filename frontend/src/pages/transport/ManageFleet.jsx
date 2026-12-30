import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ArrowLeft, Bus, Map, Plus, Trash2, X, Edit3, Save, Navigation,
    Users, Clock, MapPin, IndianRupee, AlertCircle, Check, User, Phone,
    Search, Eye, EyeOff, UploadCloud, Download, Cpu, Smartphone,
    ShieldAlert, FileSpreadsheet, Crosshair, CheckCircle2, ClipboardList
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import API from '../../api';
import Loader from '../../components/Loader';
import Toast from '../../components/Toast';

// Clean RFC-safe CSV line parser (handles quoted commas & Excel exports)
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

// Convert "07:30 AM" -> "07:30" (for <input type="time">)
const ampmTo24 = (str, fallback = '08:00') => {
    if (!str || !str.includes(':')) return fallback;
    const clean = str.trim().toUpperCase();
    const parts = clean.split(/\s+/);
    let [h, m] = parts[0].split(':').map((n) => parseInt(n, 10));
    if (isNaN(h) || isNaN(m)) return fallback;
    const mer = parts[1];
    if (mer === 'PM' && h !== 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

// Convert "14:15" -> "02:15 PM"
const time24ToAmpm = (val) => {
    if (!val || !val.includes(':')) return '';
    let [h, m] = val.split(':').map((n) => parseInt(n, 10));
    if (isNaN(h) || isNaN(m)) return '';
    const mer = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${mer}`;
};

const time24ToMins = (val) => {
    if (!val || !val.includes(':')) return 0;
    const [h, m] = val.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
};

const formatDateInput = (dt) => {
    if (!dt) return '';
    try {
        return new Date(dt).toISOString().split('T')[0];
    } catch {
        return '';
    }
};

const getExpiryBadge = (label, dt) => {
    if (!dt) return null;
    const ts = new Date(dt).getTime();
    const now = Date.now();
    const diffDays = Math.ceil((ts - now) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) {
        return { text: `${label}: EXPIRED`, cls: 'bg-rose-100 text-rose-700 border-rose-200' };
    }
    if (diffDays <= 15) {
        return { text: `${label}: ${diffDays}d left`, cls: 'bg-amber-100 text-amber-700 border-amber-200' };
    }
    return null;
};

const stopPinIcon = new L.DivIcon({
    html: `<div style="width:28px;height:28px;border-radius:50%;background:#1E6FD9;border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
        <div style="width:8px;height:8px;border-radius:50%;background:#fff;"></div>
    </div>`,
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14]
});

const MapClickHandler = ({ onPick }) => {
    useMapEvents({
        click(e) {
            onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
        }
    });
    return null;
};

const RecenterPicker = ({ lat, lng }) => {
    const map = useMap();
    useEffect(() => {
        if (lat && lng) map.setView([lat, lng], 16, { animate: true });
    }, [lat, lng, map]);
    return null;
};

const EMPTY_DRIVER = {
    name: '', phone: '', address: '', dob: '', gender: 'Male',
    email: '', customId: '', password: '', confirmPassword: ''
};

const EMPTY_BUS = {
    vehicleNumber: '', seatingCapacity: '', driverId: '',
    trackingMode: 'DRIVER_PHONE',
    gpsTracker: { deviceId: '', provider: '', simNumber: '' },
    insuranceExpiry: '', pollutionExpiry: '', fitnessExpiry: '',
    status: 'Active'
};

const EMPTY_STOP = () => ({
    stopName: '',
    monthlyFee: '',
    pickupTime24: '07:30',
    dropTime24: '14:15',
    lat: '',
    lng: ''
});

const ManageFleet = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('DRIVERS'); // 'DRIVERS' | 'VEHICLES' | 'ROUTES'
    const [msg, setMsg] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Data
    const [drivers, setDrivers] = useState([]);
    const [vehicles, setVehicles] = useState([]);
    const [routes, setRoutes] = useState([]);

    // Searches
    const [driverSearch, setDriverSearch] = useState('');
    const [busSearch, setBusSearch] = useState('');
    const [routeSearch, setRouteSearch] = useState('');

    // Modals
    const [showDriverModal, setShowDriverModal] = useState(false);
    const [showBusModal, setShowBusModal] = useState(false);
    const [showRouteModal, setShowRouteModal] = useState(false);
    const [deleteConfirm, setDeleteConfirm] = useState({ show: false, type: '', id: '', name: '' });

    // Edit IDs & Forms
    const [editDriverId, setEditDriverId] = useState(null);
    const [driverForm, setDriverForm] = useState(EMPTY_DRIVER);
    const [showPass, setShowPass] = useState(false);

    const [editBusId, setEditBusId] = useState(null);
    const [busForm, setBusForm] = useState(EMPTY_BUS);

    const [editRouteId, setEditRouteId] = useState(null);
    const [routeForm, setRouteForm] = useState({ routeName: '', vehicleId: '', stops: [EMPTY_STOP()] });
    const [showBulkStopsPaste, setShowBulkStopsPaste] = useState(false);
    const [bulkStopsText, setBulkStopsText] = useState('');

    // Map Pin Picker State (for Route Stops)
    const [pinPicker, setPinPicker] = useState({ open: false, stopIndex: -1, lat: 28.9931, lng: 77.0151, layer: 'hybrid' });

    // Bulk CSV Modal State (Works for DRIVERS, VEHICLES, ROUTES)
    const [bulkModal, setBulkModal] = useState({
        open: false,
        type: 'DRIVERS',
        rows: [],
        running: false,
        progress: 0,
        report: null
    });
    const csvFileRef = useRef(null);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [driverRes, vehRes, routeRes] = await Promise.all([
                API.get('/transport/drivers'),
                API.get('/transport/vehicles'),
                API.get('/transport/routes')
            ]);
            setDrivers(Array.isArray(driverRes.data) ? driverRes.data : []);
            setVehicles(Array.isArray(vehRes.data) ? vehRes.data : []);
            setRoutes(Array.isArray(routeRes.data) ? routeRes.data : []);
        } catch {
            setMsg('Failed to load fleet data.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    // ==================== DRIVER HANDLERS ====================
    const openAddDriver = () => {
        setEditDriverId(null);
        setDriverForm(EMPTY_DRIVER);
        setShowPass(false);
        setShowDriverModal(true);
    };

    const openEditDriver = (drv) => {
        setEditDriverId(drv._id);
        setDriverForm({
            name: drv.name || '',
            phone: drv.phone || '',
            address: drv.address?.fullAddress || '',
            dob: formatDateInput(drv.dob),
            gender: drv.gender || 'Male',
            email: drv.email || '',
            customId: drv.customId || '',
            password: '',
            confirmPassword: ''
        });
        setShowDriverModal(true);
    };

    const handleSaveDriver = async (e) => {
        e.preventDefault();
        if (!editDriverId && driverForm.password !== driverForm.confirmPassword) {
            return setMsg('Passwords do not match!');
        }
        setIsSubmitting(true);
        try {
            if (editDriverId) {
                await API.put(`/transport/drivers/${editDriverId}`, driverForm);
                setMsg('Driver updated successfully!');
            } else {
                await API.post('/transport/drivers', driverForm);
                setMsg('Driver added successfully!');
            }
            setShowDriverModal(false);
            setEditDriverId(null);
            setDriverForm(EMPTY_DRIVER);
            fetchData();
        } catch (error) {
            setMsg(error.response?.data?.message || 'Failed to save driver.');
        } finally {
            setIsSubmitting(false);
        }
    };

    // ==================== VEHICLE HANDLERS ====================
    const openAddBus = () => {
        setEditBusId(null);
        setBusForm(EMPTY_BUS);
        setShowBusModal(true);
    };

    const openEditBus = (bus) => {
        setEditBusId(bus._id);
        setBusForm({
            vehicleNumber: bus.vehicleNumber || '',
            seatingCapacity: bus.seatingCapacity || '',
            driverId: bus.driver?._id || '',
            trackingMode: bus.trackingMode || 'DRIVER_PHONE',
            gpsTracker: {
                deviceId: bus.gpsTracker?.deviceId || '',
                provider: bus.gpsTracker?.provider || '',
                simNumber: bus.gpsTracker?.simNumber || ''
            },
            insuranceExpiry: formatDateInput(bus.insuranceExpiry),
            pollutionExpiry: formatDateInput(bus.pollutionExpiry),
            fitnessExpiry: formatDateInput(bus.fitnessExpiry),
            status: bus.status || 'Active'
        });
        setShowBusModal(true);
    };

    const handleSaveBus = async (e) => {
        e.preventDefault();
        if (busForm.trackingMode === 'HARDWARE_GPS' && !busForm.gpsTracker.deviceId.trim()) {
            return setMsg('Enter GPS Tracker Device ID / IMEI for Hardware GPS mode!');
        }
        setIsSubmitting(true);
        try {
            if (editBusId) {
                await API.put(`/transport/vehicles/${editBusId}`, busForm);
                setMsg('Bus updated successfully!');
            } else {
                await API.post('/transport/vehicles', busForm);
                setMsg('Bus added successfully!');
            }
            setShowBusModal(false);
            setEditBusId(null);
            setBusForm(EMPTY_BUS);
            fetchData();
        } catch (error) {
            setMsg(error.response?.data?.message || 'Failed to save bus.');
        } finally {
            setIsSubmitting(false);
        }
    };

    // ==================== ROUTE & STOPS HANDLERS ====================
    const openAddRoute = () => {
        setEditRouteId(null);
        setRouteForm({ routeName: '', vehicleId: '', stops: [EMPTY_STOP()] });
        setShowBulkStopsPaste(false);
        setBulkStopsText('');
        setShowRouteModal(true);
    };

    const openEditRoute = (route) => {
        setEditRouteId(route._id);
        const parsedStops = (route.stops || []).map((s) => ({
            stopName: s.stopName || '',
            monthlyFee: s.monthlyFee ?? '',
            pickupTime24: ampmTo24(s.pickupTime, '07:30'),
            dropTime24: ampmTo24(s.dropTime, '14:15'),
            lat: s.location?.lat ?? '',
            lng: s.location?.lng ?? ''
        }));
        setRouteForm({
            routeName: route.routeName || '',
            vehicleId: route.vehicle?._id || '',
            stops: parsedStops.length > 0 ? parsedStops : [EMPTY_STOP()]
        });
        setShowBulkStopsPaste(false);
        setBulkStopsText('');
        setShowRouteModal(true);
    };

    const handleStopChange = (idx, field, val) => {
        setRouteForm((prev) => {
            const next = [...prev.stops];
            next[idx] = { ...next[idx], [field]: val };
            return { ...prev, stops: next };
        });
    };

    const handleApplyBulkStopsPaste = () => {
        const parsed = parseCsvText(bulkStopsText);
        if (parsed.length === 0) return setMsg('Paste at least one stop line first!');

        const newStops = parsed
            .filter((cols) => cols[0] && cols[0].toLowerCase() !== 'stopname')
            .map((cols) => ({
                stopName: (cols[0] || '').toUpperCase(),
                monthlyFee: cols[1] ? Number(cols[1]) || 0 : 1000,
                pickupTime24: ampmTo24(cols[2], '07:30'),
                dropTime24: ampmTo24(cols[3], '14:15'),
                lat: cols[4] && !isNaN(Number(cols[4])) ? Number(cols[4]) : '',
                lng: cols[5] && !isNaN(Number(cols[5])) ? Number(cols[5]) : ''
            }));

        if (newStops.length === 0) return setMsg('No valid stop lines detected!');

        setRouteForm((prev) => {
            const existingNonEmpty = prev.stops.filter((s) => s.stopName.trim());
            return { ...prev, stops: [...existingNonEmpty, ...newStops] };
        });
        setBulkStopsText('');
        setShowBulkStopsPaste(false);
        setMsg(`Added ${newStops.length} stop(s) from bulk paste!`);
    };

    const handleOpenPinPicker = (idx) => {
        const st = routeForm.stops[idx];
        const prevPinned = routeForm.stops.find((s) => s.lat && s.lng);
        const startLat = st.lat ? Number(st.lat) : prevPinned ? Number(prevPinned.lat) : 28.9931;
        const startLng = st.lng ? Number(st.lng) : prevPinned ? Number(prevPinned.lng) : 77.0151;
        setPinPicker({ open: true, stopIndex: idx, lat: startLat, lng: startLng, layer: 'hybrid' });
    };

    const handleUseMyGpsForPin = () => {
        if (!navigator.geolocation) return setMsg('GPS not available in this browser');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setPinPicker((p) => ({
                    ...p,
                    lat: Number(pos.coords.latitude.toFixed(6)),
                    lng: Number(pos.coords.longitude.toFixed(6))
                }));
            },
            () => setMsg('Location permission denied')
        );
    };

    const handleConfirmPin = () => {
        if (pinPicker.stopIndex >= 0) {
            handleStopChange(pinPicker.stopIndex, 'lat', pinPicker.lat);
            handleStopChange(pinPicker.stopIndex, 'lng', pinPicker.lng);
        }
        setPinPicker((p) => ({ ...p, open: false }));
    };

    const handleSaveRoute = async (e) => {
        e.preventDefault();
        const validStops = routeForm.stops.filter((s) => s.stopName.trim());
        if (validStops.length === 0) return setMsg('Please add at least one stop!');

        const sortedStops = [...validStops]
            .sort((a, b) => time24ToMins(a.pickupTime24) - time24ToMins(b.pickupTime24))
            .map((s) => ({
                stopName: s.stopName.trim().toUpperCase(),
                monthlyFee: Number(s.monthlyFee) || 0,
                pickupTime: time24ToAmpm(s.pickupTime24),
                dropTime: time24ToAmpm(s.dropTime24),
                ...(s.lat !== '' && s.lng !== ''
                    ? { location: { lat: Number(s.lat), lng: Number(s.lng) } }
                    : {})
            }));

        setIsSubmitting(true);
        try {
            const payload = {
                routeName: routeForm.routeName.trim().toUpperCase(),
                vehicleId: routeForm.vehicleId || null,
                stops: sortedStops
            };
            if (editRouteId) {
                await API.put(`/transport/routes/${editRouteId}`, payload);
                setMsg('Route updated successfully!');
            } else {
                await API.post('/transport/routes', payload);
                setMsg('New route created successfully!');
            }
            setShowRouteModal(false);
            setEditRouteId(null);
            fetchData();
        } catch (error) {
            setMsg(error.response?.data?.message || 'Failed to save route.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const executeDelete = async () => {
        setIsSubmitting(true);
        try {
            if (deleteConfirm.type === 'DRIVER') await API.delete(`/transport/drivers/${deleteConfirm.id}`);
            else if (deleteConfirm.type === 'VEHICLE') await API.delete(`/transport/vehicles/${deleteConfirm.id}`);
            else await API.delete(`/transport/routes/${deleteConfirm.id}`);

            setMsg(`${deleteConfirm.type} deleted successfully!`);
            setDeleteConfirm({ show: false, type: '', id: '', name: '' });
            fetchData();
        } catch (error) {
            setMsg(error.response?.data?.message || 'Cannot delete! Item is currently assigned.');
            setDeleteConfirm({ show: false, type: '', id: '', name: '' });
        } finally {
            setIsSubmitting(false);
        }
    };

    // ==================== BULK CSV UPLOAD ENGINE (DRIVERS / BUSES / ROUTES) ====================
    const openBulkCsvModal = (type) => {
        setBulkModal({ open: true, type, rows: [], running: false, progress: 0, report: null });
    };

    const handleDownloadSampleCsv = (type) => {
        if (type === 'DRIVERS') {
            downloadCsv(
                'drivers_bulk_template.csv',
                'Name,Phone,Gmail,CustomLoginId,Password,Gender,DOB,Address\nRamesh Kumar,9876543210,ramesh.driver@gmail.com,ramesh@drv,Pass@123,Male,1988-05-14,Sector 15 Sonipat\nSuresh Singh,9876543211,suresh.driver@gmail.com,suresh@drv,Pass@123,Male,1990-08-20,Model Town Rohtak'
            );
        } else if (type === 'VEHICLES') {
            downloadCsv(
                'buses_bulk_template.csv',
                'VehicleNumber,SeatingCapacity,TrackingMode,DeviceId,Provider,InsuranceExpiry,PollutionExpiry,FitnessExpiry\nHR10AB1234,42,DRIVER_PHONE,,,2027-03-31,2027-01-15,2027-06-30\nHR10CD5678,36,HARDWARE_GPS,IMEI86420199,Traccar,2027-04-20,2027-02-10,2027-08-15'
            );
        } else {
            downloadCsv(
                'routes_stops_bulk_template.csv',
                'RouteName,VehicleNumber,StopName,MonthlyFee,PickupTime,DropTime,Lat,Lng\nNORTH CITY ROUTE,HR10AB1234,SECTOR 15 CHOWK,1200,07:25 AM,02:20 PM,28.9931,77.0151\nNORTH CITY ROUTE,HR10AB1234,MODEL TOWN GATE,1000,07:40 AM,02:10 PM,28.9885,77.0220\nSOUTH EXPRESS,HR10CD5678,RAILWAY ROAD,1500,07:20 AM,02:30 PM,28.9790,77.0110'
            );
        }
    };

    const handleBulkCsvFileSelect = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const parsed = parseCsvText(ev.target?.result || '');
            if (parsed.length < 2) {
                return setMsg('CSV must contain a header row and at least 1 data row!');
            }
            const dataRows = parsed.slice(1).filter((r) => r.some((cell) => cell));
            setBulkModal((prev) => ({ ...prev, rows: dataRows, report: null }));
        };
        reader.readAsText(file);
    };

    const runBulkImport = async () => {
        const { type, rows } = bulkModal;
        if (rows.length === 0) return;
        setBulkModal((prev) => ({ ...prev, running: true, progress: 0, report: null }));

        let success = 0;
        const errors = [];

        if (type === 'DRIVERS') {
            for (let i = 0; i < rows.length; i++) {
                const [name, phone, email, customId, password, gender, dob, address] = rows[i];
                try {
                    await API.post('/transport/drivers', {
                        name, phone, email, customId, password,
                        gender: gender || 'Male',
                        dob: dob || undefined,
                        address: address || ''
                    });
                    success++;
                } catch (err) {
                    errors.push(`Row ${i + 2} (${name || customId}): ${err.response?.data?.message || 'Failed'}`);
                }
                setBulkModal((prev) => ({ ...prev, progress: Math.round(((i + 1) / rows.length) * 100) }));
            }
        } else if (type === 'VEHICLES') {
            for (let i = 0; i < rows.length; i++) {
                const [vehicleNumber, seatingCapacity, trackingMode, deviceId, provider, insuranceExpiry, pollutionExpiry, fitnessExpiry] = rows[i];
                try {
                    await API.post('/transport/vehicles', {
                        vehicleNumber,
                        seatingCapacity: Number(seatingCapacity) || 35,
                        trackingMode: (trackingMode || '').toUpperCase() === 'HARDWARE_GPS' ? 'HARDWARE_GPS' : 'DRIVER_PHONE',
                        gpsTracker: { deviceId: deviceId || '', provider: provider || '' },
                        insuranceExpiry: insuranceExpiry || null,
                        pollutionExpiry: pollutionExpiry || null,
                        fitnessExpiry: fitnessExpiry || null
                    });
                    success++;
                } catch (err) {
                    errors.push(`Row ${i + 2} (${vehicleNumber}): ${err.response?.data?.message || 'Failed'}`);
                }
                setBulkModal((prev) => ({ ...prev, progress: Math.round(((i + 1) / rows.length) * 100) }));
            }
        } else if (type === 'ROUTES') {
            // Group rows by RouteName so multiple stops go into 1 route cleanly
            const grouped = {};
            const vehByNum = {};
            vehicles.forEach((v) => { vehByNum[String(v.vehicleNumber).toUpperCase()] = v._id; });

            rows.forEach((r) => {
                const [routeName, vehicleNumber, stopName, monthlyFee, pickupTime, dropTime, lat, lng] = r;
                const rKey = String(routeName || '').trim().toUpperCase();
                if (!rKey || !stopName) return;
                if (!grouped[rKey]) {
                    grouped[rKey] = {
                        routeName: rKey,
                        vehicleId: vehByNum[String(vehicleNumber || '').trim().toUpperCase()] || null,
                        stops: []
                    };
                }
                grouped[rKey].stops.push({
                    stopName: String(stopName).trim().toUpperCase(),
                    monthlyFee: Number(monthlyFee) || 0,
                    pickupTime: pickupTime || '07:30 AM',
                    dropTime: dropTime || '02:15 PM',
                    ...(lat && lng && !isNaN(Number(lat)) && !isNaN(Number(lng))
                        ? { location: { lat: Number(lat), lng: Number(lng) } }
                        : {})
                });
            });

            const routePayloads = Object.values(grouped);
            for (let i = 0; i < routePayloads.length; i++) {
                const rp = routePayloads[i];
                try {
                    await API.post('/transport/routes', rp);
                    success++;
                } catch (err) {
                    errors.push(`Route ${rp.routeName}: ${err.response?.data?.message || 'Failed'}`);
                }
                setBulkModal((prev) => ({ ...prev, progress: Math.round(((i + 1) / Math.max(1, routePayloads.length)) * 100) }));
            }
        }

        setBulkModal((prev) => ({ ...prev, running: false, report: { success, errors } }));
        fetchData();
    };

    const filteredDrivers = useMemo(() => {
        const q = driverSearch.toLowerCase().trim();
        return drivers.filter((d) =>
            !q || d.name?.toLowerCase().includes(q) || d.phone?.includes(q) || d.customId?.toLowerCase().includes(q)
        );
    }, [drivers, driverSearch]);

    const filteredVehicles = useMemo(() => {
        const q = busSearch.toLowerCase().trim();
        return vehicles.filter((v) =>
            !q ||
            v.vehicleNumber?.toLowerCase().includes(q) ||
            v.driver?.name?.toLowerCase().includes(q) ||
            v.gpsTracker?.deviceId?.toLowerCase().includes(q)
        );
    }, [vehicles, busSearch]);

    const filteredRoutes = useMemo(() => {
        const q = routeSearch.toLowerCase().trim();
        return routes.filter((r) =>
            !q ||
            r.routeName?.toLowerCase().includes(q) ||
            r.vehicle?.vehicleNumber?.toLowerCase().includes(q) ||
            (r.stops || []).some((s) => s.stopName?.toLowerCase().includes(q))
        );
    }, [routes, routeSearch]);

    if (loading) return <Loader />;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] -mt-px pb-24 font-sans text-slate-800 dark:text-slate-100">
            {/* CURVED BLUE HEADER */}
            <div className="bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9] dark:from-[#1E3A8A] dark:to-[#3B82F6] text-white px-5 md:px-10 pt-8 pb-20 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button onClick={() => navigate(-1)} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white">
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">
                                Fleet &amp; Route Setup Studio
                            </h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                Drivers • Buses (Phone / Hardware GPS) • Routes, Map Pins &amp; Bulk CSV Import
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <button
                            onClick={() => openBulkCsvModal(activeTab)}
                            className="px-4 py-2.5 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/30 text-white text-xs font-black uppercase flex items-center gap-1.5"
                        >
                            <UploadCloud size={15} /> Bulk CSV ({activeTab === 'DRIVERS' ? 'Drivers' : activeTab === 'VEHICLES' ? 'Buses' : 'Routes'})
                        </button>
                        <button
                            onClick={() => activeTab === 'DRIVERS' ? openAddDriver() : activeTab === 'VEHICLES' ? openAddBus() : openAddRoute()}
                            className="px-5 py-2.5 rounded-2xl bg-white text-[#1E6FD9] text-xs font-black uppercase shadow-md flex items-center gap-1.5"
                        >
                            <Plus size={16} /> Add {activeTab === 'DRIVERS' ? 'Driver' : activeTab === 'VEHICLES' ? 'Bus' : 'Route'}
                        </button>
                    </div>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-12 relative z-20 space-y-5">
                {/* 3-TAB BAR */}
                <div className="bg-white dark:bg-[#131C31] p-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-md flex flex-wrap gap-2">
                    {[
                        { id: 'DRIVERS', label: 'Drivers', icon: Users, count: drivers.length },
                        { id: 'VEHICLES', label: 'Buses & GPS', icon: Bus, count: vehicles.length },
                        { id: 'ROUTES', label: 'Routes & Stops', icon: Map, count: routes.length }
                    ].map((t) => {
                        const Icon = t.icon;
                        const active = activeTab === t.id;
                        return (
                            <button
                                key={t.id}
                                onClick={() => setActiveTab(t.id)}
                                className={`flex-1 min-w-[140px] py-3 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    active ? 'bg-[#42A5F5] text-white shadow-md' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                            >
                                <Icon size={15} />
                                <span>{t.label}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] ${active ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>
                                    {t.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* ==================== TAB 1: DRIVERS ==================== */}
                {activeTab === 'DRIVERS' && (
                    <div className="space-y-4">
                        <div className="relative">
                            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search driver by name, phone or login ID..."
                                value={driverSearch}
                                onChange={(e) => setDriverSearch(e.target.value)}
                                className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-sm font-bold outline-none focus:border-[#42A5F5]"
                            />
                        </div>

                        {filteredDrivers.length === 0 ? (
                            <div className="bg-white dark:bg-[#131C31] rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-14 text-center text-xs font-black uppercase text-slate-400">
                                No drivers found. Add manually or use Bulk CSV Upload above.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {filteredDrivers.map((drv) => {
                                    const assignedBus = vehicles.find((v) => v.driver?._id === drv._id);
                                    return (
                                        <div key={drv._id} className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] flex items-center justify-center shrink-0">
                                                        <User size={22} />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <h3 className="font-black text-sm uppercase truncate">{drv.name}</h3>
                                                        <p className="text-[11px] font-bold text-slate-400 truncate">ID: {drv.customId || drv.employeeId || 'N/A'}</p>
                                                    </div>
                                                </div>
                                                <div className="flex gap-1.5 shrink-0">
                                                    <button onClick={() => openEditDriver(drv)} className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]"><Edit3 size={15} /></button>
                                                    <button onClick={() => setDeleteConfirm({ show: true, type: 'DRIVER', id: drv._id, name: drv.name })} className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500"><Trash2 size={15} /></button>
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                                                <a href={`tel:${drv.phone}`} className="inline-flex items-center gap-1 text-emerald-600"><Phone size={12} /> {drv.phone}</a>
                                                <span>•</span>
                                                <span className="truncate">{drv.email}</span>
                                            </div>
                                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                                <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${assignedBus ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}>
                                                    {assignedBus ? `Bus: ${assignedBus.vehicleNumber}` : 'Unassigned'}
                                                </span>
                                                <span className="text-[10px] font-bold text-slate-400">{drv.gender || ''}</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* ==================== TAB 2: BUSES & GPS ==================== */}
                {activeTab === 'VEHICLES' && (
                    <div className="space-y-4">
                        <div className="relative">
                            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search bus number, driver, or GPS device ID..."
                                value={busSearch}
                                onChange={(e) => setBusSearch(e.target.value)}
                                className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-sm font-bold outline-none focus:border-[#42A5F5]"
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {filteredVehicles.map((bus) => {
                                const isHw = bus.trackingMode === 'HARDWARE_GPS';
                                const docWarnings = [
                                    getExpiryBadge('Ins', bus.insuranceExpiry),
                                    getExpiryBadge('PUC', bus.pollutionExpiry),
                                    getExpiryBadge('Fit', bus.fitnessExpiry)
                                ].filter(Boolean);

                                return (
                                    <div key={bus._id} className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-3">
                                                <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]"><Bus size={22} /></div>
                                                <div>
                                                    <h3 className="font-black text-base uppercase">{bus.vehicleNumber}</h3>
                                                    <p className="text-[11px] font-bold text-slate-400">{bus.seatingCapacity} Seats • {bus.status || 'Active'}</p>
                                                </div>
                                            </div>
                                            <div className="flex gap-1.5">
                                                <button onClick={() => openEditBus(bus)} className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]"><Edit3 size={15} /></button>
                                                <button onClick={() => setDeleteConfirm({ show: true, type: 'VEHICLE', id: bus._id, name: bus.vehicleNumber })} className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500"><Trash2 size={15} /></button>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap gap-1.5">
                                            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1 ${isHw ? 'bg-violet-100 text-violet-700' : 'bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5]'}`}>
                                                {isHw ? <Cpu size={11} /> : <Smartphone size={11} />}
                                                {isHw ? `Hardware GPS (${bus.gpsTracker?.deviceId || 'Unlinked'})` : 'Driver Phone GPS'}
                                            </span>
                                            {docWarnings.map((w, idx) => (
                                                <span key={idx} className={`px-2 py-1 rounded-lg border text-[10px] font-black uppercase inline-flex items-center gap-1 ${w.cls}`}>
                                                    <ShieldAlert size={10} /> {w.text}
                                                </span>
                                            ))}
                                        </div>

                                        <p className="text-xs font-bold text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                                            Driver: <span className="text-slate-800 dark:text-white">{bus.driver?.name || 'Not Assigned'}</span>
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* ==================== TAB 3: ROUTES & STOPS ==================== */}
                {activeTab === 'ROUTES' && (
                    <div className="space-y-4">
                        <div className="relative">
                            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search route, bus number, or any stop name..."
                                value={routeSearch}
                                onChange={(e) => setRouteSearch(e.target.value)}
                                className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-sm font-bold outline-none focus:border-[#42A5F5]"
                            />
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {filteredRoutes.map((route) => {
                                const cap = route.vehicle?.seatingCapacity || 0;
                                const occ = route.occupiedSeats || 0;
                                const pinnedCount = (route.stops || []).filter((s) => s.location?.lat && s.location?.lng).length;
                                return (
                                    <div key={route._id} className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-start gap-3">
                                                <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600"><Navigation size={20} /></div>
                                                <div>
                                                    <h3 className="font-black text-base uppercase">{route.routeName}</h3>
                                                    <p className="text-xs font-bold text-slate-400 mt-0.5">
                                                        Bus: <span className="text-slate-700 dark:text-slate-200">{route.vehicle?.vehicleNumber || 'Unassigned'}</span>
                                                        {cap > 0 ? ` • Seats: ${occ}/${cap}` : ` • ${occ} Riders`}
                                                        {' • '}{pinnedCount}/{route.stops?.length || 0} Stops Pinned
                                                    </p>
                                                    {route.vehicle?.driver?.name && (
                                                        <p className="text-[11px] font-bold text-emerald-600 mt-0.5">
                                                            Driver: {route.vehicle.driver.name} ({route.vehicle.driver.phone})
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="flex gap-1.5 shrink-0">
                                                <button onClick={() => openEditRoute(route)} className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]"><Edit3 size={15} /></button>
                                                <button onClick={() => setDeleteConfirm({ show: true, type: 'ROUTE', id: route._id, name: route.routeName })} className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500"><Trash2 size={15} /></button>
                                            </div>
                                        </div>

                                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                            {(route.stops || []).map((st, idx) => (
                                                <div key={idx} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-black uppercase truncate">
                                                            {idx + 1}. {st.stopName}
                                                        </p>
                                                        <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                                                            ₹{st.monthlyFee}/mo • Pick: {st.pickupTime || '--'} • Drop: {st.dropTime || '--'}
                                                        </p>
                                                    </div>
                                                    <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase shrink-0 ${
                                                        st.location?.lat ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                                                    }`}>
                                                        {st.location?.lat ? 'GPS Pinned ✓' : 'No Pin'}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            {/* ==================== MODAL 1: ADD / EDIT DRIVER ==================== */}
            <AnimatePresence>
                {showDriverModal && (
                    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4">
                        <div onClick={() => setShowDriverModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                        <form onSubmit={handleSaveDriver} className="relative z-10 w-full max-w-lg bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                            <div className="flex items-center justify-between">
                                <h3 className="text-lg font-black uppercase">{editDriverId ? 'Edit Driver' : 'Add New Driver'}</h3>
                                <button type="button" onClick={() => setShowDriverModal(false)} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <input type="text" required placeholder="Driver Full Name *" value={driverForm.name} onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })} className="sm:col-span-2 p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                <input type="tel" required placeholder="10-Digit Phone *" value={driverForm.phone} onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                <select value={driverForm.gender} onChange={(e) => setDriverForm({ ...driverForm, gender: e.target.value })} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                    <option value="Male">Male</option>
                                    <option value="Female">Female</option>
                                    <option value="Other">Other</option>
                                </select>
                                <input type="email" required placeholder="Driver Gmail *" value={driverForm.email} onChange={(e) => setDriverForm({ ...driverForm, email: e.target.value.toLowerCase() })} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                <input type="date" value={driverForm.dob} onChange={(e) => setDriverForm({ ...driverForm, dob: e.target.value })} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                <input type="text" required={!editDriverId} disabled={Boolean(editDriverId)} placeholder="Custom Login ID (e.g. raj@drv) *" value={driverForm.customId} onChange={(e) => setDriverForm({ ...driverForm, customId: e.target.value.replace(/\s/g, '').toLowerCase() })} className="sm:col-span-2 p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold disabled:opacity-50" />

                                {!editDriverId && (
                                    <>
                                        <div className="relative">
                                            <input type={showPass ? 'text' : 'password'} required placeholder="Password (min 6) *" value={driverForm.password} onChange={(e) => setDriverForm({ ...driverForm, password: e.target.value })} className="w-full p-3 pr-10 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                            <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                                                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                                            </button>
                                        </div>
                                        <input type={showPass ? 'text' : 'password'} required placeholder="Confirm Password *" value={driverForm.confirmPassword} onChange={(e) => setDriverForm({ ...driverForm, confirmPassword: e.target.value })} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    </>
                                )}

                                <textarea rows={2} placeholder="Home Address" value={driverForm.address} onChange={(e) => setDriverForm({ ...driverForm, address: e.target.value })} className="sm:col-span-2 p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold resize-none" />
                            </div>

                            <button type="submit" disabled={isSubmitting} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2">
                                <Save size={16} /> {isSubmitting ? 'Saving...' : 'Save Driver'}
                            </button>
                        </form>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== MODAL 2: ADD / EDIT BUS (GPS MODE + COMPLIANCE) ==================== */}
            <AnimatePresence>
                {showBusModal && (
                    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4">
                        <div onClick={() => setShowBusModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                        <form onSubmit={handleSaveBus} className="relative z-10 w-full max-w-lg bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                            <div className="flex items-center justify-between">
                                <h3 className="text-lg font-black uppercase">{editBusId ? 'Edit Bus & GPS' : 'Add New Bus'}</h3>
                                <button type="button" onClick={() => setShowBusModal(false)} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <input type="text" required placeholder="Bus Number (e.g. HR10AB1234) *" value={busForm.vehicleNumber} onChange={(e) => setBusForm({ ...busForm, vehicleNumber: e.target.value.replace(/\s/g, '').toUpperCase() })} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-black uppercase" />
                                <input type="number" required min="1" placeholder="Seating Capacity *" value={busForm.seatingCapacity} onChange={(e) => setBusForm({ ...busForm, seatingCapacity: e.target.value })} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                <select value={busForm.driverId} onChange={(e) => setBusForm({ ...busForm, driverId: e.target.value })} className="sm:col-span-2 p-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                    <option value="">Assign Driver (Optional)</option>
                                    {drivers.map((d) => {
                                        const other = vehicles.find((v) => v.driver?._id === d._id && v._id !== editBusId);
                                        return (
                                            <option key={d._id} value={d._id}>
                                                {d.name} ({d.phone}){other ? ` — Swap from ${other.vehicleNumber}` : ' — Available'}
                                            </option>
                                        );
                                    })}
                                </select>
                            </div>

                            {/* TRACKING SOURCE SWITCHER */}
                            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-3">
                                <p className="text-[10px] font-black uppercase text-slate-400">Live Tracking Source</p>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setBusForm({ ...busForm, trackingMode: 'DRIVER_PHONE' })}
                                        className={`p-3 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1.5 border ${
                                            busForm.trackingMode === 'DRIVER_PHONE' ? 'bg-[#42A5F5] text-white border-[#42A5F5]' : 'bg-white dark:bg-[#131C31] border-slate-200 dark:border-slate-700 text-slate-500'
                                        }`}
                                    >
                                        <Smartphone size={14} /> Driver Phone
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setBusForm({ ...busForm, trackingMode: 'HARDWARE_GPS' })}
                                        className={`p-3 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1.5 border ${
                                            busForm.trackingMode === 'HARDWARE_GPS' ? 'bg-violet-600 text-white border-violet-600' : 'bg-white dark:bg-[#131C31] border-slate-200 dark:border-slate-700 text-slate-500'
                                        }`}
                                    >
                                        <Cpu size={14} /> Hardware GPS
                                    </button>
                                </div>

                                {busForm.trackingMode === 'HARDWARE_GPS' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                        <input
                                            type="text"
                                            required
                                            placeholder="GPS Device ID / IMEI *"
                                            value={busForm.gpsTracker.deviceId}
                                            onChange={(e) => setBusForm({ ...busForm, gpsTracker: { ...busForm.gpsTracker, deviceId: e.target.value } })}
                                            className="p-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-bold"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Provider (e.g. Traccar)"
                                            value={busForm.gpsTracker.provider}
                                            onChange={(e) => setBusForm({ ...busForm, gpsTracker: { ...busForm.gpsTracker, provider: e.target.value } })}
                                            className="p-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-bold"
                                        />
                                    </div>
                                )}
                            </div>

                            {/* COMPLIANCE DATES (OPTIONAL) */}
                            <div className="grid grid-cols-3 gap-2">
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Insurance Exp.</label>
                                    <input type="date" value={busForm.insuranceExpiry} onChange={(e) => setBusForm({ ...busForm, insuranceExpiry: e.target.value })} className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">PUC Exp.</label>
                                    <input type="date" value={busForm.pollutionExpiry} onChange={(e) => setBusForm({ ...busForm, pollutionExpiry: e.target.value })} className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">Fitness Exp.</label>
                                    <input type="date" value={busForm.fitnessExpiry} onChange={(e) => setBusForm({ ...busForm, fitnessExpiry: e.target.value })} className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold" />
                                </div>
                            </div>

                            <button type="submit" disabled={isSubmitting} className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2">
                                <Save size={16} /> {isSubmitting ? 'Saving...' : 'Save Bus Details'}
                            </button>
                        </form>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== MODAL 3: CREATE / EDIT ROUTE (WITH BULK STOPS PASTE + MAP PIN) ==================== */}
            <AnimatePresence>
                {showRouteModal && (
                    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4">
                        <div onClick={() => setShowRouteModal(false)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                        <form onSubmit={handleSaveRoute} className="relative z-10 w-full max-w-3xl bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                            <div className="flex items-center justify-between">
                                <h3 className="text-lg font-black uppercase">{editRouteId ? 'Edit Route & Stops' : 'Create Bus Route'}</h3>
                                <button type="button" onClick={() => setShowRouteModal(false)} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <input type="text" required placeholder="Route Name (e.g. NORTH CITY ROUTE) *" value={routeForm.routeName} onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value.toUpperCase() })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-black uppercase" />
                                <select value={routeForm.vehicleId} onChange={(e) => setRouteForm({ ...routeForm, vehicleId: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                    <option value="">Assign Bus (Optional)</option>
                                    {vehicles.map((v) => (
                                        <option key={v._id} value={v._id}>
                                            {v.vehicleNumber} ({v.seatingCapacity} Seats)
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                                <span className="text-xs font-black uppercase text-slate-500">
                                    Route Stops ({routeForm.stops.length}) — Auto-sorted by Pickup Time
                                </span>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowBulkStopsPaste(!showBulkStopsPaste)}
                                        className="px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[11px] font-black uppercase flex items-center gap-1"
                                    >
                                        <ClipboardList size={14} /> Bulk Paste Stops
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setRouteForm((p) => ({ ...p, stops: [...p.stops, EMPTY_STOP()] }))}
                                        className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[11px] font-black uppercase flex items-center gap-1"
                                    >
                                        <Plus size={14} /> Add Stop
                                    </button>
                                </div>
                            </div>

                            {showBulkStopsPaste && (
                                <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 space-y-2.5">
                                    <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                                        Paste 1 stop per line: <code>StopName, MonthlyFee, PickupTime, DropTime, Lat(opt), Lng(opt)</code>
                                    </p>
                                    <textarea
                                        rows={4}
                                        placeholder={'SECTOR 15 CHOWK, 1200, 07:20 AM, 02:25 PM\nMODEL TOWN GATE, 1000, 07:35 AM, 02:10 PM'}
                                        value={bulkStopsText}
                                        onChange={(e) => setBulkStopsText(e.target.value)}
                                        className="w-full p-3 rounded-xl bg-white dark:bg-[#0B1120] border border-indigo-200 dark:border-slate-700 text-xs font-mono"
                                    />
                                    <button type="button" onClick={handleApplyBulkStopsPaste} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black uppercase">
                                        Parse &amp; Add Stops
                                    </button>
                                </div>
                            )}

                            <div className="space-y-3">
                                {routeForm.stops.map((st, idx) => (
                                    <div key={idx} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800 space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[10px] font-black uppercase text-[#42A5F5]">Stop #{idx + 1}</span>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenPinPicker(idx)}
                                                    className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase inline-flex items-center gap-1 ${
                                                        st.lat && st.lng
                                                            ? 'bg-emerald-100 text-emerald-700'
                                                            : 'bg-blue-100 text-[#1E6FD9]'
                                                    }`}
                                                >
                                                    <MapPin size={12} /> {st.lat && st.lng ? `Pinned (${Number(st.lat).toFixed(3)}, ${Number(st.lng).toFixed(3)})` : 'Pin on Map'}
                                                </button>
                                                {routeForm.stops.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setRouteForm((p) => ({ ...p, stops: p.stops.filter((_, i) => i !== idx) }))}
                                                        className="p-1.5 rounded-lg bg-rose-50 text-rose-500"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                            <input type="text" required placeholder="Stop Name *" value={st.stopName} onChange={(e) => handleStopChange(idx, 'stopName', e.target.value.toUpperCase())} className="sm:col-span-2 p-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase" />
                                            <input type="number" required min="0" placeholder="Fee (₹/mo) *" value={st.monthlyFee} onChange={(e) => handleStopChange(idx, 'monthlyFee', e.target.value)} className="p-2.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-bold" />
                                            <div className="grid grid-cols-2 gap-1.5">
                                                <input type="time" title="Pickup Time" value={st.pickupTime24} onChange={(e) => handleStopChange(idx, 'pickupTime24', e.target.value)} className="p-2 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-[11px] font-bold" />
                                                <input type="time" title="Drop Time" value={st.dropTime24} onChange={(e) => handleStopChange(idx, 'dropTime24', e.target.value)} className="p-2 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-[11px] font-bold" />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <button type="submit" disabled={isSubmitting} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2">
                                <Save size={16} /> {isSubmitting ? 'Saving...' : 'Confirm & Save Route'}
                            </button>
                        </form>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== MODAL 4: STOP MAP PIN PICKER ==================== */}
            <AnimatePresence>
                {pinPicker.open && (
                    <div className="fixed inset-0 z-[260] flex items-center justify-center p-4">
                        <div onClick={() => setPinPicker((p) => ({ ...p, open: false }))} className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm" />
                        <div className="relative z-10 w-full max-w-2xl bg-white dark:bg-[#131C31] rounded-[2.2rem] overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-700">
                            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-sm font-black uppercase">Tap Anywhere on Map to Pin Stop</h3>
                                    <p className="text-[11px] font-bold text-[#42A5F5]">Lat: {pinPicker.lat} • Lng: {pinPicker.lng}</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button type="button" onClick={handleUseMyGpsForPin} className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-600 text-[11px] font-black uppercase flex items-center gap-1">
                                        <Crosshair size={13} /> My GPS
                                    </button>
                                    <button type="button" onClick={() => setPinPicker((p) => ({ ...p, layer: p.layer === 'hybrid' ? 'street' : 'hybrid' }))} className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-black uppercase">
                                        {pinPicker.layer === 'hybrid' ? 'Street' : 'Satellite'}
                                    </button>
                                    <button type="button" onClick={() => setPinPicker((p) => ({ ...p, open: false }))} className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                                </div>
                            </div>

                            <div className="h-[380px] w-full">
                                <MapContainer center={[pinPicker.lat, pinPicker.lng]} zoom={16} maxZoom={22} style={{ height: '100%', width: '100%' }}>
                                    <TileLayer
                                        url={pinPicker.layer === 'hybrid' ? 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}' : 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}'}
                                        maxZoom={22}
                                        maxNativeZoom={20}
                                    />
                                    <Marker position={[pinPicker.lat, pinPicker.lng]} icon={stopPinIcon} />
                                    <MapClickHandler onPick={(lat, lng) => setPinPicker((p) => ({ ...p, lat, lng }))} />
                                    <RecenterPicker lat={pinPicker.lat} lng={pinPicker.lng} />
                                </MapContainer>
                            </div>

                            <div className="p-4 flex justify-end gap-2 bg-slate-50 dark:bg-[#0B1120]">
                                <button type="button" onClick={() => setPinPicker((p) => ({ ...p, open: false }))} className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-black uppercase">Cancel</button>
                                <button type="button" onClick={handleConfirmPin} className="px-6 py-2.5 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase flex items-center gap-1.5">
                                    <Check size={15} /> Save Stop Location
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== MODAL 5: BULK CSV UPLOAD (DRIVERS / BUSES / ROUTES) ==================== */}
            <AnimatePresence>
                {bulkModal.open && (
                    <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                        <div onClick={() => !bulkModal.running && setBulkModal((p) => ({ ...p, open: false }))} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                        <div className="relative z-10 w-full max-w-xl bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]"><FileSpreadsheet size={20} /></div>
                                    <div>
                                        <h3 className="text-base font-black uppercase">Bulk CSV Upload • {bulkModal.type}</h3>
                                        <p className="text-[11px] font-bold text-slate-400">Upload Excel-exported CSV to create dozens of records in seconds</p>
                                    </div>
                                </div>
                                <button disabled={bulkModal.running} onClick={() => setBulkModal((p) => ({ ...p, open: false }))} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleDownloadSampleCsv(bulkModal.type)}
                                    className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 text-xs font-black uppercase flex items-center gap-1.5"
                                >
                                    <Download size={14} /> Download Sample CSV
                                </button>
                                <input ref={csvFileRef} type="file" accept=".csv,text/csv" onChange={handleBulkCsvFileSelect} className="hidden" />
                                <button
                                    type="button"
                                    disabled={bulkModal.running}
                                    onClick={() => csvFileRef.current?.click()}
                                    className="px-4 py-2.5 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase flex items-center gap-1.5"
                                >
                                    <UploadCloud size={14} /> Choose CSV File
                                </button>
                            </div>

                            {bulkModal.rows.length > 0 && (
                                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-2">
                                    <p className="text-xs font-black text-[#1E6FD9] dark:text-[#42A5F5]">
                                        {bulkModal.rows.length} row(s) staged from CSV (showing first 5):
                                    </p>
                                    <div className="space-y-1 max-h-36 overflow-y-auto text-[11px] font-mono text-slate-600 dark:text-slate-300">
                                        {bulkModal.rows.slice(0, 5).map((r, i) => (
                                            <div key={i} className="truncate">{i + 1}. {r.join(' | ')}</div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {bulkModal.running && (
                                <div className="space-y-1.5">
                                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                        <div className="h-full bg-[#42A5F5] transition-all" style={{ width: `${bulkModal.progress}%` }} />
                                    </div>
                                    <p className="text-[11px] font-black text-center text-slate-400">Importing... {bulkModal.progress}%</p>
                                </div>
                            )}

                            {bulkModal.report && (
                                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 space-y-2">
                                    <p className="text-xs font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                        <CheckCircle2 size={15} /> Imported {bulkModal.report.success} successfully!
                                        {bulkModal.report.errors.length > 0 ? ` (${bulkModal.report.errors.length} skipped)` : ''}
                                    </p>
                                    {bulkModal.report.errors.length > 0 && (
                                        <div className="max-h-32 overflow-y-auto text-[11px] font-semibold text-rose-600 space-y-1">
                                            {bulkModal.report.errors.map((err, i) => <p key={i}>• {err}</p>)}
                                        </div>
                                    )}
                                </div>
                            )}

                            <button
                                type="button"
                                disabled={bulkModal.running || bulkModal.rows.length === 0}
                                onClick={runBulkImport}
                                className="w-full py-3.5 rounded-2xl bg-slate-900 dark:bg-[#42A5F5] text-white text-xs font-black uppercase tracking-widest disabled:opacity-40"
                            >
                                {bulkModal.running ? 'Uploading...' : `Import ${bulkModal.rows.length} Record(s)`}
                            </button>
                        </div>
                    </div>
                )}
            </AnimatePresence>

            {/* DELETE CONFIRM */}
            <AnimatePresence>
                {deleteConfirm.show && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4">
                        <div onClick={() => setDeleteConfirm({ show: false, type: '', id: '', name: '' })} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                        <div className="relative z-10 bg-white dark:bg-[#131C31] rounded-[2.2rem] p-7 max-w-sm w-full shadow-2xl text-center space-y-4">
                            <AlertCircle size={40} className="mx-auto text-rose-500" />
                            <h3 className="text-lg font-black uppercase">Delete {deleteConfirm.type}?</h3>
                            <p className="text-xs font-bold text-slate-400">Remove <span className="text-rose-500">{deleteConfirm.name}</span> permanently?</p>
                            <div className="flex gap-3">
                                <button onClick={() => setDeleteConfirm({ show: false, type: '', id: '', name: '' })} className="flex-1 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black uppercase">Cancel</button>
                                <button onClick={executeDelete} disabled={isSubmitting} className="flex-1 py-3 rounded-xl bg-rose-500 text-white text-xs font-black uppercase">Delete</button>
                            </div>
                        </div>
                    </div>
                )}
            </AnimatePresence>

            {msg && <Toast message={msg} onClose={() => setMsg('')} />}
        </div>
    );
};

export default ManageFleet;