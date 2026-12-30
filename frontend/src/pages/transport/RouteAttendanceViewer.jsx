import React, { useState, useEffect, useMemo } from 'react';
import {
    Search, Map, ArrowLeft, CalendarDays, ChevronLeft, ChevronRight,
    CheckCircle2, XCircle, RefreshCw
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';

const RouteAttendanceViewer = () => {
    const navigate = useNavigate();
    const [routes, setRoutes] = useState([]);
    const [selectedRoute, setSelectedRoute] = useState(null);
    const [riders, setRiders] = useState([]);
    const [selectedRider, setSelectedRider] = useState(null);

    const [searchQuery, setSearchQuery] = useState('');
    const [loadingRiders, setLoadingRiders] = useState(false);
    const [attendanceData, setAttendanceData] = useState(null);
    const [currentMonth, setCurrentMonth] = useState(new Date().toISOString().slice(0, 7));

    useEffect(() => {
        api.get('/transport/routes')
            .then(({ data }) => {
                const list = Array.isArray(data) ? data : [];
                setRoutes(list);
                if (list.length > 0) loadRouteRiders(list[0]);
            })
            .catch(() => {});
    }, []);

    useEffect(() => {
        if (selectedRider) fetchAttendance(selectedRider._id, currentMonth);
    }, [selectedRider, currentMonth]);

    const loadRouteRiders = async (route) => {
        setSelectedRoute(route);
        setSelectedRider(null);
        setAttendanceData(null);
        setLoadingRiders(true);
        try {
            const { data } = await api.get(`/transport/routes/${route._id}/students?includeStaff=true`);
            const list = Array.isArray(data) ? data : [];
            setRiders(list);
            if (list.length > 0) setSelectedRider(list[0]);
        } catch {
            setRiders([]);
        } finally {
            setLoadingRiders(false);
        }
    };

    const fetchAttendance = async (riderId, month) => {
        try {
            const { data } = await api.get(`/transport/student-attendance/${riderId}?month=${month}`);
            setAttendanceData(data);
        } catch {
            setAttendanceData({ presentDays: 0, absentDays: 0, history: [] });
        }
    };

    const changeMonth = (delta) => {
        const dt = new Date(`${currentMonth}-01T00:00:00`);
        dt.setMonth(dt.getMonth() + delta);
        setCurrentMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
    };

    const getDayLogs = (day) => {
        if (!attendanceData?.history) return { morning: null, evening: null };
        const [y, m] = currentMonth.split('-');
        const dateStr = `${y}-${m}-${String(day).padStart(2, '0')}`;
        const logs = attendanceData.history.filter((l) => l.date === dateStr);
        return {
            morning: logs.find((l) => l.tripType === 'MORNING')?.status || null,
            evening: logs.find((l) => l.tripType === 'EVENING')?.status || null
        };
    };

    const filteredRiders = useMemo(() => {
        const q = searchQuery.toLowerCase().trim();
        return riders.filter((r) =>
            !q ||
            r.name?.toLowerCase().includes(q) ||
            r.enrollmentNo?.toLowerCase().includes(q) ||
            r.employeeId?.toLowerCase().includes(q) ||
            r.transportStop?.stopName?.toLowerCase().includes(q)
        );
    }, [riders, searchQuery]);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] -mt-px pb-24 font-sans text-slate-800 dark:text-slate-100">
            {/* HEADER */}
            <div className="bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9] dark:from-[#1E3A8A] dark:to-[#3B82F6] text-white px-5 md:px-10 pt-8 pb-20 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button onClick={() => navigate(-1)} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white">
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">Bus Boarding Attendance</h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">Verify Morning Pickup &amp; Evening Drop History per Rider</p>
                        </div>
                    </div>

                    <select
                        value={selectedRoute?._id || ''}
                        onChange={(e) => {
                            const found = routes.find((r) => r._id === e.target.value);
                            if (found) loadRouteRiders(found);
                        }}
                        className="px-4 py-2.5 rounded-2xl bg-white text-[#1E6FD9] text-xs font-black uppercase shadow-md outline-none"
                    >
                        {routes.map((r) => (
                            <option key={r._id} value={r._id}>
                                {r.routeName} ({r.occupiedSeats || 0} Riders)
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-12 relative z-20 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* LEFT: ROUTE RIDERS */}
                <div className="lg:col-span-5 bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3">
                    <div className="relative">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Search student or staff on this route..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                        />
                    </div>

                    {loadingRiders ? (
                        <div className="py-12 text-center text-xs font-black text-slate-400">
                            <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-[#42A5F5]" /> Loading...
                        </div>
                    ) : filteredRiders.length === 0 ? (
                        <p className="py-12 text-center text-xs font-bold text-slate-400">No riders on this route.</p>
                    ) : (
                        <div className="space-y-2 max-h-[62vh] overflow-y-auto pr-0.5">
                            {filteredRiders.map((r) => {
                                const active = selectedRider?._id === r._id;
                                return (
                                    <button
                                        key={r._id}
                                        onClick={() => setSelectedRider(r)}
                                        className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-2.5 transition-all ${
                                            active
                                                ? 'bg-blue-50 dark:bg-blue-500/15 border-[#42A5F5]'
                                                : 'bg-slate-50/70 dark:bg-[#0B1120] border-slate-200/70 dark:border-slate-800 hover:border-blue-200'
                                        }`}
                                    >
                                        <div className="min-w-0">
                                            <p className="font-black text-sm capitalize truncate">{r.name}</p>
                                            <p className="text-[11px] font-bold text-slate-400 truncate">
                                                {r.role === 'student' ? `Class ${r.grade}` : r.role.toUpperCase()} • {r.transportStop?.stopName}
                                            </p>
                                        </div>
                                        <CalendarDays size={16} className={active ? 'text-[#42A5F5]' : 'text-slate-400'} />
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* RIGHT: BOARDING CALENDAR */}
                <div className="lg:col-span-7 bg-white dark:bg-[#131C31] rounded-[2rem] border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-5">
                    {!selectedRider ? (
                        <div className="py-20 text-center text-xs font-black uppercase text-slate-400">
                            Select any student or staff member to view monthly boarding calendar
                        </div>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                                <div>
                                    <h2 className="text-lg font-black capitalize">{selectedRider.name}</h2>
                                    <p className="text-xs font-bold text-[#42A5F5]">
                                        {selectedRoute?.routeName} • {selectedRider.transportStop?.stopName}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button onClick={() => changeMonth(-1)} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"><ChevronLeft size={16} /></button>
                                    <span className="text-xs font-black uppercase px-2">
                                        {new Date(`${currentMonth}-01T00:00:00`).toLocaleString('en-IN', { month: 'long', year: 'numeric' })}
                                    </span>
                                    <button onClick={() => changeMonth(1)} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"><ChevronRight size={16} /></button>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-3">
                                    <CheckCircle2 size={24} className="text-emerald-500" />
                                    <div>
                                        <p className="text-[10px] font-black uppercase text-emerald-600">Boarded Logs</p>
                                        <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400">{attendanceData?.presentDays || 0}</p>
                                    </div>
                                </div>
                                <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center gap-3">
                                    <XCircle size={24} className="text-rose-500" />
                                    <div>
                                        <p className="text-[10px] font-black uppercase text-rose-600">Missed / Absent</p>
                                        <p className="text-2xl font-black text-rose-700 dark:text-rose-400">{attendanceData?.absentDays || 0}</p>
                                    </div>
                                </div>
                            </div>

                            <div>
                                <div className="grid grid-cols-7 gap-2 text-center text-[10px] font-black text-slate-400 uppercase mb-2">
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
                                            const { morning, evening } = getDayLogs(d);
                                            const status = morning || evening;
                                            const cls =
                                                status === 'Present'
                                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                                    : status === 'Absent'
                                                        ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                                                        : 'bg-slate-50 dark:bg-[#0B1120] text-slate-400 border-slate-100 dark:border-slate-800';
                                            cells.push(
                                                <div key={d} className={`aspect-square rounded-2xl border flex flex-col items-center justify-center text-xs font-black ${cls}`}>
                                                    <span>{d}</span>
                                                    {(morning || evening) && (
                                                        <div className="flex gap-1 mt-1">
                                                            {morning && <span className={`w-1.5 h-1.5 rounded-full ${morning === 'Present' ? 'bg-emerald-500' : 'bg-rose-500'}`} title={`Morning: ${morning}`} />}
                                                            {evening && <span className={`w-1.5 h-1.5 rounded-full ${evening === 'Present' ? 'bg-blue-500' : 'bg-amber-500'}`} title={`Evening: ${evening}`} />}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        }
                                        return cells;
                                    })()}
                                </div>
                                <p className="text-[10px] font-bold text-slate-400 mt-3 text-center">
                                    Green Dot = Morning Boarded • Blue Dot = Evening Dropped • Red = Absent
                                </p>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default RouteAttendanceViewer;