import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import axios from "axios";
import {
  X,
  ChevronDown,
  Check,
  Building,
  User,
  Users,
  Mail,
  Phone,
  MessageSquare,
  Target,
} from "lucide-react";

// --- CUSTOM DROPDOWN COMPONENT (No Native <select>) ---
const CustomDropdown = ({ options, value, onChange, placeholder, icon: Icon }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative w-full z-20">
      <div
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all cursor-pointer bg-slate-50/50 ${
          isOpen
            ? "border-[#4A90E2] ring-4 ring-blue-50 bg-white"
            : "border-blue-100 hover:border-blue-300"
        }`}
      >
        <div className="flex items-center gap-3">
          {Icon && (
            <Icon size={18} className={value ? "text-[#4A90E2]" : "text-slate-400"} />
          )}
          <span
            className={`text-base font-medium ${
              value ? "text-slate-800" : "text-slate-400"
            }`}
          >
            {value || placeholder}
          </span>
        </div>
        <ChevronDown
          size={18}
          className={`text-slate-400 transition-transform duration-300 ${
            isOpen ? "rotate-180 text-[#4A90E2]" : ""
          }`}
        />
      </div>

      <AnimatePresence>
        {isOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="absolute left-0 right-0 top-[105%] z-50 bg-white border border-blue-50 rounded-2xl shadow-[0_15px_40px_rgba(0,0,0,0.1)] overflow-hidden"
            >
              <div className="max-h-60 overflow-y-auto custom-scrollbar">
                {options.map((option) => (
                  <div
                    key={option}
                    onClick={() => {
                      onChange(option);
                      setIsOpen(false);
                    }}
                    className={`px-4 py-3 flex items-center justify-between cursor-pointer transition-all hover:bg-blue-50 ${
                      value === option
                        ? "bg-blue-50/50 text-[#4A90E2]"
                        : "text-slate-700"
                    }`}
                  >
                    <span className="font-medium text-base">{option}</span>
                    {value === option && <Check size={16} />}
                  </div>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

// --- MAIN MODAL COMPONENT ---
export default function LeadCaptureModal({ isOpen, onClose, planType }) {
  const closeTimerRef = useRef(null);

  const [formData, setFormData] = useState({
    fullName: "",
    institutionName: "",
    workEmail: "",
    alternateEmail: "",
    phone: "",
    alternatePhone: "",
    role: "",
    studentCount: "",
    biggestChallenge: "",
    jobTitle: "",
    branches: "",
    requirements: "",
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Safe Close: Mobile keyboard dismiss + scroll unlock guarantee
  const handleSafeClose = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    document.body.style.removeProperty("overflow");
    document.documentElement.style.removeProperty("overflow");
    onClose();
  };

  if (!isOpen) return null;

  const roles = ["Principal", "Director", "Admin/Manager", "IT Head", "Owner"];
  const studentCounts = ["0-300 Students", "301-1500 Students", "1500+ Students"];
  const challenges = [
    "Fee Collection & Tracking",
    "Attendance & Timetable",
    "Parent Communication",
    "Administrative Overload",
    "Other",
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (planType !== "Enterprise") {
      if (!formData.role.trim()) {
        setErrorMsg("⚠️ Please enter or select your Role.");
        return;
      }
      if (planType === "General" && !formData.studentCount.trim()) {
        setErrorMsg("⚠️ Please enter or select Total Students.");
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const payload = { ...formData, planType };
      await axios.post(`${BASE_URL}/leads/submit`, payload);

      setShowSuccess(true);

      closeTimerRef.current = setTimeout(() => {
        setFormData({
          fullName: "",
          institutionName: "",
          workEmail: "",
          alternateEmail: "",
          phone: "",
          alternatePhone: "",
          role: "",
          studentCount: "",
          biggestChallenge: "",
          jobTitle: "",
          branches: "",
          requirements: "",
        });
        setShowSuccess(false);
        setErrorMsg("");
        handleSafeClose();
      }, 3500);
    } catch (error) {
      console.error("Lead Submission Error:", error);
      setErrorMsg("❌ Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputBaseCls =
    "w-full pl-11 pr-4 py-3.5 rounded-2xl bg-slate-50/50 border border-blue-100 focus:border-[#4A90E2] focus:bg-white focus:ring-4 focus:ring-blue-50 outline-none transition-all font-medium text-base text-slate-800";

  return createPortal(
    <div
      data-lenis-prevent
      onWheel={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[99999] flex items-center justify-center px-3 py-3 sm:px-4 sm:py-4 md:p-6 overflow-hidden"
    >
      {/* Static Blur Backdrop (Touch-locked so background won't scroll on mobile) */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={handleSafeClose}
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm cursor-pointer touch-none"
      />

      {/* Modal Container */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 16 }}
        transition={{ duration: 0.22 }}
        className="relative w-full max-w-3xl bg-white rounded-[2rem] md:rounded-[3rem] shadow-[0_30px_60px_rgba(0,0,0,0.22)] overflow-hidden flex flex-col max-h-[90dvh]"
      >
        {/* Header Area */}
        <div className="relative bg-gradient-to-br from-blue-50 to-indigo-50/50 p-5 sm:p-6 md:p-8 border-b border-blue-100 shrink-0">
          <button
            type="button"
            onClick={handleSafeClose}
            aria-label="Close modal"
            className="absolute top-5 right-5 sm:top-6 sm:right-6 p-2.5 bg-white rounded-full text-slate-500 hover:text-rose-500 hover:bg-rose-50 transition-all shadow-sm active:scale-90"
          >
            <X size={20} />
          </button>

          <div className="inline-flex px-3 py-1 rounded-full bg-blue-100 text-[#4A90E2] font-bold text-xs uppercase tracking-wider mb-3 shadow-sm">
            {planType === "General" ? "Book a Free Demo" : `${planType} Plan Inquiry`}
          </div>
          <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-800 leading-tight pr-10">
            {planType === "Enterprise"
              ? "Let's build something custom."
              : "See EduFlowAI in action."}
          </h2>
          <p className="text-slate-500 text-sm md:text-base mt-1.5 font-medium">
            Fill out the details below and our{" "}
            {planType === "Enterprise" ? "Enterprise team" : "product experts"} will
            connect with you.
          </p>
        </div>

        {/* Scrollable Form / Success Area */}
        <div
          data-lenis-prevent
          style={{ WebkitOverflowScrolling: "touch" }}
          className="p-5 sm:p-6 md:p-8 overflow-y-auto overscroll-contain custom-scrollbar bg-white relative flex-1 min-h-0"
        >
          <AnimatePresence mode="wait">
            {!showSuccess ? (
              <motion.form
                key="form"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onSubmit={handleSubmit}
                className="space-y-5"
              >
                {/* 1. Basic Info Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-bold text-slate-500 ml-1">
                      Full Name *
                    </label>
                    <div className="relative flex items-center">
                      <User size={18} className="absolute left-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={formData.fullName}
                        onChange={(e) =>
                          setFormData({ ...formData, fullName: e.target.value })
                        }
                        className={inputBaseCls}
                        placeholder="John Doe"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-bold text-slate-500 ml-1">
                      Institution Name *
                    </label>
                    <div className="relative flex items-center">
                      <Building size={18} className="absolute left-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={formData.institutionName}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            institutionName: e.target.value,
                          })
                        }
                        className={inputBaseCls}
                        placeholder="Delhi Public School"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Primary & Alternate Emails Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-bold text-slate-500 ml-1">
                      Primary Email *
                    </label>
                    <div className="relative flex items-center">
                      <Mail size={18} className="absolute left-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={formData.workEmail}
                        onChange={(e) =>
                          setFormData({ ...formData, workEmail: e.target.value })
                        }
                        className={inputBaseCls}
                        placeholder="director@school.com"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-bold text-slate-500 ml-1">
                      Alternate Email (Required) *
                    </label>
                    <div className="relative flex items-center">
                      <Mail size={18} className="absolute left-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={formData.alternateEmail}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            alternateEmail: e.target.value,
                          })
                        }
                        className={inputBaseCls}
                        placeholder="backup@school.com"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Primary & Alternate Phones Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-bold text-slate-500 ml-1">
                      Primary Phone *
                    </label>
                    <div className="relative flex items-center">
                      <Phone size={18} className="absolute left-4 text-[#4A90E2]" />
                      <input
                        type="tel"
                        required
                        value={formData.phone}
                        onChange={(e) =>
                          setFormData({ ...formData, phone: e.target.value })
                        }
                        className={inputBaseCls}
                        placeholder="+91 98765 XXXXX"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-bold text-slate-500 ml-1">
                      Alternate Phone (Required) *
                    </label>
                    <div className="relative flex items-center">
                      <Phone size={18} className="absolute left-4 text-slate-400" />
                      <input
                        type="tel"
                        required
                        value={formData.alternatePhone}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            alternatePhone: e.target.value,
                          })
                        }
                        className={inputBaseCls}
                        placeholder="+91 99999 XXXXX"
                      />
                    </div>
                  </div>
                </div>

                {/* General, Starter, Professional */}
                {planType !== "Enterprise" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    <div className="space-y-2">
                      <label className="text-[13px] font-bold text-slate-500 ml-1">
                        Your Role *
                      </label>
                      <div className="relative flex items-center">
                        <User size={18} className="absolute left-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={formData.role}
                          onChange={(e) =>
                            setFormData({ ...formData, role: e.target.value })
                          }
                          className={inputBaseCls}
                          placeholder="Type role or pick below..."
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {roles.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setFormData({ ...formData, role: r })}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all ${
                              formData.role === r
                                ? "bg-[#4A90E2] text-white border-[#4A90E2]"
                                : "bg-slate-50 text-slate-600 border-blue-100 hover:border-[#4A90E2]"
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>

                    {planType !== "Professional" && (
                      <div className="space-y-2">
                        <label className="text-[13px] font-bold text-slate-500 ml-1">
                          Total Students *
                        </label>
                        <div className="relative flex items-center">
                          <Users size={18} className="absolute left-4 text-slate-400" />
                          <input
                            type="text"
                            required={planType === "General"}
                            value={formData.studentCount}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                studentCount: e.target.value,
                              })
                            }
                            className={inputBaseCls}
                            placeholder="e.g. 650 or pick below..."
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {studentCounts.map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() =>
                                setFormData({ ...formData, studentCount: cnt })
                              }
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all ${
                                formData.studentCount === cnt
                                  ? "bg-[#4A90E2] text-white border-[#4A90E2]"
                                  : "bg-slate-50 text-slate-600 border-blue-100 hover:border-[#4A90E2]"
                              }`}
                            >
                              {cnt}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {planType === "Professional" && (
                      <div className="space-y-2">
                        <label className="text-[13px] font-bold text-slate-500 ml-1">
                          Biggest Challenge?
                        </label>
                        <div className="relative flex items-center">
                          <Target size={18} className="absolute left-4 text-slate-400" />
                          <input
                            type="text"
                            value={formData.biggestChallenge}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                biggestChallenge: e.target.value,
                              })
                            }
                            className={inputBaseCls}
                            placeholder="Type challenge or pick below..."
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {challenges.map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onClick={() =>
                                setFormData({ ...formData, biggestChallenge: ch })
                              }
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all ${
                                formData.biggestChallenge === ch
                                  ? "bg-[#4A90E2] text-white border-[#4A90E2]"
                                  : "bg-slate-50 text-slate-600 border-blue-100 hover:border-[#4A90E2]"
                              }`}
                            >
                              {ch}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Enterprise Specific Fields */}
                {planType === "Enterprise" && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                      <div className="space-y-1.5">
                        <label className="text-[13px] font-bold text-slate-500 ml-1">
                          Job Title *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.jobTitle}
                          onChange={(e) =>
                            setFormData({ ...formData, jobTitle: e.target.value })
                          }
                          className="w-full px-4 py-3.5 rounded-2xl bg-slate-50/50 border border-blue-100 focus:border-[#4A90E2] focus:bg-white outline-none transition-all font-medium text-base text-slate-800"
                          placeholder="e.g. Academic Director"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[13px] font-bold text-slate-500 ml-1">
                          No. of Branches *
                        </label>
                        <input
                          type="number"
                          required
                          value={formData.branches}
                          onChange={(e) =>
                            setFormData({ ...formData, branches: e.target.value })
                          }
                          className="w-full px-4 py-3.5 rounded-2xl bg-slate-50/50 border border-blue-100 focus:border-[#4A90E2] focus:bg-white outline-none transition-all font-medium text-base text-slate-800"
                          placeholder="e.g. 5"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[13px] font-bold text-slate-500 ml-1">
                        Custom Requirements
                      </label>
                      <div className="relative">
                        <MessageSquare
                          size={18}
                          className="absolute left-4 top-4 text-slate-400"
                        />
                        <textarea
                          value={formData.requirements}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              requirements: e.target.value,
                            })
                          }
                          className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-slate-50/50 border border-blue-100 focus:border-[#4A90E2] focus:bg-white focus:ring-4 focus:ring-blue-50 outline-none transition-all font-medium text-base h-28 resize-none text-slate-800"
                          placeholder="Briefly describe your needs..."
                        />
                      </div>
                    </div>
                  </>
                )}

                <AnimatePresence>
                  {errorMsg && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="bg-rose-50 border border-rose-200 text-rose-600 px-4 py-3 rounded-xl text-sm font-bold text-center"
                    >
                      {errorMsg}
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="pt-2 pb-2 shrink-0">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`w-full text-white py-4 md:py-5 rounded-2xl font-black text-base md:text-xl uppercase tracking-wider shadow-[0_15px_30px_rgba(74,144,226,0.3)] transition-all ${
                      isSubmitting
                        ? "bg-slate-400 cursor-not-allowed"
                        : "bg-gradient-to-r from-[#4A90E2] to-[#2563EB] hover:shadow-[0_20px_40px_rgba(74,144,226,0.4)] hover:-translate-y-0.5 active:scale-95"
                    }`}
                  >
                    {isSubmitting
                      ? "Submitting..."
                      : planType === "Enterprise"
                      ? "Request Callback"
                      : "Secure My Demo"}
                  </button>
                </div>
              </motion.form>
            ) : (
              <motion.div
                key="success"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.25 }}
                className="flex flex-col items-center justify-center text-center py-14"
              >
                <div className="relative mb-8">
                  <div className="absolute inset-0 bg-emerald-400 blur-[30px] opacity-40 rounded-full animate-pulse" />
                  <div className="relative w-24 h-24 sm:w-28 sm:h-28 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-full flex items-center justify-center border-4 border-white shadow-xl">
                    <Check size={48} className="text-white" />
                  </div>
                </div>
                <p className="text-slate-500 font-bold text-base max-w-sm leading-relaxed">
                  Thank you,{" "}
                  <span className="text-[#4A90E2]">
                    {formData.fullName.split(" ")[0]}
                  </span>
                  ! Your request for the{" "}
                  <span className="text-[#4A90E2]">{planType}</span> plan has been
                  confirmed. Our team will contact you shortly.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}