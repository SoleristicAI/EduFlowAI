import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertCircle, History, Wallet, User as UserIcon, Calendar, Layers, Zap, CheckCircle, ChevronDown, Bus, ChevronRight } from 'lucide-react';
import API from '../../api';
import Loader from '../../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';

const StudentLedger = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [audit, setAudit] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeSession, setActiveSession] = useState(null);
    const [availableSessions, setAvailableSessions] = useState([]);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);

    useEffect(() => {
        const fetchAudit = async () => {
            try {
                if (!activeSession) {
                    setLoading(true);
                    const sessionRes = await API.get('/users/general/session-info');
                    setActiveSession(sessionRes.data.activeSession);
                    setAvailableSessions(sessionRes.data.allAvailableSessions);

                    const { data } = await API.get(`/fees/audit/${id}?session=${sessionRes.data.activeSession}`);
                    setAudit(data);
                } else {
                    setLoading(true);
                    const { data } = await API.get(`/fees/audit/${id}?session=${activeSession}`);
                    setAudit(data);
                }
            } catch (err) {
                console.error("Ledger decrypt error");
            } finally {
                setLoading(false);
            }
        };
        fetchAudit();
    }, [id, activeSession]);

    if (loading) return <Loader />;

    if (!audit) return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC]">
            <AlertCircle size={50} className="text-rose-400 mb-4 animate-bounce" />
            <p className="text-[15px] font-black uppercase tracking-[0.2em] text-slate-500 italic">Ledger Data Not Found</p>
            <button onClick={() => navigate(-1)} className="mt-6 px-6 py-3 bg-[#42A5F5] text-white rounded-full font-bold italic tracking-wider active:scale-95">Go Back</button>
        </div>
    );

    // StudentLedger.jsx mein ye variables update kar
    const finalRemaining = (audit?.monthlyOutstanding ?? 0) + (audit?.oneTimeOutstanding ?? 0) + (audit?.extraChargesOutstanding ?? 0);
    const isFeesDone = finalRemaining <= 0;
    const statusText = isFeesDone ? "Completed" : "Payment required";
    const structureTotal = audit?.totalExpected || 0;
    const advanceMoney = audit?.advance || 0;

    return (
        <div className="min-h-screen bg-[#F8FAFC] text-slate-800 p-6 font-sans italic pb-24 text-[15px]">
            {/* Header & Session Dropdown */}
            <div className="flex justify-between items-center mb-8 border-l-4 border-[#42A5F5] pl-4">
                <div className="flex items-center gap-5">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white rounded-2xl border border-[#DDE3EA] shadow-md hover:bg-blue-50 transition-all active:scale-90 group"
                    >
                        <ArrowLeft size={24} className="text-[#42A5F5]" />
                    </button>
                    <h1 className="text-3xl font-black italic tracking-tight capitalize">Student ledger</h1>
                </div>

                {/* 🔥 PREMIUM GLASS DROPDOWN 🔥 */}
                <div className="relative mr-4">
                    <button
                        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                        className="flex items-center gap-2 px-5 py-3 bg-white border border-[#DDE3EA] shadow-sm rounded-2xl active:scale-95 transition-all"
                    >
                        <History size={16} className="text-[#42A5F5]" />
                        <span className="text-[14px] font-black tracking-widest text-slate-700">{activeSession || 'Loading...'}</span>
                        <ChevronDown size={16} className={`text-slate-400 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                    </button>

                    <AnimatePresence>
                        {isDropdownOpen && (
                            <motion.div
                                initial={{ opacity: 0, y: -10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                className="absolute top-full mt-2 w-full min-w-[150px] right-0 bg-white rounded-2xl shadow-xl border border-blue-50 overflow-hidden z-[100]"
                            >
                                {availableSessions.map((session) => (
                                    <div
                                        key={session}
                                        onClick={() => {
                                            setActiveSession(session);
                                            setIsDropdownOpen(false);
                                        }}
                                        className={`px-4 py-4 text-center cursor-pointer text-[13px] font-black italic transition-all ${activeSession === session ? 'bg-[#42A5F5] text-white' : 'text-slate-600 hover:bg-blue-50'}`}
                                    >
                                        {session}
                                    </div>
                                ))}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            {/* TOP STATUS BAR */}
            <div className={`p-8 rounded-[3rem] border shadow-sm mb-8 relative overflow-hidden ${isFeesDone ? 'bg-emerald-50 border-emerald-100' : 'bg-rose-50 border-rose-100'}`}>
                <div className="flex justify-between items-start relative z-10 text-left">
                    <div>
                        <h2 className="text-2xl font-black italic tracking-tight text-slate-800 capitalize mb-1">{audit?.student?.name || 'Unknown Student'}</h2>
                        <p className="text-[14px] font-bold text-slate-400 uppercase tracking-widest">
                            Adm No: {audit?.student?.admissionNo || 'N/A'} Class: {audit?.student?.grade || 'N/A'}
                        </p>
                    </div>
                    <div className={`px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-2 shadow-sm ${isFeesDone ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white animate-pulse'}`}>
                        {isFeesDone ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                        {statusText}
                    </div>
                </div>

                {/* --- UPDATED LEDGER STATUS SECTION --- */}
                <div className="space-y-4 mb-8">
                    {/* Box 1: Monthly Dues (Rose/Red) */}
                    <div className="bg-white p-8 rounded-[3rem] border border-[#DDE3EA] shadow-lg relative overflow-hidden">
                        <div className="flex justify-between items-start mb-4">
                            <div>
                                <p className="text-[18px] font-black text-slate-400 uppercase tracking-widest italic">
                                    Monthly Dues
                                </p>
                                <h2 className={`text-5xl font-black tracking-tighter mt-1 ${(audit?.monthlyOutstanding ?? 0) > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                                    ₹{(audit?.monthlyOutstanding ?? 0).toLocaleString()}
                                </h2>
                            </div>
                            <div className={`p-4 rounded-2xl ${(audit?.monthlyOutstanding ?? 0) > 0 ? 'bg-rose-50 text-rose-500' : 'bg-emerald-50 text-emerald-500'}`}>
                                <Calendar size={28} />
                            </div>
                        </div>
                        <p className="text-[14px] font-bold text-slate-600 italic">
                            {(audit?.monthlyOutstanding ?? 0) > 0
                                ? "Includes current month + any unpaid previous months."
                                : "Monthly fees is fully up to date."}
                        </p>
                    </div>

                    {/* Box 2: One-Time Charges (Amber/Yellow) */}
                    <div className="bg-white p-8 rounded-[3rem] border border-[#DDE3EA] shadow-lg relative overflow-hidden">
                        <div className="flex justify-between items-start mb-4">
                            <div>
                                <p className="text-[18px] font-black text-slate-400 uppercase tracking-widest italic">
                                    One-Time Yearly Charges
                                </p>
                                <h2 className={`text-5xl font-black tracking-tighter mt-1 ${(audit?.oneTimeOutstanding ?? 0) > 0 ? 'text-amber-500' : 'text-emerald-500'}`}>
                                    ₹{(audit?.oneTimeOutstanding ?? 0).toLocaleString()}
                                </h2>
                            </div>
                            <div className={`p-4 rounded-2xl ${(audit?.oneTimeOutstanding ?? 0) > 0 ? 'bg-amber-50 text-amber-500' : 'bg-emerald-50 text-emerald-500'}`}>
                                <Zap size={28} />
                            </div>
                        </div>
                        <p className="text-[14px] font-bold text-slate-600 italic">
                            {(audit?.oneTimeOutstanding ?? 0) > 0
                                ? "Fixed annual charges pending for this academic year."
                                : "One-time charges cleared/Zero balance."}
                        </p>
                    </div>

                    {/* Box 3: Extra Charges & Fines */}
                    {((audit?.extraChargesOutstanding ?? 0) > 0 || (audit?.extraChargesList?.length ?? 0) > 0) && (
                        <div className="bg-white p-8 rounded-[3rem] border border-indigo-200 shadow-lg relative overflow-hidden">
                            <div className="flex justify-between items-start mb-4">
                                <div>
                                    <p className="text-[18px] font-black text-indigo-400 uppercase tracking-widest italic">
                                        Extra Charges & Fines
                                    </p>
                                    <h2 className={`text-5xl font-black tracking-tighter mt-1 ${(audit?.extraChargesOutstanding ?? 0) > 0 ? 'text-indigo-600' : 'text-emerald-500'}`}>
                                        ₹{(audit?.extraChargesOutstanding ?? 0).toLocaleString()}
                                    </h2>
                                </div>
                                <div className={`p-4 rounded-2xl ${(audit?.extraChargesOutstanding ?? 0) > 0 ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-500'}`}>
                                    <AlertCircle size={28} />
                                </div>
                            </div>
                            <p className="text-[14px] font-bold text-slate-600 italic">
                                {(audit?.extraChargesOutstanding ?? 0) > 0
                                    ? "Pending ID card, assignment, event, or disciplinary fine charges."
                                    : "All extra charges & fines settled."}
                            </p>
                        </div>
                    )}

                    {/* Advance Credit (Only shows if there is surplus) */}
                    {(audit?.advanceBalance ?? 0) > 0 && (
                        <div className="bg-emerald-500 p-8 rounded-[3rem] text-white shadow-xl flex justify-between items-center">
                            <div>
                                <p className="text-[12px] font-black uppercase tracking-[0.2em] opacity-80">Surplus Credit</p>
                                <p className="text-3xl font-black italic">₹{(audit?.advanceBalance ?? 0).toLocaleString()}</p>
                            </div>
                            <CheckCircle size={32} className="opacity-50" />
                        </div>
                    )}
                </div>
            </div>

            {/* 🔥 STUDENT CONCESSION STATUS & QUICK MANAGE BUTTON 🔥 */}
            <div className="mb-6">
                <button
                    onClick={() => navigate(`/finance/concessions?studentId=${id}`)}
                    className={`w-full p-5 rounded-[2.5rem] border shadow-sm flex items-center justify-between group transition-all active:scale-[0.98] ${
                        audit?.concessionInfo
                            ? 'bg-emerald-50 border-emerald-200 hover:border-emerald-400'
                            : 'bg-white border-[#DDE3EA] hover:border-[#42A5F5]'
                    }`}
                >
                    <div className="flex items-center gap-4">
                        <div className={`p-4 rounded-2xl transition-colors ${
                            audit?.concessionInfo
                                ? 'bg-emerald-500 text-white'
                                : 'bg-blue-50 text-[#42A5F5] group-hover:bg-[#42A5F5] group-hover:text-white'
                        }`}>
                            <Zap size={22} />
                        </div>
                        <div className="text-left">
                            <h3 className="text-[16px] font-black text-slate-800 uppercase italic leading-tight">
                                {audit?.concessionInfo
                                    ? `${audit.concessionInfo.category} Active`
                                    : 'Set Discount / Custom Fee'}
                            </h3>
                            <p className="text-[12px] font-bold text-slate-500 not-italic mt-0.5">
                                {audit?.concessionInfo?.monthly?.isApplied
                                    ? `Monthly: ₹${audit.concessionInfo.monthly.original.toLocaleString()} → ₹${audit.concessionInfo.monthly.final.toLocaleString()}/mo • Tap to edit`
                                    : 'Grant scholarship, % discount, or custom monthly fee for this student'}
                            </p>
                        </div>
                    </div>
                    <div className="p-3 bg-white/80 text-slate-500 rounded-xl group-hover:text-[#42A5F5] transition-colors">
                        <ChevronRight size={20} />
                    </div>
                </button>
            </div>

            <div className="mb-6">
                <button
                    onClick={() => navigate(`/finance/extra-charges?studentId=${id}`)}
                    className="w-full p-5 rounded-[2.5rem] bg-white border border-[#DDE3EA] hover:border-indigo-400 shadow-sm flex items-center justify-between group transition-all active:scale-[0.98]"
                >
                    <div className="flex items-center gap-4">
                        <div className="p-4 rounded-2xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                            <AlertCircle size={22} />
                        </div>
                        <div className="text-left">
                            <h3 className="text-[16px] font-black text-slate-800 uppercase italic leading-tight">
                                Add Extra Charge / Fine
                            </h3>
                            <p className="text-[12px] font-bold text-slate-500 not-italic mt-0.5">
                                {(audit?.extraChargesList?.length ?? 0) > 0
                                    ? `${audit.extraChargesList.length} charge(s) active (₹${(audit.extraChargesTotal || 0).toLocaleString()}) • Tap to add or waive`
                                    : 'Add ID card fee, fine with reason, or project charge to this student'}
                            </p>
                        </div>
                    </div>
                    <div className="p-3 bg-slate-50 text-slate-500 rounded-xl group-hover:text-indigo-600 transition-colors">
                        <ChevronRight size={20} />
                    </div>
                </button>
            </div>
            
            <div className="mb-10">
                <button
                    onClick={() => navigate(`/finance/transport-ledger/${id}`)}
                    className="w-full bg-white p-5 rounded-[2.5rem] border border-[#DDE3EA] shadow-sm flex items-center justify-between group hover:border-amber-400 hover:shadow-md transition-all active:scale-[0.98]"
                >
                    <div className="flex items-center gap-4">
                        <div className="p-4 bg-amber-50 text-amber-500 rounded-2xl group-hover:bg-amber-500 group-hover:text-white transition-colors">
                            <Bus size={24} />
                        </div>
                        <div className="text-left">
                            <h3 className="text-[18px] font-black text-slate-800 uppercase italic leading-tight">Transport Ledger</h3>
                            <p className="text-[13px] font-bold text-slate-400 capitalize">View bus route & pending transport dues</p>
                        </div>
                    </div>
                    <div className="p-3 bg-slate-50 text-slate-300 rounded-xl group-hover:text-amber-500 group-hover:bg-amber-100 transition-colors">
                        <ChevronRight size={20} />
                    </div>
                </button>
            </div>

            {/* --- SPLIT REVIEW COMPONENTS --- */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
                {/* Monthly */}
                <div className="bg-white p-8 rounded-[2.5rem] border border-[#DDE3EA] shadow-sm">
                    <h3 className="text-[16px] font-black text-[#42A5F5] uppercase italic mb-6">Monthly Recurring</h3>
                    {audit?.structureDetails?.monthly.map((item, i) => (
                        <div key={i} className="flex justify-between py-4 border-b border-slate-50 last:border-none">
                            <span className="text-[15px] font-bold text-slate-700 capitalize">{item.label}</span>
                            <span className="text-[15px] font-black text-slate-800">₹{item.amount.toLocaleString()}</span>
                        </div>
                    ))}
                </div>
                {/* One-Time */}
                <div className="bg-white p-8 rounded-[2.5rem] border border-[#DDE3EA] shadow-sm">
                    <h3 className="text-[16px] font-black text-amber-500 uppercase italic mb-6">One-Time Charges</h3>
                    {audit?.structureDetails?.oneTime.map((item, i) => (
                        <div key={i} className="flex justify-between py-4 border-b border-slate-50 last:border-none">
                            <span className="text-[15px] font-bold text-slate-700 capitalize">{item.label}</span>
                            <span className="text-[15px] font-black text-slate-800">₹{item.amount.toLocaleString()}</span>
                        </div>
                    ))}
                </div>
            </div>

            {/* 🔥 EXTRA CHARGES & FINES BREAKDOWN IN LEDGER 🔥 */}
            {audit?.extraChargesList && audit.extraChargesList.length > 0 && (
                <div className="bg-white p-8 rounded-[2.5rem] border border-indigo-100 shadow-sm mb-10">
                    <div className="flex items-center justify-between mb-6">
                        <h3 className="text-[16px] font-black text-indigo-600 uppercase italic">
                            Applied Extra Charges & Fines
                        </h3>
                        <span className="px-3.5 py-1 rounded-full bg-indigo-50 text-indigo-600 text-xs font-black not-italic">
                            Total: ₹{(audit.extraChargesTotal || 0).toLocaleString()}
                        </span>
                    </div>
                    <div className="space-y-3">
                        {audit.extraChargesList.map((item) => (
                            <div key={item._id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-4 border-b border-slate-100 last:border-none">
                                <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-[15px] font-black text-slate-800 capitalize">{item.title}</span>
                                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-black uppercase not-italic">
                                            {item.category}
                                        </span>
                                    </div>
                                    {item.reason && (
                                        <p className="text-[12px] font-semibold text-slate-500 not-italic mt-0.5">
                                            Reason: {item.reason}
                                        </p>
                                    )}
                                    <p className="text-[11px] font-bold text-slate-400 not-italic mt-0.5">
                                        {new Date(item.appliedDate).toLocaleDateString('en-GB')} • By {item.addedByName}
                                    </p>
                                </div>
                                <span className="text-[16px] font-black text-indigo-600">+ ₹{(item.amount || 0).toLocaleString()}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            
            {/* LEDGER ENTRIES */}
            <div className="space-y-6 mt-12">
                <div className="flex items-center gap-3 ml-4 mb-6">
                    <History size={18} className="text-[#42A5F5]" />
                    <h3 className="text-[13px] font-black text-slate-400 capitalize tracking-widest">Verified Transactions</h3>
                </div>

                {audit.history && Object.keys(audit.history).length > 0 ? (
                    Object.entries(audit.history).map(([monthYear, records]) => (
                        <div key={monthYear} className="space-y-5 mb-10">
                            <div className="flex items-center gap-4 px-4">
                                <div className="h-[1px] flex-1 bg-slate-100"></div>
                                <span className="text-[15px] font-black uppercase tracking-[0.3em] text-[#42A5F5]">{monthYear}</span>
                                <div className="h-[1px] flex-1 bg-slate-100"></div>
                            </div>

                            <div className="space-y-4">
                                {records.map((h, idx) => (
                                    <div key={idx} className="bg-white p-6 rounded-[2.5rem] border border-slate-100 flex justify-between items-center group hover:border-[#42A5F5] transition-all shadow-sm">
                                        <div className="flex items-center gap-5">
                                            <div className="bg-slate-50 p-4 rounded-2xl text-[#42A5F5] group-hover:bg-[#42A5F5] group-hover:text-white transition-all">
                                                <Calendar size={20} />
                                            </div>
                                            <div>
                                                <p className="text-[16px] font-black text-slate-700 capitalize italic group-hover:text-[#42A5F5] transition-colors">
                                                    {h.category?.toLowerCase() || 'general fee'}
                                                </p>
                                                <p className="text-[12px] font-bold text-slate-400 capitalize mt-1">
                                                    {new Date(h.date).toLocaleDateString('en-GB')} • {h.mode}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-[18px] font-black text-emerald-500 italic">+ ₹{h.amount.toLocaleString()}</p>
                                            <div className="flex items-center justify-end gap-1 opacity-40">
                                                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
                                                <p className="text-[8px] font-black text-slate-600 uppercase tracking-widest italic">Captured</p>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="text-center py-20 bg-white rounded-[3rem] border border-dashed border-slate-200 mx-4 shadow-sm">
                        <AlertCircle size={40} className="mx-auto mb-4 text-slate-200" />
                        <p className="text-[12px] font-black uppercase tracking-widest text-slate-300 italic">No transactional data logged</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default StudentLedger;