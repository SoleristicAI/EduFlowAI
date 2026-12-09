import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';

class StudentFeedback extends ConsumerStatefulWidget {
  const StudentFeedback({super.key});

  @override
  ConsumerState<StudentFeedback> createState() => _StudentFeedbackState();
}

class _StudentFeedbackState extends ConsumerState<StudentFeedback> {
  bool initialLoading = true;
  bool contentLoading = false;
  bool isSubmitting = false;

  Map<String, dynamic>? studentProfile;

  List<dynamic> activeSessions = [];
  String? selectedSessionId;
  bool hasSubmitted = false;
  bool isDropdownOpen = false;

  List<dynamic> teachers = [];
  // format: { "EMP123": { "rating": 4, "comment": "Good teacher" } }
  final Map<String, Map<String, dynamic>> evaluations = {};
  final Map<String, TextEditingController> _commentCtrls = {};

  final List<String> _quickChips = const [
    "Clear explanations",
    "Very supportive",
    "Good discipline",
    "Interactive class",
  ];

  @override
  void initState() {
    super.initState();
    _initializeData();
  }

  @override
  void dispose() {
    for (final ctrl in _commentCtrls.values) {
      ctrl.dispose();
    }
    _commentCtrls.clear();
    super.dispose();
  }

  void _clearControllers() {
    for (final ctrl in _commentCtrls.values) {
      ctrl.dispose();
    }
    _commentCtrls.clear();
  }

  Future<void> _initializeData() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');
      if (userStr != null) {
        studentProfile = jsonDecode(userStr);
      }
    } catch (e) {
      debugPrint("Profile parse error: $e");
    }
    await _fetchActiveSessions();
  }

  Future<void> _fetchActiveSessions() async {
    try {
      final response = await ApiClient.dio.get('/feedback/active-sessions');
      final list = (response.data as List<dynamic>?) ?? [];
      if (!mounted) return;

      setState(() {
        activeSessions = list;
        initialLoading = false;
      });

      // Auto-select if only 1 active feedback form exists
      if (list.length == 1 && selectedSessionId == null) {
        final onlyId = list.first['_id']?.toString();
        if (onlyId != null && onlyId.isNotEmpty) {
          await _checkStatusAndFetchTeachers(onlyId);
        }
      }
    } catch (e) {
      _showToast("Failed to load active feedback forms.", isError: true);
      if (mounted) setState(() => initialLoading = false);
    }
  }

  Future<void> _checkStatusAndFetchTeachers(String sessionId) async {
    setState(() {
      contentLoading = true;
      selectedSessionId = sessionId;
      isDropdownOpen = false;
    });

    try {
      final statusRes =
          await ApiClient.dio.get('/feedback/check-status/$sessionId');

      if (statusRes.data is Map && statusRes.data['submitted'] == true) {
        if (mounted) {
          setState(() {
            hasSubmitted = true;
            contentLoading = false;
          });
        }
        return;
      }

      final teacherRes = await ApiClient.dio.get('/feedback/my-teachers');
      final rawList = (teacherRes.data as List<dynamic>?) ?? [];

      // Safety guard against any BREAK slot
      final filteredTeachers = rawList.where((t) {
        final id = (t['teacherEmpId'] ?? '').toString().trim().toUpperCase();
        return id.isNotEmpty && id != 'BREAK';
      }).toList();

      _clearControllers();
      evaluations.clear();
      for (final t in filteredTeachers) {
        final empId = t['teacherEmpId'].toString();
        evaluations[empId] = {'rating': 0, 'comment': ''};
        _commentCtrls[empId] = TextEditingController();
      }

      if (mounted) {
        setState(() {
          hasSubmitted = false;
          teachers = filteredTeachers;
          contentLoading = false;
        });
      }
    } on DioException catch (e) {
      String msg = "Failed to load faculty list.";
      if (e.response?.data is Map && e.response?.data['message'] != null) {
        msg = e.response!.data['message'].toString();
      }
      _showToast(msg, isError: true);
      if (mounted) {
        setState(() {
          teachers = [];
          contentLoading = false;
        });
      }
    } catch (_) {
      _showToast("Failed to load details.", isError: true);
      if (mounted) setState(() => contentLoading = false);
    }
  }

  void _handleRating(String empId, int starValue) {
    setState(() {
      evaluations.putIfAbsent(empId, () => {'rating': 0, 'comment': ''});
      evaluations[empId]!['rating'] = starValue;
    });
  }

  void _handleComment(String empId, String text) {
    evaluations.putIfAbsent(empId, () => {'rating': 0, 'comment': ''});
    evaluations[empId]!['comment'] = text;
  }

  void _appendQuickChip(String empId, String chipText) {
    final ctrl = _commentCtrls[empId];
    if (ctrl == null) return;
    final current = ctrl.text.trim();
    if (current.toLowerCase().contains(chipText.toLowerCase())) return;

    final updated = current.isEmpty ? chipText : "$current, $chipText";
    ctrl.text = updated;
    ctrl.selection = TextSelection.fromPosition(
      TextPosition(offset: ctrl.text.length),
    );
    _handleComment(empId, updated);
    setState(() {});
  }

  int get _ratedCount {
    int count = 0;
    for (final t in teachers) {
      final empId = t['teacherEmpId']?.toString() ?? '';
      if ((evaluations[empId]?['rating'] ?? 0) > 0) count++;
    }
    return count;
  }

  String _ratingLabel(int r) {
    switch (r) {
      case 1:
        return "NEEDS WORK";
      case 2:
        return "FAIR";
      case 3:
        return "GOOD";
      case 4:
        return "VERY GOOD";
      case 5:
        return "EXCELLENT";
      default:
        return "TAP TO RATE";
    }
  }

  Color _ratingColor(int r) {
    switch (r) {
      case 1:
        return const Color(0xFFF43F5E);
      case 2:
        return const Color(0xFFF97316);
      case 3:
        return const Color(0xFFF59E0B);
      case 4:
        return const Color(0xFF42A5F5);
      case 5:
        return const Color(0xFF10B981);
      default:
        return const Color(0xFF94A3B8);
    }
  }

  void _handlePreSubmit() {
    FocusScope.of(context).unfocus();

    if (_ratedCount < teachers.length) {
      final remaining = teachers.length - _ratedCount;
      _showToast(
        "Please rate $remaining remaining teacher${remaining == 1 ? '' : 's'} first! ⚠️",
        isError: true,
      );
      return;
    }
    _showConfirmModal();
  }

  Future<void> _confirmSubmit() async {
    Navigator.of(context).pop();
    setState(() => isSubmitting = true);

    try {
      final List<Map<String, dynamic>> evaluationArray = teachers.map((t) {
        final String empId = t['teacherEmpId'].toString();
        return {
          'teacherEmpId': empId,
          'teacherName': t['teacherName'],
          'rating': evaluations[empId]?['rating'] ?? 1,
          'comment': (evaluations[empId]?['comment'] ?? '').toString().trim(),
        };
      }).toList();

      final res = await ApiClient.dio.post('/feedback/submit', data: {
        'sessionId': selectedSessionId,
        'evaluations': evaluationArray,
      });

      final String okMsg =
          (res.data is Map && res.data['message'] != null)
              ? res.data['message'].toString()
              : "Feedback Submitted Successfully! 🎉";

      _showToast(okMsg);
      if (mounted) {
        setState(() {
          hasSubmitted = true;
          isSubmitting = false;
        });
      }
    } on DioException catch (e) {
      String errMsg = "Submission failed. Please try again.";
      if (e.response?.data is Map && e.response?.data['message'] != null) {
        errMsg = e.response!.data['message'].toString();
      }
      _showToast(errMsg, isError: true);
      if (mounted) setState(() => isSubmitting = false);
    } catch (_) {
      _showToast("Submission failed.", isError: true);
      if (mounted) setState(() => isSubmitting = false);
    }
  }

  void _showConfirmModal() {
    final themeMode = ref.read(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;
    final Color modalBg = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color borderCol =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    int totalStars = 0;
    for (final t in teachers) {
      totalStars += (evaluations[t['teacherEmpId'].toString()]?['rating'] as int? ?? 0);
    }
    final String avgStr = teachers.isNotEmpty
        ? (totalStars / teachers.length).toStringAsFixed(1)
        : "0.0";

    showDialog(
      context: context,
      barrierColor: const Color(0xFF0F172A).withOpacity(0.55),
      builder: (BuildContext dialogCtx) {
        return Dialog(
          backgroundColor: Colors.transparent,
          insetPadding: const EdgeInsets.all(20),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: modalBg,
              borderRadius: BorderRadius.circular(30),
              border: Border.all(color: borderCol, width: 1.5),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 60,
                  height: 60,
                  decoration: BoxDecoration(
                    color: const Color(0xFF42A5F5).withOpacity(0.14),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.verified_user_rounded,
                      size: 28, color: Color(0xFF42A5F5)),
                ),
                const SizedBox(height: 16),
                Text(
                  "SUBMIT FEEDBACK?",
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                    color: textPrimary,
                    letterSpacing: 1.2,
                    fontStyle: FontStyle.italic,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  "Your anonymous evaluation for ${teachers.length} teacher${teachers.length == 1 ? '' : 's'} (Avg $avgStr★) will be locked once submitted.",
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: textSecondary,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 22),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => Navigator.of(dialogCtx).pop(),
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          side: BorderSide(color: borderCol),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(18),
                          ),
                        ),
                        child: Text(
                          "CANCEL",
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            color: textSecondary,
                            letterSpacing: 1.2,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: ElevatedButton(
                        onPressed: _confirmSubmit,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF42A5F5),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          elevation: 3,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(18),
                          ),
                        ),
                        child: const Text(
                          "YES, SUBMIT",
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 1.2,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          )
              .animate()
              .scale(begin: const Offset(0.92, 0.92), curve: Curves.easeOutBack),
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
            Icon(isError ? Icons.warning_amber_rounded : Icons.check_circle,
                color: Colors.white, size: 19),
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
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        margin: const EdgeInsets.all(16),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  Future<void> _handleRefresh() async {
    if (selectedSessionId != null) {
      await _checkStatusAndFetchTeachers(selectedSessionId!);
    } else {
      await _fetchActiveSessions();
    }
  }

  String _getInitials(String name) {
    final parts = name.trim().split(RegExp(r'\s+'));
    if (parts.isEmpty || parts.first.isEmpty) return 'F';
    if (parts.length == 1) return parts.first[0].toUpperCase();
    return "${parts[0][0]}${parts[1][0]}".toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    if (initialLoading) {
      return Scaffold(
        backgroundColor: bgColor,
        body: const Center(child: CustomLoader()),
      );
    }

    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color inputFieldBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final int ratedNow = _ratedCount;
    final double progressVal =
        teachers.isNotEmpty ? ratedNow / teachers.length : 0.0;
    final bool allRated = teachers.isNotEmpty && ratedNow == teachers.length;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) {
          context.pop();
        } else {
          context.go('/');
        }
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 500),
        color: bgColor,
        child: Scaffold(
          backgroundColor: Colors.transparent,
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
                      // ==================== HEADER (EXACT BLUE GRADIENT & LOCKED IDENTITY PILL) ====================
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.only(top: 60, bottom: 72),
                        decoration: BoxDecoration(
                          color: const Color(0xFF42A5F5),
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
                              bottom: Radius.circular(55)),
                          boxShadow: const [
                            BoxShadow(
                                color: Colors.black12,
                                blurRadius: 15,
                                offset: Offset(0, 10))
                          ],
                        ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 24),
                          child: Column(
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  GestureDetector(
                                    onTap: () {
                                      if (context.canPop()) {
                                        context.pop();
                                      } else {
                                        context.go('/');
                                      }
                                    },
                                    child: Container(
                                      padding: const EdgeInsets.all(10),
                                      decoration: BoxDecoration(
                                        color: Colors.white.withOpacity(0.2),
                                        borderRadius: BorderRadius.circular(16),
                                        border: Border.all(
                                            color:
                                                Colors.white.withOpacity(0.3)),
                                      ),
                                      child: const Icon(Icons.arrow_back,
                                          color: Colors.white, size: 22),
                                    ),
                                  ),
                                  Column(
                                    children: [
                                      const Text(
                                        "Feedback",
                                        style: TextStyle(
                                          fontSize: 32,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white,
                                          fontStyle: FontStyle.italic,
                                          letterSpacing: -1,
                                        ),
                                      ),
                                      Text(
                                        "SHARE YOUR EXPERIENCE",
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white.withOpacity(0.9),
                                          letterSpacing: 2,
                                        ),
                                      ),
                                    ],
                                  ),
                                  Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: Colors.white.withOpacity(0.2),
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(
                                          color: Colors.white.withOpacity(0.3)),
                                    ),
                                    child: const Icon(Icons.chat_bubble_outline,
                                        color: Colors.white, size: 22),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 24),

                              // Locked Identity Badge
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 18, vertical: 9),
                                decoration: BoxDecoration(
                                  color: Colors.white.withOpacity(0.2),
                                  borderRadius: BorderRadius.circular(30),
                                  border: Border.all(
                                      color: Colors.white.withOpacity(0.3)),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Icon(Icons.account_circle,
                                        color: Colors.white, size: 17),
                                    const SizedBox(width: 7),
                                    Flexible(
                                      child: Text(
                                        (studentProfile?['name'] ?? 'STUDENT')
                                            .toString()
                                            .toUpperCase(),
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 11,
                                          fontWeight: FontWeight.w900,
                                          letterSpacing: 1.2,
                                        ),
                                      ),
                                    ),
                                    Container(
                                      margin: const EdgeInsets.symmetric(
                                          horizontal: 9),
                                      width: 4,
                                      height: 4,
                                      decoration: BoxDecoration(
                                        color: Colors.white.withOpacity(0.55),
                                        shape: BoxShape.circle,
                                      ),
                                    ),
                                    const Icon(Icons.lock,
                                        color: Colors.white70, size: 12),
                                    const SizedBox(width: 4),
                                    Text(
                                      "CLASS ${studentProfile?['grade'] ?? 'LOCKED'}",
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 11,
                                        fontWeight: FontWeight.w900,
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

                      // ==================== CONTENT AREA ====================
                      Transform.translate(
                        offset: const Offset(0, -34),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 18),
                          child: Column(
                            children: [
                              // 1. SESSION SELECTOR CARD
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(18),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(28),
                                  border: Border.all(color: borderColor),
                                  boxShadow: const [
                                    BoxShadow(
                                        color: Colors.black12,
                                        blurRadius: 12,
                                        offset: Offset(0, 5))
                                  ],
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        const Icon(Icons.assignment_outlined,
                                            size: 16,
                                            color: Color(0xFF42A5F5)),
                                        const SizedBox(width: 6),
                                        Text(
                                          "SELECT FEEDBACK FORM",
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: textColorSecondary,
                                            letterSpacing: 1.5,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 10),
                                    GestureDetector(
                                      onTap: () {
                                        if (activeSessions.isEmpty) return;
                                        setState(() =>
                                            isDropdownOpen = !isDropdownOpen);
                                      },
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 16, vertical: 14),
                                        decoration: BoxDecoration(
                                          color: inputFieldBg,
                                          borderRadius:
                                              BorderRadius.circular(18),
                                          border: Border.all(
                                            color: isDropdownOpen
                                                ? const Color(0xFF42A5F5)
                                                : borderColor,
                                            width: 1.4,
                                          ),
                                        ),
                                        child: Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.spaceBetween,
                                          children: [
                                            Expanded(
                                              child: Text(
                                                selectedSessionId != null
                                                    ? activeSessions
                                                        .firstWhere(
                                                          (s) =>
                                                              s['_id'] ==
                                                              selectedSessionId,
                                                          orElse: () => {
                                                            'title': 'Selected'
                                                          },
                                                        )['title']
                                                        .toString()
                                                        .toUpperCase()
                                                    : (activeSessions.isEmpty
                                                        ? "NO ACTIVE FORMS RIGHT NOW"
                                                        : "TAP TO CHOOSE FORM"),
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w900,
                                                  color:
                                                      selectedSessionId != null
                                                          ? textColorPrimary
                                                          : textColorSecondary,
                                                  letterSpacing: 0.8,
                                                ),
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                            Icon(
                                              isDropdownOpen
                                                  ? Icons.keyboard_arrow_up
                                                  : Icons.keyboard_arrow_down,
                                              color: const Color(0xFF42A5F5),
                                              size: 20,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                    AnimatedSize(
                                      duration:
                                          const Duration(milliseconds: 250),
                                      curve: Curves.easeInOut,
                                      child: isDropdownOpen &&
                                              activeSessions.isNotEmpty
                                          ? Container(
                                              margin:
                                                  const EdgeInsets.only(top: 8),
                                              padding: const EdgeInsets.all(6),
                                              decoration: BoxDecoration(
                                                color: cardColor,
                                                borderRadius:
                                                    BorderRadius.circular(18),
                                                border: Border.all(
                                                  color:
                                                      const Color(0xFF42A5F5),
                                                  width: 1.4,
                                                ),
                                              ),
                                              child: Column(
                                                children: activeSessions
                                                    .map((session) {
                                                  final bool isPicked =
                                                      session['_id'] ==
                                                          selectedSessionId;
                                                  return GestureDetector(
                                                    onTap: () =>
                                                        _checkStatusAndFetchTeachers(
                                                            session['_id']
                                                                .toString()),
                                                    child: Container(
                                                      width: double.infinity,
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                          vertical: 13,
                                                          horizontal: 12),
                                                      decoration: BoxDecoration(
                                                        color: isPicked
                                                            ? const Color(
                                                                    0xFF42A5F5)
                                                                .withOpacity(
                                                                    0.12)
                                                            : Colors
                                                                .transparent,
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(12),
                                                      ),
                                                      child: Row(
                                                        mainAxisAlignment:
                                                            MainAxisAlignment
                                                                .spaceBetween,
                                                        children: [
                                                          Expanded(
                                                            child: Text(
                                                              session['title']
                                                                  .toString()
                                                                  .toUpperCase(),
                                                              style: TextStyle(
                                                                fontSize: 12,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w900,
                                                                color: isPicked
                                                                    ? const Color(
                                                                        0xFF42A5F5)
                                                                    : textColorPrimary,
                                                              ),
                                                            ),
                                                          ),
                                                          if (isPicked)
                                                            const Icon(
                                                              Icons.check_circle,
                                                              size: 16,
                                                              color: Color(
                                                                  0xFF42A5F5),
                                                            ),
                                                        ],
                                                      ),
                                                    ),
                                                  );
                                                }).toList(),
                                              ),
                                            )
                                          : const SizedBox.shrink(),
                                    ),
                                  ],
                                ),
                              ).animate().fadeIn().slideY(begin: 0.08),
                              const SizedBox(height: 16),

                              // 2. DYNAMIC BODY
                              if (contentLoading)
                                const SizedBox(
                                  height: 240,
                                  child: Center(child: CustomLoader()),
                                )
                              else if (activeSessions.isEmpty)
                                Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(34),
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(32),
                                    border: Border.all(color: borderColor),
                                  ),
                                  child: Column(
                                    children: [
                                      Icon(Icons.rate_review_outlined,
                                          size: 52,
                                          color: textColorSecondary
                                              .withOpacity(0.4)),
                                      const SizedBox(height: 14),
                                      Text(
                                        "NO ACTIVE FEEDBACK FORMS",
                                        style: TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w900,
                                          color: textColorPrimary,
                                          fontStyle: FontStyle.italic,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        "When school starts a new evaluation campaign, it will appear here.",
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                          color: textColorSecondary,
                                        ),
                                      ),
                                    ],
                                  ),
                                )
                              else if (selectedSessionId != null)
                                hasSubmitted
                                    ? _buildSubmittedCard(
                                        cardColor,
                                        inputFieldBg,
                                        borderColor,
                                        textColorPrimary,
                                        textColorSecondary,
                                      )
                                    : Column(
                                        children: [
                                          // Anonymous Assurance + Live Progress Card
                                          Container(
                                            width: double.infinity,
                                            margin: const EdgeInsets.only(
                                                bottom: 16),
                                            padding: const EdgeInsets.all(16),
                                            decoration: BoxDecoration(
                                              color: cardColor,
                                              borderRadius:
                                                  BorderRadius.circular(24),
                                              border: Border.all(
                                                  color: borderColor),
                                            ),
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Row(
                                                  children: [
                                                    const Icon(
                                                        Icons.shield_outlined,
                                                        size: 18,
                                                        color:
                                                            Color(0xFF42A5F5)),
                                                    const SizedBox(width: 8),
                                                    Expanded(
                                                      child: Text(
                                                        "Your ratings stay 100% anonymous to teachers.",
                                                        style: TextStyle(
                                                          fontSize: 11,
                                                          fontWeight:
                                                              FontWeight.w700,
                                                          color:
                                                              textColorSecondary,
                                                        ),
                                                      ),
                                                    ),
                                                    Text(
                                                      "$ratedNow / ${teachers.length}",
                                                      style: TextStyle(
                                                        fontSize: 12,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color: allRated
                                                            ? const Color(
                                                                0xFF10B981)
                                                            : const Color(
                                                                0xFF42A5F5),
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                                if (teachers.isNotEmpty) ...[
                                                  const SizedBox(height: 10),
                                                  ClipRRect(
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            10),
                                                    child:
                                                        LinearProgressIndicator(
                                                      value: progressVal,
                                                      minHeight: 7,
                                                      backgroundColor:
                                                          inputFieldBg,
                                                      valueColor:
                                                          AlwaysStoppedAnimation<
                                                              Color>(
                                                        allRated
                                                            ? const Color(
                                                                0xFF10B981)
                                                            : const Color(
                                                                0xFF42A5F5),
                                                      ),
                                                    ),
                                                  ),
                                                ],
                                              ],
                                            ),
                                          ),

                                          if (teachers.isEmpty)
                                            Container(
                                              width: double.infinity,
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      vertical: 42,
                                                      horizontal: 20),
                                              decoration: BoxDecoration(
                                                color: cardColor,
                                                borderRadius:
                                                    BorderRadius.circular(28),
                                                border: Border.all(
                                                    color: borderColor),
                                              ),
                                              child: Text(
                                                "NO TEACHERS ASSIGNED TO YOUR CLASS TIMETABLE YET.",
                                                textAlign: TextAlign.center,
                                                style: TextStyle(
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.w900,
                                                  color: textColorSecondary,
                                                  letterSpacing: 1.2,
                                                ),
                                              ),
                                            )
                                          else ...[
                                            ...teachers
                                                .asMap()
                                                .entries
                                                .map((entry) {
                                              final int idx = entry.key;
                                              final t = entry.value;
                                              final String empId =
                                                  t['teacherEmpId'].toString();
                                              final String tName =
                                                  (t['teacherName'] ??
                                                          'Faculty')
                                                      .toString();
                                              final int currentRating =
                                                  evaluations[empId]
                                                          ?['rating'] ??
                                                      0;
                                              final Color rColor =
                                                  _ratingColor(currentRating);

                                              return Container(
                                                margin: const EdgeInsets.only(
                                                    bottom: 16),
                                                padding:
                                                    const EdgeInsets.all(18),
                                                decoration: BoxDecoration(
                                                  color: cardColor,
                                                  borderRadius:
                                                      BorderRadius.circular(28),
                                                  border: Border.all(
                                                    color: currentRating > 0
                                                        ? rColor
                                                            .withOpacity(0.45)
                                                        : borderColor,
                                                    width: currentRating > 0
                                                        ? 1.4
                                                        : 1,
                                                  ),
                                                  boxShadow: const [
                                                    BoxShadow(
                                                        color: Colors.black12,
                                                        blurRadius: 10,
                                                        offset: Offset(0, 4))
                                                  ],
                                                ),
                                                child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    // Teacher Header Row
                                                    Row(
                                                      children: [
                                                        Container(
                                                          width: 44,
                                                          height: 44,
                                                          decoration:
                                                              BoxDecoration(
                                                            color: const Color(
                                                                    0xFF42A5F5)
                                                                .withOpacity(
                                                                    0.14),
                                                            borderRadius:
                                                                BorderRadius
                                                                    .circular(
                                                                        14),
                                                          ),
                                                          alignment:
                                                              Alignment.center,
                                                          child: Text(
                                                            _getInitials(tName),
                                                            style:
                                                                const TextStyle(
                                                              fontSize: 15,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w900,
                                                              color: Color(
                                                                  0xFF42A5F5),
                                                            ),
                                                          ),
                                                        ),
                                                        const SizedBox(
                                                            width: 12),
                                                        Expanded(
                                                          child: Column(
                                                            crossAxisAlignment:
                                                                CrossAxisAlignment
                                                                    .start,
                                                            children: [
                                                              Text(
                                                                tName
                                                                    .toUpperCase(),
                                                                style:
                                                                    TextStyle(
                                                                  fontSize: 15,
                                                                  fontWeight:
                                                                      FontWeight
                                                                          .w900,
                                                                  color:
                                                                      textColorPrimary,
                                                                ),
                                                              ),
                                                              const SizedBox(
                                                                  height: 2),
                                                              Text(
                                                                "Faculty #${idx + 1}",
                                                                style:
                                                                    TextStyle(
                                                                  fontSize: 10,
                                                                  fontWeight:
                                                                      FontWeight
                                                                          .w700,
                                                                  color:
                                                                      textColorSecondary,
                                                                ),
                                                              ),
                                                            ],
                                                          ),
                                                        ),
                                                        Container(
                                                          padding:
                                                              const EdgeInsets
                                                                  .symmetric(
                                                                  horizontal:
                                                                      10,
                                                                  vertical: 5),
                                                          decoration:
                                                              BoxDecoration(
                                                            color: rColor
                                                                .withOpacity(
                                                                    0.14),
                                                            borderRadius:
                                                                BorderRadius
                                                                    .circular(
                                                                        12),
                                                          ),
                                                          child: Text(
                                                            _ratingLabel(
                                                                currentRating),
                                                            style: TextStyle(
                                                              fontSize: 9,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w900,
                                                              color: rColor,
                                                              letterSpacing:
                                                                  0.7,
                                                            ),
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                    Padding(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                          vertical: 12),
                                                      child: Divider(
                                                          color: borderColor,
                                                          height: 1),
                                                    ),

                                                    // Interactive 5-Star Selector
                                                    Row(
                                                      mainAxisAlignment:
                                                          MainAxisAlignment
                                                              .spaceBetween,
                                                      children: List.generate(5,
                                                          (sIdx) {
                                                        final int starVal =
                                                            sIdx + 1;
                                                        final bool selected =
                                                            currentRating >=
                                                                starVal;
                                                        return GestureDetector(
                                                          onTap: () =>
                                                              _handleRating(
                                                                  empId,
                                                                  starVal),
                                                          child:
                                                              AnimatedContainer(
                                                            duration:
                                                                const Duration(
                                                                    milliseconds:
                                                                        180),
                                                            padding:
                                                                const EdgeInsets
                                                                    .all(8),
                                                            decoration:
                                                                BoxDecoration(
                                                              color: selected
                                                                  ? const Color(
                                                                          0xFFFBBF24)
                                                                      .withOpacity(
                                                                          0.16)
                                                                  : inputFieldBg,
                                                              borderRadius:
                                                                  BorderRadius
                                                                      .circular(
                                                                          14),
                                                              border: Border.all(
                                                                color: selected
                                                                    ? const Color(
                                                                        0xFFFBBF24)
                                                                    : borderColor,
                                                              ),
                                                            ),
                                                            child: Icon(
                                                              selected
                                                                  ? Icons
                                                                      .star_rounded
                                                                  : Icons
                                                                      .star_outline_rounded,
                                                              size: 28,
                                                              color: selected
                                                                  ? const Color(
                                                                      0xFFF59E0B)
                                                                  : textColorSecondary
                                                                      .withOpacity(
                                                                          0.5),
                                                            ),
                                                          ),
                                                        );
                                                      }),
                                                    ),
                                                    const SizedBox(height: 14),

                                                    // Quick Suggestion Chips
                                                    Wrap(
                                                      spacing: 6,
                                                      runSpacing: 6,
                                                      children: _quickChips
                                                          .map((chip) {
                                                        return GestureDetector(
                                                          onTap: () =>
                                                              _appendQuickChip(
                                                                  empId, chip),
                                                          child: Container(
                                                            padding:
                                                                const EdgeInsets
                                                                    .symmetric(
                                                                    horizontal:
                                                                        10,
                                                                    vertical:
                                                                        5),
                                                            decoration:
                                                                BoxDecoration(
                                                              color:
                                                                  inputFieldBg,
                                                              borderRadius:
                                                                  BorderRadius
                                                                      .circular(
                                                                          12),
                                                              border: Border.all(
                                                                  color:
                                                                      borderColor),
                                                            ),
                                                            child: Text(
                                                              "+ $chip",
                                                              style: TextStyle(
                                                                fontSize: 10,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w800,
                                                                color:
                                                                    textColorSecondary,
                                                              ),
                                                            ),
                                                          ),
                                                        );
                                                      }).toList(),
                                                    ),
                                                    const SizedBox(height: 10),

                                                    // Comment Input (Controller-backed)
                                                    Container(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                          horizontal: 14,
                                                          vertical: 2),
                                                      decoration: BoxDecoration(
                                                        color: inputFieldBg,
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(16),
                                                        border: Border.all(
                                                            color: borderColor),
                                                      ),
                                                      child: TextField(
                                                        controller:
                                                            _commentCtrls[
                                                                empId],
                                                        onChanged: (val) =>
                                                            _handleComment(
                                                                empId, val),
                                                        maxLines: 2,
                                                        style: TextStyle(
                                                          fontSize: 12,
                                                          fontWeight:
                                                              FontWeight.w700,
                                                          color:
                                                              textColorPrimary,
                                                        ),
                                                        decoration:
                                                            InputDecoration(
                                                          hintText:
                                                              "Write optional comment or suggestion...",
                                                          hintStyle: TextStyle(
                                                            fontSize: 11,
                                                            fontWeight:
                                                                FontWeight.w600,
                                                            color:
                                                                textColorSecondary
                                                                    .withOpacity(
                                                                        0.75),
                                                          ),
                                                          border:
                                                              InputBorder.none,
                                                        ),
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              )
                                                  .animate()
                                                  .fadeIn(
                                                      delay: Duration(
                                                          milliseconds:
                                                              50 * idx))
                                                  .slideY(begin: 0.06);
                                            }),

                                            // Submit Button
                                            const SizedBox(height: 6),
                                            SizedBox(
                                              width: double.infinity,
                                              child: ElevatedButton.icon(
                                                onPressed: isSubmitting
                                                    ? null
                                                    : _handlePreSubmit,
                                                style: ElevatedButton.styleFrom(
                                                  backgroundColor: allRated
                                                      ? const Color(0xFF10B981)
                                                      : const Color(0xFF42A5F5),
                                                  foregroundColor: Colors.white,
                                                  padding: const EdgeInsets
                                                      .symmetric(vertical: 16),
                                                  elevation: 4,
                                                  shape: RoundedRectangleBorder(
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            22),
                                                  ),
                                                ),
                                                icon: isSubmitting
                                                    ? const SizedBox(
                                                        width: 16,
                                                        height: 16,
                                                        child:
                                                            CircularProgressIndicator(
                                                          color: Colors.white,
                                                          strokeWidth: 2.5,
                                                        ),
                                                      )
                                                    : const Icon(
                                                        Icons.send_rounded,
                                                        size: 18),
                                                label: Text(
                                                  isSubmitting
                                                      ? "SUBMITTING..."
                                                      : (allRated
                                                          ? "SUBMIT EVALUATION SECURELY"
                                                          : "RATE ALL TEACHERS ($ratedNow/${teachers.length})"),
                                                  style: const TextStyle(
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.w900,
                                                    letterSpacing: 1.3,
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ],
                                        ],
                                      ),
                            ],
                          ),
                        ),
                      ),

                      const SizedBox(height: 44),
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

  Widget _buildSubmittedCard(
    Color cardColor,
    Color inputBg,
    Color borderColor,
    Color textPrimary,
    Color textSecondary,
  ) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(30),
        border: Border.all(color: const Color(0xFF10B981), width: 2),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 12, offset: Offset(0, 5))
        ],
      ),
      child: Column(
        children: [
          Container(
            width: 66,
            height: 66,
            decoration: BoxDecoration(
              color: const Color(0xFF10B981).withOpacity(0.14),
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.check_circle_rounded,
                size: 36, color: Color(0xFF10B981)),
          ),
          const SizedBox(height: 16),
          Text(
            "FEEDBACK RECEIVED",
            style: TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w900,
              color: textPrimary,
              fontStyle: FontStyle.italic,
              letterSpacing: 1.4,
            ),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              color: inputBg,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: borderColor),
            ),
            child: Text(
              "Thank you for your response! Your anonymous ratings have been recorded securely for this session.",
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: textSecondary,
                height: 1.4,
              ),
            ),
          ),
        ],
      ),
    ).animate().fadeIn().scale(begin: const Offset(0.94, 0.94));
  }
}