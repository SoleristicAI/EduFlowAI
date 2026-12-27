const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        try {
            token = req.headers.authorization.split(' ')[1];
            const decoded = jwt.verify(token, process.env.JWT_SECRET);

            req.user = await User.findById(decoded.id).select('-password');

            if (!req.user) {
                return res.status(401).json({ message: 'User not found' });
            }

            // FIXED (Problem 7): Ensure schoolId exists for non-superadmins
            if (req.user.role !== 'superadmin' && !req.user.schoolId) {
                return res.status(401).json({ message: 'Isolation Error: No School Identity Found' });
            }

            next();
        } catch (error) {
            console.error("Token Error:", error);
            return res.status(401).json({ message: 'Not authorized, token failed' });
        }
    } else {
        return res.status(401).json({ message: 'No token, authorization denied' });
    }
};

const superAdminOnly = (req, res, next) => {
    if (req.user && req.user.role === 'superadmin') {
        next();
    } else {
        res.status(403).json({ message: 'Access denied. SuperAdmin Only!' });
    }
};

const adminOnly = (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
        next();
    } else {
        res.status(403).json({ message: 'Access denied. Admins only.' });
    }
};

const teacherOnly = (req, res, next) => {
    if (req.user && ['teacher', 'coordinator'].includes(req.user.role)) {
        next();
    } else {
        res.status(403).json({ message: 'Access denied. Faculty only.' });
    }
};
// --- DAY 98: FINANCE ACCESS ONLY ---
const financeOnly = (req, res, next) => {
    if (req.user && (req.user.role === 'finance' || req.user.role === 'admin')) {
        next();
    } else {
        res.status(403).json({ message: 'Access denied. Finance Personnel Only.' });
    }
};

const coordinatorOnly = (req, res, next) => {
    if (req.user && (req.user.role === 'coordinator' || req.user.role === 'admin')) {
        next();
    } else {
        res.status(403).json({ message: 'Access denied. Coordinator or Admin only.' });
    }
};

const staffOnly = (req, res, next) => {
    const staffRoles = ['teacher', 'coordinator', 'finance', 'librarian', 'transport_incharge', 'driver', 'admin'];
    if (req.user && staffRoles.includes(req.user.role)) {
        next();
    } else {
        res.status(403).json({ message: 'Access denied. Campus Staff only.' });
    }
};

// Reusable helper: Admin has all powers; Coordinator has default ops powers unless turned off; Teacher/Staff gets delegated powers
const hasPermission = (user, permKey) => {
    if (!user) return false;
    if (user.role === 'admin' || user.role === 'superadmin') return true;
    if (user.permissions && user.permissions[permKey] === true) return true;
    if (user.role === 'coordinator') {
        // Coordinator default ON unless Admin explicitly set false
        if (user.permissions && user.permissions[permKey] === false) return false;
        return ['proxyAttendance', 'manageStaffAttendance', 'viewTeachingLogs', 'manageArrangements'].includes(permKey);
    }
    return false;
};

const requirePermission = (permKey) => (req, res, next) => {
    if (hasPermission(req.user, permKey)) {
        return next();
    }
    return res.status(403).json({ message: `Access denied. Missing permission: ${permKey}` });
};

module.exports = {
    protect,
    superAdminOnly,
    adminOnly,
    teacherOnly,
    financeOnly,
    coordinatorOnly,
    staffOnly,
    hasPermission,
    requirePermission
};