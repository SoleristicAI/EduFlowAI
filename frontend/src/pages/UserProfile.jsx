import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, User, Phone, Mail, MapPin, Calendar, Briefcase, BookOpen, Fingerprint } from 'lucide-react';
import { motion } from 'framer-motion';
import API from '../api';
import Loader from '../components/Loader';

const UserProfile = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [userProfile, setUserProfile] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchUserProfile = async () => {
            try {
                // Assuming you have an endpoint to fetch user details by ID
                const { data } = await API.get(`/users/${id}`);
                setUserProfile(data);
            } catch (error) {
                console.error("Failed to fetch user profile", error);
            } finally {
                setLoading(false);
            }
        };
        fetchUserProfile();
    }, [id]);

    if (loading) return <Loader />;
    if (!userProfile) return <div className="text-center p-20 font-bold text-red-500">User Not Found</div>;

    const isStudent = userProfile.role === 'student';

    return (
        <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0F172A] font-sans transition-colors duration-300">
            {/* Header */}
            <div className="bg-[#42A5F5] px-6 pt-12 pb-32 rounded-b-[4rem] shadow-xl relative z-10 overflow-hidden">
                <button onClick={() => navigate(-1)} className="p-3 bg-white/20 border border-white/30 rounded-2xl text-white shadow-sm active:scale-95 transition-all mb-4 relative z-20">
                    <ArrowLeft size={24} />
                </button>
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10 mix-blend-overlay"></div>
            </div>

            <div className="px-5 md:px-10 -mt-24 relative z-20 max-w-5xl mx-auto pb-20">
                {/* Master Identity Card */}
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-white dark:bg-[#1E293B] rounded-[3rem] p-8 md:p-12 shadow-2xl border border-slate-100 dark:border-slate-700 flex flex-col md:flex-row gap-8 items-center md:items-start mb-8">
                    <div className="w-40 h-40 md:w-48 md:h-48 rounded-[2rem] bg-slate-100 dark:bg-slate-800 border-4 border-white dark:border-slate-700 shadow-lg overflow-hidden shrink-0">
                        <img src={userProfile.avatar || "https://cdn-icons-png.flaticon.com/512/149/149071.png"} alt="profile" className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 text-center md:text-left">
                        <div className="inline-block px-4 py-1.5 bg-blue-50 dark:bg-blue-900/30 text-[#42A5F5] text-[10px] font-black uppercase tracking-[0.2em] rounded-full mb-3 border border-blue-100 dark:border-blue-800">
                            {userProfile.role} Node
                        </div>
                        <h1 className="text-4xl md:text-5xl font-black text-slate-800 dark:text-white capitalize italic mb-2 tracking-tight">{userProfile.name}</h1>
                        <p className="text-lg font-bold text-slate-500 dark:text-slate-400 tracking-widest uppercase mb-6 flex items-center justify-center md:justify-start gap-2">
                            <Fingerprint size={18}/> ID: {userProfile.enrollmentNo || userProfile.empId}
                        </p>

                        <div className="flex flex-wrap justify-center md:justify-start gap-4">
                            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                                <Mail size={16} className="text-slate-400" />
                                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">{userProfile.email}</span>
                            </div>
                            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                                <Phone size={16} className="text-slate-400" />
                                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">+91 {userProfile.phone || 'N/A'}</span>
                            </div>
                        </div>
                    </div>
                </motion.div>

                {/* Detail Grids */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Academic / Professional Details */}
                    <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 }} className="bg-white dark:bg-[#1E293B] rounded-[2.5rem] p-8 shadow-xl border border-slate-100 dark:border-slate-700">
                        <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white flex items-center gap-3 mb-6">
                            {isStudent ? <BookOpen className="text-[#42A5F5]" size={24}/> : <Briefcase className="text-[#42A5F5]" size={24}/>}
                            {isStudent ? 'Academic Profile' : 'Professional Record'}
                        </h3>
                        <div className="space-y-4">
                            {isStudent ? (
                                <>
                                    <DetailRow label="Enrolled Class" value={userProfile.grade} />
                                    <DetailRow label="Admission No" value={userProfile.admissionNo} />
                                </>
                            ) : (
                                <>
                                    <DetailRow label="Assigned Class" value={userProfile.assignedClass || 'None'} />
                                    <DetailRow label="Teaching Subjects" value={userProfile.subjects?.join(', ') || 'N/A'} />
                                </>
                            )}
                        </div>
                    </motion.div>

                    {/* Demographics & Demographics */}
                    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 }} className="bg-white dark:bg-[#1E293B] rounded-[2.5rem] p-8 shadow-xl border border-slate-100 dark:border-slate-700">
                        <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white flex items-center gap-3 mb-6">
                            <User className="text-emerald-500" size={24}/> Demographics
                        </h3>
                        <div className="space-y-4">
                            <DetailRow label="Gender" value={userProfile.gender} />
                            <DetailRow label="Religion" value={userProfile.religion} />
                            <DetailRow label="Date of Birth" value={userProfile.dob ? new Date(userProfile.dob).toLocaleDateString('en-GB') : 'N/A'} />
                            <DetailRow label="Father's Name" value={userProfile.fatherName} />
                            <DetailRow label="Mother's Name" value={userProfile.motherName} />
                        </div>
                    </motion.div>
                </div>

                {/* Address Node */}
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="mt-8 bg-white dark:bg-[#1E293B] rounded-[2.5rem] p-8 shadow-xl border border-slate-100 dark:border-slate-700">
                    <h3 className="text-xl font-black italic uppercase text-slate-800 dark:text-white flex items-center gap-3 mb-6">
                        <MapPin className="text-amber-500" size={24}/> Location Node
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

// Reusable Detail Row Component
const DetailRow = ({ label, value }) => (
    <div className="flex flex-col border-b border-slate-100 dark:border-slate-700 pb-3 last:border-0 last:pb-0">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">{label}</span>
        <span className="text-[14px] font-bold text-slate-700 dark:text-slate-300 uppercase">{value || '---'}</span>
    </div>
);

export default UserProfile;