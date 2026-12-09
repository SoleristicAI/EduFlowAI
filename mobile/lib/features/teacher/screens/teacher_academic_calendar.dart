import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class TeacherAcademicCalendar extends ConsumerStatefulWidget {
  const TeacherAcademicCalendar({super.key});

  @override
  ConsumerState<TeacherAcademicCalendar> createState() =>
      _TeacherAcademicCalendarState();
}

class _TeacherAcademicCalendarState
    extends ConsumerState<TeacherAcademicCalendar> {
  bool isLoading = true;
  List<dynamic> rawEvents = [];

  late DateTime today;
  late DateTime viewDate;
  late String selectedDateStr;
  String categoryFilter = 'ALL';
  String displayMode = 'grid'; // 'grid' | 'agenda'

  String? activeSession;
  List<String> availableSessions = [];

  final List<String> eventTypes = ['Holiday', 'Exam', 'PTM', 'Event'];

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    today = DateTime(now.year, now.month, now.day);
    viewDate = DateTime(today.year, today.month, 1);
    selectedDateStr = DateFormat('dd-MM-yyyy').format(today);
    _initSessionData();
  }

  Future<void> _initSessionData() async {
    try {
      final sessionRes = await ApiClient.dio.get('/users/general/session-info');
      if (mounted) {
        setState(() {
          activeSession = sessionRes.data['activeSession'];
          availableSessions =
              List<String>.from(sessionRes.data['allAvailableSessions'] ?? []);
        });
        await _fetchCalendarEvents(activeSession);
      }
    } catch (e) {
      _showToast("Session Error.", isError: true);
      if (mounted) setState(() => isLoading = false);
    }
  }

  Future<void> _fetchCalendarEvents(String? sessionParam,
      {bool isRefresh = false}) async {
    if (sessionParam == null) return;
    if (!isRefresh && mounted) setState(() => isLoading = true);

    try {
      final response = await ApiClient.dio.get(
        '/academic-calendar/all-events?session=${Uri.encodeComponent(sessionParam)}',
      );
      if (mounted) {
        setState(() {
          rawEvents = (response.data as List<dynamic>?) ?? [];
        });
      }
    } catch (e) {
      _showToast("Failed to load calendar updates.", isError: true);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  DateTime? _parseDMY(String? str) {
    if (str == null || str.isEmpty) return null;
    final p = str.split('-');
    if (p.length != 3) return null;
    final d = int.tryParse(p[0]);
    final m = int.tryParse(p[1]);
    final y = int.tryParse(p[2]);
    if (d == null || m == null || y == null) return null;
    return DateTime(y, m, d);
  }

  Map<String, dynamic> _parseMeta(Map<String, dynamic> evt) {
    final DateTime? startDt = _parseDMY(evt['date']?.toString());
    final String desc = (evt['description'] ?? '').toString();
    final match = RegExp(
      r'Duration:\s*From\s*(\d{2}-\d{2}-\d{4})\s*To\s*(\d{2}-\d{2}-\d{4})',
      caseSensitive: false,
    ).firstMatch(desc);

    final DateTime? endDt =
        match != null ? (_parseDMY(match.group(2)) ?? startDt) : startDt;
    final String cleanDesc = desc
        .replaceAll(
          RegExp(
            r'\|?\s*Duration:\s*From\s*\d{2}-\d{2}-\d{4}\s*To\s*\d{2}-\d{2}-\d{4}',
            caseSensitive: false,
          ),
          '',
        )
        .trim();

    return {
      'startDt': startDt,
      'endDt': endDt ?? startDt,
      'toDateStr': match?.group(2) ?? '',
      'cleanDesc': cleanDesc,
    };
  }

  Map<String, List<Map<String, dynamic>>> _buildMultiEventMap(
      List<dynamic> list) {
    final Map<String, List<Map<String, dynamic>>> map = {};
    for (final raw in list) {
      final evt = Map<String, dynamic>.from(raw);
      final meta = _parseMeta(evt);
      final DateTime? startDt = meta['startDt'];
      final DateTime? endDt = meta['endDt'];
      if (startDt == null || endDt == null) continue;

      DateTime cur = startDt;
      int guard = 0;
      while (!cur.isAfter(endDt) && guard < 180) {
        final key = DateFormat('dd-MM-yyyy').format(cur);
        map.putIfAbsent(key, () => []);
        if (!map[key]!.any((e) => e['_id'] == evt['_id'])) {
          map[key]!.add(evt);
        }
        cur = cur.add(const Duration(days: 1));
        guard++;
      }
    }
    return map;
  }

  Map<String, int> _computeMonthlySummary(
      Map<String, List<Map<String, dynamic>>> allEventMap) {
    final int y = viewDate.year;
    final int m = viewDate.month;
    final int daysInMonth = DateTime(y, m + 1, 0).day;

    int working = 0;
    int holidays = 0;
    int exams = 0;
    int ptms = 0;

    for (int d = 1; d <= daysInMonth; d++) {
      final dt = DateTime(y, m, d);
      final key = DateFormat('dd-MM-yyyy').format(dt);
      final list = allEventMap[key] ?? [];
      final isSun = dt.weekday == DateTime.sunday;
      final isHol = list.any((e) => e['eventType'] == 'Holiday');
      if (isHol) holidays++;
      if (list.any((e) => e['eventType'] == 'Exam')) exams++;
      if (list.any((e) => e['eventType'] == 'PTM')) ptms++;
      if (!isSun && !isHol) working++;
    }

    return {'working': working, 'holidays': holidays, 'exams': exams, 'ptms': ptms};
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
                    fontSize: 12),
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
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF475569);
    final Color subtleBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final Map<String, Map<String, Color>> themeMap = {
      'Holiday': {
        'dot': const Color(0xFFEF4444),
        'bg': isDarkMode
            ? const Color(0xFF7F1D1D).withOpacity(0.35)
            : const Color(0xFFFEF2F2),
      },
      'Exam': {
        'dot': const Color(0xFFF59E0B),
        'bg': isDarkMode
            ? const Color(0xFF78350F).withOpacity(0.35)
            : const Color(0xFFFFFBEB),
      },
      'PTM': {
        'dot': const Color(0xFF6366F1),
        'bg': isDarkMode
            ? const Color(0xFF312E81).withOpacity(0.35)
            : const Color(0xFFEEF2FF),
      },
      'Event': {
        'dot': const Color(0xFF10B981),
        'bg': isDarkMode
            ? const Color(0xFF064E3B).withOpacity(0.35)
            : const Color(0xFFECFDF5),
      },
    };

    final allMap = _buildMultiEventMap(rawEvents);
    final monthStats = _computeMonthlySummary(allMap);

    final filteredEvents = categoryFilter == 'ALL'
        ? rawEvents
        : rawEvents.where((e) => e['eventType'] == categoryFilter).toList();
    final eventMap = _buildMultiEventMap(filteredEvents);
    final selectedDayEvents = eventMap[selectedDateStr] ?? [];
    final DateTime? selectedDt = _parseDMY(selectedDateStr);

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
          onRefresh: () => _fetchCalendarEvents(activeSession, isRefresh: true),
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
                          top: 60, bottom: 42, left: 24, right: 24),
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
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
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
                            children: [
                              const Text(
                                "Calendar",
                                style: TextStyle(
                                  fontSize: 32,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  fontStyle: FontStyle.italic,
                                  letterSpacing: -1,
                                ),
                              ),
                              const SizedBox(height: 4),
                              PopupMenuButton<String>(
                                initialValue: activeSession,
                                position: PopupMenuPosition.under,
                                offset: const Offset(0, 8),
                                color: isDarkMode
                                    ? const Color(0xFF1E293B)
                                    : Colors.white,
                                elevation: 12,
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16)),
                                onSelected: (String newValue) {
                                  setState(() {
                                    activeSession = newValue;
                                    isLoading = true;
                                  });
                                  _fetchCalendarEvents(newValue);
                                },
                                itemBuilder: (context) =>
                                    availableSessions.map((session) {
                                  return PopupMenuItem<String>(
                                    value: session,
                                    child: Text(
                                      session,
                                      style: TextStyle(
                                        fontWeight: FontWeight.w900,
                                        fontStyle: FontStyle.italic,
                                        color: activeSession == session
                                            ? const Color(0xFF42A5F5)
                                            : (isDarkMode
                                                ? Colors.white
                                                : Colors.black87),
                                      ),
                                    ),
                                  );
                                }).toList(),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 14, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(20),
                                    border: Border.all(
                                        color: Colors.white.withOpacity(0.3)),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(Icons.history,
                                          color: Colors.white, size: 14),
                                      const SizedBox(width: 6),
                                      Text(
                                        activeSession ?? 'Loading...',
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontWeight: FontWeight.w900,
                                          fontSize: 12,
                                          letterSpacing: 1,
                                        ),
                                      ),
                                      const SizedBox(width: 4),
                                      const Icon(Icons.arrow_drop_down,
                                          color: Colors.white, size: 18),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                          GestureDetector(
                            onTap: () => setState(() => displayMode =
                                displayMode == 'grid' ? 'agenda' : 'grid'),
                            child: Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.white.withOpacity(0.2),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                    color: Colors.white.withOpacity(0.3)),
                              ),
                              child: Icon(
                                displayMode == 'grid'
                                    ? Icons.view_agenda_outlined
                                    : Icons.calendar_month,
                                color: Colors.white,
                                size: 22,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ).animate().slideY(begin: -0.15, duration: 400.ms),

                    // ==================== BODY ====================
                    Transform.translate(
                      offset: const Offset(0, -18),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        child: Column(
                          children: [
                            // 1. Faculty Monthly Planning KPI Strip
                            Row(
                              children: [
                                _kpiMini("WORKING", "${monthStats['working']}",
                                    const Color(0xFF42A5F5), cardColor, cardBorder, textColorSecondary),
                                const SizedBox(width: 8),
                                _kpiMini("HOLIDAYS", "${monthStats['holidays']}",
                                    const Color(0xFFEF4444), cardColor, cardBorder, textColorSecondary),
                                const SizedBox(width: 8),
                                _kpiMini("EXAMS", "${monthStats['exams']}",
                                    const Color(0xFFF59E0B), cardColor, cardBorder, textColorSecondary),
                                const SizedBox(width: 8),
                                _kpiMini("PTMS", "${monthStats['ptms']}",
                                    const Color(0xFF6366F1), cardColor, cardBorder, textColorSecondary),
                              ],
                            ),
                            const SizedBox(height: 14),

                            // 2. Category Filter Chips
                            SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: Row(
                                children: [
                                  _buildFilterChip(
                                    label: "ALL (${rawEvents.length})",
                                    dotColor: const Color(0xFF42A5F5),
                                    active: categoryFilter == 'ALL',
                                    cardColor: cardColor,
                                    borderColor: cardBorder,
                                    textSecondary: textColorSecondary,
                                    onTap: () =>
                                        setState(() => categoryFilter = 'ALL'),
                                  ),
                                  ...eventTypes.map((type) {
                                    final cnt = rawEvents
                                        .where((e) => e['eventType'] == type)
                                        .length;
                                    return _buildFilterChip(
                                      label: "${type.toUpperCase()} ($cnt)",
                                      dotColor: themeMap[type]!['dot']!,
                                      active: categoryFilter == type,
                                      cardColor: cardColor,
                                      borderColor: cardBorder,
                                      textSecondary: textColorSecondary,
                                      onTap: () => setState(() =>
                                          categoryFilter =
                                              categoryFilter == type
                                                  ? 'ALL'
                                                  : type),
                                    );
                                  }),
                                ],
                              ),
                            ),
                            const SizedBox(height: 16),

                            if (displayMode == 'agenda')
                              _buildAgendaList(
                                filteredEvents,
                                themeMap,
                                cardColor,
                                cardBorder,
                                textColorPrimary,
                                textColorSecondary,
                              )
                            else ...[
                              // 3. Calendar Board
                              Container(
                                padding: const EdgeInsets.all(20),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(36),
                                  border: Border.all(color: cardBorder),
                                  boxShadow: const [
                                    BoxShadow(
                                        color: Colors.black12,
                                        blurRadius: 15,
                                        offset: Offset(0, 5))
                                  ],
                                ),
                                child: Column(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 10, vertical: 8),
                                      decoration: BoxDecoration(
                                        color: subtleBg,
                                        borderRadius: BorderRadius.circular(24),
                                        border: Border.all(color: cardBorder),
                                      ),
                                      child: Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.spaceBetween,
                                        children: [
                                          GestureDetector(
                                            onTap: () => setState(() =>
                                                viewDate = DateTime(
                                                    viewDate.year,
                                                    viewDate.month - 1,
                                                    1)),
                                            child: Container(
                                              padding: const EdgeInsets.all(9),
                                              decoration: BoxDecoration(
                                                  color: cardColor,
                                                  shape: BoxShape.circle),
                                              child: const Icon(
                                                  Icons.arrow_back_ios_new,
                                                  size: 14,
                                                  color: Color(0xFF42A5F5)),
                                            ),
                                          ),
                                          Row(
                                            children: [
                                              Text(
                                                DateFormat('MMMM yyyy')
                                                    .format(viewDate)
                                                    .toUpperCase(),
                                                style: const TextStyle(
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w900,
                                                  color: Color(0xFF42A5F5),
                                                  letterSpacing: 1.5,
                                                ),
                                              ),
                                              const SizedBox(width: 8),
                                              GestureDetector(
                                                onTap: () => setState(() {
                                                  viewDate = DateTime(
                                                      today.year,
                                                      today.month,
                                                      1);
                                                  selectedDateStr =
                                                      DateFormat('dd-MM-yyyy')
                                                          .format(today);
                                                }),
                                                child: Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                      horizontal: 8,
                                                      vertical: 4),
                                                  decoration: BoxDecoration(
                                                    color:
                                                        const Color(0xFF42A5F5)
                                                            .withOpacity(0.14),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            10),
                                                  ),
                                                  child: const Text(
                                                    "TODAY",
                                                    style: TextStyle(
                                                      fontSize: 9,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: Color(0xFF42A5F5),
                                                    ),
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                          GestureDetector(
                                            onTap: () => setState(() =>
                                                viewDate = DateTime(
                                                    viewDate.year,
                                                    viewDate.month + 1,
                                                    1)),
                                            child: Container(
                                              padding: const EdgeInsets.all(9),
                                              decoration: BoxDecoration(
                                                  color: cardColor,
                                                  shape: BoxShape.circle),
                                              child: const Icon(
                                                  Icons.arrow_forward_ios,
                                                  size: 14,
                                                  color: Color(0xFF42A5F5)),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(height: 18),
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceAround,
                                      children: [
                                        "Mo",
                                        "Tu",
                                        "We",
                                        "Th",
                                        "Fr",
                                        "Sa",
                                        "Su"
                                      ].map((d) {
                                        return SizedBox(
                                          width: 30,
                                          child: Text(
                                            d.toUpperCase(),
                                            textAlign: TextAlign.center,
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w900,
                                              color: d == "Su"
                                                  ? const Color(0xFFF43F5E)
                                                  : textColorSecondary,
                                            ),
                                          ),
                                        );
                                      }).toList(),
                                    ),
                                    const SizedBox(height: 12),
                                    _buildCalendarGrid(
                                      eventMap,
                                      themeMap,
                                      cardColor,
                                      subtleBg,
                                      cardBorder,
                                      textColorPrimary,
                                      textColorSecondary,
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 18),

                              // 4. Selected Day Inspector
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(20),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(30),
                                  border: Border.all(color: cardBorder),
                                  boxShadow: const [
                                    BoxShadow(
                                        color: Colors.black12,
                                        blurRadius: 14,
                                        offset: Offset(0, 6))
                                  ],
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text(
                                          selectedDateStr,
                                          style: const TextStyle(
                                            fontSize: 14,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF42A5F5),
                                          ),
                                        ),
                                        Text(
                                          selectedDt != null
                                              ? DateFormat('EEEE')
                                                  .format(selectedDt)
                                                  .toUpperCase()
                                              : '',
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: textColorSecondary,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 14),
                                    if (selectedDayEvents.isEmpty)
                                      Center(
                                        child: Padding(
                                          padding: const EdgeInsets.symmetric(
                                              vertical: 12),
                                          child: Column(
                                            children: [
                                              Icon(
                                                selectedDt?.weekday ==
                                                        DateTime.sunday
                                                    ? Icons.weekend_rounded
                                                    : Icons
                                                        .check_circle_outline,
                                                size: 32,
                                                color: textColorSecondary,
                                              ),
                                              const SizedBox(height: 8),
                                              Text(
                                                selectedDt?.weekday ==
                                                        DateTime.sunday
                                                    ? "SUNDAY WEEKLY OFF"
                                                    : "REGULAR WORKING DAY",
                                                style: TextStyle(
                                                  fontSize: 15,
                                                  fontWeight: FontWeight.w900,
                                                  color: textColorPrimary,
                                                ),
                                              ),
                                              const SizedBox(height: 4),
                                              Text(
                                                selectedDt?.weekday ==
                                                        DateTime.sunday
                                                    ? "Institutional weekly off."
                                                    : "Standard timetable & attendance apply.",
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w600,
                                                  color: textColorSecondary,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      )
                                    else
                                      ...selectedDayEvents.map((ev) =>
                                          _buildEventCardItem(
                                            ev,
                                            themeMap,
                                            subtleBg,
                                            textColorPrimary,
                                            textColorSecondary,
                                          )),
                                  ],
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 40),
                  ],
                ),
              )
            ],
          ),
        ),
      ),
    );
  }

  Widget _kpiMini(String label, String val, Color color, Color cardBg,
      Color border, Color labelColor) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
        decoration: BoxDecoration(
          color: cardBg,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: border),
          boxShadow: const [
            BoxShadow(
                color: Colors.black12, blurRadius: 8, offset: Offset(0, 4))
          ],
        ),
        child: Column(
          children: [
            Text(
              val,
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w900,
                color: color,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              style: TextStyle(
                fontSize: 8,
                fontWeight: FontWeight.w900,
                color: labelColor,
                letterSpacing: 0.6,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFilterChip({
    required String label,
    required Color dotColor,
    required bool active,
    required Color cardColor,
    required Color borderColor,
    required Color textSecondary,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(right: 8),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: active ? dotColor : cardColor,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: active ? dotColor : borderColor),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(
                color: active ? Colors.white : dotColor,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w900,
                color: active ? Colors.white : textSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCalendarGrid(
    Map<String, List<Map<String, dynamic>>> eventMap,
    Map<String, Map<String, Color>> themeMap,
    Color cardColor,
    Color subtleBg,
    Color borderColor,
    Color textPrimary,
    Color textSecondary,
  ) {
    final int year = viewDate.year;
    final int month = viewDate.month;
    final int startDay = DateTime(year, month, 1).weekday;
    final int lastDate = DateTime(year, month + 1, 0).day;

    final List<Widget> cells = [];
    for (int i = 1; i < startDay; i++) {
      cells.add(const SizedBox.shrink());
    }

    for (int d = 1; d <= lastDate; d++) {
      final dt = DateTime(year, month, d);
      final bool isPast = dt.isBefore(today);
      final bool isToday = dt.isAtSameMomentAs(today);
      final bool isSunday = dt.weekday == DateTime.sunday;
      final String formatted = DateFormat('dd-MM-yyyy').format(dt);
      final dayEvents = eventMap[formatted] ?? [];
      final primary = dayEvents.isNotEmpty ? dayEvents.first : null;
      final bool isSelected = selectedDateStr == formatted;

      Color cellBg = subtleBg;
      Color cellText = isSunday ? const Color(0xFFF43F5E) : textPrimary;

      if (primary != null) {
        final th = themeMap[primary['eventType']] ?? themeMap['Event']!;
        cellBg = isPast ? th['bg']!.withOpacity(0.55) : th['bg']!;
        cellText = th['dot']!;
      } else if (isPast && !isSunday) {
        cellText = textSecondary.withOpacity(0.45);
      }

      cells.add(
        GestureDetector(
          onTap: () => setState(() => selectedDateStr = formatted),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            decoration: BoxDecoration(
              color: isSelected ? cardColor : cellBg,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: isSelected
                    ? const Color(0xFF42A5F5)
                    : isToday
                        ? const Color(0xFF42A5F5).withOpacity(0.6)
                        : borderColor.withOpacity(0.6),
                width: isSelected ? 2 : 1,
              ),
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  d.toString(),
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w900,
                    color: cellText,
                  ),
                ),
                if (dayEvents.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: dayEvents.take(3).map((ev) {
                      final dotCol = themeMap[ev['eventType']]?['dot'] ??
                          const Color(0xFF42A5F5);
                      return Container(
                        width: 4,
                        height: 4,
                        margin: const EdgeInsets.symmetric(horizontal: 1),
                        decoration: BoxDecoration(
                          color: dotCol,
                          shape: BoxShape.circle,
                        ),
                      );
                    }).toList(),
                  ),
                ],
              ],
            ),
          ),
        ),
      );
    }

    return GridView.count(
      shrinkWrap: true,
      crossAxisCount: 7,
      mainAxisSpacing: 8,
      crossAxisSpacing: 8,
      physics: const NeverScrollableScrollPhysics(),
      children: cells,
    );
  }

  Widget _buildEventCardItem(
    Map<String, dynamic> ev,
    Map<String, Map<String, Color>> themeMap,
    Color bg,
    Color textPrimary,
    Color textSecondary,
  ) {
    final th = themeMap[ev['eventType']] ?? themeMap['Event']!;
    final dot = th['dot']!;
    final meta = _parseMeta(ev);
    final String toDateStr = meta['toDateStr'];
    final String cleanDesc = meta['cleanDesc'];

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: dot.withOpacity(0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: dot.withOpacity(0.14),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  (ev['eventType'] ?? 'Event').toString().toUpperCase(),
                  style: TextStyle(
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                    color: dot,
                    letterSpacing: 1,
                  ),
                ),
              ),
              Text(
                toDateStr.isNotEmpty
                    ? "${ev['date']} → $toDateStr"
                    : (ev['date'] ?? '').toString(),
                style: const TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF42A5F5),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            (ev['title'] ?? '').toString(),
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w900,
              color: textPrimary,
            ),
          ),
          if (cleanDesc.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              cleanDesc,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: textSecondary,
                height: 1.4,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildAgendaList(
    List<dynamic> list,
    Map<String, Map<String, Color>> themeMap,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSecondary,
  ) {
    if (list.isEmpty) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(36),
        decoration: BoxDecoration(
          color: cardColor,
          borderRadius: BorderRadius.circular(30),
          border: Border.all(color: cardBorder),
        ),
        child: Column(
          children: [
            Icon(Icons.event_note_rounded,
                size: 46, color: textSecondary.withOpacity(0.4)),
            const SizedBox(height: 10),
            Text(
              "No events scheduled",
              style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w800,
                  color: textSecondary),
            ),
          ],
        ),
      );
    }

    return Column(
      children: list
          .map((raw) => _buildEventCardItem(
                Map<String, dynamic>.from(raw),
                themeMap,
                cardColor,
                textPrimary,
                textSecondary,
              ))
          .toList(),
    );
  }
}