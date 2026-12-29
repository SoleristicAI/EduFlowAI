import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../staff_ops/widgets/staff_ops_widgets.dart';

const List<String> _kWeekdays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

String _addMinutesToTime(String timeStr, int minsToAdd) {
  if (!timeStr.contains(':')) return '09:45 AM';
  final parts = timeStr.trim().toUpperCase().split(RegExp(r'\s+'));
  final hm = parts[0].split(':');
  int h = int.tryParse(hm[0]) ?? 9;
  final m = int.tryParse(hm[1]) ?? 0;
  final mod = parts.length > 1 ? parts[1] : 'AM';
  if (mod == 'PM' && h != 12) h += 12;
  if (mod == 'AM' && h == 12) h = 0;

  final total = (h * 60 + m + minsToAdd) % (24 * 60);
  final out24 = total ~/ 60;
  final outM = total % 60;
  final outMod = out24 >= 12 ? 'PM' : 'AM';
  int out12 = out24 % 12;
  if (out12 == 0) out12 = 12;

  return '${out12.toString().padLeft(2, '0')}:${outM.toString().padLeft(2, '0')} $outMod';
}

TimeOfDay _parseTimeOfDay(String timeStr) {
  if (!timeStr.contains(':')) return const TimeOfDay(hour: 9, minute: 0);
  final parts = timeStr.trim().toUpperCase().split(RegExp(r'\s+'));
  final hm = parts[0].split(':');
  int h = int.tryParse(hm[0]) ?? 9;
  final m = int.tryParse(hm[1]) ?? 0;
  final mod = parts.length > 1 ? parts[1] : 'AM';
  if (mod == 'PM' && h != 12) h += 12;
  if (mod == 'AM' && h == 12) h = 0;
  return TimeOfDay(hour: h.clamp(0, 23), minute: m.clamp(0, 59));
}

String _formatTimeOfDay(TimeOfDay tod) {
  final mod = tod.hour >= 12 ? 'PM' : 'AM';
  int h12 = tod.hour % 12;
  if (h12 == 0) h12 = 12;
  return '${h12.toString().padLeft(2, '0')}:${tod.minute.toString().padLeft(2, '0')} $mod';
}

class AdminTimetableScreen extends StatefulWidget {
  const AdminTimetableScreen({super.key});

  @override
  State<AdminTimetableScreen> createState() => _AdminTimetableScreenState();
}

class _AdminTimetableScreenState extends State<AdminTimetableScreen> {
  bool _loading = true;
  bool _saving = false;
  bool _loadingClassDay = false;

  List<String> _grades = [];
  List<String> _configuredGrades = [];
  List<Map<String, dynamic>> _teachers = [];

  String _selectedGrade = '';
  final List<String> _selectedDays = ['Monday'];
  int _slotDuration = 45;

  List<Map<String, dynamic>> _periods = [
    {
      'startTime': '09:00 AM',
      'endTime': '09:45 AM',
      'subject': '',
      'room': 'R-101',
      'teacherEmpId': '',
    },
  ];

  @override
  void initState() {
    super.initState();
    _init();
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

  Map<String, dynamic>? _findTeacher(String empId) {
    final clean = empId.trim();
    if (clean.isEmpty) return null;
    for (final t in _teachers) {
      if ((t['employeeId'] ?? '').toString().trim() == clean) return t;
    }
    return null;
  }

  String _teacherName(String empId) {
    if (empId == 'BREAK') return 'Recess / Break';
    final match = _findTeacher(empId);
    return match != null ? '${match['name']} ($empId)' : empId;
  }

  Future<void> _init() async {
    if (mounted) setState(() => _loading = true);
    try {
      final results = await Future.wait([
        ApiClient.dio.get('/timetable/meta/student-grades'),
        ApiClient.dio.get('/timetable/grades/list').catchError(
              (_) => Response(requestOptions: RequestOptions(), data: []),
            ),
        ApiClient.dio.get('/timetable/teachers-list'),
      ]);
      if (!mounted) return;
      setState(() {
        _grades = results[0].data is List
            ? (results[0].data as List).map((e) => e.toString()).toList()
            : [];
        _configuredGrades = results[1].data is List
            ? (results[1].data as List)
                .map((e) => e.toString().toUpperCase())
                .toList()
            : [];
        _teachers = results[2].data is List
            ? (results[2].data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load timetable studio', isError: true);
    }
  }

  Future<void> _loadExistingScheduleForGrade(
    String grade, {
    String? dayOverride,
  }) async {
    setState(() {
      _selectedGrade = grade;
      _loadingClassDay = true;
    });
    try {
      final res =
          await ApiClient.dio.get('/timetable/${Uri.encodeComponent(grade)}');
      final schedule = (res.data is Map && res.data['schedule'] is List)
          ? res.data['schedule'] as List
          : <dynamic>[];
      final targetDay = dayOverride ?? _selectedDays.first;

      Map? match;
      for (final d in schedule) {
        if (d is Map &&
            (d['day'] ?? '').toString().toLowerCase() ==
                targetDay.toLowerCase()) {
          match = d;
          break;
        }
      }

      if (!mounted) return;
      if (match != null &&
          match['periods'] is List &&
          (match['periods'] as List).isNotEmpty) {
        setState(() {
          _periods = (match!['periods'] as List)
              .whereType()
              .map((p) => <String, dynamic>{
                    'startTime': (p['startTime'] ?? '09:00 AM').toString(),
                    'endTime': (p['endTime'] ?? '09:45 AM').toString(),
                    'subject': (p['subject'] ?? '').toString(),
                    'room': (p['room'] ?? 'N/A').toString(),
                    'teacherEmpId': (p['teacherEmpId'] ?? '').toString(),
                  })
              .toList();
          _loadingClassDay = false;
        });
      } else {
        setState(() {
          _periods = [
            {
              'startTime': '09:00 AM',
              'endTime': _addMinutesToTime('09:00 AM', _slotDuration),
              'subject': '',
              'room': 'R-101',
              'teacherEmpId': '',
            },
          ];
          _loadingClassDay = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingClassDay = false);
    }
  }

  void _addSlot({bool isBreak = false}) {
    final last = _periods.isNotEmpty ? _periods.last : null;
    final nextStart = (last?['endTime'] ?? '09:00 AM').toString();
    final nextEnd = _addMinutesToTime(nextStart, isBreak ? 20 : _slotDuration);
    final lastRoom = (last?['room'] ?? 'R-101').toString();

    setState(() {
      _periods.add(
        isBreak
            ? {
                'startTime': nextStart,
                'endTime': nextEnd,
                'subject': 'BREAK',
                'room': 'N/A',
                'teacherEmpId': 'BREAK',
              }
            : {
                'startTime': nextStart,
                'endTime': nextEnd,
                'subject': '',
                'room':
                    lastRoom == 'N/A' || lastRoom.isEmpty ? 'R-101' : lastRoom,
                'teacherEmpId': '',
              },
      );
    });
  }

  Future<Map<String, dynamic>> _fetchLiveResources(
    String startTime,
    String endTime,
  ) async {
    if (_selectedGrade.isEmpty) {
      return {
        'teacherStatuses': <String, dynamic>{},
        'occupiedRooms': <String>[]
      };
    }
    try {
      final res = await ApiClient.dio.post(
        '/timetable/meta/available-resources',
        data: {
          'day': _selectedDays.first,
          'startTime': startTime,
          'endTime': endTime,
          'excludeGrade': _selectedGrade,
        },
      );
      if (res.data is Map) {
        final d = res.data as Map;
        return {
          'teacherStatuses': d['teacherStatuses'] is Map
              ? Map<String, dynamic>.from(d['teacherStatuses'] as Map)
              : <String, dynamic>{},
          'occupiedRooms': d['occupiedRooms'] is List
              ? (d['occupiedRooms'] as List)
                  .map((r) => r.toString().trim().toUpperCase())
                  .toList()
              : <String>[],
        };
      }
    } catch (_) {}
    return {
      'teacherStatuses': <String, dynamic>{},
      'occupiedRooms': <String>[]
    };
  }

  Future<void> _openSlotEditor(int index) async {
    final slot = Map<String, dynamic>.from(_periods[index]);
    final isBreak =
        slot['teacherEmpId'] == 'BREAK' || slot['subject'] == 'BREAK';

    Map<String, dynamic> teacherStatuses = {};
    List<String> occupiedRooms = [];

    if (!isBreak) {
      final res = await _fetchLiveResources(
        slot['startTime'].toString(),
        slot['endTime'].toString(),
      );
      teacherStatuses = res['teacherStatuses'] as Map<String, dynamic>;
      occupiedRooms = res['occupiedRooms'] as List<String>;
    }

    if (!mounted) return;
    final startCtrl = TextEditingController(text: slot['startTime'].toString());
    final endCtrl = TextEditingController(text: slot['endTime'].toString());
    final roomCtrl = TextEditingController(text: slot['room'].toString());
    final subjectCtrl = TextEditingController(text: slot['subject'].toString());
    String selectedEmp = slot['teacherEmpId'].toString();

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: StaffOpsColors.cardOf(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            final cardBg = StaffOpsColors.cardOf(ctx);
            final inputBg = StaffOpsColors.inputBgOf(ctx);
            final borderCol = StaffOpsColors.borderOf(ctx);
            final textPrimary = StaffOpsColors.textDarkOf(ctx);

            final validEmpIds = _teachers
                .map((t) => (t['employeeId'] ?? '').toString().trim())
                .where((id) => id.isNotEmpty)
                .toSet();
            final String? safeSelectedEmp =
                validEmpIds.contains(selectedEmp) ? selectedEmp : null;

            final matchedTeacher = _findTeacher(selectedEmp);
            final List<String> teacherSubs = matchedTeacher?['subjects'] is List
                ? (matchedTeacher!['subjects'] as List)
                    .map((e) => e.toString())
                    .where((s) => s.trim().isNotEmpty)
                    .toList()
                : [];

            final currentRoom = roomCtrl.text.trim().toUpperCase();
            final isRoomBusy = currentRoom.isNotEmpty &&
                currentRoom != 'N/A' &&
                occupiedRooms.contains(currentRoom);

            InputDecoration dec(String lbl, {Widget? suffix, bool errorBorder = false}) =>
                InputDecoration(
                  labelText: lbl,
                  suffixIcon: suffix,
                  filled: true,
                  fillColor: inputBg,
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: BorderSide(
                      color: errorBorder ? StaffOpsColors.rose : borderCol,
                      width: errorBorder ? 1.6 : 1,
                    ),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: BorderSide(
                      color: errorBorder ? StaffOpsColors.rose : borderCol,
                      width: errorBorder ? 1.6 : 1,
                    ),
                  ),
                );

            Future<void> pickSlotTime(bool isStart) async {
              final ctrl = isStart ? startCtrl : endCtrl;
              final picked = await showTimePicker(
                context: ctx,
                initialTime: _parseTimeOfDay(ctrl.text),
              );
              if (picked == null) return;
              final formatted = _formatTimeOfDay(picked);
              setSheetState(() {
                ctrl.text = formatted;
                if (isStart) {
                  endCtrl.text = _addMinutesToTime(
                    formatted,
                    isBreak ? 20 : _slotDuration,
                  );
                }
              });
              if (!isBreak) {
                final fresh = await _fetchLiveResources(
                  startCtrl.text.trim(),
                  endCtrl.text.trim(),
                );
                if (ctx.mounted) {
                  setSheetState(() {
                    teacherStatuses =
                        fresh['teacherStatuses'] as Map<String, dynamic>;
                    occupiedRooms = fresh['occupiedRooms'] as List<String>;
                  });
                }
              }
            }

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
                    Text(
                      isBreak
                          ? 'Edit Recess / Break'
                          : 'Edit Period P${index + 1}',
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: startCtrl,
                            readOnly: true,
                            style: TextStyle(color: textPrimary),
                            onTap: () => pickSlotTime(true),
                            decoration: dec(
                              'Start Time',
                              suffix: const Icon(Icons.access_time_rounded,
                                  size: 18),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TextField(
                            controller: endCtrl,
                            readOnly: true,
                            style: TextStyle(color: textPrimary),
                            onTap: () => pickSlotTime(false),
                            decoration: dec(
                              'End Time',
                              suffix: const Icon(Icons.access_time_rounded,
                                  size: 18),
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (!isBreak) ...[
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        value: safeSelectedEmp,
                        dropdownColor: cardBg,
                        isExpanded: true,
                        decoration: dec('Faculty (Live Free/Busy)'),
                        items: _teachers.map((t) {
                          final empId =
                              (t['employeeId'] ?? '').toString().trim();
                          final status =
                              (teacherStatuses[empId] ?? 'Free').toString();
                          return DropdownMenuItem(
                            value: empId,
                            child: Text(
                              '${t['name']} ($empId) • $status',
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: status == 'Free'
                                    ? textPrimary
                                    : StaffOpsColors.rose,
                                fontWeight: FontWeight.w700,
                                fontSize: 12.5,
                              ),
                            ),
                          );
                        }).toList(),
                        onChanged: (v) {
                          setSheetState(() {
                            selectedEmp = v ?? '';
                            final t = _findTeacher(selectedEmp);
                            final subs = t?['subjects'] is List
                                ? (t!['subjects'] as List)
                                : [];
                            if (subs.isNotEmpty) {
                              subjectCtrl.text = subs.first.toString();
                            }
                          });
                        },
                      ),
                      if (teacherSubs.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: teacherSubs
                              .map((sub) => ActionChip(
                                    label: Text(sub),
                                    onPressed: () => setSheetState(
                                      () => subjectCtrl.text = sub,
                                    ),
                                  ))
                              .toList(),
                        ),
                      ],
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            flex: 2,
                            child: TextField(
                              controller: subjectCtrl,
                              style: TextStyle(color: textPrimary),
                              textCapitalization: TextCapitalization.characters,
                              decoration: dec('Subject *'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextField(
                              controller: roomCtrl,
                              style: TextStyle(color: textPrimary),
                              textCapitalization: TextCapitalization.characters,
                              onChanged: (_) => setSheetState(() {}),
                              decoration: dec('Room', errorBorder: isRoomBusy),
                            ),
                          ),
                        ],
                      ),
                      if (isRoomBusy)
                        const Padding(
                          padding: EdgeInsets.only(top: 6),
                          child: Text(
                            'Warning: This room is occupied by another class in this slot.',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: StaffOpsColors.rose,
                            ),
                          ),
                        ),
                    ],
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: () {
                          setState(() {
                            _periods[index] = {
                              'startTime': startCtrl.text.trim().toUpperCase(),
                              'endTime': endCtrl.text.trim().toUpperCase(),
                              'subject': isBreak
                                  ? 'BREAK'
                                  : subjectCtrl.text.trim().toUpperCase(),
                              'room': isBreak
                                  ? 'N/A'
                                  : (roomCtrl.text.trim().isEmpty
                                      ? 'N/A'
                                      : roomCtrl.text.trim().toUpperCase()),
                              'teacherEmpId': isBreak ? 'BREAK' : selectedEmp,
                            };
                          });
                          Navigator.pop(sheetCtx);
                        },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: StaffOpsColors.primaryDark,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 13),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        child: const Text('Apply Slot'),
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

    startCtrl.dispose();
    endCtrl.dispose();
    roomCtrl.dispose();
    subjectCtrl.dispose();
  }

  Future<void> _publishSchedule() async {
    if (_selectedGrade.isEmpty) {
      _snack('Select a class first.', isError: true);
      return;
    }
    if (_periods.isEmpty) {
      _snack('Add at least one period slot.', isError: true);
      return;
    }
    final incomplete = _periods.any((p) =>
        (p['startTime'] ?? '').toString().isEmpty ||
        (p['endTime'] ?? '').toString().isEmpty ||
        (p['subject'] ?? '').toString().isEmpty ||
        (p['teacherEmpId'] ?? '').toString().isEmpty);
    if (incomplete) {
      _snack('Fill Time, Faculty, and Subject for every period slot.',
          isError: true);
      return;
    }

    setState(() => _saving = true);
    try {
      final res = await ApiClient.dio.post(
        '/timetable/upload-multi-day',
        data: {
          'grade': _selectedGrade.toUpperCase(),
          'days': _selectedDays,
          'periods': _periods,
        },
      );
      if (!mounted) return;
      _snack((res.data?['message'] ?? 'Timetable published!').toString());
      if (!_configuredGrades.contains(_selectedGrade.toUpperCase())) {
        setState(() => _configuredGrades.add(_selectedGrade.toUpperCase()));
      }
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Conflict detected')
          : 'Failed to save timetable';
      _snack(msg, isError: true);
    } catch (_) {
      _snack('Failed to publish timetable', isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = StaffOpsColors.isDark(context);
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Timetable Studio',
            subtitle: 'Multi-day Class Builder with Live Overlap Guard',
            onBack: () => Navigator.of(context).pop(),
            actions: [
              ElevatedButton(
                onPressed: _saving ? null : _publishSchedule,
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: StaffOpsColors.primaryDark,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(13),
                  ),
                ),
                child: Text(
                  _saving ? '...' : 'Publish (${_selectedDays.length}d)',
                  style: const TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 11.5,
                  ),
                ),
              ),
            ],
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 40),
                    children: [
                      // 1. CLASS & DAYS SELECTOR
                      Container(
                        padding: const EdgeInsets.all(15),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(22),
                          border: Border.all(color: borderCol),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '1. SELECT TARGET CLASS',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w900,
                                color: textMuted,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: _grades.map((g) {
                                final active = _selectedGrade == g;
                                final hasTT =
                                    _configuredGrades.contains(g.toUpperCase());
                                return ChoiceChip(
                                  label: Text('$g${hasTT ? ' ✓' : ''}'),
                                  selected: active,
                                  onSelected: (_) =>
                                      _loadExistingScheduleForGrade(g),
                                );
                              }).toList(),
                            ),
                            Divider(height: 22, color: borderCol),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  '2. APPLY TO DAYS',
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w900,
                                    color: textMuted,
                                  ),
                                ),
                                Row(
                                  children: [
                                    TextButton(
                                      onPressed: () => setState(() {
                                        _selectedDays
                                          ..clear()
                                          ..addAll(_kWeekdays.take(5));
                                      }),
                                      child: const Text('Mon–Fri'),
                                    ),
                                    TextButton(
                                      onPressed: () => setState(() {
                                        _selectedDays
                                          ..clear()
                                          ..addAll(_kWeekdays);
                                      }),
                                      child: const Text('All 6'),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: _kWeekdays.map((d) {
                                final active = _selectedDays.contains(d);
                                return FilterChip(
                                  label: Text(d.substring(0, 3)),
                                  selected: active,
                                  onSelected: (_) {
                                    setState(() {
                                      if (active && _selectedDays.length > 1) {
                                        _selectedDays.remove(d);
                                      } else if (!active) {
                                        _selectedDays.add(d);
                                      }
                                    });
                                  },
                                );
                              }).toList(),
                            ),
                            if (_selectedGrade.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Align(
                                alignment: Alignment.centerRight,
                                child: TextButton.icon(
                                  onPressed: () => _loadExistingScheduleForGrade(
                                    _selectedGrade,
                                    dayOverride: _selectedDays.first,
                                  ),
                                  icon: const Icon(Icons.download_rounded,
                                      size: 16),
                                  label: Text(
                                    'Load Saved ${_selectedDays.first}',
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                            const SizedBox(height: 6),
                            Row(
                              children: [
                                Text(
                                  'Slot Length:',
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w800,
                                    color: textMuted,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                ...[35, 40, 45, 60].map((m) {
                                  final active = _slotDuration == m;
                                  return Padding(
                                    padding: const EdgeInsets.only(right: 6),
                                    child: ChoiceChip(
                                      label: Text('${m}m'),
                                      selected: active,
                                      onSelected: (_) =>
                                          setState(() => _slotDuration = m),
                                    ),
                                  );
                                }),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),

                      // 2. PERIOD CHAIN
                      if (_selectedGrade.isEmpty)
                        const OpsEmptyState(
                          icon: Icons.table_chart_outlined,
                          title: 'Choose a Class Above',
                          message:
                              'Select any class to load its existing schedule or build new periods.',
                        )
                      else if (_loadingClassDay)
                        const Padding(
                          padding: EdgeInsets.all(36),
                          child: Center(child: CircularProgressIndicator()),
                        )
                      else ...[
                        Row(
                          children: [
                            Expanded(
                              child: ElevatedButton.icon(
                                onPressed: () => _addSlot(isBreak: false),
                                icon: const Icon(Icons.add_rounded, size: 17),
                                label: const Text('Add Period'),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: StaffOpsColors.primaryDark,
                                  foregroundColor: Colors.white,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: () => _addSlot(isBreak: true),
                                icon:
                                    const Icon(Icons.coffee_rounded, size: 17),
                                label: const Text('Add Break'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        ...List.generate(_periods.length, (idx) {
                          final p = _periods[idx];
                          final isBreak = p['teacherEmpId'] == 'BREAK' ||
                              p['subject'] == 'BREAK';
                          final emp = (p['teacherEmpId'] ?? '').toString();
                          final sub = (p['subject'] ?? '').toString();

                          return InkWell(
                            onTap: () => _openSlotEditor(idx),
                            borderRadius: BorderRadius.circular(18),
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: isBreak
                                    ? StaffOpsColors.amber
                                        .withValues(alpha: isDark ? 0.18 : 0.1)
                                    : cardBg,
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(
                                  color: isBreak
                                      ? StaffOpsColors.amber
                                          .withValues(alpha: 0.45)
                                      : borderCol,
                                ),
                              ),
                              child: Row(
                                children: [
                                  OpsStatusPill(
                                    text: isBreak ? 'BRK' : 'P${idx + 1}',
                                    color: isBreak
                                        ? StaffOpsColors.amber
                                        : StaffOpsColors.primary,
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          '${p['startTime']} - ${p['endTime']}',
                                          style: const TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w900,
                                            color: StaffOpsColors.primary,
                                          ),
                                        ),
                                        Text(
                                          isBreak
                                              ? 'Scheduled Recess / Break'
                                              : '${sub.isEmpty ? 'Tap to assign subject' : sub} • ${emp.isEmpty ? 'Select Teacher' : _teacherName(emp)}',
                                          style: TextStyle(
                                            fontSize: 12.5,
                                            fontWeight: FontWeight.w800,
                                            color: textPrimary,
                                          ),
                                        ),
                                        if (!isBreak)
                                          Text(
                                            'Room: ${p['room'] ?? 'N/A'} • Tap to edit',
                                            style: TextStyle(
                                              fontSize: 11,
                                              color: textMuted,
                                            ),
                                          ),
                                      ],
                                    ),
                                  ),
                                  IconButton(
                                    onPressed: () =>
                                        setState(() => _periods.removeAt(idx)),
                                    icon: const Icon(
                                      Icons.delete_outline_rounded,
                                      color: StaffOpsColors.rose,
                                      size: 20,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        }),
                      ],
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}