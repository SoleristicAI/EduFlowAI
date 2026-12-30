import 'dart:ui';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class TransportExemptionsScreen extends ConsumerStatefulWidget {
  const TransportExemptionsScreen({super.key});

  @override
  ConsumerState<TransportExemptionsScreen> createState() =>
      _TransportExemptionsScreenState();
}

class _TransportExemptionsScreenState
    extends ConsumerState<TransportExemptionsScreen> {
  bool isLoading = true;
  bool isProcessing = false;
  List<Map<String, dynamic>> exemptions = [];
  int? selectedMonthIndex;
  int selectedYear = DateTime.now().year;

  static const List<String> months = [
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
    "December",
  ];

  @override
  void initState() {
    super.initState();
    _fetchExemptions();
  }

  Future<void> _fetchExemptions() async {
    try {
      final response = await ApiClient.dio.get('/fees/settings/transport-exempt');
      if (mounted) {
        setState(() {
          exemptions = response.data is List
              ? (response.data as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : [];
          isLoading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => isLoading = false);
        _showToast("Failed to load exemptions", isError: true);
      }
    }
  }

  Future<void> _addExemption() async {
    if (selectedMonthIndex == null) {
      _showToast("Please select a month first!", isError: true);
      return;
    }

    setState(() => isProcessing = true);
    if (context.canPop()) context.pop();

    try {
      await ApiClient.dio.post('/fees/settings/transport-exempt', data: {
        'monthIndex': selectedMonthIndex,
        'year': selectedYear,
      });
      _showToast(
        "Bus fees paused for ${months[selectedMonthIndex!]} $selectedYear!",
      );
      setState(() => selectedMonthIndex = null);
      await _fetchExemptions();
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ??
              "Operation failed or already exempt.")
          : "Operation failed or already exempt.";
      _showToast(msg, isError: true);
    } catch (_) {
      _showToast("Operation failed or already exempt.", isError: true);
    } finally {
      if (mounted) setState(() => isProcessing = false);
    }
  }

  Future<void> _removeExemption(String id) async {
    setState(() => isProcessing = true);
    try {
      await ApiClient.dio.delete('/fees/settings/transport-exempt/$id');
      _showToast("Exemption reverted! Fees active again.");
      await _fetchExemptions();
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ??
              "24-Hour window expired!")
          : "24-Hour window expired!";
      _showToast(msg, isError: true);
    } catch (_) {
      _showToast("24-Hour window expired or failed!", isError: true);
    } finally {
      if (mounted) setState(() => isProcessing = false);
    }
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(
              isError ? Icons.error_outline : Icons.check_circle_outline,
              color: Colors.white,
              size: 19,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 12.5,
                  color: Colors.white,
                ),
              ),
            ),
          ],
        ),
        backgroundColor:
            isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        margin: const EdgeInsets.all(16),
      ),
    );
  }

  bool _isExpired(dynamic createdAt) {
    if (createdAt == null) return true;
    final dt = DateTime.tryParse(createdAt.toString());
    if (dt == null) return true;
    return DateTime.now().difference(dt).inHours >= 24;
  }

  void _showMonthPickerBottomSheet(
      Color cardBg, Color textPrimary, Color borderColor, Color accentColor) {
    final baseYear = DateTime.now().year;
    final years = [baseYear - 1, baseYear, baseYear + 1];

    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (sheetCtx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Container(
          height: MediaQuery.of(ctx).size.height * 0.62,
          decoration: BoxDecoration(
            color: cardBg,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
          ),
          child: Column(
            children: [
              Container(
                margin: const EdgeInsets.only(top: 12, bottom: 14),
                width: 44,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.withValues(alpha: 0.35),
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
              Text(
                "SELECT MONTH & YEAR",
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w900,
                  color: textPrimary,
                  letterSpacing: 1.4,
                ),
              ),
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: years
                    .map((yr) => Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 5),
                          child: ChoiceChip(
                            label: Text("$yr"),
                            selected: selectedYear == yr,
                            onSelected: (_) {
                              setSheetState(() => selectedYear = yr);
                              setState(() => selectedYear = yr);
                            },
                          ),
                        ))
                    .toList(),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
                  itemCount: months.length,
                  itemBuilder: (_, index) {
                    final isSelected = selectedMonthIndex == index;
                    return GestureDetector(
                      onTap: () {
                        setState(() => selectedMonthIndex = index);
                        Navigator.pop(sheetCtx);
                      },
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.symmetric(
                            horizontal: 18, vertical: 14),
                        decoration: BoxDecoration(
                          color: isSelected ? accentColor : Colors.transparent,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: isSelected ? accentColor : borderColor,
                            width: isSelected ? 2 : 1,
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              "${months[index]} $selectedYear",
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w900,
                                color: isSelected ? Colors.white : textPrimary,
                              ),
                            ),
                            if (isSelected)
                              const Icon(Icons.check_circle,
                                  color: Colors.white, size: 19),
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
      ),
    );
  }

  void _showConfirmDialog(Color cardBg, Color textPrimary, Color textMuted) {
    showDialog(
      context: context,
      barrierDismissible: true,
      builder: (dialogCtx) => BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 8, sigmaY: 8),
        child: Dialog(
          backgroundColor: Colors.transparent,
          elevation: 0,
          child: Container(
            padding: const EdgeInsets.all(26),
            decoration: BoxDecoration(
              color: cardBg,
              borderRadius: BorderRadius.circular(32),
              boxShadow: const [
                BoxShadow(
                  color: Colors.black26,
                  blurRadius: 24,
                  offset: Offset(0, 10),
                ),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF43F5E).withValues(alpha: 0.14),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.warning_amber_rounded,
                    size: 36,
                    color: Color(0xFFF43F5E),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  "DISABLE BUS FEES?",
                  style: TextStyle(
                    fontSize: 19,
                    fontWeight: FontWeight.w900,
                    color: textPrimary,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  "Pause transport fees for ${months[selectedMonthIndex!]} $selectedYear (Students & Staff Payroll)? You can revert within 24 hours.",
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: textMuted,
                    height: 1.45,
                  ),
                ),
                const SizedBox(height: 22),
                Row(
                  children: [
                    Expanded(
                      child: TextButton(
                        onPressed: () => Navigator.pop(dialogCtx),
                        child: Text(
                          "CANCEL",
                          style: TextStyle(
                            color: textMuted,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton(
                        onPressed: _addExemption,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFFF43F5E),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        child: const Text(
                          "CONFIRM",
                          style: TextStyle(fontWeight: FontWeight.w900),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _handleBack() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go('/');
    }
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color scaffoldBg =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardBg = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color textPrimary =
        isDark ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textMuted =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color borderColor =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color innerBoxBg =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    const Color accentColor = Color(0xFF42A5F5);

    if (isLoading && exemptions.isEmpty) return const CustomLoader();

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
      },
      child: Scaffold(
        backgroundColor: scaffoldBg,
        body: RefreshIndicator(
          color: accentColor,
          backgroundColor: cardBg,
          onRefresh: _fetchExemptions,
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(
              parent: ClampingScrollPhysics(),
            ),
            slivers: [
              // MATCHING CURVED BLUE GRADIENT HEADER
              SliverToBoxAdapter(
                child: Container(
                  padding: EdgeInsets.fromLTRB(
                    18,
                    MediaQuery.of(context).padding.top + 16,
                    18,
                    28,
                  ),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: isDark
                          ? const [Color(0xFF1E3A8A), Color(0xFF3B82F6)]
                          : const [Color(0xFF64B5F6), Color(0xFF42A5F5)],
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                    ),
                    borderRadius: const BorderRadius.vertical(
                      bottom: Radius.circular(36),
                    ),
                  ),
                  child: Row(
                    children: [
                      GestureDetector(
                        onTap: _handleBack,
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.2),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(Icons.arrow_back_rounded,
                              color: Colors.white),
                        ),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "Fee Exemptions",
                              style: TextStyle(
                                fontSize: 21,
                                fontWeight: FontWeight.w900,
                                color: Colors.white,
                                fontStyle: FontStyle.italic,
                              ),
                            ),
                            Text(
                              "PAUSE BUS FEES FOR VACATION MONTHS",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                                color: Colors.white70,
                                letterSpacing: 1.2,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      // INFO CARD
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(24),
                          border: Border.all(color: borderColor),
                        ),
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF59E0B)
                                    .withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: const Icon(Icons.shield_rounded,
                                  color: Color(0xFFF59E0B), size: 26),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    "Students & Staff Payroll Sync",
                                    style: TextStyle(
                                      fontSize: 14.5,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                    ),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    "Exempted months charge ₹0 for students AND skip automatic staff transport payroll cuts. Reversible for 24 hours.",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                      color: textMuted,
                                      height: 1.35,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 16),

                      // MONTH PICKER + DISABLE BUTTON
                      Row(
                        children: [
                          Expanded(
                            flex: 5,
                            child: GestureDetector(
                              onTap: () => _showMonthPickerBottomSheet(
                                  cardBg, textPrimary, borderColor, accentColor),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 16),
                                decoration: BoxDecoration(
                                  color: cardBg,
                                  borderRadius: BorderRadius.circular(18),
                                  border: Border.all(
                                    color: selectedMonthIndex != null
                                        ? accentColor
                                        : borderColor,
                                    width: selectedMonthIndex != null ? 2 : 1,
                                  ),
                                ),
                                child: Row(
                                  children: [
                                    Icon(
                                      Icons.calendar_month_rounded,
                                      color: selectedMonthIndex != null
                                          ? accentColor
                                          : textMuted,
                                      size: 18,
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        selectedMonthIndex != null
                                            ? "${months[selectedMonthIndex!]} $selectedYear"
                                            : "Select Month...",
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w900,
                                          color: selectedMonthIndex != null
                                              ? textPrimary
                                              : textMuted,
                                        ),
                                      ),
                                    ),
                                    Icon(Icons.keyboard_arrow_down_rounded,
                                        color: textMuted, size: 20),
                                  ],
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 3,
                            child: ElevatedButton.icon(
                              onPressed: isProcessing
                                  ? null
                                  : () {
                                      if (selectedMonthIndex == null) {
                                        _showToast(
                                          "Please select a month first!",
                                          isError: true,
                                        );
                                      } else {
                                        _showConfirmDialog(
                                            cardBg, textPrimary, textMuted);
                                      }
                                    },
                              icon: const Icon(Icons.block_rounded, size: 15),
                              label: const Text(
                                "DISABLE",
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFFF43F5E),
                                foregroundColor: Colors.white,
                                padding:
                                    const EdgeInsets.symmetric(vertical: 16),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(18),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),

                      const SizedBox(height: 20),

                      // ACTIVE EXEMPTIONS LOG
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(18),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(26),
                          border: Border.all(color: borderColor),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const Icon(Icons.verified_user_rounded,
                                    color: accentColor, size: 18),
                                const SizedBox(width: 8),
                                Text(
                                  "ACTIVE EXEMPTIONS (${exemptions.length})",
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    color: textMuted,
                                    letterSpacing: 1.2,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 14),
                            if (exemptions.isEmpty)
                              Padding(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 32),
                                child: Center(
                                  child: Text(
                                    "No exempted months configured.",
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: textMuted,
                                    ),
                                  ),
                                ),
                              )
                            else
                              ...exemptions.map((ex) {
                                final mIdx =
                                    ((ex['monthIndex'] as num?)?.toInt() ?? 0)
                                        .clamp(0, 11);
                                final yr = ex['year']?.toString() ?? '';
                                final createdStr =
                                    (ex['createdAt'] ?? '').toString();
                                final appliedDate = createdStr.length >= 10
                                    ? createdStr.substring(0, 10)
                                    : '';
                                final expired = _isExpired(ex['createdAt']);

                                return Container(
                                  margin: const EdgeInsets.only(bottom: 10),
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: innerBoxBg,
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(color: borderColor),
                                  ),
                                  child: Row(
                                    children: [
                                      Container(
                                        width: 48,
                                        height: 48,
                                        decoration: BoxDecoration(
                                          color: cardBg,
                                          borderRadius:
                                              BorderRadius.circular(14),
                                          border:
                                              Border.all(color: borderColor),
                                        ),
                                        child: Column(
                                          mainAxisAlignment:
                                              MainAxisAlignment.center,
                                          children: [
                                            Text(
                                              yr,
                                              style: TextStyle(
                                                fontSize: 9,
                                                fontWeight: FontWeight.w900,
                                                color: textMuted,
                                              ),
                                            ),
                                            Text(
                                              months[mIdx]
                                                  .substring(0, 3)
                                                  .toUpperCase(),
                                              style: const TextStyle(
                                                fontSize: 13,
                                                fontWeight: FontWeight.w900,
                                                color: accentColor,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              "${months[mIdx]} $yr",
                                              style: TextStyle(
                                                fontSize: 14.5,
                                                fontWeight: FontWeight.w900,
                                                color: textPrimary,
                                              ),
                                            ),
                                            if (appliedDate.isNotEmpty)
                                              Text(
                                                "Applied: $appliedDate",
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w700,
                                                  color: textMuted,
                                                ),
                                              ),
                                          ],
                                        ),
                                      ),
                                      if (expired)
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 10, vertical: 7),
                                          decoration: BoxDecoration(
                                            color: Colors.grey
                                                .withValues(alpha: 0.14),
                                            borderRadius:
                                                BorderRadius.circular(10),
                                          ),
                                          child: Row(
                                            children: [
                                              Icon(Icons.lock_rounded,
                                                  size: 13, color: textMuted),
                                              const SizedBox(width: 4),
                                              Text(
                                                "LOCKED",
                                                style: TextStyle(
                                                  fontSize: 9.5,
                                                  fontWeight: FontWeight.w900,
                                                  color: textMuted,
                                                ),
                                              ),
                                            ],
                                          ),
                                        )
                                      else
                                        TextButton.icon(
                                          onPressed: isProcessing
                                              ? null
                                              : () => _removeExemption(
                                                  ex['_id'].toString()),
                                          icon: const Icon(
                                            Icons.delete_outline_rounded,
                                            size: 16,
                                          ),
                                          label: const Text(
                                            "REVERT",
                                            style: TextStyle(
                                              fontSize: 10.5,
                                              fontWeight: FontWeight.w900,
                                            ),
                                          ),
                                          style: TextButton.styleFrom(
                                            foregroundColor:
                                                const Color(0xFFF43F5E),
                                          ),
                                        ),
                                    ],
                                  ),
                                );
                              }),
                          ],
                        ),
                      ).animate().fadeIn(duration: 300.ms),
                      const SizedBox(height: 40),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}