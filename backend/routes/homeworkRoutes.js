const express = require('express');
const router = express.Router();
const Homework = require('../models/Homework');
const School = require('../models/School');
const { protect } = require('../middleware/authMiddleware');
const { sendPushToClass } = require('../utils/pushService');

// 1. TEACHER: Assign or Update Homework
router.post('/assign', protect, async (req, res) => {
    try {
        const { className, subject, date, content } = req.body;
        const schoolId = req.user.schoolId;
        const teacherId = req.user._id;

        if (!className || !subject || !date || !String(content || '').trim()) {
            return res.status(400).json({ message: 'Class, Subject, Date, and Homework content are required! ⚠️' });
        }

        const cleanClass = String(className).trim();
        const cleanSubject = String(subject).trim();
        const cleanContent = String(content).trim();

        let homework = await Homework.findOne({
            schoolId,
            className: cleanClass,
            subject: cleanSubject,
            date
        });

        let isUpdated = false;
        if (homework) {
            homework.content = cleanContent;
            homework.teacherId = teacherId;
            await homework.save();
            isUpdated = true;
        } else {
            homework = await Homework.create({
                schoolId,
                teacherId,
                className: cleanClass,
                subject: cleanSubject,
                date,
                content: cleanContent
            });
        }

        // 🔔 Fire-and-Forget Class Diary Push
        sendPushToClass(schoolId, cleanClass, {
            title: isUpdated
                ? `Class Diary Updated (${cleanSubject}) 📚`
                : `Class Diary: ${cleanSubject} 📚`,
            body: `${req.user.name ? `${req.user.name}: ` : ''}${cleanContent.slice(0, 160)}`,
            route: '/class-diary',
            type: 'CLASS_DIARY',
            data: { date, subject: cleanSubject }
        });

        return res.status(isUpdated ? 200 : 201).json({
            message: isUpdated ? 'Diary Updated! ✅' : 'Homework Assigned! 📚',
            homework
        });
    } catch (error) {
        console.error('HOMEWORK_ASSIGN_ERROR:', error);
        res.status(500).json({ message: 'Failed to save class diary.' });
    }
});

// 2. STUDENT/TEACHER: Get Homework for specific class and date (WITH STRICT BOUNDARY LOCK)
router.get('/view', protect, async (req, res) => {
    try {
        const { className, date } = req.query;
        const schoolId = req.user.schoolId;

        if (!className || !date) {
            return res.json([]);
        }

        const school = await School.findById(schoolId).select('sessionStartDate');
        if (school && school.sessionStartDate) {
            const boundaryDate = new Date(school.sessionStartDate).toISOString().split('T')[0];
            if (date < boundaryDate) {
                return res.json([]);
            }
        }

        const diaries = await Homework.find({
            schoolId,
            className: String(className).trim(),
            date
        })
            .populate('teacherId', 'name')
            .sort({ updatedAt: -1 });

        res.json(diaries);
    } catch (error) {
        res.status(500).json({ message: 'Fetch Error' });
    }
});

// 3. TEACHER: Check if diary exists for a SPECIFIC date
router.get('/check', protect, async (req, res) => {
    try {
        const { className, subject, date } = req.query;
        const schoolId = req.user.schoolId;

        const entry = await Homework.findOne({
            schoolId,
            className: String(className || '').trim(),
            subject: String(subject || '').trim(),
            date
        });

        if (!entry) return res.json(null);
        res.json(entry);
    } catch (error) {
        res.status(500).json({ message: 'Fetch Error' });
    }
});

// 4. NEW BATCH ROUTE: Fetch all submitted diary keys for a week in ONE query (Eliminates 30+ N+1 calls)
router.get('/teacher-week-status', protect, async (req, res) => {
    try {
        const rawDates = String(req.query.dates || '').trim();
        if (!rawDates) return res.json([]);

        const dateList = rawDates.split(',').map((d) => d.trim()).filter(Boolean);
        if (dateList.length === 0) return res.json([]);

        const entries = await Homework.find({
            schoolId: req.user.schoolId,
            date: { $in: dateList }
        }).select('className subject date').lean();

        res.json(entries);
    } catch (error) {
        res.status(500).json({ message: 'Failed to sync week diary status.' });
    }
});

// 5. NEW: TEACHER Delete a Diary Entry (if assigned by mistake)
router.delete('/:id', protect, async (req, res) => {
    try {
        const deleted = await Homework.findOneAndDelete({
            _id: req.params.id,
            schoolId: req.user.schoolId
        });
        if (!deleted) return res.status(404).json({ message: 'Diary entry not found.' });
        res.json({ message: 'Diary entry removed! 🗑️' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete diary entry.' });
    }
});

module.exports = router;