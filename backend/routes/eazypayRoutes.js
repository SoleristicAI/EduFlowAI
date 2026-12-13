const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const School = require('../models/School');
const Fee = require('../models/Fee');
const User = require('../models/User');
const { protect } = require('../middleware/authMiddleware');
const {
    encryptSecretForDB,
    decryptSecretFromDB,
    buildEazypayUrl,
    verifyEazypaySignature
} = require('../utils/eazypayCrypto');

const financeOrAdmin = (req, res, next) => {
    if (['finance', 'admin', 'superadmin'].includes(req.user?.role)) return next();
    return res.status(403).json({ message: 'Access Denied: Finance or Admin Clearance Required!' });
};

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'uploads/'),
    filename: (req, file, cb) => cb(null, `PAY_PROOF_${Date.now()}${path.extname(file.originalname)}`)
});
const upload = multer({ storage });

const isLocalRequest = (req) => {
    const host = String(req?.get?.('host') || '').toLowerCase();
    return host.includes('localhost') || host.includes('127.0.0.1');
};

const getServerBaseUrl = (req) => {
    if (process.env.BACKEND_PUBLIC_URL) return process.env.BACKEND_PUBLIC_URL.replace(/\/$/, '');
    if (isLocalRequest(req)) return `http://${req.get('host')}`;
    return 'https://eduflowai-3a47.onrender.com';
};

const getFrontendBaseUrl = (req) => {
    if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL.replace(/\/$/, '');
    if (isLocalRequest(req)) return 'http://localhost:5173';
    return 'https://eduflowai.uk';
};

// 1. FINANCE/ADMIN: Fetch Complete Multi-Channel Gateway Config (AES Key Masked)
router.get('/gateway/config', protect, financeOrAdmin, async (req, res) => {
    try {
        const school = await School.findById(req.user.schoolId).select('schoolName paymentSettings').lean();
        const ps = school?.paymentSettings || {};

        res.json({
            schoolName: school?.schoolName || '',
            callbackUrl: `${getServerBaseUrl(req)}/api/fees/eazypay/callback`,
            eazypay: {
                isEnabled: Boolean(ps.eazypay?.isEnabled),
                mode: ps.eazypay?.mode || 'LIVE',
                merchantId: ps.eazypay?.merchantId || '',
                submerchantId: ps.eazypay?.submerchantId || '45',
                hasAesKey: Boolean(ps.eazypay?.aesKeyEncrypted || ps.eazypay?.hasAesKey)
            },
            upi: {
                isActive: Boolean(ps.isActive && ps.upiId),
                upiId: ps.upiId || '',
                merchantName: ps.merchantName || school?.schoolName || ''
            },
            bankDetails: {
                isEnabled: Boolean(ps.bankDetails?.isEnabled),
                accountHolder: ps.bankDetails?.accountHolder || '',
                bankName: ps.bankDetails?.bankName || '',
                accountNumber: ps.bankDetails?.accountNumber || '',
                ifscCode: ps.bankDetails?.ifscCode || ''
            },
            flexibleRules: {
                allowPartialPayment: ps.allowPartialPayment !== false,
                minPartialAmount: Number(ps.minPartialAmount) || 500
            }
        });
    } catch (error) {
        console.error('GATEWAY_CONFIG_GET_ERROR:', error);
        res.status(500).json({ message: 'Failed to load payment gateway config.' });
    }
});

// 2. FINANCE/ADMIN: Save Eazypay + UPI + Bank + Flexible Payment Settings
router.post('/gateway/config', protect, financeOrAdmin, async (req, res) => {
    try {
        const { eazypay, upi, bankDetails, flexibleRules } = req.body;
        const school = await School.findById(req.user.schoolId);
        if (!school) return res.status(404).json({ message: 'School not found!' });

        const currentPs = school.paymentSettings || {};
        const currentEazy = currentPs.eazypay || {};

        // Handle Eazypay AES Key safely (keep existing key if left blank during edit)
        let encryptedAesKey = currentEazy.aesKeyEncrypted || '';
        const incomingAesKey = String(eazypay?.aesKey || '').trim();

        if (incomingAesKey) {
            if (incomingAesKey.length !== 16) {
                return res.status(400).json({
                    message: 'ICICI Eazypay AES Encryption Key must be exactly 16 characters!'
                });
            }
            encryptedAesKey = encryptSecretForDB(incomingAesKey);
        }

        const eazyEnabled = Boolean(eazypay?.isEnabled);
        const eazyMode = ['SANDBOX', 'UAT', 'LIVE'].includes(eazypay?.mode) ? eazypay.mode : 'LIVE';
        const merchantId = String(eazypay?.merchantId || '').trim();
        const submerchantId = String(eazypay?.submerchantId || '45').trim() || '45';

        if (eazyEnabled && eazyMode !== 'SANDBOX') {
            if (!merchantId) {
                return res.status(400).json({ message: 'Eazypay Merchant ID (ICID) is required!' });
            }
            if (!encryptedAesKey) {
                return res.status(400).json({ message: '16-character Eazypay AES Key is required!' });
            }
        }

        const cleanUpiId = String(upi?.upiId || '').trim();
        const cleanMerchantName = String(upi?.merchantName || '').trim();

        school.paymentSettings = {
            eazypay: {
                isEnabled: eazyEnabled,
                mode: eazyMode,
                merchantId,
                submerchantId,
                aesKeyEncrypted: encryptedAesKey,
                hasAesKey: Boolean(encryptedAesKey)
            },
            upiId: cleanUpiId,
            merchantName: cleanMerchantName,
            isActive: Boolean(upi?.isActive && cleanUpiId),
            bankDetails: {
                isEnabled: Boolean(bankDetails?.isEnabled && bankDetails?.accountNumber),
                accountHolder: String(bankDetails?.accountHolder || '').trim(),
                bankName: String(bankDetails?.bankName || '').trim(),
                accountNumber: String(bankDetails?.accountNumber || '').trim(),
                ifscCode: String(bankDetails?.ifscCode || '').trim().toUpperCase()
            },
            allowPartialPayment: flexibleRules?.allowPartialPayment !== false,
            minPartialAmount: Math.max(1, Number(flexibleRules?.minPartialAmount) || 500)
        };

        await school.save();
        res.json({ success: true, message: 'School Payment Gateway & Flexible Rules Saved! ✅' });
    } catch (error) {
        console.error('GATEWAY_CONFIG_SAVE_ERROR:', error);
        res.status(500).json({ message: 'Failed to save payment gateway settings.' });
    }
});

// 3. STUDENT/PARENT: Safe Public Options (Never exposes AES Key)
router.get('/gateway/student-options', protect, async (req, res) => {
    try {
        const school = await School.findById(req.user.schoolId).select('schoolName paymentSettings').lean();
        const ps = school?.paymentSettings || {};

        res.json({
            schoolName: school?.schoolName || 'School Portal',
            eazypayEnabled: Boolean(ps.eazypay?.isEnabled),
            eazypayMode: ps.eazypay?.mode || 'LIVE',
            upiEnabled: Boolean(ps.upiId && ps.isActive !== false),
            upiId: ps.upiId || '',
            merchantName: ps.merchantName || school?.schoolName || '',
            bankEnabled: Boolean(ps.bankDetails?.isEnabled && ps.bankDetails?.accountNumber),
            bankDetails: ps.bankDetails?.isEnabled ? {
                accountHolder: ps.bankDetails.accountHolder,
                bankName: ps.bankDetails.bankName,
                accountNumber: ps.bankDetails.accountNumber,
                ifscCode: ps.bankDetails.ifscCode
            } : null,
            allowPartialPayment: ps.allowPartialPayment !== false,
            minPartialAmount: Number(ps.minPartialAmount) || 500
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to load payment options.' });
    }
});

// 4. STUDENT/PARENT: Initiate ICICI Eazypay Flexible Payment
router.post('/eazypay/initiate', protect, async (req, res) => {
    try {
        const { amount, feeType = 'Academic', paymentNote = '' } = req.body;
        const payAmount = Math.round(Number(amount));

        if (!payAmount || payAmount <= 0) {
            return res.status(400).json({ message: 'Please enter a valid payment amount! ⚠️' });
        }

        const [school, student] = await Promise.all([
            School.findById(req.user.schoolId).lean(),
            User.findById(req.user._id).populate('transportRoute').lean()
        ]);

        if (!school || !student) {
            return res.status(404).json({ message: 'Account not found.' });
        }

        const ps = school.paymentSettings || {};
        const eazy = ps.eazypay || {};
        if (!eazy.isEnabled) {
            return res.status(400).json({ message: 'ICICI Eazypay is not enabled by your school yet.' });
        }

        const minAllowed = Number(ps.minPartialAmount) || 500;
        if (ps.allowPartialPayment !== false && payAmount < minAllowed && Number(req.body.fullOutstanding || payAmount) >= minAllowed) {
            return res.status(400).json({ message: `Minimum payable amount is ₹${minAllowed}.` });
        }

        const isTransport = feeType === 'Transport';
        const orderRef = `EF${Date.now()}${Math.floor(100 + Math.random() * 900)}`;
        const now = new Date();
        const routeName = student.transportRoute?.routeName || null;
        const stopName = student.transportStop?.stopName || null;

        // Create Pending Payment Intent in Ledger
        const feeRecord = await Fee.create({
            schoolId: req.user.schoolId,
            student: req.user._id,
            amountPaid: payAmount,
            session: school.activeSession || '2026-2027',
            recordedGrade: student.grade,
            recordedEnrollmentNo: student.enrollmentNo,
            feeType: isTransport ? 'Transport' : 'Academic',
            recordedRoute: isTransport ? routeName : null,
            recordedStop: isTransport ? stopName : null,
            feeCategory: isTransport ? 'Transport Fee (Eazypay)' : (paymentNote || 'Academic Fee (Eazypay)'),
            remarks: `EAZYPAY_INITIATED | REF: ${orderRef}${paymentNote ? ` | ${paymentNote}` : ''}`,
            month: now.toLocaleString('default', { month: 'long' }),
            year: now.getFullYear(),
            paymentMode: 'Eazypay',
            gateway: 'Eazypay',
            orderRef,
            status: 'Pending',
            date: now
        });

        // SANDBOX TEST MODE (Lets school/developer test instant auto-verify before ICICI KYC completes)
        if (eazy.mode === 'SANDBOX') {
            return res.json({
                mode: 'SANDBOX',
                orderRef,
                feeId: feeRecord._id,
                amount: payAmount,
                schoolName: school.schoolName
            });
        }

        const plainAesKey = decryptSecretFromDB(eazy.aesKeyEncrypted);
        if (!plainAesKey || plainAesKey.length !== 16) {
            await Fee.findByIdAndUpdate(feeRecord._id, { status: 'Rejected', remarks: 'Invalid School AES Key' });
            return res.status(500).json({ message: 'School Eazypay AES key is misconfigured. Contact Finance Office.' });
        }

        const returnUrl = `${getServerBaseUrl(req)}/api/fees/eazypay/callback`;
        const cleanStudentName = String(student.name || 'Student').replace(/[^a-zA-Z0-9 ]/g, '').slice(0, 30);
        const optionalFields = `${cleanStudentName}|${student.enrollmentNo || 'NA'}|${student.grade || 'NA'}|${feeType}`;

        const paymentUrl = buildEazypayUrl({
            mode: eazy.mode,
            merchantId: eazy.merchantId,
            submerchantId: eazy.submerchantId || '45',
            aesKey: plainAesKey,
            orderRef,
            amount: payAmount,
            returnUrl,
            optionalFields
        });

        res.json({
            mode: eazy.mode,
            paymentUrl,
            orderRef,
            feeId: feeRecord._id
        });
    } catch (error) {
        console.error('EAZYPAY_INITIATE_ERROR:', error);
        res.status(500).json({ message: 'Failed to initiate Eazypay checkout.' });
    }
});

// 5. SANDBOX COMPLETE ROUTE (Only works when school's Eazypay mode === 'SANDBOX')
router.post('/eazypay/sandbox-complete', protect, async (req, res) => {
    try {
        const { orderRef, simulateSuccess = true } = req.body;
        const school = await School.findById(req.user.schoolId).select('paymentSettings').lean();
        if (school?.paymentSettings?.eazypay?.mode !== 'SANDBOX') {
            return res.status(403).json({ message: 'Sandbox completion disabled in Live/UAT mode.' });
        }

        const feeRecord = await Fee.findOne({ orderRef, student: req.user._id, schoolId: req.user.schoolId });
        if (!feeRecord) return res.status(404).json({ message: 'Transaction not found.' });

        if (!simulateSuccess) {
            feeRecord.status = 'Rejected';
            feeRecord.gatewayResponseCode = 'E001';
            feeRecord.remarks = `EAZYPAY_SANDBOX_FAILED | REF: ${orderRef}`;
            await feeRecord.save();
            return res.json({ success: false, message: 'Simulated payment cancelled.' });
        }

        feeRecord.status = 'Verified';
        feeRecord.gatewayTxnId = `EZP_TEST_${Date.now().toString().slice(-8)}`;
        feeRecord.gatewayResponseCode = 'E000';
        feeRecord.verifiedBy = 'Eazypay-Sandbox';
        feeRecord.remarks = `EAZYPAY SANDBOX VERIFIED | TXN: ${feeRecord.gatewayTxnId}`;
        await feeRecord.save();

        res.json({
            success: true,
            feeId: feeRecord._id,
            txnId: feeRecord.gatewayTxnId,
            message: 'Payment Auto-Verified! Receipt Ready. ✅'
        });
    } catch (error) {
        res.status(500).json({ message: 'Sandbox verification failed.' });
    }
});

// 6. ICICI EAZYPAY OFFICIAL CALLBACK (Handles both POST & GET returns from ICICI Bank)
const handleEazypayCallback = async (req, res) => {
    const frontendBase = getFrontendBaseUrl(req);
    try {
        const payload = { ...(req.query || {}), ...(req.body || {}) };
        const responseCode = String(payload['Response Code'] || payload.ResponseCode || '').trim().toUpperCase();
        const orderRef = String(payload['ReferenceNo'] || payload.ReferenceNo || '').trim();
        const uniqueRef = String(payload['Unique Ref Number'] || payload.UniqueRefNumber || '').trim();
        const payModeRaw = String(payload['Payment Mode'] || '').toUpperCase();

        if (!orderRef) {
            return res.redirect(`${frontendBase}/student/fees?payment=failed&reason=missing_ref`);
        }

        const feeRecord = await Fee.findOne({ orderRef });
        if (!feeRecord) {
            return res.redirect(`${frontendBase}/student/fees?payment=failed&reason=not_found`);
        }

        const targetPath = feeRecord.feeType === 'Transport' ? '/student/transport-fees' : '/student/fees';

        // Idempotency guard: already verified
        if (feeRecord.status === 'Verified') {
            return res.redirect(`${frontendBase}${targetPath}?payment=success&feeId=${feeRecord._id}`);
        }

        const school = await School.findById(feeRecord.schoolId).select('paymentSettings').lean();
        const plainAesKey = decryptSecretFromDB(school?.paymentSettings?.eazypay?.aesKeyEncrypted || '');

        const isSigValid = plainAesKey ? verifyEazypaySignature(payload, plainAesKey) : false;

        if (responseCode === 'E000' && isSigValid) {
            let mappedMode = 'Eazypay';
            if (payModeRaw.includes('UPI')) mappedMode = 'UPI';
            else if (payModeRaw.includes('CARD')) mappedMode = 'Card';
            else if (payModeRaw.includes('NET')) mappedMode = 'NetBanking';

            feeRecord.status = 'Verified';
            feeRecord.paymentMode = mappedMode;
            feeRecord.gatewayTxnId = uniqueRef || orderRef;
            feeRecord.gatewayResponseCode = responseCode;
            feeRecord.verifiedBy = 'Eazypay-Auto';
            feeRecord.remarks = `EAZYPAY AUTO-VERIFIED | BANK REF: ${uniqueRef || orderRef}`;
            await feeRecord.save();

            return res.redirect(`${frontendBase}${targetPath}?payment=success&feeId=${feeRecord._id}&txn=${encodeURIComponent(uniqueRef || orderRef)}`);
        }

        feeRecord.status = 'Rejected';
        feeRecord.gatewayResponseCode = responseCode || 'FAILED';
        feeRecord.remarks = `EAZYPAY FAILED (${responseCode || 'CANCELLED'})`;
        await feeRecord.save();

        return res.redirect(`${frontendBase}${targetPath}?payment=failed&code=${encodeURIComponent(responseCode || 'CANCELLED')}`);
    } catch (error) {
        console.error('EAZYPAY_CALLBACK_ERROR:', error);
        return res.redirect(`${frontendBase}/student/fees?payment=failed&reason=server_error`);
    }
};

router.post('/eazypay/callback', handleEazypayCallback);
router.get('/eazypay/callback', handleEazypayCallback);

// 7. UPGRADED DIRECT UPI / BANK FLEXIBLE PAYMENT SUBMIT (Supports UTR + Optional Screenshot)
router.post('/gateway/manual-submit', protect, upload.single('screenshot'), async (req, res) => {
    try {
        const { amount, method, feeType = 'Academic', utrNumber = '', paymentNote = '' } = req.body;
        const payAmount = Math.round(Number(amount));

        if (!payAmount || payAmount <= 0) {
            return res.status(400).json({ message: 'Invalid payment amount!' });
        }
        if (!req.file && !String(utrNumber).trim()) {
            return res.status(400).json({ message: 'Please enter 12-digit UTR / Ref No. or upload payment screenshot!' });
        }

        const [school, student] = await Promise.all([
            School.findById(req.user.schoolId).select('activeSession').lean(),
            User.findById(req.user._id).populate('transportRoute').lean()
        ]);

        const isTransport = feeType === 'Transport';
        const routeName = student?.transportRoute?.routeName || null;
        const stopName = student?.transportStop?.stopName || null;
        const cleanUtr = String(utrNumber || '').trim().toUpperCase();

        const created = await Fee.create({
            schoolId: req.user.schoolId,
            student: req.user._id,
            amountPaid: payAmount,
            session: school?.activeSession || '2026-2027',
            recordedGrade: student?.grade,
            recordedEnrollmentNo: student?.enrollmentNo,
            feeType: isTransport ? 'Transport' : 'Academic',
            recordedRoute: isTransport ? routeName : null,
            recordedStop: isTransport ? stopName : null,
            paymentScreenshot: req.file ? `/uploads/${req.file.filename}` : null,
            utrNumber: cleanUtr || null,
            paymentMode: method === 'Bank Transfer' ? 'Bank Transfer' : (method || 'UPI'),
            gateway: method === 'Bank Transfer' ? 'Bank' : 'UPI',
            feeCategory: isTransport ? 'Transport Monthly Fees' : (paymentNote || 'Flexible Fee Payment'),
            remarks: `${method || 'UPI'} PAYMENT${cleanUtr ? ` | UTR: ${cleanUtr}` : ''}${paymentNote ? ` | ${paymentNote}` : ''}`,
            month: new Date().toLocaleString('default', { month: 'long' }),
            year: new Date().getFullYear(),
            date: new Date(),
            status: 'Pending'
        });

        res.status(201).json({
            success: true,
            feeId: created._id,
            message: 'Payment proof submitted to Finance Office for quick approval! ✅'
        });
    } catch (error) {
        console.error('MANUAL_SUBMIT_ERROR:', error);
        res.status(500).json({ message: 'Submission failed. Please try again.' });
    }
});

// 8. FINANCE ACTIVITY FEED (Includes Eazypay Auto-Verified + Manual UTR/Screenshot)
router.get('/gateway/activity-feed', protect, financeOrAdmin, async (req, res) => {
    try {
        const school = await School.findById(req.user.schoolId).select('activeSession').lean();
        const targetSession = req.query.session || school?.activeSession || '2026-2027';
        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const onlineFilter = {
            schoolId: req.user.schoolId,
            ...sessionFilter,
            $or: [
                { gateway: { $in: ['Eazypay', 'UPI', 'Bank'] } },
                { paymentScreenshot: { $exists: true, $ne: null } },
                { utrNumber: { $exists: true, $ne: null } }
            ]
        };

        const [pending, resolved] = await Promise.all([
            Fee.find({ ...onlineFilter, status: 'Pending' })
                .populate('student', 'name enrollmentNo grade fatherName phone')
                .sort({ createdAt: -1 })
                .lean(),
            Fee.find({ ...onlineFilter, status: { $in: ['Verified', 'Rejected'] } })
                .populate('student', 'name enrollmentNo grade fatherName phone')
                .sort({ updatedAt: -1 })
                .limit(60)
                .lean()
        ]);

        const applySnapshot = (rows) => rows.map((doc) => {
            if (doc.student) {
                if (doc.recordedGrade) doc.student.grade = doc.recordedGrade;
                if (doc.recordedEnrollmentNo) doc.student.enrollmentNo = doc.recordedEnrollmentNo;
            }
            return doc;
        });

        res.json({
            pending: applySnapshot(pending),
            resolved: applySnapshot(resolved)
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to load payment activity feed.' });
    }
});

module.exports = router;