import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';

class StudentTimetable extends ConsumerStatefulWidget {
  const StudentTimetable({super.key});

  @override
  ConsumerState<StudentTimetable> createState() => _StudentTimetableState();
}

class _StudentTimetableState extends ConsumerState<StudentTimetable> {
  Map<String, dynamic>? user;
  Map<String, dynamic>? timetable;
  bool loading = true;
  String activeDay = 'Monday';
  String todayName = 'Monday';
  String viewMode = 'day'; // 'day' | 'week'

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
    _initDayAndData();
  }

  Future<void> _initDayAndData() async {
    todayName = DateFormat('EEEE').format(DateTime.now());
    setState(() {
      activeDay = todayName == 'Sunday' ? 'Monday' : todayName;
    });

    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null) {
      user = jsonDecode(userStr);
    }

    await _fetchTimetable();
  }

  Future<void> _fetchTimetable() async {
    final grade = user?['grade'];
    if (grade == null) {
      if (mounted) setState(() => loading = false);
      return;
    }

    try {
      final response = await ApiClient.dio
          .get('/timetable/${Uri.encodeComponent(grade.toString())}');
      if (mounted) {
        setState(() {
          timetable = response.data is Map<String, dynamic>
              ? response.data
              : {'schedule': []};
          loading = false;
        });
      }
    } catch (e) {
      debugPrint("Timetable sync failed: $e");
      if (mounted) setState(() => loading = false);
    }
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

  bool _isBreakSlot(Map<String, dynamic> item) {
    final sub = (item['subject'] ?? '').toString().trim().toUpperCase();
    final emp = (item['teacherEmpId'] ?? '').toString().trim().toUpperCase();
    return sub == 'BREAK' || emp == 'BREAK';
  }

  List<Map<String, dynamic>> _getSortedPeriodsForDay(String dayName) {
    if (timetable == null || timetable!['schedule'] is! List) return [];
    final scheduleList = timetable!['schedule'] as List<dynamic>;
    final dayObj = scheduleList.firstWhere(
      (d) => d['day'] == dayName,
      orElse: () => null,
    );
    if (dayObj == null || dayObj['periods'] is! List) return [];
    final list = (dayObj['periods'] as List<dynamic>)
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    list.sort((a, b) => _parseTimeToMinutes(a['startTime']?.toString())
        .compareTo(_parseTimeToMinutes(b['startTime']?.toString())));
    return list;
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const CustomLoader();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);

    final now = DateTime.now();
    final int nowMins = now.hour * 60 + now.minute;
    final currentPeriods = _getSortedPeriodsForDay(activeDay);

    // Ongoing / Next class banner for today
    Map<String, dynamic>? bannerPeriod;
    bool bannerIsLive = false;
    if (activeDay == todayName) {
      for (final p in currentPeriods) {
        final s = _parseTimeToMinutes(p['startTime']?.toString());
        final e = _parseTimeToMinutes(p['endTime']?.toString());
        if (s > 0 && e > 0 && nowMins >= s && nowMins < e) {
          bannerPeriod = p;
          bannerIsLive = true;
          break;
        }
      }
      if (bannerPeriod == null) {
        for (final p in currentPeriods) {
          if (_parseTimeToMinutes(p['startTime']?.toString()) > nowMins) {
            bannerPeriod = p;
            break;
          }
        }
      }
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) {
          context.pop();
        } else {
          context.go('/');
        }
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 500),
        color: bgColor,
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: RefreshIndicator(
            color: const Color(0xFF42A5F5),
            backgroundColor: cardColor,
            onRefresh: _fetchTimetable,
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(bottom: 50),
              child: Column(
                children: [
                  // ==================== HEADER (EXACT BLUE GRADIENT) ====================
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.only(top: 60, bottom: 50),
                    decoration: BoxDecoration(
                      color: const Color(0xFF42A5F5),
                      gradient: LinearGradient(
                        colors: isDarkMode
                            ? [const Color(0xFF1E3A8A), const Color(0xFF3B82F6)]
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
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 24),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              GestureDetector(
                                onTap: () {
                                  if (context.canPop()) {
                                    context.pop();
                                  } else {
                                    context.go('/');
                                  }
                                },
                                child: Container(
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                        color: Colors.white.withOpacity(0.15)),
                                  ),
                                  child: const Icon(Icons.arrow_back,
                                      color: Colors.white, size: 24),
                                ),
                              ),
                              Column(
                                children: [
                                  const Text(
                                    "Class Schedule",
                                    style: TextStyle(
                                      fontSize: 28,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                      letterSpacing: -0.5,
                                    ),
                                  ),
                                  Text(
                                    user?['grade'] != null
                                        ? "CLASS: ${user!['grade']}"
                                        : "NOT ASSIGNED",
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white.withOpacity(0.85),
                                      letterSpacing: 2,
                                    ),
                                  ),
                                ],
                              ),
                              GestureDetector(
                                onTap: () => setState(() =>
                                    viewMode = viewMode == 'day' ? 'week' : 'day'),
                                child: Container(
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                        color: Colors.white.withOpacity(0.15)),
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
                        ),

                        if (viewMode == 'day') ...[
                          const SizedBox(height: 30),
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            physics: const BouncingScrollPhysics(),
                            padding: const EdgeInsets.symmetric(horizontal: 18),
                            child: Row(
                              children: daysMap.map((day) {
                                final bool isActive = activeDay == day['full'];
                                final bool isToday = day['full'] == todayName;
                                final int count =
                                    _getSortedPeriodsForDay(day['full']!)
                                        .where((p) => !_isBreakSlot(p))
                                        .length;

                                return GestureDetector(
                                  onTap: () => setState(
                                      () => activeDay = day['full']!),
                                  child: AnimatedContainer(
                                    duration: const Duration(milliseconds: 250),
                                    margin: const EdgeInsets.only(right: 10),
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 16, vertical: 11),
                                    decoration: BoxDecoration(
                                      color: isActive
                                          ? (isDarkMode
                                              ? const Color(0xFF0F172A)
                                              : Colors.white)
                                          : Colors.white.withOpacity(0.14),
                                      borderRadius: BorderRadius.circular(20),
                                      border: Border.all(
                                        color: isActive
                                            ? Colors.transparent
                                            : Colors.white.withOpacity(0.22),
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
                                                      ? const Color(0xFF10B981)
                                                      : const Color(0xFF6EE7B7),
                                                  shape: BoxShape.circle,
                                                ),
                                              ),
                                            ],
                                          ],
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          "$count",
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
                      ],
                    ),
                  ),

                  // ==================== BODY ====================
                  Transform.translate(
                    offset: const Offset(0, -28),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                      child: viewMode == 'week'
                          ? _buildWeekMatrix(
                              isDarkMode,
                              cardColor,
                              borderColor,
                              textColorPrimary,
                              textColorSecondary,
                            )
                          : Column(
                              children: [
                                // Live / Next Period Banner
                                if (bannerPeriod != null) ...[
                                  Container(
                                    width: double.infinity,
                                    margin: const EdgeInsets.only(bottom: 14),
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 18, vertical: 14),
                                    decoration: BoxDecoration(
                                      gradient: LinearGradient(
                                        colors: bannerIsLive
                                            ? const [
                                                Color(0xFF10B981),
                                                Color(0xFF0D9488)
                                              ]
                                            : const [
                                                Color(0xFF6366F1),
                                                Color(0xFF2563EB)
                                              ],
                                      ),
                                      borderRadius: BorderRadius.circular(24),
                                      boxShadow: [
                                        BoxShadow(
                                          color: Colors.black.withOpacity(0.15),
                                          blurRadius: 14,
                                          offset: const Offset(0, 6),
                                        )
                                      ],
                                    ),
                                    child: Row(
                                      children: [
                                        Icon(
                                          bannerIsLive
                                              ? Icons.podcasts_rounded
                                              : Icons.schedule_rounded,
                                          color: Colors.white,
                                          size: 22,
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                bannerIsLive
                                                    ? "ONGOING PERIOD NOW"
                                                    : "NEXT CLASS COMING UP",
                                                style: const TextStyle(
                                                  fontSize: 9,
                                                  fontWeight: FontWeight.w900,
                                                  color: Colors.white70,
                                                  letterSpacing: 1.3,
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                _isBreakSlot(bannerPeriod)
                                                    ? "Recess / Lunch Break"
                                                    : "${bannerPeriod['subject']} • ${bannerPeriod['teacherName'] ?? 'Faculty'}",
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(
                                                  fontSize: 14,
                                                  fontWeight: FontWeight.w900,
                                                  color: Colors.white,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 9, vertical: 5),
                                          decoration: BoxDecoration(
                                            color:
                                                Colors.white.withOpacity(0.2),
                                            borderRadius:
                                                BorderRadius.circular(10),
                                          ),
                                          child: Text(
                                            "${bannerPeriod['startTime']}",
                                            style: const TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],

                                if (currentPeriods.isNotEmpty)
                                  ...currentPeriods.asMap().entries.map((entry) {
                                    final item = entry.value;
                                    final s = _parseTimeToMinutes(
                                        item['startTime']?.toString());
                                    final e = _parseTimeToMinutes(
                                        item['endTime']?.toString());
                                    final bool isLive = activeDay == todayName &&
                                        s > 0 &&
                                        e > 0 &&
                                        nowMins >= s &&
                                        nowMins < e;

                                    if (_isBreakSlot(item)) {
                                      return _buildBreakCard(item, isDarkMode);
                                    }
                                    return _buildPeriodCard(
                                      item,
                                      cardColor,
                                      borderColor,
                                      textColorPrimary,
                                      textColorSecondary,
                                      isDarkMode,
                                      isLive,
                                    );
                                  })
                                else
                                  _buildEmptyState(
                                      cardColor: cardColor,
                                      borderColor: borderColor),
                              ],
                            ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildBreakCard(Map<String, dynamic> item, bool isDarkMode) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
      decoration: BoxDecoration(
        color: isDarkMode
            ? const Color(0xFF78350F).withOpacity(0.25)
            : const Color(0xFFFFFBEB),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: const Color(0xFFF59E0B).withOpacity(0.45),
        ),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: const Color(0xFFF59E0B).withOpacity(0.18),
              borderRadius: BorderRadius.circular(14),
            ),
            child: const Icon(Icons.coffee_rounded,
                color: Color(0xFFD97706), size: 20),
          ),
          const SizedBox(width: 12),
          const Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  "RECESS / LUNCH BREAK",
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFFD97706),
                  ),
                ),
                Text(
                  "Scheduled school break",
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFFB45309),
                  ),
                ),
              ],
            ),
          ),
          Text(
            "${item['startTime']} - ${item['endTime']}",
            style: const TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w900,
              color: Color(0xFFD97706),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPeriodCard(
    Map<String, dynamic> item,
    Color cardColor,
    Color borderColor,
    Color textColorPrimary,
    Color textColorSecondary,
    bool isDarkMode,
    bool isLive,
  ) {
    final bool isSub = item['isArrangement'] == true;

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(
          color: isLive
              ? const Color(0xFF10B981)
              : isSub
                  ? const Color(0xFF7C3AED)
                  : borderColor,
          width: (isLive || isSub) ? 1.8 : 1,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDarkMode ? 0.25 : 0.06),
            blurRadius: 12,
            offset: const Offset(0, 5),
          )
        ],
      ),
      child: Row(
        children: [
          Container(
            width: 84,
            padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
            decoration: BoxDecoration(
              color: isLive
                  ? const Color(0xFF10B981).withOpacity(0.14)
                  : (isDarkMode
                      ? const Color(0xFF0F172A)
                      : const Color(0xFFF8FAFC)),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(
                color: isLive
                    ? const Color(0xFF10B981).withOpacity(0.4)
                    : borderColor,
              ),
            ),
            child: Column(
              children: [
                Text(
                  (item['startTime'] ?? '--:--').toString(),
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    color: isLive
                        ? const Color(0xFF10B981)
                        : const Color(0xFF42A5F5),
                  ),
                ),
                Text(
                  "TO",
                  style: TextStyle(
                    fontSize: 8,
                    fontWeight: FontWeight.w900,
                    color: textColorSecondary,
                    height: 1.6,
                  ),
                ),
                Text(
                  (item['endTime'] ?? '--:--').toString(),
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    color: isLive
                        ? const Color(0xFF10B981)
                        : const Color(0xFF42A5F5),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        (item['subject'] ?? 'Unknown').toString().toUpperCase(),
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                          color: textColorPrimary,
                        ),
                      ),
                    ),
                    if (isLive)
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFF10B981),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Text(
                          "LIVE",
                          style: TextStyle(
                            fontSize: 9,
                            fontWeight: FontWeight.w900,
                            color: Colors.white,
                          ),
                        ),
                      ),
                      if (isSub) ...[
                      const SizedBox(width: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFF7C3AED),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Text(
                          "SUB • TODAY",
                          style: TextStyle(
                            fontSize: 9,
                            fontWeight: FontWeight.w900,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ],
                  ],
                  
                ),
                const SizedBox(height: 5),
                Row(
                  children: [
                    const Icon(Icons.person_outline,
                        size: 14, color: Color(0xFF42A5F5)),
                    const SizedBox(width: 5),
                    Expanded(
                      child: Text(
                        (item['teacherName'] ?? 'Faculty').toString(),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: textColorSecondary,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
                  decoration: BoxDecoration(
                    color: const Color(0xFF42A5F5).withOpacity(0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.location_on_outlined,
                          size: 12, color: Color(0xFF42A5F5)),
                      const SizedBox(width: 4),
                      Text(
                        "ROOM: ${(item['room'] ?? 'N/A').toString().toUpperCase()}",
                        style: const TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w900,
                          color: Color(0xFF42A5F5),
                          letterSpacing: 0.8,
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
    );
  }

  Widget _buildWeekMatrix(
    bool isDarkMode,
    Color cardColor,
    Color borderColor,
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
        border: Border.all(color: borderColor),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 14, offset: Offset(0, 6))
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            "WEEKLY MATRIX (MON – SAT)",
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w900,
              color: textSecondary,
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Table(
              defaultColumnWidth: const FixedColumnWidth(122),
              columnWidths: const {0: FixedColumnWidth(72)},
              border: TableBorder.all(
                  color: borderColor.withOpacity(0.7), width: 1),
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
                        final isBrk = _isBreakSlot(p);
                        return Container(
                          color: isBrk
                              ? const Color(0xFFF59E0B).withOpacity(0.12)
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
                                isBrk
                                    ? "BREAK"
                                    : (p['subject'] ?? '')
                                        .toString()
                                        .toUpperCase(),
                                textAlign: TextAlign.center,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: isBrk
                                      ? const Color(0xFFD97706)
                                      : textPrimary,
                                ),
                              ),
                            ],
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

  Widget _buildEmptyState(
      {required Color cardColor, required Color borderColor}) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 64, horizontal: 24),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(40),
        border: Border.all(color: borderColor, width: 1.5),
      ),
      child: const Column(
        children: [
          Icon(Icons.menu_book_rounded, color: Color(0xFFCBD5E1), size: 64),
          SizedBox(height: 14),
          Text(
            "Free from today's classes! ⚡",
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w900,
              color: Color(0xFF94A3B8),
              fontStyle: FontStyle.italic,
            ),
          ),
        ],
      ),
    );
  }
}