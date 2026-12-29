import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/network/api_client.dart';
import '../widgets/staff_ops_widgets.dart';

const List<String> _kPlanTypes = [
  'New Topic',
  'Exercise / Practice',
  'Revision',
  'Class Test',
  'Lab / Activity',
  'Doubt Clearing',
];

const List<String> _kCustomScopes = [
  'Daily',
  'Weekly',
  'Monthly',
  'Unit / Chapter',
  'Exam Prep',
  'General',
];

const List<Map<String, String>> _kQuickPresets = [
  {
    'label': 'Exercise',
    'type': 'Exercise / Practice',
    'topic': 'Solve Textbook Exercise Questions & Numericals',
    'hw': 'Complete remaining exercise questions in fair notebook',
  },
  {
    'label': 'Revision',
    'type': 'Revision',
    'topic': 'Full Chapter Quick Revision & Important Q&A',
    'hw': 'Revise chapter notes for upcoming test',
  },
  {
    'label': 'Class Test',
    'type': 'Class Test',
    'topic': 'Short Written / Oral Assessment of Completed Unit',
    'hw': 'Prepare next chapter reading',
  },
  {
    'label': 'Doubts',
    'type': 'Doubt Clearing',
    'topic': 'Notebook Checking & Student Doubt Resolution',
    'hw': 'Complete pending classwork & corrections',
  },
];

class TeachingPlannerScreen extends StatefulWidget {
  final String mode; // 'manage' | 'teacher'
  const TeachingPlannerScreen({super.key, this.mode = 'manage'});

  @override
  State<TeachingPlannerScreen> createState() => _TeachingPlannerScreenState();
}

class _TeachingPlannerScreenState extends State<TeachingPlannerScreen> {
  bool get _isManage => widget.mode == 'manage';

  // 'periods' | 'custom'
  String _mainTab = 'periods';

  // Tab 1: Daily Period Planner
  DateTime _selectedDate = DateTime.now();
  bool _loading = true;
  bool _copying = false;
  String? _busyPlanId;

  String _dayName = '';
  Map<String, dynamic> _summary = {};
  List<Map<String, dynamic>> _slots = [];
  List<String> _grades = [];
  List<Map<String, dynamic>> _teachers = [];

  String _gradeFilter = '';
  String _teacherFilter = '';
  String _statusFilter = 'ALL'; // ALL | UNPLANNED | PLANNED | COMPLETED

  // Tab 2: Custom Teacher Plans & PDFs
  bool _customLoading = true;
  List<Map<String, dynamic>> _customPlans = [];
  String _customTeacherFilter = '';
  String _customScopeFilter = 'ALL';

  String get _dateStr => DateFormat('yyyy-MM-dd').format(_selectedDate);
  String get _todayStr => DateFormat('yyyy-MM-dd').format(DateTime.now());

  @override
  void initState() {
    super.initState();
    _fetchPeriodData();
    _fetchCustomPlans();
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

  // ==================== TAB 1 FETCH ====================
  Future<void> _fetchPeriodData() async {
    if (mounted) setState(() => _loading = true);
    try {
      if (_isManage) {
        final q = <String, dynamic>{'date': _dateStr};
        if (_gradeFilter.isNotEmpty) q['grade'] = _gradeFilter;
        if (_teacherFilter.isNotEmpty) q['teacherId'] = _teacherFilter;
        final res = await ApiClient.dio
            .get('/teaching-plans/board', queryParameters: q);
        final d = res.data is Map
            ? Map<String, dynamic>.from(res.data as Map)
            : <String, dynamic>{};
        if (!mounted) return;
        setState(() {
          _dayName = (d['dayName'] ?? '').toString();
          _summary = d['summary'] is Map
              ? Map<String, dynamic>.from(d['summary'] as Map)
              : {};
          _slots = d['slots'] is List
              ? (d['slots'] as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : [];
          _grades = d['grades'] is List
              ? (d['grades'] as List).map((e) => e.toString()).toList()
              : [];
          _teachers = d['teachers'] is List
              ? (d['teachers'] as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : [];
          _loading = false;
        });
      } else {
        final res =
            await ApiClient.dio.get('/teaching-plans/my-plans?date=$_dateStr');
        final d = res.data is Map
            ? Map<String, dynamic>.from(res.data as Map)
            : <String, dynamic>{};
        if (!mounted) return;
        setState(() {
          _dayName = (d['dayName'] ?? '').toString();
          _summary = d['summary'] is Map
              ? Map<String, dynamic>.from(d['summary'] as Map)
              : {};
          _slots = d['periods'] is List
              ? (d['periods'] as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : [];
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load teaching planner', isError: true);
    }
  }

  // ==================== TAB 2 FETCH ====================
  Future<void> _fetchCustomPlans() async {
    if (mounted) setState(() => _customLoading = true);
    try {
      if (_isManage) {
        final q = <String, dynamic>{};
        if (_customTeacherFilter.isNotEmpty) {
          q['teacherId'] = _customTeacherFilter;
        }
        if (_customScopeFilter != 'ALL') {
          q['scope'] = _customScopeFilter;
        }
        final res = await ApiClient.dio
            .get('/teaching-plans/custom/list', queryParameters: q);
        final d = res.data is Map
            ? Map<String, dynamic>.from(res.data as Map)
            : <String, dynamic>{};
        if (!mounted) return;
        setState(() {
          _customPlans = d['plans'] is List
              ? (d['plans'] as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : [];
          if (_teachers.isEmpty && d['teachers'] is List) {
            _teachers = (d['teachers'] as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList();
          }
          if (_grades.isEmpty && d['grades'] is List) {
            _grades = (d['grades'] as List).map((e) => e.toString()).toList();
          }
          _customLoading = false;
        });
      } else {
        final res = await ApiClient.dio.get('/teaching-plans/custom/my');
        final d = res.data is Map
            ? Map<String, dynamic>.from(res.data as Map)
            : <String, dynamic>{};
        if (!mounted) return;
        setState(() {
          _customPlans = d['plans'] is List
              ? (d['plans'] as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : [];
          _customLoading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _customLoading = false);
      _snack('Failed to load teacher plans & PDFs', isError: true);
    }
  }

  void _shiftDate(int delta) {
    setState(() => _selectedDate = _selectedDate.add(Duration(days: delta)));
    _fetchPeriodData();
  }

  Future<void> _copyPreviousDay() async {
    setState(() => _copying = true);
    try {
      final res = await ApiClient.dio.post(
        '/teaching-plans/copy-previous',
        data: {'targetDate': _dateStr, 'gradeFilter': _gradeFilter},
      );
      _snack((res.data?['message'] ?? 'Copied previous day plans!').toString());
      await _fetchPeriodData();
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Copy failed')
          : 'Copy failed';
      _snack(msg, isError: true);
    } finally {
      if (mounted) setState(() => _copying = false);
    }
  }

  Future<void> _deletePeriodPlan(String planId) async {
    try {
      await ApiClient.dio.delete('/teaching-plans/$planId');
      _snack('Plan removed');
      _fetchPeriodData();
    } catch (_) {
      _snack('Failed to remove plan', isError: true);
    }
  }

  Future<void> _togglePeriodComplete(String planId, bool markDone) async {
    setState(() => _busyPlanId = planId);
    try {
      final res = await ApiClient.dio.put(
        '/teaching-plans/complete/$planId',
        data: {
          'status': markDone ? 'Completed' : 'Assigned',
          'syncToTeachingLog': markDone,
        },
      );
      _snack((res.data?['message'] ?? 'Updated!').toString());
      await _fetchPeriodData();
    } catch (_) {
      _snack('Failed to update status', isError: true);
    } finally {
      if (mounted) setState(() => _busyPlanId = null);
    }
  }

  Future<void> _deleteCustomPlan(String id) async {
    try {
      await ApiClient.dio.delete('/teaching-plans/custom/$id');
      _snack('Custom plan deleted');
      _fetchCustomPlans();
    } catch (_) {
      _snack('Delete failed', isError: true);
    }
  }

  Future<void> _toggleCustomComplete(String id, bool markDone) async {
    setState(() => _busyPlanId = id);
    try {
      final res = await ApiClient.dio.put(
        '/teaching-plans/custom/status/$id',
        data: {'status': markDone ? 'Completed' : 'Assigned'},
      );
      _snack((res.data?['message'] ?? 'Status updated!').toString());
      await _fetchCustomPlans();
    } catch (_) {
      _snack('Failed to update status', isError: true);
    } finally {
      if (mounted) setState(() => _busyPlanId = null);
    }
  }

  Future<void> _openAttachmentUrl(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl.trim());
    if (uri == null) {
      _snack('Invalid attachment link', isError: true);
      return;
    }
    try {
      final launched =
          await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!launched) {
        _snack('Could not open file', isError: true);
      }
    } catch (_) {
      _snack('Could not open file', isError: true);
    }
  }

  // ==================== MODAL 1: ASSIGN PERIOD PLAN ====================
  void _openAssignSheet(Map<String, dynamic> slot, {bool useLast = false}) {
    final Map<String, dynamic>? existing = slot['plan'] is Map
        ? Map<String, dynamic>.from(slot['plan'] as Map)
        : null;
    final Map<String, dynamic>? hint = slot['lastHint'] is Map
        ? Map<String, dynamic>.from(slot['lastHint'] as Map)
        : null;

    String planType =
        (existing != null ? existing['planType'] ?? 'New Topic' : 'New Topic')
            .toString();
    if (!_kPlanTypes.contains(planType)) planType = 'New Topic';

    String initChapter = '';
    if (existing != null && existing['chapterName'] != null) {
      initChapter = existing['chapterName'].toString();
    } else if (useLast && hint != null && hint['chapterName'] != null) {
      initChapter = hint['chapterName'].toString();
    }

    String initTopic = '';
    if (existing != null && existing['targetTopic'] != null) {
      initTopic = existing['targetTopic'].toString();
    } else if (useLast && hint != null && hint['topic'] != null) {
      initTopic = hint['topic'].toString();
    }

    final String initInst =
        (existing != null ? existing['instructions'] ?? '' : '').toString();
    final String initHw =
        (existing != null ? existing['homeworkSuggestion'] ?? '' : '')
            .toString();

    final chapterCtrl = TextEditingController(text: initChapter);
    final topicCtrl = TextEditingController(text: initTopic);
    final instCtrl = TextEditingController(text: initInst);
    final hwCtrl = TextEditingController(text: initHw);
    bool saving = false;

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
            final inputBg = StaffOpsColors.inputBgOf(ctx);
            final borderCol = StaffOpsColors.borderOf(ctx);
            final textPrimary = StaffOpsColors.textDarkOf(ctx);
            final textMuted = StaffOpsColors.textMutedOf(ctx);

            InputDecoration dec(String lbl, {String? hintTxt}) =>
                InputDecoration(
                  labelText: lbl,
                  hintText: hintTxt,
                  filled: true,
                  fillColor: inputBg,
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: BorderSide(color: borderCol),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: BorderSide(color: borderCol),
                  ),
                );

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
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Class ${slot['grade']} • ${slot['subject']}',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w900,
                                  color: textPrimary,
                                ),
                              ),
                              Text(
                                'P${slot['periodIndex']} (${slot['startTime']}) • ${slot['teacherName']}',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                  color: textMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: () => Navigator.pop(sheetCtx),
                          icon: Icon(Icons.close_rounded, color: textPrimary),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      '1-TAP QUICK PRESETS',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: textMuted,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        if (hint != null)
                          ActionChip(
                            label: const Text('✨ Continue Last'),
                            onPressed: () {
                              setSheetState(() {
                                final ch =
                                    (hint['chapterName'] ?? '').toString();
                                if (ch.isNotEmpty) chapterCtrl.text = ch;
                                topicCtrl.text =
                                    'Continue: ${hint['topic'] ?? ''}';
                              });
                            },
                          ),
                        ..._kQuickPresets.map(
                          (pr) => ActionChip(
                            label: Text(pr['label'] ?? ''),
                            onPressed: () {
                              setSheetState(() {
                                planType = pr['type'] ?? 'New Topic';
                                topicCtrl.text = pr['topic'] ?? '';
                                hwCtrl.text = pr['hw'] ?? '';
                              });
                            },
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: _kPlanTypes.map((t) {
                          return Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              label: Text(t),
                              selected: planType == t,
                              onSelected: (_) =>
                                  setSheetState(() => planType = t),
                            ),
                          );
                        }).toList(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: chapterCtrl,
                      style: TextStyle(color: textPrimary),
                      decoration: dec('Chapter / Unit (Optional)'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: topicCtrl,
                      maxLines: 2,
                      style: TextStyle(color: textPrimary),
                      decoration: dec(
                        'What to teach today? *',
                        hintTxt: 'Enter target topic or pick a preset above...',
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: instCtrl,
                      style: TextStyle(color: textPrimary),
                      decoration: dec('Special Instructions (Optional)'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: hwCtrl,
                      style: TextStyle(color: textPrimary),
                      decoration: dec('Suggested Homework (Optional)'),
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: saving
                            ? null
                            : () async {
                                if (topicCtrl.text.trim().isEmpty) {
                                  _snack('Target Topic is required.',
                                      isError: true);
                                  return;
                                }
                                setSheetState(() => saving = true);
                                try {
                                  final res = await ApiClient.dio.post(
                                    '/teaching-plans/assign',
                                    data: {
                                      'date': _dateStr,
                                      'grade': slot['grade'],
                                      'subject': slot['subject'],
                                      'periodIndex': slot['periodIndex'],
                                      'startTime': slot['startTime'],
                                      'endTime': slot['endTime'],
                                      'room': slot['room'],
                                      'teacherId': slot['teacherId'],
                                      'planType': planType,
                                      'chapterName': chapterCtrl.text.trim(),
                                      'targetTopic': topicCtrl.text.trim(),
                                      'instructions': instCtrl.text.trim(),
                                      'homeworkSuggestion': hwCtrl.text.trim(),
                                    },
                                  );
                                  if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                  _snack((res.data?['message'] ??
                                          'Plan assigned!')
                                      .toString());
                                  _fetchPeriodData();
                                } catch (_) {
                                  setSheetState(() => saving = false);
                                  _snack('Failed to save plan', isError: true);
                                }
                              },
                        icon: const Icon(Icons.check_rounded, size: 18),
                        label:
                            Text(saving ? 'Saving...' : 'Save Teaching Plan'),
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

  // ==================== MODAL 2: SEND CUSTOM PLAN / UPLOAD PDF ====================
  void _openCreateCustomPlanSheet() {
    final Set<String> pickedTeachers = {};
    String scope = 'Weekly';
    final titleCtrl = TextEditingController();
    final gradeCtrl = TextEditingController();
    final subjectCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    DateTime? validFrom = DateTime.now();
    DateTime? validTo;
    XFile? pickedFile;
    int pickedFileSize = 0;
    bool uploading = false;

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
            final inputBg = StaffOpsColors.inputBgOf(ctx);
            final borderCol = StaffOpsColors.borderOf(ctx);
            final textPrimary = StaffOpsColors.textDarkOf(ctx);
            final textMuted = StaffOpsColors.textMutedOf(ctx);

            InputDecoration dec(String lbl, {String? hintTxt}) =>
                InputDecoration(
                  labelText: lbl,
                  hintText: hintTxt,
                  filled: true,
                  fillColor: inputBg,
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: BorderSide(color: borderCol),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: BorderSide(color: borderCol),
                  ),
                );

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
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Send Teacher Plan / PDF',
                                style: TextStyle(
                                  fontSize: 16.5,
                                  fontWeight: FontWeight.w900,
                                  color: textPrimary,
                                ),
                              ),
                              Text(
                                'Write free-form plan &/or attach PDF/Image (Max 15MB)',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: textMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed:
                              uploading ? null : () => Navigator.pop(sheetCtx),
                          icon: Icon(Icons.close_rounded, color: textPrimary),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'SELECT TEACHER(S) * (${pickedTeachers.length})',
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w900,
                            color: textMuted,
                          ),
                        ),
                        TextButton(
                          onPressed: () {
                            setSheetState(() {
                              if (pickedTeachers.length == _teachers.length) {
                                pickedTeachers.clear();
                              } else {
                                pickedTeachers
                                  ..clear()
                                  ..addAll(_teachers
                                      .map((t) => (t['_id'] ?? '').toString())
                                      .where((id) => id.isNotEmpty));
                              }
                            });
                          },
                          child: Text(
                            pickedTeachers.length == _teachers.length
                                ? 'Clear All'
                                : 'Select All',
                          ),
                        ),
                      ],
                    ),
                    Container(
                      width: double.infinity,
                      constraints: const BoxConstraints(maxHeight: 120),
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: inputBg,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: borderCol),
                      ),
                      child: SingleChildScrollView(
                        child: Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: _teachers.map((t) {
                            final tid = (t['_id'] ?? '').toString();
                            final sel = pickedTeachers.contains(tid);
                            return FilterChip(
                              label: Text(
                                '${t['name'] ?? 'Staff'}',
                                style: const TextStyle(fontSize: 11.5),
                              ),
                              selected: sel,
                              onSelected: (_) {
                                setSheetState(() {
                                  if (sel) {
                                    pickedTeachers.remove(tid);
                                  } else {
                                    pickedTeachers.add(tid);
                                  }
                                });
                              },
                            );
                          }).toList(),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: _kCustomScopes.map((sc) {
                          return Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              label: Text(sc),
                              selected: scope == sc,
                              onSelected: (_) =>
                                  setSheetState(() => scope = sc),
                            ),
                          );
                        }).toList(),
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: titleCtrl,
                      style: TextStyle(color: textPrimary),
                      decoration: dec(
                        'Plan Title *',
                        hintTxt: 'e.g. January Maths Planner / Revision PDF',
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: gradeCtrl,
                            style: TextStyle(color: textPrimary),
                            decoration: dec('Class (Optional)'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TextField(
                            controller: subjectCtrl,
                            style: TextStyle(color: textPrimary),
                            decoration: dec('Subject (Optional)'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final p = await showDatePicker(
                                context: ctx,
                                initialDate: validFrom ?? DateTime.now(),
                                firstDate: DateTime(2024),
                                lastDate: DateTime(2030),
                              );
                              if (p != null) {
                                setSheetState(() => validFrom = p);
                              }
                            },
                            icon: const Icon(Icons.date_range, size: 15),
                            label: Text(
                              validFrom == null
                                  ? 'From Date'
                                  : 'From: ${DateFormat('dd MMM').format(validFrom!)}',
                              style: const TextStyle(fontSize: 11.5),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final p = await showDatePicker(
                                context: ctx,
                                initialDate: validTo ??
                                    validFrom ??
                                    DateTime.now(),
                                firstDate: validFrom ?? DateTime(2024),
                                lastDate: DateTime(2030),
                              );
                              if (p != null) {
                                setSheetState(() => validTo = p);
                              }
                            },
                            icon: const Icon(Icons.date_range, size: 15),
                            label: Text(
                              validTo == null
                                  ? 'To Date (Opt)'
                                  : 'To: ${DateFormat('dd MMM').format(validTo!)}',
                              style: const TextStyle(fontSize: 11.5),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: descCtrl,
                      maxLines: 4,
                      style: TextStyle(color: textPrimary),
                      decoration: dec(
                        'Detailed Plan / Instructions (Optional if PDF attached)',
                        hintTxt: 'Write topics, syllabus targets, notes...',
                      ),
                    ),
                    const SizedBox(height: 10),
                    InkWell(
                      onTap: uploading
                          ? null
                          : () async {
                              const typeGroup = XTypeGroup(
                                label: 'Documents & Images',
                                extensions: [
                                  'pdf',
                                  'doc',
                                  'docx',
                                  'jpg',
                                  'jpeg',
                                  'png',
                                  'webp',
                                ],
                              );
                              final XFile? f = await openFile(
                                acceptedTypeGroups: [typeGroup],
                              );
                              if (f != null) {
                                final int size = await f.length();
                                if (size > 15 * 1024 * 1024) {
                                  _snack('File must be under 15MB!',
                                      isError: true);
                                  return;
                                }
                                setSheetState(() {
                                  pickedFile = f;
                                  pickedFileSize = size;
                                });
                              }
                            },
                      borderRadius: BorderRadius.circular(16),
                      child: Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: StaffOpsColors.primary.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color:
                                StaffOpsColors.primary.withValues(alpha: 0.45),
                          ),
                        ),
                        child: Row(
                          children: [
                            const Icon(
                              Icons.upload_file_rounded,
                              color: StaffOpsColors.primary,
                              size: 24,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    pickedFile != null
                                        ? pickedFile!.name
                                        : 'Tap to Attach PDF, Doc or Image (Optional)',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w800,
                                      color: textPrimary,
                                    ),
                                  ),
                                  Text(
                                    pickedFile != null
                                        ? '${(pickedFileSize / 1024).toStringAsFixed(0)} KB • Ready to upload'
                                        : 'Teachers can open & download directly',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      color: textMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            if (pickedFile != null)
                              IconButton(
                                onPressed: () => setSheetState(() {
                                  pickedFile = null;
                                  pickedFileSize = 0;
                                }),
                                icon: const Icon(
                                  Icons.close_rounded,
                                  color: StaffOpsColors.rose,
                                  size: 18,
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: uploading
                            ? null
                            : () async {
                                if (pickedTeachers.isEmpty) {
                                  _snack('Select at least one teacher.',
                                      isError: true);
                                  return;
                                }
                                if (titleCtrl.text.trim().isEmpty) {
                                  _snack('Plan Title is required.',
                                      isError: true);
                                  return;
                                }
                                if (descCtrl.text.trim().isEmpty &&
                                    pickedFile == null) {
                                  _snack(
                                    'Write notes or attach a PDF/file.',
                                    isError: true,
                                  );
                                  return;
                                }
                                setSheetState(() => uploading = true);
                                try {
                                  final map = <String, dynamic>{
                                    'teacherIds':
                                        jsonEncode(pickedTeachers.toList()),
                                    'title': titleCtrl.text.trim(),
                                    'planScope': scope,
                                    'grade': gradeCtrl.text.trim(),
                                    'subject': subjectCtrl.text.trim(),
                                    'validFrom': validFrom != null
                                        ? DateFormat('yyyy-MM-dd')
                                            .format(validFrom!)
                                        : '',
                                    'validTo': validTo != null
                                        ? DateFormat('yyyy-MM-dd')
                                            .format(validTo!)
                                        : '',
                                    'description': descCtrl.text.trim(),
                                  };
                                  if (pickedFile != null) {
                                    map['file'] = await MultipartFile.fromFile(
                                      pickedFile!.path,
                                      filename: pickedFile!.name,
                                    );
                                  }
                                  final formData = FormData.fromMap(map);
                                  final res = await ApiClient.dio.post(
                                    '/teaching-plans/custom/create',
                                    data: formData,
                                  );
                                  if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                  _snack((res.data?['message'] ??
                                          'Planner sent to teacher(s)!')
                                      .toString());
                                  _fetchCustomPlans();
                                } on DioException catch (e) {
                                  setSheetState(() => uploading = false);
                                  final msg = e.response?.data is Map
                                      ? (e.response?.data['message']
                                              ?.toString() ??
                                          'Upload failed')
                                      : 'Upload failed';
                                  _snack(msg, isError: true);
                                } catch (_) {
                                  setSheetState(() => uploading = false);
                                  _snack('Failed to send planner',
                                      isError: true);
                                }
                              },
                        icon: const Icon(Icons.send_rounded, size: 17),
                        label: Text(
                          uploading
                              ? 'Uploading & Sending...'
                              : 'Send Planner (${pickedTeachers.length})',
                        ),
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

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      floatingActionButton: (_isManage && _mainTab == 'custom')
          ? FloatingActionButton.extended(
              onPressed: _openCreateCustomPlanSheet,
              backgroundColor: StaffOpsColors.primaryDark,
              foregroundColor: Colors.white,
              icon: const Icon(Icons.upload_file_rounded),
              label: const Text(
                'Send Plan / PDF',
                style: TextStyle(fontWeight: FontWeight.w900),
              ),
            )
          : null,
      body: Column(
        children: [
          StaffOpsHeader(
            title: _isManage ? 'Teaching Planner' : 'My Teaching Plans',
            subtitle: _isManage
                ? 'Daily Period Targets • Custom Plans & PDF Briefs'
                : 'Your Daily Targets & Assigned Planner PDFs',
            onBack: () => Navigator.of(context).pop(),
            actions: _isManage
                ? [
                    if (_mainTab == 'periods')
                      IconButton(
                        onPressed: _copying ? null : _copyPreviousDay,
                        tooltip: 'Auto-Fill Previous Day',
                        icon: const Icon(
                          Icons.copy_all_rounded,
                          color: Colors.white,
                        ),
                      )
                    else
                      IconButton(
                        onPressed: _openCreateCustomPlanSheet,
                        tooltip: 'Send Plan / PDF',
                        icon: const Icon(
                          Icons.add_circle_outline_rounded,
                          color: Colors.white,
                        ),
                      ),
                  ]
                : null,
            bottom: Row(
              children: [
                Expanded(
                  child: _headerTabBtn(
                    'periods',
                    'Daily Periods (${_summary['totalPeriods'] ?? 0})',
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _headerTabBtn(
                    'custom',
                    'Plans & PDFs (${_customPlans.length})',
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: _mainTab == 'periods'
                ? _buildPeriodsTab()
                : _buildCustomPlansTab(),
          ),
        ],
      ),
    );
  }

  Widget _headerTabBtn(String id, String label) {
    final active = _mainTab == id;
    return GestureDetector(
      onTap: () => setState(() => _mainTab = id),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 9, horizontal: 10),
        decoration: BoxDecoration(
          color: active ? Colors.white : Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Text(
          label,
          textAlign: TextAlign.center,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w900,
            color: active ? StaffOpsColors.primaryDark : Colors.white,
          ),
        ),
      ),
    );
  }

  // ==================== TAB 1 UI: DAILY PERIODS ====================
  Widget _buildPeriodsTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final validTeacherIds =
        _teachers.map((t) => (t['_id'] ?? '').toString()).toSet();
    final safeTeacherVal =
        validTeacherIds.contains(_teacherFilter) ? _teacherFilter : '';

    final visible = _slots.where((s) {
      final pl = s['plan'];
      if (_statusFilter == 'UNPLANNED') return pl == null;
      if (_statusFilter == 'PLANNED') return pl != null;
      if (_statusFilter == 'COMPLETED') {
        return pl is Map && pl['status'] == 'Completed';
      }
      return true;
    }).toList();

    return RefreshIndicator(
      onRefresh: _fetchPeriodData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Date Stepper
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: cardBg,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: borderCol),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                IconButton(
                  onPressed: () => _shiftDate(-1),
                  icon: Icon(Icons.chevron_left_rounded, color: textPrimary),
                ),
                Text(
                  _dateStr == _todayStr
                      ? 'Today • $_dateStr ($_dayName)'
                      : '$_dateStr ($_dayName)',
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 13,
                    color: textPrimary,
                  ),
                ),
                IconButton(
                  onPressed: () => _shiftDate(1),
                  icon: Icon(Icons.chevron_right_rounded, color: textPrimary),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),

          Row(
            children: [
              _kpiBox('Periods', '${_summary['totalPeriods'] ?? 0}',
                  StaffOpsColors.primary, cardBg, borderCol, textMuted),
              const SizedBox(width: 8),
              _kpiBox(
                  _isManage ? 'Planned' : 'Assigned',
                  '${_isManage ? (_summary['plannedCount'] ?? 0) : (_summary['assignedCount'] ?? 0)}',
                  StaffOpsColors.indigo,
                  cardBg,
                  borderCol,
                  textMuted),
              const SizedBox(width: 8),
              _kpiBox('Taught', '${_summary['completedCount'] ?? 0}',
                  StaffOpsColors.emerald, cardBg, borderCol, textMuted),
            ],
          ),

          if (_isManage && _teachers.isNotEmpty) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: safeTeacherVal,
              dropdownColor: cardBg,
              isExpanded: true,
              decoration: InputDecoration(
                labelText: 'Filter by Faculty',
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
              items: [
                DropdownMenuItem(
                  value: '',
                  child: Text('All Faculty (${_teachers.length})'),
                ),
                ..._teachers.map(
                  (t) => DropdownMenuItem(
                    value: (t['_id'] ?? '').toString(),
                    child: Text(
                      '${t['name'] ?? 'Staff'} (${t['employeeId'] ?? ''})',
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
              ],
              onChanged: (v) {
                setState(() => _teacherFilter = v ?? '');
                _fetchPeriodData();
              },
            ),
          ],

          if (_isManage && _grades.isNotEmpty) ...[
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
                        _fetchPeriodData();
                      },
                    ),
                  ),
                  ..._grades.map((g) => Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: ChoiceChip(
                          label: Text('Class $g'),
                          selected: _gradeFilter == g,
                          onSelected: (_) {
                            setState(() =>
                                _gradeFilter = _gradeFilter == g ? '' : g);
                            _fetchPeriodData();
                          },
                        ),
                      )),
                ],
              ),
            ),
          ],

          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _filterPill('ALL', 'All'),
                const SizedBox(width: 6),
                _filterPill('UNPLANNED', _isManage ? 'Unplanned' : 'No Plan'),
                const SizedBox(width: 6),
                _filterPill('PLANNED', _isManage ? 'Planned' : 'Assigned'),
                const SizedBox(width: 6),
                _filterPill('COMPLETED', 'Taught ✓'),
              ],
            ),
          ),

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
                  'Switch the date above or open "Plans & PDFs" tab to send flexible plans anytime.',
            )
          else if (visible.isEmpty)
            const OpsEmptyState(
              icon: Icons.menu_book_rounded,
              title: 'No Matching Periods',
              message:
                  'Timetable periods for this date will appear here automatically.',
            )
          else
            ...visible.map((slot) {
              final Map<String, dynamic>? pl = slot['plan'] is Map
                  ? Map<String, dynamic>.from(slot['plan'] as Map)
                  : null;
              final Map<String, dynamic>? hint = slot['lastHint'] is Map
                  ? Map<String, dynamic>.from(slot['lastHint'] as Map)
                  : null;
              final isDone = pl?['status'] == 'Completed';
              final planId = (pl?['_id'] ?? '').toString();

              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(15),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(
                    color: isDone
                        ? StaffOpsColors.emerald.withValues(alpha: 0.5)
                        : pl != null
                            ? StaffOpsColors.primary.withValues(alpha: 0.45)
                            : borderCol,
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
                              OpsStatusPill(
                                text: 'P${slot['periodIndex']}',
                                color: textPrimary,
                              ),
                              OpsStatusPill(
                                text: 'Class ${slot['grade']}',
                                color: StaffOpsColors.primary,
                              ),
                              OpsStatusPill(
                                text: '${slot['subject']}',
                                color: StaffOpsColors.indigo,
                              ),
                            ],
                          ),
                        ),
                        OpsStatusPill(
                          text: isDone
                              ? 'Taught ✓'
                              : pl != null
                                  ? '${pl['planType']}'
                                  : 'Unplanned',
                          color: isDone
                              ? StaffOpsColors.emerald
                              : pl != null
                                  ? StaffOpsColors.primary
                                  : StaffOpsColors.amber,
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      '${slot['startTime']} - ${slot['endTime']}'
                      '${_isManage ? ' • ${slot['teacherName']}' : ''}',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: textMuted,
                      ),
                    ),
                    const SizedBox(height: 10),
                    if (pl != null)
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
                            if ((pl['chapterName'] ?? '').toString().isNotEmpty)
                              Text(
                                'CHAPTER: ${pl['chapterName'].toString().toUpperCase()}',
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  color: textMuted,
                                ),
                              ),
                            Text(
                              (pl['targetTopic'] ?? '').toString(),
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w800,
                                color: textPrimary,
                              ),
                            ),
                            if ((pl['instructions'] ?? '')
                                .toString()
                                .isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text(
                                  'Note: ${pl['instructions']}',
                                  style:
                                      TextStyle(fontSize: 11.5, color: textMuted),
                                ),
                              ),
                            if ((pl['homeworkSuggestion'] ?? '')
                                .toString()
                                .isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text(
                                  'HW: ${pl['homeworkSuggestion']}',
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w700,
                                    color: StaffOpsColors.primary,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      )
                    else
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(11),
                        decoration: BoxDecoration(
                          color: StaffOpsColors.amber.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Text(
                          _isManage
                              ? (hint != null
                                  ? 'Last covered (${hint['date']}): "${hint['topic']}"'
                                  : 'No plan assigned yet.')
                              : 'No specific period target assigned yet.',
                          style: const TextStyle(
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
                        if (_isManage) ...[
                          if (pl == null && hint != null)
                            TextButton(
                              onPressed: () =>
                                  _openAssignSheet(slot, useLast: true),
                              child: const Text('Use Last'),
                            ),
                          if (pl != null)
                            IconButton(
                              onPressed: () => _deletePeriodPlan(planId),
                              icon: const Icon(
                                Icons.delete_outline_rounded,
                                color: StaffOpsColors.rose,
                                size: 19,
                              ),
                            ),
                          ElevatedButton.icon(
                            onPressed: () => _openAssignSheet(slot),
                            icon: const Icon(Icons.edit_rounded, size: 15),
                            label: Text(pl != null ? 'Edit Plan' : 'Assign'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: StaffOpsColors.primaryDark,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                          ),
                        ] else if (pl != null)
                          ElevatedButton.icon(
                            onPressed: _busyPlanId == planId
                                ? null
                                : () =>
                                    _togglePeriodComplete(planId, !isDone),
                            icon: Icon(
                              isDone
                                  ? Icons.verified_rounded
                                  : Icons.check_circle_outline_rounded,
                              size: 16,
                            ),
                            label: Text(isDone
                                ? 'Taught ✓ (Undo)'
                                : 'Mark Taught & Sync Log'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: isDone
                                  ? StaffOpsColors.emerald
                                      .withValues(alpha: 0.16)
                                  : StaffOpsColors.emerald,
                              foregroundColor: isDone
                                  ? StaffOpsColors.emerald
                                  : Colors.white,
                              elevation: 0,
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
            }),
        ],
      ),
    );
  }

  // ==================== TAB 2 UI: TEACHER PLANS & PDFs ====================
  Widget _buildCustomPlansTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final validTeacherIds =
        _teachers.map((t) => (t['_id'] ?? '').toString()).toSet();
    final safeCustomTeacher = validTeacherIds.contains(_customTeacherFilter)
        ? _customTeacherFilter
        : '';

    return RefreshIndicator(
      onRefresh: _fetchCustomPlans,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 92),
        children: [
          if (_isManage && _teachers.isNotEmpty) ...[
            DropdownButtonFormField<String>(
              value: safeCustomTeacher,
              dropdownColor: cardBg,
              isExpanded: true,
              decoration: InputDecoration(
                labelText: 'Filter by Teacher',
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
              items: [
                DropdownMenuItem(
                  value: '',
                  child: Text('All Teachers (${_teachers.length})'),
                ),
                ..._teachers.map(
                  (t) => DropdownMenuItem(
                    value: (t['_id'] ?? '').toString(),
                    child: Text(
                      '${t['name'] ?? 'Staff'} (${t['employeeId'] ?? ''})',
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
              ],
              onChanged: (v) {
                setState(() => _customTeacherFilter = v ?? '');
                _fetchCustomPlans();
              },
            ),
            const SizedBox(height: 10),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: ['ALL', ..._kCustomScopes].map((sc) {
                  return Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text(sc == 'ALL' ? 'All Types' : sc),
                      selected: _customScopeFilter == sc,
                      onSelected: (_) {
                        setState(() => _customScopeFilter = sc);
                        _fetchCustomPlans();
                      },
                    ),
                  );
                }).toList(),
              ),
            ),
            const SizedBox(height: 12),
          ],
          if (_customLoading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 60),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_customPlans.isEmpty)
            OpsEmptyState(
              icon: Icons.picture_as_pdf_rounded,
              title: 'No Custom Plans or PDFs Yet',
              message: _isManage
                  ? 'Tap "Send Plan / PDF" below to send any teacher a flexible plan or upload a PDF directly.'
                  : 'Custom teaching plans and PDF briefs assigned to you will appear here.',
            )
          else
            ..._customPlans.map((cp) {
              final id = (cp['_id'] ?? '').toString();
              final status = (cp['status'] ?? 'Assigned').toString();
              final isDone = status == 'Completed';
              final teacherObj = cp['teacherId'] is Map
                  ? Map<String, dynamic>.from(cp['teacherId'] as Map)
                  : <String, dynamic>{};
              final assignedByObj = cp['assignedBy'] is Map
                  ? Map<String, dynamic>.from(cp['assignedBy'] as Map)
                  : <String, dynamic>{};
              final attUrl = (cp['attachmentUrl'] ?? '').toString();
              final attName = (cp['attachmentName'] ?? 'Planner File').toString();
              final attType =
                  (cp['attachmentType'] ?? 'FILE').toString().toUpperCase();

              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(15),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(
                    color: isDone
                        ? StaffOpsColors.emerald.withValues(alpha: 0.5)
                        : borderCol,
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
                              OpsStatusPill(
                                text: (cp['planScope'] ?? 'Weekly').toString(),
                                color: StaffOpsColors.indigo,
                              ),
                              if ((cp['grade'] ?? '').toString().isNotEmpty)
                                OpsStatusPill(
                                  text: 'Class ${cp['grade']}',
                                  color: StaffOpsColors.primary,
                                ),
                              if ((cp['subject'] ?? '').toString().isNotEmpty)
                                OpsStatusPill(
                                  text: cp['subject'].toString(),
                                  color: textMuted,
                                ),
                            ],
                          ),
                        ),
                        OpsStatusPill(
                          text: status,
                          color: isDone
                              ? StaffOpsColors.emerald
                              : StaffOpsColors.amber,
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      (cp['title'] ?? 'Teaching Plan').toString(),
                      style: TextStyle(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      (_isManage
                              ? 'To: ${teacherObj['name'] ?? 'Teacher'} (${teacherObj['employeeId'] ?? 'EMP'})'
                              : 'By: ${assignedByObj['name'] ?? 'School Admin'}') +
                          ((cp['validFrom'] ?? '').toString().isNotEmpty
                              ? ' • ${cp['validFrom']}${(cp['validTo'] ?? '').toString().isNotEmpty ? ' → ${cp['validTo']}' : ''}'
                              : ''),
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: textMuted,
                      ),
                    ),
                    if ((cp['description'] ?? '').toString().isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Text(
                          cp['description'].toString(),
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: textPrimary,
                            height: 1.45,
                          ),
                        ),
                      ),
                    ],
                    if (attUrl.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      InkWell(
                        onTap: () => _openAttachmentUrl(attUrl),
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color:
                                StaffOpsColors.primary.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: StaffOpsColors.primary
                                  .withValues(alpha: 0.35),
                            ),
                          ),
                          child: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(8),
                                decoration: BoxDecoration(
                                  color: StaffOpsColors.primaryDark,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Icon(
                                  Icons.picture_as_pdf_rounded,
                                  color: Colors.white,
                                  size: 18,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      attName,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w900,
                                        color: StaffOpsColors.primary,
                                      ),
                                    ),
                                    Text(
                                      '$attType • Tap to Open / Download',
                                      style: TextStyle(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w700,
                                        color: textMuted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const Icon(
                                Icons.open_in_new_rounded,
                                color: StaffOpsColors.primary,
                                size: 18,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        if (_isManage)
                          TextButton.icon(
                            onPressed: () => _deleteCustomPlan(id),
                            icon: const Icon(Icons.delete_outline_rounded,
                                size: 16),
                            label: const Text('Delete'),
                            style: TextButton.styleFrom(
                              foregroundColor: StaffOpsColors.rose,
                            ),
                          )
                        else
                          ElevatedButton.icon(
                            onPressed: _busyPlanId == id
                                ? null
                                : () => _toggleCustomComplete(id, !isDone),
                            icon: Icon(
                              isDone
                                  ? Icons.verified_rounded
                                  : Icons.check_circle_outline_rounded,
                              size: 16,
                            ),
                            label: Text(
                              isDone
                                  ? 'Completed ✓ (Undo)'
                                  : 'Mark Completed',
                            ),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: isDone
                                  ? StaffOpsColors.emerald
                                      .withValues(alpha: 0.16)
                                  : StaffOpsColors.emerald,
                              foregroundColor: isDone
                                  ? StaffOpsColors.emerald
                                  : Colors.white,
                              elevation: 0,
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
            }),
        ],
      ),
    );
  }

  Widget _kpiBox(String lbl, String val, Color c, Color cardBg, Color borderCol,
      Color textMuted) {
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
              lbl.toUpperCase(),
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                color: textMuted,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              val,
              style: TextStyle(
                fontSize: 21,
                fontWeight: FontWeight.w900,
                color: c,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _filterPill(String id, String label) {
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