import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class TeacherTimetable extends ConsumerStatefulWidget {
  const TeacherTimetable({super.key});

  @override
  ConsumerState<TeacherTimetable> createState() => _TeacherTimetableState();
}

class _TeacherTimetableState extends ConsumerState<TeacherTimetable> {
  bool isLoading = true;
  String activeDay = 'Monday';
  String todayName = 'Monday';
  String viewMode = 'day'; // 'day' | 'week'
  List<dynamic> personalSchedule = [];
  Set<String> submittedDiaries = {};

  final List<Map<String, dynamic>> daysMap = [
    {'short': 'Mon', 'full': 'Monday'},
    {'short': 'Tue', 'full': 'Tuesday'},
    {'short': 'Wed', 'full': 'Wednesday'},
    {'short': 'Thu', 'full': 'Thursday'},
    {'short': 'Fri', 'full': 'Friday'},
    {'short': 'Sat', 'full': 'Saturday'},
  ];

  @override
  void initState() {
    super.initState();
    _setInitialDay();
    _fetchInitialData();
  }

  void _setInitialDay() {
    final now = DateTime.now();
    const days = [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday'
    ];
    final int idx = now.weekday == 7 ? 0 : now.weekday;
    todayName = days[idx];
    activeDay = idx == 0 ? 'Monday' : todayName;
  }

  String _getWeekDate(String targetDay) {
    const days = [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday'
    ];
    final today = DateTime.now();
    final int currentDayIndex = today.weekday == 7 ? 0 : today.weekday;
    final int targetDayIndex = days.indexOf(targetDay);
    final int diff = currentDayIndex - targetDayIndex;
    final DateTime resultDate = today.subtract(Duration(days: diff));
    return DateFormat('yyyy-MM-dd').format(resultDate);
  }

  int _parseTimeToMinutes(String? timeStr) {
    if (timeStr == null || !timeStr.contains(':')) return 0;
    try {
      final parts = timeStr.trim().toUpperCase().split(RegExp(r'\s+'));
      final timeParts = parts[0].split(':');
      int hours = int.parse(timeParts[0]);
      final int minutes = int.parse(timeParts[1]);
      final String modifier = parts.length > 1 ? parts[1] : '';
      if (modifier == 'PM' && hours != 12) hours += 12;
      if (modifier == 'AM' && hours == 12) hours = 0;
      return (hours * 60) + minutes;
    } catch (_) {
      return 0;
    }
  }

  // Single-batch fetch using /homework/teacher-week-status (Replaces 30+ N+1 calls)
  Future<void> _fetchInitialData({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isLoading = true);

    try {
      final weekDates = daysMap.map((d) => _getWeekDate(d['full']!)).join(',');

      final schedFuture =
          ApiClient.dio.get('/timetable/teacher/personal-schedule');
      final statusFuture = ApiClient.dio
          .get('/homework/teacher-week-status?dates=$weekDates')
          .then<dynamic>((res) => res.data)
          .catchError((_) => <dynamic>[]);

      final schedRes = await schedFuture;
      final statusData = await statusFuture;

      final schedData = schedRes.data;
      final List<dynamic> schedule =
          (schedData is Map && schedData['schedule'] is List)
              ? schedData['schedule']
              : [];

      final Set<String> activeDiaries = {};
      if (statusData is List) {
        for (final entry in statusData) {
          activeDiaries.add(
              "${entry['className']}-${entry['subject']}-${entry['date']}");
        }
      }

      if (mounted) {
        setState(() {
          personalSchedule = schedule;
          submittedDiaries = activeDiaries;
        });
      }
    } catch (e) {
      _showToast("Failed to sync schedule", isError: true);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  List<Map<String, dynamic>> _getSortedPeriodsForDay(String dayName) {
    final dayObj = personalSchedule.firstWhere(
      (d) => d['day'] == dayName,
      orElse: () => null,
    );
    if (dayObj == null || dayObj['periods'] is! List) return [];
    final list = (dayObj['periods'] as List<dynamic>)
        .map((e) => Map<String, dynamic>.from(e))
        .where((p) =>
            (p['subject'] ?? '').toString().trim().toUpperCase() != 'BREAK')
        .toList();
    list.sort((a, b) => _parseTimeToMinutes(a['startTime']?.toString())
        .compareTo(_parseTimeToMinutes(b['startTime']?.toString())));
    return list;
  }

  Future<void> _openDiaryModal(
      Map<String, dynamic> period, String dayName, bool isDarkMode) async {
    final String initialDate = _getWeekDate(dayName);

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _DiaryEditorSheet(
        period: period,
        initialDate: initialDate,
        isDarkMode: isDarkMode,
        onSaved: (savedDate) {
          if (mounted) {
            setState(() {
              submittedDiaries
                  .add("${period['grade']}-${period['subject']}-$savedDate");
            });
          }
          _showToast("Diary Saved Successfully! 📡");
        },
        onDeleted: (deletedDate) {
          if (mounted) {
            setState(() {
              submittedDiaries.remove(
                  "${period['grade']}-${period['subject']}-$deletedDate");
            });
          }
          _showToast("Diary Entry Removed 🗑️");
        },
      ),
    );
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(isError ? Icons.error_outline : Icons.check_circle,
                color: Colors.white, size: 19),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                  fontWeight: FontWeight.w900,
                  fontStyle: FontStyle.italic,
                  fontSize: 12,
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
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (isLoading) return const CustomLoader();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final now = DateTime.now();
    final int nowMins = now.hour * 60 + now.minute;
    final periods = _getSortedPeriodsForDay(activeDay);
    final String targetDate = _getWeekDate(activeDay);
    final int doneCount = periods
        .where((p) => submittedDiaries
            .contains("${p['grade']}-${p['subject']}-$targetDate"))
        .length;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) {
          context.pop();
        } else {
          context.go('/teacher/home');
        }
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: RefreshIndicator(
          color: const Color(0xFF42A5F5),
          backgroundColor: cardColor,
          onRefresh: () => _fetchInitialData(isRefresh: true),
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(
                parent: ClampingScrollPhysics()),
            slivers: [
              SliverToBoxAdapter(
                child: Column(
                  children: [
                    // ==================== HEADER (EXACT BLUE GRADIENT) ====================
                    Container(
                      padding: const EdgeInsets.only(
                          top: 60, bottom: 24, left: 24, right: 24),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: isDarkMode
                              ? [
                                  const Color(0xFF1E3A8A),
                                  const Color(0xFF3B82F6)
                                ]
                              : [
                                  const Color(0xFF64B5F6),
                                  const Color(0xFF42A5F5)
                                ],
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                        ),
                        borderRadius: const BorderRadius.vertical(
                            bottom: Radius.circular(55)),
                        boxShadow: const [
                          BoxShadow(
                              color: Colors.black12,
                              blurRadius: 15,
                              offset: Offset(0, 10))
                        ],
                      ),
                      child: Column(
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              GestureDetector(
                                onTap: () {
                                  if (context.canPop()) {
                                    context.pop();
                                  } else {
                                    context.go('/teacher/home');
                                  }
                                },
                                child: Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                        color: Colors.white.withOpacity(0.3)),
                                  ),
                                  child: const Icon(Icons.arrow_back,
                                      color: Colors.white, size: 22),
                                ),
                              ),
                              Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Text(
                                    "Class Schedule",
                                    style: TextStyle(
                                      fontSize: 24,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                      letterSpacing: -0.5,
                                    ),
                                  ),
                                  Text(
                                    "DAILY ROUTINE & DIARY",
                                    style: TextStyle(
                                      fontSize: 9,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white.withOpacity(0.9),
                                      letterSpacing: 2,
                                    ),
                                  ),
                                ],
                              ),
                              GestureDetector(
                                onTap: () => setState(() => viewMode =
                                    viewMode == 'day' ? 'week' : 'day'),
                                child: Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                        color: Colors.white.withOpacity(0.3)),
                                  ),
                                  child: Icon(
                                    viewMode == 'day'
                                        ? Icons.grid_view_rounded
                                        : Icons.view_day_rounded,
                                    color: Colors.white,
                                    size: 22,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          if (viewMode == 'day') ...[
                            const SizedBox(height: 24),
                            SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              physics: const BouncingScrollPhysics(),
                              child: Row(
                                children: daysMap.map((day) {
                                  final bool isActive =
                                      activeDay == day['full'];
                                  final bool isToday = day['full'] == todayName;
                                  final int cnt =
                                      _getSortedPeriodsForDay(day['full']!)
                                          .length;

                                  return GestureDetector(
                                    onTap: () => setState(
                                        () => activeDay = day['full']!),
                                    child: AnimatedContainer(
                                      duration:
                                          const Duration(milliseconds: 250),
                                      margin: const EdgeInsets.only(right: 10),
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 15, vertical: 10),
                                      decoration: BoxDecoration(
                                        color: isActive
                                            ? Colors.white
                                            : Colors.white.withOpacity(0.18),
                                        borderRadius: BorderRadius.circular(18),
                                        border: Border.all(
                                          color: isActive
                                              ? Colors.white
                                              : Colors.white.withOpacity(0.3),
                                        ),
                                      ),
                                      child: Column(
                                        children: [
                                          Row(
                                            children: [
                                              Text(
                                                day['short']!.toUpperCase(),
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w900,
                                                  color: isActive
                                                      ? const Color(0xFF42A5F5)
                                                      : Colors.white,
                                                  fontStyle: FontStyle.italic,
                                                ),
                                              ),
                                              if (isToday) ...[
                                                const SizedBox(width: 4),
                                                Container(
                                                  width: 5,
                                                  height: 5,
                                                  decoration: BoxDecoration(
                                                    color: isActive
                                                        ? const Color(
                                                            0xFF10B981)
                                                        : const Color(
                                                            0xFF6EE7B7),
                                                    shape: BoxShape.circle,
                                                  ),
                                                ),
                                              ],
                                            ],
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            "$cnt",
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w800,
                                              color: isActive
                                                  ? const Color(0xFF42A5F5)
                                                      .withOpacity(0.8)
                                                  : Colors.white70,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  );
                                }).toList(),
                              ),
                            ),
                          ],
                          const SizedBox(height: 6),
                        ],
                      ),
                    ).animate().slideY(begin: -0.15, duration: 400.ms),

                    // ==================== MAIN AREA ====================
                    Padding(
                      padding: const EdgeInsets.fromLTRB(18, 20, 18, 50),
                      child: viewMode == 'week'
                          ? _buildWeekMatrix(
                              isDarkMode,
                              cardColor,
                              cardBorder,
                              textColorPrimary,
                              textColorSecondary,
                            )
                          : Column(
                              children: [
                                // Daily Diary Progress Strip
                                Container(
                                  width: double.infinity,
                                  margin: const EdgeInsets.only(bottom: 16),
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 16, vertical: 14),
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(22),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        "$activeDay • ${DateFormat('dd MMM').format(DateTime.parse(targetDate))}"
                                            .toUpperCase(),
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w900,
                                          color: textColorPrimary,
                                          letterSpacing: 0.8,
                                        ),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 10, vertical: 5),
                                        decoration: BoxDecoration(
                                          color: (periods.isNotEmpty &&
                                                      doneCount ==
                                                          periods.length
                                                  ? const Color(0xFF10B981)
                                                  : const Color(0xFF42A5F5))
                                              .withOpacity(0.14),
                                          borderRadius:
                                              BorderRadius.circular(12),
                                        ),
                                        child: Text(
                                          "DIARIES: $doneCount / ${periods.length}",
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: periods.isNotEmpty &&
                                                    doneCount == periods.length
                                                ? const Color(0xFF10B981)
                                                : const Color(0xFF42A5F5),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),

                                if (periods.isNotEmpty)
                                  ...periods.map((item) {
                                    final diaryKey =
                                        "${item['grade']}-${item['subject']}-$targetDate";
                                    final bool hasActiveDiary =
                                        submittedDiaries.contains(diaryKey);
                                    final s = _parseTimeToMinutes(
                                        item['startTime']?.toString());
                                    final e = _parseTimeToMinutes(
                                        item['endTime']?.toString());
                                    final bool isLive =
                                        activeDay == todayName &&
                                            s > 0 &&
                                            e > 0 &&
                                            nowMins >= s &&
                                            nowMins < e;

                                    return Container(
                                      margin: const EdgeInsets.only(bottom: 16),
                                      padding: const EdgeInsets.all(18),
                                      decoration: BoxDecoration(
                                        color: cardColor,
                                        borderRadius: BorderRadius.circular(28),
                                        border: Border.all(
                                          color: isLive
                                              ? const Color(0xFF10B981)
                                              : cardBorder,
                                          width: isLive ? 1.8 : 1,
                                        ),
                                        boxShadow: const [
                                          BoxShadow(
                                              color: Colors.black12,
                                              blurRadius: 12,
                                              offset: Offset(0, 5))
                                        ],
                                      ),
                                      child: Column(
                                        children: [
                                          Row(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Expanded(
                                                child: Wrap(
                                                  spacing: 6,
                                                  runSpacing: 6,
                                                  children: [
                                                    Container(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                          horizontal: 10,
                                                          vertical: 4),
                                                      decoration: BoxDecoration(
                                                        color: const Color(
                                                                0xFF42A5F5)
                                                            .withOpacity(0.14),
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(10),
                                                      ),
                                                      child: Text(
                                                        "CLASS ${item['grade']}",
                                                        style: const TextStyle(
                                                          fontSize: 10,
                                                          fontWeight:
                                                              FontWeight.w900,
                                                          color:
                                                              Color(0xFF42A5F5),
                                                        ),
                                                      ),
                                                    ),
                                                    if (isLive &&
                                                        item['isCoveredBySubstitute'] !=
                                                            true)
                                                      Container(
                                                        padding:
                                                            const EdgeInsets
                                                                .symmetric(
                                                                horizontal: 8,
                                                                vertical: 4),
                                                        decoration:
                                                            BoxDecoration(
                                                          color: const Color(
                                                              0xFF10B981),
                                                          borderRadius:
                                                              BorderRadius
                                                                  .circular(10),
                                                        ),
                                                        child: const Text(
                                                          "LIVE NOW",
                                                          style: TextStyle(
                                                            fontSize: 9,
                                                            fontWeight:
                                                                FontWeight.w900,
                                                            color: Colors.white,
                                                          ),
                                                        ),
                                                      ),
                                                    if (item['isArrangement'] ==
                                                        true)
                                                      Container(
                                                        padding:
                                                            const EdgeInsets
                                                                .symmetric(
                                                                horizontal: 8,
                                                                vertical: 4),
                                                        decoration:
                                                            BoxDecoration(
                                                          color: const Color(
                                                              0xFF7C3AED),
                                                          borderRadius:
                                                              BorderRadius
                                                                  .circular(10),
                                                        ),
                                                        child: const Text(
                                                          "ARRANGEMENT",
                                                          style: TextStyle(
                                                            fontSize: 9,
                                                            fontWeight:
                                                                FontWeight.w900,
                                                            color: Colors.white,
                                                          ),
                                                        ),
                                                      ),
                                                    if (item[
                                                            'isCoveredBySubstitute'] ==
                                                        true)
                                                      Container(
                                                        padding:
                                                            const EdgeInsets
                                                                .symmetric(
                                                                horizontal: 8,
                                                                vertical: 4),
                                                        decoration:
                                                            BoxDecoration(
                                                          color: const Color(
                                                              0xFFF59E0B),
                                                          borderRadius:
                                                              BorderRadius
                                                                  .circular(10),
                                                        ),
                                                        child: Text(
                                                          "COVERED: ${item['coveredBy'] ?? 'SUB'}",
                                                          style:
                                                              const TextStyle(
                                                            fontSize: 9,
                                                            fontWeight:
                                                                FontWeight.w900,
                                                            color: Colors.white,
                                                          ),
                                                        ),
                                                      ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 8),
                                              Text(
                                                "ROOM ${item['room'] ?? 'N/A'}",
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w800,
                                                  color: textColorSecondary,
                                                ),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 14),
                                          Row(
                                            children: [
                                              Container(
                                                width: 84,
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        vertical: 9,
                                                        horizontal: 6),
                                                decoration: BoxDecoration(
                                                  color: isDarkMode
                                                      ? const Color(0xFF0F172A)
                                                      : const Color(0xFFF8FAFC),
                                                  borderRadius:
                                                      BorderRadius.circular(16),
                                                  border: Border.all(
                                                      color: cardBorder),
                                                ),
                                                child: Column(
                                                  children: [
                                                    Text(
                                                      (item['startTime'] ?? '')
                                                          .toString(),
                                                      style: const TextStyle(
                                                        fontSize: 10,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            Color(0xFF42A5F5),
                                                      ),
                                                    ),
                                                    Text(
                                                      "TO",
                                                      style: TextStyle(
                                                        fontSize: 8,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            textColorSecondary,
                                                      ),
                                                    ),
                                                    Text(
                                                      (item['endTime'] ?? '')
                                                          .toString(),
                                                      style: const TextStyle(
                                                        fontSize: 10,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            Color(0xFF42A5F5),
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 14),
                                              Expanded(
                                                child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      (item['subject'] ?? '')
                                                          .toString()
                                                          .toUpperCase(),
                                                      style: TextStyle(
                                                        fontSize: 16,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color: textColorPrimary,
                                                      ),
                                                    ),
                                                    if (item['isArrangement'] ==
                                                            true &&
                                                        (item['coveringFor'] ??
                                                                '')
                                                            .toString()
                                                            .isNotEmpty) ...[
                                                      const SizedBox(height: 3),
                                                      Text(
                                                        "Covering for ${item['coveringFor']} (Today Only)",
                                                        style: const TextStyle(
                                                          fontSize: 11,
                                                          fontWeight:
                                                              FontWeight.w800,
                                                          color:
                                                              Color(0xFF7C3AED),
                                                        ),
                                                      ),
                                                    ],
                                                  ],
                                                ),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 14),
                                          SizedBox(
                                            width: double.infinity,
                                            child: ElevatedButton.icon(
                                              onPressed: () => _openDiaryModal(
                                                  item, activeDay, isDarkMode),
                                              style: ElevatedButton.styleFrom(
                                                backgroundColor: hasActiveDiary
                                                    ? const Color(0xFF10B981)
                                                    : const Color(0xFF42A5F5),
                                                foregroundColor: Colors.white,
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        vertical: 13),
                                                elevation: 2,
                                                shape: RoundedRectangleBorder(
                                                  borderRadius:
                                                      BorderRadius.circular(16),
                                                ),
                                              ),
                                              icon: Icon(
                                                hasActiveDiary
                                                    ? Icons.check_circle
                                                    : Icons.menu_book_rounded,
                                                size: 16,
                                              ),
                                              label: Text(
                                                hasActiveDiary
                                                    ? "UPDATE DIARY (DONE)"
                                                    : "ASSIGN HOMEWORK DIARY",
                                                style: const TextStyle(
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.w900,
                                                  letterSpacing: 1,
                                                ),
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ).animate().fadeIn().slideY(begin: 0.06);
                                  })
                                else
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 56),
                                    width: double.infinity,
                                    decoration: BoxDecoration(
                                      color: cardColor,
                                      borderRadius: BorderRadius.circular(36),
                                      border: Border.all(
                                          color: cardBorder, width: 1.5),
                                    ),
                                    child: Column(
                                      children: [
                                        Icon(Icons.coffee_rounded,
                                            size: 54,
                                            color: textColorSecondary
                                                .withOpacity(0.4)),
                                        const SizedBox(height: 14),
                                        Text(
                                          "FREE FROM $activeDay CLASSES!"
                                              .toUpperCase(),
                                          style: TextStyle(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w900,
                                            color: textColorSecondary,
                                            fontStyle: FontStyle.italic,
                                            letterSpacing: 1.2,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                              ],
                            ),
                    ),
                  ],
                ),
              )
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildWeekMatrix(
    bool isDarkMode,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSecondary,
  ) {
    int maxSlots = 1;
    for (final d in daysMap) {
      final len = _getSortedPeriodsForDay(d['full']!).length;
      if (len > maxSlots) maxSlots = len;
    }

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            "WEEKLY MATRIX • TAP ANY CELL FOR DIARY",
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w900,
              color: textSecondary,
              letterSpacing: 1,
            ),
          ),
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Table(
              defaultColumnWidth: const FixedColumnWidth(124),
              columnWidths: const {0: FixedColumnWidth(68)},
              border:
                  TableBorder.all(color: cardBorder.withOpacity(0.7), width: 1),
              children: [
                TableRow(
                  decoration: BoxDecoration(
                    color: isDarkMode
                        ? const Color(0xFF0F172A)
                        : const Color(0xFFF1F5F9),
                  ),
                  children: [
                    Padding(
                      padding: const EdgeInsets.all(8),
                      child: Text("DAY",
                          textAlign: TextAlign.center,
                          style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w900,
                              color: textSecondary)),
                    ),
                    ...List.generate(
                      maxSlots,
                      (i) => Padding(
                        padding: const EdgeInsets.all(8),
                        child: Text("P${i + 1}",
                            textAlign: TextAlign.center,
                            style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: textSecondary)),
                      ),
                    ),
                  ],
                ),
                ...daysMap.map((d) {
                  final list = _getSortedPeriodsForDay(d['full']!);
                  final dDate = _getWeekDate(d['full']!);
                  return TableRow(
                    children: [
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        child: Text(
                          d['short']!.toUpperCase(),
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            color: d['full'] == todayName
                                ? const Color(0xFF42A5F5)
                                : textPrimary,
                          ),
                        ),
                      ),
                      ...List.generate(maxSlots, (idx) {
                        if (idx >= list.length) {
                          return Padding(
                            padding: const EdgeInsets.all(10),
                            child: Text("—",
                                textAlign: TextAlign.center,
                                style: TextStyle(color: textSecondary)),
                          );
                        }
                        final p = list[idx];
                        final done = submittedDiaries
                            .contains("${p['grade']}-${p['subject']}-$dDate");
                        return GestureDetector(
                          onTap: () =>
                              _openDiaryModal(p, d['full']!, isDarkMode),
                          child: Container(
                            color: done
                                ? const Color(0xFF10B981).withOpacity(0.12)
                                : Colors.transparent,
                            padding: const EdgeInsets.all(8),
                            child: Column(
                              children: [
                                Text(
                                  "${p['startTime']}",
                                  style: const TextStyle(
                                    fontSize: 9,
                                    fontWeight: FontWeight.w900,
                                    color: Color(0xFF42A5F5),
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  "${p['subject']}".toUpperCase(),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                ),
                                Text(
                                  "Class ${p['grade']}",
                                  style: TextStyle(
                                    fontSize: 9,
                                    fontWeight: FontWeight.w700,
                                    color: done
                                        ? const Color(0xFF10B981)
                                        : textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }),
                    ],
                  );
                }),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ==================== LEAK-FREE, KEYBOARD-SAFE DIARY BOTTOM SHEET ====================
class _DiaryEditorSheet extends StatefulWidget {
  final Map<String, dynamic> period;
  final String initialDate;
  final bool isDarkMode;
  final ValueChanged<String> onSaved;
  final ValueChanged<String> onDeleted;

  const _DiaryEditorSheet({
    required this.period,
    required this.initialDate,
    required this.isDarkMode,
    required this.onSaved,
    required this.onDeleted,
  });

  @override
  State<_DiaryEditorSheet> createState() => _DiaryEditorSheetState();
}

class _DiaryEditorSheetState extends State<_DiaryEditorSheet> {
  final TextEditingController _contentCtrl = TextEditingController();
  late String selectedDate;
  String? existingId;
  bool isChecking = true;
  bool isSaving = false;

  @override
  void initState() {
    super.initState();
    selectedDate = widget.initialDate;
    _checkDiaryForDate(selectedDate);
  }

  @override
  void dispose() {
    _contentCtrl.dispose();
    super.dispose();
  }

  Future<void> _checkDiaryForDate(String dateStr) async {
    setState(() {
      isChecking = true;
      existingId = null;
    });
    try {
      final res = await ApiClient.dio.get(
        '/homework/check?className=${Uri.encodeComponent(widget.period['grade'].toString())}&subject=${Uri.encodeComponent(widget.period['subject'].toString())}&date=$dateStr',
      );
      if (mounted) {
        if (res.data is Map && res.data['content'] != null) {
          _contentCtrl.text = res.data['content'].toString();
          existingId = res.data['_id']?.toString();
        } else {
          _contentCtrl.clear();
          existingId = null;
        }
      }
    } catch (_) {
      if (mounted) {
        _contentCtrl.clear();
        existingId = null;
      }
    } finally {
      if (mounted) setState(() => isChecking = false);
    }
  }

  Future<void> _pickDate() async {
    final DateTime initial = DateTime.tryParse(selectedDate) ?? DateTime.now();
    final DateTime? picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2024),
      lastDate: DateTime(2030),
    );
    if (picked != null) {
      final formatted = DateFormat('yyyy-MM-dd').format(picked);
      if (formatted != selectedDate) {
        setState(() => selectedDate = formatted);
        await _checkDiaryForDate(formatted);
      }
    }
  }

  Future<void> _handleSave() async {
    if (_contentCtrl.text.trim().isEmpty) return;
    setState(() => isSaving = true);
    try {
      await ApiClient.dio.post('/homework/assign', data: {
        'className': widget.period['grade'],
        'subject': widget.period['subject'],
        'date': selectedDate,
        'content': _contentCtrl.text.trim(),
      });
      if (mounted) {
        Navigator.pop(context);
        widget.onSaved(selectedDate);
      }
    } catch (_) {
      if (mounted) setState(() => isSaving = false);
    }
  }

  Future<void> _handleDelete() async {
    if (existingId == null) return;
    setState(() => isSaving = true);
    try {
      await ApiClient.dio.delete('/homework/$existingId');
      if (mounted) {
        Navigator.pop(context);
        widget.onDeleted(selectedDate);
      }
    } catch (_) {
      if (mounted) setState(() => isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Color sheetBg =
        widget.isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color inputBg =
        widget.isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color border =
        widget.isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        widget.isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary =
        widget.isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    return Padding(
      padding:
          EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Container(
        padding: const EdgeInsets.fromLTRB(22, 14, 22, 24),
        decoration: BoxDecoration(
          color: sheetBg,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
          border: Border(top: BorderSide(color: border)),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 42,
                  height: 4,
                  decoration: BoxDecoration(
                    color: border,
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          existingId != null
                              ? "Update Class Diary"
                              : "Assign Class Diary",
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          "${widget.period['subject']} • Class ${widget.period['grade']}"
                              .toUpperCase(),
                          style: const TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF42A5F5),
                            letterSpacing: 1.2,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: Icon(Icons.close, color: textSecondary),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              // Date Picker Field
              Text(
                "DIARY DATE (TAP TO CHANGE)",
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  color: textSecondary,
                  letterSpacing: 1.2,
                ),
              ),
              const SizedBox(height: 6),
              GestureDetector(
                onTap: _pickDate,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  decoration: BoxDecoration(
                    color: inputBg,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: border),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        DateFormat('EEE, dd MMM yyyy')
                            .format(DateTime.parse(selectedDate)),
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: textPrimary,
                        ),
                      ),
                      const Icon(Icons.calendar_month,
                          size: 18, color: Color(0xFF42A5F5)),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),

              // Content Input
              Text(
                "HOMEWORK / CLASSWORK *",
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  color: textSecondary,
                  letterSpacing: 1.2,
                ),
              ),
              const SizedBox(height: 6),
              isChecking
                  ? const Padding(
                      padding: EdgeInsets.symmetric(vertical: 28),
                      child: Center(
                        child:
                            CircularProgressIndicator(color: Color(0xFF42A5F5)),
                      ),
                    )
                  : Container(
                      decoration: BoxDecoration(
                        color: inputBg,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: border),
                      ),
                      child: TextField(
                        controller: _contentCtrl,
                        maxLines: 4,
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: textPrimary,
                        ),
                        decoration: InputDecoration(
                          hintText:
                              "e.g. Complete Exercise 4.2 in fair notebook...",
                          hintStyle: TextStyle(
                              color: textSecondary.withOpacity(0.7),
                              fontSize: 13),
                          border: InputBorder.none,
                          contentPadding: const EdgeInsets.all(14),
                        ),
                      ),
                    ),
              const SizedBox(height: 20),

              // Action Buttons
              Row(
                children: [
                  if (existingId != null) ...[
                    IconButton.filledTonal(
                      onPressed: isSaving ? null : _handleDelete,
                      style: IconButton.styleFrom(
                        backgroundColor:
                            const Color(0xFFF43F5E).withOpacity(0.14),
                        foregroundColor: const Color(0xFFF43F5E),
                        padding: const EdgeInsets.all(14),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16)),
                      ),
                      icon: const Icon(Icons.delete_outline_rounded),
                    ),
                    const SizedBox(width: 10),
                  ],
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: (isSaving || isChecking) ? null : _handleSave,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF42A5F5),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 15),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16)),
                      ),
                      icon: isSaving
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                  color: Colors.white, strokeWidth: 2.5),
                            )
                          : const Icon(Icons.send_rounded, size: 17),
                      label: Text(
                        isSaving
                            ? "SAVING..."
                            : (existingId != null
                                ? "UPDATE DIARY"
                                : "PUBLISH DIARY"),
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 1.2,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
