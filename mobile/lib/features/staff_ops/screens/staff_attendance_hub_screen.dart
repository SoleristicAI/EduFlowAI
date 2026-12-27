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

  // Rotating QR state
  String _qrPayload = '';
  String _qrSchoolName = 'Campus';
  String _qrLateCut = '08:15';
  String _qrHalfCut = '10:30';
  int _qrCountdown = 45;
  bool _loadingQr = false;
  Timer? _qrTimer;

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

  Future<void> _fetchSheet() async {
    if (mounted) setState(() => _loadingSheet = true);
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
    } catch (e) {
      if (mounted) setState(() => _loadingSheet = false);
      _snack('Failed to load staff register', isError: true);
    }
  }

  Future<void> _fetchLeaves() async {
    try {
      final res =
          await ApiClient.dio.get('/staff-ops/leaves/list?scope=all');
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
    _fetchQrToken();
    _qrTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted || _activeTab != 'qr') return;
      if (_qrCountdown <= 1) {
        _fetchQrToken();
      } else {
        setState(() => _qrCountdown--);
      }
    });
  }

  void _switchTab(String tab) {
    setState(() => _activeTab = tab);
    if (tab == 'qr') {
      _startQrLoop();
    } else {
      _qrTimer?.cancel();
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
    } catch (e) {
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
    final pendingLeavesCnt =
        _leaves.where((l) => l.status == 'Pending').length;

    return Scaffold(
      backgroundColor: StaffOpsColors.bg,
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
                    color: Colors.white.withAlpha(45),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: Colors.white.withAlpha(75)),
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
          color: active ? Colors.white : Colors.white.withAlpha(35),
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
                      decoration: InputDecoration(
                        hintText: 'Search staff name or ID...',
                        prefixIcon: const Icon(Icons.search, size: 18),
                        filled: true,
                        fillColor: Colors.white,
                        isDense: true,
                        contentPadding: const EdgeInsets.symmetric(
                          vertical: 11,
                          horizontal: 12,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide:
                              const BorderSide(color: StaffOpsColors.border),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide:
                              const BorderSide(color: StaffOpsColors.border),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  TextButton(
                    onPressed: _fillUnmarkedPresent,
                    style: TextButton.styleFrom(
                      backgroundColor: StaffOpsColors.emerald.withAlpha(25),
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
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: StaffOpsColors.border),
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
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                  color: StaffOpsColors.textDark,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${formatRoleLabel(st.role)} • ${st.employeeId}${st.markedVia == 'QR' ? ' • QR Verified' : ''}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: StaffOpsColors.textMuted,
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
                          color: StaffOpsColors.amber.withAlpha(25),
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
                                  color: Color(0xFFB45309),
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
                          _statusBtn(
                              st, 'Unpaid Leave', 'LWP', StaffOpsColors.textMuted),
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
                label: Text(
                    _savingSheet ? 'Saving Register...' : 'Save Staff Register'),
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
          color: color.withAlpha(22),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: color.withAlpha(70)),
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
          color: active ? color : StaffOpsColors.bg,
          borderRadius: BorderRadius.circular(11),
          border: Border.all(color: active ? color : StaffOpsColors.border),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w800,
            color: active ? Colors.white : StaffOpsColors.textMuted,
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
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Container(
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(28),
            border: Border.all(color: StaffOpsColors.border),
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
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                  color: StaffOpsColors.textDark,
                ),
              ),
              const SizedBox(height: 4),
              const Text(
                'Keep this screen open at reception. Staff checks in on arrival and checks out at departure.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 12,
                  color: StaffOpsColors.textMuted,
                  fontWeight: FontWeight.w500,
                ),
              ),
              const SizedBox(height: 18),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: StaffOpsColors.bg,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(
                    color: StaffOpsColors.primary.withAlpha(110),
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
              const SizedBox(height: 14),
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
                        color: StaffOpsColors.amber.withAlpha(22),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Column(
                        children: [
                          const Text(
                            'LATE AFTER (IST)',
                            style: TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFFB45309),
                            ),
                          ),
                          Text(
                            _qrLateCut,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFFB45309),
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
                        color: StaffOpsColors.rose.withAlpha(22),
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
      ],
    );
  }

  Widget _buildLeavesTab() {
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
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: StaffOpsColors.border),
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
                                      style: const TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w800,
                                        color: StaffOpsColors.textDark,
                                      ),
                                    ),
                                    Text(
                                      '${formatRoleLabel(lv.staffRole)} • ${lv.employeeId}',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: StaffOpsColors.textMuted,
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
                              color: StaffOpsColors.bg,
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
                                    color: StaffOpsColors.primaryDark,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  lv.reason,
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: StaffOpsColors.textDark,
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
                                  color: StaffOpsColors.amber.withAlpha(25),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(Icons.lock_outline_rounded,
                                        size: 14, color: Color(0xFFB45309)),
                                    const SizedBox(width: 6),
                                    Text(
                                      lv.requiresAdminApproval
                                          ? 'Requires Principal / Admin Approval'
                                          : 'Self-Approval Locked',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                        color: Color(0xFFB45309),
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
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: StaffOpsColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'School Timing & Payroll Rules',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w900,
                  color: StaffOpsColors.textDark,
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
        decoration: InputDecoration(
          labelText: label,
          filled: true,
          fillColor: StaffOpsColors.bg,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: StaffOpsColors.border),
          ),
        ),
      ),
    );
  }
}