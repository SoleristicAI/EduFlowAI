const express = require('express');
const router = express.Router();
const Assignment = require('../models/Assignment');
const Submission = require('../models/Submission');
const { protect, teacherOnly } = require('../middleware/authMiddleware');
const { sendPushToClass, sendPushToUsers } = require('../utils/pushService');

// @desc    Create new assignment
router.post('/create', protect, teacherOnly, async (req, res) => {
    const { grade, subject, title, description, dueDate, fileUrl, totalMarks } = req.body;
    try {
        const assignment = await Assignment.create({
            schoolId: req.user.schoolId, // FIXED: School ID link
            teacher: req.user._id,
            grade,
            subject,
            title,
            description,
            dueDate,
            fileUrl,
            totalMarks
        });
        const dueStr = dueDate
            ? new Date(dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
            : '';
        sendPushToClass(req.user.schoolId, grade, {
            title: `New Assignment: ${subject || 'Homework'} 📝`,
            body: `${title}${dueStr ? ` • Due: ${dueStr}` : ''}`,
            route: '/assignments',
            type: 'ASSIGNMENT_NEW',
            data: { assignmentId: assignment._id }
        });
        res.status(201).json(assignment);
    } catch (error) {
        res.status(500).json({ message: 'Server Error creating assignment' });
    }
});

// @desc    Get assignments for a grade
router.get('/:grade', protect, async (req, res) => {
    try {
        const assignments = await Assignment.find({
            grade: req.params.grade,
            schoolId: req.user.schoolId // FIXED: Isolated query
        })
            .populate('teacher', 'name')
            .sort({ createdAt: -1 });
        res.json(assignments);
    } catch (error) {
        res.status(500).json({ message: 'Server Error fetching assignments' });
    }
});

// @desc    Submit an assignment
router.post('/submit', protect, async (req, res) => {
    const { assignmentId, content, fileUrl } = req.body;
    try {
        const submission = await Submission.create({
            schoolId: req.user.schoolId, // FIXED: School ID link
            assignment: assignmentId,
            student: req.user._id,
            content,
            fileUrl,
            status: 'Submitted'
        });
        res.status(201).json({ message: 'Assignment submitted!', submission });
    } catch (error) {
        res.status(500).json({ message: 'Error submitting assignment' });
    }
});

// @desc    Get all submissions for an assignment
router.get('/submissions/:assignmentId', protect, teacherOnly, async (req, res) => {
    try {
        const submissions = await Submission.find({
            assignment: req.params.assignmentId,
            schoolId: req.user.schoolId // FIXED: Isolated query
        })
            .populate('student', 'name email grade enrollmentNo')
            .populate('assignment', 'totalMarks title')
            .sort({ createdAt: -1 });
        res.json(submissions);
    } catch (error) {
        res.status(500).json({ message: 'Server Error fetching submissions' });
    }
});

// @desc    Grade a submission
router.put('/grade/:submissionId', protect, teacherOnly, async (req, res) => {
    const { marksObtained, feedback } = req.body;
    try {
        const submission = await Submission.findOneAndUpdate(
            { _id: req.params.submissionId, schoolId: req.user.schoolId },
            { marksObtained, feedback, status: 'Graded' },
            { new: true }
        );
        if (!submission) return res.status(404).json({ message: 'Submission not found' });
        sendPushToUsers([submission.student], {
         title: 'Assignment Graded 🎯',
         body: `Marks Obtained: ${marksObtained}${feedback ? ` • ${String(feedback).slice(0, 100)}` : ''}`,
         route: '/assignments',
         type: 'ASSIGNMENT_GRADED',
         data: { submissionId: submission._id }
     });
        res.json({ message: 'Grading completed!', submission });
    } catch (error) {
        res.status(500).json({ message: 'Server Error grading assignment' });
    }
});

// @desc    Get student's graded performance
router.get('/my-results', protect, async (req, res) => {
    try {
        const results = await Submission.find({
            student: req.user._id,
            schoolId: req.user.schoolId, // FIXED: Isolated query
            status: "Graded"
        })
            .populate('assignment', 'title subject grade totalMarks')
            .sort({ updatedAt: -1 });

        res.json(results);
    } catch (error) {
        res.status(500).json({ message: 'Server Error fetching results' });
    }
});

// --- 4. DELETE ASSIGNMENT ---
router.delete('/:id', protect, teacherOnly, async (req, res) => {
    try {
        const assignment = await Assignment.findOneAndDelete({ _id: req.params.id, teacher: req.user._id });
        if (!assignment) return res.status(404).json({ message: 'Assignment not found or unauthorized' });

        // Saath mein iske saare submissions bhi delete kar do
        await Submission.deleteMany({ assignment: req.params.id });

        res.json({ message: 'Task and all submissions purged from node! 🗑️' });
    } catch (error) { res.status(500).json({ message: 'Delete failed' }); }
});

// --- 5. GET TEACHER'S OWN ASSIGNMENTS ---
router.get('/teacher/my-assignments', protect, teacherOnly, async (req, res) => {
    try {
        const assignments = await Assignment.find({ teacher: req.user._id, schoolId: req.user.schoolId }).sort({ createdAt: -1 });
        res.json(assignments);
    } catch (error) { res.status(500).json({ message: 'Fetch failed' }); }
});

// --- 6. GET STUDENT'S ALL SUBMISSIONS (With Marks & Feedback) ---
router.get('/student/my-submissions', protect, async (req, res) => {
    try {
        const submissions = await Submission.find({
            student: req.user._id,
            schoolId: req.user.schoolId
        })
            .populate({
                path: 'assignment',
                populate: { path: 'teacher', select: 'name' }
            })
            .sort({ submittedAt: -1 });

        res.json(submissions);
    } catch (error) {
        res.status(500).json({ message: 'Neural History Fetch Failed' });
    }
});

module.exports = router;