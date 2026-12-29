import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../models/staff_ops_models.dart';
import '../widgets/staff_ops_widgets.dart';

class TeachingLogHubScreen extends StatefulWidget {
  final String mode; // 'teacher' | 'audit'
  const TeachingLogHubScreen({super.key, this.mode = 'teacher'});

  @override
  State<TeachingLogHubScreen> createState() => _TeachingLogHubScreenState();
}

class _TeachingLogHubScreenState extends State<TeachingLogHubScreen> {
  bool get _isAudit => widget.mode == 'audit';

  DateTime _selectedDate = DateTime.now();
  bool _loading = true;
  String _dayName = '';
  String _statusFilter = 'ALL'; // ALL | PENDING | LOGGED
  String _gradeFilter = '';
  final String _teacherFilter = '';

  Map<String, dynamic> _summary = {};
  List<TeachingPeriodSlot> _slots = [];
  List<Map<String, dynamic>> _classCoverage = [];
  List<Map<String, dynamic>> _teachers = [];
  List<String> _availableGrades = [];
  List<String> _availableSubjects = [];

  String get _dateStr => DateFormat('yyyy-MM-dd').format(_selectedDate);
  String get _todayStr => DateFormat('yyyy-MM-dd').format(DateTime.now());

  @override
  void initState() {
    super.initState();
    _fetchLogs();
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

  Future<void> _fetchLogs() async {
    if (mounted) setState(() => _loading = true);
    try {
      if (_isAudit) {
        final q = <String, dynamic>{'date': _dateStr};
        if (_gradeFilter.isNotEmpty) q['grade'] = _gradeFilter;
        if (_teacherFilter.isNotEmpty) q['teacherId'] = _teacherFilter;

        final res =
            await ApiClient.dio.get('/teaching-logs/audit', queryParameters: q);
        final d = res.data as Map<String, dynamic>;
        final rawSlots =
            d['scheduledSlots'] is List ? d['scheduledSlots'] as List : [];
        final rawCov =
            d['classCoverage'] is List ? d['classCoverage'] as List : [];
        final rawTeachers = d['teachers'] is List ? d['teachers'] as List : [];
        final rawSubs = d['subjects'] is List ? d['subjects'] as List : [];

        if (mounted) {
          setState(() {
            _dayName = (d['dayName'] ?? '').toString();
            _summary = d['summary'] is Map<String, dynamic>
                ? d['summary'] as Map<String, dynamic>
                : {};
            _slots = rawSlots
                .whereType<Map<String, dynamic>>()
                .map(TeachingPeriodSlot.fromJson)
                .toList();
            _classCoverage = rawCov.whereType<Map<String, dynamic>>().toList();
            _teachers = rawTeachers.whereType<Map<String, dynamic>>().toList();
            _availableGrades = _classCoverage
                .map((c) => (c['grade'] ?? '').toString())
                .where((g) => g.isNotEmpty)
                .toList();
            _availableSubjects = rawSubs.map((s) => s.toString()).toList();
            _loading = false;
          });
        }
      } else {
        final res =
            await ApiClient.dio.get('/teaching-logs/my-logs?date=$_dateStr');
        final d = res.data as Map<String, dynamic>;
        final rawPeriods =
            d['scheduledPeriods'] is List ? d['scheduledPeriods'] as List : [];
        final meta = d['meta'] is Map<String, dynamic>
            ? d['meta'] as Map<String, dynamic>
            : {};

        if (mounted) {
          setState(() {
            _dayName = (d['dayName'] ?? '').toString();
            _summary = d['summary'] is Map<String, dynamic>
                ? d['summary'] as Map<String, dynamic>
                : {};
            _slots = rawPeriods
                .whereType<Map<String, dynamic>>()
                .map(TeachingPeriodSlot.fromJson)
                .toList();
            _availableGrades = (meta['grades'] is List)
                ? (meta['grades'] as List).map((e) => e.toString()).toList()
                : [];
            _availableSubjects = (meta['subjects'] is List)
                ? (meta['subjects'] as List).map((e) => e.toString()).toList()
                : [];
            _loading = false;
          });
        }
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load teaching logs', isError: true);
    }
  }

  void _shiftDate(int delta) {
    final next = _selectedDate.add(Duration(days: delta));
    if (next.isAfter(DateTime.now())) return;
    setState(() => _selectedDate = next);
    _fetchLogs();
  }

  Future<void> _verifyLog(String logId, bool nextState) async {
    try {
      final res = await ApiClient.dio.put(
        '/teaching-logs/verify/$logId',
        data: {'isVerified': nextState},
      );
      _snack((res.data?['message'] ?? 'Verification updated!').toString());
      _fetchLogs();
    } catch (_) {
      _snack('Failed to update verification', isError: true);
    }
  }

  Future<void> _deleteLog(String logId) async {
    try {
      await ApiClient.dio.delete('/teaching-logs/$logId');
      _snack('Teaching log removed');
      _fetchLogs();
    } catch (_) {
      _snack('Failed to delete log', isError: true);
    }
  }

  void _openLogModal({TeachingPeriodSlot? slot}) {
    final bool locked = slot != null;
    final existing = slot?.log;

    String grade = slot?.grade ??
        (_gradeFilter.isNotEmpty
            ? _gradeFilter
            : (_availableGrades.isNotEmpty ? _availableGrades.first : ''));
    String subject = slot?.subject ??
        (_availableSubjects.isNotEmpty ? _availableSubjects.first : '');
    String teacherId = slot?.teacherId ?? _teacherFilter;
    String teachingStatus = existing?.teachingStatus ?? 'Ongoing';
    bool syncToDiary = existing != null ? existing.homeworkSynced : true;
    bool saving = false;

    final chapterCtrl =
        TextEditingController(text: existing?.chapterName ?? '');
    final topicCtrl = TextEditingController(text: existing?.topicTaught ?? '');
    final hwCtrl = TextEditingController(text: existing?.homeworkText ?? '');
    final gradeCtrl = TextEditingController(text: grade);
    final subjectCtrl = TextEditingController(text: subject);

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: StaffOpsColors.cardOf(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            final textPrimary = StaffOpsColors.textDarkOf(ctx);
            final cardBg = StaffOpsColors.cardOf(ctx);
            return Padding(
              padding: EdgeInsets.fromLTRB(
                18,
                18,
                18,
                MediaQuery.of(ctx).viewInsets.bottom + 20,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          locked
                              ? 'Log Period ${slot.periodIndex > 0 ? 'P${slot.periodIndex}' : ''}'
                              : 'Log Extra Class',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                          ),
                        ),
                        IconButton(
                          onPressed: () => Navigator.pop(sheetCtx),
                          icon: Icon(Icons.close_rounded, color: textPrimary),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    if (locked)
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: StaffOpsColors.primary.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(
                            color:
                                StaffOpsColors.primary.withValues(alpha: 0.35),
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Class ${slot.grade} • ${slot.subject}',
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w900,
                                color: textPrimary,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              '${slot.startTime} - ${slot.endTime}'
                              '${slot.room.isNotEmpty && slot.room != 'N/A' ? ' • Room ${slot.room}' : ''}'
                              '${slot.teacherName.isNotEmpty ? ' • ${slot.teacherName}' : ''}',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: StaffOpsColors.primary,
                              ),
                            ),
                          ],
                        ),
                      )
                    else ...[
                      if (_isAudit && _teachers.isNotEmpty) ...[
                        DropdownButtonFormField<String>(
                          value: teacherId,
                          dropdownColor: cardBg,
                          decoration: _dec(ctx, 'Faculty'),
                          items: [
                            const DropdownMenuItem(
                              value: '',
                              child: Text('Myself'),
                            ),
                            ..._teachers.map(
                              (t) => DropdownMenuItem(
                                value: (t['_id'] ?? '').toString(),
                                child: Text(
                                    '${t['name']} (${t['employeeId'] ?? 'Staff'})'),
                              ),
                            ),
                          ],
                          onChanged: (v) =>
                              setSheetState(() => teacherId = v ?? ''),
                        ),
                        const SizedBox(height: 10),
                      ],
                      Row(
                        children: [
                          Expanded(
                            child: _availableGrades.isNotEmpty
                                ? DropdownButtonFormField<String>(
                                    value: _availableGrades.contains(grade)
                                        ? grade
                                        : _availableGrades.first,
                                    dropdownColor: cardBg,
                                    decoration: _dec(ctx, 'Class *'),
                                    items: _availableGrades
                                        .map((g) => DropdownMenuItem(
                                              value: g,
                                              child: Text('Class $g'),
                                            ))
                                        .toList(),
                                    onChanged: (v) =>
                                        setSheetState(() => grade = v ?? ''),
                                  )
                                : TextField(
                                    controller: gradeCtrl,
                                    decoration:
                                        _dec(ctx, 'Class (e.g. 10-A) *'),
                                    onChanged: (v) => grade = v,
                                  ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: _availableSubjects.isNotEmpty
                                ? DropdownButtonFormField<String>(
                                    value: _availableSubjects.contains(subject)
                                        ? subject
                                        : _availableSubjects.first,
                                    dropdownColor: cardBg,
                                    decoration: _dec(ctx, 'Subject *'),
                                    items: _availableSubjects
                                        .map((s) => DropdownMenuItem(
                                              value: s,
                                              child: Text(s),
                                            ))
                                        .toList(),
                                    onChanged: (v) =>
                                        setSheetState(() => subject = v ?? ''),
                                  )
                                : TextField(
                                    controller: subjectCtrl,
                                    decoration: _dec(ctx, 'Subject *'),
                                    onChanged: (v) => subject = v,
                                  ),
                          ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: chapterCtrl,
                            decoration: _dec(ctx, 'Chapter / Unit'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: teachingStatus,
                            dropdownColor: cardBg,
                            decoration: _dec(ctx, 'Progress'),
                            items: const [
                              DropdownMenuItem(
                                  value: 'Started', child: Text('Started')),
                              DropdownMenuItem(
                                  value: 'Ongoing', child: Text('Ongoing')),
                              DropdownMenuItem(
                                  value: 'Completed', child: Text('Completed')),
                              DropdownMenuItem(
                                  value: 'Revision', child: Text('Revision')),
                            ],
                            onChanged: (v) => setSheetState(
                                () => teachingStatus = v ?? 'Ongoing'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: topicCtrl,
                      maxLines: 2,
                      decoration: _dec(
                        ctx,
                        'Topic Taught Today *',
                        hint: 'Enter the topic covered in this class...',
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: hwCtrl,
                      maxLines: 2,
                      decoration: _dec(
                        ctx,
                        'Homework (Optional)',
                        hint: 'e.g. Solve Exercise 4.2 Q1 to Q5',
                      ),
                    ),
                    CheckboxListTile(
                      value: syncToDiary,
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: const Text(
                        'Auto-sync homework to Student Class Diary',
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w700,
                          color: StaffOpsColors.primary,
                        ),
                      ),
                      onChanged: (v) =>
                          setSheetState(() => syncToDiary = v ?? true),
                    ),
                    const SizedBox(height: 8),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: saving
                            ? null
                            : () async {
                                if (grade.trim().isEmpty ||
                                    subject.trim().isEmpty ||
                                    topicCtrl.text.trim().isEmpty) {
                                  _snack(
                                    'Class, Subject, and Topic Taught are required.',
                                    isError: true,
                                  );
                                  return;
                                }
                                setSheetState(() => saving = true);
                                try {
                                  final res = await ApiClient.dio.post(
                                    '/teaching-logs/log',
                                    data: {
                                      'date': _dateStr,
                                      'grade': grade.trim(),
                                      'subject': subject.trim(),
                                      'periodIndex': slot?.periodIndex ?? 0,
                                      'startTime':
                                          slot?.startTime ?? 'Extra Period',
                                      'endTime': slot?.endTime ?? '',
                                      if (teacherId.isNotEmpty)
                                        'teacherId': teacherId,
                                      'chapterName': chapterCtrl.text.trim(),
                                      'topicTaught': topicCtrl.text.trim(),
                                      'teachingStatus': teachingStatus,
                                      'homeworkText': hwCtrl.text.trim(),
                                      'syncToDiary': syncToDiary,
                                    },
                                  );
                                  if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                  _snack((res.data?['message'] ??
                                          'Teaching log saved!')
                                      .toString());
                                  _fetchLogs();
                                } catch (_) {
                                  setSheetState(() => saving = false);
                                  _snack('Failed to save teaching log',
                                      isError: true);
                                }
                              },
                        icon: const Icon(Icons.save_rounded, size: 18),
                        label: Text(saving ? 'Saving...' : 'Save Teaching Log'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: StaffOpsColors.primaryDark,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  InputDecoration _dec(BuildContext ctx, String label, {String? hint}) =>
      InputDecoration(
        labelText: label,
        hintText: hint,
        filled: true,
        fillColor: StaffOpsColors.inputBgOf(ctx),
        isDense: true,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: StaffOpsColors.borderOf(ctx)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: StaffOpsColors.borderOf(ctx)),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final visibleSlots = _slots.where((s) {
      if (_statusFilter == 'PENDING') return s.log == null;
      if (_statusFilter == 'LOGGED') return s.log != null;
      return true;
    }).toList();

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: _isAudit ? 'Daily Teaching Audit' : 'My Teaching Log',
            subtitle: _isAudit
                ? 'Timetable-synced class logs ($_dayName)'
                : 'Auto-synced periods ($_dayName) • Class Diary sync',
            onBack: () => Navigator.of(context).pop(),
            actions: [
              ElevatedButton.icon(
                onPressed: () => _openLogModal(),
                icon: const Icon(Icons.add_rounded, size: 16),
                label: const Text('Extra'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: StaffOpsColors.primaryDark,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 11,
                    vertical: 8,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(13),
                  ),
                ),
              ),
            ],
            bottom: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                IconButton(
                  onPressed: () => _shiftDate(-1),
                  icon: const Icon(Icons.chevron_left_rounded,
                      color: Colors.white),
                ),
                Text(
                  _dateStr == _todayStr
                      ? 'Today • $_dateStr ($_dayName)'
                      : '$_dateStr ($_dayName)',
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 12.5,
                  ),
                ),
                IconButton(
                  onPressed: _dateStr == _todayStr ? null : () => _shiftDate(1),
                  icon: Icon(
                    Icons.chevron_right_rounded,
                    color:
                        _dateStr == _todayStr ? Colors.white38 : Colors.white,
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _fetchLogs,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Row(
                    children: [
                      _kpiMini(
                        'Periods',
                        '${_isAudit ? (_summary['expectedPeriods'] ?? 0) : (_summary['totalPeriods'] ?? 0)}',
                        StaffOpsColors.primary,
                      ),
                      const SizedBox(width: 8),
                      _kpiMini(
                        'Logged',
                        '${_isAudit ? (_summary['totalLogs'] ?? 0) : (_summary['loggedPeriods'] ?? 0)}',
                        StaffOpsColors.emerald,
                      ),
                      const SizedBox(width: 8),
                      _kpiMini(
                        'Pending',
                        '${_summary['pendingPeriods'] ?? 0}',
                        StaffOpsColors.amber,
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        _filterChip('ALL', 'All Periods'),
                        const SizedBox(width: 8),
                        _filterChip('PENDING', 'Pending Only'),
                        const SizedBox(width: 8),
                        _filterChip('LOGGED', 'Logged Only'),
                      ],
                    ),
                  ),
                  if (_isAudit && _classCoverage.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: [
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              label: const Text('All Classes'),
                              selected: _gradeFilter.isEmpty,
                              onSelected: (_) {
                                setState(() => _gradeFilter = '');
                                _fetchLogs();
                              },
                            ),
                          ),
                          ..._classCoverage.map((c) {
                            final g = (c['grade'] ?? '').toString();
                            final sel = _gradeFilter == g;
                            return Padding(
                              padding: const EdgeInsets.only(right: 6),
                              child: ChoiceChip(
                                label: Text(
                                    'Class $g (${c['loggedCount']}/${c['expectedPeriods']})'),
                                selected: sel,
                                onSelected: (_) {
                                  setState(() => _gradeFilter = sel ? '' : g);
                                  _fetchLogs();
                                },
                              ),
                            );
                          }),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 14),
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 60),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (_dayName == 'Sunday')
                    const OpsEmptyState(
                      icon: Icons.weekend_rounded,
                      title: 'Sunday — Weekly Off',
                      message:
                          'No regular timetable periods are scheduled on Sunday. Switch the date above to view any working day.',
                    )
                  else if (visibleSlots.isEmpty)
                    const OpsEmptyState(
                      icon: Icons.menu_book_rounded,
                      title: 'No Matching Periods',
                      message:
                          'Timetable periods for this date will appear here automatically.',
                    )
                  else
                    ...visibleSlots.map(_buildSlotCard),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSlotCard(TeachingPeriodSlot slot) {
    final log = slot.log;
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(15),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: log != null
              ? StaffOpsColors.emerald.withValues(alpha: 0.45)
              : StaffOpsColors.amber.withValues(alpha: 0.45),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (slot.periodIndex > 0)
                      OpsStatusPill(
                        text: 'P${slot.periodIndex}',
                        color: textPrimary,
                      ),
                    OpsStatusPill(
                      text: 'Class ${slot.grade}',
                      color: StaffOpsColors.primary,
                    ),
                    OpsStatusPill(
                      text: slot.subject,
                      color: StaffOpsColors.indigo,
                    ),
                    if (slot.isArrangement)
                      const OpsStatusPill(
                        text: 'Arrangement',
                        color: Color(0xFF7C3AED),
                      ),
                  ],
                ),
              ),
              OpsStatusPill(
                text: log != null ? 'Logged' : 'Pending',
                color: log != null
                    ? StaffOpsColors.emerald
                    : StaffOpsColors.amber,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            '${slot.startTime} - ${slot.endTime}'
            '${slot.room.isNotEmpty && slot.room != 'N/A' ? ' • Room ${slot.room}' : ''}'
            '${_isAudit && slot.teacherName.isNotEmpty ? ' • ${slot.teacherName}' : ''}'
            '${slot.coveringFor.isNotEmpty ? ' • For ${slot.coveringFor}' : ''}',
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: textMuted,
            ),
          ),
          const SizedBox(height: 10),
          if (log != null) ...[
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: inputBg,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (log.chapterName.isNotEmpty)
                    Text(
                      'CHAPTER: ${log.chapterName.toUpperCase()}',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                        color: textMuted,
                      ),
                    ),
                  Text(
                    log.topicTaught,
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w800,
                      color: textPrimary,
                    ),
                  ),
                  if (log.homeworkText.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      'HW: ${log.homeworkText}${log.homeworkSynced ? ' • Synced to Diary' : ''}',
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: StaffOpsColors.primary,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ] else
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(
                color: StaffOpsColors.amber.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(14),
              ),
              child: const Text(
                'No teaching log recorded for this period yet. Tap below to log — Class and Subject are pre-filled.',
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: StaffOpsColors.amber,
                ),
              ),
            ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              if (_isAudit && log != null)
                TextButton.icon(
                  onPressed: () => _verifyLog(log.id, !log.isVerified),
                  icon: Icon(
                    log.isVerified
                        ? Icons.verified_rounded
                        : Icons.check_circle_outline_rounded,
                    size: 16,
                  ),
                  label: Text(log.isVerified ? 'Verified' : 'Verify'),
                  style: TextButton.styleFrom(
                    foregroundColor: StaffOpsColors.emerald,
                  ),
                ),
              if (log != null)
                IconButton(
                  onPressed: () => _deleteLog(log.id),
                  icon: const Icon(
                    Icons.delete_outline_rounded,
                    color: StaffOpsColors.rose,
                    size: 19,
                  ),
                ),
              const SizedBox(width: 4),
              ElevatedButton.icon(
                onPressed: () => _openLogModal(slot: slot),
                icon: const Icon(Icons.edit_rounded, size: 15),
                label: Text(log != null
                    ? 'Edit Log'
                    : (_isAudit ? 'Fill Log' : 'Log Topic')),
                style: ElevatedButton.styleFrom(
                  backgroundColor: log != null
                      ? StaffOpsColors.primary.withValues(alpha: 0.18)
                      : StaffOpsColors.primaryDark,
                  foregroundColor:
                      log != null ? StaffOpsColors.primary : Colors.white,
                  elevation: 0,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 9,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _kpiMini(String label, String val, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: StaffOpsColors.cardOf(context),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: StaffOpsColors.borderOf(context)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label.toUpperCase(),
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                color: StaffOpsColors.textMutedOf(context),
              ),
            ),
            const SizedBox(height: 3),
            Text(
              val,
              style: TextStyle(
                fontSize: 21,
                fontWeight: FontWeight.w900,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _filterChip(String id, String label) {
    final active = _statusFilter == id;
    return GestureDetector(
      onTap: () => setState(() => _statusFilter = id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
        decoration: BoxDecoration(
          color:
              active ? StaffOpsColors.primary : StaffOpsColors.cardOf(context),
          borderRadius: BorderRadius.circular(13),
          border: Border.all(
            color: active
                ? StaffOpsColors.primary
                : StaffOpsColors.borderOf(context),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w800,
            color: active ? Colors.white : StaffOpsColors.textMutedOf(context),
          ),
        ),
      ),
    );
  }
}