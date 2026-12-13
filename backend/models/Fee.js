const mongoose = require('mongoose');

const feeSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amountPaid: { type: Number, required: true },
    date: { type: Date, default: Date.now },
    month: { type: String, required: true },
    year: { type: Number, required: true },
    session: { type: String },
    paymentMode: {
        type: String,
        required: true,
        enum: [
            'Cash', 'Bank Transfer', 'Cheque', 'Online',
            'PhonePe', 'Google Pay', 'Paytm', 'UPI',
            'Eazypay', 'Card', 'NetBanking'
        ],
        default: 'Cash'
    },
    paymentScreenshot: { type: String },
    status: { type: String, enum: ['Pending', 'Verified', 'Rejected'], default: 'Verified' },
    penaltyAmount: { type: Number, default: 0 },

    // Payment Gateway & Auto-Verification Tracking
    gateway: { type: String, enum: ['Manual', 'Eazypay', 'UPI', 'Bank'], default: 'Manual' },
    orderRef: { type: String, sparse: true, unique: true },
    gatewayTxnId: { type: String },
    gatewayResponseCode: { type: String },
    utrNumber: { type: String },
    verifiedBy: { type: String, default: 'Finance-Manual' },

    feeType: { type: String, enum: ['Academic', 'Transport'], default: 'Academic' },
    feeCategory: { type: String },
    remarks: { type: String },

    // Immutable Snapshots (Receipt hamesha exact rahe)
    recordedGrade: { type: String },
    recordedEnrollmentNo: { type: String },
    recordedRoute: { type: String },
    recordedStop: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('Fee', feeSchema);