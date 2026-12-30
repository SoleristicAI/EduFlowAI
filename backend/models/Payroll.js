const mongoose = require('mongoose');

const payrollSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    month: { type: String, required: true, index: true }, // YYYY-MM
    session: { type: String, required: true },
    payslipNumber: { type: String, default: '' },

    baseSalary: { type: Number, required: true, default: 0 },
    workingDaysBasis: { type: Number, default: 26 },
    perDayRate: { type: Number, default: 0 },

    attendanceBreakdown: {
        present: { type: Number, default: 0 },
        late: { type: Number, default: 0 },
        halfDay: { type: Number, default: 0 },
        absent: { type: Number, default: 0 },
        paidLeave: { type: Number, default: 0 },
        unpaidLeave: { type: Number, default: 0 },
        allowedPaidLeaves: { type: Number, default: 1 },
        latePenaltyHalfDays: { type: Number, default: 0 },
        effectiveAbsentDays: { type: Number, default: 0 }
    },

    earnings: {
        baseSalary: { type: Number, default: 0 },
        bonus: { type: Number, default: 0 },
        bonusNote: { type: String, default: '' }
    },

    deductions: {
        attendanceDeduction: { type: Number, default: 0 },
        advanceDeduction: { type: Number, default: 0 },
        transportDeduction: { type: Number, default: 0 },
        transportDeductionNote: { type: String, default: '' },
        otherDeduction: { type: Number, default: 0 },
        otherDeductionNote: { type: String, default: '' },
        advanceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'StaffAdvance' }]
    },

    netPayable: { type: Number, required: true, default: 0 },

    status: {
        type: String,
        enum: ['Draft', 'Pending Approval', 'Approved', 'Paid'],
        default: 'Draft'
    },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    submittedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    approvalNote: { type: String, default: '' },

    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    paidAt: { type: Date, default: null },
    paymentMode: {
        type: String,
        enum: ['Cash', 'UPI', 'Bank Transfer', 'Cheque', ''],
        default: ''
    },
    transactionRef: { type: String, default: '' }
}, { timestamps: true });

payrollSchema.index({ schoolId: 1, staffId: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('Payroll', payrollSchema);