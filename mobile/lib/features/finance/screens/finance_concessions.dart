import 'dart:ui';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

const List<String> _kConcessionCategories = [
  'Scholarship',
  'Sibling Discount',
  'Staff Ward',
  'Financial Aid',
  'Merit Award',
  'Custom Negotiated',
  'Other',
];

const List<Map<String, String>> _kConcessionModes = [
  {'id': 'NONE', 'label': 'Standard'},
  {'id': 'PERCENTAGE', 'label': '% Off'},
  {'id': 'FIXED_DISCOUNT', 'label': '₹ Off'},
  {'id': 'CUSTOM_AMOUNT', 'label': 'Exact ₹'},
];

Map<String, double> _calcLiveFee(num base, String mode, String rawVal) {
  final double b = base.toDouble() < 0 ? 0 : base.toDouble();
  if (mode == 'NONE') return {'final': b, 'saved': 0};
  final double v = (double.tryParse(rawVal) ?? 0) < 0
      ? 0
      : (double.tryParse(rawVal) ?? 0);

  double finalAmt = b;
  if (mode == 'PERCENTAGE') {
    final double clamped = v > 100 ? 100 : v;
    finalAmt = (b - (b * clamped) / 100).roundToDouble();
  } else if (mode == 'FIXED_DISCOUNT') {
    finalAmt = b - v;
  } else if (mode == 'CUSTOM_AMOUNT') {
    finalAmt = v;
  }
  if (finalAmt < 0) finalAmt = 0;
  final double saved = (b - finalAmt) > 0 ? (b - finalAmt) : 0;
  return {'final': finalAmt, 'saved': saved};
}

class FinanceConcessions extends ConsumerStatefulWidget {
  final String? initialStudentId;
  const FinanceConcessions({super.key, this.initialStudentId});

  @override
  ConsumerState<FinanceConcessions> createState() => _FinanceConcessionsState();
}

class _FinanceConcessionsState extends ConsumerState<FinanceConcessions> {
  bool isInitialLoading = true;
  bool isRefreshing = false;

  String session = '';
  Map<String, dynamic> stats = {};
  List<dynamic> concessions = [];
  List<String> classes = [];

  String searchQuery = '';
  String categoryFilter = 'ALL';
  bool _handledInitialStudent = false;

  final TextEditingController _searchController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _initLoad();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<String> _sortGrades(List<dynamic> raw) {
    int getWeight(String grade) {
      final s = grade.toUpperCase().trim();
      if (s.contains('NUR')) return -3;
      if (s.contains('LKG')) return -2;
      if (s.contains('UKG')) return -1;
      if (s.contains('PREP')) return 0;
      final m = RegExp(r'\d+').firstMatch(s);
      return m != null ? int.parse(m.group(0)!) : 999;
    }

    final list = raw.map((e) => e.toString()).toList();
    list.sort((a, b) {
      final wa = getWeight(a);
      final wb = getWeight(b);
      if (wa != wb) return wa.compareTo(wb);
      return a.compareTo(b);
    });
    return list;
  }

  Future<void> _initLoad() async {
    await Future.wait([
      _fetchConcessionsList(hideLoader: false),
      _fetchClasses(),
    ]);

    if (mounted &&
        !_handledInitialStudent &&
        widget.initialStudentId != null &&
        widget.initialStudentId!.isNotEmpty) {
      _handledInitialStudent = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _openConcessionSheet(existingStudentId: widget.initialStudentId);
        }
      });
    }
  }

  Future<void> _fetchConcessionsList({bool hideLoader = true}) async {
    if (!hideLoader && mounted) setState(() => isInitialLoading = true);
    if (hideLoader && mounted) setState(() => isRefreshing = true);

    try {
      final res = await ApiClient.dio.get('/fees/concessions/list');
      final data = res.data ?? {};
      if (mounted) {
        setState(() {
          session = (data['session'] ?? '').toString();
          stats = Map<String, dynamic>.from(data['stats'] ?? {});
          concessions = List<dynamic>.from(data['concessions'] ?? []);
        });
      }
    } catch (e) {
      _showToast("Failed to load concessions list ❌", isError: true);
    } finally {
      if (mounted) {
        setState(() {
          isInitialLoading = false;
          isRefreshing = false;
        });
      }
    }
  }

  Future<void> _fetchClasses() async {
    try {
      final res = await ApiClient.dio.get('/fees/concessions/classes');
      if (mounted && res.data is List) {
        setState(() => classes = _sortGrades(res.data));
      }
    } catch (_) {}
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

  Future<void> _openConcessionSheet({String? existingStudentId}) async {
    final bool? saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _ConcessionFormSheet(
        classes: classes,
        existingStudentId: existingStudentId,
        onShowToast: _showToast,
      ),
    );

    if (saved == true && mounted) {
      _fetchConcessionsList(hideLoader: true);
    }
  }

  // 🔥 CENTERED BLURRED REVOKE CONFIRMATION MODAL 🔥
  void _showRevokeModal(Map<String, dynamic> item) {
    final bool isDark = ref.read(themeProvider) == ThemeMode.dark;
    bool revoking = false;

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'RevokeDiscount',
      transitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (dialogCtx, _, __) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            final stuName =
                (item['student']?['name'] ?? 'Student').toString();
            final stuGrade = (item['student']?['grade'] ?? '').toString();
            final catName = (item['category'] ?? 'Discount').toString();

            return Scaffold(
              backgroundColor: Colors.transparent,
              body: Stack(
                children: [
                  GestureDetector(
                    onTap: () {
                      if (!revoking) Navigator.pop(dialogCtx);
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
                      padding: const EdgeInsets.all(28),
                      decoration: BoxDecoration(
                        color: isDark ? const Color(0xFF1E293B) : Colors.white,
                        borderRadius: BorderRadius.circular(36),
                        border: Border.all(
                          color: isDark
                              ? const Color(0xFF881337)
                              : const Color(0xFFFFE4E6),
                          width: 1.5,
                        ),
                        boxShadow: const [
                          BoxShadow(
                            color: Colors.black38,
                            blurRadius: 30,
                            offset: Offset(0, 14),
                          ),
                        ],
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 72,
                            height: 72,
                            decoration: BoxDecoration(
                              color: isDark
                                  ? const Color(0xFF4C0519)
                                  : const Color(0xFFFFF1F2),
                              shape: BoxShape.circle,
                            ),
                            child: const Icon(
                              Icons.delete_outline_rounded,
                              color: Color(0xFFF43F5E),
                              size: 34,
                            ),
                          ),
                          const SizedBox(height: 18),
                          Text(
                            "REVOKE DISCOUNT?",
                            style: TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w900,
                              color: isDark
                                  ? const Color(0xFFF8FAFC)
                                  : const Color(0xFF1E293B),
                              letterSpacing: 0.5,
                            ),
                          ),
                          const SizedBox(height: 10),
                          RichText(
                            textAlign: TextAlign.center,
                            text: TextSpan(
                              style: TextStyle(
                                fontSize: 13,
                                height: 1.5,
                                fontWeight: FontWeight.w600,
                                color: isDark
                                    ? const Color(0xFF94A3B8)
                                    : const Color(0xFF64748B),
                              ),
                              children: [
                                const TextSpan(text: "Remove "),
                                TextSpan(
                                  text: catName,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w900,
                                    color: Color(0xFFF43F5E),
                                  ),
                                ),
                                const TextSpan(text: " for "),
                                TextSpan(
                                  text: stuName,
                                  style: TextStyle(
                                    fontWeight: FontWeight.w900,
                                    color: isDark
                                        ? Colors.white
                                        : const Color(0xFF1E293B),
                                  ),
                                ),
                                if (stuGrade.isNotEmpty)
                                  TextSpan(text: " (Class $stuGrade)"),
                                const TextSpan(text: "?"),
                              ],
                            ),
                          ),
                          const SizedBox(height: 14),
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(12),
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
                            child: Text(
                              "Student will immediately return to the standard class fee structure.",
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: isDark
                                    ? const Color(0xFF94A3B8)
                                    : const Color(0xFF64748B),
                              ),
                            ),
                          ),
                          const SizedBox(height: 24),
                          Row(
                            children: [
                              Expanded(
                                child: GestureDetector(
                                  onTap: revoking
                                      ? null
                                      : () => Navigator.pop(dialogCtx),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 15),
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
                                            : const Color(0xFF475569),
                                        letterSpacing: 1.2,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: GestureDetector(
                                  onTap: revoking
                                      ? null
                                      : () async {
                                          setModalState(() => revoking = true);
                                          try {
                                            final res = await ApiClient.dio.delete(
                                              '/fees/concessions/${item['_id']}',
                                            );
                                            if (dialogCtx.mounted) {
                                              Navigator.pop(dialogCtx);
                                            }
                                            _showToast(
                                              res.data?['message'] ??
                                                  'Concession revoked 🔄',
                                            );
                                            _fetchConcessionsList(
                                                hideLoader: true);
                                          } catch (e) {
                                            setModalState(
                                                () => revoking = false);
                                            String err =
                                                "Failed to revoke concession ❌";
                                            if (e is DioException) {
                                              err = e.response?.data?['message'] ??
                                                  err;
                                            }
                                            _showToast(err, isError: true);
                                          }
                                        },
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 15),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF43F5E),
                                      borderRadius: BorderRadius.circular(18),
                                      boxShadow: [
                                        BoxShadow(
                                          color: const Color(0xFFF43F5E)
                                              .withValues(alpha: 0.35),
                                          blurRadius: 12,
                                          offset: const Offset(0, 4),
                                        ),
                                      ],
                                    ),
                                    child: revoking
                                        ? const Center(
                                            child: SizedBox(
                                              width: 16,
                                              height: 16,
                                              child: CircularProgressIndicator(
                                                color: Colors.white,
                                                strokeWidth: 2.5,
                                              ),
                                            ),
                                          )
                                        : const Text(
                                            "YES, REVOKE",
                                            textAlign: TextAlign.center,
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                              letterSpacing: 1.2,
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
    );
  }

  String _fmtMoney(dynamic v) {
    final num n = v is num ? v : (num.tryParse(v?.toString() ?? '0') ?? 0);
    return "₹${NumberFormat('#,##0').format(n)}";
  }

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading) return const CustomLoader();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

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

    final List<dynamic> filteredList = concessions.where((item) {
      final bool matchCat =
          categoryFilter == 'ALL' || item['category'] == categoryFilter;
      final q = searchQuery.toLowerCase().trim();
      if (q.isEmpty) return matchCat;
      final name = (item['student']?['name'] ?? '').toString().toLowerCase();
      final grade = (item['student']?['grade'] ?? '').toString().toLowerCase();
      final enroll =
          (item['student']?['enrollmentNo'] ?? '').toString().toLowerCase();
      final rem = (item['remarks'] ?? '').toString().toLowerCase();
      return matchCat &&
          (name.contains(q) ||
              grade.contains(q) ||
              enroll.contains(q) ||
              rem.contains(q));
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
            onRefresh: () => _fetchConcessionsList(hideLoader: true),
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
                                    "Concessions",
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
                                    "DISCOUNTS & SCHOLARSHIPS • ${session.isEmpty ? 'LIVE' : session}",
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
                                  : () =>
                                      _fetchConcessionsList(hideLoader: true),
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

                      // ==================== BODY CONTENT (OVERLAPPING HEADER) ====================
                      Transform.translate(
                        offset: const Offset(0, -38),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              // 1. 2x2 KPI SUMMARY GRID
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
                                    title: "STUDENTS ON DISCOUNT",
                                    value: "${stats['totalStudents'] ?? 0}",
                                    icon: Icons.people_alt_rounded,
                                    accent: const Color(0xFF42A5F5),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "MONTHLY WAIVED",
                                    value:
                                        "${_fmtMoney(stats['totalMonthlyWaived'])}/mo",
                                    icon: Icons.percent_rounded,
                                    accent: const Color(0xFF10B981),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "ONE-TIME WAIVED",
                                    value:
                                        _fmtMoney(stats['totalOneTimeWaived']),
                                    icon: Icons.bolt_rounded,
                                    accent: const Color(0xFFF59E0B),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "TRANSPORT WAIVED",
                                    value:
                                        "${_fmtMoney(stats['totalTransportWaived'])}/mo",
                                    icon: Icons.directions_bus_rounded,
                                    accent: const Color(0xFF6366F1),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                ],
                              ).animate().fadeIn().slideY(begin: 0.08),

                              const SizedBox(height: 16),

                              // 2. GRANT NEW DISCOUNT CTA BUTTON
                              GestureDetector(
                                onTap: () => _openConcessionSheet(),
                                child: Container(
                                  width: double.infinity,
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 17),
                                  decoration: BoxDecoration(
                                    gradient: const LinearGradient(
                                      colors: [
                                        Color(0xFF42A5F5),
                                        Color(0xFF2563EB),
                                      ],
                                    ),
                                    borderRadius: BorderRadius.circular(24),
                                    boxShadow: [
                                      BoxShadow(
                                        color: const Color(0xFF42A5F5)
                                            .withValues(alpha: 0.35),
                                        blurRadius: 16,
                                        offset: const Offset(0, 6),
                                      ),
                                    ],
                                  ),
                                  child: const Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      Icon(Icons.add_circle_outline_rounded,
                                          color: Colors.white, size: 20),
                                      SizedBox(width: 8),
                                      Text(
                                        "GRANT DISCOUNT / CUSTOM FEE",
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white,
                                          letterSpacing: 1.2,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ).animate().fadeIn(delay: 60.ms),

                              const SizedBox(height: 16),

                              // 3. SEARCH BAR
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
                                        "Search name, class, ID or note...",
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

                              // 4. CATEGORY FILTER CHIPS
                              SizedBox(
                                height: 38,
                                child: ListView(
                                  scrollDirection: Axis.horizontal,
                                  children: [
                                    'ALL',
                                    ..._kConcessionCategories,
                                  ].map((cat) {
                                    final bool selected =
                                        categoryFilter == cat;
                                    return GestureDetector(
                                      onTap: () =>
                                          setState(() => categoryFilter = cat),
                                      child: Container(
                                        margin:
                                            const EdgeInsets.only(right: 8),
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 14,
                                          vertical: 8,
                                        ),
                                        decoration: BoxDecoration(
                                          color: selected
                                              ? const Color(0xFF42A5F5)
                                              : cardColor,
                                          borderRadius:
                                              BorderRadius.circular(14),
                                          border: Border.all(
                                            color: selected
                                                ? const Color(0xFF42A5F5)
                                                : cardBorder,
                                          ),
                                        ),
                                        child: Center(
                                          child: Text(
                                            cat == 'ALL'
                                                ? 'ALL (${concessions.length})'
                                                : cat.toUpperCase(),
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w900,
                                              color: selected
                                                  ? Colors.white
                                                  : textColorSecondary,
                                              letterSpacing: 0.8,
                                            ),
                                          ),
                                        ),
                                      ),
                                    );
                                  }).toList(),
                                ),
                              ),

                              const SizedBox(height: 18),

                              // 5. CONCESSIONS LIST OR EMPTY STATE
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
                                        Icons.workspace_premium_rounded,
                                        size: 48,
                                        color: const Color(0xFF42A5F5)
                                            .withValues(alpha: 0.35),
                                      ),
                                      const SizedBox(height: 12),
                                      Text(
                                        "No Active Concessions Found",
                                        style: TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w900,
                                          color: textColorPrimary,
                                          fontStyle: FontStyle.italic,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        "Tap 'Grant Discount / Custom Fee' above to apply a scholarship, sibling discount, or custom fee.",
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
                                  final item = Map<String, dynamic>.from(raw);
                                  return _buildConcessionCard(
                                    item: item,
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

  Widget _buildConcessionCard({
    required Map<String, dynamic> item,
    required bool isDarkMode,
    required Color cardColor,
    required Color cardBorder,
    required Color inputBg,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final student = Map<String, dynamic>.from(item['student'] ?? {});
    final computed = Map<String, dynamic>.from(item['computed'] ?? {});
    final monthly = computed['monthly'];
    final oneTime = computed['oneTime'];
    final transport = computed['transport'];

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: cardBorder),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 3)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Top Row: Identity + Edit/Revoke buttons
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          (student['name'] ?? 'Unknown').toString(),
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                            fontStyle: FontStyle.italic,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 9,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: isDarkMode
                                ? const Color(0xFF064E3B)
                                : const Color(0xFFD1FAE5),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            (item['category'] ?? 'Discount')
                                .toString()
                                .toUpperCase(),
                            style: TextStyle(
                              fontSize: 8.5,
                              fontWeight: FontWeight.w900,
                              color: isDarkMode
                                  ? const Color(0xFF34D399)
                                  : const Color(0xFF047857),
                              letterSpacing: 0.7,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Text(
                      "Class ${student['grade'] ?? 'N/A'} • ID: ${student['enrollmentNo'] ?? 'N/A'} • By ${item['grantedByName'] ?? 'Admin'}",
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.bold,
                        color: textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Row(
                children: [
                  GestureDetector(
                    onTap: () => _openConcessionSheet(
                      existingStudentId: student['_id']?.toString(),
                    ),
                    child: Container(
                      padding: const EdgeInsets.all(9),
                      decoration: BoxDecoration(
                        color: const Color(0xFF42A5F5).withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Icon(
                        Icons.edit_rounded,
                        color: Color(0xFF42A5F5),
                        size: 17,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  GestureDetector(
                    onTap: () => _showRevokeModal(item),
                    child: Container(
                      padding: const EdgeInsets.all(9),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF43F5E).withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Icon(
                        Icons.delete_outline_rounded,
                        color: Color(0xFFF43F5E),
                        size: 17,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),

          const SizedBox(height: 14),

          // Fee Comparison Chips
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (monthly != null && monthly['isApplied'] == true)
                _buildFeeComparisonChip(
                  label: "MONTHLY",
                  original: monthly['original'] ?? 0,
                  finalAmt: monthly['final'] ?? 0,
                  discount: monthly['discount'] ?? 0,
                  mode: monthly['mode'] ?? '',
                  value: monthly['value'] ?? 0,
                  accent: const Color(0xFF42A5F5),
                  isDarkMode: isDarkMode,
                  suffix: "/mo",
                ),
              if (oneTime != null && oneTime['isApplied'] == true)
                _buildFeeComparisonChip(
                  label: "ONE-TIME",
                  original: oneTime['original'] ?? 0,
                  finalAmt: oneTime['final'] ?? 0,
                  discount: oneTime['discount'] ?? 0,
                  mode: oneTime['mode'] ?? '',
                  value: oneTime['value'] ?? 0,
                  accent: const Color(0xFFF59E0B),
                  isDarkMode: isDarkMode,
                  suffix: "",
                ),
              if (transport != null && transport['isApplied'] == true)
                _buildFeeComparisonChip(
                  label: "TRANSPORT",
                  original: transport['original'] ?? 0,
                  finalAmt: transport['final'] ?? 0,
                  discount: transport['discount'] ?? 0,
                  mode: transport['mode'] ?? '',
                  value: transport['value'] ?? 0,
                  accent: const Color(0xFF10B981),
                  isDarkMode: isDarkMode,
                  suffix: "/mo",
                ),
            ],
          ),

          if ((item['remarks'] ?? '').toString().trim().isNotEmpty) ...[
            const SizedBox(height: 12),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              decoration: BoxDecoration(
                color: inputBg,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: cardBorder),
              ),
              child: Text(
                "Note: ${item['remarks']}",
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: textSecondary,
                ),
              ),
            ),
          ],
        ],
      ),
    ).animate().fadeIn(duration: 280.ms).slideY(begin: 0.06);
  }

  Widget _buildFeeComparisonChip({
    required String label,
    required dynamic original,
    required dynamic finalAmt,
    required dynamic discount,
    required String mode,
    required dynamic value,
    required Color accent,
    required bool isDarkMode,
    required String suffix,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: isDarkMode ? 0.14 : 0.08),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: accent.withValues(alpha: 0.25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: 8.5,
              fontWeight: FontWeight.w900,
              color: isDarkMode ? Colors.white70 : const Color(0xFF64748B),
              letterSpacing: 1,
            ),
          ),
          const SizedBox(height: 3),
          Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                _fmtMoney(original),
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.bold,
                  color: isDarkMode ? Colors.white38 : Colors.black38,
                  decoration: TextDecoration.lineThrough,
                ),
              ),
              const SizedBox(width: 6),
              Text(
                "${_fmtMoney(finalAmt)}$suffix",
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w900,
                  color: accent,
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            mode == 'PERCENTAGE'
                ? "$value% Off"
                : "Saves ${_fmtMoney(discount)}$suffix",
            style: const TextStyle(
              fontSize: 9.5,
              fontWeight: FontWeight.w900,
              color: Color(0xFF10B981),
            ),
          ),
        ],
      ),
    );
  }
}

// =========================================================================
// 🔥 GRANT / EDIT CONCESSION BOTTOM SHEET (WITH LIVE BEFORE/AFTER PREVIEW) 🔥
// =========================================================================
class _ConcessionFormSheet extends ConsumerStatefulWidget {
  final List<String> classes;
  final String? existingStudentId;
  final void Function(String msg, {bool isError}) onShowToast;

  const _ConcessionFormSheet({
    required this.classes,
    this.existingStudentId,
    required this.onShowToast,
  });

  @override
  ConsumerState<_ConcessionFormSheet> createState() =>
      _ConcessionFormSheetState();
}

class _ConcessionFormSheetState extends ConsumerState<_ConcessionFormSheet> {
  bool get isEditingExisting =>
      widget.existingStudentId != null && widget.existingStudentId!.isNotEmpty;

  String selectedClass = '';
  String selectedStudentId = '';
  List<dynamic> students = [];
  bool loadingStudents = false;
  bool loadingPreview = false;
  bool saving = false;

  Map<String, dynamic>? previewData;

  String category = 'Scholarship';
  final TextEditingController _remarksCtrl = TextEditingController();

  String monthlyMode = 'NONE';
  final TextEditingController _monthlyValCtrl = TextEditingController();

  String oneTimeMode = 'NONE';
  final TextEditingController _oneTimeValCtrl = TextEditingController();

  String transportMode = 'NONE';
  final TextEditingController _transportValCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    if (isEditingExisting) {
      _loadStudentPreview(widget.existingStudentId!);
    }
  }

  @override
  void dispose() {
    _remarksCtrl.dispose();
    _monthlyValCtrl.dispose();
    _oneTimeValCtrl.dispose();
    _transportValCtrl.dispose();
    super.dispose();
  }

  Future<void> _onClassSelected(String grade) async {
    setState(() {
      selectedClass = grade;
      selectedStudentId = '';
      students = [];
      previewData = null;
      loadingStudents = true;
    });

    try {
      final res = await ApiClient.dio.get(
        '/fees/concessions/students/${Uri.encodeComponent(grade)}',
      );
      if (mounted) {
        setState(() => students = List<dynamic>.from(res.data ?? []));
      }
    } catch (_) {
      widget.onShowToast("Failed to load students", isError: true);
    } finally {
      if (mounted) setState(() => loadingStudents = false);
    }
  }

  Future<void> _loadStudentPreview(String stuId) async {
    setState(() {
      selectedStudentId = stuId;
      loadingPreview = true;
    });

    try {
      final res = await ApiClient.dio.get('/fees/concessions/student/$stuId');
      final data = Map<String, dynamic>.from(res.data ?? {});
      if (mounted) {
        final conc = data['concession'];
        setState(() {
          previewData = data;
          if (conc != null) {
            category = (conc['category'] ?? 'Scholarship').toString();
            _remarksCtrl.text = (conc['remarks'] ?? '').toString();

            monthlyMode =
                (conc['monthlyAcademic']?['mode'] ?? 'NONE').toString();
            _monthlyValCtrl.text =
                monthlyMode == 'NONE'
                    ? ''
                    : (conc['monthlyAcademic']?['value'] ?? '').toString();

            oneTimeMode =
                (conc['oneTimeAcademic']?['mode'] ?? 'NONE').toString();
            _oneTimeValCtrl.text =
                oneTimeMode == 'NONE'
                    ? ''
                    : (conc['oneTimeAcademic']?['value'] ?? '').toString();

            transportMode = (conc['transport']?['mode'] ?? 'NONE').toString();
            _transportValCtrl.text =
                transportMode == 'NONE'
                    ? ''
                    : (conc['transport']?['value'] ?? '').toString();
          } else {
            category = 'Scholarship';
            _remarksCtrl.clear();
            monthlyMode = 'NONE';
            _monthlyValCtrl.clear();
            oneTimeMode = 'NONE';
            _oneTimeValCtrl.clear();
            transportMode = 'NONE';
            _transportValCtrl.clear();
          }
        });
      }
    } catch (_) {
      widget.onShowToast("Could not load student fee profile ❌", isError: true);
    } finally {
      if (mounted) setState(() => loadingPreview = false);
    }
  }

  void _applyQuickPreset(int pct, String catLabel) {
    setState(() {
      category = catLabel;
      monthlyMode = 'PERCENTAGE';
      _monthlyValCtrl.text = pct.toString();
      if (pct == 100) {
        oneTimeMode = 'PERCENTAGE';
        _oneTimeValCtrl.text = '100';
      }
    });
  }

  Future<void> _saveConcession() async {
    if (selectedStudentId.isEmpty) {
      widget.onShowToast("Please select a student first! ⚠️", isError: true);
      return;
    }
    if (monthlyMode == 'NONE' &&
        oneTimeMode == 'NONE' &&
        transportMode == 'NONE') {
      widget.onShowToast(
        "Configure at least one discount or custom fee rule! ⚠️",
        isError: true,
      );
      return;
    }

    setState(() => saving = true);
    try {
      final res = await ApiClient.dio.post('/fees/concessions/save', data: {
        'studentId': selectedStudentId,
        'category': category,
        'remarks': _remarksCtrl.text.trim(),
        'monthlyAcademic': {
          'mode': monthlyMode,
          'value': double.tryParse(_monthlyValCtrl.text) ?? 0,
        },
        'oneTimeAcademic': {
          'mode': oneTimeMode,
          'value': double.tryParse(_oneTimeValCtrl.text) ?? 0,
        },
        'transport': {
          'mode': transportMode,
          'value': double.tryParse(_transportValCtrl.text) ?? 0,
        },
      });
      widget.onShowToast(
        res.data?['message'] ?? "Concession Saved & Synced! ✅",
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      String msg = "Failed to save concession ❌";
      if (e is DioException) {
        msg = e.response?.data?['message'] ?? msg;
      }
      widget.onShowToast(msg, isError: true);
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  String _fmt(num v) => "₹${NumberFormat('#,##0').format(v)}";

  @override
  Widget build(BuildContext context) {
    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final Color sheetBg = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color inputBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final num baseMonthly =
        (previewData?['baseFees']?['monthlyAcademic'] ?? 0) as num;
    final num baseOneTime =
        (previewData?['baseFees']?['oneTimeAcademic'] ?? 0) as num;
    final num baseTransport =
        (previewData?['baseFees']?['transport'] ?? 0) as num;

    final liveMonthly =
        _calcLiveFee(baseMonthly, monthlyMode, _monthlyValCtrl.text);
    final liveOneTime =
        _calcLiveFee(baseOneTime, oneTimeMode, _oneTimeValCtrl.text);
    final liveTransport =
        _calcLiveFee(baseTransport, transportMode, _transportValCtrl.text);

    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Container(
        height: MediaQuery.of(context).size.height * 0.88,
        decoration: BoxDecoration(
          color: sheetBg,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(36)),
          border: Border(top: BorderSide(color: cardBorder, width: 1.5)),
        ),
        child: Column(
          children: [
            // Drag Handle
            Container(
              width: 48,
              height: 5,
              margin: const EdgeInsets.only(top: 12, bottom: 8),
              decoration: BoxDecoration(
                color: cardBorder,
                borderRadius: BorderRadius.circular(10),
              ),
            ),

            // Header
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 6, 18, 14),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFF42A5F5).withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Icon(
                      Icons.auto_awesome_rounded,
                      color: Color(0xFF42A5F5),
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          isEditingExisting
                              ? "Update Concession"
                              : "Assign Custom Fee / Discount",
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                            fontStyle: FontStyle.italic,
                          ),
                        ),
                        Text(
                          "Auto-syncs to Student App & Ledgers",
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
                    onTap: () => Navigator.pop(context, false),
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
            ),

            Divider(height: 1, color: cardBorder),

            // Scrollable Form Body
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Class & Student Pickers (when adding new)
                    if (!isEditingExisting) ...[
                      Text(
                        "1. SELECT CLASS",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: cardBorder),
                        ),
                        child: DropdownButtonHideUnderline(
                          child: DropdownButton<String>(
                            isExpanded: true,
                            dropdownColor: sheetBg,
                            value: selectedClass.isEmpty ? null : selectedClass,
                            hint: Text(
                              "Choose Class...",
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.bold,
                                color: textSecondary,
                              ),
                            ),
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                            ),
                            items: widget.classes
                                .map((c) => DropdownMenuItem(
                                      value: c,
                                      child: Text("Class $c"),
                                    ))
                                .toList(),
                            onChanged: (val) {
                              if (val != null) _onClassSelected(val);
                            },
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      Text(
                        "2. SELECT STUDENT",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: cardBorder),
                        ),
                        child: loadingStudents
                            ? const Padding(
                                padding: EdgeInsets.symmetric(vertical: 14),
                                child: Center(
                                  child: SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Color(0xFF42A5F5),
                                    ),
                                  ),
                                ),
                              )
                            : DropdownButtonHideUnderline(
                                child: DropdownButton<String>(
                                  isExpanded: true,
                                  dropdownColor: sheetBg,
                                  value: selectedStudentId.isEmpty
                                      ? null
                                      : selectedStudentId,
                                  hint: Text(
                                    selectedClass.isEmpty
                                        ? "Select class first..."
                                        : "Choose Student...",
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.bold,
                                      color: textSecondary,
                                    ),
                                  ),
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                  items: students
                                      .map((s) => DropdownMenuItem<String>(
                                            value: s['_id'].toString(),
                                            child: Text(
                                              "${s['name']} (${s['enrollmentNo'] ?? 'N/A'})",
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                          ))
                                      .toList(),
                                  onChanged: selectedClass.isEmpty
                                      ? null
                                      : (val) {
                                          if (val != null) {
                                            _loadStudentPreview(val);
                                          }
                                        },
                                ),
                              ),
                      ),
                      const SizedBox(height: 18),
                    ],

                    if (loadingPreview)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 40),
                        child: Center(
                          child: CircularProgressIndicator(
                            color: Color(0xFF42A5F5),
                          ),
                        ),
                      ),

                    if (previewData != null && !loadingPreview) ...[
                      // Selected Student Strip
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: const Color(0xFF42A5F5)
                              .withValues(alpha: isDarkMode ? 0.16 : 0.09),
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(
                            color:
                                const Color(0xFF42A5F5).withValues(alpha: 0.3),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    (previewData!['student']?['name'] ?? '')
                                        .toString(),
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    "Class ${previewData!['student']?['grade'] ?? ''} • ID: ${previewData!['student']?['enrollmentNo'] ?? ''}",
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.bold,
                                      color: textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 5,
                              ),
                              decoration: BoxDecoration(
                                color: sheetBg,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                "${previewData!['session'] ?? ''}",
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF42A5F5),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 16),

                      // Quick One-Tap Presets
                      Text(
                        "QUICK ONE-TAP PRESETS",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _presetChip(
                            "25% Sibling Off",
                            const Color(0xFF42A5F5),
                            () => _applyQuickPreset(25, 'Sibling Discount'),
                          ),
                          _presetChip(
                            "50% Scholarship",
                            const Color(0xFF10B981),
                            () => _applyQuickPreset(50, 'Scholarship'),
                          ),
                          _presetChip(
                            "100% Free (Staff/RTE)",
                            const Color(0xFFF59E0B),
                            () => _applyQuickPreset(100, 'Staff Ward'),
                          ),
                        ],
                      ),

                      const SizedBox(height: 16),

                      // Category Dropdown
                      Text(
                        "CONCESSION CATEGORY",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: cardBorder),
                        ),
                        child: DropdownButtonHideUnderline(
                          child: DropdownButton<String>(
                            isExpanded: true,
                            dropdownColor: sheetBg,
                            value: _kConcessionCategories.contains(category)
                                ? category
                                : _kConcessionCategories.first,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                            ),
                            items: _kConcessionCategories
                                .map((c) => DropdownMenuItem(
                                      value: c,
                                      child: Text(c),
                                    ))
                                .toList(),
                            onChanged: (v) {
                              if (v != null) setState(() => category = v);
                            },
                          ),
                        ),
                      ),

                      const SizedBox(height: 14),

                      // Remarks Input
                      Text(
                        "REASON / PRINCIPAL NOTE",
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
                          controller: _remarksCtrl,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.bold,
                            color: textPrimary,
                          ),
                          decoration: InputDecoration(
                            hintText: "e.g. Approved by Principal, 2nd Child...",
                            hintStyle: TextStyle(
                              fontSize: 12,
                              color: textSecondary,
                            ),
                            border: InputBorder.none,
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 14,
                            ),
                          ),
                        ),
                      ),

                      const SizedBox(height: 18),

                      // Rule 1: Monthly Academic
                      _buildRuleEditor(
                        title: "Monthly Academic Fee",
                        icon: Icons.access_time_filled_rounded,
                        accent: const Color(0xFF42A5F5),
                        baseAmount: baseMonthly,
                        mode: monthlyMode,
                        controller: _monthlyValCtrl,
                        liveResult: liveMonthly,
                        suffix: "/mo",
                        onModeChange: (m) => setState(() {
                          monthlyMode = m;
                          if (m == 'NONE') _monthlyValCtrl.clear();
                        }),
                        inputBg: inputBg,
                        sheetBg: sheetBg,
                        cardBorder: cardBorder,
                        textPrimary: textPrimary,
                        textSecondary: textSecondary,
                      ),

                      const SizedBox(height: 14),

                      // Rule 2: One-Time / Admission
                      _buildRuleEditor(
                        title: "One-Time / Admission Fee",
                        icon: Icons.bolt_rounded,
                        accent: const Color(0xFFF59E0B),
                        baseAmount: baseOneTime,
                        mode: oneTimeMode,
                        controller: _oneTimeValCtrl,
                        liveResult: liveOneTime,
                        suffix: "/yr",
                        onModeChange: (m) => setState(() {
                          oneTimeMode = m;
                          if (m == 'NONE') _oneTimeValCtrl.clear();
                        }),
                        inputBg: inputBg,
                        sheetBg: sheetBg,
                        cardBorder: cardBorder,
                        textPrimary: textPrimary,
                        textSecondary: textSecondary,
                      ),

                      // Rule 3: Transport / Bus (only if assigned)
                      if (baseTransport > 0) ...[
                        const SizedBox(height: 14),
                        _buildRuleEditor(
                          title: "Transport / Bus Fee",
                          icon: Icons.directions_bus_rounded,
                          accent: const Color(0xFF10B981),
                          baseAmount: baseTransport,
                          mode: transportMode,
                          controller: _transportValCtrl,
                          liveResult: liveTransport,
                          suffix: "/mo",
                          onModeChange: (m) => setState(() {
                            transportMode = m;
                            if (m == 'NONE') _transportValCtrl.clear();
                          }),
                          inputBg: inputBg,
                          sheetBg: sheetBg,
                          cardBorder: cardBorder,
                          textPrimary: textPrimary,
                          textSecondary: textSecondary,
                        ),
                      ],
                    ],
                  ],
                ),
              ),
            ),

            // Footer Save Button
            Container(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 22),
              decoration: BoxDecoration(
                color: sheetBg,
                border: Border(top: BorderSide(color: cardBorder)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: GestureDetector(
                      onTap: saving ? null : () => Navigator.pop(context, false),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 15),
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
                            letterSpacing: 1.2,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    flex: 2,
                    child: GestureDetector(
                      onTap: (saving || previewData == null)
                          ? null
                          : _saveConcession,
                      child: Opacity(
                        opacity: (saving || previewData == null) ? 0.45 : 1,
                        child: Container(
                          padding: const EdgeInsets.symmetric(vertical: 15),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF42A5F5), Color(0xFF2563EB)],
                            ),
                            borderRadius: BorderRadius.circular(18),
                          ),
                          child: saving
                              ? const Center(
                                  child: SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      color: Colors.white,
                                      strokeWidth: 2.4,
                                    ),
                                  ),
                                )
                              : const Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Icon(Icons.check_circle_outline_rounded,
                                        color: Colors.white, size: 17),
                                    SizedBox(width: 7),
                                    Text(
                                      "SAVE & APPLY",
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w900,
                                        color: Colors.white,
                                        letterSpacing: 1.2,
                                      ),
                                    ),
                                  ],
                                ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _presetChip(String label, Color color, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.14),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: color.withValues(alpha: 0.3)),
        ),
        child: Text(
          label.toUpperCase(),
          style: TextStyle(
            fontSize: 10,
            fontWeight: FontWeight.w900,
            color: color,
            letterSpacing: 0.6,
          ),
        ),
      ),
    );
  }

  Widget _buildRuleEditor({
    required String title,
    required IconData icon,
    required Color accent,
    required num baseAmount,
    required String mode,
    required TextEditingController controller,
    required Map<String, double> liveResult,
    required String suffix,
    required ValueChanged<String> onModeChange,
    required Color inputBg,
    required Color sheetBg,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final double finalAmt = liveResult['final'] ?? 0;
    final double savedAmt = liveResult['saved'] ?? 0;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: inputBg,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: accent, size: 17),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title.toUpperCase(),
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                        letterSpacing: 0.6,
                      ),
                    ),
                    Text(
                      "Standard: ${_fmt(baseAmount)}$suffix",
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
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    "EFFECTIVE",
                    style: TextStyle(
                      fontSize: 8.5,
                      fontWeight: FontWeight.w900,
                      color: textSecondary,
                      letterSpacing: 0.8,
                    ),
                  ),
                  Text(
                    "${_fmt(finalAmt)}$suffix",
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w900,
                      color: savedAmt > 0
                          ? const Color(0xFF10B981)
                          : textPrimary,
                    ),
                  ),
                ],
              ),
            ],
          ),

          const SizedBox(height: 12),

          // 4 Mode Pills
          Row(
            children: _kConcessionModes.map((m) {
              final bool isSel = mode == m['id'];
              return Expanded(
                child: GestureDetector(
                  onTap: () => onModeChange(m['id']!),
                  child: Container(
                    margin: const EdgeInsets.symmetric(horizontal: 3),
                    padding: const EdgeInsets.symmetric(vertical: 9),
                    decoration: BoxDecoration(
                      color: isSel ? const Color(0xFF42A5F5) : sheetBg,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: isSel ? const Color(0xFF42A5F5) : cardBorder,
                      ),
                    ),
                    child: Text(
                      m['label']!,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 9.5,
                        fontWeight: FontWeight.w900,
                        color: isSel ? Colors.white : textSecondary,
                      ),
                    ),
                  ),
                ),
              );
            }).toList(),
          ),

          if (mode != 'NONE') ...[
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: Container(
                    decoration: BoxDecoration(
                      color: sheetBg,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: cardBorder),
                    ),
                    child: TextField(
                      controller: controller,
                      keyboardType: TextInputType.number,
                      onChanged: (_) => setState(() {}),
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                      decoration: InputDecoration(
                        prefixText: mode == 'PERCENTAGE' ? '  %  ' : '  ₹  ',
                        prefixStyle: const TextStyle(
                          fontWeight: FontWeight.w900,
                          color: Color(0xFF42A5F5),
                          fontSize: 14,
                        ),
                        hintText: mode == 'PERCENTAGE'
                            ? 'e.g. 50'
                            : mode == 'FIXED_DISCOUNT'
                                ? 'e.g. 500 off'
                                : 'e.g. 2000 exact',
                        hintStyle: TextStyle(
                          fontSize: 12,
                          color: textSecondary,
                        ),
                        border: InputBorder.none,
                        contentPadding: const EdgeInsets.symmetric(
                          vertical: 12,
                          horizontal: 10,
                        ),
                      ),
                    ),
                  ),
                ),
                if (savedAmt > 0) ...[
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981).withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Text(
                      "Saves ${_fmt(savedAmt)}",
                      style: const TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF10B981),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}