const mongoose = require('mongoose');

const discountRuleSchema = new mongoose.Schema({
    mode: {
        type: String,
        enum: ['NONE', 'PERCENTAGE', 'FIXED_DISCOUNT', 'CUSTOM_AMOUNT'],
        default: 'NONE'
    },
    value: { type: Number, default: 0, min: 0 }
}, { _id: false });

const feeConcessionSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    session: { type: String, required: true },

    category: {
        type: String,
        enum: ['Scholarship', 'Sibling Discount', 'Staff Ward', 'Financial Aid', 'Merit Award', 'Custom Negotiated', 'Other'],
        default: 'Scholarship'
    },
    remarks: { type: String, trim: true, default: '' },

    // Teeno fee heads ke liye alag-alag flexible rules
    monthlyAcademic: { type: discountRuleSchema, default: () => ({ mode: 'NONE', value: 0 }) },
    oneTimeAcademic: { type: discountRuleSchema, default: () => ({ mode: 'NONE', value: 0 }) },
    transport: { type: discountRuleSchema, default: () => ({ mode: 'NONE', value: 0 }) },

    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    grantedByName: { type: String, default: 'Admin' },
    grantedByRole: { type: String, default: 'admin' },
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

// Ek session mein ek bacche ka ek hi active concession record
feeConcessionSchema.index({ schoolId: 1, student: 1, session: 1 }, { unique: true });

module.exports = mongoose.model('FeeConcession', feeConcessionSchema);