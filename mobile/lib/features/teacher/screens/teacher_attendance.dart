import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class TeacherAttendance extends ConsumerStatefulWidget {
  const TeacherAttendance({super.key});

  @override
  ConsumerState<TeacherAttendance> createState() => _TeacherAttendanceState();
}

class _TeacherAttendanceState extends ConsumerState<TeacherAttendance> {
  bool isLoading = true;
  bool isSaving = false;
  bool isUpdateMode = false;
  bool isDateOpen = false;

  String? assignedClass;
  String _userRole = 'teacher';
  String? _ownAssignedClass;
  List<String> availableClasses = [];
  String? selectedGrade;
  bool canProxy = false;
  bool isProxyMode = false;
  DateTime? sessionStartDate;
  DateTime selectedDate = _dateOnly(DateTime.now());
  DateTime viewDate = DateTime.now();

  int pendingLeaveCount = 0;
  String searchQuery = '';
  String statusFilter = 'ALL'; // ALL | Present | Late | Absent | On Leave
  String savedSnapshot = '';

  List<Map<String, dynamic>> students = [];

  // Holiday / Sunday / PTM Lock states
  bool _serverIsOffDay = false;
  String? _serverOffType;
  String _serverOffTitle = '';
  String _serverOffReason = '';
  Map<String, Map<String, dynamic>> blockedDatesMap = {};

  final TextEditingController _searchCtrl = TextEditingController();

  static DateTime _dateOnly(DateTime dt) => DateTime(dt.year, dt.month, dt.day);

  String _ymd(DateTime dt) => DateFormat('yyyy-MM-dd').format(dt);
  String get _homeRoute =>
      _userRole == 'coordinator' ? '/coordinator/dashboard' : '/teacher/home';

  @override
  void initState() {
    super.initState();
    _initData();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _serializeStatuses(List<Map<String, dynamic>> list) => list
      .map((s) =>
          "${s['id']}:${s['onLeave'] == true ? 'On Leave' : s['status']}")
      .join('|');

  int _compareNatural(String a, String b) {
    final reg = RegExp(r'(\d+|\D+)');
    final aParts = reg.allMatches(a).map((m) => m.group(0)!).toList();
    final bParts = reg.allMatches(b).map((m) => m.group(0)!).toList();
    final len = aParts.length < bParts.length ? aParts.length : bParts.length;
    for (int i = 0; i < len; i++) {
      final aNum = int.tryParse(aParts[i]);
      final bNum = int.tryParse(bParts[i]);
      final cmp = (aNum != null && bNum != null)
          ? aNum.compareTo(bNum)
          : aParts[i].toLowerCase().compareTo(bParts[i].toLowerCase());
      if (cmp != 0) return cmp;
    }
    return aParts.length.compareTo(bParts.length);
  }

  Future<void> _initData() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null) {
      final user = jsonDecode(userStr);
      _userRole = (user['role'] ?? 'teacher').toString().toLowerCase();
      _ownAssignedClass = user['assignedClass']?.toString();
      assignedClass = _ownAssignedClass;
    }
    await _fetchData();
  }

  Future<void> _fetchData({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isLoading = true);

    try {
      final formattedDate = _ymd(selectedDate);
      final gradeQuery = (selectedGrade != null && selectedGrade!.isNotEmpty)
          ? '&grade=${Uri.encodeComponent(selectedGrade!)}'
          : '';
      final stdResp = await ApiClient.dio
          .get('/attendance/my-students?date=$formattedDate$gradeQuery');

      final Map<String, dynamic> stdData =
          stdResp.data is Map ? Map<String, dynamic>.from(stdResp.data) : {};

      final String? resolvedClass =
          (stdData['assignedClass'] ?? assignedClass)?.toString();
      assignedClass = resolvedClass;
      selectedGrade = resolvedClass;
      canProxy = stdData['canProxy'] == true;
      isProxyMode = stdData['isProxyMode'] == true;
      final List<String> fetchedClasses = stdData['availableClasses'] is List
          ? (stdData['availableClasses'] as List)
              .map((e) => e.toString())
              .toList()
          : (resolvedClass != null ? [resolvedClass] : []);
      fetchedClasses.sort(_compareNatural);
      availableClasses = fetchedClasses;

      if (resolvedClass == null || resolvedClass.isEmpty) {
        if (mounted) setState(() => isLoading = false);
        return;
      }

      final bool hasOwnClass =
          _ownAssignedClass != null && _ownAssignedClass!.trim().isNotEmpty;

      final secondaryResults = await Future.wait([
        ApiClient.dio
            .get(
              '/attendance/view?grade=${Uri.encodeComponent(resolvedClass)}&date=$formattedDate',
            )
            .then<dynamic>((r) => r.data)
            .catchError((_) => null),
        hasOwnClass
            ? ApiClient.dio
                .get('/leaves/pending-count')
                .then<dynamic>((r) => r.data)
                .catchError((_) => null)
            : Future.value(null),
      ]);

      final dynamic existingData = secondaryResults[0];
      final dynamic leavesData = secondaryResults[1];

      final List<dynamic> stdList =
          List<dynamic>.from(stdData['students'] ?? []);
      stdList.sort((a, b) => _compareNatural(
            (a['enrollmentNo'] ?? '').toString(),
            (b['enrollmentNo'] ?? '').toString(),
          ));

      final List<dynamic> existingRecords =
          (existingData is Map && existingData['records'] is List)
              ? List<dynamic>.from(existingData['records'])
              : [];

      // Parse offDayInfo + blockedDates
      final Map<String, dynamic> offInfo = stdData['offDayInfo'] is Map
          ? Map<String, dynamic>.from(stdData['offDayInfo'])
          : {};
      final Map<String, Map<String, dynamic>> nextBlocked = {};
      if (stdData['blockedDates'] is List) {
        for (final item in stdData['blockedDates']) {
          if (item is Map && item['date'] != null) {
            nextBlocked[item['date'].toString()] =
                Map<String, dynamic>.from(item);
          }
        }
      }

      List<Map<String, dynamic>> formatted;
      bool updatedMode;
      if (existingRecords.isNotEmpty) {
        formatted = stdList.map((s) {
          final String sid = s['_id'].toString();
          dynamic record;
          for (final r in existingRecords) {
            if ((r['studentId'] ?? r['student'])?.toString() == sid) {
              record = r;
              break;
            }
          }
          final bool onLeave = (s['onLeave'] == true) ||
              (record != null &&
                  (record['onLeave'] == true ||
                      record['status'] == 'On Leave'));
          return {
            'id': sid,
            'name': (s['name'] ?? 'Unknown').toString(),
            'roll': (s['enrollmentNo'] ?? 'N/A').toString(),
            'status': onLeave
                ? 'On Leave'
                : (record?['status']?.toString() ?? 'Present'),
            'onLeave': onLeave,
          };
        }).toList();
        updatedMode = true;
      } else {
        formatted = stdList.map((s) {
          final bool onLeave = s['onLeave'] == true;
          return {
            'id': s['_id'].toString(),
            'name': (s['name'] ?? 'Unknown').toString(),
            'roll': (s['enrollmentNo'] ?? 'N/A').toString(),
            'status': onLeave ? 'On Leave' : 'Present',
            'onLeave': onLeave,
          };
        }).toList();
        updatedMode = false;
      }

      if (!mounted) return;
      setState(() {
        pendingLeaveCount =
            leavesData is Map ? ((leavesData['count'] ?? 0) as num).toInt() : 0;
        if (stdData['sessionStartDate'] != null) {
          sessionStartDate =
              DateTime.tryParse(stdData['sessionStartDate'].toString());
        }
        _serverIsOffDay = offInfo['isOffDay'] == true;
        _serverOffType = offInfo['type']?.toString();
        _serverOffTitle = (offInfo['title'] ?? '').toString();
        _serverOffReason = (offInfo['reason'] ?? '').toString();
        blockedDatesMap = nextBlocked;
        students = formatted;
        isUpdateMode = updatedMode;
        savedSnapshot = updatedMode ? _serializeStatuses(formatted) : '';
      });
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) {
        if (mounted) setState(() => assignedClass = null);
      } else {
        _showToast("Could not load attendance register", isError: true);
      }
    } catch (_) {
      _showToast("Network Error", isError: true);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  void _setStudentStatus(String id, String nextStatus) {
    HapticFeedback.selectionClick();
    setState(() {
      students = students.map((s) {
        if (s['id'] == id && s['onLeave'] != true) {
          return {...s, 'status': nextStatus};
        }
        return s;
      }).toList();
    });
  }

  void _markAllPresent() {
    HapticFeedback.lightImpact();
    setState(() {
      students = students
          .map((s) => s['onLeave'] == true ? s : {...s, 'status': 'Present'})
          .toList();
    });
  }

  void _stepDate(int deltaDays) {
    final DateTime todayOnly = _dateOnly(DateTime.now());
    final DateTime next =
        _dateOnly(selectedDate.add(Duration(days: deltaDays)));
    if (next.isAfter(todayOnly)) return;
    if (sessionStartDate != null &&
        next.isBefore(_dateOnly(sessionStartDate!))) {
      return;
    }
    setState(() {
      selectedDate = next;
      viewDate = next;
      isDateOpen = false;
    });
    _fetchData();
  }

  Future<void> _handleSubmit() async {
    if (students.isEmpty || _isLockedDay) return;
    HapticFeedback.mediumImpact();
    setState(() => isSaving = true);

    try {
      final records = students
          .map((s) => {
                'studentId': s['id'],
                'name': s['name'],
                'status': s['onLeave'] == true ? 'On Leave' : s['status'],
                'onLeave': s['onLeave'] == true,
              })
          .toList();

      await ApiClient.dio.post('/attendance/mark', data: {
        'grade': assignedClass,
        'date': _ymd(selectedDate),
        'records': records,
      });

      if (!mounted) return;
      final bool wasUpdate = isUpdateMode;
      setState(() {
        isUpdateMode = true;
        savedSnapshot = _serializeStatuses(students);
      });
      _showToast(wasUpdate
          ? "Class $assignedClass attendance updated!"
          : "Class $assignedClass attendance marked!");
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Submission failed')
          : 'Submission failed';
      _showToast(msg, isError: true);
    } catch (_) {
      _showToast("Submission Failed!", isError: true);
    } finally {
      if (mounted) setState(() => isSaving = false);
    }
  }

  bool get _isFutureDate => selectedDate.isAfter(_dateOnly(DateTime.now()));
  bool get _isSundaySelected => selectedDate.weekday == DateTime.sunday;
  bool get _isOffDay => _serverIsOffDay || _isSundaySelected;
  String get _offDayType =>
      _serverIsOffDay ? (_serverOffType ?? 'Holiday') : 'Sunday';
  String get _offDayTitle => _serverIsOffDay
      ? (_serverOffTitle.isNotEmpty ? _serverOffTitle : 'School Off')
      : 'Sunday — Weekly Off';
  String get _offDayReason => _serverIsOffDay
      ? (_serverOffReason.isNotEmpty
          ? _serverOffReason
          : 'Attendance marking is paused for this date.')
      : 'School is closed on Sunday. Attendance cannot be marked.';
  bool get _isLockedDay => _isFutureDate || _isOffDay;

  bool get _hasUnsavedChanges {
    if (!isUpdateMode) return students.isNotEmpty;
    return _serializeStatuses(students) != savedSnapshot;
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(isError ? Icons.error_outline : Icons.check_circle_outline,
                color: Colors.white, size: 19),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 12.5,
                ),
              ),
            ),
          ],
        ),
        backgroundColor:
            isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        margin: const EdgeInsets.all(16),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (isLoading) return const CustomLoader();

    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF4F7FB);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color subCardBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final DateTime todayOnly = _dateOnly(DateTime.now());
    final bool isToday = selectedDate == todayOnly;
    final bool canGoPrev = sessionStartDate == null ||
        !selectedDate
            .subtract(const Duration(days: 1))
            .isBefore(_dateOnly(sessionStartDate!));
    final bool canGoNext =
        !selectedDate.add(const Duration(days: 1)).isAfter(todayOnly);

    // No Class Assigned View
    if (assignedClass == null || assignedClass!.isEmpty) {
      return PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (didPop) return;
          if (context.canPop()) {
            context.pop();
          } else {
            context.go(_homeRoute);
          }
        },
        child: Scaffold(
          backgroundColor: bgColor,
          body: Column(
            children: [
              _buildBlueHeader(
                context: context,
                isDarkMode: isDarkMode,
                subtitle: "No Class Assigned",
                showTodayAction: false,
              ),
              Expanded(
                child: Center(
                  child: Padding(
                    padding: const EdgeInsets.all(32),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.class_outlined,
                            size: 56,
                            color: textSecondary.withValues(alpha: 0.45)),
                        const SizedBox(height: 16),
                        Text(
                          "NO CLASS ASSIGNED TO YOU",
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                            fontStyle: FontStyle.italic,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          "Contact your school admin to assign you as a class teacher.",
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12.5,
                            color: textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    }

    // Live Counts
    final int presentCount =
        students.where((s) => s['status'] == 'Present').length;
    final int lateCount = students.where((s) => s['status'] == 'Late').length;
    final int absentCount =
        students.where((s) => s['status'] == 'Absent').length;
    final int onLeaveCount = students
        .where((s) => s['onLeave'] == true || s['status'] == 'On Leave')
        .length;
    final int attended = presentCount + lateCount;
    final int working = attended + absentCount;
    final int pct = working > 0 ? ((attended / working) * 100).round() : 0;

    final filteredStudents = students.where((s) {
      final q = searchQuery.trim().toLowerCase();
      final matchSearch = q.isEmpty ||
          s['name'].toString().toLowerCase().contains(q) ||
          s['roll'].toString().toLowerCase().contains(q);
      if (!matchSearch) return false;
      if (statusFilter == 'ALL') return true;
      if (statusFilter == 'On Leave') {
        return s['onLeave'] == true || s['status'] == 'On Leave';
      }
      return s['status'] == statusFilter;
    }).toList();

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        if (context.canPop()) {
          context.pop();
        } else {
          context.go(_homeRoute);
        }
      },
      child: Scaffold(
        backgroundColor: bgColor,
        // STICKY THUMB-REACHABLE SUBMIT BAR
        bottomNavigationBar: (!_isLockedDay && students.isNotEmpty)
            ? Container(
                padding: EdgeInsets.fromLTRB(
                  16,
                  12,
                  16,
                  12 + MediaQuery.of(context).padding.bottom,
                ),
                decoration: BoxDecoration(
                  color: cardColor,
                  border: Border(top: BorderSide(color: cardBorder)),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black
                          .withValues(alpha: isDarkMode ? 0.35 : 0.08),
                      blurRadius: 18,
                      offset: const Offset(0, -6),
                    ),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            _buildFooterPill(
                                "$presentCount P", const Color(0xFF10B981)),
                            const SizedBox(width: 6),
                            _buildFooterPill(
                                "$lateCount L", const Color(0xFFD97706)),
                            const SizedBox(width: 6),
                            _buildFooterPill(
                                "$absentCount A", const Color(0xFFF43F5E)),
                          ],
                        ),
                        if (_hasUnsavedChanges)
                          Row(
                            children: [
                              Container(
                                width: 7,
                                height: 7,
                                decoration: const BoxDecoration(
                                  color: Color(0xFFF59E0B),
                                  shape: BoxShape.circle,
                                ),
                              ),
                              const SizedBox(width: 5),
                              Text(
                                isUpdateMode ? "Unsaved edits" : "Ready",
                                style: const TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                  color: Color(0xFFD97706),
                                ),
                              ),
                            ],
                          ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    GestureDetector(
                      onTap: isSaving ? null : _handleSubmit,
                      child: Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(vertical: 15),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            colors: _hasUnsavedChanges
                                ? [
                                    const Color(0xFF42A5F5),
                                    const Color(0xFF1E6FD9)
                                  ]
                                : isDarkMode
                                    ? [
                                        const Color(0xFF334155),
                                        const Color(0xFF1E293B)
                                      ]
                                    : [
                                        const Color(0xFF1E293B),
                                        const Color(0xFF0F172A)
                                      ],
                          ),
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            if (isSaving)
                              const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  color: Colors.white,
                                  strokeWidth: 2,
                                ),
                              )
                            else
                              Icon(
                                isUpdateMode
                                    ? Icons.refresh_rounded
                                    : Icons.save_rounded,
                                color: Colors.white,
                                size: 18,
                              ),
                            const SizedBox(width: 8),
                            Text(
                              isSaving
                                  ? "SAVING REGISTER..."
                                  : isUpdateMode
                                      ? "UPDATE ATTENDANCE"
                                      : "SUBMIT ATTENDANCE",
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w900,
                                color: Colors.white,
                                letterSpacing: 1,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              )
            : null,

        body: RefreshIndicator(
          color: const Color(0xFF42A5F5),
          backgroundColor: cardColor,
          onRefresh: () => _fetchData(isRefresh: true),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(bottom: 32),
            child: Column(
              children: [
                // ==========================================================
                // 1. CLEAN BLUE CURVED HEADER (NO CRAMMED CARDS INSIDE)
                // ==========================================================
                _buildBlueHeader(
                  context: context,
                  isDarkMode: isDarkMode,
                  subtitle: isProxyMode
                      ? "Class $assignedClass (Proxy) • ${students.length} Students"
                      : "Class $assignedClass • ${students.length} Students",
                  showTodayAction: !isToday,
                ),

                // ==========================================================
                // 2. OVERLAPPING WORKSPACE
                // ==========================================================
                Transform.translate(
                  offset: const Offset(0, -34),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Column(
                      children: [
                        if (canProxy && availableClasses.length > 1) ...[
                          Container(
                            width: double.infinity,
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.symmetric(
                                horizontal: 14, vertical: 12),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(24),
                              border: Border.all(
                                color: const Color(0xFF42A5F5)
                                    .withValues(alpha: 0.45),
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  children: [
                                    const Text(
                                      "SWITCH CLASS REGISTER",
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w900,
                                        color: Color(0xFF1E6FD9),
                                        letterSpacing: 1,
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: (isProxyMode
                                                ? const Color(0xFF4F46E5)
                                                : const Color(0xFF10B981))
                                            .withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text(
                                        isProxyMode ? "PROXY MODE" : "MY CLASS",
                                        style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900,
                                          color: isProxyMode
                                              ? const Color(0xFF4F46E5)
                                              : const Color(0xFF10B981),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                SingleChildScrollView(
                                  scrollDirection: Axis.horizontal,
                                  child: Row(
                                    children: availableClasses.map((cls) {
                                      final bool active = cls == assignedClass;
                                      return Padding(
                                        padding:
                                            const EdgeInsets.only(right: 8),
                                        child: GestureDetector(
                                          onTap: () {
                                            if (cls == assignedClass) return;
                                            setState(() {
                                              selectedGrade = cls;
                                              statusFilter = 'ALL';
                                            });
                                            _fetchData();
                                          },
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 14, vertical: 8),
                                            decoration: BoxDecoration(
                                              color: active
                                                  ? const Color(0xFF42A5F5)
                                                  : subCardBg,
                                              borderRadius:
                                                  BorderRadius.circular(13),
                                              border: Border.all(
                                                color: active
                                                    ? const Color(0xFF42A5F5)
                                                    : cardBorder,
                                              ),
                                            ),
                                            child: Text(
                                              "Class $cls",
                                              style: TextStyle(
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w900,
                                                color: active
                                                    ? Colors.white
                                                    : textPrimary,
                                              ),
                                            ),
                                          ),
                                        ),
                                      );
                                    }).toList(),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                        // A. DATE STEPPER + STATUS + KPI CARD
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(28),
                            border: Border.all(color: cardBorder),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(
                                    alpha: isDarkMode ? 0.25 : 0.06),
                                blurRadius: 16,
                                offset: const Offset(0, 6),
                              ),
                            ],
                          ),
                          child: Column(
                            children: [
                              // Top Row: Date Stepper + Mode Pill
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(3),
                                    decoration: BoxDecoration(
                                      color: subCardBg,
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(color: cardBorder),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        InkWell(
                                          onTap: canGoPrev
                                              ? () => _stepDate(-1)
                                              : null,
                                          borderRadius:
                                              BorderRadius.circular(12),
                                          child: Padding(
                                            padding: const EdgeInsets.all(6),
                                            child: Icon(
                                              Icons.chevron_left_rounded,
                                              size: 20,
                                              color: canGoPrev
                                                  ? textPrimary
                                                  : textSecondary.withValues(
                                                      alpha: 0.3),
                                            ),
                                          ),
                                        ),
                                        GestureDetector(
                                          onTap: () => setState(
                                              () => isDateOpen = !isDateOpen),
                                          child: Padding(
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 8, vertical: 6),
                                            child: Row(
                                              children: [
                                                const Icon(
                                                  Icons.calendar_today_rounded,
                                                  size: 13,
                                                  color: Color(0xFF42A5F5),
                                                ),
                                                const SizedBox(width: 6),
                                                Text(
                                                  DateFormat('dd MMM yyyy')
                                                      .format(selectedDate),
                                                  style: const TextStyle(
                                                    fontSize: 12.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: Color(0xFF1E6FD9),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                        InkWell(
                                          onTap: canGoNext
                                              ? () => _stepDate(1)
                                              : null,
                                          borderRadius:
                                              BorderRadius.circular(12),
                                          child: Padding(
                                            padding: const EdgeInsets.all(6),
                                            child: Icon(
                                              Icons.chevron_right_rounded,
                                              size: 20,
                                              color: canGoNext
                                                  ? textPrimary
                                                  : textSecondary.withValues(
                                                      alpha: 0.3),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  _buildRegisterStatusBadge(),
                                ],
                              ),

                              // Expandable Inline Smart Calendar
                              AnimatedSize(
                                duration: const Duration(milliseconds: 280),
                                curve: Curves.easeInOut,
                                child: isDateOpen
                                    ? _buildCustomCalendar(
                                        isDarkMode, textPrimary, textSecondary)
                                    : const SizedBox.shrink(),
                              ),

                              const SizedBox(height: 14),

                              // 4 Tappable Live KPI Filter Tiles
                              Row(
                                children: [
                                  _buildKpiFilterBox(
                                    label: "Present",
                                    count: presentCount,
                                    filterId: 'Present',
                                    color: const Color(0xFF10B981),
                                    isDarkMode: isDarkMode,
                                  ),
                                  const SizedBox(width: 8),
                                  _buildKpiFilterBox(
                                    label: "Late",
                                    count: lateCount,
                                    filterId: 'Late',
                                    color: const Color(0xFFD97706),
                                    isDarkMode: isDarkMode,
                                  ),
                                  const SizedBox(width: 8),
                                  _buildKpiFilterBox(
                                    label: "Absent",
                                    count: absentCount,
                                    filterId: 'Absent',
                                    color: const Color(0xFFF43F5E),
                                    isDarkMode: isDarkMode,
                                  ),
                                  const SizedBox(width: 8),
                                  _buildKpiFilterBox(
                                    label: "Leave",
                                    count: onLeaveCount,
                                    filterId: 'On Leave',
                                    color: const Color(0xFF6366F1),
                                    isDarkMode: isDarkMode,
                                  ),
                                ],
                              ),

                              const SizedBox(height: 12),

                              // Attendance % Bar
                              Row(
                                children: [
                                  Expanded(
                                    child: ClipRRect(
                                      borderRadius: BorderRadius.circular(8),
                                      child: LinearProgressIndicator(
                                        value: (pct / 100.0).clamp(0.0, 1.0),
                                        minHeight: 7,
                                        backgroundColor: subCardBg,
                                        valueColor:
                                            const AlwaysStoppedAnimation(
                                                Color(0xFF10B981)),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Text(
                                    "$pct% Attended",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w800,
                                      color: textSecondary,
                                    ),
                                  ),
                                ],
                              ),

                              if (!isProxyMode &&
                                  _ownAssignedClass != null &&
                                  _ownAssignedClass!.trim().isNotEmpty) ...[
                                const SizedBox(height: 12),
                                // Slim Leave Requests Bar
                                GestureDetector(
                                  onTap: () async {
                                    await context
                                        .push('/teacher/leave-requests');
                                    if (mounted) _fetchData(isRefresh: true);
                                  },
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 14, vertical: 10),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF59E0B).withValues(
                                          alpha: isDarkMode ? 0.14 : 0.08),
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(
                                        color: const Color(0xFFF59E0B)
                                            .withValues(alpha: 0.28),
                                      ),
                                    ),
                                    child: Row(
                                      children: [
                                        const Icon(Icons.assignment_ind_rounded,
                                            size: 18, color: Color(0xFFD97706)),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Text(
                                            "Leave Requests",
                                            style: TextStyle(
                                              fontSize: 12,
                                              fontWeight: FontWeight.w900,
                                              color: textPrimary,
                                            ),
                                          ),
                                        ),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 9, vertical: 3),
                                          decoration: BoxDecoration(
                                            color: pendingLeaveCount > 0
                                                ? const Color(0xFFF43F5E)
                                                : subCardBg,
                                            borderRadius:
                                                BorderRadius.circular(12),
                                          ),
                                          child: Text(
                                            "$pendingLeaveCount",
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w900,
                                              color: pendingLeaveCount > 0
                                                  ? Colors.white
                                                  : textSecondary,
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 4),
                                        Icon(Icons.chevron_right_rounded,
                                            size: 18, color: textSecondary),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),

                        const SizedBox(height: 14),

                        // ==========================================================
                        // B. LOCKED CARD (SUNDAY / HOLIDAY / PTM / FUTURE) OR LIST
                        // ==========================================================
                        if (_isLockedDay)
                          _buildLockedCard(
                            isToday: isToday,
                            cardColor: cardColor,
                            textPrimary: textPrimary,
                            textSecondary: textSecondary,
                          )
                        else ...[
                          // Search + All Present Row
                          Row(
                            children: [
                              Expanded(
                                child: Container(
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: TextField(
                                    controller: _searchCtrl,
                                    onChanged: (v) =>
                                        setState(() => searchQuery = v),
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                      color: textPrimary,
                                    ),
                                    decoration: InputDecoration(
                                      hintText: "Search name or roll...",
                                      hintStyle: TextStyle(
                                        fontSize: 12,
                                        color: textSecondary,
                                      ),
                                      prefixIcon: Icon(Icons.search_rounded,
                                          size: 19, color: textSecondary),
                                      suffixIcon: searchQuery.isNotEmpty
                                          ? IconButton(
                                              icon: const Icon(
                                                  Icons.close_rounded,
                                                  size: 18),
                                              onPressed: () {
                                                _searchCtrl.clear();
                                                setState(
                                                    () => searchQuery = '');
                                              },
                                            )
                                          : null,
                                      border: InputBorder.none,
                                      contentPadding:
                                          const EdgeInsets.symmetric(
                                              vertical: 12),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              GestureDetector(
                                onTap: _markAllPresent,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 13, vertical: 13),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF10B981).withValues(
                                        alpha: isDarkMode ? 0.2 : 0.12),
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(
                                      color: const Color(0xFF10B981)
                                          .withValues(alpha: 0.35),
                                    ),
                                  ),
                                  child: const Row(
                                    children: [
                                      Icon(Icons.done_all_rounded,
                                          size: 16, color: Color(0xFF059669)),
                                      SizedBox(width: 5),
                                      Text(
                                        "All P",
                                        style: TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFF059669),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),

                          const SizedBox(height: 10),

                          // Tip + Active Filter Reset
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                "Tip: L (Late) counts as Present in %",
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w700,
                                  color: textSecondary,
                                ),
                              ),
                              if (statusFilter != 'ALL')
                                GestureDetector(
                                  onTap: () =>
                                      setState(() => statusFilter = 'ALL'),
                                  child: const Text(
                                    "Show All",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF42A5F5),
                                    ),
                                  ),
                                ),
                            ],
                          ),

                          const SizedBox(height: 10),

                          // Student Roll-Call Cards
                          if (filteredStudents.isEmpty)
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.symmetric(vertical: 36),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(24),
                                border: Border.all(color: cardBorder),
                              ),
                              child: Text(
                                "NO MATCHING STUDENT FOUND",
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w900,
                                  color: textSecondary,
                                  letterSpacing: 1,
                                ),
                              ),
                            )
                          else
                            ...List.generate(filteredStudents.length, (idx) {
                              final s = filteredStudents[idx];
                              return _buildStudentRowCard(
                                index: idx + 1,
                                student: s,
                                isDarkMode: isDarkMode,
                                cardColor: cardColor,
                                subCardBg: subCardBg,
                                cardBorder: cardBorder,
                                textPrimary: textPrimary,
                                textSecondary: textSecondary,
                              );
                            }),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // =========================================================================
  // UI BUILDERS
  // =========================================================================

  Widget _buildBlueHeader({
    required BuildContext context,
    required bool isDarkMode,
    required String subtitle,
    required bool showTodayAction,
  }) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.fromLTRB(
        18,
        MediaQuery.of(context).padding.top + 14,
        18,
        56,
      ),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: isDarkMode
              ? [const Color(0xFF1E3A8A), const Color(0xFF2563EB)]
              : [const Color(0xFF42A5F5), const Color(0xFF1E6FD9)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(38)),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          GestureDetector(
            onTap: () {
              if (context.canPop()) {
                context.pop();
              } else {
                context.go(_homeRoute);
              }
            },
            child: Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(14),
              ),
              child:
                  const Icon(Icons.arrow_back, color: Colors.white, size: 22),
            ),
          ),
          Column(
            children: [
              const Text(
                "Attendance",
                style: TextStyle(
                  fontSize: 23,
                  fontWeight: FontWeight.w900,
                  color: Colors.white,
                  fontStyle: FontStyle.italic,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: Colors.white70,
                ),
              ),
            ],
          ),
          GestureDetector(
            onTap: showTodayAction
                ? () {
                    final now = _dateOnly(DateTime.now());
                    setState(() {
                      selectedDate = now;
                      viewDate = now;
                      isDateOpen = false;
                    });
                    _fetchData();
                  }
                : () => setState(() => isDateOpen = !isDateOpen),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 10),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(14),
              ),
              child: showTodayAction
                  ? const Text(
                      "TODAY",
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.calendar_month_rounded,
                      color: Colors.white, size: 21),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRegisterStatusBadge() {
    Color tone;
    String text;
    if (_isOffDay) {
      tone = _offDayType == 'PTM'
          ? const Color(0xFF7C3AED)
          : const Color(0xFFF43F5E);
      text = "${_offDayType.toUpperCase()} • LOCKED";
    } else if (_isFutureDate) {
      tone = const Color(0xFFF43F5E);
      text = "FUTURE • LOCKED";
    } else if (isUpdateMode) {
      tone = const Color(0xFF10B981);
      text = "SAVED • EDIT";
    } else {
      tone = const Color(0xFFD97706);
      text = "NOT MARKED";
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: tone.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 9.5,
          fontWeight: FontWeight.w900,
          color: tone,
          letterSpacing: 0.5,
        ),
      ),
    );
  }

  Widget _buildKpiFilterBox({
    required String label,
    required int count,
    required String filterId,
    required Color color,
    required bool isDarkMode,
  }) {
    final bool selected = statusFilter == filterId;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(
          () => statusFilter = selected ? 'ALL' : filterId,
        ),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
          decoration: BoxDecoration(
            color: color.withValues(
                alpha: selected ? 0.22 : (isDarkMode ? 0.14 : 0.08)),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: selected ? color : color.withValues(alpha: 0.25),
              width: selected ? 1.6 : 1,
            ),
          ),
          child: Column(
            children: [
              Text(
                "$count",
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
                  color: color,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildLockedCard({
    required bool isToday,
    required Color cardColor,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final Color tone = _isFutureDate
        ? const Color(0xFFF43F5E)
        : _offDayType == 'PTM'
            ? const Color(0xFF7C3AED)
            : _offDayType == 'Sunday'
                ? const Color(0xFF42A5F5)
                : const Color(0xFFF43F5E);

    final String pill = _isFutureDate
        ? "FUTURE DATE"
        : _offDayType == 'PTM'
            ? "PTM DAY • CALENDAR"
            : _offDayType == 'Holiday'
                ? "HOLIDAY • CALENDAR"
                : "WEEKLY OFF";

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 38, horizontal: 22),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: tone.withValues(alpha: 0.35), width: 1.5),
      ),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: tone.withValues(alpha: 0.12),
              shape: BoxShape.circle,
            ),
            child: Icon(
              _isFutureDate ? Icons.event_busy_rounded : Icons.lock_rounded,
              size: 34,
              color: tone,
            ),
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            decoration: BoxDecoration(
              color: tone.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Text(
              pill,
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w900,
                color: tone,
                letterSpacing: 1,
              ),
            ),
          ),
          const SizedBox(height: 10),
          Text(
            _isFutureDate ? "Future Date Locked" : _offDayTitle,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w900,
              color: textPrimary,
              fontStyle: FontStyle.italic,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            _isFutureDate
                ? "Attendance cannot be marked for future dates."
                : _offDayReason,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              color: textSecondary,
              height: 1.4,
            ),
          ),
          if (!isToday) ...[
            const SizedBox(height: 18),
            ElevatedButton(
              onPressed: () {
                final now = _dateOnly(DateTime.now());
                setState(() {
                  selectedDate = now;
                  viewDate = now;
                });
                _fetchData();
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF42A5F5),
                foregroundColor: Colors.white,
                padding:
                    const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
              child: const Text(
                "JUMP TO TODAY",
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 0.8,
                ),
              ),
            ),
          ],
        ],
      ),
    ).animate().fadeIn().scale(begin: const Offset(0.96, 0.96));
  }

  Widget _buildStudentRowCard({
    required int index,
    required Map<String, dynamic> student,
    required bool isDarkMode,
    required Color cardColor,
    required Color subCardBg,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final bool isOnLeave = student['onLeave'] == true;
    final String status = (student['status'] ?? 'Present').toString();
    final bool isPresent = status == 'Present';
    final bool isLate = status == 'Late';
    final bool isAbsent = status == 'Absent';

    final Color accent = isOnLeave
        ? const Color(0xFF6366F1)
        : isAbsent
            ? const Color(0xFFF43F5E)
            : isLate
                ? const Color(0xFFD97706)
                : const Color(0xFF10B981);

    final String nameStr = student['name'].toString();
    final String initials = nameStr.trim().length >= 2
        ? nameStr.trim().substring(0, 2).toUpperCase()
        : nameStr.trim().toUpperCase();

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 12),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: (isAbsent || isLate || isOnLeave)
              ? accent.withValues(alpha: 0.4)
              : cardBorder,
        ),
      ),
      child: Row(
        children: [
          // Avatar
          Container(
            width: 42,
            height: 42,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: accent.withValues(alpha: isDarkMode ? 0.2 : 0.12),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Text(
              initials,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w900,
                color: accent,
              ),
            ),
          ),
          const SizedBox(width: 11),

          // Name + Roll + Status
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  "$index. $nameStr",
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w900,
                    color: textPrimary,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  "${student['roll']} • ${isOnLeave ? 'On Leave' : status}",
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                    color: isOnLeave || isAbsent || isLate
                        ? accent
                        : textSecondary,
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(width: 8),

          // 1-Tap P / L / A Control or Leave Lock
          if (isOnLeave)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
              decoration: BoxDecoration(
                color: const Color(0xFF6366F1).withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(14),
              ),
              child: const Row(
                children: [
                  Icon(Icons.lock_rounded, size: 12, color: Color(0xFF6366F1)),
                  SizedBox(width: 4),
                  Text(
                    "LEAVE",
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF6366F1),
                    ),
                  ),
                ],
              ),
            )
          else
            Container(
              padding: const EdgeInsets.all(3),
              decoration: BoxDecoration(
                color: subCardBg,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: cardBorder),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  _buildTapChip(
                    label: "P",
                    active: isPresent,
                    activeColor: const Color(0xFF10B981),
                    inactiveColor: textSecondary,
                    onTap: () => _setStudentStatus(student['id'], 'Present'),
                  ),
                  const SizedBox(width: 3),
                  _buildTapChip(
                    label: "L",
                    active: isLate,
                    activeColor: const Color(0xFFF59E0B),
                    inactiveColor: textSecondary,
                    onTap: () => _setStudentStatus(student['id'], 'Late'),
                  ),
                  const SizedBox(width: 3),
                  _buildTapChip(
                    label: "A",
                    active: isAbsent,
                    activeColor: const Color(0xFFF43F5E),
                    inactiveColor: textSecondary,
                    onTap: () => _setStudentStatus(student['id'], 'Absent'),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildTapChip({
    required String label,
    required bool active,
    required Color activeColor,
    required Color inactiveColor,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        width: 34,
        height: 34,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active ? activeColor : Colors.transparent,
          borderRadius: BorderRadius.circular(11),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w900,
            color: active ? Colors.white : inactiveColor,
          ),
        ),
      ),
    );
  }

  Widget _buildFooterPill(String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 10.5,
          fontWeight: FontWeight.w900,
          color: color,
        ),
      ),
    );
  }

  // =========================================================================
  // SMART INLINE CALENDAR (HOLIDAY / PTM / SUNDAY MARKED & LOCKED)
  // =========================================================================
  Widget _buildCustomCalendar(
    bool isDarkMode,
    Color textPrimary,
    Color textSecondary,
  ) {
    final DateTime todayOnly = _dateOnly(DateTime.now());
    final int daysInMonth = DateTime(viewDate.year, viewDate.month + 1, 0).day;
    final int firstDayWeekday =
        DateTime(viewDate.year, viewDate.month, 1).weekday;

    final List<Widget> dayWidgets = [];
    for (int i = 1; i < firstDayWeekday; i++) {
      dayWidgets.add(const SizedBox());
    }

    for (int day = 1; day <= daysInMonth; day++) {
      final DateTime currentDate = DateTime(viewDate.year, viewDate.month, day);
      final String formatted = _ymd(currentDate);
      final bool isSelected = selectedDate == currentDate;
      final bool isFuture = currentDate.isAfter(todayOnly);
      final bool isPastSession = sessionStartDate != null &&
          currentDate.isBefore(_dateOnly(sessionStartDate!));
      final Map<String, dynamic>? blocked = blockedDatesMap[formatted];
      final bool isSunday = currentDate.weekday == DateTime.sunday;
      final bool isOff = isSunday || blocked != null;
      final bool isDisabled = isFuture || isPastSession || isOff;

      Color cellBg = Colors.transparent;
      Color cellText = textPrimary;
      if (isSelected) {
        cellBg = const Color(0xFF42A5F5);
        cellText = Colors.white;
      } else if (blocked?['type'] == 'PTM') {
        cellBg = const Color(0xFF7C3AED).withValues(alpha: 0.18);
        cellText = const Color(0xFF7C3AED);
      } else if (blocked?['type'] == 'Holiday') {
        cellBg = const Color(0xFFF43F5E).withValues(alpha: 0.16);
        cellText = const Color(0xFFE11D48);
      } else if (isSunday) {
        cellBg = textSecondary.withValues(alpha: 0.1);
        cellText = textSecondary.withValues(alpha: 0.55);
      } else if (isDisabled) {
        cellText = textSecondary.withValues(alpha: 0.3);
      }

      dayWidgets.add(
        GestureDetector(
          onTap: isDisabled
              ? null
              : () {
                  setState(() {
                    selectedDate = currentDate;
                    isDateOpen = false;
                  });
                  _fetchData();
                },
          child: Container(
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: cellBg,
              borderRadius: BorderRadius.circular(11),
            ),
            child: Text(
              "$day",
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w900,
                color: cellText,
              ),
            ),
          ),
        ),
      );
    }

    return Container(
      margin: const EdgeInsets.only(top: 14),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFEFF6FF),
        borderRadius: BorderRadius.circular(22),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              IconButton(
                icon: const Icon(Icons.chevron_left_rounded,
                    color: Color(0xFF42A5F5)),
                onPressed: () => setState(() =>
                    viewDate = DateTime(viewDate.year, viewDate.month - 1, 1)),
              ),
              Text(
                DateFormat('MMMM yyyy').format(viewDate),
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF1E6FD9),
                ),
              ),
              IconButton(
                icon: const Icon(Icons.chevron_right_rounded,
                    color: Color(0xFF42A5F5)),
                onPressed: () => setState(() =>
                    viewDate = DateTime(viewDate.year, viewDate.month + 1, 1)),
              ),
            ],
          ),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
                .map((d) => Text(
                      d,
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: textSecondary,
                      ),
                    ))
                .toList(),
          ),
          const SizedBox(height: 10),
          GridView.count(
            shrinkWrap: true,
            crossAxisCount: 7,
            mainAxisSpacing: 6,
            crossAxisSpacing: 6,
            physics: const NeverScrollableScrollPhysics(),
            children: dayWidgets,
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              _legendDot("Holiday", const Color(0xFFF43F5E), textSecondary),
              const SizedBox(width: 12),
              _legendDot("PTM", const Color(0xFF7C3AED), textSecondary),
              const SizedBox(width: 12),
              _legendDot("Sun", textSecondary, textSecondary),
            ],
          ),
        ],
      ),
    );
  }

  Widget _legendDot(String label, Color dotColor, Color textColor) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(
            color: dotColor.withValues(alpha: 0.6),
            borderRadius: BorderRadius.circular(3),
          ),
        ),
        const SizedBox(width: 4),
        Text(
          label,
          style: TextStyle(
            fontSize: 10,
            fontWeight: FontWeight.w700,
            color: textColor,
          ),
        ),
      ],
    );
  }
}
