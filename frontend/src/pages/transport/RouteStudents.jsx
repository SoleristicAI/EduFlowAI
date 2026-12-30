import React, { useState, useEffect, useMemo } from 'react';
import {
    Search, Map, Users, ArrowLeft, MapPin, IndianRupee, Bus, Phone,
    GraduationCap, Briefcase, Download, Trash2, X, RefreshCw
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import Toast from '../../components/Toast';

const ROLE_LABELS = {
    student: 'Student',
    teacher: 'Teacher',
    coordinator: 'Coordinator',
    finance: 'Finance',
    librarian: 'Librarian',
    staff: 'Staff'
};

const RouteStudents = () => {
    const navigate = useNavigate();
    const [routes, setRoutes] = useState([]);
    const [selectedRoute, setSelectedRoute] = useState(null);
    const [riders, setRiders] = useState([]);
    const [loadingRoutes, setLoadingRoutes] = useState(true);
    const [loadingRiders, setLoadingRiders] = useState(false);

    const [routeSearch, setRouteSearch] = useState('');
    const [riderSearch, setRiderSearch] = useState('');
    const [stopFilter, setStopFilter] = useState('ALL');
    const [roleFilter, setRoleFilter] = useState('ALL'); // ALL | student | staff
    const [activeRider, setActiveRider] = useState(null);
    const [removingId, setRemovingId] = useState('');

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3000);
    };

    const fetchRoutes = async () => {
        setLoadingRoutes(true);
        try {
            const { data } = await api.get('/transport/routes');
            const list = Array.isArray(data) ? data : [];
            setRoutes(list);
            if (list.length > 0 && !selectedRoute) {
                loadRouteRiders(list[0]);
            }
        } catch {
            showToast('Failed to load routes', 'error');
        } finally {
            setLoadingRoutes(false);
        }
    };

    const loadRouteRiders = async (route) => {
        setSelectedRoute(route);
        setStopFilter('ALL');
        setRoleFilter('ALL');
        setRiderSearch('');
        setLoadingRiders(true);
        try {
            const { data } = await api.get(`/transport/routes/${route._id}/students?includeStaff=true`);
            setRiders(Array.isArray(data) ? data : []);
        } catch {
            showToast('Failed to load route riders', 'error');
            setRiders([]);
        } finally {
            setLoadingRiders(false);
        }
    };

    useEffect(() => {
        fetchRoutes();
    }, []);

    const handleRemoveRider = async (rider) => {
        if (!window.confirm(`Remove ${rider.name} from ${selectedRoute?.routeName}?`)) return;
        setRemovingId(rider._id);
        try {
            await api.put(`/transport/remove-student/${rider._id}`);
            setRiders((prev) => prev.filter((r) => r._id !== rider._id));
            if (activeRider?._id === rider._id) setActiveRider(null);
            showToast(`Removed ${rider.name} from bus route`);
            const { data } = await api.get('/transport/routes');
            if (Array.isArray(data)) setRoutes(data);
        } catch {
            showToast('Failed to remove rider', 'error');
        } finally {
            setRemovingId('');
        }
    };

    const filteredRoutes = useMemo(() => {
        const q = routeSearch.toLowerCase().trim();
        return routes.filter((r) =>
            !q || r.routeName?.toLowerCase().includes(q) || r.vehicle?.vehicleNumber?.toLowerCase().includes(q)
        );
    }, [routes, routeSearch]);

    const filteredRiders = useMemo(() => {
        const q = riderSearch.toLowerCase().trim();
        return riders.filter((r) => {
            if (roleFilter === 'student' && r.role !== 'student') return false;
            if (roleFilter === 'staff' && r.role === 'student') return false;
            if (stopFilter !== 'ALL' && r.transportStop?.stopName !== stopFilter) return false;
            if (!q) return true;
            return (
                r.name?.toLowerCase().includes(q) ||
                r.enrollmentNo?.toLowerCase().includes(q) ||
                r.employeeId?.toLowerCase().includes(q) ||
                r.grade?.toLowerCase().includes(q) ||
                r.phone?.includes(q)
            );
        });
    }, [riders, roleFilter, stopFilter, riderSearch]);

    const exportRouteCsv = () => {
        if (!selectedRoute || filteredRiders.length === 0) return;
        const header = 'Name,Role,Class/ID,Phone,Stop,MonthlyFee,Address';
        const lines = filteredRiders.map((r) => {
            const idCol = r.role === 'student' ? `Class ${r.grade || ''} (${r.enrollmentNo || ''})` : `${ROLE_LABELS[r.role] || r.role} (${r.employeeId || ''})`;
            const addr = String(r.address?.fullAddress || '').replace(/"/g, '""');
            return `"${r.name || ''}","${ROLE_LABELS[r.role] || r.role}","${idCol}","${r.phone || ''}","${r.transportStop?.stopName || ''}","${r.transportStop?.price || 0}","${addr}"`;
        });
        const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${selectedRoute.routeName.replace(/\s+/g, '_')}_Boarding_List.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] -mt-px pb-24 font-sans text-slate-800 dark:text-slate-100">
            {toast.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast({ show: false, message: '', type: 'success' })} />}

            {/* HEADER */}
            <div className="bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9] dark:from-[#1E3A8A] dark:to-[#3B82F6] text-white px-5 md:px-10 pt-8 pb-20 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button onClick={() => navigate(-1)} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white">
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">Route Boarding Directory</h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">Students &amp; Staff Roster • Stop Filters • CSV Boarding Sheet</p>
                        </div>
                    </div>

                    {selectedRoute && filteredRiders.length > 0 && (
                        <button
                            onClick={exportRouteCsv}
                            className="px-4 py-2.5 rounded-2xl bg-white text-[#1E6FD9] text-xs font-black uppercase shadow-md flex items-center gap-1.5 self-start sm:self-auto"
                        >
                            <Download size={15} /> Export Boarding CSV
                        </button>
                    )}
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-12 relative z-20">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* LEFT PANE: ROUTES LIST */}
                    <div className="lg:col-span-4 bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3">
                        <div className="relative">
                            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search routes or bus no..."
                                value={routeSearch}
                                onChange={(e) => setRouteSearch(e.target.value)}
                                className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                            />
                        </div>

                        {loadingRoutes ? (
                            <p className="py-10 text-center text-xs font-black text-slate-400 uppercase">Loading Routes...</p>
                        ) : filteredRoutes.length === 0 ? (
                            <p className="py-10 text-center text-xs font-bold text-slate-400">No routes found.</p>
                        ) : (
                            <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-0.5">
                                {filteredRoutes.map((route) => {
                                    const active = selectedRoute?._id === route._id;
                                    const cap = route.vehicle?.seatingCapacity || 0;
                                    const occ = route.occupiedSeats || 0;
                                    return (
                                        <button
                                            key={route._id}
                                            onClick={() => loadRouteRiders(route)}
                                            className={`w-full p-4 rounded-2xl border text-left transition-all space-y-1.5 ${
                                                active
                                                    ? 'bg-blue-50 dark:bg-blue-500/15 border-[#42A5F5] shadow-sm'
                                                    : 'bg-slate-50/70 dark:bg-[#0B1120] border-slate-200/70 dark:border-slate-800 hover:border-blue-200'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-sm font-black uppercase truncate">{route.routeName}</p>
                                                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 text-[10px] font-black text-[#1E6FD9] dark:text-[#42A5F5] shrink-0">
                                                    {occ}{cap > 0 ? `/${cap}` : ''}
                                                </span>
                                            </div>
                                            <p className="text-[11px] font-bold text-slate-400 truncate">
                                                {route.vehicle?.vehicleNumber || 'No Bus'} • {route.stops?.length || 0} Stops
                                            </p>
                                            {route.vehicle?.driver?.name && (
                                                <p className="text-[10px] font-bold text-emerald-600 truncate">
                                                    Driver: {route.vehicle.driver.name} ({route.vehicle.driver.phone})
                                                </p>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* RIGHT PANE: RIDERS TABLE & FILTERS */}
                    <div className="lg:col-span-8 bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
                        {!selectedRoute ? (
                            <div className="py-20 text-center text-xs font-black uppercase text-slate-400">
                                Select a bus route from the left to inspect its roster
                            </div>
                        ) : (
                            <>
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                                    <div>
                                        <h2 className="text-lg font-black uppercase">{selectedRoute.routeName}</h2>
                                        <p className="text-xs font-bold text-slate-400">
                                            {riders.filter((r) => r.role === 'student').length} Students • {riders.filter((r) => r.role !== 'student').length} Staff • Bus {selectedRoute.vehicle?.vehicleNumber || 'Unassigned'}
                                        </p>
                                    </div>
                                    <div className="flex gap-1.5">
                                        {['ALL', 'student', 'staff'].map((rf) => (
                                            <button
                                                key={rf}
                                                onClick={() => setRoleFilter(rf)}
                                                className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase ${
                                                    roleFilter === rf ? 'bg-[#42A5F5] text-white' : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500'
                                                }`}
                                            >
                                                {rf === 'ALL' ? 'All' : rf === 'student' ? 'Students' : 'Staff'}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="flex flex-col sm:flex-row gap-2.5">
                                    <div className="relative flex-1">
                                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            placeholder="Search rider name, class, ID or phone..."
                                            value={riderSearch}
                                            onChange={(e) => setRiderSearch(e.target.value)}
                                            className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                        />
                                    </div>
                                    <select
                                        value={stopFilter}
                                        onChange={(e) => setStopFilter(e.target.value)}
                                        className="px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-black uppercase"
                                    >
                                        <option value="ALL">All Stops ({selectedRoute.stops?.length || 0})</option>
                                        {(selectedRoute.stops || []).map((st, idx) => (
                                            <option key={idx} value={st.stopName}>{st.stopName}</option>
                                        ))}
                                    </select>
                                </div>

                                {loadingRiders ? (
                                    <div className="py-16 text-center text-xs font-black text-slate-400">
                                        <RefreshCw size={22} className="animate-spin mx-auto mb-2 text-[#42A5F5]" />
                                        Loading Boarding List...
                                    </div>
                                ) : filteredRiders.length === 0 ? (
                                    <div className="py-16 text-center text-xs font-black uppercase text-slate-400">
                                        No riders matched this filter.
                                    </div>
                                ) : (
                                    <div className="space-y-2.5 max-h-[58vh] overflow-y-auto pr-0.5">
                                        {filteredRiders.map((r) => {
                                            const isStu = r.role === 'student';
                                            return (
                                                <div
                                                    key={r._id}
                                                    onClick={() => setActiveRider(r)}
                                                    className="cursor-pointer p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] hover:bg-blue-50/50 dark:hover:bg-blue-500/10 border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all"
                                                >
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <img
                                                            src={r.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                                            alt={r.name}
                                                            onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                            className="w-11 h-11 rounded-2xl object-cover shrink-0 bg-slate-200"
                                                        />
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <p className="font-black text-sm capitalize truncate">{r.name}</p>
                                                                <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase ${isStu ? 'bg-blue-100 text-[#1E6FD9]' : 'bg-indigo-100 text-indigo-700'}`}>
                                                                    {isStu ? `Class ${r.grade}` : ROLE_LABELS[r.role] || r.role}
                                                                </span>
                                                            </div>
                                                            <p className="text-[11px] font-bold text-slate-400 truncate">
                                                                {isStu ? r.enrollmentNo : r.employeeId} {r.phone ? `• ${r.phone}` : ''}
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                                        <div className="text-left sm:text-right">
                                                            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase">
                                                                {r.transportStop?.stopName || 'N/A'}
                                                            </span>
                                                            <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                                                                ₹{r.transportStop?.price || 0}/mo
                                                            </p>
                                                        </div>
                                                        <button
                                                            disabled={removingId === r._id}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleRemoveRider(r);
                                                            }}
                                                            className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white"
                                                            title="Revoke Transport"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* RIDER DETAILS MODAL */}
            {activeRider && (
                <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                    <div onClick={() => setActiveRider(null)} className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
                    <div className="relative z-10 bg-white dark:bg-[#131C31] rounded-[2.2rem] p-6 max-w-md w-full border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <img
                                    src={activeRider.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                    alt={activeRider.name}
                                    className="w-14 h-14 rounded-2xl object-cover"
                                />
                                <div>
                                    <h3 className="text-base font-black capitalize">{activeRider.name}</h3>
                                    <p className="text-xs font-bold text-[#42A5F5]">
                                        {activeRider.role === 'student'
                                            ? `Class ${activeRider.grade} • ${activeRider.enrollmentNo}`
                                            : `${ROLE_LABELS[activeRider.role] || activeRider.role} • ${activeRider.employeeId || ''}`}
                                    </p>
                                </div>
                            </div>
                            <button onClick={() => setActiveRider(null)} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"><X size={16} /></button>
                        </div>

                        <div className="space-y-2.5 p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 text-xs font-bold">
                            <p className="flex items-center justify-between"><span className="text-slate-400">Stop:</span><span>{activeRider.transportStop?.stopName || 'N/A'}</span></p>
                            <p className="flex items-center justify-between"><span className="text-slate-400">Stop Rate:</span><span>₹{activeRider.transportStop?.price || 0}/month</span></p>
                            <p className="flex items-center justify-between"><span className="text-slate-400">Phone:</span><a href={`tel:${activeRider.phone}`} className="text-[#42A5F5]">{activeRider.phone || 'N/A'}</a></p>
                            <p className="pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-500">
                                {activeRider.address?.fullAddress || 'Address not registered'}
                            </p>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default RouteStudents;