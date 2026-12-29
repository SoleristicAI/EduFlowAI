const mongoose = require('mongoose');

const teachingPlanSchema = new mongoose.Schema(
    {
        schoolId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'School',
            required: true,
            index: true
        },
        session: {
            type: String,
            default: '2026-2027'
        },
        date: {
            type: String, // YYYY-MM-DD (IST)
            required: true,
            index: true
        },
        grade: {
            type: String,
            required: true
        },
        subject: {
            type: String,
            required: true
        },
        periodIndex: {
            type: Number,
            default: 0
        },
        startTime: {
            type: String,
            default: ''
        },
        endTime: {
            type: String,
            default: ''
        },
        room: {
            type: String,
            default: ''
        },
        teacherId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true
        },
        assignedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true
        },
        planType: {
            type: String,
            enum: ['New Topic', 'Exercise / Practice', 'Revision', 'Class Test', 'Lab / Activity', 'Doubt Clearing'],
            default: 'New Topic'
        },
        chapterName: {
            type: String,
            default: '',
            trim: true
        },
        targetTopic: {
            type: String,
            required: true,
            trim: true
        },
        instructions: {
            type: String,
            default: '',
            trim: true
        },
        homeworkSuggestion: {
            type: String,
            default: '',
            trim: true
        },
        status: {
            type: String,
            enum: ['Assigned', 'In Progress', 'Completed', 'Skipped'],
            default: 'Assigned'
        },
        completedAt: {
            type: Date,
            default: null
        },
        completedNote: {
            type: String,
            default: '',
            trim: true
        }
    },
    { timestamps: true }
);

teachingPlanSchema.index(
    { schoolId: 1, date: 1, grade: 1, periodIndex: 1, subject: 1 },
    { unique: true }
);

module.exports = mongoose.model('TeachingPlan', teachingPlanSchema);