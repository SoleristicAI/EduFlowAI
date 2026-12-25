import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import Confetti from 'react-confetti';
import {
  Calendar, Clock, CreditCard, Bell, Sun, FileText, TrendingUp, FileSearch,
  ClipboardCheck, Bus, Book, Video, BookOpen, Megaphone, Users, GraduationCap,
  UserPlus, MessageSquare, Bot, ChevronDown, ChevronUp, ClipboardList, Sparkles,
  BarChart3, AlertCircle, ArrowRight, X
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../api';

// Resets automatically on page refresh & changes on every fresh login
let lastFeeAlertToken = null;

const getFeeCacheKey = (u) => {
  const id = u?.enrollmentNo || u?._id;
  return id ? `student_fee_cache_${id}` : null;
};

const readCachedFeeStatus = (u) => {
  const key = getFeeCacheKey(u);
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const StudentHome = ({ user, searchQuery }) => {
  const navigate = useNavigate();

  // --- EXPAND STATE ---
  const [isExpanded, setIsExpanded] = useState(false);

  // --- AI CHAT FLOATING BUTTON POSITION ---
  const [position, setPosition] = useState({
    x: window.innerWidth - 110,
    y: window.innerHeight - 180
  });

  const [unreadERP, setUnreadERP] = useState(0);

  // --- PENDING FEE ALERT STATES ---
  const [feeStatus, setFeeStatus] = useState(() => {
    const cached = readCachedFeeStatus(user);
    return (
      cached || {
        loaded: false,
        academicDue: 0,
        transportDue: 0,
        totalDue: 0,
        pendingMonths: 0,
        hasPendingVerification: false
      }
    );
  });
  const [showFeePopup, setShowFeePopup] = useState(false);

  // --- BIRTHDAY ENGINE STATES ---
  const [bdayData, setBdayData] = useState({ isBirthday: false, wish: '', name: '' });
  const [showBdayModal, setShowBdayModal] = useState(false);
  const [bdayPhase, setBdayPhase] = useState(0); // 0: Start, 1: Wish, 2: Closing
  const [windowSize, setWindowSize] = useState({ width: window.innerWidth, height: window.innerHeight });

  // Window size for Confetti
  useEffect(() => {
    const handleResize = () => setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Birthday Fetch API
  useEffect(() => {
    const checkBirthday = async () => {
      try {
        const { data } = await API.get('/users/student/birthday-wish');
        if (data.isBirthday) {
          setBdayData(data);

          const todayStr = new Date().toDateString();
          const shownDate = localStorage.getItem(`bday_shown_${user?.enrollmentNo}`);

          if (shownDate !== todayStr) {
            setShowBdayModal(true);
            setTimeout(() => setBdayPhase(1), 5000);
            localStorage.setItem(`bday_shown_${user?.enrollmentNo}`, todayStr);
          }
        }
      } catch (err) {
        console.error("Birthday check failed");
      }
    };
    if (user) checkBirthday();
  }, [user]);

  const handleThankYouClick = () => {
    setBdayPhase(2);
    setTimeout(() => {
      setShowBdayModal(false);
    }, 3000);
  };

  // --- FETCH LIVE PENDING FEES (ACADEMIC + TRANSPORT) ---
  useEffect(() => {
    const fetchPendingFees = async () => {
      if (!user) return;
      try {
        const hasTransport = Boolean(user?.schoolData?.hasTransportFeature);
        const requests = [API.get('/fees/student-summary')];
        if (hasTransport) {
          requests.push(API.get('/fees/transport-summary').catch(() => ({ data: null })));
        }

        const [acadRes, transRes] = await Promise.all(requests);
        const acadData = acadRes?.data || {};
        const transData = transRes?.data || {};

        const academicDue = Math.max(0, Number(acadData.grandTotal) || 0);
        const transportDue = hasTransport ? Math.max(0, Number(transData.grandTotal) || 0) : 0;
        const totalDue = academicDue + transportDue;

        const acadPendingMonths = Array.isArray(acadData.monthlyBreakdown)
          ? acadData.monthlyBreakdown.filter((m) => Number(m.pending) > 0).length
          : Number(acadData.pendingMonthsCount || 0);

        const hasPendingVerification = Boolean(acadData.pendingSignal || transData.pendingSignal);

        const nextStatus = {
          loaded: true,
          academicDue,
          transportDue,
          totalDue,
          pendingMonths: acadPendingMonths,
          hasPendingVerification
        };

        setFeeStatus(nextStatus);

        const cacheKey = getFeeCacheKey(user);
        if (cacheKey) {
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(nextStatus));
          } catch {}
        }

        // Show alert modal once per login / page refresh if fees are due
        const currentTokenKey = user?.token || user?.enrollmentNo || 'session';
        if (totalDue > 0 && lastFeeAlertToken !== currentTokenKey) {
          lastFeeAlertToken = currentTokenKey;
          setShowFeePopup(true);
        }
      } catch (err) {
        console.log("Fee status check error:", err);
      }
    };

    fetchPendingFees();
    const handleFocus = () => fetchPendingFees();
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [user]);

  useEffect(() => {
    const fetchUnreadNotices = async () => {
      if (!user?.enrollmentNo) return;
      try {
        const { data } = await API.get('/fee-notices/view');
        if (data && data.notices) {
          const readNotices = JSON.parse(localStorage.getItem(`read_erp_notices_${user?.enrollmentNo}`) || "[]");
          const newNotices = data.notices.filter(n => !readNotices.includes(n._id));
          setUnreadERP(newNotices.length);
        }
      } catch (err) { console.log("Notice fetch error", err); }
    };

    fetchUnreadNotices();

    const handleFocus = () => {
      fetchUnreadNotices();
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [user]);

  // --- SCREEN BOUNDARY FIX ---
  const clampPosition = (x, y) => {
    const size = 85;
    const navbarHeight = 110;
    const bottomPadding = 90;

    const maxX = window.innerWidth - size;
    const maxY = window.innerHeight - size - bottomPadding;

    return {
      x: Math.max(0, Math.min(x, maxX)),
      y: Math.max(navbarHeight, Math.min(y, maxY))
    };
  };

  useEffect(() => {
    const handleResize = () => {
      setPosition(prev => clampPosition(prev.x, prev.y));
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const feeTargetPath =
    feeStatus.academicDue === 0 && feeStatus.transportDue > 0
      ? '/student/transport-fees'
      : '/student/fees';

  const topRowModules = [
    { title: 'Attendance', icon: <Calendar size={30} />, path: '/attendance', bgColor: 'bg-[#FFEBEE]', iconColor: 'bg-[#FFCDD2] text-[#E53935]' },
    { title: 'TimeTable', icon: <Clock size={30} />, path: '/timetable', bgColor: 'bg-[#E8EAF6]', iconColor: 'bg-[#C5CAE9] text-[#3F51B5]' },
  ];

  const bottomRowModules = [
    { title: 'Fees', icon: <CreditCard size={22} />, path: '/student/fees', bgColor: 'bg-[#E0F2F1]', iconColor: 'bg-[#B2DFDB] text-[#00897B]' },
    { title: 'Class Diary', icon: <BookOpen size={22} />, path: '/class-diary', bgColor: 'bg-[#E3F2FD]', iconColor: 'bg-[#BBDEFB] text-[#1E88E5]' },
    { title: 'Notices', icon: <Megaphone size={22} />, path: '/notice-feed', bgColor: 'bg-[#FFF3E0]', iconColor: 'bg-[#FFE0B2] text-[#FB8C00]' },
  ];

  const subModules = [
    { title: 'Assignment', icon: <FileText size={17} />, path: '/assignments' },
    { title: 'ERP Notices', icon: <Bell size={17} />, path: '/notices' },
    { title: 'Performance', icon: <TrendingUp size={17} />, path: '/performance' },
    { title: 'Mentorship', icon: <Users size={17} />, path: '/mentors' },
    { title: 'Calender', icon: <Calendar size={17} />, path: '/holidays' },
    { title: 'Leave Request', icon: <ClipboardList size={17} />, path: '/leave' },
    { title: 'My Subjects', icon: <BookOpen size={17} />, path: '/my-subjects' },
    { title: 'Live Class', icon: <Video size={17} />, path: '/live-class' },
  ];

  const extraModules = [
    { title: 'Bus Tracker', icon: <Bus size={17} />, path: '/transport' },
    { title: 'Library', icon: <Book size={17} />, path: '/library' },
    { title: 'Feedback', icon: <MessageSquare size={17} />, path: '/student/feedback' },
  ];

  const examModules = [
    {
      title: 'Syllabus',
      icon: <BookOpen size={17} />,
      path: '/syllabus',
      bgColor: 'bg-[#E0F7FA]',
      iconColor: 'bg-[#B2EBF2] text-[#0097A7]'
    },
    {
      title: 'Date Sheet',
      icon: <Calendar size={17} />,
      path: '/exam-datesheet',
      bgColor: 'bg-[#FFF4E5]',
      iconColor: 'bg-[#FFE0B2] text-[#FB8C00]'
    },
    {
      title: 'Admit Card',
      icon: <ClipboardCheck size={17} />,
      path: '/admit-card',
      bgColor: 'bg-[#E3F2FD]',
      iconColor: 'bg-[#BBDEFB] text-[#1E88E5]'
    },
    {
      title: 'Results',
      icon: <BarChart3 size={17} />,
      path: '/exam-results',
      bgColor: 'bg-[#E8F5E9]',
      iconColor: 'bg-[#C8E6C9] text-[#43A047]'
    },
  ];

  const filteredSub = subModules.filter(sm =>
    sm.title.toLowerCase().includes(searchQuery?.toLowerCase() || '')
  );

  const filteredExtra = extraModules.filter(em =>
    em.title.toLowerCase().includes(searchQuery?.toLowerCase() || '')
  );

  const noResults = filteredSub.length === 0 && filteredExtra.length === 0;

  return (
    <div className={`px-5 -mt-18 space-y-4 relative z-10 pb-10 md:pb-20 font-sans overflow-x-hidden min-h-screen transition-all duration-1000 ${bdayData.isBirthday ? 'bg-gradient-to-br from-rose-50 via-fuchsia-50 to-amber-50' : 'bg-[#F8FAFC]'}`}>
      {/* --- MAIN MODULES --- */}
      <div className="space-y-4 pt-4">

        {/* COMPACT PENDING FEES CARD (ONLY VISIBLE WHILE FEES ARE DUE) */}
        {feeStatus.loaded && feeStatus.totalDue > 0 && (
          <div
            onClick={() => navigate(feeTargetPath)}
            className="cursor-pointer bg-gradient-to-r from-rose-50 via-white to-amber-50/70 border border-rose-200/90 rounded-[1.8rem] px-4 py-3.5 shadow-sm hover:shadow-md active:scale-[0.99] transition-all flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-2xl bg-rose-500 text-white shadow-sm shrink-0">
                <AlertCircle size={18} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black text-rose-600 uppercase tracking-wider">
                    Fees Pending
                  </span>
                  {feeStatus.hasPendingVerification && (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                      Approval Pending
                    </span>
                  )}
                </div>
                <p className="text-sm sm:text-base font-black text-slate-800 leading-tight truncate">
                  ₹{feeStatus.totalDue.toLocaleString('en-IN')}{' '}
                  <span className="text-xs font-semibold text-slate-500">
                    {feeStatus.pendingMonths > 0
                      ? `(${feeStatus.pendingMonths} month${feeStatus.pendingMonths > 1 ? 's' : ''} due)`
                      : feeStatus.academicDue > 0 && feeStatus.transportDue > 0
                        ? '(Academic + Bus)'
                        : feeStatus.transportDue > 0
                          ? '(Transport Due)'
                          : 'due now'}
                  </span>
                </p>
              </div>
            </div>

            <div className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-black flex items-center gap-1 shadow-sm shrink-0">
              Pay <ArrowRight size={13} />
            </div>
          </div>
        )}

        {/* TOP ROW */}
        <div className="grid grid-cols-2 gap-4">
          {topRowModules.map((m, i) => (
            <Link
              to={m.path}
              key={i}
              className={`${m.bgColor} rounded-[2.5rem] p-4 flex flex-col items-start justify-between min-h-[120px] shadow-sm border border-white/60 active:scale-95 transition-all relative overflow-hidden group`}
            >
              <span className="font-black text-slate-800 text-base z-10 italic leading-tight">
                {m.title}
              </span>

              <div className={`self-end p-3 rounded-[2rem] ${m.iconColor} shadow-inner group-hover:scale-110 transition-transform`}>
                {m.icon}
              </div>

              <div className="absolute -bottom-4 -right-4 w-24 h-24 bg-white/20 rounded-full blur-2xl"></div>
            </Link>
          ))}
        </div>

        {/* BOTTOM ROW */}
        <div className="grid grid-cols-3 gap-3">
          {bottomRowModules.map((m, i) => (
            <Link
              to={m.path}
              key={i}
              className={`${m.bgColor} rounded-[2rem] p-4 flex flex-col items-start justify-between min-h-[90px] shadow-sm border border-white/50 active:scale-95 transition-all relative overflow-hidden group`}
            >
              <span className="font-black text-slate-800 text-xs z-10 italic leading-tight">
                {m.title}
              </span>

              <div className={`self-end p-2 rounded-[1.5rem] ${m.iconColor} shadow-inner group-hover:rotate-12 transition-transform`}>
                {m.icon}
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* --- SUB MODULES --- */}
      <div className="bg-white rounded-[3.5rem] p-5 lg:p-8 shadow-sm border border-slate-100 relative min-h-[200px] flex flex-col justify-center">

        {noResults ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center py-10 w-full col-span-full"
          >
            <Bot size={48} className="text-slate-200 mb-4 animate-bounce" />

            <p className="text-slate-400 font-bold text-sm lg:text-base italic uppercase tracking-widest">
              No Module Found...
            </p>
          </motion.div>
        ) : (
          <div className="grid grid-cols-4 lg:grid-cols-6 gap-y-4 gap-x-4">

            {filteredSub.map((sm, i) => (
              <Link to={sm.path} key={i} className="flex flex-col items-center gap-4 group relative">
                <div className="relative w-12 h-12 lg:w-20 lg:h-20 flex items-center justify-center rounded-[2rem] bg-[#E3F2FD] text-[#2196F3] group-hover:bg-[#2196F3] group-hover:text-white transition-all active:scale-90 border border-blue-50">
                  {sm.icon}
                  {sm.title === 'ERP Notices' && unreadERP > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[10px] lg:text-[11px] font-black px-2 py-0.5 rounded-full border-2 border-white shadow-md animate-bounce">
                      {unreadERP}
                    </span>
                  )}
                </div>

                <span className="text-xs lg:text-sm font-bold text-slate-600 text-center leading-tight">
                  {sm.title}
                </span>
              </Link>
            ))}

            <AnimatePresence>
              {(isExpanded || searchQuery) && filteredExtra.map((em, i) => (
                <motion.div
                  key={`extra-${i}`}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                >
                  <Link to={em.path} className="flex flex-col items-center gap-4 group">
                    <div className="w-12 h-12 lg:w-20 lg:h-20 flex items-center justify-center rounded-[2rem] bg-[#E3F2FD] text-[#2196F3] group-hover:bg-[#2196F3] group-hover:text-white transition-all active:scale-90 border border-purple-50">
                      {em.icon}
                    </div>

                    <span className="text-xs lg:text-sm font-bold text-slate-600 text-center leading-tight">
                      {em.title}
                    </span>
                  </Link>
                </motion.div>
              ))}
            </AnimatePresence>

          </div>
        )}

        {/* TOGGLE BUTTON */}
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex justify-center w-full mt-3 hover:scale-110 transition-transform cursor-pointer"
        >
          <div className="bg-slate-50 p-1 rounded-full border border-slate-100 shadow-sm">
            {isExpanded
              ? <ChevronUp size={21} className="text-slate-400" />
              : <ChevronDown size={21} className="text-slate-400" />
            }
          </div>
        </button>
      </div>

      {/* --- EXAM HUB SECTION --- */}
      <div className="rounded-[2rem] p-5 shadow-md border border-blue-100 relative overflow-hidden bg-white">
        <div className="absolute -top-10 -right-10 w-40 h-40 bg-white/30 rounded-full blur-3xl"></div>
        <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-white/20 rounded-full blur-3xl"></div>

        <div className="relative z-10 flex items-center justify-between mb-4">
          <div>
            <h2 className="text-1xl font-black text-slate-800 italic">
              Examination Hub
            </h2>
          </div>

          <div className="bg-white/60 backdrop-blur-md p-2.5 rounded-[1.8rem] shadow-sm border border-white">
            <GraduationCap size={25} className="text-[#7E57C2]" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 relative z-10">
          {examModules.map((m, i) => (
            <Link
              to={m.path}
              key={i}
              className={`${m.bgColor} rounded-[2rem] p-2 flex items-center justify-between shadow-sm border border-white/70 active:scale-95 transition-all group`}
            >
              <div>
                <p className="text-xs font-black text-slate-700 italic leading-tight">
                  {m.title}
                </p>
              </div>

              <div className={`p-1.5 rounded-[1.2rem] ${m.iconColor} group-hover:rotate-12 transition-transform`}>
                {m.icon}
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* ========================================================= */}
      {/* PENDING FEES POPUP ALERT (ON LOGIN & REFRESH) */}
      {/* ========================================================= */}
      {createPortal(
        <AnimatePresence>
          {showFeePopup && !showBdayModal && feeStatus.totalDue > 0 && (
            <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowFeePopup(false)}
                className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
              />

              <motion.div
                initial={{ opacity: 0, scale: 0.92, y: 18 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: 18 }}
                transition={{ type: 'spring', damping: 24, stiffness: 300 }}
                className="relative z-10 w-full max-w-sm bg-white rounded-[2.2rem] border border-rose-100 shadow-2xl overflow-hidden"
              >
                {/* Top Rose Banner */}
                <div className="bg-gradient-to-br from-rose-500 to-rose-600 p-6 text-white relative">
                  <button
                    type="button"
                    onClick={() => setShowFeePopup(false)}
                    aria-label="Skip Fee Alert"
                    className="absolute top-4 right-4 p-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white transition-colors"
                  >
                    <X size={16} />
                  </button>

                  <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center mb-3">
                    <CreditCard size={24} className="text-white" />
                  </div>
                  <p className="text-[11px] font-black uppercase tracking-widest text-rose-100">
                    Fee Payment Reminder
                  </p>
                  <h3 className="text-3xl font-black mt-1 tracking-tight">
                    ₹{feeStatus.totalDue.toLocaleString('en-IN')}
                  </h3>
                  <p className="text-xs font-semibold text-rose-100 mt-1">
                    {feeStatus.pendingMonths > 0
                      ? `Pending fee balance (${feeStatus.pendingMonths} month${feeStatus.pendingMonths > 1 ? 's' : ''} due)`
                      : 'Pending fee balance on your student account'}
                  </p>
                </div>

                {/* Body Breakdown + Actions */}
                <div className="p-5 space-y-4">
                  {(feeStatus.academicDue > 0 && feeStatus.transportDue > 0) && (
                    <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 space-y-1.5 text-xs font-bold">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Academic Fees</span>
                        <span className="text-slate-800">₹{feeStatus.academicDue.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Transport / Bus Fees</span>
                        <span className="text-slate-800">₹{feeStatus.transportDue.toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  )}

                  {feeStatus.hasPendingVerification && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold text-center">
                      A payment proof is already awaiting Finance verification.
                    </div>
                  )}

                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowFeePopup(false);
                        navigate(feeTargetPath);
                      }}
                      className="w-full py-3.5 rounded-2xl bg-[#42A5F5] hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-500/20 flex items-center justify-center gap-2 active:scale-95 transition-all"
                    >
                      Go to Fees &amp; Pay Now <ArrowRight size={15} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowFeePopup(false)}
                      className="w-full py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs uppercase tracking-wider transition-colors"
                    >
                      Skip for Now
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ========================================================= */}
      {/* 🔥 THE PREMIUM APPLE-STYLE LIQUID BIRTHDAY MODAL 🔥 */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showBdayModal && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden">
            <motion.div
              initial={{ opacity: 0, backdropFilter: "blur(0px)" }}
              animate={{ opacity: 1, backdropFilter: "blur(20px)" }}
              exit={{ opacity: 0, backdropFilter: "blur(0px)" }}
              transition={{ duration: 1.5 }}
              className="absolute inset-0 bg-white/40"
            />

            {bdayPhase < 2 && (
              <Confetti width={windowSize.width} height={windowSize.height} recycle={bdayPhase === 0} numberOfPieces={bdayPhase === 0 ? 500 : 150} gravity={0.15} />
            )}

            <div className="relative z-10 text-center px-6 w-full max-w-md">
              <AnimatePresence mode="wait">
                {bdayPhase === 0 && (
                  <motion.div
                    key="phase0"
                    initial={{ opacity: 0, y: 50, filter: "blur(10px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -50, filter: "blur(10px)" }}
                    transition={{ duration: 1.2, type: "spring" }}
                  >
                    <p className="text-xl md:text-2xl font-black text-rose-400 uppercase tracking-[0.3em] mb-4 drop-shadow-md">
                      Hey {bdayData.name},
                    </p>
                    <h1 className="text-5xl md:text-7xl font-black text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-500 via-rose-500 to-orange-400 leading-tight drop-shadow-xl italic">
                      Happy<br />Birthday! 🎉
                    </h1>
                  </motion.div>
                )}

                {bdayPhase === 1 && (
                  <motion.div
                    key="phase1"
                    initial={{ opacity: 0, scale: 0.9, filter: "blur(15px)" }}
                    animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, scale: 1.1, filter: "blur(10px)" }}
                    transition={{ duration: 1.2, type: "spring" }}
                    className="bg-white/60 backdrop-blur-xl p-8 rounded-[3rem] shadow-[0_20px_60px_rgba(0,0,0,0.1)] border border-white"
                  >
                    <div className="w-20 h-20 bg-gradient-to-br from-rose-400 to-fuchsia-500 rounded-full mx-auto flex items-center justify-center shadow-lg mb-6 animate-bounce">
                      <span className="text-4xl">🎂</span>
                    </div>
                    <p className="text-2xl font-black text-slate-800 italic leading-snug mb-8">
                      "{bdayData.wish}"
                    </p>
                    <button
                      onClick={handleThankYouClick}
                      className="w-full py-5 rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 text-white font-black text-lg uppercase tracking-widest shadow-xl shadow-rose-200 active:scale-95 transition-all hover:shadow-2xl"
                    >
                      Thank You ❤️
                    </button>
                  </motion.div>
                )}

                {bdayPhase === 2 && (
                  <motion.div
                    key="phase2"
                    initial={{ opacity: 0, scale: 0.8, filter: "blur(10px)" }}
                    animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, filter: "blur(20px)" }}
                    transition={{ duration: 1 }}
                  >
                    <h2 className="text-4xl font-black text-slate-700 italic tracking-tighter drop-shadow-lg">
                      Welcome back! <br />
                      <span className="text-rose-500 text-3xl">Enjoy your special day... ✨</span>
                    </h2>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default StudentHome;