const mongoose = require('mongoose');

const feeStructureSchema = new mongoose.Schema({
    schoolId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'School',
        required: true
    },
    className: {
        type: String,
        required: true,
        trim: true
    },
    // Mixed type allows all 17 standard fee categories + any custom fields added by school finance staff
    fees: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, { timestamps: true, minimize: false });

// Ek school mein ek class ki ek hi structure honi chahiye
feeStructureSchema.index({ schoolId: 1, className: 1 }, { unique: true });

module.exports = mongoose.model('FeeStructure', feeStructureSchema);