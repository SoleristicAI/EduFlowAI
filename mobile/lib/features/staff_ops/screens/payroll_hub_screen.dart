import 'dart:convert';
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
  String _activeTab = 'sheet'; // 'sheet' | 'setup' | 'advances'
  String _month = DateFormat('yyyy-MM').format(DateTime.now());
  bool _isAdmin = false;

  bool _loading = true;
  bool _generating = false;
  List<PayrollRowModel> _sheet = [];
  Map<String, dynamic> _summary = {};
  List<Map<String, dynamic>> _staffSetup = [];
  List<Map<String, dynamic>> _advances = [];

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
            .get('/payroll/staff-config')
            .then((r) => r.data)
            .catchError((_) => []),
        ApiClient.dio
            .get('/payroll/advances')
            .then((r) => r.data)
            .catchError((_) => []),
      ]);

      final sheetData = results[0] is Map<String, dynamic>
          ? results[0] as Map<String, dynamic>
          : <String, dynamic>{};
      final rawList = sheetData['records'] ??
          sheetData['sheet'] ??
          sheetData['payrolls'] ??
          [];
      final rawSetup = results[1] is List
          ? results[1] as List
          : (results[1] is Map && results[1]['staff'] is List)
              ? results[1]['staff'] as List
              : [];
      final rawAdv = results[2] is List
          ? results[2] as List
          : (results[2] is Map && results[2]['advances'] is List)
              ? results[2]['advances'] as List
              : [];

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
    setState(() => _generating = true);
    try {
      final res = await ApiClient.dio
          .post('/payroll/generate', data: {'month': _month});
      _snack((res.data?['message'] ?? 'Payroll generated for $_month!').toString());
      await _fetchAll();
    } catch (_) {
      _snack('Failed to generate payroll sheet', isError: true);
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  void _openPayModal(PayrollRowModel row) {
    String mode = 'Bank Transfer';
    final refCtrl = TextEditingController();
    bool saving = false;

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
                  Text(
                    'Mark Salary Paid • ${row.staffName}',
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w900,
                      color: StaffOpsColors.textDark,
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
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    value: mode,
                    decoration: InputDecoration(
                      labelText: 'Payment Mode',
                      filled: true,
                      fillColor: StaffOpsColors.bg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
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
                                _snack((res.data?['message'] ?? 'Marked as Paid!')
                                    .toString());
                                _fetchAll();
                              } catch (_) {
                                setSheetState(() => saving = false);
                                _snack('Failed to mark salary paid',
                                    isError: true);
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
    final baseCtrl =
        TextEditingController(text: (st['baseSalary'] ?? 0).toString());
    final bank = st['bankDetails'] is Map ? st['bankDetails'] as Map : {};
    final upiCtrl = TextEditingController(text: (bank['upiId'] ?? '').toString());
    final accCtrl =
        TextEditingController(text: (bank['accountNumber'] ?? '').toString());
    final ifscCtrl =
        TextEditingController(text: (bank['ifscCode'] ?? '').toString());
    bool saving = false;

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
                  Text(
                    'Salary & Bank • ${st['name']}',
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w900,
                      color: StaffOpsColors.textDark,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: baseCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Monthly Base Salary (INR)',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: upiCtrl,
                    decoration: const InputDecoration(
                      labelText: 'UPI ID (Optional)',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: accCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Account Number',
                            border: OutlineInputBorder(),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextField(
                          controller: ifscCtrl,
                          decoration: const InputDecoration(
                            labelText: 'IFSC Code',
                            border: OutlineInputBorder(),
                          ),
                        ),
                      ),
                    ],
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
                                  '/payroll/staff-config/${st['_id']}',
                                  data: {
                                    'baseSalary':
                                        num.tryParse(baseCtrl.text.trim()) ?? 0,
                                    'bankDetails': {
                                      'upiId': upiCtrl.text.trim(),
                                      'accountNumber': accCtrl.text.trim(),
                                      'ifscCode': ifscCtrl.text.trim().toUpperCase(),
                                    },
                                  },
                                );
                                if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                _snack((res.data?['message'] ?? 'Updated!')
                                    .toString());
                                _fetchAll();
                              } catch (_) {
                                setSheetState(() => saving = false);
                                _snack('Failed to save configuration',
                                    isError: true);
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: StaffOpsColors.primaryDark,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                      ),
                      child: Text(saving
                          ? 'Saving...'
                          : (_isAdmin
                              ? 'Save Salary Config'
                              : 'Submit Proposal to Admin')),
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

    return Scaffold(
      backgroundColor: StaffOpsColors.bg,
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Staff Payroll Hub',
            subtitle: 'Monthly Salary Sheet • Bank Config • Advances',
            onBack: () => Navigator.of(context).pop(),
            actions: [
              ElevatedButton(
                onPressed: _generating ? null : _generateSheet,
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: StaffOpsColors.primaryDark,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 8,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(13),
                  ),
                ),
                child: Text(
                  _generating ? '...' : 'Generate',
                  style: const TextStyle(
                      fontWeight: FontWeight.w900, fontSize: 12),
                ),
              ),
            ],
            bottom: Row(
              children: [
                _tabBtn('sheet', 'Sheet (${_sheet.length})'),
                const SizedBox(width: 8),
                _tabBtn('setup', 'Salary Setup'),
                const SizedBox(width: 8),
                _tabBtn('advances', 'Advances (${_advances.length})'),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _activeTab == 'sheet'
                    ? _buildSheetTab(totalNet, totalPaid)
                    : _activeTab == 'setup'
                        ? _buildSetupTab()
                        : _buildAdvancesTab(),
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
          color: active ? Colors.white : Colors.white.withAlpha(35),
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
                icon: const Icon(Icons.chevron_left_rounded),
              ),
              Text(
                'Payroll Month: $_month',
                style: const TextStyle(
                  fontSize: 14.5,
                  fontWeight: FontWeight.w900,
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
              Expanded(
                child: OpsKpiCard(
                  label: 'Total Payroll',
                  value: formatINR(_summary['totalNetPayable'] ?? totalNet),
                  subtext: '${_sheet.length} staff rows',
                  icon: Icons.account_balance_wallet_rounded,
                  accentColor: StaffOpsColors.primaryDark,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OpsKpiCard(
                  label: 'Disbursed',
                  value: formatINR(_summary['totalPaid'] ?? totalPaid),
                  subtext:
                      'Pending: ${formatINR((totalNet - totalPaid).clamp(0, double.infinity))}',
                  icon: Icons.check_circle_rounded,
                  accentColor: StaffOpsColors.emerald,
                ),
              ),
            ],
          ),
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
                                row.staffName,
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              Text(
                                '${formatRoleLabel(row.staffRole)} • ${row.employeeId}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: StaffOpsColors.textMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        OpsStatusPill(
                          text: row.status,
                          color: row.status == 'Paid'
                              ? StaffOpsColors.emerald
                              : StaffOpsColors.amber,
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Base: ${formatINR(row.baseSalary)}',
                            style: const TextStyle(
                                fontSize: 12, fontWeight: FontWeight.w700)),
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
                    if (row.status != 'Paid') ...[
                      const SizedBox(height: 10),
                      if (row.isSelf && !_isAdmin)
                        const Text(
                          'Self-disbursement locked — requires Admin approval.',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFFB45309),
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
    if (_staffSetup.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(20),
        child: OpsEmptyState(
          icon: Icons.manage_accounts_rounded,
          title: 'No Staff Found',
          message: 'Active school staff members will appear here for salary configuration.',
        ),
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _staffSetup.length,
      itemBuilder: (_, idx) {
        final st = _staffSetup[idx];
        return Container(
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: StaffOpsColors.border),
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      (st['name'] ?? 'Staff').toString(),
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 14,
                      ),
                    ),
                    Text(
                      '${formatRoleLabel(st['role']?.toString())} • ${st['employeeId'] ?? 'N/A'}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: StaffOpsColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      'Base: ${formatINR(st['baseSalary'] as num?)}',
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w900,
                        color: StaffOpsColors.primaryDark,
                      ),
                    ),
                  ],
                ),
              ),
              OutlinedButton(
                onPressed: () => _openSalaryEditSheet(st),
                child: const Text('Configure'),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildAdvancesTab() {
    if (_advances.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(20),
        child: OpsEmptyState(
          icon: Icons.currency_rupee_rounded,
          title: 'No Salary Advances',
          message: 'Active staff advances and EMI deductions will appear here.',
        ),
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _advances.length,
      itemBuilder: (_, idx) {
        final adv = _advances[idx];
        final st = adv['staffId'] is Map ? adv['staffId'] as Map : {};
        return Container(
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: StaffOpsColors.border),
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      (st['name'] ?? 'Staff').toString(),
                      style: const TextStyle(
                          fontWeight: FontWeight.w800, fontSize: 14),
                    ),
                    Text(
                      'Total: ${formatINR(adv['amount'] as num?)} • EMI: ${formatINR(adv['monthlyDeduction'] as num?)}/mo',
                      style: const TextStyle(
                        fontSize: 12,
                        color: StaffOpsColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              OpsStatusPill(
                text: 'Rem: ${formatINR(adv['remainingAmount'] as num?)}',
                color: StaffOpsColors.amber,
              ),
            ],
          ),
        );
      },
    );
  }
}