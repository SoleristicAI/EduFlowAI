import 'dart:convert';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../core/constants/app_config.dart';

class BottomNav extends ConsumerStatefulWidget {
  const BottomNav({super.key});

  @override
  ConsumerState<BottomNav> createState() => _BottomNavState();
}

class _BottomNavState extends ConsumerState<BottomNav> {
  Map<String, dynamic>? user;
  String currentRoute = '/';

  @override
  void initState() {
    super.initState();
    _loadUser();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    currentRoute = GoRouterState.of(context).uri.toString();
  }

  Future<void> _loadUser() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null && mounted) {
      setState(() => user = jsonDecode(userStr));
    }
  }

  String _homePathForRole(String role) {
    switch (role) {
      case 'superadmin':
        return '/superadmin/dashboard';
      case 'finance':
        return '/finance/dashboard';
      case 'teacher':
        return '/teacher/home';
      case 'coordinator':
        return '/coordinator/dashboard';
      case 'transport_incharge':
        return '/transporter/dashboard';
      case 'driver':
        return '/driver/home';
      case 'librarian':
        return '/librarian/dashboard';
      default:
        return '/';
    }
  }

  bool _isStaffScannerRole(String role) {
    return const {
      'teacher',
      'coordinator',
      'finance',
      'transport_incharge',
      'driver',
      'librarian',
      'staff',
    }.contains(role);
  }

  void _showSchoolModal(BuildContext context, bool isDarkMode) {
    final schoolData = user?['schoolData'] ?? {};
    final schoolName = schoolData['schoolName'] ?? "EduFlowAI Institution";
    final schoolAddress = schoolData['address'] ?? "Digital Campus, Sector 42";
    final schoolContact =
        schoolData['adminDetails']?['mobile'] ?? "+91 98765-43210";

    final studentName = user?['name'] ?? "Student Name";
    String? avatarUrl;
    if (user?['avatar'] != null) {
      avatarUrl = AppConfig.getAbsoluteUrl(user!['avatar']);
    }

    final Color modalBg = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : Colors.grey.shade400;
    final Color iconBg =
        isDarkMode ? const Color(0xFF334155) : Colors.grey.shade100;
    final Color iconColor = isDarkMode ? const Color(0xFF94A3B8) : Colors.grey;
    final Color watermarkText = isDarkMode
        ? const Color(0xFF334155)
        : const Color(0xFF1E293B).withValues(alpha: 0.2);

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Dismiss',
      transitionDuration: const Duration(milliseconds: 400),
      pageBuilder: (context, animation, secondaryAnimation) {
        return Scaffold(
          backgroundColor: Colors.transparent,
          body: Stack(
            children: [
              GestureDetector(
                onTap: () => Navigator.pop(context),
                child: TweenAnimationBuilder(
                  tween: Tween<double>(begin: 0, end: 1),
                  duration: const Duration(milliseconds: 300),
                  builder: (context, val, child) {
                    return BackdropFilter(
                      filter:
                          ImageFilter.blur(sigmaX: 20 * val, sigmaY: 20 * val),
                      child: Container(
                        color: const Color(0xFF020617)
                            .withValues(alpha: 0.85 * val),
                      ),
                    );
                  },
                ),
              ),
              Center(
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 24),
                  padding: const EdgeInsets.all(36),
                  decoration: BoxDecoration(
                    color: modalBg,
                    borderRadius: BorderRadius.circular(46),
                    border:
                        Border.all(color: Colors.white.withValues(alpha: 0.1)),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.75),
                        blurRadius: 80,
                        offset: const Offset(0, 32),
                      )
                    ],
                  ),
                  child: Stack(
                    clipBehavior: Clip.none,
                    alignment: Alignment.center,
                    children: [
                      Positioned(
                        top: -12,
                        right: -12,
                        child: GestureDetector(
                          onTap: () => Navigator.pop(context),
                          child: Container(
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: iconBg,
                              shape: BoxShape.circle,
                            ),
                            child: Icon(Icons.close, size: 20, color: iconColor),
                          ),
                        ),
                      ),
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 136,
                            height: 136,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              boxShadow: [
                                BoxShadow(
                                  color: const Color(0xFF42A5F5)
                                      .withValues(alpha: 0.4),
                                  blurRadius: 36,
                                  spreadRadius: 8,
                                )
                              ],
                            ),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(100),
                              child: avatarUrl != null
                                  ? Image.network(
                                      avatarUrl,
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, __, ___) =>
                                          _buildDefaultAvatar(),
                                    )
                                  : _buildDefaultAvatar(),
                            ),
                          ).animate().scale(
                              delay: 150.ms,
                              duration: 500.ms,
                              curve: Curves.elasticOut),
                          const SizedBox(height: 20),
                          Text(
                            studentName.toString().toUpperCase(),
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF42A5F5),
                              fontStyle: FontStyle.italic,
                              letterSpacing: 1.4,
                            ),
                          ),
                          const SizedBox(height: 18),
                          Text(
                            schoolName.toString().toUpperCase(),
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                              fontStyle: FontStyle.italic,
                              height: 1.15,
                            ),
                          ),
                          const SizedBox(height: 12),
                          Container(
                            height: 4,
                            width: 56,
                            decoration: BoxDecoration(
                              gradient: const LinearGradient(colors: [
                                Color(0xFF42A5F5),
                                Colors.indigoAccent,
                              ]),
                              borderRadius: BorderRadius.circular(10),
                            ),
                          ),
                          const SizedBox(height: 20),
                          _buildInfoBlock("School Address", Icons.location_on,
                              schoolAddress.toString(), isDarkMode, textSecondary),
                          const SizedBox(height: 12),
                          _buildInfoBlock("Contact No.", Icons.phone,
                              schoolContact.toString(), isDarkMode, textSecondary,
                              isContact: true),
                          const SizedBox(height: 24),
                          Column(
                            children: [
                              Icon(Icons.verified_user,
                                  size: 20, color: watermarkText),
                              const SizedBox(height: 4),
                              Text(
                                "INSTITUTIONAL LEDGER VERIFIED",
                                style: TextStyle(
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w900,
                                  color: watermarkText,
                                  letterSpacing: 3,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ],
                  ),
                )
                    .animate()
                    .scale(duration: 360.ms, curve: Curves.easeOutBack)
                    .fadeIn(),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildDefaultAvatar() {
    return Container(
      color: Colors.blue.shade50,
      child: const Icon(Icons.person, size: 64, color: Color(0xFF42A5F5)),
    );
  }

  Widget _buildInfoBlock(String title, IconData icon, String value,
      bool isDarkMode, Color textSecondary,
      {bool isContact = false}) {
    final Color blockBg = isDarkMode
        ? const Color(0xFF0F172A)
        : Colors.grey.shade50.withValues(alpha: 0.85);
    final Color blockBorder =
        isDarkMode ? const Color(0xFF334155) : Colors.grey.shade200;
    final Color iconBg = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textColor =
        isDarkMode ? const Color(0xFFE2E8F0) : const Color(0xFF334155);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 16, bottom: 4),
          child: Text(
            title.toUpperCase(),
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w900,
              color: isContact ? const Color(0xFF42A5F5) : textSecondary,
              letterSpacing: 1.4,
              fontStyle: FontStyle.italic,
            ),
          ),
        ),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: isContact
                ? const Color(0xFF42A5F5).withValues(alpha: 0.1)
                : blockBg,
            borderRadius: BorderRadius.circular(28),
            border: Border.all(
              color: isContact
                  ? const Color(0xFF42A5F5).withValues(alpha: 0.3)
                  : blockBorder,
            ),
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(9),
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(icon, color: const Color(0xFF42A5F5), size: 17),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  value,
                  style: TextStyle(
                    fontSize: isContact ? 15 : 12.5,
                    fontWeight: isContact ? FontWeight.w900 : FontWeight.bold,
                    color: textColor,
                    fontStyle: FontStyle.italic,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final String role = (user?['role'] ?? 'student').toString();
    final String homePath = _homePathForRole(role);
    final bool isStaffScanner = _isStaffScannerRole(role);

    final bool isHome = currentRoute == '/' ||
        currentRoute == '/dashboard' ||
        currentRoute == homePath;
    final bool isFeed = currentRoute.contains('/notice-feed');

    final today = DateTime.now();
    bool isBirthday = false;
    if (role == 'student' && user?['dob'] != null) {
      try {
        final dob = DateTime.parse(user!['dob'].toString());
        if (dob.month == today.month && dob.day == today.day) {
          isBirthday = true;
        }
      } catch (_) {}
    }

    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final Color navBg = isDarkMode ? const Color(0xFF0F172A) : Colors.white;
    final Color borderTop =
        isDarkMode ? const Color(0xFF1E293B) : Colors.grey.shade200;
    final Color shadowColor = isDarkMode
        ? Colors.black.withValues(alpha: 0.45)
        : Colors.black.withValues(alpha: 0.06);

    final double safeBottom = MediaQuery.of(context).padding.bottom;
    const double barContentHeight = 58;
    const double floatOverhang = 18;
    final double barHeight = barContentHeight + safeBottom;

    return SizedBox(
      height: barHeight + floatOverhang,
      child: Stack(
        alignment: Alignment.bottomCenter,
        clipBehavior: Clip.none,
        children: [
          AnimatedContainer(
            duration: const Duration(milliseconds: 400),
            height: barHeight,
            padding: EdgeInsets.only(left: 24, right: 24, bottom: safeBottom),
            decoration: BoxDecoration(
              color: navBg,
              borderRadius:
                  const BorderRadius.vertical(top: Radius.circular(28)),
              boxShadow: [
                BoxShadow(
                  color: shadowColor,
                  blurRadius: 24,
                  offset: const Offset(0, -6),
                ),
              ],
              border: Border(top: BorderSide(color: borderTop)),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                _buildNavItem(
                  Icons.home_filled,
                  "HOME",
                  isHome,
                  isDarkMode,
                  isBirthday,
                  () => context.go(homePath),
                ),
                const SizedBox(width: 80),
                _buildNavItem(
                  Icons.campaign,
                  "FEED",
                  isFeed,
                  isDarkMode,
                  isBirthday,
                  () => context.push('/notice-feed'),
                ),
              ],
            ),
          ),

          // CENTER BUTTON: Student = School Details | ALL Staff Roles = Direct 1-Tap QR Scanner
          Positioned(
            top: 2,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                if (isStaffScanner) {
                  context.push('/staff/my-attendance?autoScan=1');
                } else {
                  _showSchoolModal(context, isDarkMode);
                }
              },
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        gradient: isBirthday
                            ? const LinearGradient(colors: [
                                Color(0xFFF43F5E),
                                Color(0xFFFB923C),
                              ])
                            : isStaffScanner
                                ? const LinearGradient(colors: [
                                    Color(0xFF42A5F5),
                                    Color(0xFF1E6FD9),
                                  ])
                                : null,
                        color: (isBirthday || isStaffScanner)
                            ? null
                            : const Color(0xFF42A5F5),
                        shape: BoxShape.circle,
                        border: Border.all(color: navBg, width: 3),
                        boxShadow: [
                          BoxShadow(
                            color: (isBirthday
                                    ? const Color(0xFFE11D48)
                                    : const Color(0xFF1E6FD9))
                                .withValues(alpha: 0.4),
                            blurRadius: 12,
                            offset: const Offset(0, 5),
                          ),
                        ],
                      ),
                      child: Icon(
                        isStaffScanner
                            ? Icons.qr_code_scanner_rounded
                            : Icons.school,
                        color: Colors.white,
                        size: 22,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      isStaffScanner ? "SCAN QR" : "DETAILS",
                      maxLines: 1,
                      style: TextStyle(
                        fontSize: 8.5,
                        height: 1.0,
                        fontWeight: FontWeight.w900,
                        color: isStaffScanner
                            ? const Color(0xFF42A5F5)
                            : (isDarkMode
                                ? const Color(0xFF94A3B8)
                                : Colors.grey.shade600),
                        letterSpacing: 1.1,
                        fontStyle: FontStyle.italic,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildNavItem(
    IconData icon,
    String label,
    bool isActive,
    bool isDarkMode,
    bool isBirthday,
    VoidCallback onTap,
  ) {
    final Color inactiveColor =
        isDarkMode ? const Color(0xFF64748B) : Colors.grey.shade400;
    final Color activeColor =
        isBirthday ? const Color(0xFFE11D48) : const Color(0xFF42A5F5);

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 22, color: isActive ? activeColor : inactiveColor),
            const SizedBox(height: 3),
            Text(
              label,
              maxLines: 1,
              style: TextStyle(
                fontSize: 9.5,
                height: 1.0,
                fontWeight: FontWeight.w900,
                color: isActive ? activeColor : inactiveColor,
                letterSpacing: -0.3,
              ),
            ),
          ],
        ),
      ),
    );
  }
}