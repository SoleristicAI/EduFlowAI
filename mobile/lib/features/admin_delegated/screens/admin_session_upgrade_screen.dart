import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/permissions_helper.dart';
import '../../staff_ops/widgets/staff_ops_widgets.dart';

int _gradeRank(String g) {
  final s = g.toUpperCase().trim();
  if (s.contains('PLAY') || s.contains('PRE-NUR')) return -4;
  if (s.contains('NUR')) return -3;
  if (s.contains('LKG') || s.contains('KG1') || s.contains('KG-1')) return -2;
  if (s.contains('UKG') || s.contains('KG2') || s.contains('KG-2')) return -1;
  if (s.contains('PREP')) return 0;
  final m = RegExp(r'\d+').firstMatch(s);
  return m != null ? int.parse(m.group(0)!) : 999;
}

String _defaultNextClass(String currentGrade, List<String> higherClasses) {
  if (higherClasses.isEmpty) return '';
  final minRank = higherClasses.map(_gradeRank).reduce((a, b) => a < b ? a : b);
  final nextTier = higherClasses.where((g) => _gradeRank(g) == minRank).toList();
  final secMatch = RegExp(r'[A-Za-z]$').firstMatch(currentGrade.trim());
  if (secMatch != null) {
    final sec = secMatch.group(0)!.toUpperCase();
    final sameSec =
        nextTier.where((g) => g.trim().toUpperCase().endsWith(sec)).toList();
    if (sameSec.isNotEmpty) return sameSec.first;
  }
  return nextTier.first;
}

String _nextSessionStr(String cur) {
  if (!cur.contains('-')) return 'Next Session';
  final parts = cur.split('-').map(int.tryParse).toList();
  if (parts.length == 2 && parts[0] != null && parts[1] != null) {
    return '${parts[0]! + 1}-${parts[1]! + 1}';
  }
  return 'Next Session';
}

class AdminSessionUpgradeScreen extends StatefulWidget {
  const AdminSessionUpgradeScreen({super.key});

  @override
  State<AdminSessionUpgradeScreen> createState() =>
      _AdminSessionUpgradeScreenState();
}

class _AdminSessionUpgradeScreenState extends State<AdminSessionUpgradeScreen> {
  bool _loadingConfig = true;
  bool _loadingStudents = false;
  bool _processing = false;

  String _activeSession = '2026-2027';
  List<String> _allGrades = [];
  Map<String, int> _gradeCounts = {};
  List<String> _upgradedClasses = [];

  String _selectedGrade = '';
  List<Map<String, dynamic>> _students = [];
  Map<String, Map<String, String>> _studentDecisions = {};
  Map<String, dynamic> _duesMap = {};
  String _search = '';

  @override
  void initState() {
    super.initState();
    _fetchConfig();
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

  List<String> get _sortedGradesDesc {
    final copy = List<String>.from(_allGrades);
    copy.sort((a, b) {
      final diff = _gradeRank(b).compareTo(_gradeRank(a));
      return diff != 0 ? diff : a.compareTo(b);
    });
    return copy;
  }

  List<String> get _pendingGrades =>
      _sortedGradesDesc.where((g) => !_upgradedClasses.contains(g)).toList();

  List<String> get _unlockedGrades {
    final p = _pendingGrades;
    if (p.isEmpty) return [];
    final maxRank = p.map(_gradeRank).reduce((a, b) => a > b ? a : b);
    return p.where((g) => _gradeRank(g) == maxRank).toList();
  }

  List<String> _higherOptionsFor(String grade) {
    final r = _gradeRank(grade);
    final list = _allGrades.where((g) => _gradeRank(g) > r).toList();
    list.sort((a, b) {
      final d = _gradeRank(a).compareTo(_gradeRank(b));
      return d != 0 ? d : a.compareTo(b);
    });
    return list;
  }

  Future<void> _fetchConfig() async {
    if (mounted) setState(() => _loadingConfig = true);
    try {
      final res = await ApiClient.dio.get('/users/admin/session-config');
      final d = res.data as Map<String, dynamic>;
      final grades = d['grades'] is List
          ? (d['grades'] as List).map((e) => e.toString()).toList()
          : <String>[];
      final locked = d['upgradedClasses'] is List
          ? (d['upgradedClasses'] as List).map((e) => e.toString()).toList()
          : <String>[];
      final counts = <String, int>{};
      if (d['gradeCounts'] is Map) {
        (d['gradeCounts'] as Map).forEach((k, v) {
          counts[k.toString()] = (v is num) ? v.toInt() : 0;
        });
      }

      if (!mounted) return;
      setState(() {
        _activeSession = (d['activeSession'] ?? '2026-2027').toString();
        _allGrades = grades;
        _upgradedClasses = locked;
        _gradeCounts = counts;
        _loadingConfig = false;
      });

      final unlocked = _unlockedGrades;
      if (unlocked.isNotEmpty) {
        await _loadClassStudents(unlocked.first);
      } else {
        setState(() {
          _selectedGrade = '';
          _students = [];
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingConfig = false);
      _snack('Failed to load session configuration', isError: true);
    }
  }

  Future<void> _loadClassStudents(String grade) async {
    setState(() {
      _selectedGrade = grade;
      _loadingStudents = true;
      _search = '';
    });
    try {
      final results = await Future.wait([
        ApiClient.dio.get('/users/students/${Uri.encodeComponent(grade)}'),
        ApiClient.dio
            .get('/fees/admin/class-dues-summary/${Uri.encodeComponent(grade)}')
            .then<dynamic>((r) => r.data)
            .catchError((_) => {'duesMap': {}}),
      ]);

      final list = results[0].data is List
          ? (results[0].data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];

      final duesMap = (results[1] is Map && results[1]['duesMap'] is Map)
          ? Map<String, dynamic>.from(results[1]['duesMap'])
          : <String, dynamic>{};

      final higher = _higherOptionsFor(grade);
      final defTarget = _defaultNextClass(grade, higher);
      final decisions = <String, Map<String, String>>{};
      for (final s in list) {
        final sid = s['_id'].toString();
        decisions[sid] = defTarget.isNotEmpty
            ? {'action': 'PROMOTE', 'targetClass': defTarget}
            : {'action': 'ALUMNI', 'targetClass': ''};
      }

      if (!mounted) return;
      setState(() {
        _students = list;
        _duesMap = duesMap;
        _studentDecisions = decisions;
        _loadingStudents = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingStudents = false);
      _snack('Failed to load students for Class $grade', isError: true);
    }
  }

  Future<void> _lockCurrentClass() async {
    if (_selectedGrade.isEmpty) return;

    final promoteCnt = _studentDecisions.values
        .where((v) => v['action'] == 'PROMOTE')
        .length;
    final repeatCnt =
        _studentDecisions.values.where((v) => v['action'] == 'REPEAT').length;
    final alumniCnt =
        _studentDecisions.values.where((v) => v['action'] == 'ALUMNI').length;

    final ok = await showDialog<bool>(
      context: context,
      builder: (dlgCtx) => AlertDialog(
        backgroundColor: StaffOpsColors.cardOf(dlgCtx),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: Text(
          'Lock Class $_selectedGrade?',
          style: TextStyle(
            fontWeight: FontWeight.w900,
            color: StaffOpsColors.textDarkOf(dlgCtx),
          ),
        ),
        content: Text(
          'Promote: $promoteCnt  •  Repeat: $repeatCnt  •  Alumni: $alumniCnt\n\nOnce confirmed, Class $_selectedGrade is permanently locked for $_activeSession and the next lower class unlocks.',
          style: TextStyle(color: StaffOpsColors.textMutedOf(dlgCtx)),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dlgCtx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(dlgCtx, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: StaffOpsColors.primaryDark,
              foregroundColor: Colors.white,
            ),
            child: Text('Lock Class $_selectedGrade'),
          ),
        ],
      ),
    );
    if (ok != true) return;

    setState(() => _processing = true);
    try {
      final updates = _students.map((s) {
        final sid = s['_id'].toString();
        final dec =
            _studentDecisions[sid] ?? {'action': 'REPEAT', 'targetClass': ''};
        return {
          'studentId': sid,
          'action': dec['action'],
          'newGrade': dec['targetClass'] ?? '',
        };
      }).toList();

      final res = await ApiClient.dio.post(
        '/users/admin/promote-students',
        data: {
          'currentSession': _activeSession,
          'currentGrade': _selectedGrade,
          'studentUpdates': updates,
        },
      );
      _snack(
          (res.data?['message'] ?? 'Class $_selectedGrade locked!').toString());
      await _fetchConfig();
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Promotion failed')
          : 'Promotion failed';
      _snack(msg, isError: true);
    } finally {
      if (mounted) setState(() => _processing = false);
    }
  }

  Future<void> _finalizeNewSession() async {
    final nextSess = _nextSessionStr(_activeSession);
    final ok = await showDialog<bool>(
      context: context,
      builder: (dlgCtx) => AlertDialog(
        backgroundColor: StaffOpsColors.cardOf(dlgCtx),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: Text(
          'Launch Session $nextSess?',
          style: TextStyle(
            fontWeight: FontWeight.w900,
            color: StaffOpsColors.textDarkOf(dlgCtx),
          ),
        ),
        content: Text(
          'This will archive $_activeSession permanently, preserve all fee & academic histories, and reset old notices, tasks, syllabus & timetables for $nextSess.',
          style: TextStyle(color: StaffOpsColors.textMutedOf(dlgCtx)),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dlgCtx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(dlgCtx, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: StaffOpsColors.emerald,
              foregroundColor: Colors.white,
            ),
            child: Text('Start $nextSess'),
          ),
        ],
      ),
    );
    if (ok != true) return;

    setState(() => _processing = true);
    try {
      final res = await ApiClient.dio.post(
        '/users/admin/finalize-session',
        data: {'nextSession': nextSess},
      );
      _snack((res.data?['message'] ?? 'Switched to $nextSess!').toString());
      await _fetchConfig();
    } catch (_) {
      _snack('Failed to finalize session', isError: true);
    } finally {
      if (mounted) setState(() => _processing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final isAllDone = _allGrades.isNotEmpty && _pendingGrades.isEmpty;
    final nextSession = _nextSessionStr(_activeSession);
    final pct = _allGrades.isEmpty
        ? 0
        : ((_upgradedClasses.length / _allGrades.length) * 100).round();

    final higherOpts =
        _selectedGrade.isEmpty ? <String>[] : _higherOptionsFor(_selectedGrade);
    final hasNext = higherOpts.isNotEmpty;
    final defNext = _defaultNextClass(_selectedGrade, higherOpts);

    final filteredStudents = _students.where((s) {
      final q = _search.trim().toLowerCase();
      if (q.isEmpty) return true;
      return (s['name'] ?? '').toString().toLowerCase().contains(q) ||
          (s['enrollmentNo'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Session Upgrade',
            subtitle:
                '$_activeSession → $nextSession • ${_upgradedClasses.length}/${_allGrades.length} Classes Done',
            onBack: () => Navigator.of(context).pop(),
          ),
          Expanded(
            child: _loadingConfig
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 40),
                    children: [
                      // 1. TOP-TO-BOTTOM CLASS STEPPER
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
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  'TOP-TO-BOTTOM CLASS STEPPER',
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w900,
                                    color: textMuted,
                                  ),
                                ),
                                Text(
                                  '$pct% Done',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w900,
                                    color: StaffOpsColors.primary,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: LinearProgressIndicator(
                                value: pct / 100.0,
                                minHeight: 8,
                                backgroundColor: inputBg,
                                valueColor: const AlwaysStoppedAnimation(
                                    StaffOpsColors.emerald),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: _sortedGradesDesc.map((cls) {
                                final done = _upgradedClasses.contains(cls);
                                final unlocked = _unlockedGrades.contains(cls);
                                final sel = _selectedGrade == cls;
                                return GestureDetector(
                                  onTap: unlocked
                                      ? () => _loadClassStudents(cls)
                                      : null,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                      vertical: 8,
                                    ),
                                    decoration: BoxDecoration(
                                      color: done
                                          ? StaffOpsColors.emerald
                                              .withValues(alpha: 0.16)
                                          : sel
                                              ? StaffOpsColors.primaryDark
                                              : unlocked
                                                  ? StaffOpsColors.primary
                                                      .withValues(alpha: 0.14)
                                                  : inputBg,
                                      borderRadius: BorderRadius.circular(13),
                                      border: Border.all(
                                        color: done
                                            ? StaffOpsColors.emerald
                                            : sel || unlocked
                                                ? StaffOpsColors.primary
                                                : borderCol,
                                      ),
                                    ),
                                    child: Text(
                                      done
                                          ? '✓ $cls'
                                          : unlocked
                                              ? '$cls (${_gradeCounts[cls] ?? 0})'
                                              : '🔒 $cls',
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w900,
                                        color: done
                                            ? StaffOpsColors.emerald
                                            : sel
                                                ? Colors.white
                                                : unlocked
                                                    ? StaffOpsColors.primary
                                                    : textMuted,
                                      ),
                                    ),
                                  ),
                                );
                              }).toList(),
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 14),

                      // 2. FINALIZE NEW SESSION BANNER (WHEN ALL CLASSES DONE)
                      if (isAllDone)
                        Container(
                          padding: const EdgeInsets.all(20),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [
                                StaffOpsColors.emerald,
                                Color(0xFF0D9488),
                              ],
                            ),
                            borderRadius: BorderRadius.circular(26),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const OpsStatusPill(
                                text: 'All Classes Finalized',
                                color: Colors.white,
                              ),
                              const SizedBox(height: 10),
                              Text(
                                'Ready to Launch $nextSession!',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 20,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'Switch the school to $nextSession to archive $_activeSession fees and start with a clean slate.',
                                style: TextStyle(
                                  color: Colors.white.withValues(alpha: 0.88),
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              const SizedBox(height: 14),
                              SizedBox(
                                width: double.infinity,
                                child: ElevatedButton(
                                  onPressed: _processing
                                      ? null
                                      : _finalizeNewSession,
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: Colors.white,
                                    foregroundColor: StaffOpsColors.emerald,
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 14),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                  ),
                                  child: Text(
                                    _processing
                                        ? 'Switching...'
                                        : 'Finalize & Start $nextSession',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w900,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        )
                      else if (_selectedGrade.isNotEmpty) ...[
                        // 3. ACTIVE CLASS ROSTER
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: cardBg,
                            borderRadius: BorderRadius.circular(22),
                            border: Border.all(color: borderCol),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    'Class $_selectedGrade (${_students.length})',
                                    style: TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                    ),
                                  ),
                                  ElevatedButton.icon(
                                    onPressed: (_processing || _loadingStudents)
                                        ? null
                                        : _lockCurrentClass,
                                    icon: const Icon(Icons.lock_rounded,
                                        size: 15),
                                    label: Text(_processing
                                        ? '...'
                                        : 'Lock $_selectedGrade'),
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor:
                                          StaffOpsColors.primaryDark,
                                      foregroundColor: Colors.white,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              TextField(
                                onChanged: (v) => setState(() => _search = v),
                                style: TextStyle(color: textPrimary),
                                decoration: InputDecoration(
                                  hintText: 'Find student to change status...',
                                  prefixIcon:
                                      const Icon(Icons.search, size: 17),
                                  filled: true,
                                  fillColor: inputBg,
                                  isDense: true,
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(13),
                                    borderSide: BorderSide(color: borderCol),
                                  ),
                                  enabledBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(13),
                                    borderSide: BorderSide(color: borderCol),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                        if (_loadingStudents)
                          const Padding(
                            padding: EdgeInsets.all(36),
                            child: Center(child: CircularProgressIndicator()),
                          )
                        else if (_students.isEmpty)
                          OpsEmptyState(
                            icon: Icons.people_outline_rounded,
                            title: '0 Active Students in Class $_selectedGrade',
                            message:
                                'Tap "Lock $_selectedGrade" above to unlock the next class.',
                          )
                        else
                          ...filteredStudents.map((stu) {
                            final sid = stu['_id'].toString();
                            final dec = _studentDecisions[sid] ??
                                {'action': 'REPEAT', 'targetClass': ''};
                            final action = dec['action'] ?? 'REPEAT';
                            final dueObj = _duesMap[sid];
                            final dueAmt = (dueObj is Map &&
                                    dueObj['totalPending'] is num)
                                ? dueObj['totalPending'] as num
                                : 0;

                            return Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              padding: const EdgeInsets.all(13),
                              decoration: BoxDecoration(
                                color: cardBg,
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(
                                  color: action == 'PROMOTE'
                                      ? StaffOpsColors.emerald
                                          .withValues(alpha: 0.45)
                                      : action == 'REPEAT'
                                          ? StaffOpsColors.amber
                                              .withValues(alpha: 0.45)
                                          : StaffOpsColors.rose
                                              .withValues(alpha: 0.45),
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Expanded(
                                        child: Text(
                                          (stu['name'] ?? '').toString(),
                                          style: TextStyle(
                                            fontSize: 13.5,
                                            fontWeight: FontWeight.w800,
                                            color: textPrimary,
                                          ),
                                        ),
                                      ),
                                      if (dueAmt > 0)
                                        OpsStatusPill(
                                          text: 'Due ${formatINR(dueAmt)}',
                                          color: StaffOpsColors.rose,
                                        )
                                      else
                                        const OpsStatusPill(
                                          text: 'No Dues',
                                          color: StaffOpsColors.emerald,
                                        ),
                                    ],
                                  ),
                                  Text(
                                    'ID: ${stu['enrollmentNo'] ?? 'N/A'}',
                                    style: TextStyle(
                                      fontSize: 11,
                                      color: textMuted,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  Wrap(
                                    spacing: 6,
                                    runSpacing: 6,
                                    children: [
                                      if (hasNext)
                                        ChoiceChip(
                                          label: Text(
                                              'Promote → ${dec['targetClass']?.isNotEmpty == true ? dec['targetClass'] : defNext}'),
                                          selected: action == 'PROMOTE',
                                          onSelected: (_) => setState(() {
                                            _studentDecisions[sid] = {
                                              'action': 'PROMOTE',
                                              'targetClass': dec['targetClass']
                                                          ?.isNotEmpty ==
                                                      true
                                                  ? dec['targetClass']!
                                                  : defNext,
                                            };
                                          }),
                                        ),
                                      ChoiceChip(
                                        label: const Text('Repeat'),
                                        selected: action == 'REPEAT',
                                        onSelected: (_) => setState(() {
                                          _studentDecisions[sid] = {
                                            'action': 'REPEAT',
                                            'targetClass': '',
                                          };
                                        }),
                                      ),
                                      ChoiceChip(
                                        label: Text(hasNext
                                            ? 'Left / Alumni'
                                            : 'Graduate'),
                                        selected: action == 'ALUMNI',
                                        onSelected: (_) => setState(() {
                                          _studentDecisions[sid] = {
                                            'action': 'ALUMNI',
                                            'targetClass': '',
                                          };
                                        }),
                                      ),
                                    ],
                                  ),
                                ],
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