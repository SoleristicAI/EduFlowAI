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

const List<String> _kChargeCategories = [
  'Fine / Penalty',
  'ID Card',
  'Assignment / Project',
  'Trip / Event',
  'Uniform / Books',
  'Exam / Form',
  'Miscellaneous',
];

const List<Map<String, dynamic>> _kQuickPresets = [
  {
    'label': 'ID Card ₹100',
    'title': 'School ID Card Fee',
    'category': 'ID Card',
    'amount': '100',
    'reason': 'New academic session student ID card & lanyard',
  },
  {
    'label': 'Discipline Fine',
    'title': 'Disciplinary Fine',
    'category': 'Fine / Penalty',
    'amount': '200',
    'reason': 'Campus code of conduct violation',
  },
  {
    'label': 'Assignment / Project',
    'title': 'Assignment & Project Material',
    'category': 'Assignment / Project',
    'amount': '150',
    'reason': 'Class practical / assignment workbook charges',
  },
  {
    'label': 'School Trip',
    'title': 'Educational Excursion Fee',
    'category': 'Trip / Event',
    'amount': '500',
    'reason': 'Scheduled campus outing & activity pass',
  },
];

class FinanceExtraCharges extends ConsumerStatefulWidget {
  final String? initialStudentId;
  const FinanceExtraCharges({super.key, this.initialStudentId});

  @override
  ConsumerState<FinanceExtraCharges> createState() =>
      _FinanceExtraChargesState();
}

class _FinanceExtraChargesState extends ConsumerState<FinanceExtraCharges> {
  bool isInitialLoading = true;
  bool isRefreshing = false;

  String session = '';
  Map<String, dynamic> stats = {};
  List<dynamic> batches = [];
  List<String> classes = [];

  String searchQuery = '';
  String categoryFilter = 'ALL';
  String? expandedBatchId;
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
      _fetchChargesList(hideLoader: false),
      _fetchClasses(),
    ]);

    if (mounted &&
        !_handledInitialStudent &&
        widget.initialStudentId != null &&
        widget.initialStudentId!.isNotEmpty) {
      _handledInitialStudent = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _openCreateSheet(lockedStudentId: widget.initialStudentId);
        }
      });
    }
  }

  Future<void> _fetchChargesList({bool hideLoader = true}) async {
    if (!hideLoader && mounted) setState(() => isInitialLoading = true);
    if (hideLoader && mounted) setState(() => isRefreshing = true);

    try {
      final res = await ApiClient.dio.get('/fees/extra-charges/list');
      final data = res.data ?? {};
      if (mounted) {
        setState(() {
          session = (data['session'] ?? '').toString();
          stats = Map<String, dynamic>.from(data['stats'] ?? {});
          batches = List<dynamic>.from(data['batches'] ?? []);
        });
      }
    } catch (e) {
      _showToast("Failed to load extra charges ❌", isError: true);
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

  Future<void> _openCreateSheet({String? lockedStudentId}) async {
    final bool? created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      barrierColor: Colors.black.withValues(alpha: 0.6),
      sheetAnimationStyle: const AnimationStyle(
        duration: Duration(milliseconds: 480),
        reverseDuration: Duration(milliseconds: 320),
        curve: Curves.easeOutCubic,
        reverseCurve: Curves.easeInCubic,
      ),
      builder: (ctx) => _ExtraChargeFormSheet(
        classes: classes,
        lockedStudentId: lockedStudentId,
        onShowToast: _showToast,
      ),
    );

    if (created == true && mounted) {
      _fetchChargesList(hideLoader: true);
    }
  }

  // 🔥 CENTERED BLURRED WAIVE / REVOKE CONFIRMATION MODAL 🔥
  void _showDeleteConfirmModal({
    required String mode, // 'batch' | 'single'
    required String id,
    required String label,
    required String subtext,
  }) {
    final bool isDark = ref.read(themeProvider) == ThemeMode.dark;
    bool deleting = false;

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'RevokeExtraCharge',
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
                      if (!deleting) Navigator.pop(dialogCtx);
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
                            mode == 'batch' ? "REVOKE BATCH?" : "WAIVE CHARGE?",
                            style: TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w900,
                              color: isDark
                                  ? const Color(0xFFF8FAFC)
                                  : const Color(0xFF1E293B),
                              letterSpacing: 0.5,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            label,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFFF43F5E),
                            ),
                          ),
                          const SizedBox(height: 12),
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
                              subtext,
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                height: 1.4,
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
                                  onTap: deleting
                                      ? null
                                      : () => Navigator.pop(dialogCtx),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 15,
                                    ),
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
                                  onTap: deleting
                                      ? null
                                      : () async {
                                          setModalState(() => deleting = true);
                                          try {
                                            final url = mode == 'batch'
                                                ? '/fees/extra-charges/batch/$id'
                                                : '/fees/extra-charges/$id';
                                            final res =
                                                await ApiClient.dio.delete(url);
                                            if (dialogCtx.mounted) {
                                              Navigator.pop(dialogCtx);
                                            }
                                            _showToast(
                                              res.data?['message'] ??
                                                  'Removed successfully 🔄',
                                            );
                                            _fetchChargesList(hideLoader: true);
                                          } catch (e) {
                                            setModalState(
                                                () => deleting = false);
                                            String err = "Failed to remove ❌";
                                            if (e is DioException) {
                                              err = e.response?.data?['message'] ??
                                                  err;
                                            }
                                            _showToast(err, isError: true);
                                          }
                                        },
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 15,
                                    ),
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
                                    child: deleting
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
                                            "YES, REMOVE",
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

  Color _categoryAccent(String cat) {
    if (cat == 'Fine / Penalty') return const Color(0xFFF43F5E);
    if (cat == 'ID Card') return const Color(0xFF42A5F5);
    if (cat == 'Assignment / Project') return const Color(0xFF6366F1);
    if (cat == 'Trip / Event') return const Color(0xFF10B981);
    return const Color(0xFFF59E0B);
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

    final List<dynamic> filteredBatches = batches.where((b) {
      final bool matchCat =
          categoryFilter == 'ALL' || b['category'] == categoryFilter;
      final q = searchQuery.toLowerCase().trim();
      if (q.isEmpty) return matchCat;
      final metaMatch =
          (b['title'] ?? '').toString().toLowerCase().contains(q) ||
              (b['reason'] ?? '').toString().toLowerCase().contains(q) ||
              (b['targetLabel'] ?? '').toString().toLowerCase().contains(q) ||
              (b['category'] ?? '').toString().toLowerCase().contains(q);
      final List<dynamic> stus = b['students'] ?? [];
      final stuMatch = stus.any((s) =>
          (s['name'] ?? '').toString().toLowerCase().contains(q) ||
          (s['grade'] ?? '').toString().toLowerCase().contains(q) ||
          (s['enrollmentNo'] ?? '').toString().toLowerCase().contains(q));
      return matchCat && (metaMatch || stuMatch);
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
            onRefresh: () => _fetchChargesList(hideLoader: true),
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
                                    "Extra Charges",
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
                                    "FINES & AD-HOC FEES • ${session.isEmpty ? 'LIVE' : session}",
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
                                  : () => _fetchChargesList(hideLoader: true),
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
                                    title: "TOTAL EXTRA BILLED",
                                    value: _fmtMoney(stats['totalAmountBilled']),
                                    icon: Icons.receipt_long_rounded,
                                    accent: const Color(0xFF42A5F5),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "STUDENTS CHARGED",
                                    value: "${stats['affectedStudents'] ?? 0}",
                                    icon: Icons.people_alt_rounded,
                                    accent: const Color(0xFF6366F1),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "FINES LOGGED",
                                    value: "${stats['totalFinesCount'] ?? 0}",
                                    icon: Icons.warning_amber_rounded,
                                    accent: const Color(0xFFF43F5E),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                  _buildKpiCard(
                                    title: "CHARGE BATCHES",
                                    value: "${stats['totalBatches'] ?? 0}",
                                    icon: Icons.local_offer_rounded,
                                    accent: const Color(0xFFF59E0B),
                                    cardColor: cardColor,
                                    cardBorder: cardBorder,
                                    textSecondary: textColorSecondary,
                                  ),
                                ],
                              ).animate().fadeIn().slideY(begin: 0.08),

                              const SizedBox(height: 16),

                              // 2. ADD NEW CHARGE / FINE CTA BUTTON
                              GestureDetector(
                                onTap: () => _openCreateSheet(),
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
                                        "ADD CHARGE / FINE",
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
                                        "Search charge, student, class or reason...",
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
                                    ..._kChargeCategories,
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
                                                ? 'ALL (${batches.length})'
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

                              // 5. BATCHES LIST OR EMPTY STATE
                              if (filteredBatches.isEmpty)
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
                                        Icons.receipt_long_rounded,
                                        size: 48,
                                        color: const Color(0xFF42A5F5)
                                            .withValues(alpha: 0.35),
                                      ),
                                      const SizedBox(height: 12),
                                      Text(
                                        "No Extra Charges or Fines Yet",
                                        style: TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w900,
                                          color: textColorPrimary,
                                          fontStyle: FontStyle.italic,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        "Tap 'Add Charge / Fine' above to bill ID card fees, disciplinary fines, or class project charges.",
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
                                ...filteredBatches.map((raw) {
                                  final batch = Map<String, dynamic>.from(raw);
                                  return _buildBatchCard(
                                    batch: batch,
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

  Widget _buildBatchCard({
    required Map<String, dynamic> batch,
    required bool isDarkMode,
    required Color cardColor,
    required Color cardBorder,
    required Color inputBg,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final String batchId = (batch['batchId'] ?? '').toString();
    final bool isExpanded = expandedBatchId == batchId;
    final String cat = (batch['category'] ?? 'Miscellaneous').toString();
    final Color catColor = _categoryAccent(cat);
    final List<dynamic> studentsList = batch['students'] ?? [];

    DateTime? parsedDate;
    try {
      parsedDate = DateTime.parse(batch['appliedDate'].toString());
    } catch (_) {}
    final String dateStr = parsedDate != null
        ? DateFormat('dd MMM yyyy').format(parsedDate)
        : 'N/A';

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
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
          Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Top Row: Title + Amount + Batch Delete
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (batch['title'] ?? 'Extra Charge').toString(),
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 9,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: catColor.withValues(
                                    alpha: isDarkMode ? 0.2 : 0.12,
                                  ),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  cat.toUpperCase(),
                                  style: TextStyle(
                                    fontSize: 8.5,
                                    fontWeight: FontWeight.w900,
                                    color: catColor,
                                    letterSpacing: 0.6,
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 9,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: inputBg,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: cardBorder),
                                ),
                                child: Text(
                                  (batch['targetLabel'] ??
                                          '${studentsList.length} Student(s)')
                                      .toString()
                                      .toUpperCase(),
                                  style: TextStyle(
                                    fontSize: 8.5,
                                    fontWeight: FontWeight.w900,
                                    color: textSecondary,
                                    letterSpacing: 0.5,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    GestureDetector(
                      onTap: () => _showDeleteConfirmModal(
                        mode: 'batch',
                        id: batchId,
                        label: (batch['title'] ?? 'Charge Batch').toString(),
                        subtext:
                            "This will waive & remove ${_fmtMoney(batch['amountPerStudent'])} from all ${studentsList.length} student(s) in this batch.",
                      ),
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

                if ((batch['reason'] ?? '').toString().trim().isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text(
                    "Reason: ${batch['reason']}",
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: textSecondary,
                    ),
                  ),
                ],

                const SizedBox(height: 6),
                Text(
                  "$dateStr • By ${batch['addedByName'] ?? 'Admin'} (${batch['addedByRole'] ?? ''})",
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.bold,
                    color: textSecondary.withValues(alpha: 0.8),
                  ),
                ),

                const SizedBox(height: 14),

                // Bottom Action Row: Amount + Expand Students Button
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        RichText(
                          text: TextSpan(
                            children: [
                              TextSpan(
                                text: _fmtMoney(batch['amountPerStudent']),
                                style: const TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF42A5F5),
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                              TextSpan(
                                text: " / student",
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.bold,
                                  color: textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (studentsList.length > 1)
                          Text(
                            "Total: ${_fmtMoney(batch['totalBatchAmount'])}",
                            style: TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w800,
                              color: textSecondary,
                            ),
                          ),
                      ],
                    ),
                    GestureDetector(
                      onTap: () {
                        setState(() {
                          expandedBatchId = isExpanded ? null : batchId;
                        });
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 13,
                          vertical: 9,
                        ),
                        decoration: BoxDecoration(
                          color: isExpanded
                              ? const Color(0xFF42A5F5).withValues(alpha: 0.14)
                              : inputBg,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: isExpanded
                                ? const Color(0xFF42A5F5)
                                : cardBorder,
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              "STUDENTS (${studentsList.length})",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: isExpanded
                                    ? const Color(0xFF42A5F5)
                                    : textSecondary,
                                letterSpacing: 0.6,
                              ),
                            ),
                            const SizedBox(width: 4),
                            Icon(
                              isExpanded
                                  ? Icons.keyboard_arrow_up_rounded
                                  : Icons.keyboard_arrow_down_rounded,
                              size: 16,
                              color: isExpanded
                                  ? const Color(0xFF42A5F5)
                                  : textSecondary,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          // EXPANDED STUDENTS LIST WITH INDIVIDUAL WAIVE BUTTON
          if (isExpanded)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
              decoration: BoxDecoration(
                color: inputBg,
                borderRadius: const BorderRadius.vertical(
                  bottom: Radius.circular(28),
                ),
                border: Border(top: BorderSide(color: cardBorder)),
              ),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 260),
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: studentsList.length,
                  itemBuilder: (context, idx) {
                    final stu = studentsList[idx];
                    return Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: cardColor,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: cardBorder),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  (stu['name'] ?? 'Student').toString(),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                ),
                                Text(
                                  "Class ${stu['grade'] ?? 'N/A'} • ${stu['enrollmentNo'] ?? 'N/A'}",
                                  style: TextStyle(
                                    fontSize: 9.5,
                                    fontWeight: FontWeight.bold,
                                    color: textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          GestureDetector(
                            onTap: () => _showDeleteConfirmModal(
                              mode: 'single',
                              id: (stu['chargeId'] ?? '').toString(),
                              label: "${batch['title']} — ${stu['name']}",
                              subtext:
                                  "Remove ${_fmtMoney(stu['amount'])} charge only from ${stu['name']}'s account?",
                            ),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 11,
                                vertical: 6,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF43F5E)
                                    .withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: const Text(
                                "WAIVE",
                                style: TextStyle(
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFFF43F5E),
                                  letterSpacing: 0.7,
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
    ).animate().fadeIn(duration: 260.ms).slideY(begin: 0.05);
  }
}

// =========================================================================
// 🔥 CREATE EXTRA CHARGE / FINE BOTTOM SHEET (STUDENTS / CLASSES / SCHOOL) 🔥
// =========================================================================
class _ExtraChargeFormSheet extends ConsumerStatefulWidget {
  final List<String> classes;
  final String? lockedStudentId;
  final void Function(String msg, {bool isError}) onShowToast;

  const _ExtraChargeFormSheet({
    required this.classes,
    this.lockedStudentId,
    required this.onShowToast,
  });

  @override
  ConsumerState<_ExtraChargeFormSheet> createState() =>
      _ExtraChargeFormSheetState();
}

class _ExtraChargeFormSheetState extends ConsumerState<_ExtraChargeFormSheet> {
  String targetType = 'STUDENTS'; // 'STUDENTS' | 'CLASSES' | 'SCHOOL'
  List<String> selectedClasses = [];

  // Specific Students Mode
  String activeClassForStudents = '';
  List<dynamic> classStudents = [];
  bool loadingStudents = false;
  String studentPickerSearch = '';
  List<String> selectedStudentIds = [];
  Map<String, dynamic>? lockedStudentInfo;

  // Charge Form Fields
  final TextEditingController _titleCtrl = TextEditingController();
  final TextEditingController _amountCtrl = TextEditingController();
  final TextEditingController _reasonCtrl = TextEditingController();
  final TextEditingController _studentSearchCtrl = TextEditingController();

  String category = 'ID Card';
  DateTime appliedDate = DateTime.now();
  bool saving = false;

  @override
  void initState() {
    super.initState();
    if (widget.lockedStudentId != null && widget.lockedStudentId!.isNotEmpty) {
      targetType = 'STUDENTS';
      selectedStudentIds = [widget.lockedStudentId!];
      _fetchLockedStudent(widget.lockedStudentId!);
    }
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _amountCtrl.dispose();
    _reasonCtrl.dispose();
    _studentSearchCtrl.dispose();
    super.dispose();
  }

  Future<void> _fetchLockedStudent(String stuId) async {
    try {
      final res = await ApiClient.dio.get('/fees/concessions/student/$stuId');
      if (mounted && res.data?['student'] != null) {
        setState(() {
          lockedStudentInfo = Map<String, dynamic>.from(res.data['student']);
        });
      }
    } catch (_) {}
  }

  Future<void> _onClassPickForStudents(String grade) async {
    setState(() {
      activeClassForStudents = grade;
      studentPickerSearch = '';
      _studentSearchCtrl.clear();
      selectedStudentIds = [];
      classStudents = [];
      loadingStudents = true;
    });

    try {
      final res = await ApiClient.dio.get(
        '/fees/concessions/students/${Uri.encodeComponent(grade)}',
      );
      if (mounted) {
        setState(() => classStudents = List<dynamic>.from(res.data ?? []));
      }
    } catch (_) {
      widget.onShowToast("Failed to load students", isError: true);
    } finally {
      if (mounted) setState(() => loadingStudents = false);
    }
  }

  Future<void> _handleSubmit() async {
    final titleText = _titleCtrl.text.trim();
    final double amt = double.tryParse(_amountCtrl.text.trim()) ?? 0;

    if (titleText.isEmpty) {
      widget.onShowToast(
        "Enter a charge title (e.g. ID Card Fee, Fine)! ⚠️",
        isError: true,
      );
      return;
    }
    if (amt <= 0) {
      widget.onShowToast("Enter a valid ₹ amount! ⚠️", isError: true);
      return;
    }
    if (targetType == 'STUDENTS' && selectedStudentIds.isEmpty) {
      widget.onShowToast("Select at least one student! ⚠️", isError: true);
      return;
    }
    if (targetType == 'CLASSES' && selectedClasses.isEmpty) {
      widget.onShowToast("Select at least one class! ⚠️", isError: true);
      return;
    }

    setState(() => saving = true);
    try {
      final res = await ApiClient.dio.post('/fees/extra-charges/create', data: {
        'targetType': targetType,
        'selectedClasses': selectedClasses,
        'studentIds': selectedStudentIds,
        'title': titleText,
        'category': category,
        'amount': amt,
        'reason': _reasonCtrl.text.trim(),
        'appliedDate': DateFormat('yyyy-MM-dd').format(appliedDate),
      });
      widget.onShowToast(
        res.data?['message'] ?? "Extra charge applied! ✅",
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      String err = "Failed to apply charge ❌";
      if (e is DioException) {
        err = e.response?.data?['message'] ?? err;
      }
      widget.onShowToast(err, isError: true);
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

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

    final List<dynamic> visibleStudents = classStudents.where((s) {
      final q = studentPickerSearch.toLowerCase().trim();
      if (q.isEmpty) return true;
      return (s['name'] ?? '').toString().toLowerCase().contains(q) ||
          (s['enrollmentNo'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    final bool allVisibleSelected = visibleStudents.isNotEmpty &&
        visibleStudents.every(
          (s) => selectedStudentIds.contains(s['_id'].toString()),
        );

    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Container(
        height: MediaQuery.of(context).size.height * 0.90,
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
                          "Add Extra Charge / Fine",
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                            fontStyle: FontStyle.italic,
                          ),
                        ),
                        Text(
                          "Adds instantly to student dues with reason",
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
                    // STEP 1: TARGET SCOPE OR LOCKED STUDENT
                    if (lockedStudentInfo != null) ...[
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: const Color(0xFF42A5F5)
                              .withValues(alpha: isDarkMode ? 0.16 : 0.09),
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(
                            color:
                                const Color(0xFF42A5F5).withValues(alpha: 0.35),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    "SELECTED STUDENT",
                                    style: TextStyle(
                                      fontSize: 9,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF42A5F5),
                                      letterSpacing: 1,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    (lockedStudentInfo!['name'] ?? '')
                                        .toString(),
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                    ),
                                  ),
                                  Text(
                                    "Class ${lockedStudentInfo!['grade'] ?? ''} • ID: ${lockedStudentInfo!['enrollmentNo'] ?? ''}",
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
                              onTap: () {
                                setState(() {
                                  lockedStudentInfo = null;
                                  selectedStudentIds = [];
                                });
                              },
                              child: const Text(
                                "CHANGE",
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF42A5F5),
                                  decoration: TextDecoration.underline,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ] else ...[
                      Text(
                        "1. APPLY TO (CHOOSE TARGET)",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          _targetScopeTab(
                            id: 'STUDENTS',
                            label: 'Students',
                            icon: Icons.people_alt_rounded,
                            inputBg: inputBg,
                            cardBorder: cardBorder,
                            textSecondary: textSecondary,
                          ),
                          const SizedBox(width: 8),
                          _targetScopeTab(
                            id: 'CLASSES',
                            label: 'Class(es)',
                            icon: Icons.layers_rounded,
                            inputBg: inputBg,
                            cardBorder: cardBorder,
                            textSecondary: textSecondary,
                          ),
                          const SizedBox(width: 8),
                          _targetScopeTab(
                            id: 'SCHOOL',
                            label: 'All School',
                            icon: Icons.school_rounded,
                            inputBg: inputBg,
                            cardBorder: cardBorder,
                            textSecondary: textSecondary,
                          ),
                        ],
                      ),

                      const SizedBox(height: 14),

                      // MODE A: SPECIFIC STUDENTS (MULTI-SELECT FROM CLASS)
                      if (targetType == 'STUDENTS')
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: inputBg,
                            borderRadius: BorderRadius.circular(22),
                            border: Border.all(color: cardBorder),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: 12),
                                decoration: BoxDecoration(
                                  color: sheetBg,
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(color: cardBorder),
                                ),
                                child: DropdownButtonHideUnderline(
                                  child: DropdownButton<String>(
                                    isExpanded: true,
                                    dropdownColor: sheetBg,
                                    value: activeClassForStudents.isEmpty
                                        ? null
                                        : activeClassForStudents,
                                    hint: Text(
                                      "Choose Class to pick student(s)...",
                                      style: TextStyle(
                                        fontSize: 12,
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
                                      if (val != null) {
                                        _onClassPickForStudents(val);
                                      }
                                    },
                                  ),
                                ),
                              ),
                              if (loadingStudents)
                                const Padding(
                                  padding: EdgeInsets.symmetric(vertical: 18),
                                  child: Center(
                                    child: SizedBox(
                                      width: 20,
                                      height: 20,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2.2,
                                        color: Color(0xFF42A5F5),
                                      ),
                                    ),
                                  ),
                                )
                              else if (classStudents.isNotEmpty) ...[
                                const SizedBox(height: 10),
                                Container(
                                  decoration: BoxDecoration(
                                    color: sheetBg,
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: TextField(
                                    controller: _studentSearchCtrl,
                                    onChanged: (v) =>
                                        setState(() => studentPickerSearch = v),
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: textPrimary,
                                    ),
                                    decoration: InputDecoration(
                                      prefixIcon: Icon(Icons.search,
                                          size: 17, color: textSecondary),
                                      hintText: "Filter student...",
                                      hintStyle: TextStyle(
                                        fontSize: 11,
                                        color: textSecondary,
                                      ),
                                      border: InputBorder.none,
                                      contentPadding:
                                          const EdgeInsets.symmetric(
                                        vertical: 12,
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 10),
                                Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  children: [
                                    Text(
                                      "${selectedStudentIds.length} STUDENT(S) SELECTED",
                                      style: const TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w900,
                                        color: Color(0xFF42A5F5),
                                        letterSpacing: 0.7,
                                      ),
                                    ),
                                    GestureDetector(
                                      onTap: () {
                                        final visIds = visibleStudents
                                            .map((s) => s['_id'].toString())
                                            .toList();
                                        setState(() {
                                          if (allVisibleSelected) {
                                            selectedStudentIds.removeWhere(
                                              (id) => visIds.contains(id),
                                            );
                                          } else {
                                            for (final id in visIds) {
                                              if (!selectedStudentIds
                                                  .contains(id)) {
                                                selectedStudentIds.add(id);
                                              }
                                            }
                                          }
                                        });
                                      },
                                      child: Text(
                                        allVisibleSelected
                                            ? "CLEAR ALL"
                                            : "SELECT ALL",
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.w900,
                                          color: textSecondary,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                ConstrainedBox(
                                  constraints:
                                      const BoxConstraints(maxHeight: 180),
                                  child: ListView.builder(
                                    shrinkWrap: true,
                                    itemCount: visibleStudents.length,
                                    itemBuilder: (context, idx) {
                                      final stu = visibleStudents[idx];
                                      final id = stu['_id'].toString();
                                      final checked =
                                          selectedStudentIds.contains(id);
                                      return GestureDetector(
                                        onTap: () {
                                          setState(() {
                                            if (checked) {
                                              selectedStudentIds.remove(id);
                                            } else {
                                              selectedStudentIds.add(id);
                                            }
                                          });
                                        },
                                        child: Container(
                                          margin:
                                              const EdgeInsets.only(bottom: 6),
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 12,
                                            vertical: 10,
                                          ),
                                          decoration: BoxDecoration(
                                            color: checked
                                                ? const Color(0xFF42A5F5)
                                                    .withValues(
                                                    alpha:
                                                        isDarkMode ? 0.18 : 0.1,
                                                  )
                                                : sheetBg,
                                            borderRadius:
                                                BorderRadius.circular(14),
                                            border: Border.all(
                                              color: checked
                                                  ? const Color(0xFF42A5F5)
                                                  : cardBorder,
                                            ),
                                          ),
                                          child: Row(
                                            children: [
                                              Icon(
                                                checked
                                                    ? Icons.check_box_rounded
                                                    : Icons
                                                        .check_box_outline_blank_rounded,
                                                color: checked
                                                    ? const Color(0xFF42A5F5)
                                                    : textSecondary,
                                                size: 19,
                                              ),
                                              const SizedBox(width: 10),
                                              Expanded(
                                                child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      (stu['name'] ?? '')
                                                          .toString(),
                                                      maxLines: 1,
                                                      overflow:
                                                          TextOverflow.ellipsis,
                                                      style: TextStyle(
                                                        fontSize: 12,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color: textPrimary,
                                                      ),
                                                    ),
                                                    Text(
                                                      (stu['enrollmentNo'] ??
                                                              '')
                                                          .toString(),
                                                      style: TextStyle(
                                                        fontSize: 9.5,
                                                        fontWeight:
                                                            FontWeight.bold,
                                                        color: textSecondary,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      );
                                    },
                                  ),
                                ),
                              ] else if (activeClassForStudents.isNotEmpty) ...[
                                const SizedBox(height: 12),
                                Center(
                                  child: Text(
                                    "No active students in this class.",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                      color: textSecondary,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),

                      // MODE B: SPECIFIC CLASS(ES) MULTI-CHIP
                      if (targetType == 'CLASSES')
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: inputBg,
                            borderRadius: BorderRadius.circular(22),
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
                                    "SELECT CLASSES (${selectedClasses.length})",
                                    style: const TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF42A5F5),
                                      letterSpacing: 0.7,
                                    ),
                                  ),
                                  GestureDetector(
                                    onTap: () {
                                      setState(() {
                                        if (selectedClasses.length ==
                                            widget.classes.length) {
                                          selectedClasses = [];
                                        } else {
                                          selectedClasses =
                                              List<String>.from(widget.classes);
                                        }
                                      });
                                    },
                                    child: Text(
                                      selectedClasses.length ==
                                              widget.classes.length
                                          ? "CLEAR ALL"
                                          : "SELECT ALL",
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w900,
                                        color: textSecondary,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: widget.classes.map((cls) {
                                  final active = selectedClasses.contains(cls);
                                  return GestureDetector(
                                    onTap: () {
                                      setState(() {
                                        if (active) {
                                          selectedClasses.remove(cls);
                                        } else {
                                          selectedClasses.add(cls);
                                        }
                                      });
                                    },
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 12,
                                        vertical: 8,
                                      ),
                                      decoration: BoxDecoration(
                                        color: active
                                            ? const Color(0xFF42A5F5)
                                            : sheetBg,
                                        borderRadius: BorderRadius.circular(12),
                                        border: Border.all(
                                          color: active
                                              ? const Color(0xFF42A5F5)
                                              : cardBorder,
                                        ),
                                      ),
                                      child: Text(
                                        "CLASS ${cls.toUpperCase()}",
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.w900,
                                          color: active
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

                      // MODE C: WHOLE SCHOOL INFO BANNER
                      if (targetType == 'SCHOOL')
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF59E0B).withValues(
                              alpha: isDarkMode ? 0.16 : 0.1,
                            ),
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(
                              color: const Color(0xFFF59E0B)
                                  .withValues(alpha: 0.35),
                            ),
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.school_rounded,
                                color: Color(0xFFF59E0B),
                                size: 22,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Text(
                                  "This charge will be applied to all active students across every class for the current session.",
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                    height: 1.4,
                                    color: isDarkMode
                                        ? const Color(0xFFFCD34D)
                                        : const Color(0xFF92400E),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],

                    const SizedBox(height: 16),

                    // QUICK PRESETS
                    Text(
                      "QUICK PRESETS (OPTIONAL)",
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
                      children: _kQuickPresets.map((p) {
                        return GestureDetector(
                          onTap: () {
                            setState(() {
                              _titleCtrl.text = p['title']!;
                              category = p['category']!;
                              _amountCtrl.text = p['amount']!;
                              _reasonCtrl.text = p['reason']!;
                            });
                          },
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 11,
                              vertical: 7,
                            ),
                            decoration: BoxDecoration(
                              color: const Color(0xFF42A5F5)
                                  .withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: const Color(0xFF42A5F5)
                                    .withValues(alpha: 0.3),
                              ),
                            ),
                            child: Text(
                              p['label']!.toUpperCase(),
                              style: const TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF42A5F5),
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),

                    const SizedBox(height: 16),

                    // CHARGE TITLE
                    Text(
                      "CHARGE TITLE *",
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
                        controller: _titleCtrl,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.bold,
                          color: textPrimary,
                        ),
                        decoration: InputDecoration(
                          hintText: "e.g. ID Card Fee, Window Damage Fine",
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

                    const SizedBox(height: 14),

                    // CATEGORY DROPDOWN
                    Text(
                      "CATEGORY",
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
                          value: _kChargeCategories.contains(category)
                              ? category
                              : _kChargeCategories.first,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                          ),
                          items: _kChargeCategories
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

                    // AMOUNT + DATE ROW
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "AMOUNT (₹) *",
                                style: TextStyle(
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w900,
                                  color: textSecondary,
                                  letterSpacing: 1.1,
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
                                  controller: _amountCtrl,
                                  keyboardType: TextInputType.number,
                                  style: TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                  decoration: InputDecoration(
                                    prefixText: "  ₹  ",
                                    prefixStyle: const TextStyle(
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF42A5F5),
                                      fontSize: 14,
                                    ),
                                    hintText: "100",
                                    hintStyle: TextStyle(
                                      fontSize: 12,
                                      color: textSecondary,
                                    ),
                                    border: InputBorder.none,
                                    contentPadding: const EdgeInsets.symmetric(
                                      vertical: 14,
                                      horizontal: 8,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "CHARGE DATE",
                                style: TextStyle(
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w900,
                                  color: textSecondary,
                                  letterSpacing: 1.1,
                                ),
                              ),
                              const SizedBox(height: 6),
                              GestureDetector(
                                onTap: () async {
                                  final DateTime? picked = await showDatePicker(
                                    context: context,
                                    initialDate: appliedDate,
                                    firstDate: DateTime(2020),
                                    lastDate: DateTime(2035),
                                    builder: (dateCtx, child) {
                                      return Theme(
                                        data: Theme.of(dateCtx).copyWith(
                                          colorScheme: isDarkMode
                                              ? const ColorScheme.dark(
                                                  primary: Color(0xFF42A5F5),
                                                  onPrimary: Colors.white,
                                                  surface: Color(0xFF1E293B),
                                                  onSurface: Colors.white,
                                                )
                                              : const ColorScheme.light(
                                                  primary: Color(0xFF42A5F5),
                                                  onPrimary: Colors.white,
                                                  surface: Colors.white,
                                                  onSurface: Color(0xFF1E293B),
                                                ),
                                        ),
                                        child: child!,
                                      );
                                    },
                                  );
                                  if (picked != null) {
                                    setState(() => appliedDate = picked);
                                  }
                                },
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 14,
                                  ),
                                  decoration: BoxDecoration(
                                    color: inputBg,
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        DateFormat('dd MMM yyyy')
                                            .format(appliedDate),
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                      const Icon(
                                        Icons.calendar_month_rounded,
                                        size: 16,
                                        color: Color(0xFF42A5F5),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),

                    const SizedBox(height: 14),

                    // REASON / DETAILS
                    Text(
                      "REASON / DETAILS (SHOWN TO STUDENT & PARENTS)",
                      style: TextStyle(
                        fontSize: 9.5,
                        fontWeight: FontWeight.w900,
                        color: textSecondary,
                        letterSpacing: 1.1,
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
                        controller: _reasonCtrl,
                        maxLines: 3,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.bold,
                          color: textPrimary,
                        ),
                        decoration: InputDecoration(
                          hintText:
                              "e.g. Broke classroom desk / Monthly ID card issue...",
                          hintStyle: TextStyle(
                            fontSize: 12,
                            color: textSecondary,
                          ),
                          border: InputBorder.none,
                          contentPadding: const EdgeInsets.all(14),
                        ),
                      ),
                    ),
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
                      onTap:
                          saving ? null : () => Navigator.pop(context, false),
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
                      onTap: saving ? null : _handleSubmit,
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
                                    "APPLY CHARGE",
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
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _targetScopeTab({
    required String id,
    required String label,
    required IconData icon,
    required Color inputBg,
    required Color cardBorder,
    required Color textSecondary,
  }) {
    final bool active = targetType == id;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => targetType = id),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
          decoration: BoxDecoration(
            color: active ? const Color(0xFF42A5F5) : inputBg,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: active ? const Color(0xFF42A5F5) : cardBorder,
            ),
          ),
          child: Column(
            children: [
              Icon(
                icon,
                size: 18,
                color: active ? Colors.white : textSecondary,
              ),
              const SizedBox(height: 5),
              Text(
                label.toUpperCase(),
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 9.5,
                  fontWeight: FontWeight.w900,
                  color: active ? Colors.white : textSecondary,
                  letterSpacing: 0.5,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}