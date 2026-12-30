import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/permissions_helper.dart';
import '../models/staff_ops_models.dart';
import '../widgets/staff_ops_widgets.dart';

class PayrollHubScreen extends StatefulWidget {
  const PayrollHubScreen({super.key});

  @override
  State<PayrollHubScreen> createState() => _PayrollHubScreenState();
}

class _PayrollHubScreenState extends State<PayrollHubScreen> {
  String _activeTab = 'sheet'; // 'sheet' | 'setup' | 'advances' | 'proposals'
  String _month = DateFormat('yyyy-MM').format(DateTime.now());
  bool _isAdmin = false;

  bool _loading = true;
  bool _busy = false;
  List<PayrollRowModel> _sheet = [];
  Map<String, dynamic> _summary = {};
  List<Map<String, dynamic>> _staffSetup = [];
  List<Map<String, dynamic>> _advances = [];
  List<Map<String, dynamic>> _proposals = [];

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('user');
    if (raw != null) {
      final u = jsonDecode(raw);
      _isAdmin = (u['role'] ?? '').toString().toLowerCase() == 'admin';
    }
    await _fetchAll();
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
      final results = await Future.wait([
        ApiClient.dio
            .get('/payroll/sheet?month=$_month')
            .then((r) => r.data)
            .catchError((_) => {}),
        ApiClient.dio
            .get('/payroll/staff-salaries')
            .then((r) => r.data)
            .catchError((_) => {}),
        ApiClient.dio
            .get('/payroll/advances?month=$_month')
            .then((r) => r.data)
            .catchError((_) => []),
        ApiClient.dio
            .get('/payroll/proposals')
            .then((r) => r.data)
            .catchError((_) => []),
      ]);

      final sheetData = results[0] is Map<String, dynamic>
          ? results[0] as Map<String, dynamic>
          : <String, dynamic>{};
      final rawList =
          sheetData['rows'] ?? sheetData['records'] ?? sheetData['sheet'] ?? [];

      final rawSetup = results[1] is List
          ? results[1] as List
          : (results[1] is Map && results[1]['staff'] is List)
              ? results[1]['staff'] as List
              : [];

      final rawAdv = results[2] is List ? results[2] as List : [];
      final rawProps = results[3] is List ? results[3] as List : [];

      if (mounted) {
        setState(() {
          _sheet = (rawList is List ? rawList : [])
              .whereType<Map<String, dynamic>>()
              .map(PayrollRowModel.fromJson)
              .toList();
          _summary = sheetData['summary'] is Map<String, dynamic>
              ? sheetData['summary'] as Map<String, dynamic>
              : {};
          _staffSetup = rawSetup.whereType<Map<String, dynamic>>().toList();
          _advances = rawAdv.whereType<Map<String, dynamic>>().toList();
          _proposals = rawProps.whereType<Map<String, dynamic>>().toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load payroll data', isError: true);
    }
  }

  void _shiftMonth(int delta) {
    final parts = _month.split('-').map(int.parse).toList();
    final dt = DateTime(parts[0], parts[1] + delta, 1);
    setState(() => _month = DateFormat('yyyy-MM').format(dt));
    _fetchAll();
  }

  Future<void> _generateSheet() async {
    setState(() => _busy = true);
    try {
      final res = await ApiClient.dio
          .post('/payroll/generate', data: {'month': _month});
      _snack((res.data?['message'] ?? 'Payroll generated!').toString());
      await _fetchAll();
    } catch (_) {
      _snack('Failed to generate payroll sheet', isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _submitDraftsToAdmin() async {
    setState(() => _busy = true);
    try {
      final res = await ApiClient.dio
          .post('/payroll/submit-for-approval', data: {'month': _month});
      _snack(
          (res.data?['message'] ?? 'Sent to Admin for approval!').toString());
      await _fetchAll();
    } catch (_) {
      _snack('Failed to submit drafts', isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _approveRow([String? payrollId]) async {
    setState(() => _busy = true);
    try {
      final res = await ApiClient.dio.put(
        '/payroll/approve',
        data: payrollId != null ? {'payrollId': payrollId} : {'month': _month},
      );
      _snack((res.data?['message'] ?? 'Approved & Locked!').toString());
      await _fetchAll();
    } catch (_) {
      _snack('Approval failed', isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reviewProposal(String id, String status) async {
    try {
      final res = await ApiClient.dio
          .put('/payroll/proposals/$id/review', data: {'status': status});
      _snack((res.data?['message'] ?? 'Proposal $status').toString());
      await _fetchAll();
    } catch (_) {
      _snack('Review failed', isError: true);
    }
  }

  void _openPayModal(PayrollRowModel row) {
    String mode = 'Bank Transfer';
    final refCtrl = TextEditingController();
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
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Mark Salary Paid • ${row.staffName}',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w900,
                      color: textPrimary,
                    ),
                  ),
                  Text(
                    'Net Payable: ${formatINR(row.netPayable)} • $_month',
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w800,
                      color: StaffOpsColors.emerald,
                    ),
                  ),
                  if (row.upiId.isNotEmpty || row.accountNumber.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      '${row.upiId.isNotEmpty ? 'UPI: ${row.upiId}  ' : ''}${row.accountNumber.isNotEmpty ? 'A/C: ${row.accountNumber} (${row.ifscCode})' : ''}',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                        color: StaffOpsColors.textMutedOf(ctx),
                      ),
                    ),
                  ],
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    value: mode,
                    dropdownColor: StaffOpsColors.cardOf(ctx),
                    decoration: InputDecoration(
                      labelText: 'Payment Mode',
                      filled: true,
                      fillColor: inputBg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: BorderSide(color: borderCol),
                      ),
                    ),
                    items: const [
                      DropdownMenuItem(
                          value: 'Bank Transfer', child: Text('Bank Transfer')),
                      DropdownMenuItem(value: 'UPI', child: Text('UPI')),
                      DropdownMenuItem(value: 'Cash', child: Text('Cash')),
                      DropdownMenuItem(value: 'Cheque', child: Text('Cheque')),
                    ],
                    onChanged: (v) =>
                        setSheetState(() => mode = v ?? 'Bank Transfer'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: refCtrl,
                    decoration: InputDecoration(
                      labelText: 'Transaction / UTR Reference (Optional)',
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
                      onPressed: saving
                          ? null
                          : () async {
                              setSheetState(() => saving = true);
                              try {
                                final res = await ApiClient.dio.put(
                                  '/payroll/pay/${row.id}',
                                  data: {
                                    'paymentMode': mode,
                                    'transactionRef': refCtrl.text.trim(),
                                  },
                                );
                                if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                _snack(
                                    (res.data?['message'] ?? 'Marked as Paid!')
                                        .toString());
                                _fetchAll();
                              } on DioException catch (e) {
                                setSheetState(() => saving = false);
                                final msg = e.response?.data is Map
                                    ? (e.response?.data['message']
                                            ?.toString() ??
                                        'Payment failed')
                                    : 'Payment failed';
                                _snack(msg, isError: true);
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: StaffOpsColors.emerald,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      child: Text(saving ? 'Processing...' : 'Confirm Payment'),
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

  void _openSalaryEditSheet(Map<String, dynamic> st) {
    final pendingList =
        st['pendingProposals'] is List ? st['pendingProposals'] as List : [];
    final pendingBase = pendingList
        .whereType()
        .where((p) => p['proposalType'] == 'BaseSalaryChange')
        .toList();

    final initialSalary = pendingBase.isNotEmpty
        ? pendingBase.first['proposedSalary']
        : (st['baseSalary'] ?? 0);

    final baseCtrl = TextEditingController(text: initialSalary.toString());
    final bank = st['bankDetails'] is Map ? st['bankDetails'] as Map : {};
    final holderCtrl = TextEditingController(
      text: (bank['accountHolder'] ??
              bank['accountHolderName'] ??
              st['name'] ??
              '')
          .toString(),
    );
    final bankNameCtrl =
        TextEditingController(text: (bank['bankName'] ?? '').toString());
    final upiCtrl =
        TextEditingController(text: (bank['upiId'] ?? '').toString());
    final accCtrl =
        TextEditingController(text: (bank['accountNumber'] ?? '').toString());
    final ifscCtrl =
        TextEditingController(text: (bank['ifscCode'] ?? '').toString());
    final reasonCtrl = TextEditingController(
      text: pendingBase.isNotEmpty
          ? (pendingBase.first['reason'] ?? '').toString()
          : '',
    );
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
            InputDecoration dec(String lbl) => InputDecoration(
                  labelText: lbl,
                  filled: true,
                  fillColor: inputBg,
                  isDense: true,
                  border: OutlineInputBorder(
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
                    Text(
                      'Salary & Payout • ${st['name']}',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w900,
                        color: StaffOpsColors.textDarkOf(ctx),
                      ),
                    ),
                    if (!_isAdmin)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color:
                                StaffOpsColors.primary.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Text(
                            'Bank & UPI save immediately. Any salary entered or changed here goes to School Admin for approval.',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: StaffOpsColors.primary,
                            ),
                          ),
                        ),
                      ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: baseCtrl,
                      keyboardType: TextInputType.number,
                      decoration: dec('Monthly Base Salary (INR)'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: holderCtrl,
                      decoration: dec('Account Holder Name'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: bankNameCtrl,
                      decoration: dec('Bank Name (e.g. SBI, HDFC)'),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: accCtrl,
                            decoration: dec('Account Number'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TextField(
                            controller: ifscCtrl,
                            textCapitalization: TextCapitalization.characters,
                            decoration: dec('IFSC Code'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: upiCtrl,
                      decoration: dec('UPI ID (e.g. name@upi)'),
                    ),
                    if (!_isAdmin) ...[
                      const SizedBox(height: 10),
                      TextField(
                        controller: reasonCtrl,
                        decoration: dec('Note for Admin Approval (Optional)'),
                      ),
                    ],
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: saving
                            ? null
                            : () async {
                                setSheetState(() => saving = true);
                                try {
                                  final res = await ApiClient.dio.put(
                                    '/payroll/staff-salary/${st['_id']}',
                                    data: {
                                      'baseSalary':
                                          num.tryParse(baseCtrl.text.trim()) ??
                                              0,
                                      'reason': reasonCtrl.text.trim(),
                                      'bankDetails': {
                                        'accountHolder': holderCtrl.text.trim(),
                                        'bankName': bankNameCtrl.text.trim(),
                                        'upiId': upiCtrl.text.trim(),
                                        'accountNumber': accCtrl.text.trim(),
                                        'ifscCode':
                                            ifscCtrl.text.trim().toUpperCase(),
                                      },
                                    },
                                  );
                                  if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                  _snack((res.data?['message'] ?? 'Updated!')
                                      .toString());
                                  _fetchAll();
                                } on DioException catch (e) {
                                  setSheetState(() => saving = false);
                                  final msg = e.response?.data is Map
                                      ? (e.response?.data['message']
                                              ?.toString() ??
                                          'Update failed')
                                      : 'Update failed';
                                  _snack(msg, isError: true);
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
                        child: Text(saving
                            ? 'Saving...'
                            : (_isAdmin
                                ? 'Save Salary & Bank Details'
                                : 'Save Bank & Send Salary to Admin')),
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

  void _openRecordAdvanceSheet() {
    String selectedStaffId =
        _staffSetup.isNotEmpty ? _staffSetup.first['_id'].toString() : '';
    final amtCtrl = TextEditingController();
    final reasonCtrl = TextEditingController(text: 'Mid-Month Salary Advance');
    String mode = 'Cash';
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
                  Text(
                    'Record Salary Advance',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w900,
                      color: StaffOpsColors.textDarkOf(ctx),
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: selectedStaffId.isEmpty ? null : selectedStaffId,
                    dropdownColor: StaffOpsColors.cardOf(ctx),
                    isExpanded: true,
                    decoration: InputDecoration(
                      labelText: 'Staff Member *',
                      filled: true,
                      fillColor: inputBg,
                      isDense: true,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    items: _staffSetup
                        .map((s) => DropdownMenuItem(
                              value: s['_id'].toString(),
                              child: Text(
                                  '${s['name']} (${formatRoleLabel(s['role']?.toString())})'),
                            ))
                        .toList(),
                    onChanged: (v) =>
                        setSheetState(() => selectedStaffId = v ?? ''),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: amtCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: 'Amount (INR) *',
                            filled: true,
                            fillColor: inputBg,
                            isDense: true,
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: mode,
                          dropdownColor: StaffOpsColors.cardOf(ctx),
                          decoration: InputDecoration(
                            labelText: 'Mode',
                            filled: true,
                            fillColor: inputBg,
                            isDense: true,
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                          items: const [
                            DropdownMenuItem(
                                value: 'Cash', child: Text('Cash')),
                            DropdownMenuItem(value: 'UPI', child: Text('UPI')),
                            DropdownMenuItem(
                                value: 'Bank Transfer', child: Text('Bank')),
                          ],
                          onChanged: (v) =>
                              setSheetState(() => mode = v ?? 'Cash'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: reasonCtrl,
                    decoration: InputDecoration(
                      labelText: 'Reason',
                      filled: true,
                      fillColor: inputBg,
                      isDense: true,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      onPressed: saving
                          ? null
                          : () async {
                              final amt =
                                  num.tryParse(amtCtrl.text.trim()) ?? 0;
                              if (selectedStaffId.isEmpty || amt <= 0) {
                                _snack('Select staff and valid amount',
                                    isError: true);
                                return;
                              }
                              setSheetState(() => saving = true);
                              try {
                                final res = await ApiClient.dio.post(
                                  '/payroll/advances',
                                  data: {
                                    'staffId': selectedStaffId,
                                    'amount': amt,
                                    'deductInMonth': _month,
                                    'paymentMode': mode,
                                    'reason': reasonCtrl.text.trim(),
                                  },
                                );
                                if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                _snack(
                                    (res.data?['message'] ?? 'Advance saved!')
                                        .toString());
                                _fetchAll();
                              } catch (_) {
                                setSheetState(() => saving = false);
                                _snack('Failed to save advance', isError: true);
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: StaffOpsColors.primaryDark,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                      ),
                      child: Text(saving ? 'Saving...' : 'Save Advance'),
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

  @override
  Widget build(BuildContext context) {
    final totalNet = _sheet.fold<num>(0, (sum, r) => sum + r.netPayable);
    final totalPaid = _sheet
        .where((r) => r.status == 'Paid')
        .fold<num>(0, (sum, r) => sum + r.netPayable);
    final pendingProposals =
        _proposals.where((p) => p['status'] == 'Pending').length;

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Staff Payroll Hub',
            subtitle: 'Monthly Sheet • Salary & Bank • Advances • Approvals',
            onBack: () => Navigator.of(context).pop(),
            actions: [
              ElevatedButton(
                onPressed: _busy ? null : _generateSheet,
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
                  _busy ? '...' : 'Generate',
                  style: const TextStyle(
                      fontWeight: FontWeight.w900, fontSize: 12),
                ),
              ),
            ],
            bottom: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _tabBtn('sheet', 'Sheet (${_sheet.length})'),
                  const SizedBox(width: 8),
                  _tabBtn('setup', 'Salary & Bank'),
                  const SizedBox(width: 8),
                  _tabBtn('advances', 'Advances (${_advances.length})'),
                  const SizedBox(width: 8),
                  _tabBtn('proposals', 'Approvals ($pendingProposals)'),
                ],
              ),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _activeTab == 'sheet'
                    ? _buildSheetTab(totalNet, totalPaid)
                    : _activeTab == 'setup'
                        ? _buildSetupTab()
                        : _activeTab == 'advances'
                            ? _buildAdvancesTab()
                            : _buildProposalsTab(),
          ),
        ],
      ),
    );
  }

  Widget _tabBtn(String id, String label) {
    final active = _activeTab == id;
    return GestureDetector(
      onTap: () => setState(() => _activeTab = id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
        decoration: BoxDecoration(
          color: active ? Colors.white : Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(13),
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

  Widget _buildSheetTab(num totalNet, num totalPaid) {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final draftCnt = (_summary['draftCount'] as num?)?.toInt() ?? 0;
    final pendingAppCnt =
        (_summary['pendingApprovalCount'] as num?)?.toInt() ?? 0;

    return RefreshIndicator(
      onRefresh: _fetchAll,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              IconButton(
                onPressed: () => _shiftMonth(-1),
                icon: Icon(Icons.chevron_left_rounded, color: textPrimary),
              ),
              Text(
                'Payroll Month: $_month',
                style: TextStyle(
                  fontSize: 14.5,
                  fontWeight: FontWeight.w900,
                  color: textPrimary,
                ),
              ),
              IconButton(
                onPressed: () => _shiftMonth(1),
                icon: Icon(Icons.chevron_right_rounded, color: textPrimary),
              ),
            ],
          ),
          Row(
            children: [
              Expanded(
                child: OpsKpiCard(
                  label: 'Total Payroll',
                  value: formatINR(_summary['totalNetPayable'] ?? totalNet),
                  subtext: '${_sheet.length} staff rows',
                  icon: Icons.account_balance_wallet_rounded,
                  accentColor: StaffOpsColors.primary,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OpsKpiCard(
                  label: 'Disbursed',
                  value: formatINR(_summary['totalPaidOut'] ?? totalPaid),
                  subtext:
                      'Pending: ${formatINR((totalNet - totalPaid).clamp(0, double.infinity))}',
                  icon: Icons.check_circle_rounded,
                  accentColor: StaffOpsColors.emerald,
                ),
              ),
            ],
          ),
          if (!_isAdmin && draftCnt > 0) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _busy ? null : _submitDraftsToAdmin,
                icon: const Icon(Icons.send_rounded, size: 17),
                label: Text('Submit $draftCnt Draft(s) to Admin for Approval'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: StaffOpsColors.amber,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
              ),
            ),
          ],
          if (_isAdmin && (draftCnt + pendingAppCnt) > 0) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _busy ? null : () => _approveRow(null),
                icon: const Icon(Icons.verified_rounded, size: 17),
                label: Text('Approve & Lock All (${draftCnt + pendingAppCnt})'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: StaffOpsColors.emerald,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
              ),
            ),
          ],
          const SizedBox(height: 14),
          if (_sheet.isEmpty)
            OpsEmptyState(
              icon: Icons.payments_outlined,
              title: 'No Payroll Sheet for $_month',
              message:
                  'Tap "Generate" in the top right to compute salaries automatically from attendance and advances.',
            )
          else
            ..._sheet.map(
              (row) => Container(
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
                                row.staffName,
                                style: TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                  color: textPrimary,
                                ),
                              ),
                              Text(
                                '${formatRoleLabel(row.staffRole)} • ${row.employeeId}',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: textMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        OpsStatusPill(
                          text: row.status,
                          color: row.status == 'Paid'
                              ? StaffOpsColors.emerald
                              : row.status == 'Approved'
                                  ? StaffOpsColors.primary
                                  : StaffOpsColors.amber,
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Base: ${formatINR(row.baseSalary)}',
                            style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: textPrimary)),
                        Text('Ded: -${formatINR(row.totalDeductions)}',
                            style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: StaffOpsColors.rose)),
                        Text('Net: ${formatINR(row.netPayable)}',
                            style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w900,
                                color: StaffOpsColors.emerald)),
                      ],
                    ),
                    if (row.transportDeduction > 0) ...[
                      const SizedBox(height: 6),
                      Text(
                        'Bus Fee Cut: -${formatINR(row.transportDeduction)}${row.transportDeductionNote.isNotEmpty ? ' (${row.transportDeductionNote})' : ''}',
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: StaffOpsColors.rose,
                        ),
                      ),
                    ],
                    if (_isAdmin &&
                        (row.status == 'Draft' ||
                            row.status == 'Pending Approval')) ...[
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: ElevatedButton(
                          onPressed: _busy ? null : () => _approveRow(row.id),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: StaffOpsColors.primaryDark,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 9),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          child: const Text('Approve & Lock'),
                        ),
                      ),
                    ] else if (row.status == 'Approved') ...[
                      const SizedBox(height: 10),
                      if (!row.canMarkPaid)
                        const Text(
                          'Self-disbursement locked — School Admin marks your own salary paid.',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: StaffOpsColors.amber,
                          ),
                        )
                      else
                        SizedBox(
                          width: double.infinity,
                          child: ElevatedButton(
                            onPressed: () => _openPayModal(row),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: StaffOpsColors.emerald,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 10),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            child: const Text(
                              'Mark as Paid',
                              style: TextStyle(fontWeight: FontWeight.w900),
                            ),
                          ),
                        ),
                    ],
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildSetupTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    if (_staffSetup.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(20),
        child: OpsEmptyState(
          icon: Icons.manage_accounts_rounded,
          title: 'No Staff Found',
          message:
              'Active school staff members will appear here for salary & bank configuration.',
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _fetchAll,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _staffSetup.length,
        itemBuilder: (_, idx) {
          final st = _staffSetup[idx];
          final bank = st['bankDetails'] is Map ? st['bankDetails'] as Map : {};
          final pendingList = st['pendingProposals'] is List
              ? st['pendingProposals'] as List
              : [];
          final pendingBase = pendingList
              .whereType()
              .where((p) => p['proposalType'] == 'BaseSalaryChange')
              .toList();
          final payoutInfo = [
            (bank['bankName'] ?? '').toString(),
            (bank['upiId'] ?? '').toString(),
          ].where((x) => x.trim().isNotEmpty).join(' • ');

          return Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: cardBg,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: borderCol),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        (st['name'] ?? 'Staff').toString(),
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 14,
                          color: textPrimary,
                        ),
                      ),
                      Text(
                        '${formatRoleLabel(st['role']?.toString())} • ${st['employeeId'] ?? st['customId'] ?? 'N/A'}',
                        style: TextStyle(fontSize: 11, color: textMuted),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        'Base: ${formatINR(st['baseSalary'] as num?)}${payoutInfo.isNotEmpty ? ' • $payoutInfo' : ''}',
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w900,
                          color: StaffOpsColors.primary,
                        ),
                      ),
                      if (pendingBase.isNotEmpty) ...[
                        const SizedBox(height: 5),
                        OpsStatusPill(
                          text:
                              'Pending Admin: ${formatINR(pendingBase.first['proposedSalary'] as num?)}',
                          color: StaffOpsColors.amber,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                ElevatedButton(
                  onPressed: () => _openSalaryEditSheet(st),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: StaffOpsColors.primaryDark,
                    foregroundColor: Colors.white,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  child: const Text(
                    'Set / Bank',
                    style:
                        TextStyle(fontSize: 11.5, fontWeight: FontWeight.w900),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildAdvancesTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    return RefreshIndicator(
      onRefresh: _fetchAll,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: _openRecordAdvanceSheet,
              icon: const Icon(Icons.add_rounded, size: 18),
              label: const Text('Record Salary Advance'),
              style: ElevatedButton.styleFrom(
                backgroundColor: StaffOpsColors.primaryDark,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          if (_advances.isEmpty)
            OpsEmptyState(
              icon: Icons.currency_rupee_rounded,
              title: 'No Salary Advances in $_month',
              message:
                  'Tap above to record a mid-month salary advance for auto-deduction.',
            )
          else
            ..._advances.map((adv) {
              final st = adv['staffId'] is Map ? adv['staffId'] as Map : {};
              final status = (adv['status'] ?? 'Active').toString();
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: borderCol),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (st['name'] ?? 'Staff').toString(),
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 14,
                              color: textPrimary,
                            ),
                          ),
                          Text(
                            '${adv['reason'] ?? 'Advance'} • ${adv['paymentMode'] ?? 'Cash'} • ${adv['deductInMonth'] ?? _month}',
                            style: TextStyle(fontSize: 11.5, color: textMuted),
                          ),
                        ],
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          formatINR(adv['amount'] as num?),
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            color: StaffOpsColors.rose,
                          ),
                        ),
                        const SizedBox(height: 4),
                        OpsStatusPill(
                          text: status,
                          color: status == 'Deducted'
                              ? StaffOpsColors.emerald
                              : status == 'Pending Approval'
                                  ? StaffOpsColors.amber
                                  : StaffOpsColors.primary,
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

  Widget _buildProposalsTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    if (_proposals.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(20),
        child: OpsEmptyState(
          icon: Icons.verified_user_outlined,
          title: 'No Salary Proposals Yet',
          message:
              'Salary setups, increments, bonuses & deductions sent for Admin approval appear here.',
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _fetchAll,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _proposals.length,
        itemBuilder: (_, idx) {
          final p = _proposals[idx];
          final st = p['staffId'] is Map ? p['staffId'] as Map : {};
          final status = (p['status'] ?? 'Pending').toString();
          final type = (p['proposalType'] ?? '').toString();
          final curSal = (p['currentSalary'] as num?) ?? 0;
          final propSal = (p['proposedSalary'] as num?) ?? 0;
          final adjAmt = (p['adjustmentAmount'] as num?) ?? 0;

          final detail = type == 'BaseSalaryChange'
              ? (curSal == 0
                  ? 'Initial Setup: ${formatINR(propSal)} / mo'
                  : 'Salary: ${formatINR(curSal)} → ${formatINR(propSal)}')
              : '$type: ${formatINR(adjAmt)} (${p['targetMonth'] ?? ''})';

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
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        (st['name'] ?? 'Staff').toString(),
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 14.5,
                          color: textPrimary,
                        ),
                      ),
                    ),
                    OpsStatusPill(
                      text: status,
                      color: status == 'Approved'
                          ? StaffOpsColors.emerald
                          : status == 'Rejected'
                              ? StaffOpsColors.rose
                              : StaffOpsColors.amber,
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  detail,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w900,
                    color: StaffOpsColors.primary,
                  ),
                ),
                if ((p['reason'] ?? '').toString().isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    p['reason'].toString(),
                    style: TextStyle(fontSize: 12, color: textMuted),
                  ),
                ],
                if (_isAdmin && status == 'Pending') ...[
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: ElevatedButton(
                          onPressed: () =>
                              _reviewProposal(p['_id'].toString(), 'Approved'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: StaffOpsColors.emerald,
                            foregroundColor: Colors.white,
                          ),
                          child: const Text('Approve'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: ElevatedButton(
                          onPressed: () =>
                              _reviewProposal(p['_id'].toString(), 'Rejected'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: StaffOpsColors.rose,
                            foregroundColor: Colors.white,
                          ),
                          child: const Text('Reject'),
                        ),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }
}
