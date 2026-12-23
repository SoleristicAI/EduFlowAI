import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';

class StudentCheckout extends ConsumerStatefulWidget {
  final String feeType;
  const StudentCheckout({super.key, this.feeType = 'Academic'});

  @override
  ConsumerState<StudentCheckout> createState() => _StudentCheckoutState();
}

class _StudentCheckoutState extends ConsumerState<StudentCheckout> {
  Map<String, dynamic>? summary;
  Map<String, dynamic>? gatewayOptions;
  bool loading = true;

  final TextEditingController _amountController = TextEditingController();
  double payableAmount = 0;
  String paymentNote = 'Full Outstanding Balance';
  String? amountError;

  @override
  void initState() {
    super.initState();
    _fetchAll();
  }

  @override
  void dispose() {
    _amountController.dispose();
    super.dispose();
  }

  Future<void> _fetchAll() async {
    try {
      final endpoint = widget.feeType == 'Transport'
          ? '/fees/transport-summary'
          : '/fees/student-summary';

      final results = await Future.wait([
        ApiClient.dio.get(endpoint),
        ApiClient.dio.get('/fees/gateway/student-options'),
      ]);

      final sumData = Map<String, dynamic>.from(results[0].data);
      final optData = Map<String, dynamic>.from(results[1].data);
      final double totalDue = (sumData['grandTotal'] ?? 0).toDouble();

      if (mounted) {
        setState(() {
          summary = sumData;
          gatewayOptions = optData;
          payableAmount = totalDue > 0 ? totalDue : 0;
          _amountController.text = payableAmount.toInt().toString();
          loading = false;
        });
      }
    } catch (e) {
      debugPrint("Checkout Load Error: $e");
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const CustomLoader();

    if (summary == null || gatewayOptions == null) {
      return Scaffold(
        appBar: AppBar(title: const Text("Checkout Error")),
        body: const Center(child: Text("Could not load checkout details.")),
      );
    }

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor = isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF4F7FB);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color borderColor = isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textPrimary = isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary = isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color billingCardColor = isDarkMode ? const Color(0xFF020617) : const Color(0xFF0F172A);

    final double totalDue = ((summary?['grandTotal'] ?? 0) as num).toDouble().clamp(0, double.infinity);
    final double monthlyOut = ((summary?['monthlyOutstanding'] ?? 0) as num).toDouble();
    final double oneTimeOut = ((summary?['oneTimeOutstanding'] ?? 0) as num).toDouble();
    final double extraOut = ((summary?['extraChargesOutstanding'] ?? 0) as num).toDouble();
    final double feeStructure = ((summary?['totalFeesStructure'] ?? 0) as num).toDouble();

    final double monthlyRate = ((summary?['monthlyRate'] ?? 0) as num).toDouble();
    final double carryForwardPending =
        ((summary?['carryForwardPending'] ?? 0) as num).toDouble();
    final List<Map<String, dynamic>> pendingMonths =
        (summary?['monthlyBreakdown'] is List)
            ? (summary!['monthlyBreakdown'] as List)
                .whereType<Map<String, dynamic>>()
                .map((e) => Map<String, dynamic>.from(e))
                .where((m) => ((m['pending'] ?? 0) as num) > 0)
                .toList()
            : [];

    final bool allowPartial = gatewayOptions?['allowPartialPayment'] != false;
    final double configMin = ((gatewayOptions?['minPartialAmount'] ?? 500) as num).toDouble();
    final double minAllowed = totalDue < configMin ? totalDue : configMin;
    final double remainingAfter = (totalDue - payableAmount).clamp(0, double.infinity);

    final List<Map<String, dynamic>> quickPicks = [];
    if (totalDue > 0) {
      quickPicks.add({'label': 'Full Due', 'amount': totalDue, 'note': 'Full Outstanding Balance'});
    }
    if (widget.feeType != 'Transport' && allowPartial) {
      if (monthlyOut > 0 && monthlyOut < totalDue) {
        quickPicks.add({'label': 'Monthly Dues', 'amount': monthlyOut, 'note': 'Monthly Tuition Fees'});
      }
      if (oneTimeOut > 0 && oneTimeOut < totalDue) {
        quickPicks.add({'label': 'One-Time Only', 'amount': oneTimeOut, 'note': 'Annual One-Time Charges'});
      }
      if (extraOut > 0 && extraOut < totalDue) {
        quickPicks.add({'label': 'Extra Charges', 'amount': extraOut, 'note': 'Extra Charges & Fines'});
      }
      if (feeStructure > 0 && feeStructure < totalDue) {
        quickPicks.add({'label': '1 Month Fee', 'amount': feeStructure, 'note': '1 Month Installment'});
      }
    }  else if (widget.feeType == 'Transport' && allowPartial) {
      if (monthlyRate > 0 && monthlyRate < totalDue) {
        quickPicks.add({
          'label': '1 Month Bus',
          'amount': monthlyRate,
          'note': '1 Month Transport Fee',
        });
      }
    }

    Future<void> handleProceed() async {
      final double parsed = double.tryParse(_amountController.text.trim()) ?? 0;
      final int amt = parsed.round();

      if (amt <= 0) {
        setState(() => amountError = "Please enter an amount greater than ₹0.");
        return;
      }
      if (!allowPartial && amt != totalDue.round()) {
        setState(() => amountError = "Full due of ₹${NumberFormat('#,##0').format(totalDue)} is required.");
        return;
      }
      if (allowPartial && amt < minAllowed.round()) {
        setState(() => amountError = "Minimum payable amount is ₹${NumberFormat('#,##0').format(minAllowed)}.");
        return;
      }
      if (amt > totalDue.round()) {
        setState(() => amountError = "Amount cannot exceed total pending due (₹${NumberFormat('#,##0').format(totalDue)}).");
        return;
      }

      setState(() => amountError = null);
      final result = await context.push(
        '/student/payment-methods',
        extra: {
          'feeType': widget.feeType,
          'payableAmount': amt.toDouble(),
          'fullOutstanding': totalDue,
          'paymentNote': paymentNote,
        },
      );

      if (mounted && result != null) {
        context.pop(result);
      }
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) context.pop();
        else context.go('/');
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        color: bgColor,
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: SingleChildScrollView(
            physics: const ClampingScrollPhysics(),
            padding: const EdgeInsets.only(bottom: 50),
            child: Column(
              children: [
                // HEADER
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.only(top: 58, bottom: 76, left: 20, right: 20),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: isDarkMode
                          ? [const Color(0xFF1E3A8A), const Color(0xFF2563EB)]
                          : [const Color(0xFF42A5F5), const Color(0xFF1E6FD9)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: const BorderRadius.vertical(bottom: Radius.circular(48)),
                    boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 15, offset: Offset(0, 8))],
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      GestureDetector(
                        onTap: () => context.canPop() ? context.pop() : context.go('/'),
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.2),
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
                          ),
                          child: const Icon(Icons.arrow_back, color: Colors.white, size: 22),
                        ),
                      ),
                      Column(
                        children: [
                          const Text(
                            "Fee Checkout",
                            style: TextStyle(fontSize: 28, fontWeight: FontWeight.w900, color: Colors.white, fontStyle: FontStyle.italic),
                          ),
                          Text(
                            "${widget.feeType.toUpperCase()} FEE SETTLEMENT",
                            style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: Colors.white.withValues(alpha: 0.85), letterSpacing: 2),
                          ),
                        ],
                      ),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
                        ),
                        child: const Icon(Icons.credit_card, color: Colors.white, size: 22),
                      ),
                    ],
                  ),
                ),

                Transform.translate(
                  offset: const Offset(0, -44),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 18),
                    child: Column(
                      children: [
                        // 1. STUDENT & SCHOOL COMPACT CARD
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(22),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(32),
                            border: Border.all(color: borderColor),
                            boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 12, offset: Offset(0, 5))],
                          ),
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: isDarkMode ? const Color(0xFF1E3A8A).withValues(alpha: 0.35) : const Color(0xFFEFF6FF),
                                      borderRadius: BorderRadius.circular(16),
                                    ),
                                    child: const Icon(Icons.person, color: Color(0xFF42A5F5), size: 22),
                                  ),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          (summary?['studentName'] ?? 'Student').toString(),
                                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: textPrimary),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          "Class ${summary?['grade'] ?? 'N/A'} • ${summary?['enrollmentNo'] ?? 'N/A'}",
                                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: textSecondary),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF42A5F5).withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      widget.feeType.toUpperCase(),
                                      style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Color(0xFF1E6FD9)),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 14),
                              Divider(color: borderColor, height: 1),
                              const SizedBox(height: 12),
                              Row(
                                children: [
                                  const Icon(Icons.school, size: 15, color: Color(0xFF42A5F5)),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      (summary?['schoolName'] ?? 'EduFlowAI').toString(),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: textSecondary),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  const Icon(Icons.phone, size: 14, color: Color(0xFF42A5F5)),
                                  const SizedBox(width: 4),
                                  Text(
                                    (summary?['mobile'] ?? 'N/A').toString(),
                                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: textSecondary),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ).animate().fadeIn(duration: 350.ms).slideY(begin: 0.12),

                        const SizedBox(height: 18),

                        // 2. PENDING DUES BREAKDOWN
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(22),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(32),
                            border: Border.all(color: borderColor),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "PENDING DUES BREAKDOWN",
                                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: textSecondary, letterSpacing: 1.5),
                              ),
                              const SizedBox(height: 14),
                              if (widget.feeType != 'Transport') ...[
                                _breakdownRow("Monthly & Backlog Dues", monthlyOut, textSecondary, textPrimary),
                                const SizedBox(height: 8),
                                _breakdownRow("One-Time Yearly Charges", oneTimeOut, textSecondary, textPrimary),
                                if (extraOut > 0) ...[
                                  const SizedBox(height: 8),
                                  _breakdownRow("Extra Charges & Fines", extraOut, textSecondary, const Color(0xFF6366F1)),
                                ],
                              ] else
                                _breakdownRow(
                                  "Transport Dues (${summary?['routeName'] ?? 'Bus'})",
                                  totalDue,
                                  textSecondary,
                                  textPrimary,
                                ),

                                if (pendingMonths.isNotEmpty ||
                                  carryForwardPending > 0) ...[
                                const SizedBox(height: 12),
                                Divider(color: borderColor, height: 1),
                                const SizedBox(height: 10),
                                Text(
                                  "PENDING MONTHS INCLUDED (${pendingMonths.length})",
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                    color: textSecondary,
                                    letterSpacing: 1,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 6,
                                  children: [
                                    if (carryForwardPending > 0)
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 8, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFFF43F5E)
                                              .withValues(alpha: 0.12),
                                          borderRadius:
                                              BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          "Prev. Session • ₹${NumberFormat('#,##0').format(carryForwardPending)}",
                                          style: const TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFFF43F5E),
                                          ),
                                        ),
                                      ),
                                    ...pendingMonths.map((m) {
                                      final bool isPartial =
                                          m['status'] == 'PARTIAL';
                                      final Color c = isPartial
                                          ? const Color(0xFFD97706)
                                          : const Color(0xFFF43F5E);
                                      return Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 8, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: c.withValues(alpha: 0.12),
                                          borderRadius:
                                              BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          "${m['label']} • ₹${NumberFormat('#,##0').format(m['pending'] ?? 0)}",
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: c,
                                          ),
                                        ),
                                      );
                                    }),
                                  ],
                                ),
                              ],
                              const SizedBox(height: 14),
                              Divider(color: borderColor, height: 1),
                              const SizedBox(height: 12),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text("TOTAL OUTSTANDING", style: TextStyle(fontSize: 13, fontWeight: FontWeight.w900, color: textPrimary)),
                                  Text(
                                    "₹${NumberFormat('#,##0').format(totalDue)}",
                                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5)),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ).animate().fadeIn(delay: 80.ms, duration: 350.ms).slideY(begin: 0.12),

                        const SizedBox(height: 18),

                        // 3. FLEXIBLE AMOUNT SELECTOR
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(24),
                          decoration: BoxDecoration(
                            color: billingCardColor,
                            borderRadius: BorderRadius.circular(36),
                            border: Border.all(color: const Color(0xFF334155)),
                            boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 18, offset: Offset(0, 8))],
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  const Icon(Icons.auto_awesome, color: Color(0xFF42A5F5), size: 15),
                                  const SizedBox(width: 6),
                                  Text(
                                    allowPartial ? "FLEXIBLE PAYMENT ENABLED" : "FULL SETTLEMENT",
                                    style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5), letterSpacing: 1.5),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                "How much would you like to pay now?",
                                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: Colors.white),
                              ),

                              if (quickPicks.length > 1) ...[
                                const SizedBox(height: 16),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  children: quickPicks.map((qp) {
                                    final double qpAmt = (qp['amount'] as num).toDouble();
                                    final bool isSel = payableAmount.round() == qpAmt.round();
                                    return GestureDetector(
                                      onTap: () {
                                        setState(() {
                                          payableAmount = qpAmt;
                                          _amountController.text = qpAmt.round().toString();
                                          paymentNote = qp['note'].toString();
                                          amountError = null;
                                        });
                                      },
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                        decoration: BoxDecoration(
                                          color: isSel ? const Color(0xFF42A5F5) : const Color(0xFF1E293B),
                                          borderRadius: BorderRadius.circular(14),
                                          border: Border.all(color: isSel ? const Color(0xFF42A5F5) : const Color(0xFF334155)),
                                        ),
                                        child: Text(
                                          "${qp['label']} (₹${NumberFormat('#,##0').format(qpAmt)})",
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w900,
                                            color: isSel ? Colors.white : const Color(0xFFCBD5E1),
                                          ),
                                        ),
                                      ),
                                    );
                                  }).toList(),
                                ),
                              ],

                              const SizedBox(height: 16),

                              // Editable Amount Input Box
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF020617),
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(color: const Color(0xFF334155)),
                                ),
                                child: Row(
                                  children: [
                                    const Text("₹", style: TextStyle(fontSize: 30, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5))),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: TextField(
                                        controller: _amountController,
                                        enabled: allowPartial,
                                        keyboardType: TextInputType.number,
                                        onChanged: (val) {
                                          setState(() {
                                            payableAmount = double.tryParse(val.trim()) ?? 0;
                                            paymentNote = 'Partial / Custom Fee Payment';
                                            amountError = null;
                                          });
                                        },
                                        style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w900, color: Colors.white),
                                        decoration: const InputDecoration(
                                          border: InputBorder.none,
                                          hintText: "Enter amount",
                                          hintStyle: TextStyle(color: Colors.white30, fontSize: 22),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),

                              if (amountError != null) ...[
                                const SizedBox(height: 12),
                                Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF43F5E).withValues(alpha: 0.18),
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(color: const Color(0xFFF43F5E).withValues(alpha: 0.4)),
                                  ),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.error_outline, color: Color(0xFFFDA4AF), size: 16),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: Text(amountError!, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFFFECDD3))),
                                      ),
                                    ],
                                  ),
                                ),
                              ],

                              const SizedBox(height: 14),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    allowPartial ? "Min: ₹${NumberFormat('#,##0').format(minAllowed)}" : "Full payment required",
                                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF94A3B8)),
                                  ),
                                  Text(
                                    "Remaining: ₹${NumberFormat('#,##0').format(remainingAfter)}",
                                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF34D399)),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ).animate().fadeIn(delay: 160.ms, duration: 350.ms).slideY(begin: 0.12),

                        const SizedBox(height: 24),

                        // 4. PROCEED BUTTON
                        GestureDetector(
                          onTap: totalDue > 0 ? handleProceed : null,
                          child: Opacity(
                            opacity: totalDue > 0 ? 1 : 0.5,
                            child: Container(
                              width: double.infinity,
                              padding: const EdgeInsets.symmetric(vertical: 20),
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(colors: [Color(0xFF42A5F5), Color(0xFF1E6FD9)]),
                                borderRadius: BorderRadius.circular(32),
                                boxShadow: [BoxShadow(color: const Color(0xFF42A5F5).withValues(alpha: 0.35), blurRadius: 18, offset: const Offset(0, 8))],
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  const Icon(Icons.verified_user, color: Colors.white, size: 20),
                                  const SizedBox(width: 10),
                                  Text(
                                    "PROCEED TO PAY ₹${NumberFormat('#,##0').format(payableAmount)}",
                                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: Colors.white, letterSpacing: 1.2),
                                  ),
                                  const SizedBox(width: 6),
                                  const Icon(Icons.chevron_right, color: Colors.white, size: 20),
                                ],
                              ),
                            ),
                          ),
                        ).animate().fadeIn(delay: 240.ms).slideY(begin: 0.12),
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

  Widget _breakdownRow(String label, double amt, Color labelColor, Color valColor) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Expanded(child: Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: labelColor))),
        Text("₹${NumberFormat('#,##0').format(amt)}", style: TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: valColor)),
      ],
    );
  }
}