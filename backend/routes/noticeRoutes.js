const express = require('express');
const router = express.Router();
const Notice = require('../models/Notice');
const User = require('../models/User');
const { protect, hasPermission } = require('../middleware/authMiddleware');
const { sendPushToUsers, sendPushToQuery } = require('../utils/pushService');

// Helper: Logical class sorting (Nursery -> LKG -> UKG -> 1..12)
const sortGradesList = (grades) => {
    const getWeight = (g) => {
        const s = String(g || '').toUpperCase().trim();
        if (s.includes('PLAY') || s.includes('PRE')) return -4;
        if (s.includes('NUR')) return -3;
        if (s.includes('LKG') || s.includes('KG1')) return -2;
        if (s.includes('UKG') || s.includes('KG2')) return -1;
        if (s.includes('PREP')) return 0;
        const m = s.match(/\d+/);
        return m ? parseInt(m[0], 10) : 999;
    };
    return [...grades].filter(Boolean).sort((a, b) => getWeight(a) - getWeight(b) || a.localeCompare(b));
};

// Helper: Role-wise strict visibility filter (used by both /my-notices and /mark-all-read)
const buildVisibilityQuery = (reqUser) => {
    const userRole = (reqUser.role || '').toLowerCase();
    const baseQuery = { schoolId: reqUser.schoolId };

    if (userRole === 'admin' || userRole === 'superadmin') {
        return baseQuery; // Sirf Admin & SuperAdmin ko poore school ke saare notices dikhenge
    }

    if (userRole === 'student') {
        const rawGrade = reqUser.grade ? reqUser.grade.trim() : '';
        const gradeMatcher = rawGrade
            ? [new RegExp(`^${rawGrade.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), 'All']
            : ['All'];

        baseQuery.$or = [
            { audience: 'all' },
            { audience: 'specific_grade', targetGrade: { $in: gradeMatcher } },
            { audience: 'specific_students', targetUsers: reqUser._id }
        ];
        return baseQuery;
    }

    if (['teacher', 'coordinator', 'finance', 'librarian', 'transport_incharge', 'staff'].includes(userRole)) {
        // Librarian, Transport Incharge, Finance & Teachers all receive Staff/Teachers broadcasts + targeted personal notices
        baseQuery.$or = [
            { audience: 'all' },
            { audience: 'teachers' },
            { audience: 'specific_staff', targetUsers: reqUser._id },
            { postedBy: reqUser._id }
        ];
        return baseQuery;
    }

    if (userRole === 'driver') {
        baseQuery.$or = [
            { audience: 'all' },
            { audience: 'drivers' },
            { audience: 'specific_drivers', targetUsers: reqUser._id }
        ];
        return baseQuery;
    }

    // Fallback for any unknown role
    baseQuery.$or = [
        { audience: 'all' },
        { targetUsers: reqUser._id }
    ];
    return baseQuery;
};

// =========================================================================
// 1. CREATE NOTICE (Granular Targeting + Teacher Safety)
// =========================================================================
router.post('/create', protect, async (req, res) => {
    try {
        const {
            title,
            content,
            audience = 'all',
            targetGrade,
            targetUsers,
            targetSummary,
            category = 'General'
        } = req.body;

        if (!title || !title.trim() || !content || !content.trim()) {
            return res.status(400).json({ message: 'Notice title and message are required! ⚠️' });
        }

        const userRole = (req.user.role || '').toLowerCase();
        const canPublishGlobal = hasPermission(req.user, 'manageNotices');

        let finalAudience = audience;
        let cleanUsers = Array.isArray(targetUsers) ? targetUsers.filter(Boolean) : [];
        let finalSummary = (targetSummary || '').trim();

        // 1. Direct-to-Admin channel (Coordinator / Staff can message Principal/Admin privately)
        if (audience === 'direct_admin') {
            if (!['coordinator', 'admin', 'superadmin'].includes(userRole) && !canPublishGlobal) {
                return res.status(403).json({ message: 'Only Coordinators can send direct admin notices here.' });
            }
            const admins = await User.find({
                schoolId: req.user.schoolId,
                role: 'admin'
            }).select('_id').lean();

            if (admins.length === 0) {
                return res.status(404).json({ message: 'No School Admin account found.' });
            }
            // Stored as specific_staff targeted strictly to Admin IDs (zero schema enum break, invisible to all other staff/students)
            finalAudience = 'specific_staff';
            cleanUsers = admins.map(a => a._id);
            finalSummary = finalSummary || 'Principal / Admin';
        }
        // 2. Teacher without global manageNotices power: Classes & Specific Students only
        else if (!canPublishGlobal && userRole === 'teacher') {
            if (!['specific_grade', 'specific_students'].includes(audience)) {
                return res.status(403).json({ message: 'Teachers can only broadcast to classes or specific students.' });
            }
        }
        // 3. Coordinator without global manageNotices power: Classes, Specific Students, Teachers (only), & Direct Admin
        else if (!canPublishGlobal && userRole === 'coordinator') {
            if (!['specific_grade', 'specific_students', 'specific_staff'].includes(audience)) {
                return res.status(403).json({
                    message: 'Coordinators can send notices to Classes, Students, Teachers, or directly to Admin.'
                });
            }
            // Ensure specific_staff targets strictly Teachers (not Drivers, Finance, Librarian, etc.)
            if (audience === 'specific_staff') {
                const validTeachers = await User.find({
                    _id: { $in: cleanUsers },
                    schoolId: req.user.schoolId,
                    role: 'teacher'
                }).select('_id').lean();

                if (validTeachers.length === 0) {
                    return res.status(400).json({ message: 'Please select at least one Teacher! ⚠️' });
                }
                cleanUsers = validTeachers.map(t => t._id);
            }
        }
        // 4. Other roles without manageNotices power
        else if (!canPublishGlobal && !['admin', 'superadmin'].includes(userRole)) {
            return res.status(403).json({ message: 'You do not have permission to publish notices.' });
        }

        // Validate targeted audiences
        if (finalAudience === 'specific_grade') {
            const hasGrades =
                targetGrade === 'All' ||
                (Array.isArray(targetGrade) && targetGrade.length > 0) ||
                (typeof targetGrade === 'string' && targetGrade.trim().length > 0);
            if (!hasGrades) {
                return res.status(400).json({ message: 'Please select at least one class! ⚠️' });
            }
        }
        if (['specific_students', 'specific_staff', 'specific_drivers'].includes(finalAudience) && cleanUsers.length === 0) {
            return res.status(400).json({ message: 'Please select at least one recipient! ⚠️' });
        }

        const notice = await Notice.create({
            schoolId: req.user.schoolId,
            title: title.trim(),
            content: content.trim(),
            audience: finalAudience,
            targetGrade: finalAudience === 'specific_grade' ? targetGrade : 'All',
            targetUsers: ['specific_students', 'specific_staff', 'specific_drivers'].includes(finalAudience) ? cleanUsers : [],
            targetSummary: finalSummary,
            category,
            postedBy: req.user._id,
            authorRole: req.user.role
        });

        const populated = await Notice.findById(notice._id)
            .populate('postedBy', 'name role')
            .populate('targetUsers', 'name role grade enrollmentNo employeeId customId');

        // 🔔 Fire-and-Forget Targeted Notice Push
        const pushPayload = {
            title: category && category !== 'General' ? `[${category}] ${notice.title}` : `New Notice: ${notice.title}`,
            body: notice.content.slice(0, 180),
            route: '/notice-feed',
            type: 'NOTICE',
            channelId: category === 'Urgent' || category === 'Emergency' ? 'eduflow_urgent' : 'eduflow_general',
            data: { noticeId: notice._id }
        };

        if (finalAudience === 'all') {
            sendPushToQuery(
                { schoolId: req.user.schoolId, _id: { $ne: req.user._id } },
                pushPayload
            );
        } else if (finalAudience === 'teachers') {
            sendPushToQuery(
                {
                    schoolId: req.user.schoolId,
                    _id: { $ne: req.user._id },
                    role: { $in: ['teacher', 'coordinator', 'finance', 'librarian', 'transport_incharge', 'staff'] }
                },
                pushPayload
            );
        } else if (finalAudience === 'drivers') {
            sendPushToQuery(
                { schoolId: req.user.schoolId, role: 'driver' },
                pushPayload
            );
        } else if (finalAudience === 'specific_grade') {
            if (targetGrade === 'All') {
                sendPushToQuery({ schoolId: req.user.schoolId, role: 'student' }, pushPayload);
            } else {
                const gradesList = Array.isArray(targetGrade) ? targetGrade : [targetGrade];
                const gradeRegexes = gradesList
                    .filter(Boolean)
                    .map((g) => new RegExp(`^${String(g).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'));
                if (gradeRegexes.length > 0) {
                    sendPushToQuery(
                        { schoolId: req.user.schoolId, role: 'student', grade: { $in: gradeRegexes } },
                        pushPayload
                    );
                }
            }
        } else if (['specific_students', 'specific_staff', 'specific_drivers'].includes(finalAudience)) {
            sendPushToUsers(cleanUsers, pushPayload);
        }

        res.status(201).json(populated);
    } catch (error) {
        console.error('CREATE_NOTICE_ERROR:', error);
        res.status(500).json({ message: 'Error creating notice' });
    }
});

// =========================================================================
// 2. GET MY NOTICES (STRICT ROLE & RECIPIENT ISOLATION)
// =========================================================================
router.get('/my-notices', protect, async (req, res) => {
    try {
        const userRole = (req.user.role || '').toLowerCase();
        const baseQuery = buildVisibilityQuery(req.user);

        const notices = await Notice.find(baseQuery)
            .populate('postedBy', 'name role')
            .populate('targetUsers', 'name role grade enrollmentNo employeeId customId')
            .sort({ createdAt: -1 });

        const unreadCount = (userRole === 'admin' || userRole === 'superadmin')
            ? 0
            : notices.filter(n => !n.viewedBy?.some(id => id.toString() === req.user._id.toString())).length;

        res.json({ notices, unreadCount });
    } catch (error) {
        console.error('Notice Fetch Error:', error);
        res.status(500).json({ message: 'Error fetching notices' });
    }
});

// =========================================================================
// 3. MARK VISIBLE NOTICES AS READ (Scoped strictly to user's own notices)
// =========================================================================
router.put('/mark-all-read', protect, async (req, res) => {
    try {
        const visibilityQuery = buildVisibilityQuery(req.user);
        await Notice.updateMany(
            { ...visibilityQuery, viewedBy: { $ne: req.user._id } },
            { $addToSet: { viewedBy: req.user._id } }
        );
        res.json({ message: 'All notices marked as read' });
    } catch (error) {
        res.status(500).json({ message: 'Error clearing notifications' });
    }
});

// =========================================================================
// 4. UPDATE NOTICE (Preserves populated sender & recipients)
// =========================================================================
router.put('/:id', protect, async (req, res) => {
    try {
        const notice = await Notice.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!notice) return res.status(404).json({ message: 'Notice not found' });

        const isMaster = ['admin', 'superadmin'].includes((req.user.role || '').toLowerCase());
        const isOwner = notice.postedBy?.toString() === req.user._id.toString();

        if (!isMaster && !isOwner) {
            return res.status(403).json({ message: 'Unauthorized' });
        }

        if (req.body.title !== undefined) notice.title = req.body.title.trim();
        if (req.body.content !== undefined) notice.content = req.body.content.trim();
        if (req.body.category !== undefined) notice.category = req.body.category;

        await notice.save();

        const updated = await Notice.findById(notice._id)
            .populate('postedBy', 'name role')
            .populate('targetUsers', 'name role grade enrollmentNo employeeId customId');

        res.json(updated);
    } catch (error) {
        res.status(500).json({ message: 'Update failed' });
    }
});

// =========================================================================
// 5. DELETE NOTICE
// =========================================================================
router.delete('/:id', protect, async (req, res) => {
    try {
        const notice = await Notice.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!notice) return res.status(404).json({ message: 'Notice not found' });

        const isMaster = ['admin', 'superadmin'].includes((req.user.role || '').toLowerCase());
        const isOwner = notice.postedBy?.toString() === req.user._id.toString();

        if (isMaster || isOwner) {
            await notice.deleteOne();
            res.json({ message: 'Notice deleted successfully' });
        } else {
            res.status(403).json({ message: 'Unauthorized access' });
        }
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete notice' });
    }
});

// =========================================================================
// 6. META ENDPOINTS FOR NOTICE TARGETING PICKERS
// =========================================================================

// Active Classes (Sorted Nursery -> 12th)
router.get('/meta/classes', protect, async (req, res) => {
    try {
        const classes = await User.distinct('grade', {
            schoolId: req.user.schoolId,
            role: 'student',
            status: { $nin: ['Alumni', 'Left'] }
        });
        res.json(sortGradesList(classes));
    } catch (error) {
        res.status(500).json({ message: 'Error fetching classes' });
    }
});

// Legacy Teachers Endpoint (Kept for backward compatibility)
router.get('/meta/teachers', protect, async (req, res) => {
    try {
        const teachers = await User.find({
            schoolId: req.user.schoolId,
            role: { $in: ['teacher', 'coordinator'] }
        }).select('name _id role assignedClass employeeId avatar');
        res.json(teachers);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching teachers' });
    }
});

// Unified Staff Directory (Teachers + Finance + Librarian + Transport Incharge with clear roles)
router.get('/meta/staff', protect, async (req, res) => {
    try {
        const staff = await User.find({
            schoolId: req.user.schoolId,
            role: { $in: ['teacher', 'coordinator', 'finance', 'librarian', 'transport_incharge', 'staff'] }
        })
            .select('name _id role assignedClass subjects employeeId customId phone avatar')
            .sort({ role: 1, name: 1 })
            .lean();
        res.json(staff);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching staff list' });
    }
});

// Bus Drivers Directory
router.get('/meta/drivers', protect, async (req, res) => {
    try {
        const drivers = await User.find({
            schoolId: req.user.schoolId,
            role: 'driver'
        })
            .select('name _id role customId phone avatar')
            .sort({ name: 1 })
            .lean();
        res.json(drivers);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching drivers list' });
    }
});

// Active Students By Class (For Specific Student Multi-Select)
router.get('/meta/students/:grade', protect, async (req, res) => {
    try {
        const gradeParam = decodeURIComponent(req.params.grade || '').trim();
        const students = await User.find({
            schoolId: req.user.schoolId,
            role: 'student',
            grade: gradeParam,
            status: { $nin: ['Alumni', 'Left'] }
        })
            .select('name _id grade enrollmentNo admissionNo avatar')
            .sort({ name: 1 })
            .lean();
        res.json(students);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching class students' });
    }
});

module.exports = router;