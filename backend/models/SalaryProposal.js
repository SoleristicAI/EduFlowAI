const mongoose = require('mongoose');

const salaryProposalSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    proposalType: {
        type: String,
        enum: ['BaseSalaryChange', 'Bonus', 'Deduction'],
        required: true
    },
    currentSalary: { type: Number, default: 0 },
    proposedSalary: { type: Number, default: 0 },     // Used for BaseSalaryChange
    adjustmentAmount: { type: Number, default: 0 },   // Used for Bonus / Deduction
    targetMonth: { type: String, default: '' },       // YYYY-MM for Bonus / Deduction
    reason: { type: String, required: true },
    isSelfProposal: { type: Boolean, default: false },
    proposedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
        type: String,
        enum: ['Pending', 'Approved', 'Rejected'],
        default: 'Pending'
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewNote: { type: String, default: '' },
    reviewedAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('SalaryProposal', salaryProposalSchema);