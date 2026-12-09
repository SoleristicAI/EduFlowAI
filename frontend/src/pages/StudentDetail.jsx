import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    ArrowLeft, User, Phone, MapPin, Mail, Shield, Clock,
    CheckCircle2, TrendingUp, Target, BrainCircuit, Star,
    AlertCircle, Activity, ChevronDown, BookOpen, AlertOctagon,
    Award, Printer, Calendar, Fingerprint, MessageCircle,
    Trophy, BarChart3, Bus, Sparkles, XCircle
} from 'lucide-react';
import API from '../api';
import Loader from '../components/Loader';
import { AnimatePresence, motion } from 'framer-motion';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const BASE_URL = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace('/api', '')
    : 'https://eduflowai-3a47.onrender.com';

// ==================== CIRCULAR RADIAL SCORE GAUGE ====================
const RadialGauge = ({ percentage = 0, label = 'Overall Score' }) => {
    const safePct = Math.max(0, Math.min(100, Number(percentage) || 0));
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (safePct / 100) * circumference;

    let colorClass = 'text-emerald-500';
    if (safePct < 40) colorClass = 'text-rose-500';
    else if (safePct < 70) colorClass = 'text-amber-500';
    else if (safePct < 85) colorClass = 'text-[#42A5F5]';

    return (
        <div className="relative flex items-center justify-center w-40 h-40 mx-auto">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 140 140">
                <circle
                    cx="70" cy="70" r={radius}
                    stroke="currentColor" strokeWidth="10" fill="transparent"
                    className="text-slate-100 dark:text-slate-800"
                />
                <motion.circle
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset }}
                    transition={{ duration: 1.2, ease: 'easeOut' }}
                    cx="70" cy="70" r={radius}
                    stroke="currentColor" strokeWidth="10" fill="transparent"
                    strokeDasharray={circumference}
                    strokeLinecap="round"
                    className={colorClass}
                />
            </svg>
            <div className="absolute flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-black text-slate-800 dark:text-white tracking-tight">
                    {safePct.toFixed(1)}<span className="text-sm text-slate-400">%</span>
                </span>
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 mt-0.5">
                    {label}
                </span>
            </div>
        </div>
    );
};

// ==================== SESSION DROPDOWN ====================
const SessionDropdown = ({ options, value, onChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        const handleOutside = (e) => {
            if (ref.current && !ref.current.contains(e.target)) setIsOpen(false);
        };
        if (isOpen) document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [isOpen]);

    return (
        <div ref={ref} className="relative z-40">
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="bg-white/20 hover:bg-white/30 px-4 py-2.5 rounded-xl border border-white/25 text-white font-black text-xs flex items-center gap-2 backdrop-blur-md transition-all active:scale-95"
            >
                <Calendar size={14} />
                <span>{value || 'Session'}</span>
                <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.96 }}
                        className="absolute right-0 mt-2 w-40 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 shadow-2xl rounded-2xl overflow-hidden"
                    >
                        {options.map((opt) => (
                            <button
                                key={opt}
                                type="button"
                                onClick={() => { onChange(opt); setIsOpen(false); }}
                                className={`w-full text-left px-4 py-2.5 text-xs font-black transition-colors ${
                                    value === opt
                                        ? 'bg-[#42A5F5] text-white'
                                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                            >
                                Session {opt}
                            </button>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

// ==================== MAIN 360° STUDENT DOSSIER ====================
const StudentDetail = () => {
    const { studentId } = useParams();
    const navigate = useNavigate();

    const [activeTab, setActiveTab] = useState('overview'); // overview | attendance | academics | profile
    const [data, setData] = useState(null);
    const [rawPerformance, setRawPerformance] = useState([]);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');

    const [selectedSession, setSelectedSession] = useState('');
    const [availableSessions, setAvailableSessions] = useState([]);

    // 1. Load session configuration once
    useEffect(() => {
        const initSession = async () => {
            try {
                const configRes = await API.get('/users/admin/session-config');
                const realActive = configRes.data?.activeSession || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
                const allSessions = configRes.data?.allAvailableSessions?.length
                    ? configRes.data.allAvailableSessions
                    : [realActive];
                setAvailableSessions(allSessions);
                setSelectedSession(realActive);
            } catch (err) {
                const fallback = `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
                setAvailableSessions([fallback]);
                setSelectedSession(fallback);
            }
        };
        initSession();
    }, [studentId]);

    // 2. Fetch Attendance & Performance in parallel whenever session changes
    useEffect(() => {
        if (!selectedSession || !studentId) return;

        const fetchReport = async () => {
            try {
                setLoading(true);
                setErrorMsg('');
                const [attRes, perfRes] = await Promise.all([
                    API.get(`/attendance/student-report/${studentId}?session=${encodeURIComponent(selectedSession)}`),
                    API.get(`/exam-results/student-performance/${studentId}?session=${encodeURIComponent(selectedSession)}`)
                        .catch(() => ({ data: [] }))
                ]);
                setData(attRes.data);
                setRawPerformance(Array.isArray(perfRes.data) ? perfRes.data : []);
            } catch (err) {
                console.error('Student Dossier Fetch Error:', err);
                setErrorMsg(err.response?.data?.message || 'Unable to load student report.');
                setData(null);
            } finally {
                setLoading(false);
            }
        };
        fetchReport();
    }, [studentId, selectedSession]);

    // 3. Crunch Performance Analytics + Class Benchmarks
    const performance = useMemo(() => {
        if (!rawPerformance || rawPerformance.length === 0) return null;

        let totalObtained = 0;
        let totalMax = 0;
        let classAvgSum = 0;
        let classAvgCount = 0;
        let bestRank = null;
        let bestRankTotal = null;
        const subjectMap = {};

        rawPerformance.forEach((exam) => {
            if (typeof exam.classAverage === 'number' && exam.totalStudents > 0) {
                classAvgSum += exam.classAverage;
                classAvgCount++;
            }
            if (exam.rank && (bestRank === null || exam.rank < bestRank)) {
                bestRank = exam.rank;
                bestRankTotal = exam.totalStudents;
            }

            (exam.subjects || []).forEach((sub) => {
                const obt = sub.status === 'Absent' ? 0 : Number(sub.marksObtained || 0);
                const max = Number(sub.maxMarks || 0);
                totalObtained += obt;
                totalMax += max;

                if (!subjectMap[sub.subjectName]) {
                    subjectMap[sub.subjectName] = { obtained: 0, max: 0, classAvgSum: 0, classAvgCount: 0 };
                }
                subjectMap[sub.subjectName].obtained += obt;
                subjectMap[sub.subjectName].max += max;
                if (typeof sub.classAvgPct === 'number') {
                    subjectMap[sub.subjectName].classAvgSum += sub.classAvgPct;
                    subjectMap[sub.subjectName].classAvgCount++;
                }
            });
        });

        const overallPercentage = totalMax > 0 ? (totalObtained / totalMax) * 100 : 0;
        const overallClassAvg = classAvgCount > 0 ? classAvgSum / classAvgCount : null;
        const deltaVsClass = overallClassAvg !== null ? Number((overallPercentage - overallClassAvg).toFixed(1)) : null;

        const subjectAverages = Object.keys(subjectMap)
            .map((key) => {
                const s = subjectMap[key];
                const avg = s.max > 0 ? (s.obtained / s.max) * 100 : 0;
                const classAvg = s.classAvgCount > 0 ? s.classAvgSum / s.classAvgCount : null;
                return {
                    subject: key,
                    avg: Number(avg.toFixed(1)),
                    classAvg: classAvg !== null ? Number(classAvg.toFixed(1)) : null,
                    delta: classAvg !== null ? Number((avg - classAvg).toFixed(1)) : null
                };
            })
            .sort((a, b) => b.avg - a.avg);

        return {
            overallPercentage,
            overallClassAvg: overallClassAvg !== null ? Number(overallClassAvg.toFixed(1)) : null,
            deltaVsClass,
            bestRank,
            bestRankTotal,
            totalExams: rawPerformance.length,
            subjectAverages,
            strongestSubject: subjectAverages[0] || null,
            weakestSubject: subjectAverages[subjectAverages.length - 1] || null,
            recentExams: rawPerformance,
            chronologicalExams: [...rawPerformance].reverse()
        };
    }, [rawPerformance]);

    // 4. Generate Combined PTM Talking Points (Attendance + Academics)
    const ptmRemarks = useMemo(() => {
        if (!data?.stats) return [];
        const remarks = [];
        const attPct = Number(data.stats.percentage || 0);

        if (data.stats.totalDays === 0) {
            remarks.push({ tone: 'neutral', text: 'Attendance records have not been logged yet for this session.' });
        } else if (attPct >= 85) {
            remarks.push({ tone: 'good', text: `Strong regularity with ${attPct}% attendance (${data.stats.presentDays} present days).` });
        } else if (attPct >= 75) {
            remarks.push({ tone: 'warn', text: `Attendance is acceptable (${attPct}%), but close to the 75% threshold.` });
        } else {
            remarks.push({ tone: 'risk', text: `Attendance alert: Only ${attPct}% (${data.stats.absentDays} absences) — parent follow-up recommended.` });
        }

        if (performance) {
            if (performance.deltaVsClass !== null) {
                if (performance.deltaVsClass >= 5) {
                    remarks.push({ tone: 'good', text: `Outperforming peers by +${performance.deltaVsClass}% above class average (${performance.overallClassAvg}%).` });
                } else if (performance.deltaVsClass <= -5) {
                    remarks.push({ tone: 'risk', text: `Scoring ${Math.abs(performance.deltaVsClass)}% below class average (${performance.overallClassAvg}%) — targeted remedial support suggested.` });
                } else {
                    remarks.push({ tone: 'neutral', text: `Performing on par with class average (${performance.overallClassAvg}%).` });
                }
            }
            if (performance.strongestSubject) {
                remarks.push({ tone: 'good', text: `Top strength is ${performance.strongestSubject.subject} (${performance.strongestSubject.avg}%).` });
            }
            if (performance.weakestSubject && performance.weakestSubject.avg < 65) {
                remarks.push({ tone: 'warn', text: `Needs extra focus in ${performance.weakestSubject.subject} (${performance.weakestSubject.avg}%).` });
            }
        } else {
            remarks.push({ tone: 'neutral', text: 'No published exam evaluations available in this session yet.' });
        }

        return remarks;
    }, [data, performance]);

    if (loading) return <Loader />;

    if (errorMsg || !data?.profile) {
        return (
            <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] flex flex-col items-center justify-center p-6 text-center">
                <AlertOctagon size={48} className="text-rose-500 mb-3" />
                <h2 className="text-lg font-black text-slate-800 dark:text-white">{errorMsg || 'Student Not Found'}</h2>
                <button
                    onClick={() => navigate(-1)}
                    className="mt-5 px-6 py-3 rounded-2xl bg-[#42A5F5] text-white font-black text-xs uppercase tracking-wider"
                >
                    Go Back
                </button>
            </div>
        );
    }

    const { profile, stats } = data;
    const attPct = Number(stats.percentage || 0);
    const cleanPhone = (profile.phone || '').replace(/\D/g, '');
    const waNumber = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    const formatDateShort = (dateStr) => {
        if (!dateStr) return 'N/A';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return dateStr;
        return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    const fullAddress = [
        profile.address?.fullAddress,
        [profile.address?.district, profile.address?.state].filter(Boolean).join(', '),
        profile.address?.pincode ? `PIN - ${profile.address.pincode}` : ''
    ].filter(Boolean).join(', ');


    const handleExportPTMPDF = () => {
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
        const schoolTitle = currentUser?.schoolData?.schoolName || 'EduFlowAI Campus Portal';

        // Header Banner
        doc.setFillColor(30, 111, 217);
        doc.rect(0, 0, pageW, 28, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text(schoolTitle.toUpperCase(), 14, 12);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(`Student 360° PTM Progress Report  •  Session ${selectedSession}`, 14, 19);
        doc.setFontSize(8.5);
        doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, pageW - 14, 19, { align: 'right' });

        // 1. Student Identity Summary Table
        autoTable(doc, {
            startY: 34,
            theme: 'grid',
            margin: { left: 14, right: 14 },
            styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
            body: [
                [
                    { content: 'Student Name', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
                    (profile.name || 'N/A').toUpperCase(),
                    { content: 'Class / Roll No', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
                    `${profile.grade || 'N/A'}  |  ${profile.enrollmentNo || 'N/A'}`
                ],
                [
                    { content: "Father's Name", styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
                    profile.fatherName || 'N/A',
                    { content: 'Parent Contact', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
                    profile.phone || 'N/A'
                ],
                [
                    { content: 'Attendance', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
                    `${attPct}% (${stats.presentDays}P / ${stats.absentDays}A / ${stats.leaveDays || 0}L)`,
                    { content: 'Academic Avg & Rank', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
                    performance
                        ? `${performance.overallPercentage.toFixed(1)}% (Best Rank #${performance.bestRank || '—'}/${performance.bestRankTotal || '—'})`
                        : 'No Published Exams'
                ]
            ]
        });

        let cursorY = doc.lastAutoTable.finalY + 8;

        // 2. PTM Observations Box
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        doc.text('PTM Key Observations', 14, cursorY);
        cursorY += 4;

        autoTable(doc, {
            startY: cursorY,
            theme: 'plain',
            margin: { left: 14, right: 14 },
            styles: { fontSize: 8.5, cellPadding: 2.5, fillColor: [248, 250, 252], textColor: [51, 65, 85] },
            body: ptmRemarks.map((r, i) => [`${i + 1}.  ${r.text}`])
        });

        cursorY = doc.lastAutoTable.finalY + 8;

        // 3. Exam Performance vs Class Benchmark
        if (performance && performance.recentExams.length > 0) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.5);
            doc.setTextColor(15, 23, 42);
            doc.text('Exam-Wise Performance & Class Benchmark', 14, cursorY);
            cursorY += 4;

            autoTable(doc, {
                startY: cursorY,
                theme: 'grid',
                margin: { left: 14, right: 14 },
                headStyles: { fillColor: [30, 111, 217], textColor: [255, 255, 255], fontSize: 8.5 },
                styles: { fontSize: 8.5, cellPadding: 2.8, halign: 'center' },
                columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
                head: [['Exam Title', 'Date', 'Marks', 'Student %', 'Class Avg', 'Class Rank']],
                body: performance.recentExams.map(ex => [
                    ex.examTitle,
                    ex.date,
                    `${ex.totalObtained} / ${ex.totalMax}`,
                    `${ex.studentPercentage}%`,
                    `${ex.classAverage}%`,
                    ex.rank ? `#${ex.rank} / ${ex.totalStudents}` : '—'
                ])
            });

            cursorY = doc.lastAutoTable.finalY + 8;

            // 4. Subject Mastery Breakdown
            if (performance.subjectAverages.length > 0) {
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(10.5);
                doc.setTextColor(15, 23, 42);
                doc.text('Subject Mastery vs Class Average', 14, cursorY);
                cursorY += 4;

                autoTable(doc, {
                    startY: cursorY,
                    theme: 'striped',
                    margin: { left: 14, right: 14 },
                    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
                    styles: { fontSize: 8.5, cellPadding: 2.5, halign: 'center' },
                    columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
                    head: [['Subject', 'Student Avg', 'Class Avg', 'Difference']],
                    body: performance.subjectAverages.map(s => [
                        s.subject,
                        `${s.avg}%`,
                        s.classAvg !== null ? `${s.classAvg}%` : '—',
                        s.delta !== null ? (s.delta >= 0 ? `+${s.delta}%` : `${s.delta}%`) : '—'
                    ])
                });
            }
        }

        // Signature Footer on Last Page
        const signY = pageH - 18;
        doc.setDrawColor(148, 163, 184);
        doc.line(14, signY, 64, signY);
        doc.line(pageW / 2 - 25, signY, pageW / 2 + 25, signY);
        doc.line(pageW - 64, signY, pageW - 14, signY);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text('Class Teacher Signature', 39, signY + 5, { align: 'center' });
        doc.text('Parent / Guardian Signature', pageW / 2, signY + 5, { align: 'center' });
        doc.text('Principal Signature', pageW - 39, signY + 5, { align: 'center' });

        const safeName = (profile.name || 'Student').replace(/\s+/g, '_');
        doc.save(`PTM_Report_${safeName}_${selectedSession}.pdf`);
    };

    const tabs = [
        { id: 'overview', label: 'PTM Brief', icon: Sparkles },
        { id: 'attendance', label: 'Attendance', icon: BarChart3 },
        { id: 'academics', label: 'Exam & Rank', icon: Trophy },
        { id: 'profile', label: 'Full Profile', icon: User }
    ];

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {/* ==================== HERO HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-7 pb-24 rounded-b-[3rem] shadow-xl relative overflow-visible">
                <div className="max-w-6xl mx-auto">
                    {/* Top Action Bar */}
                    <div className="flex items-center justify-between gap-3 mb-7 print:hidden">
                        <button
                            onClick={() => navigate(-1)}
                            className="bg-white/20 hover:bg-white/30 p-2.5 rounded-xl border border-white/25 text-white transition-all active:scale-95 flex items-center gap-2 text-xs font-black"
                        >
                            <ArrowLeft size={18} />
                            <span className="hidden sm:inline">Back to Class</span>
                        </button>

                        <div className="flex items-center gap-2.5">
                            <button
                                type="button"
                                onClick={handleExportPTMPDF}
                                className="bg-white/20 hover:bg-white/30 px-4 py-2.5 rounded-xl border border-white/25 text-white font-black text-xs flex items-center gap-2 transition-all active:scale-95"
                            >
                                <Printer size={14} />
                                <span className="hidden sm:inline">PTM PDF</span>
                            </button>
                            <SessionDropdown
                                options={availableSessions}
                                value={selectedSession}
                                onChange={setSelectedSession}
                            />
                        </div>
                    </div>

                    {/* Student Identity Strip */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                        <div className="flex items-center gap-5">
                            {profile.avatar ? (
                                <img
                                    src={profile.avatar.startsWith('http') ? profile.avatar : `${BASE_URL}${profile.avatar}`}
                                    alt={profile.name}
                                    className="w-20 h-20 md:w-24 md:h-24 rounded-3xl border-4 border-white/30 object-cover shadow-2xl shrink-0 bg-white"
                                />
                            ) : (
                                <div className="w-20 h-20 md:w-24 md:h-24 rounded-3xl bg-white text-[#42A5F5] border-4 border-white/40 flex items-center justify-center text-3xl font-black shadow-2xl shrink-0">
                                    {(profile.name || 'S').split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2)}
                                </div>
                            )}

                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                    <span className="px-3 py-0.5 rounded-full bg-white/20 border border-white/25 text-[10px] font-black uppercase tracking-widest">
                                        Class {profile.grade || 'N/A'}
                                    </span>
                                    <span className="px-3 py-0.5 rounded-full bg-slate-900/25 text-[10px] font-black uppercase tracking-widest">
                                        Roll: {profile.enrollmentNo || 'N/A'}
                                    </span>
                                    {profile.admissionNo && (
                                        <span className="px-3 py-0.5 rounded-full bg-slate-900/20 text-[10px] font-black uppercase tracking-widest hidden sm:inline-block">
                                            Adm: {profile.admissionNo}
                                        </span>
                                    )}
                                </div>
                                <h1 className="text-2xl md:text-3xl font-black tracking-tight capitalize truncate">
                                    {profile.name}
                                </h1>
                                <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                    S/O {profile.fatherName || 'Parent'} • Session {selectedSession}
                                </p>
                            </div>
                        </div>

                        {/* Quick Parent Connect Buttons */}
                        {cleanPhone && (
                            <div className="flex items-center gap-2.5 print:hidden">
                                <a
                                    href={`tel:${cleanPhone}`}
                                    className="px-4 py-2.5 rounded-2xl bg-white text-[#1E6FD9] hover:bg-blue-50 font-black text-xs flex items-center gap-2 shadow-lg transition-all active:scale-95"
                                >
                                    <Phone size={14} /> Call Parent
                                </a>
                                <a
                                    href={`https://wa.me/${waNumber}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs flex items-center gap-2 shadow-lg transition-all active:scale-95"
                                >
                                    <MessageCircle size={14} /> WhatsApp
                                </a>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* ==================== MAIN CONTENT CONTAINER ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">

                {/* 1. FOUR EXECUTIVE KPI CARDS */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Attendance</span>
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                                attPct >= 75 ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600' : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                            }`}>
                                {attPct >= 75 ? 'Healthy' : 'Low'}
                            </span>
                        </div>
                        <p className="text-3xl font-black text-slate-800 dark:text-white">{attPct}%</p>
                        <p className="text-[11px] font-bold text-slate-400 mt-1">
                            {stats.presentDays} P • {stats.absentDays} A • {stats.leaveDays || 0} L
                        </p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Academic Avg</span>
                            {performance?.deltaVsClass !== null && performance?.deltaVsClass !== undefined && (
                                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                                    performance.deltaVsClass >= 0
                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600'
                                        : 'bg-amber-50 dark:bg-amber-500/15 text-amber-600'
                                }`}>
                                    {performance.deltaVsClass >= 0 ? `+${performance.deltaVsClass}%` : `${performance.deltaVsClass}%`} vs Class
                                </span>
                            )}
                        </div>
                        <p className="text-3xl font-black text-[#42A5F5]">
                            {performance ? `${performance.overallPercentage.toFixed(1)}%` : 'N/A'}
                        </p>
                        <p className="text-[11px] font-bold text-slate-400 mt-1">
                            {performance ? `Class Avg: ${performance.overallClassAvg ?? 'N/A'}%` : 'No exams published'}
                        </p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Best Class Rank</span>
                            <Trophy size={16} className="text-amber-500" />
                        </div>
                        <p className="text-3xl font-black text-slate-800 dark:text-white">
                            {performance?.bestRank ? `#${performance.bestRank}` : '—'}
                            {performance?.bestRankTotal && (
                                <span className="text-sm font-bold text-slate-400"> / {performance.bestRankTotal}</span>
                            )}
                        </p>
                        <p className="text-[11px] font-bold text-slate-400 mt-1">
                            Across {performance?.totalExams || 0} evaluated exam(s)
                        </p>
                    </div>

                    <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Active Streak</span>
                            <Activity size={16} className="text-[#42A5F5]" />
                        </div>
                        <p className="text-3xl font-black text-slate-800 dark:text-white">
                            {stats.streak?.count || 0} <span className="text-sm font-bold text-slate-400">Days</span>
                        </p>
                        <p className={`text-[11px] font-bold mt-1 ${
                            stats.streak?.type === 'Present'
                                ? 'text-emerald-500'
                                : stats.streak?.type === 'Absent'
                                    ? 'text-rose-500'
                                    : 'text-slate-400'
                        }`}>
                            {stats.streak?.type === 'None' ? 'No streak recorded' : `Consecutive ${stats.streak.type}`}
                        </p>
                    </div>
                </div>

                {/* 2. NAVIGATION TABS */}
                <div className="bg-white dark:bg-[#131C31] p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex gap-1.5 overflow-x-auto scrollbar-hide print:hidden">
                    {tabs.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={`flex-1 min-w-[125px] py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    isActive
                                        ? 'bg-[#42A5F5] text-white shadow-md shadow-blue-500/20'
                                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                                }`}
                            >
                                <Icon size={15} />
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                {/* ==================== TAB 1: OVERVIEW & PTM BRIEF ==================== */}
                {activeTab === 'overview' && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            {/* Radial Score + Status */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col items-center justify-center text-center">
                                <RadialGauge
                                    percentage={performance ? performance.overallPercentage : attPct}
                                    label={performance ? 'Academic Avg' : 'Attendance'}
                                />
                                <div className="mt-4">
                                    <span className="px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                        {performance
                                            ? performance.overallPercentage >= 85
                                                ? 'Distinction Tier'
                                                : performance.overallPercentage >= 70
                                                    ? 'Proficient Tier'
                                                    : performance.overallPercentage >= 40
                                                        ? 'Developing Tier'
                                                        : 'Needs Intervention'
                                            : 'Awaiting Exam Data'}
                                    </span>
                                </div>
                            </div>

                            {/* Smart PTM Talking Points */}
                            <div className="lg:col-span-2 bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center justify-between mb-4">
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                            <BrainCircuit size={18} className="text-[#42A5F5]" /> PTM Talking Points &amp; Observations
                                        </h3>
                                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                            Auto-Compiled
                                        </span>
                                    </div>
                                    <div className="space-y-3">
                                        {ptmRemarks.map((r, idx) => (
                                            <div
                                                key={idx}
                                                className={`p-3.5 rounded-2xl border flex items-start gap-3 text-xs font-bold ${
                                                    r.tone === 'good'
                                                        ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200/70 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
                                                        : r.tone === 'risk'
                                                            ? 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-200/70 dark:border-rose-500/25 text-rose-700 dark:text-rose-300'
                                                            : r.tone === 'warn'
                                                                ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-200/70 dark:border-amber-500/25 text-amber-800 dark:text-amber-300'
                                                                : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                                }`}
                                            >
                                                {r.tone === 'good' ? <Star size={15} className="shrink-0 mt-0.5" /> :
                                                    r.tone === 'risk' ? <AlertCircle size={15} className="shrink-0 mt-0.5" /> :
                                                        <CheckCircle2 size={15} className="shrink-0 mt-0.5" />}
                                                <span>{r.text}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Recent 14-Day Attendance Mini Strip */}
                                {stats.recentLog && stats.recentLog.length > 0 && (
                                    <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2.5">
                                            Recent {stats.recentLog.length} Working Days Log
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {stats.recentLog.map((item, i) => {
                                                const isP = item.status === 'Present' || item.status === 'Late';
                                                const isL = item.status === 'On Leave';
                                                return (
                                                    <div
                                                        key={i}
                                                        title={`${formatDateShort(item.date)} — ${item.status}`}
                                                        className={`w-8 h-8 rounded-lg flex flex-col items-center justify-center text-[10px] font-black border ${
                                                            isP
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-600'
                                                                : isL
                                                                    ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-600'
                                                                    : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-500'
                                                        }`}
                                                    >
                                                        {isP ? 'P' : isL ? 'L' : 'A'}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Student vs Class Average Bar Comparison across Exams */}
                        {performance && performance.chronologicalExams.length > 0 && (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                                    <div>
                                        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                            <TrendingUp size={18} className="text-[#42A5F5]" /> Exam Trajectory: Student vs Class Average
                                        </h3>
                                        <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                            Direct comparison of each published exam against peer average
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-4 text-[11px] font-black">
                                        <span className="flex items-center gap-1.5 text-[#42A5F5]">
                                            <span className="w-3 h-3 rounded bg-[#42A5F5]" /> Student
                                        </span>
                                        <span className="flex items-center gap-1.5 text-slate-400">
                                            <span className="w-3 h-3 rounded bg-slate-300 dark:bg-slate-600" /> Class Avg
                                        </span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {performance.chronologicalExams.map((exam, idx) => {
                                        const diff = Number((exam.studentPercentage - exam.classAverage).toFixed(1));
                                        return (
                                            <div key={idx} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-2.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div>
                                                        <p className="text-sm font-black text-slate-800 dark:text-white">{exam.examTitle}</p>
                                                        <p className="text-[11px] font-bold text-slate-400">{exam.date}</p>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {exam.rank && (
                                                            <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-600 text-[11px] font-black">
                                                                Rank #{exam.rank}/{exam.totalStudents}
                                                            </span>
                                                        )}
                                                        <span className={`px-2 py-1 rounded-lg text-[11px] font-black ${
                                                            diff >= 0 ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600' : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                        }`}>
                                                            {diff >= 0 ? `+${diff}%` : `${diff}%`}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="space-y-1.5">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[10px] font-black text-slate-400 w-16">Student</span>
                                                        <div className="flex-1 h-2.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full bg-[#42A5F5] rounded-full transition-all duration-700"
                                                                style={{ width: `${Math.min(100, exam.studentPercentage)}%` }}
                                                            />
                                                        </div>
                                                        <span className="text-xs font-black text-[#42A5F5] w-11 text-right">{exam.studentPercentage}%</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[10px] font-black text-slate-400 w-16">Class Avg</span>
                                                        <div className="flex-1 h-2.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full bg-slate-400 dark:bg-slate-600 rounded-full transition-all duration-700"
                                                                style={{ width: `${Math.min(100, exam.classAverage)}%` }}
                                                            />
                                                        </div>
                                                        <span className="text-xs font-black text-slate-500 dark:text-slate-400 w-11 text-right">{exam.classAverage}%</span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </motion.div>
                )}

                {/* ==================== TAB 2: ATTENDANCE LEDGER ==================== */}
                {activeTab === 'attendance' && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                        {/* Monthly Attendance Bar Chart */}
                        <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                            <div className="flex items-center justify-between mb-6">
                                <div>
                                    <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                        <BarChart3 size={18} className="text-[#42A5F5]" /> Monthly Attendance Breakdown
                                    </h3>
                                    <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                        75% benchmark line highlighted for attendance compliance
                                    </p>
                                </div>
                                <span className="text-xs font-black text-slate-500 dark:text-slate-400">
                                    Total Logged: {stats.totalDays} Days
                                </span>
                            </div>

                            {stats.monthlyTrend && stats.monthlyTrend.length > 0 ? (
                                <div className="relative pt-6 pb-2">
                                    {/* 75% Reference Line */}
                                    <div className="absolute left-0 right-0 border-t border-dashed border-amber-400/70 pointer-events-none" style={{ bottom: 'calc(2.25rem + 75% * 0.7)' }}>
                                        <span className="text-[9px] font-black text-amber-500 bg-white dark:bg-[#131C31] px-1.5 -mt-2 inline-block">
                                            75% Min
                                        </span>
                                    </div>

                                    <div className="flex items-end gap-3 md:gap-5 overflow-x-auto pb-2 h-56">
                                        {stats.monthlyTrend.map((m) => (
                                            <div key={m.monthKey} className="flex-1 min-w-[56px] flex flex-col items-center justify-end h-full group">
                                                <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 mb-1.5">
                                                    {m.percentage}%
                                                </span>
                                                <div className="w-full max-w-[44px] h-36 bg-slate-100 dark:bg-slate-800 rounded-xl flex items-end overflow-hidden p-1">
                                                    <motion.div
                                                        initial={{ height: 0 }}
                                                        animate={{ height: `${Math.min(100, m.percentage)}%` }}
                                                        transition={{ duration: 0.7 }}
                                                        className={`w-full rounded-lg ${
                                                            m.percentage >= 85
                                                                ? 'bg-emerald-500'
                                                                : m.percentage >= 75
                                                                    ? 'bg-[#42A5F5]'
                                                                    : 'bg-rose-500'
                                                        }`}
                                                    />
                                                </div>
                                                <span className="text-xs font-black text-slate-500 dark:text-slate-400 mt-2">{m.label}</span>
                                                <span className="text-[10px] font-bold text-slate-400">
                                                    {m.present}P/{m.absent}A
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <p className="text-center py-12 text-sm font-bold text-slate-400">
                                    No monthly attendance data recorded for Session {selectedSession}.
                                </p>
                            )}
                        </div>

                        {/* Approved Leave Dates Panel */}
                        <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                    <Clock size={18} className="text-amber-500" /> Approved Leave Dates ({stats.leaveDays || 0})
                                </h3>
                            </div>
                            {stats.leaveDatesList && stats.leaveDatesList.length > 0 ? (
                                <div className="flex flex-wrap gap-2.5">
                                    {[...stats.leaveDatesList].sort().reverse().map((dt, idx) => (
                                        <span
                                            key={idx}
                                            className="px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-black flex items-center gap-2"
                                        >
                                            <Calendar size={13} /> {formatDateShort(dt)}
                                        </span>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-xs font-bold text-slate-400 py-4">No approved leaves taken in this session.</p>
                            )}
                        </div>
                    </motion.div>
                )}

                {/* ==================== TAB 3: EXAM & RANK MATRIX ==================== */}
                {activeTab === 'academics' && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                        {performance ? (
                            <>
                                {/* Subject Mastery with Class Benchmark */}
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                    <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2 mb-5">
                                        <Award size={18} className="text-[#42A5F5]" /> Subject Mastery vs Class Average
                                    </h3>
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {performance.subjectAverages.map((sub, i) => (
                                            <div key={i} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800">
                                                <div className="flex items-center justify-between gap-2 mb-2">
                                                    <span className="text-xs font-black uppercase text-slate-700 dark:text-slate-200 truncate">
                                                        {sub.subject}
                                                    </span>
                                                    {sub.delta !== null && (
                                                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                                                            sub.delta >= 0
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600'
                                                                : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                        }`}>
                                                            {sub.delta >= 0 ? `+${sub.delta}%` : `${sub.delta}%`}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-baseline justify-between mb-2">
                                                    <span className="text-2xl font-black text-slate-800 dark:text-white">{sub.avg}%</span>
                                                    {sub.classAvg !== null && (
                                                        <span className="text-[11px] font-bold text-slate-400">
                                                            Class Avg: {sub.classAvg}%
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full ${
                                                            sub.avg >= 85 ? 'bg-emerald-500' : sub.avg >= 65 ? 'bg-[#42A5F5]' : sub.avg >= 40 ? 'bg-amber-500' : 'bg-rose-500'
                                                        }`}
                                                        style={{ width: `${Math.min(100, sub.avg)}%` }}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Detailed Exam Cards */}
                                <div className="space-y-4">
                                    {performance.recentExams.map((exam, idx) => (
                                        <div key={idx} className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                                            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800">
                                                <div>
                                                    <h4 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">
                                                        {exam.examTitle}
                                                    </h4>
                                                    <p className="text-xs font-bold text-slate-400 mt-0.5">
                                                        Published: {exam.date} • Marks: {exam.totalObtained} / {exam.totalMax}
                                                    </p>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2.5">
                                                    {exam.rank && (
                                                        <div className="px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200/70 dark:border-amber-500/25 text-amber-600 text-xs font-black flex items-center gap-1.5">
                                                            <Trophy size={14} /> Rank #{exam.rank} / {exam.totalStudents}
                                                        </div>
                                                    )}
                                                    <div className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-black">
                                                        Class Avg: {exam.classAverage}%
                                                    </div>
                                                    <div className="px-4 py-2 rounded-xl bg-[#42A5F5] text-white text-sm font-black">
                                                        {exam.studentPercentage}%
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                {exam.subjects.map((sub, sIdx) => {
                                                    const isAbs = sub.status === 'Absent';
                                                    const subPct = sub.maxMarks > 0 ? (sub.marksObtained / sub.maxMarks) * 100 : 0;
                                                    return (
                                                        <div
                                                            key={sIdx}
                                                            className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3"
                                                        >
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-black uppercase text-slate-700 dark:text-slate-200 truncate">
                                                                    {sub.subjectName}
                                                                </p>
                                                                {sub.classAvgPct !== null && (
                                                                    <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                                                                        Class Avg: {sub.classAvgPct}%
                                                                    </p>
                                                                )}
                                                            </div>
                                                            {isAbs ? (
                                                                <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-500 text-[10px] font-black uppercase flex items-center gap-1">
                                                                    <XCircle size={12} /> Absent
                                                                </span>
                                                            ) : (
                                                                <div className="flex items-center gap-2 shrink-0">
                                                                    <span className="text-sm font-black text-slate-800 dark:text-white">
                                                                        {sub.marksObtained}
                                                                        <span className="text-xs font-bold text-slate-400">/{sub.maxMarks}</span>
                                                                    </span>
                                                                    <span className={`w-2.5 h-2.5 rounded-full ${
                                                                        subPct >= 80 ? 'bg-emerald-500' : subPct >= 40 ? 'bg-amber-500' : 'bg-rose-500'
                                                                    }`} />
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        ) : (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-12 border border-slate-200/80 dark:border-slate-800 text-center">
                                <BookOpen size={42} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                                <h3 className="text-base font-black text-slate-700 dark:text-slate-200 uppercase">
                                    No Published Exam Records
                                </h3>
                                <p className="text-xs font-bold text-slate-400 mt-1">
                                    Exam benchmarks and class ranks will appear once results are published for Session {selectedSession}.
                                </p>
                            </div>
                        )}
                    </motion.div>
                )}

                {/* ==================== TAB 4: COMPLETE STUDENT PROFILE ==================== */}
                {activeTab === 'profile' && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                                <Shield size={18} className="text-[#42A5F5]" /> Complete Identity &amp; Contact Record
                            </h3>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {[
                                { icon: Shield, label: 'Class & Section', value: profile.grade },
                                { icon: Fingerprint, label: 'Roll Number', value: profile.enrollmentNo },
                                { icon: Target, label: 'Admission No', value: profile.admissionNo || 'N/A' },
                                { icon: User, label: "Father's Name", value: profile.fatherName || 'N/A' },
                                { icon: User, label: "Mother's Name", value: profile.motherName || 'N/A' },
                                { icon: Calendar, label: 'Date of Birth', value: formatDateShort(profile.dob) },
                                { icon: Phone, label: 'Parent Mobile', value: profile.phone || 'N/A' },
                                { icon: Fingerprint, label: 'Portal Login ID', value: profile.email || 'N/A', lowercase: true },
                                { icon: Mail, label: 'Registered Gmail (OTP)', value: profile.registeredEmail || 'Not Linked Yet', lowercase: true },
                                { icon: Bus, label: 'Transport Route', value: profile.transportRoute?.routeName ? `${profile.transportRoute.routeName}${profile.transportStop?.stopName ? ` (${profile.transportStop.stopName})` : ''}` : 'Not Availed' }
                            ].map((item, i) => {
                                const Icon = item.icon;
                                return (
                                    <div key={i} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-center gap-3.5">
                                        <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] shrink-0">
                                            <Icon size={17} />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{item.label}</p>
                                            <p className={`text-sm font-black text-slate-800 dark:text-white truncate mt-0.5 ${item.lowercase ? 'lowercase' : 'capitalize'}`}>
                                                {item.value}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex items-start gap-3.5">
                            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] shrink-0">
                                <MapPin size={17} />
                            </div>
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Permanent Address</p>
                                <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mt-0.5 capitalize">
                                    {fullAddress || 'Address not recorded'}
                                </p>
                            </div>
                        </div>
                    </motion.div>
                )}
            </div>
        </div>
    );
};

export default StudentDetail;