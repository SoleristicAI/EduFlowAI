const mongoose = require('mongoose');

const teacherCustomPlanSchema = new mongoose.Schema(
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
        title: {
            type: String,
            required: true,
            trim: true
        },
        planScope: {
            type: String,
            enum: ['Daily', 'Weekly', 'Monthly', 'Unit / Chapter', 'Exam Prep', 'General'],
            default: 'Weekly'
        },
        grade: {
            type: String,
            default: '',
            trim: true
        },
        subject: {
            type: String,
            default: '',
            trim: true
        },
        validFrom: {
            type: String, // YYYY-MM-DD (Optional)
            default: ''
        },
        validTo: {
            type: String, // YYYY-MM-DD (Optional)
            default: ''
        },
        description: {
            type: String,
            default: '',
            trim: true
        },
        attachmentUrl: {
            type: String,
            default: ''
        },
        attachmentName: {
            type: String,
            default: ''
        },
        attachmentType: {
            type: String, // 'pdf' | 'image' | 'doc' | ''
            default: ''
        },
        status: {
            type: String,
            enum: ['Assigned', 'In Progress', 'Completed'],
            default: 'Assigned'
        },
        teacherNote: {
            type: String,
            default: '',
            trim: true
        },
        completedAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

teacherCustomPlanSchema.index({ schoolId: 1, teacherId: 1, createdAt: -1 });

module.exports = mongoose.model('TeacherCustomPlan', teacherCustomPlanSchema);