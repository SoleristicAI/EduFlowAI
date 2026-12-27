import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/permissions_helper.dart';
import '../models/staff_ops_models.dart';
import '../widgets/staff_ops_widgets.dart';

class MyPayslipsScreen extends StatefulWidget {
  const MyPayslipsScreen({super.key});

  @override
  State<MyPayslipsScreen> createState() => _MyPayslipsScreenState();
}

class _MyPayslipsScreenState extends State<MyPayslipsScreen> {
  bool _loading = true;
  String? _exportingId;
  String _schoolName = 'EduFlowAI Public School';
  List<PayrollRowModel> _payslips = [];

  @override
  void initState() {
    super.initState();
    _load();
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

  Future<void> _load() async {
    if (mounted) setState(() => _loading = true);
    try {
      final prefs = await SharedPreferences.getInstance();
      final rawUser = prefs.getString('user');
      if (rawUser != null) {
        final u = jsonDecode(rawUser);
        final sName = u?['schoolData']?['schoolName']?.toString();
        if (sName != null && sName.isNotEmpty) _schoolName = sName;
      }

      final res = await ApiClient.dio.get('/payroll/my-payslips');
      final raw = res.data is List
          ? res.data as List
          : (res.data is Map && res.data['payslips'] is List)
              ? res.data['payslips'] as List
              : [];

      if (mounted) {
        setState(() {
          _payslips = raw
              .whereType<Map<String, dynamic>>()
              .map(PayrollRowModel.fromJson)
              .toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load payslips', isError: true);
    }
  }

  Future<void> _exportPayslipPdf(PayrollRowModel p) async {
    setState(() => _exportingId = p.id);
    try {
      final doc = pw.Document();
      String rs(num v) => 'Rs. ${v.round()}';

      doc.addPage(
        pw.Page(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(28),
          build: (_) => pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Container(
                width: double.infinity,
                padding: const pw.EdgeInsets.all(16),
                decoration: pw.BoxDecoration(
                  color: PdfColor.fromHex('#1E6FD9'),
                  borderRadius: pw.BorderRadius.circular(10),
                ),
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(
                      _schoolName.toUpperCase(),
                      style: pw.TextStyle(
                        color: PdfColors.white,
                        fontSize: 16,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                    pw.SizedBox(height: 4),
                    pw.Text(
                      'OFFICIAL SALARY PAYSLIP • ${p.month}',
                      style: const pw.TextStyle(
                        color: PdfColors.white,
                        fontSize: 10,
                      ),
                    ),
                  ],
                ),
              ),
              pw.SizedBox(height: 16),
              pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                children: [
                  pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Text('Employee: ${p.staffName}',
                          style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
                      pw.Text(
                          'ID: ${p.employeeId} • Role: ${formatRoleLabel(p.staffRole)}'),
                    ],
                  ),
                  pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.end,
                    children: [
                      pw.Text('Slip No: ${p.payslipNumber.isEmpty ? p.id.substring(0, 8).toUpperCase() : p.payslipNumber}',
                          style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
                      pw.Text('Status: ${p.status}'),
                    ],
                  ),
                ],
              ),
              pw.SizedBox(height: 16),
              pw.TableHelper.fromTextArray(
                headerStyle: pw.TextStyle(
                  fontWeight: pw.FontWeight.bold,
                  color: PdfColors.white,
                ),
                headerDecoration:
                    pw.BoxDecoration(color: PdfColor.fromHex('#0F172A')),
                cellPadding: const pw.EdgeInsets.all(8),
                headers: ['Component', 'Amount'],
                data: [
                  ['Base Monthly Salary', rs(p.baseSalary)],
                  ['Bonus / Incentives', rs(p.bonus)],
                  ['Attendance Deduction', '- ${rs(p.attendanceDeduction)}'],
                  ['Salary Advance Recovery', '- ${rs(p.advanceDeduction)}'],
                  ['Other Deductions', '- ${rs(p.otherDeduction)}'],
                  ['NET PAYABLE SALARY', rs(p.netPayable)],
                ],
              ),
              pw.SizedBox(height: 16),
              pw.Text(
                'Attendance Breakdown: Present ${p.present} | Late ${p.late} | Half-Day ${p.halfDay} | Absent ${p.absent} | Paid Leave ${p.paidLeave} | LWP ${p.unpaidLeave}',
                style: const pw.TextStyle(fontSize: 10),
              ),
              if (p.paymentMode.isNotEmpty) ...[
                pw.SizedBox(height: 6),
                pw.Text(
                  'Payment Mode: ${p.paymentMode}${p.transactionRef.isNotEmpty ? ' • Ref: ${p.transactionRef}' : ''}',
                  style: const pw.TextStyle(fontSize: 10),
                ),
              ],
              pw.Spacer(),
              pw.Divider(),
              pw.Text(
                'This is a computer-generated payslip from EduFlowAI.',
                style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700),
              ),
            ],
          ),
        ),
      );

      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/Payslip_${p.month}_${p.employeeId}.pdf');
      await file.writeAsBytes(await doc.save());
      await OpenFilex.open(file.path);
    } catch (_) {
      _snack('Failed to generate payslip PDF', isError: true);
    } finally {
      if (mounted) setState(() => _exportingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: StaffOpsColors.bg,
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'My Salary Payslips',
            subtitle: 'Monthly salary breakdown & official PDF slips',
            onBack: () => Navigator.of(context).pop(),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _payslips.isEmpty
                      ? ListView(
                          padding: const EdgeInsets.all(20),
                          children: const [
                            OpsEmptyState(
                              icon: Icons.receipt_long_rounded,
                              title: 'No Payslips Available Yet',
                              message:
                                  'Approved and paid monthly salary slips will appear here automatically.',
                            ),
                          ],
                        )
                      : ListView.builder(
                          padding: const EdgeInsets.all(16),
                          itemCount: _payslips.length,
                          itemBuilder: (_, idx) {
                            final p = _payslips[idx];
                            final busy = _exportingId == p.id;
                            return Container(
                              margin: const EdgeInsets.only(bottom: 12),
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(22),
                                border:
                                    Border.all(color: StaffOpsColors.border),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        'Salary • ${p.month}',
                                        style: const TextStyle(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w900,
                                          color: StaffOpsColors.textDark,
                                        ),
                                      ),
                                      OpsStatusPill(
                                        text: p.status,
                                        color: p.status == 'Paid'
                                            ? StaffOpsColors.emerald
                                            : StaffOpsColors.primaryDark,
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      _amtCol('Base', formatINR(p.baseSalary),
                                          StaffOpsColors.textDark),
                                      _amtCol(
                                          'Deductions',
                                          '-${formatINR(p.totalDeductions)}',
                                          StaffOpsColors.rose),
                                      _amtCol('Net Paid',
                                          formatINR(p.netPayable),
                                          StaffOpsColors.emerald),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  Text(
                                    'P: ${p.present} • Late: ${p.late} • Half: ${p.halfDay} • Abs: ${p.absent} • LWP: ${p.unpaidLeave}',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                      color: StaffOpsColors.textMuted,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  SizedBox(
                                    width: double.infinity,
                                    child: ElevatedButton.icon(
                                      onPressed: busy
                                          ? null
                                          : () => _exportPayslipPdf(p),
                                      icon: const Icon(
                                        Icons.picture_as_pdf_rounded,
                                        size: 17,
                                      ),
                                      label: Text(busy
                                          ? 'Generating PDF...'
                                          : 'Download Official PDF Slip'),
                                      style: ElevatedButton.styleFrom(
                                        backgroundColor:
                                            StaffOpsColors.primaryDark,
                                        foregroundColor: Colors.white,
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 11),
                                        shape: RoundedRectangleBorder(
                                          borderRadius:
                                              BorderRadius.circular(14),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _amtCol(String label, String val, Color c) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label.toUpperCase(),
          style: const TextStyle(
            fontSize: 9.5,
            fontWeight: FontWeight.w800,
            color: StaffOpsColors.textMuted,
          ),
        ),
        Text(
          val,
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w900,
            color: c,
          ),
        ),
      ],
    );
  }
}