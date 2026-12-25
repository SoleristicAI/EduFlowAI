import 'dart:convert';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:confetti/confetti.dart';

import '../../../core/theme/theme_provider.dart';
import '../../../core/network/api_client.dart';

// Resets on fresh app launch & changes on new user login
String? _lastFeeAlertSessionKey;
String? _cachedFeeUserKey;
Map<String, dynamic>? _cachedFeeSnapshot;
Future<void> Function()? studentHomeRefreshHandler;

class StudentHome extends ConsumerStatefulWidget {
  final String searchQuery;
  final Map<String, dynamic>? user;

  const StudentHome({super.key, required this.searchQuery, this.user});

  @override
  ConsumerState<StudentHome> createState() => _StudentHomeState();
}

class _StudentHomeState extends ConsumerState<StudentHome> {
  bool isExpanded = false;
  int unreadERPCount = 0;

  // --- BIRTHDAY ENGINE STATES ---
  bool isBirthday = false;
  String bdayWish = '';
  String bdayName = '';
  bool _bdayModalScheduled = false;
  late ConfettiController _confettiController;

  // --- PENDING FEES ALERT STATES ---
  bool _feeLoaded = false;
  double _academicDue = 0;
  double _transportDue = 0;
  double _totalDue = 0;
  int _pendingMonths = 0;
  bool _hasPendingVerification = false;

  final NumberFormat _inr = NumberFormat('#,##,##0');

  @override
  void initState() {
    super.initState();
    _confettiController =
        ConfettiController(duration: const Duration(seconds: 5));

    // 1. Instant sync hydrate from memory cache (zero flicker on module back)
    final String? memKey =
        (widget.user?['enrollmentNo'] ?? widget.user?['_id'])?.toString();
    if (_cachedFeeSnapshot != null &&
        (memKey == null || memKey == _cachedFeeUserKey)) {
      _applyFeeSnapshot(_cachedFeeSnapshot!, triggerSetState: false);
    }

    // 2. Register pull-to-refresh hook for parent scroll view
    studentHomeRefreshHandler = _handlePullRefresh;

    _fetchUnreadNoticesCount();
    _initAlerts();
  }

  @override
  void dispose() {
    if (studentHomeRefreshHandler == _handlePullRefresh) {
      studentHomeRefreshHandler = null;
    }
    _confettiController.dispose();
    super.dispose();
  }

  void _applyFeeSnapshot(Map<String, dynamic> data,
      {bool triggerSetState = true}) {
    void update() {
      _feeLoaded = true;
      _academicDue = ((data['academicDue'] ?? 0) as num).toDouble();
      _transportDue = ((data['transportDue'] ?? 0) as num).toDouble();
      _totalDue = ((data['totalDue'] ?? 0) as num).toDouble();
      _pendingMonths = ((data['pendingMonths'] ?? 0) as num).toInt();
      _hasPendingVerification = data['hasPendingVerification'] == true;
    }

    if (triggerSetState && mounted) {
      setState(update);
    } else {
      update();
    }
  }

  Future<void> _handlePullRefresh() async {
    await Future.wait([
      _fetchPendingFees(allowPopup: false),
      _fetchUnreadNoticesCount(),
    ]);
  }

  Future<void> _initAlerts() async {
    await _checkBirthday();
    await _fetchPendingFees(allowPopup: !_bdayModalScheduled);
  }

  // --- BIRTHDAY CHECKER ---
  Future<void> _checkBirthday() async {
    try {
      final response = await ApiClient.dio.get('/users/student/birthday-wish');

      if (response.data['isBirthday'] == true) {
        final prefs = await SharedPreferences.getInstance();
        final todayStr = DateTime.now().toIso8601String().split('T')[0];

        final enrollNo = widget.user?['enrollmentNo'] ?? 'unknown_student';
        final shownDate = prefs.getString('bday_shown_$enrollNo');

        if (mounted) {
          setState(() {
            isBirthday = true;
            bdayWish = response.data['wish'] ?? "Keep shining and growing!";
            bdayName = response.data['name'] ?? "Champion";
          });
        }

        if (shownDate != todayStr) {
          _bdayModalScheduled = true;
          Future.delayed(const Duration(milliseconds: 800), () async {
            if (mounted) {
              _showBirthdayDialog();
              await prefs.setString('bday_shown_$enrollNo', todayStr);
            }
          });
        }
      }
    } catch (e) {
      debugPrint("Birthday API Error: $e");
    }
  }

  // --- LIVE PENDING FEES CHECKER (ACADEMIC + TRANSPORT) ---
  Future<void> _fetchPendingFees({bool allowPopup = false}) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      bool hasTransport =
          widget.user?['schoolData']?['hasTransportFeature'] == true;
      String sessionUserKey =
          (widget.user?['enrollmentNo'] ?? widget.user?['_id'] ?? '')
              .toString();

      final userStr = prefs.getString('user');
      if (userStr != null) {
        final decoded = jsonDecode(userStr);
        if (!hasTransport) {
          hasTransport =
              decoded['schoolData']?['hasTransportFeature'] == true;
        }
        if (sessionUserKey.isEmpty) {
          sessionUserKey =
              (decoded['enrollmentNo'] ?? decoded['_id'] ?? 'student')
                  .toString();
        }
      }
      if (sessionUserKey.isEmpty) sessionUserKey = 'student';

      // Load saved cache immediately if memory cache wasn't hydrated yet
      if (!_feeLoaded) {
        final savedFeeStr = prefs.getString('student_fee_cache_$sessionUserKey');
        if (savedFeeStr != null) {
          try {
            final savedMap = Map<String, dynamic>.from(jsonDecode(savedFeeStr));
            _cachedFeeUserKey = sessionUserKey;
            _cachedFeeSnapshot = savedMap;
            _applyFeeSnapshot(savedMap);
          } catch (_) {}
        }
      }

      final acadRes = await ApiClient.dio.get('/fees/student-summary');
      final Map<String, dynamic> acadData =
          acadRes.data is Map ? Map<String, dynamic>.from(acadRes.data) : {};

      Map<String, dynamic> transData = {};
      if (hasTransport) {
        try {
          final transRes = await ApiClient.dio.get('/fees/transport-summary');
          if (transRes.data is Map) {
            transData = Map<String, dynamic>.from(transRes.data);
          }
        } catch (_) {}
      }

      final double academicDue =
          ((acadData['grandTotal'] ?? 0) as num).toDouble().clamp(0, double.infinity);
      final double transportDue = hasTransport
          ? ((transData['grandTotal'] ?? 0) as num)
              .toDouble()
              .clamp(0, double.infinity)
          : 0;
      final double totalDue = academicDue + transportDue;

int pendingMonths = 0;
      if (acadData['monthlyBreakdown'] is List) {
        pendingMonths = (acadData['monthlyBreakdown'] as List)
            .where((m) => m is Map && ((m['pending'] ?? 0) as num) > 0)
            .length;
      } else {
        pendingMonths = ((acadData['pendingMonthsCount'] ?? 0) as num).toInt();
      }

      final bool hasPendingVerification =
          acadData['pendingSignal'] != null ||
              transData['pendingSignal'] != null;

      final Map<String, dynamic> snapshot = {
        'academicDue': academicDue,
        'transportDue': transportDue,
        'totalDue': totalDue,
        'pendingMonths': pendingMonths,
        'hasPendingVerification': hasPendingVerification,
      };

      _cachedFeeUserKey = sessionUserKey;
      _cachedFeeSnapshot = snapshot;
      await prefs.setString(
        'student_fee_cache_$sessionUserKey',
        jsonEncode(snapshot),
      );

      if (!mounted) return;
      _applyFeeSnapshot(snapshot);

      if (allowPopup &&
          totalDue > 0 &&
          _lastFeeAlertSessionKey != sessionUserKey) {
        _lastFeeAlertSessionKey = sessionUserKey;
        Future.delayed(const Duration(milliseconds: 700), () {
          if (mounted) _showFeeAlertDialog();
        });
      }
    } catch (e) {
      debugPrint("Pending Fees Home Check Error: $e");
    }
  }

  String get _feeTargetPath =>
      (_academicDue <= 0 && _transportDue > 0)
          ? '/student/transport-fees'
          : '/student/fees';

  // --- FULL-SCREEN BLUR FEE REMINDER DIALOG ---
  void _showFeeAlertDialog() {
    final bool isDarkMode = ref.read(themeProvider) == ThemeMode.dark;
    final Color cardBg = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color subBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    showGeneralDialog(
      context: context,
      useRootNavigator: true,
      barrierDismissible: true,
      barrierLabel: 'FeeReminderAlert',
      barrierColor: Colors.transparent,
      transitionDuration: const Duration(milliseconds: 300),
      pageBuilder: (dialogContext, _, __) {
        return Scaffold(
          backgroundColor: Colors.transparent,
          body: Stack(
            children: [
              // Blurs everything behind including Navbar & BottomNav
              Positioned.fill(
                child: GestureDetector(
                  onTap: () => Navigator.pop(dialogContext),
                  child: BackdropFilter(
                    filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
                    child: Container(
                      color: Colors.black.withValues(alpha: 0.55),
                    ),
                  ),
                ),
              ),
              Center(
                child: Container(
                  width: MediaQuery.of(context).size.width * 0.86,
                  constraints: const BoxConstraints(maxWidth: 380),
                  clipBehavior: Clip.hardEdge,
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(32),
                    border: Border.all(
                      color: const Color(0xFFF43F5E).withValues(alpha: 0.25),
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
                      // Top Rose Header
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(22),
                        decoration: const BoxDecoration(
                          gradient: LinearGradient(
                            colors: [Color(0xFFF43F5E), Color(0xFFE11D48)],
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.2),
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: const Icon(
                                    Icons.credit_card_rounded,
                                    color: Colors.white,
                                    size: 22,
                                  ),
                                ),
                                GestureDetector(
                                  onTap: () => Navigator.pop(dialogContext),
                                  child: Container(
                                    padding: const EdgeInsets.all(7),
                                    decoration: BoxDecoration(
                                      color:
                                          Colors.white.withValues(alpha: 0.2),
                                      shape: BoxShape.circle,
                                    ),
                                    child: const Icon(
                                      Icons.close,
                                      color: Colors.white,
                                      size: 16,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 14),
                            const Text(
                              "FEE PAYMENT REMINDER",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: Colors.white70,
                                letterSpacing: 1.4,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              "₹${_inr.format(_totalDue)}",
                              style: const TextStyle(
                                fontSize: 32,
                                fontWeight: FontWeight.w900,
                                color: Colors.white,
                                letterSpacing: -0.5,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _pendingMonths > 0
                                  ? "Pending fee balance ($_pendingMonths month${_pendingMonths > 1 ? 's' : ''} due)"
                                  : "Pending fee balance on your student account",
                              style: const TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: Colors.white70,
                              ),
                            ),
                          ],
                        ),
                      ),

                      // Body Breakdown + Actions
                      Padding(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          children: [
                            if (_academicDue > 0 && _transportDue > 0) ...[
                              Container(
                                padding: const EdgeInsets.all(14),
                                decoration: BoxDecoration(
                                  color: subBg,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(color: borderColor),
                                ),
                                child: Column(
                                  children: [
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text(
                                          "Academic Fees",
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                            color: textSecondary,
                                          ),
                                        ),
                                        Text(
                                          "₹${_inr.format(_academicDue)}",
                                          style: TextStyle(
                                            fontSize: 12.5,
                                            fontWeight: FontWeight.w900,
                                            color: textPrimary,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text(
                                          "Transport / Bus Fees",
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                            color: textSecondary,
                                          ),
                                        ),
                                        Text(
                                          "₹${_inr.format(_transportDue)}",
                                          style: TextStyle(
                                            fontSize: 12.5,
                                            fontWeight: FontWeight.w900,
                                            color: textPrimary,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 12),
                            ],
                            if (_hasPendingVerification) ...[
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(11),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFF59E0B)
                                      .withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: const Color(0xFFF59E0B)
                                        .withValues(alpha: 0.4),
                                  ),
                                ),
                                child: const Text(
                                  "A payment proof is already awaiting Finance approval.",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFFD97706),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 12),
                            ],
                            GestureDetector(
                              onTap: () async {
                                Navigator.pop(dialogContext);
                                await context.push(_feeTargetPath);
                                if (mounted) {
                                  _fetchPendingFees(allowPopup: false);
                                }
                              },
                              child: Container(
                                width: double.infinity,
                                padding:
                                    const EdgeInsets.symmetric(vertical: 14),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF42A5F5),
                                  borderRadius: BorderRadius.circular(16),
                                ),
                                child: const Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Text(
                                      "GO TO FEES & PAY NOW",
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w900,
                                        color: Colors.white,
                                        letterSpacing: 0.6,
                                      ),
                                    ),
                                    SizedBox(width: 6),
                                    Icon(Icons.arrow_forward_rounded,
                                        color: Colors.white, size: 16),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(height: 10),
                            GestureDetector(
                              onTap: () => Navigator.pop(dialogContext),
                              child: Container(
                                width: double.infinity,
                                padding:
                                    const EdgeInsets.symmetric(vertical: 12),
                                decoration: BoxDecoration(
                                  color: subBg,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(color: borderColor),
                                ),
                                child: Text(
                                  "SKIP FOR NOW",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    color: textSecondary,
                                    letterSpacing: 0.6,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                )
                    .animate()
                    .scale(duration: 260.ms, curve: Curves.easeOutBack)
                    .fadeIn(),
              ),
            ],
          ),
        );
      },
    );
  }

  // --- BIRTHDAY DIALOG TRIGGER ---
  void _showBirthdayDialog() {
    final isDarkMode = ref.read(themeProvider) == ThemeMode.dark;
    showGeneralDialog(
      context: context,
      useRootNavigator: true,
      barrierDismissible: false,
      barrierColor: Colors.transparent,
      transitionDuration: const Duration(milliseconds: 500),
      pageBuilder: (context, animation, secondaryAnimation) {
        return BirthdayModalOverlay(
          bdayName: bdayName,
          bdayWish: bdayWish,
          confettiController: _confettiController,
          isDarkMode: isDarkMode,
        );
      },
    );
  }

  // --- UNREAD NOTICES COUNT ---
  Future<void> _fetchUnreadNoticesCount() async {
    try {
      final response = await ApiClient.dio.get('/fee-notices/view');
      final fetchedNotices = (response.data['notices'] as List<dynamic>?) ?? [];

      if (fetchedNotices.isNotEmpty) {
        final prefs = await SharedPreferences.getInstance();
        List<String> readIds =
            prefs.getStringList('read_erp_notices_mobile') ?? [];

        int unreadCount = fetchedNotices
            .where((n) => !readIds.contains(n['_id'].toString()))
            .length;

        if (mounted) {
          setState(() {
            unreadERPCount = unreadCount;
          });
        }
      }
    } catch (e) {
      debugPrint("Unread count fetch error: $e");
    }
  }

  // --- DATA MODELS ---
  final topRowModules = [
    {
      'title': 'Attendance',
      'icon': Icons.calendar_month,
      'path': '/attendance',
      'bg': 0xFFFFEBEE,
      'iconBg': 0xFFFFCDD2,
      'iconColor': 0xFFE53935,
      'darkBg': 0xFF4C0519,
      'darkIconBg': 0xFF881337,
      'darkIconColor': 0xFFFDA4AF,
    },
    {
      'title': 'TimeTable',
      'icon': Icons.access_time,
      'path': '/timetable',
      'bg': 0xFFE8EAF6,
      'iconBg': 0xFFC5CAE9,
      'iconColor': 0xFF3F51B5,
      'darkBg': 0xFF172554,
      'darkIconBg': 0xFF1E3A8A,
      'darkIconColor': 0xFF93C5FD,
    },
  ];

  final bottomRowModules = [
    {
      'title': 'Fees',
      'icon': Icons.credit_card,
      'path': '/student/fees',
      'bg': 0xFFE0F2F1,
      'iconBg': 0xFFB2DFDB,
      'iconColor': 0xFF00897B,
      'darkBg': 0xFF064E3B,
      'darkIconBg': 0xFF047857,
      'darkIconColor': 0xFF6EE7B7,
    },
    {
      'title': 'Class Diary',
      'icon': Icons.menu_book,
      'path': '/class-diary',
      'bg': 0xFFE3F2FD,
      'iconBg': 0xFFBBDEFB,
      'iconColor': 0xFF1E88E5,
      'darkBg': 0xFF0C4A6E,
      'darkIconBg': 0xFF0369A1,
      'darkIconColor': 0xFF7DD3FC,
    },
    {
      'title': 'Notices',
      'icon': Icons.campaign,
      'path': '/notice-feed',
      'bg': 0xFFFFF3E0,
      'iconBg': 0xFFFFE0B2,
      'iconColor': 0xFFFB8C00,
      'darkBg': 0xFF451A03,
      'darkIconBg': 0xFF78350F,
      'darkIconColor': 0xFFFDBA74,
    },
  ];

  final subModules = [
    {'title': 'Assignment', 'icon': Icons.assignment, 'path': '/assignments'},
    {'title': 'ERP Notices', 'icon': Icons.notifications, 'path': '/erp-notices'},
    {'title': 'Performance', 'icon': Icons.trending_up, 'path': '/performance'},
    {'title': 'Mentorship', 'icon': Icons.people, 'path': '/mentors'},
    {'title': 'Calender', 'icon': Icons.calendar_month, 'path': '/holidays'},
    {'title': 'Leave Request', 'icon': Icons.list_alt, 'path': '/leave'},
    {'title': 'My Subjects', 'icon': Icons.menu_book, 'path': '/my-subjects'},
    {'title': 'Live Class', 'icon': Icons.videocam, 'path': '/live-classes'},
  ];

  final extraModules = [
    {'title': 'Bus Tracker', 'icon': Icons.directions_bus, 'path': '/transport'},
    {'title': 'Library', 'icon': Icons.book, 'path': '/library'},
    {'title': 'Feedback', 'icon': Icons.message, 'path': '/feedback'},
  ];

  final examModules = [
    {
      'title': 'Syllabus',
      'icon': Icons.menu_book,
      'path': '/syllabus',
      'bg': 0xFFE0F7FA,
      'iconBg': 0xFFB2EBF2,
      'iconColor': 0xFF0097A7,
      'darkBg': 0xFF164E63,
      'darkIconBg': 0xFF0891B2,
      'darkIconColor': 0xFF67E8F9,
    },
    {
      'title': 'Date Sheet',
      'icon': Icons.calendar_month,
      'path': '/exam-datesheet',
      'bg': 0xFFFFF4E5,
      'iconBg': 0xFFFFE0B2,
      'iconColor': 0xFFFB8C00,
      'darkBg': 0xFF451A03,
      'darkIconBg': 0xFF78350F,
      'darkIconColor': 0xFFFDBA74,
    },
    {
      'title': 'Admit Card',
      'icon': Icons.fact_check,
      'path': '/admit-card',
      'bg': 0xFFE3F2FD,
      'iconBg': 0xFFBBDEFB,
      'iconColor': 0xFF1E88E5,
      'darkBg': 0xFF0C4A6E,
      'darkIconBg': 0xFF0369A1,
      'darkIconColor': 0xFF7DD3FC,
    },
    {
      'title': 'Results',
      'icon': Icons.bar_chart,
      'path': '/exam-results',
      'bg': 0xFFE8F5E9,
      'iconBg': 0xFFC8E6C9,
      'iconColor': 0xFF43A047,
      'darkBg': 0xFF064E3B,
      'darkIconBg': 0xFF047857,
      'darkIconColor': 0xFF6EE7B7,
    },
  ];

  DateTime? _lastPressedAt;

  @override
  Widget build(BuildContext context) {
    final query = widget.searchQuery.toLowerCase();
    final filteredSub = subModules
        .where((m) => (m['title'] as String).toLowerCase().contains(query))
        .toList();
    final filteredExtra = extraModules
        .where((m) => (m['title'] as String).toLowerCase().contains(query))
        .toList();
    final noResults = filteredSub.isEmpty && filteredExtra.isEmpty;

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color baseBgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color bdayBgColor =
        isDarkMode ? const Color(0xFF4C0519) : const Color(0xFFFFF1F2);
    final Color bgColor = isBirthday ? bdayBgColor : baseBgColor;
    final Color cardColor =
        isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF475569);
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFF1F5F9);
    final Color subModuleBg =
        isDarkMode ? const Color(0xFF0C4A6E) : const Color(0xFFE3F2FD);
    final Color subModuleIconBg =
        isDarkMode ? const Color(0xFF0C4A6E) : Colors.blue.shade50;
    final Color subModuleIconColor =
        isDarkMode ? const Color(0xFF7DD3FC) : const Color(0xFF2196F3);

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
                  borderRadius: BorderRadius.circular(28)),
              content: Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 22, vertical: 16),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.36),
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(
                      color: Colors.white.withValues(alpha: 0.18), width: 1.2),
                  boxShadow: [
                    BoxShadow(
                        color: Colors.white.withValues(alpha: 0.04),
                        blurRadius: 25,
                        spreadRadius: 2),
                  ],
                ),
                child: const Text(
                  "Press BACK again to EXIT app",
                  textAlign: TextAlign.center,
                  style: TextStyle(
                      fontWeight: FontWeight.w900,
                      fontStyle: FontStyle.italic,
                      color: Color(0xFFE2E8F0),
                      fontSize: 10,
                      letterSpacing: 0.5),
                ),
              ),
            ),
          );
        } else {
          SystemNavigator.pop();
        }
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 1000),
        color: bgColor,
        child: Padding(
          padding: const EdgeInsets.only(top: 15, left: 20, right: 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // --- COMPACT PENDING FEES CARD (ONLY WHILE FEES DUE) ---
              if (_feeLoaded && _totalDue > 0) ...[
                GestureDetector(
                  onTap: () async {
                    await context.push(_feeTargetPath);
                    if (mounted) _fetchPendingFees(allowPopup: false);
                  },
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                        horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        colors: isDarkMode
                            ? [
                                const Color(0xFF4C0519),
                                const Color(0xFF1E293B),
                              ]
                            : [
                                const Color(0xFFFFF1F2),
                                Colors.white,
                              ],
                        begin: Alignment.centerLeft,
                        end: Alignment.centerRight,
                      ),
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(
                        color: isDarkMode
                            ? const Color(0xFF9F1239)
                            : const Color(0xFFFECDD3),
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.04),
                          blurRadius: 10,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(9),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF43F5E),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(
                            Icons.error_outline_rounded,
                            color: Colors.white,
                            size: 18,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  const Text(
                                    "FEES PENDING",
                                    style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFFF43F5E),
                                      letterSpacing: 0.9,
                                    ),
                                  ),
                                  if (_hasPendingVerification) ...[
                                    const SizedBox(width: 6),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 6, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFF59E0B)
                                            .withValues(alpha: 0.18),
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: const Text(
                                        "IN REVIEW",
                                        style: TextStyle(
                                          fontSize: 8,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFFD97706),
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                              const SizedBox(height: 2),
                              Text.rich(
                                TextSpan(
                                  children: [
                                    TextSpan(
                                      text: "₹${_inr.format(_totalDue)} ",
                                      style: TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w900,
                                        color: textColorPrimary,
                                      ),
                                    ),
                                    TextSpan(
                                      text: _pendingMonths > 0
                                          ? "($_pendingMonths month${_pendingMonths > 1 ? 's' : ''} due)"
                                          : (_academicDue > 0 &&
                                                  _transportDue > 0)
                                              ? "(Academic + Bus)"
                                              : _transportDue > 0
                                                  ? "(Transport due)"
                                                  : "due now",
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                        color: textColorSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 11, vertical: 7),
                          decoration: BoxDecoration(
                            color: const Color(0xFFE11D48),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                "PAY",
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                ),
                              ),
                              SizedBox(width: 3),
                              Icon(Icons.arrow_forward_rounded,
                                  size: 13, color: Colors.white),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
              ],

              // --- 1. TOP ROW MODULES (2x1) ---
              Row(
                children: topRowModules
                    .map((m) => Expanded(
                          child: Padding(
                            padding: EdgeInsets.only(
                                right: m == topRowModules.first ? 10 : 0,
                                left: m == topRowModules.last ? 10 : 0),
                            child: _buildLargeModuleCard(m, isDarkMode),
                          ),
                        ))
                    .toList(),
              ).animate().fadeIn(duration: 400.ms).slideY(begin: 0.1),

              const SizedBox(height: 12),

              // --- 2. BOTTOM ROW MODULES (3x1) ---
              Row(
                children: bottomRowModules
                    .map((m) => Expanded(
                          child: Padding(
                            padding: EdgeInsets.only(
                              right: m == bottomRowModules.last ? 0 : 8,
                              left: m == bottomRowModules.first ? 0 : 8,
                            ),
                            child: _buildSmallModuleCard(m, isDarkMode),
                          ),
                        ))
                    .toList(),
              )
                  .animate()
                  .fadeIn(delay: 100.ms, duration: 400.ms)
                  .slideY(begin: 0.1),

              const SizedBox(height: 20),

              // --- 3. SUB MODULES & SEARCH RESULTS ---
              AnimatedContainer(
                duration: const Duration(milliseconds: 400),
                width: double.infinity,
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 15),
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(40),
                  border: Border.all(color: borderColor),
                  boxShadow: [
                    BoxShadow(
                        color: Colors.black.withValues(alpha: 0.02),
                        blurRadius: 10,
                        offset: const Offset(0, 5))
                  ],
                ),
                child: noResults
                    ? _buildNoResults()
                    : Column(
                        children: [
                          GridView.builder(
                            physics: const NeverScrollableScrollPhysics(),
                            shrinkWrap: true,
                            padding: EdgeInsets.zero,
                            gridDelegate:
                                const SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: 4,
                              childAspectRatio: 0.8,
                              crossAxisSpacing: 2,
                              mainAxisSpacing: 5,
                            ),
                            itemCount: filteredSub.length,
                            itemBuilder: (context, i) => _buildSubModuleItem(
                                filteredSub[i],
                                textColorSecondary,
                                subModuleBg,
                                subModuleIconBg,
                                subModuleIconColor),
                          ),
                          AnimatedSize(
                            duration: const Duration(milliseconds: 300),
                            curve: Curves.easeInOut,
                            child: (isExpanded || widget.searchQuery.isNotEmpty)
                                ? GridView.builder(
                                    physics:
                                        const NeverScrollableScrollPhysics(),
                                    shrinkWrap: true,
                                    padding: const EdgeInsets.only(top: 5),
                                    gridDelegate:
                                        const SliverGridDelegateWithFixedCrossAxisCount(
                                      crossAxisCount: 4,
                                      childAspectRatio: 0.8,
                                      crossAxisSpacing: 2,
                                      mainAxisSpacing: 5,
                                    ),
                                    itemCount: filteredExtra.length,
                                    itemBuilder: (context, i) =>
                                        _buildSubModuleItem(
                                            filteredExtra[i],
                                            textColorSecondary,
                                            subModuleBg,
                                            subModuleIconBg,
                                            subModuleIconColor),
                                  ).animate().fadeIn()
                                : const SizedBox.shrink(),
                          ),
                          if (widget.searchQuery.isEmpty) ...[
                            const SizedBox(height: 5),
                            GestureDetector(
                              onTap: () =>
                                  setState(() => isExpanded = !isExpanded),
                              child: Container(
                                padding: const EdgeInsets.all(2),
                                decoration: BoxDecoration(
                                  color: isDarkMode
                                      ? const Color(0xFF0F172A)
                                      : const Color(0xFFF8FAFC),
                                  shape: BoxShape.circle,
                                  border: Border.all(color: borderColor),
                                ),
                                child: Icon(
                                    isExpanded
                                        ? Icons.keyboard_arrow_up
                                        : Icons.keyboard_arrow_down,
                                    color: const Color(0xFF94A3B8),
                                    size: 20),
                              ),
                            ),
                          ]
                        ],
                      ),
              )
                  .animate()
                  .fadeIn(delay: 200.ms, duration: 400.ms)
                  .slideY(begin: 0.1),

              const SizedBox(height: 20),

              // --- 4. EXAMINATION HUB ---
              AnimatedContainer(
                duration: const Duration(milliseconds: 400),
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(40),
                  border: Border.all(color: borderColor),
                  boxShadow: [
                    BoxShadow(
                        color: Colors.black.withValues(alpha: 0.03),
                        blurRadius: 15,
                        offset: const Offset(0, 5))
                  ],
                ),
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text("Examination Hub",
                            style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w900,
                                color: textColorPrimary,
                                fontStyle: FontStyle.italic)),
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: isDarkMode
                                ? const Color(0xFF3B0764)
                                : Colors.white,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                                color: isDarkMode
                                    ? const Color(0xFF581C87)
                                    : const Color(0xFFF1F5F9)),
                            boxShadow: [
                              BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.02),
                                  blurRadius: 5)
                            ],
                          ),
                          child: Icon(Icons.school,
                              color: isDarkMode
                                  ? const Color(0xFFD8B4FE)
                                  : const Color(0xFF7E57C2),
                              size: 22),
                        ),
                      ],
                    ),
                    const SizedBox(height: 15),
                    GridView.builder(
                      physics: const NeverScrollableScrollPhysics(),
                      shrinkWrap: true,
                      padding: EdgeInsets.zero,
                      gridDelegate:
                          const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 2,
                        childAspectRatio: 2.8,
                        crossAxisSpacing: 12,
                        mainAxisSpacing: 12,
                      ),
                      itemCount: examModules.length,
                      itemBuilder: (context, i) =>
                          _buildExamModuleCard(examModules[i], isDarkMode),
                    ),
                  ],
                ),
              )
                  .animate()
                  .fadeIn(delay: 300.ms, duration: 400.ms)
                  .slideY(begin: 0.1),

              const SizedBox(height: 140),
            ],
          ),
        ),
      ),
    );
  }

  // ==========================================================
  // WIDGET BUILDERS (Adapted for Dark Mode)
  // ==========================================================

  Widget _buildLargeModuleCard(Map<String, dynamic> m, bool isDarkMode) {
    Color bgColor = isDarkMode ? Color(m['darkBg']) : Color(m['bg']);
    Color iconBg = isDarkMode ? Color(m['darkIconBg']) : Color(m['iconBg']);
    Color iconColor =
        isDarkMode ? Color(m['darkIconColor']) : Color(m['iconColor']);
    Color textColor =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);

    return GestureDetector(
      onTap: () => context.go(m['path']),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        height: 120,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(40),
          border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
          boxShadow: [
            BoxShadow(
                color: Colors.black.withValues(alpha: 0.02), blurRadius: 5)
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              m['title'],
              style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w900,
                  color: textColor,
                  fontStyle: FontStyle.italic,
                  height: 1.1),
            ),
            Align(
              alignment: Alignment.bottomRight,
              child: Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                    color: iconBg, borderRadius: BorderRadius.circular(20)),
                child: Icon(m['icon'], color: iconColor, size: 28),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSmallModuleCard(Map<String, dynamic> m, bool isDarkMode) {
    Color bgColor = isDarkMode ? Color(m['darkBg']) : Color(m['bg']);
    Color iconBg = isDarkMode ? Color(m['darkIconBg']) : Color(m['iconBg']);
    Color iconColor =
        isDarkMode ? Color(m['darkIconColor']) : Color(m['iconColor']);
    Color textColor =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);

    final bool isFeesTile = m['path'] == '/student/fees';

    return GestureDetector(
      onTap: () async {
        if (isFeesTile) {
          await context.push(m['path']);
          if (mounted) _fetchPendingFees(allowPopup: false);
        } else {
          context.go(m['path']);
        }
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        height: 100,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(30),
          border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
          boxShadow: [
            BoxShadow(
                color: Colors.black.withValues(alpha: 0.02), blurRadius: 5)
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              m['title'],
              style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w900,
                  color: textColor,
                  fontStyle: FontStyle.italic,
                  height: 1.1),
            ),
            Align(
              alignment: Alignment.bottomRight,
              child: Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                    color: iconBg, borderRadius: BorderRadius.circular(15)),
                child: Icon(m['icon'], color: iconColor, size: 20),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSubModuleItem(Map<String, dynamic> sm, Color textColor, Color bg,
      Color border, Color iconColor) {
    String formattedTitle = (sm['title'] as String).replaceFirst(' ', '\n');
    bool isErpNotices = sm['title'] == 'ERP Notices';

    return GestureDetector(
      onTap: () async {
        await context.push(sm['path']);
        if (isErpNotices) {
          _fetchUnreadNoticesCount();
        }
      },
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Stack(
            clipBehavior: Clip.none,
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 400),
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: bg,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: border),
                ),
                child: Icon(sm['icon'], color: iconColor, size: 20),
              ),
              if (isErpNotices && unreadERPCount > 0)
                Positioned(
                  top: -4,
                  right: -4,
                  child: Container(
                    padding: const EdgeInsets.all(5),
                    decoration: const BoxDecoration(
                      color: Colors.red,
                      shape: BoxShape.circle,
                    ),
                    constraints: const BoxConstraints(
                      minWidth: 18,
                      minHeight: 18,
                    ),
                    child: Text(
                      '$unreadERPCount',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 9,
                        fontWeight: FontWeight.w900,
                      ),
                      textAlign: TextAlign.center,
                    ),
                  )
                      .animate(onPlay: (c) => c.repeat(reverse: true))
                      .scale(
                          begin: const Offset(1, 1),
                          end: const Offset(1.15, 1.15),
                          duration: 600.ms),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Expanded(
            child: Text(
              formattedTitle,
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.visible,
              style: TextStyle(
                fontSize: 9,
                fontWeight: FontWeight.w900,
                color: textColor,
                height: 1.1,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildExamModuleCard(Map<String, dynamic> m, bool isDarkMode) {
    Color bgColor = isDarkMode ? Color(m['darkBg']) : Color(m['bg']);
    Color iconBg = isDarkMode ? Color(m['darkIconBg']) : Color(m['iconBg']);
    Color iconColor =
        isDarkMode ? Color(m['darkIconColor']) : Color(m['iconColor']);
    Color textColor =
        isDarkMode ? const Color(0xFFCBD5E1) : const Color(0xFF334155);

    return GestureDetector(
      onTap: () => context.go(m['path']),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(25),
          border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Expanded(
              child: Text(
                m['title'],
                style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    color: textColor,
                    fontStyle: FontStyle.italic),
              ),
            ),
            Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                  color: iconBg, borderRadius: BorderRadius.circular(15)),
              child: Icon(m['icon'], color: iconColor, size: 16),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNoResults() {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 40),
      child: Column(
        children: [
          const Icon(Icons.smart_toy, size: 48, color: Color(0xFFE2E8F0))
              .animate(onPlay: (c) => c.repeat(reverse: true))
              .slideY(begin: -0.2, end: 0.2, duration: 1.seconds),
          const SizedBox(height: 15),
          const Text(
            "NO MODULE FOUND...",
            style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.bold,
                color: Color(0xFF94A3B8),
                fontStyle: FontStyle.italic,
                letterSpacing: 2),
          ),
        ],
      ),
    );
  }
}

// =========================================================
// BIRTHDAY DIALOG OVERLAY
// =========================================================
class BirthdayModalOverlay extends StatefulWidget {
  final String bdayName;
  final String bdayWish;
  final ConfettiController confettiController;
  final bool isDarkMode;

  const BirthdayModalOverlay({
    super.key,
    required this.bdayName,
    required this.bdayWish,
    required this.confettiController,
    required this.isDarkMode,
  });

  @override
  State<BirthdayModalOverlay> createState() => _BirthdayModalOverlayState();
}

class _BirthdayModalOverlayState extends State<BirthdayModalOverlay> {
  int bdayPhase = 0;

  @override
  void initState() {
    super.initState();
    widget.confettiController.play();
    Future.delayed(const Duration(seconds: 4), () {
      if (mounted) setState(() => bdayPhase = 1);
    });
  }

  void _handleThankYou() {
    setState(() => bdayPhase = 2);
    Future.delayed(const Duration(seconds: 3), () {
      if (mounted) Navigator.pop(context);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Stack(
        children: [
          Positioned.fill(
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
              child: Container(
                color: widget.isDarkMode
                    ? Colors.black.withValues(alpha: 0.6)
                    : Colors.white.withValues(alpha: 0.6),
              ),
            ).animate().fadeIn(duration: 1.seconds),
          ),
          if (bdayPhase < 2)
            Align(
              alignment: Alignment.topCenter,
              child: ConfettiWidget(
                confettiController: widget.confettiController,
                blastDirectionality: BlastDirectionality.explosive,
                shouldLoop: false,
                colors: const [
                  Colors.pinkAccent,
                  Colors.orangeAccent,
                  Colors.purpleAccent,
                  Colors.blueAccent
                ],
              ),
            ),
          Center(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 800),
              switchInCurve: Curves.easeOutBack,
              switchOutCurve: Curves.easeInBack,
              transitionBuilder: (child, animation) => FadeTransition(
                opacity: animation,
                child: ScaleTransition(scale: animation, child: child),
              ),
              child: _buildBdayPhaseContent(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBdayPhaseContent() {
    if (bdayPhase == 0) {
      return Column(
        key: const ValueKey('phase0'),
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text("Hey ${widget.bdayName},",
              style: const TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.w900,
                  color: Colors.pinkAccent,
                  letterSpacing: 3)),
          const SizedBox(height: 10),
          const Text("Happy\nBirthday! 🎉",
              textAlign: TextAlign.center,
              style: TextStyle(
                  fontSize: 55,
                  fontWeight: FontWeight.w900,
                  color: Colors.orangeAccent,
                  fontStyle: FontStyle.italic,
                  height: 1.1)),
        ],
      );
    } else if (bdayPhase == 1) {
      return Container(
        key: const ValueKey('phase1'),
        width: MediaQuery.of(context).size.width * 0.85,
        padding: const EdgeInsets.all(30),
        decoration: BoxDecoration(
          color: widget.isDarkMode
              ? const Color(0xFF1E293B).withValues(alpha: 0.85)
              : Colors.white.withValues(alpha: 0.85),
          borderRadius: BorderRadius.circular(40),
          border:
              Border.all(color: Colors.white.withValues(alpha: 0.3), width: 2),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.cake, size: 60, color: Colors.pinkAccent)
                .animate(onPlay: (c) => c.repeat(reverse: true))
                .scale(
                    begin: const Offset(1, 1),
                    end: const Offset(1.1, 1.1),
                    duration: 800.ms),
            const SizedBox(height: 20),
            Text('"${widget.bdayWish}"',
                textAlign: TextAlign.center,
                style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w900,
                    color: widget.isDarkMode ? Colors.white : Colors.black87,
                    fontStyle: FontStyle.italic)),
            const SizedBox(height: 30),
            ElevatedButton(
              onPressed: _handleThankYou,
              style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.pinkAccent,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 40, vertical: 15),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(30))),
              child: const Text("THANK YOU ❤️",
                  style: TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 2)),
            )
          ],
        ),
      );
    } else {
      return Column(
        key: const ValueKey('phase2'),
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text("Welcome back!",
              style: TextStyle(
                  fontSize: 35,
                  fontWeight: FontWeight.w900,
                  color: widget.isDarkMode ? Colors.white : Colors.black87,
                  fontStyle: FontStyle.italic)),
          const Text("Enjoy your special day... ✨",
              style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w900,
                  color: Colors.pinkAccent)),
        ],
      );
    }
  }
}