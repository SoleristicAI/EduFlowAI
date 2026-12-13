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

class FinanceFeeReports extends ConsumerStatefulWidget {
  const FinanceFeeReports({super.key});

  @override
  ConsumerState<FinanceFeeReports> createState() => _FinanceFeeReportsState();
}

class _FinanceFeeReportsState extends ConsumerState<FinanceFeeReports> {
  bool isInitialLoading = true;
  bool isExporting = false;

  String? selectedClassView;
  String searchQuery = '';
  String selectedFeeType = 'ALL'; // ALL | Academic | Transport
  String selectedMode = 'ALL';

  String? activeSession;
  List<String> availableSessions = [];

  Map<String, dynamic> report = {
    'totalCollected': 0,
    'transactionCount': 0,
    'classWise': [],
    'history': [],
    'schoolName': '',
    'schoolAddress': ''
  };

  final NumberFormat _inr = NumberFormat('#,##,##0');

  @override
  void initState() {
    super.initState();
    _initSession();
  }

  Future<void> _initSession() async {
    try {
      final sessionRes = await ApiClient.dio.get('/users/general/session-info');
      if (mounted) {
        setState(() {
          activeSession = sessionRes.data['activeSession'];
          availableSessions =
              List<String>.from(sessionRes.data['allAvailableSessions'] ?? []);
        });
        _fetchReport(sessionParam: activeSession);
      }
    } catch (_) {
      _fetchReport();
    }
  }

  Future<void> _fetchReport(
      {bool hideLoader = false, String? sessionParam}) async {
    if (!hideLoader && mounted) setState(() => isInitialLoading = true);

    try {
      final String sQuery = sessionParam != null
          ? '?session=${Uri.encodeComponent(sessionParam)}'
          : '';
      final results = await Future.wait([
        ApiClient.dio.get('/users/finance/stats'),
        ApiClient.dio.get('/fees/reports/summary$sQuery'),
      ]);

      if (mounted) {
        setState(() {
          report = {
            ...Map<String, dynamic>.from(results[1].data ?? {}),
            'schoolName': results[0].data?['schoolName'] ?? 'School Account',
            'schoolAddress': results[0].data?['schoolAddress'] ?? '',
          };
        });
      }
    } catch (e) {
      _showToast("Failed to load fee reports ❌", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _handleRefresh() async {
    await _fetchReport(hideLoader: true, sessionParam: activeSession);
  }

  int _gradeWeight(String grade) {
    final g = grade.toLowerCase().trim();
    if (g.contains('play') || g.contains('pre')) return -4;
    if (g.contains('nur')) return -3;
    if (g.contains('lkg') || g.contains('kg1')) return -2;
    if (g.contains('ukg') || g.contains('kg2')) return -1;
    final match = RegExp(r'\d+').firstMatch(g);
    if (match != null) return int.parse(match.group(0)!);
    return 999;
  }

  List<dynamic> _getFilteredHistory() {
    final List<dynamic> history = report['history'] ?? [];
    final q = searchQuery.trim().toLowerCase();

    return history.where((fee) {
      final String grade =
          (fee['recordedGrade'] ?? fee['student']?['grade'] ?? 'Unknown')
              .toString();
      final String fType =
          fee['feeType'] == 'Transport' ? 'Transport' : 'Academic';
      final String mode = (fee['paymentMode'] ?? 'Cash').toString();

      if (selectedClassView != null && grade != selectedClassView) return false;
      if (selectedFeeType != 'ALL' && fType != selectedFeeType) return false;
      if (selectedMode != 'ALL' && mode != selectedMode) return false;

      if (q.isNotEmpty) {
        final String idStr = (fee['_id'] ?? '').toString();
        final String shortRec = idStr.length >= 6
            ? 'rec-${idStr.substring(idStr.length - 6)}'.toLowerCase()
            : '';
        final String hay =
            '${fee['student']?['name'] ?? ''} ${fee['student']?['enrollmentNo'] ?? ''} ${fee['feeCategory'] ?? ''} ${fee['utrNumber'] ?? ''} ${fee['gatewayTxnId'] ?? ''} $shortRec'
                .toLowerCase();
        if (!hay.contains(q)) return false;
      }
      return true;
    }).toList();
  }

  Future<void> _exportCsv() async {
    final rows = _getFilteredHistory();
    if (rows.isEmpty) {
      _showToast("No matching records to export.", isError: true);
      return;
    }
    setState(() => isExporting = true);
    try {
      String esc(dynamic v) => '"${(v ?? '').toString().replaceAll('"', '""')}"';
      final buffer = StringBuffer();
      buffer.writeln([
        'Receipt ID',
        'Date',
        'Student Name',
        'Enrollment No',
        'Class',
        'Fee Type',
        'Category',
        'Payment Mode',
        'Ref / UTR',
        'Amount (INR)'
      ].map(esc).join(','));

      for (final fee in rows) {
        final id = (fee['_id'] ?? '').toString();
        final rec = id.length >= 6
            ? 'REC-${id.substring(id.length - 6).toUpperCase()}'
            : id.toUpperCase();
        final dt = DateTime.tryParse((fee['date'] ?? '').toString());
        final dateStr = dt != null ? DateFormat('dd/MM/yyyy').format(dt) : '';
        final ref = (fee['gatewayTxnId'] ?? fee['utrNumber'] ?? '').toString();
        buffer.writeln([
          rec,
          dateStr,
          fee['student']?['name'] ?? 'Unknown',
          fee['recordedEnrollmentNo'] ?? fee['student']?['enrollmentNo'] ?? '',
          fee['recordedGrade'] ?? fee['student']?['grade'] ?? '',
          fee['feeType'] ?? 'Academic',
          fee['feeCategory'] ?? 'General Fee',
          fee['paymentMode'] ?? 'Cash',
          ref,
          fee['amountPaid'] ?? 0,
        ].map(esc).join(','));
      }

      final dir = await getApplicationDocumentsDirectory();
      final safeSess = (activeSession ?? 'Session').replaceAll('/', '-');
      final file = File('${dir.path}/Fee_Report_$safeSess.csv');
      await file.writeAsString(buffer.toString());

      if (mounted) {
        _showToast("CSV exported! Opening file...");
        await OpenFilex.open(file.path);
      }
    } catch (e) {
      _showToast("CSV export failed ❌", isError: true);
    } finally {
      if (mounted) setState(() => isExporting = false);
    }
  }

  Future<void> _exportPdfReport() async {
    final rows = _getFilteredHistory();
    setState(() => isExporting = true);
    try {
      final pdf = pw.Document();
      final num filteredSum = rows.fold<num>(
          0, (sum, f) => sum + ((f['amountPaid'] ?? 0) as num));
      final String schoolName =
          (report['schoolName'] ?? 'EduFlowAI Institution').toString();
      final String schoolAddr = (report['schoolAddress'] ?? '').toString();

      pdf.addPage(
        pw.MultiPage(
          pageFormat: pw_core.PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(24),
          build: (pw.Context ctx) => [
            pw.Container(
              width: double.infinity,
              padding: const pw.EdgeInsets.all(16),
              color: const pw_core.PdfColor.fromInt(0xFF0F172A),
              child: pw.Column(
                children: [
                  pw.Text(schoolName.toUpperCase(),
                      style: pw.TextStyle(
                          color: const pw_core.PdfColor.fromInt(0xFF42A5F5),
                          fontSize: 16,
                          fontWeight: pw.FontWeight.bold)),
                  if (schoolAddr.isNotEmpty)
                    pw.Text(schoolAddr,
                        style: const pw.TextStyle(
                            color: pw_core.PdfColors.white, fontSize: 8.5)),
                  pw.SizedBox(height: 6),
                  pw.Text(
                    'OFFICIAL FEE COLLECTION REPORT  |  SESSION ${activeSession ?? ''}',
                    style: pw.TextStyle(
                        color: pw_core.PdfColors.white,
                        fontSize: 9.5,
                        fontWeight: pw.FontWeight.bold),
                  ),
                ],
              ),
            ),
            pw.SizedBox(height: 12),
            pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
              children: [
                pw.Text(
                  'Scope: ${selectedClassView != null ? "Class $selectedClassView" : "All Classes"} • $selectedFeeType • $selectedMode',
                  style: const pw.TextStyle(fontSize: 9),
                ),
                pw.Text(
                  'Total: INR ${_inr.format(filteredSum)} (${rows.length} Receipts)',
                  style: pw.TextStyle(
                      fontSize: 10, fontWeight: pw.FontWeight.bold),
                ),
              ],
            ),
            pw.SizedBox(height: 12),
            if (rows.isNotEmpty)
              pw.TableHelper.fromTextArray(
                headers: ['Date', 'Student', 'Class', 'Type / Mode', 'Amount'],
                headerStyle: pw.TextStyle(
                    color: pw_core.PdfColors.white,
                    fontWeight: pw.FontWeight.bold,
                    fontSize: 8.5),
                headerDecoration: const pw.BoxDecoration(
                    color: pw_core.PdfColor.fromInt(0xFF0F172A)),
                cellStyle: const pw.TextStyle(fontSize: 8.5),
                cellPadding: const pw.EdgeInsets.all(5.5),
                data: rows.map((fee) {
                  final dt = DateTime.tryParse((fee['date'] ?? '').toString());
                  return [
                    dt != null ? DateFormat('dd/MM/yy').format(dt) : '-',
                    (fee['student']?['name'] ?? 'Unknown').toString(),
                    'Class ${fee['recordedGrade'] ?? fee['student']?['grade'] ?? ''}',
                    '${fee['feeType'] ?? 'Academic'} (${fee['paymentMode'] ?? 'Cash'})',
                    'INR ${_inr.format(fee['amountPaid'] ?? 0)}',
                  ];
                }).toList(),
              )
            else
              pw.Padding(
                padding: const pw.EdgeInsets.all(24),
                child: pw.Center(child: pw.Text('No transactions found.')),
              ),
          ],
        ),
      );

      final dir = await getApplicationDocumentsDirectory();
      final safeSess = (activeSession ?? 'Session').replaceAll('/', '-');
      final file = File('${dir.path}/Fee_Collection_Report_$safeSess.pdf');
      await file.writeAsBytes(await pdf.save());

      if (mounted) {
        _showToast("Official PDF ready! Opening...");
        await OpenFilex.open(file.path);
      }
    } catch (e) {
      _showToast("PDF generation failed ❌", isError: true);
    } finally {
      if (mounted) setState(() => isExporting = false);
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
              child: Text(message,
                  style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontStyle: FontStyle.italic,
                      fontSize: 12)),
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

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading) return const CustomLoader();

    final isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9);
    final cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final inputBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final List<dynamic> history = report['history'] ?? [];
    final List<dynamic> classWiseRaw = List<dynamic>.from(report['classWise'] ?? []);
    classWiseRaw.sort((a, b) {
      final w1 = _gradeWeight((a['_id'] ?? '').toString());
      final w2 = _gradeWeight((b['_id'] ?? '').toString());
      if (w1 != w2) return w1.compareTo(w2);
      return (a['_id'] ?? '').toString().compareTo((b['_id'] ?? '').toString());
    });

    // Analytics splits
    num academicTotal = 0;
    num transportTotal = 0;
    num cashTotal = 0;
    num digitalTotal = 0;
    final Map<String, Map<String, num>> modeMap = {};

    for (final fee in history) {
      final num amt = (fee['amountPaid'] ?? 0) as num;
      if (fee['feeType'] == 'Transport') {
        transportTotal += amt;
      } else {
        academicTotal += amt;
      }
      final String m = (fee['paymentMode'] ?? 'Cash').toString();
      if (m.toLowerCase() == 'cash') {
        cashTotal += amt;
      } else {
        digitalTotal += amt;
      }
      modeMap.putIfAbsent(m, () => {'total': 0, 'count': 0});
      modeMap[m]!['total'] = (modeMap[m]!['total'] ?? 0) + amt;
      modeMap[m]!['count'] = (modeMap[m]!['count'] ?? 0) + 1;
    }

    final modeList = modeMap.entries.toList()
      ..sort((a, b) => (b.value['total'] ?? 0).compareTo(a.value['total'] ?? 0));
    final availableModes = ['ALL', ...modeList.map((e) => e.key)];

    final filteredRows = _getFilteredHistory();
    final num filteredSum = filteredRows.fold<num>(
        0, (sum, f) => sum + ((f['amountPaid'] ?? 0) as num));
    final int avgReceipt =
        filteredRows.isNotEmpty ? (filteredSum / filteredRows.length).round() : 0;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (selectedClassView != null) {
          setState(() {
            selectedClassView = null;
            searchQuery = '';
          });
        } else if (context.canPop()) {
          context.pop();
        } else {
          context.go('/finance/dashboard');
        }
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: RefreshIndicator(
          color: const Color(0xFF42A5F5),
          backgroundColor: cardColor,
          onRefresh: _handleRefresh,
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(
                child: Column(
                  children: [
                    // --- HEADER ---
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.only(
                          top: 56, bottom: 76, left: 20, right: 20),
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
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          GestureDetector(
                            onTap: () {
                              if (selectedClassView != null) {
                                setState(() {
                                  selectedClassView = null;
                                  searchQuery = '';
                                });
                              } else if (context.canPop()) {
                                context.pop();
                              } else {
                                context.go('/finance/dashboard');
                              }
                            },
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
                              Text(
                                selectedClassView == null
                                    ? "Fee Reports"
                                    : "Class $selectedClassView",
                                style: const TextStyle(
                                  fontSize: 23,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                              const SizedBox(height: 6),
                              PopupMenuButton<String>(
                                initialValue: activeSession,
                                position: PopupMenuPosition.under,
                                color: cardColor,
                                elevation: 8,
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16)),
                                onSelected: (String newVal) {
                                  setState(() {
                                    activeSession = newVal;
                                    selectedClassView = null;
                                    searchQuery = '';
                                    selectedFeeType = 'ALL';
                                    selectedMode = 'ALL';
                                  });
                                  _fetchReport(sessionParam: newVal);
                                },
                                itemBuilder: (_) => availableSessions
                                    .map((s) => PopupMenuItem<String>(
                                          value: s,
                                          child: Text(
                                            s,
                                            style: TextStyle(
                                              fontWeight: FontWeight.w900,
                                              fontStyle: FontStyle.italic,
                                              color: activeSession == s
                                                  ? const Color(0xFF42A5F5)
                                                  : textPrimary,
                                            ),
                                          ),
                                        ))
                                    .toList(),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 11, vertical: 5),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.2),
                                    borderRadius: BorderRadius.circular(13),
                                    border: Border.all(
                                        color:
                                            Colors.white.withValues(alpha: 0.3)),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(Icons.history,
                                          color: Colors.white, size: 12),
                                      const SizedBox(width: 5),
                                      Text(
                                        activeSession ?? '...',
                                        style: const TextStyle(
                                            color: Colors.white,
                                            fontWeight: FontWeight.w900,
                                            fontSize: 10),
                                      ),
                                      const Icon(Icons.arrow_drop_down,
                                          color: Colors.white, size: 16),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                          Row(
                            children: [
                              GestureDetector(
                                onTap: isExporting ? null : _exportCsv,
                                child: Container(
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.2),
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(
                                        color:
                                            Colors.white.withValues(alpha: 0.3)),
                                  ),
                                  child: const Icon(Icons.table_view_rounded,
                                      color: Colors.white, size: 19),
                                ),
                              ),
                              const SizedBox(width: 6),
                              GestureDetector(
                                onTap: isExporting ? null : _exportPdfReport,
                                child: Container(
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: isExporting
                                      ? const SizedBox(
                                          width: 18,
                                          height: 18,
                                          child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                              color: Color(0xFF1E6FD9)),
                                        )
                                      : const Icon(Icons.picture_as_pdf_rounded,
                                          color: Color(0xFF1E6FD9), size: 19),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ).animate().slideY(begin: -0.15, duration: 400.ms),

                    // --- BODY ---
                    Transform.translate(
                      offset: const Offset(0, -38),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        child: Column(
                          children: [
                            // 4-CARD KPI GRID
                            GridView.count(
                              crossAxisCount: 2,
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              crossAxisSpacing: 10,
                              mainAxisSpacing: 10,
                              childAspectRatio: 1.65,
                              children: [
                                _kpiCard(
                                  "TOTAL RECEIVED",
                                  "₹${_inr.format(report['totalCollected'] ?? 0)}",
                                  "${report['transactionCount'] ?? 0} Receipts",
                                  const Color(0xFF42A5F5),
                                  cardColor,
                                  cardBorder,
                                  textPrimary,
                                  textSecondary,
                                ),
                                _kpiCard(
                                  "AVG RECEIPT",
                                  "₹${_inr.format(avgReceipt)}",
                                  "Filtered: ₹${_inr.format(filteredSum)}",
                                  const Color(0xFF10B981),
                                  cardColor,
                                  cardBorder,
                                  textPrimary,
                                  textSecondary,
                                ),
                                _kpiCard(
                                  "ACADEMIC / BUS",
                                  "₹${_inr.format(academicTotal)}",
                                  "Bus: ₹${_inr.format(transportTotal)}",
                                  Colors.amber.shade700,
                                  cardColor,
                                  cardBorder,
                                  textPrimary,
                                  textSecondary,
                                ),
                                _kpiCard(
                                  "ONLINE / CASH",
                                  "₹${_inr.format(digitalTotal)}",
                                  "Cash: ₹${_inr.format(cashTotal)}",
                                  const Color(0xFF6366F1),
                                  cardColor,
                                  cardBorder,
                                  textPrimary,
                                  textSecondary,
                                ),
                              ],
                            ),

                            const SizedBox(height: 16),

                            // CLASS-WISE BREAKDOWN (Only on Overview)
                            if (selectedClassView == null) ...[
                              if (modeList.isNotEmpty) ...[
                                Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(18),
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(26),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text("COLLECTION BY MODE",
                                          style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w900,
                                              color: textSecondary,
                                              letterSpacing: 1.3)),
                                      const SizedBox(height: 10),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: modeList.map((entry) {
                                          final isSel =
                                              selectedMode == entry.key;
                                          return GestureDetector(
                                            onTap: () => setState(() =>
                                                selectedMode =
                                                    isSel ? 'ALL' : entry.key),
                                            child: Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 12,
                                                      vertical: 8),
                                              decoration: BoxDecoration(
                                                color: isSel
                                                    ? const Color(0xFF10B981)
                                                    : inputBg,
                                                borderRadius:
                                                    BorderRadius.circular(14),
                                                border: Border.all(
                                                  color: isSel
                                                      ? const Color(0xFF10B981)
                                                      : cardBorder,
                                                ),
                                              ),
                                              child: Text(
                                                "${entry.key.toUpperCase()} (${entry.value['count']}): ₹${_inr.format(entry.value['total'] ?? 0)}",
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w900,
                                                  color: isSel
                                                      ? Colors.white
                                                      : textPrimary,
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
                              ],

                              // Class-wise progress cards
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(18),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(26),
                                  border: Border.all(color: cardBorder),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text("CLASS-WISE COLLECTION",
                                            style: TextStyle(
                                                fontSize: 10,
                                                fontWeight: FontWeight.w900,
                                                color: textSecondary,
                                                letterSpacing: 1.3)),
                                        Text("TAP TO INSPECT",
                                            style: TextStyle(
                                                fontSize: 8.5,
                                                fontWeight: FontWeight.w900,
                                                color: const Color(0xFF42A5F5)
                                                    .withValues(alpha: 0.8))),
                                      ],
                                    ),
                                    const SizedBox(height: 12),
                                    if (classWiseRaw.isEmpty)
                                      Padding(
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 20),
                                        child: Center(
                                          child: Text("No class data yet",
                                              style: TextStyle(
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.w800,
                                                  color: textSecondary)),
                                        ),
                                      )
                                    else ...[
                                      ...classWiseRaw.map((c) {
                                        final num maxVal = classWiseRaw.fold<num>(
                                            1,
                                            (m, e) => ((e['total'] ?? 0) as num) >
                                                    m
                                                ? (e['total'] as num)
                                                : m);
                                        final num amt = (c['total'] ?? 0) as num;
                                        final double ratio =
                                            (amt / maxVal).clamp(0.04, 1.0);
                                        return GestureDetector(
                                          onTap: () => setState(() {
                                            selectedClassView =
                                                c['_id'].toString();
                                            searchQuery = '';
                                          }),
                                          child: Container(
                                            margin: const EdgeInsets.only(
                                                bottom: 10),
                                            padding: const EdgeInsets.all(13),
                                            decoration: BoxDecoration(
                                              color: inputBg,
                                              borderRadius:
                                                  BorderRadius.circular(16),
                                              border:
                                                  Border.all(color: cardBorder),
                                            ),
                                            child: Column(
                                              children: [
                                                Row(
                                                  mainAxisAlignment:
                                                      MainAxisAlignment
                                                          .spaceBetween,
                                                  children: [
                                                    Text(
                                                      "CLASS ${c['_id']} (${c['count'] ?? 0})"
                                                          .toUpperCase(),
                                                      style: TextStyle(
                                                          fontSize: 11.5,
                                                          fontWeight:
                                                              FontWeight.w900,
                                                          color: textPrimary),
                                                    ),
                                                    Row(
                                                      children: [
                                                        Text(
                                                          "₹${_inr.format(amt)}",
                                                          style:
                                                              const TextStyle(
                                                                  fontSize: 13,
                                                                  fontWeight:
                                                                      FontWeight
                                                                          .w900,
                                                                  color: Color(
                                                                      0xFF42A5F5)),
                                                        ),
                                                        const SizedBox(width: 4),
                                                        Icon(
                                                          Icons
                                                              .chevron_right_rounded,
                                                          size: 16,
                                                          color: textSecondary,
                                                        ),
                                                      ],
                                                    ),
                                                  ],
                                                ),
                                                const SizedBox(height: 8),
                                                ClipRRect(
                                                  borderRadius:
                                                      BorderRadius.circular(6),
                                                  child: LinearProgressIndicator(
                                                    value: ratio,
                                                    minHeight: 5,
                                                    backgroundColor:
                                                        cardBorder.withValues(
                                                            alpha: 0.45),
                                                    valueColor:
                                                        const AlwaysStoppedAnimation(
                                                            Color(0xFF42A5F5)),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        );
                                      }),
                                    ],
                                  ],
                                ),
                              ),
                              const SizedBox(height: 16),
                            ],

                            // SEARCH + FILTER BAR FOR VERIFIED PAYMENTS
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(26),
                                border: Border.all(color: cardBorder),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        selectedClassView == null
                                            ? "ALL VERIFIED PAYMENTS (${filteredRows.length})"
                                            : "CLASS $selectedClassView RECEIPTS (${filteredRows.length})",
                                        style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w900,
                                            color: textPrimary,
                                            letterSpacing: 1),
                                      ),
                                      if (selectedClassView != null ||
                                          selectedFeeType != 'ALL' ||
                                          selectedMode != 'ALL' ||
                                          searchQuery.isNotEmpty)
                                        GestureDetector(
                                          onTap: () => setState(() {
                                            selectedClassView = null;
                                            selectedFeeType = 'ALL';
                                            selectedMode = 'ALL';
                                            searchQuery = '';
                                          }),
                                          child: const Text("RESET",
                                              style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w900,
                                                  color: Color(0xFFF43F5E))),
                                        ),
                                    ],
                                  ),
                                  const SizedBox(height: 12),

                                  // Search field
                                  Container(
                                    decoration: BoxDecoration(
                                      color: inputBg,
                                      borderRadius: BorderRadius.circular(14),
                                      border: Border.all(color: cardBorder),
                                    ),
                                    child: TextField(
                                      onChanged: (v) =>
                                          setState(() => searchQuery = v),
                                      style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w800,
                                          color: textPrimary),
                                      decoration: InputDecoration(
                                        prefixIcon: Icon(Icons.search_rounded,
                                            size: 18, color: textSecondary),
                                        hintText:
                                            "Search student, ID, receipt or UTR...",
                                        hintStyle: TextStyle(
                                            fontSize: 11.5,
                                            color: textSecondary),
                                        border: InputBorder.none,
                                        contentPadding:
                                            const EdgeInsets.symmetric(
                                                vertical: 12),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 10),

                                  // Fee Type + Mode Horizontal Filter Chips
                                  SingleChildScrollView(
                                    scrollDirection: Axis.horizontal,
                                    child: Row(
                                      children: [
                                        ...['ALL', 'Academic', 'Transport']
                                            .map((t) {
                                          final active = selectedFeeType == t;
                                          return GestureDetector(
                                            onTap: () => setState(
                                                () => selectedFeeType = t),
                                            child: Container(
                                              margin: const EdgeInsets.only(
                                                  right: 6),
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 11,
                                                      vertical: 6),
                                              decoration: BoxDecoration(
                                                color: active
                                                    ? const Color(0xFF42A5F5)
                                                    : inputBg,
                                                borderRadius:
                                                    BorderRadius.circular(10),
                                                border: Border.all(
                                                    color: active
                                                        ? const Color(
                                                            0xFF42A5F5)
                                                        : cardBorder),
                                              ),
                                              child: Text(
                                                t == 'ALL'
                                                    ? 'ALL TYPES'
                                                    : t.toUpperCase(),
                                                style: TextStyle(
                                                  fontSize: 9.5,
                                                  fontWeight: FontWeight.w900,
                                                  color: active
                                                      ? Colors.white
                                                      : textSecondary,
                                                ),
                                              ),
                                            ),
                                          );
                                        }),
                                        if (availableModes.length > 2) ...[
                                          Container(
                                            width: 1,
                                            height: 18,
                                            color: cardBorder,
                                            margin: const EdgeInsets.symmetric(
                                                horizontal: 6),
                                          ),
                                          ...availableModes.skip(1).map((m) {
                                            final active = selectedMode == m;
                                            return GestureDetector(
                                              onTap: () => setState(() =>
                                                  selectedMode =
                                                      active ? 'ALL' : m),
                                              child: Container(
                                                margin: const EdgeInsets.only(
                                                    right: 6),
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        horizontal: 11,
                                                        vertical: 6),
                                                decoration: BoxDecoration(
                                                  color: active
                                                      ? const Color(0xFF10B981)
                                                      : inputBg,
                                                  borderRadius:
                                                      BorderRadius.circular(10),
                                                  border: Border.all(
                                                      color: active
                                                          ? const Color(
                                                              0xFF10B981)
                                                          : cardBorder),
                                                ),
                                                child: Text(
                                                  m.toUpperCase(),
                                                  style: TextStyle(
                                                    fontSize: 9.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: active
                                                        ? Colors.white
                                                        : textSecondary,
                                                  ),
                                                ),
                                              ),
                                            );
                                          }),
                                        ],
                                      ],
                                    ),
                                  ),

                                  const SizedBox(height: 14),

                                  // Transaction List
                                  if (filteredRows.isEmpty)
                                    Padding(
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 28),
                                      child: Center(
                                        child: Text(
                                            "No matching receipts found",
                                            style: TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w800,
                                                color: textSecondary)),
                                      ),
                                    )
                                  else
                                    ...filteredRows.map((fee) {
                                      final dt = DateTime.tryParse(
                                              (fee['date'] ?? '').toString()) ??
                                          DateTime.now();
                                      final isBus =
                                          fee['feeType'] == 'Transport';
                                      final id = (fee['_id'] ?? '').toString();
                                      return GestureDetector(
                                        onTap: id.isEmpty
                                            ? null
                                            : () => context
                                                .push('/finance/receipt/$id'),
                                        child: Container(
                                          margin:
                                              const EdgeInsets.only(bottom: 10),
                                          padding: const EdgeInsets.all(14),
                                          decoration: BoxDecoration(
                                            color: inputBg,
                                            borderRadius:
                                                BorderRadius.circular(18),
                                            border:
                                                Border.all(color: cardBorder),
                                          ),
                                          child: Row(
                                            children: [
                                              Expanded(
                                                child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Row(
                                                      children: [
                                                        Flexible(
                                                          child: Text(
                                                            (fee['student']?[
                                                                        'name'] ??
                                                                    'UNKNOWN')
                                                                .toString()
                                                                .toUpperCase(),
                                                            maxLines: 1,
                                                            overflow:
                                                                TextOverflow
                                                                    .ellipsis,
                                                            style: TextStyle(
                                                              fontSize: 12,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w900,
                                                              color:
                                                                  textPrimary,
                                                            ),
                                                          ),
                                                        ),
                                                        const SizedBox(
                                                            width: 6),
                                                        Container(
                                                          padding:
                                                              const EdgeInsets
                                                                  .symmetric(
                                                                  horizontal: 6,
                                                                  vertical: 2),
                                                          decoration:
                                                              BoxDecoration(
                                                            color: (isBus
                                                                    ? Colors
                                                                        .amber
                                                                    : const Color(
                                                                        0xFF42A5F5))
                                                                .withValues(
                                                                    alpha:
                                                                        0.16),
                                                            borderRadius:
                                                                BorderRadius
                                                                    .circular(
                                                                        6),
                                                          ),
                                                          child: Text(
                                                            isBus
                                                                ? 'BUS'
                                                                : 'ACD',
                                                            style: TextStyle(
                                                              fontSize: 8,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w900,
                                                              color: isBus
                                                                  ? Colors.amber
                                                                      .shade700
                                                                  : const Color(
                                                                      0xFF42A5F5),
                                                            ),
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                    const SizedBox(height: 4),
                                                    Text(
                                                      "Class ${fee['recordedGrade'] ?? fee['student']?['grade'] ?? 'N/A'} • ${DateFormat('dd MMM yy').format(dt)} • ${(fee['paymentMode'] ?? 'Cash').toString().toUpperCase()}",
                                                      style: TextStyle(
                                                          fontSize: 9.5,
                                                          fontWeight:
                                                              FontWeight.w700,
                                                          color: textSecondary),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 10),
                                              Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.end,
                                                children: [
                                                  Text(
                                                    "₹${_inr.format(fee['amountPaid'] ?? 0)}",
                                                    style: const TextStyle(
                                                      fontSize: 14.5,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: Color(0xFF10B981),
                                                    ),
                                                  ),
                                                  const Text(
                                                    "SLIP →",
                                                    style: TextStyle(
                                                        fontSize: 8.5,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            Color(0xFF42A5F5)),
                                                  ),
                                                ],
                                              ),
                                            ],
                                          ),
                                        ),
                                      );
                                    }),
                                ],
                              ),
                            ),
                          ],
                        ),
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

  Widget _kpiCard(
    String title,
    String value,
    String subtitle,
    Color accent,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSecondary,
  ) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: cardBorder),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 3))
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 8.5,
                  fontWeight: FontWeight.w900,
                  color: textSecondary,
                  letterSpacing: 1)),
          Text(value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 17, fontWeight: FontWeight.w900, color: accent)),
          Text(subtitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 9.5,
                  fontWeight: FontWeight.w700,
                  color: textSecondary)),
        ],
      ),
    );
  }
}