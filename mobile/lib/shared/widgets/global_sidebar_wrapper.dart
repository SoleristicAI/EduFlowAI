import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/theme_provider.dart';
import 'sidebar.dart';

class GlobalSidebarController {
  static final ValueNotifier<bool> isOpenNotifier = ValueNotifier<bool>(false);
  static VoidCallback? _open;
  static VoidCallback? _close;

  static void open() => _open?.call();
  static void close() => _close?.call();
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

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final double val = _controller.value;
        final bool isVisible = val > 0.001;

        return PopScope(
          canPop: !isVisible,
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop && isVisible) {
              _closeSidebar();
            }
          },
          child: Stack(
            children: [
              // Active Screen / Module (Home, Attendance, Fees, Calendar, etc.)
              widget.child,

              // Left-Edge Swipe Handle (Invisible — taps pass through to buttons underneath)
              if (!isVisible)
                Positioned(
                  left: 0,
                  top: topSafe + 60,
                  bottom: 70,
                  width: 34,
                  child: GestureDetector(
                    behavior: HitTestBehavior.translucent,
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

              // Smooth Finger-Tracking Sidebar (State maintained so user/avatar never flickers)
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