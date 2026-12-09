const express = require('express');
const router = express.Router();
const TechnicalIssue = require('../models/TechnicalIssue');
const { protect, superAdminOnly } = require('../middleware/authMiddleware');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadPath = 'uploads/tech_issues/';
if (!fs.existsSync(uploadPath)) {
    fs.mkdirSync(uploadPath, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadPath),
    filename: (req, file, cb) => cb(null, `ISSUE_${Date.now()}${path.extname(file.originalname)}`)
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max screenshot
    fileFilter: (req, file, cb) => {
        if (file.mimetype && file.mimetype.startsWith('image/')) cb(null, true);
        else cb(new Error('Only image screenshots are allowed!'), false);
    }
});

// 1. User submits a technical issue (Backward-compatible with old & new Web/Flutter clients)
router.post('/report', protect, upload.single('screenshot'), async (req, res) => {
    try {
        const { issueType, description, priority, platform } = req.body;

        if (!issueType || !String(issueType).trim()) {
            return res.status(400).json({ message: 'Please select an issue category! ⚠️' });
        }

        const validPriorities = ['Low', 'Medium', 'High', 'Critical'];
        const safePriority = validPriorities.includes(priority) ? priority : 'Medium';
        const safePlatform = platform === 'Mobile App' ? 'Mobile App' : 'Web';

        const issue = await TechnicalIssue.create({
            userId: req.user._id,
            schoolId: req.user.schoolId || null,
            issueType: String(issueType).trim(),
            priority: safePriority,
            platform: safePlatform,
            description: String(description || '').trim(),
            screenshot: req.file ? `/uploads/tech_issues/${req.file.filename}` : null
        });

        res.status(201).json({
            success: true,
            message: `Ticket ${issue.ticketCode} submitted successfully! 🚀`,
            issue
        });
    } catch (error) {
        console.error('DETAILED_TECH_REPORT_ERROR:', error);
        res.status(500).json({ message: error.message || 'Failed to submit technical report.' });
    }
});

// 2. User fetches their own ticket history
router.get('/my-history', protect, async (req, res) => {
    try {
        const issues = await TechnicalIssue.find({ userId: req.user._id })
            .sort({ createdAt: -1 })
            .lean();
        res.json(issues);
    } catch (error) {
        res.status(500).json({ message: 'Failed to load support history.' });
    }
});

// 3. SuperAdmin fetches all tickets across all schools
router.get('/all-reports', protect, superAdminOnly, async (req, res) => {
    try {
        const issues = await TechnicalIssue.find()
            .populate('userId', 'name role email phone grade employeeId')
            .populate('schoolId', 'schoolName schoolCode')
            .sort({ createdAt: -1 })
            .lean();
        res.json(issues);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch technical reports.' });
    }
});

// 4. SuperAdmin updates status + optional resolution note
router.put('/update-status/:id', protect, superAdminOnly, async (req, res) => {
    try {
        const { status, adminNote } = req.body;
        const allowedStatuses = ['Pending', 'Received', 'In Progress', 'Resolved'];
        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({ message: 'Invalid ticket status! ⚠️' });
        }

        const updatePayload = {
            status,
            resolvedAt: status === 'Resolved' ? new Date() : null
        };
        if (adminNote !== undefined) {
            updatePayload.adminNote = String(adminNote).trim();
        }

        const issue = await TechnicalIssue.findByIdAndUpdate(
            req.params.id,
            updatePayload,
            { new: true }
        );

        if (!issue) return res.status(404).json({ message: 'Ticket not found!' });
        res.json({ success: true, message: `Ticket updated to ${status}! ✅`, issue });
    } catch (error) {
        res.status(500).json({ message: 'Status update failed.' });
    }
});

// 5. SuperAdmin deletes a ticket permanently (also cleans up uploaded screenshot)
router.delete('/delete/:id', protect, superAdminOnly, async (req, res) => {
    try {
        const issue = await TechnicalIssue.findByIdAndDelete(req.params.id);
        if (!issue) return res.status(404).json({ message: 'Ticket not found!' });

        if (issue.screenshot && issue.screenshot.startsWith('/uploads/')) {
            const localFile = path.join(process.cwd(), issue.screenshot.replace(/^\/+/, ''));
            if (fs.existsSync(localFile)) {
                fs.unlink(localFile, () => {});
            }
        }

        res.json({ success: true, message: 'Ticket deleted permanently 🗑️' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete ticket.' });
    }
});

module.exports = router;