const express = require('express');
const router = express.Router();
const AcademicEvent = require('../models/AcademicEvent');
const { protect } = require('../middleware/authMiddleware');

// 1. Declare a New Academic Event
router.post('/declare', protect, async (req, res) => {
    try {
        const { title, description, eventType, date } = req.body;
        const schoolId = req.user.schoolId;

        // Fetch School for activeSession
        const School = require('../models/School');
        const school = await School.findById(schoolId);

        const [day, month, year] = date.split('-');
        const targetDate = new Date(year, month - 1, day);
        targetDate.setHours(0, 0, 0, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        if (targetDate < today) {
            return res.status(400).json({ message: "Cannot declare events on past dates! ⚠️" });
        }

        const newEvent = await AcademicEvent.create({
            schoolId,
            title,
            description,
            eventType,
            date,
            rawDate: targetDate,
            session: school.activeSession // 🔥 Tagging the event with current year
        });

        res.status(201).json({ message: "Event Declared Successfully! 📅", data: newEvent });
    } catch (error) {
        res.status(500).json({ message: "Failed to declare academic event." });
    }
});

// =========================================================================
// 🔥 1B. BULK DECLARE ACADEMIC EVENTS VIA CSV (FULL SESSION UPLOAD) 🔥
// =========================================================================
router.post('/bulk-declare', protect, async (req, res) => {
    try {
        const { events, session } = req.body;
        const schoolId = req.user.schoolId;

        if (!Array.isArray(events) || events.length === 0) {
            return res.status(400).json({ message: "No valid events found in CSV! ⚠️" });
        }

        const School = require('../models/School');
        const school = await School.findById(schoolId);
        const targetSession = session || school?.activeSession || '2026-2027';

        const validTypeMap = {
            holiday: 'Holiday',
            exam: 'Exam',
            ptm: 'PTM',
            event: 'Event'
        };

        // Helper: DD-MM-YYYY, DD/MM/YYYY ya YYYY-MM-DD sabko DD-MM-YYYY + Date object mein badlo
        const parseFlexibleDate = (raw) => {
            if (!raw) return null;
            const cleaned = String(raw).trim().replace(/\//g, '-');
            const parts = cleaned.split('-');
            if (parts.length !== 3) return null;

            let day, month, year;
            if (parts[0].length === 4) {
                // YYYY-MM-DD
                [year, month, day] = parts.map(Number);
            } else {
                // DD-MM-YYYY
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

        // Existing events nikal lo taaki same CSV dobara upload hone par duplicate na bane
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
                    : "No valid rows could be imported. Please check CSV format! ⚠️"
            });
        }

        await AcademicEvent.insertMany(docsToInsert);

        res.status(201).json({
            message: `${docsToInsert.length} Events Imported for ${targetSession}! 📅` +
                (skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicates skipped)` : ''),
            importedCount: docsToInsert.length,
            skippedDuplicates,
            skippedInvalid
        });
    } catch (error) {
        console.error("BULK_CALENDAR_UPLOAD_ERROR:", error);
        res.status(500).json({ message: "Failed to bulk upload academic calendar." });
    }
});

// 2. Fetch Events with Session Travel
router.get('/all-events', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const requestedSession = req.query.session;
        
        const School = require('../models/School');
        const school = await School.findById(schoolId);
        
        const targetSession = requestedSession || school.activeSession;
        
        // Legacy Support: Puraane events jisme session nahi hai unko 2026-2027 mein daal do
        const sessionFilter = targetSession === '2026-2027' 
            ? { $or: [{ session: targetSession }, { session: { $exists: false } }] }
            : { session: targetSession };

        const events = await AcademicEvent.find({ schoolId, ...sessionFilter }).sort({ rawDate: 1 });
        res.json(events);
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch calendar events." });
    }
});

// 3. Delete Single Event
router.delete('/:id', protect, async (req, res) => {
    try {
        await AcademicEvent.findByIdAndDelete(req.params.id);
        res.json({ message: "Event Deleted Successfully! 🗑️" });
    } catch (error) {
        res.status(500).json({ message: "Failed to delete event." });
    }
});

// 4. GLOBAL RESET: Wipe ONLY the Selected Academic Year
router.delete('/actions/reset-year', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const targetSession = req.query.session; // Frontend batayega konsa saal udana hai
        
        if(!targetSession) return res.status(400).json({message: "Session missing for reset."});

        await AcademicEvent.deleteMany({ schoolId, session: targetSession });
        
        // Agar main year hai toh purana ganda data bhi saaf kardo
        if(targetSession === '2026-2027') {
            await AcademicEvent.deleteMany({ schoolId, session: { $exists: false } });
        }
        
        res.json({ message: `Academic Calendar for ${targetSession} Reset Successful! 🧹` });
    } catch (error) {
        res.status(500).json({ message: "Failed to reset academic calendar." });
    }
});

module.exports = router;