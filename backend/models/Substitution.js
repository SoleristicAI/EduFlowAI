const mongoose = require('mongoose');

const substitutionSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    date: { type: String, required: true, index: true }, // YYYY-MM-DD
    session: { type: String, required: true },
    grade: { type: String, required: true },
    periodIndex: { type: Number, default: 0 },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    subject: { type: String, default: '' },
    room: { type: String, default: '' },
    absentTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    absentTeacherName: { type: String, default: '' },
    substituteTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    substituteTeacherName: { type: String, default: '' },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
        type: String,
        enum: ['Assigned', 'Acknowledged', 'Completed'],
        default: 'Assigned'
    },
    notes: { type: String, default: '' }
}, { timestamps: true });

substitutionSchema.index(
    { schoolId: 1, date: 1, grade: 1, startTime: 1 },
    { unique: true }
);

module.exports = mongoose.model('Substitution', substitutionSchema);