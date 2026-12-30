import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';

import '../../../shared/widgets/global_sidebar_wrapper.dart';
import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/utils/permissions_helper.dart';

// In-memory cache so returning from modules never flickers
Map<String, dynamic>? _cachedTeacherDashboard;

class TeacherHome extends ConsumerStatefulWidget {
  final String searchQuery;

  const TeacherHome({super.key, this.searchQuery = ''});

  @override
  ConsumerState<TeacherHome> createState() => _TeacherHomeState();
}

class _TeacherHomeState extends ConsumerState<TeacherHome> {

  // Live Dashboard Snapshot
  String? assignedClass;
  bool isHoliday = false;
  String? holidayTitle;
  String? offDayType; // 'Sunday' | 'Holiday' | 'PTM' | null
  int totalStudents = 0;
  bool isMarked = false;
  String? markedAt;
  int presentCount = 0;
  int lateCount = 0;
  int absentCount = 0;
  int onLeaveCount = 0;
  int attendancePercentage = 0;
  int pendingLeavesCount = 0;
  int supportCount = 0;
  int unreadNotices = 0;
  String? latestNoticeTitle;
  List<Map<String, dynamic>> absentStudents = [];
  List<Map<String, dynamic>> lateStudents = [];
  Map<String, dynamic>? currentUser;
  List<Map<String, dynamic>> arrangementDuties = [];

  @override
  void initState() {
    super.initState();
    if (_cachedTeacherDashboard != null) {
      _applySnapshot(_cachedTeacherDashboard!, notify: false);
    }
    _fetchDashboard();
  }

  void _applySnapshot(Map<String, dynamic> d, {bool notify = true}) {
    void update() {
      assignedClass = d['assignedClass']?.toString();
      isHoliday = d['isHoliday'] == true;
      holidayTitle = d['holidayTitle']?.toString();
      offDayType = d['offDayType']?.toString();
      totalStudents = ((d['totalStudents'] ?? 0) as num).toInt();
      isMarked = d['isMarked'] == true;
      markedAt = d['markedAt']?.toString();
      presentCount = ((d['presentCount'] ?? 0) as num).toInt();
      lateCount = ((d['lateCount'] ?? 0) as num).toInt();
      absentCount = ((d['absentCount'] ?? 0) as num).toInt();
      onLeaveCount = ((d['onLeaveCount'] ?? 0) as num).toInt();
      attendancePercentage = ((d['attendancePercentage'] ?? 0) as num).toInt();
      pendingLeavesCount = ((d['pendingLeavesCount'] ?? 0) as num).toInt();
      supportCount = ((d['supportCount'] ?? 0) as num).toInt();
      unreadNotices = ((d['unreadNotices'] ?? 0) as num).toInt();
      latestNoticeTitle = d['latestNoticeTitle']?.toString();
      absentStudents = (d['absentStudents'] is List)
          ? (d['absentStudents'] as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : [];
      lateStudents = (d['lateStudents'] is List)
          ? (d['lateStudents'] as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : [];
    }

    if (notify && mounted) {
      setState(update);
    } else {
      update();
    }
  }

  // Silent Fetch: No full-screen loader on Home
  Future<void> _fetchDashboard() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final rawU = prefs.getString('user');
      Map<String, dynamic>? localUser =
          rawU != null ? Map<String, dynamic>.from(jsonDecode(rawU)) : null;

      final results = await Future.wait([
        ApiClient.dio
            .get('/attendance/teacher/home-summary')
            .then<dynamic>((r) => r.data)
            .catchError((_) => null),
        ApiClient.dio
            .get('/support/pending-count')
            .then<dynamic>((r) => r.data)
            .catchError((_) => null),
        ApiClient.dio
            .get('/notices/my-notices')
            .then<dynamic>((r) => r.data)
            .catchError((_) => null),
        ApiClient.dio
            .get('/leaves/pending-count')
            .then<dynamic>((r) => r.data)
            .catchError((_) => null),
        ApiClient.dio
            .get('/staff-ops/arrangements/my-duties')
            .then<dynamic>((r) => r.data)
            .catchError((_) => {'duties': []}),
        ApiClient.dio
            .get('/auth/me')
            .then<dynamic>((r) => r.data)
            .catchError((_) => null),
      ]);

      // Live permission sync
      if (results[5] is Map && localUser != null) {
        final fresh = Map<String, dynamic>.from(results[5]);
        localUser = {
          ...localUser,
          'permissions': fresh['permissions'] ?? {},
          'allowedClasses': fresh['allowedClasses'] ?? [],
          'assignedClass': fresh['assignedClass'],
        };
        await prefs.setString('user', jsonEncode(localUser));
      }

      final List<Map<String, dynamic>> dutiesList =
          (results[4] is Map && results[4]['duties'] is List)
              ? (results[4]['duties'] as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : <Map<String, dynamic>>[];

      if (mounted) {
        setState(() {
          currentUser = localUser;
          arrangementDuties = dutiesList;
        });
      }

      final Map<String, dynamic> sum =
          results[0] is Map ? Map<String, dynamic>.from(results[0]) : {};
      final Map<String, dynamic> sup =
          results[1] is Map ? Map<String, dynamic>.from(results[1]) : {};
      final Map<String, dynamic> not =
          results[2] is Map ? Map<String, dynamic>.from(results[2]) : {};
      final Map<String, dynamic> lv =
          results[3] is Map ? Map<String, dynamic>.from(results[3]) : {};

      String? firstNotice;
      final dynamic nList = not['notices'] ?? not['data'];
      if (nList is List && nList.isNotEmpty && nList.first is Map) {
        firstNotice = nList.first['title']?.toString();
      }

      final Map<String, dynamic> snapshot = {
        'assignedClass': sum['assignedClass'],
        'isHoliday': sum['isHoliday'] == true,
        'holidayTitle': sum['holidayTitle'],
        'offDayType': sum['offDayType'],
        'totalStudents': sum['totalStudents'] ?? 0,
        'isMarked': sum['isMarked'] == true,
        'markedAt': sum['markedAt'],
        'presentCount': sum['presentCount'] ?? 0,
        'lateCount': sum['lateCount'] ?? 0,
        'absentCount': sum['absentCount'] ?? 0,
        'onLeaveCount': sum['onLeaveCount'] ?? 0,
        'attendancePercentage': sum['attendancePercentage'] ?? 0,
        'pendingLeavesCount': sum['pendingLeavesCount'] ?? (lv['count'] ?? 0),
        'supportCount': sup['count'] ?? 0,
        'unreadNotices': not['unreadCount'] ?? 0,
        'latestNoticeTitle': firstNotice,
        'absentStudents': sum['absentStudents'] ?? [],
        'lateStudents': sum['lateStudents'] ?? [],
      };

      _cachedTeacherDashboard = snapshot;
      _applySnapshot(snapshot);
    } catch (err) {
      debugPrint("Teacher Home Sync Error: $err");
    }
  }

  Future<void> _openRoute(String path) async {
    await context.push(path);
    if (mounted) _fetchDashboard();
  }

  @override
  Widget build(BuildContext context) {
    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor =
        isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color subCardBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final String query = widget.searchQuery.trim().toLowerCase();

    final topRowModules = [
      {
        'title': 'Attendance',
        'subtitle': assignedClass != null ? 'Class $assignedClass' : 'Mark Daily',
        'icon': Icons.fact_check_rounded,
        'path': '/teacher/attendance',
        'bg': 0xFFECFDF5,
        'iconBg': 0xFFD1FAE5,
        'iconColor': 0xFF059669,
        'darkBg': 0xFF064E3B,
        'darkIconBg': 0xFF047857,
        'darkIconColor': 0xFF6EE7B7,
      },
      {
        'title': 'Schedule',
        'subtitle': 'Timetable',
        'icon': Icons.calendar_month_rounded,
        'path': '/teacher/timetable',
        'bg': 0xFFEEF2FF,
        'iconBg': 0xFFE0E7FF,
        'iconColor': 0xFF4F46E5,
        'darkBg': 0xFF1E1B4B,
        'darkIconBg': 0xFF312E81,
        'darkIconColor': 0xFFA5B4FC,
      },
    ];

    final midRowModules = [
      {
        'title': 'Class List',
        'icon': Icons.people_alt_rounded,
        'path': '/teacher/students',
        'bg': 0xFFE0F2FE,
        'iconBg': 0xFFBAE6FD,
        'iconColor': 0xFF0284C7,
        'darkBg': 0xFF0C4A6E,
        'darkIconBg': 0xFF0369A1,
        'darkIconColor': 0xFF7DD3FC,
      },
      {
        'title': 'Assignments',
        'icon': Icons.note_add_rounded,
        'path': '/teacher/assignments',
        'bg': 0xFFF3E8FF,
        'iconBg': 0xFFE9D5FF,
        'iconColor': 0xFF7C3AED,
        'darkBg': 0xFF3B0764,
        'darkIconBg': 0xFF581C87,
        'darkIconColor': 0xFFD8B4FE,
      },
      {
        'title': 'Notice Feed',
        'icon': Icons.campaign_rounded,
        'path': '/notice-feed',
        'badge': unreadNotices,
        'bg': 0xFFFFF7ED,
        'iconBg': 0xFFFED7AA,
        'iconColor': 0xFFEA580C,
        'darkBg': 0xFF431407,
        'darkIconBg': 0xFF7C2D12,
        'darkIconColor': 0xFFFDBA74,
      },
    ];

    final dockModules = [
      {'title': 'Leaves', 'icon': Icons.assignment_ind_rounded, 'path': '/teacher/leave-requests', 'badge': pendingLeavesCount},
      {'title': 'Support', 'icon': Icons.chat_bubble_rounded, 'path': '/teacher/support', 'badge': supportCount},
      {'title': 'Broadcast', 'icon': Icons.smart_toy_rounded, 'path': '/teacher/notices'},
      {'title': 'Syllabus', 'icon': Icons.layers_rounded, 'path': '/teacher/upload-syllabus'},
      {'title': 'Live Class', 'icon': Icons.videocam_rounded, 'path': '/teacher/live-class'},
      {'title': 'Datesheet', 'icon': Icons.event_note_rounded, 'path': '/teacher/datesheet'},
      {'title': 'Results', 'icon': Icons.bar_chart_rounded, 'path': '/teacher/results'},
      {'title': 'Calendar', 'icon': Icons.event_available_rounded, 'path': '/teacher/calendar'},
      {'title': 'Teach Plans', 'icon': Icons.assignment_turned_in_rounded, 'path': '/my-teaching-plan'},
      {'title': 'Teach Log', 'icon': Icons.edit_note_rounded, 'path': '/teaching-logs'},
      {'title': 'My QR Att.', 'icon': Icons.qr_code_scanner_rounded, 'path': '/staff/my-attendance'},
      {'title': 'Payslips', 'icon': Icons.account_balance_wallet_rounded, 'path': '/staff/my-payslips'},
      {'title': 'My Bus', 'icon': Icons.directions_bus_rounded, 'path': '/transport'},
    ];

    // If user is searching from Navbar, search across ALL modules
    final allSearchable = [
      ...topRowModules,
      ...midRowModules,
      ...dockModules,
    ];
    final searchMatches = query.isEmpty
        ? const []
        : allSearchable
            .where((m) =>
                m['title'].toString().toLowerCase().contains(query))
            .toList();

    final String todayLabel =
        DateFormat('EEE, dd MMM').format(DateTime.now());
    final DateTime? markedDt =
        markedAt != null ? DateTime.tryParse(markedAt!)?.toLocal() : null;
    final String? markedTimeStr =
        markedDt != null ? DateFormat('hh:mm a').format(markedDt) : null;

    final bool hasOffDayPause = isHoliday && !isMarked;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        GlobalSidebarController.handleHomeBackPress(context, isDarkMode);
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        color: bgColor,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 110),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // ============================================================
              // SEARCH MODE RESULTS (WHEN TYPING IN NAVBAR SEARCH)
              // ============================================================
              if (query.isNotEmpty) ...[
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: cardColor,
                    borderRadius: BorderRadius.circular(28),
                    border: Border.all(color: cardBorder),
                  ),
                  child: searchMatches.isEmpty
                      ? Padding(
                          padding: const EdgeInsets.symmetric(vertical: 28),
                          child: Column(
                            children: [
                              Icon(Icons.search_off_rounded,
                                  size: 40, color: textSecondary),
                              const SizedBox(height: 10),
                              Text(
                                "NO MODULE FOUND",
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w900,
                                  color: textSecondary,
                                  letterSpacing: 1.5,
                                ),
                              ),
                            ],
                          ),
                        )
                      : GridView.builder(
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          padding: EdgeInsets.zero,
                          itemCount: searchMatches.length,
                          gridDelegate:
                              const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 4,
                            childAspectRatio: 0.85,
                            crossAxisSpacing: 8,
                            mainAxisSpacing: 12,
                          ),
                          itemBuilder: (_, i) => _buildDockItem(
                            searchMatches[i],
                            isDarkMode,
                            textSecondary,
                          ),
                        ),
                ),
              ] else ...[
                // ============================================================
                // 1. LIVE CLASS ATTENDANCE SNAPSHOT CARD (MOBILE HERO)
                // ============================================================
                if (assignedClass != null) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: cardColor,
                      borderRadius: BorderRadius.circular(28),
                      border: Border.all(color: cardBorder),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(
                              alpha: isDarkMode ? 0.25 : 0.05),
                          blurRadius: 16,
                          offset: const Offset(0, 6),
                        ),
                      ],
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Header Row: Class Pill + Status Badge
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF42A5F5)
                                        .withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Text(
                                    "CLASS $assignedClass",
                                    style: const TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF1E6FD9),
                                      letterSpacing: 0.6,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  todayLabel,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: textSecondary,
                                  ),
                                ),
                              ],
                            ),
                            _buildStatusPill(
                              hasOffDayPause: hasOffDayPause,
                              offDayType: offDayType,
                              isMarked: isMarked,
                              markedTimeStr: markedTimeStr,
                            ),
                          ],
                        ),

                        const SizedBox(height: 14),

                        // 4 Live Stat Boxes (Present / Late / Absent / Leave)
                        Row(
                          children: [
                            _buildMiniStat(
                              label: "Present",
                              value: isMarked ? "$presentCount" : "—",
                              color: const Color(0xFF10B981),
                              isDarkMode: isDarkMode,
                            ),
                            const SizedBox(width: 8),
                            _buildMiniStat(
                              label: "Late",
                              value: isMarked ? "$lateCount" : "—",
                              color: const Color(0xFFD97706),
                              isDarkMode: isDarkMode,
                            ),
                            const SizedBox(width: 8),
                            _buildMiniStat(
                              label: "Absent",
                              value: isMarked ? "$absentCount" : "—",
                              color: const Color(0xFFF43F5E),
                              isDarkMode: isDarkMode,
                            ),
                            const SizedBox(width: 8),
                            _buildMiniStat(
                              label: "Leave",
                              value: "$onLeaveCount",
                              color: const Color(0xFF6366F1),
                              isDarkMode: isDarkMode,
                            ),
                          ],
                        ),

                        const SizedBox(height: 12),

                        // Attendance Progress Bar
                        Row(
                          children: [
                            Expanded(
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: LinearProgressIndicator(
                                  value: isMarked
                                      ? (attendancePercentage / 100.0)
                                          .clamp(0.0, 1.0)
                                      : 0.0,
                                  minHeight: 7,
                                  backgroundColor: isDarkMode
                                      ? const Color(0xFF0F172A)
                                      : const Color(0xFFF1F5F9),
                                  valueColor: AlwaysStoppedAnimation(
                                    isMarked
                                        ? const Color(0xFF10B981)
                                        : const Color(0xFFCBD5E1),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Text(
                              isMarked
                                  ? "$attendancePercentage% (${presentCount + lateCount}/$totalStudents)"
                                  : "$totalStudents Students",
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: textSecondary,
                              ),
                            ),
                          ],
                        ),

                        // Today's Absent / Late Quick Chips
                        if (isMarked &&
                            (absentStudents.isNotEmpty ||
                                lateStudents.isNotEmpty)) ...[
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              ...absentStudents.take(4).map((s) => Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 8, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF43F5E)
                                          .withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      "${s['name']} • A",
                                      style: const TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w800,
                                        color: Color(0xFFE11D48),
                                      ),
                                    ),
                                  )),
                              ...lateStudents.take(3).map((s) => Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 8, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF59E0B)
                                          .withValues(alpha: 0.15),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      "${s['name']} • L",
                                      style: const TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w800,
                                        color: Color(0xFFB45309),
                                      ),
                                    ),
                                  )),
                            ],
                          ),
                        ],

                        const SizedBox(height: 14),

                        // Primary 1-Tap Action Button
                        GestureDetector(
                          onTap: () => _openRoute('/teacher/attendance'),
                          child: Container(
                            width: double.infinity,
                            padding: const EdgeInsets.symmetric(vertical: 13),
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                colors: hasOffDayPause
                                    ? (offDayType == 'PTM'
                                        ? [
                                            const Color(0xFF7C3AED),
                                            const Color(0xFF6D28D9)
                                          ]
                                        : [
                                            const Color(0xFF475569),
                                            const Color(0xFF334155)
                                          ])
                                    : isMarked
                                        ? [
                                            const Color(0xFF42A5F5),
                                            const Color(0xFF1E6FD9)
                                          ]
                                        : [
                                            const Color(0xFFF43F5E),
                                            const Color(0xFFE11D48)
                                          ],
                              ),
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(
                                  hasOffDayPause
                                      ? Icons.lock_clock_rounded
                                      : isMarked
                                          ? Icons.edit_calendar_rounded
                                          : Icons.how_to_reg_rounded,
                                  color: Colors.white,
                                  size: 17,
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  hasOffDayPause
                                      ? "${holidayTitle ?? 'Holiday'} • Paused"
                                      : isMarked
                                          ? "UPDATE TODAY'S ATTENDANCE"
                                          : "TAKE TODAY'S ATTENDANCE",
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w900,
                                    color: Colors.white,
                                    letterSpacing: 0.6,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                ],

                if (arrangementDuties.isNotEmpty) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(15),
                    decoration: BoxDecoration(
                      color: const Color(0xFF4F46E5)
                          .withValues(alpha: isDarkMode ? 0.22 : 0.08),
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(
                        color: const Color(0xFF4F46E5).withValues(alpha: 0.35),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              "TODAY'S ARRANGEMENTS (${arrangementDuties.length})",
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF4F46E5),
                                letterSpacing: 0.8,
                              ),
                            ),
                            GestureDetector(
                              onTap: () => _openRoute('/teacher/timetable'),
                              child: const Text(
                                "Schedule →",
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF4F46E5),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        ...arrangementDuties.map(
                          (d) => Container(
                            margin: const EdgeInsets.only(bottom: 7),
                            padding: const EdgeInsets.symmetric(
                                horizontal: 12, vertical: 10),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        "Class ${d['grade']} • ${d['subject']}",
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                      Text(
                                        "${d['startTime']} - ${d['endTime']} • For ${d['absentTeacherName'] ?? 'Absent'}",
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w700,
                                          color: textSecondary,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                TextButton(
                                  onPressed: () =>
                                      _openRoute('/teaching-logs'),
                                  child: const Text(
                                    "Log",
                                    style: TextStyle(
                                      fontWeight: FontWeight.w900,
                                      fontSize: 11.5,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                ],

                // ============================================================
                // 2. ACTIONABLE QUICK STRIP (LEAVES + SUPPORT + NOTICE)
                // ============================================================
                Row(
                  children: [
                    Expanded(
                      child: GestureDetector(
                        onTap: () => _openRoute('/teacher/leave-requests'),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 12),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: cardBorder),
                          ),
                          child: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(8),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFF59E0B)
                                      .withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: const Icon(
                                    Icons.assignment_ind_rounded,
                                    color: Color(0xFFD97706),
                                    size: 18),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      "Leaves",
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w900,
                                        color: textPrimary,
                                      ),
                                    ),
                                    Text(
                                      pendingLeavesCount > 0
                                          ? "$pendingLeavesCount Pending"
                                          : "All Clear",
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w700,
                                        color: pendingLeavesCount > 0
                                            ? const Color(0xFFE11D48)
                                            : textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: GestureDetector(
                        onTap: () => _openRoute('/teacher/support'),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 12),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: cardBorder),
                          ),
                          child: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(8),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF42A5F5)
                                      .withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: const Icon(Icons.chat_bubble_rounded,
                                    color: Color(0xFF42A5F5), size: 18),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      "Support",
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w900,
                                        color: textPrimary,
                                      ),
                                    ),
                                    Text(
                                      supportCount > 0
                                          ? "$supportCount Unread"
                                          : "No Queries",
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w700,
                                        color: supportCount > 0
                                            ? const Color(0xFFE11D48)
                                            : textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),

                // Latest Notice Slim Strip
                if (latestNoticeTitle != null &&
                    latestNoticeTitle!.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  GestureDetector(
                    onTap: () => _openRoute('/notice-feed'),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 11),
                      decoration: BoxDecoration(
                        color: subCardBg,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: cardBorder),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.notifications_active_rounded,
                              size: 16, color: Color(0xFFEA580C)),
                          const SizedBox(width: 9),
                          Expanded(
                            child: Text(
                              latestNoticeTitle!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                                color: textPrimary,
                              ),
                            ),
                          ),
                          Icon(Icons.chevron_right_rounded,
                              size: 18, color: textSecondary),
                        ],
                      ),
                    ),
                  ),
                ],

                const SizedBox(height: 16),

                // ============================================================
                // 3. TOP ROW HIGHLIGHTS (2x1)
                // ============================================================
                Row(
                  children: [
                    Expanded(
                      child: _buildLargeCard(topRowModules[0], isDarkMode),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _buildLargeCard(topRowModules[1], isDarkMode),
                    ),
                  ],
                ),

                const SizedBox(height: 12),

                // ============================================================
                // 4. MID ROW CARDS (3x1)
                // ============================================================
                Row(
                  children: [
                    Expanded(
                      child: _buildCompactCard(midRowModules[0], isDarkMode),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _buildCompactCard(midRowModules[1], isDarkMode),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _buildCompactCard(midRowModules[2], isDarkMode),
                    ),
                  ],
                ),

                const SizedBox(height: 16),

                // ============================================================
                // 5. ALL TEACHING TOOLS DOCK (4-COLUMN CLEAN GRID)
                // ============================================================
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(12, 16, 12, 14),
                  decoration: BoxDecoration(
                    color: cardColor,
                    borderRadius: BorderRadius.circular(30),
                    border: Border.all(color: cardBorder),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Padding(
                        padding: const EdgeInsets.only(left: 8, bottom: 14),
                        child: Text(
                          "TEACHING TOOLS",
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            color: textSecondary,
                            letterSpacing: 1.3,
                            fontStyle: FontStyle.italic,
                          ),
                        ),
                      ),
                      GridView.builder(
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        padding: EdgeInsets.zero,
                        itemCount: dockModules.length,
                        gridDelegate:
                            const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 4,
                          childAspectRatio: 0.86,
                          crossAxisSpacing: 6,
                          mainAxisSpacing: 12,
                        ),
                        itemBuilder: (_, i) => _buildDockItem(
                          dockModules[i],
                          isDarkMode,
                          textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                ...(() {
                  final delegated = <Map<String, dynamic>>[
                    if (hasUserPermission(currentUser, 'proxyAttendance'))
                      {'title': 'Proxy Att.', 'icon': Icons.fact_check_rounded, 'path': '/teacher/attendance'},
                    if (hasUserPermission(currentUser, 'manageStaffAttendance'))
                      {'title': 'Staff QR', 'icon': Icons.qr_code_2_rounded, 'path': '/staff/attendance'},
                    if (hasUserPermission(currentUser, 'manageArrangements'))
                      {'title': 'Arrange', 'icon': Icons.shuffle_rounded, 'path': '/staff/arrangements'},
                    if (hasUserPermission(currentUser, 'viewTeachingLogs'))
                      {'title': 'Audit Logs', 'icon': Icons.menu_book_rounded, 'path': '/teaching-logs/audit'},
                    if (hasUserPermission(currentUser, 'manageTeachingPlans'))
                      {'title': 'Planner', 'icon': Icons.event_note_rounded, 'path': '/teaching-planner'},
                    if (hasUserPermission(currentUser, 'manageTimetable'))
                      {'title': 'Timetable', 'icon': Icons.table_chart_rounded, 'path': '/admin/timetable'},
                    if (hasUserPermission(currentUser, 'manageDatesheet'))
                      {'title': 'Datesheet', 'icon': Icons.calendar_month_rounded, 'path': '/admin/datesheet'},
                    if (hasUserPermission(currentUser, 'manageAdmitCards'))
                      {'title': 'Admit Card', 'icon': Icons.badge_rounded, 'path': '/admin/admit-card'},
                    if (hasUserPermission(currentUser, 'manageCalendar'))
                      {'title': 'Calendar', 'icon': Icons.event_note_rounded, 'path': '/admin/academic-calendar'},
                    if (hasUserPermission(currentUser, 'manageNotices'))
                      {'title': 'Global Msg', 'icon': Icons.campaign_rounded, 'path': '/admin/global-notice'},
                    if (hasUserPermission(currentUser, 'manageFeedback'))
                      {'title': 'Feedback', 'icon': Icons.reviews_rounded, 'path': '/admin/feedback'},
                    if (hasUserPermission(currentUser, 'manageSessionUpgrade'))
                      {'title': 'Session', 'icon': Icons.bolt_rounded, 'path': '/admin/session-upgrade'},
                  ];
                  if (delegated.isEmpty) return <Widget>[];
                  return [
                    const SizedBox(height: 16),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.fromLTRB(12, 16, 12, 14),
                      decoration: BoxDecoration(
                        color: cardColor,
                        borderRadius: BorderRadius.circular(30),
                        border: Border.all(
                          color: const Color(0xFF42A5F5).withValues(alpha: 0.45),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Padding(
                            padding: EdgeInsets.only(left: 8, bottom: 14),
                            child: Text(
                              "DELEGATED ADMIN POWERS",
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF1E6FD9),
                                letterSpacing: 1.3,
                                fontStyle: FontStyle.italic,
                              ),
                            ),
                          ),
                          GridView.builder(
                            shrinkWrap: true,
                            physics: const NeverScrollableScrollPhysics(),
                            padding: EdgeInsets.zero,
                            itemCount: delegated.length,
                            gridDelegate:
                                const SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: 4,
                              childAspectRatio: 0.86,
                              crossAxisSpacing: 6,
                              mainAxisSpacing: 12,
                            ),
                            itemBuilder: (_, i) => _buildDockItem(
                              delegated[i],
                              isDarkMode,
                              textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ];
                })(),
              ],
            ],
          ),
        ),
      ),
    );
  }

  // =========================================================================
  // HELPER WIDGETS
  // =========================================================================

  Widget _buildStatusPill({
    required bool hasOffDayPause,
    required String? offDayType,
    required bool isMarked,
    required String? markedTimeStr,
  }) {
    Color tone;
    String text;
    if (hasOffDayPause) {
      tone = offDayType == 'PTM'
          ? const Color(0xFF7C3AED)
          : const Color(0xFF0284C7);
      text = "${offDayType ?? 'OFF'} • PAUSED";
    } else if (isMarked) {
      tone = const Color(0xFF10B981);
      text = markedTimeStr != null ? "MARKED • $markedTimeStr" : "MARKED ✓";
    } else {
      tone = const Color(0xFFF43F5E);
      text = "NOT MARKED";
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: tone.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 9,
          fontWeight: FontWeight.w900,
          color: tone,
          letterSpacing: 0.4,
        ),
      ),
    );
  }

  Widget _buildMiniStat({
    required String label,
    required String value,
    required Color color,
    required bool isDarkMode,
  }) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
        decoration: BoxDecoration(
          color: color.withValues(alpha: isDarkMode ? 0.16 : 0.09),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: color.withValues(alpha: 0.25)),
        ),
        child: Column(
          children: [
            Text(
              value,
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w900,
                color: color,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                color: color.withValues(alpha: 0.9),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLargeCard(Map<String, dynamic> m, bool isDarkMode) {
    final Color bg = isDarkMode ? Color(m['darkBg']) : Color(m['bg']);
    final Color iconBg =
        isDarkMode ? Color(m['darkIconBg']) : Color(m['iconBg']);
    final Color iconCol =
        isDarkMode ? Color(m['darkIconColor']) : Color(m['iconColor']);
    final Color titleCol =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final Color subCol =
        isDarkMode ? const Color(0xFFCBD5E1) : const Color(0xFF64748B);

    return GestureDetector(
      onTap: () => _openRoute(m['path']),
      child: Container(
        height: 112,
        padding: const EdgeInsets.all(15),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(28),
          border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  m['title'],
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w900,
                    color: titleCol,
                    fontStyle: FontStyle.italic,
                    height: 1.1,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  m['subtitle'] ?? '',
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                    color: subCol,
                  ),
                ),
              ],
            ),
            Align(
              alignment: Alignment.bottomRight,
              child: Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Icon(m['icon'], color: iconCol, size: 22),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCompactCard(Map<String, dynamic> m, bool isDarkMode) {
    final Color bg = isDarkMode ? Color(m['darkBg']) : Color(m['bg']);
    final Color iconBg =
        isDarkMode ? Color(m['darkIconBg']) : Color(m['iconBg']);
    final Color iconCol =
        isDarkMode ? Color(m['darkIconColor']) : Color(m['iconColor']);
    final Color titleCol =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final int badge = ((m['badge'] ?? 0) as num).toInt();

    return GestureDetector(
      onTap: () => _openRoute(m['path']),
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Container(
            width: double.infinity,
            height: 92,
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  m['title'],
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w900,
                    color: titleCol,
                    fontStyle: FontStyle.italic,
                    height: 1.1,
                  ),
                ),
                Align(
                  alignment: Alignment.bottomRight,
                  child: Container(
                    padding: const EdgeInsets.all(6),
                    decoration: BoxDecoration(
                      color: iconBg,
                      borderRadius: BorderRadius.circular(13),
                    ),
                    child: Icon(m['icon'], color: iconCol, size: 18),
                  ),
                ),
              ],
            ),
          ),
          if (badge > 0)
            Positioned(
              top: -4,
              right: -2,
              child: Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: const Color(0xFFEF4444),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  "$badge",
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildDockItem(
    Map<String, dynamic> m,
    bool isDarkMode,
    Color textColor,
  ) {
    final int badge = ((m['badge'] ?? 0) as num).toInt();
    final Color iconBoxBg =
        isDarkMode ? const Color(0xFF0C4A6E) : const Color(0xFFE3F2FD);
    final Color iconColor =
        isDarkMode ? const Color(0xFF7DD3FC) : const Color(0xFF2196F3);

    return GestureDetector(
      onTap: () => _openRoute(m['path']),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: iconBoxBg,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Icon(m['icon'], color: iconColor, size: 21),
              ),
              if (badge > 0)
                Positioned(
                  top: -4,
                  right: -4,
                  child: Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                    decoration: BoxDecoration(
                      color: const Color(0xFFEF4444),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: isDarkMode
                            ? const Color(0xFF1E293B)
                            : Colors.white,
                        width: 1.5,
                      ),
                    ),
                    child: Text(
                      "$badge",
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 8.5,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            m['title'],
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w800,
              color: textColor,
            ),
          ),
        ],
      ),
    );
  }
}