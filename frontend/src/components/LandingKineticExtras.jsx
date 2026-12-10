import React, { useState, useEffect, useRef } from "react";
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useSpring,
  useTransform,
  useMotionTemplate,
} from "framer-motion";
import {
  ShieldCheck, Users, GraduationCap, CreditCard, Bus, HeartHandshake,
  Sun, Clock, BookOpen, Bot, Moon, Sparkles, CheckCircle2, MapPin,
  Radio, Bell, Calendar, Scissors, FileText, ArrowUpRight, Navigation
} from "lucide-react";

/* ============================================================================
   1. 3D MOUSE-TRACKING TILT + RADIAL SPOTLIGHT CARD
============================================================================ */
export function TiltSpotlightCard({
  children,
  className = "",
  glowColor = "rgba(66, 165, 245, 0.22)",
}) {
  const cardRef = useRef(null);
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const normX = useMotionValue(0);
  const normY = useMotionValue(0);

  const rotateX = useSpring(useTransform(normY, [-0.5, 0.5], [7, -7]), {
    stiffness: 220,
    damping: 22,
  });
  const rotateY = useSpring(useTransform(normX, [-0.5, 0.5], [-7, 7]), {
    stiffness: 220,
    damping: 22,
  });

  const spotlight = useMotionTemplate`radial-gradient(280px circle at ${mouseX}px ${mouseY}px, ${glowColor}, transparent 75%)`;

  const handleMouseMove = (e) => {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    mouseX.set(x);
    mouseY.set(y);
    normX.set(x / rect.width - 0.5);
    normY.set(y / rect.height - 0.5);
  };

  const handleMouseLeave = () => {
    normX.set(0);
    normY.set(0);
  };

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
      className={`relative group overflow-hidden ${className}`}
    >
      <motion.div
        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-10"
        style={{ background: spotlight }}
      />
      <div className="relative z-20 h-full">{children}</div>
    </motion.div>
  );
}

/* ============================================================================
   2. REVOLVING ORBITAL SCHOOL ECOSYSTEM (6 PORTALS ORBITING EDUFLOWAI CORE)
============================================================================ */
const ORBIT_ROLES = [
  {
    id: "admin",
    name: "Principal & Admin",
    short: "Admin",
    angle: 0,
    color: "from-[#42A5F5] to-[#1E6FD9]",
    badge: "Command Center",
    icon: ShieldCheck,
    stat: "80% Less Paperwork",
    tagline: "Bird's-eye control over admissions, exams, fees, staff & multi-session archives.",
    powers: [
      "Holiday-aware AI Datesheet & inline cell editor",
      "Admit Card Fee-Hold + 1-click Principal exemption",
      "4-per-page offline cut-strip PDF bulk printing",
      "Live school-wide fee recovery & defaulter alerts"
    ]
  },
  {
    id: "teacher",
    name: "Faculty & Teachers",
    short: "Teacher",
    angle: 60,
    color: "from-emerald-500 to-teal-600",
    badge: "Classroom OS",
    icon: Users,
    stat: "2+ Hrs Saved Daily",
    tagline: "Zero register chaos — mark attendance, sync diaries & track duties in seconds.",
    powers: [
      "Live Period indicator + Day & Week teaching matrix",
      "1-tap Class Diary dispatch directly from timetable",
      "Timetable-locked Datesheet subject highlighting",
      "Instant marks entry & automated result calculation"
    ]
  },
  {
    id: "student",
    name: "Students Portal",
    short: "Student",
    angle: 120,
    color: "from-indigo-500 to-violet-600",
    badge: "Android + iOS + Web",
    icon: GraduationCap,
    stat: "24/7 Learning Hub",
    tagline: "Everything from homework checklists to hall tickets in a sleek dark/light app.",
    powers: [
      "Interactive homework checklist with progress bar",
      "Live ongoing period & Recess/Break class schedule",
      "Verified vector PDF Hall Tickets & Datesheets",
      "Anonymous 5-star faculty feedback & AI study help"
    ]
  },
  {
    id: "parent",
    name: "Parents Connect",
    short: "Parent",
    angle: 180,
    color: "from-amber-500 to-orange-500",
    badge: "Zero Desk Calls",
    icon: HeartHandshake,
    stat: "3x Faster Updates",
    tagline: "Complete peace of mind with live bus ETAs, attendance pings & UPI receipts.",
    powers: [
      "Instant absent alerts & date-locked daily homework",
      "One-tap UPI fee payment with immutable receipts",
      "Academic calendar countdowns for exams & PTMs",
      "24/7 AI Parent Assistant for instant queries"
    ]
  },
  {
    id: "finance",
    name: "Finance & Accounts",
    short: "Finance",
    angle: 240,
    color: "from-cyan-500 to-blue-600",
    badge: "Zero Leakage",
    icon: CreditCard,
    stat: "100% Audit Ready",
    tagline: "Automated ledgers for academic fees, transport, scholarships & alumni dues.",
    powers: [
      "Class-wise fee blueprints + automated late penalties",
      "Scholarships, sibling concessions & extra fines",
      "UPI screenshot verification queue & receipt history",
      "Alumni No-Dues clearance & TC recovery ledger"
    ]
  },
  {
    id: "transport",
    name: "Transport & Campus",
    short: "Transport",
    angle: 300,
    color: "from-rose-500 to-pink-600",
    badge: "Smart Fleet",
    icon: Bus,
    stat: "Live Route Sync",
    tagline: "Stop-wise billing, route manifests, library cataloging & ID card automation.",
    powers: [
      "Bus routes, stop-wise monthly billing & exemptions",
      "Dedicated Transport & Library staff portals",
      "Auto-generated printable Student ID Cards",
      "Built-in Technical Support ticketing & SLA tracking"
    ]
  }
];

export function CampusOrbitalSystem({ onBookDemo }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setSelectedIdx((prev) => (prev + 1) % ORBIT_ROLES.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [isPaused]);

  const activeRole = ORBIT_ROLES[selectedIdx];
  const ActiveIcon = activeRole.icon;

  return (
    <div
      className="grid lg:grid-cols-12 gap-10 items-center"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* LEFT: ORBITING SOLAR ECOSYSTEM */}
      <div className="lg:col-span-6 flex items-center justify-center py-6">
        <div className="relative w-[310px] h-[310px] sm:w-[410px] sm:h-[410px] flex items-center justify-center">
          {/* Ambient Core Halo */}
          <motion.div
            animate={{ scale: [1, 1.18, 1], opacity: [0.3, 0.55, 0.3] }}
            transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            className="absolute w-44 h-44 sm:w-56 sm:h-56 rounded-full bg-gradient-to-r from-[#42A5F5]/40 to-indigo-500/30 blur-3xl pointer-events-none"
          />

          {/* Inner Dashed Ring (Counter-Spinning) */}
          <motion.div
            animate={{ rotate: -360 }}
            transition={{ duration: 36, repeat: Infinity, ease: "linear" }}
            className="absolute w-[180px] h-[180px] sm:w-[235px] sm:h-[235px] rounded-full border-2 border-dashed border-[#42A5F5]/30 pointer-events-none"
          />

          {/* Outer Orbit Track */}
          <div className="absolute w-[270px] h-[270px] sm:w-[355px] sm:h-[355px] rounded-full border border-blue-200/90 shadow-[inset_0_0_40px_rgba(66,165,245,0.08)]" />

          {/* Revolving Orbit Container */}
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 42, repeat: Infinity, ease: "linear" }}
            className="absolute w-[270px] h-[270px] sm:w-[355px] sm:h-[355px]"
          >
            {ORBIT_ROLES.map((role, idx) => {
              const Icon = role.icon;
              const isSelected = idx === selectedIdx;
              const rad = (role.angle * Math.PI) / 180;
              // Percentage positions around circle perimeter
              const leftPct = 50 + 50 * Math.cos(rad);
              const topPct = 50 + 50 * Math.sin(rad);

              return (
                <div
                  key={role.id}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2"
                >
                  {/* Counter-rotate node so label & icon stay upright */}
                  <motion.button
                    type="button"
                    animate={{ rotate: -360 }}
                    transition={{ duration: 42, repeat: Infinity, ease: "linear" }}
                    onClick={() => setSelectedIdx(idx)}
                    className={`flex flex-col items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 transition-all duration-300 shadow-lg cursor-pointer ${
                      isSelected
                        ? `bg-gradient-to-br ${role.color} text-white border-white scale-115 shadow-blue-500/35 z-30`
                        : "bg-white/95 backdrop-blur-md text-slate-700 border-blue-100 hover:border-[#42A5F5] hover:scale-105"
                    }`}
                  >
                    <Icon size={20} />
                    <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider mt-1">
                      {role.short}
                    </span>
                  </motion.button>
                </div>
              );
            })}
          </motion.div>

          {/* Center Core Planet */}
          <div className="relative z-20 w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#1E3A8A] text-white flex flex-col items-center justify-center shadow-[0_20px_60px_rgba(37,99,235,0.45)] border-4 border-white">
            <motion.div
              animate={{ scale: [1, 1.08, 1] }}
              transition={{ duration: 2.5, repeat: Infinity }}
              className="flex flex-col items-center"
            >
              <Sparkles size={22} className="text-[#42A5F5] mb-1" />
              <span className="text-xs sm:text-sm font-black tracking-tight">EduFlowAI</span>
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-[0.2em] text-blue-300">
                Central Core
              </span>
            </motion.div>
          </div>
        </div>
      </div>

      {/* RIGHT: DYNAMIC ROLE INSPECTOR CARD */}
      <div className="lg:col-span-6 space-y-5">
        <div className="flex flex-wrap gap-2">
          {ORBIT_ROLES.map((r, i) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedIdx(i)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                selectedIdx === i
                  ? "bg-[#42A5F5] text-white shadow-md"
                  : "bg-white text-slate-500 border border-slate-200 hover:border-[#42A5F5]"
              }`}
            >
              {r.short}
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeRole.id}
            initial={{ opacity: 0, x: 24, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -16, scale: 0.98 }}
            transition={{ duration: 0.3 }}
            className="bg-white rounded-[2rem] p-7 sm:p-8 border border-slate-200/90 shadow-[0_25px_70px_rgba(15,23,42,0.08)] space-y-6 relative overflow-hidden"
          >
            <div className={`absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r ${activeRole.color}`} />

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className={`p-3.5 rounded-2xl bg-gradient-to-br ${activeRole.color} text-white shadow-lg`}>
                  <ActiveIcon size={26} />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#42A5F5]">
                    {activeRole.badge}
                  </span>
                  <h3 className="text-2xl font-black text-slate-900 mt-0.5">{activeRole.name}</h3>
                </div>
              </div>

              <span className="px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-black uppercase">
                {activeRole.stat}
              </span>
            </div>

            <p className="text-sm sm:text-base font-medium text-slate-600 leading-relaxed">
              {activeRole.tagline}
            </p>

            <div className="grid sm:grid-cols-2 gap-3">
              {activeRole.powers.map((power, i) => (
                <motion.div
                  key={power}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.06 }}
                  className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-start gap-2.5"
                >
                  <CheckCircle2 size={16} className="text-[#42A5F5] shrink-0 mt-0.5" />
                  <span className="text-xs font-bold text-slate-700 leading-snug">{power}</span>
                </motion.div>
              ))}
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
              <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                <Radio size={13} className="text-emerald-500 animate-pulse" />
                Real-time bi-directional sync with all 5 other portals
              </span>
              <button
                type="button"
                onClick={() => onBookDemo(`${activeRole.name} Demo`)}
                className="inline-flex items-center gap-1 text-xs font-black uppercase text-[#1E6FD9] hover:underline"
              >
                See {activeRole.short} Portal Live <ArrowUpRight size={14} />
              </button>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ============================================================================
   3. ANIMATED SCHOOL BUS ROUTE & CAMPUS TRACKING VISUALIZER
============================================================================ */
const BUS_STOPS = [
  { name: "Sector 14 Gate", time: "07:22 AM", students: 14, pct: 0 },
  { name: "Model Town Park", time: "07:34 AM", students: 11, pct: 34 },
  { name: "Civil Lines Chowk", time: "07:46 AM", students: 9, pct: 68 },
  { name: "EduFlowAI Campus", time: "07:58 AM", students: 34, pct: 100 },
];

export function LiveBusRouteAnimator() {
  const [stopIdx, setStopIdx] = useState(0);

  useEffect(() => {
    const t = setInterval(() => {
      setStopIdx((prev) => (prev + 1) % BUS_STOPS.length);
    }, 2600);
    return () => clearInterval(t);
  }, []);

  const currentStop = BUS_STOPS[stopIdx];

  return (
    <div className="bg-slate-950 text-white rounded-[2.2rem] p-6 sm:p-8 border border-slate-800 shadow-2xl relative overflow-hidden">
      {/* Subtle Radar Grid Background */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, #334155 1px, transparent 1px), linear-gradient(to bottom, #334155 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />

      <div className="relative z-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-black uppercase tracking-widest">
              <Radio size={11} className="animate-pulse" /> Route #04 • Live Fleet Telemetry
            </span>
            <h3 className="text-xl sm:text-2xl font-black mt-2">
              Smart Transport &amp; Stop-Wise Billing
            </h3>
          </div>
          <div className="px-4 py-2 rounded-2xl bg-slate-900 border border-slate-800 text-right">
            <p className="text-[10px] font-bold text-slate-400 uppercase">Current Location</p>
            <p className="text-xs sm:text-sm font-black text-[#42A5F5]">{currentStop.name}</p>
          </div>
        </div>

        {/* Animated Route Track with Moving Bus */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6">
          <div className="relative pt-8 pb-4">
            {/* Base Road Track */}
            <div className="h-2 bg-slate-800 rounded-full relative overflow-hidden">
              <motion.div
                animate={{ width: `${currentStop.pct}%` }}
                transition={{ duration: 0.9, ease: "easeInOut" }}
                className="h-full bg-gradient-to-r from-[#42A5F5] via-cyan-400 to-emerald-400 rounded-full"
              />
            </div>

            {/* Moving Animated School Bus Marker */}
            <motion.div
              animate={{ left: `${currentStop.pct}%` }}
              transition={{ duration: 0.9, ease: "easeInOut" }}
              className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
            >
              <div className="relative">
                <span className="absolute -inset-2 rounded-full bg-amber-400/30 animate-ping" />
                <div className="relative w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg border-2 border-white">
                  <Bus size={20} />
                </div>
              </div>
            </motion.div>

            {/* Stops Row */}
            <div className="grid grid-cols-4 gap-2 mt-6">
              {BUS_STOPS.map((stop, idx) => {
                const passed = idx <= stopIdx;
                const isHere = idx === stopIdx;
                return (
                  <button
                    key={stop.name}
                    type="button"
                    onClick={() => setStopIdx(idx)}
                    className={`text-left p-2.5 rounded-xl border transition-all ${
                      isHere
                        ? "bg-blue-500/15 border-[#42A5F5] text-white"
                        : passed
                          ? "bg-slate-950/70 border-emerald-500/30 text-slate-300"
                          : "bg-slate-950/40 border-slate-800 text-slate-500"
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[9px] font-black uppercase">
                      <MapPin size={10} className={isHere ? "text-amber-400" : passed ? "text-emerald-400" : "text-slate-600"} />
                      <span className="truncate">{stop.time}</span>
                    </div>
                    <p className="text-[10px] sm:text-xs font-black mt-1 truncate">{stop.name}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Parent Alert Ticker */}
        <AnimatePresence mode="wait">
          <motion.div
            key={stopIdx}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex flex-wrap items-center justify-between gap-3 bg-blue-500/10 border border-blue-400/25 rounded-2xl px-4 py-3 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <Bell size={15} className="text-amber-400 shrink-0" />
              <span className="font-bold text-blue-100">
                {stopIdx === 3
                  ? "All 34 students safely arrived at EduFlowAI Campus Gate!"
                  : `Bus arrived at ${currentStop.name} • ${currentStop.students} students boarded • Stop-wise fee synced.`}
              </span>
            </div>
            <span className="text-[10px] font-black uppercase text-emerald-400 shrink-0">
              Parent App Notified
            </span>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ============================================================================
   4. "A DAY IN THE LIFE OF AN EDUFLOWAI SCHOOL" (7:30 AM TO 8:00 PM STORY)
============================================================================ */
const SCHOOL_DAY_CHAPTERS = [
  {
    time: "07:30 AM",
    title: "Morning Bus & Gate Check-In",
    accent: "from-amber-400 to-orange-500",
    pill: "bg-amber-50 text-amber-600 border-amber-200",
    icon: Sun,
    desc: "Transport routes kick off with stop-wise student lists. Parents receive live arrival updates instead of calling the school office.",
    highlight: "342 Bus Students Tracked • Zero Gate Bottlenecks",
    cards: [
      { label: "Route #04", value: "On Time • 34 Boarded", color: "text-emerald-600" },
      { label: "Transport Billing", value: "Auto-Exempted May Vacation", color: "text-[#42A5F5]" }
    ]
  },
  {
    time: "08:20 AM",
    title: "30-Second Smart Attendance",
    accent: "from-[#42A5F5] to-[#2563EB]",
    pill: "bg-blue-50 text-[#1E6FD9] border-blue-200",
    icon: CheckCircle2,
    desc: "Class teachers mark attendance on their Flutter mobile app in under 30 seconds. Absentee parents get instant alerts automatically.",
    highlight: "96.4% Campus Attendance Synced by 08:25 AM",
    cards: [
      { label: "Class 10-A", value: "41 Present • 1 Absent", color: "text-emerald-600" },
      { label: "Parent Alerts", value: "Dispatched Instantly", color: "text-[#42A5F5]" }
    ]
  },
  {
    time: "11:00 AM",
    title: "Zero-Leakage Fee Counter & UPI",
    accent: "from-emerald-500 to-teal-600",
    pill: "bg-emerald-50 text-emerald-600 border-emerald-200",
    icon: CreditCard,
    desc: "Finance office verifies incoming UPI screenshots in 1 click, applies sibling concessions, and issues immutable PDF receipts.",
    highlight: "₹1,42,000 Verified Today • Auto-Ledger Synced",
    cards: [
      { label: "UPI Audit Queue", value: "14 Verified • 0 Pending", color: "text-emerald-600" },
      { label: "Alumni No-Dues", value: "TC Cleared in 1 Click", color: "text-indigo-600" }
    ]
  },
  {
    time: "01:45 PM",
    title: "Timetable-Synced Class Diary",
    accent: "from-cyan-500 to-blue-600",
    pill: "bg-cyan-50 text-cyan-700 border-cyan-200",
    icon: BookOpen,
    desc: "Teachers tap their active period card to assign homework. Every student's mobile app updates with a checkable daily task list.",
    highlight: "100% Period Diaries Logged • Zero WhatsApp Spam",
    cards: [
      { label: "Homework Assigned", value: "48 Classes Updated", color: "text-[#42A5F5]" },
      { label: "Student Checklist", value: "89% Completion Rate", color: "text-emerald-600" }
    ]
  },
  {
    time: "04:00 PM",
    title: "AI Exams & 4-Strip Admit Cards",
    accent: "from-indigo-500 to-purple-600",
    pill: "bg-indigo-50 text-indigo-600 border-indigo-200",
    icon: Scissors,
    desc: "Admin generates holiday-free datesheets in 10 seconds, auto-holds pending fee students (with selective exemptions), and prints 4-per-page admit card strips.",
    highlight: "500 Hall Tickets Generated in 4 Seconds",
    cards: [
      { label: "Holiday Guard", value: "Diwali & Sundays Skipped", color: "text-indigo-600" },
      { label: "Fee-Hold Engine", value: "Auto-Synced with Ledger", color: "text-amber-600" }
    ]
  },
  {
    time: "08:00 PM",
    title: "24/7 AI Parent & Student Support",
    accent: "from-slate-800 to-indigo-900",
    pill: "bg-purple-50 text-purple-600 border-purple-200",
    icon: Moon,
    desc: "Even after school hours, AI assistants answer parent questions on exam schedules, fees & holidays while Directors inspect executive dashboards.",
    highlight: "24/7 Autonomous Operations • Zero Staff Burnout",
    cards: [
      { label: "AI Queries Solved", value: "128 After-Hours Chats", color: "text-purple-600" },
      { label: "Executive Digest", value: "Ready on Director App", color: "text-emerald-600" }
    ]
  }
];

export function DayInLifeScrollytelling() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = SCHOOL_DAY_CHAPTERS[activeIdx];
  const CurrentIcon = current.icon;

  return (
    <div className="grid lg:grid-cols-12 gap-8 items-start">
      {/* LEFT: VERTICAL INTERACTIVE TIMELINE */}
      <div className="lg:col-span-6 space-y-3">
        {SCHOOL_DAY_CHAPTERS.map((chap, idx) => {
          const Icon = chap.icon;
          const active = idx === activeIdx;
          return (
            <motion.button
              key={chap.time}
              type="button"
              onClick={() => setActiveIdx(idx)}
              whileHover={{ x: 6 }}
              className={`w-full text-left p-5 rounded-3xl border transition-all duration-300 flex items-start gap-4 ${
                active
                  ? "bg-white border-[#42A5F5] shadow-[0_18px_45px_rgba(66,165,245,0.16)]"
                  : "bg-white/60 border-slate-200/80 hover:bg-white hover:border-blue-200"
              }`}
            >
              <div
                className={`p-3 rounded-2xl shrink-0 transition-all ${
                  active
                    ? `bg-gradient-to-br ${chap.accent} text-white shadow-md`
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                <Icon size={20} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-lg border ${chap.pill}`}>
                    {chap.time}
                  </span>
                  {active && (
                    <span className="text-[10px] font-black text-[#42A5F5] uppercase">
                      Active View
                    </span>
                  )}
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 mt-1.5">
                  {chap.title}
                </h3>
                {active && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    className="text-xs sm:text-sm font-medium text-slate-500 mt-1.5 leading-relaxed"
                  >
                    {chap.desc}
                  </motion.p>
                )}
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* RIGHT: STICKY LIVE MORPHING STAGE */}
      <div className="lg:col-span-6 lg:sticky lg:top-28">
        <AnimatePresence mode="wait">
          <motion.div
            key={current.time}
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.97 }}
            transition={{ duration: 0.35 }}
            className="rounded-[2.4rem] overflow-hidden shadow-[0_30px_80px_rgba(15,23,42,0.16)] border border-slate-200/80 bg-white"
          >
            {/* Dynamic Sky / Time Banner */}
            <div className={`bg-gradient-to-br ${current.accent} text-white p-7 sm:p-9 relative overflow-hidden`}>
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 24, repeat: Infinity, ease: "linear" }}
                className="absolute -top-12 -right-12 w-40 h-40 rounded-full border-2 border-dashed border-white/25 pointer-events-none"
              />
              <div className="relative z-10 flex items-center justify-between">
                <span className="px-3.5 py-1.5 rounded-full bg-white/20 backdrop-blur-md text-xs font-black tracking-widest uppercase flex items-center gap-1.5">
                  <Clock size={13} /> {current.time}
                </span>
                <div className="p-3 rounded-2xl bg-white/20 backdrop-blur-md">
                  <CurrentIcon size={24} />
                </div>
              </div>

              <h3 className="text-2xl sm:text-3xl font-black mt-6 leading-tight relative z-10">
                {current.title}
              </h3>
              <p className="text-sm text-white/90 font-medium mt-2 leading-relaxed relative z-10">
                {current.desc}
              </p>
            </div>

            {/* Live Simulated Campus Output */}
            <div className="p-6 sm:p-8 space-y-5">
              <div className="p-4 rounded-2xl bg-slate-900 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span className="text-xs font-black tracking-wide">{current.highlight}</span>
                </div>
                <Sparkles size={16} className="text-[#42A5F5] shrink-0" />
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                {current.cards.map((c) => (
                  <div
                    key={c.label}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80"
                  >
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                      {c.label}
                    </p>
                    <p className={`text-sm font-black mt-1 ${c.color}`}>{c.value}</p>
                  </div>
                ))}
              </div>

              {/* Timeline Step Dots */}
              <div className="flex items-center justify-between pt-2">
                <div className="flex gap-1.5">
                  {SCHOOL_DAY_CHAPTERS.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setActiveIdx(i)}
                      className={`h-2 rounded-full transition-all ${
                        i === activeIdx ? "w-8 bg-[#42A5F5]" : "w-2 bg-slate-200 hover:bg-slate-300"
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveIdx((prev) => (prev + 1) % SCHOOL_DAY_CHAPTERS.length)}
                  className="text-xs font-black uppercase text-[#42A5F5] hover:underline"
                >
                  Next Hour →
                </button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}