import 'dart:async';
import 'dart:ui';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/theme_provider.dart';
import 'sidebar.dart';

class GlobalSidebarController {
  static final ValueNotifier<bool> isOpenNotifier = ValueNotifier<bool>(false);
  static VoidCallback? _open;
  static VoidCallback? _close;

  static DateTime? _lastBackPressedAt;
  static DateTime? _lastDebounceAt;
  static OverlayEntry? _exitToastEntry;
  static Timer? _exitToastTimer;

  static void open() => _open?.call();
  static void close() => _close?.call();

  // 🔥 UNIVERSAL DOUBLE-BACK EXIT GUARD (TOP TRANSPARENT GLASS TOAST OVER NAVBAR) 🔥
  static void handleHomeBackPress(BuildContext context, bool isDarkMode) {
    final now = DateTime.now();

    // Debounce: agar inner aur outer PopScope ek hi tap par fire hon toh 1 hi count ho
    if (_lastDebounceAt != null &&
        now.difference(_lastDebounceAt!) < const Duration(milliseconds: 250)) {
      return;
    }
    _lastDebounceAt = now;

    if (_lastBackPressedAt == null ||
        now.difference(_lastBackPressedAt!) > const Duration(seconds: 2)) {
      _lastBackPressedAt = now;
      _showTopGlassExitToast(context, isDarkMode);
    } else {
      _removeExitToast();
      SystemNavigator.pop();
    }
  }

  static void _removeExitToast() {
    _exitToastTimer?.cancel();
    _exitToastTimer = null;
    if (_exitToastEntry?.mounted ?? false) {
      _exitToastEntry?.remove();
    }
    _exitToastEntry = null;
  }

  static void _showTopGlassExitToast(BuildContext context, bool isDarkMode) {
    _removeExitToast();
    final overlay = Overlay.maybeOf(context, rootOverlay: true);
    if (overlay == null) return;

    // Bilkul Navbar ke upar dikhega (har phone ki height par exact fit)
    final double topOffset = MediaQuery.of(context).padding.top + 14;

    final Color glassBg = isDarkMode
        ? const Color(0xFF0F172A).withValues(alpha: 0.68)
        : Colors.white.withValues(alpha: 0.72);
    final Color glassBorder = isDarkMode
        ? Colors.white.withValues(alpha: 0.20)
        : const Color(0xFF0F172A).withValues(alpha: 0.12);
    final Color textColor =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);

    _exitToastEntry = OverlayEntry(
      builder: (_) => Positioned(
        top: topOffset,
        left: 28,
        right: 28,
        child: IgnorePointer(
          child: Material(
            color: Colors.transparent,
            child: Center(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(30),
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: glassBg,
                      borderRadius: BorderRadius.circular(30),
                      border: Border.all(color: glassBorder, width: 1.2),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(
                            alpha: isDarkMode ? 0.35 : 0.12,
                          ),
                          blurRadius: 20,
                          offset: const Offset(0, 6),
                        ),
                      ],
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(
                          Icons.exit_to_app_rounded,
                          size: 15,
                          color: Color(0xFF42A5F5),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          "Press BACK again to EXIT app",
                          style: TextStyle(
                            fontWeight: FontWeight.w900,
                            fontStyle: FontStyle.italic,
                            color: textColor,
                            fontSize: 11.5,
                            letterSpacing: 0.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );

    overlay.insert(_exitToastEntry!);
    _exitToastTimer = Timer(const Duration(seconds: 2), _removeExitToast);
  }
}

class GlobalSidebarWrapper extends ConsumerStatefulWidget {
  final Widget child;

  const GlobalSidebarWrapper({super.key, required this.child});

  @override
  ConsumerState<GlobalSidebarWrapper> createState() =>
      _GlobalSidebarWrapperState();
}

class _GlobalSidebarWrapperState extends ConsumerState<GlobalSidebarWrapper>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  GoRouterDelegate? _routerDelegate;

  static const Set<String> _homeRoutes = {
    '/',
    '/teacher/home',
    '/finance/dashboard',
    '/transporter/dashboard',
    '/driver/home',
    '/librarian/dashboard',
    '/superadmin/dashboard',
  };

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 420),
      reverseDuration: const Duration(milliseconds: 280),
    )..addListener(_syncOpenState);

    GlobalSidebarController._open = _openSidebar;
    GlobalSidebarController._close = _closeSidebar;
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final delegate = GoRouter.of(context).routerDelegate;
    if (_routerDelegate != delegate) {
      _routerDelegate?.removeListener(_onRouteChanged);
      _routerDelegate = delegate;
      _routerDelegate?.addListener(_onRouteChanged);
    }
  }

  void _onRouteChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    if (GlobalSidebarController._open == _openSidebar) {
      GlobalSidebarController._open = null;
    }
    if (GlobalSidebarController._close == _closeSidebar) {
      GlobalSidebarController._close = null;
    }
    _controller.removeListener(_syncOpenState);
    _controller.dispose();
    super.dispose();
    _routerDelegate?.removeListener(_onRouteChanged);
  }

  void _syncOpenState() {
    final bool isOpen = _controller.value > 0.01;
    if (GlobalSidebarController.isOpenNotifier.value != isOpen) {
      GlobalSidebarController.isOpenNotifier.value = isOpen;
    }
  }

  void _openSidebar() {
    _controller.animateTo(1.0, curve: Curves.easeOutExpo);
  }

  void _closeSidebar() {
    _controller.animateTo(0.0, curve: Curves.easeOutCubic);
  }

  void _handleDragUpdate(DragUpdateDetails details, double drawerWidth) {
    final delta = (details.primaryDelta ?? 0) / drawerWidth;
    _controller.value = (_controller.value + delta).clamp(0.0, 1.0);
  }

  void _handleDragEnd(DragEndDetails details) {
    final velocity = details.primaryVelocity ?? 0;
    if (velocity > 320) {
      _openSidebar();
    } else if (velocity < -320) {
      _closeSidebar();
    } else if (_controller.value >= 0.35) {
      _openSidebar();
    } else {
      _closeSidebar();
    }
  }

  @override
  Widget build(BuildContext context) {
    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final double screenWidth = MediaQuery.of(context).size.width;
    final double drawerWidth = screenWidth * 0.72;
    final double topSafe = MediaQuery.of(context).padding.top;

    final GoRouter router = GoRouter.of(context);
    final String currentPath =
        router.routerDelegate.currentConfiguration.uri.path;
    final bool isHomeRoute = _homeRoutes.contains(currentPath);
    final bool routerCanPop = router.canPop();

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final double val = _controller.value;
        final bool isVisible = val > 0.001;

        return PopScope(
          canPop: !isVisible && !isHomeRoute && routerCanPop,
          onPopInvokedWithResult: (didPop, _) {
            if (didPop) return;
            if (isVisible) {
              _closeSidebar();
            } else if (isHomeRoute) {
              GlobalSidebarController.handleHomeBackPress(context, isDarkMode);
            } else if (!routerCanPop) {
              context.go('/');
            }
          },
          child: Stack(
            children: [
              // Active Screen / Module
              widget.child,

              // Left-Edge Swipe Handle (Wide 44px zone + instant drag start)
              if (!isVisible)
                Positioned(
                  left: 0,
                  top: topSafe + 60,
                  bottom: 70,
                  width: 44,
                  child: GestureDetector(
                    behavior: HitTestBehavior.translucent,
                    dragStartBehavior: DragStartBehavior.down,
                    onHorizontalDragUpdate: (d) =>
                        _handleDragUpdate(d, drawerWidth),
                    onHorizontalDragEnd: _handleDragEnd,
                  ),
                ),

              // Blur Backdrop (Tap or swipe left to close)
              if (isVisible)
                Positioned.fill(
                  child: GestureDetector(
                    onTap: _closeSidebar,
                    onHorizontalDragUpdate: (d) =>
                        _handleDragUpdate(d, drawerWidth),
                    onHorizontalDragEnd: _handleDragEnd,
                    child: BackdropFilter(
                      filter: ImageFilter.blur(
                        sigmaX: 12 * val,
                        sigmaY: 12 * val,
                      ),
                      child: Container(
                        color: Colors.black.withValues(
                          alpha: (isDarkMode ? 0.35 : 0.18) * val,
                        ),
                      ),
                    ),
                  ),
                ),

              // Smooth Finger-Tracking Sidebar
              Positioned(
                left: -drawerWidth * (1.0 - val),
                top: 0,
                bottom: 0,
                width: drawerWidth,
                child: Visibility(
                  visible: isVisible,
                  maintainState: true,
                  maintainAnimation: false,
                  maintainSize: false,
                  child: GestureDetector(
                    onHorizontalDragUpdate: (d) =>
                        _handleDragUpdate(d, drawerWidth),
                    onHorizontalDragEnd: _handleDragEnd,
                    child: const Sidebar(),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}