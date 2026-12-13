import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    Printer, ArrowLeft, Phone, MapPin, Bus, FileText,
    CheckCircle2, User, ShieldCheck, Calendar, CreditCard,
    Hash, Download, CopyCheck, Building2
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import API from '../../api';
import Loader from '../../components/Loader';

const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

const FeeReceipt = () => {
    const { id } = useParams();
    const navigate = useNavigate();

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    // Helper: Dark mode classes ONLY apply inside Admin portal (Finance/Student stay pure light)
    const dm = (classes) => (isInAdminLayout ? classes : '');

    const [receipt, setReceipt] = useState(null);
    const [errorMsg, setErrorMsg] = useState('');
    const [dualCopyPrint, setDualCopyPrint] = useState(false);

    useEffect(() => {
        window.scrollTo(0, 0);
        const fetchReceipt = async () => {
            try {
                const { data } = await API.get(`/fees/receipt/${id}`);
                setReceipt(data);
            } catch (err) {
                console.error('Receipt load error', err);
                setErrorMsg(err?.response?.data?.message || 'Could not load receipt details.');
            }
        };
        fetchReceipt();
    }, [id]);

    if (errorMsg) {
        return (
            <div className={`min-h-screen bg-[#F1F5F9] ${dm('dark:bg-slate-950')} flex flex-col items-center justify-center p-6 text-center`}>
                <p className="text-base font-black text-rose-500 uppercase">{errorMsg}</p>
                <button
                    type="button"
                    onClick={() => navigate(-1)}
                    className="mt-4 px-6 py-3 rounded-2xl bg-[#42A5F5] text-white text-xs font-black uppercase"
                >
                    Go Back
                </button>
            </div>
        );
    }

    if (!receipt) return <Loader />;

    const isTransport =
        receipt.feeType === 'Transport' ||
        (receipt.remarks && receipt.remarks.toUpperCase().includes('TRANSPORT'));

    const fallbackContact =
        currentUser.schoolData?.adminDetails?.mobile || '+91 98765-43210';
    const finalContact =
        receipt.schoolId?.adminDetails?.mobile ||
        receipt.schoolId?.schoolContact ||
        receipt.displayContact ||
        fallbackContact;

    const schoolName = receipt.schoolId?.schoolName || 'EDUFLOWAI INSTITUTION';
    const schoolAddress =
        receipt.schoolId?.schoolAddress ||
        receipt.schoolId?.address ||
        'Digital Campus';

    const receiptNo = `#REC-${String(receipt._id || '').slice(-8).toUpperCase()}`;
    const issuedDate = new Date(receipt.date).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });

    const txnRef =
        receipt.gatewayTxnId ||
        receipt.utrNumber ||
        receipt.orderRef ||
        '';

    const handleDownloadPdf = () => {
        const doc = new jsPDF();

        // Header
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, 210, 44, 'F');

        doc.setTextColor(66, 165, 245);
        doc.setFontSize(22);
        doc.setFont('helvetica', 'bold');
        doc.text(schoolName.toUpperCase(), 105, 19, { align: 'center' });

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'normal');
        doc.text(`${schoolAddress} • Contact: ${finalContact}`, 105, 28, { align: 'center' });
        doc.setFont('helvetica', 'bold');
        doc.text('OFFICIAL DIGITAL FEE RECEIPT', 105, 36, { align: 'center' });

        // Metadata
        doc.setTextColor(15, 23, 42);
        doc.setFontSize(10);
        doc.text(`Receipt No: ${receiptNo}`, 15, 56);
        doc.text(`Date Issued: ${issuedDate}`, 195, 56, { align: 'right' });
        doc.text(`Session: ${receipt.session || 'Active Session'}`, 15, 63);
        doc.text(`Status: ${(receipt.status || 'Verified').toUpperCase()}`, 195, 63, { align: 'right' });

        const rows = [
            ['STUDENT NAME', (receipt.student?.name || 'N/A').toUpperCase()],
            ['CLASS / GRADE', (receipt.student?.grade || 'N/A').toUpperCase()],
            ['ENROLLMENT NO', (receipt.student?.enrollmentNo || 'N/A').toUpperCase()],
            ['FATHER NAME', (receipt.student?.fatherName || 'N/A').toUpperCase()],
            ['FEE ACCOUNT', isTransport ? 'TRANSPORT / BUS FEE' : 'ACADEMIC FEE'],
            ['DESCRIPTION', (receipt.displayPurpose || receipt.feeCategory || 'General Fees').toUpperCase()],
            ['BILLING CYCLE', `${receipt.month || ''} ${receipt.year || ''}`.trim().toUpperCase()],
            ['PAYMENT MODE', (receipt.paymentMode || 'Cash').toUpperCase()]
        ];

        if (isTransport && (receipt.recordedRoute || receipt.recordedStop)) {
            rows.push([
                'ROUTE / STOP',
                `${receipt.recordedRoute || 'N/A'} • ${receipt.recordedStop || 'N/A'}`.toUpperCase()
            ]);
        }
        if (txnRef) {
            rows.push(['TXN / UTR REF', txnRef.toUpperCase()]);
        }
        if (receipt.remarks) {
            rows.push(['REMARKS', receipt.remarks]);
        }

        autoTable(doc, {
            startY: 70,
            head: [['PARTICULARS', 'DETAILS']],
            body: rows,
            theme: 'grid',
            headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
            styles: { fontSize: 9.5, cellPadding: 4.5 }
        });

        const finalY = doc.lastAutoTable.finalY + 14;
        doc.setFillColor(241, 245, 249);
        doc.roundedRect(15, finalY, 180, 22, 3, 3, 'F');
        doc.setTextColor(15, 23, 42);
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text(
            `TOTAL AMOUNT PAID: INR ${(Number(receipt.amountPaid) || 0).toLocaleString('en-IN')}/-`,
            105,
            finalY + 14,
            { align: 'center' }
        );

        doc.setFontSize(8.5);
        doc.setTextColor(120);
        doc.setFont('helvetica', 'italic');
        doc.text(
            'This is a computer-generated verified receipt. No physical signature is required.',
            105,
            278,
            { align: 'center' }
        );
        doc.text('© EduFlowAI Finance Network', 105, 284, { align: 'center' });

        doc.save(`Receipt_${String(receipt._id || '').slice(-6).toUpperCase()}.pdf`);
    };

    const renderReceiptPaper = (copyLabel = null) => (
        <div
            className={`receipt-paper bg-white ${dm('dark:bg-slate-900 dark:border-slate-800')} p-7 sm:p-11 rounded-[2.5rem] shadow-xl border border-slate-200/90 relative overflow-hidden not-italic print:shadow-none print:border-2 print:border-black print:p-6 print:rounded-none`}
        >
            {/* Subtle Watermark */}
            <div className={`absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.03] ${dm('dark:opacity-[0.04] dark:text-white')} print:opacity-[0.04] text-slate-900`}>
                {isTransport ? <Bus size={360} /> : <FileText size={360} />}
            </div>

            {/* Top Color / Print Accent Bar */}
            <div className={`receipt-accent-bar absolute top-0 left-0 right-0 h-3 ${isTransport ? 'bg-amber-500' : 'bg-[#42A5F5]'}`} />

            {/* Copy Badge (When Dual Print Mode is ON) */}
            {copyLabel && (
                <div className="flex justify-end mb-2 relative z-10">
                    <span className={`px-3 py-1 rounded-full bg-slate-100 ${dm('dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200')} border border-slate-300 text-[10px] font-black uppercase tracking-widest text-slate-700`}>
                        {copyLabel}
                    </span>
                </div>
            )}

            {/* 1. SCHOOL LETTERHEAD */}
            <div className={`text-center border-b-2 border-dashed border-slate-200 ${dm('dark:border-slate-700')} pb-6 mb-7 relative z-10 mt-1`}>
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 ${dm('dark:bg-[#42A5F5]/15 dark:text-[#42A5F5]')} text-[#1E6FD9] text-[10px] font-black uppercase tracking-widest mb-2.5`}>
                    <Building2 size={12} /> Official Fee Receipt
                </div>
                <h2 className={`text-2xl sm:text-3xl font-black text-slate-900 ${dm('dark:text-white')} tracking-tight uppercase`}>
                    {schoolName}
                </h2>
                <div className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-bold text-slate-500 ${dm('dark:text-slate-400')} mt-2`}>
                    <span className="inline-flex items-center gap-1.5">
                        <MapPin size={13} className="text-[#42A5F5]" /> {schoolAddress}
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1.5">
                        <Phone size={13} className="text-[#42A5F5]" /> {finalContact}
                    </span>
                </div>
            </div>

            {/* 2. RECEIPT META & PAID STAMP */}
            <div className="flex flex-wrap justify-between items-center gap-4 mb-7 relative z-10">
                <div>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        Receipt Number
                    </p>
                    <p className={`text-base sm:text-lg font-black font-mono text-slate-900 ${dm('dark:text-white')} mt-0.5`}>
                        {receiptNo}
                    </p>
                    {receipt.session && (
                        <p className={`text-[11px] font-bold text-[#1E6FD9] ${dm('dark:text-[#42A5F5]')} mt-0.5`}>
                            Session: {receipt.session}
                        </p>
                    )}
                </div>

                {/* PAID STAMP */}
                <div className={`receipt-stamp border-[3px] border-emerald-600 ${dm('dark:border-emerald-400 dark:text-emerald-400')} text-emerald-600 rounded-2xl px-5 py-1.5 -rotate-6`}>
                    <p className="text-2xl font-black uppercase tracking-[0.2em]">PAID</p>
                </div>

                <div className="text-right">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        Date Issued
                    </p>
                    <p className={`text-base sm:text-lg font-black font-mono text-slate-900 ${dm('dark:text-white')} mt-0.5`}>
                        {issuedDate}
                    </p>
                    <p className={`text-[11px] font-bold text-slate-500 ${dm('dark:text-slate-400')} mt-0.5`}>
                        Cycle: {receipt.month} {receipt.year}
                    </p>
                </div>
            </div>

            {/* 3. STUDENT DETAILS BOX */}
            <div className={`receipt-box bg-slate-50 ${dm('dark:bg-slate-800/70 dark:border-slate-700/80')} p-5 sm:p-6 rounded-3xl mb-7 border border-slate-200/80 relative z-10`}>
                <h3 className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-4 flex items-center gap-1.5">
                    <User size={13} className="text-[#42A5F5]" /> Student Information
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase">Student Name</p>
                        <p className={`text-sm font-black text-slate-900 ${dm('dark:text-white')} uppercase mt-0.5`}>
                            {receipt.student?.name || 'N/A'}
                        </p>
                    </div>
                    <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase">Class / Grade</p>
                        <p className={`text-sm font-black text-slate-900 ${dm('dark:text-white')} uppercase mt-0.5`}>
                            {receipt.student?.grade || 'N/A'}
                        </p>
                    </div>
                    <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase">Enrollment No.</p>
                        <p className={`text-sm font-black font-mono text-slate-900 ${dm('dark:text-white')} uppercase mt-0.5`}>
                            {receipt.student?.enrollmentNo || 'N/A'}
                        </p>
                    </div>
                    {receipt.student?.fatherName && (
                        <div>
                            <p className="text-[10px] font-bold text-slate-400 uppercase">Father&apos;s Name</p>
                            <p className={`text-xs font-black text-slate-800 ${dm('dark:text-slate-200')} uppercase mt-0.5`}>
                                {receipt.student.fatherName}
                            </p>
                        </div>
                    )}
                    {receipt.student?.phone && (
                        <div>
                            <p className="text-[10px] font-bold text-slate-400 uppercase">Contact</p>
                            <p className={`text-xs font-black text-slate-800 ${dm('dark:text-slate-200')} mt-0.5`}>
                                {receipt.student.phone}
                            </p>
                        </div>
                    )}
                    <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase">Fee Account</p>
                        <p className={`text-xs font-black uppercase mt-0.5 ${isTransport ? 'text-amber-500' : `text-[#1E6FD9] ${dm('dark:text-[#42A5F5]')}`}`}>
                            {isTransport ? 'Transport / Bus' : 'Academic Fees'}
                        </p>
                    </div>
                </div>
            </div>

            {/* 4. PARTICULARS TABLE */}
            <div className={`receipt-table-wrap mb-7 relative z-10 border border-slate-200 ${dm('dark:border-slate-700')} rounded-3xl overflow-hidden`}>
                <table className="w-full text-left">
                    <thead className={`bg-slate-100 ${dm('dark:bg-slate-800 dark:border-slate-700')} border-b border-slate-200`}>
                        <tr>
                            <th className={`py-3.5 px-5 text-[10px] font-black text-slate-500 ${dm('dark:text-slate-300')} uppercase tracking-widest`}>
                                Fee Particulars
                            </th>
                            <th className={`py-3.5 px-5 text-[10px] font-black text-slate-500 ${dm('dark:text-slate-300')} uppercase tracking-widest text-right`}>
                                Amount Paid
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td className="py-5 px-5">
                                <p className={`text-base font-black text-slate-900 ${dm('dark:text-white')} uppercase flex items-center gap-2`}>
                                    {isTransport && <Bus size={16} className="text-amber-500" />}
                                    {receipt.displayPurpose || receipt.feeCategory || 'General Fees'}
                                </p>

                                {isTransport && (receipt.recordedRoute || receipt.recordedStop) && (
                                    <p className={`text-xs font-bold text-slate-600 ${dm('dark:text-slate-300')} mt-1`}>
                                        Route: {receipt.recordedRoute || 'N/A'} • Stop: {receipt.recordedStop || 'N/A'}
                                    </p>
                                )}

                                {receipt.remarks && (
                                    <div className={`mt-2 inline-block bg-slate-100 ${dm('dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200')} border border-slate-200 text-slate-700 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider`}>
                                        {receipt.remarks}
                                    </div>
                                )}

                                <p className="text-[11px] font-bold text-slate-400 mt-1.5 uppercase tracking-wider flex items-center gap-1.5">
                                    <Calendar size={12} /> Billing Period: {receipt.month} {receipt.year}
                                </p>
                            </td>

                            <td className={`py-5 px-5 text-right font-black text-2xl text-slate-900 ${dm('dark:text-white')} tracking-tight align-top whitespace-nowrap`}>
                                {formatMoney(receipt.amountPaid)}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            {/* 5. TOTAL & PAYMENT VERIFICATION BANNER */}
            <div className={`receipt-total-bar flex flex-wrap justify-between items-center gap-4 bg-slate-900 ${dm('dark:bg-slate-950 dark:border dark:border-slate-800')} p-6 sm:p-7 rounded-3xl text-white relative z-10`}>
                <div className="space-y-1.5">
                    <div className="bg-emerald-500/20 border border-emerald-400/40 px-3 py-1 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5 w-fit text-emerald-300">
                        <CheckCircle2 size={12} /> {receipt.status || 'Verified'}
                    </div>
                    <p className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                        <CreditCard size={13} /> Mode: {receipt.paymentMode || 'Cash'}
                    </p>
                    {txnRef && (
                        <p className="text-[11px] font-mono font-bold text-blue-300 flex items-center gap-1">
                            <Hash size={12} /> Ref: {txnRef}
                        </p>
                    )}
                </div>

                <div className="text-right">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-0.5">
                        Total Amount Paid
                    </p>
                    <p className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                        {formatMoney(receipt.amountPaid)}
                    </p>
                </div>
            </div>

            {/* 6. FOOTER & SIGNATURES */}
            <div className={`mt-8 pt-6 border-t-2 border-dashed border-slate-200 ${dm('dark:border-slate-700')} flex flex-col sm:flex-row items-center justify-between gap-6 relative z-10`}>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-relaxed text-center sm:text-left">
                    System-generated secure digital receipt • EduFlowAI Finance Network.<br />
                    No physical signature required unless stamped for bank/office use.
                </p>

                <div className="text-center shrink-0">
                    <div className={`w-40 border-b border-slate-400 ${dm('dark:border-slate-600')} mb-1.5`} />
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                        Authorized Cashier / Sign
                    </p>
                </div>
            </div>
        </div>
    );

    return (
        <div
            className={`receipt-print-root min-h-screen bg-[#F1F5F9] ${dm('dark:bg-slate-950 dark:text-slate-100')} text-slate-800 pb-28 font-sans italic overflow-x-hidden print:pb-0 print:static print:inset-auto print:overflow-visible print:h-auto ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}
        >
            {/* PRINT STYLES — Forces crisp B&W paper output even if Admin is in Dark Mode */}
            <style
                dangerouslySetInnerHTML={{
                    __html: `
                    @media print {
                        @page { margin: 12mm; size: A4 portrait; }
                        body, .receipt-print-root {
                            background: #ffffff !important;
                            color: #000000 !important;
                            -webkit-print-color-adjust: exact;
                            print-color-adjust: exact;
                        }
                        .receipt-paper {
                            background: #ffffff !important;
                            color: #000000 !important;
                            border: 2px solid #000000 !important;
                            border-radius: 0 !important;
                            box-shadow: none !important;
                        }
                        .receipt-paper * {
                            color: #000000 !important;
                            border-color: rgba(0, 0, 0, 0.35) !important;
                        }
                        .receipt-box, .receipt-table-wrap, .receipt-table-wrap thead {
                            background: #f8fafc !important;
                        }
                        .receipt-accent-bar {
                            background: #000000 !important;
                        }
                        .receipt-total-bar {
                            background: #000000 !important;
                            border-radius: 12px !important;
                        }
                        .receipt-total-bar * {
                            color: #ffffff !important;
                            border-color: rgba(255, 255, 255, 0.35) !important;
                        }
                        .receipt-stamp {
                            border-color: #000000 !important;
                            color: #000000 !important;
                        }
                        .no-print { display: none !important; }
                    }
                `
                }}
            />

            {/* ================= FULL-WIDTH CURVED BLUE HEADER (SCREEN ONLY) ================= */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-hidden print:hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50" />

                <div className="w-full flex flex-wrap justify-between items-center gap-4 relative z-20">
                    {/* Back */}
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    {/* Title */}
                    <div className="text-center flex-1 min-w-[200px]">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Official Fee Receipt
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1.5 not-italic flex items-center justify-center gap-1.5">
                            <ShieldCheck size={13} />
                            {isAdmin ? 'Admin Verified Slip' : 'Finance Verified Slip'} • {receiptNo}
                        </p>
                    </div>

                    {/* Action Controls: Dual Copy Toggle + PDF + Print */}
                    <div className="flex flex-wrap items-center gap-2 not-italic">
                        <button
                            type="button"
                            onClick={() => setDualCopyPrint(!dualCopyPrint)}
                            title="Print Office + Parent Duplicate Copy"
                            className={`px-3.5 py-2.5 rounded-2xl border text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all ${
                                dualCopyPrint
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white/20 hover:bg-white/30 text-white border-white/30'
                            }`}
                        >
                            <CopyCheck size={15} />
                            <span className="hidden sm:inline">{dualCopyPrint ? '2 Copies (ON)' : '1 Copy'}</span>
                        </button>

                        <button
                            type="button"
                            onClick={handleDownloadPdf}
                            className="px-4 py-2.5 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/30 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                        >
                            <Download size={15} />
                            <span>PDF</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="px-5 py-2.5 rounded-2xl bg-white text-[#1E6FD9] hover:bg-blue-50 text-[11px] font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 transition-all active:scale-95"
                        >
                            <Printer size={15} />
                            <span>Print Receipt</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* ================= CENTERED RECEIPT SHEET ================= */}
            <div className="max-w-3xl mx-auto px-4 md:px-6 -mt-12 relative z-20 space-y-8 print:max-w-none print:mt-0 print:px-0 print:space-y-6">
                {renderReceiptPaper(dualCopyPrint ? 'Parent / Student Copy' : null)}

                {dualCopyPrint && (
                    <>
                        <div className="flex items-center gap-3 text-slate-400 text-[10px] font-black uppercase tracking-widest not-italic">
                            <div className={`flex-1 border-t-2 border-dashed border-slate-300 ${dm('dark:border-slate-700')}`} />
                            <span>✂ Tear Here • Office Record Copy</span>
                            <div className={`flex-1 border-t-2 border-dashed border-slate-300 ${dm('dark:border-slate-700')}`} />
                        </div>
                        {renderReceiptPaper('School Accounts / Office Copy')}
                    </>
                )}
            </div>
        </div>
    );
};

export default FeeReceipt;