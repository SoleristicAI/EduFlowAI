const mongoose = require('mongoose');

const feeSessionArchiveSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    session: { type: String, required: true }, // e.g., "2026-2027"
    schoolName: { type: String, default: 'School Administration' },
    archivedAt: { type: Date, default: Date.now },

    overview: {
        totalExpected: { type: Number, default: 0 },
        totalCollected: { type: Number, default: 0 },
        totalPending: { type: Number, default: 0 },
        academicCollected: { type: Number, default: 0 },
        transportCollected: { type: Number, default: 0 },
        academicPending: { type: Number, default: 0 },
        transportPending: { type: Number, default: 0 },
        todayCollection: { type: Number, default: 0 },
        defaulterCount: { type: Number, default: 0 },
        totalActiveStudents: { type: Number, default: 0 }
    },

    defaulters: { type: Array, default: [] },
    classHealth: { type: Array, default: [] },
    recentTransactions: { type: Array, default: [] },
    feeStructures: { type: Array, default: [] }
}, { timestamps: true });

// Ek school ka ek session sirf ek hi baar archive hoga
feeSessionArchiveSchema.index({ schoolId: 1, session: 1 }, { unique: true });

module.exports = mongoose.model('FeeSessionArchive', feeSessionArchiveSchema);