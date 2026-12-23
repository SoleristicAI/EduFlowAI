import 'dart:io';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:open_filex/open_filex.dart';
import 'package:pdf/pdf.dart' as pw_core;
import 'package:pdf/widgets.dart' as pw;

import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../core/constants/app_config.dart';

class StudentTransportFees extends ConsumerStatefulWidget {
  const StudentTransportFees({super.key});

  @override
  ConsumerState<StudentTransportFees> createState() =>
      _StudentTransportFeesState();
}

class _StudentTransportFeesState extends ConsumerState<StudentTransportFees> {
  Map<String, dynamic>? summary;
  bool loading = true;

  String? activeSession;
  List<String> availableSessions = [];
  bool _isDropdownOpen = false;
  String? lastPaidFeeId;
  bool showAutoVerifiedBanner = false;
  String monthFilter = 'ALL'; // ALL | PENDING | PAID | EXEMPTED

  final NumberFormat _inr = NumberFormat('#,##,##0');

  @override
  void initState() {
    super.initState();
    _fetchSummary();
  }

  String _fmt(num val) => '₹${_inr.format(val)}';

  Future<void> _fetchSummary({String? session}) async {
    if (mounted) setState(() => loading = true);
    try {
      if (activeSession == null) {
        final sessionRes =
            await ApiClient.dio.get('/users/general/session-info');
        activeSession = sessionRes.data['activeSession']?.toString();
        availableSessions =
            List<String>.from(sessionRes.data['allAvailableSessions'] ?? []);
      }

      final query = session ?? activeSession ?? '';
      final response = await ApiClient.dio.get(
        '/fees/transport-summary?session=${Uri.encodeComponent(query)}',
      );

      if (mounted) {
        setState(() {
          summary = Map<String, dynamic>.from(response.data ?? {});
          loading = false;
        });
      }
    } catch (e) {
      debugPrint("Transport Summary Load Error: $e");
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _downloadReceipt(String paymentId) async {
    try {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text("Generating Transport Receipt..."),
            backgroundColor: Color(0xFF42A5F5),
            duration: Duration(seconds: 1),
          ),
        );
      }

      final response = await ApiClient.dio.get('/fees/receipt/$paymentId');
      final p = Map<String, dynamic>.from(response.data ?? {});
      final rawId = (p['_id'] ?? paymentId).toString();
      final safeId = rawId.length >= 6
          ? rawId.substring(rawId.length - 6).toUpperCase()
          : rawId.toUpperCase();
      final parsedDate = DateTime.tryParse((p['date'] ?? '').toString());
      final dateStr = parsedDate != null
          ? DateFormat('dd/MM/yyyy').format(parsedDate)
          : 'N/A';

      final pdf = pw.Document();
      const baseColor = pw_core.PdfColor.fromInt(0xFF42A5F5);

      pdf.addPage(
        pw.Page(
          pageFormat: pw_core.PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(30),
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
                        (p['schoolId']?['schoolName'] ?? 'EDUFLOWAI INSTITUTION')
                            .toString()
                            .toUpperCase(),
                        style: pw.TextStyle(
                          color: baseColor,
                          fontSize: 18,
                          fontWeight: pw.FontWeight.bold,
                        ),
                      ),
                      pw.SizedBox(height: 5),
                      pw.Text(
                        "OFFICIAL TRANSPORT FEE RECEIPT",
                        style: const pw.TextStyle(
                            color: pw_core.PdfColors.white, fontSize: 9),
                      ),
                      pw.Text(
                        (p['schoolId']?['address'] ?? 'Digital Campus')
                            .toString(),
                        style: const pw.TextStyle(
                            color: pw_core.PdfColors.white, fontSize: 9),
                      ),
                    ],
                  ),
                ),
                pw.SizedBox(height: 20),
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text("Receipt ID: #REC-$safeId",
                        style: pw.TextStyle(
                            fontWeight: pw.FontWeight.bold, fontSize: 10)),
                    pw.Text("Date: $dateStr",
                        style: pw.TextStyle(
                            fontWeight: pw.FontWeight.bold, fontSize: 10)),
                  ],
                ),
                pw.SizedBox(height: 20),
                pw.TableHelper.fromTextArray(
                  headers: ['FIELD', 'STUDENT INFORMATION'],
                  headerStyle: pw.TextStyle(
                    color: baseColor,
                    fontWeight: pw.FontWeight.bold,
                    fontSize: 9,
                  ),
                  headerDecoration: const pw.BoxDecoration(
                    color: pw_core.PdfColor.fromInt(0xFF0F172A),
                  ),
                  cellPadding: const pw.EdgeInsets.all(8),
                  cellStyle: const pw.TextStyle(fontSize: 9),
                  data: [
                    ['STUDENT NAME', (p['student']?['name'] ?? 'N/A').toString()],
                    ['ENROLLMENT NO', (p['student']?['enrollmentNo'] ?? 'N/A').toString()],
                    ['GRADE/CLASS', (p['student']?['grade'] ?? 'N/A').toString()],
                    [
                      'FEE COMPONENT',
                      (p['displayPurpose'] ??
                              p['feeCategory'] ??
                              'Transport Fees')
                          .toString()
                    ],
                    ['TRANSPORT ROUTE', (p['remarks'] ?? 'N/A').toString()],
                    ['PAYMENT MODE', (p['paymentMode'] ?? 'N/A').toString()],
                    ['BILLING MONTH', '${p['month'] ?? ''} ${p['year'] ?? ''}'.trim()],
                  ],
                ),
                pw.SizedBox(height: 28),
                pw.Divider(color: baseColor, thickness: 2),
                pw.SizedBox(height: 10),
                pw.Text(
                  "TOTAL PAID: INR ${_inr.format(p['amountPaid'] ?? 0)}/-",
                  style: pw.TextStyle(
                      fontSize: 14, fontWeight: pw.FontWeight.bold),
                ),
                pw.Spacer(),
                pw.Center(
                  child: pw.Text(
                    "System-generated secure digital receipt. No physical signature required.",
                    style: const pw.TextStyle(
                        fontSize: 8, color: pw_core.PdfColors.grey),
                  ),
                ),
              ],
            );
          },
        ),
      );

      final dir = await getApplicationDocumentsDirectory();
      final file = File('${dir.path}/Transport_Receipt_$safeId.pdf');
      await file.writeAsBytes(await pdf.save());

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text("Receipt downloaded! Opening PDF..."),
            backgroundColor: Color(0xFF10B981),
            behavior: SnackBarBehavior.floating,
          ),
        );
        await OpenFilex.open(file.path);
      }
    } catch (e) {
      debugPrint("PDF Download Error: $e");
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text("Failed to generate PDF. Check network."),
            backgroundColor: Colors.redAccent,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    }
  }

  void _showPendingModal(bool isDarkMode) {
    if (summary == null || summary!['pendingSignal'] == null) return;
    final pendingSignal = Map<String, dynamic>.from(summary!['pendingSignal']);
    final Color modalBg = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color boxBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'TransportPendingVerification',
      transitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (dialogContext, _, __) {
        final String shot =
            (pendingSignal['screenshot'] ?? '').toString().trim();
        return Scaffold(
          backgroundColor: Colors.transparent,
          body: Stack(
            children: [
              GestureDetector(
                onTap: () => Navigator.pop(dialogContext),
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 8, sigmaY: 8),
                  child: Container(color: Colors.black.withValues(alpha: 0.6)),
                ),
              ),
              Center(
                child: Container(
                  width: MediaQuery.of(context).size.width * 0.88,
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: modalBg,
                    borderRadius: BorderRadius.circular(30),
                    border: Border.all(color: borderColor),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Row(
                            children: [
                              Icon(Icons.watch_later_rounded,
                                  color: Color(0xFFD97706), size: 20),
                              SizedBox(width: 8),
                              Text(
                                "Verification Pending",
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFFD97706),
                                ),
                              ),
                            ],
                          ),
                          GestureDetector(
                            onTap: () => Navigator.pop(dialogContext),
                            child: Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(
                                  color: boxBg, shape: BoxShape.circle),
                              child: Icon(Icons.close,
                                  size: 18, color: textSecondary),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      if (shot.isNotEmpty)
                        Container(
                          width: double.infinity,
                          height: 220,
                          decoration: BoxDecoration(
                            color: boxBg,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: borderColor),
                          ),
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(20),
                            child: Image.network(
                              AppConfig.getAbsoluteUrl(shot),
                              fit: BoxFit.contain,
                              errorBuilder: (_, __, ___) => Center(
                                child: Text(
                                  "Could not load screenshot",
                                  style: TextStyle(color: textSecondary),
                                ),
                              ),
                            ),
                          ),
                        )
                      else
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(18),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF59E0B)
                                .withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: const Text(
                            "UTR / Reference submitted — awaiting Finance Office approval.",
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFFD97706),
                            ),
                          ),
                        ),
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: boxBg,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: borderColor),
                        ),
                        child: Column(
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text("Amount Sent",
                                    style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: textSecondary)),
                                Text(
                                  _fmt((pendingSignal['amount'] ?? 0) as num),
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w900,
                                    color: Color(0xFF42A5F5),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text("Status",
                                    style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: textSecondary)),
                                const Text(
                                  "Awaiting Approval",
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w900,
                                    color: Color(0xFFD97706),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ).animate().scale(duration: 240.ms, curve: Curves.easeOutBack),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildSessionDropdown(bool isDarkMode) {
    if (availableSessions.isEmpty || activeSession == null) {
      return const SizedBox.shrink();
    }

    return PopupMenuButton<String>(
      initialValue: activeSession,
      color: isDarkMode ? const Color(0xFF1E3A8A) : const Color(0xFF42A5F5),
      surfaceTintColor: Colors.transparent,
      elevation: 8,
      onOpened: () => setState(() => _isDropdownOpen = true),
      onCanceled: () => setState(() => _isDropdownOpen = false),
      onSelected: (String newValue) {
        setState(() {
          activeSession = newValue;
          _isDropdownOpen = false;
        });
        _fetchSummary(session: newValue);
      },
      itemBuilder: (BuildContext ctx) {
        return availableSessions.map((String session) {
          return PopupMenuItem<String>(
            value: session,
            child: Row(
              children: [
                Text(
                  session,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: activeSession == session
                        ? FontWeight.w900
                        : FontWeight.w600,
                    color: Colors.white,
                  ),
                ),
                if (activeSession == session) ...[
                  const Spacer(),
                  const Icon(Icons.check, color: Colors.white, size: 16),
                ],
              ],
            ),
          );
        }).toList();
      },
      offset: const Offset(0, 44),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.2),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: Colors.white.withValues(alpha: 0.3)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.history, color: Colors.white, size: 14),
            const SizedBox(width: 6),
            Text(
              activeSession!,
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.w900,
                fontSize: 11.5,
              ),
            ),
            AnimatedRotation(
              turns: _isDropdownOpen ? 0.5 : 0.0,
              duration: const Duration(milliseconds: 250),
              child: const Icon(Icons.arrow_drop_down,
                  color: Colors.white, size: 18),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const CustomLoader();

    if (summary == null) {
      return Scaffold(
        appBar: AppBar(title: const Text("Transport Fees")),
        body: const Center(child: Text("No transport fee data available.")),
      );
    }

    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF4F7FB);
    final Color cardColor =
        isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color subCardBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);

    final num finalOutstanding = (summary?['grandTotal'] ?? 0) as num;
    final num advanceMoney = (summary?['advanceBalance'] ?? 0) as num;
    final num carryForwardPending =
        (summary?['carryForwardPending'] ?? 0) as num;
    final num baseMonthlyRate =
        (summary?['baseMonthlyRate'] ?? summary?['monthlyRate'] ?? 0) as num;
    final num effectiveMonthlyRate = (summary?['monthlyRate'] ?? 0) as num;

    final num totalPaidSession = (summary?['totalPaidSession'] ?? 0) as num;
    final num totalBilledSession =
        (summary?['totalBilledSession'] ?? (totalPaidSession + finalOutstanding))
            as num;
    final double paidRatio = totalBilledSession > 0
        ? ((totalBilledSession - finalOutstanding) / totalBilledSession)
            .clamp(0.0, 1.0)
        : 1.0;
    final int paidPct = (paidRatio * 100).round();

    final List<Map<String, dynamic>> monthlyBreakdown =
        (summary?['monthlyBreakdown'] is List)
            ? (summary!['monthlyBreakdown'] as List)
                .whereType<Map<String, dynamic>>()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];

    final int pendingMonthsCount =
        monthlyBreakdown.where((m) => ((m['pending'] ?? 0) as num) > 0).length;
    final int paidMonthsCount = monthlyBreakdown
        .where((m) => (m['status'] ?? '').toString() == 'PAID')
        .length;
    final int exemptedMonthsCount = monthlyBreakdown
        .where((m) => (m['status'] ?? '').toString() == 'EXEMPTED')
        .length;

    final List<Map<String, dynamic>> filteredMonths =
        monthlyBreakdown.where((m) {
      final String st = (m['status'] ?? '').toString();
      final num p = (m['pending'] ?? 0) as num;
      if (monthFilter == 'PENDING') return p > 0;
      if (monthFilter == 'PAID') return st == 'PAID';
      if (monthFilter == 'EXEMPTED') return st == 'EXEMPTED';
      return true;
    }).toList();

    final Map<String, dynamic>? concessionInfo =
        summary?['concessionInfo'] != null
            ? Map<String, dynamic>.from(summary!['concessionInfo'])
            : null;
    final Map<String, dynamic> historyMap = summary?['paymentHistory'] is Map
        ? Map<String, dynamic>.from(summary!['paymentHistory'])
        : {};

    final bool isFeesDone = finalOutstanding <= 0;
    final DateTime? lastDt = summary?['lastActivity'] != null
        ? DateTime.tryParse(summary!['lastActivity'].toString())
        : null;
    final String lastDate =
        lastDt != null ? DateFormat('dd MMM yyyy').format(lastDt) : 'None yet';

    final DateTime today = DateTime.now();
    final DateTime nextMonth = DateTime(today.year, today.month + 1, 1);
    final String deadlineStr = DateFormat('dd MMM yyyy').format(nextMonth);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) {
          context.pop();
        } else {
          context.go('/');
        }
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: RefreshIndicator(
          color: const Color(0xFF42A5F5),
          backgroundColor: cardColor,
          onRefresh: () => _fetchSummary(session: activeSession),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(bottom: 48),
            child: Column(
              children: [
                // ==========================================================
                // 1. HEADER
                // ==========================================================
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(20, 56, 20, 74),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: isDarkMode
                          ? [const Color(0xFF1E3A8A), const Color(0xFF2563EB)]
                          : [const Color(0xFF42A5F5), const Color(0xFF1E6FD9)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: const BorderRadius.vertical(
                        bottom: Radius.circular(42)),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      GestureDetector(
                        onTap: () {
                          if (context.canPop()) {
                            context.pop();
                          } else {
                            context.go('/');
                          }
                        },
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.2),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(Icons.arrow_back,
                              color: Colors.white, size: 22),
                        ),
                      ),
                      Column(
                        children: [
                          const Text(
                            "Transport Fees",
                            style: TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w900,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 6),
                          _buildSessionDropdown(isDarkMode),
                        ],
                      ),
                      GestureDetector(
                        onTap: () => _fetchSummary(session: activeSession),
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.2),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(Icons.directions_bus_rounded,
                              color: Colors.white, size: 22),
                        ),
                      ),
                    ],
                  ),
                ),

                // ==========================================================
                // 2. BODY
                // ==========================================================
                Transform.translate(
                  offset: const Offset(0, -46),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // AUTO-VERIFIED SUCCESS BANNER
                        if (showAutoVerifiedBanner &&
                            lastPaidFeeId != null) ...[
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(18),
                            decoration: BoxDecoration(
                              color: const Color(0xFF10B981),
                              borderRadius: BorderRadius.circular(24),
                            ),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    const Icon(Icons.check_circle_rounded,
                                        color: Colors.white, size: 26),
                                    const SizedBox(width: 10),
                                    const Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            "Transport Fee Auto-Verified!",
                                            style: TextStyle(
                                              fontSize: 14.5,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
                                          ),
                                          Text(
                                            "Bus balance & monthly status updated.",
                                            style: TextStyle(
                                              fontSize: 11,
                                              color: Colors.white70,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    GestureDetector(
                                      onTap: () => setState(() =>
                                          showAutoVerifiedBanner = false),
                                      child: const Icon(Icons.close,
                                          color: Colors.white70, size: 18),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 12),
                                GestureDetector(
                                  onTap: () =>
                                      _downloadReceipt(lastPaidFeeId!),
                                  child: Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 11),
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    child: const Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(Icons.download_rounded,
                                            size: 16,
                                            color: Color(0xFF059669)),
                                        SizedBox(width: 6),
                                        Text(
                                          "DOWNLOAD OFFICIAL SLIP",
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF059669),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 14),
                        ],

                        // HERO BALANCE & PAY CARD
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(22),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0F172A),
                            borderRadius: BorderRadius.circular(28),
                            boxShadow: const [
                              BoxShadow(
                                color: Colors.black26,
                                blurRadius: 18,
                                offset: Offset(0, 8),
                              ),
                            ],
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 10, vertical: 5),
                                    decoration: BoxDecoration(
                                      color: (isFeesDone
                                              ? const Color(0xFF10B981)
                                              : const Color(0xFFF43F5E))
                                          .withValues(alpha: 0.2),
                                      borderRadius: BorderRadius.circular(20),
                                    ),
                                    child: Text(
                                      isFeesDone
                                          ? "BUS FEES CLEARED ✓"
                                          : pendingMonthsCount > 0
                                              ? "$pendingMonthsCount MONTH${pendingMonthsCount > 1 ? 'S' : ''} PENDING"
                                              : "BUS DUES PENDING",
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w900,
                                        color: isFeesDone
                                            ? const Color(0xFF34D399)
                                            : const Color(0xFFFDA4AF),
                                        letterSpacing: 0.8,
                                      ),
                                    ),
                                  ),
                                  Text(
                                    "${_fmt(effectiveMonthlyRate)}/mo",
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                      color: Color(0xFF93C5FD),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 14),
                              const Text(
                                "TOTAL TRANSPORT PAYABLE NOW",
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white60,
                                  letterSpacing: 1.2,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                _fmt(finalOutstanding),
                                style: const TextStyle(
                                  fontSize: 36,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  letterSpacing: -1,
                                ),
                              ),
                              if (advanceMoney > 0) ...[
                                const SizedBox(height: 6),
                                Text(
                                  "Surplus Advance Credit: ${_fmt(advanceMoney)}",
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF34D399),
                                  ),
                                ),
                              ],
                              const SizedBox(height: 14),
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    "Paid: ${_fmt(totalPaidSession)}",
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w800,
                                      color: Color(0xFF34D399),
                                    ),
                                  ),
                                  Text(
                                    "Billed: ${_fmt(totalBilledSession)} ($paidPct%)",
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                      color: Colors.white70,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 7),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: LinearProgressIndicator(
                                  value: paidRatio,
                                  minHeight: 7,
                                  backgroundColor:
                                      Colors.white.withValues(alpha: 0.14),
                                  valueColor: AlwaysStoppedAnimation(
                                    isFeesDone
                                        ? const Color(0xFF34D399)
                                        : const Color(0xFF42A5F5),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 16),

                              // PRIMARY ACTION BUTTON
                              if (finalOutstanding > 0) ...[
                                if (summary?['isActiveSession'] == false)
                                  Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 14),
                                    decoration: BoxDecoration(
                                      color:
                                          Colors.white.withValues(alpha: 0.1),
                                      borderRadius: BorderRadius.circular(16),
                                    ),
                                    child: const Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(Icons.lock_outline,
                                            color: Colors.white60, size: 15),
                                        SizedBox(width: 6),
                                        Text(
                                          "ARCHIVED SESSION (READ-ONLY)",
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w900,
                                            color: Colors.white60,
                                          ),
                                        ),
                                      ],
                                    ),
                                  )
                                else if (summary?['pendingSignal'] != null)
                                  GestureDetector(
                                    onTap: () => _showPendingModal(isDarkMode),
                                    child: Container(
                                      width: double.infinity,
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 15),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFF59E0B),
                                        borderRadius: BorderRadius.circular(18),
                                      ),
                                      child: Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          const Icon(Icons.watch_later_rounded,
                                              color: Colors.white, size: 18),
                                          const SizedBox(width: 8),
                                          Text(
                                            "VERIFICATION PENDING: ${_fmt((summary!['pendingSignal']['amount'] ?? 0) as num)}",
                                            style: const TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  )
                                else
                                  GestureDetector(
                                    onTap: () async {
                                      final result = await context.push(
                                        '/student/checkout',
                                        extra: {'feeType': 'Transport'},
                                      );
                                      if (!mounted) return;
                                      if (result is Map &&
                                          result['payment'] == 'success' &&
                                          result['feeId'] != null) {
                                        setState(() {
                                          lastPaidFeeId =
                                              result['feeId'].toString();
                                          showAutoVerifiedBanner = true;
                                        });
                                      }
                                      _fetchSummary(session: activeSession);
                                    },
                                    child: Container(
                                      width: double.infinity,
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 15),
                                      decoration: BoxDecoration(
                                        gradient: const LinearGradient(
                                          colors: [
                                            Color(0xFF42A5F5),
                                            Color(0xFF2563EB)
                                          ],
                                        ),
                                        borderRadius: BorderRadius.circular(18),
                                      ),
                                      child: Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          const Icon(
                                              Icons.directions_bus_rounded,
                                              color: Colors.white,
                                              size: 18),
                                          const SizedBox(width: 8),
                                          Text(
                                            "PAY BUS FEES • ${_fmt(finalOutstanding)}",
                                            style: const TextStyle(
                                              fontSize: 13,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                              letterSpacing: 0.6,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                              ],

                              const SizedBox(height: 14),
                              Row(
                                children: [
                                  Expanded(
                                    child: Container(
                                      padding: const EdgeInsets.all(11),
                                      decoration: BoxDecoration(
                                        color: Colors.white
                                            .withValues(alpha: 0.08),
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          const Text(
                                            "NEXT DUE DATE",
                                            style: TextStyle(
                                              fontSize: 8.5,
                                              fontWeight: FontWeight.w800,
                                              color: Colors.white54,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            deadlineStr,
                                            style: const TextStyle(
                                              fontSize: 12,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Container(
                                      padding: const EdgeInsets.all(11),
                                      decoration: BoxDecoration(
                                        color: Colors.white
                                            .withValues(alpha: 0.08),
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          const Text(
                                            "LAST PAYMENT",
                                            style: TextStyle(
                                              fontSize: 8.5,
                                              fontWeight: FontWeight.w800,
                                              color: Colors.white54,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            lastDate,
                                            style: const TextStyle(
                                              fontSize: 12,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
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
                        ).animate().fadeIn(duration: 300.ms).slideY(begin: 0.08),

                        // CONCESSION PILL (IF ACTIVE)
                        if (concessionInfo != null) ...[
                          const SizedBox(height: 12),
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(15),
                            decoration: BoxDecoration(
                              color: isDarkMode
                                  ? const Color(0xFF064E3B)
                                  : const Color(0xFFECFDF5),
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(
                                color: isDarkMode
                                    ? const Color(0xFF059669)
                                    : const Color(0xFFA7F3D0),
                              ),
                            ),
                            child: Row(
                              children: [
                                const Icon(Icons.verified_rounded,
                                    color: Color(0xFF10B981), size: 22),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        "${concessionInfo['category'] ?? 'Transport'} Discount Active",
                                        style: TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w900,
                                          color: isDarkMode
                                              ? Colors.white
                                              : const Color(0xFF065F46),
                                        ),
                                      ),
                                      Text(
                                        "Monthly Bus: ${_fmt(baseMonthlyRate)} → ${_fmt(effectiveMonthlyRate)}/mo",
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          color: isDarkMode
                                              ? Colors.white70
                                              : const Color(0xFF047857),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],

                        const SizedBox(height: 12),

                        // ROUTE & STOP CARD
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(22),
                            border: Border.all(color: borderColor),
                          ),
                          child: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(11),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF42A5F5)
                                      .withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: const Icon(Icons.location_on_rounded,
                                    color: Color(0xFF42A5F5), size: 22),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      "PICK / DROP STOP",
                                      style: TextStyle(
                                        fontSize: 9,
                                        fontWeight: FontWeight.w800,
                                        color: textSecondary,
                                        letterSpacing: 1,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      (summary?['stopName'] ?? 'Not Assigned')
                                          .toString(),
                                      style: TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w900,
                                        color: textPrimary,
                                      ),
                                    ),
                                    Text(
                                      (summary?['routeName'] ?? 'N/A')
                                          .toString(),
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w600,
                                        color: textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  if (concessionInfo != null &&
                                      baseMonthlyRate > effectiveMonthlyRate)
                                    Text(
                                      _fmt(baseMonthlyRate),
                                      style: TextStyle(
                                        fontSize: 10.5,
                                        color: textSecondary,
                                        decoration: TextDecoration.lineThrough,
                                      ),
                                    ),
                                  Text(
                                    "${_fmt(effectiveMonthlyRate)}/mo",
                                    style: TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w900,
                                      color: concessionInfo != null
                                          ? const Color(0xFF10B981)
                                          : const Color(0xFF42A5F5),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),

                        const SizedBox(height: 16),

                        // ==========================================================
                        // 3. MONTH-BY-MONTH BUS STATUS
                        // ==========================================================
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(18),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(26),
                            border: Border.all(color: borderColor),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  const Icon(Icons.calendar_month_rounded,
                                      color: Color(0xFF42A5F5), size: 20),
                                  const SizedBox(width: 8),
                                  Text(
                                    "Month-by-Month Bus Status",
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 3),
                              Text(
                                "Paid, pending & school vacation-exempt months",
                                style: TextStyle(
                                    fontSize: 11.5, color: textSecondary),
                              ),
                              const SizedBox(height: 12),

                              // Filter Pills
                              Row(
                                children: [
                                  {
                                    'id': 'ALL',
                                    'label': 'All (${monthlyBreakdown.length})'
                                  },
                                  {
                                    'id': 'PENDING',
                                    'label': 'Due ($pendingMonthsCount)'
                                  },
                                  {
                                    'id': 'PAID',
                                    'label': 'Paid ($paidMonthsCount)'
                                  },
                                  if (exemptedMonthsCount > 0)
                                    {
                                      'id': 'EXEMPTED',
                                      'label': 'Off ($exemptedMonthsCount)'
                                    },
                                ].map((tab) {
                                  final active = monthFilter == tab['id'];
                                  return Expanded(
                                    child: GestureDetector(
                                      onTap: () => setState(
                                          () => monthFilter = tab['id']!),
                                      child: Container(
                                        margin: const EdgeInsets.symmetric(
                                            horizontal: 2.5),
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 8),
                                        decoration: BoxDecoration(
                                          color: active
                                              ? const Color(0xFF42A5F5)
                                              : subCardBg,
                                          borderRadius:
                                              BorderRadius.circular(11),
                                          border: Border.all(
                                            color: active
                                                ? const Color(0xFF42A5F5)
                                                : borderColor,
                                          ),
                                        ),
                                        child: Text(
                                          tab['label']!,
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: active
                                                ? Colors.white
                                                : textSecondary,
                                          ),
                                        ),
                                      ),
                                    ),
                                  );
                                }).toList(),
                              ),

                              // Previous Session Bus Backlog
                              if (carryForwardPending > 0 &&
                                  monthFilter != 'PAID' &&
                                  monthFilter != 'EXEMPTED') ...[
                                const SizedBox(height: 12),
                                Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(13),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF43F5E)
                                        .withValues(alpha: 0.1),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                      color: const Color(0xFFF43F5E)
                                          .withValues(alpha: 0.35),
                                    ),
                                  ),
                                  child: Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Expanded(
                                        child: Text(
                                          "Previous Session Bus Backlog",
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w900,
                                            color: textPrimary,
                                          ),
                                        ),
                                      ),
                                      Text(
                                        "${_fmt(carryForwardPending)} Due",
                                        style: const TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFFF43F5E),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],

                              const SizedBox(height: 12),

                              if (filteredMonths.isEmpty)
                                Padding(
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 20),
                                  child: Center(
                                    child: Text(
                                      monthFilter == 'PENDING'
                                          ? "All monthly bus fees are cleared ✓"
                                          : "No monthly bus records found",
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: textSecondary,
                                      ),
                                    ),
                                  ),
                                )
                              else
                                GridView.builder(
                                  shrinkWrap: true,
                                  physics: const NeverScrollableScrollPhysics(),
                                  itemCount: filteredMonths.length,
                                  gridDelegate:
                                      const SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: 2,
                                    crossAxisSpacing: 10,
                                    mainAxisSpacing: 10,
                                    childAspectRatio: 1.48,
                                  ),
                                  itemBuilder: (_, i) {
                                    final m = filteredMonths[i];
                                    final String status =
                                        (m['status'] ?? 'UNPAID').toString();
                                    final bool isExempted =
                                        status == 'EXEMPTED';
                                    final bool isPaid = status == 'PAID';
                                    final bool isPartial = status == 'PARTIAL';
                                    final Color tone = isExempted
                                        ? const Color(0xFF64748B)
                                        : isPaid
                                            ? const Color(0xFF10B981)
                                            : isPartial
                                                ? const Color(0xFFD97706)
                                                : const Color(0xFFF43F5E);

                                    return Container(
                                      padding: const EdgeInsets.all(12),
                                      decoration: BoxDecoration(
                                        color: tone.withValues(
                                            alpha: isDarkMode ? 0.14 : 0.08),
                                        borderRadius: BorderRadius.circular(18),
                                        border: Border.all(
                                          color: tone.withValues(alpha: 0.35),
                                        ),
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        mainAxisAlignment:
                                            MainAxisAlignment.spaceBetween,
                                        children: [
                                          Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.spaceBetween,
                                            children: [
                                              Flexible(
                                                child: Text(
                                                  (m['label'] ?? '').toString(),
                                                  maxLines: 1,
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                  style: TextStyle(
                                                    fontSize: 12.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: textPrimary,
                                                  ),
                                                ),
                                              ),
                                              Container(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        horizontal: 7,
                                                        vertical: 2),
                                                decoration: BoxDecoration(
                                                  color: tone,
                                                  borderRadius:
                                                      BorderRadius.circular(8),
                                                ),
                                                child: Text(
                                                  isExempted
                                                      ? "OFF"
                                                      : isPaid
                                                          ? "PAID"
                                                          : isPartial
                                                              ? "PARTIAL"
                                                              : "DUE",
                                                  style: const TextStyle(
                                                    fontSize: 8.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: Colors.white,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                          if (isExempted)
                                            Text(
                                              "Exempted (₹0)",
                                              style: TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w700,
                                                color: textSecondary,
                                              ),
                                            )
                                          else
                                            Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  isPaid
                                                      ? "${_fmt((m['expected'] ?? 0) as num)} Paid"
                                                      : "${_fmt((m['pending'] ?? 0) as num)} Due",
                                                  style: TextStyle(
                                                    fontSize: 14,
                                                    fontWeight: FontWeight.w900,
                                                    color: tone,
                                                  ),
                                                ),
                                                if (isPartial)
                                                  Text(
                                                    "Paid ${_fmt((m['paid'] ?? 0) as num)} of ${_fmt((m['expected'] ?? 0) as num)}",
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                    style: TextStyle(
                                                      fontSize: 9.5,
                                                      fontWeight:
                                                          FontWeight.w700,
                                                      color: textSecondary,
                                                    ),
                                                  )
                                                else
                                                  Text(
                                                    isPaid
                                                        ? "Cleared ✓"
                                                        : "Fee: ${_fmt((m['expected'] ?? 0) as num)}",
                                                    style: TextStyle(
                                                      fontSize: 10,
                                                      fontWeight:
                                                          FontWeight.w700,
                                                      color: textSecondary,
                                                    ),
                                                  ),
                                              ],
                                            ),
                                        ],
                                      ),
                                    );
                                  },
                                ),
                            ],
                          ),
                        ),

                        const SizedBox(height: 16),

                        // ==========================================================
                        // 4. TRANSPORT RECEIPTS LEDGER
                        // ==========================================================
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(18),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(26),
                            border: Border.all(color: borderColor),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "Transport Receipts",
                                style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w900,
                                  color: textPrimary,
                                ),
                              ),
                              const SizedBox(height: 14),
                              if (historyMap.isEmpty)
                                Padding(
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 26),
                                  child: Center(
                                    child: Text(
                                      "No transport payments recorded yet",
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: textSecondary,
                                      ),
                                    ),
                                  ),
                                )
                              else
                                ...historyMap.entries.map((entry) {
                                  final monthYear = entry.key;
                                  final records =
                                      List<dynamic>.from(entry.value ?? []);
                                  return Padding(
                                    padding: const EdgeInsets.only(bottom: 16),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          monthYear.toUpperCase(),
                                          style: const TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF42A5F5),
                                            letterSpacing: 1,
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                        ...records.map((pay) {
                                          final dt = DateTime.tryParse(
                                              (pay['date'] ?? '').toString());
                                          final recId =
                                              (pay['id'] ?? pay['_id'] ?? '')
                                                  .toString();
                                          return Container(
                                            margin: const EdgeInsets.only(
                                                bottom: 8),
                                            padding: const EdgeInsets.all(14),
                                            decoration: BoxDecoration(
                                              color: subCardBg,
                                              borderRadius:
                                                  BorderRadius.circular(18),
                                              border: Border.all(
                                                  color: borderColor),
                                            ),
                                            child: Row(
                                              children: [
                                                Expanded(
                                                  child: Column(
                                                    crossAxisAlignment:
                                                        CrossAxisAlignment
                                                            .start,
                                                    children: [
                                                      Text(
                                                        (pay['category'] ??
                                                                'Transport Fee')
                                                            .toString(),
                                                        maxLines: 1,
                                                        overflow: TextOverflow
                                                            .ellipsis,
                                                        style: TextStyle(
                                                          fontSize: 12.5,
                                                          fontWeight:
                                                              FontWeight.w900,
                                                          color: textPrimary,
                                                        ),
                                                      ),
                                                      const SizedBox(height: 3),
                                                      Text(
                                                        "${dt != null ? DateFormat('dd MMM yyyy').format(dt) : ''} • ${pay['mode'] ?? 'Online'}",
                                                        style: TextStyle(
                                                          fontSize: 11,
                                                          color: textSecondary,
                                                        ),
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
                                                      "+${_fmt((pay['amount'] ?? 0) as num)}",
                                                      style: const TextStyle(
                                                        fontSize: 14,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            Color(0xFF10B981),
                                                      ),
                                                    ),
                                                    const SizedBox(height: 4),
                                                    if (recId.isNotEmpty)
                                                      GestureDetector(
                                                        onTap: () =>
                                                            _downloadReceipt(
                                                                recId),
                                                        child: const Row(
                                                          children: [
                                                            Icon(
                                                              Icons
                                                                  .download_rounded,
                                                              size: 13,
                                                              color: Color(
                                                                  0xFF42A5F5),
                                                            ),
                                                            SizedBox(width: 3),
                                                            Text(
                                                              "PDF SLIP",
                                                              style: TextStyle(
                                                                fontSize: 10,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w900,
                                                                color: Color(
                                                                    0xFF42A5F5),
                                                              ),
                                                            ),
                                                          ],
                                                        ),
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
                                }),
                            ],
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
      ),
    );
  }
}