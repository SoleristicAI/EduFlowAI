class PermissionItem {
  final String key;
  final String label;
  final String description;

  const PermissionItem({
    required this.key,
    required this.label,
    required this.description,
  });
}

const List<PermissionItem> permissionCatalog = [
  PermissionItem(
    key: 'proxyAttendance',
    label: 'Proxy Class Attendance',
    description: 'Mark student attendance for multiple classes from register',
  ),
  PermissionItem(
    key: 'manageStaffAttendance',
    label: 'Staff Attendance & QR',
    description: 'Mark daily staff register, run Live QR desk & review leaves',
  ),
  PermissionItem(
    key: 'manageArrangements',
    label: 'Morning Arrangements',
    description: 'Assign free teachers to absent teachers’ periods',
  ),
  PermissionItem(
    key: 'viewTeachingLogs',
    label: 'Daily Teaching Audit',
    description: 'View, fill & verify daily topics taught across classes',
  ),
  PermissionItem(
  key: 'manageTeachingPlans',
  label: 'Daily Teaching Planner',
  description: 'Assign daily lesson plans & target topics to teachers from timetable',
),
  PermissionItem(
    key: 'manageTimetable',
    label: 'Timetable Management',
    description: 'Create, edit & manage school class timetables',
  ),
  PermissionItem(
    key: 'manageDatesheet',
    label: 'Datesheet Management',
    description: 'Generate, publish & manage exam datesheets',
  ),
  PermissionItem(
    key: 'manageAdmitCards',
    label: 'Admit Cards Control',
    description: 'Generate, hold/exempt defaulters & publish hall tickets',
  ),
  PermissionItem(
    key: 'manageCalendar',
    label: 'Academic Calendar',
    description: 'Declare holidays, PTMs, exams & annual events',
  ),
  PermissionItem(
    key: 'manageNotices',
    label: 'Publish Global Notices',
    description: 'Broadcast school-wide circulars to students, staff & drivers',
  ),
  PermissionItem(
    key: 'manageFeedback',
    label: 'Feedback Engine',
    description: 'Launch student feedback sessions & inspect faculty ratings',
  ),
  PermissionItem(
    key: 'manageSessionUpgrade',
    label: 'Session Upgrade & Promotion',
    description: 'Promote classes, lock sessions & switch academic year',
  ),
];

const Map<String, bool> defaultCoordinatorPermissions = {
  'proxyAttendance': true,
  'manageStaffAttendance': true,
  'manageArrangements': true,
  'viewTeachingLogs': true,
  'manageTeachingPlans': false,
  'manageTimetable': false,
  'manageDatesheet': false,
  'manageAdmitCards': false,
  'manageCalendar': false,
  'manageNotices': false,
  'manageFeedback': false,
  'manageSessionUpgrade': false,
};

const Map<String, bool> emptyPermissions = {
  'proxyAttendance': false,
  'manageStaffAttendance': false,
  'manageArrangements': false,
  'viewTeachingLogs': false,
  'manageTeachingPlans': false,
  'manageTimetable': false,
  'manageDatesheet': false,
  'manageAdmitCards': false,
  'manageCalendar': false,
  'manageNotices': false,
  'manageFeedback': false,
  'manageSessionUpgrade': false,
};

const Set<String> _coordinatorDefaultKeys = {
  'proxyAttendance',
  'manageStaffAttendance',
  'viewTeachingLogs',
  'manageArrangements',
};

const Map<String, String> staffRoleLabels = {
  'admin': 'Admin',
  'teacher': 'Teacher',
  'coordinator': 'Coordinator',
  'finance': 'Finance',
  'librarian': 'Librarian',
  'transport_incharge': 'Transport',
  'driver': 'Driver',
  'staff': 'Staff',
};

bool hasUserPermission(Map<String, dynamic>? user, String permKey) {
  if (user == null) return false;
  final role = (user['role'] ?? '').toString().toLowerCase();
  if (role == 'admin' || role == 'superadmin') return true;

  final perms = user['permissions'];
  if (perms is Map && perms[permKey] == true) return true;

  if (role == 'coordinator') {
    if (perms is Map && perms[permKey] == false) return false;
    return _coordinatorDefaultKeys.contains(permKey);
  }
  return false;
}

int countActivePermissions(Map<String, dynamic>? user) {
  if (user == null) return 0;
  return permissionCatalog
      .where((p) => hasUserPermission(user, p.key))
      .length;
}

String formatRoleLabel(String? role) {
  final key = (role ?? '').toLowerCase();
  return staffRoleLabels[key] ?? (key.isEmpty ? 'Staff' : key.toUpperCase());
}

String formatINR(num? value) {
  final amount = (value ?? 0).round();
  final isNeg = amount < 0;
  final digits = amount.abs().toString();
  if (digits.length <= 3) return '${isNeg ? '-' : ''}₹$digits';
  final last3 = digits.substring(digits.length - 3);
  final rest = digits.substring(0, digits.length - 3);
  final buf = StringBuffer();
  for (int i = 0; i < rest.length; i++) {
    final posFromRight = rest.length - i;
    buf.write(rest[i]);
    if (posFromRight > 1 && posFromRight % 2 == 1) {
      buf.write(',');
    }
  }
  return '${isNeg ? '-' : ''}₹${buf.toString()},$last3';
}