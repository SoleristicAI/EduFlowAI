import 'dart:io';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:open_filex/open_filex.dart';
import 'package:pdf/pdf.dart' as pw_core;
import 'package:pdf/widgets.dart' as pw;

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class FinanceFeeReceipt extends ConsumerStatefulWidget {
  final String receiptId;
  const FinanceFeeReceipt({super.key, required this.receiptId});

  @override
  ConsumerState<FinanceFeeReceipt> createState() => _FinanceFeeReceiptState();
}

class _FinanceFeeReceiptState extends ConsumerState<FinanceFeeReceipt> {
  bool isLoading = true;
  bool isExportingPdf = false;
  Map<String, dynamic>? receipt;

  @override
  void initState() {
    super.initState();
    _fetchReceipt();
  }

  Future<void> _fetchReceipt({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isLoading = true);

    try {
      final res = await ApiClient.dio.get('/fees/receipt/${widget.receiptId}');
      if (mounted) setState(() => receipt = Map<String, dynamic>.from(res.data));
    } catch (e) {
      _showToast("Receipt load error", isError: true);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  Future<void> _downloadAndOpenPdf() async {
    if (receipt == null || isExportingPdf) return;
    setState(() => isExportingPdf = true);

    try {
      final p = receipt!;
      final bool isTransport = p['feeType'] == 'Transport' ||
          (p['remarks'] ?? '').toString().toUpperCase().contains('TRANSPORT');

      final String schoolName =
          (p['schoolId']?['schoolName'] ?? 'EDUFLOWAI INSTITUTION').toString();
      final String schoolAddress = (p['schoolId']?['schoolAddress'] ??
              p['schoolId']?['address'] ??
              'Digital Campus')
          .toString();
      final String schoolContact = (p['schoolId']?['adminDetails']?['mobile'] ??
              p['schoolId']?['schoolContact'] ??
              p['displayContact'] ??
              '+91 98765-43210')
          .toString();

      final String shortId = widget.receiptId.length > 8
          ? widget.receiptId
              .substring(widget.receiptId.length - 8)
              .toUpperCase()
          : widget.receiptId.toUpperCase();

      String formattedDate = 'N/A';
      if (p['date'] != null) {
        try {
          formattedDate =
              DateFormat('dd MMM yyyy').format(DateTime.parse(p['date']));
        } catch (_) {}
      }

      final String txnRef = (p['gatewayTxnId'] ??
              p['utrNumber'] ??
              p['orderRef'] ??
              '')
          .toString();

      final List<List<String>> rows = [
        ['STUDENT NAME', (p['student']?['name'] ?? 'N/A').toString().toUpperCase()],
        ['CLASS / GRADE', (p['student']?['grade'] ?? 'N/A').toString().toUpperCase()],
        ['ENROLLMENT NO', (p['student']?['enrollmentNo'] ?? 'N/A').toString().toUpperCase()],
        ['FATHER NAME', (p['student']?['fatherName'] ?? 'N/A').toString().toUpperCase()],
        ['FEE ACCOUNT', isTransport ? 'TRANSPORT / BUS FEE' : 'ACADEMIC FEE'],
        ['DESCRIPTION', (p['displayPurpose'] ?? p['feeCategory'] ?? 'General Fees').toString().toUpperCase()],
        ['BILLING CYCLE', '${p['month'] ?? ''} ${p['year'] ?? ''}'.trim().toUpperCase()],
        ['PAYMENT MODE', (p['paymentMode'] ?? 'Cash').toString().toUpperCase()],
      ];

      if (isTransport &&
          ((p['recordedRoute'] ?? '').toString().isNotEmpty ||
              (p['recordedStop'] ?? '').toString().isNotEmpty)) {
        rows.add([
          'ROUTE / STOP',
          '${p['recordedRoute'] ?? 'N/A'} • ${p['recordedStop'] ?? 'N/A'}'
              .toUpperCase(),
        ]);
      }
      if (txnRef.isNotEmpty) {
        rows.add(['TXN / UTR REF', txnRef.toUpperCase()]);
      }
      if ((p['remarks'] ?? '').toString().trim().isNotEmpty) {
        rows.add(['REMARKS', p['remarks'].toString()]);
      }

      final pdf = pw.Document();
      final accent = isTransport
          ? const pw_core.PdfColor.fromInt(0xFFF59E0B)
          : const pw_core.PdfColor.fromInt(0xFF42A5F5);

      pdf.addPage(
        pw.Page(
          pageFormat: pw_core.PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(28),
          build: (pw.Context ctx) {
            return pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Container(
                  width: double.infinity,
                  padding: const pw.EdgeInsets.all(20),
                  color: const pw_core.PdfColor.fromInt(0xFF0F172A),
                  child: pw.Column(
                    children: [
                      pw.Text(
                        schoolName.toUpperCase(),
                        style: pw.TextStyle(
                            color: accent,
                            fontSize: 18,
                            fontWeight: pw.FontWeight.bold),
                      ),
                      pw.SizedBox(height: 4),
                      pw.Text(
                        '$schoolAddress  |  Contact: $schoolContact',
                        style: const pw.TextStyle(
                            color: pw_core.PdfColors.white, fontSize: 9),
                      ),
                      pw.SizedBox(height: 4),
                      pw.Text(
                        'OFFICIAL DIGITAL FEE RECEIPT',
                        style: pw.TextStyle(
                            color: pw_core.PdfColors.white,
                            fontSize: 10,
                            fontWeight: pw.FontWeight.bold),
                      ),
                    ],
                  ),
                ),
                pw.SizedBox(height: 18),
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.start,
                      children: [
                        pw.Text('Receipt No: #REC-$shortId',
                            style: pw.TextStyle(
                                fontWeight: pw.FontWeight.bold, fontSize: 10)),
                        if ((p['session'] ?? '').toString().isNotEmpty)
                          pw.Text('Session: ${p['session']}',
                              style: const pw.TextStyle(fontSize: 9)),
                      ],
                    ),
                    pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.end,
                      children: [
                        pw.Text('Date Issued: $formattedDate',
                            style: pw.TextStyle(
                                fontWeight: pw.FontWeight.bold, fontSize: 10)),
                        pw.Text(
                          'Status: ${(p['status'] ?? 'Verified').toString().toUpperCase()}',
                          style: pw.TextStyle(
                              fontWeight: pw.FontWeight.bold, fontSize: 9),
                        ),
                      ],
                    ),
                  ],
                ),
                pw.SizedBox(height: 16),
                pw.TableHelper.fromTextArray(
                  headers: ['PARTICULARS', 'DETAILS'],
                  headerStyle: pw.TextStyle(
                      color: pw_core.PdfColors.white,
                      fontWeight: pw.FontWeight.bold,
                      fontSize: 9.5),
                  headerDecoration: const pw.BoxDecoration(
                      color: pw_core.PdfColor.fromInt(0xFF0F172A)),
                  cellPadding: const pw.EdgeInsets.all(7.5),
                  cellStyle: const pw.TextStyle(fontSize: 9.5),
                  data: rows,
                ),
                pw.SizedBox(height: 22),
                pw.Container(
                  width: double.infinity,
                  padding: const pw.EdgeInsets.all(14),
                  decoration: pw.BoxDecoration(
                    color: const pw_core.PdfColor.fromInt(0xFFF1F5F9),
                    border: pw.Border.all(color: accent, width: 1.5),
                  ),
                  child: pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    children: [
                      pw.Text('TOTAL AMOUNT PAID',
                          style: pw.TextStyle(
                              fontSize: 11, fontWeight: pw.FontWeight.bold)),
                      pw.Text(
                        'INR ${NumberFormat('#,##0').format(p['amountPaid'] ?? 0)}/-',
                        style: pw.TextStyle(
                            fontSize: 15, fontWeight: pw.FontWeight.bold),
                      ),
                    ],
                  ),
                ),
                pw.Spacer(),
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text(
                      'System-generated verified receipt.\nNo physical signature required.',
                      style: const pw.TextStyle(
                          fontSize: 8, color: pw_core.PdfColors.grey700),
                    ),
                    pw.Column(
                      children: [
                        pw.Container(
                            width: 120,
                            height: 1,
                            color: pw_core.PdfColors.black),
                        pw.SizedBox(height: 4),
                        pw.Text('Authorized Cashier / Sign',
                            style: pw.TextStyle(
                                fontSize: 8, fontWeight: pw.FontWeight.bold)),
                      ],
                    ),
                  ],
                ),
              ],
            );
          },
        ),
      );

      final dir = await getApplicationDocumentsDirectory();
      final file = File('${dir.path}/Receipt_$shortId.pdf');
      await file.writeAsBytes(await pdf.save());

      if (mounted) {
        _showToast("Official PDF generated! Opening...");
        await OpenFilex.open(file.path);
      }
    } catch (e) {
      debugPrint('Receipt PDF Error: $e');
      _showToast("Could not generate PDF.", isError: true);
    } finally {
      if (mounted) setState(() => isExportingPdf = false);
    }
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(isError ? Icons.error : Icons.check_circle,
                color: Colors.white, size: 18),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                    fontWeight: FontWeight.w900,
                    fontStyle: FontStyle.italic,
                    fontSize: 12),
              ),
            ),
          ],
        ),
        backgroundColor:
            isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        margin: const EdgeInsets.all(16),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  void _handleBack() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go('/finance/dashboard');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (isLoading && receipt == null) return const CustomLoader();
    if (receipt == null) {
      return Scaffold(
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text("Receipt not found."),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: _handleBack,
                child: const Text("Go Back"),
              ),
            ],
          ),
        ),
      );
    }

    final isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9);
    final paperColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final subtleBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final p = receipt!;
    final bool isTransport = p['feeType'] == 'Transport' ||
        (p['remarks'] ?? '').toString().toUpperCase().contains('TRANSPORT');
    final Color accent =
        isTransport ? Colors.amber : const Color(0xFF42A5F5);

    final String shortId = widget.receiptId.length > 8
        ? widget.receiptId.substring(widget.receiptId.length - 8).toUpperCase()
        : widget.receiptId.toUpperCase();

    String formattedDate = "N/A";
    if (p['date'] != null) {
      try {
        formattedDate =
            DateFormat('dd MMM yyyy').format(DateTime.parse(p['date']));
      } catch (_) {}
    }

    final String schoolName =
        (p['schoolId']?['schoolName'] ?? 'EDUFLOWAI INSTITUTION').toString();
    final String schoolAddress = (p['schoolId']?['schoolAddress'] ??
            p['schoolId']?['address'] ??
            'Digital Campus')
        .toString();
    final String schoolContact = (p['schoolId']?['adminDetails']?['mobile'] ??
            p['schoolId']?['schoolContact'] ??
            p['displayContact'] ??
            '+91 98765-43210')
        .toString();

    final String txnRef = (p['gatewayTxnId'] ??
            p['utrNumber'] ??
            p['orderRef'] ??
            '')
        .toString();

    final num amountPaid = (p['amountPaid'] ?? 0) as num;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: RefreshIndicator(
          color: const Color(0xFF42A5F5),
          backgroundColor: paperColor,
          onRefresh: () => _fetchReceipt(isRefresh: true),
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(
                child: Column(
                  children: [
                    // --- CURVED BLUE HEADER ---
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.only(
                          top: 54, bottom: 72, left: 20, right: 20),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: isDarkMode
                              ? [const Color(0xFF1E3A8A), const Color(0xFF3B82F6)]
                              : [const Color(0xFF64B5F6), const Color(0xFF42A5F5)],
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                        ),
                        borderRadius: const BorderRadius.vertical(
                            bottom: Radius.circular(48)),
                        boxShadow: const [
                          BoxShadow(
                              color: Colors.black12,
                              blurRadius: 14,
                              offset: Offset(0, 8))
                        ],
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          GestureDetector(
                            onTap: _handleBack,
                            child: Container(
                              padding: const EdgeInsets.all(11),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(15),
                                border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3)),
                              ),
                              child: const Icon(Icons.arrow_back,
                                  color: Colors.white, size: 22),
                            ),
                          ),
                          Column(
                            children: [
                              const Text(
                                "Official Receipt",
                                style: TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                              Text(
                                "#REC-$shortId",
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white.withValues(alpha: 0.9),
                                  letterSpacing: 1.5,
                                ),
                              ),
                            ],
                          ),
                          GestureDetector(
                            onTap: isExportingPdf ? null : _downloadAndOpenPdf,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 13, vertical: 10),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(15),
                                boxShadow: const [
                                  BoxShadow(
                                      color: Colors.black12, blurRadius: 8)
                                ],
                              ),
                              child: isExportingPdf
                                  ? const SizedBox(
                                      width: 16,
                                      height: 16,
                                      child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                          color: Color(0xFF1E6FD9)),
                                    )
                                  : const Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.picture_as_pdf_rounded,
                                            color: Color(0xFF1E6FD9), size: 16),
                                        SizedBox(width: 5),
                                        Text(
                                          "PDF",
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF1E6FD9),
                                            letterSpacing: 0.8,
                                          ),
                                        ),
                                      ],
                                    ),
                            ),
                          ),
                        ],
                      ),
                    ).animate().slideY(begin: -0.15, duration: 400.ms),

                    // --- RECEIPT SHEET ---
                    Transform.translate(
                      offset: const Offset(0, -38),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        child: Container(
                          width: double.infinity,
                          decoration: BoxDecoration(
                            color: paperColor,
                            borderRadius: BorderRadius.circular(32),
                            border: Border.all(color: borderColor),
                            boxShadow: const [
                              BoxShadow(
                                  color: Colors.black12,
                                  blurRadius: 18,
                                  offset: Offset(0, 8))
                            ],
                          ),
                          child: Column(
                            children: [
                              // Top Accent Bar
                              Container(
                                height: 10,
                                decoration: BoxDecoration(
                                  color: accent,
                                  borderRadius: const BorderRadius.vertical(
                                      top: Radius.circular(32)),
                                ),
                              ),

                              // 1. School Header
                              Padding(
                                padding:
                                    const EdgeInsets.fromLTRB(22, 22, 22, 18),
                                child: Column(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 10, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: accent.withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      child: Text(
                                        isTransport
                                            ? "OFFICIAL TRANSPORT FEE RECEIPT"
                                            : "OFFICIAL FEE RECEIPT",
                                        style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900,
                                          color: accent,
                                          letterSpacing: 1.2,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 10),
                                    Text(
                                      schoolName.toUpperCase(),
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        fontSize: 19,
                                        fontWeight: FontWeight.w900,
                                        color: textPrimary,
                                        letterSpacing: -0.4,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(Icons.location_on_rounded,
                                            size: 13, color: accent),
                                        const SizedBox(width: 4),
                                        Flexible(
                                          child: Text(
                                            schoolAddress,
                                            textAlign: TextAlign.center,
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                                fontSize: 10.5,
                                                fontWeight: FontWeight.w700,
                                                color: textSecondary),
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 4),
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(Icons.phone_rounded,
                                            size: 12, color: accent),
                                        const SizedBox(width: 4),
                                        Text(
                                          schoolContact,
                                          style: TextStyle(
                                              fontSize: 10.5,
                                              fontWeight: FontWeight.w800,
                                              color: textSecondary),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),

                              Divider(color: borderColor, height: 1),

                              // 2. Meta + PAID Stamp
                              Padding(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 20, vertical: 18),
                                child: Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text("RECEIPT NO.",
                                              style: TextStyle(
                                                  fontSize: 8.5,
                                                  fontWeight: FontWeight.w900,
                                                  color: textSecondary)),
                                          const SizedBox(height: 3),
                                          Text(
                                            "#REC-$shortId",
                                            style: TextStyle(
                                                fontSize: 12,
                                                fontWeight: FontWeight.w900,
                                                color: textPrimary,
                                                fontFamily: 'monospace'),
                                          ),
                                          if ((p['session'] ?? '')
                                              .toString()
                                              .isNotEmpty)
                                            Text(
                                              "Session: ${p['session']}",
                                              style: TextStyle(
                                                  fontSize: 9.5,
                                                  fontWeight: FontWeight.w800,
                                                  color: accent),
                                            ),
                                        ],
                                      ),
                                    ),
                                    Transform.rotate(
                                      angle: -0.14,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 14, vertical: 5),
                                        decoration: BoxDecoration(
                                          border: Border.all(
                                              color: const Color(0xFF10B981),
                                              width: 2.5),
                                          borderRadius:
                                              BorderRadius.circular(12),
                                        ),
                                        child: const Text(
                                          "PAID",
                                          style: TextStyle(
                                            fontSize: 15,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF10B981),
                                            letterSpacing: 2.2,
                                          ),
                                        ),
                                      ),
                                    ),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.end,
                                        children: [
                                          Text("DATE ISSUED",
                                              style: TextStyle(
                                                  fontSize: 8.5,
                                                  fontWeight: FontWeight.w900,
                                                  color: textSecondary)),
                                          const SizedBox(height: 3),
                                          Text(
                                            formattedDate,
                                            style: TextStyle(
                                                fontSize: 12,
                                                fontWeight: FontWeight.w900,
                                                color: textPrimary,
                                                fontFamily: 'monospace'),
                                          ),
                                          Text(
                                            "${p['month'] ?? ''} ${p['year'] ?? ''}"
                                                .trim(),
                                            style: TextStyle(
                                                fontSize: 9.5,
                                                fontWeight: FontWeight.w700,
                                                color: textSecondary),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),

                              // 3. Student Details Card
                              Padding(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: 18),
                                child: Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(16),
                                  decoration: BoxDecoration(
                                    color: subtleBg,
                                    borderRadius: BorderRadius.circular(22),
                                    border: Border.all(color: borderColor),
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Icon(Icons.person_rounded,
                                              size: 14, color: accent),
                                          const SizedBox(width: 6),
                                          Text("STUDENT INFORMATION",
                                              style: TextStyle(
                                                  fontSize: 9.5,
                                                  fontWeight: FontWeight.w900,
                                                  color: textSecondary,
                                                  letterSpacing: 1.2)),
                                        ],
                                      ),
                                      const SizedBox(height: 12),
                                      Row(
                                        children: [
                                          Expanded(
                                            child: _detailCell(
                                              "NAME",
                                              (p['student']?['name'] ?? 'N/A')
                                                  .toString()
                                                  .toUpperCase(),
                                              textPrimary,
                                              textSecondary,
                                            ),
                                          ),
                                          Expanded(
                                            child: _detailCell(
                                              "CLASS",
                                              (p['student']?['grade'] ?? 'N/A')
                                                  .toString()
                                                  .toUpperCase(),
                                              textPrimary,
                                              textSecondary,
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 10),
                                      Row(
                                        children: [
                                          Expanded(
                                            child: _detailCell(
                                              "ENROLLMENT NO.",
                                              (p['student']?['enrollmentNo'] ??
                                                      'N/A')
                                                  .toString()
                                                  .toUpperCase(),
                                              textPrimary,
                                              textSecondary,
                                            ),
                                          ),
                                          Expanded(
                                            child: _detailCell(
                                              "FATHER'S NAME",
                                              (p['student']?['fatherName'] ??
                                                      'N/A')
                                                  .toString()
                                                  .toUpperCase(),
                                              textPrimary,
                                              textSecondary,
                                            ),
                                          ),
                                        ],
                                      ),
                                      if ((p['student']?['phone'] ?? '')
                                          .toString()
                                          .isNotEmpty) ...[
                                        const SizedBox(height: 10),
                                        _detailCell(
                                          "CONTACT",
                                          p['student']['phone'].toString(),
                                          textPrimary,
                                          textSecondary,
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ),

                              // 4. Particulars Table
                              Padding(
                                padding: const EdgeInsets.all(18),
                                child: Container(
                                  decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(20),
                                    border: Border.all(color: borderColor),
                                  ),
                                  child: Column(
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 15, vertical: 10),
                                        decoration: BoxDecoration(
                                          color: subtleBg,
                                          borderRadius:
                                              const BorderRadius.vertical(
                                                  top: Radius.circular(20)),
                                          border: Border(
                                              bottom: BorderSide(
                                                  color: borderColor)),
                                        ),
                                        child: Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text("FEE PARTICULARS",
                                                style: TextStyle(
                                                    fontSize: 9,
                                                    fontWeight: FontWeight.w900,
                                                    color: textSecondary,
                                                    letterSpacing: 1.2)),
                                            Text("AMOUNT",
                                                style: TextStyle(
                                                    fontSize: 9,
                                                    fontWeight: FontWeight.w900,
                                                    color: textSecondary,
                                                    letterSpacing: 1.2)),
                                          ],
                                        ),
                                      ),
                                      Padding(
                                        padding: const EdgeInsets.all(16),
                                        child: Row(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    (p['displayPurpose'] ??
                                                            p['feeCategory'] ??
                                                            'General Fees')
                                                        .toString()
                                                        .toUpperCase(),
                                                    style: TextStyle(
                                                      fontSize: 13,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: textPrimary,
                                                    ),
                                                  ),
                                                  if (isTransport &&
                                                      ((p['recordedRoute'] ??
                                                                  '')
                                                              .toString()
                                                              .isNotEmpty ||
                                                          (p['recordedStop'] ??
                                                                  '')
                                                              .toString()
                                                              .isNotEmpty)) ...[
                                                    const SizedBox(height: 4),
                                                    Text(
                                                      "Route: ${p['recordedRoute'] ?? 'N/A'} • Stop: ${p['recordedStop'] ?? 'N/A'}",
                                                      style: TextStyle(
                                                          fontSize: 10.5,
                                                          fontWeight:
                                                              FontWeight.w700,
                                                          color: textSecondary),
                                                    ),
                                                  ],
                                                  if ((p['remarks'] ?? '')
                                                      .toString()
                                                      .trim()
                                                      .isNotEmpty) ...[
                                                    const SizedBox(height: 6),
                                                    Container(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                          horizontal: 9,
                                                          vertical: 4),
                                                      decoration: BoxDecoration(
                                                        color: subtleBg,
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(8),
                                                        border: Border.all(
                                                            color: borderColor),
                                                      ),
                                                      child: Text(
                                                        p['remarks'].toString(),
                                                        style: TextStyle(
                                                            fontSize: 9.5,
                                                            fontWeight:
                                                                FontWeight.w800,
                                                            color: textPrimary),
                                                      ),
                                                    ),
                                                  ],
                                                  const SizedBox(height: 6),
                                                  Text(
                                                    "Cycle: ${p['month'] ?? ''} ${p['year'] ?? ''}"
                                                        .trim(),
                                                    style: TextStyle(
                                                        fontSize: 10,
                                                        fontWeight:
                                                            FontWeight.bold,
                                                        color: textSecondary),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            const SizedBox(width: 10),
                                            Text(
                                              "₹${NumberFormat('#,##0').format(amountPaid)}",
                                              style: TextStyle(
                                                fontSize: 20,
                                                fontWeight: FontWeight.w900,
                                                color: textPrimary,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),

                              // 5. Total Paid & Verification Banner
                              Padding(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: 18),
                                child: Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(18),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF0F172A),
                                    borderRadius: BorderRadius.circular(24),
                                  ),
                                  child: Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 10,
                                                      vertical: 4),
                                              decoration: BoxDecoration(
                                                color: const Color(0xFF10B981)
                                                    .withValues(alpha: 0.2),
                                                borderRadius:
                                                    BorderRadius.circular(14),
                                                border: Border.all(
                                                  color: const Color(0xFF34D399)
                                                      .withValues(alpha: 0.5),
                                                ),
                                              ),
                                              child: Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  const Icon(
                                                      Icons.check_circle_rounded,
                                                      color: Color(0xFF34D399),
                                                      size: 11),
                                                  const SizedBox(width: 4),
                                                  Text(
                                                    (p['verifiedBy'] ==
                                                                'Eazypay-Auto'
                                                            ? 'AUTO-VERIFIED'
                                                            : (p['status'] ??
                                                                'VERIFIED'))
                                                        .toString()
                                                        .toUpperCase(),
                                                    style: const TextStyle(
                                                      fontSize: 8.5,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: Color(0xFF34D399),
                                                      letterSpacing: 0.8,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            const SizedBox(height: 8),
                                            Text(
                                              "MODE: ${(p['paymentMode'] ?? 'CASH').toString().toUpperCase()}",
                                              style: const TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w800,
                                                  color: Colors.white70),
                                            ),
                                            if (txnRef.isNotEmpty) ...[
                                              const SizedBox(height: 3),
                                              Text(
                                                "REF: $txnRef",
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(
                                                    fontSize: 9.5,
                                                    fontWeight: FontWeight.w800,
                                                    color: Color(0xFF93C5FD),
                                                    fontFamily: 'monospace'),
                                              ),
                                            ],
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.end,
                                        children: [
                                          const Text(
                                            "TOTAL PAID",
                                            style: TextStyle(
                                                fontSize: 8.5,
                                                fontWeight: FontWeight.w900,
                                                color: Colors.white60,
                                                letterSpacing: 1.2),
                                          ),
                                          Text(
                                            "₹${NumberFormat('#,##0').format(amountPaid)}",
                                            style: const TextStyle(
                                              fontSize: 24,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              ),

                              // 6. Footer
                              Padding(
                                padding:
                                    const EdgeInsets.fromLTRB(20, 20, 20, 24),
                                child: Text(
                                  "System-generated verified receipt • EduFlowAI Finance Network.\nNo physical signature required.",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 9,
                                    fontWeight: FontWeight.w700,
                                    color: textSecondary,
                                    height: 1.5,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ).animate().fadeIn(duration: 350.ms).slideY(begin: 0.06),
                      ),
                    ),
                    const SizedBox(height: 40),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _detailCell(
      String label, String value, Color textPrimary, Color textSecondary) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label,
            style: TextStyle(
                fontSize: 8.5,
                fontWeight: FontWeight.w900,
                color: textSecondary,
                letterSpacing: 0.8)),
        const SizedBox(height: 2),
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
              fontSize: 12, fontWeight: FontWeight.w900, color: textPrimary),
        ),
      ],
    );
  }
}