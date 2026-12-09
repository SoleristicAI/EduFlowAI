import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, UserCheck, FileDown, CheckCircle, Download, Check,
    ClipboardCheck, BadgeCheck, ShieldAlert, Lock, Unlock, ShieldCheck
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Loader from '../../components/Loader';
import Toast from '../../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';
import { generateAdmitCardsBulkPDF } from '../admin/AdminAdmitCard';

const BASE_URL = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace('/api', '')
    : 'https://eduflowai-3a47.onrender.com';

const StudentAdmitCard = ({ user: propUser }) => {
    const navigate = useNavigate();

    const user = useMemo(() => {
        if (propUser && propUser.enrollmentNo) return propUser;
        try {
            return JSON.parse(localStorage.getItem('user') || '{}');
        } catch {
            return propUser || {};
        }
    }, [propUser]);

    const studentPhoto = useMemo(() => {
        if (!user?.avatar) return null;
        if (user.avatar.startsWith('http') || user.avatar.startsWith('data:')) return user.avatar;
        return `${BASE_URL}${user.avatar}`;
    }, [user]);

    const [loading, setLoading] = useState(true);
    const [admitCards, setAdmitCards] = useState([]);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });

    // Views: 'list' | 'vault' | 'success' | 'download' | 'held'
    const [currentView, setCurrentView] = useState('list');
    const [selectedAdmitCard, setSelectedAdmitCard] = useState(null);
    const [authData, setAuthData] = useState({ name: '', phone: '', enrollmentNo: '' });

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    useEffect(() => {
        const fetchMyAdmitCards = async () => {
            try {
                const { data } = await API.get('/admitcard/my-admitcards');
                setAdmitCards(Array.isArray(data) ? data : []);
            } catch (err) {
                triggerToast('Failed to load admit cards.', 'error');
            } finally {
                setLoading(false);
            }
        };
        fetchMyAdmitCards();
    }, []);

    const isVerifiedFor = (acId) => {
        if (!user?.enrollmentNo || !acId) return false;
        return localStorage.getItem(`admitcard_verified_${user.enrollmentNo}_${acId}`) === 'true';
    };

    const handleSelectCard = (ac) => {
        setSelectedAdmitCard(ac);
        if (ac.isHeld) {
            setCurrentView('held');
            return;
        }
        if (isVerifiedFor(ac._id)) {
            setCurrentView('download');
        } else {
            setAuthData({ name: '', phone: '', enrollmentNo: '' });
            setCurrentView('vault');
        }
    };

    const handleValidationSubmit = (e) => {
        e.preventDefault();
        const nameMatch = authData.name.trim().toLowerCase() === String(user?.name || '').trim().toLowerCase();
        const phoneMatch = authData.phone.replace(/\D/g, '') === String(user?.phone || '').replace(/\D/g, '');
        const enrollMatch = authData.enrollmentNo.trim().toLowerCase() === String(user?.enrollmentNo || '').trim().toLowerCase();

        if (nameMatch && phoneMatch && enrollMatch) {
            localStorage.setItem(`admitcard_verified_${user.enrollmentNo}_${selectedAdmitCard._id}`, 'true');
            setCurrentView('success');
            setTimeout(() => {
                setCurrentView('download');
            }, 1600);
        } else {
            triggerToast('Access Denied! Incorrect Credentials. ⚠️', 'error');
        }
    };

    const handleDownload = () => {
        if (!selectedAdmitCard) return;
        generateAdmitCardsBulkPDF({
            students: [{ ...user, avatar: studentPhoto }],
            datesheet: selectedAdmitCard.datesheetId,
            schoolName: selectedAdmitCard.schoolName,
            schoolLogo: selectedAdmitCard.schoolLogo,
            batch: selectedAdmitCard.batch,
            examType: selectedAdmitCard.examType,
            instructions: selectedAdmitCard.instructions,
            layout: 'standard2'
        });
        triggerToast('Admit Card PDF Downloaded Successfully! ✅', 'success');
    };

    const handleBack = () => {
        if (currentView !== 'list') {
            setCurrentView('list');
            setSelectedAdmitCard(null);
        } else {
            navigate(-1);
        }
    };

    if (loading) return <Loader />;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-24 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden fixed inset-0 overflow-y-auto overscroll-none">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* Header */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-10 md:pt-12 pb-24 rounded-b-[3.5rem] md:rounded-b-[4rem] shadow-lg relative overflow-hidden">
                <div className="max-w-4xl mx-auto relative z-10">
                    <div className="flex justify-between items-center">
                        <button
                            type="button"
                            onClick={handleBack}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shadow-sm"
                        >
                            <ArrowLeft size={22} />
                        </button>
                        <div className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white shadow-sm">
                            <BadgeCheck size={22} />
                        </div>
                    </div>

                    <div className="text-center mt-3">
                        <h1 className="text-3xl md:text-4xl font-black italic tracking-tight capitalize">
                            Admit Card
                        </h1>
                        <p className="text-xs md:text-sm font-black uppercase tracking-[0.2em] text-blue-100 mt-1.5">
                            Examination Hall Ticket
                        </p>
                    </div>
                </div>
            </div>

            <div className="px-4 md:px-10 -mt-12 relative z-20 max-w-4xl mx-auto">
                <AnimatePresence mode="wait">

                    {/* VIEW 1: LIST */}
                    {currentView === 'list' && (
                        <motion.div key="list" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                            {admitCards.length === 0 ? (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2.5rem] p-12 text-center shadow-xl border border-slate-200/80 dark:border-slate-800 max-w-lg mx-auto">
                                    <ClipboardCheck size={56} className="mx-auto text-blue-200 dark:text-slate-700 mb-4" />
                                    <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">
                                        No Admit Cards Issued
                                    </h2>
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-2">
                                        Your examination hall ticket will appear here once issued.
                                    </p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                    {admitCards.map((ac) => {
                                        const unlocked = isVerifiedFor(ac._id);
                                        return (
                                            <motion.div
                                                key={ac._id}
                                                whileHover={{ y: -4 }}
                                                onClick={() => handleSelectCard(ac)}
                                                className={`bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border shadow-lg cursor-pointer transition-all flex flex-col justify-between gap-4 relative overflow-hidden ${
                                                    ac.isHeld
                                                        ? 'border-rose-300 dark:border-rose-500/40'
                                                        : 'border-slate-200/80 dark:border-slate-800 hover:border-emerald-400'
                                                }`}
                                            >
                                                <div className={`absolute top-0 left-0 right-0 h-1.5 ${
                                                    ac.isHeld ? 'bg-rose-500' : 'bg-gradient-to-r from-emerald-400 to-teal-500'
                                                }`} />

                                                <div className="flex items-start justify-between gap-3">
                                                    <div className={`p-3.5 rounded-2xl ${
                                                        ac.isHeld
                                                            ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                            : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                                    }`}>
                                                        {ac.isHeld ? <ShieldAlert size={22} /> : <ClipboardCheck size={22} />}
                                                    </div>

                                                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase flex items-center gap-1 ${
                                                        ac.isHeld
                                                            ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                            : unlocked
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                                                : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                                    }`}>
                                                        {ac.isHeld ? 'On Hold' : unlocked ? <><Unlock size={10} /> Verified</> : <><Lock size={10} /> Verify</>}
                                                    </span>
                                                </div>

                                                <div>
                                                    <h2 className="text-lg font-black text-slate-800 dark:text-white uppercase">
                                                        {ac.examType}
                                                    </h2>
                                                    <p className="text-xs font-bold text-slate-400 uppercase mt-1">
                                                        Batch: {ac.batch}
                                                    </p>
                                                </div>

                                                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-black uppercase tracking-wider">
                                                    {ac.isHeld ? (
                                                        <span className="text-rose-500">Tap to view hold reason</span>
                                                    ) : (
                                                        <span className="text-emerald-600 dark:text-emerald-400">Authenticate &amp; Download</span>
                                                    )}
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </div>
                            )}
                        </motion.div>
                    )}

                    {/* VIEW: ON HOLD NOTICE (Fee Dues or Admin Detention) */}
                    {currentView === 'held' && selectedAdmitCard && (
                        <motion.div
                            key="held"
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="max-w-md mx-auto bg-white dark:bg-[#131C31] rounded-[2.5rem] p-8 shadow-2xl border-2 border-rose-200 dark:border-rose-500/40 text-center space-y-5"
                        >
                            <div className="w-18 h-18 bg-rose-50 dark:bg-rose-500/15 rounded-full flex items-center justify-center mx-auto text-rose-500 p-4">
                                <ShieldAlert size={36} />
                            </div>
                            <div>
                                <span className="px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-500 text-[10px] font-black uppercase tracking-widest">
                                    Hall Ticket Restricted
                                </span>
                                <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase mt-3">
                                    Admit Card On Hold
                                </h2>
                                <p className="text-xs font-bold text-slate-400 uppercase mt-1">
                                    {selectedAdmitCard.examType} ({selectedAdmitCard.batch})
                                </p>
                            </div>
                            <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 leading-relaxed">
                                {selectedAdmitCard.holdReason}
                            </div>
                            <button
                                type="button"
                                onClick={handleBack}
                                className="w-full py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-black uppercase text-xs"
                            >
                                Back to List
                            </button>
                        </motion.div>
                    )}

                    {/* VIEW 2: VAULT VERIFICATION */}
                    {currentView === 'vault' && (
                        <motion.div
                            key="vault"
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="max-w-md mx-auto bg-white dark:bg-[#131C31] rounded-[2.5rem] p-7 shadow-2xl border border-slate-200/80 dark:border-slate-800"
                        >
                            <div className="w-16 h-16 bg-gradient-to-br from-[#42A5F5] to-[#1E6FD9] rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-lg">
                                <UserCheck className="text-white" size={28} />
                            </div>
                            <h2 className="text-xl font-black text-center text-slate-800 dark:text-white uppercase">
                                Verify Identity
                            </h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 text-center mt-1 mb-6">
                                Enter credentials to unlock <strong className="text-[#42A5F5]">{selectedAdmitCard?.examType}</strong>
                            </p>
                            <form onSubmit={handleValidationSubmit} className="space-y-4">
                                <input
                                    type="text"
                                    placeholder="Full Name"
                                    className="w-full bg-slate-50 dark:bg-[#0B1120] p-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5] uppercase"
                                    value={authData.name}
                                    onChange={(e) => setAuthData({ ...authData, name: e.target.value })}
                                    required
                                />
                                <input
                                    type="tel"
                                    placeholder="Registered Phone"
                                    className="w-full bg-slate-50 dark:bg-[#0B1120] p-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5]"
                                    value={authData.phone}
                                    onChange={(e) => setAuthData({ ...authData, phone: e.target.value.replace(/\D/g, '') })}
                                    required
                                />
                                <input
                                    type="text"
                                    placeholder="Enrollment Number"
                                    className="w-full bg-slate-50 dark:bg-[#0B1120] p-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-bold outline-none focus:border-[#42A5F5] uppercase"
                                    value={authData.enrollmentNo}
                                    onChange={(e) => setAuthData({ ...authData, enrollmentNo: e.target.value })}
                                    required
                                />
                                <button
                                    type="submit"
                                    className="w-full py-4 bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white rounded-2xl font-black uppercase tracking-widest text-xs shadow-xl flex items-center justify-center gap-2"
                                >
                                    <ShieldCheck size={16} /> Authenticate
                                </button>
                            </form>
                        </motion.div>
                    )}

                    {/* VIEW 3: SUCCESS */}
                    {currentView === 'success' && (
                        <motion.div
                            key="success"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="max-w-md mx-auto bg-white dark:bg-[#131C31] rounded-[2.5rem] py-16 px-8 shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center text-center"
                        >
                            <div className="w-24 h-24 bg-emerald-50 dark:bg-emerald-500/15 rounded-full flex items-center justify-center border-4 border-emerald-200">
                                <Check size={48} className="text-emerald-500" strokeWidth={3} />
                            </div>
                            <h2 className="text-xl font-black text-emerald-500 mt-6 uppercase tracking-widest">
                                Identity Verified
                            </h2>
                        </motion.div>
                    )}

                    {/* VIEW 4: DOWNLOAD READY */}
                    {currentView === 'download' && selectedAdmitCard && (
                        <motion.div
                            key="download"
                            initial={{ scale: 0.94, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className="max-w-md mx-auto bg-white dark:bg-[#131C31] rounded-[2.5rem] p-8 shadow-2xl border border-slate-200/80 dark:border-slate-800 text-center space-y-6"
                        >
                            <div className="w-20 h-20 bg-blue-50 dark:bg-blue-500/15 rounded-3xl flex items-center justify-center mx-auto relative">
                                <FileDown className="text-[#42A5F5]" size={38} />
                                <div className="absolute -bottom-1.5 -right-1.5 bg-emerald-500 text-white p-1.5 rounded-full border-2 border-white dark:border-[#131C31]">
                                    <CheckCircle size={13} />
                                </div>
                            </div>
                            <div>
                                <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">
                                    Admit Card Ready
                                </h2>
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-1">
                                    {selectedAdmitCard.examType} • {selectedAdmitCard.batch}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={handleDownload}
                                className="w-full py-4 bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white rounded-2xl font-black uppercase tracking-widest text-xs shadow-lg flex items-center justify-center gap-2.5 active:scale-95 transition-all"
                            >
                                <Download size={18} /> Download Hall Ticket PDF
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
};

export default StudentAdmitCard;