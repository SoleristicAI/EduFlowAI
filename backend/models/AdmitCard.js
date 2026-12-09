const mongoose = require('mongoose');

const admitCardSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    datesheetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Datesheet', required: true },
    batch: { type: String, required: true, trim: true },
    examType: { type: String, required: true, trim: true },
    instructions: { type: [String], default: [] },

    // Fee Dues Hold & Per-Student Overrides
    blockFeeDefaulters: { type: Boolean, default: false },
    exemptStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // Fee due ignored / allowed
    heldStudents: [{
        studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: { type: String, default: 'Contact Administration / Accounts Office' }
    }],

    publishedAt: { type: Date, default: Date.now },
    session: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('AdmitCard', admitCardSchema);