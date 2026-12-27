const mongoose = require('mongoose');

const teachingLogSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    session: { type: String, required: true },
    date: { type: String, required: true, index: true }, // YYYY-MM-DD (IST)
    grade: { type: String, required: true },
    subject: { type: String, required: true },
    periodIndex: { type: Number, default: 0 },
    startTime: { type: String, default: '' },
    endTime: { type: String, default: '' },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    entryMode: {
        type: String,
        enum: ['Self', 'CoordinatorRegister'],
        default: 'Self'
    },
    chapterName: { type: String, default: '' },
    topicTaught: { type: String, required: true },
    teachingStatus: {
        type: String,
        enum: ['Started', 'Ongoing', 'Completed', 'Revision'],
        default: 'Ongoing'
    },
    homeworkText: { type: String, default: '' },
    homeworkSynced: { type: Boolean, default: false },
    homeworkId: { type: mongoose.Schema.Types.ObjectId, ref: 'Homework', default: null },
    remarks: { type: String, default: '' },
    isVerified: { type: Boolean, default: false },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    reviewNote: { type: String, default: '' }
}, { timestamps: true });

teachingLogSchema.index({ schoolId: 1, date: 1, grade: 1, subject: 1, startTime: 1 });

module.exports = mongoose.model('TeachingLog', teachingLogSchema);