import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../widgets/staff_ops_widgets.dart';

const _allDays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

class FacultyScheduleScreen extends StatefulWidget {
  final String empId;
  final Map<String, dynamic>? initialTeacher;

  const FacultyScheduleScreen({
    super.key,
    required this.empId,
    this.initialTeacher,
  });

  @override
  State<FacultyScheduleScreen> createState() => _FacultyScheduleScreenState();
}

class _FacultyScheduleScreenState extends State<FacultyScheduleScreen> {
  bool _loading = true;
  late String _selectedDay;
  Map<String, dynamic>? _teacher;
  List<Map<String, dynamic>> _schedule = [];

  String get _todayName => DateFormat('EEEE').format(DateTime.now());

  @override
  void initState() {
    super.initState();
    _teacher = widget.initialTeacher;
    _selectedDay = _allDays.contains(_todayName) ? _todayName : 'Monday';
    _fetch();
  }

  Future<void> _fetch() async {
    if (mounted) setState(() => _loading = true);
    try {
      final res = await ApiClient.dio
          .get('/timetable/admin/teacher-schedule/${widget.empId}');
      final raw = res.data is Map && res.data['schedule'] is List
          ? res.data['schedule'] as List
          : [];
      if (mounted) {
        setState(() {
          _schedule = raw.whereType<Map<String, dynamic>>().toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<Map<String, dynamic>> _periodsFor(String day) {
    final found = _schedule.firstWhere(
      (d) => (d['day'] ?? '').toString().toLowerCase() == day.toLowerCase(),
      orElse: () => {'periods': []},
    );
    final list = found['periods'] is List ? found['periods'] as List : [];
    return list.whereType<Map<String, dynamic>>().toList();
  }

  @override
  Widget build(BuildContext context) {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final dayPeriods = _periodsFor(_selectedDay);
    final weeklyTotal = _schedule.fold<int>(
      0,
      (sum, d) =>
          sum + ((d['periods'] is List) ? (d['periods'] as List).length : 0),
    );
    final teacherName =
        (_teacher?['name'] ?? 'Faculty ${widget.empId}').toString();

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: teacherName,
            subtitle: '${widget.empId} • Weekly Load: $weeklyTotal Periods',
            onBack: () => Navigator.of(context).pop(),
            bottom: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: _allDays.map((d) {
                  final active = _selectedDay == d;
                  final cnt = _periodsFor(d).length;
                  return Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: GestureDetector(
                      onTap: () => setState(() => _selectedDay = d),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: active
                              ? Colors.white
                              : Colors.white.withValues(alpha: 0.16),
                          borderRadius: BorderRadius.circular(13),
                        ),
                        child: Text(
                          '${d.substring(0, 3)} ($cnt)',
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w900,
                            color: active
                                ? StaffOpsColors.primaryDark
                                : Colors.white,
                          ),
                        ),
                      ),
                    ),
                  );
                }).toList(),
              ),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _fetch,
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : dayPeriods.isEmpty
                      ? ListView(
                          padding: const EdgeInsets.all(20),
                          children: [
                            OpsEmptyState(
                              icon: Icons.calendar_today_rounded,
                              title: 'No Classes on $_selectedDay',
                              message:
                                  'This faculty member has no scheduled periods on $_selectedDay.',
                            ),
                          ],
                        )
                      : ListView.builder(
                          padding: const EdgeInsets.all(16),
                          itemCount: dayPeriods.length,
                          itemBuilder: (_, idx) {
                            final p = dayPeriods[idx];
                            final isSub = p['isArrangement'] == true;
                            final isCovered =
                                p['isCoveredBySubstitute'] == true;
                            final slotAccent = isSub
                                ? const Color(0xFF7C3AED)
                                : StaffOpsColors.primary;

                            return Container(
                              margin: const EdgeInsets.only(bottom: 11),
                              padding: const EdgeInsets.all(15),
                              decoration: BoxDecoration(
                                color: cardBg,
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(
                                  color: isSub
                                      ? const Color(0xFF7C3AED)
                                          .withValues(alpha: 0.5)
                                      : isCovered
                                          ? StaffOpsColors.amber
                                              .withValues(alpha: 0.5)
                                          : borderCol,
                                ),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    width: 86,
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 10,
                                      horizontal: 6,
                                    ),
                                    decoration: BoxDecoration(
                                      color: slotAccent.withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    child: Column(
                                      children: [
                                        Text(
                                          (p['startTime'] ?? '').toString(),
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w900,
                                            color: slotAccent,
                                          ),
                                        ),
                                        Text(
                                          'TO',
                                          style: TextStyle(
                                            fontSize: 8.5,
                                            color: textMuted,
                                          ),
                                        ),
                                        Text(
                                          (p['endTime'] ?? '').toString(),
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w900,
                                            color: slotAccent,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          (p['subject'] ?? '').toString(),
                                          style: TextStyle(
                                            fontSize: 15,
                                            fontWeight: FontWeight.w900,
                                            color: textPrimary,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          'Class ${p['grade'] ?? 'N/A'} • Room ${p['room'] ?? 'N/A'}',
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                            color: textMuted,
                                          ),
                                        ),
                                        if (isSub) ...[
                                          const SizedBox(height: 6),
                                          OpsStatusPill(
                                            text:
                                                'Arrangement • For ${p['coveringFor'] ?? 'Absent'}',
                                            color: const Color(0xFF7C3AED),
                                          ),
                                        ],
                                        if (isCovered) ...[
                                          const SizedBox(height: 6),
                                          OpsStatusPill(
                                            text:
                                                'Covered Today by ${p['coveredBy'] ?? 'Sub'}',
                                            color: StaffOpsColors.amber,
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }
}