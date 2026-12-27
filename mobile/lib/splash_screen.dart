import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  static const String _kLastOpenedKey = 'eduflow_last_app_opened_ms';
  static const int _kCooldownMs = 60 * 60 * 1000; // 1 hour

  bool _showSplash = false;
  Timer? _navTimer;

  @override
  void initState() {
    super.initState();
    _decideAndRoute();
  }

  @override
  void dispose() {
    _navTimer?.cancel();
    super.dispose();
  }

  String _resolveHomeRoute(String? userStr) {
    if (userStr == null || userStr.isEmpty) return '/login';
    try {
      final role = (jsonDecode(userStr)['role'] ?? 'student').toString();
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
    } catch (_) {
      return '/login';
    }
  }

  Future<void> _decideAndRoute() async {
    final prefs = await SharedPreferences.getInstance();
    final nowMs = DateTime.now().millisecondsSinceEpoch;
    final lastOpenedMs = prefs.getInt(_kLastOpenedKey) ?? 0;
    final targetRoute = _resolveHomeRoute(prefs.getString('user'));

    // Update last opened timestamp on every launch
    await prefs.setInt(_kLastOpenedKey, nowMs);

    final bool withinOneHour =
        lastOpenedMs > 0 && (nowMs - lastOpenedMs) < _kCooldownMs;

    if (withinOneHour) {
      // Re-opened within 1 hour -> skip splash completely
      if (mounted) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) context.go(targetRoute);
        });
      }
      return;
    }

    // Fresh launch or opened after >= 1 hour -> play sleek 2.2s splash
    if (mounted) setState(() => _showSplash = true);
    _navTimer = Timer(const Duration(milliseconds: 2200), () {
      if (mounted) context.go(targetRoute);
    });
  }

  @override
  Widget build(BuildContext context) {
    if (!_showSplash) {
      return const Scaffold(backgroundColor: Color(0xFFF8FAFC));
    }

    const Color navy = Color(0xFF0F172A);
    const Color primary = Color(0xFF42A5F5);
    const Color primaryDark = Color(0xFF1E6FD9);

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: Stack(
        children: [
          // Clean subtle gradient background
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [
                  Color(0xFFEFF6FF),
                  Color(0xFFF8FAFC),
                  Color(0xFFE0F2FE),
                ],
              ),
            ),
          ),

          // Soft ambient top-right glow
          Positioned(
            top: -110,
            right: -90,
            child: Container(
              width: 280,
              height: 280,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: primary.withValues(alpha: 0.14),
              ),
            ),
          ),

          // Soft ambient bottom-left glow
          Positioned(
            bottom: -120,
            left: -90,
            child: Container(
              width: 280,
              height: 280,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: primaryDark.withValues(alpha: 0.1),
              ),
            ),
          ),

          // Center Brand Mark
          Center(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Elevated App Emblem
                  Container(
                    width: 84,
                    height: 84,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [primary, primaryDark],
                      ),
                      borderRadius: BorderRadius.circular(26),
                      boxShadow: [
                        BoxShadow(
                          color: primaryDark.withValues(alpha: 0.3),
                          blurRadius: 28,
                          offset: const Offset(0, 12),
                        ),
                      ],
                    ),
                    child: const Icon(
                      Icons.school_rounded,
                      size: 42,
                      color: Colors.white,
                    ),
                  )
                      .animate()
                      .fadeIn(duration: 380.ms)
                      .scale(
                        begin: const Offset(0.8, 0.8),
                        end: const Offset(1, 1),
                        duration: 450.ms,
                        curve: Curves.easeOutBack,
                      ),

                  const SizedBox(height: 22),

                  // Wordmark
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      const Text(
                        'EduFlow',
                        style: TextStyle(
                          fontSize: 34,
                          fontWeight: FontWeight.w900,
                          fontStyle: FontStyle.italic,
                          color: navy,
                          letterSpacing: -1.1,
                        ),
                      ),
                      ShaderMask(
                        shaderCallback: (bounds) => const LinearGradient(
                          colors: [primary, primaryDark],
                        ).createShader(bounds),
                        child: const Text(
                          'AI',
                          style: TextStyle(
                            fontSize: 34,
                            fontWeight: FontWeight.w900,
                            fontStyle: FontStyle.italic,
                            color: Colors.white,
                            letterSpacing: -0.8,
                          ),
                        ),
                      ),
                    ],
                  )
                      .animate()
                      .fadeIn(delay: 220.ms, duration: 400.ms)
                      .slideY(begin: 0.25, end: 0, curve: Curves.easeOutCubic),

                  const SizedBox(height: 8),

                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: primary.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: primary.withValues(alpha: 0.28),
                      ),
                    ),
                    child: const Text(
                      'SMART CAMPUS OPERATING SYSTEM',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: primaryDark,
                        letterSpacing: 1.6,
                      ),
                    ),
                  ).animate().fadeIn(delay: 450.ms, duration: 380.ms),
                ],
              ),
            ),
          ),

          // Minimal Bottom Loader + Brand Footer
          Positioned(
            left: 0,
            right: 0,
            bottom: 42,
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox(
                    width: 110,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: LinearProgressIndicator(
                        minHeight: 3.5,
                        backgroundColor: primary.withValues(alpha: 0.16),
                        valueColor: const AlwaysStoppedAnimation(primaryDark),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'POWERED BY SOLERISTIC AI',
                    style: TextStyle(
                      fontSize: 9.5,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF94A3B8),
                      letterSpacing: 2,
                    ),
                  ),
                ],
              ).animate().fadeIn(delay: 550.ms, duration: 350.ms),
            ),
          ),
        ],
      ),
    );
  }
}