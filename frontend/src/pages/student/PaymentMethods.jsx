import React, { useState, useEffect, useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    CheckCircle2, Smartphone, Zap, ShieldCheck, Landmark, ArrowLeft,
    ShieldAlert, Upload, X, Copy, Check, ExternalLink, CreditCard, QrCode
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import API from '../../api';
import Loader from '../../components/Loader';

const WEB_UPI_APPS = [
    { id: 'phonepe', name: 'PhonePe', pkg: 'com.phonepe.app', iosScheme: 'phonepe://pay' },
    { id: 'gpay', name: 'Google Pay', pkg: 'com.google.android.apps.nbu.paisa.user', iosScheme: 'tez://upi/pay' },
    { id: 'paytm', name: 'Paytm', pkg: 'net.one97.paytm', iosScheme: 'paytmmp://pay' },
    { id: 'bhim', name: 'BHIM UPI', pkg: 'in.org.npci.upiapp', iosScheme: 'bhim://upi/pay' },
    { id: 'any', name: 'Other UPI', pkg: '', iosScheme: 'upi://pay' },
];

const PaymentMethods = () => {
    const navigate = useNavigate();
    const location = useLocation();

    const feeType = location.state?.feeType || 'Academic';
    const paymentNote = location.state?.paymentNote || 'Fee Payment';

    const [options, setOptions] = useState(null);
    const [amount, setAmount] = useState(Number(location.state?.payableAmount) || 0);
    const [fullOutstanding, setFullOutstanding] = useState(Number(location.state?.fullOutstanding) || 0);
    const [selectedChannel, setSelectedChannel] = useState(null); // 'upi' | 'bank'
    const [selectedUpiAppId, setSelectedUpiAppId] = useState(null);

    const [isProcessing, setIsProcessing] = useState(false);
    const [sandboxOrder, setSandboxOrder] = useState(null);

    // Direct UPI / Bank proof states
    const [utrNumber, setUtrNumber] = useState('');
    const [screenshot, setScreenshot] = useState(null);
    const [preview, setPreview] = useState(null);
    const [copiedText, setCopiedText] = useState('');
    const [toast, setToast] = useState({ show: false, message: '', isError: false });

    const device = useMemo(() => {
        const ua = navigator.userAgent || '';
        const isAndroid = /android/i.test(ua);
        const isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        return { isAndroid, isIOS, isMobile: isAndroid || isIOS };
    }, []);

    const triggerToast = (message, isError = false) => {
        setToast({ show: true, message, isError });
        setTimeout(() => setToast({ show: false, message: '', isError: false }), 3200);
    };

    useEffect(() => {
        const init = async () => {
            try {
                const [optRes, sumRes] = await Promise.all([
                    API.get('/fees/gateway/student-options'),
                    amount <= 0
                        ? API.get(feeType === 'Transport' ? '/fees/transport-summary' : '/fees/student-summary')
                        : Promise.resolve(null)
                ]);
                setOptions(optRes.data);
                if (sumRes?.data) {
                    setAmount(Number(sumRes.data.grandTotal) || 0);
                    setFullOutstanding(Number(sumRes.data.grandTotal) || 0);
                }
            } catch {
                triggerToast('Failed to load payment methods.', true);
            }
        };
        init();
    }, []);

    const resetChannel = () => {
        setSelectedChannel(null);
        setSelectedUpiAppId(null);
        setUtrNumber('');
        setScreenshot(null);
        setPreview(null);
    };

    const copyValue = (val, label) => {
        navigator.clipboard?.writeText(val);
        setCopiedText(label);
        setTimeout(() => setCopiedText(''), 1800);
    };

    // 1. INSTANT ICICI EAZYPAY LAUNCH
    const handleLaunchEazypay = async () => {
        setIsProcessing(true);
        try {
            const { data } = await API.post('/fees/eazypay/initiate', {
                amount,
                feeType,
                fullOutstanding,
                paymentNote
            });

            if (data.mode === 'SANDBOX') {
                setSandboxOrder(data);
                setIsProcessing(false);
                return;
            }

            if (data.paymentUrl) {
                window.location.href = data.paymentUrl;
            } else {
                throw new Error('Payment URL missing');
            }
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Unable to launch Eazypay.', true);
            setIsProcessing(false);
        }
    };

    const handleSandboxComplete = async (simulateSuccess) => {
        if (!sandboxOrder) return;
        setIsProcessing(true);
        try {
            const { data } = await API.post('/fees/eazypay/sandbox-complete', {
                orderRef: sandboxOrder.orderRef,
                simulateSuccess
            });
            const target = feeType === 'Transport' ? '/student/transport-fees' : '/student/fees';
            if (data.success) {
                navigate(`${target}?payment=success&feeId=${data.feeId}&txn=${data.txnId}`, { replace: true });
            } else {
                setSandboxOrder(null);
                setIsProcessing(false);
                triggerToast('Test payment cancelled.', true);
            }
        } catch {
            setIsProcessing(false);
            triggerToast('Sandbox error.', true);
        }
    };

    // 2. DIRECT UPI / BANK PROOF SUBMIT
    const handleManualSubmit = async () => {
        if (!screenshot && !utrNumber.trim()) {
            return triggerToast('Enter 12-digit UTR / Ref No. or upload payment screenshot!', true);
        }

        setIsProcessing(true);
        try {
            const fd = new FormData();
            if (screenshot) fd.append('screenshot', screenshot);
            fd.append('amount', amount);
            fd.append('method', selectedChannel === 'bank' ? 'Bank Transfer' : 'UPI');
            fd.append('feeType', feeType);
            fd.append('utrNumber', utrNumber.trim());
            fd.append('paymentNote', paymentNote);

            await API.post('/fees/gateway/manual-submit', fd);
            triggerToast('Payment submitted! Pending quick verification. ✅');
            setTimeout(() => {
                navigate(feeType === 'Transport' ? '/student/transport-fees' : '/student/fees', { replace: true });
            }, 1400);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Submission failed.', true);
            setIsProcessing(false);
        }
    };

    if (!options) return <Loader />;

    // NPCI-compliant UPI query (keeps '@' raw in pa= so every UPI app accepts the QR & link)
    const cleanUpiId = (options.upiId || '').trim();
    const cleanMerchant = (options.merchantName || options.schoolName || 'School').trim();
    const upiQuery = cleanUpiId
        ? `pa=${cleanUpiId}&pn=${encodeURIComponent(cleanMerchant)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`${feeType} Fee`)}`
        : '';
    const upiQrPayload = upiQuery ? `upi://pay?${upiQuery}` : '';

    const selectedUpiApp = WEB_UPI_APPS.find((a) => a.id === selectedUpiAppId) || null;
    const getMobileUpiHref = () => {
        if (!upiQuery || !selectedUpiApp) return '';
        if (device.isAndroid && selectedUpiApp.pkg) {
            return `intent://pay?${upiQuery}#Intent;scheme=upi;package=${selectedUpiApp.pkg};end`;
        }
        if (device.isIOS) {
            return `${selectedUpiApp.iosScheme}?${upiQuery}`;
        }
        return upiQrPayload;
    };
    const mobileLaunchHref = getMobileUpiHref();

    const hasAnyMethod = options.eazypayEnabled || options.upiEnabled || options.bankEnabled;

    const renderProofSection = (label, placeholder, submitLabel) => (
        <div className="text-left space-y-3 pt-4 border-t border-slate-100">
            <label className="text-[11px] font-black uppercase text-slate-400 block">
                {label}
            </label>
            <input
                type="text"
                placeholder={placeholder}
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value)}
                className="w-full px-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-sm outline-none focus:border-[#42A5F5]"
            />

            {!preview ? (
                <label className="flex items-center justify-center gap-2 w-full p-4 border-2 border-dashed border-blue-200 rounded-2xl bg-blue-50/30 hover:bg-blue-50/60 cursor-pointer text-xs font-black text-[#42A5F5] transition-colors">
                    <Upload size={16} /> Upload Screenshot (Optional if UTR entered)
                    <input
                        type="file"
                        hidden
                        accept="image/*"
                        onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                                setScreenshot(f);
                                setPreview(URL.createObjectURL(f));
                            }
                        }}
                    />
                </label>
            ) : (
                <div className="relative">
                    <img src={preview} className="w-full h-36 object-contain rounded-2xl bg-slate-50 border" alt="Proof" />
                    <button
                        type="button"
                        onClick={() => { setPreview(null); setScreenshot(null); }}
                        className="absolute top-2 right-2 p-1.5 bg-rose-500 text-white rounded-full shadow"
                    >
                        <X size={14} />
                    </button>
                </div>
            )}

            <button
                type="button"
                disabled={isProcessing}
                onClick={handleManualSubmit}
                className="w-full py-4 rounded-2xl bg-[#42A5F5] hover:bg-blue-500 text-white font-black text-xs uppercase tracking-widest shadow-lg transition-all disabled:opacity-60"
            >
                {isProcessing ? 'Submitting...' : submitLabel}
            </button>
        </div>
    );

    return (
        <div className="fixed inset-0 z-40 min-h-screen bg-[#F4F7FB] text-slate-800 font-sans overflow-y-auto overscroll-none p-4 sm:p-6 pb-28">
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0, x: '-50%' }}
                        animate={{ y: 20, opacity: 1, x: '-50%' }}
                        exit={{ y: -80, opacity: 0, x: '-50%' }}
                        className={`fixed top-0 left-1/2 z-[9999] px-6 py-3.5 rounded-2xl text-white font-black text-xs shadow-2xl flex items-center gap-2 ${toast.isError ? 'bg-rose-500' : 'bg-emerald-500'}`}
                    >
                        {toast.isError ? <ShieldAlert size={16} /> : <CheckCircle2 size={16} />}
                        <span>{toast.message}</span>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="max-w-lg mx-auto pt-4 space-y-5">
                {/* Top Bar */}
                <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <button
                        type="button"
                        onClick={() => (selectedChannel ? resetChannel() : navigate(-1))}
                        className="p-2.5 bg-slate-50 hover:bg-blue-50 rounded-xl text-[#42A5F5] border border-slate-200 active:scale-90 transition-all"
                    >
                        <ArrowLeft size={20} />
                    </button>
                    <div className="text-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Paying {feeType} Fees</p>
                        <p className="text-xl font-black text-[#1E6FD9]">₹{amount.toLocaleString('en-IN')}</p>
                    </div>
                    <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
                        <ShieldCheck size={20} />
                    </div>
                </div>

                {/* SANDBOX SIMULATOR MODAL */}
                {sandboxOrder && (
                    <div className="bg-slate-900 text-white p-7 rounded-[2rem] shadow-2xl space-y-5 border border-slate-700 text-center">
                        <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-black uppercase">
                            ICICI Eazypay Sandbox Simulator
                        </span>
                        <h2 className="text-2xl font-black">₹{sandboxOrder.amount.toLocaleString('en-IN')}</h2>
                        <p className="text-xs text-slate-400 font-semibold">
                            Order Ref: {sandboxOrder.orderRef} • {sandboxOrder.schoolName}
                        </p>
                        <div className="grid grid-cols-2 gap-3 pt-2">
                            <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleSandboxComplete(false)}
                                className="py-3.5 rounded-2xl bg-rose-500/20 text-rose-300 border border-rose-500/40 font-black text-xs uppercase"
                            >
                                Simulate Failure
                            </button>
                            <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => handleSandboxComplete(true)}
                                className="py-3.5 rounded-2xl bg-emerald-500 text-white font-black text-xs uppercase shadow-lg"
                            >
                                {isProcessing ? 'Verifying...' : 'Pay & Auto-Verify ⚡'}
                            </button>
                        </div>
                    </div>
                )}

                {/* STEP 1: CHOOSE PAYMENT CHANNEL */}
                {!sandboxOrder && !selectedChannel && (
                    <div className="space-y-4">
                        {!hasAnyMethod && (
                            <div className="bg-white p-10 rounded-[2rem] border border-slate-200 text-center space-y-2">
                                <ShieldAlert size={42} className="mx-auto text-slate-300" />
                                <p className="text-sm font-black text-slate-700 uppercase">Online Payment Not Configured</p>
                                <p className="text-xs font-semibold text-slate-400">
                                    Please contact your school&apos;s Finance Office to enable Eazypay or UPI.
                                </p>
                            </div>
                        )}

                        {/* 1. ICICI EAZYPAY (INSTANT AUTO-VERIFIED) */}
                        {options.eazypayEnabled && (
                            <button
                                type="button"
                                disabled={isProcessing}
                                onClick={handleLaunchEazypay}
                                className="w-full p-6 bg-gradient-to-br from-[#42A5F5] to-[#1E6FD9] text-white rounded-[2rem] shadow-xl flex items-center justify-between gap-4 hover:brightness-105 active:scale-[0.98] transition-all text-left"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="p-3.5 bg-white/20 rounded-2xl"><Zap size={24} /></div>
                                    <div>
                                        <span className="px-2 py-0.5 rounded bg-emerald-400/25 text-emerald-100 text-[9px] font-black uppercase">
                                            Recommended • Instant Receipt
                                        </span>
                                        <p className="text-base font-black mt-1">Pay via ICICI Eazypay</p>
                                        <p className="text-xs text-blue-100 font-semibold">UPI, Debit/Credit Card &amp; NetBanking (No Screenshot)</p>
                                    </div>
                                </div>
                                <CreditCard size={22} className="shrink-0 opacity-85" />
                            </button>
                        )}

                        {/* 2. DIRECT UPI (DESKTOP QR-FIRST / MOBILE APP SELECTOR) */}
                        {options.upiEnabled && (
                            <button
                                type="button"
                                onClick={() => setSelectedChannel('upi')}
                                className="w-full p-6 bg-white rounded-[2rem] border border-slate-200 hover:border-[#42A5F5] shadow-sm flex items-center justify-between gap-4 active:scale-[0.98] transition-all text-left"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="p-3.5 bg-emerald-50 text-emerald-600 rounded-2xl">
                                        {device.isMobile ? <Smartphone size={24} /> : <QrCode size={24} />}
                                    </div>
                                    <div>
                                        <p className="text-base font-black text-slate-800">
                                            {device.isMobile ? 'Direct UPI App / QR' : 'Scan UPI QR Code'}
                                        </p>
                                        <p className="text-xs text-slate-400 font-semibold">
                                            {device.isMobile
                                                ? 'Pick PhonePe, GPay, Paytm directly + enter UTR'
                                                : 'Scan QR with GPay, PhonePe or Paytm + enter UTR'}
                                        </p>
                                    </div>
                                </div>
                                <span className="text-[10px] font-black uppercase text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg shrink-0">
                                    Zero Fee
                                </span>
                            </button>
                        )}

                        {/* 3. BANK TRANSFER (NEFT / IMPS) */}
                        {options.bankEnabled && options.bankDetails && (
                            <button
                                type="button"
                                onClick={() => setSelectedChannel('bank')}
                                className="w-full p-6 bg-white rounded-[2rem] border border-slate-200 hover:border-[#42A5F5] shadow-sm flex items-center justify-between gap-4 active:scale-[0.98] transition-all text-left"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="p-3.5 bg-indigo-50 text-indigo-600 rounded-2xl"><Landmark size={24} /></div>
                                    <div>
                                        <p className="text-base font-black text-slate-800">Bank Transfer (NEFT / IMPS)</p>
                                        <p className="text-xs text-slate-400 font-semibold">Transfer to school bank account &amp; submit UTR</p>
                                    </div>
                                </div>
                            </button>
                        )}
                    </div>
                )}

                {/* STEP 2A: DIRECT UPI (SMART DESKTOP vs MOBILE VIEW) */}
                {!sandboxOrder && selectedChannel === 'upi' && (
                    <div className="bg-white p-6 rounded-[2.2rem] border border-slate-200 shadow-lg space-y-5 text-center">
                        <div>
                            <h2 className="text-lg font-black text-slate-800">
                                {device.isMobile ? 'Direct UPI Payment' : 'Scan QR to Pay via UPI'}
                            </h2>
                            <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                {device.isMobile
                                    ? 'Choose your UPI app below to open it with the exact fee amount.'
                                    : 'Scan this QR using GPay, PhonePe, Paytm or any UPI app on your phone.'}
                            </p>
                        </div>

                        {/* MOBILE BROWSER ONLY: SELECTABLE UPI APPS + TARGETED LAUNCH */}
                        {device.isMobile && (
                            <div className="space-y-3 text-left">
                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                    Step 1: Choose Your UPI App
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {WEB_UPI_APPS.map((app) => {
                                        const active = selectedUpiAppId === app.id;
                                        return (
                                            <button
                                                key={app.id}
                                                type="button"
                                                onClick={() => setSelectedUpiAppId(app.id)}
                                                className={`px-3.5 py-2.5 rounded-xl text-xs font-black border transition-all flex items-center gap-1.5 ${
                                                    active
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-500 ring-2 ring-emerald-500/20'
                                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-400'
                                                }`}
                                            >
                                                {active && <CheckCircle2 size={14} className="text-emerald-600" />}
                                                {app.name}
                                            </button>
                                        );
                                    })}
                                </div>

                                {selectedUpiApp ? (
                                    <a
                                        href={mobileLaunchHref}
                                        className="w-full py-4 px-5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-black text-xs uppercase tracking-widest shadow-lg flex items-center justify-center gap-2 active:scale-95 transition-all"
                                    >
                                        <ExternalLink size={16} />
                                        Pay ₹{amount.toLocaleString('en-IN')} via {selectedUpiApp.name}
                                    </a>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => triggerToast('Please select a UPI app above first!', true)}
                                        className="w-full py-4 px-5 rounded-2xl bg-emerald-500/60 text-white font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2"
                                    >
                                        <Smartphone size={16} /> Select a UPI App Above to Pay
                                    </button>
                                )}
                            </div>
                        )}

                        {/* QR CODE + COPY UPI ID (PROMINENT ON DESKTOP, SECONDARY ON MOBILE) */}
                        <div className="bg-slate-50 p-5 rounded-3xl inline-flex flex-col items-center border border-slate-200 w-full max-w-xs mx-auto">
                            {!device.isMobile && (
                                <span className="px-3 py-1 mb-3 rounded-full bg-blue-50 text-[#1E6FD9] text-[10px] font-black uppercase tracking-wider">
                                    Amount Pre-Filled: ₹{amount.toLocaleString('en-IN')}
                                </span>
                            )}
                            <div className="bg-white p-3 rounded-2xl border border-slate-100 shadow-xs">
                                <QRCodeSVG value={upiQrPayload} size={device.isMobile ? 145 : 190} fgColor="#0f172a" />
                            </div>
                            <p className="text-[11px] font-bold text-slate-400 mt-3">
                                {cleanMerchant}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                                <span className="text-xs font-black text-slate-800">{cleanUpiId}</span>
                                <button
                                    type="button"
                                    onClick={() => copyValue(cleanUpiId, 'upi')}
                                    className="px-2 py-1 rounded-lg bg-blue-50 text-[10px] font-black text-[#1E6FD9] flex items-center gap-1"
                                >
                                    {copiedText === 'upi' ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                                </button>
                            </div>
                        </div>

                        {renderProofSection(
                            'Step 2: Enter 12-Digit UTR / Transaction Ref No.',
                            'e.g. 434512890321',
                            'Submit Payment Proof'
                        )}
                    </div>
                )}

                {/* STEP 2B: BANK ACCOUNT TRANSFER */}
                {!sandboxOrder && selectedChannel === 'bank' && options.bankDetails && (
                    <div className="bg-white p-6 rounded-[2.2rem] border border-slate-200 shadow-lg space-y-4">
                        <div>
                            <h2 className="text-lg font-black text-slate-800">School Bank Account Details</h2>
                            <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                Transfer ₹{amount.toLocaleString('en-IN')} via NEFT / IMPS / RTGS and submit the UTR below.
                            </p>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs font-bold">
                            <div className="flex justify-between gap-2">
                                <span className="text-slate-400">Account Holder</span>
                                <span className="text-slate-800 text-right">{options.bankDetails.accountHolder}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-slate-400">Bank Name</span>
                                <span className="text-slate-800 text-right">{options.bankDetails.bankName}</span>
                            </div>
                            <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-400">Account No.</span>
                                <button
                                    type="button"
                                    onClick={() => copyValue(options.bankDetails.accountNumber, 'acc')}
                                    className="text-[#1E6FD9] font-black flex items-center gap-1"
                                >
                                    {options.bankDetails.accountNumber} {copiedText === 'acc' ? <Check size={12} /> : <Copy size={12} />}
                                </button>
                            </div>
                            <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-400">IFSC Code</span>
                                <button
                                    type="button"
                                    onClick={() => copyValue(options.bankDetails.ifscCode, 'ifsc')}
                                    className="text-[#1E6FD9] font-black flex items-center gap-1"
                                >
                                    {options.bankDetails.ifscCode} {copiedText === 'ifsc' ? <Check size={12} /> : <Copy size={12} />}
                                </button>
                            </div>
                        </div>

                        {renderProofSection(
                            'Enter NEFT / IMPS / RTGS UTR Reference No.',
                            'e.g. N245260123456789',
                            'Submit Bank Transfer UTR'
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default PaymentMethods;