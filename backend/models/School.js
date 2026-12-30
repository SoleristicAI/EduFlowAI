const mongoose = require('mongoose');

const schoolSchema = new mongoose.Schema({
    schoolName: { type: String, required: true },
    address: { type: String, required: true },
    pincode: { type: String, default: '' },
    district: { type: String, default: '' },
    state: { type: String, default: '' },
    affiliationNo: { type: String, required: true, unique: true },
    udiseCode: { type: String, default: '' },
    board: { type: String, default: 'CBSE' },
    schoolContact: { type: String, default: '' },
    establishedYear: { type: String, default: '' },
    website: { type: String, default: '' },
    logo: { type: String },
    // 🔥 PREMIUM FEATURE FLAGS 🔥
    hasTransportFeature: { type: Boolean, default: false },
    hasLibraryFeature: { type: Boolean, default: false }, // 🔥 LIBRARY MODULE FLAG
    librarySettings: {
        defaultDueDays: { type: Number, default: 7 },
        finePerDay: { type: Number, default: 5 }
    },
    hasStandardFeatures: { type: Boolean, default: true },
    adminDetails: {
        fullName: String,
        mobile: String,
        email: { type: String, unique: true },
        registeredEmail: { type: String, trim: true, lowercase: true, default: '' },
        designation: { type: String, default: 'Principal' }
    },
    subscription: {
        monthlyFee: { type: Number, default: 0 },
        totalPaid: { type: Number, default: 0 },
        status: { type: String, enum: ['Active', 'Terminated'], default: 'Active' },
        onboardingDate: { type: Date, default: Date.now },

        // --- DAY 73: AUTOMATED BILLING FIELDS ---
        lastPaymentDate: { type: Date, default: Date.now },
        nextPaymentDate: {
            type: Date,
            default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // Default: 30 days from now
        },
        hasPaidAdvance: { type: Boolean, default: false }
    },
    activeSession: {
        type: String,
        default: () => {
            const year = new Date().getFullYear();
            return `${year}-${year + 1}`;
        }
    },
    sessionStartDate: { type: Date },
    upgradedClasses: { type: [String], default: [] },
   transportExemptMonths: [{
        monthIndex: { type: Number, required: true },
        year: { type: Number, required: true },
        createdAt: { type: Date, default: Date.now }
    }],
    // --- DAY 95: PENALTY CONFIGURATION ---
    // School.js mein penaltySettings wala part update karo
    penaltySettings: {
       dailyRate: { type: Number, default: 0 },
       isActive: { type: Boolean, default: false },
       activatedAt: { type: Date },
       lastAutoOffMonth: { type: Number } // <--- YE NAYI FIELD ADD KARO (Month track karne ke liye)
   },

    paymentSettings: {
        // 1. ICICI Eazypay (Automated Gateway)
        eazypay: {
            isEnabled: { type: Boolean, default: false },
            mode: { type: String, enum: ['SANDBOX', 'UAT', 'LIVE'], default: 'LIVE' },
            merchantId: { type: String, default: '' },
            submerchantId: { type: String, default: '45' },
            aesKeyEncrypted: { type: String, default: '' }, // AES-256 encrypted at rest
            hasAesKey: { type: Boolean, default: false }
        },
        // 2. Direct UPI (Backup / Zero-MDR)
        upiId: { type: String, default: '' },
        merchantName: { type: String, default: '' },
        isActive: { type: Boolean, default: false },
        // 3. Direct Bank Transfer (Optional NEFT/IMPS)
        bankDetails: {
            isEnabled: { type: Boolean, default: false },
            accountHolder: { type: String, default: '' },
            bankName: { type: String, default: '' },
            accountNumber: { type: String, default: '' },
            ifscCode: { type: String, default: '' }
        },
        // 4. Parent Flexible / Partial Payment Rules
        allowPartialPayment: { type: Boolean, default: true },
        minPartialAmount: { type: Number, default: 500 }
    },

    // 🔥 STAFF ATTENDANCE, QR & PAYROLL RULES 🔥
    staffSettings: {
        checkInCutOff: { type: String, default: '08:15' },    // IST HH:mm — iske baad Late
        halfDayCutOff: { type: String, default: '10:30' },    // IST HH:mm — iske baad Half-Day
        qrSecret: { type: String, default: '' },              // Auto-generated per school for rotating QR
        lateToHalfDayRatio: { type: Number, default: 3 },     // e.g. 3 Late = 1 Half-Day deduction
        paidLeavesPerMonth: { type: Number, default: 1 },     // Free CL/SL per month
        workingDaysPerMonth: { type: Number, default: 26 }    // Salary per-day divisor
    },

    // 🔥 TRANSPORT POLICY & HARDWARE GPS CONFIG 🔥
    transportSettings: {
        staffTransportMode: { type: String, enum: ['FREE', 'PAID'], default: 'FREE' },
        approachingRadiusMeters: { type: Number, default: 1200 }, // ~4-5 mins before stop
        hardwareGpsWebhookKey: { type: String, default: '' }
    },

    isDeleted: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('School', schoolSchema);