const mongoose = require('mongoose');

const staffAttendanceSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    date: { type: String, required: true, index: true }, // YYYY-MM-DD (IST)
    session: { type: String, required: true },
    status: {
        type: String,
        enum: ['Present', 'Late', 'Half-Day', 'Absent', 'Paid Leave', 'Unpaid Leave'],
        default: 'Present'
    },
    checkInTime: { type: Date, default: null },
    checkOutTime: { type: Date, default: null },
    markedVia: {
        type: String,
        enum: ['Manual', 'QR', 'LeaveAuto'],
        default: 'Manual'
    },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    remarks: { type: String, default: '' }
}, { timestamps: true });

staffAttendanceSchema.index({ schoolId: 1, staffId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('StaffAttendance', staffAttendanceSchema);