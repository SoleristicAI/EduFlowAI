import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../models/staff_ops_models.dart';
import '../widgets/staff_ops_widgets.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

class MyStaffAttendanceScreen extends StatefulWidget {
  const MyStaffAttendanceScreen({super.key});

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
        backgroundColor:
            isError ? StaffOpsColors.rose : StaffOpsColors.primaryDark,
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
      _snack((res.data?['message'] ?? 'Attendance Recorded!').toString());
      await _fetchAll();
    } catch (e) {
      _snack('Invalid or expired QR code. Please scan again.', isError: true);
    } finally {
      if (mounted) setState(() => _submittingQr = false);
    }
  }

  Future<void> _openCameraQrScanner() async {
    bool handled = false;
    final controller = MobileScannerController(
      detectionSpeed: DetectionSpeed.noDuplicates,
      facing: CameraFacing.back,
    );

    final scanned = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.black,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetCtx) {
        return SizedBox(
          height: MediaQuery.of(sheetCtx).size.height * 0.78,
          child: ClipRRect(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
            child: Stack(
              children: [
                MobileScanner(
                  controller: controller,
                  onDetect: (capture) {
                    if (handled) return;
                    for (final barcode in capture.barcodes) {
                      final raw = barcode.rawValue?.trim();
                      if (raw != null && raw.isNotEmpty) {
                        handled = true;
                        Navigator.of(sheetCtx).pop(raw);
                        break;
                      }
                    }
                  },
                ),
                // Top Bar
                Positioned(
                  top: 16,
                  left: 16,
                  right: 16,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.black.withAlpha(155),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: const Text(
                          'Point camera at Staff QR Desk',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                      Row(
                        children: [
                          IconButton(
                            onPressed: () => controller.toggleTorch(),
                            style: IconButton.styleFrom(
                              backgroundColor: Colors.black.withAlpha(155),
                            ),
                            icon: const Icon(
                              Icons.flash_on_rounded,
                              color: Colors.white,
                              size: 20,
                            ),
                          ),
                          const SizedBox(width: 6),
                          IconButton(
                            onPressed: () => Navigator.of(sheetCtx).pop(),
                            style: IconButton.styleFrom(
                              backgroundColor: Colors.black.withAlpha(155),
                            ),
                            icon: const Icon(
                              Icons.close_rounded,
                              color: Colors.white,
                              size: 20,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                // Center Target Frame
                Center(
                  child: Container(
                    width: 240,
                    height: 240,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(26),
                      border: Border.all(
                        color: StaffOpsColors.primary,
                        width: 3.5,
                      ),
                    ),
                  ),
                ),
                // Bottom Caption
                Positioned(
                  bottom: 26,
                  left: 24,
                  right: 24,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.black.withAlpha(165),
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: const Text(
                      'Attendance marks automatically as soon as the live 45-second QR is detected.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Colors.white70,
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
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

    await controller.dispose();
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
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Padding(
              padding: EdgeInsets.fromLTRB(
                18,
                18,
                18,
                MediaQuery.of(ctx).viewInsets.bottom + 20,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Apply for Staff Leave',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w900,
                      color: StaffOpsColors.textDark,
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: leaveType,
                    decoration: InputDecoration(
                      labelText: 'Leave Type',
                      filled: true,
                      fillColor: StaffOpsColors.bg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    items: const [
                      DropdownMenuItem(
                          value: 'Casual Leave', child: Text('Casual Leave (CL)')),
                      DropdownMenuItem(
                          value: 'Sick Leave', child: Text('Sick Leave (SL)')),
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
                                if (toDate.isBefore(fromDate)) toDate = fromDate;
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
                          label:
                              Text('To: ${DateFormat('dd MMM').format(toDate)}'),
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
                      fillColor: StaffOpsColors.bg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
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
                                _snack('Please enter a reason.', isError: true);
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
                                    'toDate':
                                        DateFormat('yyyy-MM-dd').format(toDate),
                                    'reason': reasonCtrl.text.trim(),
                                  },
                                );
                                if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                _snack((res.data?['message'] ??
                                        'Leave submitted!')
                                    .toString());
                                _fetchAll();
                              } catch (_) {
                                setSheetState(() => submitting = false);
                                _snack('Failed to submit leave', isError: true);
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
                      child: Text(
                          submitting ? 'Submitting...' : 'Submit Leave Request'),
                    ),
                  ),
                ],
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
    final statusText = _todayRecord != null
        ? 'Marked ${_todayRecord!['status']}'
        : 'Not checked in yet today';

    return Scaffold(
      backgroundColor: StaffOpsColors.bg,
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
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(color: StaffOpsColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: StaffOpsColors.primary.withAlpha(28),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: const Icon(
                                Icons.qr_code_scanner_rounded,
                                color: StaffOpsColors.primaryDark,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'Today\'s Check-In Status',
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w900,
                                      color: StaffOpsColors.textDark,
                                    ),
                                  ),
                                  Text(
                                    statusText,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                      color: StaffOpsColors.textMuted,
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
                                decoration: InputDecoration(
                                  hintText: 'Paste live QR Token...',
                                  filled: true,
                                  fillColor: StaffOpsColors.bg,
                                  isDense: true,
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(14),
                                    borderSide: const BorderSide(
                                        color: StaffOpsColors.border),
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
                        color: StaffOpsColors.indigo.withAlpha(18),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                            color: StaffOpsColors.indigo.withAlpha(70)),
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
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: StaffOpsColors.textDark,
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
                        icon: const Icon(Icons.chevron_left_rounded),
                      ),
                      Text(
                        'Month: $_month',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w900,
                          color: StaffOpsColors.textDark,
                        ),
                      ),
                      IconButton(
                        onPressed: () => _shiftMonth(1),
                        icon: const Icon(Icons.chevron_right_rounded),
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
                  const Text(
                    'ATTENDANCE HISTORY',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w900,
                      color: StaffOpsColors.textMuted,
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
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: StaffOpsColors.border),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  (r['date'] ?? '').toString(),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 13.5,
                                  ),
                                ),
                                Text(
                                  'Via ${r['markedVia'] ?? 'Manual'}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: StaffOpsColors.textMuted,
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
                    style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w900,
                      color: StaffOpsColors.textMuted,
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
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: StaffOpsColors.border),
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
                                    color: StaffOpsColors.primaryDark,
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
                              style: const TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: StaffOpsColors.textMuted,
                              ),
                            ),
                            Text(
                              lv.reason,
                              style: const TextStyle(fontSize: 12),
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
          color: c.withAlpha(22),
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