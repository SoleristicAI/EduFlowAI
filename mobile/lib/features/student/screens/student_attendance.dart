import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:intl/intl.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';

class StudentAttendance extends ConsumerStatefulWidget {
  const StudentAttendance({super.key});

  @override
  ConsumerState<StudentAttendance> createState() => _StudentAttendanceState();
}

class _StudentAttendanceState extends ConsumerState<StudentAttendance> {
  Map<String, dynamic>? stats;
  bool loading = true;
  DateTime currentMonth = DateTime(DateTime.now().year, DateTime.now().month);
  Map<String, dynamic>? selectedDateLog;
  final Map<String, dynamic> _monthlyCache = {};

  String? activeSession;
  List<String> availableSessions = [];
  bool _isDropdownOpen = false;

  @override
  void initState() {
    super.initState();
    _fetchStats();
  }

  Future<void> _fetchStats({bool forceRefresh = false}) async {
    try {
      if (activeSession == null) {
        final sessionRes =
            await ApiClient.dio.get('/users/general/session-info');
        activeSession = sessionRes.data['activeSession']?.toString();
        availableSessions = List<String>.from(
          sessionRes.data['allAvailableSessions'] ?? [],
        );
      }

      final String monthStr = DateFormat('yyyy-MM').format(currentMonth);
      final String cacheKey = "$monthStr-$activeSession";

      if (!forceRefresh && _monthlyCache.containsKey(cacheKey)) {
        if (mounted) {
          setState(() {
            stats = _monthlyCache[cacheKey];
            loading = false;
          });
        }
        return;
      }

      final response = await ApiClient.dio.get(
        '/attendance/student-stats?month=$monthStr&session=${Uri.encodeComponent(activeSession ?? '')}',
      );

      _monthlyCache[cacheKey] = response.data;

      if (mounted) {
        setState(() {
          stats = Map<String, dynamic>.from(response.data ?? {});
          loading = false;
        });
      }
    } catch (e) {
      debugPrint("Attendance Sync Failed: $e");
      if (mounted) setState(() => loading = false);
    }
  }

  void _changeMonth(int offset) {
    setState(() {
      currentMonth = DateTime(currentMonth.year, currentMonth.month + offset);
      selectedDateLog = null;
    });
    _fetchStats();
  }

  Map<String, dynamic>? _getLogForDate(int day) {
    if (stats == null || stats!['history'] == null) return null;

    final String dateStr = DateFormat('yyyy-MM-dd')
        .format(DateTime(currentMonth.year, currentMonth.month, day));

    for (final log in stats!['history']) {
      final String logDateStr = log['date'].toString().split('T')[0];
      if (logDateStr == dateStr) {
        return Map<String, dynamic>.from(log);
      }
    }
    return null;
  }

  void _handleDateClick(int day) {
    final log = _getLogForDate(day);
    final DateTime clickedDate =
        DateTime(currentMonth.year, currentMonth.month, day);
    final String formattedDate =
        DateFormat('d MMM yyyy, EEEE').format(clickedDate);

    setState(() {
      if (log != null) {
        selectedDateLog = {
          ...log,
          'formattedDate': formattedDate,
          'day': day,
        };
      } else {
        selectedDateLog = {
          'status': 'Not Taken',
          'formattedDate': formattedDate,
          'day': day,
        };
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const CustomLoader();
    }

    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor =
        isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF334155);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color subtleBgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final int leaveDays = ((stats?['leaveDays'] ?? 0) as num).toInt();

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
            onRefresh: () => _fetchStats(forceRefresh: true),
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(bottom: 50),
              child: Column(
                children: [
                  // ==========================================================
                  // 1. HEADER SECTION (Blue Curve)
                  // ==========================================================
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.only(top: 60, bottom: 42),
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
                        bottom: Radius.circular(55),
                      ),
                      boxShadow: const [
                        BoxShadow(
                          color: Colors.black12,
                          blurRadius: 15,
                          offset: Offset(0, 10),
                        )
                      ],
                    ),
                    child: Stack(
                      alignment: Alignment.center,
                      clipBehavior: Clip.none,
                      children: [
                        // Back Button
                        Positioned(
                          top: 0,
                          left: 24,
                          child: GestureDetector(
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
                                color: Colors.white.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.2),
                                ),
                              ),
                              child: const Icon(Icons.arrow_back,
                                  color: Colors.white, size: 24),
                            ),
                          ),
                        ),

                        // Right Icon
                        Positioned(
                          top: 0,
                          right: 24,
                          child: Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(
                                color: Colors.white.withValues(alpha: 0.2),
                              ),
                            ),
                            child: const Icon(Icons.memory,
                                color: Colors.white, size: 24),
                          ),
                        ),

                        // Attendance Circle
                        Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const SizedBox(height: 20),
                            Stack(
                              alignment: Alignment.center,
                              children: [
                                Container(
                                  width: 128,
                                  height: 128,
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.1),
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color:
                                          Colors.white.withValues(alpha: 0.2),
                                      width: 6,
                                    ),
                                  ),
                                  child: Center(
                                    child: Text(
                                      "${stats?['percentage'] ?? 0}%",
                                      style: const TextStyle(
                                        fontSize: 32,
                                        fontWeight: FontWeight.w900,
                                        color: Colors.white,
                                        letterSpacing: -1,
                                      ),
                                    ),
                                  ),
                                ),
                                Container(
                                  width: 128,
                                  height: 128,
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                        color: Colors.white, width: 6),
                                    boxShadow: [
                                      BoxShadow(
                                        color:
                                            Colors.white.withValues(alpha: 0.3),
                                        blurRadius: 20,
                                      )
                                    ],
                                  ),
                                ),
                              ],
                            ).animate().scale(
                                duration: 500.ms, curve: Curves.easeOutBack),
                            const SizedBox(height: 16),
                            const Text(
                              "Attendance Percentage %",
                              style: TextStyle(
                                fontSize: 20,
                                fontWeight: FontWeight.w900,
                                color: Colors.white,
                                fontStyle: FontStyle.italic,
                              ),
                            )
                                .animate()
                                .fadeIn(delay: 200.ms)
                                .slideY(begin: 0.5),
                            const SizedBox(height: 12),
                            _buildSessionDropdown(isDarkMode)
                                .animate()
                                .fadeIn(delay: 300.ms),
                          ],
                        ),
                      ],
                    ),
                  ),

                  // ==========================================================
                  // 2. STATS CARDS (TOTAL / PRESENT / LATE / ABSENT)
                  // ==========================================================
                  Transform.translate(
                    offset: const Offset(0, -25),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: Column(
                        children: [
                          Row(
                            children: [
                              _buildStatCard(
                                "Total",
                                stats?['totalDays']?.toString() ?? '0',
                                isDarkMode
                                    ? const Color(0xFF1E293B)
                                    : Colors.white,
                                isDarkMode
                                    ? const Color(0xFFF8FAFC)
                                    : const Color(0xFF475569),
                                Icons.calendar_month,
                                const Color(0xFF2196F3),
                                borderColor,
                              ),
                              const SizedBox(width: 8),
                              _buildStatCard(
                                "Present",
                                stats?['presentDays']?.toString() ?? '0',
                                isDarkMode
                                    ? const Color(0xFF064E3B)
                                        .withValues(alpha: 0.35)
                                    : const Color(0xFFE0F2F1),
                                isDarkMode
                                    ? const Color(0xFF34D399)
                                    : const Color(0xFF059669),
                                Icons.check_circle,
                                const Color(0xFF10B981),
                                isDarkMode
                                    ? const Color(0xFF064E3B)
                                    : const Color(0xFFA7F3D0),
                              ),
                              const SizedBox(width: 8),
                              _buildStatCard(
                                "Late",
                                stats?['lateDays']?.toString() ?? '0',
                                isDarkMode
                                    ? const Color(0xFF78350F)
                                        .withValues(alpha: 0.35)
                                    : const Color(0xFFFFFBEB),
                                isDarkMode
                                    ? const Color(0xFFFBBF24)
                                    : const Color(0xFFD97706),
                                Icons.access_time_filled_rounded,
                                const Color(0xFFF59E0B),
                                isDarkMode
                                    ? const Color(0xFF78350F)
                                    : const Color(0xFFFDE68A),
                              ),
                              const SizedBox(width: 8),
                              _buildStatCard(
                                "Absent",
                                stats?['absentDays']?.toString() ?? '0',
                                isDarkMode
                                    ? const Color(0xFF881337)
                                        .withValues(alpha: 0.35)
                                    : const Color(0xFFFFEBEE),
                                isDarkMode
                                    ? const Color(0xFFFB7185)
                                    : const Color(0xFFE11D48),
                                Icons.cancel,
                                const Color(0xFFF43F5E),
                                isDarkMode
                                    ? const Color(0xFF881337)
                                    : const Color(0xFFFECDD3),
                              ),
                            ],
                          )
                              .animate()
                              .fadeIn(delay: 250.ms)
                              .slideY(begin: 0.15),

                          // Approved Leave Pill (if any)
                          if (leaveDays > 0) ...[
                            const SizedBox(height: 10),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 8,
                              ),
                              decoration: BoxDecoration(
                                color: isDarkMode
                                    ? const Color(0xFF312E81)
                                        .withValues(alpha: 0.35)
                                    : const Color(0xFFEEF2FF),
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(
                                  color: isDarkMode
                                      ? const Color(0xFF4338CA)
                                      : const Color(0xFFC7D2FE),
                                ),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(Icons.lock_rounded,
                                      size: 14, color: Color(0xFF6366F1)),
                                  const SizedBox(width: 6),
                                  Text(
                                    "Approved Leaves: $leaveDays day${leaveDays > 1 ? 's' : ''}",
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                      color: isDarkMode
                                          ? const Color(0xFFA5B4FC)
                                          : const Color(0xFF4338CA),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],

                          const SizedBox(height: 20),

                          // ==========================================================
                          // 3. MONTH NAVIGATOR
                          // ==========================================================
                          AnimatedContainer(
                            duration: const Duration(milliseconds: 400),
                            padding: const EdgeInsets.symmetric(
                                horizontal: 20, vertical: 15),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(28),
                              border: Border.all(color: borderColor),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.02),
                                  blurRadius: 5,
                                  offset: const Offset(0, 2),
                                )
                              ],
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                GestureDetector(
                                  onTap: () => _changeMonth(-1),
                                  child: const Icon(Icons.chevron_left,
                                      size: 30, color: Color(0xFF94A3B8)),
                                ),
                                Row(
                                  children: [
                                    const Icon(Icons.calendar_month,
                                        size: 20, color: Color(0xFF42A5F5)),
                                    const SizedBox(width: 8),
                                    Text(
                                      DateFormat('MMMM yyyy')
                                          .format(currentMonth),
                                      style: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.bold,
                                        color: textColorPrimary,
                                        fontStyle: FontStyle.italic,
                                      ),
                                    ),
                                  ],
                                ),
                                GestureDetector(
                                  onTap: () => _changeMonth(1),
                                  child: const Icon(Icons.chevron_right,
                                      size: 30, color: Color(0xFF94A3B8)),
                                ),
                              ],
                            ),
                          )
                              .animate()
                              .fadeIn(delay: 350.ms)
                              .slideY(begin: 0.15),

                          const SizedBox(height: 20),

                          // ==========================================================
                          // 4. CALENDAR BOARD + COLOR LEGEND
                          // ==========================================================
                          AnimatedContainer(
                            duration: const Duration(milliseconds: 400),
                            padding: const EdgeInsets.all(20),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(42),
                              border: Border.all(color: borderColor),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.05),
                                  blurRadius: 20,
                                  offset: const Offset(0, 10),
                                )
                              ],
                            ),
                            child: Column(
                              children: [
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
                                  ]
                                      .map((d) => SizedBox(
                                            width: 35,
                                            child: Text(
                                              d,
                                              textAlign: TextAlign.center,
                                              style: const TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w900,
                                                color: Color(0xFF94A3B8),
                                                letterSpacing: 1,
                                              ),
                                            ),
                                          ))
                                      .toList(),
                                ),
                                const SizedBox(height: 14),
                                _buildCalendarGrid(isDarkMode, subtleBgColor),
                                const SizedBox(height: 16),
                                // Legend Strip
                                Wrap(
                                  spacing: 14,
                                  runSpacing: 6,
                                  alignment: WrapAlignment.center,
                                  children: [
                                    _buildLegendItem("Present",
                                        const Color(0xFF10B981), textColorSecondary),
                                    _buildLegendItem("Late",
                                        const Color(0xFFF59E0B), textColorSecondary),
                                    _buildLegendItem("Absent",
                                        const Color(0xFFF43F5E), textColorSecondary),
                                    _buildLegendItem("Leave",
                                        const Color(0xFF6366F1), textColorSecondary),
                                  ],
                                ),
                              ],
                            ),
                          )
                              .animate()
                              .fadeIn(delay: 450.ms)
                              .slideY(begin: 0.15),

                          const SizedBox(height: 22),

                          // ==========================================================
                          // 5. SELECTED DATE DETAILS CARD
                          // ==========================================================
                          AnimatedSize(
                            duration: const Duration(milliseconds: 300),
                            curve: Curves.easeOutBack,
                            child: selectedDateLog != null
                                ? AnimatedContainer(
                                    duration:
                                        const Duration(milliseconds: 400),
                                    width: double.infinity,
                                    padding: const EdgeInsets.all(28),
                                    decoration: BoxDecoration(
                                      color: cardColor,
                                      borderRadius: BorderRadius.circular(40),
                                      border: Border.all(
                                        color: isDarkMode
                                            ? const Color(0xFF1E3A8A)
                                            : Colors.blue.shade50,
                                        width: 4,
                                      ),
                                      boxShadow: [
                                        BoxShadow(
                                          color: Colors.black
                                              .withValues(alpha: 0.08),
                                          blurRadius: 25,
                                          offset: const Offset(0, 10),
                                        )
                                      ],
                                    ),
                                    child: Column(
                                      children: [
                                        Text(
                                          selectedDateLog!['formattedDate']
                                              .toString()
                                              .toUpperCase(),
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w900,
                                            color: textColorPrimary,
                                            letterSpacing: 2,
                                          ),
                                        ),
                                        const SizedBox(height: 20),
                                        _buildStatusContent(
                                          selectedDateLog!['status'].toString(),
                                          isDarkMode,
                                          subtleBgColor,
                                          borderColor,
                                        ),
                                      ],
                                    ),
                                  ).animate().fadeIn().slideY(begin: 0.35)
                                : const SizedBox.shrink(),
                          ),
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

  // --- WIDGET BUILDERS ---

  Widget _buildStatCard(
    String label,
    String value,
    Color bg,
    Color textColor,
    IconData icon,
    Color iconColor,
    Color borderColor,
  ) {
    return Expanded(
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        height: 98,
        padding: const EdgeInsets.symmetric(horizontal: 4),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: borderColor),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.02),
              blurRadius: 5,
            )
          ],
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: iconColor, size: 19),
            const SizedBox(height: 5),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 19,
                fontWeight: FontWeight.w900,
                color: textColor,
              ),
            ),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w700,
                color: textColor.withValues(alpha: 0.78),
                fontStyle: FontStyle.italic,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLegendItem(String label, Color dotColor, Color textColor) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: dotColor, shape: BoxShape.circle),
        ),
        const SizedBox(width: 5),
        Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: textColor,
          ),
        ),
      ],
    );
  }

  Widget _buildCalendarGrid(bool isDarkMode, Color subtleBgColor) {
    final int daysInMonth =
        DateTime(currentMonth.year, currentMonth.month + 1, 0).day;
    final int firstWeekday =
        DateTime(currentMonth.year, currentMonth.month, 1).weekday;
    final int emptySlots = firstWeekday - 1;
    final int totalCells = daysInMonth + emptySlots;
    final int rows = (totalCells / 7).ceil();

    return GridView.builder(
      physics: const NeverScrollableScrollPhysics(),
      shrinkWrap: true,
      padding: EdgeInsets.zero,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 7,
        childAspectRatio: 1.0,
        crossAxisSpacing: 8,
        mainAxisSpacing: 8,
      ),
      itemCount: rows * 7,
      itemBuilder: (context, index) {
        if (index < emptySlots || index >= totalCells) {
          return const SizedBox.shrink();
        }

        final int day = index - emptySlots + 1;
        final log = _getLogForDate(day);
        final bool isSelected =
            selectedDateLog != null && selectedDateLog!['day'] == day;

        Color bgColor = subtleBgColor;
        Color textColor = isDarkMode
            ? const Color(0xFFCBD5E1)
            : const Color(0xFF475569);
        Color borderColor = isDarkMode
            ? const Color(0xFF334155)
            : const Color(0xFFF1F5F9);
        Color? dotColor;

        if (log != null) {
          final String st = (log['status'] ?? '').toString();
          if (st == 'Present') {
            bgColor = isDarkMode
                ? const Color(0xFF064E3B).withValues(alpha: 0.35)
                : const Color(0xFFECFDF5);
            textColor = isDarkMode
                ? const Color(0xFF34D399)
                : const Color(0xFF059669);
            borderColor = isDarkMode
                ? const Color(0xFF064E3B)
                : const Color(0xFFA7F3D0);
            dotColor = const Color(0xFF10B981);
          } else if (st == 'Late') {
            bgColor = isDarkMode
                ? const Color(0xFF78350F).withValues(alpha: 0.35)
                : const Color(0xFFFFFBEB);
            textColor = isDarkMode
                ? const Color(0xFFFBBF24)
                : const Color(0xFFD97706);
            borderColor = isDarkMode
                ? const Color(0xFF78350F)
                : const Color(0xFFFDE68A);
            dotColor = const Color(0xFFF59E0B);
          } else if (st == 'Absent') {
            bgColor = isDarkMode
                ? const Color(0xFF881337).withValues(alpha: 0.35)
                : const Color(0xFFFFF1F2);
            textColor = isDarkMode
                ? const Color(0xFFFB7185)
                : const Color(0xFFE11D48);
            borderColor = isDarkMode
                ? const Color(0xFF881337)
                : const Color(0xFFFECDD3);
            dotColor = const Color(0xFFF43F5E);
          } else if (st == 'On Leave') {
            bgColor = isDarkMode
                ? const Color(0xFF312E81).withValues(alpha: 0.4)
                : const Color(0xFFEEF2FF);
            textColor = isDarkMode
                ? const Color(0xFFA5B4FC)
                : const Color(0xFF4F46E5);
            borderColor = isDarkMode
                ? const Color(0xFF4338CA)
                : const Color(0xFFC7D2FE);
            dotColor = const Color(0xFF6366F1);
          }
        }

        return GestureDetector(
          onTap: () => _handleDateClick(day),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            decoration: BoxDecoration(
              color: bgColor,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: isSelected ? Colors.blue.shade400 : borderColor,
                width: isSelected ? 2 : 1,
              ),
              boxShadow: isSelected
                  ? [
                      BoxShadow(
                        color: Colors.blue.withValues(alpha: 0.3),
                        blurRadius: 8,
                      )
                    ]
                  : [],
            ),
            child: Stack(
              alignment: Alignment.center,
              children: [
                Text(
                  day.toString(),
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w900,
                    color: textColor,
                  ),
                ),
                if (dotColor != null)
                  Positioned(
                    bottom: 5,
                    child: Container(
                      width: 4.5,
                      height: 4.5,
                      decoration: BoxDecoration(
                        color: dotColor,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildStatusContent(
    String status,
    bool isDarkMode,
    Color subtleBgColor,
    Color themeBorderColor,
  ) {
    IconData icon;
    Color color;
    Color bgColor;
    Color borderColor;
    String title;
    String subtitle;

    if (status == 'Present') {
      icon = Icons.check_circle_rounded;
      color = isDarkMode ? const Color(0xFF34D399) : const Color(0xFF059669);
      bgColor = isDarkMode
          ? const Color(0xFF064E3B).withValues(alpha: 0.35)
          : const Color(0xFFECFDF5);
      borderColor =
          isDarkMode ? const Color(0xFF064E3B) : const Color(0xFFA7F3D0);
      title = "PRESENT";
      subtitle = "Verified by EduFlowAI System";
    } else if (status == 'Late') {
      icon = Icons.access_time_filled_rounded;
      color = isDarkMode ? const Color(0xFFFBBF24) : const Color(0xFFD97706);
      bgColor = isDarkMode
          ? const Color(0xFF78350F).withValues(alpha: 0.35)
          : const Color(0xFFFFFBEB);
      borderColor =
          isDarkMode ? const Color(0xFF78350F) : const Color(0xFFFDE68A);
      title = "LATE ARRIVAL";
      subtitle = "Marked Late • Counted as Present in Attendance %";
    } else if (status == 'Absent') {
      icon = Icons.cancel_rounded;
      color = isDarkMode ? const Color(0xFFFB7185) : const Color(0xFFE11D48);
      bgColor = isDarkMode
          ? const Color(0xFF881337).withValues(alpha: 0.35)
          : const Color(0xFFFFF1F2);
      borderColor =
          isDarkMode ? const Color(0xFF881337) : const Color(0xFFFECDD3);
      title = "ABSENT";
      subtitle = "Verified by EduFlowAI System";
    } else if (status == 'On Leave') {
      icon = Icons.lock_rounded;
      color = isDarkMode ? const Color(0xFFA5B4FC) : const Color(0xFF4F46E5);
      bgColor = isDarkMode
          ? const Color(0xFF312E81).withValues(alpha: 0.4)
          : const Color(0xFFEEF2FF);
      borderColor =
          isDarkMode ? const Color(0xFF4338CA) : const Color(0xFFC7D2FE);
      title = "ON LEAVE";
      subtitle = "Approved by Teacher";
    } else {
      icon = Icons.calendar_month_rounded;
      color = isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF475569);
      bgColor = subtleBgColor;
      borderColor = themeBorderColor;
      title = "NO RECORD";
      subtitle = "Attendance was not registered for this day.";
    }

    return Column(
      children: [
        AnimatedContainer(
          duration: const Duration(milliseconds: 400),
          width: 78,
          height: 78,
          decoration: BoxDecoration(
            color: bgColor,
            shape: BoxShape.circle,
            border: Border.all(color: borderColor, width: 2),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.05),
                blurRadius: 10,
                spreadRadius: 2,
              )
            ],
          ),
          child: Icon(icon, size: 38, color: color),
        ),
        const SizedBox(height: 14),
        Text(
          title,
          style: TextStyle(
            fontSize: 25,
            fontWeight: FontWeight.w900,
            color: color,
            letterSpacing: 1,
          ),
        ),
        const SizedBox(height: 5),
        Text(
          subtitle,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w600,
            color: Color(0xFF94A3B8),
            fontStyle: FontStyle.italic,
          ),
        ),
      ],
    );
  }

  Widget _buildSessionDropdown(bool isDarkMode) {
    if (availableSessions.isEmpty || activeSession == null) {
      return const SizedBox.shrink();
    }

    return PopupMenuButton<String>(
      initialValue: activeSession,
      color: isDarkMode ? const Color(0xFF1E3A8A) : const Color(0xFF42A5F5),
      elevation: 8,
      onOpened: () => setState(() => _isDropdownOpen = true),
      onCanceled: () => setState(() => _isDropdownOpen = false),
      onSelected: (String newValue) {
        setState(() {
          activeSession = newValue;
          selectedDateLog = null;
          loading = true;
          _isDropdownOpen = false;
        });
        _fetchStats();
      },
      itemBuilder: (BuildContext context) {
        return availableSessions.map((String session) {
          return PopupMenuItem<String>(
            value: session,
            child: Text(
              session,
              style: TextStyle(
                fontWeight: FontWeight.w900,
                fontStyle: FontStyle.italic,
                color: activeSession == session ? Colors.white : Colors.white70,
              ),
            ),
          );
        }).toList();
      },
      offset: const Offset(0, 50),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.2),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: Colors.white.withValues(alpha: 0.3)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.history, color: Colors.white, size: 16),
            const SizedBox(width: 8),
            Text(
              activeSession!,
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.w900,
                fontSize: 12,
                letterSpacing: 1.5,
              ),
            ),
            const SizedBox(width: 4),
            AnimatedRotation(
              turns: _isDropdownOpen ? 0.5 : 0.0,
              duration: const Duration(milliseconds: 300),
              child: const Icon(Icons.arrow_drop_down,
                  color: Colors.white, size: 20),
            ),
          ],
        ),
      ),
    );
  }
}