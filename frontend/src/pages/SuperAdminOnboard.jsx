import React, { useState } from 'react';
import { ArrowLeft, School, UserCheck, CreditCard, Upload, ShieldCheck, MapPin, Hash, Mail, Lock, Phone, Fingerprint, Globe, Award, Calendar, Briefcase } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import Toast from '../components/Toast';

const SuperAdminOnboard = () => {
    const navigate = useNavigate();
    const [msg, setMsg] = useState('');
    const [loading, setLoading] = useState(false);
    const [logoFile, setLogoFile] = useState(null);
    const [showPassword, setShowPassword] = useState(false);
    const [confirmPassword, setConfirmPassword] = useState('');

    const currentYear = new Date().getFullYear();
    const sessionOptions = [0, 1, 2].map((offset) => {
        const startYear = currentYear + offset;
        return `${startYear}-${startYear + 1}`;
    });

    const [formData, setFormData] = useState({
        schoolInfo: {
            schoolName: '', address: '', pincode: '', district: '', state: '',
            affiliationNo: '', udiseCode: '', board: 'CBSE', schoolContact: '',
            establishedYear: '', website: '', logo: ''
        },
        adminInfo: {
            fullName: '', mobile: '', email: '', registeredEmail: '',
            designation: 'Principal', fatherName: 'Institutional Root',
            motherName: 'System Core', gender: 'Other', religion: 'Global'
        },
        subscription: { monthlyFee: 0, totalPaid: 0 },
        tempPassword: '',
        activeSession: sessionOptions[0]
    });

    const handleOnboard = async (e) => {
        e.preventDefault();

        const gmailRegex = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;
        const cleanRegEmail = (formData.adminInfo.registeredEmail || '').trim().toLowerCase();
        if (!gmailRegex.test(cleanRegEmail)) {
            return setMsg('Please enter a valid @gmail.com Registered Email ID for Admin! ⚠️');
        }
        if (formData.adminInfo.mobile.length !== 10) {
            return setMsg('Admin mobile number must be 10 digits! ⚠️');
        }
        if (formData.tempPassword.length < 6) {
            return setMsg('Access password must be at least 6 characters! ⚠️');
        }
        if (formData.tempPassword !== confirmPassword) {
            return setMsg('Access passwords do not match! ⚠️');
        }

        setLoading(true);
        const data = new FormData();
        data.append('schoolInfo', JSON.stringify(formData.schoolInfo));
        data.append('adminInfo', JSON.stringify({
            ...formData.adminInfo,
            email: formData.adminInfo.email.trim().toLowerCase(),
            registeredEmail: cleanRegEmail
        }));
        data.append('subscription', JSON.stringify(formData.subscription));
        data.append('tempPassword', formData.tempPassword);
        data.append('activeSession', formData.activeSession);
        if (logoFile) data.append('logo', logoFile);

        try {
            await API.post('/superadmin/onboard-school', data, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setMsg("Institution integrated successfully! 🚀");
            setTimeout(() => navigate('/superadmin/dashboard'), 2000);
        } catch (err) {
            setMsg(err.response?.data?.message || "Onboarding failed ❌");
        } finally { setLoading(false); }
    };

    return (
        <div className="min-h-screen bg-[#F1F5F9] pb-24 font-sans italic text-slate-800 overflow-x-hidden overscroll-none fixed inset-0 overflow-y-auto">
            {/* Header Section */}
            <div className="bg-indigo-600 text-white px-6 pt-12 pb-24 rounded-b-[4rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-white/5 pointer-events-none"></div>
                <button onClick={() => navigate(-1)} className="bg-white/20 p-3 rounded-2xl mb-8 border border-white/30 text-white hover:bg-white/30 transition-all relative z-10">
                    <ArrowLeft size={24} />
                </button>
                <h1 className="text-4xl font-extrabold tracking-tight relative z-10">School onboarding</h1>
                <p className="text-[16px] font-medium opacity-80 mt-2 relative z-10 italic">Deploying a new school</p>
            </div>

            <form onSubmit={handleOnboard} className="px-6 -mt-12 space-y-8 max-w-3xl mx-auto relative z-20">

                {/* Logo Upload Section */}
                <div className="bg-white p-8 rounded-[3rem] shadow-sm border border-slate-100 space-y-4">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-indigo-100 rounded-lg text-indigo-600">
                            <Upload size={20} />
                        </div>
                        <h3 className="text-[18px] font-bold uppercase tracking-widest text-slate-600">School identity</h3>
                    </div>
                    <div className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-[2.5rem] p-8 bg-slate-50 group hover:border-indigo-400 transition-all cursor-pointer relative">
                        <input type="file" accept="image/*" id="logoUpload" className="absolute inset-0 opacity-0 cursor-pointer" onChange={(e) => setLogoFile(e.target.files[0])} />
                        <div className="flex flex-col items-center gap-3">
                            {logoFile ? (
                                <div className="flex flex-col items-center animate-fadeIn">
                                    {/* 🔥 LIVE PREVIEW DIKHEGA YAHAN 🔥 */}
                                    <img
                                        src={URL.createObjectURL(logoFile)}
                                        alt="Logo Preview"
                                        className="w-24 h-24 object-contain rounded-2xl shadow-sm border border-slate-200 mb-3 bg-white p-1"
                                    />
                                    <span className="text-[14px] font-black italic text-indigo-600 uppercase tracking-widest">
                                        {logoFile.name} Ready!
                                    </span>
                                </div>
                            ) : (
                                <>
                                    <div className="bg-white p-4 rounded-full shadow-md text-slate-400 group-hover:text-indigo-600 transition-all">
                                        <Upload size={28} />
                                    </div>
                                    <p className="text-base font-medium text-slate-500 text-center">Click or drag to upload school logo</p>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* Entity Credentials */}
                <div className="bg-white p-10 rounded-[3rem] shadow-sm border border-slate-100 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-violet-100 rounded-lg text-violet-600">
                            <School size={20} />
                        </div>
                        <h3 className="text-[18px] font-bold uppercase tracking-widest text-slate-600">Details</h3>
                    </div>
                    <div className="space-y-4">
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                            <School size={20} className="text-slate-300 mr-4" />
                            <input type="text" placeholder="School full name" className="bg-transparent font-bold text-lg text-slate-700 outline-none w-full"
                                onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, schoolName: e.target.value } })} required />
                        </div>
                       {/* 1. Full Address Text Area */}
                        <div className="flex items-start bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                            <MapPin size={20} className="text-slate-300 mr-4 mt-1" />
                            <textarea placeholder="House No, Street, Landmark..." className="bg-transparent font-bold text-lg text-slate-700 outline-none w-full h-24 resize-none"
                                onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, address: e.target.value } })} required />
                        </div>
                        
                        {/* 2. Pincode, District, State */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <input type="text" placeholder="6 Digit Pincode" maxLength="6" className="bg-transparent font-bold text-[16px] text-slate-700 outline-none w-full uppercase"
                                    onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, pincode: e.target.value.replace(/\D/g, "") } })} required />
                            </div>
                            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <input type="text" placeholder="District" className="bg-transparent font-bold text-[16px] text-slate-700 outline-none w-full uppercase"
                                    onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, district: e.target.value } })} required />
                            </div>
                            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <input type="text" placeholder="State" className="bg-transparent font-bold text-[16px] text-slate-700 outline-none w-full uppercase"
                                    onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, state: e.target.value } })} required />
                            </div>
                        </div>
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                            <Hash size={20} className="text-slate-300 mr-4" />
                            <input type="text" placeholder="Affiliation or registration number" className="bg-transparent font-bold text-lg text-slate-700 outline-none w-full"
                                onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, affiliationNo: e.target.value } })} required />
                        </div>
                        {/* Board & UDISE / School Code */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <Award size={20} className="text-slate-300 mr-4 shrink-0" />
                                <select
                                    value={formData.schoolInfo.board}
                                    onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, board: e.target.value } })}
                                    className="bg-transparent font-bold text-lg text-slate-700 outline-none w-full"
                                    required
                                >
                                    <option value="CBSE">CBSE Board</option>
                                    <option value="ICSE">ICSE / ISC Board</option>
                                    <option value="State Board">State Board</option>
                                    <option value="IB">IB Board</option>
                                    <option value="IGCSE">Cambridge (IGCSE)</option>
                                    <option value="Other">Other</option>
                                </select>
                            </div>
                            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <ShieldCheck size={20} className="text-slate-300 mr-4 shrink-0" />
                                <input
                                    type="text"
                                    placeholder="UDISE+ / School Code *"
                                    className="bg-transparent font-bold text-lg text-slate-700 outline-none w-full uppercase"
                                    onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, udiseCode: e.target.value } })}
                                    required
                                />
                            </div>
                        </div>

                        {/* Official School Helpline & Active Session */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <Phone size={20} className="text-slate-300 mr-4 shrink-0" />
                                <input
                                    type="text"
                                    maxLength="12"
                                    placeholder="School Office Phone *"
                                    value={formData.schoolInfo.schoolContact}
                                    className="bg-transparent font-bold text-lg text-slate-700 outline-none w-full"
                                    onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, schoolContact: e.target.value.replace(/\D/g, '') } })}
                                    required
                                />
                            </div>
                            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <Calendar size={20} className="text-slate-300 mr-4 shrink-0" />
                                <select
                                    value={formData.activeSession}
                                    onChange={(e) => setFormData({ ...formData, activeSession: e.target.value })}
                                    className="bg-transparent font-bold text-lg text-slate-700 outline-none w-full"
                                    required
                                >
                                    {sessionOptions.map((session, idx) => (
                                        <option key={session} value={session}>
                                            Session {session}{idx === 0 ? ' (Current)' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Optional: Established Year & Website */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <Calendar size={20} className="text-slate-300 mr-4 shrink-0" />
                                <input
                                    type="text"
                                    maxLength="4"
                                    placeholder="Established Year (Optional)"
                                    value={formData.schoolInfo.establishedYear}
                                    className="bg-transparent font-bold text-[16px] text-slate-700 outline-none w-full"
                                    onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, establishedYear: e.target.value.replace(/\D/g, '') } })}
                                />
                            </div>
                            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <Globe size={20} className="text-slate-300 mr-4 shrink-0" />
                                <input
                                    type="text"
                                    placeholder="School Website (Optional)"
                                    className="bg-transparent font-bold text-[16px] text-slate-700 outline-none w-full"
                                    onChange={(e) => setFormData({ ...formData, schoolInfo: { ...formData.schoolInfo, website: e.target.value } })}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Primary Operator Credentials */}
                <div className="bg-white p-10 rounded-[3rem] shadow-sm border border-slate-100 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-emerald-100 rounded-lg text-emerald-600">
                            <UserCheck size={20} />
                        </div>
                        <h3 className="text-[18px] font-bold uppercase tracking-widest text-slate-600">Admin details</h3>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <input
                            type="text"
                            placeholder="Administrator full name *"
                            className="p-5 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-lg text-slate-700 outline-none focus:border-indigo-400"
                            onChange={(e) => setFormData({ ...formData, adminInfo: { ...formData.adminInfo, fullName: e.target.value } })}
                            required
                        />
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl px-4 focus-within:border-indigo-400">
                            <Briefcase size={18} className="text-slate-300 mr-3 shrink-0" />
                            <select
                                value={formData.adminInfo.designation}
                                onChange={(e) => setFormData({ ...formData, adminInfo: { ...formData.adminInfo, designation: e.target.value } })}
                                className="bg-transparent font-bold text-base text-slate-700 outline-none w-full py-5"
                                required
                            >
                                <option value="Principal">Principal</option>
                                <option value="Director">Director</option>
                                <option value="Chairman">Chairman</option>
                                <option value="Manager">Manager</option>
                                <option value="Administrator">Administrator</option>
                            </select>
                        </div>
                        <input
                            type="text"
                            maxLength="10"
                            placeholder="Admin Mobile (10 Digits) *"
                            value={formData.adminInfo.mobile}
                            className="p-5 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-lg text-slate-700 outline-none focus:border-indigo-400"
                            onChange={(e) => setFormData({ ...formData, adminInfo: { ...formData.adminInfo, mobile: e.target.value.replace(/\D/g, '') } })}
                            required
                        />
                    </div>

                    {/* Admin Login ID + Registered Gmail ID */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-black text-slate-400 uppercase tracking-widest ml-2">Admin Login ID *</label>
                            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                                <Fingerprint size={20} className="text-slate-300 mr-3 shrink-0" />
                                <input
                                    type="email"
                                    placeholder="e.g. admin@school.in"
                                    value={formData.adminInfo.email}
                                    className="bg-transparent font-bold text-base text-slate-700 outline-none w-full"
                                    onChange={(e) => setFormData({ ...formData, adminInfo: { ...formData.adminInfo, email: e.target.value.replace(/\s/g, '').toLowerCase() } })}
                                    required
                                />
                            </div>
                            <p className="text-[11px] font-bold text-slate-400 ml-2">Used by Admin to log in to EduFlowAI.</p>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-black text-indigo-500 uppercase tracking-widest ml-2">Registered Email ID (Gmail) *</label>
                            <div className={`flex items-center bg-slate-50 border rounded-2xl p-5 transition-all ${
                                formData.adminInfo.registeredEmail && !/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(formData.adminInfo.registeredEmail)
                                    ? 'border-rose-400 focus-within:border-rose-500'
                                    : 'border-slate-200 focus-within:border-indigo-400'
                            }`}>
                                <Mail size={20} className="text-indigo-400 mr-3 shrink-0" />
                                <input
                                    type="email"
                                    placeholder="e.g. principal.school@gmail.com"
                                    value={formData.adminInfo.registeredEmail}
                                    className="bg-transparent font-bold text-base text-slate-700 outline-none w-full"
                                    onChange={(e) => setFormData({ ...formData, adminInfo: { ...formData.adminInfo, registeredEmail: e.target.value.replace(/\s/g, '').toLowerCase() } })}
                                    required
                                />
                            </div>
                            {formData.adminInfo.registeredEmail && !/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(formData.adminInfo.registeredEmail) ? (
                                <p className="text-[11px] font-black text-rose-500 ml-2">Must be a valid @gmail.com address! ⚠️</p>
                            ) : (
                                <p className="text-[11px] font-bold text-slate-400 ml-2">Password reset OTP will be emailed here.</p>
                            )}
                        </div>
                    </div>

                    {/* Password + Confirm Password */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-5 focus-within:border-indigo-400 transition-all">
                            <Lock size={20} className="text-slate-300 mr-3 shrink-0" />
                            <input
                                type={showPassword ? "text" : "password"}
                                placeholder="Access password (min 6) *"
                                className="bg-transparent font-bold text-base text-slate-700 outline-none w-full"
                                onChange={(e) => setFormData({ ...formData, tempPassword: e.target.value })}
                                required
                            />
                            <button type="button" onClick={() => setShowPassword(!showPassword)} className="ml-2 text-slate-400 hover:text-indigo-500 transition">
                                {showPassword ? "🙈" : "👁️"}
                            </button>
                        </div>

                        <div>
                            <div className={`flex items-center bg-slate-50 border rounded-2xl p-5 transition-all ${
                                confirmPassword && confirmPassword !== formData.tempPassword
                                    ? 'border-rose-400 focus-within:border-rose-500'
                                    : 'border-slate-200 focus-within:border-indigo-400'
                            }`}>
                                <Lock size={20} className="text-slate-300 mr-3 shrink-0" />
                                <input
                                    type={showPassword ? "text" : "password"}
                                    placeholder="Confirm password *"
                                    value={confirmPassword}
                                    className="bg-transparent font-bold text-base text-slate-700 outline-none w-full"
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                />
                            </div>
                            {confirmPassword && confirmPassword !== formData.tempPassword && (
                                <p className="text-[11px] font-black text-rose-500 mt-1 ml-2">Passwords do not match! ⚠️</p>
                            )}
                        </div>
                    </div>
                </div>

                {/* Subscription Details */}
                <div className="bg-white p-10 rounded-[3rem] shadow-sm border border-slate-100 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-amber-100 rounded-lg text-amber-600">
                            <CreditCard size={20} />
                        </div>
                        <h3 className="text-[18px] font-bold uppercase tracking-widest text-slate-600">Credit agreement</h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className="text-[15px] font-bold text-slate-500 ml-2">Monthly charges(₹)</label>
                            <input type="number" placeholder="0.00" className="w-full p-5 bg-slate-50 rounded-2xl border border-slate-200 font-black text-xl text-indigo-600 outline-none"
                                onChange={(e) => setFormData({ ...formData, subscription: { ...formData.subscription, monthlyFee: Number(e.target.value) } })} required />
                        </div>
                        <div className="space-y-2">
                            <label className="text-[15px] font-bold text-slate-500 ml-2">Initial charges(₹)</label>
                            <input type="number" placeholder="0.00" className="w-full p-5 bg-slate-50 rounded-2xl border border-slate-200 font-black text-xl text-slate-700 outline-none"
                                onChange={(e) => setFormData({ ...formData, subscription: { ...formData.subscription, totalPaid: Number(e.target.value) } })} required />
                        </div>
                    </div>
                </div>

                {/* Submit Button */}
                <button type="submit" disabled={loading} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-6 rounded-[2.5rem] font-extrabold text-xl shadow-xl shadow-indigo-100 active:scale-95 transition-all mt-6 uppercase tracking-tight">
                    {loading ? "Initializing core..." : "Activate school hub"}
                </button>
            </form>
            {msg && <Toast message={msg} onClose={() => setMsg('')} />}
        </div>
    );
};

export default SuperAdminOnboard;