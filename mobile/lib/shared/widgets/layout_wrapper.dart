import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart'; // 🔥 NAYA IMPORT FOR THEME
import 'package:go_router/go_router.dart';
import 'navbar.dart';
import 'bottom_nav.dart';
import 'global_sidebar_wrapper.dart';
import '../../../core/theme/theme_provider.dart'; // 🔥 APNA GLOBAL THEME PROVIDER

import '../../features/student/screens/student_home.dart';

// 🔥 ConsumerStatefulWidget so it listens to theme changes
class LayoutWrapper extends ConsumerStatefulWidget {
  final Widget? child; // Admin/Finance ke static pages ke liye
  final Widget Function(String searchQuery)?
      childBuilder; // Student/Dashboard search ke liye
  final String role;

  const LayoutWrapper(
      {super.key, this.child, this.childBuilder, required this.role});

  @override
  ConsumerState<LayoutWrapper> createState() => _LayoutWrapperState();
}

class _LayoutWrapperState extends ConsumerState<LayoutWrapper> {
  String searchQuery = "";

  @override
  void initState() {
    super.initState();
    
    // Naya logged-in user aate hi uski saved theme fetch karega
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(themeProvider.notifier).loadThemeForCurrentUser();
    });
  }

  @override
  Widget build(BuildContext context) {
    bool isMobile = MediaQuery.of(context).size.width < 800;

    // 🔥 GLOBAL THEME SE DARK MODE CHECK KAR RAHE HAIN 🔥
    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    // 🔥 DYNAMIC BACKGROUND COLOR 🔥
    final Color scaffoldBgColor = isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    return Scaffold(
      resizeToAvoidBottomInset: false,
      backgroundColor: scaffoldBgColor,

      // FIXED: CustomScrollView ke sath ClampingScrollPhysics.
      // Ab scroll karne par Navbar upar gayab hoga, aur top se neeche nahi khichega!
      body: Stack(
        children: [
          RefreshIndicator(
            color: const Color(0xFF42A5F5),
            backgroundColor:
                isDarkMode ? const Color(0xFF1E293B) : Colors.white,
            edgeOffset: MediaQuery.of(context).padding.top,
            notificationPredicate: (notification) =>
                studentHomeRefreshHandler != null &&
                defaultScrollNotificationPredicate(notification),
            onRefresh: () async {
              if (studentHomeRefreshHandler != null) {
                await studentHomeRefreshHandler!();
              }
            },
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(
                parent: ClampingScrollPhysics(),
              ),
              slivers: [
                SliverToBoxAdapter(
                  child: Navbar(
                    searchQuery: searchQuery,
                    onSearchChanged: (val) => setState(() => searchQuery = val),
                    onSupportClick: () {},
                    onMenuClick: () => GlobalSidebarController.open(),
                  ),
                ),
                SliverToBoxAdapter(
                  child: widget.childBuilder != null
                      ? widget.childBuilder!(searchQuery)
                      : widget.child!,
                ),
              ],
            ),
          ),

          if ((widget.role == 'student' || widget.role == 'teacher') && isMobile)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: ValueListenableBuilder<bool>(
                valueListenable: GlobalSidebarController.isOpenNotifier,
                builder: (context, isOpen, child) {
                  return IgnorePointer(
                    ignoring: isOpen,
                    child: AnimatedOpacity(
                      duration: const Duration(milliseconds: 300),
                      opacity: isOpen ? 0.3 : 1,
                      child: child,
                    ),
                  );
                },
                child: const BottomNav(),
              ),
            ),
        ],
      ),
    );
  }
}