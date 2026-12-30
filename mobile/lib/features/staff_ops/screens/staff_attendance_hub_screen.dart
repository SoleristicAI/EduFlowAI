import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/permissions_helper.dart';
import '../models/staff_ops_models.dart';
import '../widgets/staff_ops_widgets.dart';

String _formatIstTime(String? iso) {
  if (iso == null || iso.trim().isEmpty) return '';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return '';
  return DateFormat('hh:mm a').format(dt);
}

class StaffAttendanceHubScreen extends StatefulWidget {
  final String initialTab; // 'today' | 'register' | 'qr' | 'history' | 'leaves' | 'rules'
  const StaffAttendanceHubScreen({super.key, this.initialTab = 'today'});

  @override
  State<StaffAttendanceHubScreen> createState() =>
      _StaffAttendanceHubScreenState();
}

class _StaffAttendanceHubScreenState extends State<StaffAttendanceHubScreen> {
  // 'today' | 'history' | 'leaves' | 'rules'
  String _activeTab = 'today';
  // Inside Today tab: 'manual' | 'qr'
  String _todayMode = 'manual';
  // When true, QR & Manual list collapse into Submitted Summary with "Update Attendance" button
  bool _todaySubmitted = false;

  bool _isAdmin = false;

  // Today's data
  bool _loadingToday = true;
  bool _savingToday = false;
  bool _todayIsOffDay = false;
  String _todayOffTitle = '';
  List<StaffAttendanceRow> _todayRows = [];
  String _todaySearch = '';

  // Live QR state (for Today -> QR mode)
  String _qrPayload = '';
  String _qrSchoolName = 'Campus';
  String _qrLateCut = '08:15';
  String _qrHalfCut = '10:30';
  int _qrCountdown = 45;
  bool _loadingQr = false;
  Timer? _qrTimer;
  Timer? _qrScanPollTimer;
  final Set<String> _knownQrSigs = {};
  bool _seededQrSigs = false;
  String? _latestScanBanner;

  // History & Edit Tab state
  DateTime _historyDate = DateTime.now();
  bool _loadingHistory = false;
  bool _savingHistory = false;
  bool _historyEditing = false;
  bool _historyIsOffDay = false;
  String _historyOffTitle = '';
  List<StaffAttendanceRow> _historyRows = [];
  String _historySearch = '';

  // Staff Leaves
  List<StaffLeaveItem> _leaves = [];
  String _leaveFilter = 'Pending';
  String? _reviewingLeaveId;

  // Admin Rules
  final _lateCutCtrl = TextEditingController(text: '08:15');
  final _halfCutCtrl = TextEditingController(text: '10:30');
  final _lateRatioCtrl = TextEditingController(text: '3');
  final _paidLeaveCtrl = TextEditingController(text: '1');
  final _workingDaysCtrl = TextEditingController(text: '26');
  bool _savingRules = false;

  String get _todayStr => DateFormat('yyyy-MM-dd').format(DateTime.now());
  String get _historyDateStr => DateFormat('yyyy-MM-dd').format(_historyDate);

  @override
  void initState() {
    super.initState();
    if (widget.initialTab == 'qr') {
      _activeTab = 'today';
      _todayMode = 'qr';
    } else if (widget.initialTab == 'register') {
      _activeTab = 'today';
      _todayMode = 'manual';
    } else if (['history', 'leaves', 'rules'].contains(widget.initialTab)) {
      _activeTab = widget.initialTab;
    } else {
      _activeTab = 'today';
    }
    _init();
  }

  @override
  void dispose() {
    _qrTimer?.cancel();
    _qrScanPollTimer?.cancel();
    _lateCutCtrl.dispose();
    _halfCutCtrl.dispose();
    _lateRatioCtrl.dispose();
    _paidLeaveCtrl.dispose();
    _workingDaysCtrl.dispose();
    super.dispose();
  }

  Future<void> _init() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('user');
    if (raw != null) {
      final u = jsonDecode(raw);
      _isAdmin = (u['role'] ?? '').toString().toLowerCase() == 'admin';
    }
    if (mounted) setState(() {});
    await Future.wait([
      _fetchTodaySheet(),
      _fetchHistorySheet(),
      _fetchLeaves(),
      _fetchSettings(),
    ]);
    if (_activeTab == 'today' && _todayMode == 'qr' && !_todaySubmitted) {
      _startQrLoop();
    }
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

  // ==================== TODAY FETCH & LIVE QR POLLING ====================
  Future<void> _fetchTodaySheet({bool silent = false}) async {
    if (!silent && mounted) setState(() => _loadingToday = true);
    try {
      final res = await ApiClient.dio
          .get('/staff-ops/attendance/sheet?date=$_todayStr');
      final data = res.data as Map<String, dynamic>;
      final rawSheet = data['sheet'] is List ? data['sheet'] as List : [];
      final off = data['offDayInfo'] is Map
          ? data['offDayInfo'] as Map<String, dynamic>
          : {};
      final rows = rawSheet
          .whereType<Map<String, dynamic>>()
          .map(StaffAttendanceRow.fromJson)
          .toList();

      // Detect fresh QR scans for live banner
      String? freshAlert;
      for (final r in rows.where((x) => x.markedVia == 'QR' && x.isMarked)) {
        final sig =
            '${r.staffId}|${r.status}|${r.checkInTime ?? ''}|${r.checkOutTime ?? ''}';
        if (_seededQrSigs && !_knownQrSigs.contains(sig)) {
          final isOut =
              r.checkOutTime != null && r.checkOutTime!.trim().isNotEmpty;
          final t = _formatIstTime(isOut ? r.checkOutTime : r.checkInTime);
          freshAlert = isOut
              ? 'Check-Out: ${r.name} ($t)'
              : 'Marked ${r.status}: ${r.name} ($t)';
        }
        _knownQrSigs.add(sig);
      }
      _seededQrSigs = true;

      // Auto-detect if today is already fully marked (excluding self-locked) on initial load
      final bool allEditableMarked = rows.isNotEmpty &&
          rows
              .where((r) => !r.isSelfLocked)
              .every((r) => r.status != 'Not Marked');

      if (!mounted) return;
      setState(() {
        _todayIsOffDay = off['isOffDay'] == true;
        _todayOffTitle = (off['title'] ?? '').toString();
        _todayRows = rows;
        if (!silent && allEditableMarked && widget.initialTab != 'qr') {
          _todaySubmitted = true;
        }
        if (freshAlert != null) _latestScanBanner = freshAlert;
        _loadingToday = false;
      });

      if (freshAlert != null) {
        HapticFeedback.mediumImpact();
        Future.delayed(const Duration(seconds: 5), () {
          if (mounted && _latestScanBanner == freshAlert) {
            setState(() => _latestScanBanner = null);
          }
        });
      }
    } catch (_) {
      if (!silent && mounted) {
        setState(() => _loadingToday = false);
        _snack('Failed to load today\'s staff register', isError: true);
      }
    }
  }

  Future<void> _fetchQrToken() async {
    if (mounted) setState(() => _loadingQr = true);
    try {
      final res = await ApiClient.dio.get('/staff-ops/qr/token');
      final d = res.data as Map<String, dynamic>;
      if (mounted) {
        setState(() {
          _qrPayload = (d['qrPayload'] ?? '').toString();
          _qrSchoolName = (d['schoolName'] ?? 'Campus').toString();
          _qrLateCut = (d['checkInCutOff'] ?? '08:15').toString();
          _qrHalfCut = (d['halfDayCutOff'] ?? '10:30').toString();
          _qrCountdown = (d['expiresInSec'] is num)
              ? (d['expiresInSec'] as num).toInt()
              : 45;
          _loadingQr = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingQr = false);
    }
  }

  void _stopQrLoop() {
    _qrTimer?.cancel();
    _qrScanPollTimer?.cancel();
  }

  void _startQrLoop() {
    _stopQrLoop();
    _fetchQrToken();
    _fetchTodaySheet(silent: true);

    _qrTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted ||
          _activeTab != 'today' ||
          _todayMode != 'qr' ||
          _todaySubmitted) {
        return;
      }
      if (_qrCountdown <= 1) {
        _fetchQrToken();
      } else {
        setState(() => _qrCountdown--);
      }
    });

    _qrScanPollTimer = Timer.periodic(const Duration(seconds: 3), (_) {
      if (!mounted ||
          _activeTab != 'today' ||
          _todayMode != 'qr' ||
          _todaySubmitted) {
        return;
      }
      _fetchTodaySheet(silent: true);
    });
  }

  void _switchMainTab(String tab) {
    setState(() => _activeTab = tab);
    if (tab == 'today' && _todayMode == 'qr' && !_todaySubmitted) {
      _startQrLoop();
    } else {
      _stopQrLoop();
    }
    if (tab == 'history') _fetchHistorySheet();
  }

  void _switchTodayMode(String mode) {
    setState(() => _todayMode = mode);
    if (mode == 'qr' && !_todaySubmitted) {
      _startQrLoop();
    } else {
      _stopQrLoop();
      _fetchTodaySheet(silent: true);
    }
  }

  Future<void> _submitTodayAttendance({bool fromQrMode = false}) async {
    final unmarkedEditable = _todayRows
        .where((r) => !r.isSelfLocked && r.status == 'Not Marked')
        .toList();

    bool markUnmarkedAbsent = false;
    if (fromQrMode && unmarkedEditable.isNotEmpty) {
      final choice = await showDialog<String>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: StaffOpsColors.cardOf(ctx),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
          title: Text(
            'Submit Today\'s Attendance?',
            style: TextStyle(
              fontWeight: FontWeight.w900,
              color: StaffOpsColors.textDarkOf(ctx),
            ),
          ),
          content: Text(
            '${_todayRows.where((r) => r.status != 'Not Marked').length} staff marked. ${unmarkedEditable.length} staff haven\'t scanned yet. How do you want to submit?',
            style: TextStyle(
              fontSize: 12.5,
              color: StaffOpsColors.textMutedOf(ctx),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, 'cancel'),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(ctx, 'only_marked'),
              child: const Text('Keep Unmarked'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, 'mark_absent'),
              style: ElevatedButton.styleFrom(
                backgroundColor: StaffOpsColors.primaryDark,
                foregroundColor: Colors.white,
              ),
              child: const Text('Mark Remaining Absent'),
            ),
          ],
        ),
      );
      if (choice == null || choice == 'cancel') return;
      markUnmarkedAbsent = choice == 'mark_absent';
    }

    final records = <Map<String, dynamic>>[];
    for (final r in _todayRows) {
      if (r.isSelfLocked) continue;
      if (r.status == 'Not Marked') {
        if (markUnmarkedAbsent) {
          records.add({
            'staffId': r.staffId,
            'status': 'Absent',
            'remarks': 'Did not scan QR',
          });
        }
      } else {
        records.add({
          'staffId': r.staffId,
          'status': r.status,
          'remarks': r.remarks,
        });
      }
    }

    if (records.isEmpty && _todayRows.every((r) => r.status == 'Not Marked')) {
      _snack('Mark or scan at least one staff member first.', isError: true);
      return;
    }

    setState(() => _savingToday = true);
    try {
      if (records.isNotEmpty) {
        await ApiClient.dio.post(
          '/staff-ops/attendance/mark',
          data: {'date': _todayStr, 'records': records},
        );
      }
      _stopQrLoop();
      await _fetchTodaySheet(silent: true);
      await _fetchHistorySheet(silent: true);
      if (mounted) {
        setState(() {
          _todaySubmitted = true;
          _savingToday = false;
        });
      }
      _snack('Today\'s attendance submitted & saved!');
    } catch (_) {
      if (mounted) setState(() => _savingToday = false);
      _snack('Failed to submit attendance', isError: true);
    }
  }

  // ==================== HISTORY TAB (ANY DATE VIEW & UPDATE) ====================
  Future<void> _fetchHistorySheet({bool silent = false}) async {
    if (!silent && mounted) setState(() => _loadingHistory = true);
    try {
      final res = await ApiClient.dio
          .get('/staff-ops/attendance/sheet?date=$_historyDateStr');
      final data = res.data as Map<String, dynamic>;
      final rawSheet = data['sheet'] is List ? data['sheet'] as List : [];
      final off = data['offDayInfo'] is Map
          ? data['offDayInfo'] as Map<String, dynamic>
          : {};
      if (mounted) {
        setState(() {
          _historyIsOffDay = off['isOffDay'] == true;
          _historyOffTitle = (off['title'] ?? '').toString();
          _historyRows = rawSheet
              .whereType<Map<String, dynamic>>()
              .map(StaffAttendanceRow.fromJson)
              .toList();
          _loadingHistory = false;
        });
      }
    } catch (_) {
      if (!silent && mounted) setState(() => _loadingHistory = false);
    }
  }

  Future<void> _saveHistoryUpdates() async {
    final records = _historyRows
        .where((r) => !r.isSelfLocked && r.status != 'Not Marked')
        .map((r) => {
              'staffId': r.staffId,
              'status': r.status,
              'remarks': r.remarks,
            })
        .toList();

    if (records.isEmpty) {
      _snack('No records selected to update.', isError: true);
      return;
    }

    setState(() => _savingHistory = true);
    try {
      final res = await ApiClient.dio.post(
        '/staff-ops/attendance/mark',
        data: {'date': _historyDateStr, 'records': records},
      );
      _snack((res.data?['message'] ?? 'Attendance updated!').toString());
      setState(() => _historyEditing = false);
      await _fetchHistorySheet(silent: true);
      if (_historyDateStr == _todayStr) await _fetchTodaySheet(silent: true);
    } catch (_) {
      _snack('Failed to update attendance', isError: true);
    } finally {
      if (mounted) setState(() => _savingHistory = false);
    }
  }

  // ==================== LEAVES & RULES ====================
  Future<void> _fetchLeaves() async {
    try {
      final res = await ApiClient.dio.get('/staff-ops/leaves/list?scope=all');
      final raw = res.data is List ? res.data as List : [];
      if (mounted) {
        setState(() {
          _leaves = raw
              .whereType<Map<String, dynamic>>()
              .map(StaffLeaveItem.fromJson)
              .toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _fetchSettings() async {
    try {
      final res = await ApiClient.dio.get('/staff-ops/settings');
      final s = res.data?['settings'];
      if (s is Map && mounted) {
        _lateCutCtrl.text = (s['checkInCutOff'] ?? '08:15').toString();
        _halfCutCtrl.text = (s['halfDayCutOff'] ?? '10:30').toString();
        _lateRatioCtrl.text = (s['lateToHalfDayRatio'] ?? 3).toString();
        _paidLeaveCtrl.text = (s['paidLeavesPerMonth'] ?? 1).toString();
        _workingDaysCtrl.text = (s['workingDaysPerMonth'] ?? 26).toString();
      }
    } catch (_) {}
  }

  Future<void> _reviewLeave(String id, String status, bool isPaid) async {
    setState(() => _reviewingLeaveId = id);
    try {
      final res = await ApiClient.dio.put(
        '/staff-ops/leaves/review/$id',
        data: {'status': status, 'isPaid': isPaid},
      );
      _snack((res.data?['message'] ?? 'Leave $status').toString());
      await Future.wait([_fetchLeaves(), _fetchTodaySheet(silent: true)]);
    } catch (_) {
      _snack('Failed to update leave status', isError: true);
    } finally {
      if (mounted) setState(() => _reviewingLeaveId = null);
    }
  }

  Future<void> _saveRules() async {
    setState(() => _savingRules = true);
    try {
      final res = await ApiClient.dio.put(
        '/staff-ops/settings',
        data: {
          'checkInCutOff': _lateCutCtrl.text.trim(),
          'halfDayCutOff': _halfCutCtrl.text.trim(),
          'lateToHalfDayRatio': int.tryParse(_lateRatioCtrl.text.trim()) ?? 3,
          'paidLeavesPerMonth': int.tryParse(_paidLeaveCtrl.text.trim()) ?? 1,
          'workingDaysPerMonth':
              int.tryParse(_workingDaysCtrl.text.trim()) ?? 26,
        },
      );
      _snack((res.data?['message'] ?? 'Rules saved!').toString());
    } catch (_) {
      _snack('Failed to save rules', isError: true);
    } finally {
      if (mounted) setState(() => _savingRules = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pendingLeavesCnt = _leaves.where((l) => l.status == 'Pending').length;

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Staff Attendance & QR',
            subtitle: 'Manual & Live QR Desk • Saved Daily History • Leaves',
            onBack: () => Navigator.of(context).pop(),
            bottom: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _tabChip('today', 'Today'),
                  const SizedBox(width: 8),
                  _tabChip('history', 'History & Edit'),
                  const SizedBox(width: 8),
                  _tabChip('leaves', 'Leaves ($pendingLeavesCnt)'),
                  if (_isAdmin) ...[
                    const SizedBox(width: 8),
                    _tabChip('rules', 'Rules'),
                  ],
                ],
              ),
            ),
          ),
          Expanded(
            child: _activeTab == 'today'
                ? _buildTodayUnifiedTab()
                : _activeTab == 'history'
                    ? _buildHistoryTab()
                    : _activeTab == 'leaves'
                        ? _buildLeavesTab()
                        : _buildRulesTab(),
          ),
        ],
      ),
    );
  }

  Widget _tabChip(String id, String label) {
    final active = _activeTab == id;
    return GestureDetector(
      onTap: () => _switchMainTab(id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: active ? Colors.white : Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w900,
            color: active ? StaffOpsColors.primaryDark : Colors.white,
          ),
        ),
      ),
    );
  }

  // ==================== TAB 1: UNIFIED TODAY (MANUAL + QR + SUBMITTED LOCK) ====================
  Widget _buildTodayUnifiedTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    if (_loadingToday) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_todayIsOffDay) {
      return Padding(
        padding: const EdgeInsets.all(20),
        child: OpsEmptyState(
          icon: Icons.lock_clock_rounded,
          title: _todayOffTitle.isNotEmpty ? _todayOffTitle : 'Campus Closed',
          message:
              'Staff attendance is paused on Sundays and declared holidays.',
        ),
      );
    }

    final pCount = _todayRows.where((r) => r.status == 'Present').length;
    final lCount = _todayRows.where((r) => r.status == 'Late').length;
    final hCount = _todayRows.where((r) => r.status == 'Half-Day').length;
    final aCount = _todayRows.where((r) => r.status == 'Absent').length;
    final markedCount = _todayRows.where((r) => r.status != 'Not Marked').length;

    // STATE A: ALREADY SUBMITTED -> HIDE QR & LIST, SHOW SUMMARY + UPDATE BUTTON
    if (_todaySubmitted) {
      return RefreshIndicator(
        onRefresh: _fetchTodaySheet,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: cardBg,
                borderRadius: BorderRadius.circular(26),
                border: Border.all(
                  color: StaffOpsColors.emerald.withValues(alpha: 0.5),
                  width: 1.6,
                ),
              ),
              child: Column(
                children: [
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: StaffOpsColors.emerald.withValues(alpha: 0.14),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(
                      Icons.verified_rounded,
                      color: StaffOpsColors.emerald,
                      size: 40,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Today\'s Attendance Submitted!',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                      color: textPrimary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${DateFormat('EEEE, dd MMM yyyy').format(DateTime.now())} • $markedCount / ${_todayRows.length} Saved',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: textMuted,
                    ),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      _miniStat('P', pCount, StaffOpsColors.emerald),
                      const SizedBox(width: 6),
                      _miniStat('Late', lCount, StaffOpsColors.amber),
                      const SizedBox(width: 6),
                      _miniStat('Half', hCount, const Color(0xFFEA580C)),
                      const SizedBox(width: 6),
                      _miniStat('Abs', aCount, StaffOpsColors.rose),
                    ],
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: () {
                        setState(() => _todaySubmitted = false);
                        if (_todayMode == 'qr') _startQrLoop();
                      },
                      icon: const Icon(Icons.edit_rounded, size: 17),
                      label: const Text('Update Attendance (Manual / QR)'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: StaffOpsColors.primaryDark,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(15),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'TODAY\'S SAVED LOG (${_todayRows.length})',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w900,
                color: textMuted,
              ),
            ),
            const SizedBox(height: 8),
            ..._todayRows.map((r) {
              final inTime = _formatIstTime(r.checkInTime);
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: borderCol),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            r.name,
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 13.5,
                              color: textPrimary,
                            ),
                          ),
                          Text(
                            '${formatRoleLabel(r.role)}${r.markedVia != null ? ' • ${r.markedVia}' : ''}${inTime.isNotEmpty ? ' • $inTime' : ''}',
                            style: TextStyle(fontSize: 11, color: textMuted),
                          ),
                        ],
                      ),
                    ),
                    OpsStatusPill(
                      text: r.status,
                      color: _statusColor(r.status),
                    ),
                  ],
                ),
              );
            }),
          ],
        ),
      );
    }

    // STATE B: ACTIVE MARKING WORKSPACE (MANUAL LIST OR LIVE QR TOGGLE)
    return Column(
      children: [
        // 2-WAY MODE SWITCHER RIGHT INSIDE THE SAME TAB
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
          child: Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              color: cardBg,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: borderCol),
            ),
            child: Row(
              children: [
                Expanded(
                  child: GestureDetector(
                    onTap: () => _switchTodayMode('manual'),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        color: _todayMode == 'manual'
                            ? StaffOpsColors.primary
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(
                            Icons.checklist_rounded,
                            size: 16,
                            color: _todayMode == 'manual'
                                ? Colors.white
                                : textMuted,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            'Manual List',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w900,
                              color: _todayMode == 'manual'
                                  ? Colors.white
                                  : textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: GestureDetector(
                    onTap: () => _switchTodayMode('qr'),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        color: _todayMode == 'qr'
                            ? StaffOpsColors.primary
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(
                            Icons.qr_code_2_rounded,
                            size: 16,
                            color:
                                _todayMode == 'qr' ? Colors.white : textMuted,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            'Live QR Desk',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w900,
                              color:
                                  _todayMode == 'qr' ? Colors.white : textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),

        // SWITCH CONTENT: MANUAL LIST vs LIVE QR
        Expanded(
          child: _todayMode == 'manual'
              ? _buildManualMarkingArea(pCount, lCount, hCount, aCount)
              : _buildLiveQrMarkingArea(),
        ),
      ],
    );
  }

  Widget _buildManualMarkingArea(
      int pCount, int lCount, int hCount, int aCount) {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final filtered = _todayRows.where((r) {
      final q = _todaySearch.trim().toLowerCase();
      if (q.isEmpty) return true;
      return r.name.toLowerCase().contains(q) ||
          r.employeeId.toLowerCase().contains(q) ||
          r.role.toLowerCase().contains(q);
    }).toList();

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          child: Column(
            children: [
              Row(
                children: [
                  _miniStat('P', pCount, StaffOpsColors.emerald),
                  const SizedBox(width: 6),
                  _miniStat('Late', lCount, StaffOpsColors.amber),
                  const SizedBox(width: 6),
                  _miniStat('Half', hCount, const Color(0xFFEA580C)),
                  const SizedBox(width: 6),
                  _miniStat('Abs', aCount, StaffOpsColors.rose),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      onChanged: (v) => setState(() => _todaySearch = v),
                      style: TextStyle(color: textPrimary, fontSize: 13),
                      decoration: InputDecoration(
                        hintText: 'Search staff name or ID...',
                        prefixIcon: const Icon(Icons.search, size: 18),
                        filled: true,
                        fillColor: cardBg,
                        isDense: true,
                        contentPadding: const EdgeInsets.symmetric(
                            vertical: 10, horizontal: 12),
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
                  ),
                  const SizedBox(width: 8),
                  TextButton(
                    onPressed: () {
                      setState(() {
                        for (final r in _todayRows) {
                          if (!r.isSelfLocked &&
                              !r.onApprovedLeave &&
                              r.status == 'Not Marked') {
                            r.status = 'Present';
                          }
                        }
                      });
                    },
                    style: TextButton.styleFrom(
                      backgroundColor:
                          StaffOpsColors.emerald.withValues(alpha: 0.14),
                      foregroundColor: StaffOpsColors.emerald,
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 10),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(13),
                      ),
                    ),
                    child: const Text('Fill P',
                        style: TextStyle(fontWeight: FontWeight.w900)),
                  ),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
            itemCount: filtered.length,
            itemBuilder: (_, idx) => _buildEditableStaffCard(
              filtered[idx],
              cardBg,
              borderCol,
              textPrimary,
              textMuted,
            ),
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
            child: SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _savingToday
                    ? null
                    : () => _submitTodayAttendance(fromQrMode: false),
                icon: const Icon(Icons.check_circle_rounded, size: 18),
                label: Text(_savingToday
                    ? 'Submitting...'
                    : 'Submit Today\'s Attendance'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: StaffOpsColors.primaryDark,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                  textStyle: const TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 13.5,
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildLiveQrMarkingArea() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final scannedRows = _todayRows
        .where((r) => r.markedVia == 'QR' && r.isMarked)
        .toList()
      ..sort((a, b) => (b.checkInTime ?? '').compareTo(a.checkInTime ?? ''));

    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
            children: [
              if (_latestScanBanner != null)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  decoration: BoxDecoration(
                    color: StaffOpsColors.emerald,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.verified_rounded,
                          color: Colors.white, size: 20),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _latestScanBanner!,
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w900,
                            fontSize: 12.5,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

              // LIVE QR BOX
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(26),
                  border: Border.all(color: borderCol),
                ),
                child: Column(
                  children: [
                    Text(
                      '$_qrSchoolName • Live QR Desk',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        OpsStatusPill(
                          text:
                              'Scanned: ${scannedRows.length} / ${_todayRows.length}',
                          color: StaffOpsColors.emerald,
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 11, vertical: 5),
                          decoration: BoxDecoration(
                            color: StaffOpsColors.primary,
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Text(
                            'Rotates in ${_qrCountdown}s',
                            style: const TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w900,
                              fontSize: 11,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(22),
                        border: Border.all(
                          color: StaffOpsColors.primary.withValues(alpha: 0.4),
                          width: 2,
                        ),
                      ),
                      child: _loadingQr || _qrPayload.isEmpty
                          ? const SizedBox(
                              width: 210,
                              height: 210,
                              child: Center(child: CircularProgressIndicator()),
                            )
                          : QrImageView(
                              data: _qrPayload,
                              version: QrVersions.auto,
                              size: 210,
                              backgroundColor: Colors.white,
                            ),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      alignment: WrapAlignment.center,
                      children: [
                        OutlinedButton.icon(
                          onPressed: _fetchQrToken,
                          icon: const Icon(Icons.refresh_rounded, size: 15),
                          label: const Text('Rotate QR'),
                        ),
                        if (_qrPayload.isNotEmpty)
                          OutlinedButton.icon(
                            onPressed: () {
                              Clipboard.setData(
                                  ClipboardData(text: _qrPayload));
                              _snack('Live QR token copied!');
                            },
                            icon: const Icon(Icons.copy_rounded, size: 15),
                            label: const Text('Copy Token'),
                          ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Late After: $_qrLateCut IST  •  Half-Day After: $_qrHalfCut IST',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: textMuted,
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 16),

              // LIVE SCANNED NAMES + EXACT TIME LIST
              Text(
                'LIVE SCANNED TODAY (${scannedRows.length})',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w900,
                  color: textMuted,
                  letterSpacing: 0.8,
                ),
              ),
              const SizedBox(height: 8),
              if (scannedRows.isEmpty)
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: borderCol),
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    'Waiting for staff to scan the QR above — names & scan times will appear here automatically.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: textMuted,
                    ),
                  ),
                )
              else
                ...scannedRows.map((r) {
                  final inTime = _formatIstTime(r.checkInTime);
                  final outTime = _formatIstTime(r.checkOutTime);
                  return Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.symmetric(
                        horizontal: 14, vertical: 11),
                    decoration: BoxDecoration(
                      color: cardBg,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: borderCol),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.verified_rounded,
                            color: StaffOpsColors.emerald, size: 19),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                r.name,
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 13.5,
                                  color: textPrimary,
                                ),
                              ),
                              Text(
                                '${formatRoleLabel(r.role)} • In: ${inTime.isEmpty ? '--' : inTime}${outTime.isNotEmpty ? ' • Out: $outTime' : ''}',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: textMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        OpsStatusPill(
                          text: r.status,
                          color: _statusColor(r.status),
                        ),
                      ],
                    ),
                  );
                }),
            ],
          ),
        ),

        // BOTTOM SUBMIT BUTTON FOR QR MODE
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
            child: SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _savingToday
                    ? null
                    : () => _submitTodayAttendance(fromQrMode: true),
                icon: const Icon(Icons.check_circle_rounded, size: 18),
                label: Text(_savingToday
                    ? 'Submitting...'
                    : 'Submit Attendance (${scannedRows.length} Scanned)'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: StaffOpsColors.emerald,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                  textStyle: const TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 13.5,
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  // ==================== TAB 2: SAVED DAILY HISTORY & UPDATE ANY DATE ====================
  Widget _buildHistoryTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final filtered = _historyRows.where((r) {
      final q = _historySearch.trim().toLowerCase();
      if (q.isEmpty) return true;
      return r.name.toLowerCase().contains(q) ||
          r.employeeId.toLowerCase().contains(q) ||
          r.role.toLowerCase().contains(q);
    }).toList();

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: borderCol),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    IconButton(
                      onPressed: () {
                        setState(() {
                          _historyDate =
                              _historyDate.subtract(const Duration(days: 1));
                          _historyEditing = false;
                        });
                        _fetchHistorySheet();
                      },
                      icon: Icon(Icons.chevron_left_rounded, color: textPrimary),
                    ),
                    GestureDetector(
                      onTap: () async {
                        final p = await showDatePicker(
                          context: context,
                          initialDate: _historyDate,
                          firstDate: DateTime(2024),
                          lastDate: DateTime.now(),
                        );
                        if (p != null) {
                          setState(() {
                            _historyDate = p;
                            _historyEditing = false;
                          });
                          _fetchHistorySheet();
                        }
                      },
                      child: Text(
                        _historyDateStr == _todayStr
                            ? 'Today • $_historyDateStr'
                            : DateFormat('EEE, dd MMM yyyy')
                                .format(_historyDate),
                        style: TextStyle(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w900,
                          color: textPrimary,
                        ),
                      ),
                    ),
                    IconButton(
                      onPressed: _historyDateStr == _todayStr
                          ? null
                          : () {
                              setState(() {
                                _historyDate =
                                    _historyDate.add(const Duration(days: 1));
                                _historyEditing = false;
                              });
                              _fetchHistorySheet();
                            },
                      icon: Icon(Icons.chevron_right_rounded,
                          color: _historyDateStr == _todayStr
                              ? textMuted
                              : textPrimary),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      onChanged: (v) => setState(() => _historySearch = v),
                      style: TextStyle(color: textPrimary, fontSize: 13),
                      decoration: InputDecoration(
                        hintText: 'Search staff in saved record...',
                        prefixIcon: const Icon(Icons.search, size: 18),
                        filled: true,
                        fillColor: cardBg,
                        isDense: true,
                        contentPadding: const EdgeInsets.symmetric(
                            vertical: 10, horizontal: 12),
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
                  ),
                  if (!_historyIsOffDay) ...[
                    const SizedBox(width: 8),
                    ElevatedButton.icon(
                      onPressed: () => setState(
                          () => _historyEditing = !_historyEditing),
                      icon: Icon(
                        _historyEditing
                            ? Icons.close_rounded
                            : Icons.edit_rounded,
                        size: 15,
                      ),
                      label: Text(_historyEditing ? 'Cancel' : 'Update'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _historyEditing
                            ? StaffOpsColors.rose
                            : StaffOpsColors.primaryDark,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(
                            horizontal: 12, vertical: 10),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(13),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: _loadingHistory
              ? const Center(child: CircularProgressIndicator())
              : _historyIsOffDay
                  ? Padding(
                      padding: const EdgeInsets.all(20),
                      child: OpsEmptyState(
                        icon: Icons.weekend_rounded,
                        title: _historyOffTitle.isNotEmpty
                            ? _historyOffTitle
                            : 'Campus Off Day',
                        message:
                            'No staff attendance register on holidays or Sundays.',
                      ),
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
                      itemCount: filtered.length,
                      itemBuilder: (_, idx) {
                        final r = filtered[idx];
                        if (_historyEditing) {
                          return _buildEditableStaffCard(
                              r, cardBg, borderCol, textPrimary, textMuted);
                        }
                        final inT = _formatIstTime(r.checkInTime);
                        final outT = _formatIstTime(r.checkOutTime);
                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 11),
                          decoration: BoxDecoration(
                            color: cardBg,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: borderCol),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      r.name,
                                      style: TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 13.5,
                                        color: textPrimary,
                                      ),
                                    ),
                                    Text(
                                      '${formatRoleLabel(r.role)} • ${r.markedVia ?? 'Not Marked'}${inT.isNotEmpty ? ' • In $inT' : ''}${outT.isNotEmpty ? ' • Out $outT' : ''}',
                                      style: TextStyle(
                                          fontSize: 11, color: textMuted),
                                    ),
                                  ],
                                ),
                              ),
                              OpsStatusPill(
                                text: r.status,
                                color: _statusColor(r.status),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
        ),
        if (_historyEditing && !_historyIsOffDay)
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
              child: SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _savingHistory ? null : _saveHistoryUpdates,
                  icon: const Icon(Icons.save_rounded, size: 18),
                  label: Text(_savingHistory
                      ? 'Saving Updates...'
                      : 'Save Updated Attendance ($_historyDateStr)'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: StaffOpsColors.emerald,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildEditableStaffCard(
    StaffAttendanceRow st,
    Color cardBg,
    Color borderCol,
    Color textPrimary,
    Color textMuted,
  ) {
    final inT = _formatIstTime(st.checkInTime);
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: borderCol),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      st.name,
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w800,
                        color: textPrimary,
                      ),
                    ),
                    Text(
                      '${formatRoleLabel(st.role)} • ${st.employeeId}${st.markedVia == 'QR' ? ' • QR ${inT.isNotEmpty ? inT : ''}' : ''}',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              OpsStatusPill(
                text: st.status,
                color: _statusColor(st.status),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (st.isSelfLocked)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: StaffOpsColors.amber.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Row(
                children: [
                  Icon(Icons.lock_outline_rounded,
                      size: 15, color: StaffOpsColors.amber),
                  SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Self Locked — Use QR Scan or Admin Approval',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: StaffOpsColors.amber,
                      ),
                    ),
                  ),
                ],
              ),
            )
          else
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                _statusBtn(st, 'Present', 'P', StaffOpsColors.emerald),
                _statusBtn(st, 'Late', 'Late', StaffOpsColors.amber),
                _statusBtn(st, 'Half-Day', 'Half', const Color(0xFFEA580C)),
                _statusBtn(st, 'Absent', 'Absent', StaffOpsColors.rose),
                _statusBtn(st, 'Paid Leave', 'CL/SL', StaffOpsColors.indigo),
                _statusBtn(st, 'Unpaid Leave', 'LWP', StaffOpsColors.textMuted),
              ],
            ),
        ],
      ),
    );
  }

  Widget _miniStat(String label, int val, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.13),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: color.withValues(alpha: 0.3)),
        ),
        child: Column(
          children: [
            Text(
              label.toUpperCase(),
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w900,
                color: color,
              ),
            ),
            Text(
              '$val',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w900,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _statusBtn(
      StaffAttendanceRow st, String statusVal, String label, Color color) {
    final active = st.status == statusVal;
    return GestureDetector(
      onTap: () => setState(() => st.status = statusVal),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
        decoration: BoxDecoration(
          color: active ? color : StaffOpsColors.inputBgOf(context),
          borderRadius: BorderRadius.circular(11),
          border: Border.all(
            color: active ? color : StaffOpsColors.borderOf(context),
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

  Color _statusColor(String status) {
    switch (status) {
      case 'Present':
        return StaffOpsColors.emerald;
      case 'Late':
        return StaffOpsColors.amber;
      case 'Half-Day':
        return const Color(0xFFEA580C);
      case 'Absent':
        return StaffOpsColors.rose;
      case 'Paid Leave':
      case 'Unpaid Leave':
        return StaffOpsColors.indigo;
      default:
        return StaffOpsColors.textMuted;
    }
  }

  // ==================== TAB 3: LEAVES ====================
  Widget _buildLeavesTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final filtered = _leaveFilter == 'ALL'
        ? _leaves
        : _leaves.where((l) => l.status == _leaveFilter).toList();

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: ['Pending', 'Approved', 'Rejected', 'ALL'].map((st) {
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(st),
                    selected: _leaveFilter == st,
                    onSelected: (_) => setState(() => _leaveFilter = st),
                  ),
                );
              }).toList(),
            ),
          ),
        ),
        Expanded(
          child: filtered.isEmpty
              ? const Padding(
                  padding: EdgeInsets.all(20),
                  child: OpsEmptyState(
                    icon: Icons.event_available_rounded,
                    title: 'No Staff Leaves Found',
                    message:
                        'Staff leave applications matching this filter appear here.',
                  ),
                )
              : ListView.builder(
                  padding: const EdgeInsets.fromLTRB(16, 6, 16, 24),
                  itemCount: filtered.length,
                  itemBuilder: (_, idx) {
                    final lv = filtered[idx];
                    final busy = _reviewingLeaveId == lv.id;
                    return Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(15),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: borderCol),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      lv.staffName,
                                      style: TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w800,
                                        color: textPrimary,
                                      ),
                                    ),
                                    Text(
                                      '${formatRoleLabel(lv.staffRole)} • ${lv.employeeId}',
                                      style: TextStyle(
                                        fontSize: 11,
                                        color: textMuted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              OpsStatusPill(
                                text: lv.status,
                                color: lv.status == 'Approved'
                                    ? StaffOpsColors.emerald
                                    : lv.status == 'Rejected'
                                        ? StaffOpsColors.rose
                                        : StaffOpsColors.amber,
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(11),
                            decoration: BoxDecoration(
                              color: inputBg,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${lv.leaveType} • ${lv.totalDays} day(s) (${lv.fromDate}${lv.toDate != lv.fromDate ? ' → ${lv.toDate}' : ''})',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    color: StaffOpsColors.primary,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  lv.reason,
                                  style: TextStyle(
                                      fontSize: 12, color: textPrimary),
                                ),
                              ],
                            ),
                          ),
                          if (lv.status == 'Pending') ...[
                            const SizedBox(height: 10),
                            if (lv.canApprove)
                              Row(
                                children: [
                                  Expanded(
                                    child: ElevatedButton(
                                      onPressed: busy
                                          ? null
                                          : () => _reviewLeave(
                                              lv.id, 'Approved', true),
                                      style: ElevatedButton.styleFrom(
                                        backgroundColor: StaffOpsColors.emerald,
                                        foregroundColor: Colors.white,
                                      ),
                                      child: const Text('Paid'),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: ElevatedButton(
                                      onPressed: busy
                                          ? null
                                          : () => _reviewLeave(
                                              lv.id, 'Approved', false),
                                      style: ElevatedButton.styleFrom(
                                        backgroundColor: StaffOpsColors.amber,
                                        foregroundColor: Colors.white,
                                      ),
                                      child: const Text('Unpaid'),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: ElevatedButton(
                                      onPressed: busy
                                          ? null
                                          : () => _reviewLeave(
                                              lv.id, 'Rejected', false),
                                      style: ElevatedButton.styleFrom(
                                        backgroundColor: StaffOpsColors.rose,
                                        foregroundColor: Colors.white,
                                      ),
                                      child: const Text('Reject'),
                                    ),
                                  ),
                                ],
                              )
                            else
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 8),
                                decoration: BoxDecoration(
                                  color: StaffOpsColors.amber
                                      .withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: const Row(
                                  children: [
                                    Icon(Icons.lock_outline_rounded,
                                        size: 14, color: StaffOpsColors.amber),
                                    SizedBox(width: 6),
                                    Text(
                                      'Requires Principal / School Admin Approval',
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                        color: StaffOpsColors.amber,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                          ],
                        ],
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  // ==================== TAB 4: ADMIN RULES ====================
  Widget _buildRulesTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: cardBg,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: borderCol),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'School Timing & Payroll Rules',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w900,
                  color: textPrimary,
                ),
              ),
              const SizedBox(height: 14),
              _ruleField('Late Cut-Off Time (HH:mm IST)', _lateCutCtrl),
              _ruleField('Half-Day Cut-Off Time (HH:mm IST)', _halfCutCtrl),
              _ruleField(
                  'Late Penalty (N Lates = 1 Half-Day)', _lateRatioCtrl,
                  isNum: true),
              _ruleField('Free Paid Leaves / Month', _paidLeaveCtrl,
                  isNum: true),
              _ruleField('Working Days Basis / Month', _workingDaysCtrl,
                  isNum: true),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _savingRules ? null : _saveRules,
                  icon: const Icon(Icons.save_rounded, size: 18),
                  label: Text(_savingRules ? 'Saving...' : 'Save School Rules'),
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
      ],
    );
  }

  Widget _ruleField(String label, TextEditingController ctrl,
      {bool isNum = false}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextField(
        controller: ctrl,
        keyboardType: isNum ? TextInputType.number : TextInputType.text,
        style: TextStyle(color: StaffOpsColors.textDarkOf(context)),
        decoration: InputDecoration(
          labelText: label,
          filled: true,
          fillColor: StaffOpsColors.inputBgOf(context),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: BorderSide(color: StaffOpsColors.borderOf(context)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: BorderSide(color: StaffOpsColors.borderOf(context)),
          ),
        ),
      ),
    );
  }
}