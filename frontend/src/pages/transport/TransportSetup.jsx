import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ArrowLeft, User, Mail, Phone, MapPin, Calendar, Lock,
    ChevronDown, Check, Camera, IdCard, ShieldCheck, PhoneCall,
    Trash2, Edit3, X, Eye, EyeOff, AlertCircle, Heart, Bus,
    RadioReceiver, IndianRupee, Cpu, Copy, RefreshCw, Settings,
    Users, CalendarDays, LocateFixed
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Loader from '../../components/Loader';
import Toast from '../../components/Toast';
import TransportDashboard from './TransportDashboard';

const ROLE_LABELS = {
    teacher: 'Teacher',
    coordinator: 'Coordinator',
    finance: 'Finance',
    librarian: 'Librarian',
    staff: 'Staff'
};

const TransportSetup = () => {
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState('radar'); // 'radar' | 'policy' | 'operator' | 'hardware'
    const [loading, setLoading] = useState(true);
    const [msg, setMsg] = useState('');

    // Operator states
    const [inchargeExists, setInchargeExists] = useState(false);
    const [inchargeData, setInchargeData] = useState(null);
    const [isEditing, setIsEditing] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [avatarFile, setAvatarFile] = useState(null);
    const [avatarPreview, setAvatarPreview] = useState(null);
    const fileInputRef = useRef(null);

    const [formData, setFormData] = useState({
        name: '', email: '', customId: '', password: '', confirmPassword: '',
        phone: '', gender: '', dob: '',
        fatherName: '', motherName: '', religion: '',
        fullAddress: '', district: '', state: '', pincode: ''
    });

    // Staff Transport Policy & Hardware GPS states
    const [policy, setPolicy] = useState({
        staffTransportMode: 'FREE',
        approachingRadiusMeters: 1200,
        hardwareGpsWebhookKey: ''
    });
    const [staffRiders, setStaffRiders] = useState([]);
    const [vehicles, setVehicles] = useState([]);
    const [savingPolicy, setSavingPolicy] = useState(false);
    const [overrideEdits, setOverrideEdits] = useState({}); // staffId -> { mode, customFee }
    const [savingStaffId, setSavingStaffId] = useState('');

    const apiOrigin = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
    const webhookUrl = `${apiOrigin}/transport/hardware-gps/ping`;

    const fetchAll = async () => {
        try {
            setLoading(true);
            const [incRes, polRes, vehRes] = await Promise.all([
                API.get('/users/check-transport-incharge').catch(() => ({ data: { exists: false } })),
                API.get('/transport/settings/policy').catch(() => ({ data: {} })),
                API.get('/transport/vehicles').catch(() => ({ data: [] }))
            ]);

            if (incRes.data?.exists) {
                setInchargeExists(true);
                setInchargeData(incRes.data.incharge);
            } else {
                setInchargeExists(false);
                setInchargeData(null);
            }

            if (polRes.data?.transportSettings) {
                setPolicy(polRes.data.transportSettings);
            }
            const riders = Array.isArray(polRes.data?.staffRiders) ? polRes.data.staffRiders : [];
            setStaffRiders(riders);

            const draftMap = {};
            riders.forEach((s) => {
                draftMap[s._id] = {
                    mode: s.staffTransportFeeOverride?.mode || 'INHERIT',
                    customFee: s.staffTransportFeeOverride?.customFee || 0
                };
            });
            setOverrideEdits(draftMap);
            setVehicles(Array.isArray(vehRes.data) ? vehRes.data : []);
        } catch (err) {
            console.error('Transport command load error:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAll();
    }, []);

    // ==================== POLICY HANDLERS ====================
    const handleSavePolicy = async (updates = {}) => {
        try {
            setSavingPolicy(true);
            const payload = { ...policy, ...updates };
            const { data } = await API.put('/transport/settings/policy', payload);
            if (data.transportSettings) setPolicy(data.transportSettings);
            setMsg(data.message || 'Transport policy saved!');
        } catch (err) {
            setMsg(err.response?.data?.message || 'Failed to save policy');
        } finally {
            setSavingPolicy(false);
        }
    };

    const handleSaveStaffOverride = async (staffId) => {
        const draft = overrideEdits[staffId];
        if (!draft) return;
        try {
            setSavingStaffId(staffId);
            const { data } = await API.put(`/transport/staff-fee-override/${staffId}`, draft);
            setMsg(data.message || 'Staff transport fee updated!');
            fetchAll();
        } catch (err) {
            setMsg(err.response?.data?.message || 'Update failed');
        } finally {
            setSavingStaffId('');
        }
    };

    // ==================== OPERATOR HANDLERS ====================
    const handleImageChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            setAvatarFile(file);
            setAvatarPreview(URL.createObjectURL(file));
        }
    };

    const openEditMode = () => {
        const dobStr = inchargeData?.dob ? new Date(inchargeData.dob).toISOString().split('T')[0] : '';
        setFormData({
            name: inchargeData?.name || '',
            email: inchargeData?.email || '',
            phone: inchargeData?.phone || '',
            gender: inchargeData?.gender || '',
            fatherName: inchargeData?.fatherName || '',
            motherName: inchargeData?.motherName || '',
            religion: inchargeData?.religion || '',
            fullAddress: inchargeData?.address?.fullAddress || '',
            district: inchargeData?.address?.district || '',
            state: inchargeData?.address?.state || '',
            pincode: inchargeData?.address?.pincode || '',
            dob: dobStr,
            customId: '', password: '', confirmPassword: ''
        });
        setAvatarPreview(inchargeData?.avatar || null);
        setAvatarFile(null);
        setIsEditing(true);
    };

    const handleFormSubmit = async (e) => {
        e.preventDefault();
        if (!isEditing) {
            if (formData.password !== formData.confirmPassword) {
                return setMsg('Passwords do not match!');
            }
            if (formData.customId.length < 6 || !formData.customId.includes('@')) {
                return setMsg("Custom ID must be 6+ chars with '@' (e.g. raj@bus)");
            }
        }

        setIsSubmitting(true);
        try {
            const payload = new FormData();
            payload.append('name', formData.name);
            payload.append('email', formData.email.toLowerCase());
            if (!isEditing) {
                payload.append('customId', formData.customId.toLowerCase());
                payload.append('password', formData.password);
            }
            payload.append('phone', formData.phone);
            payload.append('gender', formData.gender);
            if (formData.dob) payload.append('dob', formData.dob);
            payload.append('fatherName', formData.fatherName);
            payload.append('motherName', formData.motherName);
            payload.append('religion', formData.religion);
            payload.append('fullAddress', formData.fullAddress);
            payload.append('district', formData.district);
            payload.append('state', formData.state);
            payload.append('pincode', formData.pincode);
            if (avatarFile) payload.append('avatar', avatarFile);

            if (isEditing) {
                const { data } = await API.put(`/users/update/${inchargeData._id}`, payload, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                setInchargeData(data.user);
                setIsEditing(false);
                setMsg('Operator Profile Updated!');
            } else {
                const { data } = await API.post('/users/add-transport-incharge', payload, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                setInchargeData(data);
                setInchargeExists(true);
                setMsg(`Transport Incharge ${data.name} created!`);
            }
        } catch (error) {
            setMsg(error.response?.data?.message || 'Operation failed.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const executeDelete = async () => {
        setIsSubmitting(true);
        try {
            await API.delete(`/users/delete/${inchargeData._id}`);
            setInchargeData(null);
            setInchargeExists(false);
            setIsEditing(false);
            setShowDeleteModal(false);
            setMsg('Transport Operator deleted!');
        } catch {
            setMsg('Failed to delete operator.');
            setShowDeleteModal(false);
        } finally {
            setIsSubmitting(false);
        }
    };

    if (loading) return <Loader />;

    const assignedStaffCount = staffRiders.filter((s) => s.transportRoute).length;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] -mt-px pb-24 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden">
            {/* CURVED BLUE HEADER */}
            <div className="bg-gradient-to-br from-[#64B5F6] via-[#42A5F5] to-[#1E6FD9] dark:from-[#1E3A8A] dark:to-[#3B82F6] text-white px-5 md:px-10 pt-8 pb-20 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">
                                Admin Transport Command
                            </h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                Live Fleet Radar • Staff Fee Payroll Policy • Operator &amp; Hardware GPS
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            onClick={() => navigate('/transport/manage')}
                            className="px-4 py-2.5 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/25 text-xs font-black uppercase flex items-center gap-1.5"
                        >
                            <Settings size={14} /> Manage Fleet
                        </button>
                        <button
                            onClick={() => navigate('/transport/assign')}
                            className="px-4 py-2.5 rounded-2xl bg-white text-[#1E6FD9] text-xs font-black uppercase flex items-center gap-1.5 shadow-md"
                        >
                            <Users size={14} /> Assign Riders
                        </button>
                    </div>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-12 relative z-20 space-y-5">
                {/* 4-TAB BAR */}
                <div className="bg-white dark:bg-[#131C31] p-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-md flex flex-wrap gap-2">
                    {[
                        { id: 'radar', label: 'Live Fleet Radar', icon: RadioReceiver },
                        { id: 'policy', label: `Staff Fee Policy (${assignedStaffCount})`, icon: IndianRupee },
                        { id: 'operator', label: 'Transport Incharge', icon: ShieldCheck },
                        { id: 'hardware', label: 'Hardware Bus GPS', icon: Cpu }
                    ].map((t) => {
                        const Icon = t.icon;
                        const active = activeTab === t.id;
                        return (
                            <button
                                key={t.id}
                                onClick={() => setActiveTab(t.id)}
                                className={`flex-1 min-w-[155px] py-3 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    active
                                        ? 'bg-[#42A5F5] text-white shadow-md'
                                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                            >
                                <Icon size={15} />
                                <span>{t.label}</span>
                            </button>
                        );
                    })}
                </div>

                {/* ========================================================== */}
                {/* TAB 1: LIVE FLEET RADAR (REUSES FULL TRANSPORT DASHBOARD)  */}
                {/* ========================================================== */}
                {activeTab === 'radar' && (
                    <div className="-mx-4 sm:-mx-6 md:-mx-10">
                        <TransportDashboard />
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 2: ADMIN STAFF TRANSPORT FEE POLICY & PAYROLL SYNC     */}
                {/* ========================================================== */}
                {activeTab === 'policy' && (
                    <div className="space-y-5">
                        <div className="bg-white dark:bg-[#131C31] p-6 rounded-[2.2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                <div>
                                    <h2 className="text-lg font-black text-slate-800 dark:text-white">
                                        School-Wide Staff Transport Fee Policy
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                        Decide whether Teachers &amp; Staff travel Free or Paid. If Paid, their assigned stop fee auto-deducts inside Monthly Payroll!
                                    </p>
                                </div>

                                <div className="flex gap-2 bg-slate-100 dark:bg-[#0B1120] p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 shrink-0">
                                    <button
                                        disabled={savingPolicy}
                                        onClick={() => handleSavePolicy({ staffTransportMode: 'FREE' })}
                                        className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase transition-all ${
                                            policy.staffTransportMode === 'FREE'
                                                ? 'bg-emerald-500 text-white shadow-md'
                                                : 'text-slate-500'
                                        }`}
                                    >
                                        Free for All Staff
                                    </button>
                                    <button
                                        disabled={savingPolicy}
                                        onClick={() => handleSavePolicy({ staffTransportMode: 'PAID' })}
                                        className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase transition-all ${
                                            policy.staffTransportMode === 'PAID'
                                                ? 'bg-[#42A5F5] text-white shadow-md'
                                                : 'text-slate-500'
                                        }`}
                                    >
                                        Paid (Auto Payroll Deduct)
                                    </button>
                                </div>
                            </div>

                            {/* Approaching Alert Radius Selector */}
                            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <p className="text-xs font-black uppercase text-slate-600 dark:text-slate-300">
                                        5-Minute Approaching Stop Alert Radius
                                    </p>
                                    <p className="text-[11px] font-semibold text-slate-400">
                                        Students &amp; Staff receive an automatic in-app alert when bus enters this distance from their stop.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    {[800, 1200, 1800, 2500].map((r) => (
                                        <button
                                            key={r}
                                            disabled={savingPolicy}
                                            onClick={() => handleSavePolicy({ approachingRadiusMeters: r })}
                                            className={`px-3.5 py-2 rounded-xl text-xs font-black ${
                                                policy.approachingRadiusMeters === r
                                                    ? 'bg-indigo-600 text-white'
                                                    : 'bg-slate-100 dark:bg-[#0B1120] text-slate-500'
                                            }`}
                                        >
                                            {(r / 1000).toFixed(1)} km
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Individual Staff Transport Overrides */}
                        <div className="bg-white dark:bg-[#131C31] p-6 rounded-[2.2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-base font-black text-slate-800 dark:text-white">
                                        Per-Staff Transport Fee Override ({assignedStaffCount} Assigned to Bus)
                                    </h3>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Keep "School Default" or override any specific teacher to Free (₹0) or Custom Monthly Amount.
                                    </p>
                                </div>
                                <button
                                    onClick={() => navigate('/transport/assign')}
                                    className="px-4 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-xs font-black uppercase"
                                >
                                    Assign Staff to Bus →
                                </button>
                            </div>

                            {staffRiders.filter((s) => s.transportRoute).length === 0 ? (
                                <div className="p-10 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs font-black uppercase text-slate-400">
                                    No staff members are currently assigned to any bus route. Use "Assign Riders → Staff Tab" to assign them.
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {staffRiders.filter((s) => s.transportRoute).map((st) => {
                                        const draft = overrideEdits[st._id] || { mode: 'INHERIT', customFee: 0 };
                                        const stopPrice = Number(st.transportStop?.price) || 0;
                                        const effectiveFee =
                                            draft.mode === 'FREE'
                                                ? 0
                                                : draft.mode === 'CUSTOM'
                                                    ? Number(draft.customFee) || 0
                                                    : policy.staffTransportMode === 'PAID'
                                                        ? stopPrice
                                                        : 0;

                                        return (
                                            <div
                                                key={st._id}
                                                className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <p className="text-sm font-black text-slate-800 dark:text-white capitalize">{st.name}</p>
                                                        <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-[#1E6FD9] dark:text-[#42A5F5] text-[10px] font-black uppercase">
                                                            {ROLE_LABELS[st.role] || st.role}
                                                        </span>
                                                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black">
                                                            Payroll Cut: ₹{effectiveFee}/mo
                                                        </span>
                                                    </div>
                                                    <p className="text-xs font-bold text-slate-400 mt-1">
                                                        Route: {st.transportRoute?.routeName} • Stop: {st.transportStop?.stopName} (Stop Rate: ₹{stopPrice}/mo)
                                                    </p>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                    <select
                                                        value={draft.mode}
                                                        onChange={(e) => setOverrideEdits((prev) => ({
                                                            ...prev,
                                                            [st._id]: { ...draft, mode: e.target.value }
                                                        }))}
                                                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-black"
                                                    >
                                                        <option value="INHERIT">School Default ({policy.staffTransportMode})</option>
                                                        <option value="FREE">Free (₹0 Exempt)</option>
                                                        <option value="CUSTOM">Custom Rate (₹)</option>
                                                    </select>

                                                    {draft.mode === 'CUSTOM' && (
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            placeholder="₹ / mo"
                                                            value={draft.customFee}
                                                            onChange={(e) => setOverrideEdits((prev) => ({
                                                                ...prev,
                                                                [st._id]: { ...draft, customFee: e.target.value }
                                                            }))}
                                                            className="w-24 px-3 py-2 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-xs font-black"
                                                        />
                                                    )}

                                                    <button
                                                        disabled={savingStaffId === st._id}
                                                        onClick={() => handleSaveStaffOverride(st._id)}
                                                        className="px-4 py-2 rounded-xl bg-[#42A5F5] hover:bg-blue-600 text-white text-xs font-black uppercase"
                                                    >
                                                        {savingStaffId === st._id ? '...' : 'Save'}
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 3: TRANSPORT INCHARGE OPERATOR ACCOUNT                 */}
                {/* ========================================================== */}
                {activeTab === 'operator' && (
                    <div className="max-w-4xl mx-auto">
                        {inchargeExists && !isEditing ? (
                            <div className="bg-white dark:bg-[#131C31] p-8 rounded-[2.5rem] shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-6">
                                <div className="flex flex-col md:flex-row items-center gap-6">
                                    <img
                                        src={inchargeData.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                        alt="Incharge"
                                        className="w-28 h-28 rounded-3xl object-cover border-4 border-blue-50 dark:border-slate-700 shadow-lg"
                                    />
                                    <div className="flex-1 text-center md:text-left">
                                        <h2 className="text-2xl font-black text-slate-800 dark:text-white uppercase">{inchargeData.name}</h2>
                                        <p className="text-[#42A5F5] font-bold text-xs uppercase tracking-widest mt-1">
                                            Head of Transport {inchargeData.employeeId ? `• ${inchargeData.employeeId}` : ''}
                                        </p>
                                        <div className="flex flex-wrap justify-center md:justify-start gap-2.5 mt-3">
                                            <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black">
                                                Login ID: {inchargeData.customId}
                                            </span>
                                            <a
                                                href={`tel:${inchargeData.phone}`}
                                                className="px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 text-xs font-black inline-flex items-center gap-1.5"
                                            >
                                                <PhoneCall size={13} /> {inchargeData.phone || 'N/A'}
                                            </a>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/60 dark:border-slate-800">
                                        <p className="text-[10px] font-black text-slate-400 uppercase">Email</p>
                                        <p className="text-sm font-bold mt-0.5 truncate">{inchargeData.email || 'N/A'}</p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/60 dark:border-slate-800">
                                        <p className="text-[10px] font-black text-slate-400 uppercase">DOB &amp; Gender</p>
                                        <p className="text-sm font-bold mt-0.5">
                                            {inchargeData.dob ? new Date(inchargeData.dob).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A'} • {inchargeData.gender || 'N/A'}
                                        </p>
                                    </div>
                                    <div className="sm:col-span-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/60 dark:border-slate-800">
                                        <p className="text-[10px] font-black text-slate-400 uppercase">Address</p>
                                        <p className="text-sm font-bold mt-0.5">
                                            {[inchargeData.address?.fullAddress, inchargeData.address?.district, inchargeData.address?.state, inchargeData.address?.pincode].filter(Boolean).join(', ') || 'N/A'}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                                    <button onClick={openEditMode} className="flex-1 py-3.5 rounded-2xl bg-slate-900 dark:bg-[#42A5F5] text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2">
                                        <Edit3 size={16} /> Edit Operator Details
                                    </button>
                                    <button onClick={() => setShowDeleteModal(true)} className="flex-1 py-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 border border-rose-200 dark:border-rose-500/30 text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2">
                                        <Trash2 size={16} /> Delete Operator
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <form onSubmit={handleFormSubmit} className="bg-white dark:bg-[#131C31] p-7 rounded-[2.5rem] shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-5 relative">
                                {isEditing && (
                                    <button type="button" onClick={() => setIsEditing(false)} className="absolute top-6 right-6 p-2 rounded-xl bg-slate-100 dark:bg-slate-800">
                                        <X size={18} />
                                    </button>
                                )}
                                <h2 className="text-xl font-black uppercase text-center">
                                    {isEditing ? 'Update Transport Incharge' : 'Assign Transport Incharge'}
                                </h2>

                                <div className="flex flex-col items-center">
                                    <input type="file" accept="image/*" ref={fileInputRef} onChange={handleImageChange} className="hidden" />
                                    <div onClick={() => fileInputRef.current?.click()} className="w-24 h-24 rounded-full bg-blue-50 dark:bg-slate-800 border-2 border-dashed border-[#42A5F5] flex items-center justify-center cursor-pointer overflow-hidden">
                                        {avatarPreview ? <img src={avatarPreview} alt="Preview" className="w-full h-full object-cover" /> : <Camera size={26} className="text-[#42A5F5]" />}
                                    </div>
                                    <span className="text-[10px] font-black uppercase text-[#42A5F5] mt-2">Tap to Upload Photo</span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {!isEditing && (
                                        <input type="text" required placeholder="Custom Login ID (e.g. raj@bus) *" value={formData.customId} onChange={(e) => setFormData({ ...formData, customId: e.target.value.replace(/\s/g, '').toLowerCase() })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    )}
                                    <input type="email" required placeholder="Gmail Address *" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value.toLowerCase() })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    {!isEditing && (
                                        <>
                                            <div className="relative">
                                                <input type={showPassword ? 'text' : 'password'} required placeholder="Password *" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} className="w-full p-3.5 pr-11 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                                                </button>
                                            </div>
                                            <input type={showPassword ? 'text' : 'password'} required placeholder="Confirm Password *" value={formData.confirmPassword} onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                        </>
                                    )}
                                    <input type="text" required placeholder="Full Name *" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    <input type="tel" required placeholder="Mobile Number *" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    <input type="text" placeholder="Father's Name" value={formData.fatherName} onChange={(e) => setFormData({ ...formData, fatherName: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    <input type="text" placeholder="Mother's Name" value={formData.motherName} onChange={(e) => setFormData({ ...formData, motherName: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    <select required value={formData.gender} onChange={(e) => setFormData({ ...formData, gender: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                        <option value="">Select Gender *</option>
                                        <option value="Male">Male</option>
                                        <option value="Female">Female</option>
                                        <option value="Other">Other</option>
                                    </select>
                                    <input type="date" value={formData.dob} onChange={(e) => setFormData({ ...formData, dob: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    <input type="text" placeholder="Full Address" value={formData.fullAddress} onChange={(e) => setFormData({ ...formData, fullAddress: e.target.value })} className="sm:col-span-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    <input type="text" placeholder="District" value={formData.district} onChange={(e) => setFormData({ ...formData, district: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                    <input type="text" placeholder="State" value={formData.state} onChange={(e) => setFormData({ ...formData, state: e.target.value })} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm font-bold" />
                                </div>

                                <button type="submit" disabled={isSubmitting} className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-widest shadow-lg">
                                    {isSubmitting ? 'Saving...' : isEditing ? 'Save Updates' : 'Create Transport Incharge'}
                                </button>
                            </form>
                        )}
                    </div>
                )}

                {/* ========================================================== */}
                {/* TAB 4: DEDICATED HARDWARE BUS GPS TRACKER INTEGRATION      */}
                {/* ========================================================== */}
                {activeTab === 'hardware' && (
                    <div className="space-y-5">
                        <div className="bg-white dark:bg-[#131C31] p-6 rounded-[2.2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <span className="px-3 py-1 rounded-full bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-300 text-[10px] font-black uppercase">
                                        Optional Bus GPS Hardware Bridge
                                    </span>
                                    <h2 className="text-lg font-black text-slate-800 dark:text-white mt-2">
                                        Connect Physical Bus GPS Trackers (Traccar / Millitrack / Teltonika)
                                    </h2>
                                    <p className="text-xs font-semibold text-slate-400 mt-1">
                                        If a school installs physical GPS devices in buses, switch that bus to "Hardware GPS" inside Manage Fleet and configure your GPS server to push pings to the endpoint below. Driver phone GPS automatically disables for Hardware GPS buses.
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-1.5">
                                    <p className="text-[10px] font-black uppercase text-slate-400">Webhook Endpoint (POST)</p>
                                    <div className="flex items-center justify-between gap-2">
                                        <code className="text-xs font-bold text-[#1E6FD9] dark:text-[#42A5F5] break-all">{webhookUrl}</code>
                                        <button
                                            onClick={() => { navigator.clipboard.writeText(webhookUrl); setMsg('Webhook URL copied!'); }}
                                            className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                                        >
                                            <Copy size={14} />
                                        </button>
                                    </div>
                                </div>

                                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 space-y-1.5">
                                    <p className="text-[10px] font-black uppercase text-slate-400">School GPS API Key (Header: x-gps-key)</p>
                                    <div className="flex items-center justify-between gap-2">
                                        <code className="text-xs font-black text-emerald-600 break-all">{policy.hardwareGpsWebhookKey || 'Not generated'}</code>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                                onClick={() => { navigator.clipboard.writeText(policy.hardwareGpsWebhookKey); setMsg('API Key copied!'); }}
                                                className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                            >
                                                <Copy size={14} />
                                            </button>
                                            <button
                                                onClick={() => handleSavePolicy({ regenerateWebhookKey: true })}
                                                className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-200"
                                                title="Regenerate Key"
                                            >
                                                <RefreshCw size={14} />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <pre className="p-4 rounded-2xl bg-slate-900 text-emerald-300 text-xs overflow-x-auto font-mono">
{`POST ${webhookUrl}
Headers: { "x-gps-key": "${policy.hardwareGpsWebhookKey || 'YOUR_KEY'}", "Content-Type": "application/json" }
Body:    { "deviceId": "IMEI_864201", "latitude": 28.9931, "longitude": 77.0151, "speed": 32, "heading": 90 }`}
                            </pre>
                        </div>

                        {/* Bus Tracking Mode Status Table */}
                        <div className="bg-white dark:bg-[#131C31] p-6 rounded-[2.2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-black uppercase text-slate-700 dark:text-white">
                                    Fleet Tracking Mode ({vehicles.length} Buses)
                                </h3>
                                <button
                                    onClick={() => navigate('/transport/manage')}
                                    className="text-xs font-black text-[#42A5F5] hover:underline"
                                >
                                    Configure Buses →
                                </button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {vehicles.map((v) => (
                                    <div key={v._id} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                                        <div>
                                            <p className="text-sm font-black uppercase">{v.vehicleNumber}</p>
                                            <p className="text-[11px] font-bold text-slate-400">
                                                {v.trackingMode === 'HARDWARE_GPS'
                                                    ? `Device ID: ${v.gpsTracker?.deviceId || 'Not Linked'}`
                                                    : `Driver Phone: ${v.driver?.name || 'No Driver'}`}
                                            </p>
                                        </div>
                                        <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                                            v.trackingMode === 'HARDWARE_GPS'
                                                ? 'bg-violet-100 text-violet-700'
                                                : 'bg-blue-100 text-[#1E6FD9]'
                                        }`}>
                                            {v.trackingMode === 'HARDWARE_GPS' ? 'Hardware GPS' : 'Driver Phone'}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* DELETE OPERATOR CONFIRM */}
            <AnimatePresence>
                {showDeleteModal && (
                    <div className="fixed inset-0 z-[200] flex items-center justify-center p-5">
                        <div onClick={() => setShowDeleteModal(false)} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" />
                        <div className="relative z-10 bg-white dark:bg-[#131C31] rounded-[2.5rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <AlertCircle size={42} className="mx-auto text-rose-500 mb-4" />
                            <h3 className="text-xl font-black uppercase">Delete Operator?</h3>
                            <p className="text-xs font-bold text-slate-400 mt-2 mb-6">
                                Permanently revoke access for {inchargeData?.name}?
                            </p>
                            <div className="flex gap-3">
                                <button onClick={() => setShowDeleteModal(false)} className="flex-1 py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-black uppercase">Cancel</button>
                                <button onClick={executeDelete} disabled={isSubmitting} className="flex-1 py-3.5 rounded-2xl bg-rose-500 text-white text-xs font-black uppercase">
                                    {isSubmitting ? 'Deleting...' : 'Confirm Delete'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </AnimatePresence>

            {msg && <Toast message={msg} onClose={() => setMsg('')} />}
        </div>
    );
};

export default TransportSetup;