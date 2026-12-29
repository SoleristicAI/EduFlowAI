import React, { useState, useEffect, useRef } from 'react';
import {
    ArrowLeft, UserCircle, Mail, Phone, MapPin, Fingerprint, Camera,
    User, Users, Calendar, ShieldCheck, Heart, Hash, UserCheck, Check,
    UploadCloud, X, Copy, Sparkles, Building2, BookOpen, RefreshCw, Award, Globe
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../api';

const MyAccount = ({ user: propUser }) => {
    const navigate = useNavigate();
    const user = propUser || JSON.parse(localStorage.getItem('user')) || {};
    const isInAdminLayout = user?.role === 'admin';

    const [schoolData, setSchoolData] = useState(null);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const [copiedId, setCopiedId] = useState(false);

    // 🔥 UPGRADED PHOTO UPLOAD MODAL STATES 🔥
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [showLightbox, setShowLightbox] = useState(false);
    const [selectedFile, setSelectedFile] = useState(null);
    const [draftPreview, setDraftPreview] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef(null);

    const BASE_URL = import.meta.env.VITE_API_URL
        ? import.meta.env.VITE_API_URL.replace('/api', '')
        : 'http://localhost:5000';

    const getImageUrl = (path) => {
        if (!path) return null;
        if (path.startsWith('http')) return path;
        return `${BASE_URL}${path}`;
    };

    const [preview, setPreview] = useState(
        user?.avatar ? getImageUrl(user.avatar) : null
    );

    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
    };

    useEffect(() => {
        if (user?.role === 'admin') {
            const fetchSchoolInfo = async () => {
                try {
                    const { data } = await API.get('/school/subscription-status');
                    setSchoolData(data.school);
                } catch (err) {
                    console.error('Institutional Data fetch failed');
                }
            };
            fetchSchoolInfo();
        }
    }, [user?.role]);

    // Cleanup local object URL on unmount or modal close
    useEffect(() => {
        return () => {
            if (draftPreview) URL.revokeObjectURL(draftPreview);
        };
    }, [draftPreview]);

    const validateAndStageFile = (file) => {
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            triggerToast('Please select an image file only (JPG, PNG, WEBP)! 🚫', 'error');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            triggerToast('Image is too large! Max 5MB allowed. ⚠️', 'error');
            return;
        }

        if (draftPreview) URL.revokeObjectURL(draftPreview);
        setSelectedFile(file);
        setDraftPreview(URL.createObjectURL(file));
    };

    const handleFileInputChange = (e) => {
        const file = e.target.files?.[0];
        validateAndStageFile(file);
        e.target.value = '';
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        validateAndStageFile(file);
    };

    const closeUploadModal = () => {
        if (uploading) return;
        if (draftPreview) URL.revokeObjectURL(draftPreview);
        setSelectedFile(null);
        setDraftPreview(null);
        setShowUploadModal(false);
    };

    const handleConfirmUpload = async () => {
        if (!selectedFile) return;

        const formData = new FormData();
        formData.append('avatar', selectedFile);

        setUploading(true);
        try {
            const { data } = await API.put('/auth/update-profile', formData);
            const currentUser = JSON.parse(localStorage.getItem('user')) || {};
            const updatedUser = { ...currentUser, avatar: data.avatar };
            localStorage.setItem('user', JSON.stringify(updatedUser));

            const freshUrl = getImageUrl(data.avatar);
            setPreview(freshUrl);
            closeUploadModal();
            triggerToast('Profile photo updated successfully! ✅', 'success');

            // Sync top navbar avatar cleanly after toast appears
            setTimeout(() => window.location.reload(), 1300);
        } catch (err) {
            const errorMsg = err.response?.data?.message || err.message || 'Upload failed! Check network.';
            triggerToast(errorMsg, 'error');
        } finally {
            setUploading(false);
        }
    };

    const handleCopyId = (val) => {
        if (!val) return;
        navigator.clipboard?.writeText(String(val));
        setCopiedId(true);
        triggerToast(`Copied: ${val}`, 'success');
        setTimeout(() => setCopiedId(false), 2000);
    };

    const formatDate = (date) => {
        if (!date) return 'N/A';
        return new Date(date).toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        });
    };

    const getRoleLabel = () => {
        switch (user?.role) {
            case 'admin': return 'Master Admin Authorized';
            case 'superadmin': return 'Super Admin';
            case 'student': return `Class ${user.grade || 'N/A'}`;
            case 'coordinator': return user?.designation || 'Academic Coordinator';
            case 'transport_incharge': return 'Head of Transport';
            case 'librarian': return 'Chief Librarian';
            case 'finance': return 'Finance Officer';
            case 'driver': return 'Bus Driver';
            default: return 'Faculty Member';
        }
    };

    const primaryIdCode =
        user?.role === 'admin'
            ? (schoolData?.affiliationNo || user?.schoolData?.affiliationNo || null)
            : user?.role === 'student'
                ? user?.enrollmentNo
                : (user?.employeeId || user?.customId || null);

    const fullAddressStr = user?.role === 'admin'
        ? [
            schoolData?.address || user?.address?.fullAddress,
            [schoolData?.district || user?.address?.district, schoolData?.state || user?.address?.state].filter(Boolean).join(', '),
            (schoolData?.pincode || user?.address?.pincode) ? `PIN - ${schoolData?.pincode || user?.address?.pincode}` : ''
        ].filter(Boolean).join('\n')
        : [
            user?.address?.fullAddress,
            [user?.address?.district, user?.address?.state].filter(Boolean).join(', '),
            user?.address?.pincode ? `PIN - ${user.address.pincode}` : ''
        ].filter(Boolean).join('\n');

    const InfoTile = ({ icon: Icon, label, value, accent = 'blue', lowercase = false, uppercase = false }) => {
        const accentMap = {
            blue: 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border-blue-100 dark:border-blue-500/20',
            emerald: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500 border-emerald-100 dark:border-emerald-500/20',
            amber: 'bg-amber-50 dark:bg-amber-500/15 text-amber-500 border-amber-100 dark:border-amber-500/20',
            indigo: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500 border-indigo-100 dark:border-indigo-500/20',
            slate: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 border-slate-200 dark:border-slate-700'
        };

        return (
            <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#0B1120]/70 border border-slate-200/70 dark:border-slate-800 flex items-center gap-4 hover:border-[#42A5F5]/50 transition-all">
                <div className={`p-3 rounded-xl border shrink-0 ${accentMap[accent] || accentMap.blue}`}>
                    <Icon size={20} />
                </div>
                <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1.5">
                        {label}
                    </p>
                    <p
                        className={`text-sm font-black text-slate-800 dark:text-white truncate ${lowercase ? 'lowercase' : uppercase ? 'uppercase' : 'capitalize'
                            }`}
                    >
                        {value || 'N/A'}
                    </p>
                </div>
            </div>
        );
    };

    return (
        <div
            className={`min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-24 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30 overscroll-none' : '-mt-px'
                }`}
        >
            {/* ==================== TOAST ==================== */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -60, opacity: 0 }}
                        animate={{ y: 20, opacity: 1 }}
                        exit={{ y: -60, opacity: 0 }}
                        className={`fixed top-0 left-1/2 -translate-x-1/2 z-[9999] px-7 py-3.5 rounded-full font-black text-xs uppercase tracking-wider shadow-2xl flex items-center gap-2.5 ${toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                            }`}
                    >
                        {toast.type === 'success' ? <Check size={16} /> : <ShieldCheck size={16} />}
                        {toast.message}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ==================== CURVED BLUE HEADER ==================== */}
            <div className={`bg-[#42A5F5] text-white px-6 md:px-10 ${isInAdminLayout ? 'pt-8' : 'pt-12'} pb-28 rounded-b-[3.5rem] shadow-lg relative overflow-hidden`}>
                <div className="absolute inset-0 bg-gradient-to-t from-blue-600/30 to-transparent pointer-events-none" />
                <div className="max-w-4xl mx-auto flex items-center justify-between gap-4 relative z-10">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl active:scale-90 border border-white/30 text-white transition-all"
                        >
                            <ArrowLeft size={22} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-4xl font-black italic tracking-tight capitalize">
                                {user?.role === 'admin' ? 'Institutional Profile' : 'My Account'}
                            </h1>
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-blue-100 mt-0.5">
                                {user?.role === 'admin' ? 'School Identity & Operator Credentials' : 'Personal Identity & Contact Details'}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => setShowUploadModal(true)}
                        className="px-4 py-2.5 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/30 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 active:scale-95 transition-all shrink-0"
                    >
                        <Camera size={16} />
                        <span className="hidden sm:inline">Change Photo</span>
                    </button>
                </div>
            </div>

            {/* ==================== MAIN PROFILE CARD ==================== */}
            <div className="max-w-4xl mx-auto px-4 md:px-8 -mt-16 relative z-20 space-y-6">
                <div className="bg-white dark:bg-[#131C31] rounded-[2.5rem] shadow-xl border border-slate-200/80 dark:border-slate-800 p-6 md:p-8">

                    {/* --- AVATAR & IDENTITY HERO --- */}
                    <div className="flex flex-col items-center -mt-20 mb-8">
                        <div className="relative group">
                            <div
                                onClick={() => preview && setShowLightbox(true)}
                                className={`w-32 h-32 md:w-36 md:h-36 bg-white dark:bg-[#1E293B] rounded-full border-[6px] border-white dark:border-[#131C31] shadow-2xl flex items-center justify-center overflow-hidden ${preview ? 'cursor-pointer' : ''
                                    }`}
                            >
                                {preview ? (
                                    <img
                                        src={preview}
                                        alt="profile"
                                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                    />
                                ) : (
                                    <div className="w-full h-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-300 dark:text-slate-600">
                                        <UserCircle size={82} />
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowUploadModal(true)}
                                title="Update Profile Photo"
                                className="absolute bottom-1 right-1 bg-[#42A5F5] hover:bg-blue-600 text-white p-3 rounded-2xl cursor-pointer shadow-lg active:scale-90 transition-all border-4 border-white dark:border-[#131C31]"
                            >
                                <Camera size={17} />
                            </button>
                        </div>

                        <h2 className="text-2xl md:text-3xl font-black text-slate-800 dark:text-white mt-4 italic tracking-tight text-center capitalize">
                            {user?.role === 'admin'
                                ? (schoolData?.schoolName || user?.name || 'School Admin')
                                : (user?.name || 'User')}
                        </h2>

                        {/* Role + ID Pills */}
                        <div className="flex flex-wrap justify-center items-center gap-2 mt-3">
                            <span className="bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border border-blue-100 dark:border-blue-500/25 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                                <Sparkles size={13} /> {getRoleLabel()}
                            </span>

                            {primaryIdCode && (
                                <button
                                    type="button"
                                    onClick={() => handleCopyId(primaryIdCode)}
                                    title="Tap to copy ID"
                                    className="bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-4 py-1.5 rounded-full text-xs font-black tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                >
                                    <span>
                                        {user?.role === 'admin'
                                            ? `Aff: ${primaryIdCode}`
                                            : user?.role === 'student'
                                                ? `Roll No: ${primaryIdCode}`
                                                : `Emp ID: ${primaryIdCode}`}
                                    </span>
                                    {copiedId ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} className="text-slate-400" />}
                                </button>
                            )}

                            {['teacher', 'coordinator'].includes(user?.role) && (
                                <span
                                    className={`px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider border ${user?.assignedClass
                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                                        : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500 border-rose-200 dark:border-rose-500/30'
                                        }`}
                                >
                                    {user?.assignedClass ? `Class Teacher: ${user.assignedClass}` : 'No Assigned Class'}
                                </span>
                            )}

                            {user?.role === 'admin' && schoolData?.activeSession && (
                                <span className="bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider">
                                    Session {schoolData.activeSession}
                                </span>
                            )}
                        </div>
                    </div>

                    {/* --- DETAILS GRID --- */}
                    <div className="space-y-5">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                            <p className="text-xs font-black text-slate-400 uppercase tracking-[0.2em]">
                                {user?.role === 'admin' ? 'Account & Institution Details' : 'Personal & Profile Details'}
                            </p>
                            <button
                                type="button"
                                onClick={() => setShowUploadModal(true)}
                                className="text-[11px] font-black uppercase tracking-wider text-[#42A5F5] hover:underline"
                            >
                                Update Avatar
                            </button>
                        </div>

                        {user?.role === 'admin' ? (
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <InfoTile
                                        icon={Building2}
                                        label="School Name"
                                        value={schoolData?.schoolName || user?.name}
                                        accent="blue"
                                    />
                                    <InfoTile
                                        icon={Hash}
                                        label="Affiliation Number"
                                        value={schoolData?.affiliationNo || user?.schoolData?.affiliationNo}
                                        accent="indigo"
                                        uppercase
                                    />
                                    <InfoTile
                                        icon={Award}
                                        label="Education Board"
                                        value={schoolData?.board || 'CBSE'}
                                        accent="blue"
                                        uppercase
                                    />
                                    <InfoTile
                                        icon={ShieldCheck}
                                        label="UDISE / School Code"
                                        value={schoolData?.udiseCode || 'Not Added'}
                                        accent="slate"
                                        uppercase
                                    />
                                    <InfoTile
                                        icon={UserCheck}
                                        label={schoolData?.adminDetails?.designation || 'Primary Operator'}
                                        value={schoolData?.adminDetails?.fullName || user?.name}
                                        accent="emerald"
                                    />
                                    <InfoTile
                                        icon={Phone}
                                        label="Admin Mobile"
                                        value={schoolData?.adminDetails?.mobile || user?.phone}
                                        accent="amber"
                                    />
                                    <InfoTile
                                        icon={Phone}
                                        label="School Office Helpline"
                                        value={schoolData?.schoolContact || schoolData?.adminDetails?.mobile || user?.phone}
                                        accent="emerald"
                                    />
                                    <InfoTile
                                        icon={Calendar}
                                        label="Established Year"
                                        value={schoolData?.establishedYear || 'N/A'}
                                        accent="amber"
                                    />
                                    <InfoTile
                                        icon={Fingerprint}
                                        label="Admin Login ID"
                                        value={schoolData?.adminDetails?.email || user?.email}
                                        accent="slate"
                                        lowercase
                                    />
                                    <InfoTile
                                        icon={Mail}
                                        label="Registered Email (Gmail)"
                                        value={schoolData?.adminDetails?.registeredEmail || user?.registeredEmail || 'Not Linked Yet'}
                                        accent="blue"
                                        lowercase
                                    />
                                    {schoolData?.website && (
                                        <div className="md:col-span-2">
                                            <InfoTile
                                                icon={Globe}
                                                label="School Website"
                                                value={schoolData.website}
                                                accent="indigo"
                                                lowercase
                                            />
                                        </div>
                                    )}
                                </div>

                                <div className="p-5 rounded-2xl bg-slate-50/80 dark:bg-[#0B1120]/70 border border-slate-200/70 dark:border-slate-800 flex items-start gap-4">
                                    <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-100 dark:border-blue-500/20 text-[#42A5F5] shrink-0">
                                        <MapPin size={20} />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                                            Campus Address
                                        </p>
                                        <p className="text-sm font-bold text-slate-700 dark:text-slate-200 capitalize leading-relaxed whitespace-pre-line">
                                            {fullAddressStr || 'Address not added yet'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {user?.role === 'student' && (
                                        <div className="md:col-span-2">
                                            <InfoTile
                                                icon={Hash}
                                                label="Admission Number"
                                                value={user?.admissionNo || 'Not Logged'}
                                                accent="blue"
                                                uppercase
                                            />
                                        </div>
                                    )}

                                    {user?.role !== 'driver' && (
                                        <>
                                            <InfoTile icon={User} label="Father's Name" value={user?.fatherName || 'Unspecified'} accent="slate" />
                                            <InfoTile icon={Heart} label="Mother's Name" value={user?.motherName || 'Unspecified'} accent="slate" />
                                        </>
                                    )}

                                    <InfoTile icon={Calendar} label="Date of Birth" value={formatDate(user?.dob)} accent="amber" uppercase />
                                    <InfoTile icon={Users} label="Gender" value={user?.gender || 'N/A'} accent="indigo" />
                                    <InfoTile icon={Phone} label="Contact Number" value={user?.phone || 'N/A'} accent="emerald" />

                                    {user?.role !== 'driver' && (
                                        <InfoTile icon={ShieldCheck} label="Religion" value={user?.religion || 'N/A'} accent="slate" />
                                    )}

                                    {['student', 'teacher', 'coordinator', 'finance'].includes(user?.role) ? (
                                        <>
                                            <InfoTile icon={Fingerprint} label="Login ID" value={user?.email || 'N/A'} accent="slate" lowercase />
                                            <InfoTile icon={Mail} label="Registered Email (Gmail)" value={user?.registeredEmail || 'Not Linked Yet'} accent="blue" lowercase />
                                        </>
                                    ) : (
                                        <InfoTile icon={Mail} label="Registered Email" value={user?.email || 'N/A'} accent="blue" lowercase />
                                    )}

                                    {['teacher', 'coordinator'].includes(user?.role) && (
                                        <InfoTile
                                            icon={BookOpen}
                                            label="Assigned Subjects"
                                            value={user?.subjects?.length > 0 ? user.subjects.join(', ') : 'No subjects assigned'}
                                            accent="indigo"
                                        />
                                    )}

                                    {['transport_incharge', 'librarian', 'driver'].includes(user?.role) && (
                                        <InfoTile
                                            icon={Fingerprint}
                                            label="Custom Login ID"
                                            value={user?.customId || 'N/A'}
                                            accent="indigo"
                                            lowercase
                                        />
                                    )}
                                </div>

                                <div className="p-5 rounded-2xl bg-slate-50/80 dark:bg-[#0B1120]/70 border border-slate-200/70 dark:border-slate-800 flex items-start gap-4">
                                    <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 shrink-0">
                                        <MapPin size={20} />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                                            Home Address
                                        </p>
                                        <p className="text-sm font-bold text-slate-700 dark:text-slate-200 capitalize leading-relaxed whitespace-pre-line">
                                            {fullAddressStr || 'Address not added yet'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* ==================== UPGRADED PHOTO UPLOAD MODAL (DRAG & DROP + LIVE PREVIEW) ==================== */}
            <AnimatePresence>
                {showUploadModal && (
                    <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={closeUploadModal}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 20, opacity: 0 }}
                            className="relative z-10 w-full max-w-md bg-white dark:bg-[#131C31] rounded-[2.5rem] p-7 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-5"
                        >
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                        <Camera size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800 dark:text-white">
                                            Update Profile Photo
                                        </h3>
                                        <p className="text-[11px] font-bold text-slate-400">
                                            JPG, PNG or WEBP • Max 5MB
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={uploading}
                                    onClick={closeUploadModal}
                                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-500 transition-colors"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleFileInputChange}
                                className="hidden"
                            />

                            {/* Live Preview vs Drag & Drop Picker */}
                            {draftPreview ? (
                                <div className="flex flex-col items-center py-4 space-y-4">
                                    <div className="w-36 h-36 rounded-full border-4 border-[#42A5F5] shadow-xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                                        <img src={draftPreview} alt="New preview" className="w-full h-full object-cover" />
                                    </div>
                                    <div className="text-center">
                                        <p className="text-xs font-black text-slate-700 dark:text-slate-200 truncate max-w-[240px]">
                                            {selectedFile?.name}
                                        </p>
                                        <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                            {((selectedFile?.size || 0) / 1024).toFixed(0)} KB • Ready to upload
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={uploading}
                                        onClick={() => fileInputRef.current?.click()}
                                        className="text-xs font-black uppercase tracking-wider text-[#42A5F5] hover:underline flex items-center gap-1.5"
                                    >
                                        <RefreshCw size={12} /> Choose Different Photo
                                    </button>
                                </div>
                            ) : (
                                <div
                                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                                    onDragLeave={() => setIsDragging(false)}
                                    onDrop={handleDrop}
                                    onClick={() => fileInputRef.current?.click()}
                                    className={`cursor-pointer rounded-3xl border-2 border-dashed p-8 text-center transition-all ${isDragging
                                        ? 'border-[#42A5F5] bg-blue-50/70 dark:bg-blue-500/10 scale-[1.01]'
                                        : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B1120] hover:border-[#42A5F5]'
                                        }`}
                                >
                                    <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] flex items-center justify-center mx-auto mb-4">
                                        <UploadCloud size={30} />
                                    </div>
                                    <p className="text-sm font-black text-slate-700 dark:text-slate-200">
                                        Click to browse or drag photo here
                                    </p>
                                    <p className="text-xs font-semibold text-slate-400 mt-1">
                                        Square photo works best for crisp profile display
                                    </p>
                                </div>
                            )}

                            <div className="flex gap-3 pt-1">
                                <button
                                    type="button"
                                    disabled={uploading}
                                    onClick={closeUploadModal}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs tracking-wider"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={!selectedFile || uploading}
                                    onClick={handleConfirmUpload}
                                    className="flex-[1.6] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 disabled:opacity-40 text-white font-black uppercase text-xs tracking-wider shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                                >
                                    {uploading ? (
                                        <>
                                            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                            <span>Uploading...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Check size={15} />
                                            <span>Save Photo</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== FULL-SIZE AVATAR LIGHTBOX ==================== */}
            <AnimatePresence>
                {showLightbox && preview && (
                    <div
                        onClick={() => setShowLightbox(false)}
                        className="fixed inset-0 z-[250] bg-slate-950/85 backdrop-blur-lg flex items-center justify-center p-6 cursor-pointer"
                    >
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="relative max-w-md w-full"
                        >
                            <button
                                onClick={() => setShowLightbox(false)}
                                className="absolute -top-12 right-0 p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 transition-all"
                            >
                                <X size={20} />
                            </button>
                            <img
                                src={preview}
                                alt="Profile full view"
                                className="w-full max-h-[75vh] object-contain rounded-3xl shadow-2xl border border-white/15"
                            />
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default MyAccount;