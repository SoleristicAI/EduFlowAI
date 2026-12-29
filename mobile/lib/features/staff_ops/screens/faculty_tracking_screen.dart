import 'dart:async';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../widgets/staff_ops_widgets.dart';

int _parseTimeToMins(String? timeStr) {
  if (timeStr == null || !timeStr.contains(':')) return 0;
  final parts = timeStr.trim().toUpperCase().split(RegExp(r'\s+'));
  final hm = parts[0].split(':');
  if (hm.length < 2) return 0;
  int h = int.tryParse(hm[0]) ?? 0;
  final m = int.tryParse(hm[1]) ?? 0;
  final mod = parts.length > 1 ? parts[1] : '';
  if (mod == 'PM' && h != 12) h += 12;
  if (mod == 'AM' && h == 12) h = 0;
  return h * 60 + m;
}

class FacultyTrackingScreen extends StatefulWidget {
  const FacultyTrackingScreen({super.key});

  @override
  State<FacultyTrackingScreen> createState() => _FacultyTrackingScreenState();
}

class _FacultyTrackingScreenState extends State<FacultyTrackingScreen> {
  bool _loading = true;
  List<Map<String, dynamic>> _teachers = [];
  Map<String, dynamic> _todaySchedule = {};
  String _search = '';
  String _statusFilter = 'all'; // all | live | free
  Timer? _clockTimer;
  int _nowMins = DateTime.now().hour * 60 + DateTime.now().minute;

  String get _todayName => DateFormat('EEEE').format(DateTime.now());
  bool get _isSunday => _todayName == 'Sunday';

  @override
  void initState() {
    super.initState();
    _fetchAll();
    _clockTimer = Timer.periodic(const Duration(seconds: 60), (_) {
      if (mounted) {
        final now = DateTime.now();
        setState(() => _nowMins = now.hour * 60 + now.minute);
      }
    });
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    super.dispose();
  }

  Future<void> _fetchAll() async {
    if (mounted) setState(() => _loading = true);
    try {
      final results = await Future.wait<dynamic>([
        ApiClient.dio
            .get('/timetable/teachers-list')
            .then<dynamic>((r) => r.data),
        _isSunday
            ? Future<dynamic>.value(<String, dynamic>{})
            : ApiClient.dio
                .get('/timetable/school/day/$_todayName')
                .then<dynamic>((r) => r.data)
                .catchError((_) => <String, dynamic>{}),
      ]);

      final tList = results[0] is List ? results[0] as List : [];
      final dayMap = results[1] is Map<String, dynamic>
          ? results[1] as Map<String, dynamic>
          : <String, dynamic>{};

      if (mounted) {
        setState(() {
          _teachers = tList.whereType<Map<String, dynamic>>().toList();
          _todaySchedule = dayMap;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<_FacultyRadarItem> _buildRadar() {
    final   byEmp = {};
    _todaySchedule.forEach((grade, periods) {
      if (periods is! List) return;
      for (final raw in periods) {
        if (raw is! Map) continue;
        final map = Map<String, dynamic>.from(raw);
        final empId = (map['teacherEmpId'] ?? '').toString();
        if (empId.isEmpty || empId == 'BREAK') continue;
        byEmp.putIfAbsent(empId, () => []).add({
          ...map,
          'grade': grade,
          'startM': _parseTimeToMins(map['startTime']?.toString()),
          'endM': _parseTimeToMins(map['endTime']?.toString()),
        });
      }
    });

    final list = _teachers.map((t) {
      final empId = (t['employeeId'] ?? '').toString();
      final slots = (byEmp[empId] ?? [])
        ..sort((a, b) => (a['startM'] as int).compareTo(b['startM'] as int));

      Map<String, dynamic>? active;
      Map<String, dynamic>? next;
      int subCount = 0;

      for (final s in slots) {
        if (s['isArrangement'] == true) subCount++;
        final sm = s['startM'] as int;
        final em = s['endM'] as int;
        if (!_isSunday && sm > 0 && em > 0 && _nowMins >= sm && _nowMins < em) {
          active = s;
        }
        if (next == null && sm > _nowMins) next = s;
      }

      return _FacultyRadarItem(
        raw: t,
        name: (t['name'] ?? 'Faculty').toString(),
        employeeId: empId,
        subjects: t['subjects'] is List
            ? (t['subjects'] as List).map((e) => e.toString()).toList()
            : [],
        todayCount: slots.length,
        subCount: subCount,
        activeSlot: active,
        nextSlot: next,
      );
    }).toList();

    list.sort((a, b) {
      final liveCmp = (b.isLive ? 1 : 0).compareTo(a.isLive ? 1 : 0);
      if (liveCmp != 0) return liveCmp;
      return b.todayCount.compareTo(a.todayCount);
    });
    return list;
  }

  @override
  Widget build(BuildContext context) {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final radar = _buildRadar();
    final liveCount = radar.where((r) => r.isLive).length;
    final freeCount = (radar.length - liveCount).clamp(0, radar.length);

    final filtered = radar.where((r) {
      if (_statusFilter == 'live' && !r.isLive) return false;
      if (_statusFilter == 'free' && r.isLive) return false;
      final q = _search.trim().toLowerCase();
      if (q.isEmpty) return true;
      return r.name.toLowerCase().contains(q) ||
          r.employeeId.toLowerCase().contains(q) ||
          r.subjects.any((s) => s.toLowerCase().contains(q));
    }).toList();

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Faculty Timetables',
            subtitle: _isSunday
                ? 'Sunday Off • Tap any teacher for Mon–Sat schedule'
                : 'Live Campus Radar ($_todayName) • Includes Arrangements',
            onBack: () => Navigator.of(context).pop(),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _fetchAll,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: OpsKpiCard(
                          label: 'In Class Now',
                          value: _isSunday ? '0' : '$liveCount',
                          subtext: 'Active this minute',
                          icon: Icons.radar_rounded,
                          accentColor: StaffOpsColors.emerald,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OpsKpiCard(
                          label: 'Free Right Now',
                          value: '$freeCount',
                          subtext: 'Out of ${radar.length} faculty',
                          icon: Icons.check_circle_outline_rounded,
                          accentColor: StaffOpsColors.primary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    onChanged: (v) => setState(() => _search = v),
                    style: TextStyle(color: textPrimary),
                    decoration: InputDecoration(
                      hintText: 'Search teacher, EMP ID, or subject...',
                      prefixIcon: const Icon(Icons.search, size: 18),
                      filled: true,
                      fillColor: cardBg,
                      isDense: true,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: BorderSide(color: borderCol),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: BorderSide(color: borderCol),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      _chip('all', 'All (${radar.length})'),
                      const SizedBox(width: 8),
                      _chip('live', 'In Class ($liveCount)'),
                      const SizedBox(width: 8),
                      _chip('free', 'Free Now ($freeCount)'),
                    ],
                  ),
                  const SizedBox(height: 14),
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 60),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (filtered.isEmpty)
                    const OpsEmptyState(
                      icon: Icons.people_outline_rounded,
                      title: 'No Faculty Matched',
                      message: 'Adjust your search or status filter above.',
                    )
                  else
                    ...filtered.map((item) {
                      final isSubNow =
                          item.activeSlot?['isArrangement'] == true;
                      return InkWell(
                        onTap: () => context.push(
                          '/admin/faculty-schedule/${item.employeeId}',
                          extra: item.raw,
                        ),
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: cardBg,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: item.isLive
                                  ? (isSubNow
                                      ? const Color(0xFF7C3AED)
                                          .withValues(alpha: 0.5)
                                      : StaffOpsColors.emerald
                                          .withValues(alpha: 0.5))
                                  : borderCol,
                            ),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  CircleAvatar(
                                    backgroundColor: item.isLive
                                        ? (isSubNow
                                            ? const Color(0xFF7C3AED)
                                            : StaffOpsColors.emerald)
                                        : StaffOpsColors.primary
                                            .withValues(alpha: 0.16),
                                    child: Text(
                                      item.name.isNotEmpty
                                          ? item.name[0].toUpperCase()
                                          : 'F',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w900,
                                        color: item.isLive
                                            ? Colors.white
                                            : StaffOpsColors.primary,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          item.name,
                                          style: TextStyle(
                                            fontSize: 14.5,
                                            fontWeight: FontWeight.w800,
                                            color: textPrimary,
                                          ),
                                        ),
                                        Text(
                                          '${item.employeeId} • ${item.subjects.join(', ')}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w600,
                                            color: textMuted,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  if (!_isSunday)
                                    OpsStatusPill(
                                      text: item.isLive
                                          ? 'In ${item.activeSlot!['grade']}${isSubNow ? ' • Sub' : ''}'
                                          : 'Free',
                                      color: item.isLive
                                          ? (isSubNow
                                              ? const Color(0xFF7C3AED)
                                              : StaffOpsColors.emerald)
                                          : textMuted,
                                    ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      item.isLive
                                          ? (isSubNow
                                              ? 'Arrangement (${item.activeSlot!['subject']}) • For ${item.activeSlot!['originalTeacherName'] ?? 'Absent'}'
                                              : '${item.activeSlot!['subject']} • till ${item.activeSlot!['endTime']}')
                                          : item.nextSlot != null
                                              ? 'Next: Class ${item.nextSlot!['grade']} at ${item.nextSlot!['startTime']}${item.nextSlot!['isArrangement'] == true ? ' (Sub)' : ''}'
                                              : '${item.todayCount} period(s) today${item.subCount > 0 ? ' • ${item.subCount} Sub' : ''}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                        color: item.isLive
                                            ? (isSubNow
                                                ? const Color(0xFF7C3AED)
                                                : StaffOpsColors.emerald)
                                            : textMuted,
                                      ),
                                    ),
                                  ),
                                  Icon(
                                    Icons.chevron_right_rounded,
                                    size: 18,
                                    color: textMuted,
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    }),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _chip(String id, String label) {
    final active = _statusFilter == id;
    return GestureDetector(
      onTap: () => setState(() => _statusFilter = id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color:
              active ? StaffOpsColors.primary : StaffOpsColors.cardOf(context),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: active
                ? StaffOpsColors.primary
                : StaffOpsColors.borderOf(context),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w800,
            color: active ? Colors.white : StaffOpsColors.textMutedOf(context),
          ),
        ),
      ),
    );
  }
}

class _FacultyRadarItem {
  final Map<String, dynamic> raw;
  final String name;
  final String employeeId;
  final List<String> subjects;
  final int todayCount;
  final int subCount;
  final Map<String, dynamic>? activeSlot;
  final Map<String, dynamic>? nextSlot;

  bool get isLive => activeSlot != null;

  _FacultyRadarItem({
    required this.raw,
    required this.name,
    required this.employeeId,
    required this.subjects,
    required this.todayCount,
    required this.subCount,
    this.activeSlot,
    this.nextSlot,
  });
}