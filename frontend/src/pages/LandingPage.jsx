import React, { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence, useScroll, useTransform, useSpring } from "framer-motion";
import { useNavigate, Link } from "react-router-dom";
import LeadCaptureModal from "../components/LeadCaptureModal";
import LandingInteractiveOS from "../components/LandingInteractiveOS";
import Lenis from "lenis";
import {
  TiltSpotlightCard,
  CampusOrbitalSystem,
  LiveBusRouteAnimator,
  DayInLifeScrollytelling,
} from "../components/LandingKineticExtras";
import API from "../api";
import {
  ArrowRight, Bot, Users, GraduationCap, School, CheckCircle2,
  ChevronDown, Star, BarChart3, CreditCard, MessageSquare,
  Calendar, Shield, BookOpen, Menu, X, Sparkles, Zap, Bus,
  ClipboardCheck, FileText, Clock, Smartphone, Check,
  AlertTriangle, PlayCircle, Building2, Award, Lock,
  Database, KeyRound, Layers, Cpu, Bell
} from "lucide-react";

const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.soleristicai.eduflowai";
const APP_STORE_URL = "https://apps.apple.com/in/app/eduflowai/idYOUR_APPLE_ID";

function StoreDownloadButtons({ dark = false }) {
  const [platform, setPlatform] = useState("desktop");

  useEffect(() => {
    const ua = navigator.userAgent || navigator.vendor || window.opera || "";
    const isAndroid = /android/i.test(ua);
    const isIOS =
      /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    if (isAndroid) setPlatform("android");
    else if (isIOS) setPlatform("ios");
    else setPlatform("desktop");
  }, []);

  const showPlayStore = platform === "android" || platform === "desktop";
  const showAppStore = platform === "ios" || platform === "desktop";

  const btnStyle = dark
    ? "bg-slate-950/90 hover:bg-slate-900 text-white border-white/25"
    : "bg-slate-900 hover:bg-slate-800 text-white border-slate-700/80";

  return (
    <div className="flex flex-wrap justify-center items-center gap-3">
      {/* Google Play Store Button (Android + Desktop) */}
      {showPlayStore && (
        <a
          href={PLAY_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center gap-3 px-5 py-2.5 rounded-2xl border shadow-lg hover:-translate-y-0.5 active:scale-95 transition-all ${btnStyle}`}
        >
          <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0 text-emerald-400" fill="currentColor">
            <path d="M3.609 1.814L13.792 12 3.61 22.186a.996.996 0 0 1-.61-.92V2.734a1 1 0 0 1 .609-.92zm10.89 10.893l2.302 2.302-10.937 6.333 8.635-8.635zm3.199-3.198l2.807 1.626a1 1 0 0 1 0 1.73l-2.808 1.626L15.206 12l2.492-2.491zM5.864 2.658L16.8 8.99l-2.302 2.302-8.634-8.634z" />
          </svg>
          <div className="text-left leading-tight">
            <span className="block text-[9px] font-bold uppercase tracking-widest text-slate-300">
              Get it on
            </span>
            <span className="block text-sm font-black tracking-tight">Google Play</span>
          </div>
        </a>
      )}

      {/* Apple App Store Button (iPhone/iPad + Desktop) */}
      {showAppStore && (
        <a
          href={APP_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center gap-3 px-5 py-2.5 rounded-2xl border shadow-lg hover:-translate-y-0.5 active:scale-95 transition-all ${btnStyle}`}
        >
          <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0 text-white" fill="currentColor">
            <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.09-.52 2.72-1.3z" />
          </svg>
          <div className="text-left leading-tight">
            <span className="block text-[9px] font-bold uppercase tracking-widest text-slate-300">
              Download on the
            </span>
            <span className="block text-sm font-black tracking-tight">App Store</span>
          </div>
        </a>
      )}
    </div>
  );
}

const ALL_MODULES = [
  { title: "Holiday-Aware AI Datesheet", desc: "Auto-skips Sundays & calendar holidays with random/custom gaps and editable A4 PDFs.", cat: "exams", icon: Calendar, tag: "AI Powered" },
  { title: "Admit Card & Fee-Hold Engine", desc: "Auto-hold fee defaulters, ignore specific students, or print 4-per-page horizontal cut strips offline.", cat: "exams", icon: ClipboardCheck, tag: "New" },
  { title: "Executive Fee & Ledger OS", desc: "Academic, transport, concessions, extra fines, carry-forward & alumni No-Dues clearance.", cat: "finance", icon: CreditCard, tag: "Core" },
  { title: "Smart Attendance System", desc: "30-second roll call with instant parent notifications and monthly attendance analytics.", cat: "academics", icon: CheckCircle2, tag: "Core" },
  { title: "Timetable & Live Faculty Radar", desc: "Conflict-free class matrices, recess slots, ongoing period detection & teacher load tracking.", cat: "academics", icon: Clock, tag: "Core" },
  { title: "Date-Locked Class Diary", desc: "Period-wise homework dispatch with student completion checklists and session boundary lock.", cat: "academics", icon: BookOpen, tag: "Popular" },
  { title: "Academic Calendar & Planner", desc: "Multi-day holidays, exams, PTMs, faculty working-day stats and annual PDF export.", cat: "academics", icon: Calendar, tag: "Core" },
  { title: "Performance & Result Analysis", desc: "Automated mark-sheets, rank lists, subject trends, and parent-ready digital report cards.", cat: "exams", icon: BarChart3, tag: "Analytics" },
  { title: "Transport & Route Management", desc: "Bus routes, stop-wise billing, exempted months, and live driver/transport dashboards.", cat: "campus", icon: Bus, tag: "Ops" },
  { title: "Library Management System", desc: "Book cataloging, issue/return tracking, overdue fines, and dedicated librarian portal.", cat: "campus", icon: FileText, tag: "Ops" },
  { title: "Anonymous Teacher Feedback", desc: "Session-based student evaluations with 5-star analytics and executive faculty reports.", cat: "academics", icon: MessageSquare, tag: "Insights" },
  { title: "Digital Student ID Cards", desc: "Auto-formatted printable ID cards synced with student photos, blood group & roll numbers.", cat: "campus", icon: Award, tag: "Automation" },
  { title: "Notices, Events & Mentorship", desc: "Targeted announcements, leave approvals, live classroom links & student mentorship logs.", cat: "campus", icon: Users, tag: "Comms" },
  { title: "Web + Android + iOS Apps", desc: "Role-specific portals with synchronized Dark & Light mode and 24/7 technical support.", cat: "platform", icon: Smartphone, tag: "Cross-Platform" },
  { title: "Role-Based Security & Support", desc: "Isolated multi-school data, encrypted credentials, session archiving & built-in helpdesk.", cat: "platform", icon: Shield, tag: "Enterprise" },
];

const FAQ_DATA = [
  {
    q: "How fast can our school go live on EduFlowAI?",
    a: "Most schools go live within 48 to 72 hours. Our onboarding team imports your existing student and staff Excel sheets, configures class fee structures, and trains teachers in a single 45-minute live session."
  },
  {
    q: "Can we control Admit Cards for students with pending fees or print offline?",
    a: "Yes. EduFlowAI syncs directly with your live fee ledger. You can auto-hold pending fee students, selectively ignore/exempt individual students in 1 click, or print compact 4-per-page horizontal admit card strips offline without even publishing online."
  },
  {
    q: "Do parents, students, and teachers get dedicated mobile apps?",
    a: "Yes! Every plan includes our responsive Web Dashboard plus native Android & iOS mobile apps with unified Dark/Light mode, instant homework diary updates, fee receipts, timetables, and hall tickets."
  },
  {
    q: "How secure is our institution's student and financial data?",
    a: "All data is isolated per school on encrypted cloud infrastructure with strict role-based access (Admin, Finance, Teacher, Student, Librarian, Transport), session boundary locks, and immutable fee receipt snapshots."
  },
  {
    q: "How does per-student pricing work if our student strength changes?",
    a: "You only pay for active students managed on the platform — ₹20/student/month on Starter (min ₹1,000/mo) and ₹15/student/month on Professional (min ₹4,500/mo). You can scale up seamlessly as admissions grow."
  },
  {
    q: "Can we customize workflows or manage multiple branches?",
    a: "Absolutely. Our Enterprise plan supports multi-branch campuses, custom approval workflows, custom reports, transport fleets, and a dedicated account manager for your institution."
  }
];

const TESTIMONIALS = [
  {
    quote: "EduFlowAI replaced 6 different registers and WhatsApp groups in a single week. Our fee recovery jumped and exam scheduling now takes 5 minutes instead of 3 days.",
    role: "Principal",
    school: "NVS Public School",
    metric: "80% less paperwork"
  },
  {
    quote: "The Admit Card Fee-Hold and 4-per-page strip printing saved us thousands of rupees in paper and cleared pending dues right before mid-terms.",
    role: "Director",
    school: "Sri Chaitanya School",
    metric: "3x faster fee clearance"
  },
  {
    quote: "Teachers love assigning class diaries right from their timetable, and parents finally stopped calling the front desk for exam dates and homework.",
    role: "Administrator",
    school: "Apollo International School",
    metric: "95% parent app adoption"
  }
];

export default function LandingPage() {
  const navigate = useNavigate();
  const heroRef = useRef(null);
  const lenisRef = useRef(null);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFAQ, setOpenFAQ] = useState(0);
  const [activeSection, setActiveSection] = useState("home");
  const [scrolled, setScrolled] = useState(false);

  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px) and (pointer: fine)");
    const onChange = (e) => setIsDesktop(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  useEffect(() => {
    const unlockScroll = () => {
      document.body.style.removeProperty("overflow");
      document.body.style.removeProperty("position");
      document.body.style.removeProperty("top");
      document.body.style.removeProperty("width");
      document.body.style.removeProperty("touch-action");
      document.documentElement.style.removeProperty("overflow");
      document.documentElement.style.removeProperty("touch-action");
    };

    if (isLeadModalOpen) {
      if (isDesktop) {
        lenisRef.current?.stop();
        document.body.style.overflow = "hidden";
      }
    } else {
      // Mobile keyboard open ho toh pehle cleanly close/blur karo
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      unlockScroll();
      lenisRef.current?.start();
      const t = setTimeout(() => {
        unlockScroll();
        lenisRef.current?.resize();
      }, 250);
      return () => clearTimeout(t);
    }

    return () => {
      unlockScroll();
      lenisRef.current?.start();
    };
  }, [isLeadModalOpen, isDesktop]);
  const [selectedPlanType, setSelectedPlanType] = useState("General");

  const [moduleTab, setModuleTab] = useState("all");
  const [studentCount, setStudentCount] = useState(500);

  // Live Backend Stats (Instant credible fallback + real DB sync)
  const [platformStats, setPlatformStats] = useState({
    liveConnected: false,
    institutions: 12,
    studentsManaged: 4500,
    facultyActive: 240,
    receiptsProcessed: 18500,
    examsAutomated: 120,
    uptime: "99.9%"
  });

  // Top Scroll Progress Beam
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 24, restDelta: 0.001 });

  // 3D Hero Stage Scroll Parallax
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"]
  });
  const heroTilt = useTransform(heroScroll, [0, 0.55], [12, 0]);
  const heroScale = useTransform(heroScroll, [0, 0.55], [0.94, 1]);
  const heroY = useTransform(heroScroll, [0, 0.7], [0, -35]);

  const openLeadModal = (type) => {
    setSelectedPlanType(type);
    setIsLeadModalOpen(true);
  };

  const scrollToSection = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  // Fetch live platform telemetry from backend
  useEffect(() => {
    API.get("/public/landing-stats")
      .then(({ data }) => {
        if (data && typeof data.studentsManaged === "number") {
          setPlatformStats(data);
        }
      })
      .catch(() => { /* Graceful baseline already displayed */ });
  }, []);


  useEffect(() => {
    // Android / iPhone par native touch scroll use hoga — page kabhi freeze nahi hoga
    const isDesktopPointer = window.matchMedia("(pointer: fine)").matches;
    if (!isDesktopPointer) return;

    const lenis = new Lenis({ duration: 1.2, smoothWheel: true });
    lenisRef.current = lenis;
    let rafId;
    const raf = (time) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  // Scroll-Spy Navigation
  useEffect(() => {
    const sections = ["home", "ecosystem", "showcase", "daylife", "modules", "ai", "pricing", "faq"];
    const handleScroll = () => {
      setScrolled(window.scrollY > 24);
      const scrollPos = window.scrollY + 190;
      for (const sec of sections) {
        const el = document.getElementById(sec);
        if (el && scrollPos >= el.offsetTop && scrollPos < el.offsetTop + el.offsetHeight) {
          setActiveSection(sec);
          break;
        }
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const filteredModules = useMemo(() => {
    if (moduleTab === "all") return ALL_MODULES;
    return ALL_MODULES.filter((m) => m.cat === moduleTab);
  }, [moduleTab]);

  // Dynamic ROI & Pricing Calculation
  const pricingCalc = useMemo(() => {
    if (studentCount <= 300) {
      const monthly = Math.max(1000, studentCount * 20);
      return {
        recommended: "Starter",
        rate: "₹20",
        monthly,
        hoursSaved: Math.round(studentCount * 0.18),
        paperSaved: Math.round(studentCount * 14)
      };
    }
    if (studentCount <= 1500) {
      const monthly = Math.max(4500, studentCount * 15);
      return {
        recommended: "Professional",
        rate: "₹15",
        monthly,
        hoursSaved: Math.round(studentCount * 0.22),
        paperSaved: Math.round(studentCount * 18)
      };
    }
    return {
      recommended: "Enterprise",
      rate: "Custom",
      monthly: null,
      hoursSaved: Math.round(studentCount * 0.25),
      paperSaved: Math.round(studentCount * 20)
    };
  }, [studentCount]);

  const navLinks = [
    { id: "home", label: "Home" },
    { id: "ecosystem", label: "Ecosystem" },
    { id: "showcase", label: "Live OS" },
    { id: "daylife", label: "School Day" },
    { id: "modules", label: "Modules" },
    { id: "pricing", label: "Pricing" },
    { id: "faq", label: "FAQ" }
  ];

  return (
    <div className="bg-[#F6F9FE] text-slate-900 min-h-screen relative overflow-x-clip font-sans selection:bg-[#42A5F5]/20 selection:text-[#1E6FD9]">

      {/* ==================== TOP SCROLL PROGRESS BEAM ==================== */}
      <motion.div
        style={{ scaleX }}
        className="fixed top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#42A5F5] via-[#2563EB] to-cyan-400 origin-left z-[100]"
      />

      {/* ==================== AMBIENT ANIMATED AURORA & DOT GRID ==================== */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage: "radial-gradient(#94a3b8 1px, transparent 1px)",
            backgroundSize: "32px 32px"
          }}
        />
        <motion.div
          animate={{ x: [0, 45, 0], y: [0, 30, 0], scale: [1, 1.08, 1] }}
          transition={{ duration: 15, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-24 -left-24 w-[560px] h-[560px] bg-[#42A5F5]/25 rounded-full blur-[160px]"
        />
        <motion.div
          animate={{ x: [0, -50, 0], y: [0, 35, 0], scale: [1, 1.12, 1] }}
          transition={{ duration: 19, repeat: Infinity, ease: "easeInOut" }}
          className="absolute top-[30%] -right-24 w-[540px] h-[540px] bg-cyan-400/20 rounded-full blur-[160px]"
        />
        <motion.div
          animate={{ x: [0, 30, 0], y: [0, -30, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
          className="absolute bottom-0 left-[22%] w-[520px] h-[440px] bg-indigo-400/20 rounded-full blur-[160px]"
        />
      </div>

      <div className="relative z-10">

        {/* ==================== FLOATING GLASS NAVBAR ==================== */}
        <header className="fixed top-0 left-0 right-0 z-50 px-4 sm:px-6 pt-3 transition-all duration-300">
          <nav
            className={`max-w-7xl mx-auto rounded-2xl transition-all duration-300 px-4 sm:px-6 py-3 flex justify-between items-center ${scrolled
                ? "bg-white/88 backdrop-blur-xl shadow-[0_14px_40px_rgba(15,23,42,0.08)] border border-white/70"
                : "bg-white/65 backdrop-blur-md border border-white/40"
              }`}
          >
            <button
              type="button"
              onClick={() => scrollToSection("home")}
              className="flex items-center gap-3 group"
            >
              <img
                src="/logo.png.jpeg"
                alt="EduFlowAI"
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover border-2 border-blue-100 shadow-md group-hover:scale-105 transition-transform"
              />
              <div className="text-left">
                <span className="font-black text-xl sm:text-2xl tracking-tight bg-gradient-to-r from-[#42A5F5] via-[#2563EB] to-indigo-600 bg-clip-text text-transparent block leading-none">
                  EduFlowAI
                </span>
                <span className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">
                  By SoleristicAI
                </span>
              </div>
            </button>

            <div className="hidden xl:flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/60">
              {navLinks.map((link) => {
                const isActive = activeSection === link.id;
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => scrollToSection(link.id)}
                    className={`px-3.5 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all duration-200 ${isActive
                        ? "bg-white text-[#1E6FD9] shadow-sm"
                        : "text-slate-600 hover:text-[#1E6FD9]"
                      }`}
                  >
                    {link.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="hidden sm:inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-slate-700 hover:text-[#1E6FD9] hover:bg-blue-50 transition-all"
              >
                Portal Login
              </button>
              <button
                type="button"
                onClick={() => openLeadModal("General")}
                className="hidden md:inline-flex items-center gap-1.5 bg-gradient-to-r from-[#42A5F5] to-[#2563EB] text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-blue-500/25 hover:brightness-105 active:scale-95 transition-all"
              >
                Book Demo <ArrowRight size={14} />
              </button>

              <button
                type="button"
                className="xl:hidden p-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-[#42A5F5]"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              >
                {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
              </button>
            </div>
          </nav>

          {/* Mobile Drawer */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="xl:hidden mt-2 max-w-7xl mx-auto bg-white/95 backdrop-blur-xl rounded-2xl border border-slate-200 shadow-2xl p-4 space-y-1"
              >
                {navLinks.map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => {
                      scrollToSection(link.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full text-left px-4 py-3 rounded-xl text-sm font-black ${activeSection === link.id ? "bg-blue-50 text-[#1E6FD9]" : "text-slate-700"
                      }`}
                  >
                    {link.label}
                  </button>
                ))}
                <div className="pt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigate("/login");
                      setMobileMenuOpen(false);
                    }}
                    className="py-3 rounded-xl bg-slate-100 text-slate-800 font-black text-xs uppercase"
                  >
                    Portal Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      openLeadModal("General");
                    }}
                    className="py-3 rounded-xl bg-gradient-to-r from-[#42A5F5] to-[#2563EB] text-white font-black text-xs uppercase"
                  >
                    Book Demo
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        {/* ==================== 1. CINEMATIC HERO + 3D SCROLL STAGE ==================== */}
        <section id="home" ref={heroRef} className="relative pt-32 sm:pt-40 pb-20 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto text-center">

            <motion.div
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white/85 backdrop-blur-md border border-blue-200/80 shadow-sm text-xs font-black text-[#1E6FD9]"
            >
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              Next-Gen AI Education Operating System • By SoleristicAI
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 26 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08 }}
              className="text-4xl sm:text-6xl lg:text-[4.8rem] font-black tracking-tight text-slate-900 mt-7 leading-[1.04] max-w-5xl mx-auto"
            >
              Run Your Entire School on{" "}
              <span className="bg-gradient-to-r from-[#42A5F5] via-[#2563EB] to-indigo-600 bg-clip-text text-transparent">
                One Living, Breathing OS.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.16 }}
              className="max-w-3xl mx-auto mt-6 text-base sm:text-xl text-slate-600 font-medium leading-relaxed"
            >
              Executive Fees, Holiday-Smart Datesheets, Admit Cards with Live Fee-Hold &amp; 4-Strip Printing,
              Smart Timetables, Date-Locked Class Diaries, Bus Fleet Tracking &amp; 24/7 AI Agents — synced
              live across <strong className="text-slate-800">Web, Android &amp; iOS</strong>.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.24 }}
              className="mt-9 flex flex-wrap justify-center gap-3.5"
            >
              <button
                type="button"
                onClick={() => openLeadModal("General")}
                className="group bg-gradient-to-r from-[#42A5F5] to-[#2563EB] text-white px-8 py-4 rounded-2xl font-black text-sm uppercase tracking-wider shadow-[0_18px_40px_rgba(37,99,235,0.34)] hover:brightness-105 hover:-translate-y-0.5 active:scale-95 transition-all flex items-center gap-2.5"
              >
                Book Personalized Demo
                <ArrowRight size={17} className="group-hover:translate-x-1 transition-transform" />
              </button>

              <button
                type="button"
                onClick={() => scrollToSection("showcase")}
                className="bg-white/90 backdrop-blur-md text-slate-800 border border-slate-200 hover:border-[#42A5F5] hover:text-[#1E6FD9] px-7 py-4 rounded-2xl font-black text-sm uppercase tracking-wider shadow-sm hover:-translate-y-0.5 active:scale-95 transition-all flex items-center gap-2"
              >
                <PlayCircle size={18} className="text-[#42A5F5]" /> Test Live Sandbox
              </button>
            </motion.div>

            {/* Trust Micro-Badges */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.36 }}
              className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs font-bold text-slate-500"
            >
              <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-500" /> Live in 48 Hours</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-500" /> Web + Android + iOS</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-500" /> Offline 4-Strip Admit Cards</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-500" /> Dedicated Onboarding</span>
            </motion.div>

            <div className="mt-7">
              <StoreDownloadButtons />
            </div>

            {/* 3D Scroll-Tilting Executive Command Stage */}
            <div className="mt-14 relative max-w-6xl mx-auto" style={{ perspective: "1400px" }}>
              {/* Floating Animated Side Cards (Desktop) */}
              <motion.div
                initial={{ opacity: 0, x: -50 }}
                animate={{ opacity: 1, x: 0, y: [0, -8, 0] }}
                transition={{
                  opacity: { delay: 0.5, duration: 0.5 },
                  x: { delay: 0.5, type: "spring", stiffness: 80 },
                  y: { duration: 4.5, repeat: Infinity, ease: "easeInOut" }
                }}
                className="hidden xl:flex items-center gap-3 absolute -left-8 top-12 z-30 bg-white/95 backdrop-blur-xl p-3.5 rounded-2xl shadow-2xl border border-emerald-200/80"
              >
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                  <CreditCard size={18} />
                </div>
                <div className="text-left">
                  <p className="text-[10px] font-black uppercase text-emerald-600">UPI Fee Verified</p>
                  <p className="text-xs font-black text-slate-800">₹4,500 • Receipt #EF-2091</p>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: 50 }}
                animate={{ opacity: 1, x: 0, y: [0, 9, 0] }}
                transition={{
                  opacity: { delay: 0.65, duration: 0.5 },
                  x: { delay: 0.65, type: "spring", stiffness: 80 },
                  y: { duration: 5.2, repeat: Infinity, ease: "easeInOut" }
                }}
                className="hidden xl:flex items-center gap-3 absolute -right-8 top-28 z-30 bg-white/95 backdrop-blur-xl p-3.5 rounded-2xl shadow-2xl border border-blue-200/80"
              >
                <div className="p-2.5 rounded-xl bg-blue-50 text-[#42A5F5]">
                  <Sparkles size={18} />
                </div>
                <div className="text-left">
                  <p className="text-[10px] font-black uppercase text-[#42A5F5]">AI Datesheet Ready</p>
                  <p className="text-xs font-black text-slate-800">2 Holidays Auto-Skipped</p>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: -40 }}
                animate={{ opacity: 1, x: 0, y: [0, 7, 0] }}
                transition={{
                  opacity: { delay: 0.8, duration: 0.5 },
                  x: { delay: 0.8, type: "spring", stiffness: 80 },
                  y: { duration: 6, repeat: Infinity, ease: "easeInOut" }
                }}
                className="hidden xl:flex items-center gap-3 absolute -left-6 bottom-12 z-30 bg-slate-900/95 text-white backdrop-blur-xl p-3.5 rounded-2xl shadow-2xl border border-amber-400/30"
              >
                <div className="p-2.5 rounded-xl bg-amber-400/20 text-amber-400">
                  <Bus size={18} />
                </div>
                <div className="text-left">
                  <p className="text-[10px] font-black uppercase text-amber-400">Bus Route #04</p>
                  <p className="text-xs font-black">Reached Campus Gate</p>
                </div>
              </motion.div>

              <motion.div
                style={isDesktop ? { rotateX: heroTilt, scale: heroScale, y: heroY } : undefined}
                className="bg-slate-950 rounded-[2.2rem] p-3 sm:p-4 shadow-[0_40px_110px_rgba(15,23,42,0.3)] border border-slate-800"
              >
                <div className="bg-gradient-to-br from-[#0F172A] via-[#131C31] to-[#0B1120] rounded-[1.6rem] p-5 sm:p-7 text-left text-white space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#42A5F5] to-[#2563EB] flex items-center justify-center font-black text-sm">
                        E
                      </div>
                      <div>
                        <p className="text-sm font-black tracking-tight">EduFlowAI Executive Command</p>
                        <p className="text-[11px] font-semibold text-slate-400">
                          Session 2026–2027 • Multi-Role Real-Time Telemetry
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-black uppercase flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {platformStats.uptime} Uptime
                      </span>
                      <span className="px-3 py-1 rounded-full bg-blue-500/15 border border-blue-500/30 text-[#42A5F5] text-[10px] font-black uppercase">
                        Web + Mobile Synced
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {[
                      { label: "Students Managed", value: `${platformStats.studentsManaged.toLocaleString("en-IN")}+`, sub: "Active digital profiles", color: "text-[#42A5F5]" },
                      { label: "Receipts Processed", value: `${platformStats.receiptsProcessed.toLocaleString("en-IN")}+`, sub: "Verified fee ledgers", color: "text-emerald-400" },
                      { label: "Admin Time Saved", value: "80%", sub: "Automated workflows", color: "text-amber-400" },
                      { label: "Exams Automated", value: `${platformStats.examsAutomated}+`, sub: "Holiday-free AI matrices", color: "text-purple-400" }
                    ].map((kpi, i) => (
                      <div key={i} className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{kpi.label}</p>
                        <p className={`text-2xl sm:text-3xl font-black mt-1.5 ${kpi.color}`}>{kpi.value}</p>
                        <p className="text-[11px] font-semibold text-slate-500 mt-0.5">{kpi.sub}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-8 bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
                      <div className="flex justify-between items-center">
                        <p className="text-xs font-black uppercase tracking-wider text-slate-300">
                          Monthly Fee Collection Velocity
                        </p>
                        <span className="text-[11px] font-black text-emerald-400">+28.4% Faster Recovery</span>
                      </div>
                      <div className="flex items-end gap-2 sm:gap-3 h-28 pt-2">
                        {[38, 54, 48, 72, 65, 84, 78, 92, 87, 98].map((h, idx) => (
                          <motion.div
                            key={idx}
                            initial={{ height: 0 }}
                            whileInView={{ height: `${h}%` }}
                            viewport={{ once: true }}
                            transition={{ duration: 0.65, delay: idx * 0.05 }}
                            className="flex-1 rounded-t-lg bg-gradient-to-t from-[#2563EB] to-[#42A5F5] opacity-90 hover:opacity-100 transition-opacity"
                          />
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3">
                      <p className="text-xs font-black uppercase tracking-wider text-slate-300">
                        Live Campus Pulse
                      </p>
                      <div className="space-y-2.5 text-xs">
                        <div className="flex items-center justify-between bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                          <span className="font-bold text-slate-300">Today&apos;s Attendance</span>
                          <span className="font-black text-emerald-400">96.2%</span>
                        </div>
                        <div className="flex items-center justify-between bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                          <span className="font-bold text-slate-300">Diaries Synced</span>
                          <span className="font-black text-[#42A5F5]">48 / 48</span>
                        </div>
                        <div className="flex items-center justify-between bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                          <span className="font-bold text-slate-300">AI Workforce</span>
                          <span className="font-black text-amber-400">24/7 Live</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* ==================== 2. DUAL OPPOSING INFINITE MARQUEE ==================== */}
        <div className="py-5 border-y border-slate-200/80 bg-white/80 backdrop-blur-sm overflow-hidden space-y-3">
          <motion.div
            animate={{ x: ["0%", "-50%"] }}
            transition={{ duration: 26, repeat: Infinity, ease: "linear" }}
            className="flex gap-6 whitespace-nowrap w-max"
          >
            {[
              "Holiday-Aware AI Datesheets",
              "4-Per-Page Admit Card Strips",
              "Live Fee-Due Hold & Exemptions",
              "30-Second Mobile Attendance",
              "Timetable & Live Faculty Radar",
              "Date-Locked Class Diary",
              "Transport & Library ERP",
              "Alumni No-Dues Clearance",
              "Holiday-Aware AI Datesheets",
              "4-Per-Page Admit Card Strips",
              "Live Fee-Due Hold & Exemptions",
              "30-Second Mobile Attendance",
              "Timetable & Live Faculty Radar",
              "Date-Locked Class Diary"
            ].map((item, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-50/80 border border-blue-100 text-[11px] font-black uppercase tracking-wider text-[#1E6FD9]"
              >
                <Sparkles size={12} className="text-[#42A5F5]" /> {item}
              </span>
            ))}
          </motion.div>

          <motion.div
            animate={{ x: ["-50%", "0%"] }}
            transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
            className="flex gap-6 whitespace-nowrap w-max"
          >
            {[
              "Android & iOS Native Flutter Apps",
              "Unified Dark & Light Mode",
              "UPI Screenshot Verification",
              "Sibling Concessions & Scholarships",
              "Anonymous 5-Star Teacher Feedback",
              "Digital Student ID Cards",
              "Multi-Session Archiving",
              "24/7 AI Parent Assistant",
              "Android & iOS Native Flutter Apps",
              "Unified Dark & Light Mode",
              "UPI Screenshot Verification",
              "Sibling Concessions & Scholarships",
              "Anonymous 5-Star Teacher Feedback",
              "Digital Student ID Cards"
            ].map((item, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-100 border border-slate-200/80 text-[11px] font-black uppercase tracking-wider text-slate-600"
              >
                <CheckCircle2 size={12} className="text-emerald-500" /> {item}
              </span>
            ))}
          </motion.div>
        </div>

        {/* ==================== 3. REVOLVING ORBITAL SCHOOL ECOSYSTEM ==================== */}
        <section id="ecosystem" className="py-24 px-4 sm:px-6 overflow-hidden">
          <div className="max-w-7xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center max-w-3xl mx-auto mb-14"
            >
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-600 text-[11px] font-black uppercase tracking-widest">
                <Layers size={12} /> 6 Connected Role Portals
              </span>
              <h2 className="text-3xl sm:text-5xl font-black tracking-tight mt-4 text-slate-900">
                Every Stakeholder Revolving Around{" "}
                <span className="text-[#42A5F5]">One Real-Time Core</span>
              </h2>
              <p className="text-slate-600 text-base sm:text-lg font-medium mt-3">
                Click any orbiting portal below to see how Admin, Teachers, Students, Parents, Finance, and Transport sync instantaneously.
              </p>
            </motion.div>

            <CampusOrbitalSystem onBookDemo={openLeadModal} />
          </div>
        </section>

        {/* ==================== 4. LIVE INTERACTIVE OS SANDBOX ==================== */}
        <section id="showcase" className="py-24 px-4 sm:px-6 bg-white/80 backdrop-blur-sm border-y border-slate-200/70">
          <div className="max-w-7xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center max-w-3xl mx-auto mb-12"
            >
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-[#1E6FD9] text-[11px] font-black uppercase tracking-widest">
                <Zap size={12} /> Interactive Live Sandbox
              </span>
              <h2 className="text-3xl sm:text-5xl font-black tracking-tight mt-4 text-slate-900">
                Don&apos;t Just Take Our Word.{" "}
                <span className="text-[#42A5F5]">Click &amp; Run EduFlowAI Live.</span>
              </h2>
              <p className="text-slate-600 text-base sm:text-lg font-medium mt-4">
                Test Fee-Hold exemptions, switch 4-per-page admit card strips, sync a teacher&apos;s diary, tick student homework, and fire AI commands right inside your browser.
              </p>
            </motion.div>

            <LandingInteractiveOS onBookDemo={openLeadModal} />
          </div>
        </section>

        {/* ==================== 5. A DAY IN THE LIFE (7:30 AM - 8:00 PM STORY) ==================== */}
        <section id="daylife" className="py-24 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center max-w-3xl mx-auto mb-14"
            >
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-black uppercase tracking-widest">
                <Clock size={12} /> 07:30 AM → 08:00 PM Automation
              </span>
              <h2 className="text-3xl sm:text-5xl font-black tracking-tight mt-4 text-slate-900">
                A Day in the Life of an{" "}
                <span className="text-[#42A5F5]">EduFlowAI Campus</span>
              </h2>
              <p className="text-slate-600 text-base sm:text-lg font-medium mt-3">
                Walk hour-by-hour through how your school runs effortlessly from the first morning bus pickup to evening AI parent support.
              </p>
            </motion.div>

            <DayInLifeScrollytelling />
          </div>
        </section>

        {/* ==================== 6. LIVE BUS ROUTE & CAMPUS OPERATIONS BENTO ==================== */}
        <section className="py-24 px-4 sm:px-6 bg-white/80 backdrop-blur-sm border-y border-slate-200/70">
          <div className="max-w-7xl mx-auto space-y-8">
            <div className="text-center max-w-3xl mx-auto mb-10">
              <span className="text-xs font-black uppercase tracking-widest text-[#42A5F5]">
                Beyond Classroom Management
              </span>
              <h2 className="text-3xl sm:text-5xl font-black mt-2 text-slate-900">
                Real-World Campus Operations, Digitized
              </h2>
            </div>

            <div className="grid lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7">
                <LiveBusRouteAnimator />
              </div>

              <div className="lg:col-span-5 grid grid-cols-1 gap-5">
                <TiltSpotlightCard className="bg-white rounded-[2rem] p-6 border border-slate-200/90 shadow-lg">
                  <div className="flex items-start justify-between gap-3">
                    <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600">
                      <Award size={22} />
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-600 text-[10px] font-black uppercase">
                      Auto-Print Ready
                    </span>
                  </div>
                  <h3 className="text-xl font-black text-slate-900 mt-4">
                    Instant Student ID Cards &amp; Alumni TC Clearance
                  </h3>
                  <p className="text-sm font-medium text-slate-500 mt-2 leading-relaxed">
                    Generate photo ID cards directly from student profiles, and track graduated or left students with an immutable Alumni No-Dues &amp; TC recovery ledger.
                  </p>
                </TiltSpotlightCard>

                <TiltSpotlightCard className="bg-gradient-to-br from-[#42A5F5] to-[#1E6FD9] text-white rounded-[2rem] p-6 shadow-xl">
                  <div className="flex items-start justify-between gap-3">
                    <div className="p-3 rounded-2xl bg-white/20 text-white">
                      <FileText size={22} />
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-white/20 text-white text-[10px] font-black uppercase">
                      Library &amp; Staff
                    </span>
                  </div>
                  <h3 className="text-xl font-black mt-4">
                    Library Catalog, Leaves &amp; Anonymous Feedback
                  </h3>
                  <p className="text-sm font-medium text-blue-100 mt-2 leading-relaxed">
                    Track book issues/returns, approve teacher leaves, and collect anonymous 5-star faculty evaluations with zero paperwork.
                  </p>
                </TiltSpotlightCard>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 7. BEFORE VS AFTER SLIDE-IN SPLIT ==================== */}
        <section className="py-24 px-4 sm:px-6 overflow-hidden">
          <div className="max-w-6xl mx-auto">
            <div className="text-center max-w-3xl mx-auto mb-14">
              <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-900">
                Running a School Shouldn&apos;t Feel Like Managing 10 Disconnected Tools
              </h2>
            </div>

            <div className="grid md:grid-cols-2 gap-7">
              <motion.div
                initial={{ opacity: 0, x: -60 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.6 }}
                className="bg-rose-50/60 border border-rose-200/80 rounded-[2.2rem] p-7 sm:p-9 space-y-5"
              >
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 text-rose-600 text-xs font-black uppercase">
                  <AlertTriangle size={13} /> The Old Manual Way
                </span>
                <h3 className="text-2xl font-black text-slate-800">Scattered Spreadsheets &amp; Chaos</h3>
                <ul className="space-y-3.5 text-sm font-bold text-slate-600">
                  {[
                    "Hours wasted manually checking fee registers before printing exam admit cards",
                    "Clashing timetables and datesheets accidentally scheduled on school holidays",
                    "Parents flooding office phone lines for homework, attendance & fee balances",
                    "Separate disconnected software for fees, transport, library & report cards",
                    "Zero visibility for Directors & Principals when away from campus"
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <X size={16} className="text-rose-500 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: 60 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.6 }}
                className="bg-gradient-to-br from-[#42A5F5] to-[#1E6FD9] text-white rounded-[2.2rem] p-7 sm:p-9 shadow-[0_25px_70px_rgba(37,99,235,0.28)] space-y-5"
              >
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-white text-xs font-black uppercase">
                  <Sparkles size={13} /> The EduFlowAI OS
                </span>
                <h3 className="text-2xl font-black">One Automated Command Center</h3>
                <ul className="space-y-3.5 text-sm font-bold text-blue-50">
                  {[
                    "Live Fee Engine auto-holds Admit Cards with 1-click Principal exemption",
                    "Holiday-smart AI Datesheet + 4-per-page offline cut strips in seconds",
                    "Instant Parent & Student Mobile Apps for diaries, attendance & UPI receipts",
                    "15+ deeply connected modules sharing one real-time session database",
                    "Executive live analytics & 24/7 AI assistants from anywhere on earth"
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <CheckCircle2 size={16} className="text-emerald-300 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </div>
          </div>
        </section>

        {/* ==================== 8. FILTERABLE 3D TILT SPOTLIGHT MODULES GRID ==================== */}
        <section id="modules" className="py-24 px-4 sm:px-6 bg-white/85 backdrop-blur-sm border-y border-slate-200/70">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
              <div className="max-w-2xl">
                <span className="text-xs font-black uppercase tracking-widest text-[#42A5F5]">
                  Complete Institutional Suite
                </span>
                <h2 className="text-3xl sm:text-5xl font-black mt-2 text-slate-900">
                  Everything Your Institution Needs — Built In
                </h2>
              </div>

              <div className="flex flex-wrap gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200/70 self-start">
                {[
                  { id: "all", label: "All Modules" },
                  { id: "exams", label: "Exams & Admit Cards" },
                  { id: "finance", label: "Fees & Finance" },
                  { id: "academics", label: "Academics" },
                  { id: "campus", label: "Campus Ops" },
                  { id: "platform", label: "Platform" }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setModuleTab(tab.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${moduleTab === tab.id
                        ? "bg-white text-[#1E6FD9] shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <motion.div layout className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6" style={{ perspective: "1200px" }}>
              <AnimatePresence mode="popLayout">
                {filteredModules.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <motion.div
                      layout
                      key={mod.title}
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.25 }}
                    >
                      <TiltSpotlightCard className="h-full bg-slate-50/90 hover:bg-white p-7 rounded-3xl border border-slate-200/80 hover:border-[#42A5F5] hover:shadow-[0_18px_45px_rgba(66,165,245,0.18)] transition-colors duration-300">
                        <div className="flex items-center justify-between mb-5">
                          <div className="p-3 rounded-2xl bg-blue-50 text-[#42A5F5] group-hover:bg-[#42A5F5] group-hover:text-white transition-colors">
                            <Icon size={22} />
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-black uppercase text-slate-500">
                            {mod.tag}
                          </span>
                        </div>
                        <h3 className="font-black text-lg text-slate-900 group-hover:text-[#1E6FD9] transition-colors">
                          {mod.title}
                        </h3>
                        <p className="text-sm font-medium text-slate-500 mt-2 leading-relaxed">
                          {mod.desc}
                        </p>
                      </TiltSpotlightCard>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          </div>
        </section>

        {/* ==================== 9. MIDNIGHT DARK-GLASS AI WORKFORCE + SECURITY VAULT ==================== */}
        <section id="ai" className="py-24 px-4 sm:px-6 bg-[#0B1120] text-white relative overflow-hidden">
          <motion.div
            animate={{ scale: [1, 1.15, 1], opacity: [0.18, 0.32, 0.18] }}
            transition={{ duration: 8, repeat: Infinity }}
            className="absolute -top-32 right-0 w-[520px] h-[520px] bg-[#42A5F5]/25 rounded-full blur-[160px] pointer-events-none"
          />
          <motion.div
            animate={{ scale: [1, 1.2, 1], opacity: [0.16, 0.28, 0.16] }}
            transition={{ duration: 10, repeat: Infinity }}
            className="absolute -bottom-32 left-0 w-[480px] h-[480px] bg-indigo-500/25 rounded-full blur-[160px] pointer-events-none"
          />

          <div className="max-w-7xl mx-auto relative z-10 space-y-20">
            <div>
              <div className="text-center max-w-3xl mx-auto mb-14">
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-blue-500/15 border border-blue-400/30 text-[#42A5F5] text-xs font-black uppercase tracking-widest">
                  <Bot size={14} /> Autonomous Intelligence
                </span>
                <h2 className="text-3xl sm:text-5xl font-black mt-4 tracking-tight">
                  Meet Your Institution&apos;s 24/7 AI Workforce
                </h2>
                <p className="text-slate-400 text-base sm:text-lg font-medium mt-4">
                  Six specialized AI agents quietly automating parent queries, exam scheduling, fee audits, and academic insights around the clock.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6" style={{ perspective: "1200px" }}>
                {[
                  ["AI Parent Assistant", "Instant 24/7 answers for fee balances, bus timings, exam dates & notices.", Bot],
                  ["AI Student Assistant", "Concept help, homework revision prompts, and exam preparation schedules.", GraduationCap],
                  ["AI Teacher Assistant", "Speeds up lesson notes, diary summaries, and class performance reports.", School],
                  ["AI Admin Assistant", "Real-time defaulter alerts, holiday-free datesheets & executive summaries.", BarChart3],
                  ["AI Admission Assistant", "Captures inquiries, follows up with prospective parents & boosts conversions.", Users],
                  ["AI Analytics Engine", "Spots attendance drops, subject bottlenecks & cash-flow trends early.", Cpu]
                ].map(([title, desc, Icon], i) => (
                  <motion.div
                    key={title}
                    initial={{ opacity: 0, y: 24 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.08 }}
                  >
                    <TiltSpotlightCard
                      glowColor="rgba(66, 165, 245, 0.28)"
                      className="h-full bg-slate-900/85 backdrop-blur-xl p-7 rounded-3xl border border-slate-800 hover:border-[#42A5F5]/60 transition-colors"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/25 text-[#42A5F5] flex items-center justify-center group-hover:bg-[#42A5F5] group-hover:text-white transition-all">
                        <Icon size={24} />
                      </div>
                      <h3 className="font-black text-xl mt-5 text-white">{title}</h3>
                      <p className="text-sm font-medium text-slate-400 mt-2 leading-relaxed">{desc}</p>
                    </TiltSpotlightCard>
                  </motion.div>
                ))}
              </div>
            </div>

            {/* Enterprise Security & Architecture Vault Strip */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-[2.4rem] p-7 sm:p-10">
              <div className="grid lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-3">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-black uppercase tracking-widest">
                    <Lock size={11} /> Bank-Grade Security Architecture
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                    Your School Data Stays 100% Isolated &amp; Tamper-Proof.
                  </h3>
                  <p className="text-sm text-slate-400 font-medium leading-relaxed">
                    Built for serious Indian schools — every fee receipt, session archive, and student credential is protected by multi-layer access locks.
                  </p>
                </div>

                <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
                  {[
                    { icon: Database, title: "Multi-Tenant Isolation", desc: "Strict schoolId data fencing ensures zero cross-campus leakage." },
                    { icon: KeyRound, title: "6-Role Access Control", desc: "Granular permissions for Admin, Finance, Teacher, Student, Library & Transport." },
                    { icon: Shield, title: "Immutable Fee Receipts", desc: "Receipt grade, roll & amount snapshots stay frozen forever for audits." },
                    { icon: Calendar, title: "Session Boundary Lock", desc: "Clean academic year promotions with historical session travel." }
                  ].map((sec) => {
                    const Icon = sec.icon;
                    return (
                      <div key={sec.title} className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-start gap-3">
                        <div className="p-2.5 rounded-xl bg-blue-500/15 text-[#42A5F5] shrink-0">
                          <Icon size={18} />
                        </div>
                        <div>
                          <p className="text-sm font-black text-white">{sec.title}</p>
                          <p className="text-xs font-medium text-slate-400 mt-1 leading-relaxed">{sec.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 10. TESTIMONIALS ==================== */}
        <section className="py-24 px-4 sm:px-6">
          <div className="max-w-6xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <span className="text-xs font-black uppercase tracking-widest text-[#42A5F5]">
                Proven On Campus
              </span>
              <h2 className="text-3xl sm:text-5xl font-black mt-2 text-slate-900">
                Trusted By Educational Leaders
              </h2>
            </div>

            <div className="grid md:grid-cols-3 gap-6" style={{ perspective: "1200px" }}>
              {TESTIMONIALS.map((item, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1 }}
                >
                  <TiltSpotlightCard className="h-full bg-white p-7 rounded-3xl border border-slate-200/80 shadow-sm hover:shadow-xl transition-shadow flex flex-col justify-between gap-6">
                    <div>
                      <div className="flex items-center justify-between mb-5">
                        <div className="flex text-amber-400 gap-0.5">
                          {[1, 2, 3, 4, 5].map((x) => (
                            <Star key={x} size={16} fill="currentColor" />
                          ))}
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-600 text-[10px] font-black uppercase">
                          {item.metric}
                        </span>
                      </div>
                      <p className="text-slate-600 font-medium leading-relaxed text-sm sm:text-base">
                        &ldquo;{item.quote}&rdquo;
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 mt-6">
                      <p className="font-black text-slate-900 text-sm">{item.role}</p>
                      <p className="text-xs font-bold text-[#42A5F5] mt-0.5">{item.school}</p>
                    </div>
                  </TiltSpotlightCard>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* ==================== 11. PRICING + INTERACTIVE ROI CALCULATOR ==================== */}
        <section id="pricing" className="py-24 px-4 sm:px-6 bg-white/85 backdrop-blur-sm border-y border-slate-200/70">
          <div className="max-w-7xl mx-auto">
            <div className="text-center max-w-3xl mx-auto mb-12">
              <span className="text-xs font-black uppercase tracking-widest text-[#42A5F5]">
                Simple &amp; Transparent Pricing
              </span>
              <h2 className="text-3xl sm:text-5xl font-black mt-2 text-slate-900">
                Pay Only For The Students You Manage
              </h2>
              <p className="text-slate-600 text-base sm:text-lg font-medium mt-3">
                Slide your institution&apos;s student strength below to calculate your exact monthly cost, admin hours saved, and paper saved.
              </p>
            </div>

            {/* Interactive Student Slider Calculator */}
            <div className="max-w-4xl mx-auto mb-14 bg-gradient-to-br from-slate-900 to-[#0F172A] text-white rounded-[2.2rem] p-6 sm:p-8 shadow-2xl border border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-widest text-[#42A5F5]">
                    Live Institutional Estimator
                  </p>
                  <p className="text-2xl sm:text-3xl font-black mt-1">
                    {studentCount.toLocaleString("en-IN")} Active Students
                  </p>
                </div>
                <div className="bg-white/10 border border-white/15 px-5 py-3 rounded-2xl text-right">
                  <p className="text-[10px] font-black uppercase tracking-widest text-blue-200">
                    Recommended: {pricingCalc.recommended}
                  </p>
                  <p className="text-2xl sm:text-3xl font-black text-emerald-400">
                    {pricingCalc.monthly
                      ? `₹${pricingCalc.monthly.toLocaleString("en-IN")}/mo`
                      : "Custom Quote"}
                  </p>
                </div>
              </div>

              <input
                type="range"
                min={50}
                max={2000}
                step={25}
                value={studentCount}
                onChange={(e) => setStudentCount(Number(e.target.value))}
                className="w-full accent-[#42A5F5] cursor-pointer h-2 rounded-lg"
              />
              <div className="flex justify-between text-[11px] font-bold text-slate-400 mt-2">
                <span>50 Students</span>
                <span>300 (Starter Limit)</span>
                <span>1,500 (Pro Limit)</span>
                <span>2,000+ Enterprise</span>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 mt-6 pt-5 border-t border-slate-800 text-xs">
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800">
                  <p className="text-slate-400 font-bold">Effective Rate</p>
                  <p className="text-base font-black text-white mt-0.5">{pricingCalc.rate} / student / mo</p>
                </div>
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800">
                  <p className="text-slate-400 font-bold">Est. Admin Time Saved</p>
                  <p className="text-base font-black text-[#42A5F5] mt-0.5">~{pricingCalc.hoursSaved} hrs / month</p>
                </div>
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800">
                  <p className="text-slate-400 font-bold">Est. Paper Sheets Saved</p>
                  <p className="text-base font-black text-emerald-400 mt-0.5">~{pricingCalc.paperSaved.toLocaleString("en-IN")} / year</p>
                </div>
              </div>
            </div>

            {/* 3 Pricing Cards */}
            <div className="grid lg:grid-cols-3 gap-7 items-stretch">
              {/* Starter */}
              <div className={`rounded-[2rem] border bg-white p-8 flex flex-col justify-between transition-all duration-300 hover:-translate-y-2 hover:shadow-xl ${pricingCalc.recommended === "Starter" ? "border-[#42A5F5] ring-2 ring-[#42A5F5]/25 shadow-xl" : "border-slate-200"
                }`}>
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-2xl font-black text-slate-900">Starter</h3>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-black uppercase">
                      Up to 300 Students
                    </span>
                  </div>
                  <p className="text-sm text-slate-500 font-medium mt-2">
                    Perfect for small schools &amp; coaching institutes.
                  </p>
                  <div className="mt-6 pb-5 border-b border-slate-100">
                    <span className="text-5xl font-black text-slate-900">₹20</span>
                    <span className="text-slate-500 font-bold text-sm"> / student / month</span>
                    <p className="text-xs font-bold text-slate-400 mt-2">
                      Min Billing: ₹1,000/mo • One-Time Setup: ₹4,999
                    </p>
                  </div>
                  <ul className="mt-6 space-y-2.5 text-sm text-slate-600 font-medium">
                    {[
                      "Student & Teacher Management",
                      "Attendance & Timetable Management",
                      "Homework Diary & Assignments",
                      "Notices, Events & Academic Calendar",
                      "Performance & Result Analysis",
                      "Web + Android & iOS Apps (Dark/Light Mode)",
                      "Email Support"
                    ].map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => openLeadModal("Starter")}
                  className="w-full mt-8 bg-slate-900 hover:bg-[#42A5F5] text-white py-3.5 rounded-2xl font-black text-xs uppercase tracking-widest transition-all"
                >
                  Book Starter Demo
                </button>
              </div>

              {/* Professional */}
              <div className={`rounded-[2rem] border-2 bg-white p-8 flex flex-col justify-between relative transition-all duration-300 hover:-translate-y-2 ${pricingCalc.recommended === "Professional"
                  ? "border-[#42A5F5] shadow-[0_25px_70px_rgba(37,99,235,0.22)] lg:-translate-y-2"
                  : "border-[#42A5F5]/60 shadow-xl"
                }`}>
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full bg-gradient-to-r from-[#42A5F5] to-[#2563EB] text-white text-[10px] font-black uppercase tracking-widest shadow-md">
                  Most Popular
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-2xl font-black text-slate-900">Professional</h3>
                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#1E6FD9] text-[10px] font-black uppercase">
                      Up to 1,500 Students
                    </span>
                  </div>
                  <p className="text-sm text-slate-500 font-medium mt-2">
                    Best for growing schools needing complete automation.
                  </p>
                  <div className="mt-6 pb-5 border-b border-slate-100">
                    <span className="text-5xl font-black text-[#1E6FD9]">₹15</span>
                    <span className="text-slate-500 font-bold text-sm"> / student / month</span>
                    <p className="text-xs font-bold text-slate-400 mt-2">
                      Min Billing: ₹4,500/mo • One-Time Setup: ₹19,999
                    </p>
                  </div>
                  <p className="mt-6 text-xs font-black uppercase tracking-wider text-emerald-600">
                    Everything in Starter, plus:
                  </p>
                  <ul className="mt-3 space-y-2.5 text-sm text-slate-700 font-semibold">
                    {[
                      "Complete Fee Engine, Concessions & UPI Receipts",
                      "Holiday-Aware AI Datesheets & Admit Cards (Fee-Hold + 4-Strip Print)",
                      "Staff Management & Leave Workflows",
                      "Library, Mentorship & Anonymous Teacher Feedback",
                      "Digital Student ID Card Generator",
                      "Push Notifications & Live Classroom Links",
                      "Advanced Analytics & Priority Support"
                    ].map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check size={16} className="text-[#42A5F5] shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => openLeadModal("Professional")}
                  className="w-full mt-8 bg-gradient-to-r from-[#42A5F5] to-[#2563EB] hover:brightness-105 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-500/25 transition-all"
                >
                  Book Professional Demo
                </button>
              </div>

              {/* Enterprise */}
              <div className={`rounded-[2rem] border bg-white p-8 flex flex-col justify-between transition-all duration-300 hover:-translate-y-2 hover:shadow-xl ${pricingCalc.recommended === "Enterprise" ? "border-[#42A5F5] ring-2 ring-[#42A5F5]/25 shadow-xl" : "border-slate-200"
                }`}>
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-2xl font-black text-slate-900">Enterprise</h3>
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-600 text-[10px] font-black uppercase">
                      Unlimited
                    </span>
                  </div>
                  <p className="text-sm text-slate-500 font-medium mt-2">
                    Tailored for large schools, colleges &amp; educational groups.
                  </p>
                  <div className="mt-6 pb-5 border-b border-slate-100">
                    <span className="text-5xl font-black text-slate-900">Custom</span>
                    <p className="text-xs font-bold text-slate-400 mt-2">
                      Tailored volume pricing based on campus size &amp; modules
                    </p>
                  </div>
                  <p className="mt-6 text-xs font-black uppercase tracking-wider text-indigo-600">
                    Everything in Professional, plus:
                  </p>
                  <ul className="mt-3 space-y-2.5 text-sm text-slate-600 font-medium">
                    {[
                      "Unlimited Students & Multi-Branch Control",
                      "Transport Management & Live Route Tracking",
                      "Advanced Role & Permission Architecture",
                      "Custom Modules & Third-Party Integrations",
                      "Custom Workflow & Report Automation",
                      "Dedicated Account Manager",
                      "On-Site / Live Staff Training & Dedicated SLA"
                    ].map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check size={16} className="text-indigo-500 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => openLeadModal("Enterprise")}
                  className="w-full mt-8 bg-slate-900 hover:bg-indigo-600 text-white py-3.5 rounded-2xl font-black text-xs uppercase tracking-widest transition-all"
                >
                  Contact Enterprise Sales
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 12. DETAILED FAQ ACCORDION ==================== */}
        <section id="faq" className="py-24 px-4 sm:px-6">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-14">
              <span className="text-xs font-black uppercase tracking-widest text-[#42A5F5]">
                Common Questions
              </span>
              <h2 className="text-3xl sm:text-5xl font-black mt-2 text-slate-900">
                Frequently Asked Questions
              </h2>
            </div>

            <div className="space-y-4">
              {FAQ_DATA.map((item, i) => {
                const isOpen = openFAQ === i;
                return (
                  <div
                    key={i}
                    className={`rounded-3xl border bg-white transition-all duration-300 overflow-hidden ${isOpen
                        ? "border-[#42A5F5] shadow-[0_14px_38px_rgba(66,165,245,0.14)]"
                        : "border-slate-200/80 hover:border-[#42A5F5]/50"
                      }`}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFAQ(isOpen ? null : i)}
                      className="w-full px-6 py-5 flex justify-between items-center gap-4 text-left font-black text-base sm:text-lg text-slate-900"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        size={20}
                        className={`shrink-0 transition-transform duration-300 ${isOpen ? "rotate-180 text-[#42A5F5]" : "text-slate-400"
                          }`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.25 }}
                          className="overflow-hidden"
                        >
                          <div className="px-6 pb-6 text-sm sm:text-base font-medium text-slate-600 leading-relaxed border-t border-slate-100 pt-4">
                            {item.a}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ==================== 13. FINAL HIGH-CONVERSION CTA ==================== */}
        <section className="py-16 px-4 sm:px-6">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="max-w-6xl mx-auto bg-gradient-to-br from-[#42A5F5] via-[#2563EB] to-indigo-700 text-white rounded-[2.8rem] p-10 sm:p-16 text-center shadow-[0_30px_90px_rgba(37,99,235,0.35)] relative overflow-hidden"
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 40, repeat: Infinity, ease: "linear" }}
              className="absolute -top-28 -right-28 w-80 h-80 rounded-full border-2 border-dashed border-white/20 pointer-events-none"
            />
            <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-cyan-300/20 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 max-w-3xl mx-auto">
              <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/15 border border-white/25 text-xs font-black uppercase tracking-widest">
                <Sparkles size={13} /> Free Live Walkthrough
              </span>
              <h2 className="text-3xl sm:text-5xl font-black mt-5 leading-tight">
                Stop Managing Systems. Start Leading an Institution.
              </h2>
              <p className="mt-5 text-base sm:text-xl text-blue-100 font-medium">
                See how EduFlowAI automates your fees, exams, transport, diaries, and parent communication in a 20-minute personalized demo.
              </p>

              <div className="mt-9 flex flex-wrap justify-center gap-4">
                <button
                  type="button"
                  onClick={() => openLeadModal("General")}
                  className="bg-white text-[#1E6FD9] hover:bg-blue-50 px-8 py-4 rounded-2xl font-black text-sm uppercase tracking-wider shadow-xl active:scale-95 transition-all flex items-center gap-2"
                >
                  Book Personalized Demo <ArrowRight size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/login")}
                  className="bg-white/15 hover:bg-white/25 border border-white/30 text-white px-7 py-4 rounded-2xl font-black text-sm uppercase tracking-wider active:scale-95 transition-all"
                >
                  Existing School Login
                </button>

                <div className="mt-6">
                  <StoreDownloadButtons dark />
                </div>

              </div>
              <p className="mt-5 text-xs font-bold text-blue-100/90">
                ✓ Free data migration support &nbsp; • &nbsp; ✓ Live staff training included &nbsp; • &nbsp; ✓ Zero hidden charges
              </p>
            </div>
          </motion.div>
        </section>

        {/* ==================== FOOTER ==================== */}
        <footer className="bg-white border-t border-slate-200/80 py-14 px-4 sm:px-6 mt-10">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-8">
            <div className="flex items-center gap-3">
              <img
                src="/logo.png.jpeg"
                alt="EduFlowAI"
                className="w-10 h-10 rounded-full object-cover border border-blue-100"
              />
              <div>
                <h3 className="font-black text-xl bg-gradient-to-r from-[#42A5F5] to-[#2563EB] bg-clip-text text-transparent">
                  EduFlowAI
                </h3>
                <p className="text-xs font-semibold text-slate-400">
                  AI-Powered Education Operating System • By SoleristicAI
                </p>
              </div>
            </div>

            <div className="flex flex-wrap justify-center items-center gap-6 text-xs font-black uppercase tracking-wider text-slate-500">
              <button type="button" onClick={() => scrollToSection("ecosystem")} className="hover:text-[#42A5F5] transition-colors">
                Ecosystem
              </button>
              <button type="button" onClick={() => scrollToSection("showcase")} className="hover:text-[#42A5F5] transition-colors">
                Live OS
              </button>
              <button type="button" onClick={() => scrollToSection("modules")} className="hover:text-[#42A5F5] transition-colors">
                Modules
              </button>
              <button type="button" onClick={() => scrollToSection("pricing")} className="hover:text-[#42A5F5] transition-colors">
                Pricing
              </button>
              <Link to="/privacy-policy" className="hover:text-[#42A5F5] transition-colors">
                Privacy Policy
              </Link>
              <Link to="/terms-conditions" className="hover:text-[#42A5F5] transition-colors">
                Terms &amp; Conditions
              </Link>
            </div>

            <p className="text-xs font-bold text-slate-400">
              © 2026 EduFlowAI. All rights reserved.
            </p>
          </div>
        </footer>

        {/* ==================== LEAD CAPTURE MODAL ==================== */}
        <AnimatePresence>
          {isLeadModalOpen && (
            <LeadCaptureModal
              isOpen={isLeadModalOpen}
              onClose={() => setIsLeadModalOpen(false)}
              planType={selectedPlanType}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}