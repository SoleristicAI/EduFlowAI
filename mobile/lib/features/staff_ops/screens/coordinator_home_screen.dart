import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/permissions_helper.dart';
import '../models/staff_ops_models.dart';
import '../widgets/staff_ops_widgets.dart';

class CoordinatorHomeScreen extends StatefulWidget {
  final String searchQuery;
  const CoordinatorHomeScreen({super.key, this.searchQuery = ''});

  @override
  State<CoordinatorHomeScreen> createState() => _CoordinatorHomeScreenState();
}

class _CoordinatorHomeScreenState extends State<CoordinatorHomeScreen> {
  Map<String, dynamic>? _user;
  Map<String, dynamic>? _summary;
  List<StaffLeaveItem> _pendingLeaves = [];
  List<ArrangementDuty> _myDuties = [];
  int _studentLeavesCount = 0;
  int _supportCount = 0;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _initLoad();
  }

  Future<void> _initLoad() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('user');
    if (raw != null && mounted) {
      setState(() => _user = Map<String, dynamic>.from(jsonDecode(raw)));
    }
    await _syncPermissionsSilently();
    await _fetchDashboard();
  }

  Future<void> _syncPermissionsSilently() async {
    try {
      final res = await ApiClient.dio.get('/auth/me');
      if (res.data is Map<String, dynamic> && _user != null) {
        final fresh = res.data as Map<String, dynamic>;
        final merged = <String, dynamic>{
          ..._user!,
          'permissions': fresh['permissions'] ?? {},
          'allowedClasses': fresh['allowedClasses'] ?? [],
          'designation': fresh['designation'] ?? '',
          'assignedClass': fresh['assignedClass'],
          'subjects': fresh['subjects'] ?? _user!['subjects'] ?? [],
        };
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('user', jsonEncode(merged));
        if (mounted) setState(() => _user = merged);
      }
    } catch (_) {}
  }

  Future<void> _fetchDashboard() async {
    if (mounted) setState(() => _loading = true);
    try {
      final assignedClass = _user?['assignedClass'];
      final results = await Future.wait([
        ApiClient.dio
            .get('/staff-ops/coordinator/home-summary')
            .then((r) => r.data)
            .catchError((_) => null),
        ApiClient.dio
            .get('/staff-ops/leaves/list?scope=all')
            .then((r) => r.data)
            .catchError((_) => []),
        ApiClient.dio
            .get('/staff-ops/arrangements/my-duties')
            .then((r) => r.data)
            .catchError((_) => {'duties': []}),
        assignedClass != null && assignedClass.toString().isNotEmpty
            ? ApiClient.dio
                .get('/leaves/pending-count')
                .then((r) => r.data)
                .catchError((_) => {'count': 0})
            : Future.value({'count': 0}),
        ApiClient.dio
            .get('/support/pending-count')
            .then((r) => r.data)
            .catchError((_) => {'count': 0}),
      ]);

      final sum = results[0] is Map<String, dynamic>
          ? results[0] as Map<String, dynamic>
          : null;
      final rawLeaves = results[1] is List ? results[1] as List : [];
      final rawDuties = (results[2] is Map && results[2]['duties'] is List)
          ? results[2]['duties'] as List
          : [];
      final stuLeaveCnt = (results[3] is Map && results[3]['count'] is num)
          ? (results[3]['count'] as num).toInt()
          : 0;
      final supCnt = (results[4] is Map && results[4]['count'] is num)
          ? (results[4]['count'] as num).toInt()
          : 0;

      if (mounted) {
        setState(() {
          _summary = sum;
          _pendingLeaves = rawLeaves
              .whereType<Map<String, dynamic>>()
              .map(StaffLeaveItem.fromJson)
              .where((l) => l.status == 'Pending')
              .take(4)
              .toList();
          _myDuties = rawDuties
              .whereType<Map<String, dynamic>>()
              .map(ArrangementDuty.fromJson)
              .toList();
          _studentLeavesCount = stuLeaveCnt;
          _supportCount = supCnt;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<_CoordModule> _buildOperationsModules() {
    final u = _user;
    final staffLeaves = (_summary?['pendingStaffLeaves'] as num?)?.toInt() ?? 0;
    final unmarked = (_summary?['studentClasses']?['unmarkedClasses'] is List)
        ? (_summary!['studentClasses']['unmarkedClasses'] as List).length
        : 0;
    final assignedClass = u?['assignedClass']?.toString();

    return [
      if (hasUserPermission(u, 'manageStaffAttendance'))
        _CoordModule(
          title: 'Staff Attendance',
          subtitle: 'Roll call, 45s QR & leaves',
          icon: Icons.qr_code_2_rounded,
          color: StaffOpsColors.primary,
          path: '/staff/attendance',
          badge: staffLeaves,
        ),
      if (hasUserPermission(u, 'proxyAttendance'))
        _CoordModule(
          title: 'Proxy Attendance',
          subtitle: assignedClass != null && assignedClass.isNotEmpty
              ? 'Class $assignedClass & all classes'
              : 'Mark any class register',
          icon: Icons.fact_check_rounded,
          color: StaffOpsColors.emerald,
          path: '/teacher/attendance',
          badge: unmarked,
        ),
      if (hasUserPermission(u, 'manageArrangements'))
        _CoordModule(
          title: 'Arrangements',
          subtitle: 'Substitute absent periods',
          icon: Icons.shuffle_rounded,
          color: StaffOpsColors.indigo,
          path: '/staff/arrangements',
        ),
      if (hasUserPermission(u, 'viewTeachingLogs'))
        _CoordModule(
          title: 'Teaching Audit',
          subtitle: 'Review & fill daily logs',
          icon: Icons.menu_book_rounded,
          color: StaffOpsColors.amber,
          path: '/teaching-logs/audit',
        ),
      if (hasUserPermission(u, 'manageTeachingPlans'))
        _CoordModule(
          title: 'Teaching Planner',
          subtitle: 'Daily plans & PDF briefs',
          icon: Icons.event_note_rounded,
          color: StaffOpsColors.indigo,
          path: '/teaching-planner',
        ),
      _CoordModule(
        title: 'Faculty Schedule',
        subtitle: 'Live in-class & free radar',
        icon: Icons.radar_rounded,
        color: const Color(0xFF0D9488),
        path: '/admin/faculty-tracking',
      ),
      if (hasUserPermission(u, 'manageTimetable'))
        _CoordModule(
          title: 'Manage Timetable',
          subtitle: 'Build & edit class slots',
          icon: Icons.table_chart_rounded,
          color: const Color(0xFF7C3AED),
          path: '/admin/timetable',
        ),
      if (hasUserPermission(u, 'manageDatesheet'))
        _CoordModule(
          title: 'Manage Datesheet',
          subtitle: 'Generate & publish exams',
          icon: Icons.calendar_month_rounded,
          color: StaffOpsColors.rose,
          path: '/admin/datesheet',
        ),
      if (hasUserPermission(u, 'manageAdmitCards'))
        _CoordModule(
          title: 'Admit Cards',
          subtitle: 'Publish & hold hall tickets',
          icon: Icons.badge_rounded,
          color: StaffOpsColors.indigo,
          path: '/admin/admit-card',
        ),
      if (hasUserPermission(u, 'manageCalendar'))
        _CoordModule(
          title: 'Manage Calendar',
          subtitle: 'Declare holidays & PTMs',
          icon: Icons.event_note_rounded,
          color: const Color(0xFF0284C7),
          path: '/admin/academic-calendar',
        ),
      if (hasUserPermission(u, 'manageNotices'))
        _CoordModule(
          title: 'Global Notice',
          subtitle: 'Broadcast all campus',
          icon: Icons.campaign_rounded,
          color: const Color(0xFFEA580C),
          path: '/admin/global-notice',
        ),
      if (hasUserPermission(u, 'manageFeedback'))
        _CoordModule(
          title: 'Feedback Engine',
          subtitle: 'Polls & faculty ratings',
          icon: Icons.reviews_rounded,
          color: const Color(0xFF0F766E),
          path: '/admin/feedback',
        ),
      if (hasUserPermission(u, 'manageSessionUpgrade'))
        _CoordModule(
          title: 'Session Upgrade',
          subtitle: 'Promote classes & lock year',
          icon: Icons.bolt_rounded,
          color: StaffOpsColors.emerald,
          path: '/admin/session-upgrade',
        ),
    ];
  }

  List<_CoordModule> _buildTeachingModules() {
    final u = _user;
    final assignedClass = u?['assignedClass']?.toString();
    final hasClass = assignedClass != null && assignedClass.isNotEmpty;

    return [
      if (!hasUserPermission(u, 'proxyAttendance') && hasClass)
        _CoordModule(
          title: 'Class $assignedClass Att.',
          subtitle: 'Mark your class register',
          icon: Icons.check_box_rounded,
          color: StaffOpsColors.emerald,
          path: '/teacher/attendance',
        ),
      if (hasClass)
        _CoordModule(
          title: 'Student Leaves',
          subtitle: 'Approve Class $assignedClass leaves',
          icon: Icons.event_available_rounded,
          color: StaffOpsColors.amber,
          path: '/teacher/leave-requests',
          badge: _studentLeavesCount,
        ),
      if (hasClass)
        _CoordModule(
          title: 'Class $assignedClass List',
          subtitle: 'Student profiles & contacts',
          icon: Icons.groups_rounded,
          color: const Color(0xFF0284C7),
          path: '/teacher/students',
        ),
      _CoordModule(
        title: 'My Schedule',
        subtitle: 'Personal daily periods',
        icon: Icons.schedule_rounded,
        color: StaffOpsColors.indigo,
        path: '/teacher/timetable',
      ),
      _CoordModule(
        title: 'My Teaching Plans',
        subtitle: 'Assigned targets & PDFs',
        icon: Icons.assignment_turned_in_rounded,
        color: StaffOpsColors.primary,
        path: '/my-teaching-plan',
      ),
      _CoordModule(
        title: 'My Teaching Log',
        subtitle: 'Log topics & sync diary',
        icon: Icons.edit_note_rounded,
        color: const Color(0xFF0D9488),
        path: '/teaching-logs',
      ),
      _CoordModule(
        title: 'Assignments',
        subtitle: 'Homework & grading',
        icon: Icons.assignment_add,
        color: const Color(0xFF7C3AED),
        path: '/teacher/assignments',
      ),
      _CoordModule(
        title: 'Syllabus',
        subtitle: 'Upload & track chapters',
        icon: Icons.layers_rounded,
        color: const Color(0xFF0891B2),
        path: '/teacher/upload-syllabus',
      ),
      _CoordModule(
        title: 'Exam Results',
        subtitle: 'Upload student marks',
        icon: Icons.bar_chart_rounded,
        color: StaffOpsColors.emerald,
        path: '/teacher/results',
      ),
      _CoordModule(
        title: 'Live Class',
        subtitle: 'Host online sessions',
        icon: Icons.videocam_rounded,
        color: StaffOpsColors.rose,
        path: '/teacher/live-class',
      ),
      _CoordModule(
        title: 'Support Center',
        subtitle: 'Student doubts & queries',
        icon: Icons.support_agent_rounded,
        color: const Color(0xFFDB2777),
        path: '/teacher/support',
        badge: _supportCount,
      ),
      if (!hasUserPermission(u, 'manageDatesheet'))
        _CoordModule(
          title: 'Exam Datesheet',
          subtitle: 'Published exam timings',
          icon: Icons.calendar_today_rounded,
          color: StaffOpsColors.amber,
          path: '/teacher/datesheet',
        ),
      if (!hasUserPermission(u, 'manageCalendar'))
        _CoordModule(
          title: 'Academic Calendar',
          subtitle: 'School holidays & events',
          icon: Icons.date_range_rounded,
          color: StaffOpsColors.primary,
          path: '/teacher/calendar',
        ),
    ];
  }

  List<_CoordModule> _buildSelfServiceModules() {
    return [
      _CoordModule(
        title: 'Send Notice',
        subtitle: 'Classes, teachers or Admin',
        icon: Icons.send_rounded,
        color: StaffOpsColors.primary,
        path: '/teacher/notices',
      ),
      _CoordModule(
        title: 'Notice Board',
        subtitle: 'Campus circulars & updates',
        icon: Icons.notifications_active_rounded,
        color: const Color(0xFFEA580C),
        path: '/notice-feed',
      ),
      _CoordModule(
        title: 'My Attendance & QR',
        subtitle: 'Check-In & apply leave',
        icon: Icons.qr_code_scanner_rounded,
        color: const Color(0xFF0284C7),
        path: '/staff/my-attendance',
      ),
      _CoordModule(
        title: 'My Payslips',
        subtitle: 'Salary slips & PDF export',
        icon: Icons.account_balance_wallet_rounded,
        color: const Color(0xFF0D9488),
        path: '/staff/my-payslips',
      ),
      _CoordModule(
      title: 'My Bus & GPS',
      subtitle: 'Live GPS, ETA & fee status',
      icon: Icons.directions_bus_rounded,
      color: StaffOpsColors.primary,
      path: '/transport',
    ),
    ];
  }

  List<_CoordModule> _filter(List<_CoordModule> list) {
    final q = widget.searchQuery.trim().toLowerCase();
    if (q.isEmpty) return list;
    return list
        .where((m) => '${m.title} ${m.subtitle}'.toLowerCase().contains(q))
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = StaffOpsColors.isDark(context);
    final Color cardBg = StaffOpsColors.cardOf(context);
    final Color borderCol = StaffOpsColors.borderOf(context);
    final Color textPrimary = StaffOpsColors.textDarkOf(context);
    final Color textMuted = StaffOpsColors.textMutedOf(context);

    final ops = _filter(_buildOperationsModules());
    final teaching = _filter(_buildTeachingModules());
    final self = _filter(_buildSelfServiceModules());

    final staff = (_summary?['staff'] is Map)
        ? _summary!['staff'] as Map<String, dynamic>
        : <String, dynamic>{};
    final stuClasses = (_summary?['studentClasses'] is Map)
        ? _summary!['studentClasses'] as Map<String, dynamic>
        : <String, dynamic>{};
    final unmarked = (stuClasses['unmarkedClasses'] is List)
        ? (stuClasses['unmarkedClasses'] as List)
            .map((e) => e.toString())
            .toList()
        : <String>[];

    final staffPresent = ((staff['present'] as num?)?.toInt() ?? 0) +
        ((staff['late'] as num?)?.toInt() ?? 0) +
        ((staff['halfDay'] as num?)?.toInt() ?? 0);
    final staffTotal = (staff['total'] as num?)?.toInt() ?? 0;
    final classMarked = (stuClasses['marked'] as num?)?.toInt() ?? 0;
    final classTotal = (stuClasses['total'] as num?)?.toInt() ?? 0;
    final arrangementsCount =
        (_summary?['todayArrangementsCount'] as num?)?.toInt() ?? 0;
    final pendingStaffLeaves =
        (_summary?['pendingStaffLeaves'] as num?)?.toInt() ?? 0;

    final designation =
        (_user?['designation']?.toString().trim().isNotEmpty == true)
            ? _user!['designation'].toString()
            : 'Academic Coordinator';
    final assignedClass = _user?['assignedClass']?.toString();
    final todayLabel = DateFormat('EEE, dd MMM yyyy').format(DateTime.now());

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 110),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // 1. COMMAND HEADER CARD
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: isDark
                    ? const [Color(0xFF1E3A8A), Color(0xFF3B82F6)]
                    : const [Color(0xFF64B5F6), Color(0xFF42A5F5)],
              ),
              borderRadius: BorderRadius.circular(28),
              boxShadow: [
                BoxShadow(
                  color: (isDark
                          ? const Color(0xFF1E3A8A)
                          : StaffOpsColors.primary)
                      .withValues(alpha: 0.35),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              designation.toUpperCase(),
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                letterSpacing: 0.7,
                              ),
                            ),
                          ),
                          if (assignedClass != null && assignedClass.isNotEmpty)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: StaffOpsColors.emerald,
                                borderRadius: BorderRadius.circular(20),
                              ),
                              child: Text(
                                'CLASS TEACHER • $assignedClass',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () async {
                        await _syncPermissionsSilently();
                        await _fetchDashboard();
                      },
                      icon: const Icon(
                        Icons.refresh_rounded,
                        color: Colors.white,
                        size: 20,
                      ),
                      padding: EdgeInsets.zero,
                      constraints: const BoxConstraints(),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                const Text(
                  'Operations Command Center',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.w900,
                    fontStyle: FontStyle.italic,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '$todayLabel • Session ${_summary?['session'] ?? '...'}',
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: 0.88),
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    if (hasUserPermission(_user, 'manageStaffAttendance'))
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: () =>
                              context.push('/staff/attendance?tab=qr'),
                          icon: const Icon(Icons.qr_code_2_rounded, size: 17),
                          label: const Text('Staff QR Desk'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: StaffOpsColors.primaryDark,
                            elevation: 0,
                            padding: const EdgeInsets.symmetric(vertical: 11),
                            textStyle: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w900,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                        ),
                      ),
                    if (hasUserPermission(_user, 'manageStaffAttendance') &&
                        hasUserPermission(_user, 'manageArrangements'))
                      const SizedBox(width: 10),
                    if (hasUserPermission(_user, 'manageArrangements'))
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: () => context.push('/staff/arrangements'),
                          icon: const Icon(Icons.shuffle_rounded, size: 17),
                          label: const Text('Arrangements'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor:
                                Colors.white.withValues(alpha: 0.2),
                            foregroundColor: Colors.white,
                            elevation: 0,
                            padding: const EdgeInsets.symmetric(vertical: 11),
                            textStyle: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w900,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(14),
                              side: BorderSide(
                                color: Colors.white.withValues(alpha: 0.35),
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 2. LIVE 2x2 KPI GRID
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.38,
            children: [
              OpsKpiCard(
                label: 'Staff Present',
                value: _loading ? '...' : '$staffPresent / $staffTotal',
                subtext:
                    '${staff['late'] ?? 0} Late • ${staff['absent'] ?? 0} Absent',
                icon: Icons.people_rounded,
                accentColor: StaffOpsColors.primary,
                onTap: () => context.push('/staff/attendance'),
              ),
              OpsKpiCard(
                label: 'Classes Marked',
                value: _loading ? '...' : '$classMarked / $classTotal',
                subtext: unmarked.isNotEmpty
                    ? '${unmarked.length} register pending'
                    : 'All synced today',
                icon: Icons.check_circle_rounded,
                accentColor: StaffOpsColors.emerald,
                onTap: () => context.push('/teacher/attendance'),
              ),
              OpsKpiCard(
                label: 'Arrangements',
                value: _loading ? '...' : '$arrangementsCount',
                subtext: 'Substitutions today',
                icon: Icons.shuffle_rounded,
                accentColor: StaffOpsColors.indigo,
                onTap: () => context.push('/staff/arrangements'),
              ),
              OpsKpiCard(
                label: 'Staff Leaves',
                value: _loading ? '...' : '$pendingStaffLeaves',
                subtext: 'Pending review',
                icon: Icons.pending_actions_rounded,
                accentColor: StaffOpsColors.amber,
                onTap: () => context.push('/staff/attendance?tab=leaves'),
              ),
            ],
          ),

          // 3. UNMARKED CLASSES ALERT
          if (unmarked.isNotEmpty &&
              _summary?['offDayInfo']?['isOffDay'] != true)
            Container(
              margin: const EdgeInsets.only(top: 14),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color:
                    StaffOpsColors.rose.withValues(alpha: isDark ? 0.16 : 0.08),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(
                  color: StaffOpsColors.rose.withValues(alpha: 0.35),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          const Icon(
                            Icons.warning_amber_rounded,
                            color: StaffOpsColors.rose,
                            size: 18,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            'UNMARKED REGISTERS (${unmarked.length})',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w900,
                              color: StaffOpsColors.rose,
                            ),
                          ),
                        ],
                      ),
                      TextButton(
                        onPressed: () => context.push('/teacher/attendance'),
                        style: TextButton.styleFrom(
                          padding: EdgeInsets.zero,
                          minimumSize: const Size(50, 24),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        child: const Text(
                          'Mark Now →',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            color: StaffOpsColors.rose,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: unmarked
                        .take(8)
                        .map(
                          (c) => Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 9,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: cardBg,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color:
                                    StaffOpsColors.rose.withValues(alpha: 0.35),
                              ),
                            ),
                            child: Text(
                              'Class $c',
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: StaffOpsColors.rose,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ],
              ),
            ),

          // 4. PERSONAL SUBSTITUTION DUTIES (IF ANY)
          if (_myDuties.isNotEmpty) ...[
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: StaffOpsColors.indigo
                    .withValues(alpha: isDark ? 0.2 : 0.08),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(
                  color: StaffOpsColors.indigo.withValues(alpha: 0.35),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'YOUR ARRANGEMENT DUTIES TODAY (${_myDuties.length})',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w900,
                      color: StaffOpsColors.indigo,
                    ),
                  ),
                  const SizedBox(height: 8),
                  ..._myDuties.map(
                    (d) => Container(
                      margin: const EdgeInsets.only(bottom: 6),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: borderCol),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Class ${d.grade} • ${d.subject}',
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w800,
                                    color: textPrimary,
                                  ),
                                ),
                                Text(
                                  '${d.startTime} - ${d.endTime} • For ${d.absentTeacherName}',
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: textMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          TextButton(
                            onPressed: () => context.push('/teaching-logs'),
                            child: const Text('Log'),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],

          // 5. SECTION A: OPERATIONS & DELEGATED CONTROLS
          if (ops.isNotEmpty) ...[
            _sectionHeader(
              'Operations & Delegated Controls',
              '${ops.length} Modules',
              textMuted,
            ),
            _moduleGrid(ops),
          ],

          // 6. SECTION B: MY TEACHING WORKSPACE
          if (teaching.isNotEmpty) ...[
            _sectionHeader(
              'My Teaching Workspace',
              '${teaching.length} Modules',
              textMuted,
            ),
            _moduleGrid(teaching),
          ],

          // 7. SECTION C: COMMUNICATION & SELF SERVICE
          if (self.isNotEmpty) ...[
            _sectionHeader(
              'Communication & Self Service',
              '${self.length} Modules',
              textMuted,
            ),
            _moduleGrid(self),
          ],

          // 8. PENDING STAFF LEAVES QUICK QUEUE
          if (_pendingLeaves.isNotEmpty) ...[
            _sectionHeader(
              'Pending Staff Leaves',
              '${_pendingLeaves.length}',
              textMuted,
            ),
            ..._pendingLeaves.map(
              (lv) => InkWell(
                onTap: () => context.push('/staff/attendance?tab=leaves'),
                borderRadius: BorderRadius.circular(18),
                child: Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: borderCol),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              lv.staffName,
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w800,
                                color: textPrimary,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${lv.leaveType} (${lv.totalDays}d) • ${lv.fromDate}',
                              style: const TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                                color: StaffOpsColors.primary,
                              ),
                            ),
                            Text(
                              lv.reason,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11,
                                color: textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const OpsStatusPill(
                        text: 'Review',
                        color: StaffOpsColors.amber,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _sectionHeader(String title, String count, Color textMuted) {
    return Padding(
      padding: const EdgeInsets.only(top: 22, bottom: 10, left: 2, right: 2),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            title.toUpperCase(),
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w900,
              color: textMuted,
              letterSpacing: 0.9,
              fontStyle: FontStyle.italic,
            ),
          ),
          Text(
            count,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: textMuted,
            ),
          ),
        ],
      ),
    );
  }

  Widget _moduleGrid(List<_CoordModule> items) {
    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: items.length,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12,
        crossAxisSpacing: 12,
        childAspectRatio: 1.24,
      ),
      itemBuilder: (_, idx) {
        final m = items[idx];
        return OpsModuleTile(
          title: m.title,
          subtitle: m.subtitle,
          icon: m.icon,
          color: m.color,
          badge: m.badge,
          onTap: () => context.push(m.path),
        );
      },
    );
  }
}

class _CoordModule {
  final String title;
  final String subtitle;
  final IconData icon;
  final Color color;
  final String path;
  final int badge;

  _CoordModule({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.color,
    required this.path,
    this.badge = 0,
  });
}
