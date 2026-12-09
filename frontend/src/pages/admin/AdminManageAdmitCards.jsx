import React, { useState, useEffect } from 'react';
import {
    ArrowLeft, Trash2, ClipboardCheck, AlertTriangle, FileText,
    Printer, ShieldAlert, CheckCircle2, X, Scissors, Plus, Sparkles
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import Toast from '../../components/Toast';
import Loader from '../../components/Loader';
import { motion, AnimatePresence } from 'framer-motion';
import { generateAdmitCardsBulkPDF } from './AdminAdmitCard';

const AdminManageAdmitCards = () => {
    const navigate = useNavigate();
    const [publishedList, setPublishedList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showToast, setShowToast] = useState({ show: false, message: '', type: '' });

    const [deleteModal, setDeleteModal] = useState({ show: false, item: null });

    // Live Hold & Bulk Print Modal State
    const [manageModal, setManageModal] = useState({
        open: false,
        admitCard: null,
        schoolName: 'EduFlowAI Public School',
        schoolLogo: null,
        students: [],
        blockFeeDefaulters: false,
        exemptIds: [],
        manualHolds: {},
        loading: false,
        saving: false
    });

    const triggerToast = (message, type = 'success') => {
        setShowToast({ show: true, message, type });
        setTimeout(() => setShowToast({ show: false, message: '', type: '' }), 3200);
    };

    const fetchPublishedList = async () => {
        try {
            setLoading(true);
            const { data } = await API.get('/admitcard/all');
            setPublishedList(Array.isArray(data) ? data : []);
        } catch (err) {
            triggerToast('Failed to load published admit cards.', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPublishedList();
    }, []);

    const executeDelete = async () => {
        if (!deleteModal.item?._id) return;
        setLoading(true);
        try {
            await API.delete(`/admitcard/${deleteModal.item._id}`);
            triggerToast('Admit Cards Revoked & Deleted! 🗑️', 'success');
            setDeleteModal({ show: false, item: null });
            fetchPublishedList();
        } catch (err) {
            triggerToast('Failed to delete.', 'error');
            setDeleteModal({ show: false, item: null });
            setLoading(false);
        }
    };

    const handleOpenHoldAndPrintModal = async (ac) => {
        if (!ac.datesheetId?._id) {
            return triggerToast('Linked datesheet was deleted.', 'error');
        }

        const initialManualHolds = {};
        (ac.heldStudents || []).forEach((h) => {
            if (h.studentId) initialManualHolds[String(h.studentId)] = h.reason || 'On Hold';
        });

        setManageModal({
            open: true,
            admitCard: ac,
            schoolName: 'EduFlowAI Public School',
            schoolLogo: null,
            students: [],
            blockFeeDefaulters: Boolean(ac.blockFeeDefaulters),
            exemptIds: (ac.exemptStudents || []).map((id) => String(id)),
            manualHolds: initialManualHolds,
            loading: true,
            saving: false
        });

        try {
            const { data } = await API.get(`/admitcard/eligible-students/${ac.datesheetId._id}`);
            setManageModal((prev) => ({
                ...prev,
                schoolName: data.schoolName || prev.schoolName,
                schoolLogo: data.schoolLogo || null,
                students: Array.isArray(data.students) ? data.students : [],
                loading: false
            }));
        } catch (err) {
            triggerToast('Failed to load student roster.', 'error');
            setManageModal((prev) => ({ ...prev, open: false, loading: false }));
        }
    };

    const handleSaveHolds = async () => {
        const ac = manageModal.admitCard;
        if (!ac) return;
        setManageModal((prev) => ({ ...prev, saving: true }));
        try {
            const heldStudentsArray = Object.entries(manageModal.manualHolds).map(([studentId, reason]) => ({
                studentId,
                reason: String(reason || '').trim() || 'On Hold — Contact Admin Office'
            }));

            await API.put(`/admitcard/update-holds/${ac._id}`, {
                blockFeeDefaulters: manageModal.blockFeeDefaulters,
                exemptStudents: manageModal.exemptIds,
                heldStudents: heldStudentsArray
            });

            triggerToast('Fee Hold & Exemption rules updated live! ✅', 'success');
            setManageModal((prev) => ({ ...prev, open: false, saving: false }));
            fetchPublishedList();
        } catch (err) {
            triggerToast('Failed to update rules.', 'error');
            setManageModal((prev) => ({ ...prev, saving: false }));
        }
    };

    const handleQuickBulkPrint = (layoutType) => {
        const ac = manageModal.admitCard;
        if (!ac || !ac.datesheetId) return;

        const eligibleStudents = manageModal.students.filter((stu) => {
            const id = String(stu._id);
            if (manageModal.manualHolds[id] !== undefined) return false;
            if (manageModal.blockFeeDefaulters && stu.hasFeeDue && !manageModal.exemptIds.includes(id)) return false;
            return true;
        });

        if (eligibleStudents.length === 0) {
            return triggerToast('No unblocked students available to print! ⚠️', 'error');
        }

        generateAdmitCardsBulkPDF({
            students: eligibleStudents,
            datesheet: ac.datesheetId,
            schoolName: manageModal.schoolName,
            schoolLogo: manageModal.schoolLogo,
            batch: ac.batch,
            examType: ac.examType,
            instructions: ac.instructions,
            layout: layoutType
        });

        triggerToast(`Downloaded ${eligibleStudents.length} Admit Card(s)! 🖨️`, 'success');
    };

    if (loading && !deleteModal.show) return <Loader />;

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {showToast.show && (
                <Toast
                    message={showToast.message}
                    type={showToast.type}
                    onClose={() => setShowToast({ show: false, message: '', type: '' })}
                />
            )}

            {/* Header */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="max-w-5xl mx-auto relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25 text-white active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                <Sparkles size={11} /> Issued Admit Cards
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                Manage Admit Cards
                            </h1>
                            <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                Unblock students after fee payment, print 4-per-page cut strips, or revoke exams
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => navigate('/admin/admit-card')}
                        className="px-5 py-2.5 rounded-xl bg-white text-[#1E6FD9] hover:bg-blue-50 text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-1.5 self-start sm:self-auto"
                    >
                        <Plus size={15} /> Issue / Print New
                    </button>
                </div>
            </div>

            {/* List */}
            <div className="px-4 md:px-10 -mt-14 relative z-20 max-w-5xl mx-auto">
                {publishedList.length === 0 ? (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-14 text-center shadow-xl border border-dashed border-slate-200 dark:border-slate-800">
                        <FileText size={48} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                        <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                            No Admit Cards Published Yet
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {publishedList.map((ac) => (
                            <div
                                key={ac._id}
                                className="bg-white dark:bg-[#131C31] p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-lg transition-all flex flex-col justify-between gap-4"
                            >
                                <div className="space-y-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] text-[10px] font-black uppercase">
                                            Batch: {ac.batch}
                                        </span>
                                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase">
                                            {ac.examType}
                                        </span>
                                        {ac.blockFeeDefaulters && (
                                            <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase">
                                                Fee Hold Active
                                            </span>
                                        )}
                                    </div>

                                    <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase">
                                        {ac.datesheetId?.title || 'Linked Datesheet Removed'}
                                    </h3>
                                </div>

                                <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                    <button
                                        type="button"
                                        onClick={() => handleOpenHoldAndPrintModal(ac)}
                                        className="flex-1 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 hover:bg-[#42A5F5] text-[#42A5F5] hover:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                                    >
                                        <ShieldAlert size={14} /> Fee Holds &amp; Print
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDeleteModal({ show: true, item: ac })}
                                        className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white transition-all"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* ==================== FEE HOLD & BULK PRINT MODAL ==================== */}
            <AnimatePresence>
                {manageModal.open && (
                    <div className="fixed inset-0 z-[140] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setManageModal((p) => ({ ...p, open: false }))}
                            className="absolute inset-0 bg-slate-950/75 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.94, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] w-full max-w-4xl max-h-[88vh] rounded-[2rem] shadow-2xl relative z-10 flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700"
                        >
                            <div className="px-6 py-4 bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white flex items-center justify-between gap-3 shrink-0">
                                <div>
                                    <h3 className="text-lg font-black uppercase">{manageModal.admitCard?.examType}</h3>
                                    <p className="text-xs font-semibold text-blue-100">
                                        Manage Fee Holds, Ignore Fee for specific students, or Bulk Print Strips
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setManageModal((p) => ({ ...p, open: false }))}
                                    className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-[#0B1120]">
                                <button
                                    type="button"
                                    onClick={() => setManageModal((p) => ({ ...p, blockFeeDefaulters: !p.blockFeeDefaulters }))}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase border transition-all ${
                                        manageModal.blockFeeDefaulters
                                            ? 'bg-amber-500 text-white border-amber-500'
                                            : 'bg-white dark:bg-[#131C31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                >
                                    Auto-Hold Fee Dues: {manageModal.blockFeeDefaulters ? 'ON' : 'OFF'}
                                </button>

                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleQuickBulkPrint('compact4')}
                                        className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-black uppercase flex items-center gap-1.5"
                                    >
                                        <Scissors size={13} /> Print 4-Per-Page Strips
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleQuickBulkPrint('standard2')}
                                        className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black uppercase flex items-center gap-1.5"
                                    >
                                        <Printer size={13} /> Print Full
                                    </button>
                                </div>
                            </div>

                            <div className="p-5 overflow-y-auto flex-1">
                                {manageModal.loading ? (
                                    <p className="text-center text-xs font-black uppercase text-slate-400 py-12">Loading student roster...</p>
                                ) : (
                                    <div className="space-y-2.5">
                                        {manageModal.students.map((stu) => {
                                            const id = String(stu._id);
                                            const isExempt = manageModal.exemptIds.includes(id);
                                            const manualReason = manageModal.manualHolds[id];
                                            const isHeld = manualReason !== undefined || (manageModal.blockFeeDefaulters && stu.hasFeeDue && !isExempt);

                                            return (
                                                <div
                                                    key={id}
                                                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                                >
                                                    <div>
                                                        <p className="text-xs font-black uppercase text-slate-800 dark:text-white">
                                                            {stu.name} <span className="text-[#42A5F5]">({stu.grade})</span>
                                                        </p>
                                                        <p className="text-[11px] font-bold text-slate-400">
                                                            {stu.enrollmentNo || '—'} • {stu.hasFeeDue ? `Fee Due: ₹${stu.dueAmount}` : 'Fees Cleared'}
                                                        </p>
                                                    </div>

                                                    <div className="flex items-center gap-2">
                                                        <span className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg ${
                                                            isHeld
                                                                ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                                : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500'
                                                        }`}>
                                                            {isHeld ? 'On Hold' : (isExempt ? 'Fee Ignored' : 'Issued')}
                                                        </span>

                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (isHeld) {
                                                                    setManageModal((prev) => {
                                                                        const nextHolds = { ...prev.manualHolds };
                                                                        delete nextHolds[id];
                                                                        return {
                                                                            ...prev,
                                                                            manualHolds: nextHolds,
                                                                            exemptIds: stu.hasFeeDue && !prev.exemptIds.includes(id)
                                                                                ? [...prev.exemptIds, id]
                                                                                : prev.exemptIds
                                                                        };
                                                                    });
                                                                } else {
                                                                    setManageModal((prev) => ({
                                                                        ...prev,
                                                                        exemptIds: prev.exemptIds.filter((x) => x !== id),
                                                                        manualHolds: {
                                                                            ...prev.manualHolds,
                                                                            [id]: stu.hasFeeDue
                                                                                ? `Pending Fee Dues (₹${stu.dueAmount})`
                                                                                : 'On Hold — Contact Admin Office'
                                                                        }
                                                                    }));
                                                                }
                                                            }}
                                                            className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase ${
                                                                isHeld
                                                                    ? 'bg-emerald-500 text-white'
                                                                    : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500'
                                                            }`}
                                                        >
                                                            {isHeld ? 'Ignore Fee / Unblock' : 'Hold'}
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setManageModal((p) => ({ ...p, open: false }))}
                                    className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black uppercase text-slate-600 dark:text-slate-300"
                                >
                                    Close
                                </button>
                                <button
                                    type="button"
                                    disabled={manageModal.saving}
                                    onClick={handleSaveHolds}
                                    className="px-6 py-2.5 rounded-xl bg-[#42A5F5] text-white text-xs font-black uppercase shadow-md"
                                >
                                    {manageModal.saving ? 'Saving...' : 'Save Changes'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ==================== DELETE CONFIRMATION MODAL ==================== */}
            <AnimatePresence>
                {deleteModal.show && (
                    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setDeleteModal({ show: false, item: null })}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.92, y: 16, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.92, y: 16, opacity: 0 }}
                            className="bg-white dark:bg-[#131C31] w-full max-w-sm rounded-[2rem] p-7 shadow-2xl relative z-10 text-center border border-rose-200 dark:border-rose-500/30"
                        >
                            <div className="w-16 h-16 bg-rose-50 dark:bg-rose-500/15 rounded-full flex items-center justify-center mx-auto mb-5">
                                <AlertTriangle className="text-rose-500" size={30} />
                            </div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase">Revoke Admit Cards?</h2>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
                                This will permanently remove <strong>{deleteModal.item?.examType}</strong> admit cards from all student dashboards.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setDeleteModal({ show: false, item: null })}
                                    className="flex-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 py-3.5 rounded-xl font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={executeDelete}
                                    className="flex-1 bg-rose-500 hover:bg-rose-600 text-white py-3.5 rounded-xl font-black uppercase text-xs shadow-lg"
                                >
                                    Delete
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminManageAdmitCards;