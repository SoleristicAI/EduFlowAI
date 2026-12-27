const mongoose = require('mongoose');

const staffLeaveSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    session: { type: String, required: true },
    leaveType: {
        type: String,
        enum: ['Casual Leave', 'Sick Leave', 'Emergency', 'Half Day', 'Unpaid'],
        default: 'Casual Leave'
    },
    isPaid: { type: Boolean, default: true },
    fromDate: { type: String, required: true }, // YYYY-MM-DD
    toDate: { type: String, required: true },   // YYYY-MM-DD
    totalDays: { type: Number, default: 1 },
    reason: { type: String, required: true },
    status: {
        type: String,
        enum: ['Pending', 'Approved', 'Rejected'],
        default: 'Pending'
    },
    // Self-Edit Lock: Coordinator/Finance ki apni leave sirf Admin approve kar sakta hai
    requiresAdminApproval: { type: Boolean, default: false },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewNote: { type: String, default: '' },
    reviewedAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('StaffLeave', staffLeaveSchema);