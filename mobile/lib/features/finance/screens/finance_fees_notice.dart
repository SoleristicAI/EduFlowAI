import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class FinanceFeesNotice extends ConsumerStatefulWidget {
  const FinanceFeesNotice({super.key});

  @override
  ConsumerState<FinanceFeesNotice> createState() => _FinanceFeesNoticeState();
}

class _FinanceFeesNoticeState extends ConsumerState<FinanceFeesNotice> {
  bool isInitialLoading = true;
  bool isSubmitting = false;

  String schoolName = 'School Administration';
  String noticeType = 'fee_alert'; // fee_alert | others
  String activeTemplateId = '';
  String? editingNoticeId;

  final TextEditingController _contentController = TextEditingController();
  final ScrollController _scrollController = ScrollController();

  List<dynamic> pendingData = [];
  List<dynamic> publishedNotices = [];

  String activeTab = 'defaulters'; // defaulters | history
  final Set<String> expandedClasses = {};
  String defaulterSearch = '';
  String historyFilter = 'ALL'; // ALL | fee_alert | others

  final NumberFormat _inr = NumberFormat('#,##,##0');

  @override
  void initState() {
    super.initState();
    _loadSchoolName();
    _fetchData();
  }

  @override
  void dispose() {
    _contentController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _loadSchoolName() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null && mounted) {
      try {
        final u = jsonDecode(userStr);
        setState(() {
          schoolName =
              u['schoolData']?['schoolName'] ?? 'School Administration';
        });
      } catch (_) {}
    }
  }

  List<Map<String, dynamic>> _getQuickTemplates() => [
        {
          'id': 'polite_alert',
          'label': 'Fee Reminder',
          'badge': 'Fee Alert',
          'type': 'fee_alert',
          'body':
              'Dear Parent,\n\nWe hope you are doing well. Our records show that your child\'s school fee is currently pending. Please make the payment at your earliest convenience via the EduFlowAI app or at the school counter.\n\nIf payment has already been made, kindly disregard this reminder.\n\nThank you for your support.\n\nRegards,\n$schoolName',
        },
        {
          'id': 'urgent_deadline',
          'label': 'Final Deadline',
          'badge': 'Fee Alert',
          'type': 'fee_alert',
          'body':
              'Dear Parent,\n\nThis is a final reminder regarding your ward\'s pending school fee dues. Kindly clear the outstanding balance within the next 3 working days to avoid late fee charges.\n\nYou can pay instantly online through the Student Portal or visit the Accounts Office.\n\nRegards,\nAccounts Department, $schoolName',
        },
        {
          'id': 'transport_due',
          'label': 'Bus Fee Due',
          'badge': 'Fee Alert',
          'type': 'fee_alert',
          'body':
              'Dear Parent,\n\nOur transport ledger indicates pending school bus fee dues for your ward. Kindly settle the transport charges at the earliest so bus services continue smoothly.\n\nRegards,\nTransport & Finance Office, $schoolName',
        },
        {
          'id': 'custom_notice',
          'label': 'Custom Notice',
          'badge': 'Others',
          'type': 'others',
          'body': '',
        },
      ];

  int _gradeWeight(String g) {
    final gl = g.toLowerCase().trim();
    if (gl.contains('play') || gl.contains('pre')) return -4;
    if (gl.contains('nur')) return -3;
    if (gl.contains('lkg') || gl.contains('kg1')) return -2;
    if (gl.contains('ukg') || gl.contains('kg2')) return -1;
    final m = RegExp(r'\d+').firstMatch(gl);
    if (m != null) return int.parse(m.group(0)!);
    return 999;
  }

  Future<void> _fetchData({bool hideLoader = false}) async {
    if (!hideLoader && mounted) setState(() => isInitialLoading = true);

    try {
      final results = await Future.wait([
        ApiClient.dio.get('/fee-notices/pending-by-classes'),
        ApiClient.dio.get('/fee-notices/view'),
      ]);

      if (mounted) {
        final List<dynamic> rawPending =
            List<dynamic>.from(results[0].data ?? []);
        rawPending.sort((a, b) {
          final g1 = (a['className'] ?? '').toString();
          final g2 = (b['className'] ?? '').toString();
          final diff = _gradeWeight(g1) - _gradeWeight(g2);
          return diff != 0 ? diff : g1.compareTo(g2);
        });

        setState(() {
          pendingData = rawPending;
          publishedNotices = List<dynamic>.from(results[1].data?['notices'] ?? []);
          if (pendingData.isNotEmpty && expandedClasses.isEmpty) {
            expandedClasses.add(pendingData.first['className'].toString());
          }
        });
      }
    } catch (_) {
      _showToast("Failed to sync notice hub records", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _handlePublish() async {
    if (_contentController.text.trim().isEmpty) {
      return _showToast("Notice message cannot be empty!", isError: true);
    }

    setState(() => isSubmitting = true);
    try {
      if (editingNoticeId != null) {
        await ApiClient.dio.put('/fee-notices/update/$editingNoticeId', data: {
          'type': noticeType,
          'message': _contentController.text.trim(),
        });
        _showToast("Notice updated successfully ✅");
      } else {
        await ApiClient.dio.post('/fee-notices/publish', data: {
          'type': noticeType,
          'message': _contentController.text.trim(),
        });
        _showToast("Fee notice broadcasted successfully 📢");
      }

      setState(() {
        _contentController.clear();
        activeTemplateId = '';
        editingNoticeId = null;
        activeTab = 'history';
      });
      await _fetchData(hideLoader: true);
    } catch (_) {
      _showToast("Broadcast failed ❌", isError: true);
    } finally {
      if (mounted) setState(() => isSubmitting = false);
    }
  }

  Future<void> _handleDelete(String noticeId) async {
    try {
      await ApiClient.dio.delete('/fee-notices/delete/$noticeId');
      if (editingNoticeId == noticeId) {
        setState(() {
          editingNoticeId = null;
          _contentController.clear();
        });
      }
      _showToast("Notice deleted 🗑️");
      await _fetchData(hideLoader: true);
    } catch (_) {
      _showToast("Failed to delete notice ❌", isError: true);
    }
  }

  void _showDeleteConfirm(String noticeId) {
    final isDark = ref.read(themeProvider) == ThemeMode.dark;
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: isDark ? const Color(0xFF1E293B) : Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26)),
        title: Text(
          "Delete Notice?",
          style: TextStyle(
            fontWeight: FontWeight.w900,
            color: isDark ? Colors.white : const Color(0xFF0F172A),
          ),
        ),
        content: Text(
          "Permanently remove this notice from history? This cannot be undone.",
          style: TextStyle(
              fontSize: 12.5,
              color: isDark ? Colors.white70 : Colors.black54),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text("CANCEL",
                style: TextStyle(fontWeight: FontWeight.w900)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFF43F5E),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14)),
            ),
            onPressed: () {
              Navigator.pop(ctx);
              _handleDelete(noticeId);
            },
            child: const Text("DELETE",
                style: TextStyle(
                    color: Colors.white, fontWeight: FontWeight.w900)),
          ),
        ],
      ),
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

    final String todayDate = DateFormat('EEE, d MMM yyyy').format(DateTime.now());
    final templates = _getQuickTemplates();

    // Compute stats
    int totalDefaulters = 0;
    num totalPending = 0;
    num totalAcademic = 0;
    num totalTransport = 0;
    for (final cls in pendingData) {
      final list = List<dynamic>.from(cls['students'] ?? []);
      totalDefaulters += list.length;
      for (final s in list) {
        totalPending += (s['totalPending'] ?? 0) as num;
        totalAcademic += (s['academicPending'] ?? 0) as num;
        totalTransport += (s['transportPending'] ?? 0) as num;
      }
    }

    // Filtered defaulters
    final q = defaulterSearch.trim().toLowerCase();
    final filteredClasses = pendingData.map((cls) {
      final clsName = (cls['className'] ?? '').toString();
      final list = List<dynamic>.from(cls['students'] ?? []);
      if (q.isEmpty) return {'className': clsName, 'students': list};
      final clsMatches = clsName.toLowerCase().contains(q);
      final matched = list
          .where((s) =>
              clsMatches ||
              (s['name'] ?? '').toString().toLowerCase().contains(q))
          .toList();
      return {'className': clsName, 'students': matched};
    }).where((c) => (c['students'] as List).isNotEmpty).toList();

    final bool allExpanded = filteredClasses.isNotEmpty &&
        filteredClasses.every(
            (c) => expandedClasses.contains(c['className'].toString()));

    // Filtered notices
    final filteredNotices = publishedNotices.where((n) {
      if (historyFilter == 'ALL') return true;
      return n['noticeType'] == historyFilter;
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
          onRefresh: () => _fetchData(hideLoader: true),
          child: CustomScrollView(
            controller: _scrollController,
            physics: const AlwaysScrollableScrollPhysics(
                parent: ClampingScrollPhysics()),
            slivers: [
              SliverToBoxAdapter(
                child: Column(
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
                                "Fees Notice Hub",
                                style: TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                todayDate.toUpperCase(),
                                style: TextStyle(
                                  fontSize: 9,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white.withValues(alpha: 0.9),
                                  letterSpacing: 1.4,
                                ),
                              ),
                            ],
                          ),
                          GestureDetector(
                            onTap: () => _fetchData(hideLoader: true),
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
                          children: [
                            // 4-CARD KPI GRID
                            GridView.count(
                              crossAxisCount: 2,
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              crossAxisSpacing: 10,
                              mainAxisSpacing: 10,
                              childAspectRatio: 1.75,
                              children: [
                                _kpiMini(
                                  "DEFAULTERS",
                                  "$totalDefaulters",
                                  "${pendingData.length} Classes",
                                  const Color(0xFFF43F5E),
                                  cardColor,
                                  cardBorder,
                                  textSecondary,
                                ),
                                _kpiMini(
                                  "PENDING DUES",
                                  "₹${_inr.format(totalPending)}",
                                  "Acd: ₹${_inr.format(totalAcademic)} • Bus: ₹${_inr.format(totalTransport)}",
                                  Colors.amber.shade700,
                                  cardColor,
                                  cardBorder,
                                  textSecondary,
                                ),
                              ],
                            ),

                            const SizedBox(height: 14),

                            // COMPOSER CARD
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(18),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(28),
                                border: Border.all(
                                  color: editingNoticeId != null
                                      ? Colors.amber
                                      : cardBorder,
                                  width: editingNoticeId != null ? 1.5 : 1,
                                ),
                                boxShadow: const [
                                  BoxShadow(
                                      color: Colors.black12,
                                      blurRadius: 10,
                                      offset: Offset(0, 4))
                                ],
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        editingNoticeId != null
                                            ? "EDITING PUBLISHED NOTICE"
                                            : "COMPOSE FEE BROADCAST",
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w900,
                                          color: editingNoticeId != null
                                              ? Colors.amber.shade700
                                              : textPrimary,
                                          letterSpacing: 1,
                                          fontStyle: FontStyle.italic,
                                        ),
                                      ),
                                      if (editingNoticeId != null)
                                        GestureDetector(
                                          onTap: () => setState(() {
                                            editingNoticeId = null;
                                            activeTemplateId = '';
                                            _contentController.clear();
                                          }),
                                          child: const Text("CANCEL",
                                              style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w900,
                                                  color: Color(0xFFF43F5E))),
                                        ),
                                    ],
                                  ),
                                  const SizedBox(height: 12),

                                  // Channel Toggle (fee_alert | others)
                                  Row(
                                    children: [
                                      Expanded(
                                        child: _channelBtn(
                                          "FEE ALERT",
                                          Icons.campaign_rounded,
                                          noticeType == 'fee_alert',
                                          const Color(0xFFF43F5E),
                                          inputBg,
                                          cardBorder,
                                          textSecondary,
                                          () => setState(
                                              () => noticeType = 'fee_alert'),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: _channelBtn(
                                          "CUSTOM",
                                          Icons.edit_note_rounded,
                                          noticeType == 'others',
                                          const Color(0xFF42A5F5),
                                          inputBg,
                                          cardBorder,
                                          textSecondary,
                                          () => setState(
                                              () => noticeType = 'others'),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 12),

                                  // 4 One-Tap Templates
                                  Text("ONE-TAP TEMPLATES",
                                      style: TextStyle(
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900,
                                          color: textSecondary,
                                          letterSpacing: 1.2)),
                                  const SizedBox(height: 8),
                                  GridView.count(
                                    crossAxisCount: 2,
                                    shrinkWrap: true,
                                    physics:
                                        const NeverScrollableScrollPhysics(),
                                    crossAxisSpacing: 8,
                                    mainAxisSpacing: 8,
                                    childAspectRatio: 2.7,
                                    children: templates.map((tpl) {
                                      final active =
                                          activeTemplateId == tpl['id'];
                                      return GestureDetector(
                                        onTap: () {
                                          setState(() {
                                            editingNoticeId = null;
                                            activeTemplateId = tpl['id']!;
                                            noticeType = tpl['type']!;
                                            _contentController.text =
                                                tpl['body']!;
                                          });
                                        },
                                        child: Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 10, vertical: 6),
                                          decoration: BoxDecoration(
                                            color: active
                                                ? const Color(0xFF42A5F5)
                                                    .withValues(alpha: 0.14)
                                                : inputBg,
                                            borderRadius:
                                                BorderRadius.circular(13),
                                            border: Border.all(
                                              color: active
                                                  ? const Color(0xFF42A5F5)
                                                  : cardBorder,
                                            ),
                                          ),
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            mainAxisAlignment:
                                                MainAxisAlignment.center,
                                            children: [
                                              Text(
                                                tpl['label']!,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: TextStyle(
                                                    fontSize: 11,
                                                    fontWeight: FontWeight.w900,
                                                    color: active
                                                        ? const Color(0xFF42A5F5)
                                                        : textPrimary),
                                              ),
                                              Text(
                                                tpl['badge']!.toUpperCase(),
                                                style: TextStyle(
                                                    fontSize: 8,
                                                    fontWeight: FontWeight.w800,
                                                    color: textSecondary),
                                              ),
                                            ],
                                          ),
                                        ),
                                      );
                                    }).toList(),
                                  ),
                                  const SizedBox(height: 12),

                                  // Textarea
                                  Container(
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: inputBg,
                                      borderRadius: BorderRadius.circular(18),
                                      border: Border.all(color: cardBorder),
                                    ),
                                    child: TextField(
                                      controller: _contentController,
                                      maxLines: 6,
                                      onChanged: (_) => setState(() {}),
                                      style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w700,
                                          color: textPrimary,
                                          height: 1.45),
                                      decoration: InputDecoration(
                                        hintText:
                                            "Pick a template above or type your fee announcement...",
                                        hintStyle: TextStyle(
                                            fontSize: 11.5,
                                            color: textSecondary),
                                        border: InputBorder.none,
                                        contentPadding: EdgeInsets.zero,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 14),

                                  // Broadcast Button
                                  GestureDetector(
                                    onTap: isSubmitting ? null : _handlePublish,
                                    child: Container(
                                      width: double.infinity,
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 15),
                                      decoration: BoxDecoration(
                                        gradient: LinearGradient(
                                          colors: editingNoticeId != null
                                              ? [
                                                  Colors.amber.shade600,
                                                  Colors.orange.shade600
                                                ]
                                              : [
                                                  const Color(0xFF42A5F5),
                                                  const Color(0xFF1E6FD9)
                                                ],
                                        ),
                                        borderRadius: BorderRadius.circular(18),
                                      ),
                                      child: isSubmitting
                                          ? const Center(
                                              child: SizedBox(
                                                width: 18,
                                                height: 18,
                                                child:
                                                    CircularProgressIndicator(
                                                        color: Colors.white,
                                                        strokeWidth: 2.5),
                                              ),
                                            )
                                          : Row(
                                              mainAxisAlignment:
                                                  MainAxisAlignment.center,
                                              children: [
                                                const Icon(Icons.send_rounded,
                                                    color: Colors.white,
                                                    size: 15),
                                                const SizedBox(width: 8),
                                                Text(
                                                  editingNoticeId != null
                                                      ? "UPDATE NOTICE LOG"
                                                      : "BROADCAST FEE NOTICE",
                                                  style: const TextStyle(
                                                      fontSize: 11,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: Colors.white,
                                                      letterSpacing: 1.2),
                                                ),
                                              ],
                                            ),
                                    ),
                                  ),
                                ],
                              ),
                            ),

                            const SizedBox(height: 16),

                            // 2-TAB SWITCHER (DEFAULTERS vs NOTICE HISTORY)
                            Container(
                              padding: const EdgeInsets.all(5),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(color: cardBorder),
                              ),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: GestureDetector(
                                      onTap: () => setState(
                                          () => activeTab = 'defaulters'),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 11),
                                        decoration: BoxDecoration(
                                          color: activeTab == 'defaulters'
                                              ? const Color(0xFF42A5F5)
                                              : Colors.transparent,
                                          borderRadius:
                                              BorderRadius.circular(15),
                                        ),
                                        child: Text(
                                          "PENDING ($totalDefaulters)",
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w900,
                                            color: activeTab == 'defaulters'
                                                ? Colors.white
                                                : textSecondary,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                  Expanded(
                                    child: GestureDetector(
                                      onTap: () =>
                                          setState(() => activeTab = 'history'),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 11),
                                        decoration: BoxDecoration(
                                          color: activeTab == 'history'
                                              ? const Color(0xFF42A5F5)
                                              : Colors.transparent,
                                          borderRadius:
                                              BorderRadius.circular(15),
                                        ),
                                        child: Text(
                                          "HISTORY (${publishedNotices.length})",
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w900,
                                            color: activeTab == 'history'
                                                ? Colors.white
                                                : textSecondary,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),

                            const SizedBox(height: 14),

                            // ================= TAB 1: PENDING BY CLASS =================
                            if (activeTab == 'defaulters') ...[
                              Row(
                                children: [
                                  Expanded(
                                    child: Container(
                                      decoration: BoxDecoration(
                                        color: cardColor,
                                        borderRadius: BorderRadius.circular(16),
                                        border: Border.all(color: cardBorder),
                                      ),
                                      child: TextField(
                                        onChanged: (v) => setState(
                                            () => defaulterSearch = v),
                                        style: TextStyle(
                                            fontSize: 12.5,
                                            fontWeight: FontWeight.w800,
                                            color: textPrimary),
                                        decoration: InputDecoration(
                                          prefixIcon: Icon(Icons.search_rounded,
                                              size: 18, color: textSecondary),
                                          hintText:
                                              "Search defaulter or class...",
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
                                  ),
                                  if (filteredClasses.isNotEmpty) ...[
                                    const SizedBox(width: 8),
                                    GestureDetector(
                                      onTap: () {
                                        setState(() {
                                          if (allExpanded) {
                                            expandedClasses.clear();
                                          } else {
                                            for (final c in filteredClasses) {
                                              expandedClasses.add(
                                                  c['className'].toString());
                                            }
                                          }
                                        });
                                      },
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 12, vertical: 13),
                                        decoration: BoxDecoration(
                                          color: cardColor,
                                          borderRadius:
                                              BorderRadius.circular(16),
                                          border: Border.all(color: cardBorder),
                                        ),
                                        child: Text(
                                          allExpanded ? "COLLAPSE" : "EXPAND",
                                          style: const TextStyle(
                                              fontSize: 9.5,
                                              fontWeight: FontWeight.w900,
                                              color: Color(0xFF42A5F5)),
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                              const SizedBox(height: 12),
                              if (filteredClasses.isEmpty)
                                Container(
                                  width: double.infinity,
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 34),
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(24),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Text(
                                    "All Class Accounts Are Up To Date ✅",
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w900,
                                        color: textSecondary),
                                  ),
                                )
                              else
                                ...filteredClasses.map((cls) {
                                  final cName = cls['className'].toString();
                                  final students =
                                      cls['students'] as List<dynamic>;
                                  final bool isOpen =
                                      expandedClasses.contains(cName) ||
                                          defaulterSearch.trim().isNotEmpty;
                                  final num clsSum = students.fold<num>(
                                      0,
                                      (sum, s) =>
                                          sum +
                                          ((s['totalPending'] ?? 0) as num));

                                  return Container(
                                    margin: const EdgeInsets.only(bottom: 12),
                                    decoration: BoxDecoration(
                                      color: cardColor,
                                      borderRadius: BorderRadius.circular(24),
                                      border: Border.all(color: cardBorder),
                                    ),
                                    child: Column(
                                      children: [
                                        GestureDetector(
                                          onTap: () => setState(() {
                                            if (expandedClasses
                                                .contains(cName)) {
                                              expandedClasses.remove(cName);
                                            } else {
                                              expandedClasses.add(cName);
                                            }
                                          }),
                                          child: Container(
                                            padding: const EdgeInsets.all(16),
                                            color: Colors.transparent,
                                            child: Row(
                                              mainAxisAlignment:
                                                  MainAxisAlignment
                                                      .spaceBetween,
                                              children: [
                                                Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      "CLASS $cName"
                                                          .toUpperCase(),
                                                      style: TextStyle(
                                                          fontSize: 14,
                                                          fontWeight:
                                                              FontWeight.w900,
                                                          color: textPrimary),
                                                    ),
                                                    Text(
                                                      "${students.length} Defaulter(s)",
                                                      style: const TextStyle(
                                                          fontSize: 10,
                                                          fontWeight:
                                                              FontWeight.w800,
                                                          color: Color(
                                                              0xFFF43F5E)),
                                                    ),
                                                  ],
                                                ),
                                                Row(
                                                  children: [
                                                    Container(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                          horizontal: 10,
                                                          vertical: 5),
                                                      decoration: BoxDecoration(
                                                        color: const Color(
                                                                0xFFF43F5E)
                                                            .withValues(
                                                                alpha: 0.12),
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(10),
                                                      ),
                                                      child: Text(
                                                        "₹${_inr.format(clsSum)}",
                                                        style: const TextStyle(
                                                            fontSize: 11,
                                                            fontWeight:
                                                                FontWeight.w900,
                                                            color: Color(
                                                                0xFFF43F5E)),
                                                      ),
                                                    ),
                                                    const SizedBox(width: 6),
                                                    Icon(
                                                      isOpen
                                                          ? Icons
                                                              .keyboard_arrow_up
                                                          : Icons
                                                              .keyboard_arrow_down,
                                                      color: textSecondary,
                                                    ),
                                                  ],
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                        if (isOpen)
                                          Padding(
                                            padding: const EdgeInsets.fromLTRB(
                                                14, 0, 14, 14),
                                            child: Column(
                                              children: students.map((std) {
                                                final stuId = (std['_id'] ??
                                                        std['studentId'] ??
                                                        '')
                                                    .toString();
                                                final num acd =
                                                    (std['academicPending'] ??
                                                        0) as num;
                                                final num bus =
                                                    (std['transportPending'] ??
                                                        0) as num;
                                                return GestureDetector(
                                                  onTap: stuId.isEmpty
                                                      ? null
                                                      : () => context.push(
                                                          '/finance/student-ledger/$stuId'),
                                                  child: Container(
                                                    margin:
                                                        const EdgeInsets.only(
                                                            top: 8),
                                                    padding:
                                                        const EdgeInsets.all(
                                                            12),
                                                    decoration: BoxDecoration(
                                                      color: inputBg,
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                              16),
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
                                                                (std['name'] ??
                                                                        'UNKNOWN')
                                                                    .toString()
                                                                    .toUpperCase(),
                                                                maxLines: 1,
                                                                overflow:
                                                                    TextOverflow
                                                                        .ellipsis,
                                                                style: TextStyle(
                                                                    fontSize:
                                                                        11.5,
                                                                    fontWeight:
                                                                        FontWeight
                                                                            .w900,
                                                                    color:
                                                                        textPrimary),
                                                              ),
                                                              const SizedBox(
                                                                  height: 3),
                                                              Text(
                                                                [
                                                                  if (acd > 0)
                                                                    "Acd: ₹${_inr.format(acd)}",
                                                                  if (bus > 0)
                                                                    "Bus: ₹${_inr.format(bus)}",
                                                                ].join(" • "),
                                                                style: TextStyle(
                                                                    fontSize:
                                                                        9.5,
                                                                    fontWeight:
                                                                        FontWeight
                                                                            .w700,
                                                                    color:
                                                                        textSecondary),
                                                              ),
                                                            ],
                                                          ),
                                                        ),
                                                        Text(
                                                          "₹${_inr.format(std['totalPending'] ?? 0)}",
                                                          style: TextStyle(
                                                              fontSize: 12.5,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w900,
                                                              color: Colors
                                                                  .amber
                                                                  .shade700),
                                                        ),
                                                        if (stuId
                                                            .isNotEmpty) ...[
                                                          const SizedBox(
                                                              width: 6),
                                                          const Icon(
                                                              Icons
                                                                  .chevron_right_rounded,
                                                              size: 16,
                                                              color: Color(
                                                                  0xFF42A5F5)),
                                                        ],
                                                      ],
                                                    ),
                                                  ),
                                                );
                                              }).toList(),
                                            ),
                                          ),
                                      ],
                                    ),
                                  );
                                }),
                            ],

                            // ================= TAB 2: PUBLISHED HISTORY =================
                            if (activeTab == 'history') ...[
                              Row(
                                children: [
                                  {'id': 'ALL', 'label': 'ALL'},
                                  {'id': 'fee_alert', 'label': 'FEE ALERTS'},
                                  {'id': 'others', 'label': 'CUSTOM'},
                                ].map((f) {
                                  final active = historyFilter == f['id'];
                                  return GestureDetector(
                                    onTap: () => setState(
                                        () => historyFilter = f['id']!),
                                    child: Container(
                                      margin: const EdgeInsets.only(right: 8),
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 12, vertical: 7),
                                      decoration: BoxDecoration(
                                        color: active
                                            ? const Color(0xFF42A5F5)
                                            : cardColor,
                                        borderRadius: BorderRadius.circular(12),
                                        border: Border.all(
                                            color: active
                                                ? const Color(0xFF42A5F5)
                                                : cardBorder),
                                      ),
                                      child: Text(
                                        f['label']!,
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
                              const SizedBox(height: 12),
                              if (filteredNotices.isEmpty)
                                Container(
                                  width: double.infinity,
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 34),
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(24),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Text(
                                    "No published notices found",
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w900,
                                        color: textSecondary),
                                  ),
                                )
                              else
                                ...filteredNotices.map((notice) {
                                  final isAlert =
                                      notice['noticeType'] == 'fee_alert';
                                  final dt = DateTime.tryParse(
                                          (notice['createdAt'] ??
                                                  notice['date'] ??
                                                  '')
                                              .toString()) ??
                                      DateTime.now();
                                  return Container(
                                    margin: const EdgeInsets.only(bottom: 12),
                                    padding: const EdgeInsets.all(16),
                                    decoration: BoxDecoration(
                                      color: cardColor,
                                      borderRadius: BorderRadius.circular(24),
                                      border: Border.all(color: cardBorder),
                                    ),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Container(
                                              padding: const EdgeInsets.all(10),
                                              decoration: BoxDecoration(
                                                color: (isAlert
                                                        ? const Color(0xFFF43F5E)
                                                        : const Color(0xFF42A5F5))
                                                    .withValues(alpha: 0.12),
                                                borderRadius:
                                                    BorderRadius.circular(13),
                                              ),
                                              child: Icon(
                                                Icons.campaign_rounded,
                                                size: 18,
                                                color: isAlert
                                                    ? const Color(0xFFF43F5E)
                                                    : const Color(0xFF42A5F5),
                                              ),
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    (notice['title'] ??
                                                            (isAlert
                                                                ? 'FEE REMINDER ALERT'
                                                                : 'SCHOOL NOTICE'))
                                                        .toString()
                                                        .toUpperCase(),
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                    style: TextStyle(
                                                        fontSize: 12.5,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color: textPrimary),
                                                  ),
                                                  Text(
                                                    DateFormat(
                                                            'hh:mm a • dd MMM yyyy')
                                                        .format(dt),
                                                    style: TextStyle(
                                                        fontSize: 9.5,
                                                        fontWeight:
                                                            FontWeight.w700,
                                                        color: textSecondary),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            GestureDetector(
                                              onTap: () {
                                                setState(() {
                                                  editingNoticeId =
                                                      notice['_id'];
                                                  noticeType =
                                                      notice['noticeType'] ??
                                                          'others';
                                                  activeTemplateId = '';
                                                  _contentController.text =
                                                      (notice['content'] ?? '')
                                                          .toString();
                                                });
                                                _scrollController.animateTo(
                                                  0,
                                                  duration: const Duration(
                                                      milliseconds: 400),
                                                  curve: Curves.easeOut,
                                                );
                                              },
                                              child: Container(
                                                padding:
                                                    const EdgeInsets.all(8),
                                                decoration: BoxDecoration(
                                                  color: const Color(0xFF42A5F5)
                                                      .withValues(alpha: 0.12),
                                                  borderRadius:
                                                      BorderRadius.circular(10),
                                                ),
                                                child: const Icon(
                                                    Icons.edit_rounded,
                                                    size: 15,
                                                    color: Color(0xFF42A5F5)),
                                              ),
                                            ),
                                            const SizedBox(width: 6),
                                            GestureDetector(
                                              onTap: () => _showDeleteConfirm(
                                                  notice['_id'].toString()),
                                              child: Container(
                                                padding:
                                                    const EdgeInsets.all(8),
                                                decoration: BoxDecoration(
                                                  color: const Color(0xFFF43F5E)
                                                      .withValues(alpha: 0.12),
                                                  borderRadius:
                                                      BorderRadius.circular(10),
                                                ),
                                                child: const Icon(
                                                    Icons.delete_outline_rounded,
                                                    size: 15,
                                                    color: Color(0xFFF43F5E)),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 12),
                                        Container(
                                          width: double.infinity,
                                          padding: const EdgeInsets.all(12),
                                          decoration: BoxDecoration(
                                            color: inputBg,
                                            borderRadius:
                                                BorderRadius.circular(14),
                                            border:
                                                Border.all(color: cardBorder),
                                          ),
                                          child: Text(
                                            (notice['content'] ?? '').toString(),
                                            style: TextStyle(
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w600,
                                                color: textPrimary,
                                                height: 1.45),
                                          ),
                                        ),
                                      ],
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

  Widget _kpiMini(String label, String value, String sub, Color accent,
      Color cardColor, Color cardBorder, Color textSecondary) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label,
              style: TextStyle(
                  fontSize: 9,
                  fontWeight: FontWeight.w900,
                  color: textSecondary,
                  letterSpacing: 1)),
          Text(value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 18, fontWeight: FontWeight.w900, color: accent)),
          Text(sub,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 9,
                  fontWeight: FontWeight.w700,
                  color: textSecondary)),
        ],
      ),
    );
  }

  Widget _channelBtn(String label, IconData icon, bool active, Color activeCol,
      Color bg, Color border, Color textSecondary, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 11),
        decoration: BoxDecoration(
          color: active ? activeCol : bg,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: active ? activeCol : border),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 15, color: active ? Colors.white : textSecondary),
            const SizedBox(width: 6),
            Text(label,
                style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w900,
                    color: active ? Colors.white : textSecondary,
                    letterSpacing: 0.8)),
          ],
        ),
      ),
    );
  }
}