const FeeConcession = require('../models/FeeConcession');

/**
 * Kisi bhi base fee par discount rule apply karta hai
 * Modes: 'NONE' | 'PERCENTAGE' | 'FIXED_DISCOUNT' | 'CUSTOM_AMOUNT'
 */
const applyConcession = (baseAmount, rule) => {
    const base = Math.max(0, Number(baseAmount) || 0);
    if (!rule || !rule.mode || rule.mode === 'NONE') {
        return { original: base, final: base, discount: 0, isApplied: false, mode: 'NONE', value: 0 };
    }

    const val = Math.max(0, Number(rule.value) || 0);
    let final = base;

    if (rule.mode === 'PERCENTAGE') {
        const clampedPct = Math.min(100, val);
        final = Math.max(0, Math.round(base - (base * clampedPct) / 100));
    } else if (rule.mode === 'FIXED_DISCOUNT') {
        final = Math.max(0, base - val);
    } else if (rule.mode === 'CUSTOM_AMOUNT') {
        final = Math.max(0, val);
    }

    const discount = Math.max(0, base - final);
    return {
        original: base,
        final,
        discount,
        isApplied: rule.mode !== 'NONE' && (final !== base || rule.mode === 'CUSTOM_AMOUNT'),
        mode: rule.mode,
        value: val
    };
};

// Single student ka concession lao (StudentFees / StudentLedger / TransportLedger ke liye)
const getStudentConcession = async (schoolId, studentId, session) => {
    if (!schoolId || !studentId || !session) return null;
    return FeeConcession.findOne({
        schoolId,
        student: studentId,
        session,
        isActive: true
    }).lean();
};

// Poore school ke active concessions ka Map (Admin Dashboard & Executive Engine ke liye — Zero N+1!)
const getSchoolConcessionMap = async (schoolId, session) => {
    if (!schoolId || !session) return {};
    const list = await FeeConcession.find({
        schoolId,
        session,
        isActive: true
    }).lean();

    const map = {};
    list.forEach(c => {
        if (c.student) map[c.student.toString()] = c;
    });
    return map;
};

// Frontend display ke liye clean summary object
const formatConcessionSummary = (concession, baseMonthly, baseOneTime, baseTransport = 0) => {
    if (!concession) return null;
    const m = applyConcession(baseMonthly, concession.monthlyAcademic);
    const o = applyConcession(baseOneTime, concession.oneTimeAcademic);
    const t = applyConcession(baseTransport, concession.transport);

    if (!m.isApplied && !o.isApplied && !t.isApplied) return null;

    return {
        _id: concession._id,
        category: concession.category,
        remarks: concession.remarks || '',
        grantedByName: concession.grantedByName || 'Administration',
        grantedByRole: concession.grantedByRole || 'admin',
        monthly: m,
        oneTime: o,
        transport: t
    };
};

module.exports = {
    applyConcession,
    getStudentConcession,
    getSchoolConcessionMap,
    formatConcessionSummary
};