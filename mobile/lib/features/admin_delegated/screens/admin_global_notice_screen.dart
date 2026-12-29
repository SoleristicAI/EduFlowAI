import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../staff_ops/widgets/staff_ops_widgets.dart';

const List<String> _kNoticeCategories = [
  'General',
  'Urgent',
  'Holiday',
  'Exam',
  'Event',
  'Transport',
  'Library',
];

const List<Map<String, dynamic>> _kGlobalTemplates = [
  {
    'label': 'Holiday',
    'title': 'School Holiday Announcement',
    'category': 'Holiday',
    'content':
        'Dear Parents & Students,\n\nPlease be informed that the school will remain closed tomorrow. Regular classes will resume as per schedule.\n\nRegards,\nSchool Administration',
  },
  {
    'label': 'PTM Invite',
    'title': 'Parent-Teacher Meeting (PTM)',
    'category': 'Event',
    'content':
        'Dear Parents,\n\nYou are invited to attend the scheduled Parent-Teacher Meeting from 9:00 AM to 1:00 PM to review your ward\'s academic progress.\n\nRegards,\nPrincipal Office',
  },
  {
    'label': 'Staff Briefing',
    'title': 'Mandatory Staff Briefing',
    'category': 'Urgent',
    'content':
        'All faculty and staff members are requested to assemble in the conference hall at 2:30 PM today for an important academic & operational briefing.',
  },
  {
    'label': 'Bus Alert',
    'title': 'Transport Timing Update',
    'category': 'Transport',
    'content':
        'Attention Drivers & Transport Team,\n\nPlease start morning pickup 15 minutes early tomorrow and follow the updated route schedule safely.',
  },
];

const Map<String, String> _kRoleLabels = {
  'teacher': 'Teacher',
  'coordinator': 'Coordinator',
  'finance': 'Finance',
  'librarian': 'Librarian',
  'transport_incharge': 'Transport',
  'staff': 'Staff',
  'driver': 'Driver',
};

class AdminGlobalNoticeScreen extends StatefulWidget {
  const AdminGlobalNoticeScreen({super.key});

  @override
  State<AdminGlobalNoticeScreen> createState() =>
      _AdminGlobalNoticeScreenState();
}

class _AdminGlobalNoticeScreenState extends State<AdminGlobalNoticeScreen> {
  bool _loadingMeta = true;
  bool _submitting = false;

  List<String> _classes = [];
  List<Map<String, dynamic>> _staffList = [];
  List<Map<String, dynamic>> _driversList = [];

  // 'all' | 'classes' | 'students' | 'staff' | 'drivers'
  String _targetMode = 'all';

  // Classes mode
  final List<String> _selectedClasses = [];

  // Specific Students mode
  String _activeStudentClass = '';
  bool _loadingStudents = false;
  List<Map<String, dynamic>> _classStudents = [];
  String _studentSearch = '';
  final Map<String, Map<String, dynamic>> _selectedStudents = {};

  // Staff mode
  String _staffSubMode = 'all'; // 'all' | 'specific'
  String _staffRoleFilter = 'ALL';
  String _staffSearch = '';
  final List<String> _selectedStaffIds = [];

  // Drivers mode
  String _driverSubMode = 'all'; // 'all' | 'specific'
  String _driverSearch = '';
  final List<String> _selectedDriverIds = [];

  // Content
  String _category = 'General';
  final _titleCtrl = TextEditingController();
  final _contentCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _loadMeta();
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _contentCtrl.dispose();
    super.dispose();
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

  Future<void> _loadMeta() async {
    if (mounted) setState(() => _loadingMeta = true);
    try {
      final results = await Future.wait([
        ApiClient.dio.get('/notices/meta/classes'),
        ApiClient.dio.get('/notices/meta/staff'),
        ApiClient.dio.get('/notices/meta/drivers'),
      ]);
      if (!mounted) return;
      setState(() {
        _classes = results[0].data is List
            ? (results[0].data as List).map((e) => e.toString()).toList()
            : [];
        _staffList = results[1].data is List
            ? (results[1].data as List)
                .whereType<Map<String, dynamic>>()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        _driversList = results[2].data is List
            ? (results[2].data as List)
                .whereType<Map<String, dynamic>>()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        _loadingMeta = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingMeta = false);
      _snack('Failed to load school directories', isError: true);
    }
  }

  Future<void> _loadStudents(String grade) async {
    setState(() {
      _activeStudentClass = grade;
      _loadingStudents = true;
      _classStudents = [];
      _studentSearch = '';
    });
    try {
      final res = await ApiClient.dio
          .get('/notices/meta/students/${Uri.encodeComponent(grade)}');
      if (!mounted) return;
      setState(() {
        _classStudents = res.data is List
            ? (res.data as List)
                .whereType<Map<String, dynamic>>()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        _loadingStudents = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingStudents = false);
    }
  }

  Map<String, dynamic> _buildPayload() {
    if (_targetMode == 'all') {
      return {
        'audience': 'all',
        'targetGrade': 'All',
        'targetUsers': <String>[],
        'targetSummary': 'Everyone (All Campus)',
      };
    }
    if (_targetMode == 'classes') {
      final isAll =
          _classes.isNotEmpty && _selectedClasses.length == _classes.length;
      final summary = isAll
          ? 'All Classes'
          : _selectedClasses.length <= 3
              ? _selectedClasses.map((c) => 'Class $c').join(', ')
              : '${_selectedClasses.length} Selected Classes';
      return {
        'audience': 'specific_grade',
        'targetGrade': isAll ? 'All' : List<String>.from(_selectedClasses),
        'targetUsers': <String>[],
        'targetSummary': summary.isEmpty ? 'No class selected' : summary,
      };
    }
    if (_targetMode == 'students') {
      final list = _selectedStudents.values.toList();
      final summary = list.isEmpty
          ? 'No student selected'
          : list.length == 1
              ? '${list.first['name']} (Class ${list.first['grade'] ?? ''})'
              : '${list.length} Selected Students';
      return {
        'audience': 'specific_students',
        'targetGrade': 'All',
        'targetUsers': list.map((s) => s['_id'].toString()).toList(),
        'targetSummary': summary,
      };
    }
    if (_targetMode == 'staff') {
      if (_staffSubMode == 'all') {
        return {
          'audience': 'teachers',
          'targetGrade': 'All',
          'targetUsers': <String>[],
          'targetSummary': 'All Staff & Faculty (${_staffList.length})',
        };
      }
      final chosen = _staffList
          .where((s) => _selectedStaffIds.contains(s['_id'].toString()))
          .toList();
      final summary = chosen.isEmpty
          ? 'No staff selected'
          : chosen.length == 1
              ? '${chosen.first['name']} (${_kRoleLabels[chosen.first['role']] ?? 'Staff'})'
              : '${chosen.length} Selected Staff Members';
      return {
        'audience': 'specific_staff',
        'targetGrade': 'All',
        'targetUsers': List<String>.from(_selectedStaffIds),
        'targetSummary': summary,
      };
    }

    if (_driverSubMode == 'all') {
      return {
        'audience': 'drivers',
        'targetGrade': 'All',
        'targetUsers': <String>[],
        'targetSummary': 'All Bus Drivers (${_driversList.length})',
      };
    }
    final chosenDrv = _driversList
        .where((d) => _selectedDriverIds.contains(d['_id'].toString()))
        .toList();
    return {
      'audience': 'specific_drivers',
      'targetGrade': 'All',
      'targetUsers': List<String>.from(_selectedDriverIds),
      'targetSummary': chosenDrv.isEmpty
          ? 'No driver selected'
          : '${chosenDrv.length} Selected Driver(s)',
    };
  }

  Future<void> _confirmAndPublish() async {
    final title = _titleCtrl.text.trim();
    final content = _contentCtrl.text.trim();
    if (title.isEmpty || content.isEmpty) {
      _snack('Please enter both Notice Title and Message.', isError: true);
      return;
    }
    if (_targetMode == 'classes' && _selectedClasses.isEmpty) {
      _snack('Select at least one class.', isError: true);
      return;
    }
    if (_targetMode == 'students' && _selectedStudents.isEmpty) {
      _snack('Select at least one student.', isError: true);
      return;
    }
    if (_targetMode == 'staff' &&
        _staffSubMode == 'specific' &&
        _selectedStaffIds.isEmpty) {
      _snack('Select at least one staff member.', isError: true);
      return;
    }
    if (_targetMode == 'drivers' &&
        _driverSubMode == 'specific' &&
        _selectedDriverIds.isEmpty) {
      _snack('Select at least one driver.', isError: true);
      return;
    }

    final payload = _buildPayload();
    final ok = await showDialog<bool>(
      context: context,
      builder: (dlgCtx) {
        final textPrimary = StaffOpsColors.textDarkOf(dlgCtx);
        final textMuted = StaffOpsColors.textMutedOf(dlgCtx);
        return AlertDialog(
          backgroundColor: StaffOpsColors.cardOf(dlgCtx),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
          title: Text(
            'Publish Notice?',
            style: TextStyle(fontWeight: FontWeight.w900, color: textPrimary),
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'To: ${payload['targetSummary']}',
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  color: StaffOpsColors.primary,
                  fontSize: 13,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Category: $_category',
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 12,
                  color: textMuted,
                ),
              ),
              Divider(height: 18, color: StaffOpsColors.borderOf(dlgCtx)),
              Text(
                title,
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  color: textPrimary,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                content,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12.5, color: textMuted),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dlgCtx, false),
              child: const Text('Edit'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(dlgCtx, true),
              style: ElevatedButton.styleFrom(
                backgroundColor: StaffOpsColors.primaryDark,
                foregroundColor: Colors.white,
              ),
              child: const Text('Publish Now'),
            ),
          ],
        );
      },
    );

    if (ok != true) return;
    setState(() => _submitting = true);
    try {
      await ApiClient.dio.post('/notices/create', data: {
        'title': title,
        'content': content,
        'category': _category,
        ...payload,
      });
      if (!mounted) return;
      _titleCtrl.clear();
      _contentCtrl.clear();
      _snack('Notice published & delivered successfully!');
      Navigator.of(context).pop();
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Publish failed')
          : 'Publish failed';
      _snack(msg, isError: true);
    } catch (_) {
      _snack('Failed to publish notice', isError: true);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final payload = _buildPayload();

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Publish Global Notice',
            subtitle: 'Broadcast circulars to Campus, Classes, Staff & Drivers',
            badgeText: 'Targeted Broadcast',
            onBack: () => Navigator.of(context).pop(),
          ),
          Expanded(
            child: _loadingMeta
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 36),
                    children: [
                      // STEP 1: AUDIENCE SELECTOR
                      _card(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  '1. TARGET AUDIENCE',
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                ),
                                Flexible(
                                  child: OpsStatusPill(
                                    text: payload['targetSummary'].toString(),
                                    color: StaffOpsColors.primary,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                _modePill('all', 'All Campus', Icons.public),
                                _modePill('classes', 'Classes', Icons.school),
                                _modePill('students', 'Students',
                                    Icons.person_search),
                                _modePill('staff', 'Staff', Icons.groups),
                                _modePill('drivers', 'Drivers',
                                    Icons.directions_bus),
                              ],
                            ),
                            const SizedBox(height: 14),
                            if (_targetMode == 'classes') _buildClassesPicker(),
                            if (_targetMode == 'students')
                              _buildStudentsPicker(),
                            if (_targetMode == 'staff') _buildStaffPicker(),
                            if (_targetMode == 'drivers') _buildDriversPicker(),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),

                      // STEP 2: MESSAGE COMPOSER
                      _card(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '2. COMPOSE ANNOUNCEMENT',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w900,
                                color: textPrimary,
                              ),
                            ),
                            const SizedBox(height: 10),
                            SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: Row(
                                children: _kGlobalTemplates.map((tpl) {
                                  return Padding(
                                    padding: const EdgeInsets.only(right: 8),
                                    child: ActionChip(
                                      avatar: const Icon(
                                        Icons.auto_awesome_rounded,
                                        size: 14,
                                        color: StaffOpsColors.primary,
                                      ),
                                      label: Text(
                                        tpl['label']!,
                                        style: const TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                      onPressed: () {
                                        setState(() {
                                          _titleCtrl.text = tpl['title']!;
                                          _category = tpl['category']!;
                                          _contentCtrl.text = tpl['content']!;
                                        });
                                      },
                                    ),
                                  );
                                }).toList(),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: _kNoticeCategories.map((c) {
                                final active = _category == c;
                                return ChoiceChip(
                                  label: Text(c),
                                  selected: active,
                                  onSelected: (_) =>
                                      setState(() => _category = c),
                                );
                              }).toList(),
                            ),
                            const SizedBox(height: 14),
                            TextField(
                              controller: _titleCtrl,
                              style: TextStyle(color: textPrimary),
                              decoration: _fieldDec('Notice Title *',
                                  hint: 'e.g. Winter Timings Update'),
                            ),
                            const SizedBox(height: 12),
                            TextField(
                              controller: _contentCtrl,
                              maxLines: 5,
                              style: TextStyle(color: textPrimary),
                              decoration: _fieldDec('Full Message *',
                                  hint: 'Write announcement details here...'),
                            ),
                            const SizedBox(height: 16),
                            SizedBox(
                              width: double.infinity,
                              child: ElevatedButton.icon(
                                onPressed:
                                    _submitting ? null : _confirmAndPublish,
                                icon: const Icon(Icons.send_rounded, size: 17),
                                label: Text(_submitting
                                    ? 'Publishing...'
                                    : 'Review & Publish Notice'),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: StaffOpsColors.primaryDark,
                                  foregroundColor: Colors.white,
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 15),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                  textStyle: const TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _modePill(String id, String label, IconData icon) {
    final active = _targetMode == id;
    return GestureDetector(
      onTap: () => setState(() => _targetMode = id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        decoration: BoxDecoration(
          color: active
              ? StaffOpsColors.primaryDark
              : StaffOpsColors.inputBgOf(context),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: active
                ? StaffOpsColors.primaryDark
                : StaffOpsColors.borderOf(context),
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 15,
              color: active ? Colors.white : StaffOpsColors.primary,
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w800,
                color: active ? Colors.white : StaffOpsColors.textDarkOf(context),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildClassesPicker() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Selected (${_selectedClasses.length}/${_classes.length})',
              style: const TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w800,
                color: StaffOpsColors.primary,
              ),
            ),
            TextButton(
              onPressed: () {
                setState(() {
                  if (_selectedClasses.length == _classes.length) {
                    _selectedClasses.clear();
                  } else {
                    _selectedClasses
                      ..clear()
                      ..addAll(_classes);
                  }
                });
              },
              child: Text(_selectedClasses.length == _classes.length
                  ? 'Clear All'
                  : 'Select All'),
            ),
          ],
        ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: _classes.map((cls) {
            final active = _selectedClasses.contains(cls);
            return FilterChip(
              label: Text('Class $cls'),
              selected: active,
              onSelected: (_) {
                setState(() {
                  if (active) {
                    _selectedClasses.remove(cls);
                  } else {
                    _selectedClasses.add(cls);
                  }
                });
              },
            );
          }).toList(),
        ),
      ],
    );
  }

  Widget _buildStudentsPicker() {
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);
    final filtered = _classStudents.where((s) {
      final q = _studentSearch.trim().toLowerCase();
      if (q.isEmpty) return true;
      return (s['name'] ?? '').toString().toLowerCase().contains(q) ||
          (s['enrollmentNo'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (_selectedStudents.isNotEmpty) ...[
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: _selectedStudents.values.map((s) {
              return Chip(
                label: Text('${s['name']} (${s['grade'] ?? ''})',
                    style: const TextStyle(fontSize: 11)),
                onDeleted: () => setState(
                    () => _selectedStudents.remove(s['_id'].toString())),
              );
            }).toList(),
          ),
          const SizedBox(height: 8),
        ],
        DropdownButtonFormField<String>(
          value: _activeStudentClass.isEmpty ? null : _activeStudentClass,
          dropdownColor: StaffOpsColors.cardOf(context),
          decoration: _fieldDec('Pick Class to Select Students'),
          items: _classes
              .map((c) => DropdownMenuItem(value: c, child: Text('Class $c')))
              .toList(),
          onChanged: (v) {
            if (v != null) _loadStudents(v);
          },
        ),
        if (_loadingStudents)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_classStudents.isNotEmpty) ...[
          const SizedBox(height: 8),
          TextField(
            onChanged: (v) => setState(() => _studentSearch = v),
            style: TextStyle(color: textPrimary),
            decoration: _fieldDec('Search student name or ID...'),
          ),
          const SizedBox(height: 8),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 200),
            child: ListView.builder(
              shrinkWrap: true,
              itemCount: filtered.length,
              itemBuilder: (_, idx) {
                final s = filtered[idx];
                final id = s['_id'].toString();
                final checked = _selectedStudents.containsKey(id);
                return CheckboxListTile(
                  value: checked,
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    (s['name'] ?? '').toString(),
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: textPrimary,
                    ),
                  ),
                  subtitle: Text(
                    (s['enrollmentNo'] ?? 'N/A').toString(),
                    style: TextStyle(color: textMuted),
                  ),
                  onChanged: (_) {
                    setState(() {
                      if (checked) {
                        _selectedStudents.remove(id);
                      } else {
                        _selectedStudents[id] = s;
                      }
                    });
                  },
                );
              },
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildStaffPicker() {
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);
    final filtered = _staffList.where((m) {
      if (_staffRoleFilter != 'ALL' && m['role'] != _staffRoleFilter) {
        return false;
      }
      final q = _staffSearch.trim().toLowerCase();
      if (q.isEmpty) return true;
      return (m['name'] ?? '').toString().toLowerCase().contains(q) ||
          (m['employeeId'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            ChoiceChip(
              label: Text('All Staff (${_staffList.length})'),
              selected: _staffSubMode == 'all',
              onSelected: (_) => setState(() => _staffSubMode = 'all'),
            ),
            const SizedBox(width: 8),
            ChoiceChip(
              label: Text('Specific (${_selectedStaffIds.length})'),
              selected: _staffSubMode == 'specific',
              onSelected: (_) => setState(() => _staffSubMode = 'specific'),
            ),
          ],
        ),
        if (_staffSubMode == 'specific') ...[
          const SizedBox(height: 8),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                'ALL',
                'teacher',
                'coordinator',
                'librarian',
                'transport_incharge',
                'finance',
              ].map((r) {
                return Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(r == 'ALL' ? 'All' : (_kRoleLabels[r] ?? r)),
                    selected: _staffRoleFilter == r,
                    onSelected: (_) => setState(() => _staffRoleFilter = r),
                  ),
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 8),
          TextField(
            onChanged: (v) => setState(() => _staffSearch = v),
            style: TextStyle(color: textPrimary),
            decoration: _fieldDec('Search staff name or ID...'),
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 200),
            child: ListView.builder(
              shrinkWrap: true,
              itemCount: filtered.length,
              itemBuilder: (_, idx) {
                final m = filtered[idx];
                final id = m['_id'].toString();
                final checked = _selectedStaffIds.contains(id);
                return CheckboxListTile(
                  value: checked,
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    (m['name'] ?? '').toString(),
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: textPrimary,
                    ),
                  ),
                  subtitle: Text(
                    _kRoleLabels[m['role']] ?? 'Staff',
                    style: TextStyle(color: textMuted),
                  ),
                  onChanged: (_) {
                    setState(() {
                      if (checked) {
                        _selectedStaffIds.remove(id);
                      } else {
                        _selectedStaffIds.add(id);
                      }
                    });
                  },
                );
              },
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildDriversPicker() {
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);
    final filtered = _driversList.where((d) {
      final q = _driverSearch.trim().toLowerCase();
      if (q.isEmpty) return true;
      return (d['name'] ?? '').toString().toLowerCase().contains(q) ||
          (d['phone'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            ChoiceChip(
              label: Text('All Drivers (${_driversList.length})'),
              selected: _driverSubMode == 'all',
              onSelected: (_) => setState(() => _driverSubMode = 'all'),
            ),
            const SizedBox(width: 8),
            ChoiceChip(
              label: Text('Specific (${_selectedDriverIds.length})'),
              selected: _driverSubMode == 'specific',
              onSelected: (_) => setState(() => _driverSubMode = 'specific'),
            ),
          ],
        ),
        if (_driverSubMode == 'specific') ...[
          const SizedBox(height: 8),
          TextField(
            onChanged: (v) => setState(() => _driverSearch = v),
            style: TextStyle(color: textPrimary),
            decoration: _fieldDec('Search driver name or phone...'),
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 200),
            child: ListView.builder(
              shrinkWrap: true,
              itemCount: filtered.length,
              itemBuilder: (_, idx) {
                final d = filtered[idx];
                final id = d['_id'].toString();
                final checked = _selectedDriverIds.contains(id);
                return CheckboxListTile(
                  value: checked,
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    (d['name'] ?? '').toString(),
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: textPrimary,
                    ),
                  ),
                  subtitle: Text(
                    (d['phone'] ?? d['customId'] ?? '').toString(),
                    style: TextStyle(color: textMuted),
                  ),
                  onChanged: (_) {
                    setState(() {
                      if (checked) {
                        _selectedDriverIds.remove(id);
                      } else {
                        _selectedDriverIds.add(id);
                      }
                    });
                  },
                );
              },
            ),
          ),
        ],
      ],
    );
  }

  Widget _card({required Widget child}) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: StaffOpsColors.cardOf(context),
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: StaffOpsColors.borderOf(context)),
        ),
        child: child,
      );

  InputDecoration _fieldDec(String label, {String? hint}) => InputDecoration(
        labelText: label,
        hintText: hint,
        filled: true,
        fillColor: StaffOpsColors.inputBgOf(context),
        isDense: true,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: StaffOpsColors.borderOf(context)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: StaffOpsColors.borderOf(context)),
        ),
      );
}