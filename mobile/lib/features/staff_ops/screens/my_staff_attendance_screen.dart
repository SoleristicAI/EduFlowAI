import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../../../core/network/api_client.dart';
import '../models/staff_ops_models.dart';
import '../widgets/staff_ops_widgets.dart';
import 'package:image_picker/image_picker.dart';

class MyStaffAttendanceScreen extends StatefulWidget {
  final bool autoScan;
  const MyStaffAttendanceScreen({super.key, this.autoScan = false});

  @override
  State<MyStaffAttendanceScreen> createState() =>
      _MyStaffAttendanceScreenState();
}

class _MyStaffAttendanceScreenState extends State<MyStaffAttendanceScreen> {
  String _month = DateFormat('yyyy-MM').format(DateTime.now());
  bool _loading = true;
  bool _submittingQr = false;

  Map<String, dynamic>? _todayRecord;
  Map<String, dynamic> _summary = {};
  List<Map<String, dynamic>> _records = [];
  List<StaffLeaveItem> _myLeaves = [];
  List<ArrangementDuty> _myDuties = [];

  final _qrTokenCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _fetchAll();
    if (widget.autoScan) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _openCameraQrScanner();
    });
  }
  }

  @override
  void dispose() {
    _qrTokenCtrl.dispose();
    super.dispose();
  }

  void _snack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: const TextStyle(fontWeight: FontWeight.w700)),
        backgroundColor: isError ? StaffOpsColors.rose : StaffOpsColors.emerald,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _fetchAll() async {
    if (mounted) setState(() => _loading = true);
    try {
      final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
      final results = await Future.wait([
        ApiClient.dio.get('/staff-ops/attendance/my-history?month=$_month'),
        ApiClient.dio.get('/staff-ops/leaves/list?scope=my'),
        ApiClient.dio.get('/staff-ops/arrangements/my-duties?date=$today'),
      ]);

      final hist = results[0].data as Map<String, dynamic>;
      final rawRecs = hist['records'] is List ? hist['records'] as List : [];
      final rawLeaves = results[1].data is List ? results[1].data as List : [];
      final rawDuties =
          (results[2].data is Map && results[2].data['duties'] is List)
              ? results[2].data['duties'] as List
              : [];

      if (mounted) {
        setState(() {
          _todayRecord = hist['todayRecord'] is Map<String, dynamic>
              ? hist['todayRecord'] as Map<String, dynamic>
              : null;
          _summary = hist['summary'] is Map<String, dynamic>
              ? hist['summary'] as Map<String, dynamic>
              : {};
          _records = rawRecs.whereType<Map<String, dynamic>>().toList();
          _myLeaves = rawLeaves
              .whereType<Map<String, dynamic>>()
              .map(StaffLeaveItem.fromJson)
              .toList();
          _myDuties = rawDuties
              .whereType<Map<String, dynamic>>()
              .map(ArrangementDuty.fromJson)
              .toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load attendance data', isError: true);
    }
  }

  Future<void> _submitQrCheckIn([String? scannedPayload]) async {
    final token = (scannedPayload ?? _qrTokenCtrl.text).trim();
    if (token.isEmpty) {
      _snack('Scan the live QR code or paste a valid token.', isError: true);
      return;
    }
    setState(() => _submittingQr = true);
    try {
      final res = await ApiClient.dio.post(
        '/staff-ops/qr/scan',
        data: {'qrPayload': token},
      );
      _qrTokenCtrl.clear();
      final msg = (res.data?['message'] ?? 'Attendance Marked!').toString();
      final status = (res.data?['record']?['status'] ?? 'Present').toString();
      await _fetchAll();
      if (mounted) {
        await showDialog<void>(
          context: context,
          builder: (dlgCtx) => AlertDialog(
            backgroundColor: StaffOpsColors.cardOf(dlgCtx),
            shape:
                RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: StaffOpsColors.emerald.withValues(alpha: 0.16),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.check_circle_rounded,
                    color: StaffOpsColors.emerald,
                    size: 46,
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  'Attendance Marked!',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                    color: StaffOpsColors.textDarkOf(dlgCtx),
                  ),
                ),
                const SizedBox(height: 6),
                OpsStatusPill(
                  text: status,
                  color: status == 'Present'
                      ? StaffOpsColors.emerald
                      : StaffOpsColors.amber,
                ),
                const SizedBox(height: 8),
                Text(
                  msg,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: StaffOpsColors.textMutedOf(dlgCtx),
                  ),
                ),
              ],
            ),
            actions: [
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () => Navigator.pop(dlgCtx),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: StaffOpsColors.emerald,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                  ),
                  child: const Text('Done'),
                ),
              ),
            ],
          ),
        );
      }
    } on DioException catch (e) {
      final errMsg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ??
              'Invalid or expired QR code.')
          : 'Invalid or expired QR code.';
      _snack(errMsg, isError: true);
    } catch (_) {
      _snack('Invalid or expired QR code. Please scan again.', isError: true);
    } finally {
      if (mounted) setState(() => _submittingQr = false);
    }
  }

  Future<void> _openCameraQrScanner() async {
    final scanned = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => const _QrCameraScannerPage(),
      ),
    );
    if (scanned != null && scanned.isNotEmpty) {
      await _submitQrCheckIn(scanned);
    }
  }

  void _openApplyLeaveSheet() {
    String leaveType = 'Casual Leave';
    DateTime fromDate = DateTime.now();
    DateTime toDate = DateTime.now();
    final reasonCtrl = TextEditingController();
    bool submitting = false;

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
            final inputBg = StaffOpsColors.inputBgOf(ctx);
            final borderCol = StaffOpsColors.borderOf(ctx);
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
                      'Apply for Staff Leave',
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: StaffOpsColors.primary.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Text(
                        'Leave request is sent to School Admin / Principal for approval before attendance & payroll lock.',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: StaffOpsColors.primary,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: leaveType,
                      dropdownColor: StaffOpsColors.cardOf(ctx),
                      decoration: InputDecoration(
                        labelText: 'Leave Type',
                        filled: true,
                        fillColor: inputBg,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: borderCol),
                        ),
                      ),
                      items: const [
                        DropdownMenuItem(
                            value: 'Casual Leave',
                            child: Text('Casual Leave (CL)')),
                        DropdownMenuItem(
                            value: 'Sick Leave',
                            child: Text('Sick Leave (SL)')),
                        DropdownMenuItem(
                            value: 'Half Day', child: Text('Half Day')),
                        DropdownMenuItem(
                            value: 'Emergency', child: Text('Emergency Leave')),
                        DropdownMenuItem(
                            value: 'Unpaid', child: Text('Unpaid Leave (LWP)')),
                      ],
                      onChanged: (v) =>
                          setSheetState(() => leaveType = v ?? 'Casual Leave'),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final p = await showDatePicker(
                                context: ctx,
                                initialDate: fromDate,
                                firstDate: DateTime(2024),
                                lastDate: DateTime(2030),
                              );
                              if (p != null) {
                                setSheetState(() {
                                  fromDate = p;
                                  if (toDate.isBefore(fromDate)) {
                                    toDate = fromDate;
                                  }
                                });
                              }
                            },
                            icon: const Icon(Icons.date_range, size: 16),
                            label: Text(
                                'From: ${DateFormat('dd MMM').format(fromDate)}'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final p = await showDatePicker(
                                context: ctx,
                                initialDate: toDate,
                                firstDate: fromDate,
                                lastDate: DateTime(2030),
                              );
                              if (p != null) {
                                setSheetState(() => toDate = p);
                              }
                            },
                            icon: const Icon(Icons.date_range, size: 16),
                            label: Text(
                                'To: ${DateFormat('dd MMM').format(toDate)}'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: reasonCtrl,
                      maxLines: 3,
                      decoration: InputDecoration(
                        labelText: 'Reason *',
                        filled: true,
                        fillColor: inputBg,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: borderCol),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: submitting
                            ? null
                            : () async {
                                if (reasonCtrl.text.trim().isEmpty) {
                                  _snack('Please enter a reason.',
                                      isError: true);
                                  return;
                                }
                                setSheetState(() => submitting = true);
                                try {
                                  final res = await ApiClient.dio.post(
                                    '/staff-ops/leaves/apply',
                                    data: {
                                      'leaveType': leaveType,
                                      'fromDate': DateFormat('yyyy-MM-dd')
                                          .format(fromDate),
                                      'toDate': DateFormat('yyyy-MM-dd')
                                          .format(toDate),
                                      'reason': reasonCtrl.text.trim(),
                                    },
                                  );
                                  if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                  _snack((res.data?['message'] ??
                                          'Leave sent for Admin approval!')
                                      .toString());
                                  _fetchAll();
                                } catch (_) {
                                  setSheetState(() => submitting = false);
                                  _snack('Failed to submit leave',
                                      isError: true);
                                }
                              },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: StaffOpsColors.primaryDark,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        child: Text(submitting
                            ? 'Submitting...'
                            : 'Submit Leave for Approval'),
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

  void _shiftMonth(int delta) {
    final parts = _month.split('-').map(int.parse).toList();
    final dt = DateTime(parts[0], parts[1] + delta, 1);
    setState(() => _month = DateFormat('yyyy-MM').format(dt));
    _fetchAll();
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = StaffOpsColors.isDark(context);
    final Color cardBg = StaffOpsColors.cardOf(context);
    final Color inputBg = StaffOpsColors.inputBgOf(context);
    final Color borderCol = StaffOpsColors.borderOf(context);
    final Color textPrimary = StaffOpsColors.textDarkOf(context);
    final Color textMuted = StaffOpsColors.textMutedOf(context);

    final statusText = _todayRecord != null
        ? 'Marked ${_todayRecord!['status']}'
        : 'Not checked in yet today';

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'My Attendance & Leaves',
            subtitle: 'QR Check-In / Out • Duties • Leave Requests',
            onBack: () => Navigator.of(context).pop(),
            actions: [
              ElevatedButton.icon(
                onPressed: _openApplyLeaveSheet,
                icon: const Icon(Icons.add_rounded, size: 16),
                label: const Text('Leave'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: StaffOpsColors.primaryDark,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 8,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
              ),
            ],
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _fetchAll,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  // 1. TODAY'S QR CHECK-IN CARD
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: cardBg,
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(color: borderCol),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: StaffOpsColors.primary
                                    .withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: const Icon(
                                Icons.qr_code_scanner_rounded,
                                color: StaffOpsColors.primary,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Today\'s Check-In Status',
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                    ),
                                  ),
                                  Text(
                                    statusText,
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                      color: textMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        SizedBox(
                          width: double.infinity,
                          child: ElevatedButton.icon(
                            onPressed:
                                _submittingQr ? null : _openCameraQrScanner,
                            icon: const Icon(
                              Icons.qr_code_scanner_rounded,
                              size: 20,
                            ),
                            label: Text(
                              _submittingQr
                                  ? 'Verifying Attendance...'
                                  : _todayRecord == null
                                      ? 'Scan Campus QR to Check In'
                                      : 'Scan Campus QR to Check Out',
                            ),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: StaffOpsColors.primaryDark,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 14),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16),
                              ),
                              textStyle: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _qrTokenCtrl,
                                style: TextStyle(color: textPrimary),
                                decoration: InputDecoration(
                                  hintText: 'Or paste live QR Token...',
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
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            ElevatedButton(
                              onPressed:
                                  _submittingQr ? null : _submitQrCheckIn,
                              style: ElevatedButton.styleFrom(
                                backgroundColor: StaffOpsColors.primaryDark,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 13,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                              child: Text(_submittingQr ? '...' : 'Check In'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),

                  // 2. TODAY'S ARRANGEMENT DUTIES
                  if (_myDuties.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: StaffOpsColors.indigo
                            .withValues(alpha: isDark ? 0.2 : 0.08),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: StaffOpsColors.indigo.withValues(alpha: 0.35),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'TODAY\'S ARRANGEMENT DUTIES (${_myDuties.length})',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w900,
                              color: StaffOpsColors.indigo,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._myDuties.map(
                            (d) => Padding(
                              padding: const EdgeInsets.only(bottom: 6),
                              child: Text(
                                '• Class ${d.grade} (${d.subject}) • ${d.startTime} - ${d.endTime} • For ${d.absentTeacherName}',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: textPrimary,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],

                  const SizedBox(height: 16),

                  // 3. MONTH STEPPER + SUMMARY
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      IconButton(
                        onPressed: () => _shiftMonth(-1),
                        icon: Icon(Icons.chevron_left_rounded,
                            color: textPrimary),
                      ),
                      Text(
                        'Month: $_month',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w900,
                          color: textPrimary,
                        ),
                      ),
                      IconButton(
                        onPressed: () => _shiftMonth(1),
                        icon: Icon(Icons.chevron_right_rounded,
                            color: textPrimary),
                      ),
                    ],
                  ),
                  Row(
                    children: [
                      _tile('P', '${_summary['present'] ?? 0}',
                          StaffOpsColors.emerald),
                      const SizedBox(width: 6),
                      _tile('Late', '${_summary['late'] ?? 0}',
                          StaffOpsColors.amber),
                      const SizedBox(width: 6),
                      _tile('Half', '${_summary['halfDay'] ?? 0}',
                          const Color(0xFFEA580C)),
                      const SizedBox(width: 6),
                      _tile('Abs', '${_summary['absent'] ?? 0}',
                          StaffOpsColors.rose),
                    ],
                  ),

                  const SizedBox(height: 16),
                  Text(
                    'ATTENDANCE HISTORY',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w900,
                      color: textMuted,
                    ),
                  ),
                  const SizedBox(height: 8),

                  if (_loading)
                    const Center(child: CircularProgressIndicator())
                  else if (_records.isEmpty)
                    OpsEmptyState(
                      icon: Icons.calendar_today_rounded,
                      title: 'No Records in $_month',
                      message: 'Your attendance entries will appear here.',
                    )
                  else
                    ..._records.map(
                      (r) => Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 12),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: borderCol),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  (r['date'] ?? '').toString(),
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 13.5,
                                    color: textPrimary,
                                  ),
                                ),
                                Text(
                                  'Via ${r['markedVia'] ?? 'Manual'}',
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: textMuted,
                                  ),
                                ),
                              ],
                            ),
                            OpsStatusPill(
                              text: (r['status'] ?? '').toString(),
                              color: r['status'] == 'Present'
                                  ? StaffOpsColors.emerald
                                  : r['status'] == 'Late'
                                      ? StaffOpsColors.amber
                                      : r['status'] == 'Absent'
                                          ? StaffOpsColors.rose
                                          : StaffOpsColors.indigo,
                            ),
                          ],
                        ),
                      ),
                    ),

                  const SizedBox(height: 16),
                  Text(
                    'MY LEAVE REQUESTS (${_myLeaves.length})',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w900,
                      color: textMuted,
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (_myLeaves.isEmpty)
                    const OpsEmptyState(
                      icon: Icons.event_busy_rounded,
                      title: 'No Leave Requests',
                      message: 'Tap "+ Leave" in the header to apply.',
                    )
                  else
                    ..._myLeaves.map(
                      (lv) => Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: borderCol),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  '${lv.leaveType} (${lv.totalDays}d)',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    color: StaffOpsColors.primary,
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
                            const SizedBox(height: 4),
                            Text(
                              '${lv.fromDate}${lv.toDate != lv.fromDate ? ' → ${lv.toDate}' : ''}',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: textMuted,
                              ),
                            ),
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
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _tile(String lbl, String val, Color c) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          color: c.withValues(alpha: 0.14),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          children: [
            Text(lbl,
                style: TextStyle(
                    fontSize: 10, fontWeight: FontWeight.w800, color: c)),
            Text(val,
                style: TextStyle(
                    fontSize: 18, fontWeight: FontWeight.w900, color: c)),
          ],
        ),
      ),
    );
  }
}

class _QrCameraScannerPage extends StatefulWidget {
  const _QrCameraScannerPage();

  @override
  State<_QrCameraScannerPage> createState() => _QrCameraScannerPageState();
}

class _QrCameraScannerPageState extends State<_QrCameraScannerPage>
    with WidgetsBindingObserver {
  late final MobileScannerController _controller;
  bool _handled = false;
  bool _torchOn = false;
  bool _analyzingPhoto = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _controller = MobileScannerController(
      detectionSpeed: DetectionSpeed.noDuplicates,
      facing: CameraFacing.back,
      formats: const [BarcodeFormat.qrCode],
      autoStart: true,
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_controller.value.isInitialized) return;
    if (state == AppLifecycleState.resumed) {
      _controller.start();
    } else if (state == AppLifecycleState.paused) {
      _controller.stop();
    }
  }

  Future<void> _snapQrFallback() async {
    setState(() => _analyzingPhoto = true);
    try {
      final picker = ImagePicker();
      final XFile? photo = await picker.pickImage(
        source: ImageSource.camera,
        imageQuality: 85,
      );
      if (photo == null) {
        if (mounted) setState(() => _analyzingPhoto = false);
        return;
      }
      final capture = await _controller.analyzeImage(photo.path);
      final code = capture?.barcodes
          .map((b) => b.rawValue?.trim() ?? '')
          .firstWhere((v) => v.isNotEmpty, orElse: () => '');
      if (code != null && code.isNotEmpty && mounted) {
        _handled = true;
        Navigator.of(context).pop(code);
        return;
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('No QR detected in photo. Hold closer & try again.'),
            backgroundColor: StaffOpsColors.rose,
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Could not read QR photo. Use Token option.'),
            backgroundColor: StaffOpsColors.rose,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _analyzingPhoto = false);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          MobileScanner(
            controller: _controller,
            fit: BoxFit.cover,
            onDetect: (capture) {
              if (_handled) return;
              for (final barcode in capture.barcodes) {
                final raw = barcode.rawValue?.trim();
                if (raw != null && raw.isNotEmpty) {
                  _handled = true;
                  _controller.stop();
                  if (mounted) Navigator.of(context).pop(raw);
                  break;
                }
              }
            },
            errorBuilder: (ctx, error, child) {
              final isPerm = error.errorCode ==
                  MobileScannerErrorCode.permissionDenied;
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(28),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.videocam_off_rounded,
                        color: Colors.redAccent,
                        size: 52,
                      ),
                      const SizedBox(height: 14),
                      Text(
                        isPerm
                            ? 'Camera Permission Required'
                            : 'Live Camera Unavailable',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 16,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        isPerm
                            ? 'Allow Camera access for EduFlowAI in Phone Settings.'
                            : 'Tap Retry or use Snap QR Photo below.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white70,
                          fontSize: 12.5,
                        ),
                      ),
                      const SizedBox(height: 18),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        alignment: WrapAlignment.center,
                        children: [
                          ElevatedButton.icon(
                            onPressed: () async {
                              await _controller.stop();
                              await _controller.start();
                            },
                            icon: const Icon(Icons.refresh_rounded, size: 17),
                            label: const Text('Retry'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: StaffOpsColors.primary,
                              foregroundColor: Colors.white,
                            ),
                          ),
                          ElevatedButton.icon(
                            onPressed: _analyzingPhoto ? null : _snapQrFallback,
                            icon: const Icon(Icons.camera_alt_rounded, size: 17),
                            label: Text(_analyzingPhoto ? 'Reading...' : 'Snap QR'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: StaffOpsColors.emerald,
                              foregroundColor: Colors.white,
                            ),
                          ),
                          OutlinedButton(
                            onPressed: () => Navigator.of(context).pop(),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Colors.white,
                              side: const BorderSide(color: Colors.white38),
                            ),
                            child: const Text('Use Token'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  GestureDetector(
                    onTap: () => Navigator.of(context).pop(),
                    child: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.6),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: const Icon(
                        Icons.arrow_back_rounded,
                        color: Colors.white,
                        size: 22,
                      ),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.6),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Text(
                      'SCAN STAFF ATTENDANCE QR',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 11,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 0.8,
                      ),
                    ),
                  ),
                  Row(
                    children: [
                      GestureDetector(
                        onTap: () async {
                          await _controller.toggleTorch();
                          if (mounted) setState(() => _torchOn = !_torchOn);
                        },
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.6),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Icon(
                            _torchOn
                                ? Icons.flash_on_rounded
                                : Icons.flash_off_rounded,
                            color: _torchOn ? Colors.amber : Colors.white,
                            size: 20,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      GestureDetector(
                        onTap: () => _controller.switchCamera(),
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.6),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(
                            Icons.cameraswitch_rounded,
                            color: Colors.white,
                            size: 20,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          Center(
            child: IgnorePointer(
              child: Container(
                width: 245,
                height: 245,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(
                    color: StaffOpsColors.primary,
                    width: 3.5,
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            bottom: 28,
            left: 20,
            right: 20,
            child: SafeArea(
              top: false,
              child: Row(
                children: [
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 11,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.65),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: const Text(
                        'Point camera at the live 45s Desk QR',
                        style: TextStyle(
                          color: Colors.white70,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton.icon(
                    onPressed: _analyzingPhoto ? null : _snapQrFallback,
                    icon: const Icon(Icons.camera_alt_rounded, size: 16),
                    label: Text(_analyzingPhoto ? '...' : 'Snap'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: StaffOpsColors.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 12),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}