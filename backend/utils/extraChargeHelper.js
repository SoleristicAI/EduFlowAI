const mongoose = require('mongoose');
const ExtraCharge = require('../models/ExtraCharge');

// Single student ke saare active extra charges / fines lao
const getStudentExtraCharges = async (schoolId, studentId, session) => {
    if (!schoolId || !studentId || !session) {
        return { totalExtra: 0, items: [] };
    }

    const items = await ExtraCharge.find({
        schoolId,
        student: studentId,
        session,
        isActive: true
    }).sort({ appliedDate: -1, createdAt: -1 }).lean();

    const totalExtra = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

    return {
        totalExtra,
        items: items.map(item => ({
            _id: item._id,
            batchId: item.batchId,
            title: item.title,
            category: item.category,
            amount: Number(item.amount) || 0,
            reason: item.reason || '',
            appliedDate: item.appliedDate || item.createdAt,
            addedByName: item.addedByName || 'Administration',
            addedByRole: item.addedByRole || 'admin'
        }))
    };
};

// Poore school ke students ka extra charges total Map (Admin Chart & Executive Engine ke liye — 1 single aggregate!)
const getSchoolExtraChargeMap = async (schoolId, session) => {
    if (!schoolId || !session) return {};

    const schoolObjId = typeof schoolId === 'string'
        ? new mongoose.Types.ObjectId(schoolId)
        : schoolId;

    const grouped = await ExtraCharge.aggregate([
        {
            $match: {
                schoolId: schoolObjId,
                session,
                isActive: true
            }
        },
        {
            $group: {
                _id: '$student',
                totalExtra: { $sum: '$amount' }
            }
        }
    ]);

    const map = {};
    grouped.forEach(g => {
        if (g._id) map[g._id.toString()] = Number(g.totalExtra) || 0;
    });
    return map;
};

module.exports = {
    getStudentExtraCharges,
    getSchoolExtraChargeMap
};