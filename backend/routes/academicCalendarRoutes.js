const express = require('express');
const router = express.Router();
const AcademicEvent = require('../models/AcademicEvent');
const School = require('../models/School');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const canManageCalendar = requirePermission('manageCalendar');
const { sendPushToQuery } = require('../utils/pushService');

// Helper: DD-MM-YYYY, DD/MM/YYYY ya YYYY-MM-DD sabko DD-MM-YYYY + Date object mein convert karo
const parseFlexibleDate = (raw) => {
    if (!raw) return null;
    const cleaned = String(raw).trim().replace(/\//g, '-');
    const parts = cleaned.split('-');
    if (parts.length !== 3) return null;

    let day, month, year;
    if (parts[0].length === 4) {
        [year, month, day] = parts.map(Number);
    } else {
        [day, month, year] = parts.map(Number);
        if (year < 100) year += 2000;
    }

    if (!day || !month || !year || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const dt = new Date(year, month - 1, day);
    if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null;
    dt.setHours(0, 0, 0, 0);

    const formatted = `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
    return { formatted, rawDate: dt };
};

// 1. Declare a New Academic Event (Admin Only)
router.post('/declare', protect, canManageCalendar, async (req, res) => {
    try {
        const { title, description, eventType, date, session } = req.body;
        const schoolId = req.user.schoolId;

        if (!title || !eventType || !date) {
            return res.status(400).json({ message: 'Title, Category, and Date are required! ⚠️' });
        }

        const school = await School.findById(schoolId).select('activeSession');
        const parsed = parseFlexibleDate(date);
        if (!parsed) {
            return res.status(400).json({ message: 'Invalid date format. Use DD-MM-YYYY! ⚠️' });
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (parsed.rawDate < today) {
            return res.status(400).json({ message: 'Cannot declare events on past dates! ⚠️' });
        }

        const targetSession = session || school?.activeSession || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;

        const newEvent = await AcademicEvent.create({
            schoolId,
            title: String(title).trim(),
            description: String(description || '').trim(),
            eventType,
            date: parsed.formatted,
            rawDate: parsed.rawDate,
            session: targetSession
        });

        const titleMap = {
         Holiday: 'School Holiday Declared 🎉',
         PTM: 'Parent-Teacher Meeting (PTM) Scheduled 📅',
         Exam: 'Exam Event Added 📅',
         Event: 'New Campus Event Announced 📅'
     };
     sendPushToQuery(
         { schoolId, _id: { $ne: req.user._id } },
         {
             title: titleMap[eventType] || 'Academic Calendar Update 📅',
             body: `${newEvent.title} on ${newEvent.date}.${newEvent.description ? ` ${newEvent.description.slice(0, 110)}` : ''}`,
             route: '/holidays',
             type: 'ACADEMIC_CALENDAR',
             data: { eventId: newEvent._id, eventType }
         }
     );

        res.status(201).json({ message: 'Event Declared Successfully! 📅', data: newEvent });
    } catch (error) {
        console.error('DECLARE_EVENT_ERROR:', error);
        res.status(500).json({ message: 'Failed to declare academic event.' });
    }
});

// 1B. BULK DECLARE ACADEMIC EVENTS VIA CSV (Admin Only)
router.post('/bulk-declare', protect, canManageCalendar, async (req, res) => {
    try {
        const { events, session } = req.body;
        const schoolId = req.user.schoolId;

        if (!Array.isArray(events) || events.length === 0) {
            return res.status(400).json({ message: 'No valid events found in CSV! ⚠️' });
        }

        const school = await School.findById(schoolId).select('activeSession');
        const targetSession = session || school?.activeSession || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;

        const validTypeMap = {
            holiday: 'Holiday',
            exam: 'Exam',
            ptm: 'PTM',
            event: 'Event'
        };

        const existingEvents = await AcademicEvent.find({
            schoolId,
            session: targetSession
        }).select('title date');

        const existingKeySet = new Set(
            existingEvents.map(e => `${e.title.toLowerCase().trim()}__${e.date}`)
        );

        const docsToInsert = [];
        let skippedDuplicates = 0;
        let skippedInvalid = 0;

        for (const item of events) {
            const title = String(item.title || '').trim();
            const normalizedType = validTypeMap[String(item.eventType || '').trim().toLowerCase()];
            const parsedStart = parseFlexibleDate(item.date);

            if (!title || !normalizedType || !parsedStart) {
                skippedInvalid++;
                continue;
            }

            const uniqueKey = `${title.toLowerCase()}__${parsedStart.formatted}`;
            if (existingKeySet.has(uniqueKey)) {
                skippedDuplicates++;
                continue;
            }
            existingKeySet.add(uniqueKey);

            let finalDescription = String(item.description || '').trim();
            const parsedEnd = parseFlexibleDate(item.toDate);
            if (parsedEnd && parsedEnd.rawDate > parsedStart.rawDate) {
                const rangeText = `Duration: From ${parsedStart.formatted} To ${parsedEnd.formatted}`;
                finalDescription = finalDescription ? `${finalDescription} | ${rangeText}` : rangeText;
            }

            docsToInsert.push({
                schoolId,
                title,
                description: finalDescription,
                eventType: normalizedType,
                date: parsedStart.formatted,
                rawDate: parsedStart.rawDate,
                session: targetSession
            });
        }

        if (docsToInsert.length === 0) {
            return res.status(400).json({
                message: skippedDuplicates > 0
                    ? `All ${skippedDuplicates} events already exist in ${targetSession}! ⚠️`
                    : 'No valid rows could be imported. Please check CSV format! ⚠️'
            });
        }

        await AcademicEvent.insertMany(docsToInsert);

        sendPushToQuery(
         { schoolId, _id: { $ne: req.user._id } },
         {
             title: 'Academic Calendar Updated 📅',
             body: `${docsToInsert.length} new holidays and events have been added to the ${targetSession} school calendar.`,
             route: '/holidays',
             type: 'ACADEMIC_CALENDAR'
         }
     );

        res.status(201).json({
            message: `${docsToInsert.length} Events Imported for ${targetSession}! 📅` +
                (skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicates skipped)` : ''),
            importedCount: docsToInsert.length,
            skippedDuplicates,
            skippedInvalid
        });
    } catch (error) {
        console.error('BULK_CALENDAR_UPLOAD_ERROR:', error);
        res.status(500).json({ message: 'Failed to bulk upload academic calendar.' });
    }
});

// 2. Fetch Events with Session Travel (All Authenticated School Roles: Admin, Teacher, Student, Staff)
router.get('/all-events', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const requestedSession = req.query.session;

        const school = await School.findById(schoolId).select('activeSession');
        const targetSession = requestedSession || school?.activeSession || '2026-2027';

        const sessionFilter = targetSession === '2026-2027'
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const events = await AcademicEvent.find({ schoolId, ...sessionFilter }).sort({ rawDate: 1 });
        res.json(events);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch calendar events.' });
    }
});

// 3. Edit Existing Event (Admin Only)
router.put('/:id', protect, canManageCalendar, async (req, res) => {
    try {
        const { title, description, eventType, date } = req.body;
        const parsed = parseFlexibleDate(date);
        if (!title || !eventType || !parsed) {
            return res.status(400).json({ message: 'Valid Title, Category, and Date are required! ⚠️' });
        }

        const updated = await AcademicEvent.findOneAndUpdate(
            { _id: req.params.id, schoolId: req.user.schoolId },
            {
                title: String(title).trim(),
                description: String(description || '').trim(),
                eventType,
                date: parsed.formatted,
                rawDate: parsed.rawDate
            },
            { new: true }
        );

        if (!updated) return res.status(404).json({ message: 'Event not found!' });
        res.json({ message: 'Event Updated Successfully! ✅', data: updated });
    } catch (error) {
        console.error('UPDATE_EVENT_ERROR:', error);
        res.status(500).json({ message: 'Failed to update event.' });
    }
});

// 4. Delete Single Event (Admin Only + School Scoped)
router.delete('/:id', protect, canManageCalendar, async (req, res) => {
    try {
        const deleted = await AcademicEvent.findOneAndDelete({
            _id: req.params.id,
            schoolId: req.user.schoolId
        });
        if (!deleted) return res.status(404).json({ message: 'Event not found!' });
        res.json({ message: 'Event Deleted Successfully! 🗑️' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete event.' });
    }
});

// 5. GLOBAL RESET: Wipe ONLY the Selected Academic Year (Admin Only)
router.delete('/actions/reset-year', protect, canManageCalendar, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const targetSession = req.query.session;

        if (!targetSession) return res.status(400).json({ message: 'Session missing for reset.' });

        await AcademicEvent.deleteMany({ schoolId, session: targetSession });

        if (targetSession === '2026-2027') {
            await AcademicEvent.deleteMany({ schoolId, session: { $exists: false } });
        }

        res.json({ message: `Academic Calendar for ${targetSession} Reset Successful! 🧹` });
    } catch (error) {
        res.status(500).json({ message: 'Failed to reset academic calendar.' });
    }
});

module.exports = router;