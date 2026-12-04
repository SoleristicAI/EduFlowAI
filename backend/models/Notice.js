const mongoose = require('mongoose');

const noticeSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true, trim: true },
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    authorRole: { type: String },

    // Granular Audience Targeting (100% backward compatible with old records)
    audience: {
        type: String,
        enum: [
            'all',               // Everyone on campus
            'teachers',          // All Staff (Teachers + Finance + Librarian + Transport Incharge)
            'specific_staff',    // Selected 1/2/3+ Staff members
            'drivers',           // All Bus Drivers
            'specific_drivers',  // Selected 1/2/3+ Bus Drivers
            'specific_grade',    // 1, Multiple, or All Classes
            'specific_students'  // Selected 1/2/3+ Individual Students
        ],
        default: 'all'
    },

    targetGrade: { type: mongoose.Schema.Types.Mixed, default: 'All' }, // String or Array of class names
    targetUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // Specific Students / Staff / Drivers
    targetSummary: { type: String, default: '' }, // Human-readable label for Notice Board

    category: {
        type: String,
        enum: ['General', 'Urgent', 'Exam', 'Event', 'Holiday', 'Transport', 'Library'],
        default: 'General'
    },
    viewedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
}, { timestamps: true });

noticeSchema.index({ schoolId: 1, createdAt: -1 });
noticeSchema.index({ schoolId: 1, audience: 1 });

module.exports = mongoose.model('Notice', noticeSchema);