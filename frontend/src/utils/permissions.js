export const PERMISSION_CATALOG = [
    {
        key: 'proxyAttendance',
        label: 'Proxy Class Attendance',
        desc: 'Mark student attendance for multiple classes from register (no-phone classrooms)',
        color: 'emerald'
    },
    {
        key: 'manageStaffAttendance',
        label: 'Staff Attendance & QR',
        desc: 'Mark daily staff register, run Dynamic QR desk & review staff leaves',
        color: 'blue'
    },
    {
        key: 'manageArrangements',
        label: 'Morning Arrangements',
        desc: 'Assign free teachers to absent teachers’ periods (substitutions)',
        color: 'indigo'
    },
    {
        key: 'viewTeachingLogs',
        label: 'Daily Teaching Audit',
        desc: 'View, log & verify daily topics taught across classes',
        color: 'amber'
    },
    {
        key: 'manageTeachingPlans',
        label: 'Daily Teaching Planner',
        desc: 'Assign daily lesson plans, targets & upload PDF briefs to teachers',
        color: 'teal'
    },
    {
        key: 'manageTimetable',
        label: 'Timetable Management',
        desc: 'Create, edit & bulk-import school class timetables',
        color: 'violet'
    },
    {
        key: 'manageDatesheet',
        label: 'Datesheet Management',
        desc: 'Generate, publish & manage exam datesheets',
        color: 'rose'
    },
    {
        key: 'manageAdmitCards',
        label: 'Admit Cards Control',
        desc: 'Generate, hold/exempt defaulters & publish student Hall Tickets',
        color: 'indigo'
    },
    {
        key: 'manageCalendar',
        label: 'Academic Calendar',
        desc: 'Declare holidays, PTMs, exams & bulk-import annual events',
        color: 'sky'
    },
    {
        key: 'manageNotices',
        label: 'Publish Global Notices',
        desc: 'Broadcast school-wide circulars to students, staff & drivers',
        color: 'orange'
    },
    {
        key: 'manageFeedback',
        label: 'Feedback Engine',
        desc: 'Launch student feedback sessions & inspect faculty ratings',
        color: 'teal'
    },
    {
        key: 'manageSessionUpgrade',
        label: 'Session Upgrade & Promotion',
        desc: 'Promote classes, lock sessions & transition to new academic year',
        color: 'emerald'
    }
];

export const DEFAULT_COORDINATOR_PERMISSIONS = {
    proxyAttendance: true,
    manageStaffAttendance: true,
    manageArrangements: true,
    viewTeachingLogs: true,
    manageTimetable: false,
    manageTeachingPlans: false,
    manageDatesheet: false,
    manageAdmitCards: false,
    manageCalendar: false,
    manageNotices: false,
    manageFeedback: false,
    manageSessionUpgrade: false
};

export const EMPTY_PERMISSIONS = {
    proxyAttendance: false,
    manageStaffAttendance: false,
    manageArrangements: false,
    viewTeachingLogs: false,
    manageTeachingPlans: false,
    manageTimetable: false,
    manageDatesheet: false,
    manageAdmitCards: false,
    manageCalendar: false,
    manageNotices: false,
    manageFeedback: false,
    manageSessionUpgrade: false
};

export const hasPermission = (user, permKey) => {
    if (!user) return false;
    if (user.role === 'admin' || user.role === 'superadmin') return true;
    if (user.permissions && user.permissions[permKey] === true) return true;
    if (user.role === 'coordinator') {
        if (user.permissions && user.permissions[permKey] === false) return false;
        return ['proxyAttendance', 'manageStaffAttendance', 'viewTeachingLogs', 'manageArrangements'].includes(permKey);
    }
    return false;
};

export const countActivePermissions = (user) => {
    if (!user) return 0;
    return PERMISSION_CATALOG.filter((p) => hasPermission(user, p.key)).length;
};