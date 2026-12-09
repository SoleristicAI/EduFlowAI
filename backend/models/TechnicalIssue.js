const mongoose = require('mongoose');

const technicalIssueSchema = new mongoose.Schema({
    ticketCode: {
        type: String,
        default: () => `TKT-${Math.floor(100000 + Math.random() * 900000)}`
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School' },
    issueType: { type: String, required: true, trim: true },
    priority: {
        type: String,
        enum: ['Low', 'Medium', 'High', 'Critical'],
        default: 'Medium'
    },
    platform: {
        type: String,
        enum: ['Web', 'Mobile App'],
        default: 'Web'
    },
    description: { type: String, trim: true, default: '' },
    screenshot: { type: String, default: null },
    status: {
        type: String,
        enum: ['Pending', 'Received', 'In Progress', 'Resolved'],
        default: 'Pending'
    },
    adminNote: { type: String, trim: true, default: '' },
    resolvedAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('TechnicalIssue', technicalIssueSchema);