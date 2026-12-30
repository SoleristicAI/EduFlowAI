import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class RouteAttendanceViewerScreen extends ConsumerStatefulWidget {
  const RouteAttendanceViewerScreen({super.key});

  @override
  ConsumerState<RouteAttendanceViewerScreen> createState() =>
      _RouteAttendanceViewerScreenState();
}

class _RouteAttendanceViewerScreenState
    extends ConsumerState<RouteAttendanceViewerScreen> {
  List<Map<String, dynamic>> routes = [];
  List<Map<String, dynamic>> riders = [];
  Map<String, dynamic>? selectedRoute;
  Map<String, dynamic>? selectedRider;

  String searchQuery = '';
  String roleFilter = 'ALL'; // ALL | student | staff
  bool isLoading = false;

  Map<String, dynamic>? attendanceData;
  DateTime currentMonth = DateTime.now();

  @override
  void initState() {
    super.initState();
    _fetchRoutes();
  }

  Future<void> _fetchRoutes() async {
    setState(() => isLoading = true);
    try {
      final res = await ApiClient.dio.get('/transport/routes');
      if (mounted && res.data is List) {
        setState(() {
          routes = (res.data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
        });
      }
    } catch (e) {
      debugPrint("Error fetching routes: $e");
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  Future<void> _fetchRidersForRoute(Map<String, dynamic> route) async {
    setState(() {
      selectedRoute = route;
      searchQuery = '';
      roleFilter = 'ALL';
      isLoading = true;
    });
    try {
      final res = await ApiClient.dio
          .get('/transport/routes/${route['_id']}/students?includeStaff=true');
      if (mounted && res.data is List) {
        setState(() {
          riders = (res.data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
        });
      }
    } catch (e) {
      debugPrint("Error fetching riders: $e");
      if (mounted) setState(() => riders = []);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  Future<void> _fetchAttendance() async {
    if (selectedRider == null) return;
    setState(() => isLoading = true);
    try {
      final monthStr = DateFormat('yyyy-MM').format(currentMonth);
      final res = await ApiClient.dio.get(
          '/transport/student-attendance/${selectedRider!['_id']}?month=$monthStr');
      if (mounted) {
        setState(() {
          attendanceData = res.data is Map
              ? Map<String, dynamic>.from(res.data as Map)
              : {'presentDays': 0, 'absentDays': 0, 'history': []};
        });
      }
    } catch (e) {
      debugPrint("Error fetching attendance: $e");
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  void _changeMonth(int offset) {
    setState(() {
      currentMonth = DateTime(currentMonth.year, currentMonth.month + offset, 1);
      attendanceData = null;
    });
    _fetchAttendance();
  }

  Map<String, String?> _getDayLogs(int day) {
    final hist = attendanceData?['history'];
    if (hist is! List) return {'morning': null, 'evening': null};
    final dateStr = DateFormat('yyyy-MM-dd')
        .format(DateTime(currentMonth.year, currentMonth.month, day));

    String? morning;
    String? evening;
    for (final raw in hist.whereType()) {
      if (raw['date']?.toString() != dateStr) continue;
      if (raw['tripType'] == 'MORNING') morning = raw['status']?.toString();
      if (raw['tripType'] == 'EVENING') evening = raw['status']?.toString();
    }
    return {'morning': morning, 'evening': evening};
  }

  void _handleBack() {
    if (selectedRider != null) {
      setState(() {
        selectedRider = null;
        attendanceData = null;
      });
    } else if (selectedRoute != null) {
      setState(() {
        selectedRoute = null;
        searchQuery = '';
      });
    } else {
      context.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final Color textSec =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final q = searchQuery.toLowerCase().trim();
    final filteredRoutes = routes
        .where(
            (r) => (r['routeName'] ?? '').toString().toLowerCase().contains(q))
        .toList();

    final filteredRiders = riders.where((r) {
      if (roleFilter == 'student' && r['role'] != 'student') return false;
      if (roleFilter == 'staff' && r['role'] == 'student') return false;
      if (q.isEmpty) return true;
      return (r['name'] ?? '').toString().toLowerCase().contains(q) ||
          (r['enrollmentNo'] ?? '').toString().toLowerCase().contains(q) ||
          (r['employeeId'] ?? '').toString().toLowerCase().contains(q) ||
          (r['transportStop']?['stopName'] ?? '')
              .toString()
              .toLowerCase()
              .contains(q);
    }).toList();

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: CustomScrollView(
          slivers: [
            // MATCHING CURVED BLUE GRADIENT HEADER
            SliverToBoxAdapter(
              child: Container(
                padding: EdgeInsets.fromLTRB(
                  18,
                  MediaQuery.of(context).padding.top + 16,
                  18,
                  28,
                ),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: isDark
                        ? const [Color(0xFF1E3A8A), Color(0xFF3B82F6)]
                        : const [Color(0xFF64B5F6), Color(0xFF42A5F5)],
                  ),
                  borderRadius: const BorderRadius.vertical(
                    bottom: Radius.circular(36),
                  ),
                ),
                child: Row(
                  children: [
                    GestureDetector(
                      onTap: _handleBack,
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: const Icon(Icons.arrow_back_rounded,
                            color: Colors.white),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            selectedRider != null
                                ? "Boarding Calendar"
                                : "Bus Attendance",
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 21,
                              fontWeight: FontWeight.w900,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                          Text(
                            selectedRider != null
                                ? (selectedRider!['name'] ?? '')
                                    .toString()
                                    .toUpperCase()
                                : selectedRoute != null
                                    ? (selectedRoute!['routeName'] ?? '')
                                        .toString()
                                        .toUpperCase()
                                    : "VERIFY STUDENT & STAFF BOARDING",
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white70,
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.2,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),

            SliverPadding(
              padding: const EdgeInsets.all(16),
              sliver: SliverList(
                delegate: SliverChildListDelegate([
                  if (selectedRider == null) ...[
                    TextField(
                      onChanged: (val) => setState(() => searchQuery = val),
                      style: TextStyle(
                        color: textPrimary,
                        fontWeight: FontWeight.w700,
                      ),
                      decoration: InputDecoration(
                        hintText: selectedRoute == null
                            ? 'Search routes...'
                            : 'Search student, staff or stop...',
                        hintStyle: TextStyle(color: textSec),
                        prefixIcon: Icon(Icons.search_rounded, color: textSec),
                        filled: true,
                        fillColor: cardColor,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(18),
                          borderSide: BorderSide(color: cardBorder),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(18),
                          borderSide: BorderSide(color: cardBorder),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],

                  if (isLoading && selectedRider == null)
                    const Padding(
                      padding: EdgeInsets.all(40),
                      child: CustomLoader(),
                    ),

                  // VIEW 1: ROUTES
                  if (selectedRoute == null && !isLoading) ...[
                    if (filteredRoutes.isEmpty)
                      Center(
                        child: Padding(
                          padding: const EdgeInsets.all(40),
                          child: Text(
                            "No routes found",
                            style: TextStyle(
                              color: textSec,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      )
                    else
                      ...filteredRoutes.map((route) {
                        final occ =
                            (route['occupiedSeats'] as num?)?.toInt() ?? 0;
                        return GestureDetector(
                          onTap: () => _fetchRidersForRoute(route),
                          child: Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.all(15),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(color: cardBorder),
                            ),
                            child: Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(11),
                                  decoration: BoxDecoration(
                                    color: Colors.teal.withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: const Icon(Icons.map_rounded,
                                      color: Colors.teal),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (route['routeName'] ?? '').toString(),
                                        style: TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                      Text(
                                        "$occ Riders • Tap to check boarding logs",
                                        style: TextStyle(
                                          fontSize: 11,
                                          color: textSec,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Icon(Icons.chevron_right_rounded,
                                    color: textSec),
                              ],
                            ),
                          ),
                        );
                      }),
                  ],

                  // VIEW 2: ROUTE RIDERS (STUDENTS + STAFF)
                  if (selectedRoute != null &&
                      selectedRider == null &&
                      !isLoading) ...[
                    Row(
                      children: ['ALL', 'student', 'staff'].map((rf) {
                        return Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(
                            label: Text(rf == 'ALL'
                                ? 'All (${riders.length})'
                                : rf == 'student'
                                    ? 'Students'
                                    : 'Staff'),
                            selected: roleFilter == rf,
                            onSelected: (_) => setState(() => roleFilter = rf),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 10),
                    if (filteredRiders.isEmpty)
                      Center(
                        child: Padding(
                          padding: const EdgeInsets.all(40),
                          child: Text(
                            "No riders found on this route",
                            style: TextStyle(
                              color: textSec,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      )
                    else
                      ...filteredRiders.map((r) {
                        final isStu = r['role'] == 'student';
                        return GestureDetector(
                          onTap: () {
                            setState(() => selectedRider = r);
                            _fetchAttendance();
                          },
                          child: Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(color: cardBorder),
                            ),
                            child: Row(
                              children: [
                                CircleAvatar(
                                  radius: 22,
                                  backgroundImage: NetworkImage(
                                    (r['avatar'] ??
                                            'https://cdn-icons-png.flaticon.com/512/149/149071.png')
                                        .toString(),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (r['name'] ?? '').toString(),
                                        style: TextStyle(
                                          fontSize: 14.5,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                      Text(
                                        isStu
                                            ? "Class ${r['grade'] ?? ''} • ${r['transportStop']?['stopName'] ?? ''}"
                                            : "${(r['role'] ?? 'STAFF').toString().toUpperCase()} • ${r['transportStop']?['stopName'] ?? ''}",
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          color: isStu
                                              ? const Color(0xFF42A5F5)
                                              : const Color(0xFF6366F1),
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Icon(Icons.calendar_month_rounded,
                                    color: textSec, size: 20),
                              ],
                            ),
                          ),
                        );
                      }),
                  ],

                  // VIEW 3: RIDER BOARDING CALENDAR
                  if (selectedRider != null) ...[
                    if (isLoading)
                      const Padding(
                        padding: EdgeInsets.all(40),
                        child: CustomLoader(),
                      )
                    else ...[
                      Row(
                        children: [
                          Expanded(
                            child: Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: const Color(0xFF10B981)
                                    .withValues(alpha: isDark ? 0.2 : 0.12),
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(
                                  color: const Color(0xFF10B981)
                                      .withValues(alpha: 0.35),
                                ),
                              ),
                              child: Row(
                                children: [
                                  const CircleAvatar(
                                    radius: 16,
                                    backgroundColor: Color(0xFF10B981),
                                    child: Icon(Icons.check,
                                        color: Colors.white, size: 16),
                                  ),
                                  const SizedBox(width: 10),
                                  Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      const Text(
                                        "BOARDED",
                                        style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFF10B981),
                                        ),
                                      ),
                                      Text(
                                        "${attendanceData?['presentDays'] ?? 0}",
                                        style: const TextStyle(
                                          fontSize: 20,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFF10B981),
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF43F5E)
                                    .withValues(alpha: isDark ? 0.2 : 0.12),
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(
                                  color: const Color(0xFFF43F5E)
                                      .withValues(alpha: 0.35),
                                ),
                              ),
                              child: Row(
                                children: [
                                  const CircleAvatar(
                                    radius: 16,
                                    backgroundColor: Color(0xFFF43F5E),
                                    child: Icon(Icons.close,
                                        color: Colors.white, size: 16),
                                  ),
                                  const SizedBox(width: 10),
                                  Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      const Text(
                                        "MISSED",
                                        style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFFF43F5E),
                                        ),
                                      ),
                                      Text(
                                        "${attendanceData?['absentDays'] ?? 0}",
                                        style: const TextStyle(
                                          fontSize: 20,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFFF43F5E),
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: cardColor,
                          borderRadius: BorderRadius.circular(26),
                          border: Border.all(color: cardBorder),
                        ),
                        child: Column(
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                IconButton(
                                  onPressed: () => _changeMonth(-1),
                                  icon: Icon(Icons.chevron_left_rounded,
                                      color: textPrimary),
                                ),
                                Text(
                                  DateFormat('MMMM yyyy')
                                      .format(currentMonth)
                                      .toUpperCase(),
                                  style: TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                ),
                                IconButton(
                                  onPressed: () => _changeMonth(1),
                                  icon: Icon(Icons.chevron_right_rounded,
                                      color: textPrimary),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceAround,
                              children: ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]
                                  .map((d) => Text(
                                        d,
                                        style: TextStyle(
                                          fontSize: 9.5,
                                          fontWeight: FontWeight.w900,
                                          color: textSec,
                                        ),
                                      ))
                                  .toList(),
                            ),
                            const SizedBox(height: 10),
                            GridView.builder(
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              gridDelegate:
                                  const SliverGridDelegateWithFixedCrossAxisCount(
                                crossAxisCount: 7,
                                childAspectRatio: 1,
                                mainAxisSpacing: 7,
                                crossAxisSpacing: 7,
                              ),
                              itemCount:
                                  DateTime(currentMonth.year, currentMonth.month + 1, 0)
                                          .day +
                                      DateTime(currentMonth.year,
                                              currentMonth.month, 1)
                                          .weekday -
                                      1,
                              itemBuilder: (_, idx) {
                                final offset = DateTime(currentMonth.year,
                                            currentMonth.month, 1)
                                        .weekday -
                                    1;
                                if (idx < offset) return const SizedBox();
                                final day = idx - offset + 1;
                                final logs = _getDayLogs(day);
                                final morning = logs['morning'];
                                final evening = logs['evening'];
                                final primaryStatus = morning ?? evening;

                                Color cellBg = isDark
                                    ? const Color(0xFF0F172A)
                                    : const Color(0xFFF1F5F9);
                                Color cellTxt = textSec;
                                if (primaryStatus == 'Present') {
                                  cellBg = const Color(0xFF10B981)
                                      .withValues(alpha: 0.16);
                                  cellTxt = const Color(0xFF10B981);
                                } else if (primaryStatus == 'Absent') {
                                  cellBg = const Color(0xFFF43F5E)
                                      .withValues(alpha: 0.16);
                                  cellTxt = const Color(0xFFF43F5E);
                                }

                                return Container(
                                  decoration: BoxDecoration(
                                    color: cellBg,
                                    borderRadius: BorderRadius.circular(11),
                                  ),
                                  child: Column(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      Text(
                                        "$day",
                                        style: TextStyle(
                                          fontWeight: FontWeight.w900,
                                          fontSize: 12,
                                          color: cellTxt,
                                        ),
                                      ),
                                      if (morning != null || evening != null)
                                        Padding(
                                          padding:
                                              const EdgeInsets.only(top: 2),
                                          child: Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.center,
                                            children: [
                                              if (morning != null)
                                                Container(
                                                  width: 4.5,
                                                  height: 4.5,
                                                  margin: const EdgeInsets.only(
                                                      right: 2),
                                                  decoration: BoxDecoration(
                                                    shape: BoxShape.circle,
                                                    color: morning == 'Present'
                                                        ? const Color(
                                                            0xFF10B981)
                                                        : const Color(
                                                            0xFFF43F5E),
                                                  ),
                                                ),
                                              if (evening != null)
                                                Container(
                                                  width: 4.5,
                                                  height: 4.5,
                                                  decoration: BoxDecoration(
                                                    shape: BoxShape.circle,
                                                    color: evening == 'Present'
                                                        ? const Color(
                                                            0xFF42A5F5)
                                                        : const Color(
                                                            0xFFF59E0B),
                                                  ),
                                                ),
                                            ],
                                          ),
                                        ),
                                    ],
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 12),
                            Text(
                              "Green Dot = Morning Picked • Blue Dot = Evening Dropped • Red = Absent",
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: textSec,
                              ),
                            ),
                          ],
                        ),
                      ).animate().fadeIn(duration: 300.ms),
                    ],
                  ],
                  const SizedBox(height: 60),
                ]),
              ),
            ),
          ],
        ),
      ),
    );
  }
}