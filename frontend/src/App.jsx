import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion'; // Animation ke liye
import { Bot, Cpu, Zap, ShieldCheck, X, Eye, EyeOff, Lock, Mail, ArrowLeft, Bell } from 'lucide-react';
import { initWebPush, resolveWebPushRoute } from './utils/webPushService';

import API from './api';
import Navbar from './components/Navbar';
import BottomNav from './components/BottomNav';
import StudentHome from './pages/StudentHome';
import AttendanceDetails from './pages/AttendanceDetails';
import Timetable from './pages/Timetable';
import StudentFees from './pages/student/StudentFees';
import Notifications from './pages/Notifications';
import TeacherHome from './pages/TeacherHome';
import TeacherAttendance from './pages/TeacherAttendance';
import TeacherStudentList from './pages/TeacherStudentList';
import TeacherAssignments from './pages/TeacherAssignments';
import TeacherSchedule from './pages/TeacherSchedule';
import Academic from './pages/Academic';
import Support from './pages/Support';
import NoticeFeed from './pages/NoticeFeed';
import Settings from './pages/Settings';
import MyAccount from './pages/MyAccount';
import Exams from './pages/Exams';
import Transport from './pages/Transport';
import IDCard from './pages/IDCard';
import Library from './pages/Library';
import StudentLiveClass from './pages/student/StudentLiveClass';
import StudentFeedback from './pages/student/StudentFeedback';
import Requests from './pages/Requests';
import Mentorship from './pages/Mentorship';
import Syllabus from './pages/Syllabus';
import AdminHome from './pages/AdminHome';
import AdminTimetable from './pages/AdminTimetable';
import AddStudent from './pages/AddStudent';
import AddTeacher from './pages/AddTeacher';
import ClassDiary from './pages/ClassDiary';
import LeaveRequest from './pages/LeaveRequest';
import StudentSyllabus from './pages/student/StudentSyllabus';
import StudentDatesheet from './pages/student/StudentDatesheet';
import StudentAdmitCard from './pages/student/StudentAdmitCard';
import TeacherUploadResult from './pages/teacher/TeacherUploadResult';
import StudentExamResult from './pages/student/StudentExamResult';
import StudentPerformance from './pages/student/StudentPerformance';
import TeacherAcademicCalendar from './pages/teacher/TeacherAcademicCalendar';
// import AdminFees from './pages/AdminFees';
import LeaveReview from './pages/LeaveReview';
import StudentAssignments from './pages/StudentAssignments';
import TeacherGrading from './pages/TeacherGrading';
import TeacherNotices from './pages/TeacherNotices';
import TeacherSupport from './pages/TeacherSupport';
import ChangePassword from './pages/ChangePassword';
import TeacherUploadSyllabus from './pages/TeacherUploadSyllabus';
import DigitalMaterial from './pages/DigitalMaterial';
import TeacherLiveClass from './pages/teacher/TeacherLiveClass';
import StudentAttendance from './pages/StudentAttendance';
import AdminAttendance from './pages/AdminAttendance';
import UserProfile from './pages/UserProfile';
import AdminGlobalNotice from './pages/AdminGlobalNotice';
import ManageUsers from './pages/ManageUsers';
import AdminEditTimetable from './pages/AdminEditTimetable';
import StudentDetail from './pages/StudentDetail';
import StudentLeaveHistory from './pages/StudentLeaveHistory';
import MySubjects from './pages/student/MySubjects';
import StudentAcademicCalendar from './pages/student/StudentAcademicCalendar';
import AdminDatesheet from './pages/admin/AdminDatesheet';
import AdminManageDatesheets from './pages/admin/AdminManageDatesheets';
import TeacherDatesheet from './pages/teacher/TeacherDatesheet';
import AdminSchoolLogo from './pages/admin/AdminSchoolLogo';
import AdminAdmitCard from './pages/admin/AdminAdmitCard';
import AdminManageAdmitCards from './pages/admin/AdminManageAdmitCards';
import AdminAcademicCalendar from './pages/admin/AdminAcademicCalendar';
import AdminGateway from './pages/admin/AdminGateway';
import AdminFeedback from './pages/admin/AdminFeedback';
import SessionPromotion from './pages/admin/SessionPromotion';
import FacultyTracking from './pages/FacultyTracking';
import FacultyScheduleView from './pages/FacultyScheduleView';

import FinanceDashboard from './pages/finance/FinanceDashboard';
import FinanceGateway from './pages/finance/FinanceGateway';
import AddPayment from './pages/finance/AddPayment';
import FeeReceipt from './pages/finance/FeeReceipt';
import Installments from './pages/finance/Installments';
import FeesTracker from './pages/finance/FeesTracker';
import FeesNoticeManager from './pages/finance/FeesNoticeManager';
import StudentLedger from './pages/finance/StudentLedger';
import FeeReports from './pages/finance/FeeReports';
import FeeSetup from './pages/finance/FeeSetup';
import TechnicalSupportModal from './components/TechnicalSupportModal';
import AdminLayout from './components/AdminLayout';
import FeeConcessions from './pages/finance/FeeConcessions';
import ExtraCharges from './pages/finance/ExtraCharges';
import AlumniDues from './pages/finance/AlumniDues';

// Day 64: SuperAdmin Module Imports
import SuperAdminDashboard from './pages/SuperAdminDashboard';
import SuperAdminOnboard from './pages/SuperAdminOnboard';
import SuperAdminAccount from './pages/SuperAdminAccount';
import SuperAdminTechnical from './pages/SuperAdminTechnical';
import StudentCheckout from './pages/student/StudentCheckout';
import PaymentMethods from './pages/student/PaymentMethods';
import AdminFeesDetails from './pages/admin/AdminFeesDetails';
import AdminAttendanceMonitor from './pages/admin/AdminAttendanceMonitor';
import AdminAcademicPerformance from './pages/admin/AdminAcademicPerformance';

// Landing page
import LandingPage from './pages/LandingPage';
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsConditions from "./pages/TermsConditions";
import LibrarySetup from './pages/LibrarySetup';

// Transport Related file path
import TransportDashboard from './pages/transport/TransportDashboard';
import DriverHome from './pages/transport/DriverHome';
import TransportSetup from './pages/transport/TransportSetup';
import ManageFleet from './pages/transport/ManageFleet';
import LiveTracking from './pages/transport/LiveTracking';
import AssignTransport from './pages/transport/AssignTransport';
import RouteStudents from './pages/transport/RouteStudents';
import RouteAttendanceViewer from './pages/transport/RouteAttendanceViewer';
import TransportFees from './pages/student/TransportFees';
import TransportExemptions from './pages/transport/TransportExemptions';
import TransportLedger from './pages/finance/TransportLedger';

// Librarian Dashboard
import LibrarianDashboard from './pages/librarian/LibrarianDashboard';
import BookCatalogue from './pages/librarian/BookCatalogue';
import IssueReturn from './pages/librarian/IssueReturn';
import OverdueBooks from './pages/librarian/OverdueBooks';
import LibraryMembers from './pages/librarian/LibraryMembers';
import LibrarySettings from './pages/librarian/LibrarySettings';
import LibraryReports from './pages/librarian/LibraryReports';

// Staff Operations, Coordinator, Teaching Logs & Payroll Hub
import CoordinatorHome from './pages/staff/CoordinatorHome';
import StaffAttendanceHub from './pages/staff/StaffAttendanceHub';
import MorningArrangements from './pages/staff/MorningArrangements';
import TeachingLogHub from './pages/staff/TeachingLogHub';
import PayrollHub from './pages/staff/PayrollHub';
import MyStaffAttendance from './pages/staff/MyStaffAttendance';
import MyPayslips from './pages/staff/MyPayslips';
import TeachingPlannerHub from './pages/staff/TeachingPlannerHub';

import { useTheme } from './context/ThemeContext';
const VisualMatrix = () => {
  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden opacity-10">
      {[...Array(20)].map((_, i) => (
        <div
          key={i}
          className="absolute text-neon font-mono text-[10px] whitespace-nowrap animate-matrix italic"
          style={{
            left: `${i * 5}%`,
            '--duration': `${Math.random() * 10 + 5}s`,
            animationDelay: `${Math.random() * 5}s`
          }}
        >
          {Array(20).fill('01NEURAL_DATA_FLOW_').join('')}
        </div>
      ))}
    </div>
  );
};;

function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isTechModalOpen, setIsTechModalOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false); // Password visibility toggle ke liye
  const [showConfirm, setShowConfirm] = useState(false); // 👈 YE NAYI WALI ADD KAR DE
  const [showBypass, setShowBypass] = useState(false);
  const [bypassStep, setBypassStep] = useState(1); // 1: Identity Input, 2: OTP & New Password
  const [bypassData, setBypassData] = useState({ identity: '', otp: '', newPassword: '', confirmPassword: '' });
  const [bypassLoading, setBypassLoading] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [loginError, setLoginError] = useState('');
  const [bypassMsg, setBypassMsg] = useState({ text: '', type: '' });
  const [livePushToast, setLivePushToast] = useState(null);

  useEffect(() => {
    if (!user?._id) return;
    let toastTimer = null;
    initWebPush((incoming) => {
      setLivePushToast(incoming);
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setLivePushToast(null), 6500);
    });
    return () => {
      if (toastTimer) clearTimeout(toastTimer);
    };
  }, [user?._id]);

  const navigate = useNavigate();
  const location = useLocation();
  const { isDarkMode, isMatrixActive } = useTheme();

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => setOtpCooldown(prev => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  useEffect(() => {
    if (user?.role === 'admin') {
      const isAdminDark = localStorage.getItem('admin_theme') === 'dark';
      document.documentElement.classList.toggle('dark', isAdminDark);
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [user?.role]);

  useEffect(() => {
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
      const parsed = JSON.parse(savedUser);
      setUser(parsed);
      // Silently refresh latest permissions / allowedClasses / baseSalary from server
      API.get('/auth/me')
        .then(({ data }) => {
          if (data?._id) {
            const merged = {
              ...parsed,
              permissions: data.permissions || {},
              allowedClasses: data.allowedClasses || [],
              designation: data.designation || '',
              assignedClass: data.assignedClass ?? parsed.assignedClass,
              baseSalary: data.baseSalary ?? parsed.baseSalary
            };
            setUser(merged);
            localStorage.setItem('user', JSON.stringify(merged));
          }
        })
        .catch(() => { });
    }
    setCheckingAuth(false);
  }, []);

  const closeBypassModal = () => {
    if (bypassLoading) return;
    setShowBypass(false);
    setBypassStep(1);
    setBypassData({ identity: '', otp: '', newPassword: '', confirmPassword: '' });
    setMaskedEmail('');
    setOtpCooldown(0);
    setBypassMsg({ text: '', type: '' });
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setLoginError('');
    try {
      const { data } = await API.post('/auth/login', { email: email.trim(), password });

      setUser(data);
      localStorage.setItem('user', JSON.stringify(data));

      setLoading(false);
      if (data.role === 'superadmin') {
        navigate("/superadmin/dashboard");
      } else if (data.role === 'finance') {
        navigate("/finance/dashboard");
      } else if (data.role === 'transport_incharge') {
        navigate("/transport/dashboard");
      } else if (data.role === 'driver') {
        navigate("/driver/home");
      } else if (data.role === 'librarian') {
        navigate("/librarian/dashboard");
      } else if (data.role === 'coordinator') {
        navigate("/coordinator/dashboard");
      } else {
        navigate("/");
      }
    } catch (error) {
      setLoading(false);
      setLoginError(error.response?.data?.message || "Login failed! Check your credentials.");
    }
  };

  const handleSendOTP = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    const id = bypassData.identity.trim();
    if (!id) {
      return setBypassMsg({ text: "Please enter your Login ID! ⚠️", type: 'error' });
    }
    setBypassLoading(true);
    setBypassMsg({ text: '', type: '' });
    try {
      const { data } = await API.post('/auth/send-otp', { identity: id });
      setMaskedEmail(data.maskedEmail || '');
      setBypassStep(2);
      setOtpCooldown(30);
      setBypassMsg({
        text: data.message || `6-digit OTP sent to ${data.maskedEmail || 'your registered Gmail'} ✅`,
        type: 'success'
      });
    } catch (err) {
      setBypassMsg({
        text: err.response?.data?.message || "Could not send OTP. Please try again.",
        type: 'error'
      });
    } finally {
      setBypassLoading(false);
    }
  };

  const handleResetFinal = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (bypassData.otp.trim().length !== 6) {
      return setBypassMsg({ text: "Please enter the valid 6-digit OTP! ⚠️", type: 'error' });
    }
    if (bypassData.newPassword.length < 6) {
      return setBypassMsg({ text: "Password must be at least 6 characters long! ⚠️", type: 'error' });
    }
    if (bypassData.newPassword !== bypassData.confirmPassword) {
      return setBypassMsg({ text: "Passwords do not match! ❌", type: 'error' });
    }

    setBypassLoading(true);
    setBypassMsg({ text: '', type: '' });
    try {
      const { data } = await API.post('/auth/reset-password', {
        identity: bypassData.identity.trim(),
        otp: bypassData.otp.trim(),
        newPassword: bypassData.newPassword
      });
      setBypassMsg({ text: data.message || "Password updated successfully! Login now. 🔐", type: 'success' });
      setTimeout(() => {
        setShowBypass(false);
        setBypassStep(1);
        setBypassData({ identity: '', otp: '', newPassword: '', confirmPassword: '' });
        setMaskedEmail('');
        setOtpCooldown(0);
        setBypassMsg({ text: '', type: '' });
      }, 2200);
    } catch (err) {
      setBypassMsg({ text: err.response?.data?.message || "Invalid or Expired OTP ❌", type: 'error' });
    } finally {
      setBypassLoading(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#42A5F5]/30 border-t-[#42A5F5] rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        {/* Step 2.1: Default Route par Landing Page dikhega */}
        <Route path="/" element={<LandingPage />} />

        {/* Step 2.2: Login Route par tera Pura UI jo tune bheja hai */}
        <Route path="/login" element={

          <div className="relative min-h-screen w-full flex items-center justify-center font-sans overflow-hidden bg-[#F8FAFC]">
            {isMatrixActive && <VisualMatrix />}

            <button
              onClick={() => navigate('/')}
              className="absolute top-10 left-10 z-50 bg-white/20 hover:bg-white/40 p-3 rounded-2xl border border-white/30 text-slate-600 transition-all active:scale-90 flex items-center gap-2 font-black uppercase text-[12px] italic tracking-widest shadow-xl backdrop-blur-md"
            >
              <ArrowLeft size={20} /> Back
            </button>

            {/* LIGHT THEME BACKGROUND IMAGE (Tera Day 163 wala exact code) */}
            {/* --- STABLE BACKGROUND ENGINE --- */}
            <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
              {/* Background Image */}
              <img
                src="/image.png.jpeg"
                alt="AI background"
                className="absolute inset-0 w-full h-full object-cover opacity-40 scale-110 motion-safe:animate-pulse-slow select-none"
                style={{ filter: 'hue-rotate(10deg) saturate(150%)' }}
              />

              {/* Gradient Overlay */}
              <div className="absolute inset-0 bg-gradient-to-tr from-[#F8FAFC] via-white/60 to-[#42A5F5]/20 backdrop-blur-[2px]"></div>

              {/* Animated Wave Layer */}
              <div className="absolute inset-0 opacity-30">
                <div className="absolute -inset-[100%] bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAlIiBoZWlnaHQ9IjEwMCUiPjxyZWN0IHdpZHRoPSIjMDAlIiBoZWlnaHQ9IjEwMCUiIGZpbGw9InVybCgjZ3JhZCkiLz48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImdyYWQiIHgxPSIwJSIgeTE9IjAlIiB4Mj0iMTAwJSIgeTI9IjEwMCUiPjxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiNmZmYiIHN0b3Atb3BhY2l0eT0iMCIvPjxzdG9wIG9mZnNldD0iNTAlIiBzdG9wLWNvbG9yPSIjNDJBNUY1IiBzdG9wLW9wYWNpdHk9IjAuMSIvPjxzdG9wIG9mZnNldD0iMTAwJSIgc3RvcC1jb2xvcj0iI2ZmZiIgc3RvcC1vcGFjaXR5PSIwIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PC9zdmc+')] animate-wave-slow"></div>
              </div>
            </div>

            {/* ROBOT ANIMATION */}
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: ["-100%", "0%", "-100%"] }}
              transition={{ duration: 4, times: [0, 0.5, 1], ease: "easeInOut" }}
              className="absolute left-0 z-30 flex items-center pointer-events-none"
            >
              <div className="bg-gradient-to-r from-[#42A5F5] to-blue-600 p-4 rounded-r-full shadow-xl border-y-4 border-r-4 border-white">
                <Bot size={80} className="text-white animate-pulse" />
              </div>
              <div className="w-20 h-2 bg-slate-200 shadow-sm border-y border-slate-300"></div>
            </motion.div>

            {/* LOGIN CARD */}
            <motion.div
              initial={{ x: "-120%", opacity: 0, rotate: -10 }}
              animate={{ x: 0, opacity: 1, rotate: 0 }}
              transition={{ duration: 2, delay: 0.5, type: "spring", stiffness: 50 }}
              className="relative z-10 w-full max-w-lg px-6"
            >
              <div className="bg-white/80 backdrop-blur-3xl border border-[#DDE3EA] rounded-[4rem] p-10 md:p-14 shadow-2xl relative overflow-hidden group italic">
                <motion.div
                  animate={{ top: ["0%", "100%", "0%"] }}
                  transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
                  className="absolute left-0 w-full h-0.5 bg-gradient-to-r from-transparent via-[#42A5F5] to-transparent opacity-30 z-0"
                />

                <div className="text-center mb-10 relative z-10">
                  <div className="flex justify-center gap-4 mb-4 items-center">
                    <Cpu className="text-[#42A5F5] animate-[spin_10s_linear_infinite]" size={36} />
                    <h2 className="text-4xl font-black text-slate-800 tracking-tighter italic">EduFlowAI</h2>
                    <Zap className="text-amber-400 fill-amber-400 animate-[pulse_1.5s_ease-in-out_infinite]" size={36} />
                  </div>
                  <motion.div
                    animate={{ scaleX: [1, 1.5, 1] }}
                    transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
                    className="h-1 w-20 bg-[#42A5F5] mx-auto rounded-full mb-4 shadow-sm"
                  />
                  <p className="text-slate-700 font-bold uppercase text-[19px] italic">Login Required</p>
                </div>

                <form onSubmit={handleLogin} className="space-y-6 relative z-10">
                  <div className="relative group">
                    <div className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#42A5F5]">
                      <Mail size={20} />
                    </div>
                    <input
                      type="text"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Login ID"
                      className="w-full bg-slate-50 border border-slate-400 py-5 pl-14 pr-8 rounded-[2.5rem] outline-none text-slate-700 font-bold text-[16px] italic focus:border-[#42A5F5] focus:bg-white transition-all"
                      required
                    />
                  </div>

                  <div className="relative group">
                    <div className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#42A5F5]">
                      <Lock size={20} />
                    </div>
                    <input
                      type={showPass ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter Password"
                      className="w-full bg-slate-50 border border-slate-400 py-5 pl-14 pr-16 rounded-[2.5rem] outline-none text-slate-700 font-bold text-[16px] italic focus:border-[#42A5F5] focus:bg-white transition-all"
                      required
                    />
                    <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-6 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#42A5F5]">
                      {showPass ? <EyeOff size={22} /> : <Eye size={22} />}
                    </button>
                  </div>

                  {loginError && (
                    <motion.p initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="text-red-500 text-[13px] font-bold italic ml-6 mt-2">
                      {loginError}
                    </motion.p>
                  )}

                  <div className="flex items-center justify-between px-4">
                    <div className="flex items-center gap-2 text-slate-400">
                      <ShieldCheck size={16} />
                      <span className="text-[10px] font-bold uppercase tracking-widest italic">Secure <br /> Login</span>
                    </div>
                    <button type="button" onClick={() => setShowBypass(true)} className="text-[11px] font-black text-[#42A5F5] uppercase tracking-widest hover:underline italic">Forgot Password?</button>
                  </div>

                  <button type="submit" disabled={loading} className="w-full bg-[#42A5F5] text-white py-6 rounded-[2.5rem] font-black shadow-lg shadow-blue-100 active:scale-95 transition-all uppercase text-[17px] mt-6 flex items-center justify-center gap-4 italic">
                    {loading ? <span className="w-6 h-6 border-4 border-white/30 border-t-white rounded-full animate-spin"></span> : <><span>Login</span><Zap size={20} className="fill-white" /></>}
                  </button>
                </form>
              </div>
            </motion.div>

            {/* WEB FORGOT PASSWORD MODAL */}
            <AnimatePresence>
              {showBypass && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={closeBypassModal}
                  className="fixed inset-0 z-[100] bg-slate-900/55 backdrop-blur-md flex items-center justify-center p-4"
                >
                  <motion.div
                    initial={{ scale: 0.94, y: 20, opacity: 0 }}
                    animate={{ scale: 1, y: 0, opacity: 1 }}
                    exit={{ scale: 0.94, y: 20, opacity: 0 }}
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white border border-slate-200 rounded-[2.5rem] w-full max-w-md shadow-2xl overflow-hidden"
                  >
                    {/* Modal Header */}
                    <div className="bg-gradient-to-r from-[#42A5F5] to-blue-600 px-7 py-6 text-white relative">
                      <button
                        type="button"
                        onClick={closeBypassModal}
                        className="absolute top-5 right-5 p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white transition-all"
                      >
                        <X size={18} />
                      </button>
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-2xl bg-white/20 border border-white/25">
                          <ShieldCheck size={22} />
                        </div>
                        <div>
                          <h3 className="text-xl font-black tracking-tight">Reset Password</h3>
                          <p className="text-[11px] font-bold text-blue-100 uppercase tracking-wider">
                            {bypassStep === 1 ? 'Step 1 of 2 • Find Your Account' : 'Step 2 of 2 • Verify OTP & Set Password'}
                          </p>
                        </div>
                      </div>

                      {/* 2-Step Progress Bar */}
                      <div className="flex gap-2 mt-4">
                        <div className="h-1.5 flex-1 rounded-full bg-white" />
                        <div className={`h-1.5 flex-1 rounded-full transition-all ${bypassStep === 2 ? 'bg-white' : 'bg-white/30'}`} />
                      </div>
                    </div>

                    <div className="p-7 space-y-5">
                      {bypassMsg.text && (
                        <motion.div
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          className={`p-3.5 rounded-2xl border flex items-start gap-2.5 text-xs font-bold ${bypassMsg.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-rose-50 border-rose-200 text-rose-600'
                            }`}
                        >
                          <Zap size={15} className="shrink-0 mt-0.5" />
                          <span>{bypassMsg.text}</span>
                        </motion.div>
                      )}

                      {bypassStep === 1 ? (
                        <form onSubmit={handleSendOTP} className="space-y-4">
                          <div>
                            <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1.5 block">
                              Login ID
                            </label>
                            <div className="relative">
                              <Mail size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                              <input
                                type="text"
                                placeholder="Enter your Login ID"
                                value={bypassData.identity}
                                onChange={(e) => setBypassData({ ...bypassData, identity: e.target.value })}
                                className="w-full bg-slate-50 pl-11 pr-4 py-4 rounded-2xl border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:border-[#42A5F5] focus:bg-white transition-all"
                                required
                              />
                            </div>
                            <p className="text-[11px] text-slate-400 font-semibold mt-2 ml-1">
                              A 6-digit verification OTP will be emailed to your account's registered Gmail ID.
                            </p>
                          </div>

                          <button
                            type="submit"
                            disabled={bypassLoading}
                            className="w-full bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
                          >
                            {bypassLoading ? (
                              <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            ) : (
                              <>Send Verification OTP <Zap size={15} className="fill-white" /></>
                            )}
                          </button>
                        </form>
                      ) : (
                        <form onSubmit={handleResetFinal} className="space-y-4">
                          {/* Masked Gmail Confirmation Strip */}
                          <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">OTP Sent To</p>
                              <p className="text-xs font-black text-[#42A5F5] truncate">{maskedEmail || 'Registered Gmail'}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => { setBypassStep(1); setBypassMsg({ text: '', type: '' }); }}
                              className="text-[11px] font-black text-slate-500 hover:text-[#42A5F5] underline shrink-0"
                            >
                              Change ID
                            </button>
                          </div>

                          {/* 6-Digit OTP Input */}
                          <div>
                            <div className="flex items-center justify-between mb-1.5 px-1">
                              <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest">
                                6-Digit OTP
                              </label>
                              <button
                                type="button"
                                disabled={otpCooldown > 0 || bypassLoading}
                                onClick={handleSendOTP}
                                className="text-[11px] font-black text-[#42A5F5] disabled:text-slate-400 hover:underline"
                              >
                                {otpCooldown > 0 ? `Resend in ${otpCooldown}s` : 'Resend OTP'}
                              </button>
                            </div>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              placeholder="• • • • • •"
                              value={bypassData.otp}
                              onChange={(e) => setBypassData({ ...bypassData, otp: e.target.value.replace(/\D/g, '') })}
                              className="w-full bg-slate-50 py-3.5 px-4 rounded-2xl border border-slate-200 text-center text-xl font-black tracking-[0.6em] text-slate-800 outline-none focus:border-[#42A5F5] focus:bg-white transition-all"
                              required
                            />
                          </div>

                          {/* New Password */}
                          <div className="relative">
                            <Lock size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                              type={showPass ? 'text' : 'password'}
                              placeholder="New Password (min 6 chars)"
                              value={bypassData.newPassword}
                              onChange={(e) => setBypassData({ ...bypassData, newPassword: e.target.value })}
                              className="w-full bg-slate-50 pl-11 pr-12 py-3.5 rounded-2xl border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:border-[#42A5F5] focus:bg-white"
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowPass(!showPass)}
                              className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#42A5F5]"
                            >
                              {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                          </div>

                          {/* Confirm Password */}
                          <div>
                            <div className="relative">
                              <Lock size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                              <input
                                type={showConfirm ? 'text' : 'password'}
                                placeholder="Confirm New Password"
                                value={bypassData.confirmPassword}
                                onChange={(e) => setBypassData({ ...bypassData, confirmPassword: e.target.value })}
                                className={`w-full bg-slate-50 pl-11 pr-12 py-3.5 rounded-2xl border text-sm font-bold text-slate-800 outline-none focus:bg-white ${bypassData.confirmPassword && bypassData.newPassword !== bypassData.confirmPassword
                                  ? 'border-rose-400 focus:border-rose-500'
                                  : 'border-slate-200 focus:border-[#42A5F5]'
                                  }`}
                                required
                              />
                              <button
                                type="button"
                                onClick={() => setShowConfirm(!showConfirm)}
                                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#42A5F5]"
                              >
                                {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                              </button>
                            </div>
                            {bypassData.confirmPassword && bypassData.newPassword !== bypassData.confirmPassword && (
                              <p className="text-[11px] font-bold text-rose-500 mt-1 ml-1">Passwords do not match</p>
                            )}
                          </div>

                          <button
                            type="submit"
                            disabled={bypassLoading}
                            className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
                          >
                            {bypassLoading ? (
                              <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            ) : (
                              'Verify & Update Password'
                            )}
                          </button>
                        </form>
                      )}
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="absolute top-1/4 left-1/4 w-1 h-1 bg-[#42A5F5] rounded-full animate-ping opacity-20"></div>
            <div className="absolute bottom-1/4 right-1/3 w-1 h-1 bg-cyan-400 rounded-full animate-ping delay-1000 opacity-20"></div>
          </div>
        } />

        {/* Public Legal Pages */}
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms-conditions" element={<TermsConditions />} />

        {/* Catch-all route to redirect back to Landing Page */}
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    );
  }

  // useEffect(() => {
  //     // Ye website se dark mode ka kachra hamesha ke liye hata dega
  //     document.documentElement.classList.remove('dark');
  //     localStorage.removeItem('theme');
  // }, []);

  const dashboardPaths = ["/", "/dashboard", "/superadmin/dashboard", "/finance/dashboard", "/transport/dashboard", "/librarian/dashboard", "/coordinator/dashboard", "/driver/home"];
  const isDashboard = dashboardPaths.includes(location.pathname);
  const fullBleedPrefixes = ["/staff/", "/payroll", "/teaching-logs", "/teaching-planner", "/my-teaching-plan", "/transport", "/admin/"];
  const isFullBleedPage = fullBleedPrefixes.some((p) => location.pathname.startsWith(p));
  const showBottomNav = isDashboard && !["admin", "superadmin"].includes(user.role);

  return (
    // 🔥 FIX 1: Main div ka background sirf wahi set karo jahan zaroori ho, takki Library/Transport ke apne colors clash na karein. 🔥
    <div className="relative min-h-screen bg-[#F8FAFC]">

      {/* Sirf tabhi Navbar dikhao jab user Admin NAHI hai */}
      {isDashboard && user?.role !== 'admin' && (
        <div className="print:hidden">
          <Navbar
            user={user}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            onSupportClick={() => setIsTechModalOpen(true)}
          />
        </div>
      )}

      <AdminLayout
        isAdmin={user?.role === 'admin'}
        onSupportClick={() => setIsTechModalOpen(true)}
        fallbackClassName={`relative z-0 overflow-x-hidden ${isDashboard
            ? 'pt-16 pb-20 min-h-screen'
            : isFullBleedPage
              ? 'pt-0 pb-0 min-h-screen'
              : 'pt-6 pb-32 min-h-screen'
          } bg-[#F1F5F9]`}
      >
        <Routes>
          {/* Main Dashboard Logic based on Role */}
          <Route path="/" element={
            user.role === 'superadmin' ? <SuperAdminDashboard /> :
              user.role === 'admin' ? <AdminHome searchQuery={searchQuery} onSupportClick={() => setIsTechModalOpen(true)} /> :
                user.role === 'finance' ? <FinanceDashboard searchQuery={searchQuery} /> :
                  user.role === 'transport_incharge' ? <TransportDashboard /> :
                    user.role === 'librarian' ? <LibrarianDashboard /> :
                      user.role === 'driver' ? <DriverHome /> :
                        user.role === 'coordinator' ? <CoordinatorHome searchQuery={searchQuery} user={user} /> :
                          user.role === 'teacher' ? <TeacherHome user={user} searchQuery={searchQuery} /> :
                            <StudentHome user={user} searchQuery={searchQuery} />
          } />

          <Route path="/dashboard" element={
            user.role === 'superadmin' ? <SuperAdminDashboard /> :
              user.role === 'admin' ? <AdminHome searchQuery={searchQuery} onSupportClick={() => setIsTechModalOpen(true)} /> :
                user.role === 'finance' ? <FinanceDashboard searchQuery={searchQuery} /> :
                  user.role === 'transport_incharge' ? <TransportDashboard /> :
                    user.role === 'librarian' ? <LibrarianDashboard /> :
                      user.role === 'driver' ? <DriverHome /> :
                        user.role === 'coordinator' ? <CoordinatorHome user={user} searchQuery={searchQuery} /> :
                          user.role === 'teacher' ? <TeacherHome user={user} searchQuery={searchQuery} /> :
                            <StudentHome user={user} searchQuery={searchQuery} />
          } />

          <Route path="/admin/dashboard" element={user.role === 'admin' ? <AdminHome searchQuery={searchQuery} /> : <Navigate to="/" />} />

          {/* SuperAdmin Specific Routes - Day 64 */}
          <Route path="/superadmin/dashboard" element={<SuperAdminDashboard />} />
          <Route path="/superadmin/onboard" element={<SuperAdminOnboard />} />
          <Route path="/superadmin/account" element={<SuperAdminAccount user={user} />} />
          <Route path="/superadmin/technical" element={<SuperAdminTechnical />} />

          {/* Timetable & Admin Management */}
          <Route path="/timetable" element={['teacher', 'coordinator'].includes(user.role) ? <TeacherSchedule user={user} /> : <Timetable user={user} />} />
          <Route path="/admin/timetable" element={<AdminTimetable />} />
          <Route path="/admin/student-report/:studentId" element={<StudentDetail />} /> {/* DAY 87: Deep Profile Route */}
          <Route path="/admin/edit-timetable" element={<AdminEditTimetable />} /> {/* Naya Module */}
          <Route path="/student/fees" element={<StudentFees />} />
          <Route path="/admin/attendance-report" element={<AdminAttendance />} />
          <Route path="/admin/global-notice" element={<AdminGlobalNotice />} />
          <Route path="/admin/manage-users" element={<ManageUsers />} />
          <Route path="/admin/add-student" element={<AddStudent />} />
          <Route path="/admin/add-teacher" element={<AddTeacher />} />
          <Route path="/admin/datesheet" element={<AdminDatesheet user={user} />} />
          <Route path="/admin/manage-datesheets" element={<AdminManageDatesheets />} />
          <Route path="/admin/school-logo" element={<AdminSchoolLogo />} />
          <Route path="/admin/admit-card" element={<AdminAdmitCard />} />
          <Route path="/admin/manage-admit-cards" element={<AdminManageAdmitCards />} />
          <Route path="/teacher/results" element={<TeacherUploadResult user={user} />} />
          <Route path="/admin/academic-calendar" element={<AdminAcademicCalendar />} />
          <Route path="/admin/feedback" element={<AdminFeedback />} />
          <Route path="/admin/session-upgrade" element={<SessionPromotion />} />
          <Route path="/admin/faculty-tracking" element={['admin', 'coordinator'].includes(user.role) ? <FacultyTracking /> : <Navigate to="/" />} />
          <Route path="/admin/faculty-schedule/:empId" element={['admin', 'coordinator'].includes(user.role) ? <FacultyScheduleView /> : <Navigate to="/" />} />
          <Route path="/admin/fees" element={<AdminFeesDetails />} />
          <Route path="/driver/home" element={<DriverHome />} />
          <Route path="/admin/attendance-monitor" element={<AdminAttendanceMonitor />} />
          <Route path="/admin/academic-performance" element={<AdminAcademicPerformance />} />
          <Route
            path="/teaching-planner"
            element={
              user.role === 'admin' || user.permissions?.manageTeachingPlans
                ? <TeachingPlannerHub mode="manage" />
                : <Navigate to="/" />
            }
          />
          <Route
            path="/my-teaching-plan"
            element={
              ['teacher', 'coordinator'].includes(user.role)
                ? <TeachingPlannerHub mode="teacher" />
                : <Navigate to="/" />
            }
          />

          {/* Transport Realted filepath */}
          <Route path="/admin/transport-setup" element={<TransportSetup />} />
          <Route path="/transport/dashboard" element={<TransportDashboard />} />
          <Route path="/transport/manage" element={<ManageFleet />} />
          <Route path="/transport/live-tracking" element={<LiveTracking />} />
          <Route path="/transport/assign" element={<AssignTransport />} />
          <Route path="/transport/route-students" element={<RouteStudents />} />
          <Route path="/transport/attendance-viewer" element={<RouteAttendanceViewer />} />
          <Route path="/student/transport-fees" element={<TransportFees />} />
          <Route path="/transport/exemptions" element={<TransportExemptions />} />
          <Route path="/finance/transport-ledger/:id" element={<TransportLedger />} />
          <Route path="/admin/library-setup" element={<LibrarySetup />} />
          <Route path="/admin/user-profile/:id" element={<UserProfile />} />

          {/* 🔥 LIBRARY ROUTE 🔥 */}
          <Route path="/librarian/dashboard" element={<LibrarianDashboard />} />
          <Route path="/library/catalogue" element={<BookCatalogue />} />
          <Route path="/library/issue" element={<IssueReturn />} />
          <Route path="/library/overdue" element={<OverdueBooks />} />
          <Route path="/library/members" element={<LibraryMembers />} />
          <Route path="/library/settings" element={<LibrarySettings />} />
          <Route path="/library/reports" element={<LibraryReports />} />

          {/* Academic & Feature Routes */}
          <Route path="/assignments" element={<StudentAssignments user={user} />} />
          <Route path="/attendance" element={user.role === 'student' ? <StudentAttendance /> : <AttendanceDetails />} />
          {/* <Route path="/fees" element={<Fees user={user} />} /> */}
          <Route path="/notices" element={<Notifications />} />
          <Route path="/academic" element={<Academic />} />
          <Route path="/support" element={<Support />} />
          <Route path="/notice-feed" element={<NoticeFeed user={user} />} />
          <Route path="/exams" element={<Exams />} />
          <Route path="/transport" element={<Transport />} />
          <Route path="/id-card" element={<IDCard user={user} />} />
          <Route path="/library" element={<Library />} />
          <Route path="/library/digital" element={<DigitalMaterial />} />
          <Route path="/live-class" element={<StudentLiveClass />} />
          <Route path="/class-diary" element={<ClassDiary />} />
          <Route path="/leave" element={<LeaveRequest />} />
          <Route path="/student/leave-history" element={<StudentLeaveHistory />} />
          <Route path="/my-subjects" element={<MySubjects user={user} />} />
          <Route path="/syllabus" element={<StudentSyllabus user={user} />} />
          <Route path="/exam-datesheet" element={<StudentDatesheet user={user} />} />
          <Route path="/admit-card" element={<StudentAdmitCard user={user} />} />
          <Route path="/exam-results" element={<StudentExamResult />} />
          <Route path="/holidays" element={<StudentAcademicCalendar />} />
          <Route path="/performance" element={<StudentPerformance />} />
          <Route path="/requests" element={<Requests />} />
          <Route path="/mentors" element={<Mentorship />} />
          <Route path="/syllabus" element={<Syllabus user={user} />} />
          <Route path="/student/feedback" element={<StudentFeedback />} />

          {/* Teacher Specific Routes */}
          <Route path="/teacher/leave-requests" element={<LeaveReview />} />
          <Route path="/teacher/calendar" element={<TeacherAcademicCalendar />} />
          <Route path="/teacher/attendance" element={<TeacherAttendance user={user} />} />
          <Route path="/teacher/students" element={<TeacherStudentList user={user} />} />
          <Route path="/teacher/assignments" element={<TeacherAssignments user={user} />} />
          <Route path="/teacher/grade/:assignmentId" element={<TeacherGrading />} />
          <Route path="/teacher/notices" element={<TeacherNotices />} />
          <Route path="/teacher/support" element={<TeacherSupport />} />
          <Route path="/teacher/upload-syllabus" element={<TeacherUploadSyllabus user={user} />} />
          <Route path="/teacher/live-class" element={<TeacherLiveClass user={user} />} />
          <Route path="/teacher/datesheet" element={<TeacherDatesheet />} />

          {/* --- FINANCE MODULE ROUTES --- */}
          <Route path="/finance/dashboard" element={<FinanceDashboard searchQuery={searchQuery} />} />
          <Route path="/finance/fee-setup" element={<FeeSetup />} />
          <Route path="/finance/gateway" element={<FinanceGateway />} />
          {/* <Route path="/finance/fees" element={<StudentsFees />} /> */}
          <Route path="/finance/reports" element={<FeeReports />} />
          <Route path="/finance/add-payment" element={<AddPayment />} />
          <Route path="/finance/receipt/:id" element={<FeeReceipt />} />
          <Route path="/finance/installments" element={<Installments />} />
          <Route path="/finance/fees-tracker" element={<FeesTracker />} />
          <Route path="/finance/student-ledger/:id" element={<StudentLedger />} />
          <Route path="/student/checkout" element={<StudentCheckout />} />
          <Route path="/student/payment-methods" element={<PaymentMethods />} />
          <Route path="/finance/fees-notice" element={<FeesNoticeManager />} />
          <Route path="/finance/concessions" element={<FeeConcessions />} />
          <Route path="/admin/concessions" element={<FeeConcessions />} />
          <Route path="/admin/gateway" element={<AdminGateway />} />
          <Route path="/finance/extra-charges" element={<ExtraCharges />} />
          <Route path="/admin/extra-charges" element={<ExtraCharges />} />
          <Route path="/finance/alumni-dues" element={<AlumniDues />} />
          <Route path="/admin/alumni-dues" element={<AlumniDues />} />

          {/* Coordinator, Staff Attendance & QR, Arrangements, Teaching Logs & Payroll */}
          <Route path="/coordinator/dashboard" element={<CoordinatorHome user={user} searchQuery={searchQuery} />} />
          <Route path="/staff/attendance" element={<StaffAttendanceHub user={user} />} />
          <Route path="/staff/arrangements" element={<MorningArrangements user={user} />} />
          <Route path="/staff/my-attendance" element={<MyStaffAttendance user={user} />} />
          <Route path="/staff/my-payslips" element={<MyPayslips user={user} />} />
          <Route path="/teaching-logs" element={<TeachingLogHub user={user} mode="teacher" />} />
          <Route path="/teaching-logs/audit" element={<TeachingLogHub user={user} mode="audit" />} />
          <Route path="/payroll" element={<PayrollHub user={user} />} />

          {/* User Profile & Security */}
          <Route path="/my-account" element={user.role === 'superadmin' ? <SuperAdminAccount user={user} /> : <MyAccount user={user} />} />
          <Route path="/settings" element={<Settings user={user} />} />
          <Route path="/change-password" element={<ChangePassword />} />

          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </AdminLayout>

      <AnimatePresence>
        {isTechModalOpen && (
          <TechnicalSupportModal
            isOpen={isTechModalOpen}
            onClose={() => setIsTechModalOpen(false)}
            user={user}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
     {livePushToast && (
       <motion.div
         initial={{ opacity: 0, y: -30, scale: 0.96 }}
         animate={{ opacity: 1, y: 0, scale: 1 }}
         exit={{ opacity: 0, y: -30, scale: 0.96 }}
         onClick={() => {
           const target = resolveWebPushRoute(livePushToast.route, user?.role);
           setLivePushToast(null);
           navigate(target);
         }}
         className="fixed top-5 right-5 z-[120] max-w-sm w-[calc(100%-2.5rem)] cursor-pointer bg-slate-900/95 text-white border border-sky-400/40 rounded-2xl p-4 shadow-2xl backdrop-blur-xl flex items-start gap-3"
       >
         <div className="p-2 rounded-xl bg-sky-500/20 text-sky-400 shrink-0 mt-0.5">
           <Zap size={18} />
         </div>
         <div className="min-w-0 flex-1">
           <p className="text-sm font-black leading-snug">{livePushToast.title}</p>
           {livePushToast.body && (
             <p className="text-xs text-slate-300 mt-0.5 line-clamp-3">{livePushToast.body}</p>
           )}
           <p className="text-[10px] font-bold text-sky-400 uppercase tracking-wider mt-1.5">
             Click to open
           </p>
         </div>
         <button
           type="button"
           onClick={(e) => {
             e.stopPropagation();
             setLivePushToast(null);
           }}
           className="text-slate-400 hover:text-white p-1"
         >
           <X size={16} />
         </button>
       </motion.div>
     )}
   </AnimatePresence>
   
      {/* BottomNav sirf Student aur Teacher ke Home Page par dikhega */}
      {showBottomNav && (
        <div className="print:hidden fixed bottom-0 left-0 w-full z-40">
          <BottomNav />
        </div>
      )}
    </div>
  );
}

export default App;