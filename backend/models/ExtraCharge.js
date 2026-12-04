const mongoose = require('mongoose');

const extraChargeSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    session: { type: String, required: true },
    
    // Bulk group tracking (taaki school/class-wise lagaye hue charge ek saath group dikhein)
    batchId: { type: String, required: true, index: true },
    targetScope: {
        type: String,
        enum: ['STUDENTS', 'CLASSES', 'SCHOOL'],
        default: 'STUDENTS'
    },
    targetLabel: { type: String, default: '' }, // e.g. "Whole School", "Class 9, Class 10", "2 Students (Class 8-A)"

    title: { type: String, required: true, trim: true }, // e.g. "ID Card Fee", "Discipline Fine"
    category: {
        type: String,
        enum: ['Fine / Penalty', 'ID Card', 'Assignment / Project', 'Trip / Event', 'Uniform / Books', 'Exam / Form', 'Miscellaneous'],
        default: 'Miscellaneous'
    },
    amount: { type: Number, required: true, min: 1 },
    reason: { type: String, trim: true, default: '' },
    appliedDate: { type: Date, default: Date.now },

    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    addedByName: { type: String, default: 'Administration' },
    addedByRole: { type: String, default: 'admin' },
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

extraChargeSchema.index({ schoolId: 1, student: 1, session: 1, isActive: 1 });

module.exports = mongoose.model('ExtraCharge', extraChargeSchema);