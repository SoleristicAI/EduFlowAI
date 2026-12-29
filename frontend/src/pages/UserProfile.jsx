import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    ArrowLeft, User, Phone, Mail, MapPin, Briefcase,
    BookOpen, Fingerprint, Copy, Check, ShieldCheck
} from 'lucide-react';
import { motion } from 'framer-motion';
import API from '../api';
import Loader from '../components/Loader';

const BASE_URL = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace('/api', '')
    : 'https://eduflowai-3a47.onrender.com';

const ROLE_LABELS = {
    student: 'Student',
    teacher: 'Faculty / Teacher',
    coordinator: 'Academic Coordinator',
    finance: 'Finance Officer',
    librarian: 'Chief Librarian',
    transport_incharge: 'Head of Transport',
    driver: 'Bus Driver',
    staff: 'Campus Staff',
    admin: 'School Admin'
};

const getAvatarUrl = (avatar) => {
    if (!avatar) return 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
    if (avatar.startsWith('http')) return avatar;
    return `${BASE_URL}${avatar}`;
};

const UserProfile = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [userProfile, setUserProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        window.scrollTo(0, 0);
        const fetchUserProfile = async () => {
            try {
                const { data } = await API.get(`/users/${id}`);
                setUserProfile(data);
            } catch (error) {
                console.error('Failed to fetch user profile', error);
            } finally {
                setLoading(false);
            }
        };
        fetchUserProfile();
    }, [id]);

    if (loading) return <Loader />;
    if (!userProfile) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F7FB] dark:bg-[#0B1120] p-10">
                <p className="text-lg font-black text-rose-500 uppercase tracking-widest">User Not Found</p>
                <button
                    onClick={() => navigate(-1)}
                    className="mt-4 px-6 py-3 rounded-2xl bg-[#42A5F5] text-white font-black uppercase text-xs tracking-wider"
                >
                    Go Back
                </button>
            </div>
        );
    }

    const role = (userProfile.role || '').toLowerCase();
    const isStudent = role === 'student';
    const isTeacher = ['teacher', 'coordinator'].includes(role);
    const isCustomIdRole = ['librarian', 'transport_incharge', 'driver'].includes(role);
    const roleLabel = ROLE_LABELS[role] || userProfile.role || 'Member';

    // Student -> Roll Number (enrollmentNo), Staff -> Emp ID (employeeId fallback customId)
    const primaryIdLabel = isStudent ? 'Roll No' : 'Emp ID';
    const primaryIdValue = isStudent
        ? (userProfile.enrollmentNo || 'N/A')
        : (userProfile.employeeId || userProfile.customId || 'N/A');

    const handleCopyPrimaryId = () => {
        if (!primaryIdValue || primaryIdValue === 'N/A') return;
        navigator.clipboard?.writeText(primaryIdValue);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] -mt-px font-sans transition-colors duration-300">
            {/* Header */}
            <div className="bg-gradient-to-br from-[#42A5F5] to-[#1E88E5] px-6 pt-10 pb-32 rounded-b-[4rem] shadow-xl relative z-10 overflow-hidden">
                <div className="max-w-5xl mx-auto flex items-center justify-between relative z-20">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-white shadow-sm active:scale-95 transition-all"
                    >
                        <ArrowLeft size={22} />
                    </button>
                    <span className="px-4 py-1.5 rounded-full bg-white/20 border border-white/30 text-white text-[11px] font-black uppercase tracking-widest flex items-center gap-1.5">
                        <ShieldCheck size={14} /> Verified Profile
                    </span>
                </div>
            </div>

            <div className="px-5 md:px-10 -mt-24 relative z-20 max-w-5xl mx-auto pb-20">
                {/* Master Identity Card */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white dark:bg-[#131C31] rounded-[3rem] p-7 md:p-10 shadow-xl border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row gap-8 items-center md:items-start mb-8"
                >
                    <div className="w-36 h-36 md:w-44 md:h-44 rounded-[2rem] bg-slate-100 dark:bg-slate-800 border-4 border-white dark:border-slate-700 shadow-lg overflow-hidden shrink-0">
                        <img
                            src={getAvatarUrl(userProfile.avatar)}
                            alt={userProfile.name}
                            onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                            className="w-full h-full object-cover"
                        />
                    </div>

                    <div className="flex-1 text-center md:text-left min-w-0">
                        <div className="inline-block px-4 py-1.5 bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase tracking-[0.2em] rounded-full mb-3 border border-blue-100 dark:border-blue-500/30">
                            {roleLabel}
                        </div>

                        <h1 className="text-3xl md:text-5xl font-black text-slate-800 dark:text-white capitalize italic mb-3 tracking-tight truncate">
                            {userProfile.name}
                        </h1>

                        {/* Roll No (Student) OR Emp ID (Staff) with Copy Button */}
                        <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 mb-6">
                            <button
                                type="button"
                                onClick={handleCopyPrimaryId}
                                title="Click to copy"
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-100 dark:border-blue-500/30 text-[#42A5F5] font-black text-sm tracking-wider uppercase active:scale-95 transition-all"
                            >
                                <Fingerprint size={17} />
                                <span>{primaryIdLabel}: {primaryIdValue}</span>
                                {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={13} className="opacity-60" />}
                            </button>

                            {isCustomIdRole && userProfile.customId && userProfile.customId !== primaryIdValue && (
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs lowercase">
                                    Login ID: {userProfile.customId}
                                </span>
                            )}
                        </div>

                        <div className="flex flex-wrap justify-center md:justify-start gap-3">
                            {userProfile.email && (
                                <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0B1120] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                                    <Mail size={15} className="text-[#42A5F5] shrink-0" />
                                    <span className="text-sm font-bold text-slate-700 dark:text-slate-300 break-all">
                                        {userProfile.email}
                                    </span>
                                </div>
                            )}

                            {['student', 'teacher', 'coordinator', 'finance'].includes(role) && (
                                <div className="flex items-center gap-2 bg-blue-50/70 dark:bg-blue-500/10 px-4 py-2.5 rounded-xl border border-blue-200 dark:border-blue-500/30">
                                    <Mail size={15} className="text-[#42A5F5] shrink-0" />
                                    <span className="text-sm font-bold text-[#42A5F5] break-all">
                                        {userProfile.registeredEmail || 'Gmail Not Linked'}
                                    </span>
                                </div>
                            )}
                            
                            <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0B1120] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                                <Phone size={15} className="text-emerald-500 shrink-0" />
                                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">
                                    {userProfile.phone ? `+91 ${userProfile.phone}` : 'N/A'}
                                </span>
                            </div>
                        </div>
                    </div>
                </motion.div>

                {/* Detail Grids */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Academic / Professional Details */}
                    <motion.div
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.1 }}
                        className="bg-white dark:bg-[#131C31] rounded-[2.5rem] p-8 shadow-sm border border-slate-200/80 dark:border-slate-800"
                    >
                        <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white flex items-center gap-3 mb-6">
                            {isStudent ? <BookOpen className="text-[#42A5F5]" size={22} /> : <Briefcase className="text-[#42A5F5]" size={22} />}
                            {isStudent ? 'Academic Profile' : 'Professional Record'}
                        </h3>

                        <div className="space-y-4">
                            {isStudent ? (
                                <>
                                    <DetailRow label="Roll / Enrollment Number" value={userProfile.enrollmentNo} />
                                    <DetailRow label="Enrolled Class" value={userProfile.grade ? `Class ${userProfile.grade}` : 'N/A'} />
                                    <DetailRow label="Admission Number" value={userProfile.admissionNo} />
                                </>
                            ) : isTeacher ? (
                                <>
                                    <DetailRow label="Employee ID" value={userProfile.employeeId} />
                                    <DetailRow label="Designation" value={userProfile.designation || roleLabel} />
                                    <DetailRow label="Assigned Class Teacher" value={userProfile.assignedClass ? `Class ${userProfile.assignedClass}` : 'Not Assigned'} />
                                    <DetailRow label="Teaching Subjects" value={userProfile.subjects?.length > 0 ? userProfile.subjects.join(', ') : 'N/A'} />
                                </>
                            ) : (
                                <>
                                    <DetailRow label="Employee ID" value={userProfile.employeeId} />
                                    <DetailRow label="Designation" value={userProfile.designation || roleLabel} />
                                    {isCustomIdRole && (
                                        <DetailRow label="Custom Login ID" value={userProfile.customId} lowercase />
                                    )}
                                    <DetailRow
                                        label="Joined On"
                                        value={userProfile.createdAt ? new Date(userProfile.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A'}
                                    />
                                </>
                            )}
                        </div>
                    </motion.div>

                    {/* Demographics */}
                    <motion.div
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.15 }}
                        className="bg-white dark:bg-[#131C31] rounded-[2.5rem] p-8 shadow-sm border border-slate-200/80 dark:border-slate-800"
                    >
                        <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white flex items-center gap-3 mb-6">
                            <User className="text-emerald-500" size={22} /> Personal Details
                        </h3>
                        <div className="space-y-4">
                            <DetailRow label="Gender" value={userProfile.gender} />
                            <DetailRow
                                label="Date of Birth"
                                value={userProfile.dob ? new Date(userProfile.dob).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A'}
                            />
                            {role !== 'driver' && (
                                <>
                                    <DetailRow label="Religion" value={userProfile.religion} />
                                    <DetailRow label="Father's Name" value={userProfile.fatherName} />
                                    <DetailRow label="Mother's Name" value={userProfile.motherName} />
                                </>
                            )}
                        </div>
                    </motion.div>
                </div>

                {/* Address Node */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="mt-8 bg-white dark:bg-[#131C31] rounded-[2.5rem] p-8 shadow-sm border border-slate-200/80 dark:border-slate-800"
                >
                    <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white flex items-center gap-3 mb-6">
                        <MapPin className="text-amber-500" size={22} /> Residential Address
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="md:col-span-3">
                            <DetailRow label="Full Address" value={userProfile.address?.fullAddress || 'N/A'} />
                        </div>
                        <DetailRow label="District" value={userProfile.address?.district || 'N/A'} />
                        <DetailRow label="State" value={userProfile.address?.state || 'N/A'} />
                        <DetailRow label="Pincode" value={userProfile.address?.pincode || 'N/A'} />
                    </div>
                </motion.div>
            </div>
        </div>
    );
};

const DetailRow = ({ label, value, lowercase = false }) => (
    <div className="flex flex-col border-b border-slate-100 dark:border-slate-800 pb-3 last:border-0 last:pb-0">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">{label}</span>
        <span className={`text-sm font-bold text-slate-700 dark:text-slate-200 ${lowercase ? 'lowercase' : 'uppercase'}`}>
            {value || '---'}
        </span>
    </div>
);

export default UserProfile;