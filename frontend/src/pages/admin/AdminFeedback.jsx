import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, MessageSquare, Plus, Trash2, Power, PowerOff,
    Sparkles, Layers, Star, ChevronDown, ChevronUp, BarChart3,
    ChevronRight, Printer, Search, Users, Award, AlertTriangle,
    TrendingUp, CheckCircle2, Calendar, Hash, ThumbsUp
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import { AnimatePresence, motion } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const QUICK_PRESETS = [
    'Mid-Term Faculty Evaluation',
    'Term 1 Teaching Feedback',
    'Annual Faculty Review',
    'Lab & Practical Assessment'
];

const StarRow = ({ rating = 0, size = 14 }) => {
    const num = Number(rating) || 0;
    return (
        <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((star) => (
                <Star
                    key={star}
                    size={size}
                    className={star <= Math.round(num) ? 'text-amber-400 fill-amber-400' : 'text-slate-200 dark:text-slate-700'}
                />
            ))}
        </div>
    );
};

const AdminFeedback = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [fetchingSessions, setFetchingSessions] = useState(true);
    const [sessions, setSessions] = useState([]);
    const [title, setTitle] = useState('');
    const [sessionFilter, setSessionFilter] = useState('all'); // 'all' | 'active' | 'closed'
    const [sessionSearch, setSessionSearch] = useState('');

    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [sessionToDelete, setSessionToDelete] = useState(null);

    // Results Analytics View States
    const [viewMode, setViewMode] = useState('list'); // 'list' | 'results'
    const [activeSession, setActiveSession] = useState(null);
    const [sessionResults, setSessionResults] = useState([]);
    const [expandedTeacher, setExpandedTeacher] = useState(null);
    const [resultSearch, setResultSearch] = useState('');
    const [resultTierFilter, setResultTierFilter] = useState('all'); // 'all' | 'top' | 'attention'
    const [resultSort, setResultSort] = useState('highest'); // 'highest' | 'lowest' | 'reviews'
    const [commentFilter, setCommentFilter] = useState('all'); // 'all' | 'positive' | 'critical'

    useEffect(() => {
        fetchSessions();
    }, []);

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    const fetchSessions = async () => {
        try {
            setFetchingSessions(true);
            const { data } = await API.get('/feedback/sessions');
            setSessions(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error(err);
        } finally {
            setFetchingSessions(false);
        }
    };

    const handleBroadcast = async (e) => {
        e.preventDefault();
        if (!title.trim()) return triggerToast('Please enter a feedback campaign title! ⚠️', 'error');

        setLoading(true);
        try {
            await API.post('/feedback/create-session', { title: title.trim() });
            triggerToast('Feedback Request Broadcasted to all Students! 📡', 'success');
            setTitle('');
            fetchSessions();
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to broadcast request.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleToggle = async (e, id) => {
        if (e) e.stopPropagation();
        try {
            const { data } = await API.put(`/feedback/toggle-session/${id}`);
            triggerToast(data?.message || 'Session status updated! ✅', 'success');
            setSessions((prev) =>
                prev.map((s) => (s._id === id ? { ...s, isActive: !s.isActive } : s))
            );
            if (activeSession && activeSession._id === id) {
                setActiveSession((prev) => (prev ? { ...prev, isActive: !prev.isActive } : prev));
            }
        } catch (err) {
            triggerToast('Failed to update status.', 'error');
        }
    };

    const handleDeleteClick = (e, id) => {
        e.stopPropagation();
        setSessionToDelete(id);
        setShowConfirmModal(true);
    };

    const confirmDelete = async () => {
        if (!sessionToDelete) return;
        try {
            await API.delete(`/feedback/session/${sessionToDelete}`);
            triggerToast('Session and associated ratings deleted 🗑️', 'success');
            fetchSessions();
        } catch (err) {
            triggerToast('Failed to delete session.', 'error');
        } finally {
            setShowConfirmModal(false);
            if (viewMode === 'results' && activeSession?._id === sessionToDelete) {
                setViewMode('list');
                setActiveSession(null);
            }
            setSessionToDelete(null);
        }
    };

    const handleViewResults = async (session) => {
        setActiveSession(session);
        setViewMode('results');
        setResultSearch('');
        setResultTierFilter('all');
        setResultSort('highest');
        setExpandedTeacher(null);
        setLoading(true);
        try {
            const { data } = await API.get(`/feedback/session-results/${session._id}`);
            setSessionResults(Array.isArray(data) ? data : []);
        } catch (error) {
            triggerToast('Failed to load session analytics.', 'error');
            setViewMode('list');
        } finally {
            setLoading(false);
        }
    };

    const handleBack = () => {
        if (viewMode === 'results') {
            setViewMode('list');
            setActiveSession(null);
        } else {
            navigate(-1);
        }
    };

    // ==================== SESSION LIST STATS & FILTERS ====================
    const campaignStats = useMemo(() => {
        const activeCount = sessions.filter((s) => s.isActive).length;
        const totalSubmissions = sessions.reduce((acc, s) => acc + (Number(s.submissionCount) || 0), 0);
        return {
            total: sessions.length,
            activeCount,
            closedCount: sessions.length - activeCount,
            totalSubmissions
        };
    }, [sessions]);

    const filteredSessions = useMemo(() => {
        const q = sessionSearch.trim().toLowerCase();
        return sessions.filter((s) => {
            if (sessionFilter === 'active' && !s.isActive) return false;
            if (sessionFilter === 'closed' && s.isActive) return false;
            if (q && !(s.title || '').toLowerCase().includes(q)) return false;
            return true;
        });
    }, [sessions, sessionFilter, sessionSearch]);

    // ==================== RESULTS ANALYTICS COMPUTATIONS ====================
    const analyticsSummary = useMemo(() => {
        if (sessionResults.length === 0) {
            return { campusAvg: '0.0', totalReviews: 0, topTeacher: null, attentionCount: 0 };
        }
        let weightedSum = 0;
        let totalReviews = 0;
        let attentionCount = 0;

        sessionResults.forEach((t) => {
            const avg = Number(t.averageRating) || 0;
            const rev = Number(t.totalReviews) || 0;
            weightedSum += avg * rev;
            totalReviews += rev;
            if (avg < 3.5) attentionCount++;
        });

        const sorted = [...sessionResults].sort((a, b) => Number(b.averageRating) - Number(a.averageRating));
        const campusAvg = totalReviews > 0 ? (weightedSum / totalReviews).toFixed(2) : '0.0';

        return {
            campusAvg,
            totalReviews,
            topTeacher: sorted[0] || null,
            attentionCount
        };
    }, [sessionResults]);

    const filteredResults = useMemo(() => {
        const q = resultSearch.trim().toLowerCase();
        return sessionResults
            .filter((t) => {
                const avg = Number(t.averageRating) || 0;
                if (resultTierFilter === 'top' && avg < 4.0) return false;
                if (resultTierFilter === 'attention' && avg >= 3.5) return false;
                if (!q) return true;
                return (
                    (t.teacherName || '').toLowerCase().includes(q) ||
                    (t.teacherEmpId || '').toLowerCase().includes(q)
                );
            })
            .sort((a, b) => {
                if (resultSort === 'lowest') return Number(a.averageRating) - Number(b.averageRating);
                if (resultSort === 'reviews') return (b.totalReviews || 0) - (a.totalReviews || 0);
                return Number(b.averageRating) - Number(a.averageRating) || (b.totalReviews || 0) - (a.totalReviews || 0);
            });
    }, [sessionResults, resultSearch, resultTierFilter, resultSort]);

    // ==================== EXPORT OFFICIAL EVALUATION PDF ====================
    const handleExportResultsPDF = () => {
        if (!activeSession || sessionResults.length === 0) {
            return triggerToast('No evaluation results available to export! ⚠️', 'error');
        }

        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
        const schoolTitle = currentUser?.schoolData?.schoolName || 'EduFlowAI Campus Portal';

        // Branded Header
        doc.setFillColor(30, 111, 217);
        doc.rect(0, 0, pageW, 27, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text(schoolTitle.toUpperCase(), 14, 11);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.text(`Faculty Feedback Analytics  •  ${activeSession.title}`, 14, 18.5);
        doc.setFontSize(8.5);
        doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, pageW - 14, 18.5, { align: 'right' });

        // KPI Summary Strip
        autoTable(doc, {
            startY: 33,
            theme: 'grid',
            margin: { left: 14, right: 14 },
            styles: { fontSize: 9, cellPadding: 3, halign: 'center', textColor: [30, 41, 59] },
            headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: 'bold' },
            head: [['Campus Average', 'Faculty Evaluated', 'Total Ratings', 'Needs Attention (<3.5)']],
            body: [[
                `${analyticsSummary.campusAvg} / 5.0`,
                String(sessionResults.length),
                String(analyticsSummary.totalReviews),
                String(analyticsSummary.attentionCount)
            ]]
        });

        // Faculty Ratings Matrix
        autoTable(doc, {
            startY: doc.lastAutoTable.finalY + 8,
            theme: 'striped',
            margin: { left: 14, right: 14, bottom: 18 },
            headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
            styles: { fontSize: 8.5, cellPadding: 3, valign: 'middle' },
            columnStyles: {
                0: { halign: 'center', cellWidth: 12, fontStyle: 'bold' },
                1: { fontStyle: 'bold' },
                2: { halign: 'center', cellWidth: 24 },
                3: { halign: 'center', cellWidth: 22, fontStyle: 'bold' },
                4: { halign: 'center', cellWidth: 22 },
                5: { halign: 'center', cellWidth: 22 }
            },
            head: [['Rank', 'Faculty Name', 'EMP ID', 'Avg Score', 'Reviews', 'Positive %']],
            body: sessionResults.map((t, idx) => [
                `#${idx + 1}`,
                t.teacherName,
                t.teacherEmpId,
                `${t.averageRating} / 5`,
                String(t.totalReviews),
                t.positivePct !== undefined ? `${t.positivePct}%` : '—'
            ]),
            didParseCell: (data) => {
                if (data.section === 'body' && data.column.index === 3) {
                    const score = parseFloat(data.cell.raw);
                    if (score >= 4.0) data.cell.styles.textColor = [5, 150, 105];
                    else if (score < 3.5) data.cell.styles.textColor = [225, 29, 72];
                    else data.cell.styles.textColor = [217, 119, 6];
                }
            },
            didDrawPage: (hookData) => {
                doc.setFontSize(8);
                doc.setTextColor(148, 163, 184);
                doc.text(`Confidential — Admin Only • Page ${hookData.pageNumber}`, 14, pageH - 7);
                doc.text('Principal Signature: ______________________', pageW - 72, pageH - 7);
            }
        });

        const safeTitle = (activeSession.title || 'Feedback').replace(/[^a-z0-9]/gi, '_');
        doc.save(`Feedback_Report_${safeTitle}.pdf`);
        triggerToast('Faculty Evaluation PDF Downloaded! 🖨️', 'success');
    };

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* ==================== EXECUTIVE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <div className="max-w-6xl mx-auto relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={handleBack}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div className="min-w-0">
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                <Sparkles size={11} /> {viewMode === 'results' ? 'Faculty Performance Intelligence' : 'Student Feedback Hub'}
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight truncate">
                                {viewMode === 'results' ? activeSession?.title : 'Faculty Feedback Campaigns'}
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                {viewMode === 'results'
                                    ? 'Anonymous student ratings, star distribution & qualitative insights'
                                    : 'Broadcast evaluation forms to students and track anonymous ratings live'}
                            </p>
                        </div>
                    </div>

                    {/* Right Header Actions */}
                    {viewMode === 'results' && activeSession ? (
                        <div className="flex flex-wrap items-center gap-2.5">
                            <button
                                type="button"
                                onClick={(e) => handleToggle(e, activeSession._id)}
                                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider border flex items-center gap-1.5 transition-all ${
                                    activeSession.isActive
                                        ? 'bg-amber-400/20 border-amber-300/40 text-white hover:bg-amber-400/30'
                                        : 'bg-emerald-400/20 border-emerald-300/40 text-white hover:bg-emerald-400/30'
                                }`}
                            >
                                {activeSession.isActive ? <><PowerOff size={14} /> Close Form</> : <><Power size={14} /> Re-Open</>}
                            </button>
                            <button
                                type="button"
                                onClick={handleExportResultsPDF}
                                className="px-4 py-2.5 rounded-xl bg-white text-[#1E6FD9] hover:bg-blue-50 text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-1.5 active:scale-95 transition-all"
                            >
                                <Printer size={14} /> Export PDF
                            </button>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2.5 self-start md:self-auto">
                            <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl px-4 py-2 text-center min-w-[92px]">
                                <p className="text-[10px] font-black uppercase tracking-widest text-blue-100">Active</p>
                                <p className="text-xl font-black leading-tight">{campaignStats.activeCount}</p>
                            </div>
                            <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl px-4 py-2 text-center min-w-[105px]">
                                <p className="text-[10px] font-black uppercase tracking-widest text-blue-100">Responses</p>
                                <p className="text-xl font-black leading-tight">{campaignStats.totalSubmissions}</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* ==================== MAIN WORKSPACE ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">
                <AnimatePresence mode="wait">

                    {/* ==================== VIEW 1: CAMPAIGNS LIST & BROADCAST ==================== */}
                    {viewMode === 'list' && (
                        <motion.div
                            key="list"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-6"
                        >
                            {/* Broadcast New Request Card */}
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-6 md:p-7 shadow-lg border border-slate-200/80 dark:border-slate-800 space-y-4">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                            <MessageSquare size={18} />
                                        </div>
                                        <div>
                                            <h2 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white">
                                                Initiate New Evaluation Campaign
                                            </h2>
                                            <p className="text-[11px] font-semibold text-slate-400">
                                                Students instantly see active campaigns on their dashboard &amp; mobile app
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <form onSubmit={handleBroadcast} className="flex flex-col md:flex-row gap-3">
                                    <div className="flex-1 flex items-center bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 focus-within:border-[#42A5F5] focus-within:ring-4 focus-within:ring-blue-500/10 rounded-2xl px-4 py-3.5 gap-3 transition-all">
                                        <Layers size={18} className="text-[#42A5F5] shrink-0" />
                                        <input
                                            type="text"
                                            placeholder="e.g. Mid-Term Teacher Evaluation (2026-27)"
                                            className="bg-transparent w-full font-bold text-sm outline-none text-slate-800 dark:text-white placeholder-slate-400"
                                            value={title}
                                            onChange={(e) => setTitle(e.target.value)}
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={loading}
                                        className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-105 disabled:opacity-50 text-white font-black uppercase tracking-wider text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all shrink-0"
                                    >
                                        {loading ? (
                                            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        ) : (
                                            <>
                                                <Plus size={16} /> Broadcast Form
                                            </>
                                        )}
                                    </button>
                                </form>

                                {/* Quick Preset Chips */}
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Quick Presets:</span>
                                    {QUICK_PRESETS.map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setTitle(preset)}
                                            className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-600 dark:text-slate-300 hover:text-[#42A5F5] text-[11px] font-bold transition-all"
                                        >
                                            + {preset}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Filter & Search Bar */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="relative flex-1 max-w-md">
                                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search past or active campaigns..."
                                        value={sessionSearch}
                                        onChange={(e) => setSessionSearch(e.target.value)}
                                        className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-xs font-bold outline-none focus:border-[#42A5F5] shadow-sm"
                                    />
                                </div>

                                <div className="bg-white dark:bg-[#131C31] p-1 rounded-xl border border-slate-200 dark:border-slate-800 flex gap-1 self-start sm:self-auto">
                                    {[
                                        { id: 'all', label: `All (${campaignStats.total})` },
                                        { id: 'active', label: `Active (${campaignStats.activeCount})` },
                                        { id: 'closed', label: `Closed (${campaignStats.closedCount})` }
                                    ].map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setSessionFilter(tab.id)}
                                            className={`px-3.5 py-2 rounded-lg text-[11px] font-black uppercase transition-all ${
                                                sessionFilter === tab.id
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Sessions Grid */}
                            {fetchingSessions ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {[1, 2, 3, 4].map((n) => (
                                        <div key={n} className="h-44 rounded-3xl bg-white dark:bg-[#131C31] border border-slate-200/70 dark:border-slate-800 animate-pulse" />
                                    ))}
                                </div>
                            ) : filteredSessions.length === 0 ? (
                                <div className="bg-white dark:bg-[#131C31] p-14 rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                    <MessageSquare size={44} className="text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                                    <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                                        {sessions.length === 0 ? 'No feedback campaigns launched yet' : 'No matching campaigns found'}
                                    </p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {filteredSessions.map((session) => (
                                        <motion.div
                                            layout
                                            key={session._id}
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            onClick={() => handleViewResults(session)}
                                            className="bg-white dark:bg-[#131C31] p-6 rounded-3xl shadow-sm hover:shadow-xl border border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5] transition-all cursor-pointer group flex flex-col justify-between gap-4 relative overflow-hidden"
                                        >
                                            <div className={`absolute top-0 left-0 right-0 h-1 ${session.isActive ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`} />

                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className={`px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                                                        session.isActive
                                                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                                    }`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${session.isActive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                                                        {session.isActive ? 'Receiving Responses' : 'Closed'}
                                                    </span>

                                                    <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                                                        <Calendar size={12} />
                                                        {new Date(session.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                    </span>
                                                </div>

                                                <h3 className="text-lg font-black text-slate-800 dark:text-white group-hover:text-[#42A5F5] transition-colors leading-snug">
                                                    {session.title}
                                                </h3>

                                                <div className="flex items-center justify-between">
                                                    <span className="px-3 py-1 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-xs font-black flex items-center gap-1.5">
                                                        <Users size={13} /> {session.submissionCount ?? 0} Student Response(s)
                                                    </span>
                                                    <span className="text-xs font-black text-[#42A5F5] flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                                                        Open Analytics <ChevronRight size={14} />
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                                                <button
                                                    type="button"
                                                    onClick={(e) => handleToggle(e, session._id)}
                                                    className={`flex-1 py-2.5 rounded-xl font-black uppercase tracking-wider text-xs flex items-center justify-center gap-1.5 transition-all ${
                                                        session.isActive
                                                            ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/25'
                                                            : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                                                    }`}
                                                >
                                                    {session.isActive ? <><PowerOff size={13} /> Close Form</> : <><Power size={13} /> Re-Open</>}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={(e) => handleDeleteClick(e, session._id)}
                                                    className="px-4 py-2.5 bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white rounded-xl transition-all flex items-center justify-center"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </div>
                                        </motion.div>
                                    ))}
                                </div>
                            )}
                        </motion.div>
                    )}

                    {/* ==================== VIEW 2: SESSION RESULTS ANALYTICS ==================== */}
                    {viewMode === 'results' && (
                        <motion.div
                            key="results"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="space-y-6"
                        >
                            {/* 4 Executive KPI Cards */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Campus Avg</p>
                                        <p className="text-2xl font-black text-amber-500 mt-1 flex items-baseline gap-1">
                                            {analyticsSummary.campusAvg}
                                            <span className="text-xs font-bold text-slate-400">/ 5.0</span>
                                        </p>
                                    </div>
                                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-500">
                                        <Star size={20} className="fill-amber-400" />
                                    </div>
                                </div>

                                <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Faculty Rated</p>
                                        <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{sessionResults.length}</p>
                                    </div>
                                    <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]">
                                        <Users size={20} />
                                    </div>
                                </div>

                                <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Ratings</p>
                                        <p className="text-2xl font-black text-[#42A5F5] mt-1">{analyticsSummary.totalReviews}</p>
                                    </div>
                                    <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-500">
                                        <BarChart3 size={20} />
                                    </div>
                                </div>

                                <div className="bg-white dark:bg-[#131C31] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-lg flex items-center justify-between">
                                    <div className="min-w-0 pr-2">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                            {analyticsSummary.attentionCount > 0 ? 'Needs Review' : 'Top Rated'}
                                        </p>
                                        {analyticsSummary.attentionCount > 0 ? (
                                            <p className="text-2xl font-black text-rose-500 mt-1">{analyticsSummary.attentionCount}</p>
                                        ) : (
                                            <p className="text-sm font-black text-emerald-500 mt-1.5 truncate">
                                                {analyticsSummary.topTeacher?.teacherName || '—'}
                                            </p>
                                        )}
                                    </div>
                                    <div className={`p-3 rounded-2xl shrink-0 ${
                                        analyticsSummary.attentionCount > 0
                                            ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                            : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                    }`}>
                                        {analyticsSummary.attentionCount > 0 ? <AlertTriangle size={20} /> : <Award size={20} />}
                                    </div>
                                </div>
                            </div>

                            {/* Search + Tier Filter + Sort Bar */}
                            <div className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                <div className="relative flex-1">
                                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search teacher by name or EMP ID..."
                                        value={resultSearch}
                                        onChange={(e) => setResultSearch(e.target.value)}
                                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-[#42A5F5]"
                                    />
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5">
                                    <div className="bg-slate-100 dark:bg-[#0B1120] p-1 rounded-xl flex gap-1">
                                        {[
                                            { id: 'all', label: 'All' },
                                            { id: 'top', label: '4.0+ Stars' },
                                            { id: 'attention', label: 'Below 3.5' }
                                        ].map((f) => (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setResultTierFilter(f.id)}
                                                className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all ${
                                                    resultTierFilter === f.id
                                                        ? 'bg-white dark:bg-[#131C31] text-[#42A5F5] shadow-sm'
                                                        : 'text-slate-500'
                                                }`}
                                            >
                                                {f.label}
                                            </button>
                                        ))}
                                    </div>

                                    <select
                                        value={resultSort}
                                        onChange={(e) => setResultSort(e.target.value)}
                                        className="bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-black text-slate-700 dark:text-slate-200 outline-none focus:border-[#42A5F5]"
                                    >
                                        <option value="highest">Sort: Highest Rated</option>
                                        <option value="lowest">Sort: Lowest Rated</option>
                                        <option value="reviews">Sort: Most Reviews</option>
                                    </select>
                                </div>
                            </div>

                            {/* Faculty Analytics Cards */}
                            {loading ? (
                                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-16 text-center border border-slate-200/80 dark:border-slate-800">
                                    <div className="w-10 h-10 border-4 border-[#42A5F5]/30 border-t-[#42A5F5] rounded-full animate-spin mx-auto mb-3" />
                                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">Compiling Faculty Ratings...</p>
                                </div>
                            ) : filteredResults.length === 0 ? (
                                <div className="bg-white dark:bg-[#131C31] p-14 rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 text-center">
                                    <BarChart3 size={44} className="text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                                    <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                                        {sessionResults.length === 0
                                            ? 'No student evaluations submitted for this campaign yet.'
                                            : 'No faculty matched your current filter.'}
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {filteredResults.map((t, idx) => {
                                        const avgNum = Number(t.averageRating) || 0;
                                        const isExpanded = expandedTeacher === t.teacherEmpId;
                                        const initials = (t.teacherName || 'F')
                                            .split(' ')
                                            .map((w) => w[0])
                                            .join('')
                                            .toUpperCase()
                                            .substring(0, 2);

                                        const breakdown = t.ratingBreakdown || null;
                                        const commentItems = Array.isArray(t.detailedComments) && t.detailedComments.length > 0
                                            ? t.detailedComments
                                            : (t.comments || []).map((txt) => ({ text: txt, rating: null, grade: null }));

                                        const visibleComments = commentItems.filter((c) => {
                                            if (commentFilter === 'positive' && c.rating !== null) return c.rating >= 4;
                                            if (commentFilter === 'critical' && c.rating !== null) return c.rating <= 3;
                                            return true;
                                        });

                                        const tierColor =
                                            avgNum >= 4.2
                                                ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30'
                                                : avgNum >= 3.5
                                                    ? 'text-[#42A5F5] bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30'
                                                    : 'text-rose-500 bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30';

                                        return (
                                            <motion.div
                                                layout
                                                key={t.teacherEmpId}
                                                initial={{ opacity: 0, y: 10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                className="bg-white dark:bg-[#131C31] p-6 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-all"
                                            >
                                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                                                    {/* Left: Teacher Identity & Rank */}
                                                    <div className="lg:col-span-5 flex items-center gap-4">
                                                        <div className="relative shrink-0">
                                                            <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border border-blue-100 dark:border-blue-500/25 flex items-center justify-center font-black text-lg">
                                                                {initials}
                                                            </div>
                                                            <span className="absolute -top-2 -left-2 px-2 py-0.5 rounded-lg bg-slate-800 dark:bg-slate-700 text-white text-[10px] font-black shadow">
                                                                #{idx + 1}
                                                            </span>
                                                        </div>

                                                        <div className="min-w-0">
                                                            <h3 className="text-lg font-black text-slate-800 dark:text-white capitalize truncate">
                                                                {t.teacherName}
                                                            </h3>
                                                            <div className="flex flex-wrap items-center gap-2 mt-1">
                                                                <span className="text-[11px] font-black text-slate-400 uppercase flex items-center gap-0.5">
                                                                    <Hash size={11} /> {t.teacherEmpId}
                                                                </span>
                                                                <span className="text-[11px] font-bold text-slate-400">
                                                                    • {t.totalReviews} Review(s)
                                                                </span>
                                                            </div>
                                                            {Array.isArray(t.gradesCovered) && t.gradesCovered.length > 0 && (
                                                                <div className="flex flex-wrap gap-1 mt-2">
                                                                    {t.gradesCovered.slice(0, 5).map((g) => (
                                                                        <span
                                                                            key={g}
                                                                            className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-black uppercase"
                                                                        >
                                                                            {g}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Middle: 5★ to 1★ Star Distribution Bars */}
                                                    <div className="lg:col-span-4 space-y-1.5">
                                                        {breakdown ? (
                                                            [5, 4, 3, 2, 1].map((star) => {
                                                                const count = breakdown[star] || 0;
                                                                const pct = t.totalReviews > 0 ? Math.round((count / t.totalReviews) * 100) : 0;
                                                                return (
                                                                    <div key={star} className="flex items-center gap-2 text-[11px] font-black">
                                                                        <span className="w-6 text-slate-500 dark:text-slate-400 flex items-center gap-0.5">
                                                                            {star}★
                                                                        </span>
                                                                        <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                                            <div
                                                                                className={`h-full rounded-full ${
                                                                                    star >= 4 ? 'bg-emerald-500' : star === 3 ? 'bg-amber-400' : 'bg-rose-500'
                                                                                }`}
                                                                                style={{ width: `${pct}%` }}
                                                                            />
                                                                        </div>
                                                                        <span className="w-7 text-right text-slate-400">{count}</span>
                                                                    </div>
                                                                );
                                                            })
                                                        ) : (
                                                            <div className="text-xs font-semibold text-slate-400">
                                                                Overall rating compiled from {t.totalReviews} submission(s).
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Right: Score Hero & Positive % */}
                                                    <div className="lg:col-span-3 flex flex-row lg:flex-col items-center lg:items-end justify-between gap-2 bg-slate-50 dark:bg-[#0B1120] lg:bg-transparent lg:dark:bg-transparent p-4 lg:p-0 rounded-2xl">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-3xl font-black text-slate-800 dark:text-white">
                                                                {t.averageRating}
                                                            </span>
                                                            <span className="text-xs font-black text-slate-400">/ 5</span>
                                                        </div>
                                                        <StarRow rating={avgNum} size={15} />
                                                        <div className="flex items-center gap-1.5 mt-1">
                                                            {t.positivePct !== undefined && (
                                                                <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-black uppercase flex items-center gap-1 ${tierColor}`}>
                                                                    <ThumbsUp size={10} /> {t.positivePct}% Positive
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Expandable Anonymous Comments Section */}
                                                {commentItems.length > 0 && (
                                                    <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setExpandedTeacher(isExpanded ? null : t.teacherEmpId);
                                                                setCommentFilter('all');
                                                            }}
                                                            className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-50 dark:bg-[#0B1120] hover:bg-blue-50 dark:hover:bg-blue-500/10 border border-slate-200/70 dark:border-slate-800 text-[#42A5F5] text-xs font-black uppercase tracking-wider transition-all"
                                                        >
                                                            <span className="flex items-center gap-2">
                                                                <MessageSquare size={14} /> Anonymous Student Remarks ({commentItems.length})
                                                            </span>
                                                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                                        </button>

                                                        <AnimatePresence>
                                                            {isExpanded && (
                                                                <motion.div
                                                                    initial={{ opacity: 0, height: 0 }}
                                                                    animate={{ opacity: 1, height: 'auto' }}
                                                                    exit={{ opacity: 0, height: 0 }}
                                                                    className="overflow-hidden"
                                                                >
                                                                    <div className="mt-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 space-y-3">
                                                                        {/* Comment Sentiment Filter */}
                                                                        {commentItems.some((c) => c.rating !== null) && (
                                                                            <div className="flex items-center gap-1.5">
                                                                                {[
                                                                                    { id: 'all', label: 'All Remarks' },
                                                                                    { id: 'positive', label: 'Positive (4-5★)' },
                                                                                    { id: 'critical', label: 'Critical (1-3★)' }
                                                                                ].map((cf) => (
                                                                                    <button
                                                                                        key={cf.id}
                                                                                        type="button"
                                                                                        onClick={() => setCommentFilter(cf.id)}
                                                                                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase transition-all ${
                                                                                            commentFilter === cf.id
                                                                                                ? 'bg-[#42A5F5] text-white'
                                                                                                : 'bg-white dark:bg-slate-800 text-slate-500'
                                                                                        }`}
                                                                                    >
                                                                                        {cf.label}
                                                                                    </button>
                                                                                ))}
                                                                            </div>
                                                                        )}

                                                                        <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1">
                                                                            {visibleComments.length === 0 ? (
                                                                                <p className="text-xs font-bold text-slate-400 text-center py-4">
                                                                                    No remarks in this category.
                                                                                </p>
                                                                            ) : (
                                                                                visibleComments.map((c, cIdx) => (
                                                                                    <div
                                                                                        key={cIdx}
                                                                                        className="p-3.5 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                                                                                    >
                                                                                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
                                                                                            "{c.text}"
                                                                                        </p>
                                                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                                                            {c.grade && (
                                                                                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px] font-black uppercase">
                                                                                                    {c.grade}
                                                                                                </span>
                                                                                            )}
                                                                                            {c.rating && (
                                                                                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                                                                                    c.rating >= 4
                                                                                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600'
                                                                                                        : c.rating === 3
                                                                                                            ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-600'
                                                                                                            : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                                                                }`}>
                                                                                                    {c.rating}★
                                                                                                </span>
                                                                                            )}
                                                                                        </div>
                                                                                    </div>
                                                                                ))
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
                                                    </div>
                                                )}
                                            </motion.div>
                                        );
                                    })}
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* ==================== DELETE CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {showConfirmModal && (
                    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setShowConfirmModal(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] rounded-[2rem] p-7 max-w-sm w-full shadow-2xl relative z-10 text-center border border-rose-200 dark:border-rose-500/30"
                        >
                            <div className="w-16 h-16 bg-rose-50 dark:bg-rose-500/15 rounded-full flex items-center justify-center mx-auto mb-5">
                                <Trash2 size={28} className="text-rose-500" />
                            </div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">Delete Campaign?</h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
                                This will permanently remove this feedback campaign and all student ratings linked to it.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmModal(false)}
                                    className="flex-1 py-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={confirmDelete}
                                    className="flex-1 py-3.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black uppercase text-xs shadow-lg shadow-rose-500/25"
                                >
                                    Yes, Delete
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminFeedback;