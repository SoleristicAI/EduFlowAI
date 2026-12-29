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

class StaffAttendanceHubScreen extends StatefulWidget {
  final String initialTab; // 'register' | 'qr' | 'leaves' | 'rules'
  const StaffAttendanceHubScreen({super.key, this.initialTab = 'register'});

  @override
  State<StaffAttendanceHubScreen> createState() =>
      _StaffAttendanceHubScreenState();
}

class _StaffAttendanceHubScreenState extends State<StaffAttendanceHubScreen> {
  String _activeTab = 'register';
  bool _isAdmin = false;
  DateTime _selectedDate = DateTime.now();

  bool _loadingSheet = true;
  bool _savingSheet = false;
  bool _isOffDay = false;
  String _offDayTitle = '';
  List<StaffAttendanceRow> _rows = [];
  String _searchQuery = '';

  // Rotating QR + Live Scan Feed state
  String _qrPayload = '';
  String _qrSchoolName = 'Campus';
  String _qrLateCut = '08:15';
  String _qrHalfCut = '10:30';
  int _qrCountdown = 45;
  bool _loadingQr = false;
  Timer? _qrTimer;
  Timer? _qrScanPollTimer;
  final Set<String> _knownQrSignatures = {};
  bool _seededQrSignatures = false;
  String? _latestScanBanner;
  List<StaffAttendanceRow> _recentQrScans = [];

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

  String get _dateStr => DateFormat('yyyy-MM-dd').format(_selectedDate);
  String get _todayStr => DateFormat('yyyy-MM-dd').format(DateTime.now());

  @override
  void initState() {
    super.initState();
    _activeTab = widget.initialTab;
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
    await Future.wait([_fetchSheet(), _fetchLeaves(), _fetchSettings()]);
    if (_activeTab == 'qr') _startQrLoop();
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

  Future<void> _fetchSheet({bool silent = false}) async {
    if (!silent && mounted) setState(() => _loadingSheet = true);
    try {
      final res = await ApiClient.dio
          .get('/staff-ops/attendance/sheet?date=$_dateStr');
      final data = res.data as Map<String, dynamic>;
      final rawSheet = data['sheet'] is List ? data['sheet'] as List : [];
      final off = data['offDayInfo'] is Map
          ? data['offDayInfo'] as Map<String, dynamic>
          : {};
      if (mounted) {
        setState(() {
          _isOffDay = off['isOffDay'] == true;
          _offDayTitle = (off['title'] ?? '').toString();
          _rows = rawSheet
              .whereType<Map<String, dynamic>>()
              .map(StaffAttendanceRow.fromJson)
              .toList();
          _loadingSheet = false;
        });
      }
    } catch (_) {
      if (!silent && mounted) setState(() => _loadingSheet = false);
      if (!silent) _snack('Failed to load staff register', isError: true);
    }
  }

  Future<void> _pollTodayQrScans() async {
    try {
      final res = await ApiClient.dio
          .get('/staff-ops/attendance/sheet?date=$_todayStr');
      final data = res.data as Map<String, dynamic>;
      final rawSheet = data['sheet'] is List ? data['sheet'] as List : [];
      final rows = rawSheet
          .whereType<Map<String, dynamic>>()
          .map(StaffAttendanceRow.fromJson)
          .where((r) => r.markedVia == 'QR' && r.isMarked)
          .toList();

      String? freshAlert;
      for (final r in rows) {
        final sig =
            '${r.staffId}|${r.status}|${r.checkInTime ?? ''}|${r.checkOutTime ?? ''}';
        if (_seededQrSignatures && !_knownQrSignatures.contains(sig)) {
          final isOut =
              r.checkOutTime != null && r.checkOutTime!.trim().isNotEmpty;
          freshAlert = isOut
              ? 'Check-Out Recorded: ${r.name} (${r.status})'
              : 'Attendance Marked: ${r.name} (${r.status})';
        }
        _knownQrSignatures.add(sig);
      }
      _seededQrSignatures = true;

      if (mounted) {
        setState(() {
          _recentQrScans = rows;
          if (freshAlert != null) _latestScanBanner = freshAlert;
        });
        if (freshAlert != null) {
          HapticFeedback.mediumImpact();
          Future.delayed(const Duration(seconds: 5), () {
            if (mounted && _latestScanBanner == freshAlert) {
              setState(() => _latestScanBanner = null);
            }
          });
        }
      }
    } catch (_) {}
  }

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
      _snack('Failed to generate QR token', isError: true);
    }
  }

  void _startQrLoop() {
    _qrTimer?.cancel();
    _qrScanPollTimer?.cancel();
    _fetchQrToken();
    _pollTodayQrScans();

    _qrTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted || _activeTab != 'qr') return;
      if (_qrCountdown <= 1) {
        _fetchQrToken();
      } else {
        setState(() => _qrCountdown--);
      }
    });

    _qrScanPollTimer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (!mounted || _activeTab != 'qr') return;
      _pollTodayQrScans();
    });
  }

  void _switchTab(String tab) {
    setState(() => _activeTab = tab);
    if (tab == 'qr') {
      _startQrLoop();
    } else {
      _qrTimer?.cancel();
      _qrScanPollTimer?.cancel();
    }
  }

  Future<void> _openFullscreenQrKiosk() async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => _FullscreenQrKioskPage(
          schoolName: _qrSchoolName,
          lateCut: _qrLateCut,
          halfCut: _qrHalfCut,
        ),
      ),
    );
    if (mounted && _activeTab == 'qr') {
      _fetchQrToken();
      _pollTodayQrScans();
    }
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime(2024),
      lastDate: DateTime.now(),
    );
    if (picked != null) {
      setState(() => _selectedDate = picked);
      _fetchSheet();
    }
  }

  void _fillUnmarkedPresent() {
    setState(() {
      for (final r in _rows) {
        if (!r.isSelfLocked && !r.onApprovedLeave && r.status == 'Not Marked') {
          r.status = 'Present';
        }
      }
    });
  }

  Future<void> _saveRegister() async {
    final records = _rows
        .where((r) => !r.isSelfLocked && r.status != 'Not Marked')
        .map((r) => {
              'staffId': r.staffId,
              'status': r.status,
              'remarks': r.remarks,
            })
        .toList();

    if (records.isEmpty) {
      _snack('Mark at least one staff member before saving.', isError: true);
      return;
    }

    setState(() => _savingSheet = true);
    try {
      final res = await ApiClient.dio.post(
        '/staff-ops/attendance/mark',
        data: {'date': _dateStr, 'records': records},
      );
      _snack((res.data?['message'] ?? 'Staff attendance saved!').toString());
      await _fetchSheet();
    } catch (_) {
      _snack('Failed to save staff attendance', isError: true);
    } finally {
      if (mounted) setState(() => _savingSheet = false);
    }
  }

  Future<void> _reviewLeave(String id, String status, bool isPaid) async {
    setState(() => _reviewingLeaveId = id);
    try {
      final res = await ApiClient.dio.put(
        '/staff-ops/leaves/review/$id',
        data: {'status': status, 'isPaid': isPaid},
      );
      _snack((res.data?['message'] ?? 'Leave $status').toString());
      await Future.wait([_fetchLeaves(), _fetchSheet()]);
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
            subtitle: 'Daily Register • 45s Anti-Proxy QR • Leave Approvals',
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
                    border:
                        Border.all(color: Colors.white.withValues(alpha: 0.3)),
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.calendar_today_rounded,
                        color: Colors.white,
                        size: 14,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        _dateStr == _todayStr ? 'Today' : _dateStr,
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
            bottom: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _tabChip('register', 'Register (${_rows.length})'),
                  const SizedBox(width: 8),
                  _tabChip('qr', 'Live QR Desk'),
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
            child: _activeTab == 'register'
                ? _buildRegisterTab()
                : _activeTab == 'qr'
                    ? _buildQrTab()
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
      onTap: () => _switchTab(id),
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

  Widget _buildRegisterTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    if (_loadingSheet) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_isOffDay) {
      return Padding(
        padding: const EdgeInsets.all(20),
        child: OpsEmptyState(
          icon: Icons.lock_clock_rounded,
          title: _offDayTitle.isNotEmpty ? _offDayTitle : 'Campus Closed',
          message:
              'Staff attendance is paused on Sundays and declared holidays. PTM days remain open for staff.',
        ),
      );
    }

    final filtered = _rows.where((r) {
      final q = _searchQuery.trim().toLowerCase();
      if (q.isEmpty) return true;
      return r.name.toLowerCase().contains(q) ||
          r.employeeId.toLowerCase().contains(q) ||
          r.role.toLowerCase().contains(q);
    }).toList();

    final pCount = _rows.where((r) => r.status == 'Present').length;
    final lCount = _rows.where((r) => r.status == 'Late').length;
    final hCount = _rows.where((r) => r.status == 'Half-Day').length;
    final aCount = _rows.where((r) => r.status == 'Absent').length;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
          child: Column(
            children: [
              Row(
                children: [
                  _miniStat('P', pCount, StaffOpsColors.emerald),
                  const SizedBox(width: 8),
                  _miniStat('Late', lCount, StaffOpsColors.amber),
                  const SizedBox(width: 8),
                  _miniStat('Half', hCount, const Color(0xFFEA580C)),
                  const SizedBox(width: 8),
                  _miniStat('Abs', aCount, StaffOpsColors.rose),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      onChanged: (v) => setState(() => _searchQuery = v),
                      style: TextStyle(color: textPrimary),
                      decoration: InputDecoration(
                        hintText: 'Search staff name or ID...',
                        prefixIcon: const Icon(Icons.search, size: 18),
                        filled: true,
                        fillColor: cardBg,
                        isDense: true,
                        contentPadding: const EdgeInsets.symmetric(
                          vertical: 11,
                          horizontal: 12,
                        ),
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
                    onPressed: _fillUnmarkedPresent,
                    style: TextButton.styleFrom(
                      backgroundColor:
                          StaffOpsColors.emerald.withValues(alpha: 0.14),
                      foregroundColor: StaffOpsColors.emerald,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 11,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    child: const Text(
                      'Fill P',
                      style: TextStyle(fontWeight: FontWeight.w900),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 90),
            itemCount: filtered.length,
            itemBuilder: (_, idx) {
              final st = filtered[idx];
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
                              const SizedBox(height: 2),
                              Text(
                                '${formatRoleLabel(st.role)} • ${st.employeeId}${st.markedVia == 'QR' ? ' • QR Verified' : ''}',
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
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: StaffOpsColors.amber.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Row(
                          children: [
                            Icon(
                              Icons.lock_outline_rounded,
                              size: 15,
                              color: StaffOpsColors.amber,
                            ),
                            SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                'Self Locked — Use QR Check-In or Admin Approval',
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
                          _statusBtn(
                              st, 'Half-Day', 'Half', const Color(0xFFEA580C)),
                          _statusBtn(st, 'Absent', 'Absent', StaffOpsColors.rose),
                          _statusBtn(
                              st, 'Paid Leave', 'CL/SL', StaffOpsColors.indigo),
                          _statusBtn(st, 'Unpaid Leave', 'LWP',
                              StaffOpsColors.textMuted),
                        ],
                      ),
                  ],
                ),
              );
            },
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
            child: SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _savingSheet ? null : _saveRegister,
                icon: const Icon(Icons.save_rounded, size: 18),
                label: Text(_savingSheet
                    ? 'Saving Register...'
                    : 'Save Staff Register'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: StaffOpsColors.primaryDark,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                  textStyle: const TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 13,
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _miniStat(String label, int val, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 9),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.13),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: color.withValues(alpha: 0.32)),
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
                fontSize: 17,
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
    StaffAttendanceRow st,
    String statusVal,
    String label,
    Color color,
  ) {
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

  Widget _buildQrTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        if (_latestScanBanner != null)
          Container(
            margin: const EdgeInsets.only(bottom: 14),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
            decoration: BoxDecoration(
              color: StaffOpsColors.emerald,
              borderRadius: BorderRadius.circular(18),
              boxShadow: [
                BoxShadow(
                  color: StaffOpsColors.emerald.withValues(alpha: 0.35),
                  blurRadius: 14,
                  offset: const Offset(0, 5),
                ),
              ],
            ),
            child: Row(
              children: [
                const Icon(Icons.check_circle_rounded,
                    color: Colors.white, size: 22),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    _latestScanBanner!,
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w900,
                      fontSize: 13,
                    ),
                  ),
                ),
              ],
            ),
          ),
        Container(
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            color: cardBg,
            borderRadius: BorderRadius.circular(28),
            border: Border.all(color: borderCol),
          ),
          child: Column(
            children: [
              const OpsStatusPill(
                text: 'Anti-Proxy Dynamic QR • Rotates Every 45s',
                color: StaffOpsColors.emerald,
              ),
              const SizedBox(height: 10),
              Text(
                '$_qrSchoolName Staff Kiosk',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                  color: textPrimary,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Keep this open at reception or launch Full-Screen Kiosk for quick phone scanning.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 12,
                  color: textMuted,
                  fontWeight: FontWeight.w500,
                ),
              ),
              const SizedBox(height: 16),
              // Always white quiet zone around QR so dark mode never hurts scanning!
              GestureDetector(
                onTap: _openFullscreenQrKiosk,
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(
                      color: StaffOpsColors.primary.withValues(alpha: 0.45),
                      width: 2,
                    ),
                  ),
                  child: _loadingQr || _qrPayload.isEmpty
                      ? const SizedBox(
                          width: 220,
                          height: 220,
                          child: Center(child: CircularProgressIndicator()),
                        )
                      : QrImageView(
                          data: _qrPayload,
                          version: QrVersions.auto,
                          size: 220,
                          backgroundColor: Colors.white,
                        ),
                ),
              ),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _openFullscreenQrKiosk,
                  icon: const Icon(Icons.fullscreen_rounded, size: 20),
                  label: const Text('Open Full-Screen Kiosk Mode'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: StaffOpsColors.primaryDark,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                    textStyle: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 13,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                alignment: WrapAlignment.center,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: StaffOpsColors.primary,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text(
                      'Refreshes in ${_qrCountdown}s',
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w900,
                        fontSize: 12,
                      ),
                    ),
                  ),
                  OutlinedButton.icon(
                    onPressed: _fetchQrToken,
                    icon: const Icon(Icons.refresh_rounded, size: 16),
                    label: const Text('Rotate'),
                  ),
                  if (_qrPayload.isNotEmpty)
                    OutlinedButton.icon(
                      onPressed: () {
                        Clipboard.setData(ClipboardData(text: _qrPayload));
                        _snack('Live QR token copied!');
                      },
                      icon: const Icon(Icons.copy_rounded, size: 15),
                      label: const Text('Copy Token'),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: StaffOpsColors.amber.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Column(
                        children: [
                          const Text(
                            'LATE AFTER (IST)',
                            style: TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w900,
                              color: StaffOpsColors.amber,
                            ),
                          ),
                          Text(
                            _qrLateCut,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w900,
                              color: StaffOpsColors.amber,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: StaffOpsColors.rose.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Column(
                        children: [
                          const Text(
                            'HALF-DAY AFTER',
                            style: TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w900,
                              color: StaffOpsColors.rose,
                            ),
                          ),
                          Text(
                            _qrHalfCut,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w900,
                              color: StaffOpsColors.rose,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        if (_recentQrScans.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text(
            'TODAY\'S QR CHECK-INS (${_recentQrScans.length})',
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w900,
              color: textMuted,
              letterSpacing: 0.8,
            ),
          ),
          const SizedBox(height: 8),
          ..._recentQrScans.map(
            (r) => Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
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
                    child: Text(
                      r.name,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 13.5,
                        color: textPrimary,
                      ),
                    ),
                  ),
                  OpsStatusPill(
                    text: r.status,
                    color: _statusColor(r.status),
                  ),
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }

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
                final active = _leaveFilter == st;
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(st),
                    selected: active,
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
                        'Staff leave applications matching this filter will appear here.',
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
                                        fontWeight: FontWeight.w600,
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
                                    fontSize: 12,
                                    color: textPrimary,
                                  ),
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
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 9),
                                        shape: RoundedRectangleBorder(
                                          borderRadius:
                                              BorderRadius.circular(12),
                                        ),
                                      ),
                                      child: const Text(
                                        'Paid',
                                        style: TextStyle(
                                            fontWeight: FontWeight.w900,
                                            fontSize: 12),
                                      ),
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
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 9),
                                        shape: RoundedRectangleBorder(
                                          borderRadius:
                                              BorderRadius.circular(12),
                                        ),
                                      ),
                                      child: const Text(
                                        'Unpaid',
                                        style: TextStyle(
                                            fontWeight: FontWeight.w900,
                                            fontSize: 12),
                                      ),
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
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 9),
                                        shape: RoundedRectangleBorder(
                                          borderRadius:
                                              BorderRadius.circular(12),
                                        ),
                                      ),
                                      child: const Text(
                                        'Reject',
                                        style: TextStyle(
                                            fontWeight: FontWeight.w900,
                                            fontSize: 12),
                                      ),
                                    ),
                                  ),
                                ],
                              )
                            else
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 8,
                                ),
                                decoration: BoxDecoration(
                                  color: StaffOpsColors.amber
                                      .withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(Icons.lock_outline_rounded,
                                        size: 14, color: StaffOpsColors.amber),
                                    const SizedBox(width: 6),
                                    Text(
                                      lv.requiresAdminApproval
                                          ? 'Requires Principal / Admin Approval'
                                          : 'Self-Approval Locked',
                                      style: const TextStyle(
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

// =========================================================================
// FULL-SCREEN QR KIOSK WITH LIVE STAFF CHECK-IN POP-UP BANNER
// =========================================================================
class _FullscreenQrKioskPage extends StatefulWidget {
  final String schoolName;
  final String lateCut;
  final String halfCut;

  const _FullscreenQrKioskPage({
    required this.schoolName,
    required this.lateCut,
    required this.halfCut,
  });

  @override
  State<_FullscreenQrKioskPage> createState() => _FullscreenQrKioskPageState();
}

class _FullscreenQrKioskPageState extends State<_FullscreenQrKioskPage> {
  String _payload = '';
  int _countdown = 45;
  bool _loading = true;
  Timer? _tickTimer;
  Timer? _pollTimer;

  final Set<String> _seen = {};
  bool _seeded = false;
  String? _liveScanName;
  String? _liveScanStatus;
  int _totalScannedToday = 0;

  String get _todayStr => DateFormat('yyyy-MM-dd').format(DateTime.now());

  @override
  void initState() {
    super.initState();
    _loadToken();
    _pollScans();
    _tickTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (_countdown <= 1) {
        _loadToken();
      } else {
        setState(() => _countdown--);
      }
    });
    _pollTimer = Timer.periodic(const Duration(seconds: 3), (_) {
      if (mounted) _pollScans();
    });
  }

  @override
  void dispose() {
    _tickTimer?.cancel();
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadToken() async {
    try {
      final res = await ApiClient.dio.get('/staff-ops/qr/token');
      final d = res.data as Map<String, dynamic>;
      if (mounted) {
        setState(() {
          _payload = (d['qrPayload'] ?? '').toString();
          _countdown = (d['expiresInSec'] is num)
              ? (d['expiresInSec'] as num).toInt()
              : 45;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pollScans() async {
    try {
      final res = await ApiClient.dio
          .get('/staff-ops/attendance/sheet?date=$_todayStr');
      final data = res.data as Map<String, dynamic>;
      final rawSheet = data['sheet'] is List ? data['sheet'] as List : [];
      final qrRows = rawSheet
          .whereType<Map<String, dynamic>>()
          .map(StaffAttendanceRow.fromJson)
          .where((r) => r.markedVia == 'QR' && r.isMarked)
          .toList();

      StaffAttendanceRow? newlyMarked;
      for (final r in qrRows) {
        final sig =
            '${r.staffId}|${r.status}|${r.checkInTime ?? ''}|${r.checkOutTime ?? ''}';
        if (_seeded && !_seen.contains(sig)) {
          newlyMarked = r;
        }
        _seen.add(sig);
      }
      _seeded = true;

      if (mounted) {
        setState(() {
          _totalScannedToday = qrRows.length;
          if (newlyMarked != null) {
            _liveScanName = newlyMarked.name;
            _liveScanStatus = newlyMarked.status;
          }
        });
        if (newlyMarked != null) {
          final capturedName = newlyMarked.name;
          HapticFeedback.heavyImpact();
          Future.delayed(const Duration(seconds: 5), () {
            if (mounted && _liveScanName == capturedName) {
              setState(() {
                _liveScanName = null;
                _liveScanStatus = null;
              });
            }
          });
        }
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = StaffOpsColors.isDark(context);
    final double qrSize = (MediaQuery.of(context).size.width - 76).clamp(220.0, 340.0);

    return Scaffold(
      backgroundColor: isDark ? const Color(0xFF0B1120) : const Color(0xFF0F172A),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: StaffOpsColors.emerald.withValues(alpha: 0.2),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: StaffOpsColors.emerald.withValues(alpha: 0.5),
                      ),
                    ),
                    child: Text(
                      'LIVE KIOSK • $_totalScannedToday SCANNED TODAY',
                      style: const TextStyle(
                        color: StaffOpsColors.emerald,
                        fontSize: 10.5,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    style: IconButton.styleFrom(
                      backgroundColor: Colors.white.withValues(alpha: 0.14),
                    ),
                    icon: const Icon(
                      Icons.fullscreen_exit_rounded,
                      color: Colors.white,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                widget.schoolName.toUpperCase(),
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 20,
                  fontWeight: FontWeight.w900,
                  fontStyle: FontStyle.italic,
                ),
              ),
              const SizedBox(height: 4),
              const Text(
                'SCAN FROM EDUFLOWAI APP TO MARK ATTENDANCE',
                style: TextStyle(
                  color: Colors.white70,
                  fontSize: 10.5,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.2,
                ),
              ),

              // LIVE POP-UP CONFIRMATION BANNER WHEN ANY FACULTY SCANS!
              if (_liveScanName != null) ...[
                const SizedBox(height: 16),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: StaffOpsColors.emerald,
                    borderRadius: BorderRadius.circular(20),
                    boxShadow: [
                      BoxShadow(
                        color: StaffOpsColors.emerald.withValues(alpha: 0.45),
                        blurRadius: 18,
                        offset: const Offset(0, 6),
                      ),
                    ],
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.verified_rounded,
                        color: Colors.white,
                        size: 30,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'ATTENDANCE MARKED ✓',
                              style: TextStyle(
                                color: Colors.white70,
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                letterSpacing: 1.1,
                              ),
                            ),
                            Text(
                              '$_liveScanName • ${_liveScanStatus ?? 'Present'}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 16,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],

              const Spacer(),
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(32),
                  boxShadow: [
                    BoxShadow(
                      color: StaffOpsColors.primary.withValues(alpha: 0.35),
                      blurRadius: 30,
                      spreadRadius: 2,
                    ),
                  ],
                ),
                child: _loading || _payload.isEmpty
                    ? SizedBox(
                        width: qrSize,
                        height: qrSize,
                        child: const Center(child: CircularProgressIndicator()),
                      )
                    : QrImageView(
                        data: _payload,
                        version: QrVersions.auto,
                        size: qrSize,
                        backgroundColor: Colors.white,
                      ),
              ),
              const Spacer(),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 18,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: StaffOpsColors.primary,
                      borderRadius: BorderRadius.circular(22),
                    ),
                    child: Text(
                      'AUTO-ROTATES IN ${_countdown}s',
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w900,
                        fontSize: 12.5,
                        letterSpacing: 0.8,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  IconButton(
                    onPressed: _loadToken,
                    style: IconButton.styleFrom(
                      backgroundColor: Colors.white.withValues(alpha: 0.14),
                    ),
                    icon: const Icon(Icons.refresh_rounded, color: Colors.white),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                'Late After: ${widget.lateCut} IST  •  Half-Day After: ${widget.halfCut} IST',
                style: const TextStyle(
                  color: Colors.white60,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}