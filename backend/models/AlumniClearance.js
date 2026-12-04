const mongoose = require('mongoose');

const alumniClearanceSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // Snapshot Identity (taaki kabhi change na ho)
    studentName: { type: String, default: '' },
    lastGrade: { type: String, default: '' },
    lastEnrollmentNo: { type: String, default: '' },
    phone: { type: String, default: '' },
    graduatedSession: { type: String, required: true },
    graduatedAt: { type: Date, default: Date.now },

    // Frozen Closing Dues Breakdown (Graduation ke exact time ka balance)
    closingAcademicDue: { type: Number, default: 0 },
    closingExtraDue: { type: Number, default: 0 },
    closingTransportDue: { type: Number, default: 0 },
    totalClosingDue: { type: Number, default: 0 },

    // Post-Graduation Recovery & Clearance Tracking
    totalRecovered: { type: Number, default: 0 },
    totalWaived: { type: Number, default: 0 },
    waiveReason: { type: String, default: '' },
    remainingDue: { type: Number, default: 0 },
    clearanceStatus: {
        type: String,
        enum: ['PENDING', 'CLEARED'],
        default: 'CLEARED'
    },
    clearedAt: { type: Date, default: null },

    recoveryPayments: [
        {
            feeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fee' },
            amount: { type: Number, required: true },
            paymentMode: { type: String, default: 'Cash' },
            remarks: { type: String, default: '' },
            date: { type: Date, default: Date.now },
            collectedByName: { type: String, default: 'Finance Office' },
            collectedByRole: { type: String, default: 'finance' }
        }
    ]
}, { timestamps: true });

alumniClearanceSchema.index({ schoolId: 1, student: 1 }, { unique: true });
alumniClearanceSchema.index({ schoolId: 1, clearanceStatus: 1 });

module.exports = mongoose.model('AlumniClearance', alumniClearanceSchema);