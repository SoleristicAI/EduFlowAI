import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../models/staff_ops_models.dart';
import '../widgets/staff_ops_widgets.dart';

class MorningArrangementsScreen extends StatefulWidget {
  const MorningArrangementsScreen({super.key});

  @override
  State<MorningArrangementsScreen> createState() =>
      _MorningArrangementsScreenState();
}

class _MorningArrangementsScreenState extends State<MorningArrangementsScreen> {
  DateTime _selectedDate = DateTime.now();
  bool _loading = true;
  String _dayName = '';
  int _absentTeachersCount = 0;
  int _assignedCount = 0;
  List<ArrangementSlot> _slots = [];

  String get _dateStr => DateFormat('yyyy-MM-dd').format(_selectedDate);

  @override
  void initState() {
    super.initState();
    _fetchBoard();
  }

  void _snack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: const TextStyle(fontWeight: FontWeight.w700)),
        backgroundColor:
            isError ? StaffOpsColors.rose : StaffOpsColors.primaryDark,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _fetchBoard() async {
    if (mounted) setState(() => _loading = true);
    try {
      final res = await ApiClient.dio
          .get('/staff-ops/arrangements/suggestions?date=$_dateStr');
      final d = res.data as Map<String, dynamic>;
      final raw = d['slots'] is List ? d['slots'] as List : [];
      if (mounted) {
        setState(() {
          _dayName = (d['dayName'] ?? '').toString();
          _absentTeachersCount =
              (d['absentTeachersCount'] as num?)?.toInt() ?? 0;
          _assignedCount = (d['assignedCount'] as num?)?.toInt() ?? 0;
          _slots = raw
              .whereType<Map<String, dynamic>>()
              .map(ArrangementSlot.fromJson)
              .toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load arrangement board', isError: true);
    }
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime(2024),
      lastDate: DateTime(2030),
    );
    if (picked != null) {
      setState(() => _selectedDate = picked);
      _fetchBoard();
    }
  }

  Future<void> _assignSubstitute(
      ArrangementSlot slot, FreeTeacherOption teacher) async {
    try {
      final res = await ApiClient.dio.post(
        '/staff-ops/arrangements/assign',
        data: {
          'date': _dateStr,
          'grade': slot.grade,
          'periodIndex': slot.periodIndex,
          'startTime': slot.startTime,
          'endTime': slot.endTime,
          'subject': slot.subject,
          'room': slot.room,
          'absentTeacherId': slot.absentTeacherId,
          'substituteTeacherId': teacher.id,
        },
      );
      _snack((res.data?['message'] ?? 'Arrangement assigned!').toString());
      _fetchBoard();
    } catch (_) {
      _snack('Failed to assign teacher', isError: true);
    }
  }

  Future<void> _removeArrangement(String id) async {
    try {
      await ApiClient.dio.delete('/staff-ops/arrangements/$id');
      _snack('Arrangement removed');
      _fetchBoard();
    } catch (_) {
      _snack('Failed to remove arrangement', isError: true);
    }
  }

  void _openTeacherPicker(ArrangementSlot slot) {
    showModalBottomSheet(
      context: context,
      backgroundColor: StaffOpsColors.cardOf(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetCtx) {
        final textPrimary = StaffOpsColors.textDarkOf(sheetCtx);
        final textMuted = StaffOpsColors.textMutedOf(sheetCtx);
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(18, 16, 18, 18),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Assign Cover • Class ${slot.grade} (${slot.subject})',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w900,
                    color: textPrimary,
                  ),
                ),
                Text(
                  '${slot.startTime} - ${slot.endTime} • Absent: ${slot.absentTeacherName}',
                  style: TextStyle(
                    fontSize: 12,
                    color: textMuted,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 12),
                if (slot.freeTeachers.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 24),
                    child: Center(
                      child: Text(
                        'No free teachers available in this period.',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: textMuted,
                        ),
                      ),
                    ),
                  )
                else
                  Flexible(
                    child: ListView.separated(
                      shrinkWrap: true,
                      itemCount: slot.freeTeachers.length,
                      separatorBuilder: (_, __) => Divider(
                        height: 1,
                        color: StaffOpsColors.borderOf(sheetCtx),
                      ),
                      itemBuilder: (_, idx) {
                        final ft = slot.freeTeachers[idx];
                        return ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: CircleAvatar(
                            backgroundColor: ft.teachesSubject
                                ? StaffOpsColors.emerald.withValues(alpha: 0.16)
                                : StaffOpsColors.primary
                                    .withValues(alpha: 0.16),
                            child: Icon(
                              ft.teachesSubject
                                  ? Icons.star_rounded
                                  : Icons.person_rounded,
                              color: ft.teachesSubject
                                  ? StaffOpsColors.emerald
                                  : StaffOpsColors.primary,
                            ),
                          ),
                          title: Text(
                            ft.name,
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              color: textPrimary,
                            ),
                          ),
                          subtitle: Text(
                            '${ft.employeeId}${ft.teachesSubject ? ' • Subject Match' : ''} • ${ft.attendanceStatus}',
                            style: TextStyle(fontSize: 11.5, color: textMuted),
                          ),
                          trailing: ElevatedButton(
                            onPressed: () {
                              Navigator.pop(sheetCtx);
                              _assignSubstitute(slot, ft);
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: StaffOpsColors.primaryDark,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            child: const Text('Assign'),
                          ),
                        );
                      },
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Morning Arrangements',
            subtitle: 'Smart Free-Teacher Substitution Matcher • $_dayName',
            onBack: () => Navigator.of(context).pop(),
            actions: [
              InkWell(
                onTap: _pickDate,
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 11,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: Colors.white.withValues(alpha: 0.3),
                    ),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.calendar_today_rounded,
                          color: Colors.white, size: 14),
                      const SizedBox(width: 6),
                      Text(
                        _dateStr,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _fetchBoard,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Row(
                    children: [
                      _statBox('Absent Staff', '$_absentTeachersCount',
                          StaffOpsColors.rose, cardBg, borderCol, textMuted),
                      const SizedBox(width: 8),
                      _statBox('Periods', '${_slots.length}',
                          StaffOpsColors.amber, cardBg, borderCol, textMuted),
                      const SizedBox(width: 8),
                      _statBox('Assigned', '$_assignedCount',
                          StaffOpsColors.emerald, cardBg, borderCol, textMuted),
                    ],
                  ),
                  const SizedBox(height: 16),
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 60),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (_slots.isEmpty)
                    const OpsEmptyState(
                      icon: Icons.check_circle_outline_rounded,
                      title: 'Zero Uncovered Periods',
                      message:
                          'All scheduled faculty are present today, or no staff has been marked Absent/On Leave yet.',
                    )
                  else
                    ..._slots.map((slot) {
                      return Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.all(15),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(22),
                          border: Border.all(
                            color: slot.isAssigned
                                ? StaffOpsColors.emerald.withValues(alpha: 0.45)
                                : StaffOpsColors.amber.withValues(alpha: 0.45),
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: [
                                OpsStatusPill(
                                  text: 'Class ${slot.grade}',
                                  color: StaffOpsColors.primary,
                                ),
                                OpsStatusPill(
                                  text: slot.subject,
                                  color: StaffOpsColors.indigo,
                                ),
                                OpsStatusPill(
                                  text: '${slot.startTime} - ${slot.endTime}',
                                  color: textMuted,
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'Absent: ${slot.absentTeacherName} (${slot.absentStatus})',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                                color: StaffOpsColors.rose,
                              ),
                            ),
                            const SizedBox(height: 10),
                            if (slot.isAssigned)
                              Row(
                                children: [
                                  Expanded(
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 12,
                                        vertical: 9,
                                      ),
                                      decoration: BoxDecoration(
                                        color: StaffOpsColors.emerald
                                            .withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      child: Text(
                                        'Assigned: ${slot.substituteTeacherName}',
                                        style: const TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w800,
                                          color: StaffOpsColors.emerald,
                                        ),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  IconButton(
                                    onPressed: () =>
                                        _removeArrangement(slot.assignedId!),
                                    icon: const Icon(
                                      Icons.delete_outline_rounded,
                                      color: StaffOpsColors.rose,
                                    ),
                                  ),
                                ],
                              )
                            else
                              SizedBox(
                                width: double.infinity,
                                child: ElevatedButton.icon(
                                  onPressed: () => _openTeacherPicker(slot),
                                  icon: const Icon(
                                      Icons.person_add_alt_1_rounded,
                                      size: 16),
                                  label: Text(
                                    slot.freeTeachers.isEmpty
                                        ? 'No Free Teacher Available'
                                        : 'Select Free Teacher (${slot.freeTeachers.length} Free)',
                                  ),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: StaffOpsColors.primaryDark,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 11),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                  ),
                                ),
                              ),
                          ],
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

  Widget _statBox(
    String label,
    String value,
    Color color,
    Color cardBg,
    Color borderCol,
    Color textMuted,
  ) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: cardBg,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: borderCol),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label.toUpperCase(),
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                color: textMuted,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              value,
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w900,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}