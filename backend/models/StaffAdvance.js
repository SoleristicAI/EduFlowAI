const mongoose = require('mongoose');

const staffAdvanceSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    session: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    date: { type: String, required: true },           // YYYY-MM-DD
    deductInMonth: { type: String, required: true },  // YYYY-MM (auto-cuts from this month's payroll)
    reason: { type: String, default: 'Salary Advance' },
    paymentMode: {
        type: String,
        enum: ['Cash', 'UPI', 'Bank Transfer', 'Cheque'],
        default: 'Cash'
    },
    status: {
        type: String,
        enum: ['Pending Approval', 'Active', 'Deducted', 'Cancelled'],
        default: 'Active'
    },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deductedPayrollId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payroll', default: null }
}, { timestamps: true });

module.exports = mongoose.model('StaffAdvance', staffAdvanceSchema);