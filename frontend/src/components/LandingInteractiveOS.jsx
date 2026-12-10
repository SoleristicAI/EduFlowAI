import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck, GraduationCap, Users, Bot, CheckCircle2, ShieldAlert,
  BookOpen, Calendar, Scissors, Sparkles, Clock, Radio, Send,
  Check, Circle, CreditCard, BadgeCheck, Terminal, ArrowUpRight
} from "lucide-react";

const INITIAL_ROSTER = [
  { id: 1, name: "Aarav Sharma", grade: "10-A", roll: "STU1001", feeDue: 0, held: false, exempt: false },
  { id: 2, name: "Diya Verma", grade: "10-A", roll: "STU1002", feeDue: 4500, held: true, exempt: false },
  { id: 3, name: "Rohan Mehta", grade: "10-B", roll: "STU1003", feeDue: 3200, held: true, exempt: false },
  { id: 4, name: "Ananya Singh", grade: "10-B", roll: "STU1004", feeDue: 0, held: false, exempt: false },
];

const INITIAL_HW = [
  { id: "hw1", subject: "Mathematics", teacher: "Prof. R. Verma", task: "Solve Exercise 6.3 (Q1–Q8) in fair notebook", done: true },
  { id: "hw2", subject: "Physics", teacher: "Prof. S. Nair", task: "Revise Ray Optics diagrams & numericals", done: false },
  { id: "hw3", subject: "English", teacher: "Prof. M. Kapoor", task: "Write analytical paragraph on Chapter 4", done: false },
];

const AI_PRESETS = [
  {
    id: "datesheet",
    label: "Generate Holiday-Free Datesheet",
    prompt: "Generate Mid-Term Datesheet for Classes 9–12 starting 15 Oct with random gaps and skip Diwali holidays.",
    title: "AI Datesheet Engine • 2 Holidays Auto-Skipped",
    bullets: [
      "15 Oct (Thu) — Class 10: MATHEMATICS | Class 12: PHYSICS",
      "17 Oct (Sat) — Class 10: SCIENCE | Class 12: CHEMISTRY",
      "Skipped: 18 Oct (Sunday) & 19–20 Oct (Diwali Break)",
      "21 Oct (Wed) — Class 10: ENGLISH | Class 12: COMPUTER SCI."
    ],
    badge: "Ready for 1-Click PDF & Admit Cards"
  },
  {
    id: "fees",
    label: "Audit Pending Fee Dues",
    prompt: "Analyze current session fee defaulters across Classes 1–12 and draft targeted reminders.",
    title: "Executive Fee Engine • Live Audit Complete",
    bullets: [
      "Collection Rate: 88.4% (₹14,82,500 verified this quarter)",
      "38 Students have pending Academic / Transport dues",
      "Auto-Hold active for Admit Card generation (12 exempted by Principal)",
      "Private Fee Alert Notice drafted for 38 parent portals only"
    ],
    badge: "Zero Manual Excel Reconciliation"
  },
  {
    id: "diary",
    label: "Summarize Today's Class Diary",
    prompt: "Compile Class 10-A daily learning notes and sync to parent mobile apps.",
    title: "Parent Sync Engine • 4 Subjects Dispatched",
    bullets: [
      "Maths, Physics, English & Hindi homework synced at 01:45 PM",
      "94% of parents viewed updates on Android & iOS apps",
      "Zero WhatsApp group clutter — strict date-locked history"
    ],
    badge: "Instant Push Notification Delivered"
  }
];

export default function LandingInteractiveOS({ onBookDemo }) {
  const [activeRole, setActiveRole] = useState("admin");

  // Admin Demo States
  const [roster, setRoster] = useState(INITIAL_ROSTER);
  const [stripMode, setStripMode] = useState(true);

  // Teacher Demo States
  const [highlightMySub, setHighlightMySub] = useState(true);
  const [diarySubmitted, setDiarySubmitted] = useState(false);

  // Student Demo States
  const [homework, setHomework] = useState(INITIAL_HW);
  const [studentFeeHeld, setStudentFeeHeld] = useState(false);

  // AI Demo States
  const [activeAI, setActiveAI] = useState(AI_PRESETS[0]);

  const toggleRosterHold = (id) => {
    setRoster((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (s.held) return { ...s, held: false, exempt: s.feeDue > 0 };
        return { ...s, held: true, exempt: false };
      })
    );
  };

  const toggleHw = (id) => {
    setHomework((prev) => prev.map((h) => (h.id === id ? { ...h, done: !h.done } : h)));
  };

  const hwDoneCount = homework.filter((h) => h.done).length;
  const hwPct = Math.round((hwDoneCount / homework.length) * 100);
  const eligibleCount = roster.filter((r) => !r.held).length;

  const roleTabs = [
    { id: "admin", label: "Admin OS", sub: "Fee Holds & Bulk Print", icon: ShieldCheck },
    { id: "teacher", label: "Teacher Studio", sub: "Timetable & Diary", icon: Users },
    { id: "student", label: "Student & Parent App", sub: "Mobile Experience", icon: GraduationCap },
    { id: "ai", label: "AI Workforce", sub: "Live Automation", icon: Bot },
  ];

  return (
    <div className="w-full">
      {/* Role Selector Pill Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
        {roleTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeRole === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveRole(tab.id)}
              className={`relative p-4 rounded-2xl border text-left transition-all duration-300 flex items-center gap-3.5 overflow-hidden ${
                isActive
                  ? "bg-gradient-to-br from-[#42A5F5] to-[#1E6FD9] text-white border-transparent shadow-[0_18px_40px_rgba(37,99,235,0.3)] -translate-y-1"
                  : "bg-white/85 backdrop-blur-md text-slate-700 border-slate-200/80 hover:border-[#42A5F5] hover:bg-blue-50/40"
              }`}
            >
              <div
                className={`p-2.5 rounded-xl shrink-0 ${
                  isActive ? "bg-white/20 text-white" : "bg-blue-50 text-[#42A5F5]"
                }`}
              >
                <Icon size={20} />
              </div>
              <div className="min-w-0">
                <p className="font-black text-sm truncate">{tab.label}</p>
                <p className={`text-[11px] font-semibold truncate ${isActive ? "text-blue-100" : "text-slate-400"}`}>
                  {tab.sub}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Browser / OS Interactive Frame */}
      <div className="bg-slate-950 rounded-[2.2rem] p-2.5 sm:p-3.5 shadow-[0_35px_90px_rgba(15,23,42,0.28)] border border-slate-800 relative overflow-hidden">
        {/* Top OS Window Chrome */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800/90 mb-2">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-rose-500/90" />
            <span className="w-3 h-3 rounded-full bg-amber-400/90" />
            <span className="w-3 h-3 rounded-full bg-emerald-400/90" />
          </div>
          <div className="px-4 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] font-bold text-slate-400 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            app.eduflowai.in / live-interactive-sandbox
          </div>
          <button
            type="button"
            onClick={() => onBookDemo("Interactive Sandbox")}
            className="hidden sm:inline-flex items-center gap-1 text-[11px] font-black text-[#42A5F5] hover:text-blue-300 transition-colors"
          >
            Try Full Demo <ArrowUpRight size={13} />
          </button>
        </div>

        {/* Dynamic Interactive Stage */}
        <div className="bg-[#F4F7FB] rounded-[1.6rem] p-4 sm:p-6 md:p-8 min-h-[430px] relative overflow-hidden">
          <AnimatePresence mode="wait">

            {/* ==================== 1. ADMIN COMMAND CENTER DEMO ==================== */}
            {activeRole === "admin" && (
              <motion.div
                key="admin"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.3 }}
                className="space-y-5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white p-5 rounded-3xl shadow-lg">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-2.5 py-1 rounded-full">
                      Interactive Demo • Click Buttons Below
                    </span>
                    <h3 className="text-xl font-black mt-2">Admit Card Fee-Hold &amp; Bulk Print Engine</h3>
                    <p className="text-xs text-blue-100 font-medium mt-0.5">
                      Toggle &ldquo;Ignore Fee&rdquo; or &ldquo;Hold&rdquo; on any student to see live hall ticket control
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <div className="bg-white/15 backdrop-blur-md px-4 py-2.5 rounded-2xl text-center border border-white/20">
                      <p className="text-[10px] font-bold uppercase text-blue-100">Issued</p>
                      <p className="text-xl font-black">{eligibleCount}</p>
                    </div>
                    <div className="bg-white/15 backdrop-blur-md px-4 py-2.5 rounded-2xl text-center border border-white/20">
                      <p className="text-[10px] font-bold uppercase text-blue-100">On Hold</p>
                      <p className="text-xl font-black text-amber-200">{roster.length - eligibleCount}</p>
                    </div>
                  </div>
                </div>

                <div className="grid lg:grid-cols-12 gap-5">
                  {/* Left: Interactive Student Roster */}
                  <div className="lg:col-span-7 bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-2.5">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <p className="text-xs font-black uppercase tracking-wider text-slate-500">
                        Live Class 10 Roster
                      </p>
                      <span className="text-[11px] font-bold text-amber-600 bg-amber-50 px-2.5 py-0.5 rounded-lg">
                        Auto-Hold Fee Dues: ON
                      </span>
                    </div>

                    {roster.map((stu) => (
                      <div
                        key={stu.id}
                        className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-black text-slate-800">
                            {stu.name} <span className="text-[#42A5F5]">({stu.grade})</span>
                          </p>
                          <p className="text-[11px] font-bold text-slate-400">
                            {stu.roll} •{" "}
                            {stu.feeDue > 0 ? (
                              <span className="text-amber-600">Due: ₹{stu.feeDue.toLocaleString("en-IN")}</span>
                            ) : (
                              <span className="text-emerald-600">Fees Cleared</span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg ${
                              stu.held
                                ? "bg-rose-50 text-rose-600"
                                : "bg-emerald-50 text-emerald-600"
                            }`}
                          >
                            {stu.held ? "On Hold" : stu.exempt ? "Fee Ignored" : "Issued"}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleRosterHold(stu.id)}
                            className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all active:scale-95 ${
                              stu.held
                                ? "bg-emerald-500 hover:bg-emerald-600 text-white"
                                : "bg-rose-100 hover:bg-rose-500 text-rose-600 hover:text-white"
                            }`}
                          >
                            {stu.held ? (stu.feeDue > 0 ? "Ignore Fee" : "Unblock") : "Hold"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Right: Offline 4-Per-Page Print Visualizer */}
                  <div className="lg:col-span-5 bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <Scissors size={14} className="text-[#42A5F5]" /> Offline Print Sheet
                        </p>
                        <button
                          type="button"
                          onClick={() => setStripMode(!stripMode)}
                          className="text-[10px] font-black uppercase text-[#42A5F5] bg-blue-50 px-2.5 py-1 rounded-lg hover:bg-blue-100"
                        >
                          Switch: {stripMode ? "4 Strips / A4" : "Full Ticket"}
                        </button>
                      </div>

                      <div className="bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl p-3 space-y-2">
                        {roster
                          .filter((r) => !r.held)
                          .slice(0, stripMode ? 4 : 1)
                          .map((stu) => (
                            <div
                              key={stu.id}
                              className="bg-white border border-[#2B7A9F]/50 rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-xs"
                            >
                              <div>
                                <p className="text-[9px] font-black text-rose-600 uppercase">
                                  EduFlowAI Public School • Hall Ticket
                                </p>
                                <p className="text-xs font-black text-slate-800">{stu.name}</p>
                                <p className="text-[10px] font-bold text-slate-400">
                                  {stu.roll} • Class {stu.grade} • 15 Oct: MATHS
                                </p>
                              </div>
                              <span className="px-2 py-1 rounded bg-blue-50 text-[#42A5F5] text-[9px] font-black uppercase">
                                Print Ready
                              </span>
                            </div>
                          ))}
                        {eligibleCount === 0 && (
                          <p className="text-xs font-bold text-center text-slate-400 py-8">
                            All students on hold — unblock someone on the left!
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] font-bold text-slate-500 bg-blue-50/70 p-3 rounded-xl border border-blue-100">
                      Save 75% paper with 4-per-page dashed cut strips — print offline without publishing to students, or publish live in 1 click.
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ==================== 2. TEACHER STUDIO DEMO ==================== */}
            {activeRole === "teacher" && (
              <motion.div
                key="teacher"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.3 }}
                className="grid lg:grid-cols-12 gap-5"
              >
                {/* Left: Live Period & 1-Click Diary */}
                <div className="lg:col-span-6 bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                      Live Teaching Schedule
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500 text-white text-[10px] font-black uppercase flex items-center gap-1">
                      <Radio size={11} className="animate-pulse" /> Period 3 Live
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-emerald-50/60 border-2 border-emerald-400 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-1 rounded-lg bg-[#42A5F5] text-white text-[10px] font-black uppercase">
                        Class 10-A
                      </span>
                      <span className="text-xs font-black text-emerald-700 flex items-center gap-1">
                        <Clock size={12} /> 10:30 AM – 11:15 AM
                      </span>
                    </div>
                    <h4 className="text-lg font-black text-slate-800">MATHEMATICS — Room 204</h4>
                    <button
                      type="button"
                      onClick={() => setDiarySubmitted(!diarySubmitted)}
                      className={`w-full py-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95 ${
                        diarySubmitted
                          ? "bg-emerald-500 text-white shadow-md"
                          : "bg-[#42A5F5] hover:bg-blue-600 text-white shadow-md"
                      }`}
                    >
                      {diarySubmitted ? (
                        <>
                          <CheckCircle2 size={15} /> Class Diary Synced to 42 Parents!
                        </>
                      ) : (
                        <>
                          <Send size={14} /> Click to Sync Today&apos;s Homework Diary
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                    <span className="text-xs font-black text-amber-800 uppercase">Recess / Lunch Break</span>
                    <span className="text-xs font-black text-amber-600">11:15 AM – 11:45 AM</span>
                  </div>
                </div>

                {/* Right: Exact Timetable-Aware Datesheet Radar */}
                <div className="lg:col-span-6 bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                      Master Datesheet Radar
                    </span>
                    <button
                      type="button"
                      onClick={() => setHighlightMySub(!highlightMySub)}
                      className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase border transition-all ${
                        highlightMySub
                          ? "bg-emerald-50 text-emerald-600 border-emerald-300"
                          : "bg-slate-50 text-slate-500 border-slate-200"
                      }`}
                    >
                      {highlightMySub ? "✓ My Subjects Highlighted" : "Highlight My Subjects"}
                    </button>
                  </div>

                  <div className="overflow-hidden rounded-2xl border border-slate-200 text-xs">
                    <table className="w-full text-center">
                      <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-500">
                        <tr>
                          <th className="p-2.5 border-r">Date</th>
                          <th className="p-2.5 border-r text-[#42A5F5] bg-blue-50/70">Class 10 (Mine)</th>
                          <th className="p-2.5">Class 8 (Other)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 font-black">
                        <tr>
                          <td className="p-2.5 border-r text-[#42A5F5]">15 Oct</td>
                          <td className={`p-2.5 border-r transition-colors ${highlightMySub ? "bg-emerald-100 text-emerald-800" : ""}`}>
                            MATHEMATICS
                          </td>
                          <td className="p-2.5 text-slate-500">MATHEMATICS</td>
                        </tr>
                        <tr>
                          <td className="p-2.5 border-r text-[#42A5F5]">17 Oct</td>
                          <td className="p-2.5 border-r text-slate-500">SCIENCE</td>
                          <td className="p-2.5 text-slate-500">ENGLISH</td>
                        </tr>
                        <tr>
                          <td className="p-2.5 border-r text-[#42A5F5]">21 Oct</td>
                          <td className={`p-2.5 border-r transition-colors ${highlightMySub ? "bg-emerald-100 text-emerald-800" : ""}`}>
                            PHYSICS
                          </td>
                          <td className="p-2.5 text-slate-500">HINDI</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[11px] font-bold text-slate-400">
                    Notice how Class 8 Maths stays unhighlighted because you only teach Maths in Class 10 — zero confusion during exam duties.
                  </p>
                </div>
              </motion.div>
            )}

            {/* ==================== 3. STUDENT & PARENT MOBILE APP DEMO ==================== */}
            {activeRole === "student" && (
              <motion.div
                key="student"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.3 }}
                className="grid lg:grid-cols-12 gap-6 items-center"
              >
                {/* Realistic Phone Preview */}
                <div className="lg:col-span-5 flex justify-center">
                  <div className="w-[290px] bg-slate-900 rounded-[2.6rem] p-3 shadow-2xl border-4 border-slate-800">
                    <div className="bg-[#F8FAFC] rounded-[2rem] overflow-hidden">
                      <div className="bg-gradient-to-b from-[#64B5F6] to-[#42A5F5] text-white px-4 pt-5 pb-6 rounded-b-[1.8rem]">
                        <div className="flex justify-between items-center text-[10px] font-black opacity-90">
                          <span>9:41 AM</span>
                          <span>CLASS 10-A</span>
                        </div>
                        <p className="text-lg font-black italic mt-2">Class Diary</p>
                        <p className="text-[10px] font-bold uppercase tracking-widest opacity-85">
                          Tap tasks to mark done
                        </p>
                      </div>

                      <div className="p-3.5 space-y-2.5 -mt-3">
                        <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-xs">
                          <div className="flex justify-between text-[10px] font-black mb-1.5">
                            <span className="text-slate-500">TODAY&apos;S PROGRESS</span>
                            <span className={hwPct === 100 ? "text-emerald-500" : "text-[#42A5F5]"}>
                              {hwDoneCount}/{homework.length} ({hwPct}%)
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 ${hwPct === 100 ? "bg-emerald-500" : "bg-[#42A5F5]"}`}
                              style={{ width: `${hwPct}%` }}
                            />
                          </div>
                        </div>

                        {homework.map((hw) => (
                          <button
                            key={hw.id}
                            type="button"
                            onClick={() => toggleHw(hw.id)}
                            className={`w-full text-left p-3 rounded-2xl border transition-all flex items-start gap-2.5 ${
                              hw.done
                                ? "bg-emerald-50/70 border-emerald-200"
                                : "bg-white border-slate-200 hover:border-[#42A5F5]"
                            }`}
                          >
                            {hw.done ? (
                              <CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                            ) : (
                              <Circle size={16} className="text-slate-300 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <p className={`text-xs font-black ${hw.done ? "line-through text-slate-400" : "text-slate-800"}`}>
                                {hw.subject}
                              </p>
                              <p className="text-[10px] font-semibold text-slate-500 leading-snug mt-0.5">
                                {hw.task}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: Live Hall Ticket & Parent Portal Highlights */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-black uppercase text-slate-800 flex items-center gap-2">
                        <BadgeCheck size={18} className="text-[#42A5F5]" /> Digital Hall Ticket Preview
                      </h4>
                      <button
                        type="button"
                        onClick={() => setStudentFeeHeld(!studentFeeHeld)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#42A5F5] text-[10px] font-black uppercase"
                      >
                        Simulate: {studentFeeHeld ? "Fee Cleared" : "Fee Hold"}
                      </button>
                    </div>

                    {studentFeeHeld ? (
                      <div className="p-5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3.5">
                        <ShieldAlert size={24} className="text-rose-500 shrink-0" />
                        <div>
                          <p className="text-sm font-black text-rose-700 uppercase">Admit Card On Hold</p>
                          <p className="text-xs font-semibold text-rose-600 mt-1">
                            Pending Fee Dues (₹4,500) — Please clear dues at the Accounts Office to instantly unlock your Hall Ticket PDF.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <CheckCircle2 size={24} className="text-emerald-600 shrink-0" />
                          <div>
                            <p className="text-sm font-black text-emerald-800 uppercase">Hall Ticket Verified &amp; Ready</p>
                            <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                              Mid-Term Exam • One-tap Vector A4 PDF with School Logo &amp; Controller Signature.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <p className="text-xs font-black text-[#42A5F5] uppercase">Android &amp; iOS Native</p>
                      <p className="text-xs font-semibold text-slate-500 mt-1">
                        Identical dark &amp; light mode across Flutter mobile apps and Web portals.
                      </p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <p className="text-xs font-black text-emerald-600 uppercase">Zero-Friction Fees</p>
                      <p className="text-xs font-semibold text-slate-500 mt-1">
                        Live UPI receipts, transport tracking, concessions, and instant ledger history.
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ==================== 4. LIVE AI WORKFORCE TERMINAL ==================== */}
            {activeRole === "ai" && (
              <motion.div
                key="ai"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.3 }}
                className="space-y-4"
              >
                <div className="flex flex-wrap gap-2">
                  {AI_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setActiveAI(preset)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                        activeAI.id === preset.id
                          ? "bg-[#42A5F5] text-white shadow-md"
                          : "bg-white text-slate-600 border border-slate-200 hover:border-[#42A5F5]"
                      }`}
                    >
                      <Sparkles size={13} /> {preset.label}
                    </button>
                  ))}
                </div>

                <div className="bg-slate-900 text-white rounded-3xl p-6 border border-slate-800 space-y-5 shadow-xl">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-xl bg-blue-500/20 text-[#42A5F5] shrink-0">
                      <Terminal size={18} />
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                        Admin Command Prompt
                      </p>
                      <p className="text-sm font-bold text-slate-100 mt-1">&ldquo;{activeAI.prompt}&rdquo;</p>
                    </div>
                  </div>

                  <motion.div
                    key={activeAI.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-slate-950/90 border border-blue-500/30 rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#42A5F5] uppercase tracking-wider flex items-center gap-1.5">
                        <Bot size={15} /> {activeAI.title}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[10px] font-black uppercase">
                        {activeAI.badge}
                      </span>
                    </div>

                    <ul className="space-y-2 pt-1">
                      {activeAI.bullets.map((line, idx) => (
                        <motion.li
                          key={idx}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.08 }}
                          className="text-xs sm:text-sm font-semibold text-slate-300 flex items-start gap-2.5"
                        >
                          <Check size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                          <span>{line}</span>
                        </motion.li>
                      ))}
                    </ul>
                  </motion.div>
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}