import 'dart:ui';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/constants/app_config.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class FinanceAlumniDues extends ConsumerStatefulWidget {
  const FinanceAlumniDues({super.key});

  @override
  ConsumerState<FinanceAlumniDues> createState() => _FinanceAlumniDuesState();
}

class _FinanceAlumniDuesState extends ConsumerState<FinanceAlumniDues> {
  bool isInitialLoading = true;
  bool isRefreshing = false;

  String schoolName = 'School Administration';
  List<String> sessions = [];
  Map<String, dynamic> stats = {};
  List<dynamic> alumni = [];

  String searchQuery = '';
  String statusFilter = 'ALL'; // 'ALL' | 'PENDING' | 'CLEARED'
  String sessionFilter = 'ALL';

  final TextEditingController _searchController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _fetchAlumniList(hideLoader: false);
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _fetchAlumniList({bool hideLoader = true}) async {
    if (!hideLoader && mounted) setState(() => isInitialLoading = true);
    if (hideLoader && mounted) setState(() => isRefreshing = true);

    try {
      final res = await ApiClient.dio.get('/fees/alumni/list');
      final data = res.data ?? {};
      if (mounted) {
        setState(() {
          schoolName =
              (data['schoolName'] ?? 'School Administration').toString();
          sessions = List<String>.from(data['sessions'] ?? []);
          stats = Map<String, dynamic>.from(data['stats'] ?? {});
          alumni = List<dynamic>.from(data['alumni'] ?? []);
        });
      }
    } catch (e) {
      _showToast("Failed to load alumni fee records ❌", isError: true);
    } finally {
      if (mounted) {
        setState(() {
          isInitialLoading = false;
          isRefreshing = false;
        });
      }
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
                  fontWeight: FontWeight.w900,
                  fontStyle: FontStyle.italic,
                  fontSize: 12,
                ),
              ),
            ),
          ],
        ),
        backgroundColor:
            isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        margin: const EdgeInsets.all(20),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  String _fmtMoney(dynamic v) {
    final num n = v is num ? v : (num.tryParse(v?.toString() ?? '0') ?? 0);
    return "₹${NumberFormat('#,##0').format(n)}";
  }

  Future<void> _copyReminderMessage(Map<String, dynamic> stu) async {
    final phone = (stu['phone'] ?? '').toString().trim();
    final msg =
        "Dear Parent of ${stu['name']} (Ex-Class ${stu['lastGrade']}, Batch ${stu['graduatedSession']}),\n\n"
        "Greetings from $schoolName.\n"
        "There is a pending closing fee balance of ${_fmtMoney(stu['remainingDue'])} on your ward's account.\n\n"
        "Kindly clear the dues at the school accounts office to complete No-Dues / TC clearance. Ignore if already paid.";

    await Clipboard.setData(ClipboardData(text: msg));
    _showToast(
      phone.isNotEmpty
          ? "Reminder copied! Send on WhatsApp to $phone 📋"
          : "Reminder message copied to clipboard 📋",
    );
  }

  // ==================== COLLECT ALUMNI DUE BOTTOM SHEET ====================
  Future<void> _openCollectSheet(Map<String, dynamic> stu) async {
    final bool isDark = ref.read(themeProvider) == ThemeMode.dark;
    final Color sheetBg = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color inputBg =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardBorder =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        isDark ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final num remaining = (stu['remainingDue'] ?? 0) as num;
    final TextEditingController amtCtrl = TextEditingController(
      text: remaining == remaining.roundToDouble()
          ? remaining.toInt().toString()
          : remaining.toString(),
    );
    final TextEditingController remarksCtrl = TextEditingController(
      text:
          "Alumni TC / Pending Dues Clearance (${stu['graduatedSession'] ?? ''})",
    );

    String mode = 'Cash';
    bool collecting = false;

    final String? receiptId = await showModalBottomSheet<String?>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(sheetCtx).viewInsets.bottom,
              ),
              child: Container(
                padding: const EdgeInsets.fromLTRB(22, 14, 22, 26),
                decoration: BoxDecoration(
                  color: sheetBg,
                  borderRadius:
                      const BorderRadius.vertical(top: Radius.circular(36)),
                  border: Border(top: BorderSide(color: cardBorder, width: 1.5)),
                ),
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Center(
                        child: Container(
                          width: 48,
                          height: 5,
                          margin: const EdgeInsets.only(bottom: 16),
                          decoration: BoxDecoration(
                            color: cardBorder,
                            borderRadius: BorderRadius.circular(10),
                          ),
                        ),
                      ),
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  "Collect Alumni Due",
                                  style: TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                    fontStyle: FontStyle.italic,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  "${stu['name']} • Ex-Class ${stu['lastGrade']}",
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                    color: textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          GestureDetector(
                            onTap: () => Navigator.pop(sheetCtx, null),
                            child: Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: inputBg,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Icon(Icons.close_rounded,
                                  color: textSecondary, size: 20),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: isDark
                              ? const Color(0xFF4C0519)
                              : const Color(0xFFFFF1F2),
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(
                            color: isDark
                                ? const Color(0xFF881337)
                                : const Color(0xFFFFE4E6),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text(
                              "REMAINING BALANCE",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFFF43F5E),
                                letterSpacing: 1,
                              ),
                            ),
                            Text(
                              _fmtMoney(remaining),
                              style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFFF43F5E),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        "AMOUNT RECEIVED (₹) *",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: cardBorder),
                        ),
                        child: TextField(
                          controller: amtCtrl,
                          keyboardType: TextInputType.number,
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                          ),
                          decoration: const InputDecoration(
                            prefixText: "  ₹  ",
                            prefixStyle: TextStyle(
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF42A5F5),
                              fontSize: 16,
                            ),
                            border: InputBorder.none,
                            contentPadding: EdgeInsets.symmetric(
                              vertical: 14,
                              horizontal: 10,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      Text(
                        "PAYMENT MODE",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: ['Cash', 'Online'].map((m) {
                          final bool sel = mode == m;
                          return Expanded(
                            child: GestureDetector(
                              onTap: () => setSheetState(() => mode = m),
                              child: Container(
                                margin:
                                    const EdgeInsets.symmetric(horizontal: 4),
                                padding:
                                    const EdgeInsets.symmetric(vertical: 13),
                                decoration: BoxDecoration(
                                  color: sel
                                      ? const Color(0xFF42A5F5)
                                      : inputBg,
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: sel
                                        ? const Color(0xFF42A5F5)
                                        : cardBorder,
                                  ),
                                ),
                                child: Text(
                                  m.toUpperCase(),
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    color: sel ? Colors.white : textSecondary,
                                    letterSpacing: 1,
                                  ),
                                ),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 14),
                      Text(
                        "REMARKS / TC NOTE",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: cardBorder),
                        ),
                        child: TextField(
                          controller: remarksCtrl,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: textPrimary,
                          ),
                          decoration: const InputDecoration(
                            border: InputBorder.none,
                            contentPadding: EdgeInsets.all(14),
                          ),
                        ),
                      ),
                      const SizedBox(height: 22),
                      Row(
                        children: [
                          Expanded(
                            child: GestureDetector(
                              onTap: collecting
                                  ? null
                                  : () => Navigator.pop(sheetCtx, null),
                              child: Container(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 15),
                                decoration: BoxDecoration(
                                  color: inputBg,
                                  borderRadius: BorderRadius.circular(18),
                                  border: Border.all(color: cardBorder),
                                ),
                                child: Text(
                                  "CANCEL",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    color: textSecondary,
                                    letterSpacing: 1.1,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 2,
                            child: GestureDetector(
                              onTap: collecting
                                  ? null
                                  : () async {
                                      final double amt =
                                          double.tryParse(amtCtrl.text.trim()) ??
                                              0;
                                      if (amt <= 0) {
                                        _showToast(
                                          "Enter a valid ₹ amount! ⚠️",
                                          isError: true,
                                        );
                                        return;
                                      }
                                      if (amt > remaining) {
                                        _showToast(
                                          "Max collectible due is ${_fmtMoney(remaining)}! ⚠️",
                                          isError: true,
                                        );
                                        return;
                                      }
                                      setSheetState(() => collecting = true);
                                      try {
                                        final res = await ApiClient.dio.post(
                                          '/fees/alumni/collect-due',
                                          data: {
                                            'studentId': stu['studentId'],
                                            'amountPaid': amt,
                                            'paymentMode': mode,
                                            'remarks': remarksCtrl.text.trim(),
                                          },
                                        );
                                        final recId =
                                            res.data?['feeRecord']?['_id']
                                                ?.toString();
                                        _showToast(
                                          res.data?['message'] ??
                                              'Alumni due collected! ✅',
                                        );
                                        if (sheetCtx.mounted) {
                                          Navigator.pop(
                                              sheetCtx, recId ?? 'DONE');
                                        }
                                      } catch (e) {
                                        setSheetState(() => collecting = false);
                                        String err = "Collection failed ❌";
                                        if (e is DioException) {
                                          err = e.response?.data?['message'] ??
                                              err;
                                        }
                                        _showToast(err, isError: true);
                                      }
                                    },
                              child: Container(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 15),
                                decoration: BoxDecoration(
                                  gradient: const LinearGradient(
                                    colors: [
                                      Color(0xFF42A5F5),
                                      Color(0xFF2563EB),
                                    ],
                                  ),
                                  borderRadius: BorderRadius.circular(18),
                                ),
                                child: collecting
                                    ? const Center(
                                        child: SizedBox(
                                          width: 17,
                                          height: 17,
                                          child: CircularProgressIndicator(
                                            color: Colors.white,
                                            strokeWidth: 2.4,
                                          ),
                                        ),
                                      )
                                    : const Text(
                                        "CONFIRM & ISSUE RECEIPT",
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white,
                                          letterSpacing: 1,
                                        ),
                                      ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );

    amtCtrl.dispose();
    remarksCtrl.dispose();

    if (receiptId != null && mounted) {
      await _fetchAlumniList(hideLoader: true);
      if (receiptId != 'DONE' && mounted) {
        context.push('/finance/receipt/$receiptId');
      }
    }
  }

  // ==================== CENTERED BLURRED WAIVE MODAL ====================
  void _showWaiveModal(Map<String, dynamic> stu) {
    final bool isDark = ref.read(themeProvider) == ThemeMode.dark;
    final TextEditingController reasonCtrl = TextEditingController();
    bool waiving = false;

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'WaiveAlumniDue',
      transitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (dialogCtx, _, __) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return Scaffold(
              backgroundColor: Colors.transparent,
              body: Stack(
                children: [
                  GestureDetector(
                    onTap: () {
                      if (!waiving) Navigator.pop(dialogCtx);
                    },
                    child: BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
                      child: Container(
                        color: Colors.black.withValues(alpha: 0.65),
                      ),
                    ),
                  ),
                  Center(
                    child: Container(
                      width: MediaQuery.of(context).size.width * 0.86,
                      padding: const EdgeInsets.all(26),
                      decoration: BoxDecoration(
                        color: isDark ? const Color(0xFF1E293B) : Colors.white,
                        borderRadius: BorderRadius.circular(36),
                        border: Border.all(
                          color: isDark
                              ? const Color(0xFF881337)
                              : const Color(0xFFFFE4E6),
                          width: 1.5,
                        ),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 68,
                            height: 68,
                            decoration: BoxDecoration(
                              color: isDark
                                  ? const Color(0xFF4C0519)
                                  : const Color(0xFFFFF1F2),
                              shape: BoxShape.circle,
                            ),
                            child: const Icon(
                              Icons.block_rounded,
                              color: Color(0xFFF43F5E),
                              size: 32,
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            "WAIVE PENDING DUE?",
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w900,
                              color: isDark
                                  ? const Color(0xFFF8FAFC)
                                  : const Color(0xFF1E293B),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            "Mark ${stu['name']} as No-Dues Cleared by waiving remaining ${_fmtMoney(stu['remainingDue'])}?",
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              height: 1.45,
                              color: isDark
                                  ? const Color(0xFF94A3B8)
                                  : const Color(0xFF64748B),
                            ),
                          ),
                          const SizedBox(height: 14),
                          Container(
                            decoration: BoxDecoration(
                              color: isDark
                                  ? const Color(0xFF0F172A)
                                  : const Color(0xFFF8FAFC),
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(
                                color: isDark
                                    ? const Color(0xFF334155)
                                    : const Color(0xFFE2E8F0),
                              ),
                            ),
                            child: TextField(
                              controller: reasonCtrl,
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.bold,
                                color: isDark
                                    ? Colors.white
                                    : const Color(0xFF1E293B),
                              ),
                              decoration: InputDecoration(
                                hintText:
                                    "Reason (e.g. Approved by Principal for TC)",
                                hintStyle: TextStyle(
                                  fontSize: 11,
                                  color: isDark
                                      ? const Color(0xFF64748B)
                                      : const Color(0xFF94A3B8),
                                ),
                                border: InputBorder.none,
                                contentPadding: const EdgeInsets.all(14),
                              ),
                            ),
                          ),
                          const SizedBox(height: 22),
                          Row(
                            children: [
                              Expanded(
                                child: GestureDetector(
                                  onTap: waiving
                                      ? null
                                      : () => Navigator.pop(dialogCtx),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 14,
                                    ),
                                    decoration: BoxDecoration(
                                      color: isDark
                                          ? const Color(0xFF0F172A)
                                          : const Color(0xFFF1F5F9),
                                      borderRadius: BorderRadius.circular(16),
                                    ),
                                    child: Text(
                                      "CANCEL",
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w900,
                                        color: isDark
                                            ? Colors.white70
                                            : const Color(0xFF475569),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: GestureDetector(
                                  onTap: waiving
                                      ? null
                                      : () async {
                                          setModalState(() => waiving = true);
                                          try {
                                            final res =
                                                await ApiClient.dio.post(
                                              '/fees/alumni/waive-due',
                                              data: {
                                                'studentId': stu['studentId'],
                                                'reason':
                                                    reasonCtrl.text.trim(),
                                              },
                                            );
                                            if (dialogCtx.mounted) {
                                              Navigator.pop(dialogCtx);
                                            }
                                            _showToast(
                                              res.data?['message'] ??
                                                  'Remaining due waived! ✅',
                                            );
                                            _fetchAlumniList(hideLoader: true);
                                          } catch (e) {
                                            setModalState(
                                                () => waiving = false);
                                            String err = "Failed to waive ❌";
                                            if (e is DioException) {
                                              err = e.response?.data?['message'] ??
                                                  err;
                                            }
                                            _showToast(err, isError: true);
                                          }
                                        },
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 14,
                                    ),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF43F5E),
                                      borderRadius: BorderRadius.circular(16),
                                    ),
                                    child: waiving
                                        ? const Center(
                                            child: SizedBox(
                                              width: 16,
                                              height: 16,
                                              child: CircularProgressIndicator(
                                                color: Colors.white,
                                                strokeWidth: 2.3,
                                              ),
                                            ),
                                          )
                                        : const Text(
                                            "YES, WAIVE",
                                            textAlign: TextAlign.center,
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
                                          ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ).animate().scale(
                          duration: 240.ms,
                          curve: Curves.easeOutBack,
                        ),
                  ),
                ],
              ),
            );
          },
        );
      },
    ).then((_) => reasonCtrl.dispose());
  }

  // ==================== FULL PAYMENT HISTORY BOTTOM SHEET ====================
  Future<void> _openHistorySheet(Map<String, dynamic> stu) async {
    final bool isDark = ref.read(themeProvider) == ThemeMode.dark;
    final Color sheetBg = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color inputBg =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardBorder =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        isDark ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    bool loadingHist = true;
    List<dynamic> payments = [];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            if (loadingHist) {
              ApiClient.dio
                  .get('/fees/alumni/history/${stu['studentId']}')
                  .then((res) {
                if (sheetCtx.mounted) {
                  setSheetState(() {
                    payments = List<dynamic>.from(res.data?['payments'] ?? []);
                    loadingHist = false;
                  });
                }
              }).catchError((_) {
                if (sheetCtx.mounted) {
                  setSheetState(() => loadingHist = false);
                }
              });
            }

            return Container(
              height: MediaQuery.of(context).size.height * 0.72,
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
              decoration: BoxDecoration(
                color: sheetBg,
                borderRadius:
                    const BorderRadius.vertical(top: Radius.circular(36)),
                border: Border(top: BorderSide(color: cardBorder, width: 1.5)),
              ),
              child: Column(
                children: [
                  Container(
                    width: 48,
                    height: 5,
                    margin: const EdgeInsets.only(bottom: 14),
                    decoration: BoxDecoration(
                      color: cardBorder,
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "${stu['name']} — Fee Ledger",
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w900,
                                color: textPrimary,
                                fontStyle: FontStyle.italic,
                              ),
                            ),
                            Text(
                              "Ex-Class ${stu['lastGrade']} • Batch ${stu['graduatedSession']}",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      GestureDetector(
                        onTap: () => Navigator.pop(sheetCtx),
                        child: Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: inputBg,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Icon(Icons.close_rounded,
                              color: textSecondary, size: 20),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Divider(height: 1, color: cardBorder),
                  const SizedBox(height: 12),
                  Expanded(
                    child: loadingHist
                        ? const Center(
                            child: CircularProgressIndicator(
                              color: Color(0xFF42A5F5),
                            ),
                          )
                        : payments.isEmpty
                            ? Center(
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(Icons.history_toggle_off_rounded,
                                        size: 40,
                                        color: textSecondary
                                            .withValues(alpha: 0.4)),
                                    const SizedBox(height: 10),
                                    Text(
                                      "NO VERIFIED PAYMENTS LOGGED",
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w900,
                                        color: textSecondary,
                                        letterSpacing: 1.3,
                                      ),
                                    ),
                                  ],
                                ),
                              )
                            : ListView.builder(
                                itemCount: payments.length,
                                itemBuilder: (context, idx) {
                                  final p = payments[idx];
                                  final dt = DateTime.tryParse(
                                    (p['date'] ?? '').toString(),
                                  );
                                  final dateStr = dt != null
                                      ? DateFormat('dd MMM yyyy').format(dt)
                                      : 'N/A';

                                  return GestureDetector(
                                    onTap: () {
                                      Navigator.pop(sheetCtx);
                                      context.push(
                                          '/finance/receipt/${p['_id']}');
                                    },
                                    child: Container(
                                      margin: const EdgeInsets.only(bottom: 10),
                                      padding: const EdgeInsets.all(14),
                                      decoration: BoxDecoration(
                                        color: inputBg,
                                        borderRadius: BorderRadius.circular(20),
                                        border: Border.all(color: cardBorder),
                                      ),
                                      child: Row(
                                        children: [
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Wrap(
                                                  spacing: 6,
                                                  runSpacing: 4,
                                                  crossAxisAlignment:
                                                      WrapCrossAlignment.center,
                                                  children: [
                                                    Text(
                                                      (p['feeCategory'] ??
                                                              'General Fee')
                                                          .toString(),
                                                      style: TextStyle(
                                                        fontSize: 12,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color: textPrimary,
                                                      ),
                                                    ),
                                                    Container(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                        horizontal: 6,
                                                        vertical: 2,
                                                      ),
                                                      decoration: BoxDecoration(
                                                        color: const Color(
                                                                0xFF42A5F5)
                                                            .withValues(
                                                                alpha: 0.14),
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(6),
                                                      ),
                                                      child: Text(
                                                        (p['session'] ?? '')
                                                            .toString(),
                                                        style: const TextStyle(
                                                          fontSize: 8.5,
                                                          fontWeight:
                                                              FontWeight.w900,
                                                          color:
                                                              Color(0xFF42A5F5),
                                                        ),
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                                const SizedBox(height: 4),
                                                Text(
                                                  "$dateStr • ${(p['paymentMode'] ?? 'Cash').toString().toUpperCase()}",
                                                  style: TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.bold,
                                                    color: textSecondary,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                          Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.end,
                                            children: [
                                              Text(
                                                "+${_fmtMoney(p['amountPaid'])}",
                                                style: const TextStyle(
                                                  fontSize: 14,
                                                  fontWeight: FontWeight.w900,
                                                  color: Color(0xFF10B981),
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              const Text(
                                                "RECEIPT →",
                                                style: TextStyle(
                                                  fontSize: 8.5,
                                                  fontWeight: FontWeight.w900,
                                                  color: Color(0xFF42A5F5),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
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
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading) return const CustomLoader();

    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color inputBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final List<dynamic> filteredList = alumni.where((stu) {
      final bool matchStatus =
          statusFilter == 'ALL' || stu['clearanceStatus'] == statusFilter;
      final bool matchSession =
          sessionFilter == 'ALL' || stu['graduatedSession'] == sessionFilter;
      final q = searchQuery.toLowerCase().trim();
      if (q.isEmpty) return matchStatus && matchSession;
      return matchStatus &&
          matchSession &&
          ((stu['name'] ?? '').toString().toLowerCase().contains(q) ||
              (stu['lastGrade'] ?? '').toString().toLowerCase().contains(q) ||
              (stu['lastEnrollmentNo'] ?? '')
                  .toString()
                  .toLowerCase()
                  .contains(q) ||
              (stu['phone'] ?? '').toString().toLowerCase().contains(q));
    }).toList();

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
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        color: bgColor,
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: RefreshIndicator(
            color: const Color(0xFF42A5F5),
            backgroundColor: cardColor,
            onRefresh: () => _fetchAlumniList(hideLoader: true),
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(
                parent: ClampingScrollPhysics(),
              ),
              slivers: [
                SliverToBoxAdapter(
                  child: Column(
                    children: [
                      // ==================== CURVED BLUE HEADER ====================
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.only(
                          top: 56,
                          bottom: 72,
                          left: 20,
                          right: 20,
                        ),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            colors: isDarkMode
                                ? [
                                    const Color(0xFF1E3A8A),
                                    const Color(0xFF3B82F6),
                                  ]
                                : [
                                    const Color(0xFF64B5F6),
                                    const Color(0xFF42A5F5),
                                  ],
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                          ),
                          borderRadius: const BorderRadius.vertical(
                            bottom: Radius.circular(48),
                          ),
                          boxShadow: const [
                            BoxShadow(
                              color: Colors.black12,
                              blurRadius: 15,
                              offset: Offset(0, 8),
                            ),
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
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3),
                                  ),
                                ),
                                child: const Icon(
                                  Icons.arrow_back,
                                  color: Colors.white,
                                  size: 22,
                                ),
                              ),
                            ),
                            Expanded(
                              child: Column(
                                children: [
                                  const Text(
                                    "Alumni Dues",
                                    style: TextStyle(
                                      fontSize: 25,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                      letterSpacing: -0.5,
                                    ),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    "TC CLEARANCE & DUES RECOVERY",
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 9,
                                      fontWeight: FontWeight.w900,
                                      color:
                                          Colors.white.withValues(alpha: 0.88),
                                      letterSpacing: 1.5,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            GestureDetector(
                              onTap: isRefreshing
                                  ? null
                                  : () => _fetchAlumniList(hideLoader: true),
                              child: Container(
                                padding: const EdgeInsets.all(11),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.2),
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3),
                                  ),
                                ),
                                child: isRefreshing
                                    ? const SizedBox(
                                        width: 22,
                                        height: 22,
                                        child: CircularProgressIndicator(
                                          color: Colors.white,
                                          strokeWidth: 2.2,
                                        ),
                                      )
                                    : const Icon(
                                        Icons.refresh_rounded,
                                        color: Colors.white,
                                        size: 22,
                                      ),
                              ),
                            ),
                          ],
                        ),
                      ).animate().slideY(begin: -0.15, duration: 400.ms),

                      // ==================== BODY CONTENT ====================
                      Transform.translate(
                        offset: const Offset(0, -38),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              // 1. 2x2 KPI GRID
                              GridView.count(
                                padding: EdgeInsets.zero,
                                shrinkWrap: true,
                                physics: const NeverScrollableScrollPhysics(),
                                crossAxisCount: 2,
                                crossAxisSpacing: 12,
                                mainAxisSpacing: 12,
                                childAspectRatio: 1.7,
                                children: [
                                  _buildKpiCard(
                                    title: "TOTAL ALUMNI / LEFT",
                                    value: "${stats['totalAlumni'] ?? 0}",
                                    icon: Icons.school_rounded,
                                    accent: const Color(0xFF42A5F5),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "PENDING ALUMNI DUES",
                                    value: _fmtMoney(
                                        stats['totalPendingAmount']),
                                    icon: Icons.warning_amber_rounded,
                                    accent: const Color(0xFFF43F5E),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "RECOVERED POST-GRAD",
                                    value: _fmtMoney(
                                        stats['totalRecoveredAmount']),
                                    icon: Icons.account_balance_wallet_rounded,
                                    accent: const Color(0xFF10B981),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "NO-DUES / TC READY",
                                    value:
                                        "${stats['clearedCount'] ?? 0} / ${stats['totalAlumni'] ?? 0}",
                                    icon: Icons.verified_rounded,
                                    accent: const Color(0xFF6366F1),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                ],
                              ).animate().fadeIn().slideY(begin: 0.08),

                              const SizedBox(height: 16),

                              // 2. SEARCH BAR
                              Container(
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(22),
                                  border: Border.all(color: cardBorder),
                                ),
                                child: TextField(
                                  controller: _searchController,
                                  onChanged: (v) =>
                                      setState(() => searchQuery = v),
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.bold,
                                    color: textColorPrimary,
                                  ),
                                  decoration: InputDecoration(
                                    prefixIcon: Icon(Icons.search_rounded,
                                        color: textColorSecondary, size: 20),
                                    suffixIcon: searchQuery.isNotEmpty
                                        ? GestureDetector(
                                            onTap: () {
                                              _searchController.clear();
                                              setState(() => searchQuery = '');
                                            },
                                            child: Icon(Icons.close_rounded,
                                                color: textColorSecondary,
                                                size: 18),
                                          )
                                        : null,
                                    hintText:
                                        "Search alumni name, class, ID or phone...",
                                    hintStyle: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                      color: textColorSecondary,
                                    ),
                                    border: InputBorder.none,
                                    contentPadding: const EdgeInsets.symmetric(
                                      vertical: 15,
                                    ),
                                  ),
                                ),
                              ),

                              const SizedBox(height: 12),

                              // 3. STATUS FILTER PILLS
                              Row(
                                children: [
                                  _statusChip(
                                    id: 'ALL',
                                    label: 'ALL (${stats['totalAlumni'] ?? 0})',
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  const SizedBox(width: 8),
                                  _statusChip(
                                    id: 'PENDING',
                                    label:
                                        'PENDING (${stats['pendingCount'] ?? 0})',
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  const SizedBox(width: 8),
                                  _statusChip(
                                    id: 'CLEARED',
                                    label:
                                        'CLEARED (${stats['clearedCount'] ?? 0})',
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                ],
                              ),

                              // 4. BATCH FILTER CHIPS (If multiple sessions exist)
                              if (sessions.isNotEmpty) ...[
                                const SizedBox(height: 10),
                                SizedBox(
                                  height: 34,
                                  child: ListView(
                                    scrollDirection: Axis.horizontal,
                                    children: ['ALL', ...sessions].map((sess) {
                                      final bool sel = sessionFilter == sess;
                                      return GestureDetector(
                                        onTap: () => setState(
                                            () => sessionFilter = sess),
                                        child: Container(
                                          margin:
                                              const EdgeInsets.only(right: 8),
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 12,
                                            vertical: 6,
                                          ),
                                          decoration: BoxDecoration(
                                            color: sel
                                                ? const Color(0xFF6366F1)
                                                : cardColor,
                                            borderRadius:
                                                BorderRadius.circular(12),
                                            border: Border.all(
                                              color: sel
                                                  ? const Color(0xFF6366F1)
                                                  : cardBorder,
                                            ),
                                          ),
                                          child: Center(
                                            child: Text(
                                              sess == 'ALL'
                                                  ? 'ALL BATCHES'
                                                  : 'BATCH $sess',
                                              style: TextStyle(
                                                fontSize: 9.5,
                                                fontWeight: FontWeight.w900,
                                                color: sel
                                                    ? Colors.white
                                                    : textColorSecondary,
                                                letterSpacing: 0.7,
                                              ),
                                            ),
                                          ),
                                        ),
                                      );
                                    }).toList(),
                                  ),
                                ),
                              ],

                              const SizedBox(height: 18),

                              // 5. ALUMNI CARDS OR EMPTY STATE
                              if (filteredList.isEmpty)
                                Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 48,
                                    horizontal: 24,
                                  ),
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(32),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Column(
                                    children: [
                                      Icon(
                                        Icons.school_rounded,
                                        size: 48,
                                        color: const Color(0xFF42A5F5)
                                            .withValues(alpha: 0.35),
                                      ),
                                      const SizedBox(height: 12),
                                      Text(
                                        "No Matching Alumni Records",
                                        style: TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w900,
                                          color: textColorPrimary,
                                          fontStyle: FontStyle.italic,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        "Graduated / Left students and their closing fee balances will appear here automatically.",
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w600,
                                          color: textColorSecondary,
                                        ),
                                      ),
                                    ],
                                  ),
                                )
                              else
                                ...filteredList.map((raw) {
                                  final stu = Map<String, dynamic>.from(raw);
                                  return _buildAlumniCard(
                                    stu: stu,
                                    isDarkMode: isDarkMode,
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    inputBg: inputBg,
                                    textPrimary: textColorPrimary,
                                    textSecondary: textColorSecondary,
                                  );
                                }),

                              const SizedBox(height: 50),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _statusChip({
    required String id,
    required String label,
    required Color cardColor,
    required Color cardBorder,
    required Color textSecondary,
  }) {
    final bool selected = statusFilter == id;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => statusFilter = id),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(
            color: selected ? const Color(0xFF42A5F5) : cardColor,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: selected ? const Color(0xFF42A5F5) : cardBorder,
            ),
          ),
          child: Text(
            label,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 9.5,
              fontWeight: FontWeight.w900,
              color: selected ? Colors.white : textSecondary,
              letterSpacing: 0.6,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildKpiCard({
    required String title,
    required String value,
    required IconData icon,
    required Color accent,
    required Color cardColor,
    required Color cardBorder,
    required Color textSecondary,
  }) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: cardBorder),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 3)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Icon(icon, color: accent, size: 16),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 8.5,
                    fontWeight: FontWeight.w900,
                    color: textSecondary,
                    letterSpacing: 0.7,
                  ),
                ),
              ),
            ],
          ),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w900,
              color: accent,
              fontStyle: FontStyle.italic,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAlumniCard({
    required Map<String, dynamic> stu,
    required bool isDarkMode,
    required Color cardColor,
    required Color cardBorder,
    required Color inputBg,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final num remaining = (stu['remainingDue'] ?? 0) as num;
    final num closing = (stu['totalClosingDue'] ?? 0) as num;
    final num recovered = (stu['totalRecovered'] ?? 0) as num;
    final num waived = (stu['totalWaived'] ?? 0) as num;
    final bool isPending = remaining > 0;

    final String rawAvatar = (stu['avatar'] ?? '').toString();
    final String avatarUrl = rawAvatar.startsWith('http')
        ? rawAvatar
        : AppConfig.getAbsoluteUrl(rawAvatar);

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(
          color: isPending
              ? const Color(0xFFF43F5E).withValues(alpha: 0.45)
              : cardBorder,
        ),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 3)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Top Identity Row
          Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: Image.network(
                  avatarUrl,
                  width: 44,
                  height: 44,
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => Container(
                    width: 44,
                    height: 44,
                    color: inputBg,
                    child: Icon(Icons.person_rounded,
                        color: textSecondary, size: 22),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      (stu['name'] ?? 'Unknown').toString(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                        fontStyle: FontStyle.italic,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      "Ex-Class ${stu['lastGrade'] ?? 'N/A'} • Batch ${stu['graduatedSession'] ?? ''}",
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.bold,
                        color: textSecondary,
                      ),
                    ),
                    Text(
                      "ID: ${stu['lastEnrollmentNo'] ?? 'N/A'}",
                      style: TextStyle(
                        fontSize: 9,
                        fontWeight: FontWeight.bold,
                        color: textSecondary.withValues(alpha: 0.8),
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: isPending
                      ? const Color(0xFFF43F5E).withValues(alpha: 0.14)
                      : const Color(0xFF10B981).withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  isPending ? "TC HOLD" : "NO-DUES ✓",
                  style: TextStyle(
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                    color: isPending
                        ? const Color(0xFFF43F5E)
                        : const Color(0xFF10B981),
                    letterSpacing: 0.7,
                  ),
                ),
              ),
            ],
          ),

          const SizedBox(height: 14),

          // 3-Column Metrics Row
          Row(
            children: [
              _miniMetric(
                label: "CLOSING",
                value: _fmtMoney(closing),
                color: textPrimary,
                bg: inputBg,
                border: cardBorder,
              ),
              const SizedBox(width: 8),
              _miniMetric(
                label: "RECOVERED",
                value: _fmtMoney(recovered),
                color: const Color(0xFF10B981),
                bg: const Color(0xFF10B981)
                    .withValues(alpha: isDarkMode ? 0.12 : 0.08),
                border: const Color(0xFF10B981).withValues(alpha: 0.25),
              ),
              const SizedBox(width: 8),
              _miniMetric(
                label: "REMAINING",
                value: _fmtMoney(remaining),
                color: isPending
                    ? const Color(0xFFF43F5E)
                    : const Color(0xFF10B981),
                bg: (isPending
                        ? const Color(0xFFF43F5E)
                        : const Color(0xFF10B981))
                    .withValues(alpha: isDarkMode ? 0.14 : 0.08),
                border: (isPending
                        ? const Color(0xFFF43F5E)
                        : const Color(0xFF10B981))
                    .withValues(alpha: 0.28),
              ),
            ],
          ),

          // Component Breakdown Pills
          if (closing > 0) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                if ((stu['closingAcademicDue'] ?? 0) > 0)
                  _tinyTag(
                    "Acad: ${_fmtMoney(stu['closingAcademicDue'])}",
                    const Color(0xFF42A5F5),
                    isDarkMode,
                  ),
                if ((stu['closingExtraDue'] ?? 0) > 0)
                  _tinyTag(
                    "Fines: ${_fmtMoney(stu['closingExtraDue'])}",
                    const Color(0xFF6366F1),
                    isDarkMode,
                  ),
                if ((stu['closingTransportDue'] ?? 0) > 0)
                  _tinyTag(
                    "Bus: ${_fmtMoney(stu['closingTransportDue'])}",
                    const Color(0xFFF59E0B),
                    isDarkMode,
                  ),
                if (waived > 0)
                  _tinyTag(
                    "Waived: ${_fmtMoney(waived)}",
                    textSecondary,
                    isDarkMode,
                  ),
              ],
            ),
          ],

          if ((stu['waiveReason'] ?? '').toString().trim().isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
              decoration: BoxDecoration(
                color: inputBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: cardBorder),
              ),
              child: Text(
                "Waive Note: ${stu['waiveReason']}",
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w600,
                  color: textSecondary,
                ),
              ),
            ),
          ],

          const SizedBox(height: 14),

          // Action Buttons
          if (isPending) ...[
            Row(
              children: [
                Expanded(
                  flex: 2,
                  child: GestureDetector(
                    onTap: () => _openCollectSheet(stu),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFF42A5F5), Color(0xFF2563EB)],
                        ),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: const Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.currency_rupee_rounded,
                              color: Colors.white, size: 15),
                          SizedBox(width: 4),
                          Text(
                            "COLLECT DUE",
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w900,
                              color: Colors.white,
                              letterSpacing: 0.8,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                GestureDetector(
                  onTap: () => _copyReminderMessage(stu),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981).withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Icon(Icons.copy_rounded,
                        color: Color(0xFF10B981), size: 17),
                  ),
                ),
                const SizedBox(width: 8),
                GestureDetector(
                  onTap: () => _showWaiveModal(stu),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF43F5E).withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Icon(Icons.block_rounded,
                        color: Color(0xFFF43F5E), size: 17),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
          ],

          GestureDetector(
            onTap: () => _openHistorySheet(stu),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 11),
              decoration: BoxDecoration(
                color: inputBg,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: cardBorder),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.history_rounded, color: textSecondary, size: 15),
                  const SizedBox(width: 6),
                  Text(
                    "FEE HISTORY & RECEIPTS",
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      color: textSecondary,
                      letterSpacing: 0.8,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    ).animate().fadeIn(duration: 260.ms).slideY(begin: 0.05);
  }

  Widget _miniMetric({
    required String label,
    required String value,
    required Color color,
    required Color bg,
    required Color border,
  }) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: TextStyle(
                fontSize: 8,
                fontWeight: FontWeight.w900,
                color: color.withValues(alpha: 0.75),
                letterSpacing: 0.7,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w900,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _tinyTag(String text, Color color, bool isDark) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: isDark ? 0.18 : 0.1),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        text.toUpperCase(),
        style: TextStyle(
          fontSize: 8.5,
          fontWeight: FontWeight.w900,
          color: color,
        ),
      ),
    );
  }
}