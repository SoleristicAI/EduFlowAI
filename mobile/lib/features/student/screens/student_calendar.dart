import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:intl/intl.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';

class StudentAcademicCalendar extends ConsumerStatefulWidget {
  const StudentAcademicCalendar({super.key});

  @override
  ConsumerState<StudentAcademicCalendar> createState() =>
      _StudentAcademicCalendarState();
}

class _StudentAcademicCalendarState
    extends ConsumerState<StudentAcademicCalendar> {
  bool loading = true;
  List<dynamic> events = [];

  late DateTime today;
  late DateTime viewDate;
  late String selectedDateStr;
  String categoryFilter = 'ALL'; // ALL | Holiday | Exam | PTM | Event
  String displayMode = 'grid'; // grid | agenda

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
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _fetchCalendarEvents(String? sessionParam) async {
    if (sessionParam == null) return;
    try {
      final response = await ApiClient.dio.get(
        '/academic-calendar/all-events?session=${Uri.encodeComponent(sessionParam)}',
      );
      if (mounted) {
        setState(() {
          events = (response.data as List<dynamic>?) ?? [];
          loading = false;
        });
      }
    } catch (e) {
      _showToast("Failed to load calendar updates.", isError: true);
      if (mounted) setState(() => loading = false);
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
      'isMultiDay': match != null,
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

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          message,
          style: const TextStyle(
              fontWeight: FontWeight.w900,
              fontStyle: FontStyle.italic,
              fontSize: 13),
        ),
        backgroundColor: isError ? Colors.redAccent : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        margin: const EdgeInsets.all(16),
      ),
    );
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
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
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

    final filteredEvents = categoryFilter == 'ALL'
        ? events
        : events.where((e) => e['eventType'] == categoryFilter).toList();
    final eventMap = _buildMultiEventMap(filteredEvents);
    final selectedDayEvents = eventMap[selectedDateStr] ?? [];
    final DateTime? selectedDt = _parseDMY(selectedDateStr);

    // Next Upcoming Event
    Map<String, dynamic>? nextUpcoming;
    int nextDiffDays = 0;
    for (final raw in events) {
      final ev = Map<String, dynamic>.from(raw);
      final meta = _parseMeta(ev);
      final DateTime? s = meta['startDt'];
      final DateTime? e = meta['endDt'];
      if (s != null && e != null && !e.isBefore(today)) {
        nextUpcoming = ev;
        nextDiffDays = s.difference(today).inDays;
        break;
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
            onRefresh: () => _fetchCalendarEvents(activeSession),
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(bottom: 50),
              child: Column(
                children: [
                  // ==================== HEADER (EXACT BLUE GRADIENT & SESSION PILL) ====================
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.only(
                        top: 60, bottom: 80, left: 24, right: 24),
                    decoration: BoxDecoration(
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
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      crossAxisAlignment: CrossAxisAlignment.start,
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
                                  loading = true;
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
                            padding: const EdgeInsets.all(10),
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
                  ),

                  // ==================== BODY ====================
                  Transform.translate(
                    offset: const Offset(0, -40),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                      child: Column(
                        children: [
                          // 1. Next Upcoming Event Banner
                          if (nextUpcoming != null) ...[
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(24),
                                border: Border.all(color: borderColor),
                                boxShadow: const [
                                  BoxShadow(
                                      color: Colors.black12,
                                      blurRadius: 12,
                                      offset: Offset(0, 5))
                                ],
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: (themeMap[nextUpcoming['eventType']]
                                                  ?['dot'] ??
                                              const Color(0xFF42A5F5))
                                          .withOpacity(0.14),
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    child: Icon(
                                      Icons.auto_awesome_rounded,
                                      size: 20,
                                      color: themeMap[nextUpcoming['eventType']]
                                              ?['dot'] ??
                                          const Color(0xFF42A5F5),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          nextDiffDays <= 0
                                              ? "HAPPENING TODAY"
                                              : "NEXT ${nextUpcoming['eventType'].toString().toUpperCase()} • IN $nextDiffDays DAY${nextDiffDays == 1 ? '' : 'S'}",
                                          style: TextStyle(
                                            fontSize: 9,
                                            fontWeight: FontWeight.w900,
                                            color: textColorSecondary,
                                            letterSpacing: 1.2,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          (nextUpcoming['title'] ?? '')
                                              .toString(),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 14,
                                            fontWeight: FontWeight.w900,
                                            color: textColorPrimary,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 10, vertical: 6),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF42A5F5)
                                          .withOpacity(0.12),
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Text(
                                      (nextUpcoming['date'] ?? '').toString(),
                                      style: const TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w900,
                                        color: Color(0xFF42A5F5),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 14),
                          ],

                          // 2. Interactive Category Filter Bar
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                _buildFilterChip(
                                  label: "ALL (${events.length})",
                                  dotColor: const Color(0xFF42A5F5),
                                  active: categoryFilter == 'ALL',
                                  cardColor: cardColor,
                                  borderColor: borderColor,
                                  textSecondary: textColorSecondary,
                                  onTap: () =>
                                      setState(() => categoryFilter = 'ALL'),
                                ),
                                ...eventTypes.map((type) {
                                  final cnt = events
                                      .where((e) => e['eventType'] == type)
                                      .length;
                                  return _buildFilterChip(
                                    label: "${type.toUpperCase()} ($cnt)",
                                    dotColor: themeMap[type]!['dot']!,
                                    active: categoryFilter == type,
                                    cardColor: cardColor,
                                    borderColor: borderColor,
                                    textSecondary: textColorSecondary,
                                    onTap: () => setState(() => categoryFilter =
                                        categoryFilter == type ? 'ALL' : type),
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
                              borderColor,
                              textColorPrimary,
                              textColorSecondary,
                            )
                          else ...[
                            // 3. Calendar Board
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(20),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(36),
                                border: Border.all(color: borderColor),
                                boxShadow: const [
                                  BoxShadow(
                                      color: Colors.black12,
                                      blurRadius: 18,
                                      offset: Offset(0, 6))
                                ],
                              ),
                              child: Column(
                                children: [
                                  // Month Header + Today Jump
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 10, vertical: 8),
                                    decoration: BoxDecoration(
                                      color: subtleBg,
                                      borderRadius: BorderRadius.circular(24),
                                      border: Border.all(color: borderColor),
                                    ),
                                    child: Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        GestureDetector(
                                          onTap: () => setState(() => viewDate =
                                              DateTime(viewDate.year,
                                                  viewDate.month - 1, 1)),
                                          child: Container(
                                            padding: const EdgeInsets.all(9),
                                            decoration: BoxDecoration(
                                              color: cardColor,
                                              shape: BoxShape.circle,
                                            ),
                                            child: Icon(
                                                Icons.arrow_back_ios_new,
                                                size: 14,
                                                color: textColorPrimary),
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
                                                viewDate = DateTime(today.year,
                                                    today.month, 1);
                                                selectedDateStr =
                                                    DateFormat('dd-MM-yyyy')
                                                        .format(today);
                                              }),
                                              child: Container(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        horizontal: 8,
                                                        vertical: 4),
                                                decoration: BoxDecoration(
                                                  color: const Color(0xFF42A5F5)
                                                      .withOpacity(0.14),
                                                  borderRadius:
                                                      BorderRadius.circular(10),
                                                ),
                                                child: const Text(
                                                  "TODAY",
                                                  style: TextStyle(
                                                    fontSize: 9,
                                                    fontWeight: FontWeight.w900,
                                                    color: Color(0xFF42A5F5),
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        GestureDetector(
                                          onTap: () => setState(() => viewDate =
                                              DateTime(viewDate.year,
                                                  viewDate.month + 1, 1)),
                                          child: Container(
                                            padding: const EdgeInsets.all(9),
                                            decoration: BoxDecoration(
                                              color: cardColor,
                                              shape: BoxShape.circle,
                                            ),
                                            child: Icon(Icons.arrow_forward_ios,
                                                size: 14,
                                                color: textColorPrimary),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 18),

                                  // Days Header
                                  Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceAround,
                                    children: [
                                      "MO",
                                      "TU",
                                      "WE",
                                      "TH",
                                      "FR",
                                      "SA",
                                      "SU"
                                    ].map((d) {
                                      return SizedBox(
                                        width: 34,
                                        child: Text(
                                          d,
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: d == "SU"
                                                ? const Color(0xFFF43F5E)
                                                : textColorSecondary,
                                          ),
                                        ),
                                      );
                                    }).toList(),
                                  ),
                                  const SizedBox(height: 12),

                                  // Dates Grid
                                  GridView.builder(
                                    physics:
                                        const NeverScrollableScrollPhysics(),
                                    shrinkWrap: true,
                                    padding: EdgeInsets.zero,
                                    gridDelegate:
                                        const SliverGridDelegateWithFixedCrossAxisCount(
                                      crossAxisCount: 7,
                                      mainAxisSpacing: 8,
                                      crossAxisSpacing: 8,
                                    ),
                                    itemCount: _calculateGridItemsCount(),
                                    itemBuilder: (context, index) {
                                      final int year = viewDate.year;
                                      final int month = viewDate.month;
                                      final int startDay =
                                          DateTime(year, month, 1).weekday - 1;
                                      final int lastDate =
                                          DateTime(year, month + 1, 0).day;

                                      if (index < startDay) {
                                        return const SizedBox.shrink();
                                      }
                                      final int dayNum = index - startDay + 1;
                                      if (dayNum > lastDate) {
                                        return const SizedBox.shrink();
                                      }

                                      final DateTime tempDate =
                                          DateTime(year, month, dayNum);
                                      final bool isPast =
                                          tempDate.isBefore(today);
                                      final bool isToday =
                                          tempDate.isAtSameMomentAs(today);
                                      final bool isSunday =
                                          tempDate.weekday == DateTime.sunday;
                                      final String formatted =
                                          DateFormat('dd-MM-yyyy')
                                              .format(tempDate);

                                      final dayEvents =
                                          eventMap[formatted] ?? [];
                                      final primaryEvt = dayEvents.isNotEmpty
                                          ? dayEvents.first
                                          : null;
                                      final bool isSelected =
                                          selectedDateStr == formatted;

                                      Color boxBg = subtleBg;
                                      Color textColor = isSunday
                                          ? const Color(0xFFF43F5E)
                                          : textColorPrimary;

                                      if (primaryEvt != null) {
                                        final th = themeMap[
                                                primaryEvt['eventType']] ??
                                            themeMap['Event']!;
                                        boxBg = isPast
                                            ? th['bg']!.withOpacity(0.55)
                                            : th['bg']!;
                                        textColor = th['dot']!;
                                      } else if (isPast && !isSunday) {
                                        textColor =
                                            textColorSecondary.withOpacity(0.45);
                                      }

                                      return GestureDetector(
                                        onTap: () => setState(
                                            () => selectedDateStr = formatted),
                                        child: AnimatedContainer(
                                          duration:
                                              const Duration(milliseconds: 180),
                                          decoration: BoxDecoration(
                                            color: isSelected
                                                ? cardColor
                                                : boxBg,
                                            borderRadius:
                                                BorderRadius.circular(14),
                                            border: Border.all(
                                              color: isSelected
                                                  ? const Color(0xFF42A5F5)
                                                  : isToday
                                                      ? const Color(0xFF42A5F5)
                                                          .withOpacity(0.6)
                                                      : borderColor
                                                          .withOpacity(0.6),
                                              width: isSelected ? 2 : 1,
                                            ),
                                          ),
                                          child: Column(
                                            mainAxisAlignment:
                                                MainAxisAlignment.center,
                                            children: [
                                              Text(
                                                dayNum.toString(),
                                                style: TextStyle(
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w900,
                                                  color: textColor,
                                                ),
                                              ),
                                              if (dayEvents.isNotEmpty) ...[
                                                const SizedBox(height: 2),
                                                Row(
                                                  mainAxisAlignment:
                                                      MainAxisAlignment.center,
                                                  children: dayEvents
                                                      .take(3)
                                                      .map((ev) {
                                                    final dotCol = themeMap[
                                                                ev['eventType']]
                                                            ?['dot'] ??
                                                        const Color(0xFF42A5F5);
                                                    return Container(
                                                      width: 4,
                                                      height: 4,
                                                      margin: const EdgeInsets
                                                          .symmetric(
                                                          horizontal: 1),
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
                                      );
                                    },
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 18),

                            // 4. Selected Day Inspector Card (Shows ALL events on that day)
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(20),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(30),
                                border: Border.all(color: borderColor),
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
                                          letterSpacing: 1.2,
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
                                                  : Icons.check_circle_outline,
                                              size: 32,
                                              color: textColorSecondary,
                                            ),
                                            const SizedBox(height: 8),
                                            Text(
                                              selectedDt?.weekday ==
                                                      DateTime.sunday
                                                  ? "SUNDAY HOLIDAY"
                                                  : "REGULAR SCHOOL DAY",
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
                                                  ? "Weekly off — relax & recharge!"
                                                  : "Regular classes apply on this date.",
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
                                        _buildSingleEventCard(
                                          ev,
                                          themeMap,
                                          subtleBg,
                                          borderColor,
                                          textColorPrimary,
                                          textColorSecondary,
                                        )),
                                ],
                              ),
                            ).animate().fadeIn(duration: 220.ms),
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

  Widget _buildSingleEventCard(
    Map<String, dynamic> ev,
    Map<String, Map<String, Color>> themeMap,
    Color bg,
    Color border,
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
    Color borderColor,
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
          border: Border.all(color: borderColor),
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
      children: list.map((raw) {
        final ev = Map<String, dynamic>.from(raw);
        return _buildSingleEventCard(
          ev,
          themeMap,
          cardColor,
          borderColor,
          textPrimary,
          textSecondary,
        );
      }).toList(),
    );
  }

  int _calculateGridItemsCount() {
    final int firstWeekday = DateTime(viewDate.year, viewDate.month, 1).weekday;
    final int lastDate = DateTime(viewDate.year, viewDate.month + 1, 0).day;
    final int totalBoxes = (firstWeekday - 1) + lastDate;
    return (totalBoxes / 7).ceil() * 7;
  }
}