const express = require('express');
const router = express.Router();
const FeedbackSession = require('../models/FeedbackSession');
const FeedbackResponse = require('../models/FeedbackResponse');
const Timetable = require('../models/Timetable');
const User = require('../models/User');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const canManageFeedback = requirePermission('manageFeedback');

// -----------------------------------------
// ADMIN ROUTES
// -----------------------------------------

// 1. Create a new Feedback Session
router.post('/create-session', protect, canManageFeedback, async (req, res) => {
    try {
        const cleanTitle = String(req.body.title || '').trim();
        if (!cleanTitle) {
            return res.status(400).json({ message: 'Feedback session title is required! ⚠️' });
        }

        const newSession = await FeedbackSession.create({
            schoolId: String(req.user.schoolId),
            title: cleanTitle
        });

        res.status(201).json({ message: 'Feedback Request Broadcasted! 📡', data: newSession });
    } catch (error) {
        console.error('CREATE_FEEDBACK_SESSION_ERROR:', error);
        res.status(500).json({ message: 'Failed to broadcast feedback request.' });
    }
});

// 2. Get all Feedback Sessions for Admin (with Live Submission Count)
router.get('/sessions', protect, canManageFeedback, async (req, res) => {
    try {
        const schoolIdStr = String(req.user.schoolId);
        const sessions = await FeedbackSession.find({ schoolId: schoolIdStr })
            .sort({ createdAt: -1 })
            .lean();

        if (sessions.length === 0) return res.json([]);

        const sessionIds = sessions.map(s => s._id);
        const counts = await FeedbackResponse.aggregate([
            { $match: { sessionId: { $in: sessionIds } } },
            { $group: { _id: '$sessionId', submissionCount: { $sum: 1 } } }
        ]);

        const countMap = {};
        counts.forEach(c => {
            countMap[c._id.toString()] = c.submissionCount;
        });

        const enriched = sessions.map(s => ({
            ...s,
            submissionCount: countMap[s._id.toString()] || 0
        }));

        res.json(enriched);
    } catch (error) {
        console.error('FETCH_FEEDBACK_SESSIONS_ERROR:', error);
        res.status(500).json({ message: 'Failed to fetch feedback sessions.' });
    }
});

// 3. Toggle Session Status (Active/Inactive)
router.put('/toggle-session/:id', protect, canManageFeedback, async (req, res) => {
    try {
        const session = await FeedbackSession.findOne({
            _id: req.params.id,
            schoolId: String(req.user.schoolId)
        });
        if (!session) return res.status(404).json({ message: 'Session not found.' });

        session.isActive = !session.isActive;
        await session.save();
        res.json({
            message: `Feedback session ${session.isActive ? 'Activated' : 'Closed'}!`,
            isActive: session.isActive
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to update session.' });
    }
});

// 4. Delete Session permanently
router.delete('/session/:id', protect, canManageFeedback, async (req, res) => {
    try {
        const deleted = await FeedbackSession.findOneAndDelete({
            _id: req.params.id,
            schoolId: String(req.user.schoolId)
        });
        if (!deleted) return res.status(404).json({ message: 'Session not found.' });

        await FeedbackResponse.deleteMany({ sessionId: req.params.id });
        res.json({ message: 'Feedback session and all related records deleted. 🗑️' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete session.' });
    }
});

// 5. Get Aggregated Results for a specific Session (Admin Only — Enhanced & Backward-Compatible)
router.get('/session-results/:sessionId', protect, canManageFeedback, async (req, res) => {
    try {
        const session = await FeedbackSession.findOne({
            _id: req.params.sessionId,
            schoolId: String(req.user.schoolId)
        });
        if (!session) return res.status(404).json({ message: 'Session not found.' });

        const responses = await FeedbackResponse.find({ sessionId: req.params.sessionId })
            .sort({ createdAt: -1 })
            .lean();

        const teacherMap = {};

        responses.forEach(resp => {
            (resp.evaluations || []).forEach(ev => {
                if (!ev.teacherEmpId || ev.teacherEmpId === 'BREAK') return;

                if (!teacherMap[ev.teacherEmpId]) {
                    teacherMap[ev.teacherEmpId] = {
                        teacherEmpId: ev.teacherEmpId,
                        teacherName: ev.teacherName || 'Faculty',
                        totalRating: 0,
                        count: 0,
                        positiveCount: 0,
                        ratingBreakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
                        gradesSet: new Set(),
                        comments: [],
                        detailedComments: []
                    };
                }

                const entry = teacherMap[ev.teacherEmpId];
                const score = Math.min(5, Math.max(1, Math.round(Number(ev.rating) || 0)));
                entry.totalRating += score;
                entry.count += 1;
                if (score >= 4) entry.positiveCount += 1;
                if (entry.ratingBreakdown[score] !== undefined) entry.ratingBreakdown[score] += 1;
                if (resp.grade) entry.gradesSet.add(resp.grade);

                if (ev.comment && ev.comment.trim() !== '') {
                    const cleanComment = ev.comment.trim();
                    entry.comments.push(cleanComment);
                    entry.detailedComments.push({
                        text: cleanComment,
                        rating: score,
                        grade: resp.grade || 'N/A',
                        createdAt: resp.createdAt
                    });
                }
            });
        });

        const results = Object.values(teacherMap).map(t => ({
            teacherEmpId: t.teacherEmpId,
            teacherName: t.teacherName,
            averageRating: (t.totalRating / t.count).toFixed(1),
            totalReviews: t.count,
            positivePct: Math.round((t.positiveCount / t.count) * 100),
            ratingBreakdown: t.ratingBreakdown,
            gradesCovered: Array.from(t.gradesSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
            comments: t.comments,
            detailedComments: t.detailedComments
        }));

        results.sort((a, b) => Number(b.averageRating) - Number(a.averageRating) || b.totalReviews - a.totalReviews);
        res.json(results);
    } catch (error) {
        console.error('SESSION_RESULTS_ERROR:', error);
        res.status(500).json({ message: 'Failed to fetch session results.' });
    }
});

// -----------------------------------------
// STUDENT ROUTES (100% Web + Flutter Compatible)
// -----------------------------------------

// 6. Get Active Sessions for Dropdown
router.get('/active-sessions', protect, async (req, res) => {
    try {
        const sessions = await FeedbackSession.find({
            schoolId: String(req.user.schoolId),
            isActive: true
        }).sort({ createdAt: -1 });
        res.json(sessions);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch active sessions.' });
    }
});

// 7. Get Teachers specifically teaching this student's Grade (FIXED: skips BREAK safely)
router.get('/my-teachers', protect, async (req, res) => {
    try {
        const studentGrade = req.user.grade?.trim();
        const timetable = await Timetable.findOne({ schoolId: req.user.schoolId, grade: studentGrade });

        if (!timetable) {
            return res.status(404).json({ message: 'Timetable not found for your class.' });
        }

        const allTeachers = await User.find({
            schoolId: req.user.schoolId,
            role: { $in: ['teacher', 'coordinator'] }
        }).select('employeeId name');

        const teacherMap = {};

        (timetable.schedule || []).forEach(day => {
            (day.periods || []).forEach(p => {
                const subClean = String(p.subject || '').trim().toUpperCase();
                const empClean = String(p.teacherEmpId || '').trim().toUpperCase();

                if (subClean && subClean !== 'BREAK' && empClean && empClean !== 'BREAK') {
                    const prof = allTeachers.find(t => t.employeeId === p.teacherEmpId);
                    const realName = prof ? prof.name : 'Unknown Faculty';

                    teacherMap[p.teacherEmpId] = {
                        teacherEmpId: p.teacherEmpId,
                        teacherName: realName
                    };
                }
            });
        });

        res.json(Object.values(teacherMap));
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch teachers.' });
    }
});

// 8. Check if student already submitted feedback for selected session
router.get('/check-status/:sessionId', protect, async (req, res) => {
    try {
        const response = await FeedbackResponse.findOne({
            sessionId: req.params.sessionId,
            studentId: String(req.user._id)
        });
        res.json({ submitted: !!response });
    } catch (error) {
        res.status(500).json({ message: 'Error checking status.' });
    }
});

// 9. Submit Feedback
router.post('/submit', protect, async (req, res) => {
    try {
        const { sessionId, evaluations } = req.body;

        const session = await FeedbackSession.findById(sessionId);
        if (!session || !session.isActive) {
            return res.status(400).json({ message: 'This feedback session is closed! ⚠️' });
        }

        const existing = await FeedbackResponse.findOne({
            sessionId,
            studentId: String(req.user._id)
        });
        if (existing) {
            return res.status(400).json({ message: 'Feedback already submitted for this session!' });
        }

        const sanitizedEvaluations = (Array.isArray(evaluations) ? evaluations : []).map(ev => ({
            teacherEmpId: ev.teacherEmpId,
            teacherName: ev.teacherName,
            subject: ev.subject || '',
            rating: Math.min(5, Math.max(1, Number(ev.rating) || 1)),
            comment: String(ev.comment || '').trim()
        }));

        await FeedbackResponse.create({
            schoolId: String(req.user.schoolId),
            sessionId,
            studentId: String(req.user._id),
            grade: req.user.grade,
            evaluations: sanitizedEvaluations
        });

        res.status(201).json({ message: 'Feedback submitted successfully! ✅' });
    } catch (error) {
        console.error('SUBMIT_FEEDBACK_ERROR:', error);
        res.status(500).json({ message: 'Failed to submit feedback.' });
    }
});

module.exports = router;