import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class FinanceFeesTracker extends ConsumerStatefulWidget {
  const FinanceFeesTracker({super.key});

  @override
  ConsumerState<FinanceFeesTracker> createState() => _FinanceFeesTrackerState();
}

class _FinanceFeesTrackerState extends ConsumerState<FinanceFeesTracker> {
  bool isInitialLoading = true;
  bool isFetchingStudents = false;

  String activeSession = '';
  String latestSession = '';
  List<String> availableSessions = [];

  List<String> classes = [];
  String selectedClass = '';
  List<dynamic> students = [];

  num totalClassPending = 0;
  int defaultersCount = 0;
  Map<String, dynamic> duesMap = {};

  String searchQuery = '';
  String duesFilter = 'ALL'; // ALL | PENDING | CLEARED

  final NumberFormat _inr = NumberFormat('#,##,##0');

  bool get _isViewingActiveSession =>
      activeSession.isEmpty ||
      latestSession.isEmpty ||
      activeSession == latestSession;

  @override
  void initState() {
    super.initState();
    _initTracker();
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

  List<String> _sortGrades(List<dynamic> raw) {
    final list = raw.map((e) => e.toString().trim()).toList();
    list.sort((a, b) {
      final w1 = _gradeWeight(a);
      final w2 = _gradeWeight(b);
      if (w1 != w2) return w1.compareTo(w2);
      return a.compareTo(b);
    });
    return list;
  }

  Future<void> _initTracker({String? sessionParam, bool hideLoader = false}) async {
    if (!hideLoader && mounted) setState(() => isInitialLoading = true);
    try {
      String targetSess = sessionParam ?? activeSession;
      String currLatest = latestSession;

      if (targetSess.isEmpty) {
        final sRes = await ApiClient.dio.get('/users/general/session-info');
        targetSess = (sRes.data?['activeSession'] ?? '').toString();
        currLatest = targetSess;
        final allSess = List<String>.from(
            sRes.data?['allAvailableSessions'] ?? [targetSess]);
        if (mounted) {
          setState(() {
            activeSession = targetSess;
            latestSession = currLatest;
            availableSessions = allSess;
          });
        }
      }

      final clsRes = await ApiClient.dio.get(
        '/fees/tracker/classes?session=${Uri.encodeComponent(targetSess)}',
      );
      final sorted = _sortGrades(clsRes.data ?? []);

      if (mounted) {
        final nextClass = sorted.contains(selectedClass)
            ? selectedClass
            : (sorted.isNotEmpty ? sorted.first : '');

        setState(() {
          classes = sorted;
          selectedClass = nextClass;
        });

        if (nextClass.isNotEmpty) {
          await _loadClassStudents(
            nextClass,
            sessionOverride: targetSess,
            isActiveSess: targetSess == currLatest,
            hideLoader: true,
          );
        } else {
          setState(() {
            students = [];
            totalClassPending = 0;
            defaultersCount = 0;
            duesMap = {};
          });
        }
      }
    } catch (_) {
      _showToast("Failed to load class directory", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _loadClassStudents(
    String grade, {
    String? sessionOverride,
    bool? isActiveSess,
    bool hideLoader = false,
  }) async {
    final targetSess = sessionOverride ?? activeSession;
    final isCurr = isActiveSess ?? _isViewingActiveSession;

    if (mounted) {
      setState(() {
        selectedClass = grade;
        duesFilter = 'ALL';
        if (!hideLoader) isFetchingStudents = true;
      });
    }

    try {
      final sessQuery = targetSess.isNotEmpty
          ? '?session=${Uri.encodeComponent(targetSess)}'
          : '';
      final stuFuture = ApiClient.dio.get(
        '/fees/tracker/students/${Uri.encodeComponent(grade)}$sessQuery',
      );

      dynamic duesData;
      if (isCurr) {
        final results = await Future.wait<dynamic>([
          stuFuture,
          ApiClient.dio
              .get('/fees/admin/class-dues-summary/${Uri.encodeComponent(grade)}')
              .then<dynamic>((r) => r.data)
              .catchError((_) => null),
        ]);
        final stuRes = results[0];
        duesData = results[1];

        final list = List<dynamic>.from(stuRes.data ?? []);
        list.sort((a, b) => (a['name'] ?? '')
            .toString()
            .toLowerCase()
            .compareTo((b['name'] ?? '').toString().toLowerCase()));

        if (mounted) {
          setState(() {
            students = list;
            totalClassPending = (duesData?['totalClassPending'] ?? 0) as num;
            defaultersCount =
                ((duesData?['defaultersCount'] ?? 0) as num).toInt();
            duesMap = duesData?['duesMap'] is Map
                ? Map<String, dynamic>.from(duesData['duesMap'])
                : {};
          });
        }
      } else {
        final stuRes = await stuFuture;
        final list = List<dynamic>.from(stuRes.data ?? []);
        list.sort((a, b) => (a['name'] ?? '')
            .toString()
            .toLowerCase()
            .compareTo((b['name'] ?? '').toString().toLowerCase()));

        if (mounted) {
          setState(() {
            students = list;
            totalClassPending = 0;
            defaultersCount = 0;
            duesMap = {};
          });
        }
      }
    } catch (_) {
      _showToast("Failed to load Class $grade students", isError: true);
    } finally {
      if (mounted) setState(() => isFetchingStudents = false);
    }
  }

  Future<void> _handleRefresh() async {
    await _initTracker(sessionParam: activeSession, hideLoader: true);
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

    final int clearedCount =
        (students.length - defaultersCount).clamp(0, students.length);

    final q = searchQuery.trim().toLowerCase();
    final filteredStudents = students.where((s) {
      final sid = (s['_id'] ?? '').toString();
      final num stuDue = (duesMap[sid]?['totalPending'] ?? 0) as num;

      if (_isViewingActiveSession) {
        if (duesFilter == 'PENDING' && stuDue <= 0) return false;
        if (duesFilter == 'CLEARED' && stuDue > 0) return false;
      }

      if (q.isNotEmpty) {
        final hay =
            '${s['name'] ?? ''} ${s['enrollmentNo'] ?? ''} ${s['admissionNo'] ?? ''} ${s['phone'] ?? ''}'
                .toLowerCase();
        if (!hay.contains(q)) return false;
      }
      return true;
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
      child: Scaffold(
        backgroundColor: bgColor,
        body: RefreshIndicator(
          color: const Color(0xFF42A5F5),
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
                                "Fees Tracker",
                                style: TextStyle(
                                  fontSize: 23,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                              const SizedBox(height: 6),
                              if (availableSessions.isNotEmpty)
                                PopupMenuButton<String>(
                                  initialValue: activeSession,
                                  position: PopupMenuPosition.under,
                                  color: cardColor,
                                  elevation: 8,
                                  shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(16)),
                                  onSelected: (String sess) {
                                    setState(() => activeSession = sess);
                                    _initTracker(sessionParam: sess);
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
                                      color:
                                          Colors.white.withValues(alpha: 0.2),
                                      borderRadius: BorderRadius.circular(13),
                                      border: Border.all(
                                          color: Colors.white
                                              .withValues(alpha: 0.3)),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        const Icon(Icons.history,
                                            color: Colors.white, size: 12),
                                        const SizedBox(width: 5),
                                        Text(
                                          activeSession,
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
                            // 1. LIVE CLASS KPI STRIP (2x2)
                            GridView.count(
                              crossAxisCount: 2,
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              crossAxisSpacing: 10,
                              mainAxisSpacing: 10,
                              childAspectRatio: 1.85,
                              children: [
                                _kpiTile(
                                  "SELECTED CLASS",
                                  selectedClass.isEmpty
                                      ? "None"
                                      : "Class $selectedClass",
                                  "${students.length} Students",
                                  const Color(0xFF42A5F5),
                                  cardColor,
                                  cardBorder,
                                  textSecondary,
                                ),
                                _kpiTile(
                                  "CLASS PENDING",
                                  _isViewingActiveSession
                                      ? "₹${_inr.format(totalClassPending)}"
                                      : "Archived",
                                  _isViewingActiveSession
                                      ? "$defaultersCount Due • $clearedCount Clear"
                                      : "Past Session View",
                                  totalClassPending > 0
                                      ? const Color(0xFFF43F5E)
                                      : const Color(0xFF10B981),
                                  cardColor,
                                  cardBorder,
                                  textSecondary,
                                ),
                              ],
                            ),

                            const SizedBox(height: 14),

                            // 2. FAST CLASS CHIPS + DROPDOWN PICKER
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(24),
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
                                        "CLASSES (${classes.length})",
                                        style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: textSecondary,
                                            letterSpacing: 1.2),
                                      ),
                                      GestureDetector(
                                        onTap: () =>
                                            _showClassPickerSheet(isDarkMode),
                                        child: const Text(
                                          "ALL CLASSES ▼",
                                          style: TextStyle(
                                              fontSize: 9.5,
                                              fontWeight: FontWeight.w900,
                                              color: Color(0xFF42A5F5)),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  SingleChildScrollView(
                                    scrollDirection: Axis.horizontal,
                                    child: Row(
                                      children: classes.map((cls) {
                                        final active = selectedClass == cls;
                                        return GestureDetector(
                                          onTap: () => _loadClassStudents(cls),
                                          child: Container(
                                            margin:
                                                const EdgeInsets.only(right: 8),
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 14, vertical: 9),
                                            decoration: BoxDecoration(
                                              color: active
                                                  ? const Color(0xFF42A5F5)
                                                  : inputBg,
                                              borderRadius:
                                                  BorderRadius.circular(14),
                                              border: Border.all(
                                                color: active
                                                    ? const Color(0xFF42A5F5)
                                                    : cardBorder,
                                              ),
                                            ),
                                            child: Text(
                                              "Class $cls",
                                              style: TextStyle(
                                                fontSize: 11,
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
                                  ),
                                ],
                              ),
                            ),

                            const SizedBox(height: 14),

                            // 3. SEARCH + DUES FILTER BAR
                            if (selectedClass.isNotEmpty) ...[
                              Container(
                                padding: const EdgeInsets.all(14),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(24),
                                  border: Border.all(color: cardBorder),
                                ),
                                child: Column(
                                  children: [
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
                                              "Search name, enrollment, admission or phone...",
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
                                    if (_isViewingActiveSession) ...[
                                      const SizedBox(height: 10),
                                      Row(
                                        children: [
                                          {
                                            'id': 'ALL',
                                            'label': 'ALL (${students.length})'
                                          },
                                          {
                                            'id': 'PENDING',
                                            'label': 'DUE ($defaultersCount)'
                                          },
                                          {
                                            'id': 'CLEARED',
                                            'label': 'CLEAR ($clearedCount)'
                                          },
                                        ].map((f) {
                                          final active = duesFilter == f['id'];
                                          return Expanded(
                                            child: GestureDetector(
                                              onTap: () => setState(
                                                  () => duesFilter = f['id']!),
                                              child: Container(
                                                margin:
                                                    const EdgeInsets.symmetric(
                                                        horizontal: 3),
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        vertical: 8),
                                                decoration: BoxDecoration(
                                                  color: active
                                                      ? const Color(0xFF42A5F5)
                                                      : inputBg,
                                                  borderRadius:
                                                      BorderRadius.circular(11),
                                                  border: Border.all(
                                                    color: active
                                                        ? const Color(
                                                            0xFF42A5F5)
                                                        : cardBorder,
                                                  ),
                                                ),
                                                child: Text(
                                                  f['label']!,
                                                  textAlign: TextAlign.center,
                                                  style: TextStyle(
                                                    fontSize: 9.5,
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
                                    ],
                                  ],
                                ),
                              ),

                              const SizedBox(height: 14),

                              // 4. STUDENT LISTING
                              if (isFetchingStudents)
                                const Padding(
                                  padding: EdgeInsets.all(40),
                                  child: Center(
                                    child: CircularProgressIndicator(
                                        color: Color(0xFF42A5F5)),
                                  ),
                                )
                              else if (filteredStudents.isEmpty)
                                Container(
                                  width: double.infinity,
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 38),
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(26),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Text(
                                    "No matching students found",
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w900,
                                        color: textSecondary),
                                  ),
                                )
                              else
                                ...filteredStudents.map((s) {
                                  final sid = (s['_id'] ?? '').toString();
                                  final dueObj = duesMap[sid];
                                  final num pending =
                                      (dueObj?['totalPending'] ?? 0) as num;
                                  final num acd =
                                      (dueObj?['academicPending'] ?? 0) as num;
                                  final num fines =
                                      (dueObj?['extraChargesPending'] ?? 0)
                                          as num;
                                  final num bus =
                                      (dueObj?['transportPending'] ?? 0) as num;
                                  final bool hasDue =
                                      _isViewingActiveSession && pending > 0;

                                  return GestureDetector(
                                    onTap: () => context
                                        .push('/finance/student-ledger/$sid'),
                                    child: Container(
                                      margin: const EdgeInsets.only(bottom: 12),
                                      padding: const EdgeInsets.all(16),
                                      decoration: BoxDecoration(
                                        color: cardColor,
                                        borderRadius: BorderRadius.circular(24),
                                        border: Border.all(color: cardBorder),
                                        boxShadow: const [
                                          BoxShadow(
                                              color: Colors.black12,
                                              blurRadius: 6,
                                              offset: Offset(0, 3))
                                        ],
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Container(
                                                padding:
                                                    const EdgeInsets.all(11),
                                                decoration: BoxDecoration(
                                                  color: const Color(0xFF42A5F5)
                                                      .withValues(alpha: 0.12),
                                                  borderRadius:
                                                      BorderRadius.circular(14),
                                                ),
                                                child: const Icon(
                                                    Icons.school_rounded,
                                                    size: 19,
                                                    color: Color(0xFF42A5F5)),
                                              ),
                                              const SizedBox(width: 12),
                                              Expanded(
                                                child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      (s['name'] ?? 'UNKNOWN')
                                                          .toString()
                                                          .toUpperCase(),
                                                      maxLines: 1,
                                                      overflow:
                                                          TextOverflow.ellipsis,
                                                      style: TextStyle(
                                                          fontSize: 13,
                                                          fontWeight:
                                                              FontWeight.w900,
                                                          color: textPrimary),
                                                    ),
                                                    const SizedBox(height: 3),
                                                    Text(
                                                      "ADM: ${s['admissionNo'] ?? 'N/A'} • ID: ${s['enrollmentNo'] ?? 'N/A'}",
                                                      style: TextStyle(
                                                          fontSize: 9.5,
                                                          fontWeight:
                                                              FontWeight.w800,
                                                          color: textSecondary),
                                                    ),
                                                    if ((s['phone'] ?? '')
                                                        .toString()
                                                        .isNotEmpty)
                                                      Text(
                                                        "📞 ${s['phone']}",
                                                        style: TextStyle(
                                                            fontSize: 9.5,
                                                            fontWeight:
                                                                FontWeight.w700,
                                                            color:
                                                                textSecondary),
                                                      ),
                                                  ],
                                                ),
                                              ),
                                              if (_isViewingActiveSession)
                                                Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                      horizontal: 10,
                                                      vertical: 6),
                                                  decoration: BoxDecoration(
                                                    color: (hasDue
                                                            ? const Color(
                                                                0xFFF43F5E)
                                                            : const Color(
                                                                0xFF10B981))
                                                        .withValues(
                                                            alpha: 0.14),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            10),
                                                  ),
                                                  child: Text(
                                                    hasDue
                                                        ? "₹${_inr.format(pending)} Due"
                                                        : "CLEARED",
                                                    style: TextStyle(
                                                      fontSize: 10,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: hasDue
                                                          ? const Color(
                                                              0xFFF43F5E)
                                                          : const Color(
                                                              0xFF10B981),
                                                    ),
                                                  ),
                                                ),
                                            ],
                                          ),
                                          if (hasDue) ...[
                                            const SizedBox(height: 10),
                                            Wrap(
                                              spacing: 6,
                                              runSpacing: 6,
                                              children: [
                                                if (acd > 0)
                                                  _miniTag(
                                                      "Acd: ₹${_inr.format(acd)}",
                                                      textSecondary,
                                                      inputBg),
                                                if (fines > 0)
                                                  _miniTag(
                                                      "Fines: ₹${_inr.format(fines)}",
                                                      const Color(0xFF6366F1),
                                                      const Color(0xFF6366F1)
                                                          .withValues(
                                                              alpha: 0.12)),
                                                if (bus > 0)
                                                  _miniTag(
                                                      "Bus: ₹${_inr.format(bus)}",
                                                      Colors.amber.shade700,
                                                      Colors.amber.withValues(
                                                          alpha: 0.16)),
                                              ],
                                            ),
                                          ],
                                          const SizedBox(height: 12),
                                          Row(
                                            children: [
                                              Expanded(
                                                child: GestureDetector(
                                                  onTap: () => context.push(
                                                      '/finance/student-ledger/$sid'),
                                                  child: Container(
                                                    padding: const EdgeInsets
                                                        .symmetric(vertical: 9),
                                                    decoration: BoxDecoration(
                                                      color: const Color(
                                                              0xFF42A5F5)
                                                          .withValues(
                                                              alpha: 0.12),
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                              12),
                                                    ),
                                                    child: const Row(
                                                      mainAxisAlignment:
                                                          MainAxisAlignment
                                                              .center,
                                                      children: [
                                                        Icon(
                                                            Icons
                                                                .receipt_long_rounded,
                                                            size: 13,
                                                            color: Color(
                                                                0xFF42A5F5)),
                                                        SizedBox(width: 5),
                                                        Text(
                                                          "ACADEMIC LEDGER",
                                                          style: TextStyle(
                                                              fontSize: 9.5,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w900,
                                                              color: Color(
                                                                  0xFF42A5F5)),
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                                ),
                                              ),
                                              const SizedBox(width: 8),
                                              GestureDetector(
                                                onTap: () => context.push(
                                                    '/finance/transport-ledger/$sid'),
                                                child: Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                      horizontal: 14,
                                                      vertical: 9),
                                                  decoration: BoxDecoration(
                                                    color: Colors.amber
                                                        .withValues(
                                                            alpha: 0.16),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            12),
                                                  ),
                                                  child: Row(
                                                    children: [
                                                      Icon(
                                                          Icons
                                                              .directions_bus_rounded,
                                                          size: 13,
                                                          color: Colors
                                                              .amber.shade700),
                                                      const SizedBox(width: 5),
                                                      Text(
                                                        "BUS",
                                                        style: TextStyle(
                                                            fontSize: 9.5,
                                                            fontWeight:
                                                                FontWeight.w900,
                                                            color: Colors.amber
                                                                .shade700),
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
                                  );
                                }),
                            ],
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

  Widget _kpiTile(String title, String val, String sub, Color accent,
      Color cardColor, Color border, Color textSecondary) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(title,
              style: TextStyle(
                  fontSize: 8.5,
                  fontWeight: FontWeight.w900,
                  color: textSecondary,
                  letterSpacing: 1)),
          Text(val,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 17, fontWeight: FontWeight.w900, color: accent)),
          Text(sub,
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

  Widget _miniTag(String text, Color fg, Color bg) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(text,
          style: TextStyle(
              fontSize: 9, fontWeight: FontWeight.w900, color: fg)),
    );
  }

  void _showClassPickerSheet(bool isDark) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => Container(
        height: MediaQuery.of(context).size.height * 0.52,
        padding: const EdgeInsets.fromLTRB(22, 14, 22, 22),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF1E293B) : Colors.white,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(34)),
        ),
        child: Column(
          children: [
            Container(
              width: 46,
              height: 5,
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF334155) : Colors.grey.shade300,
                borderRadius: BorderRadius.circular(10),
              ),
            ),
            const Text("SELECT CLASS",
                style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF42A5F5),
                    letterSpacing: 1.2)),
            const SizedBox(height: 14),
            Expanded(
              child: ListView.builder(
                itemCount: classes.length,
                itemBuilder: (_, idx) {
                  final cls = classes[idx];
                  final active = selectedClass == cls;
                  return GestureDetector(
                    onTap: () {
                      Navigator.pop(ctx);
                      _loadClassStudents(cls);
                    },
                    child: Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 16, vertical: 14),
                      decoration: BoxDecoration(
                        color: active
                            ? const Color(0xFF42A5F5).withValues(alpha: 0.14)
                            : (isDark
                                ? const Color(0xFF0F172A)
                                : const Color(0xFFF1F5F9)),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Text(
                        "CLASS $cls".toUpperCase(),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w900,
                          color: active
                              ? const Color(0xFF42A5F5)
                              : (isDark ? Colors.white : Colors.black87),
                        ),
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
  }
}