import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Users, GraduationCap, CheckCircle, AlertTriangle,
    Lock, Search, Sparkles, ArrowRight, RotateCcw, UserX,
    ChevronRight, ShieldCheck, Info
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import Loader from '../../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';

// Logical rank helper (supports Play / Nursery / LKG / UKG / Prep / 1..12 + sections)
const getGradeRank = (gradeString) => {
    if (!gradeString) return -999;
    const str = String(gradeString).toUpperCase().trim();
    if (str.includes('PLAY') || str.includes('PRE-NUR')) return -4;
    if (str.includes('NUR')) return -3;
    if (str.includes('LKG') || str.includes('KG1') || str.includes('KG-1')) return -2;
    if (str.includes('UKG') || str.includes('KG2') || str.includes('KG-2')) return -1;
    if (str.includes('PREP')) return 0;
    const match = str.match(/\d+/);
    if (match) return parseInt(match[0], 10);
    return 999;
};

// Pick smartest default target class (e.g. "9 A" -> "10 A" if available, else first class of next rank)
const getDefaultTargetClass = (currentGrade, higherClasses) => {
    if (!higherClasses || higherClasses.length === 0) return '';
    const minHigherRank = Math.min(...higherClasses.map(getGradeRank));
    const immediateNextClasses = higherClasses.filter(g => getGradeRank(g) === minHigherRank);

    // Match section letter if present (e.g. "9 A" -> "A")
    const sectionMatch = String(currentGrade).trim().match(/[A-Za-z]$/);
    if (sectionMatch) {
        const sec = sectionMatch[0].toUpperCase();
        const sameSection = immediateNextClasses.find(g => String(g).trim().toUpperCase().endsWith(sec));
        if (sameSection) return sameSection;
    }
    return immediateNextClasses[0] || higherClasses[0];
};

const getNextSessionLabel = (sessionStr) => {
    if (!sessionStr || !sessionStr.includes('-')) return 'Next Session';
    const [s, e] = sessionStr.split('-').map(n => parseInt(n, 10));
    if (isNaN(s) || isNaN(e)) return 'Next Session';
    return `${s + 1}-${e + 1}`;
};

const SessionPromotion = () => {
    const navigate = useNavigate();

    // Core Data
    const [allGrades, setAllGrades] = useState([]);
    const [gradeCounts, setGradeCounts] = useState({});
    const [upgradedClasses, setUpgradedClasses] = useState([]);
    const [activeSession, setActiveSession] = useState('2026-2027');

    const [selectedGrade, setSelectedGrade] = useState('');
    const [students, setStudents] = useState([]);
    const [studentData, setStudentData] = useState({}); // { [studentId]: { action, targetClass } }
    const [searchQuery, setSearchQuery] = useState('');
    const [classDuesMap, setClassDuesMap] = useState({});
    const [classTotalPending, setClassTotalPending] = useState(0);

    const [configLoading, setConfigLoading] = useState(true);
    const [studentsLoading, setStudentsLoading] = useState(false);
    const [actionLoading, setActionLoading] = useState(false);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: 'success' });

    // Custom Confirmation Modal
    const [confirmModal, setConfirmModal] = useState({
        show: false,
        title: '',
        subtitle: '',
        highlights: [],
        confirmLabel: 'Confirm',
        confirmColor: 'blue',
        onConfirm: null
    });

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: 'success' }), 3400);
    };

    // Sort all grades DESCENDING (12 -> 11 -> ... -> 1 -> UKG -> LKG -> Nursery)
    const sortedGradesDesc = useMemo(() => {
        return [...allGrades].sort((a, b) => {
            const diff = getGradeRank(b) - getGradeRank(a);
            return diff !== 0 ? diff : a.localeCompare(b);
        });
    }, [allGrades]);

    const pendingGrades = useMemo(
        () => sortedGradesDesc.filter(g => !upgradedClasses.includes(g)),
        [sortedGradesDesc, upgradedClasses]
    );

    const highestPendingRank = useMemo(() => {
        if (pendingGrades.length === 0) return null;
        return Math.max(...pendingGrades.map(getGradeRank));
    }, [pendingGrades]);

    const unlockedGrades = useMemo(() => {
        if (highestPendingRank === null) return [];
        return pendingGrades.filter(g => getGradeRank(g) === highestPendingRank);
    }, [pendingGrades, highestPendingRank]);

    const isEverythingCompleted = allGrades.length > 0 && pendingGrades.length === 0;
    const completedPercent = allGrades.length > 0
        ? Math.round((upgradedClasses.length / allGrades.length) * 100)
        : 0;

    // Higher classes available as promotion target for the currently selected grade
    const targetClassOptions = useMemo(() => {
        if (!selectedGrade) return [];
        const currentRank = getGradeRank(selectedGrade);
        return [...allGrades]
            .filter(g => getGradeRank(g) > currentRank)
            .sort((a, b) => getGradeRank(a) - getGradeRank(b) || a.localeCompare(b));
    }, [allGrades, selectedGrade]);

    const defaultNextClass = useMemo(
        () => getDefaultTargetClass(selectedGrade, targetClassOptions),
        [selectedGrade, targetClassOptions]
    );

    const hasNextClass = targetClassOptions.length > 0;

    const loadStudentsForClass = async (grade, gradesListSnapshot = allGrades) => {
        if (!grade) {
            setStudents([]);
            setStudentData({});
            return;
        }
        setStudentsLoading(true);
        setSearchQuery('');
        try {
            const [stuRes, duesRes] = await Promise.all([
                API.get(`/users/students/${encodeURIComponent(grade)}`),
                API.get(`/fees/admin/class-dues-summary/${encodeURIComponent(grade)}`).catch(() => ({ data: { duesMap: {}, totalClassPending: 0 } }))
            ]);
            const list = Array.isArray(stuRes.data) ? stuRes.data : [];
            setStudents(list);
            setClassDuesMap(duesRes.data?.duesMap || {});
            setClassTotalPending(Number(duesRes.data?.totalClassPending) || 0);

            // Smart auto-fill: Promote to immediate next class, OR Alumni if highest class in school!
            const currentRank = getGradeRank(grade);
            const higher = [...gradesListSnapshot]
                .filter(g => getGradeRank(g) > currentRank)
                .sort((a, b) => getGradeRank(a) - getGradeRank(b) || a.localeCompare(b));
            const autoTarget = getDefaultTargetClass(grade, higher);

            const initialMap = {};
            list.forEach(s => {
                initialMap[s._id] = autoTarget
                    ? { action: 'PROMOTE', targetClass: autoTarget }
                    : { action: 'ALUMNI', targetClass: '' };
            });
            setStudentData(initialMap);
        } catch (err) {
            triggerToast('Failed to load students for this class ❌', 'error');
            setStudents([]);
        } finally {
            setStudentsLoading(false);
        }
    };

    const fetchSessionConfig = async (autoSelectFirst = true) => {
        try {
            setConfigLoading(true);
            const { data } = await API.get('/users/admin/session-config');
            const gradesArr = data.grades || [];
            const lockedArr = data.upgradedClasses || [];

            setAllGrades(gradesArr);
            setGradeCounts(data.gradeCounts || {});
            setActiveSession(data.activeSession || '2026-2027');
            setUpgradedClasses(lockedArr);

            if (autoSelectFirst) {
                const pending = gradesArr.filter(g => !lockedArr.includes(g));
                if (pending.length > 0) {
                    const topRank = Math.max(...pending.map(getGradeRank));
                    const nextReady = pending
                        .filter(g => getGradeRank(g) === topRank)
                        .sort((a, b) => a.localeCompare(b))[0];
                    setSelectedGrade(nextReady);
                    await loadStudentsForClass(nextReady, gradesArr);
                } else {
                    setSelectedGrade('');
                    setStudents([]);
                }
            }
        } catch (err) {
            triggerToast('Failed to load session configuration ❌', 'error');
        } finally {
            setConfigLoading(false);
        }
    };

    useEffect(() => {
        fetchSessionConfig(true);
    }, []);

    // Student-level 1-tap action update
    const setStudentAction = (studentId, action, targetClass = '') => {
        setStudentData(prev => ({
            ...prev,
            [studentId]: {
                action,
                targetClass: action === 'PROMOTE'
                    ? (targetClass || prev[studentId]?.targetClass || defaultNextClass)
                    : ''
            }
        }));
    };

    // Quick 1-click presets for ALL students in this class (still editable individually after!)
    const applyPresetToAll = (action, targetClass = '') => {
        const updated = {};
        students.forEach(s => {
            updated[s._id] = {
                action,
                targetClass: action === 'PROMOTE' ? (targetClass || defaultNextClass) : ''
            };
        });
        setStudentData(updated);
        const label = action === 'PROMOTE'
            ? `All set to Promote → Class ${targetClass || defaultNextClass}`
            : action === 'REPEAT'
                ? 'All set to Repeat Same Class'
                : 'All marked as Alumni / Graduated';
        triggerToast(label, 'success');
    };

    // Live Summary Counts
    const liveCounts = useMemo(() => {
        let promote = 0, repeat = 0, alumni = 0, unresolved = 0;
        students.forEach(s => {
            const st = studentData[s._id];
            if (!st || !st.action || (st.action === 'PROMOTE' && !st.targetClass)) {
                unresolved++;
            } else if (st.action === 'PROMOTE') promote++;
            else if (st.action === 'REPEAT') repeat++;
            else if (st.action === 'ALUMNI') alumni++;
        });
        return { promote, repeat, alumni, unresolved };
    }, [students, studentData]);

    const filteredStudents = useMemo(() => {
        const q = searchQuery.toLowerCase().trim();
        if (!q) return students;
        return students.filter(s =>
            s.name?.toLowerCase().includes(q) ||
            s.enrollmentNo?.toLowerCase().includes(q)
        );
    }, [students, searchQuery]);

    // Step 1: Open Clean Confirmation Modal for Locking Class
    const handleLockClassClick = () => {
        if (!selectedGrade || liveCounts.unresolved > 0) return;

        const highlights = students.length === 0
            ? [{ label: 'Empty Class', value: '0 Active Students', color: 'text-slate-500' }]
            : [
                ...(liveCounts.promote > 0 ? [{ label: 'Promoting Up', value: `${liveCounts.promote} Student(s)`, color: 'text-emerald-600' }] : []),
                ...(liveCounts.repeat > 0 ? [{ label: 'Repeating Same Class', value: `${liveCounts.repeat} Student(s)`, color: 'text-amber-600' }] : []),
                ...(liveCounts.alumni > 0 ? [{ label: 'Graduating / Alumni', value: `${liveCounts.alumni} Student(s)`, color: 'text-rose-600' }] : [])
            ];

            // 🔥 CALCULATE UNPAID DUES FOR GRADUATING / PROMOTING STUDENTS 🔥
        let alumniUnpaidCount = 0;
        let alumniUnpaidTotal = 0;
        let otherUnpaidCount = 0;
        let otherUnpaidTotal = 0;

        students.forEach(s => {
            const due = classDuesMap[s._id]?.totalPending || 0;
            if (due > 0) {
                const act = studentData[s._id]?.action;
                if (act === 'ALUMNI') {
                    alumniUnpaidCount++;
                    alumniUnpaidTotal += due;
                } else {
                    otherUnpaidCount++;
                    otherUnpaidTotal += due;
                }
            }
        });

        if (alumniUnpaidCount > 0) {
            highlights.push({
                label: `⚠ Unpaid Alumni Dues (${alumniUnpaidCount})`,
                value: `₹${alumniUnpaidTotal.toLocaleString('en-IN')} → Moves to Alumni Hub`,
                color: 'text-rose-600'
            });
        }
        if (otherUnpaidCount > 0) {
            highlights.push({
                label: `Pending Carry-Forward (${otherUnpaidCount})`,
                value: `₹${otherUnpaidTotal.toLocaleString('en-IN')} → Carries to Next Session`,
                color: 'text-amber-600'
            });
        }

        setConfirmModal({
            show: true,
            title: `Finalize & Lock Class ${selectedGrade}?`,
            subtitle: `Once confirmed, Class ${selectedGrade} will be permanently locked for session ${activeSession} and the next lower class will unlock automatically.`,
            highlights,
            confirmLabel: `Yes, Lock Class ${selectedGrade}`,
            confirmColor: 'blue',
            onConfirm: executeClassPromotion
        });
    };

    // Step 2: Execute Class Promotion API
    const executeClassPromotion = async () => {
        setConfirmModal(prev => ({ ...prev, show: false }));
        setActionLoading(true);
        try {
            const studentUpdates = students.map(s => ({
                studentId: s._id,
                action: studentData[s._id].action,
                newGrade: studentData[s._id].targetClass || ''
            }));

            const { data } = await API.post('/users/admin/promote-students', {
                currentSession: activeSession,
                currentGrade: selectedGrade,
                studentUpdates
            });

            triggerToast(data.message || `Class ${selectedGrade} locked! 🔒`, 'success');
            await fetchSessionConfig(true);
        } catch (error) {
            triggerToast(error.response?.data?.message || 'Error processing promotion ❌', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    // Step 1: Confirm Entire Session Switch
    const handleSwitchSessionClick = () => {
        const nextSessionStr = getNextSessionLabel(activeSession);
        setConfirmModal({
            show: true,
            title: `Start New Session ${nextSessionStr}?`,
            subtitle: `This will archive ${activeSession} permanently and switch the entire school to ${nextSessionStr}.`,
            highlights: [
                { label: 'Preserved Forever', value: 'Fees Archive & Academic History', color: 'text-emerald-600' },
                { label: 'Fresh Slate Reset', value: 'Old Notices, Tasks, Syllabus & Timetables', color: 'text-amber-600' }
            ],
            confirmLabel: `Switch to ${nextSessionStr}`,
            confirmColor: 'emerald',
            onConfirm: () => executeSessionSwitch(nextSessionStr)
        });
    };

    // Step 2: Execute Finalize Session API
    const executeSessionSwitch = async (nextSessionStr) => {
        setConfirmModal(prev => ({ ...prev, show: false }));
        setActionLoading(true);
        try {
            const { data } = await API.post('/users/admin/finalize-session', { nextSession: nextSessionStr });
            triggerToast(data.message || `Switched to ${nextSessionStr}! ✅`, 'success');
            await fetchSessionConfig(true);
        } catch (error) {
            triggerToast(error.response?.data?.message || 'Failed to finalize session ❌', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    const nextSessionPreview = getNextSessionLabel(activeSession);

    if (configLoading) return <Loader />;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-28 font-sans text-slate-800 dark:text-slate-100 overflow-x-hidden">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: 'success' })}
                />
            )}

            {/* ==================== CENTERED BLURRED CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {confirmModal.show && (
                    <div className="fixed inset-0 z-[240] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setConfirmModal(prev => ({ ...prev, show: false }))}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 18, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 18, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] w-full max-w-md rounded-[2.5rem] p-7 shadow-2xl relative z-10 border border-slate-200 dark:border-slate-700"
                        >
                            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5 ${
                                confirmModal.confirmColor === 'emerald'
                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                    : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                            }`}>
                                {confirmModal.confirmColor === 'emerald' ? <Sparkles size={30} /> : <ShieldCheck size={30} />}
                            </div>

                            <h2 className="text-xl font-black text-center text-slate-800 dark:text-white">
                                {confirmModal.title}
                            </h2>
                            <p className="text-xs font-semibold text-center text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                                {confirmModal.subtitle}
                            </p>

                            {confirmModal.highlights.length > 0 && (
                                <div className="mt-5 p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-2.5">
                                    {confirmModal.highlights.map((h, i) => (
                                        <div key={i} className="flex items-center justify-between text-xs">
                                            <span className="font-bold text-slate-500 dark:text-slate-400">{h.label}</span>
                                            <span className={`font-black ${h.color}`}>{h.value}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="flex gap-3 mt-7">
                                <button
                                    type="button"
                                    onClick={() => setConfirmModal(prev => ({ ...prev, show: false }))}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs tracking-wider hover:bg-slate-200 transition-all active:scale-95"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={confirmModal.onConfirm}
                                    className={`flex-[1.5] py-3.5 rounded-2xl text-white font-black uppercase text-xs tracking-wider shadow-lg transition-all active:scale-95 ${
                                        confirmModal.confirmColor === 'emerald'
                                            ? 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/25'
                                            : 'bg-[#42A5F5] hover:bg-blue-600 shadow-blue-500/25'
                                    }`}
                                >
                                    {confirmModal.confirmLabel}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== CURVED BLUE HEADER ==================== */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[3.5rem] shadow-lg relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-500/40 to-transparent pointer-events-none" />
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 relative z-10">
                    <div className="flex items-center gap-4 w-full sm:w-auto">
                        <button
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/30 text-white active:scale-90 transition-all shrink-0"
                        >
                            <ArrowLeft size={22} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-4xl font-black italic tracking-tight">
                                Session Upgrade
                            </h1>
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-blue-100 mt-0.5 flex items-center gap-1.5">
                                <span>{activeSession}</span>
                                <ArrowRight size={12} />
                                <span>{nextSessionPreview}</span>
                            </p>
                        </div>
                    </div>

                    <div className="px-4 py-2.5 rounded-2xl bg-white/15 border border-white/25 backdrop-blur-md flex items-center gap-2.5 self-start sm:self-center">
                        <GraduationCap size={18} />
                        <span className="text-xs font-black uppercase tracking-wider">
                            {upgradedClasses.length} / {allGrades.length} Classes Done
                        </span>
                    </div>
                </div>
            </div>

            {/* ==================== MAIN WORKSPACE ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-6">

                {/* 1. VISUAL STEP-BY-STEP CLASS PROGRESS STEPPER */}
                <div className="bg-white dark:bg-[#131C31] rounded-[2.25rem] p-6 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <h2 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                Step 1: Process Classes Top-to-Bottom
                            </h2>
                            <p className="text-xs font-semibold text-slate-400 flex items-center gap-1.5 mt-0.5">
                                <Info size={13} className="text-[#42A5F5] shrink-0" />
                                Senior classes unlock first so batches never mix when juniors move up.
                            </p>
                        </div>
                        <span className="text-sm font-black text-[#42A5F5]">{completedPercent}% Complete</span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${completedPercent}%` }}
                            transition={{ duration: 0.5 }}
                            className="h-full bg-gradient-to-r from-[#42A5F5] to-emerald-500 rounded-full"
                        />
                    </div>

                    {/* Descending Class Pills */}
                    {sortedGradesDesc.length === 0 ? (
                        <p className="text-xs font-bold text-slate-400 py-3">No classes found in school yet.</p>
                    ) : (
                        <div className="flex flex-wrap gap-2 pt-1">
                            {sortedGradesDesc.map((cls) => {
                                const isLocked = upgradedClasses.includes(cls);
                                const isUnlocked = unlockedGrades.includes(cls);
                                const isSelected = selectedGrade === cls;
                                const stuCount = gradeCounts[cls] ?? 0;

                                return (
                                    <button
                                        key={cls}
                                        type="button"
                                        disabled={!isUnlocked}
                                        onClick={() => {
                                            setSelectedGrade(cls);
                                            loadStudentsForClass(cls);
                                        }}
                                        className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider border-2 flex items-center gap-2 transition-all ${
                                            isLocked
                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 cursor-default'
                                                : isSelected
                                                    ? 'bg-[#42A5F5] border-[#42A5F5] text-white shadow-md shadow-blue-500/25 scale-[1.02]'
                                                    : isUnlocked
                                                        ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30 text-[#42A5F5] hover:border-[#42A5F5] cursor-pointer active:scale-95'
                                                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700 text-slate-400 cursor-not-allowed opacity-65'
                                        }`}
                                    >
                                        {isLocked ? (
                                            <CheckCircle size={14} />
                                        ) : isUnlocked ? (
                                            <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-white' : 'bg-[#42A5F5] animate-pulse'}`} />
                                        ) : (
                                            <Lock size={12} />
                                        )}
                                        <span>Class {cls}</span>
                                        {!isLocked && (
                                            <span className={`px-1.5 py-0.5 rounded-md text-[10px] ${
                                                isSelected ? 'bg-white/20 text-white' : 'bg-black/5 dark:bg-white/10'
                                            }`}>
                                                {stuCount}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* 2. ALL CLASSES DONE -> FINAL SESSION SWITCH BANNER */}
                <AnimatePresence>
                    {isEverythingCompleted && (
                        <motion.div
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-600 rounded-[2.5rem] p-8 md:p-10 text-white shadow-2xl shadow-emerald-500/25 relative overflow-hidden"
                        >
                            <div className="absolute -right-8 -top-8 opacity-15 pointer-events-none">
                                <GraduationCap size={180} />
                            </div>
                            <div className="relative z-10 max-w-2xl space-y-4">
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/20 text-[10px] font-black uppercase tracking-widest">
                                    <CheckCircle size={13} /> All {allGrades.length} Classes Processed
                                </span>
                                <h2 className="text-3xl md:text-4xl font-black italic">
                                    Ready to Launch {nextSessionPreview}!
                                </h2>
                                <p className="text-sm font-semibold text-emerald-50 leading-relaxed">
                                    Every class for <strong>{activeSession}</strong> is finalized. Switching to <strong>{nextSessionPreview}</strong> will freeze all fee archives permanently and give teachers a clean slate for notices, assignments, syllabus, and timetables.
                                </p>

                                <button
                                    type="button"
                                    onClick={handleSwitchSessionClick}
                                    disabled={actionLoading}
                                    className="mt-2 inline-flex items-center gap-2.5 bg-white text-emerald-700 hover:bg-emerald-50 px-8 py-4 rounded-2xl font-black uppercase text-xs tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-60"
                                >
                                    {actionLoading ? 'Switching Session...' : (
                                        <>
                                            <span>Finalize & Start {nextSessionPreview}</span>
                                            <ArrowRight size={16} />
                                        </>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* 3. ACTIVE CLASS STUDENT PROMOTION WORKSPACE */}
                {selectedGrade && !isEverythingCompleted && (
                    <motion.div
                        key={selectedGrade}
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-white dark:bg-[#131C31] rounded-[2.25rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden"
                    >
                        {/* Workspace Top Bar */}
                        <div className="p-6 border-b border-slate-100 dark:border-slate-800 space-y-5">
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                <div>
                                    <div className="flex items-center gap-2.5 flex-wrap">
                                        <h2 className="text-xl md:text-2xl font-black text-slate-800 dark:text-white italic">
                                            Class {selectedGrade} Roster
                                        </h2>
                                        <span className="px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black">
                                            {students.length} Student{students.length === 1 ? '' : 's'}
                                        </span>
                                    </div>
                                    <p className="text-xs font-semibold text-slate-400 mt-1">
                                        {hasNextClass
                                            ? `Auto-filled to Promote → Class ${defaultNextClass}. Only tap students who are Repeating or Leaving.`
                                            : `Highest class in school — auto-filled to Graduate (Alumni). Only tap students who are Repeating.`}
                                    </p>
                                </div>

                                {/* Primary Action Button */}
                                <button
                                    type="button"
                                    onClick={handleLockClassClick}
                                    disabled={actionLoading || studentsLoading || liveCounts.unresolved > 0}
                                    className="px-6 py-4 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-45 text-white font-black uppercase text-xs tracking-widest shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all shrink-0"
                                >
                                    {actionLoading ? (
                                        <span>Processing...</span>
                                    ) : (
                                        <>
                                            <Lock size={15} />
                                            <span>Finalize & Lock Class {selectedGrade}</span>
                                            <ChevronRight size={15} />
                                        </>
                                    )}
                                </button>
                            </div>

                            {/* 🔥 LIVE CLASS PENDING DUES ALERT STRIP 🔥 */}
                            {classTotalPending > 0 && (
                                <div className="p-3.5 px-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                                        <AlertTriangle size={16} className="text-rose-500 shrink-0" />
                                        <span>
                                            <strong>₹{classTotalPending.toLocaleString('en-IN')}</strong> pending fees in Class {selectedGrade}. Graduating students' unpaid dues will automatically transfer to <strong>Alumni Dues & TC Hub</strong>.
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => navigate('/admin/alumni-dues')}
                                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#131C31] border border-rose-200 dark:border-rose-500/30 text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400 shrink-0 hover:bg-rose-500 hover:text-white transition-all"
                                    >
                                        Alumni Dues Hub →
                                    </button>
                                </div>
                            )}

                            {/* Live Summary Chips + Quick Set All + Search */}
                            {students.length > 0 && (
                                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-1">
                                    {/* Live Counts & Quick 1-Click Presets */}
                                    <div className="flex flex-wrap items-center gap-2">
                                        {hasNextClass && (
                                            <button
                                                type="button"
                                                onClick={() => applyPresetToAll('PROMOTE', defaultNextClass)}
                                                className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-white border border-emerald-200/70 dark:border-emerald-500/30 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                            >
                                                <CheckCircle size={13} />
                                                <span>Promote All ({liveCounts.promote})</span>
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => applyPresetToAll('REPEAT')}
                                            className="px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-500 text-amber-600 dark:text-amber-400 hover:text-white border border-amber-200/70 dark:border-amber-500/30 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                        >
                                            <RotateCcw size={13} />
                                            <span>Repeat ({liveCounts.repeat})</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => applyPresetToAll('ALUMNI')}
                                            className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-200/70 dark:border-rose-500/30 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                        >
                                            <UserX size={13} />
                                            <span>Alumni / Left ({liveCounts.alumni})</span>
                                        </button>
                                    </div>

                                    {/* Quick Student Search */}
                                    <div className="relative lg:w-72">
                                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            placeholder="Find student to change status..."
                                            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5]"
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Student List Body */}
                        <div className="p-4 md:p-6">
                            {studentsLoading ? (
                                <div className="py-16 flex flex-col items-center gap-3">
                                    <div className="w-9 h-9 border-4 border-slate-200 dark:border-slate-700 border-t-[#42A5F5] rounded-full animate-spin" />
                                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                                        Loading Class {selectedGrade} Students...
                                    </p>
                                </div>
                            ) : students.length === 0 ? (
                                <div className="py-14 text-center space-y-3">
                                    <div className="w-16 h-16 rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] flex items-center justify-center mx-auto">
                                        <Users size={28} />
                                    </div>
                                    <h3 className="text-lg font-black text-slate-700 dark:text-slate-200">
                                        No Active Students in Class {selectedGrade}
                                    </h3>
                                    <p className="text-xs font-semibold text-slate-400 max-w-md mx-auto">
                                        You can safely click "Finalize & Lock Class {selectedGrade}" above to unlock the next class.
                                    </p>
                                </div>
                            ) : filteredStudents.length === 0 ? (
                                <p className="text-center py-12 text-xs font-bold uppercase tracking-widest text-slate-400">
                                    No student matched "{searchQuery}"
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {filteredStudents.map((stu) => {
                                        const st = studentData[stu._id] || { action: '', targetClass: '' };
                                        const rowAccent =
                                            st.action === 'PROMOTE'
                                                ? 'border-l-emerald-500 bg-slate-50/50 dark:bg-[#0B1120]/60'
                                                : st.action === 'REPEAT'
                                                    ? 'border-l-amber-500 bg-amber-50/40 dark:bg-amber-500/10'
                                                    : 'border-l-rose-500 bg-rose-50/40 dark:bg-rose-500/10';

                                        return (
                                            <div
                                                key={stu._id}
                                                className={`p-3.5 md:p-4 rounded-2xl border border-slate-200/70 dark:border-slate-800 border-l-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-all ${rowAccent}`}
                                            >
                                                {/* Student Profile */}
                                                <div className="flex items-center gap-3.5 min-w-0">
                                                    <img
                                                        src={stu.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'}
                                                        alt={stu.name}
                                                        onError={(e) => { e.currentTarget.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png'; }}
                                                        className="w-11 h-11 rounded-full object-cover border-2 border-white dark:border-slate-700 shadow-sm shrink-0"
                                                    />
                                                    <div className="min-w-0">
                                                        <h4 className="text-sm font-black text-slate-800 dark:text-white capitalize truncate">
                                                            {stu.name}
                                                        </h4>
                                                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                                                            ID: {stu.enrollmentNo || 'N/A'}
                                                        </p>
                                                        {(() => {
                                                            const dueObj = classDuesMap[stu._id];
                                                            const dueAmt = dueObj?.totalPending || 0;
                                                            if (dueAmt > 0) {
                                                                return (
                                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                                        <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] font-black uppercase tracking-wider">
                                                                            ₹{dueAmt.toLocaleString('en-IN')} Pending
                                                                        </span>
                                                                        {dueObj.extraChargesPending > 0 && (
                                                                            <span className="text-[10px] font-bold text-indigo-500">
                                                                                (Incl. ₹{dueObj.extraChargesPending.toLocaleString('en-IN')} Fines)
                                                                            </span>
                                                                        )}
                                                                        {dueObj.transportPending > 0 && (
                                                                            <span className="text-[10px] font-bold text-emerald-600">
                                                                                (Incl. ₹{dueObj.transportPending.toLocaleString('en-IN')} Bus)
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                );
                                                            }
                                                            return (
                                                                <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                                                                    No Dues ✓
                                                                </span>
                                                            );
                                                        })()}
                                                    </div>
                                                </div>

                                                {/* 1-Tap Action Controls */}
                                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                    {hasNextClass && (
                                                        <div className="flex items-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => setStudentAction(stu._id, 'PROMOTE')}
                                                                className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                                                                    st.action === 'PROMOTE'
                                                                        ? 'bg-emerald-500 text-white shadow-sm'
                                                                        : 'bg-white dark:bg-[#131C31] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                                                                }`}
                                                            >
                                                                Promote
                                                            </button>

                                                            {/* Compact Target Class Picker (Only shown when Promote is active) */}
                                                            {st.action === 'PROMOTE' && (
                                                                <select
                                                                    value={st.targetClass}
                                                                    onChange={(e) => setStudentAction(stu._id, 'PROMOTE', e.target.value)}
                                                                    className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#131C31] border border-emerald-300 dark:border-emerald-500/40 text-[11px] font-black text-emerald-700 dark:text-emerald-300 outline-none cursor-pointer"
                                                                >
                                                                    {targetClassOptions.map(g => (
                                                                        <option key={g} value={g}>→ Class {g}</option>
                                                                    ))}
                                                                </select>
                                                            )}
                                                        </div>
                                                    )}

                                                    <button
                                                        type="button"
                                                        onClick={() => setStudentAction(stu._id, 'REPEAT')}
                                                        className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                                                            st.action === 'REPEAT'
                                                                ? 'bg-amber-500 text-white shadow-sm'
                                                                : 'bg-white dark:bg-[#131C31] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:border-amber-400'
                                                        }`}
                                                    >
                                                        Repeat
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => setStudentAction(stu._id, 'ALUMNI')}
                                                        className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                                                            st.action === 'ALUMNI'
                                                                ? 'bg-rose-500 text-white shadow-sm'
                                                                : 'bg-white dark:bg-[#131C31] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:border-rose-400'
                                                        }`}
                                                    >
                                                        {hasNextClass ? 'Left / Alumni' : 'Graduate'}
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}
            </div>
        </div>
    );
};

export default SessionPromotion;