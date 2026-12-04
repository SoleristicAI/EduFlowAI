const User = require('../models/User');
const School = require('../models/School');
const FeeStructure = require('../models/FeeStructure');
const Fee = require('../models/Fee');
const FeeSessionArchive = require('../models/FeeSessionArchive');
const { applyConcession, getSchoolConcessionMap } = require('./concessionHelper');
const { getSchoolExtraChargeMap } = require('./extraChargeHelper');

// Helper: Extract monthly & one-time rates
const extractRates = (structure) => {
    let monthly = 0, oneTime = 0;
    if (structure && structure.fees) {
        Object.keys(structure.fees).forEach(k => {
            const item = structure.fees[k];
            if (item && !item.isNone && item.amount > 0) {
                if (item.billingCycle === 'monthly') monthly += Number(item.amount);
                else oneTime += Number(item.amount);
            }
        });
    }
    return { monthly, oneTime };
};

// Helper: Logical grade sort (Nursery -> LKG -> UKG -> 1..12)
const getGradeOrder = (g) => {
    const str = String(g).toUpperCase().trim();
    if (str.includes('NUR')) return -3;
    if (str.includes('LKG')) return -2;
    if (str.includes('UKG')) return -1;
    if (str.includes('PREP')) return 0;
    const match = str.match(/\d+/);
    return match ? parseInt(match[0], 10) : 999;
};

// Helper: School ke saare available sessions nikalo (Active + Archived + Purane Fees se)
const getAvailableSessions = async (schoolId, activeSession) => {
    const [archives, feeSessions, hasLegacyUntagged] = await Promise.all([
        FeeSessionArchive.find({ schoolId }).select('session').lean(),
        Fee.distinct('session', { schoolId, session: { $exists: true, $ne: null } }),
        Fee.exists({ schoolId, session: { $exists: false } })
    ]);

    const sessionSet = new Set();
    if (activeSession) sessionSet.add(activeSession);
    archives.forEach(a => a.session && sessionSet.add(a.session));
    feeSessions.forEach(s => s && sessionSet.add(s));
    if (hasLegacyUntagged) sessionSet.add('2026-2027');

    // Newest session sabse upar
    return Array.from(sessionSet).sort((a, b) => b.localeCompare(a));
};

// =========================================================================
// 🔥 CORE ENGINE: LIVE SESSION + FROZEN PAST SESSION ARCHIVE READER 🔥
// =========================================================================
const compileExecutiveOverview = async (schoolId, requestedSession = null) => {
    const schoolData = await School.findById(schoolId);
    const activeSession = schoolData?.activeSession || '2026-2027';
    const targetSession = requestedSession || activeSession;
    const isPastSession = targetSession !== activeSession;

    const availableSessions = await getAvailableSessions(schoolId, activeSession);

    // 🔥 1. AGAR PURANA SESSION MAANGA HAI, TOH PEHLE FROZEN ARCHIVE CHECK KARO 🔥
    if (isPastSession) {
        const frozenArchive = await FeeSessionArchive.findOne({ schoolId, session: targetSession }).lean();
        if (frozenArchive) {
            return {
                session: frozenArchive.session,
                activeSession,
                availableSessions,
                isActiveSession: false,
                isFrozenArchive: true,
                archivedAt: frozenArchive.archivedAt,
                schoolName: frozenArchive.schoolName || schoolData?.schoolName || 'School Administration',
                overview: frozenArchive.overview,
                defaulters: frozenArchive.defaulters,
                classHealth: frozenArchive.classHealth,
                recentTransactions: frozenArchive.recentTransactions,
                feeStructures: frozenArchive.feeStructures
            };
        }
    }

    // 🔥 2. LIVE CALCULATION (Ya purane un-archived session ka Time-Freeze fallback) 🔥
    const studentQuery = isPastSession
        ? { schoolId, role: 'student' } // Past session mein graduated/alumni students bhi check honge
        : { schoolId, role: 'student', status: { $nin: ['Left', 'Alumni'] } };

  const [students, allStructures, allVerifiedPayments, concessionMap, extraChargeMap] = await Promise.all([
        User.find(studentQuery).select(
            'name avatar grade enrollmentNo phone createdAt transportStop transportStartDate transportRoute academicHistory status'
        ),
        FeeStructure.find({ schoolId }),
        Fee.find({ schoolId, status: 'Verified' })
            .populate('student', 'name grade enrollmentNo')
            .sort({ date: -1 }),
        getSchoolConcessionMap(schoolId, targetSession),
        getSchoolExtraChargeMap(schoolId, targetSession)
    ]);

    const isLegacySessionActive = !isPastSession && targetSession !== '2026-2027';
    const exemptedMonths = schoolData?.transportExemptMonths || [];
    const calculationEndDate = (isPastSession && schoolData?.sessionStartDate)
        ? new Date(schoolData.sessionStartDate)
        : new Date();
    const todayStr = new Date().toDateString();

    const structureMap = {};
    allStructures.forEach(s => {
        if (s.className) structureMap[s.className.toLowerCase().trim()] = s;
    });

    const currentPaymentsByStudent = {};
    const legacyPaymentsByStudent = {};
    let academicCollected = 0;
    let transportCollected = 0;
    let todayCollection = 0;
    const recentTransactions = [];

    allVerifiedPayments.forEach(pay => {
        const isTargetPayment = targetSession === '2026-2027'
            ? (!pay.session || pay.session === '2026-2027')
            : (pay.session === targetSession);

        const isLegacyPayment = !pay.session || pay.session === '2026-2027';
        const amt = Number(pay.amountPaid) || 0;
        const stuId = pay.student?._id ? pay.student._id.toString() : (pay.student ? pay.student.toString() : null);

        if (isTargetPayment) {
            if (pay.feeType === 'Transport') transportCollected += amt;
            else academicCollected += amt;

            if (!isPastSession && pay.date && new Date(pay.date).toDateString() === todayStr) {
                todayCollection += amt;
            }

            if (recentTransactions.length < 100) {
                recentTransactions.push({
                    id: pay._id,
                    studentName: pay.student?.name || 'Unknown Student',
                    grade: pay.recordedGrade || pay.student?.grade || 'N/A',
                    enrollmentNo: pay.recordedEnrollmentNo || pay.student?.enrollmentNo || 'N/A',
                    amount: amt,
                    feeType: pay.feeType === 'Transport' ? 'Transport' : 'Academic',
                    category: pay.feeCategory || (pay.feeType === 'Transport' ? 'TRANSPORT FEE' : 'GENERAL FEE'),
                    paymentMode: pay.paymentMode || 'Cash',
                    month: pay.month,
                    year: pay.year,
                    date: pay.date || pay.createdAt
                });
            }

            if (stuId) {
                if (!currentPaymentsByStudent[stuId]) currentPaymentsByStudent[stuId] = [];
                currentPaymentsByStudent[stuId].push(pay);
            }
        }

        if (isLegacySessionActive && isLegacyPayment && stuId) {
            if (!legacyPaymentsByStudent[stuId]) legacyPaymentsByStudent[stuId] = [];
            legacyPaymentsByStudent[stuId].push(pay);
        }
    });

    const defaulters = [];
    const classHealthMap = {};
    let totalAcademicPending = 0;
    let totalExtraPending = 0;
    let totalTransportPending = 0;
    let totalSchoolExpected = 0;
    let activeStudentCount = 0;

    for (const student of students) {
        const joinDate = new Date(student.createdAt);

        // Agar past session reconstruct kar rahe hain aur baccha uske BAAD join hua tha, toh skip karo
        if (isPastSession && schoolData?.sessionStartDate && joinDate > new Date(schoolData.sessionStartDate)) {
            continue;
        }

        // Past session ke liye student ki us time ki class nikalo
        let rawGrade = student.grade;
        if (isPastSession) {
            const histEntry = (student.academicHistory || []).find(h => h.session === targetSession);
            if (histEntry?.gradePassed) {
                rawGrade = histEntry.gradePassed;
            } else if (rawGrade) {
                const nMatch = rawGrade.match(/\d+/);
                if (nMatch && parseInt(nMatch[0], 10) > 1) {
                    rawGrade = rawGrade.replace(nMatch[0], parseInt(nMatch[0], 10) - 1);
                }
            }
        }

        if (!rawGrade) continue;
        activeStudentCount += 1;

        const stuId = student._id.toString();
        const numericPart = rawGrade.match(/\d+/);
        const classMatch = numericPart ? `Class ${numericPart[0]}` : rawGrade;

        const structure = structureMap[classMatch.toLowerCase()] || structureMap[rawGrade.toLowerCase()];
        const { monthly: baseMonthlyUnit, oneTime: baseOneTimeFixed } = extractRates(structure);
        const stuConcession = concessionMap[stuId] || null;
        const monthlyUnit = applyConcession(baseMonthlyUnit, stuConcession?.monthlyAcademic).final;
        const oneTimeFixed = applyConcession(baseOneTimeFixed, stuConcession?.oneTimeAcademic).final;
        const extraChargesTotal = extraChargeMap[stuId] || 0;
        const effectiveOneTimeAndExtra = oneTimeFixed + extraChargesTotal;

        // --- A. ACADEMIC TIMELINE (createdAt) ---
        let effectiveStartDate = joinDate;
        let isLegacyStudent = false;

        if (!isPastSession && schoolData?.sessionStartDate) {
            const sStart = new Date(schoolData.sessionStartDate);
            if (joinDate < sStart) {
                effectiveStartDate = sStart;
                isLegacyStudent = true;
            }
        }

        let academicMonthsElapsed = 0;
        if (calculationEndDate >= effectiveStartDate) {
            academicMonthsElapsed = (calculationEndDate.getFullYear() - effectiveStartDate.getFullYear()) * 12 +
                (calculationEndDate.getMonth() - effectiveStartDate.getMonth());
            if (!isLegacyStudent) academicMonthsElapsed += 1;
        }
        academicMonthsElapsed = Math.max(0, Math.min(12, academicMonthsElapsed));

        // Academic Legacy Carry-Forward (Sirf active session mein)
        let academicCarryDues = 0;
        let academicCarryAdvance = 0;

        if (isLegacySessionActive) {
            const stuLegacyAll = legacyPaymentsByStudent[stuId] || [];
            const stuLegacyAcdPaid = stuLegacyAll
                .filter(p => p.feeType !== 'Transport')
                .reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

            let prevClassMatch = classMatch;
            let altPrevClassMatch = rawGrade;
            if (numericPart && parseInt(numericPart[0], 10) > 1) {
                const prevNum = parseInt(numericPart[0], 10) - 1;
                prevClassMatch = `Class ${prevNum}`;
                altPrevClassMatch = rawGrade.replace(numericPart[0], prevNum);
            }

            const legacyStructure = structureMap[prevClassMatch.toLowerCase()] || structureMap[altPrevClassMatch.toLowerCase()];
            if (legacyStructure) {
                const { monthly: legMonthly, oneTime: legOneTime } = extractRates(legacyStructure);
                const legacyEndDate = schoolData?.sessionStartDate
                    ? new Date(schoolData.sessionStartDate)
                    : new Date(calculationEndDate.getFullYear(), 3, 1);

                if (joinDate <= legacyEndDate) {
                    let legacyMonths = Math.max(1, (legacyEndDate.getFullYear() - joinDate.getFullYear()) * 12 + (legacyEndDate.getMonth() - joinDate.getMonth()) + 1);
                    if (legacyMonths > 12) legacyMonths = 12;

                    const legacyExpected = (legMonthly * legacyMonths) + legOneTime;
                    const legacyNet = legacyExpected - stuLegacyAcdPaid;
                    if (legacyNet > 0) academicCarryDues = legacyNet;
                    else if (legacyNet < 0) academicCarryAdvance = Math.abs(legacyNet);
                }
            }
        }

        // --- B. TRANSPORT TIMELINE (transportStartDate) ---
        const stuCurrPayments = currentPaymentsByStudent[stuId] || [];
        const paidAcademic = stuCurrPayments.filter(p => p.feeType !== 'Transport').reduce((s, p) => s + (Number(p.amountPaid) || 0), 0);
        const paidTransport = stuCurrPayments.filter(p => p.feeType === 'Transport').reduce((s, p) => s + (Number(p.amountPaid) || 0), 0);

        const baseTransportMonthly = student.transportStop?.price ? Number(student.transportStop.price) : 0;
        const transportMonthly = applyConcession(baseTransportMonthly, stuConcession?.transport).final;
        const isBusRemoved = !student.transportRoute;
        let finalTransportMonths = 0;
        let transportCarryDues = 0;
        let transportCarryAdvance = 0;

        let tJoinDate;
        if (student.transportStartDate) {
            tJoinDate = new Date(student.transportStartDate);
        } else {
            const sessionStart = schoolData?.sessionStartDate
                ? new Date(schoolData.sessionStartDate)
                : new Date(calculationEndDate.getFullYear(), 3, 1);
            tJoinDate = joinDate > sessionStart ? joinDate : sessionStart;
        }

        let tEffectiveStart = new Date(tJoinDate);
        if (tJoinDate.getDate() > 15) {
            tEffectiveStart.setMonth(tEffectiveStart.getMonth() + 1);
            tEffectiveStart.setDate(1);
        }

        let isTransportLegacy = false;
        if (!isPastSession && schoolData?.sessionStartDate) {
            const sStart = new Date(schoolData.sessionStartDate);
            if (tJoinDate < sStart) {
                tEffectiveStart = sStart;
                isTransportLegacy = true;
            }
        }

        const allowTransportCalc = isPastSession ? (paidTransport > 0) : !isBusRemoved;
        if (allowTransportCalc && calculationEndDate >= tEffectiveStart) {
            let tMonths = (calculationEndDate.getFullYear() - tEffectiveStart.getFullYear()) * 12 +
                (calculationEndDate.getMonth() - tEffectiveStart.getMonth());
            if (!isTransportLegacy) tMonths += 1;
            tMonths = Math.max(0, Math.min(12, tMonths));

            finalTransportMonths = tMonths;
            let tempDate = new Date(tEffectiveStart.getFullYear(), tEffectiveStart.getMonth(), 1);
            for (let i = 0; i < tMonths; i++) {
                if (exemptedMonths.some(ex => ex.monthIndex === tempDate.getMonth() && ex.year === tempDate.getFullYear())) {
                    finalTransportMonths--;
                }
                tempDate.setMonth(tempDate.getMonth() + 1);
            }
        }

        if (isTransportLegacy && isLegacySessionActive) {
            const stuLegacyTrPaid = (legacyPaymentsByStudent[stuId] || [])
                .filter(p => p.feeType === 'Transport')
                .reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

            const legacyEndDate = schoolData?.sessionStartDate
                ? new Date(schoolData.sessionStartDate)
                : new Date(calculationEndDate.getFullYear(), 3, 1);

            let legTMonths = Math.max(1, (legacyEndDate.getFullYear() - tJoinDate.getFullYear()) * 12 + (legacyEndDate.getMonth() - tJoinDate.getMonth()) + 1);
            if (legTMonths > 12) legTMonths = 12;
            if (tJoinDate > legacyEndDate) legTMonths = 0;

            const legTNet = (transportMonthly * legTMonths) - stuLegacyTrPaid;
            if (legTNet > 0) transportCarryDues = legTNet;
            else if (legTNet < 0) transportCarryAdvance = Math.abs(legTNet);
        }

        // --- C. SPLIT PAYMENTS & OUTSTANDING ---
        const targetMonthlyAcd = (monthlyUnit * academicMonthsElapsed) + academicCarryDues;
        const academicExpectedTotal = targetMonthlyAcd + effectiveOneTimeAndExtra;
        const combinedAcdPaid = paidAcademic + academicCarryAdvance;

        const remOneTime = Math.max(0, oneTimeFixed - combinedAcdPaid);
        const surplusAfterOneTime = Math.max(0, combinedAcdPaid - oneTimeFixed);

        const academicMonthlyPending = Math.max(0, targetMonthlyAcd - surplusAfterOneTime);
        const surplusAfterMonthly = Math.max(0, surplusAfterOneTime - targetMonthlyAcd);

        const extraChargesPending = Math.max(0, extraChargesTotal - surplusAfterMonthly);
        const academicPending = academicMonthlyPending + remOneTime;

        const transportExpectedTotal = (transportMonthly * finalTransportMonths) + transportCarryDues;
        const combinedTrPaid = paidTransport + transportCarryAdvance;
        let transportPending = Math.max(0, transportExpectedTotal - combinedTrPaid);

        if (!isPastSession && isBusRemoved && stuCurrPayments.some(p => p.feeType === 'Transport')) {
            transportPending = Math.max(0, transportCarryDues - paidTransport);
        }

        const totalPending = academicPending + extraChargesPending + transportPending;
        const studentExpected = academicExpectedTotal + transportExpectedTotal;
        const studentCollected = paidAcademic + paidTransport;

        totalAcademicPending += academicPending;
        totalExtraPending += extraChargesPending;
        totalTransportPending += transportPending;
        totalSchoolExpected += studentExpected;

        if (!classHealthMap[rawGrade]) {
            classHealthMap[rawGrade] = {
                className: rawGrade,
                totalStudents: 0,
                defaulterCount: 0,
                expected: 0,
                collected: 0,
                pending: 0
            };
        }
        classHealthMap[rawGrade].totalStudents += 1;
        classHealthMap[rawGrade].expected += studentExpected;
        classHealthMap[rawGrade].collected += studentCollected;
        classHealthMap[rawGrade].pending += totalPending;

        if (totalPending > 0) {
            classHealthMap[rawGrade].defaulterCount += 1;

            const unpaidAcademicMonths = (monthlyUnit > 0 && academicMonthlyPending > 0)
                ? Math.ceil(academicMonthlyPending / monthlyUnit)
                : 0;

            const unpaidTransportMonths = (transportPending > 0)
                ? (transportMonthly > 0 ? Math.ceil(transportPending / transportMonthly) : 1)
                : 0;

            const exactPendingMonths = Math.max(unpaidAcademicMonths, unpaidTransportMonths);

            let severity = 'LOW';
            if (exactPendingMonths >= 3) severity = 'HIGH';
            else if (exactPendingMonths === 2) severity = 'MEDIUM';

            defaulters.push({
                _id: student._id,
                name: student.name,
                avatar: student.avatar || 'https://cdn-icons-png.flaticon.com/512/149/149071.png',
                grade: rawGrade,
                enrollmentNo: student.enrollmentNo || 'N/A',
                phone: student.phone || '',
                academicPending,
                academicMonthlyPending,
                oneTimePending: remOneTime,
                extraChargesPending,
                transportPending,
                totalPending,
                pendingMonths: exactPendingMonths,
                severity
            });
        }
    }

    defaulters.sort((a, b) => b.totalPending - a.totalPending);

    const classHealth = Object.values(classHealthMap)
        .map(c => ({
            ...c,
            collectionRate: c.expected > 0 ? Math.min(100, Math.round((c.collected / c.expected) * 100)) : 100
        }))
        .sort((a, b) => getGradeOrder(a.className) - getGradeOrder(b.className));

    const formattedStructures = allStructures
        .map(st => {
            const monthly = [];
            const oneTime = [];
            let monthlyTotal = 0;
            let oneTimeTotal = 0;

            if (st.fees) {
                Object.keys(st.fees).forEach(key => {
                    const item = st.fees[key];
                    if (item && !item.isNone && item.amount > 0) {
                        const amount = Number(item.amount) || 0;
                        const label = key.replace(/([A-Z])/g, ' $1').trim().toUpperCase();
                        if (item.billingCycle === 'monthly') {
                            monthly.push({ label, amount });
                            monthlyTotal += amount;
                        } else {
                            oneTime.push({ label, amount });
                            oneTimeTotal += amount;
                        }
                    }
                });
            }

            return {
                _id: st._id,
                className: st.className,
                monthly,
                oneTime,
                monthlyTotal,
                oneTimeTotal
            };
        })
        .sort((a, b) => getGradeOrder(a.className) - getGradeOrder(b.className));

    const totalCollected = academicCollected + transportCollected;
    const totalPending = totalAcademicPending + totalExtraPending + totalTransportPending;

    return {
        session: targetSession,
        activeSession,
        availableSessions,
        isActiveSession: !isPastSession,
        isFrozenArchive: false,
        archivedAt: null,
        schoolName: schoolData?.schoolName || 'School Administration',
       overview: {
            totalExpected: totalSchoolExpected,
            totalCollected,
            totalPending,
            academicCollected,
            transportCollected,
            academicPending: totalAcademicPending,
            extraPending: totalExtraPending,
            transportPending: totalTransportPending,
            todayCollection,
            defaulterCount: defaulters.length,
            totalActiveStudents: activeStudentCount
        },
        defaulters,
        classHealth,
        recentTransactions,
        feeStructures: formattedStructures
    };
};

// =========================================================================
// 🔥 SESSION UPGRADE HOOK: FREEZE & LOCK OUTGOING SESSION SNAPSHOT FOREVER 🔥
// =========================================================================
const freezeSessionFinancials = async (schoolId) => {
    const liveSnapshot = await compileExecutiveOverview(schoolId, null);

    await FeeSessionArchive.findOneAndUpdate(
        { schoolId, session: liveSnapshot.session },
        {
            schoolId,
            session: liveSnapshot.session,
            schoolName: liveSnapshot.schoolName,
            archivedAt: new Date(),
            overview: liveSnapshot.overview,
            defaulters: liveSnapshot.defaulters,
            classHealth: liveSnapshot.classHealth,
            recentTransactions: liveSnapshot.recentTransactions,
            feeStructures: liveSnapshot.feeStructures
        },
        { upsert: true, new: true }
    );

    return liveSnapshot.session;
};

module.exports = { compileExecutiveOverview, freezeSessionFinancials };