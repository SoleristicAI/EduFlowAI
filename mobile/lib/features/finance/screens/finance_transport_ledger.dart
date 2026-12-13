import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class FinanceTransportLedger extends ConsumerStatefulWidget {
  final String studentId;
  const FinanceTransportLedger({super.key, required this.studentId});

  @override
  ConsumerState<FinanceTransportLedger> createState() =>
      _FinanceTransportLedgerState();
}

class _FinanceTransportLedgerState
    extends ConsumerState<FinanceTransportLedger> {
  bool isInitialLoading = true;
  Map<String, dynamic>? audit;
  String? activeSession;
  List<String> availableSessions = [];
  bool _isDropdownOpen = false;
  String modeFilter = 'ALL';

  final NumberFormat _inr = NumberFormat('#,##,##0');

  @override
  void initState() {
    super.initState();
    _fetchAudit();
  }

  Future<void> _fetchAudit({bool hideLoader = false, String? session}) async {
    if (!hideLoader && mounted) setState(() => isInitialLoading = true);

    try {
      if (activeSession == null) {
        final sessionRes =
            await ApiClient.dio.get('/users/general/session-info');
        activeSession = sessionRes.data['activeSession'];
        availableSessions = List<String>.from(
            sessionRes.data['allAvailableSessions'] ?? [activeSession]);
      }

      final query = session ?? activeSession ?? '';
      final res = await ApiClient.dio.get(
        '/fees/audit-transport/${widget.studentId}?session=${Uri.encodeComponent(query)}',
      );

      if (mounted) {
        setState(() {
          audit = Map<String, dynamic>.from(res.data ?? {});
          modeFilter = 'ALL';
        });
      }
    } catch (_) {
      _showToast("Transport ledger load error ❌", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _handleRefresh() async {
    await _fetchAudit(hideLoader: true, session: activeSession);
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

  Widget _buildSessionDropdown(bool isDarkMode) {
    if (availableSessions.isEmpty || activeSession == null) {
      return const SizedBox.shrink();
    }

    return PopupMenuButton<String>(
      initialValue: activeSession,
      color: isDarkMode ? const Color(0xFF92400E) : const Color(0xFFF59E0B),
      elevation: 8,
      onOpened: () => setState(() => _isDropdownOpen = true),
      onCanceled: () => setState(() => _isDropdownOpen = false),
      onSelected: (String newValue) {
        setState(() {
          activeSession = newValue;
          _isDropdownOpen = false;
        });
        _fetchAudit(session: newValue);
      },
      itemBuilder: (_) => availableSessions
          .map((session) => PopupMenuItem<String>(
                value: session,
                child: Text(
                  session,
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontStyle: FontStyle.italic,
                    color: activeSession == session
                        ? Colors.white
                        : Colors.white70,
                  ),
                ),
              ))
          .toList(),
      offset: const Offset(0, 45),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 6),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.2),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: Colors.white.withValues(alpha: 0.3)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.history, color: Colors.white, size: 13),
            const SizedBox(width: 6),
            Text(activeSession!,
                style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w900,
                    fontSize: 11,
                    letterSpacing: 1)),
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
    if (isInitialLoading) return const CustomLoader();
    if (audit == null) {
      return Scaffold(
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text("Transport Ledger not found."),
              const SizedBox(height: 12),
              ElevatedButton(
                  onPressed: () => context.pop(), child: const Text("Go Back")),
            ],
          ),
        ),
      );
    }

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

    final student = audit?['student'] ?? {};
    final num grandTotal = (audit?['grandTotal'] ?? 0) as num;
    final num advanceBalance = (audit?['advanceBalance'] ?? 0) as num;
    final bool isFeesDone = grandTotal <= 0;

    final String routeName = (audit?['routeName'] ?? 'Not Assigned').toString();
    final String stopName = (audit?['stopName'] ?? 'N/A').toString();
    final num monthlyRate = (audit?['monthlyRate'] ?? 0) as num;
    final num baseMonthlyRate = (audit?['baseMonthlyRate'] ?? monthlyRate) as num;
    final Map<String, dynamic>? concessionInfo =
        audit?['concessionInfo'] != null
            ? Map<String, dynamic>.from(audit!['concessionInfo'])
            : null;

    final Map<String, dynamic> historyMap =
        Map<String, dynamic>.from(audit?['paymentHistory'] ?? {});

    num totalSessionPaid = 0;
    int totalTxnCount = 0;
    final Set<String> modeSet = {};
    historyMap.forEach((_, recs) {
      for (final r in (recs as List)) {
        totalSessionPaid += (r['amount'] ?? 0) as num;
        totalTxnCount += 1;
        if ((r['mode'] ?? '').toString().isNotEmpty) {
          modeSet.add(r['mode'].toString());
        }
      }
    });
    final availableModes = ['ALL', ...modeSet];

    final filteredHistoryEntries = historyMap.entries
        .map((e) {
          final recs = List<dynamic>.from(e.value ?? []).where((r) {
            if (modeFilter == 'ALL') return true;
            return (r['mode'] ?? '').toString().toLowerCase() ==
                modeFilter.toLowerCase();
          }).toList();
          return MapEntry(e.key, recs);
        })
        .where((e) => e.value.isNotEmpty)
        .toList();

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
          color: const Color(0xFFF59E0B),
          backgroundColor: cardColor,
          onRefresh: _handleRefresh,
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(
                parent: ClampingScrollPhysics()),
            slivers: [
              SliverToBoxAdapter(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // --- CURVED AMBER TRANSPORT HEADER ---
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.only(
                          top: 56, bottom: 76, left: 20, right: 20),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: isDarkMode
                              ? [
                                  const Color(0xFF92400E),
                                  const Color(0xFFD97706)
                                ]
                              : [
                                  const Color(0xFFF59E0B),
                                  const Color(0xFFEA580C)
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
                        crossAxisAlignment: CrossAxisAlignment.start,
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
                          Expanded(
                            child: Padding(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 10),
                              child: Column(
                                children: [
                                  Text(
                                    (student['name'] ?? 'Transport Ledger')
                                        .toString(),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 21,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    "BUS LEDGER • CLASS ${student['grade'] ?? 'N/A'}"
                                        .toUpperCase(),
                                    style: TextStyle(
                                      fontSize: 9,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white.withValues(alpha: 0.9),
                                      letterSpacing: 1.2,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  _buildSessionDropdown(isDarkMode),
                                ],
                              ),
                            ),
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

                    // --- BODY ---
                    Transform.translate(
                      offset: const Offset(0, -38),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (audit?['isActiveSession'] == false) ...[
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(13),
                                margin: const EdgeInsets.only(bottom: 12),
                                decoration: BoxDecoration(
                                  color: Colors.amber.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                      color:
                                          Colors.amber.withValues(alpha: 0.5)),
                                ),
                                child: Text(
                                  "Archived transport session ${audit?['targetSession'] ?? ''} (Read-Only)",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w900,
                                    color: isDarkMode
                                        ? Colors.amberAccent
                                        : Colors.amber.shade900,
                                  ),
                                ),
                              ),
                            ],

                            // 1. 4-CARD TRANSPORT KPI STRIP (2x2)
                            GridView.count(
                              crossAxisCount: 2,
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              crossAxisSpacing: 10,
                              mainAxisSpacing: 10,
                              childAspectRatio: 1.55,
                              children: [
                                _kpiCard(
                                  isFeesDone
                                      ? (advanceBalance > 0
                                          ? "CLEAR • ADVANCE"
                                          : "BUS STATUS")
                                      : "PENDING BUS DUES",
                                  isFeesDone
                                      ? (advanceBalance > 0
                                          ? "+₹${_inr.format(advanceBalance)}"
                                          : "₹0")
                                      : "₹${_inr.format(grandTotal)}",
                                  isFeesDone
                                      ? "Transport Clear ✅"
                                      : "Dues Pending",
                                  isFeesDone
                                      ? const Color(0xFF10B981)
                                      : const Color(0xFFF43F5E),
                                  cardColor,
                                  cardBorder,
                                  textSecondary,
                                  highlightSolid: isFeesDone,
                                ),
                                _kpiCard(
                                  "MONTHLY TARIFF",
                                  "₹${_inr.format(monthlyRate)}/mo",
                                  concessionInfo != null
                                      ? "Std: ₹${_inr.format(baseMonthlyRate)}/mo"
                                      : "Includes exempt rules",
                                  Colors.amber.shade700,
                                  cardColor,
                                  cardBorder,
                                  textSecondary,
                                ),
                                _kpiCard(
                                  "ASSIGNED ROUTE",
                                  routeName,
                                  "Stop: $stopName",
                                  textPrimary,
                                  cardColor,
                                  cardBorder,
                                  textSecondary,
                                ),
                                _kpiCard(
                                  "COLLECTED",
                                  "₹${_inr.format(totalSessionPaid)}",
                                  "$totalTxnCount Bus Receipt(s)",
                                  const Color(0xFF10B981),
                                  cardColor,
                                  cardBorder,
                                  textSecondary,
                                ),
                              ],
                            ),

                            const SizedBox(height: 14),

                            // 2. BUS PASS PROFILE + CONCESSION BADGE
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(24),
                                border: Border.all(color: cardBorder),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                          child: _profileCell(
                                              "ENROLLMENT NO",
                                              (student['enrollmentNo'] ?? 'N/A')
                                                  .toString(),
                                              textPrimary,
                                              textSecondary)),
                                      Expanded(
                                          child: _profileCell(
                                              "CONTACT",
                                              (student['phone'] ?? 'N/A')
                                                  .toString(),
                                              textPrimary,
                                              textSecondary)),
                                    ],
                                  ),
                                  if (concessionInfo != null) ...[
                                    const SizedBox(height: 12),
                                    Container(
                                      width: double.infinity,
                                      padding: const EdgeInsets.all(11),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF10B981)
                                            .withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(14),
                                        border: Border.all(
                                            color: const Color(0xFF10B981)
                                                .withValues(alpha: 0.4)),
                                      ),
                                      child: Row(
                                        children: [
                                          const Icon(Icons.verified_rounded,
                                              color: Color(0xFF10B981),
                                              size: 16),
                                          const SizedBox(width: 8),
                                          Expanded(
                                            child: Text(
                                              "${concessionInfo['category']} Active: ₹${_inr.format(baseMonthlyRate)} → ₹${_inr.format(monthlyRate)}/mo",
                                              style: TextStyle(
                                                fontSize: 10.5,
                                                fontWeight: FontWeight.w900,
                                                color: isDarkMode
                                                    ? const Color(0xFF6EE7B7)
                                                    : const Color(0xFF047857),
                                              ),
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

                            // 3. QUICK ACTIONS
                            Row(
                              children: [
                                Expanded(
                                  child: _actionBtn(
                                    "Collect Bus",
                                    Icons.add_circle_outline_rounded,
                                    Colors.amber.shade700,
                                    true,
                                    cardColor,
                                    cardBorder,
                                    textPrimary,
                                    () async {
                                      await context
                                          .push('/finance/add-payment');
                                      if (mounted) _handleRefresh();
                                    },
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: _actionBtn(
                                    "Bus Discount",
                                    Icons.percent_rounded,
                                    const Color(0xFF10B981),
                                    false,
                                    cardColor,
                                    cardBorder,
                                    textPrimary,
                                    () async {
                                      await context.push(
                                          '/finance/concessions?studentId=${widget.studentId}');
                                      if (mounted) _handleRefresh();
                                    },
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: _actionBtn(
                                    "Academic",
                                    Icons.menu_book_rounded,
                                    const Color(0xFF42A5F5),
                                    false,
                                    cardColor,
                                    cardBorder,
                                    textPrimary,
                                    () => context.push(
                                        '/finance/student-ledger/${widget.studentId}'),
                                  ),
                                ),
                              ],
                            ),

                            const SizedBox(height: 16),

                            // 4. VERIFIED TRANSPORT STATEMENT + MODE FILTER + 1-TAP SLIP
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(18),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(28),
                                border: Border.all(color: cardBorder),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text("VERIFIED TRANSPORT STATEMENT",
                                      style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                          letterSpacing: 1.2)),
                                  if (availableModes.length > 2) ...[
                                    const SizedBox(height: 10),
                                    SingleChildScrollView(
                                      scrollDirection: Axis.horizontal,
                                      child: Row(
                                        children: availableModes.map((m) {
                                          final active = modeFilter == m;
                                          return GestureDetector(
                                            onTap: () =>
                                                setState(() => modeFilter = m),
                                            child: Container(
                                              margin: const EdgeInsets.only(
                                                  right: 6),
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 11,
                                                      vertical: 6),
                                              decoration: BoxDecoration(
                                                color: active
                                                    ? Colors.amber.shade700
                                                    : inputBg,
                                                borderRadius:
                                                    BorderRadius.circular(10),
                                                border: Border.all(
                                                  color: active
                                                      ? Colors.amber.shade700
                                                      : cardBorder,
                                                ),
                                              ),
                                              child: Text(
                                                m.toUpperCase(),
                                                style: TextStyle(
                                                    fontSize: 9.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: active
                                                        ? Colors.white
                                                        : textSecondary),
                                              ),
                                            ),
                                          );
                                        }).toList(),
                                      ),
                                    ),
                                  ],
                                  const SizedBox(height: 14),
                                  if (filteredHistoryEntries.isEmpty)
                                    Padding(
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 28),
                                      child: Center(
                                        child: Text(
                                          "No transport payments logged yet",
                                          style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w800,
                                              color: textSecondary),
                                        ),
                                      ),
                                    )
                                  else
                                    ...filteredHistoryEntries.map((entry) {
                                      final monthYear = entry.key;
                                      final records = entry.value;
                                      final num mSubtotal = records.fold<num>(
                                          0,
                                          (sum, r) =>
                                              sum + ((r['amount'] ?? 0) as num));

                                      return Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.spaceBetween,
                                            children: [
                                              Text(
                                                monthYear.toUpperCase(),
                                                style: TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.w900,
                                                    color: Colors.amber.shade700,
                                                    letterSpacing: 1.2),
                                              ),
                                              Text(
                                                "Subtotal: ₹${_inr.format(mSubtotal)}",
                                                style: TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.w900,
                                                    color: textSecondary),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 8),
                                          ...records.map((h) {
                                            final dt = DateTime.tryParse(
                                                    (h['date'] ?? '')
                                                        .toString()) ??
                                                DateTime.now();
                                            final recId =
                                                (h['id'] ?? h['_id'] ?? '')
                                                    .toString();
                                            return GestureDetector(
                                              onTap: recId.isEmpty
                                                  ? null
                                                  : () => context.push(
                                                      '/finance/receipt/$recId'),
                                              child: Container(
                                                margin: const EdgeInsets.only(
                                                    bottom: 10),
                                                padding:
                                                    const EdgeInsets.all(14),
                                                decoration: BoxDecoration(
                                                  color: inputBg,
                                                  borderRadius:
                                                      BorderRadius.circular(18),
                                                  border: Border.all(
                                                      color: cardBorder),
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
                                                            (h['category'] ??
                                                                    'Transport Fee')
                                                                .toString()
                                                                .toUpperCase(),
                                                            maxLines: 1,
                                                            overflow:
                                                                TextOverflow
                                                                    .ellipsis,
                                                            style: TextStyle(
                                                                fontSize: 11.5,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w900,
                                                                color:
                                                                    textPrimary),
                                                          ),
                                                          const SizedBox(
                                                              height: 3),
                                                          Text(
                                                            "${DateFormat('dd MMM yy').format(dt)} • ${(h['mode'] ?? 'Cash').toString().toUpperCase()}",
                                                            style: TextStyle(
                                                                fontSize: 9.5,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w700,
                                                                color:
                                                                    textSecondary),
                                                          ),
                                                        ],
                                                      ),
                                                    ),
                                                    Column(
                                                      crossAxisAlignment:
                                                          CrossAxisAlignment
                                                              .end,
                                                      children: [
                                                        Text(
                                                          "+₹${_inr.format(h['amount'] ?? 0)}",
                                                          style: const TextStyle(
                                                              fontSize: 14,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w900,
                                                              color: Color(
                                                                  0xFF10B981)),
                                                        ),
                                                        if (recId.isNotEmpty)
                                                          Text(
                                                            "VIEW SLIP →",
                                                            style: TextStyle(
                                                                fontSize: 8.5,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w900,
                                                                color: Colors
                                                                    .amber
                                                                    .shade700),
                                                          ),
                                                      ],
                                                    ),
                                                  ],
                                                ),
                                              ),
                                            );
                                          }),
                                          const SizedBox(height: 8),
                                        ],
                                      );
                                    }),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 50),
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
    String sub,
    Color accent,
    Color cardColor,
    Color border,
    Color textSecondary, {
    bool highlightSolid = false,
  }) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: highlightSolid ? const Color(0xFF10B981) : cardColor,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
            color: highlightSolid ? const Color(0xFF10B981) : border),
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
                  color: highlightSolid ? Colors.white70 : textSecondary,
                  letterSpacing: 1)),
          Text(value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w900,
                  color: highlightSolid ? Colors.white : accent)),
          Text(sub,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 9.5,
                  fontWeight: FontWeight.w700,
                  color: highlightSolid ? Colors.white70 : textSecondary)),
        ],
      ),
    );
  }

  Widget _profileCell(
      String label, String val, Color textPrimary, Color textSecondary) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label,
            style: TextStyle(
                fontSize: 8.5,
                fontWeight: FontWeight.w900,
                color: textSecondary)),
        const SizedBox(height: 2),
        Text(val,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
                fontSize: 12, fontWeight: FontWeight.w900, color: textPrimary)),
      ],
    );
  }

  Widget _actionBtn(
    String label,
    IconData icon,
    Color accent,
    bool filled,
    Color cardColor,
    Color border,
    Color textPrimary,
    VoidCallback onTap,
  ) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
        decoration: BoxDecoration(
          color: filled ? accent : cardColor,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: filled ? accent : border),
        ),
        child: Column(
          children: [
            Icon(icon, size: 16, color: filled ? Colors.white : accent),
            const SizedBox(height: 4),
            Text(
              label.toUpperCase(),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 8.5,
                fontWeight: FontWeight.w900,
                color: filled ? Colors.white : textPrimary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}