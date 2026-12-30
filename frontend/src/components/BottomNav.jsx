import React, { useState } from 'react';
import { Home, Megaphone, School, QrCode, X, MapPin, Phone, ShieldCheck, User as UserIcon } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';

const STAFF_SCANNER_ROLES = ['teacher', 'coordinator', 'finance', 'transport_incharge', 'driver', 'librarian', 'staff'];

const getHomePath = (role) => {
  switch (role) {
    case 'finance': return '/finance/dashboard';
    case 'transport_incharge': return '/transport/dashboard';
    case 'driver': return '/driver/home';
    case 'librarian': return '/librarian/dashboard';
    case 'coordinator': return '/coordinator/dashboard';
    default: return '/dashboard';
  }
};

const BottomNav = () => {
  const navigate = useNavigate();
  const [showSchoolModal, setShowSchoolModal] = useState(false);

  const user = JSON.parse(localStorage.getItem('user')) || {};
  const role = user.role || 'student';
  const isStaffScanner = STAFF_SCANNER_ROLES.includes(role);
  const homePath = getHomePath(role);

  const schoolName = user.schoolData?.schoolName || 'EduFlowAI Institution';
  const schoolAddress = user.schoolData?.address || 'Digital Campus, Sector 42';
  const schoolContact = user.schoolData?.adminDetails?.mobile || '+91 98765-43210';

  const BASE_URL = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace('/api', '') : 'http://localhost:5000';
  const studentPhoto = user.avatar ? (user.avatar.startsWith('http') ? user.avatar : `${BASE_URL}${user.avatar}`) : null;
  const studentName = user.name || 'Student Name';

  const today = new Date();
  const dobDate = user.dob ? new Date(user.dob) : null;
  const isBirthday = role === 'student' && dobDate && today.getMonth() === dobDate.getMonth() && today.getDate() === dobDate.getDate();

  const handleCenterClick = () => {
    if (isStaffScanner) {
      navigate('/staff/my-attendance?autoScan=1');
    } else {
      setShowSchoolModal(true);
    }
  };

  return (
    <>
      <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200/70 z-40 rounded-t-[1.75rem] shadow-[0_-8px_24px_rgba(15,23,42,0.06)] h-14 flex items-center font-sans italic">
        <div className="w-full max-w-3xl mx-auto px-10 sm:px-14 flex justify-between items-center">
          <NavLink
            to={homePath}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 transition-all ${
                isActive ? (isBirthday ? 'text-rose-500' : 'text-[#42A5F5]') : 'text-slate-400 hover:text-slate-600'
              }`
            }
          >
            <Home size={18} />
            <span className="text-[9px] font-black uppercase tracking-tight">Home</span>
          </NavLink>

          {/* Center Floating Button: Student = School Details | Staff = 1-Tap Scan QR */}
          <div className="relative -top-2 flex flex-col items-center">
            <div onClick={handleCenterClick} className="relative cursor-pointer group">
              <div
                className={`absolute inset-0 rounded-full ${
                  isBirthday ? 'bg-rose-500/40' : 'bg-[#42A5F5]/35'
                } blur-lg group-hover:blur-xl transition-all`}
              />
              <div
                className={`relative ${
                  isBirthday
                    ? 'bg-gradient-to-br from-fuchsia-500 to-rose-500 shadow-[0_8px_18px_rgba(244,63,94,0.35)]'
                    : isStaffScanner
                      ? 'bg-gradient-to-br from-[#42A5F5] to-[#1E6FD9] shadow-[0_8px_18px_rgba(30,111,217,0.4)]'
                      : 'bg-[#42A5F5] shadow-[0_8px_18px_rgba(66,165,245,0.35)]'
                } text-white p-2.5 rounded-full border-[3px] border-white active:scale-90 transition-all`}
              >
                {isStaffScanner ? <QrCode size={20} /> : <School size={20} />}
              </div>
            </div>
            <span className={`mt-0.5 text-[9px] font-black uppercase tracking-widest leading-none ${isStaffScanner ? 'text-[#42A5F5]' : 'text-slate-500'}`}>
              {isStaffScanner ? 'Scan QR' : 'Details'}
            </span>
          </div>

          <NavLink
            to="/notice-feed"
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 transition-all ${
                isActive ? 'text-[#42A5F5]' : 'text-slate-400 hover:text-slate-600'
              }`
            }
          >
            <Megaphone size={18} />
            <span className="text-[9px] font-black uppercase tracking-tight">Feed</span>
          </NavLink>
        </div>
      </div>

      {/* PORTAL MODAL (STUDENT DETAILS) */}
      {createPortal(
        <AnimatePresence>
          {showSchoolModal && (
            <div className="fixed inset-0 z-[999999] flex items-center justify-center p-6 overflow-hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, backdropFilter: 'blur(40px)' }}
                exit={{ opacity: 0 }}
                onClick={() => setShowSchoolModal(false)}
                className="absolute inset-0 bg-slate-950/85"
              />
              <motion.div
                initial={{ scale: 0.5, opacity: 0, y: 100, borderRadius: '100%' }}
                animate={{ scale: 1, opacity: 1, y: 0, borderRadius: '4.5rem', transition: { type: 'spring', damping: 20, stiffness: 100 } }}
                exit={{ scale: 0.5, opacity: 0, y: 200 }}
                className="relative w-full max-w-sm bg-white shadow-[0_60px_150px_rgba(0,0,0,0.8)] flex flex-col items-center p-10 text-center border border-white/40"
              >
                <button
                  onClick={() => setShowSchoolModal(false)}
                  className="absolute top-7 right-7 p-2.5 bg-slate-100/80 text-slate-500 rounded-full hover:bg-rose-500 hover:text-white transition-all active:scale-75 shadow-sm"
                >
                  <X size={20} />
                </button>

                <div className="mb-4 relative">
                  {studentPhoto ? (
                    <img src={studentPhoto} alt="Profile" className="w-40 h-40 rounded-[3.5rem] object-cover shadow-2xl" />
                  ) : (
                    <div className="w-32 h-32 bg-gradient-to-br from-blue-50 to-indigo-100 rounded-[3rem] flex items-center justify-center text-[#42A5F5]">
                      <UserIcon size={64} />
                    </div>
                  )}
                </div>

                <h3 className="text-[18px] font-black text-[#42A5F5] uppercase tracking-wider italic mb-5">{studentName}</h3>

                <div className="w-full space-y-5">
                  <h2 className="text-2xl font-black text-slate-900 italic tracking-tight leading-none uppercase">{schoolName}</h2>
                  <div className="h-1.5 w-14 bg-gradient-to-r from-[#42A5F5] to-indigo-500 mx-auto rounded-full" />

                  <div className="space-y-3 pt-1">
                    <div className="flex items-start gap-3 text-left bg-slate-50 p-4 rounded-3xl border border-slate-100">
                      <div className="p-2 bg-white rounded-xl text-[#42A5F5] shrink-0"><MapPin size={18} /></div>
                      <p className="text-xs font-bold text-slate-500 leading-relaxed italic">{schoolAddress}</p>
                    </div>
                    <div className="flex items-center gap-3 text-left bg-blue-50/50 p-4 rounded-3xl border border-blue-100/50">
                      <div className="p-2 bg-white rounded-xl text-[#42A5F5] shrink-0"><Phone size={18} /></div>
                      <p className="text-sm font-black text-slate-700 tracking-widest">{schoolContact}</p>
                    </div>
                  </div>

                  <div className="pt-4 flex flex-col items-center gap-1 opacity-25">
                    <ShieldCheck size={20} className="text-slate-800" />
                    <p className="text-[9px] font-black uppercase tracking-[0.4em] italic">Institutional Ledger Verified</p>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
};

export default BottomNav;