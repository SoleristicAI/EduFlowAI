import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';

class FinanceDashboard extends ConsumerStatefulWidget {
  final String? searchQuery;
  const FinanceDashboard({super.key, this.searchQuery});

  @override
  ConsumerState<FinanceDashboard> createState() => _FinanceDashboardState();
}

class _FinanceDashboardState extends ConsumerState<FinanceDashboard> {
  bool isLoading = true;
  bool isRefreshing = false;
  Timer? _pollingTimer;
  DateTime? _lastPressedAt;

  Map<String, dynamic> stats = {
    'collectedToday': 0,
    'collectedMonth': 0,
    'recentPayments': [],
    'pendingCount': 0,
  };

  Map<String, dynamic> concessionSummary = {
    'totalStudents': 0,
    'totalMonthlyWaived': 0,
  };

  Map<String, dynamic> extraChargesSummary = {
    'totalAmountBilled': 0,
    'affectedStudents': 0,
  };

  Map<String, dynamic> alumniSummary = {
    'pendingCount': 0,
    'totalPendingAmount': 0,
  };

  bool showAllSlips = false;
  String slipFilter = 'ALL'; // ALL | Academic | Transport
  Map<String, dynamic>? newPaymentAlert;

  // Session States
  String? activeSession;
  List<String> availableSessions = [];

  @override
  void initState() {
    super.initState();
    _initSession();
  }

  @override
  void dispose() {
    _pollingTimer?.cancel();
    super.dispose();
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
        _fetchStats(sessionParam: activeSession);
        _pollingTimer = Timer.periodic(
          const Duration(seconds: 10),
          (_) => _fetchStats(isPolling: true, sessionParam: activeSession),
        );
      }
    } catch (e) {
      _fetchStats();
    }
  }

  Future<void> _fetchStats({
    bool isRefresh = false,
    bool isPolling = false,
    String? sessionParam,
  }) async {
    if (!isRefresh && !isPolling && mounted) setState(() => isLoading = true);
    if (isRefresh && mounted) setState(() => isRefreshing = true);

    try {
      final String sessionQuery = sessionParam != null
          ? '?session=${Uri.encodeComponent(sessionParam)}'
          : '';

      final statsRes = await ApiClient.dio.get('/users/finance/stats');
      final summaryRes =
          await ApiClient.dio.get('/fees/reports/summary$sessionQuery');

      if (mounted) {
        Map<String, dynamic> data =
            Map<String, dynamic>.from(statsRes.data ?? {});
        List<dynamic> history = summaryRes.data['history'] ?? [];

        List<dynamic> sessionRecentPayments = history.map((p) {
          DateTime? d;
          try {
            d = DateTime.parse(p['date']);
          } catch (_) {}
          return {
            '_id': p['_id'],
            'studentName': p['student']?['name'] ?? 'Unknown',
            'grade': p['student']?['grade'] ?? 'N/A',
            'amount': p['amountPaid'] ?? 0,
            'paymentMode': p['paymentMode'] ?? 'CASH',
            'feeType': p['feeType'] ?? 'Academic',
            'date': d != null ? DateFormat('dd MMM').format(d) : '',
            'time': d != null ? DateFormat('hh:mm a').format(d) : '',
          };
        }).toList();

        data['recentPayments'] = sessionRecentPayments;

        // Exact pending approvals count (including UTR-only proofs from gateway feed)
        try {
          final feedRes = await ApiClient.dio
              .get('/fees/gateway/activity-feed$sessionQuery');
          if (feedRes.data?['pending'] is List) {
            data['pendingCount'] = (feedRes.data['pending'] as List).length;
          }
        } catch (_) {}

        List<dynamic> oldPayments = stats['recentPayments'] ?? [];
        List<dynamic> newPayments = data['recentPayments'] ?? [];

        if (oldPayments.isNotEmpty && newPayments.isNotEmpty) {
          String latestOldId = oldPayments[0]['_id'].toString();
          String latestNewId = newPayments[0]['_id'].toString();

          if (latestNewId != latestOldId) {
            setState(() => newPaymentAlert = newPayments[0]);
            Future.delayed(const Duration(seconds: 7), () {
              if (mounted) setState(() => newPaymentAlert = null);
            });
          }
        }

        // Fetch live Concessions summary safely
        Map<String, dynamic> nextConcessionSummary = concessionSummary;
        try {
          final concRes =
              await ApiClient.dio.get('/fees/concessions/list$sessionQuery');
          if (concRes.data?['stats'] != null) {
            nextConcessionSummary = {
              'totalStudents': concRes.data['stats']['totalStudents'] ?? 0,
              'totalMonthlyWaived':
                  concRes.data['stats']['totalMonthlyWaived'] ?? 0,
            };
          }
        } catch (_) {}

        // Fetch live Extra Charges & Fines summary safely
        Map<String, dynamic> nextExtraSummary = extraChargesSummary;
        try {
          final extraRes =
              await ApiClient.dio.get('/fees/extra-charges/list$sessionQuery');
          if (extraRes.data?['stats'] != null) {
            nextExtraSummary = {
              'totalAmountBilled':
                  extraRes.data['stats']['totalAmountBilled'] ?? 0,
              'affectedStudents':
                  extraRes.data['stats']['affectedStudents'] ?? 0,
            };
          }
        } catch (_) {}

        // Fetch live Alumni Pending Dues summary safely
        Map<String, dynamic> nextAlumniSummary = alumniSummary;
        try {
          final alumniRes = await ApiClient.dio.get('/fees/alumni/list');
          if (alumniRes.data?['stats'] != null) {
            nextAlumniSummary = {
              'pendingCount': alumniRes.data['stats']['pendingCount'] ?? 0,
              'totalPendingAmount':
                  alumniRes.data['stats']['totalPendingAmount'] ?? 0,
            };
          }
        } catch (_) {}

        if (mounted) {
          setState(() {
            stats = data;
            concessionSummary = nextConcessionSummary;
            extraChargesSummary = nextExtraSummary;
            alumniSummary = nextAlumniSummary;
            isLoading = false;
            isRefreshing = false;
          });
        }
      }
    } catch (e) {
      debugPrint("Finance Stats Error: $e");
      if (mounted) {
        setState(() {
          if (!isPolling) isLoading = false;
          isRefreshing = false;
        });
      }
    }
  }

  Future<void> _navigateAndRefresh(String path) async {
    await context.push(path);
    if (mounted) {
      _fetchStats(isRefresh: true, sessionParam: activeSession);
    }
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color subCardBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    if (isLoading) {
      return Container(
        color: Colors.transparent,
        padding: const EdgeInsets.symmetric(vertical: 80),
        alignment: Alignment.center,
        child: const CircularProgressIndicator(
          color: Color(0xFF42A5F5),
          strokeWidth: 4,
        ),
      );
    }

    final num collectedToday = (stats['collectedToday'] ?? 0) as num;
    final num collectedMonth = (stats['collectedMonth'] ?? 0) as num;
    final int pendingCount = ((stats['pendingCount'] ?? 0) as num).toInt();
    final int discountStudents =
        ((concessionSummary['totalStudents'] ?? 0) as num).toInt();
    final num monthlyWaived =
        (concessionSummary['totalMonthlyWaived'] ?? 0) as num;

    final String query = (widget.searchQuery ?? '').toLowerCase().trim();

    final bool showConcessionBanner = query.isEmpty ||
        'discounts & scholarships concessions custom fee'.contains(query);
    final num totalExtraBilled =
        (extraChargesSummary['totalAmountBilled'] ?? 0) as num;
    final int extraAffectedStudents =
        ((extraChargesSummary['affectedStudents'] ?? 0) as num).toInt();

    final bool showExtraChargesBanner = query.isEmpty ||
        'extra charges & fines id card penalty ad-hoc fine'.contains(query);

    final int alumniPendingCount =
        ((alumniSummary['pendingCount'] ?? 0) as num).toInt();
    final num alumniPendingAmount =
        (alumniSummary['totalPendingAmount'] ?? 0) as num;

    final bool showAlumniBanner = query.isEmpty ||
        'alumni dues tc clearance passed out graduate pending'.contains(query);

    final List<Map<String, dynamic>> statCards = [
      {
        'label': "Walk-In Fee POS",
        'subtitle': "Today: ₹${NumberFormat('#,##0').format(collectedToday)}",
        'icon': Icons.account_balance_wallet_rounded,
        'color': const Color(0xFF42A5F5),
        'path': '/finance/add-payment',
      },
      {
        'label': "Fee Reports",
        'subtitle': "Month: ₹${NumberFormat('#,##0').format(collectedMonth)}",
        'icon': Icons.trending_up_rounded,
        'color': const Color(0xFF10B981),
        'path': '/finance/reports',
      },
      {
        'label': "Students Fees",
        'subtitle': "Class ledgers & dues",
        'icon': Icons.people_alt_rounded,
        'color': const Color(0xFFF97316),
        'path': '/finance/fees-tracker',
      },
      {
        'label': "Fee Structure",
        'subtitle': "Custom fields & clone",
        'icon': Icons.layers_rounded,
        'color': const Color(0xFF3B82F6),
        'path': '/finance/fee-setup',
      },
      {
        'label': "Eazypay & UPI",
        'subtitle': pendingCount > 0
            ? "$pendingCount pending verify"
            : "Gateway, UPI & Bank",
        'icon': Icons.verified_user_rounded,
        'color': const Color(0xFF14B8A6),
        'path': '/finance/gateway',
        'badge': pendingCount,
      },
      {
        'label': "Fees Notice Hub",
        'subtitle': "Templates & defaulters",
        'icon': Icons.campaign_rounded,
        'color': const Color(0xFFF43F5E),
        'path': '/finance/fees-notice',
      },
    ];

    final filteredCards = statCards.where((card) {
      if (query.isEmpty) return true;
      return card['label'].toString().toLowerCase().contains(query) ||
          card['subtitle'].toString().toLowerCase().contains(query);
    }).toList();

    final List<dynamic> allRecent = stats['recentPayments'] ?? [];
    final List<dynamic> filteredRecent = allRecent.where((p) {
      if (slipFilter == 'ALL') return true;
      final isBus = p['feeType'] == 'Transport';
      return slipFilter == 'Transport' ? isBus : !isBus;
    }).toList();

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;

        final now = DateTime.now();
        if (_lastPressedAt == null ||
            now.difference(_lastPressedAt!) > const Duration(seconds: 2)) {
          _lastPressedAt = now;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              elevation: 0,
              backgroundColor: Colors.transparent,
              duration: const Duration(seconds: 2),
              behavior: SnackBarBehavior.floating,
              margin: const EdgeInsets.only(bottom: 740, left: 35, right: 35),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(28),
              ),
              content: Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 22, vertical: 16),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.36),
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(
                    color: Colors.white.withValues(alpha: 0.18),
                    width: 1.2,
                  ),
                ),
                child: const Text(
                  "Press BACK again to EXIT app",
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontStyle: FontStyle.italic,
                    color: Color(0xFFE2E8F0),
                    fontSize: 10,
                    letterSpacing: 0.5,
                  ),
                ),
              ),
            ),
          );
        } else {
          SystemNavigator.pop();
        }
      },
      child: Container(
        color: Colors.transparent,
        child: Stack(
          children: [
            RefreshIndicator(
              color: const Color(0xFF42A5F5),
              backgroundColor: cardColor,
              onRefresh: () =>
                  _fetchStats(isRefresh: true, sessionParam: activeSession),
              child: SingleChildScrollView(
                primary: false,
                physics: const BouncingScrollPhysics(),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 90),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // ======================================================
                      // 1. EXECUTIVE FINANCE HERO CARD
                      // ======================================================
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(22),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            colors: isDarkMode
                                ? [
                                    const Color(0xFF0F172A),
                                    const Color(0xFF1E3A8A),
                                  ]
                                : [
                                    const Color(0xFF0F172A),
                                    const Color(0xFF1E293B),
                                    const Color(0xFF0E3A66),
                                  ],
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                          ),
                          borderRadius: BorderRadius.circular(32),
                          border: Border.all(
                            color: Colors.white.withValues(alpha: 0.12),
                          ),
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
                            // Top Row: Live Sync Badge + Session Switcher + Manual Refresh
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 5,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.12),
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Container(
                                        width: 7,
                                        height: 7,
                                        decoration: const BoxDecoration(
                                          color: Color(0xFF34D399),
                                          shape: BoxShape.circle,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      const Text(
                                        "FINANCE DESK • LIVE",
                                        style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white,
                                          letterSpacing: 1.3,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Row(
                                  children: [
                                    PopupMenuButton<String>(
                                      initialValue: activeSession,
                                      position: PopupMenuPosition.under,
                                      color: cardColor,
                                      elevation: 8,
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(16),
                                      ),
                                      onSelected: (String newValue) {
                                        setState(
                                            () => activeSession = newValue);
                                        _fetchStats(
                                            isRefresh: true,
                                            sessionParam: newValue);
                                      },
                                      itemBuilder: (BuildContext context) {
                                        return availableSessions.map((session) {
                                          return PopupMenuItem<String>(
                                            value: session,
                                            child: Text(
                                              session,
                                              style: TextStyle(
                                                fontWeight: FontWeight.w900,
                                                fontStyle: FontStyle.italic,
                                                color: activeSession == session
                                                    ? const Color(0xFF42A5F5)
                                                    : textColorPrimary,
                                              ),
                                            ),
                                          );
                                        }).toList();
                                      },
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 11,
                                          vertical: 6,
                                        ),
                                        decoration: BoxDecoration(
                                          color: Colors.white
                                              .withValues(alpha: 0.14),
                                          borderRadius:
                                              BorderRadius.circular(14),
                                          border: Border.all(
                                            color: Colors.white
                                                .withValues(alpha: 0.2),
                                          ),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            const Icon(
                                              Icons.history,
                                              color: Color(0xFF42A5F5),
                                              size: 13,
                                            ),
                                            const SizedBox(width: 4),
                                            Text(
                                              activeSession ?? '...',
                                              style: const TextStyle(
                                                color: Colors.white,
                                                fontWeight: FontWeight.w900,
                                                fontSize: 10,
                                                letterSpacing: 0.8,
                                              ),
                                            ),
                                            const Icon(
                                              Icons.arrow_drop_down,
                                              color: Colors.white70,
                                              size: 16,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    GestureDetector(
                                      onTap: isRefreshing
                                          ? null
                                          : () => _fetchStats(
                                              isRefresh: true,
                                              sessionParam: activeSession),
                                      child: Container(
                                        padding: const EdgeInsets.all(7),
                                        decoration: BoxDecoration(
                                          color: Colors.white
                                              .withValues(alpha: 0.14),
                                          borderRadius:
                                              BorderRadius.circular(12),
                                          border: Border.all(
                                            color: Colors.white
                                                .withValues(alpha: 0.2),
                                          ),
                                        ),
                                        child: isRefreshing
                                            ? const SizedBox(
                                                width: 14,
                                                height: 14,
                                                child:
                                                    CircularProgressIndicator(
                                                  strokeWidth: 2,
                                                  color: Colors.white,
                                                ),
                                              )
                                            : const Icon(
                                                Icons.refresh_rounded,
                                                color: Colors.white,
                                                size: 15,
                                              ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),

                            const SizedBox(height: 18),

                            // Collection KPI Split
                            Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        "TODAY'S INFLOW",
                                        style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white
                                              .withValues(alpha: 0.65),
                                          letterSpacing: 1.4,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        "₹${NumberFormat('#,##0').format(collectedToday)}",
                                        style: const TextStyle(
                                          fontSize: 24,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white,
                                          fontStyle: FontStyle.italic,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Container(
                                  width: 1,
                                  height: 42,
                                  color: Colors.white.withValues(alpha: 0.15),
                                ),
                                const SizedBox(width: 16),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        "THIS MONTH",
                                        style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white
                                              .withValues(alpha: 0.65),
                                          letterSpacing: 1.4,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        "₹${NumberFormat('#,##0').format(collectedMonth)}",
                                        style: const TextStyle(
                                          fontSize: 24,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFF34D399),
                                          fontStyle: FontStyle.italic,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),

                            const SizedBox(height: 18),

                            // Quick Action Buttons Row
                            Row(
                              children: [
                                Expanded(
                                  child: GestureDetector(
                                    onTap: () => _navigateAndRefresh(
                                        '/finance/add-payment'),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 12),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF42A5F5),
                                        borderRadius: BorderRadius.circular(18),
                                      ),
                                      child: const Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Icon(Icons.add_rounded,
                                              color: Colors.white, size: 17),
                                          SizedBox(width: 6),
                                          Text(
                                            "COLLECT FEE",
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                              letterSpacing: 1,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: GestureDetector(
                                    onTap: () => _navigateAndRefresh(
                                        '/finance/concessions'),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 12),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF10B981),
                                        borderRadius: BorderRadius.circular(18),
                                      ),
                                      child: const Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Icon(Icons.percent_rounded,
                                              color: Colors.white, size: 15),
                                          SizedBox(width: 6),
                                          Text(
                                            "GRANT DISCOUNT",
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
                              ],
                            ),
                          ],
                        ),
                      ).animate().fadeIn(duration: 350.ms).slideY(begin: 0.08),

                      const SizedBox(height: 16),

                      // ======================================================
                      // 2. FEATURED DISCOUNTS & SCHOLARSHIPS CARD
                      // ======================================================
                      if (showConcessionBanner) ...[
                        GestureDetector(
                          onTap: () =>
                              _navigateAndRefresh('/finance/concessions'),
                          child: Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(20),
                            decoration: BoxDecoration(
                              color: isDarkMode
                                  ? const Color(0xFF064E3B)
                                      .withValues(alpha: 0.45)
                                  : const Color(0xFFECFDF5),
                              borderRadius: BorderRadius.circular(28),
                              border: Border.all(
                                color: isDarkMode
                                    ? const Color(0xFF059669)
                                    : const Color(0xFFA7F3D0),
                                width: 1.5,
                              ),
                              boxShadow: const [
                                BoxShadow(
                                  color: Colors.black12,
                                  blurRadius: 10,
                                  offset: Offset(0, 4),
                                ),
                              ],
                            ),
                            child: Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF10B981),
                                    borderRadius: BorderRadius.circular(18),
                                  ),
                                  child: const Icon(
                                    Icons.workspace_premium_rounded,
                                    color: Colors.white,
                                    size: 24,
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        "DISCOUNTS & SCHOLARSHIPS",
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w900,
                                          color: isDarkMode
                                              ? Colors.white
                                              : const Color(0xFF065F46),
                                          fontStyle: FontStyle.italic,
                                          letterSpacing: 0.6,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        discountStudents > 0
                                            ? "$discountStudents active students • ₹${NumberFormat('#,##0').format(monthlyWaived)}/mo waived"
                                            : "Grant % off, fixed discount or custom student fee",
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.bold,
                                          color: isDarkMode
                                              ? Colors.white70
                                              : const Color(0xFF047857),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: isDarkMode
                                        ? Colors.white.withValues(alpha: 0.1)
                                        : Colors.white,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: const Icon(
                                    Icons.arrow_forward_rounded,
                                    color: Color(0xFF10B981),
                                    size: 18,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ).animate().fadeIn(delay: 80.ms).slideY(begin: 0.08),
                        const SizedBox(height: 18),
                      ],

                      // ======================================================
                      // 2B. FEATURED EXTRA CHARGES & FINES CARD
                      // ======================================================
                      if (showExtraChargesBanner) ...[
                        GestureDetector(
                          onTap: () =>
                              _navigateAndRefresh('/finance/extra-charges'),
                          child: Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(20),
                            decoration: BoxDecoration(
                              color: isDarkMode
                                  ? const Color(0xFF312E81)
                                      .withValues(alpha: 0.4)
                                  : const Color(0xFFEEF2FF),
                              borderRadius: BorderRadius.circular(28),
                              border: Border.all(
                                color: isDarkMode
                                    ? const Color(0xFF6366F1)
                                    : const Color(0xFFC7D2FE),
                                width: 1.5,
                              ),
                              boxShadow: const [
                                BoxShadow(
                                  color: Colors.black12,
                                  blurRadius: 10,
                                  offset: Offset(0, 4),
                                ),
                              ],
                            ),
                            child: Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF6366F1),
                                    borderRadius: BorderRadius.circular(18),
                                  ),
                                  child: const Icon(
                                    Icons.receipt_long_rounded,
                                    color: Colors.white,
                                    size: 24,
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        "EXTRA CHARGES & FINES",
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w900,
                                          color: isDarkMode
                                              ? Colors.white
                                              : const Color(0xFF312E81),
                                          fontStyle: FontStyle.italic,
                                          letterSpacing: 0.6,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        extraAffectedStudents > 0
                                            ? "$extraAffectedStudents students • ₹${NumberFormat('#,##0').format(totalExtraBilled)} billed"
                                            : "Add ID card fees, fines or class project charges",
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.bold,
                                          color: isDarkMode
                                              ? Colors.white70
                                              : const Color(0xFF4338CA),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: isDarkMode
                                        ? Colors.white.withValues(alpha: 0.1)
                                        : Colors.white,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: const Icon(
                                    Icons.arrow_forward_rounded,
                                    color: Color(0xFF6366F1),
                                    size: 18,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ).animate().fadeIn(delay: 110.ms).slideY(begin: 0.08),
                        const SizedBox(height: 18),
                      ],

                      // ======================================================
                      // 2C. FEATURED ALUMNI DUES & TC CLEARANCE CARD
                      // ======================================================
                      if (showAlumniBanner) ...[
                        GestureDetector(
                          onTap: () =>
                              _navigateAndRefresh('/finance/alumni-dues'),
                          child: Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(20),
                            decoration: BoxDecoration(
                              color: isDarkMode
                                  ? const Color(0xFF4C0519)
                                      .withValues(alpha: 0.45)
                                  : const Color(0xFFFFF1F2),
                              borderRadius: BorderRadius.circular(28),
                              border: Border.all(
                                color: isDarkMode
                                    ? const Color(0xFFF43F5E)
                                        .withValues(alpha: 0.65)
                                    : const Color(0xFFFECDD3),
                                width: 1.5,
                              ),
                              boxShadow: const [
                                BoxShadow(
                                  color: Colors.black12,
                                  blurRadius: 10,
                                  offset: Offset(0, 4),
                                ),
                              ],
                            ),
                            child: Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF43F5E),
                                    borderRadius: BorderRadius.circular(18),
                                  ),
                                  child: const Icon(
                                    Icons.school_rounded,
                                    color: Colors.white,
                                    size: 24,
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        "ALUMNI DUES & TC HUB",
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w900,
                                          color: isDarkMode
                                              ? Colors.white
                                              : const Color(0xFF881337),
                                          fontStyle: FontStyle.italic,
                                          letterSpacing: 0.6,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        alumniPendingCount > 0
                                            ? "$alumniPendingCount TC holds • ₹${NumberFormat('#,##0').format(alumniPendingAmount)} pending"
                                            : "Recover passed-out dues & verify TC clearance",
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.bold,
                                          color: isDarkMode
                                              ? Colors.white70
                                              : const Color(0xFFBE123C),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: isDarkMode
                                        ? Colors.white.withValues(alpha: 0.1)
                                        : Colors.white,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: const Icon(
                                    Icons.arrow_forward_rounded,
                                    color: Color(0xFFF43F5E),
                                    size: 18,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ).animate().fadeIn(delay: 130.ms).slideY(begin: 0.08),
                        const SizedBox(height: 18),
                      ],

                      // ======================================================
                      // 3. FINANCE MODULES 2x3 GRID
                      // ======================================================
                      GridView.builder(
                        padding: EdgeInsets.zero,
                        physics: const NeverScrollableScrollPhysics(),
                        shrinkWrap: true,
                        gridDelegate:
                            const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 2,
                          crossAxisSpacing: 14,
                          mainAxisSpacing: 14,
                          childAspectRatio: 1.05,
                        ),
                        itemCount: filteredCards.length,
                        itemBuilder: (context, index) {
                          final card = filteredCards[index];
                          final int badgeCount = (card['badge'] ?? 0) as int;
                          final Color accent = card['color'] as Color;

                          return GestureDetector(
                            onTap: () => _navigateAndRefresh(card['path']),
                            child: Container(
                              padding: const EdgeInsets.all(18),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(30),
                                border: Border.all(
                                  color: badgeCount > 0
                                      ? const Color(0xFFF43F5E)
                                          .withValues(alpha: 0.5)
                                      : cardBorder,
                                ),
                                boxShadow: const [
                                  BoxShadow(
                                    color: Colors.black12,
                                    blurRadius: 10,
                                    offset: Offset(0, 4),
                                  ),
                                ],
                              ),
                              child: Stack(
                                children: [
                                  Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.all(11),
                                        decoration: BoxDecoration(
                                          color: accent.withValues(alpha: 0.12),
                                          borderRadius:
                                              BorderRadius.circular(16),
                                        ),
                                        child: Icon(
                                          card['icon'],
                                          color: accent,
                                          size: 22,
                                        ),
                                      ),
                                      const Spacer(),
                                      Text(
                                        card['label'].toString(),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w900,
                                          color: textColorPrimary,
                                          fontStyle: FontStyle.italic,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        card['subtitle'].toString(),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.bold,
                                          color: badgeCount > 0
                                              ? const Color(0xFFF43F5E)
                                              : textColorSecondary,
                                        ),
                                      ),
                                    ],
                                  ),
                                  if (badgeCount > 0)
                                    Positioned(
                                      top: 0,
                                      right: 0,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 7,
                                          vertical: 4,
                                        ),
                                        decoration: const BoxDecoration(
                                          color: Color(0xFFF43F5E),
                                          shape: BoxShape.circle,
                                        ),
                                        child: Text(
                                          badgeCount.toString(),
                                          style: const TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: Colors.white,
                                          ),
                                        ),
                                      )
                                          .animate()
                                          .scale(curve: Curves.easeOutBack),
                                    ),
                                ],
                              ),
                            )
                                .animate()
                                .fadeIn(
                                  delay: Duration(milliseconds: 50 * index),
                                )
                                .slideY(begin: 0.1),
                          );
                        },
                      ),

                      const SizedBox(height: 22),

                      // ======================================================
                      // 4. RECENT TRANSACTIONS FEED (WITH ALL / ACADEMIC / BUS FILTER)
                      // ======================================================
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(22),
                        decoration: BoxDecoration(
                          color: cardColor,
                          borderRadius: BorderRadius.circular(36),
                          border: Border.all(color: cardBorder),
                          boxShadow: const [
                            BoxShadow(
                              color: Colors.black12,
                              blurRadius: 15,
                              offset: Offset(0, 5),
                            ),
                          ],
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.all(8),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF42A5F5)
                                            .withValues(alpha: 0.12),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: const Icon(
                                        Icons.history_rounded,
                                        color: Color(0xFF42A5F5),
                                        size: 17,
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          "RECENT RECEIPTS",
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w900,
                                            color: textColorPrimary,
                                            letterSpacing: 1.5,
                                            fontStyle: FontStyle.italic,
                                          ),
                                        ),
                                        Text(
                                          "Session ${activeSession ?? '...'} • Live Feed",
                                          style: TextStyle(
                                            fontSize: 9,
                                            fontWeight: FontWeight.bold,
                                            color: textColorSecondary,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                                GestureDetector(
                                  onTap: () =>
                                      _navigateAndRefresh('/finance/reports'),
                                  child: const Text(
                                    "ALL →",
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF42A5F5),
                                      letterSpacing: 1,
                                    ),
                                  ),
                                ),
                              ],
                            ),

                            const SizedBox(height: 14),

                            // Filter Pills: All / Academic / Bus
                            Container(
                              padding: const EdgeInsets.all(4),
                              decoration: BoxDecoration(
                                color: subCardBg,
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: cardBorder),
                              ),
                              child: Row(
                                children: [
                                  {'id': 'ALL', 'label': 'ALL'},
                                  {'id': 'Academic', 'label': 'ACADEMIC'},
                                  {'id': 'Transport', 'label': 'BUS'},
                                ].map((tab) {
                                  final active = slipFilter == tab['id'];
                                  return Expanded(
                                    child: GestureDetector(
                                      onTap: () => setState(
                                          () => slipFilter = tab['id']!),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 8),
                                        decoration: BoxDecoration(
                                          color: active
                                              ? const Color(0xFF42A5F5)
                                              : Colors.transparent,
                                          borderRadius:
                                              BorderRadius.circular(10),
                                        ),
                                        child: Text(
                                          tab['label']!,
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                            fontSize: 9.5,
                                            fontWeight: FontWeight.w900,
                                            color: active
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

                            const SizedBox(height: 16),

                            if (filteredRecent.isEmpty)
                              Center(
                                child: Padding(
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 28),
                                  child: Column(
                                    children: [
                                      Icon(
                                        Icons.currency_rupee,
                                        size: 38,
                                        color: textColorSecondary
                                            .withValues(alpha: 0.35),
                                      ),
                                      const SizedBox(height: 10),
                                      Text(
                                        "NO RECEIPTS FOUND",
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.w900,
                                          color: textColorSecondary,
                                          letterSpacing: 1.5,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              )
                            else ...[
                              ...(showAllSlips
                                      ? filteredRecent
                                      : filteredRecent.take(5))
                                  .map((p) {
                                final bool isTransport =
                                    p['feeType'] == 'Transport';
                                return GestureDetector(
                                  onTap: () => context
                                      .push('/finance/receipt/${p['_id']}'),
                                  child: Container(
                                    margin: const EdgeInsets.only(bottom: 10),
                                    padding: const EdgeInsets.all(15),
                                    decoration: BoxDecoration(
                                      color: subCardBg,
                                      borderRadius: BorderRadius.circular(22),
                                      border: Border.all(color: cardBorder),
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
                                                      p['studentName']
                                                          .toString()
                                                          .toUpperCase(),
                                                      maxLines: 1,
                                                      overflow:
                                                          TextOverflow.ellipsis,
                                                      style: TextStyle(
                                                        fontSize: 12,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color: textColorPrimary,
                                                        fontStyle:
                                                            FontStyle.italic,
                                                      ),
                                                    ),
                                                  ),
                                                  const SizedBox(width: 6),
                                                  Container(
                                                    padding: const EdgeInsets
                                                        .symmetric(
                                                      horizontal: 7,
                                                      vertical: 2,
                                                    ),
                                                    decoration: BoxDecoration(
                                                      color: const Color(
                                                              0xFF42A5F5)
                                                          .withValues(
                                                              alpha: 0.12),
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                              8),
                                                    ),
                                                    child: Text(
                                                      (p['paymentMode'] ??
                                                              'CASH')
                                                          .toString()
                                                          .toUpperCase(),
                                                      style: const TextStyle(
                                                        fontSize: 8,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            Color(0xFF42A5F5),
                                                      ),
                                                    ),
                                                  ),
                                                  if (isTransport) ...[
                                                    const SizedBox(width: 4),
                                                    Container(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                        horizontal: 6,
                                                        vertical: 2,
                                                      ),
                                                      decoration: BoxDecoration(
                                                        color: Colors.amber
                                                            .withValues(
                                                                alpha: 0.18),
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(8),
                                                      ),
                                                      child: Text(
                                                        "BUS",
                                                        style: TextStyle(
                                                          fontSize: 8,
                                                          fontWeight:
                                                              FontWeight.w900,
                                                          color: Colors
                                                              .amber.shade700,
                                                        ),
                                                      ),
                                                    ),
                                                  ],
                                                ],
                                              ),
                                              const SizedBox(height: 4),
                                              Text(
                                                "Class ${p['grade']} • ${p['date']} ${p['time'] ?? ''}",
                                                style: TextStyle(
                                                  fontSize: 9,
                                                  fontWeight: FontWeight.w700,
                                                  color: textColorSecondary,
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
                                              "+₹${NumberFormat('#,##0').format(p['amount'] ?? 0)}",
                                              style: const TextStyle(
                                                fontSize: 14,
                                                fontWeight: FontWeight.w900,
                                                color: Color(0xFF10B981),
                                                fontStyle: FontStyle.italic,
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              "SLIP →",
                                              style: TextStyle(
                                                fontSize: 8,
                                                fontWeight: FontWeight.w900,
                                                color: textColorSecondary,
                                                letterSpacing: 0.6,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              }),
                              if (filteredRecent.length > 5)
                                GestureDetector(
                                  onTap: () => setState(
                                      () => showAllSlips = !showAllSlips),
                                  child: Container(
                                    width: double.infinity,
                                    margin: const EdgeInsets.only(top: 10),
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 14),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF42A5F5)
                                          .withValues(alpha: 0.1),
                                      borderRadius: BorderRadius.circular(18),
                                    ),
                                    child: Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Text(
                                          showAllSlips
                                              ? "SHOW LESS"
                                              : "SHOW ALL (${filteredRecent.length})",
                                          style: const TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF42A5F5),
                                            letterSpacing: 1.5,
                                          ),
                                        ),
                                        const SizedBox(width: 4),
                                        Icon(
                                          showAllSlips
                                              ? Icons.keyboard_arrow_up
                                              : Icons.keyboard_arrow_down,
                                          size: 14,
                                          color: const Color(0xFF42A5F5),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                            ],
                          ],
                        ),
                      ).animate().slideY(begin: 0.08),
                    ],
                  ),
                ),
              ),
            ),

            // --- FLOATING INCOMING PAYMENT ALERT ---
            if (newPaymentAlert != null)
              Positioned(
                top: 16,
                left: 16,
                right: 16,
                child: Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: cardColor,
                    borderRadius: BorderRadius.circular(30),
                    border:
                        Border.all(color: const Color(0xFF42A5F5), width: 2),
                    boxShadow: const [
                      BoxShadow(
                        color: Colors.black26,
                        blurRadius: 20,
                        offset: Offset(0, 10),
                      ),
                    ],
                  ),
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: const BoxDecoration(
                          color: Color(0xFF42A5F5),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(Icons.flash_on,
                            color: Colors.white, size: 20),
                      )
                          .animate(onPlay: (c) => c.repeat(reverse: true))
                          .scale(
                            begin: const Offset(1, 1),
                            end: const Offset(1.1, 1.1),
                          ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              "INCOMING PAYMENT",
                              style: TextStyle(
                                fontSize: 9,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF42A5F5),
                                letterSpacing: 1.5,
                              ),
                            ),
                            Text(
                              newPaymentAlert!['studentName']
                                  .toString()
                                  .toUpperCase(),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w900,
                                color: textColorPrimary,
                                fontStyle: FontStyle.italic,
                              ),
                            ),
                            Text(
                              "Class ${newPaymentAlert!['grade']} • Received Now",
                              style: TextStyle(
                                fontSize: 9,
                                fontWeight: FontWeight.w800,
                                color: textColorSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            "₹${NumberFormat('#,##0').format(newPaymentAlert!['amount'] ?? 0)}",
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w900,
                              color: textColorPrimary,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                          const Row(
                            children: [
                              Icon(Icons.check_circle,
                                  size: 10, color: Color(0xFF10B981)),
                              SizedBox(width: 4),
                              Text(
                                "VERIFIED",
                                style: TextStyle(
                                  fontSize: 8,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF10B981),
                                  letterSpacing: 1,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ],
                  ),
                ).animate().slideY(
                      begin: -1.0,
                      duration: 400.ms,
                      curve: Curves.easeOutBack,
                    ),
              ),
          ],
        ),
      ),
    );
  }
}