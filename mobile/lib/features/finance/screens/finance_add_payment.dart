import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:intl/intl.dart';
import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class FinanceAddPayment extends ConsumerStatefulWidget {
  const FinanceAddPayment({super.key});

  @override
  ConsumerState<FinanceAddPayment> createState() => _FinanceAddPaymentState();
}

class _FinanceAddPaymentState extends ConsumerState<FinanceAddPayment> {
  bool isInitialLoading = true;
  bool isSubmitting = false;

  List<String> classes = [];
  List<Map<String, dynamic>> students = [];

  // Form State
  String selectedGrade = '';
  String selectedEnrollmentNo = '';
  String paymentMode = 'Cash'; // Cash | UPI | Bank Transfer | Cheque
  String feeType = 'Academic'; // Academic | Transport

  // Live School Gateway Details (UPI + Bank)
  String schoolName = 'School Fee Counter';
  String upiId = '';
  String merchantName = 'School Fee Counter';
  Map<String, dynamic>? bankDetails;

  // Student Fee Snapshot
  Map<String, dynamic>? studentFeeHint;
  bool loadingHint = false;

  late String month;

  final TextEditingController _amountController = TextEditingController();
  final TextEditingController _cashTenderedController = TextEditingController();
  final TextEditingController _utrController = TextEditingController();
  final TextEditingController _chequeNoController = TextEditingController();
  final TextEditingController _chequeBankController = TextEditingController();
  final TextEditingController _feeCategoryController = TextEditingController();
  final TextEditingController _remarksController = TextEditingController();
  final TextEditingController _dayController = TextEditingController();
  final TextEditingController _yearController = TextEditingController();

  final List<String> monthList = const [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December"
  ];

  final List<Map<String, dynamic>> paymentModes = const [
    {'id': 'Cash', 'label': 'Cash', 'icon': Icons.payments_rounded},
    {'id': 'UPI', 'label': 'UPI / QR', 'icon': Icons.qr_code_2_rounded},
    {
      'id': 'Bank Transfer',
      'label': 'Bank',
      'icon': Icons.account_balance_rounded
    },
    {'id': 'Cheque', 'label': 'Cheque', 'icon': Icons.receipt_long_rounded},
  ];

  @override
  void initState() {
    super.initState();
    final DateTime now = DateTime.now();
    _dayController.text = now.day.toString().padLeft(2, '0');
    month = monthList[now.month - 1];
    _yearController.text = now.year.toString();
    _fetchInitialData();
  }

  @override
  void dispose() {
    _amountController.dispose();
    _cashTenderedController.dispose();
    _utrController.dispose();
    _chequeNoController.dispose();
    _chequeBankController.dispose();
    _feeCategoryController.dispose();
    _remarksController.dispose();
    _dayController.dispose();
    _yearController.dispose();
    super.dispose();
  }

  Map<String, dynamic>? get _selectedStudent {
    if (selectedEnrollmentNo.isEmpty) return null;
    try {
      return Map<String, dynamic>.from(
        students.firstWhere((s) => s['enrollmentNo'] == selectedEnrollmentNo),
      );
    } catch (_) {
      return null;
    }
  }

  double get _numericAmount =>
      (double.tryParse(_amountController.text.trim()) ?? 0).clamp(0, 99999999);

  double get _cashChange {
    final tendered = double.tryParse(_cashTenderedController.text.trim()) ?? 0;
    final diff = tendered - _numericAmount;
    return diff > 0 ? diff : 0;
  }

  String _formatNum(num v) => NumberFormat('#,##0').format(v);

  String _cleanAmountStr(num val) {
    final d = val.toDouble();
    return d == d.roundToDouble() ? d.toInt().toString() : d.toString();
  }

  Future<void> _fetchInitialData() async {
    try {
      final classesRes = await ApiClient.dio.get('/fees/setup/classes');

      // Fetch live gateway config (UPI + Bank) with safe fallback to legacy penalty settings
      String fetchedSchool = schoolName;
      String fetchedUpi = '';
      String fetchedMerchant = merchantName;
      Map<String, dynamic>? fetchedBank;

      try {
        final gwRes = await ApiClient.dio.get('/fees/gateway/config');
        final d = gwRes.data ?? {};
        fetchedSchool = (d['schoolName'] ?? fetchedSchool).toString();
        fetchedUpi = (d['upi']?['upiId'] ?? '').toString();
        fetchedMerchant =
            (d['upi']?['merchantName'] ?? d['schoolName'] ?? fetchedSchool)
                .toString();
        if (d['bankDetails'] != null &&
            (d['bankDetails']['accountNumber'] ?? '').toString().isNotEmpty) {
          fetchedBank = Map<String, dynamic>.from(d['bankDetails']);
        }
      } catch (_) {
        try {
          final settingsRes = await ApiClient.dio.get('/fees/settings/penalty');
          fetchedUpi =
              (settingsRes.data?['paymentSettings']?['upiId'] ?? '').toString();
          fetchedMerchant = (settingsRes.data?['paymentSettings']
                      ?['merchantName'] ??
                  fetchedMerchant)
              .toString();
        } catch (_) {}
      }

      if (mounted) {
        List<String> rawGrades = (classesRes.data as List? ?? [])
            .where((e) => e != null && e.toString().trim().isNotEmpty)
            .map((e) => e.toString().trim())
            .toList();
        rawGrades.sort((a, b) {
          String g1 = a.toString().trim();
          String g2 = b.toString().trim();
          int getWeight(String grade) {
            String g = grade.toLowerCase();
            if (g.contains('play') || g.contains('pre')) return -4;
            if (g.contains('nur')) return -3;
            if (g.contains('lkg') || g.contains('kg1')) return -2;
            if (g.contains('ukg') || g.contains('kg2')) return -1;
            final match = RegExp(r'\d+').firstMatch(g);
            if (match != null) return int.parse(match.group(0)!);
            return 999;
          }

          int w1 = getWeight(g1);
          int w2 = getWeight(g2);
          return w1 != w2 ? w1.compareTo(w2) : g1.compareTo(g2);
        });

        setState(() {
          classes = rawGrades;
          schoolName = fetchedSchool;
          upiId = fetchedUpi;
          merchantName = fetchedMerchant;
          bankDetails = fetchedBank;
        });
      }
    } catch (e) {
      _showToast("Failed to load configuration", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _handleRefresh() async {
    await _fetchInitialData();
    if (selectedGrade.isNotEmpty) {
      await _handleClassChange(selectedGrade, hideLoader: true);
    }
  }

  Future<void> _handleClassChange(String grade,
      {bool hideLoader = false}) async {
    setState(() {
      selectedGrade = grade;
      selectedEnrollmentNo = '';
      students = [];
      studentFeeHint = null;
      _amountController.clear();
      _cashTenderedController.clear();
      _feeCategoryController.clear();
      if (!hideLoader) isInitialLoading = true;
    });

    try {
      final res = await ApiClient.dio
          .get('/fees/setup/students/${Uri.encodeComponent(grade)}');
      if (mounted) {
        final list = (res.data as List? ?? [])
            .whereType()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
        list.sort((a, b) => (a['name'] ?? '')
            .toString()
            .toLowerCase()
            .compareTo((b['name'] ?? '').toString().toLowerCase()));
        setState(() => students = list);
      }
    } catch (e) {
      _showToast("Failed to load students", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _fetchStudentFeeHint(String studentId, String targetType) async {
    if (mounted) setState(() => loadingHint = true);
    try {
      if (targetType == 'Transport') {
        final res = await ApiClient.dio.get('/fees/audit-transport/$studentId');
        final data = res.data;
        if (mounted && data != null) {
          final double total = ((data['grandTotal'] ?? 0) as num).toDouble();
          setState(() {
            studentFeeHint = {
              'type': 'Transport',
              'grandTotal': total,
              'monthlyRate': ((data['monthlyRate'] ?? 0) as num).toDouble(),
              'baseMonthlyRate':
                  ((data['baseMonthlyRate'] ?? data['monthlyRate'] ?? 0) as num)
                      .toDouble(),
              'routeName': (data['routeName'] ?? 'Not Assigned').toString(),
              'stopName': (data['stopName'] ?? 'N/A').toString(),
              'concessionInfo': data['concessionInfo'],
            };
            _feeCategoryController.text = 'Transport Monthly Fee';
            if (total > 0) {
              _amountController.text = _cleanAmountStr(total);
            } else {
              _amountController.clear();
            }
          });
        }
      } else {
        final res = await ApiClient.dio.get('/fees/audit/$studentId');
        final data = res.data;
        if (mounted && data != null) {
          setState(() {
            studentFeeHint = {
              'type': 'Academic',
              'monthlyOutstanding':
                  ((data['monthlyOutstanding'] ?? 0) as num).toDouble(),
              'oneTimeOutstanding':
                  ((data['oneTimeOutstanding'] ?? 0) as num).toDouble(),
              'extraChargesOutstanding':
                  ((data['extraChargesOutstanding'] ?? 0) as num).toDouble(),
              'monthlyRate':
                  ((data['totalFeesStructure'] ?? 0) as num).toDouble(),
              'grandTotal': ((data['grandTotal'] ?? 0) as num).toDouble(),
              'concessionInfo': data['concessionInfo'],
            };
            _feeCategoryController.text = 'Academic Fee Collection';
            _amountController.clear();
          });
        }
      }
    } catch (e) {
      if (mounted) setState(() => studentFeeHint = null);
    } finally {
      if (mounted) setState(() => loadingHint = false);
    }
  }

  List<Map<String, dynamic>> _buildQuickChips() {
    if (studentFeeHint == null) return [];
    final List<Map<String, dynamic>> chips = [];
    final double grand = (studentFeeHint!['grandTotal'] ?? 0).toDouble();

    if (grand > 0) {
      chips.add({
        'label': 'Full Due',
        'amount': grand,
        'category': feeType == 'Transport'
            ? 'Full Transport Dues'
            : 'Full Fee Settlement',
      });
    }

    if (studentFeeHint!['type'] == 'Academic') {
      final double monthly =
          (studentFeeHint!['monthlyOutstanding'] ?? 0).toDouble();
      final double oneTime =
          (studentFeeHint!['oneTimeOutstanding'] ?? 0).toDouble();
      final double extra =
          (studentFeeHint!['extraChargesOutstanding'] ?? 0).toDouble();
      final double rate = (studentFeeHint!['monthlyRate'] ?? 0).toDouble();

      if (monthly > 0 && monthly != grand) {
        chips.add({
          'label': 'Monthly Due',
          'amount': monthly,
          'category': 'Monthly Tuition Fee',
        });
      }
      if (oneTime > 0 && oneTime != grand) {
        chips.add({
          'label': 'One-Time Due',
          'amount': oneTime,
          'category': 'Annual One-Time Charges',
        });
      }
      if (extra > 0 && extra != grand) {
        chips.add({
          'label': 'Extra / Fines',
          'amount': extra,
          'category': 'Extra Charges & Fines',
        });
      }
      if (rate > 0 && rate != monthly && rate != grand) {
        chips.add({
          'label': '1 Month Fee',
          'amount': rate,
          'category': 'Monthly Tuition Fee',
        });
      }
    } else {
      final double rate = (studentFeeHint!['monthlyRate'] ?? 0).toDouble();
      if (rate > 0 && rate != grand) {
        chips.add({
          'label': '1 Month Bus',
          'amount': rate,
          'category': 'Transport Monthly Fee',
        });
      }
    }
    return chips;
  }

  String _buildCompiledRemarks() {
    final List<String> parts = [];
    final utr = _utrController.text.trim().toUpperCase();
    final chq = _chequeNoController.text.trim();
    final chqBank = _chequeBankController.text.trim();
    final customNote = _remarksController.text.trim();

    if (paymentMode == 'UPI' && utr.isNotEmpty) {
      parts.add('UTR: $utr');
    } else if (paymentMode == 'Bank Transfer' && utr.isNotEmpty) {
      parts.add('BANK REF/UTR: $utr');
    } else if (paymentMode == 'Cheque') {
      if (chq.isNotEmpty) parts.add('CHEQUE #: $chq');
      if (chqBank.isNotEmpty) parts.add('BANK: $chqBank');
    }
    if (customNote.isNotEmpty) parts.add(customNote);
    return parts.join(' | ');
  }

  String _buildUpiQrPayload() {
    if (upiId.isEmpty) return '';
    final stuName =
        (_selectedStudent?['name'] ?? selectedEnrollmentNo).toString();
    final note = '$feeType Fee - $stuName';
    final safeNote = note.length > 45 ? note.substring(0, 45) : note;
    return 'upi://pay?pa=${Uri.encodeComponent(upiId)}'
        '&pn=${Uri.encodeComponent(merchantName.isNotEmpty ? merchantName : schoolName)}'
        '&am=${_cleanAmountStr(_numericAmount)}'
        '&cu=INR&tn=${Uri.encodeComponent(safeNote)}';
  }

  Future<void> _handleSubmit() async {
    setState(() => isSubmitting = true);
    try {
      final String category = _feeCategoryController.text.trim().isNotEmpty
          ? _feeCategoryController.text.trim()
          : (feeType == 'Transport'
              ? 'Transport Monthly Fee'
              : 'Counter Fee Collection');

      final res = await ApiClient.dio.post('/users/finance/add-payment', data: {
        'grade': selectedGrade,
        'enrollmentNo': selectedEnrollmentNo,
        'paymentMode': paymentMode,
        'feeCategory': category,
        'amountPaid': _numericAmount,
        'day': int.tryParse(_dayController.text.trim()) ?? DateTime.now().day,
        'month': month,
        'year':
            int.tryParse(_yearController.text.trim()) ?? DateTime.now().year,
        'remarks': _buildCompiledRemarks(),
        'feeType': feeType,
      });

      _showToast("Payment Recorded & Receipt Ready! ✅");

      final recordId = res.data['feeRecord']?['_id'];
      if (recordId != null) {
        Future.delayed(const Duration(milliseconds: 900), () {
          if (mounted) context.push('/finance/receipt/$recordId');
        });
      } else {
        Future.delayed(const Duration(milliseconds: 900), () {
          if (mounted) context.pop();
        });
      }
    } catch (e) {
      String errorMessage = "Failed to log payment ❌";
      if (e is DioException) {
        errorMessage = e.response?.data?['message'] ?? errorMessage;
      }
      _showToast(errorMessage, isError: true);
    } finally {
      if (mounted) setState(() => isSubmitting = false);
    }
  }

  void _validateAndConfirm() {
    if (selectedGrade.isEmpty) {
      _showToast("Please select a class first!", isError: true);
      return;
    }
    if (selectedEnrollmentNo.isEmpty) {
      _showToast("Please select a student!", isError: true);
      return;
    }
    if (_numericAmount <= 0) {
      _showToast("Enter a valid amount greater than ₹0!", isError: true);
      return;
    }
    if (paymentMode == 'Cheque' && _chequeNoController.text.trim().isEmpty) {
      _showToast("Please enter the Cheque / DD Number!", isError: true);
      return;
    }
    _showConfirmModal();
  }

  void _showConfirmModal() {
    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Confirm Payment',
      transitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (ctx, _, __) {
        final isDark = ref.watch(themeProvider) == ThemeMode.dark;
        final studentName =
            (_selectedStudent?['name'] ?? 'Student').toString().toUpperCase();
        final refText = _buildCompiledRemarks();
        final accent =
            feeType == 'Transport' ? Colors.amber : const Color(0xFF42A5F5);

        Widget infoRow(String label, String val) => Padding(
              padding: const EdgeInsets.symmetric(vertical: 5),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(label,
                      style: const TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: Colors.grey)),
                  const SizedBox(width: 12),
                  Flexible(
                    child: Text(val,
                        textAlign: TextAlign.right,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            color: isDark ? Colors.white : Colors.black87)),
                  ),
                ],
              ),
            );

        return Scaffold(
          backgroundColor: Colors.transparent,
          body: Stack(
            children: [
              GestureDetector(
                onTap: () => Navigator.pop(ctx),
                child: Container(color: Colors.black.withValues(alpha: 0.65)),
              ),
              Center(
                child: Container(
                  width: MediaQuery.of(context).size.width * 0.88,
                  padding: const EdgeInsets.all(26),
                  decoration: BoxDecoration(
                    color: isDark ? const Color(0xFF1E293B) : Colors.white,
                    borderRadius: BorderRadius.circular(32),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: accent.withValues(alpha: 0.14),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(Icons.check_circle_outline_rounded,
                            color: accent, size: 36),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        "CONFIRM COUNTER RECEIPT",
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                          fontStyle: FontStyle.italic,
                          color:
                              isDark ? Colors.white : const Color(0xFF0F172A),
                        ),
                      ),
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: isDark
                              ? const Color(0xFF0F172A)
                              : const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(
                            color: isDark
                                ? const Color(0xFF334155)
                                : const Color(0xFFE2E8F0),
                          ),
                        ),
                        child: Column(
                          children: [
                            infoRow("STUDENT", studentName),
                            infoRow("CLASS / ID",
                                "$selectedGrade • $selectedEnrollmentNo"),
                            infoRow("TYPE & MODE", "$feeType • $paymentMode"),
                            infoRow("DATE",
                                "${_dayController.text} $month ${_yearController.text}"),
                            if (refText.isNotEmpty)
                              infoRow("REFERENCE", refText),
                            const Divider(height: 18),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                const Text("COLLECTING",
                                    style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w900,
                                        color: Colors.grey)),
                                Text(
                                  "₹${_formatNum(_numericAmount)}",
                                  style: TextStyle(
                                    fontSize: 22,
                                    fontWeight: FontWeight.w900,
                                    color: accent,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 22),
                      Row(
                        children: [
                          Expanded(
                            child: GestureDetector(
                              onTap: () => Navigator.pop(ctx),
                              child: Container(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 15),
                                decoration: BoxDecoration(
                                  color: isDark
                                      ? const Color(0xFF0F172A)
                                      : const Color(0xFFF1F5F9),
                                  borderRadius: BorderRadius.circular(18),
                                ),
                                child: Text(
                                  "CANCEL",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    color: isDark
                                        ? Colors.white70
                                        : Colors.black87,
                                    letterSpacing: 1.2,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: GestureDetector(
                              onTap: () {
                                Navigator.pop(ctx);
                                _handleSubmit();
                              },
                              child: Container(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 15),
                                decoration: BoxDecoration(
                                  color: accent,
                                  borderRadius: BorderRadius.circular(18),
                                ),
                                child: const Text(
                                  "CONFIRM & ISSUE",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    color: Colors.white,
                                    letterSpacing: 1.0,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ).animate().scale(curve: Curves.easeOutBack),
              ),
            ],
          ),
        );
      },
    );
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

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading) return const CustomLoader();

    final isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF4F7FB);
    final cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final inputBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final Color feeAccent =
        feeType == 'Transport' ? Colors.amber : const Color(0xFF42A5F5);

    final double currentGrandDue =
        (studentFeeHint?['grandTotal'] ?? 0).toDouble();
    final double remainingAfter =
        (currentGrandDue - _numericAmount).clamp(0, 99999999);
    final double surplusAfter =
        (_numericAmount - currentGrandDue).clamp(0, 99999999);
    final quickChips = _buildQuickChips();

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) {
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
                    // --- CURVED BLUE HEADER ---
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.only(
                          top: 56, bottom: 72, left: 20, right: 20),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: isDarkMode
                              ? [
                                  const Color(0xFF1E3A8A),
                                  const Color(0xFF3B82F6)
                                ]
                              : [
                                  const Color(0xFF64B5F6),
                                  const Color(0xFF42A5F5)
                                ],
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
                            onTap: () {
                              if (context.canPop()) {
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
                              const Text(
                                "Collect Walk-In Fee",
                                style: TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  fontStyle: FontStyle.italic,
                                  letterSpacing: -0.5,
                                ),
                              ),
                              Text(
                                "COUNTER POS • CASH, QR, BANK & CHEQUE",
                                style: TextStyle(
                                  fontSize: 8.5,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white.withValues(alpha: 0.9),
                                  letterSpacing: 1.4,
                                ),
                              ),
                            ],
                          ),
                          GestureDetector(
                            onTap: _handleRefresh,
                            child: Container(
                              padding: const EdgeInsets.all(11),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(15),
                                border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3)),
                              ),
                              child: const Icon(Icons.refresh_rounded,
                                  color: Colors.white, size: 22),
                            ),
                          ),
                        ],
                      ),
                    ).animate().slideY(begin: -0.15, duration: 400.ms),

                    // --- FORM BODY ---
                    Transform.translate(
                      offset: const Offset(0, -38),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        child: Column(
                          children: [
                            // STEP 1 & 2: CLASS + SEARCHABLE STUDENT
                            _buildFormBox(
                              title: "1. Student & Class",
                              icon: Icons.layers_rounded,
                              cardColor: cardColor,
                              cardBorder: cardBorder,
                              textColorSecondary: textSecondary,
                              child: Column(
                                children: [
                                  GestureDetector(
                                    onTap: () => _showListBottomSheet(
                                      "CLASS",
                                      classes,
                                      (val) => _handleClassChange(val),
                                      isDarkMode,
                                    ),
                                    child: _buildSelectorBox(
                                      selectedGrade.isEmpty
                                          ? "Choose class"
                                          : "Class $selectedGrade",
                                      inputBg,
                                      cardBorder,
                                      textPrimary,
                                    ),
                                  ),
                                  if (selectedGrade.isNotEmpty) ...[
                                    const SizedBox(height: 10),
                                    GestureDetector(
                                      onTap: () =>
                                          _showStudentBottomSheet(isDarkMode),
                                      child: _buildSelectorBox(
                                        _selectedStudent == null
                                            ? "Search or pick student (${students.length})"
                                            : "${_selectedStudent!['name'].toString().toUpperCase()} (${_selectedStudent!['enrollmentNo']})",
                                        inputBg,
                                        cardBorder,
                                        textPrimary,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(height: 14),

                            if (_selectedStudent != null) ...[
                              // STEP 3: FEE TYPE (ACADEMIC vs TRANSPORT)
                              _buildFormBox(
                                title: "2. Fee Account Type",
                                icon: Icons.category_rounded,
                                cardColor: cardColor,
                                cardBorder: cardBorder,
                                textColorSecondary: textSecondary,
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: _buildToggleBtn(
                                        label: "ACADEMIC",
                                        icon: Icons.menu_book_rounded,
                                        isActive: feeType == 'Academic',
                                        activeColor: const Color(0xFF42A5F5),
                                        inactiveBg: inputBg,
                                        borderColor: cardBorder,
                                        inactiveText: textSecondary,
                                        onTap: () async {
                                          setState(() => feeType = 'Academic');
                                          await _fetchStudentFeeHint(
                                              _selectedStudent!['_id'],
                                              'Academic');
                                        },
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: _buildToggleBtn(
                                        label: "TRANSPORT",
                                        icon: Icons.directions_bus_rounded,
                                        isActive: feeType == 'Transport',
                                        activeColor: Colors.amber,
                                        inactiveBg: inputBg,
                                        borderColor: cardBorder,
                                        inactiveText: textSecondary,
                                        onTap: () async {
                                          setState(() => feeType = 'Transport');
                                          await _fetchStudentFeeHint(
                                              _selectedStudent!['_id'],
                                              'Transport');
                                        },
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 14),

                              // STEP 4: LIVE DUES SNAPSHOT + QUICK CHIPS + AMOUNT
                              _buildFormBox(
                                title: "3. Live Dues & Collection Amount",
                                icon: Icons.flash_on_rounded,
                                cardColor: cardColor,
                                cardBorder: cardBorder,
                                textColorSecondary: textSecondary,
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    if (loadingHint)
                                      Padding(
                                        padding:
                                            const EdgeInsets.only(bottom: 14),
                                        child: Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.center,
                                          children: [
                                            const SizedBox(
                                              width: 14,
                                              height: 14,
                                              child: CircularProgressIndicator(
                                                  strokeWidth: 2,
                                                  color: Color(0xFF42A5F5)),
                                            ),
                                            const SizedBox(width: 8),
                                            Text("LOADING LIVE DUES...",
                                                style: TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.w900,
                                                    color: textSecondary)),
                                          ],
                                        ),
                                      )
                                    else if (studentFeeHint != null) ...[
                                      _buildDuesSnapshot(
                                        isDarkMode: isDarkMode,
                                        inputBg: inputBg,
                                        cardBorder: cardBorder,
                                        textPrimary: textPrimary,
                                        textSecondary: textSecondary,
                                      ),
                                      if (quickChips.isNotEmpty) ...[
                                        const SizedBox(height: 10),
                                        Wrap(
                                          spacing: 8,
                                          runSpacing: 8,
                                          children: quickChips.map((chip) {
                                            final double amt =
                                                (chip['amount'] as num)
                                                    .toDouble();
                                            final bool isSel =
                                                _numericAmount == amt;
                                            return GestureDetector(
                                              onTap: () {
                                                setState(() {
                                                  _amountController.text =
                                                      _cleanAmountStr(amt);
                                                  _feeCategoryController.text =
                                                      chip['category']
                                                          .toString();
                                                });
                                              },
                                              child: Container(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        horizontal: 11,
                                                        vertical: 7),
                                                decoration: BoxDecoration(
                                                  color: isSel
                                                      ? feeAccent
                                                      : inputBg,
                                                  borderRadius:
                                                      BorderRadius.circular(12),
                                                  border: Border.all(
                                                    color: isSel
                                                        ? feeAccent
                                                        : cardBorder,
                                                  ),
                                                ),
                                                child: Text(
                                                  "${chip['label']}: ₹${_formatNum(amt)}",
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
                                      const SizedBox(height: 14),
                                    ],

                                    // Amount Input
                                    Container(
                                      decoration: BoxDecoration(
                                        color: inputBg,
                                        borderRadius: BorderRadius.circular(20),
                                        border: Border.all(
                                            color: feeAccent.withValues(
                                                alpha: 0.45),
                                            width: 1.5),
                                      ),
                                      child: TextField(
                                        controller: _amountController,
                                        keyboardType: TextInputType.number,
                                        style: TextStyle(
                                            fontSize: 24,
                                            fontWeight: FontWeight.w900,
                                            color: textPrimary),
                                        decoration: InputDecoration(
                                          prefixIcon: Padding(
                                            padding: const EdgeInsets.only(
                                                left: 16, right: 8),
                                            child: Icon(Icons.currency_rupee,
                                                color: feeAccent, size: 24),
                                          ),
                                          prefixIconConstraints:
                                              const BoxConstraints(
                                                  minWidth: 0, minHeight: 0),
                                          hintText: "Enter amount collected",
                                          hintStyle: TextStyle(
                                              fontSize: 14,
                                              fontWeight: FontWeight.w800,
                                              color: textSecondary.withValues(
                                                  alpha: 0.5)),
                                          border: InputBorder.none,
                                          contentPadding:
                                              const EdgeInsets.symmetric(
                                                  vertical: 16),
                                        ),
                                        onChanged: (_) => setState(() {}),
                                      ),
                                    ),

                                    // Live After-Payment Balance Strip
                                    if (studentFeeHint != null &&
                                        _numericAmount > 0) ...[
                                      const SizedBox(height: 10),
                                      Container(
                                        width: double.infinity,
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 14, vertical: 11),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF0F172A),
                                          borderRadius:
                                              BorderRadius.circular(15),
                                        ),
                                        child: Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.spaceBetween,
                                          children: [
                                            const Text(
                                              "AFTER COLLECTION",
                                              style: TextStyle(
                                                  fontSize: 9,
                                                  fontWeight: FontWeight.w900,
                                                  color: Colors.white60,
                                                  letterSpacing: 1),
                                            ),
                                            Text(
                                              surplusAfter > 0
                                                  ? "Cleared + ₹${_formatNum(surplusAfter)} Adv"
                                                  : remainingAfter == 0
                                                      ? "₹0 Balance (Cleared ✅)"
                                                      : "Remaining: ₹${_formatNum(remainingAfter)}",
                                              style: TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w900,
                                                color: remainingAfter == 0
                                                    ? const Color(0xFF34D399)
                                                    : Colors.amberAccent,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                              const SizedBox(height: 14),

                              // STEP 5: 4 COUNTER PAYMENT MODES + SMART PANEL
                              _buildFormBox(
                                title: "4. Payment Mode at Counter",
                                icon: Icons.credit_card_rounded,
                                cardColor: cardColor,
                                cardBorder: cardBorder,
                                textColorSecondary: textSecondary,
                                child: Column(
                                  children: [
                                    GridView.count(
                                      crossAxisCount: 2,
                                      shrinkWrap: true,
                                      physics:
                                          const NeverScrollableScrollPhysics(),
                                      crossAxisSpacing: 8,
                                      mainAxisSpacing: 8,
                                      childAspectRatio: 2.5,
                                      children: paymentModes.map((m) {
                                        final String id = m['id'];
                                        final bool active = paymentMode == id;
                                        return GestureDetector(
                                          onTap: () =>
                                              setState(() => paymentMode = id),
                                          child: AnimatedContainer(
                                            duration: const Duration(
                                                milliseconds: 220),
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 10),
                                            decoration: BoxDecoration(
                                              color: active
                                                  ? const Color(0xFF42A5F5)
                                                  : inputBg,
                                              borderRadius:
                                                  BorderRadius.circular(15),
                                              border: Border.all(
                                                color: active
                                                    ? const Color(0xFF42A5F5)
                                                    : cardBorder,
                                              ),
                                            ),
                                            child: Row(
                                              mainAxisAlignment:
                                                  MainAxisAlignment.center,
                                              children: [
                                                Icon(m['icon'],
                                                    size: 16,
                                                    color: active
                                                        ? Colors.white
                                                        : textSecondary),
                                                const SizedBox(width: 6),
                                                Text(
                                                  m['label']
                                                      .toString()
                                                      .toUpperCase(),
                                                  style: TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.w900,
                                                    color: active
                                                        ? Colors.white
                                                        : textSecondary,
                                                    letterSpacing: 0.6,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        );
                                      }).toList(),
                                    ),
                                    const SizedBox(height: 14),

                                    // MODE-SPECIFIC PANEL
                                    _buildPaymentModePanel(
                                      isDarkMode: isDarkMode,
                                      inputBg: inputBg,
                                      cardBorder: cardBorder,
                                      textPrimary: textPrimary,
                                      textSecondary: textSecondary,
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 14),

                              // STEP 6: DATE, PURPOSE & REMARKS
                              _buildFormBox(
                                title: "5. Receipt Date & Notes",
                                icon: Icons.calendar_month_rounded,
                                cardColor: cardColor,
                                cardBorder: cardBorder,
                                textColorSecondary: textSecondary,
                                child: Column(
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          flex: 2,
                                          child: _buildCompactTextField(
                                            controller: _dayController,
                                            hint: "Day",
                                            keyboardType: TextInputType.number,
                                            textAlign: TextAlign.center,
                                            bg: inputBg,
                                            border: cardBorder,
                                            textPrimary: textPrimary,
                                            textSecondary: textSecondary,
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Expanded(
                                          flex: 4,
                                          child: GestureDetector(
                                            onTap: () => _showListBottomSheet(
                                              "MONTH",
                                              monthList,
                                              (val) =>
                                                  setState(() => month = val),
                                              isDarkMode,
                                            ),
                                            child: _buildSelectorBox(
                                              month,
                                              inputBg,
                                              cardBorder,
                                              textPrimary,
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Expanded(
                                          flex: 3,
                                          child: _buildCompactTextField(
                                            controller: _yearController,
                                            hint: "Year",
                                            keyboardType: TextInputType.number,
                                            textAlign: TextAlign.center,
                                            bg: inputBg,
                                            border: cardBorder,
                                            textPrimary: textPrimary,
                                            textSecondary: textSecondary,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 10),
                                    _buildCompactTextField(
                                      controller: _feeCategoryController,
                                      hint:
                                          "Receipt Purpose (e.g. Monthly Tuition Fee)",
                                      bg: inputBg,
                                      border: cardBorder,
                                      textPrimary: textPrimary,
                                      textSecondary: textSecondary,
                                    ),
                                    const SizedBox(height: 10),
                                    _buildCompactTextField(
                                      controller: _remarksController,
                                      hint:
                                          "Counter Remarks / Paid By (Optional)",
                                      bg: inputBg,
                                      border: cardBorder,
                                      textPrimary: textPrimary,
                                      textSecondary: textSecondary,
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 22),

                              // SUBMIT BUTTON
                              GestureDetector(
                                onTap:
                                    isSubmitting ? null : _validateAndConfirm,
                                child: Container(
                                  width: double.infinity,
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 18),
                                  decoration: BoxDecoration(
                                    gradient: LinearGradient(
                                      colors: feeType == 'Transport'
                                          ? [
                                              Colors.amber.shade600,
                                              Colors.orange.shade600
                                            ]
                                          : [
                                              const Color(0xFF42A5F5),
                                              const Color(0xFF1E6FD9)
                                            ],
                                    ),
                                    borderRadius: BorderRadius.circular(24),
                                    boxShadow: [
                                      BoxShadow(
                                        color:
                                            feeAccent.withValues(alpha: 0.35),
                                        blurRadius: 16,
                                        offset: const Offset(0, 6),
                                      ),
                                    ],
                                  ),
                                  child: isSubmitting
                                      ? const Center(
                                          child: SizedBox(
                                            width: 18,
                                            height: 18,
                                            child: CircularProgressIndicator(
                                                color: Colors.white,
                                                strokeWidth: 2.5),
                                          ),
                                        )
                                      : Text(
                                          "RECORD ₹${_formatNum(_numericAmount)} & ISSUE SLIP",
                                          textAlign: TextAlign.center,
                                          style: const TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w900,
                                            color: Colors.white,
                                            letterSpacing: 1.4,
                                            fontStyle: FontStyle.italic,
                                          ),
                                        ),
                                ),
                              ),
                            ],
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

  Widget _buildDuesSnapshot({
    required bool isDarkMode,
    required Color inputBg,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final hint = studentFeeHint!;
    final bool isAcad = hint['type'] == 'Academic';

    Widget statTile(String title, num value, Color valColor) => Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: isDarkMode ? const Color(0xFF1E293B) : Colors.white,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: cardBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title,
                  style: TextStyle(
                      fontSize: 8.5,
                      fontWeight: FontWeight.w900,
                      color: textSecondary)),
              const SizedBox(height: 3),
              Text("₹${_formatNum(value)}",
                  style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w900,
                      color: valColor)),
            ],
          ),
        );

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: inputBg,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (isAcad) ...[
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisSpacing: 8,
              mainAxisSpacing: 8,
              childAspectRatio: 2.35,
              children: [
                statTile(
                  "MONTHLY DUE",
                  hint['monthlyOutstanding'] ?? 0,
                  (hint['monthlyOutstanding'] ?? 0) > 0
                      ? const Color(0xFFF43F5E)
                      : const Color(0xFF10B981),
                ),
                statTile(
                  "ONE-TIME DUE",
                  hint['oneTimeOutstanding'] ?? 0,
                  (hint['oneTimeOutstanding'] ?? 0) > 0
                      ? const Color(0xFFD97706)
                      : const Color(0xFF10B981),
                ),
                statTile(
                  "EXTRA / FINES",
                  hint['extraChargesOutstanding'] ?? 0,
                  (hint['extraChargesOutstanding'] ?? 0) > 0
                      ? const Color(0xFF6366F1)
                      : const Color(0xFF10B981),
                ),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0F172A),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text("TOTAL PENDING",
                          style: TextStyle(
                              fontSize: 8.5,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF93C5FD))),
                      const SizedBox(height: 3),
                      Text("₹${_formatNum(hint['grandTotal'] ?? 0)}",
                          style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w900,
                              color: Colors.white)),
                    ],
                  ),
                ),
              ],
            ),
          ] else ...[
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text("${hint['routeName']} • ${hint['stopName']}",
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w900,
                              color: textPrimary)),
                      Text("Rate: ₹${_formatNum(hint['monthlyRate'] ?? 0)}/mo",
                          style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                              color: textSecondary)),
                    ],
                  ),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: Colors.amber,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(
                    "₹${_formatNum(hint['grandTotal'] ?? 0)} Due",
                    style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w900,
                        color: Colors.white),
                  ),
                ),
              ],
            ),
          ],
          if (hint['concessionInfo'] != null) ...[
            const SizedBox(height: 10),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: isDarkMode
                    ? const Color(0xFF064E3B)
                    : const Color(0xFFECFDF5),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: isDarkMode
                      ? const Color(0xFF059669)
                      : const Color(0xFFA7F3D0),
                ),
              ),
              child: Row(
                children: [
                  const Icon(Icons.verified_rounded,
                      color: Color(0xFF10B981), size: 15),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      "${hint['concessionInfo']['category']} Active",
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color:
                            isDarkMode ? Colors.white : const Color(0xFF047857),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildPaymentModePanel({
    required bool isDarkMode,
    required Color inputBg,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    if (paymentMode == 'Cash') {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: isDarkMode
              ? const Color(0xFF064E3B).withValues(alpha: 0.25)
              : const Color(0xFFECFDF5),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: isDarkMode
                ? const Color(0xFF059669).withValues(alpha: 0.5)
                : const Color(0xFFA7F3D0),
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.calculate_rounded,
                    size: 14, color: Color(0xFF10B981)),
                SizedBox(width: 6),
                Text(
                  "CASH CHANGE HELPER (OPTIONAL)",
                  style: TextStyle(
                      fontSize: 9.5,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF10B981),
                      letterSpacing: 0.8),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: _buildCompactTextField(
                    controller: _cashTenderedController,
                    hint: "Cash Given (₹)",
                    keyboardType: TextInputType.number,
                    bg: isDarkMode ? const Color(0xFF0F172A) : Colors.white,
                    border: cardBorder,
                    textPrimary: textPrimary,
                    textSecondary: textSecondary,
                    onChanged: (_) => setState(() {}),
                  ),
                ),
                const SizedBox(width: 10),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: isDarkMode ? const Color(0xFF0F172A) : Colors.white,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: cardBorder),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      const Text("RETURN",
                          style: TextStyle(
                              fontSize: 8,
                              fontWeight: FontWeight.w900,
                              color: Colors.grey)),
                      Text(
                        "₹${_formatNum(_cashChange)}",
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF10B981)),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ],
        ),
      );
    }

    if (paymentMode == 'UPI') {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: isDarkMode
              ? const Color(0xFF0F172A)
              : Colors.blue.shade50.withValues(alpha: 0.55),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: cardBorder),
        ),
        child: upiId.isNotEmpty
            ? Column(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: QrImageView(
                      data: _buildUpiQrPayload(),
                      version: QrVersions.auto,
                      size: 155,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    "COUNTER QR • ₹${_formatNum(_numericAmount)}",
                    style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF42A5F5),
                        letterSpacing: 1.2),
                  ),
                  const SizedBox(height: 4),
                  GestureDetector(
                    onTap: () {
                      Clipboard.setData(ClipboardData(text: upiId));
                      _showToast("UPI ID copied!");
                    },
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text("UPI: $upiId",
                            style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.bold,
                                color: textSecondary)),
                        const SizedBox(width: 6),
                        const Icon(Icons.copy_rounded,
                            size: 13, color: Color(0xFF42A5F5)),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  _buildCompactTextField(
                    controller: _utrController,
                    hint: "12-Digit UPI UTR / Ref No. (Optional)",
                    bg: isDarkMode ? const Color(0xFF1E293B) : Colors.white,
                    border: cardBorder,
                    textPrimary: textPrimary,
                    textSecondary: textSecondary,
                  ),
                ],
              )
            : Column(
                children: [
                  const Icon(Icons.error_outline_rounded,
                      color: Color(0xFFF43F5E), size: 28),
                  const SizedBox(height: 6),
                  const Text(
                    "School UPI ID Not Configured",
                    style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFFF43F5E)),
                  ),
                  const SizedBox(height: 10),
                  GestureDetector(
                    onTap: () => context.push('/finance/gateway'),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 8),
                      decoration: BoxDecoration(
                        color: const Color(0xFF42A5F5),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Text(
                        "SETUP UPI IN GATEWAY",
                        style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w900,
                            color: Colors.white),
                      ),
                    ),
                  ),
                ],
              ),
      );
    }

    if (paymentMode == 'Bank Transfer') {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: isDarkMode
              ? const Color(0xFF312E81).withValues(alpha: 0.25)
              : const Color(0xFFEEF2FF),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: isDarkMode
                ? const Color(0xFF6366F1).withValues(alpha: 0.5)
                : const Color(0xFFC7D2FE),
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (bankDetails != null) ...[
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                margin: const EdgeInsets.only(bottom: 10),
                decoration: BoxDecoration(
                  color: isDarkMode ? const Color(0xFF0F172A) : Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: cardBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      (bankDetails!['accountHolder'] ?? '').toString(),
                      style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w900,
                          color: textPrimary),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      "${bankDetails!['bankName'] ?? ''} • A/C: ${bankDetails!['accountNumber'] ?? ''} • IFSC: ${bankDetails!['ifscCode'] ?? ''}",
                      style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.bold,
                          color: textSecondary),
                    ),
                  ],
                ),
              ),
            ],
            _buildCompactTextField(
              controller: _utrController,
              hint: "NEFT / IMPS / RTGS Reference No.",
              bg: isDarkMode ? const Color(0xFF0F172A) : Colors.white,
              border: cardBorder,
              textPrimary: textPrimary,
              textSecondary: textSecondary,
            ),
          ],
        ),
      );
    }

    // Cheque
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isDarkMode
            ? const Color(0xFF451A03).withValues(alpha: 0.28)
            : const Color(0xFFFFFBEB),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: isDarkMode
              ? Colors.amber.withValues(alpha: 0.45)
              : const Color(0xFFFDE68A),
        ),
      ),
      child: Column(
        children: [
          _buildCompactTextField(
            controller: _chequeNoController,
            hint: "Cheque / DD Number *",
            bg: isDarkMode ? const Color(0xFF0F172A) : Colors.white,
            border: cardBorder,
            textPrimary: textPrimary,
            textSecondary: textSecondary,
          ),
          const SizedBox(height: 10),
          _buildCompactTextField(
            controller: _chequeBankController,
            hint: "Issuing Bank Name (e.g. SBI, HDFC)",
            bg: isDarkMode ? const Color(0xFF0F172A) : Colors.white,
            border: cardBorder,
            textPrimary: textPrimary,
            textSecondary: textSecondary,
          ),
        ],
      ),
    );
  }

  Widget _buildToggleBtn({
    required String label,
    required IconData icon,
    required bool isActive,
    required Color activeColor,
    required Color inactiveBg,
    required Color borderColor,
    required Color inactiveText,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        padding: const EdgeInsets.symmetric(vertical: 13),
        decoration: BoxDecoration(
          color: isActive ? activeColor : inactiveBg,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: isActive ? activeColor : borderColor),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 15, color: isActive ? Colors.white : inactiveText),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w900,
                color: isActive ? Colors.white : inactiveText,
                letterSpacing: 0.8,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCompactTextField({
    required TextEditingController controller,
    required String hint,
    required Color bg,
    required Color border,
    required Color textPrimary,
    required Color textSecondary,
    TextInputType keyboardType = TextInputType.text,
    TextAlign textAlign = TextAlign.start,
    ValueChanged<String>? onChanged,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(15),
        border: Border.all(color: border),
      ),
      child: TextField(
        controller: controller,
        keyboardType: keyboardType,
        textAlign: textAlign,
        onChanged: onChanged,
        style: TextStyle(
            fontSize: 12.5, fontWeight: FontWeight.w800, color: textPrimary),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: textSecondary.withValues(alpha: 0.6)),
          border: InputBorder.none,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        ),
      ),
    );
  }

  Widget _buildFormBox({
    required String title,
    required IconData icon,
    required Color cardColor,
    required Color cardBorder,
    required Color textColorSecondary,
    required Widget child,
  }) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: cardBorder),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 3))
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, color: const Color(0xFF42A5F5), size: 15),
              const SizedBox(width: 7),
              Text(
                title.toUpperCase(),
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  color: textColorSecondary,
                  letterSpacing: 1.3,
                  fontStyle: FontStyle.italic,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }

  Widget _buildSelectorBox(
      String text, Color bg, Color border, Color textColor) {
    final bool isPlaceholder = text.toLowerCase().contains('choose') ||
        text.toLowerCase().contains('search or pick');
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 14),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(15),
        border: Border.all(color: border),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w900,
                color: isPlaceholder ? Colors.grey : textColor,
              ),
            ),
          ),
          const Icon(Icons.keyboard_arrow_down_rounded,
              color: Color(0xFF42A5F5), size: 20),
        ],
      ),
    );
  }

  void _showListBottomSheet(String title, List<dynamic> items,
      Function(String) onSelect, bool isDark) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (context) {
        return Container(
          height: MediaQuery.of(context).size.height * 0.55,
          padding: const EdgeInsets.fromLTRB(22, 12, 22, 22),
          decoration: BoxDecoration(
            color: isDark ? const Color(0xFF1E293B) : Colors.white,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(36)),
          ),
          child: Column(
            children: [
              Container(
                width: 46,
                height: 5,
                margin: const EdgeInsets.only(bottom: 18),
                decoration: BoxDecoration(
                  color:
                      isDark ? const Color(0xFF334155) : Colors.grey.shade300,
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
              Text("SELECT $title",
                  style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF42A5F5),
                      letterSpacing: 1.2)),
              const SizedBox(height: 14),
              Expanded(
                child: items.isEmpty
                    ? Center(
                        child: Text("NO DATA FOUND",
                            style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: Colors.grey.shade400)))
                    : ListView.builder(
                        physics: const BouncingScrollPhysics(),
                        itemCount: items.length,
                        itemBuilder: (context, index) {
                          return GestureDetector(
                            onTap: () {
                              onSelect(items[index].toString());
                              Navigator.pop(context);
                            },
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 18, vertical: 15),
                              decoration: BoxDecoration(
                                color: isDark
                                    ? const Color(0xFF0F172A)
                                    : const Color(0xFFF1F5F9),
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: Text(
                                items[index].toString().toUpperCase(),
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w900,
                                  color: isDark ? Colors.white : Colors.black87,
                                  letterSpacing: 1,
                                ),
                              ),
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        );
      },
    );
  }

  // Searchable Student BottomSheet
  void _showStudentBottomSheet(bool isDark) {
    String query = '';
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            final filtered = students.where((s) {
              if (query.trim().isEmpty) return true;
              final q = query.toLowerCase().trim();
              return (s['name'] ?? '').toString().toLowerCase().contains(q) ||
                  (s['enrollmentNo'] ?? '')
                      .toString()
                      .toLowerCase()
                      .contains(q);
            }).toList();

            return Padding(
              padding: EdgeInsets.only(
                  bottom: MediaQuery.of(context).viewInsets.bottom),
              child: Container(
                height: MediaQuery.of(context).size.height * 0.68,
                padding: const EdgeInsets.fromLTRB(22, 12, 22, 20),
                decoration: BoxDecoration(
                  color: isDark ? const Color(0xFF1E293B) : Colors.white,
                  borderRadius:
                      const BorderRadius.vertical(top: Radius.circular(36)),
                ),
                child: Column(
                  children: [
                    Container(
                      width: 46,
                      height: 5,
                      margin: const EdgeInsets.only(bottom: 16),
                      decoration: BoxDecoration(
                        color: isDark
                            ? const Color(0xFF334155)
                            : Colors.grey.shade300,
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                    const Text("SEARCH & SELECT STUDENT",
                        style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF42A5F5),
                            letterSpacing: 1.2)),
                    const SizedBox(height: 12),
                    Container(
                      decoration: BoxDecoration(
                        color: isDark
                            ? const Color(0xFF0F172A)
                            : const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: TextField(
                        autofocus: true,
                        onChanged: (v) => setModalState(() => query = v),
                        style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                            color: isDark ? Colors.white : Colors.black87),
                        decoration: const InputDecoration(
                          prefixIcon: Icon(Icons.search_rounded,
                              color: Color(0xFF42A5F5), size: 19),
                          hintText: "Search name or enrollment no...",
                          hintStyle:
                              TextStyle(fontSize: 12, color: Colors.grey),
                          border: InputBorder.none,
                          contentPadding: EdgeInsets.symmetric(vertical: 14),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Expanded(
                      child: filtered.isEmpty
                          ? Center(
                              child: Text("NO MATCHING STUDENT",
                                  style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.grey.shade400)))
                          : ListView.builder(
                              physics: const BouncingScrollPhysics(),
                              itemCount: filtered.length,
                              itemBuilder: (context, index) {
                                final student = filtered[index];
                                final bool isSel = selectedEnrollmentNo ==
                                    student['enrollmentNo'];
                                return GestureDetector(
                                  onTap: () {
                                    setState(() => selectedEnrollmentNo =
                                        student['enrollmentNo']);
                                    Navigator.pop(sheetCtx);
                                    _fetchStudentFeeHint(
                                        student['_id'], feeType);
                                  },
                                  child: Container(
                                    margin: const EdgeInsets.only(bottom: 10),
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: isSel
                                          ? const Color(0xFF42A5F5)
                                              .withValues(alpha: 0.12)
                                          : (isDark
                                              ? const Color(0xFF0F172A)
                                              : const Color(0xFFF1F5F9)),
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(
                                        color: isSel
                                            ? const Color(0xFF42A5F5)
                                            : Colors.transparent,
                                      ),
                                    ),
                                    child: Row(
                                      children: [
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                (student['name'] ?? '')
                                                    .toString()
                                                    .toUpperCase(),
                                                style: TextStyle(
                                                  fontSize: 12.5,
                                                  fontWeight: FontWeight.w900,
                                                  color: isSel
                                                      ? const Color(0xFF42A5F5)
                                                      : (isDark
                                                          ? Colors.white
                                                          : Colors.black87),
                                                ),
                                              ),
                                              const SizedBox(height: 3),
                                              Text(
                                                (student['enrollmentNo'] ?? '')
                                                    .toString(),
                                                style: TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.w800,
                                                    color: Colors.grey.shade500,
                                                    letterSpacing: 1.2),
                                              ),
                                            ],
                                          ),
                                        ),
                                        if (isSel)
                                          const Icon(Icons.check_circle_rounded,
                                              color: Color(0xFF42A5F5),
                                              size: 18),
                                      ],
                                    ),
                                  ),
                                );
                              },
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
}
