import 'dart:async';
import 'dart:convert';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/services/driver_location_service.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../core/constants/app_config.dart';
import 'global_sidebar_wrapper.dart';
import 'package:mobile/core/utils/permissions_helper.dart';

class Sidebar extends ConsumerStatefulWidget {
  const Sidebar({super.key});

  @override
  ConsumerState<Sidebar> createState() => _SidebarState();
}

class _SidebarState extends ConsumerState<Sidebar> {
  Map<String, dynamic>? user;
  Timer? _syncTimer;
  final ScrollController _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    _loadUser();
    _syncTimer = Timer.periodic(
      const Duration(milliseconds: 1500),
      (_) => _silentUserUpdate(),
    );
  }

  @override
  void dispose() {
    _scrollController.dispose();
    _syncTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadUser() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null && mounted) {
      setState(() => user = jsonDecode(userStr));
    }
  }

  Future<void> _silentUserUpdate() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null) {
      final parsedUser = jsonDecode(userStr);
      if (jsonEncode(user) != jsonEncode(parsedUser)) {
        if (mounted) setState(() => user = parsedUser);
      }
    }
  }

  String _getHomePath(String role) {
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

  String _formatRoleLabel(String role) {
    switch (role) {
      case 'transport_incharge':
        return 'TRANSPORT MANAGER';
      case 'driver':
        return 'FLEET CAPTAIN';
      case 'coordinator':
        return 'ACADEMIC COORDINATOR';
      case 'superadmin':
        return 'SUPER ADMIN';
      default:
        return role.toUpperCase();
    }
  }

  void _goHome(String role) {
    final homePath = _getHomePath(role);
    GlobalSidebarController.close();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.go(homePath);
    });
  }

  void _navigate(String path) {
    GlobalSidebarController.close();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.push(path);
    });
  }

  void _handleLogout() async {
    GlobalSidebarController.close();
    await DriverLocationService().stopTracking();
    final prefs = await SharedPreferences.getInstance();
    final backup = prefs.getString('superadmin_backup');
    ref.read(themeProvider.notifier).resetTheme();

    ApiClient.dio.options.headers.remove('Authorization');

    // 1. Superadmin Restore Logic
    if (backup != null) {
      await prefs.setString('user', backup);
      await prefs.remove('superadmin_backup');
      if (mounted) context.go('/superadmin/dashboard');
      return;
    }

    // 2. Multi-Account Smart Logout Logic
    final currentUserStr = prefs.getString('user');
    final savedAccountsStr = prefs.getString('saved_accounts');

    if (currentUserStr != null && savedAccountsStr != null) {
      final currentUser = jsonDecode(currentUserStr);
      List<dynamic> savedAccounts = jsonDecode(savedAccountsStr);

      final currentUserId =
          currentUser['_id'] ?? currentUser['id'] ?? currentUser['email'];

      savedAccounts.removeWhere(
        (acc) => (acc['_id'] ?? acc['id'] ?? acc['email']) == currentUserId,
      );

      if (savedAccounts.isNotEmpty) {
        await prefs.setString('saved_accounts', jsonEncode(savedAccounts));
        final nextUser = savedAccounts.first;
        await prefs.setString('user', jsonEncode(nextUser));

        if (mounted) {
          final nextRole = (nextUser['role'] ?? 'student').toString();
          context.go(_getHomePath(nextRole));
        }
        return;
      }
    }

    // 3. Full clean logout
    await prefs.remove('user');
    await prefs.remove('saved_accounts');
    if (mounted) context.go('/login');
  }

  // =======================================================================
  // FULL-SCREEN PROFILE PHOTO PREVIEW MODAL (TAP ON AVATAR)
  // =======================================================================
  void _showAvatarPreview(
    BuildContext context, {
    required String? avatarUrl,
    required String name,
    required String id,
    required String roleLabel,
    required bool isDarkMode,
  }) {
    final Color cardBg = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    showGeneralDialog(
      context: context,
      useRootNavigator: true,
      barrierDismissible: true,
      barrierLabel: 'AvatarPreview',
      barrierColor: Colors.transparent,
      transitionDuration: const Duration(milliseconds: 280),
      pageBuilder: (dialogContext, _, __) {
        return Scaffold(
          backgroundColor: Colors.transparent,
          body: Stack(
            children: [
              Positioned.fill(
                child: GestureDetector(
                  onTap: () => Navigator.pop(dialogContext),
                  child: BackdropFilter(
                    filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                    child: Container(
                      color: Colors.black.withValues(alpha: 0.72),
                    ),
                  ),
                ),
              ),
              Center(
                child: Container(
                  width: MediaQuery.of(context).size.width * 0.82,
                  constraints: const BoxConstraints(maxWidth: 340),
                  padding: const EdgeInsets.fromLTRB(22, 22, 22, 24),
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(36),
                    border: Border.all(
                      color: Colors.white.withValues(alpha: 0.14),
                    ),
                    boxShadow: const [
                      BoxShadow(
                        color: Colors.black45,
                        blurRadius: 36,
                        offset: Offset(0, 16),
                      ),
                    ],
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: const Color(0xFF42A5F5)
                                  .withValues(alpha: 0.15),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              roleLabel,
                              style: const TextStyle(
                                fontSize: 9.5,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF42A5F5),
                                letterSpacing: 1,
                              ),
                            ),
                          ),
                          GestureDetector(
                            onTap: () => Navigator.pop(dialogContext),
                            child: Container(
                              padding: const EdgeInsets.all(7),
                              decoration: BoxDecoration(
                                color: isDarkMode
                                    ? const Color(0xFF0F172A)
                                    : const Color(0xFFF1F5F9),
                                shape: BoxShape.circle,
                              ),
                              child: Icon(
                                Icons.close_rounded,
                                size: 18,
                                color: textSecondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 18),
                      Container(
                        width: 220,
                        height: 220,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: const Color(0xFF42A5F5),
                            width: 3.5,
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFF42A5F5)
                                  .withValues(alpha: 0.3),
                              blurRadius: 28,
                              spreadRadius: 2,
                            ),
                          ],
                        ),
                        child: ClipOval(
                          child: avatarUrl != null
                              ? InteractiveViewer(
                                  minScale: 1.0,
                                  maxScale: 3.0,
                                  child: Image.network(
                                    avatarUrl,
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) =>
                                        _buildFallbackAvatar(iconSize: 82),
                                  ),
                                )
                              : _buildFallbackAvatar(iconSize: 82),
                        ),
                      ),
                      const SizedBox(height: 18),
                      Text(
                        name.toUpperCase(),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w900,
                          color: textPrimary,
                          fontStyle: FontStyle.italic,
                          letterSpacing: 0.5,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        id,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: textSecondary,
                          letterSpacing: 1.2,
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

  Widget _buildFallbackAvatar({double iconSize = 28}) {
    return Container(
      color: const Color(0xFFF1F5F9),
      alignment: Alignment.center,
      child: Icon(
        Icons.person_rounded,
        color: const Color(0xFF42A5F5),
        size: iconSize,
      ),
    );
  }

  // =======================================================================
  // LOGOUT CONFIRMATION MODAL
  // =======================================================================
  void _showLogoutConfirmation(BuildContext context, bool isDarkMode) {
    final Color modalBgColor =
        isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color buttonNoBgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color buttonNoBorderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);

    showGeneralDialog(
      context: context,
      useRootNavigator: true,
      barrierDismissible: true,
      barrierLabel: 'Logout',
      transitionDuration: const Duration(milliseconds: 300),
      pageBuilder: (dialogContext, animation, secondaryAnimation) {
        return Scaffold(
          backgroundColor: Colors.transparent,
          body: Stack(
            children: [
              GestureDetector(
                onTap: () => Navigator.pop(dialogContext),
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
                  child: Container(color: Colors.black.withValues(alpha: 0.4)),
                ),
              ),
              Center(
                child: GestureDetector(
                  onTap: () {},
                  child: Container(
                    width: MediaQuery.of(context).size.width * 0.85,
                    padding: const EdgeInsets.all(32),
                    clipBehavior: Clip.hardEdge,
                    decoration: BoxDecoration(
                      color: modalBgColor,
                      borderRadius: BorderRadius.circular(42),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.18),
                          blurRadius: 40,
                          offset: const Offset(0, 20),
                        ),
                      ],
                    ),
                    child: Stack(
                      clipBehavior: Clip.none,
                      alignment: Alignment.topCenter,
                      children: [
                        Positioned(
                          top: -32,
                          left: -32,
                          right: -32,
                          child: Container(
                            height: 7,
                            decoration: const BoxDecoration(
                              gradient: LinearGradient(
                                colors: [
                                  Color(0xFFFEE2E2),
                                  Color(0xFFF87171),
                                  Color(0xFFFEE2E2),
                                ],
                              ),
                            ),
                          ),
                        ),
                        Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const SizedBox(height: 8),
                            Container(
                              padding: const EdgeInsets.all(20),
                              decoration: BoxDecoration(
                                color: isDarkMode
                                    ? const Color(0xFF7F1D1D)
                                        .withValues(alpha: 0.3)
                                    : Colors.red.shade50,
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: isDarkMode
                                      ? const Color(0xFF7F1D1D)
                                      : Colors.red.shade100,
                                ),
                              ),
                              child: const Icon(
                                Icons.error_outline,
                                color: Colors.redAccent,
                                size: 44,
                              )
                                  .animate(
                                    onPlay: (c) => c.repeat(reverse: true),
                                  )
                                  .scale(
                                    duration: 1.seconds,
                                    begin: const Offset(1, 1),
                                    end: const Offset(1.1, 1.1),
                                  ),
                            ),
                            const SizedBox(height: 20),
                            Text(
                              "Confirm Logout",
                              style: TextStyle(
                                fontSize: 20,
                                fontWeight: FontWeight.w900,
                                color: textColorPrimary,
                                letterSpacing: -0.5,
                              ),
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              "Are you sure you want to logout?",
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.bold,
                                color: Color(0xFF94A3B8),
                              ),
                            ),
                            const SizedBox(height: 28),
                            Row(
                              children: [
                                Expanded(
                                  child: ElevatedButton(
                                    onPressed: () =>
                                        Navigator.pop(dialogContext),
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: buttonNoBgColor,
                                      elevation: 0,
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 16,
                                      ),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(24),
                                        side: BorderSide(
                                          color: buttonNoBorderColor,
                                        ),
                                      ),
                                    ),
                                    child: const Text(
                                      "NO",
                                      style: TextStyle(
                                        color: Color(0xFF64748B),
                                        fontWeight: FontWeight.w900,
                                        letterSpacing: 1.5,
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: ElevatedButton(
                                    onPressed: () {
                                      Navigator.pop(dialogContext);
                                      _handleLogout();
                                    },
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: Colors.redAccent,
                                      elevation: 10,
                                      shadowColor: Colors.redAccent
                                          .withValues(alpha: 0.45),
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 16,
                                      ),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(24),
                                      ),
                                    ),
                                    child: const Text(
                                      "YES",
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontWeight: FontWeight.w900,
                                        letterSpacing: 1.5,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                )
                    .animate()
                    .scale(duration: 280.ms, curve: Curves.easeOutBack)
                    .fadeIn(),
              ),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final String role = (user?['role'] ?? 'student').toString();
    final String name = (user?['name'] ?? 'Guest User').toString();
    final String id = role == 'student'
        ? (user?['enrollmentNo'] ?? 'ST-0000').toString()
        : (role == 'transport_incharge' || role == 'driver')
            ? (user?['customId'] ?? 'ID-0000').toString()
            : (user?['employeeId'] ?? 'EMP-0000').toString();
    final String roleLabel = _formatRoleLabel(role);
    final bool hasTransportAccess =
        user?['schoolData']?['hasTransportFeature'] == true;

    // Birthday check
    final today = DateTime.now();
    bool isBirthday = false;
    if (role == 'student' && user?['dob'] != null) {
      try {
        final dob = DateTime.parse(user!['dob']);
        if (dob.month == today.month && dob.day == today.day) {
          isBirthday = true;
        }
      } catch (_) {}
    }

    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final Color baseBgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color bdayBgColor =
        isDarkMode ? const Color(0xFF4C0519) : const Color(0xFFFFF1F2);
    final Color bgColor = isBirthday ? bdayBgColor : baseBgColor;

    String? avatarUrl;
    if (user?['avatar'] != null && user!['avatar'].toString().isNotEmpty) {
      avatarUrl = AppConfig.getAbsoluteUrl(user!['avatar'].toString());
    }

    final double topSafe = MediaQuery.of(context).padding.top;
    final double bottomSafe = MediaQuery.of(context).padding.bottom;

    return Drawer(
      backgroundColor: Colors.transparent,
      elevation: 0,
      width: MediaQuery.of(context).size.width * 0.72,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: const BorderRadius.only(
            topRight: Radius.circular(30),
            bottomRight: Radius.circular(30),
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.16),
              blurRadius: 32,
              spreadRadius: 2,
              offset: const Offset(8, 0),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: const BorderRadius.only(
            topRight: Radius.circular(30),
            bottomRight: Radius.circular(30),
          ),
          child: Column(
            children: [
              // ============================================================
              // UPGRADED PREMIUM HEADER (WITH TAPPABLE PHOTO & HOME ACTION)
              // ============================================================
              Container(
                width: double.infinity,
                padding: EdgeInsets.fromLTRB(18, topSafe + 16, 18, 18),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: isBirthday
                        ? (isDarkMode
                            ? [const Color(0xFF9F1239), const Color(0xFFE11D48)]
                            : [
                                const Color(0xFFF43F5E),
                                const Color(0xFFFB923C),
                              ])
                        : (isDarkMode
                            ? [const Color(0xFF1E3A8A), const Color(0xFF2563EB)]
                            : [
                                const Color(0xFF42A5F5),
                                const Color(0xFF1E6FD9),
                              ]),
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: const BorderRadius.only(
                    bottomRight: Radius.circular(36),
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: (isBirthday
                              ? const Color(0xFFE11D48)
                              : const Color(0xFF1E6FD9))
                          .withValues(alpha: 0.28),
                      blurRadius: 16,
                      offset: const Offset(0, 6),
                    ),
                  ],
                ),
                child: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    // Subtle top-right glass glow
                    Positioned(
                      top: -28,
                      right: -24,
                      child: Container(
                        width: 110,
                        height: 110,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: Colors.white.withValues(alpha: 0.08),
                        ),
                      ),
                    ),
                    Column(
                      children: [
                        Row(
                          children: [
                            // TAPPABLE ROUND PROFILE PHOTO (OPENS FULL PREVIEW)
                            GestureDetector(
                              onTap: () => _showAvatarPreview(
                                context,
                                avatarUrl: avatarUrl,
                                name: name,
                                id: id,
                                roleLabel: roleLabel,
                                isDarkMode: isDarkMode,
                              ),
                              child: Stack(
                                clipBehavior: Clip.none,
                                children: [
                                  Container(
                                    width: 62,
                                    height: 62,
                                    padding: const EdgeInsets.all(2.5),
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      shape: BoxShape.circle,
                                      boxShadow: [
                                        BoxShadow(
                                          color: Colors.black
                                              .withValues(alpha: 0.22),
                                          blurRadius: 12,
                                          offset: const Offset(0, 4),
                                        ),
                                      ],
                                    ),
                                    child: ClipOval(
                                      child: avatarUrl != null
                                          ? Image.network(
                                              avatarUrl,
                                              fit: BoxFit.cover,
                                              errorBuilder: (_, __, ___) =>
                                                  _buildFallbackAvatar(),
                                            )
                                          : _buildFallbackAvatar(),
                                    ),
                                  ),
                                  // Tiny zoom badge hint
                                  Positioned(
                                    right: -1,
                                    bottom: -1,
                                    child: Container(
                                      padding: const EdgeInsets.all(4),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF0F172A),
                                        shape: BoxShape.circle,
                                        border: Border.all(
                                          color: Colors.white,
                                          width: 1.5,
                                        ),
                                      ),
                                      child: const Icon(
                                        Icons.zoom_out_map_rounded,
                                        size: 10,
                                        color: Colors.white,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 13),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 2.5,
                                    ),
                                    decoration: BoxDecoration(
                                      color:
                                          Colors.white.withValues(alpha: 0.2),
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Text(
                                      roleLabel,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 8.5,
                                        fontWeight: FontWeight.w900,
                                        color: Colors.white,
                                        letterSpacing: 0.9,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 5),
                                  Text(
                                    name.toUpperCase(),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                      height: 1.15,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    id,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w700,
                                      color: Colors.white70,
                                      letterSpacing: 0.9,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),

                        // GLASS QUICK ACTIONS BAR (WITH HOME FOR EVERY ROLE)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 9,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(
                              color: Colors.white.withValues(alpha: 0.24),
                            ),
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                            children: [
                              // 1. HOME BUTTON (EVERY ROLE)
                              _QuickAction(
                                icon: Icons.home_rounded,
                                label: "Home",
                                onTap: () => _goHome(role),
                              ),

                              // 2. ACCOUNT
                              _QuickAction(
                                icon: Icons.person_rounded,
                                label: "Account",
                                onTap: () => _navigate('/my-account'),
                              ),

                              // 3. ROLE QUICK SHORTCUT
                              if (role == 'transport_incharge')
                                _QuickAction(
                                  icon: Icons.map_rounded,
                                  label: "Routes",
                                  onTap: () =>
                                      _navigate('/transport/route-students'),
                                )
                              else if (role == 'coordinator')
                                _QuickAction(
                                  icon: Icons.qr_code_2_rounded,
                                  label: "Staff QR",
                                  onTap: () =>
                                      _navigate('/staff/attendance?tab=qr'),
                                )
                              else if (role != 'superadmin')
                                _QuickAction(
                                  icon: role == 'finance'
                                      ? Icons.add_card_rounded
                                      : role == 'admin'
                                          ? Icons.campaign_rounded
                                          : role == 'teacher'
                                              ? Icons.chat_bubble_outline
                                              : role == 'driver'
                                                  ? Icons.directions_bus_rounded
                                                  : role == 'librarian'
                                                      ? Icons.sync_alt_rounded
                                                      : Icons.help_outline,
                                  label: role == 'finance'
                                      ? "Add Pay"
                                      : role == 'admin'
                                          ? "Notices"
                                          : role == 'teacher'
                                              ? "Help"
                                              : role == 'driver'
                                                  ? "My Bus"
                                                  : role == 'librarian'
                                                      ? "Issue"
                                                      : "Support",
                                  onTap: () => _navigate(
                                    role == 'finance'
                                        ? '/finance/add-payment'
                                        : role == 'admin'
                                            ? '/notice-feed'
                                            : role == 'teacher'
                                                ? '/teacher/support'
                                                : role == 'driver'
                                                    ? '/driver/home'
                                                    : role == 'librarian'
                                                        ? '/library/issue-return'
                                                        : '/support',
                                  ),
                                ),

                              // 4. SETTINGS
                              _QuickAction(
                                icon: Icons.settings_rounded,
                                label: "Settings",
                                isRed: true,
                                onTap: () => _navigate('/settings'),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),

              // ============================================================
              // SCROLLABLE SNAKE-BORDER CATEGORIES
              // ============================================================
              Expanded(
                child: RefreshIndicator(
                  color: const Color(0xFF42A5F5),
                  backgroundColor:
                      isDarkMode ? const Color(0xFF1E293B) : Colors.white,
                  onRefresh: _loadUser,
                  child: ListView(
                    controller: _scrollController,
                    padding: const EdgeInsets.only(top: 10, bottom: 18),
                    physics: const AlwaysScrollableScrollPhysics(
                      parent: BouncingScrollPhysics(),
                    ),
                    children: _buildRoleBasedMenu(
                      role,
                      isDarkMode,
                      hasTransportAccess: hasTransportAccess,
                    ),
                  ),
                ),
              ),

              // ============================================================
              // CLEAN LOGOUT FOOTER
              // ============================================================
              Container(
                padding: EdgeInsets.fromLTRB(18, 12, 18, 14 + bottomSafe),
                decoration: BoxDecoration(
                  border: Border(
                    top: BorderSide(
                      color: isDarkMode
                          ? const Color(0xFF334155)
                          : const Color(0xFFE2E8F0),
                    ),
                  ),
                ),
                child: InkWell(
                  onTap: () => _showLogoutConfirmation(context, isDarkMode),
                  borderRadius: BorderRadius.circular(18),
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    decoration: BoxDecoration(
                      color: isDarkMode
                          ? const Color(0xFF7F1D1D).withValues(alpha: 0.3)
                          : Colors.red.withValues(alpha: 0.09),
                      border: Border.all(
                        color: isDarkMode
                            ? const Color(0xFF991B1B)
                            : Colors.red.withValues(alpha: 0.22),
                      ),
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.logout_rounded,
                            color: Colors.redAccent, size: 19),
                        SizedBox(width: 9),
                        Text(
                          "LOGOUT",
                          style: TextStyle(
                            fontSize: 13,
                            color: Colors.redAccent,
                            fontWeight: FontWeight.w900,
                            fontStyle: FontStyle.italic,
                            letterSpacing: 2,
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
      ),
    );
  }

  // =======================================================================
  // ROLE-BASED MENU RENDERERS
  // =======================================================================
  List<Widget> _buildRoleBasedMenu(
    String role,
    bool isDarkMode, {
    bool hasTransportAccess = false,
  }) {
    switch (role) {
      case 'student':
        return [
          _buildCategory(
            "Daily Routine",
            [
              _MenuItem(
                icon: Icons.calendar_month_rounded,
                label: "Attendance",
                path: '/attendance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.access_time_rounded,
                label: "TimeTable",
                path: '/timetable',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.menu_book_rounded,
                label: "Class Diary",
                path: '/class-diary',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.videocam_rounded,
                label: "Live Class",
                path: '/live-classes',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Academic Center",
            [
              _MenuItem(
                icon: Icons.auto_stories_rounded,
                label: "Syllabus",
                path: '/syllabus',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.description_rounded,
                label: "Assignment",
                path: '/assignments',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.library_books_rounded,
                label: "My Subjects",
                path: '/my-subjects',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.book_rounded,
                label: "Library",
                path: '/library',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Examination Hub",
            [
              _MenuItem(
                icon: Icons.calendar_today_rounded,
                label: "Date Sheet",
                path: '/exam-datesheet',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.fact_check_rounded,
                label: "Admit Card",
                path: '/admit-card',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.bar_chart_rounded,
                label: "Results",
                path: '/exam-results',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.trending_up_rounded,
                label: "Performance",
                path: '/performance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Campus & Fees",
            [
              _MenuItem(
                icon: Icons.credit_card_rounded,
                label: "Academic Fees",
                path: '/student/fees',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              if (hasTransportAccess)
                _MenuItem(
                  icon: Icons.directions_bus_filled_rounded,
                  label: "Transport Fees",
                  path: '/student/transport-fees',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              _MenuItem(
                icon: Icons.location_on_rounded,
                label: "Bus Tracker",
                path: '/transport',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.assignment_rounded,
                label: "Leave Request",
                path: '/leave',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.people_rounded,
                label: "Mentorship",
                path: '/mentors',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Communication",
            [
              _MenuItem(
                icon: Icons.campaign_rounded,
                label: "Notices",
                path: '/notice-feed',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.notifications_active_rounded,
                label: "ERP Notices",
                path: '/erp-notices',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.event_rounded,
                label: "Calendar",
                path: '/holidays',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.message_rounded,
                label: "Feedback",
                path: '/feedback',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
        ];

      case 'finance':
        return [
          _buildCategory(
            "Collection & Gateway",
            [
              _MenuItem(
                icon: Icons.account_balance_wallet_outlined,
                label: "Add Payment",
                path: '/finance/add-payment',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.security_rounded,
                label: "Configure Gateway",
                path: '/finance/gateway',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.layers_outlined,
                label: "Fee Setup",
                path: '/finance/fee-setup',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Concessions & Fines",
            [
              _MenuItem(
                icon: Icons.discount_rounded,
                label: "Concessions",
                path: '/finance/concessions',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.receipt_long_rounded,
                label: "Extra Charges",
                path: '/finance/extra-charges',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.school_outlined,
                label: "Alumni & Left Dues",
                path: '/finance/alumni-dues',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Records & Notices",
            [
              _MenuItem(
                icon: Icons.trending_up_rounded,
                label: "Monthly Reports",
                path: '/finance/reports',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.people_outline_rounded,
                label: "Fees Tracker",
                path: '/finance/fees-tracker',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.campaign_outlined,
                label: "Fees Notice Hub",
                path: '/finance/fees-notice',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Staff & Self Service",
            [
              if (role == 'finance')
                _MenuItem(
                  icon: Icons.payments_rounded,
                  label: "Staff Payroll",
                  path: '/payroll',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              _MenuItem(
                icon: Icons.qr_code_scanner_rounded,
                label: "My Attendance & QR",
                path: '/staff/my-attendance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.account_balance_wallet_outlined,
                label: "My Payslips",
                path: '/staff/my-payslips',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
             icon: Icons.directions_bus_rounded,
             label: "My Bus & GPS",
             path: '/transport',
             onTap: _navigate,
             isDarkMode: isDarkMode,
           ),
            ],
            isDarkMode,
          ),
        ];

      case 'librarian':
        return [
          _buildCategory(
            "Library Core",
            [
              _MenuItem(
                icon: Icons.menu_book_rounded,
                label: "Book Catalogue",
                path: '/library/catalogue',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.sync_alt_rounded,
                label: "Issue & Return",
                path: '/library/issue-return',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.badge_rounded,
                label: "Library Cards",
                path: '/library/members',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Members & Analytics",
            [
              _MenuItem(
                icon: Icons.warning_rounded,
                label: "Defaulters",
                path: '/library/overdue',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.analytics_rounded,
                label: "Audit Reports",
                path: '/library/reports',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.settings_rounded,
                label: "Settings",
                path: '/library/settings',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Staff & Self Service",
            [
              if (role == 'finance')
                _MenuItem(
                  icon: Icons.payments_rounded,
                  label: "Staff Payroll",
                  path: '/payroll',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              _MenuItem(
                icon: Icons.qr_code_scanner_rounded,
                label: "My Attendance & QR",
                path: '/staff/my-attendance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.account_balance_wallet_outlined,
                label: "My Payslips",
                path: '/staff/my-payslips',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
             icon: Icons.directions_bus_rounded,
             label: "My Bus & GPS",
             path: '/transport',
             onTap: _navigate,
             isDarkMode: isDarkMode,
           ),
            ],
            isDarkMode,
          ),
        ];

      case 'transport_incharge':
        return [
          _buildCategory(
            "Fleet Operations",
            [
              _MenuItem(
                icon: Icons.settings_rounded,
                label: "Manage Fleet",
                path: '/transporter/manage',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.map_rounded,
                label: "Route Directory",
                path: '/transport/route-students',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Records & Exemptions",
            [
              _MenuItem(
                icon: Icons.person_add_rounded,
                label: "Assign Students",
                path: '/transport/assign',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.calendar_month_rounded,
                label: "Attendance Viewer",
                path: '/transport/attendance-viewer',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.money_off_rounded,
                label: "Fee Exemptions",
                path: '/transport/exemptions',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Staff & Self Service",
            [
              if (role == 'finance')
                _MenuItem(
                  icon: Icons.payments_rounded,
                  label: "Staff Payroll",
                  path: '/payroll',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              _MenuItem(
                icon: Icons.qr_code_scanner_rounded,
                label: "My Attendance & QR",
                path: '/staff/my-attendance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.account_balance_wallet_outlined,
                label: "My Payslips",
                path: '/staff/my-payslips',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
        ];

      case 'driver':
        return [
          _buildCategory(
            "Fleet Operations",
            [
              _MenuItem(
                icon: Icons.wb_sunny_rounded,
                label: "Morning Pickups",
                path: '/driver/home',
                onTap: (_) => _goHome('driver'),
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.nights_stay_rounded,
                label: "Evening Drops",
                path: '/driver/home',
                onTap: (_) => _goHome('driver'),
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Communication",
            [
              _MenuItem(
                icon: Icons.campaign_outlined,
                label: "Notice Feed",
                path: '/notice-feed',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Staff & Self Service",
            [
              if (role == 'finance')
                _MenuItem(
                  icon: Icons.payments_rounded,
                  label: "Staff Payroll",
                  path: '/payroll',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              _MenuItem(
                icon: Icons.qr_code_scanner_rounded,
                label: "My Attendance & QR",
                path: '/staff/my-attendance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.account_balance_wallet_outlined,
                label: "My Payslips",
                path: '/staff/my-payslips',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
        ];

      case 'coordinator':
        final String? assignedCls = user?['assignedClass']?.toString();
        final bool hasAssignedCls =
            assignedCls != null && assignedCls.trim().isNotEmpty;
        final List<Widget> opsItems = [
          if (hasUserPermission(user, 'manageStaffAttendance'))
            _MenuItem(
              icon: Icons.qr_code_2_rounded,
              label: "Staff Attendance & QR",
              path: '/staff/attendance',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'proxyAttendance'))
            _MenuItem(
              icon: Icons.fact_check_rounded,
              label: "Proxy Class Attendance",
              path: '/teacher/attendance',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageArrangements'))
            _MenuItem(
              icon: Icons.shuffle_rounded,
              label: "Morning Arrangements",
              path: '/staff/arrangements',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
        ];

        final List<Widget> acadItems = [
          // Always-ON for Coordinator
          _MenuItem(
            icon: Icons.radar_rounded,
            label: "Faculty Schedule",
            path: '/admin/faculty-tracking',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
          if (hasUserPermission(user, 'viewTeachingLogs'))
            _MenuItem(
              icon: Icons.menu_book_rounded,
              label: "Teaching Audit",
              path: '/teaching-logs/audit',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageTeachingPlans'))
            _MenuItem(
              icon: Icons.event_note_rounded,
              label: "Teaching Planner & PDFs",
              path: '/teaching-planner',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageTimetable'))
            _MenuItem(
              icon: Icons.table_chart_rounded,
              label: "Manage Timetable",
              path: '/admin/timetable',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageDatesheet'))
            _MenuItem(
              icon: Icons.calendar_month_rounded,
              label: "Manage Datesheet",
              path: '/admin/datesheet',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageAdmitCards'))
            _MenuItem(
              icon: Icons.badge_rounded,
              label: "Admit Cards",
              path: '/admin/admit-card',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageCalendar'))
            _MenuItem(
              icon: Icons.event_note_rounded,
              label: "Academic Calendar",
              path: '/admin/academic-calendar',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageNotices'))
            _MenuItem(
              icon: Icons.campaign_rounded,
              label: "Publish Global Notice",
              path: '/admin/global-notice',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageFeedback'))
            _MenuItem(
              icon: Icons.reviews_rounded,
              label: "Feedback Engine",
              path: '/admin/feedback',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasUserPermission(user, 'manageSessionUpgrade'))
            _MenuItem(
              icon: Icons.bolt_rounded,
              label: "Session Upgrade",
              path: '/admin/session-upgrade',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
        ];

        final List<Widget> myTeachingItems = [
          if (!hasUserPermission(user, 'proxyAttendance') && hasAssignedCls)
            _MenuItem(
              icon: Icons.check_box_outlined,
              label: "Class $assignedCls Attendance",
              path: '/teacher/attendance',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasAssignedCls)
            _MenuItem(
              icon: Icons.people_outline,
              label: "Class $assignedCls List",
              path: '/teacher/students',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          if (hasAssignedCls)
            _MenuItem(
              icon: Icons.event_available_outlined,
              label: "Student Leaves",
              path: '/teacher/leave-requests',
              onTap: _navigate,
              isDarkMode: isDarkMode,
            ),
          _MenuItem(
            icon: Icons.schedule_rounded,
            label: "My Schedule",
            path: '/teacher/timetable',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
          _MenuItem(
            icon: Icons.edit_note_rounded,
            label: "My Teaching Log",
            path: '/teaching-logs',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
          _MenuItem(
            icon: Icons.assignment_turned_in_rounded,
            label: "My Teaching Plans",
            path: '/my-teaching-plan',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
          _MenuItem(
            icon: Icons.note_add_outlined,
            label: "Assignments",
            path: '/teacher/assignments',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
          _MenuItem(
            icon: Icons.layers_outlined,
            label: "Syllabus",
            path: '/teacher/upload-syllabus',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
          _MenuItem(
            icon: Icons.videocam_outlined,
            label: "Live Class",
            path: '/teacher/live-class',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
          _MenuItem(
            icon: Icons.bar_chart_outlined,
            label: "Exam Results",
            path: '/teacher/results',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
          _MenuItem(
            icon: Icons.chat_bubble_outline,
            label: "Support Center",
            path: '/teacher/support',
            onTap: _navigate,
            isDarkMode: isDarkMode,
          ),
        ];

        return [
          if (opsItems.isNotEmpty)
            _buildCategory("Daily Operations", opsItems, isDarkMode),
          _buildCategory("Academic & Schedules", acadItems, isDarkMode),
          _buildCategory("My Teaching", myTeachingItems, isDarkMode),
          _buildCategory(
            "Self Service & Notices",
            [
              _MenuItem(
                icon: Icons.send_rounded,
                label: "Send Notice",
                path: '/teacher/notices',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.campaign_outlined,
                label: "Notice Board",
                path: '/notice-feed',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.qr_code_scanner_rounded,
                label: "My Attendance & QR",
                path: '/staff/my-attendance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.account_balance_wallet_outlined,
                label: "My Payslips",
                path: '/staff/my-payslips',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
             icon: Icons.directions_bus_rounded,
             label: "My Bus & GPS",
             path: '/transport',
             onTap: _navigate,
             isDarkMode: isDarkMode,
           ),
            ],
            isDarkMode,
          ),
        ];

      case 'teacher':
        return [
          _buildCategory(
            "Daily Routine & Class",
            [
              _MenuItem(
                icon: Icons.check_box_outlined,
                label: "Class Attendance",
                path: '/teacher/attendance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.people_outline,
                label: "Class List",
                path: '/teacher/students',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.calendar_month_outlined,
                label: "Schedule",
                path: '/teacher/timetable',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.videocam_outlined,
                label: "Live Class",
                path: '/teacher/live-class',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.event_available_outlined,
                label: "Leave Requests",
                path: '/teacher/leave-requests',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Academics & Examination",
            [
              _MenuItem(
                icon: Icons.note_add_outlined,
                label: "Assignments",
                path: '/teacher/assignments',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.layers_outlined,
                label: "Syllabus",
                path: '/teacher/upload-syllabus',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.event_note_outlined,
                label: "Exam Datesheet",
                path: '/teacher/datesheet',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.bar_chart_outlined,
                label: "Exam Results",
                path: '/teacher/results',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Communication & Updates",
            [
              _MenuItem(
                icon: Icons.smart_toy_outlined,
                label: "Broadcast",
                path: '/teacher/notices',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.campaign_outlined,
                label: "Notice Feed",
                path: '/notice-feed',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.chat_bubble_outline,
                label: "Support Center",
                path: '/teacher/support',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.calendar_today,
                label: "Academic Calendar",
                path: '/teacher/calendar',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "My Staff Portal",
            [
              _MenuItem(
                icon: Icons.assignment_turned_in_rounded,
                label: "My Teaching Plans",
                path: '/my-teaching-plan',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.edit_note_rounded,
                label: "Daily Teaching Log",
                path: '/teaching-logs',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.qr_code_scanner_rounded,
                label: "My Attendance & QR",
                path: '/staff/my-attendance',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.account_balance_wallet_outlined,
                label: "My Payslips",
                path: '/staff/my-payslips',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
             icon: Icons.directions_bus_rounded,
             label: "My Bus & GPS",
             path: '/transport',
             onTap: _navigate,
             isDarkMode: isDarkMode,
           ),
            ],
            isDarkMode,
          ),
          ...(() {
            final delegated = <Widget>[
              if (hasUserPermission(user, 'manageStaffAttendance'))
                _MenuItem(
                  icon: Icons.qr_code_2_rounded,
                  label: "Staff Attendance & QR",
                  path: '/staff/attendance',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageArrangements'))
                _MenuItem(
                  icon: Icons.shuffle_rounded,
                  label: "Morning Arrangements",
                  path: '/staff/arrangements',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'viewTeachingLogs'))
                _MenuItem(
                  icon: Icons.menu_book_rounded,
                  label: "Teaching Audit",
                  path: '/teaching-logs/audit',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageTeachingPlans'))
                _MenuItem(
                  icon: Icons.event_note_rounded,
                  label: "Teaching Planner & PDFs",
                  path: '/teaching-planner',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageTimetable'))
                _MenuItem(
                  icon: Icons.table_chart_rounded,
                  label: "Manage Timetable",
                  path: '/admin/timetable',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageDatesheet'))
                _MenuItem(
                  icon: Icons.calendar_month_rounded,
                  label: "Manage Datesheet",
                  path: '/admin/datesheet',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageAdmitCards'))
                _MenuItem(
                  icon: Icons.badge_rounded,
                  label: "Admit Cards",
                  path: '/admin/admit-card',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageCalendar'))
                _MenuItem(
                  icon: Icons.event_note_rounded,
                  label: "Academic Calendar",
                  path: '/admin/academic-calendar',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageNotices'))
                _MenuItem(
                  icon: Icons.campaign_rounded,
                  label: "Publish Global Notice",
                  path: '/admin/global-notice',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageFeedback'))
                _MenuItem(
                  icon: Icons.reviews_rounded,
                  label: "Feedback Engine",
                  path: '/admin/feedback',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
              if (hasUserPermission(user, 'manageSessionUpgrade'))
                _MenuItem(
                  icon: Icons.bolt_rounded,
                  label: "Session Upgrade",
                  path: '/admin/session-upgrade',
                  onTap: _navigate,
                  isDarkMode: isDarkMode,
                ),
            ];
            if (delegated.isEmpty) return <Widget>[];
            return [_buildCategory("Delegated Powers", delegated, isDarkMode)];
          })(),
        ];

      case 'admin':
        return [
          _buildCategory(
            "Personnel Management",
            [
              _MenuItem(
                icon: Icons.add_circle_outline,
                label: "Add Student",
                path: '/admin/add-student',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.person_add_alt_1_outlined,
                label: "Manage Staff",
                path: '/admin/add-teacher',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.people_outline,
                label: "User Control",
                path: '/admin/manage-users',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Scheduling System",
            [
              _MenuItem(
                icon: Icons.table_chart_outlined,
                label: "Timetable",
                path: '/admin/timetable',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.edit_calendar_outlined,
                label: "Edit Timetable",
                path: '/admin/edit-timetable',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.calendar_month_outlined,
                label: "Datesheet",
                path: '/admin/datesheet',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.event_note_rounded,
                label: "Teaching Planner & PDFs",
                path: '/teaching-planner',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Communication Hub",
            [
              _MenuItem(
                icon: Icons.campaign_outlined,
                label: "Publish Notice",
                path: '/admin/global-notice',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
              _MenuItem(
                icon: Icons.assignment_outlined,
                label: "Notice Archive",
                path: '/notice-feed',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
          _buildCategory(
            "Analytics & Reports",
            [
              _MenuItem(
                icon: Icons.bar_chart_rounded,
                label: "Performance",
                path: '/admin/attendance-report',
                onTap: _navigate,
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
        ];

      default:
        return [
          _buildCategory(
            "System",
            [
              _MenuItem(
                icon: Icons.dashboard_rounded,
                label: "Dashboard",
                path: '/superadmin/dashboard',
                onTap: (_) => _goHome('superadmin'),
                isDarkMode: isDarkMode,
              ),
            ],
            isDarkMode,
          ),
        ];
    }
  }

  // --- SNAKE BORDER CATEGORY CARD (EXACT ORIGINAL ANIMATION PRESERVED) ---
  Widget _buildCategory(String title, List<Widget> items, bool isDarkMode) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(24),
        child: Stack(
          children: [
            Positioned.fill(
              child: Transform.scale(
                scale: 2.5,
                child: Container(
                  decoration: BoxDecoration(
                    gradient: SweepGradient(
                      colors: [
                        Colors.transparent,
                        isDarkMode
                            ? const Color(0xFF7F1D1D)
                            : const Color(0xFFEF4444),
                        Colors.transparent,
                        isDarkMode
                            ? const Color(0xFF7F1D1D)
                            : const Color(0xFFEF4444),
                        Colors.transparent,
                      ],
                      stops: const [0.0, 0.25, 0.5, 0.75, 1.0],
                    ),
                  ),
                )
                    .animate(onPlay: (c) => c.repeat())
                    .rotate(duration: 4.seconds),
              ),
            ),
            AnimatedContainer(
              duration: const Duration(milliseconds: 400),
              margin: const EdgeInsets.all(2),
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 10),
              decoration: BoxDecoration(
                color: isDarkMode ? const Color(0xFF1E293B) : Colors.white,
                borderRadius: BorderRadius.circular(22),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(left: 4, bottom: 8),
                    child: Text(
                      title.toUpperCase(),
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w900,
                        color: isDarkMode
                            ? const Color(0xFF64748B)
                            : const Color(0xFF94A3B8),
                        letterSpacing: 1.4,
                        fontStyle: FontStyle.italic,
                      ),
                    ),
                  ),
                  ...items,
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// =======================================================================
// HELPER COMPONENTS
// =======================================================================

class _QuickAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidColorCallback onTap;
  final bool isRed;

  const _QuickAction({
    required this.icon,
    required this.label,
    required this.onTap,
    this.isRed = false,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(8.5),
              decoration: BoxDecoration(
                color: Colors.white,
                shape: BoxShape.circle,
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.12),
                    blurRadius: 6,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Icon(
                icon,
                size: 16.5,
                color: isRed ? Colors.redAccent : const Color(0xFF1E6FD9),
              ),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              maxLines: 1,
              style: const TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                color: Colors.white,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MenuItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final String path;
  final Function(String) onTap;
  final bool isDarkMode;

  const _MenuItem({
    required this.icon,
    required this.label,
    required this.path,
    required this.onTap,
    required this.isDarkMode,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: () => onTap(path),
      borderRadius: BorderRadius.circular(14),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6.5, horizontal: 2),
        child: Row(
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 400),
              padding: const EdgeInsets.all(9),
              decoration: BoxDecoration(
                color: isDarkMode
                    ? const Color(0xFF7F1D1D).withValues(alpha: 0.32)
                    : Colors.red.shade50,
                borderRadius: BorderRadius.circular(13),
                border: Border.all(
                  color: isDarkMode
                      ? const Color(0xFF7F1D1D)
                      : Colors.red.shade100,
                ),
              ),
              child: Icon(icon, color: Colors.redAccent, size: 18),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w800,
                  color: isDarkMode
                      ? const Color(0xFFF8FAFC)
                      : const Color(0xFF334155),
                  fontStyle: FontStyle.italic,
                ),
              ),
            ),
            Icon(
              Icons.chevron_right_rounded,
              color: isDarkMode ? Colors.white38 : Colors.black38,
              size: 19,
            ),
          ],
        ),
      ),
    );
  }
}

typedef VoidColorCallback = void Function();