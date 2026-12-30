import React, { useState, useEffect } from 'react';
import { ArrowLeft, Wallet, Download, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import API from '../../api';

const formatINR = (val) => `Rs. ${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;

const MyPayslips = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [payload, setPayload] = useState(null);

    const fetchPayslips = async () => {
        try {
            setLoading(true);
            const { data } = await API.get('/payroll/my-payslips');
            setPayload(data);
        } catch (err) {
            console.error('Failed to load payslips', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPayslips();
    }, []);

    const downloadPayslipPDF = (slip) => {
        const doc = new jsPDF();
        const schoolName = payload?.school?.schoolName || 'EduFlowAI Public School';
        const schoolAddr = payload?.school?.address || '';
        const staff = payload?.staff || {};
        const att = slip.attendanceBreakdown || {};
        const ded = slip.deductions || {};
        const earn = slip.earnings || {};

        doc.setFillColor(30, 111, 217);
        doc.rect(0, 0, 210, 34, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18);
        doc.text(schoolName.toUpperCase(), 14, 16);
        doc.setFontSize(9);
        if (schoolAddr) doc.text(schoolAddr, 14, 23);
        doc.setFontSize(11);
        doc.text(`SALARY SLIP — ${slip.month}`, 196, 18, { align: 'right' });

        doc.setTextColor(30, 41, 59);
        doc.setFontSize(10);
        doc.text(`Employee Name: ${staff.name || 'N/A'}`, 14, 46);
        doc.text(`Employee ID: ${staff.employeeId || 'N/A'}`, 14, 53);
        doc.text(`Designation: ${(staff.designation || staff.role || '').toUpperCase()}`, 14, 60);

        doc.text(`Payslip No: ${slip.payslipNumber || 'APPROVED'}`, 125, 46);
        doc.text(`Payment Mode: ${slip.paymentMode || 'Pending Disbursement'}`, 125, 53);
        doc.text(`Status: ${slip.status}`, 125, 60);

        autoTable(doc, {
            startY: 68,
            head: [['Earnings', 'Amount', 'Deductions', 'Amount']],
            body: [
                ['Basic / Monthly Salary', formatINR(earn.baseSalary || slip.baseSalary), 'Attendance / Late Deduction', formatINR(ded.attendanceDeduction || 0)],
                ['Bonus / Incentive', formatINR(earn.bonus || 0), 'Mid-Month Advance Cut', formatINR(ded.advanceDeduction || 0)],
                ['', '', 'Transport Fee Deduction', formatINR(ded.transportDeduction || 0)],
                ['', '', 'Other Deductions', formatINR(ded.otherDeduction || 0)],
                [
                    { content: 'Total Gross', styles: { fontStyle: 'bold' } },
                    { content: formatINR((earn.baseSalary || slip.baseSalary) + (earn.bonus || 0)), styles: { fontStyle: 'bold' } },
                    { content: 'Total Deductions', styles: { fontStyle: 'bold' } },
                    { content: formatINR((ded.attendanceDeduction || 0) + (ded.advanceDeduction || 0) + (ded.transportDeduction || 0) + (ded.otherDeduction || 0)), styles: { fontStyle: 'bold' } }
                ]
            ],
            headStyles: { fillColor: [66, 165, 245] },
            styles: { fontSize: 9.5, cellPadding: 4 }
        });

        const yAfter = doc.lastAutoTable.finalY + 12;
        doc.setFillColor(236, 253, 245);
        doc.roundedRect(14, yAfter, 182, 18, 3, 3, 'F');
        doc.setTextColor(5, 150, 105);
        doc.setFontSize(13);
        doc.text(`NET PAYABLE SALARY: ${formatINR(slip.netPayable)}`, 20, yAfter + 11.5);

        doc.setTextColor(100, 116, 139);
        doc.setFontSize(9);
        doc.text(
            `Attendance Summary: Present ${att.present || 0} | Late ${att.late || 0} | Half-Day ${att.halfDay || 0} | Absent ${att.absent || 0} | Paid Leave ${att.paidLeave || 0}`,
            14,
            yAfter + 28
        );
        if (slip.transactionRef) {
            doc.text(`Transaction / UTR Ref: ${slip.transactionRef}`, 14, yAfter + 35);
        }
        doc.text('This is a computer-generated payslip from EduFlowAI.', 105, 282, { align: 'center' });

        doc.save(`Payslip_${(staff.name || 'Staff').replace(/\s+/g, '_')}_${slip.month}.pdf`);
    };

    const slips = payload?.payslips || [];

    return (
        <div className="min-h-screen bg-[#F4F7FB] text-slate-800 pb-28 font-sans">
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-lg">
                <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button onClick={() => navigate(-1)} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25">
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-black italic tracking-tight">My Salary Payslips</h1>
                            <p className="text-xs font-bold text-blue-100 mt-0.5">
                                {payload?.staff?.name || ''} • ID: {payload?.staff?.employeeId || 'N/A'}
                            </p>
                        </div>
                    </div>
                    <button onClick={fetchPayslips} className="p-3 bg-white/20 hover:bg-white/30 rounded-2xl border border-white/25">
                        <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8 -mt-14 relative z-20 space-y-4">
                {loading ? (
                    <div className="bg-white rounded-[2rem] p-16 text-center text-xs font-black uppercase text-slate-400">
                        Loading Your Payslips...
                    </div>
                ) : slips.length === 0 ? (
                    <div className="bg-white rounded-[2.2rem] border border-dashed border-slate-300 p-14 text-center space-y-2">
                        <Wallet size={42} className="mx-auto text-slate-300" />
                        <h3 className="text-lg font-black text-slate-700">No Approved Payslips Yet</h3>
                        <p className="text-xs font-semibold text-slate-400">
                            Once Finance processes monthly payroll and Admin approves it, your downloadable salary slips will appear here.
                        </p>
                    </div>
                ) : (
                    slips.map((slip) => {
                        const att = slip.attendanceBreakdown || {};
                        const ded = slip.deductions || {};
                        const totalDed = (ded.attendanceDeduction || 0) + (ded.advanceDeduction || 0) + (ded.transportDeduction || 0) + (ded.otherDeduction || 0);
                        return (
                            <div key={slip._id} className="bg-white rounded-[2rem] border border-[#DDE3EA] shadow-sm p-5 sm:p-6 space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-lg font-black text-slate-900">Salary Month: {slip.month}</h3>
                                            <span className={`inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                slip.status === 'Paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-[#1E6FD9]'
                                            }`}>
                                                {slip.status === 'Paid' ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                                                {slip.status}
                                            </span>
                                        </div>
                                        <p className="text-xs font-bold text-slate-400 mt-0.5">
                                            {slip.payslipNumber || 'Approved Salary'} {slip.paymentMode ? `• Paid via ${slip.paymentMode}` : ''} {slip.transactionRef ? `• Ref: ${slip.transactionRef}` : ''}
                                        </p>
                                    </div>

                                    <button
                                        onClick={() => downloadPayslipPDF(slip)}
                                        className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-[#1E6FD9] text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-2"
                                    >
                                        <Download size={15} /> Download PDF
                                    </button>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                                        <p className="text-[10px] font-black uppercase text-slate-400">Base Salary</p>
                                        <p className="text-base font-black text-slate-800 mt-0.5">₹{Math.round(slip.baseSalary || 0).toLocaleString('en-IN')}</p>
                                    </div>
                                    <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100">
                                        <p className="text-[10px] font-black uppercase text-[#1E6FD9]">Bonus</p>
                                        <p className="text-base font-black text-[#1E6FD9] mt-0.5">+₹{Math.round(slip.earnings?.bonus || 0).toLocaleString('en-IN')}</p>
                                    </div>
                                    <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-100">
                                        <p className="text-[10px] font-black uppercase text-rose-500">Deductions</p>
                                        <p className="text-base font-black text-rose-600 mt-0.5">-₹{Math.round(totalDed).toLocaleString('en-IN')}</p>
                                    </div>
                                    <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                                        <p className="text-[10px] font-black uppercase text-emerald-700">Net Payable</p>
                                        <p className="text-lg font-black text-emerald-700 mt-0.5">₹{Math.round(slip.netPayable || 0).toLocaleString('en-IN')}</p>
                                    </div>
                                </div>

                                <p className="text-[11px] font-bold text-slate-400">
                                    Attendance: Present {att.present || 0} • Late {att.late || 0} • Half-Day {att.halfDay || 0} • Absent {att.absent || 0} • Paid Leave {att.paidLeave || 0}
                                </p>
                                {Number(ded.transportDeduction || 0) > 0 && (
                                 <p className="text-xs font-bold text-rose-500">
                                     Transport Fee Deduction: -₹{Math.round(ded.transportDeduction).toLocaleString('en-IN')}
                                     {ded.transportDeductionNote ? ` (${ded.transportDeductionNote})` : ''}
                                 </p>
                             )}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default MyPayslips;