import 'dart:convert';
import 'dart:ui';
import 'dart:io' show Platform;
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';
import 'package:mobile/core/utils/permissions_helper.dart';

const Map<String, String> _kRoleLabels = {
  'admin': 'Principal / Admin',
  'superadmin': 'Super Admin',
  'teacher': 'Teacher',
  'coordinator': 'Coordinator',
  'finance': 'Finance Office',
  'librarian': 'Librarian',
  'transport_incharge': 'Transport Incharge',
  'driver': 'Bus Driver',
  'staff': 'Campus Staff',
};

const List<String> _kCategories = [
  'General',
  'Urgent',
  'Holiday',
  'Exam',
  'Event',
  'Transport',
  'Library',
];

class NoticeFeed extends ConsumerStatefulWidget {
  const NoticeFeed({super.key});

  @override
  ConsumerState<NoticeFeed> createState() => _NoticeFeedState();
}

class _NoticeFeedState extends ConsumerState<NoticeFeed> {
  bool loading = true;
  List<dynamic> notices = [];
  Map<String, dynamic>? currentUser;

  String searchQuery = '';
  String categoryFilter = 'ALL';
  String? expandedRecipientsId;

  final TextEditingController _searchController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _initializeData();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _initializeData() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null) {
      currentUser = jsonDecode(userStr);
    }
    await _fetchNotices();
  }

  Future<void> _fetchNotices() async {
    try {
      final response = await ApiClient.dio.get('/notices/my-notices');
      final data = response.data ?? {};

      final List<dynamic> fetchedNotices = data['notices'] ?? [];
      final String role = (currentUser?['role'] ?? '').toString().toLowerCase();
      final bool isAdmin = role == 'admin' || role == 'superadmin';

      if (!isAdmin && ((data['unreadCount'] ?? 0) as num) > 0) {
        await ApiClient.dio.put('/notices/mark-all-read');
      }

      if (mounted) {
        setState(() {
          notices = fetchedNotices;
          loading = false;
        });
      }
    } catch (e) {
      debugPrint("Error fetching notices: $e");
      if (mounted) {
        setState(() => loading = false);
      }
    }
  }

  Future<void> _handleRefresh() async {
    await _fetchNotices();
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(
              isError ? Icons.error_outline : Icons.check_circle_outline,
              color: Colors.white,
              size: 18,
            ),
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
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        margin: const EdgeInsets.all(20),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  Color _categoryColor(String cat) {
    switch (cat) {
      case 'Urgent':
        return const Color(0xFFF43F5E);
      case 'Holiday':
        return const Color(0xFF10B981);
      case 'Exam':
        return const Color(0xFFF59E0B);
      case 'Event':
        return const Color(0xFF6366F1);
      case 'Transport':
        return const Color(0xFFF97316);
      case 'Library':
        return const Color(0xFFA855F7);
      default:
        return const Color(0xFF42A5F5);
    }
  }

  String _getTargetLabel(Map<String, dynamic> n) {
    final String summary = (n['targetSummary'] ?? '').toString().trim();
    if (summary.isNotEmpty) return summary;

    final String audience = (n['audience'] ?? '').toString();
    if (audience == 'all') return "Everyone (All Campus)";
    if (audience == 'teachers') {
      return "All Staff (Teachers, Librarian & Transport)";
    }
    if (audience == 'drivers') return "All Bus Drivers";

    final List<dynamic> targetUsers =
        n['targetUsers'] is List ? n['targetUsers'] : [];

    if (audience == 'specific_students') {
      if (targetUsers.length == 1 && targetUsers[0] is Map) {
        final u = targetUsers[0];
        return "${u['name'] ?? 'Student'} (Class ${u['grade'] ?? 'N/A'})";
      }
      return targetUsers.isNotEmpty
          ? "${targetUsers.length} Selected Student(s)"
          : "Selected Students";
    }

    if (audience == 'specific_staff') {
      if (targetUsers.length == 1 && targetUsers[0] is Map) {
        final u = targetUsers[0];
        final r = (u['role'] ?? '').toString().toLowerCase();
        return "${u['name'] ?? 'Staff'} (${_kRoleLabels[r] ?? r})";
      }
      return targetUsers.isNotEmpty
          ? "${targetUsers.length} Selected Staff"
          : "Selected Staff";
    }

    if (audience == 'specific_drivers') {
      if (targetUsers.length == 1 && targetUsers[0] is Map) {
        return "Driver: ${targetUsers[0]['name'] ?? 'Driver'}";
      }
      return targetUsers.isNotEmpty
          ? "${targetUsers.length} Selected Driver(s)"
          : "Selected Drivers";
    }

    if (audience == 'specific_grade') {
      final dynamic targetGrade = n['targetGrade'];
      if (targetGrade == 'All' ||
          (targetGrade is List && targetGrade.contains('All'))) {
        return "All Classes";
      } else if (targetGrade is List) {
        if (targetGrade.length > 1) {
          return "Classes: ${targetGrade.join(', ')}";
        } else if (targetGrade.isNotEmpty) {
          return "Class ${targetGrade[0]}";
        }
      } else {
        return "Class ${targetGrade ?? 'N/A'}";
      }
    }

    return "Campus Notice";
  }

  // ==================== CENTERED BLURRED DELETE MODAL ====================
  void _showDeleteModal(
    String id,
    String noticeTitle,
    bool isDarkMode,
    Color modalBg,
    Color textPrimary,
    Color textSecondary,
  ) {
    bool deleting = false;

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Delete',
      pageBuilder: (ctx, anim1, anim2) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Scaffold(
              backgroundColor: Colors.transparent,
              body: Stack(
                children: [
                  GestureDetector(
                    onTap: () {
                      if (!deleting) Navigator.pop(ctx);
                    },
                    child: BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
                      child: Container(
                        color: const Color(0xFF0F172A).withValues(alpha: 0.65),
                      ),
                    ),
                  ),
                  Center(
                    child: Container(
                      margin: const EdgeInsets.symmetric(horizontal: 24),
                      padding: const EdgeInsets.all(32),
                      decoration: BoxDecoration(
                        color: modalBg,
                        borderRadius: BorderRadius.circular(42),
                        border: Border.all(
                          color: isDarkMode
                              ? const Color(0xFF7F1D1D)
                              : const Color(0xFFFFE4E6),
                        ),
                        boxShadow: const [
                          BoxShadow(
                            color: Colors.black26,
                            blurRadius: 40,
                            offset: Offset(0, 20),
                          ),
                        ],
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 78,
                            height: 78,
                            decoration: BoxDecoration(
                              color: isDarkMode
                                  ? const Color(0xFF7F1D1D)
                                      .withValues(alpha: 0.3)
                                  : const Color(0xFFFFF1F2),
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: isDarkMode
                                    ? const Color(0xFF7F1D1D)
                                    : const Color(0xFFFFE4E6),
                              ),
                            ),
                            child: const Icon(
                              Icons.warning_amber_rounded,
                              size: 40,
                              color: Color(0xFFF43F5E),
                            )
                                .animate(onPlay: (c) => c.repeat(reverse: true))
                                .scale(begin: const Offset(0.92, 0.92)),
                          ),
                          const SizedBox(height: 20),
                          Text(
                            "Delete Notice?",
                            style: TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w900,
                              fontStyle: FontStyle.italic,
                              color: textPrimary,
                              letterSpacing: -0.5,
                            ),
                          ),
                          if (noticeTitle.trim().isNotEmpty) ...[
                            const SizedBox(height: 6),
                            Text(
                              noticeTitle,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              textAlign: TextAlign.center,
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFFF43F5E),
                              ),
                            ),
                          ],
                          const SizedBox(height: 8),
                          Text(
                            "This notice will be permanently removed from everyone's Notice Board.",
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                              color: textSecondary,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                          const SizedBox(height: 28),
                          Row(
                            children: [
                              Expanded(
                                child: GestureDetector(
                                  onTap: deleting
                                      ? null
                                      : () => Navigator.pop(ctx),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 16),
                                    decoration: BoxDecoration(
                                      color: isDarkMode
                                          ? const Color(0xFF0F172A)
                                          : const Color(0xFFF8FAFC),
                                      borderRadius: BorderRadius.circular(24),
                                      border: Border.all(
                                        color: isDarkMode
                                            ? const Color(0xFF334155)
                                            : const Color(0xFFE2E8F0),
                                      ),
                                    ),
                                    child: Text(
                                      "Cancel",
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w900,
                                        color: textSecondary,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: GestureDetector(
                                  onTap: deleting
                                      ? null
                                      : () async {
                                          setModalState(() => deleting = true);
                                          try {
                                            await ApiClient.dio
                                                .delete('/notices/$id');
                                            if (ctx.mounted) Navigator.pop(ctx);
                                            if (mounted) {
                                              setState(() {
                                                notices.removeWhere(
                                                    (n) => n['_id'] == id);
                                              });
                                              _showToast(
                                                "Notice deleted permanently 🗑️",
                                              );
                                            }
                                          } catch (e) {
                                            setModalState(
                                                () => deleting = false);
                                            _showToast(
                                              "Delete failed ❌",
                                              isError: true,
                                            );
                                          }
                                        },
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 16),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF43F5E),
                                      borderRadius: BorderRadius.circular(24),
                                      boxShadow: [
                                        BoxShadow(
                                          color: const Color(0xFFF43F5E)
                                              .withValues(alpha: 0.3),
                                          blurRadius: 15,
                                          offset: const Offset(0, 5),
                                        ),
                                      ],
                                    ),
                                    child: deleting
                                        ? const Center(
                                            child: SizedBox(
                                              width: 16,
                                              height: 16,
                                              child: CircularProgressIndicator(
                                                color: Colors.white,
                                                strokeWidth: 2.3,
                                              ),
                                            ),
                                          )
                                        : const Text(
                                            "Yes, Delete",
                                            textAlign: TextAlign.center,
                                            style: TextStyle(
                                              fontSize: 14,
                                              fontWeight: FontWeight.w900,
                                              color: Colors.white,
                                            ),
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
                        .scale(duration: 280.ms, curve: Curves.easeOutBack)
                        .fadeIn(),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  // ==================== CENTERED BLURRED EDIT MODAL ====================
  void _showEditModal(
    Map<String, dynamic> notice,
    bool isDarkMode,
    Color modalBg,
    Color textPrimary,
    Color textSecondary,
    Color borderColor,
  ) {
    final TextEditingController titleCtrl =
        TextEditingController(text: (notice['title'] ?? '').toString());
    final TextEditingController contentCtrl =
        TextEditingController(text: (notice['content'] ?? '').toString());
    String selectedCategory = (notice['category'] ?? 'General').toString();
    if (!_kCategories.contains(selectedCategory)) {
      selectedCategory = 'General';
    }
    bool isUpdating = false;

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Edit',
      pageBuilder: (ctx, anim1, anim2) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Scaffold(
              backgroundColor: Colors.transparent,
              body: Stack(
                children: [
                  GestureDetector(
                    onTap: () {
                      if (!isUpdating) Navigator.pop(ctx);
                    },
                    child: BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
                      child: Container(
                        color: const Color(0xFF0F172A).withValues(alpha: 0.65),
                      ),
                    ),
                  ),
                  Center(
                    child: SingleChildScrollView(
                      padding: EdgeInsets.only(
                        bottom: MediaQuery.of(ctx).viewInsets.bottom,
                      ),
                      child: Container(
                        margin: const EdgeInsets.symmetric(
                            horizontal: 20, vertical: 24),
                        padding: const EdgeInsets.all(26),
                        decoration: BoxDecoration(
                          color: modalBg,
                          borderRadius: BorderRadius.circular(40),
                          border: Border.all(color: borderColor),
                          boxShadow: const [
                            BoxShadow(
                              color: Colors.black26,
                              blurRadius: 40,
                              offset: Offset(0, 20),
                            ),
                          ],
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.all(10),
                                      decoration: BoxDecoration(
                                        color: isDarkMode
                                            ? const Color(0xFF1E3A8A)
                                                .withValues(alpha: 0.3)
                                            : Colors.blue.shade50,
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      child: const Icon(
                                        Icons.edit,
                                        color: Color(0xFF42A5F5),
                                        size: 20,
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Text(
                                      "Edit Notice",
                                      style: TextStyle(
                                        fontSize: 20,
                                        fontWeight: FontWeight.w900,
                                        fontStyle: FontStyle.italic,
                                        color: textPrimary,
                                      ),
                                    ),
                                  ],
                                ),
                                GestureDetector(
                                  onTap: isUpdating
                                      ? null
                                      : () => Navigator.pop(ctx),
                                  child: Container(
                                    padding: const EdgeInsets.all(8),
                                    decoration: BoxDecoration(
                                      color: isDarkMode
                                          ? const Color(0xFF0F172A)
                                          : const Color(0xFFF1F5F9),
                                      borderRadius: BorderRadius.circular(12),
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
                            Text(
                              "CATEGORY",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: textSecondary,
                                letterSpacing: 1.5,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: _kCategories.map((cat) {
                                final bool active = selectedCategory == cat;
                                return GestureDetector(
                                  onTap: () => setModalState(
                                      () => selectedCategory = cat),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 11,
                                      vertical: 6,
                                    ),
                                    decoration: BoxDecoration(
                                      color: active
                                          ? const Color(0xFF42A5F5)
                                          : (isDarkMode
                                              ? const Color(0xFF0F172A)
                                              : const Color(0xFFF8FAFC)),
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(
                                        color: active
                                            ? const Color(0xFF42A5F5)
                                            : borderColor,
                                      ),
                                    ),
                                    child: Text(
                                      cat.toUpperCase(),
                                      style: TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w900,
                                        color: active
                                            ? Colors.white
                                            : textSecondary,
                                      ),
                                    ),
                                  ),
                                );
                              }).toList(),
                            ),
                            const SizedBox(height: 18),
                            Text(
                              "NOTICE TITLE",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: textSecondary,
                                letterSpacing: 1.5,
                              ),
                            ),
                            const SizedBox(height: 8),
                            TextField(
                              controller: titleCtrl,
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.bold,
                                fontStyle: FontStyle.italic,
                                color: textPrimary,
                              ),
                              decoration: InputDecoration(
                                filled: true,
                                fillColor: isDarkMode
                                    ? const Color(0xFF0F172A)
                                    : const Color(0xFFF8FAFC),
                                contentPadding: const EdgeInsets.all(18),
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(22),
                                  borderSide: BorderSide(color: borderColor),
                                ),
                                enabledBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(22),
                                  borderSide: BorderSide(color: borderColor),
                                ),
                                focusedBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(22),
                                  borderSide: const BorderSide(
                                      color: Color(0xFF42A5F5)),
                                ),
                              ),
                            ),
                            const SizedBox(height: 16),
                            Text(
                              "MESSAGE CONTENT",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: textSecondary,
                                letterSpacing: 1.5,
                              ),
                            ),
                            const SizedBox(height: 8),
                            TextField(
                              controller: contentCtrl,
                              maxLines: 5,
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                                fontStyle: FontStyle.italic,
                                color: isDarkMode
                                    ? const Color(0xFFCBD5E1)
                                    : const Color(0xFF475569),
                              ),
                              decoration: InputDecoration(
                                filled: true,
                                fillColor: isDarkMode
                                    ? const Color(0xFF0F172A)
                                    : const Color(0xFFF8FAFC),
                                contentPadding: const EdgeInsets.all(18),
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(22),
                                  borderSide: BorderSide(color: borderColor),
                                ),
                                enabledBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(22),
                                  borderSide: BorderSide(color: borderColor),
                                ),
                                focusedBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(22),
                                  borderSide: const BorderSide(
                                      color: Color(0xFF42A5F5)),
                                ),
                              ),
                            ),
                            const SizedBox(height: 24),
                            Row(
                              children: [
                                Expanded(
                                  child: GestureDetector(
                                    onTap: isUpdating
                                        ? null
                                        : () => Navigator.pop(ctx),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 16),
                                      decoration: BoxDecoration(
                                        color: isDarkMode
                                            ? const Color(0xFF0F172A)
                                            : const Color(0xFFF1F5F9),
                                        borderRadius: BorderRadius.circular(22),
                                      ),
                                      child: Text(
                                        "Cancel",
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w900,
                                          color: textSecondary,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  flex: 2,
                                  child: GestureDetector(
                                    onTap: isUpdating
                                        ? null
                                        : () async {
                                            final t = titleCtrl.text.trim();
                                            final c = contentCtrl.text.trim();
                                            if (t.isEmpty || c.isEmpty) {
                                              _showToast(
                                                "Title and message required! ⚠️",
                                                isError: true,
                                              );
                                              return;
                                            }
                                            setModalState(
                                                () => isUpdating = true);
                                            try {
                                              final response =
                                                  await ApiClient.dio.put(
                                                '/notices/${notice['_id']}',
                                                data: {
                                                  'title': t,
                                                  'content': c,
                                                  'category': selectedCategory,
                                                },
                                              );
                                              if (ctx.mounted) {
                                                Navigator.pop(ctx);
                                              }
                                              if (mounted) {
                                                setState(() {
                                                  final int idx =
                                                      notices.indexWhere(
                                                    (n) =>
                                                        n['_id'] ==
                                                        notice['_id'],
                                                  );
                                                  if (idx != -1) {
                                                    notices[idx] =
                                                        response.data;
                                                  }
                                                });
                                                _showToast(
                                                  "Notice updated successfully ✅",
                                                );
                                              }
                                            } catch (e) {
                                              setModalState(
                                                  () => isUpdating = false);
                                              _showToast(
                                                "Update failed ❌",
                                                isError: true,
                                              );
                                            }
                                          },
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 16),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF42A5F5),
                                        borderRadius: BorderRadius.circular(22),
                                        boxShadow: [
                                          BoxShadow(
                                            color: const Color(0xFF42A5F5)
                                                .withValues(alpha: 0.3),
                                            blurRadius: 15,
                                            offset: const Offset(0, 5),
                                          ),
                                        ],
                                      ),
                                      child: Text(
                                        isUpdating
                                            ? "Syncing..."
                                            : "Save Changes",
                                        textAlign: TextAlign.center,
                                        style: const TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white,
                                        ),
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
                          .scale(duration: 280.ms, curve: Curves.easeOutBack)
                          .fadeIn(),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    ).then((_) {
      titleCtrl.dispose();
      contentCtrl.dispose();
    });
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const CustomLoader();

    final String userRole =
        (currentUser?['role'] ?? '').toString().toLowerCase();
    final bool isMasterAdmin = userRole == 'admin' || userRole == 'superadmin';
    final bool canPublishGlobal =
        hasUserPermission(currentUser, 'manageNotices');
    final bool canPublishLocal =
        userRole == 'teacher' || userRole == 'coordinator';
    final String currentUserId =
        (currentUser?['_id'] ?? currentUser?['id'] ?? '').toString();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;
    final bool isIOS = Platform.isIOS;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF0F172A);
    final Color textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : Colors.grey.shade600;
    final Color subSurface =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    // Smart active categories (only show pills if >1 category exists)
    final List<String> usedCategories = _kCategories
        .where((cat) => notices.any(
              (n) => (n['category'] ?? 'General').toString() == cat,
            ))
        .toList();

    final String q = searchQuery.toLowerCase().trim();
    final List<dynamic> filteredNotices = notices.where((raw) {
      final n = Map<String, dynamic>.from(raw);
      final String cat = (n['category'] ?? 'General').toString();
      if (categoryFilter != 'ALL' && cat != categoryFilter) return false;
      if (q.isEmpty) return true;
      final String targetText = _getTargetLabel(n).toLowerCase();
      final String senderText = (n['postedBy'] is Map
              ? (n['postedBy']['name'] ?? '')
              : (n['authorRole'] ?? ''))
          .toString()
          .toLowerCase();
      return (n['title'] ?? '').toString().toLowerCase().contains(q) ||
          (n['content'] ?? '').toString().toLowerCase().contains(q) ||
          targetText.contains(q) ||
          senderText.contains(q);
    }).toList();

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
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(bottom: 50),
              child: Column(
                children: [
                  // --- HEADER SECTION ---
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.only(top: 60, bottom: 80),
                    decoration: BoxDecoration(
                      color: const Color(0xFF42A5F5),
                      gradient: LinearGradient(
                        colors: isDarkMode
                            ? [const Color(0xFF1E3A8A), const Color(0xFF3B82F6)]
                            : [
                                const Color(0xFF64B5F6),
                                const Color(0xFF42A5F5),
                              ],
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                      ),
                      borderRadius: const BorderRadius.vertical(
                        bottom: Radius.circular(55),
                      ),
                      boxShadow: const [
                        BoxShadow(
                          color: Colors.black12,
                          blurRadius: 15,
                          offset: Offset(0, 10),
                        ),
                      ],
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 24),
                      child: Column(
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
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
                                    color: Colors.white.withValues(alpha: 0.2),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                      color:
                                          Colors.white.withValues(alpha: 0.15),
                                    ),
                                  ),
                                  child: const Icon(
                                    Icons.arrow_back,
                                    color: Colors.white,
                                    size: 24,
                                  ),
                                ),
                              ),
                              Column(
                                children: [
                                  const Text(
                                    "Notice board",
                                    style: TextStyle(
                                      fontSize: 34,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                      letterSpacing: -1,
                                    ),
                                  ),
                                  Text(
                                    "ANNOUNCEMENTS",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                      color:
                                          Colors.white.withValues(alpha: 0.85),
                                      letterSpacing: 2,
                                    ),
                                  ),
                                ],
                              ),
                              if (isMasterAdmin || canPublishGlobal || canPublishLocal)
                             GestureDetector(
                               onTap: () async {
                                 await context.push(
                                   (isMasterAdmin || canPublishGlobal)
                                       ? '/admin/global-notice'
                                       : '/teacher/notices',
                                 );
                                 if (mounted) _fetchNotices();
                               },
                               child: Container(
                                 padding: const EdgeInsets.all(10),
                                 decoration: BoxDecoration(
                                   color: Colors.white,
                                   borderRadius: BorderRadius.circular(16),
                                 ),
                                 child: const Icon(
                                   Icons.add_rounded,
                                   color: Color(0xFF1E6FD9),
                                   size: 24,
                                 ),
                               ),
                             )
                           else
                             Container(
                               padding: const EdgeInsets.all(10),
                               decoration: BoxDecoration(
                                 color: Colors.white.withValues(alpha: 0.2),
                                 borderRadius: BorderRadius.circular(16),
                                 border: Border.all(
                                   color: Colors.white.withValues(alpha: 0.15),
                                 ),
                               ),
                               child: const Icon(
                                 Icons.campaign,
                                 color: Colors.white,
                                 size: 24,
                               ),
                             ),
                            ],
                          ),
                          if (isMasterAdmin)
                            Padding(
                              padding: const EdgeInsets.only(top: 14),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  const Icon(Icons.security,
                                      color: Colors.white, size: 14),
                                  const SizedBox(width: 6),
                                  Text(
                                    "ADMIN CONTROL • ${notices.length} TOTAL",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w900,
                                      color:
                                          Colors.white.withValues(alpha: 0.9),
                                      letterSpacing: 2.5,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),

                  // --- BODY SECTION ---
                  Transform.translate(
                    offset: const Offset(0, -40),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 20),
                      child: Column(
                        children: [
                          // SEARCH + SMART CATEGORY PILLS (Only shown if notices exist)
                          if (notices.isNotEmpty) ...[
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 400),
                              padding: const EdgeInsets.all(14),
                              margin: const EdgeInsets.only(bottom: 18),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(28),
                                border: Border.all(color: borderColor),
                                boxShadow: const [
                                  BoxShadow(
                                    color: Colors.black12,
                                    blurRadius: 12,
                                    offset: Offset(0, 4),
                                  ),
                                ],
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Container(
                                    decoration: BoxDecoration(
                                      color: subSurface,
                                      borderRadius: BorderRadius.circular(18),
                                      border: Border.all(color: borderColor),
                                    ),
                                    child: TextField(
                                      controller: _searchController,
                                      onChanged: (v) =>
                                          setState(() => searchQuery = v),
                                      style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.bold,
                                        color: textPrimary,
                                      ),
                                      decoration: InputDecoration(
                                        prefixIcon: Icon(
                                          Icons.search_rounded,
                                          color: textSecondary,
                                          size: 20,
                                        ),
                                        suffixIcon: searchQuery.isNotEmpty
                                            ? GestureDetector(
                                                onTap: () {
                                                  _searchController.clear();
                                                  setState(
                                                      () => searchQuery = '');
                                                },
                                                child: Icon(
                                                  Icons.close_rounded,
                                                  color: textSecondary,
                                                  size: 18,
                                                ),
                                              )
                                            : null,
                                        hintText:
                                            "Search notice, sender or target...",
                                        hintStyle: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                          color: textSecondary,
                                        ),
                                        border: InputBorder.none,
                                        contentPadding:
                                            const EdgeInsets.symmetric(
                                          vertical: 13,
                                        ),
                                      ),
                                    ),
                                  ),

                                  // Smart Category Filter Pills (Sirf tab jab > 1 category ho)
                                  if (usedCategories.length > 1) ...[
                                    const SizedBox(height: 10),
                                    SizedBox(
                                      height: 34,
                                      child: ListView(
                                        scrollDirection: Axis.horizontal,
                                        children: ['ALL', ...usedCategories]
                                            .map((cat) {
                                          final bool active =
                                              categoryFilter == cat;
                                          return GestureDetector(
                                            onTap: () => setState(
                                                () => categoryFilter = cat),
                                            child: Container(
                                              margin: const EdgeInsets.only(
                                                  right: 8),
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                horizontal: 13,
                                                vertical: 7,
                                              ),
                                              decoration: BoxDecoration(
                                                color: active
                                                    ? const Color(0xFF42A5F5)
                                                    : subSurface,
                                                borderRadius:
                                                    BorderRadius.circular(12),
                                                border: Border.all(
                                                  color: active
                                                      ? const Color(0xFF42A5F5)
                                                      : borderColor,
                                                ),
                                              ),
                                              child: Center(
                                                child: Text(
                                                  cat == 'ALL'
                                                      ? 'ALL (${notices.length})'
                                                      : cat.toUpperCase(),
                                                  style: TextStyle(
                                                    fontSize: 9.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: active
                                                        ? Colors.white
                                                        : textSecondary,
                                                    letterSpacing: 0.7,
                                                  ),
                                                ),
                                              ),
                                            ),
                                          );
                                        }).toList(),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],

                          // NOTICES LIST OR EMPTY STATE
                          if (filteredNotices.isNotEmpty)
                            Column(
                              children:
                                  filteredNotices.asMap().entries.map((entry) {
                                final int i = entry.key;
                                final Map<String, dynamic> n =
                                    Map<String, dynamic>.from(entry.value);

                                final String postedById = n['postedBy'] is Map
                                    ? (n['postedBy']['_id'] ?? '').toString()
                                    : (n['postedBy'] ?? '').toString();
                                final bool isOwner = postedById.isNotEmpty &&
                                    postedById == currentUserId;
                                final bool hasControl =
                                    isMasterAdmin || isOwner;

                                final String targetLabel = _getTargetLabel(n);
                                final String cat =
                                    (n['category'] ?? 'General').toString();
                                final Color catColor = _categoryColor(cat);
                                final bool isUrgent = cat == 'Urgent';

                                final String authorRoleKey =
                                    (n['authorRole'] ?? 'admin')
                                        .toString()
                                        .toLowerCase();
                                final String authorRoleLabel =
                                    _kRoleLabels[authorRoleKey] ??
                                        (n['authorRole'] ?? 'Admin').toString();

                                final String senderName = n['postedBy'] is Map
                                    ? (n['postedBy']['name'] ?? authorRoleLabel)
                                        .toString()
                                    : authorRoleLabel;

                                final List<dynamic> targetUsers =
                                    (n['targetUsers'] is List)
                                        ? (n['targetUsers'] as List)
                                            .where((u) =>
                                                u is Map && u['name'] != null)
                                            .toList()
                                        : [];
                                final int seenCount = n['viewedBy'] is List
                                    ? (n['viewedBy'] as List).length
                                    : 0;
                                final bool isExpanded =
                                    expandedRecipientsId == n['_id'];

                                String dateStr = "N/A";
                                if (n['createdAt'] != null) {
                                  final dt = DateTime.tryParse(
                                      n['createdAt'].toString());
                                  if (dt != null) {
                                    dateStr = DateFormat('dd MMM yyyy')
                                        .format(dt.toLocal());
                                  }
                                }

                                return AnimatedContainer(
                                  duration: const Duration(milliseconds: 400),
                                  margin: const EdgeInsets.only(bottom: 18),
                                  padding: const EdgeInsets.all(24),
                                  decoration: BoxDecoration(
                                    color: cardColor,
                                    borderRadius: BorderRadius.circular(36),
                                    border: Border.all(
                                      color: isUrgent
                                          ? const Color(0xFFF43F5E)
                                              .withValues(alpha: 0.55)
                                          : (isMasterAdmin
                                              ? (isDarkMode
                                                  ? const Color(0xFF1E3A8A)
                                                  : Colors.blue.shade100)
                                              : borderColor),
                                      width: isUrgent ? 1.5 : 1,
                                    ),
                                    boxShadow: [
                                      BoxShadow(
                                        color: isUrgent
                                            ? const Color(0xFFF43F5E)
                                                .withValues(alpha: 0.1)
                                            : Colors.black12,
                                        blurRadius: 14,
                                        offset: const Offset(0, 5),
                                      ),
                                    ],
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      // Top Badges + Date
                                      Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.spaceBetween,
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Expanded(
                                            child: Wrap(
                                              spacing: 6,
                                              runSpacing: 6,
                                              children: [
                                                // Category Tag
                                                Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                    horizontal: 10,
                                                    vertical: 5,
                                                  ),
                                                  decoration: BoxDecoration(
                                                    color: catColor.withValues(
                                                      alpha: isDarkMode
                                                          ? 0.22
                                                          : 0.12,
                                                    ),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            10),
                                                    border: Border.all(
                                                      color:
                                                          catColor.withValues(
                                                              alpha: 0.35),
                                                    ),
                                                  ),
                                                  child: Text(
                                                    cat.toUpperCase(),
                                                    style: TextStyle(
                                                      fontSize: 9,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: catColor,
                                                      letterSpacing: 0.8,
                                                    ),
                                                  ),
                                                ),
                                                // Sender Role Tag
                                                Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                    horizontal: 10,
                                                    vertical: 5,
                                                  ),
                                                  decoration: BoxDecoration(
                                                    color:
                                                        const Color(0xFF42A5F5),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            10),
                                                  ),
                                                  child: Text(
                                                    authorRoleLabel
                                                        .toUpperCase(),
                                                    style: const TextStyle(
                                                      fontSize: 9,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: Colors.white,
                                                      letterSpacing: 0.7,
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          Row(
                                            children: [
                                              const Icon(
                                                Icons.access_time,
                                                size: 13,
                                                color: Color(0xFF94A3B8),
                                              ),
                                              const SizedBox(width: 4),
                                              Text(
                                                dateStr,
                                                style: const TextStyle(
                                                  fontSize: 10.5,
                                                  fontWeight: FontWeight.w900,
                                                  fontStyle: FontStyle.italic,
                                                  color: Color(0xFF94A3B8),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),

                                      const SizedBox(height: 10),

                                      // "To: ..." Recipient Badge
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 10,
                                          vertical: 5,
                                        ),
                                        decoration: BoxDecoration(
                                          color: subSurface,
                                          borderRadius:
                                              BorderRadius.circular(10),
                                          border:
                                              Border.all(color: borderColor),
                                        ),
                                        child: Text(
                                          "TO: $targetLabel",
                                          style: TextStyle(
                                            fontSize: 9,
                                            fontWeight: FontWeight.w900,
                                            color: textSecondary,
                                            letterSpacing: 0.6,
                                          ),
                                        ),
                                      ),

                                      const SizedBox(height: 16),

                                      // Title (iOS/Android font scaling preserved)
                                      Text(
                                        (n['title'] ?? 'UNTITLED')
                                            .toString()
                                            .toUpperCase(),
                                        style: TextStyle(
                                          fontSize: isIOS ? 18 : 15,
                                          fontWeight: FontWeight.w900,
                                          fontStyle: FontStyle.italic,
                                          color: textPrimary,
                                          height: 1.2,
                                        ),
                                      ),
                                      const SizedBox(height: 10),

                                      // Message Content
                                      Text(
                                        (n['content'] ?? '').toString(),
                                        style: TextStyle(
                                          fontSize: isIOS ? 13 : 11,
                                          fontWeight: FontWeight.w600,
                                          fontStyle: FontStyle.italic,
                                          color: textSecondary,
                                          height: 1.55,
                                        ),
                                      ),

                                      // Expandable Specific Recipients (For Admin / Sender)
                                      if (hasControl &&
                                          targetUsers.isNotEmpty) ...[
                                        const SizedBox(height: 14),
                                        GestureDetector(
                                          onTap: () {
                                            setState(() {
                                              expandedRecipientsId =
                                                  isExpanded ? null : n['_id'];
                                            });
                                          },
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 11,
                                              vertical: 6,
                                            ),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF42A5F5)
                                                  .withValues(alpha: 0.12),
                                              borderRadius:
                                                  BorderRadius.circular(11),
                                            ),
                                            child: Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                const Icon(
                                                  Icons.people_alt_rounded,
                                                  size: 13,
                                                  color: Color(0xFF42A5F5),
                                                ),
                                                const SizedBox(width: 5),
                                                Text(
                                                  "VIEW ${targetUsers.length} RECIPIENT${targetUsers.length > 1 ? 'S' : ''}",
                                                  style: const TextStyle(
                                                    fontSize: 9.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: Color(0xFF42A5F5),
                                                    letterSpacing: 0.6,
                                                  ),
                                                ),
                                                const SizedBox(width: 4),
                                                Icon(
                                                  isExpanded
                                                      ? Icons
                                                          .keyboard_arrow_up_rounded
                                                      : Icons
                                                          .keyboard_arrow_down_rounded,
                                                  size: 15,
                                                  color:
                                                      const Color(0xFF42A5F5),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                        if (isExpanded) ...[
                                          const SizedBox(height: 10),
                                          Container(
                                            width: double.infinity,
                                            padding: const EdgeInsets.all(10),
                                            decoration: BoxDecoration(
                                              color: subSurface,
                                              borderRadius:
                                                  BorderRadius.circular(16),
                                              border: Border.all(
                                                  color: borderColor),
                                            ),
                                            child: Wrap(
                                              spacing: 6,
                                              runSpacing: 6,
                                              children: targetUsers.map((u) {
                                                final String r =
                                                    (u['role'] ?? '')
                                                        .toString()
                                                        .toLowerCase();
                                                final String sub = r ==
                                                        'student'
                                                    ? "Class ${u['grade'] ?? 'N/A'}"
                                                    : (_kRoleLabels[r] ?? r);
                                                return Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                    horizontal: 9,
                                                    vertical: 5,
                                                  ),
                                                  decoration: BoxDecoration(
                                                    color: cardColor,
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            10),
                                                    border: Border.all(
                                                        color: borderColor),
                                                  ),
                                                  child: Text(
                                                    "${u['name']} ($sub)",
                                                    style: TextStyle(
                                                      fontSize: 10,
                                                      fontWeight:
                                                          FontWeight.bold,
                                                      color: textPrimary,
                                                    ),
                                                  ),
                                                );
                                              }).toList(),
                                            ),
                                          ),
                                        ],
                                      ],

                                      const SizedBox(height: 16),
                                      Divider(
                                        color: isDarkMode
                                            ? const Color(0xFF334155)
                                            : const Color(0xFFF1F5F9),
                                        thickness: 1,
                                      ),
                                      const SizedBox(height: 12),

                                      // Footer: Sender + Seen By + Edit/Delete Controls
                                      Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.spaceBetween,
                                        children: [
                                          Expanded(
                                            child: Wrap(
                                              spacing: 8,
                                              runSpacing: 4,
                                              crossAxisAlignment:
                                                  WrapCrossAlignment.center,
                                              children: [
                                                Text(
                                                  "By: $senderName",
                                                  style: const TextStyle(
                                                    fontSize: 11.5,
                                                    fontWeight: FontWeight.bold,
                                                    fontStyle: FontStyle.italic,
                                                    color: Color(0xFF94A3B8),
                                                  ),
                                                ),
                                                if (hasControl)
                                                  Container(
                                                    padding: const EdgeInsets
                                                        .symmetric(
                                                      horizontal: 8,
                                                      vertical: 3,
                                                    ),
                                                    decoration: BoxDecoration(
                                                      color: subSurface,
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                              10),
                                                      border: Border.all(
                                                          color: borderColor),
                                                    ),
                                                    child: Row(
                                                      mainAxisSize:
                                                          MainAxisSize.min,
                                                      children: [
                                                        const Icon(
                                                          Icons
                                                              .visibility_outlined,
                                                          size: 11,
                                                          color:
                                                              Color(0xFF94A3B8),
                                                        ),
                                                        const SizedBox(
                                                            width: 4),
                                                        Text(
                                                          "Seen by $seenCount",
                                                          style:
                                                              const TextStyle(
                                                            fontSize: 9.5,
                                                            fontWeight:
                                                                FontWeight.w900,
                                                            color: Color(
                                                                0xFF94A3B8),
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                              ],
                                            ),
                                          ),
                                          if (hasControl)
                                            Row(
                                              children: [
                                                GestureDetector(
                                                  onTap: () => _showEditModal(
                                                    n,
                                                    isDarkMode,
                                                    cardColor,
                                                    textPrimary,
                                                    textSecondary,
                                                    borderColor,
                                                  ),
                                                  child: Container(
                                                    padding:
                                                        const EdgeInsets.all(9),
                                                    decoration: BoxDecoration(
                                                      color: isDarkMode
                                                          ? const Color(
                                                                  0xFF1E3A8A)
                                                              .withValues(
                                                                  alpha: 0.35)
                                                          : Colors.blue.shade50,
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                              12),
                                                      border: Border.all(
                                                        color: isDarkMode
                                                            ? const Color(
                                                                0xFF1E3A8A)
                                                            : Colors
                                                                .blue.shade100,
                                                      ),
                                                    ),
                                                    child: const Icon(
                                                      Icons.edit,
                                                      size: 17,
                                                      color: Color(0xFF42A5F5),
                                                    ),
                                                  ),
                                                ),
                                                const SizedBox(width: 8),
                                                GestureDetector(
                                                  onTap: () => _showDeleteModal(
                                                    n['_id'].toString(),
                                                    (n['title'] ?? '')
                                                        .toString(),
                                                    isDarkMode,
                                                    cardColor,
                                                    textPrimary,
                                                    textSecondary,
                                                  ),
                                                  child: Container(
                                                    padding:
                                                        const EdgeInsets.all(9),
                                                    decoration: BoxDecoration(
                                                      color: isDarkMode
                                                          ? const Color(
                                                                  0xFF7F1D1D)
                                                              .withValues(
                                                                  alpha: 0.35)
                                                          : const Color(
                                                              0xFFFFF1F2),
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                              12),
                                                      border: Border.all(
                                                        color: isDarkMode
                                                            ? const Color(
                                                                0xFF7F1D1D)
                                                            : const Color(
                                                                0xFFFFE4E6),
                                                      ),
                                                    ),
                                                    child: const Icon(
                                                      Icons.delete_outline,
                                                      size: 17,
                                                      color: Color(0xFFF43F5E),
                                                    ),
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
                                    .fadeIn(
                                        delay: Duration(
                                            milliseconds: 60 * (i > 6 ? 6 : i)))
                                    .slideY(begin: 0.08);
                              }).toList(),
                            )
                          else
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 400),
                              width: double.infinity,
                              padding: const EdgeInsets.symmetric(
                                vertical: 56,
                                horizontal: 28,
                              ),
                              decoration: BoxDecoration(
                                color: cardColor,
                                borderRadius: BorderRadius.circular(48),
                                border:
                                    Border.all(color: borderColor, width: 1.5),
                              ),
                              child: Column(
                                children: [
                                  Icon(
                                    Icons.campaign,
                                    size: 72,
                                    color: isDarkMode
                                        ? const Color(0xFF334155)
                                        : const Color(0xFFE2E8F0),
                                  ),
                                  const SizedBox(height: 18),
                                  Text(
                                    searchQuery.isNotEmpty ||
                                            categoryFilter != 'ALL'
                                        ? "No matching notices found"
                                        : "No notices available found 📢",
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.bold,
                                      fontStyle: FontStyle.italic,
                                      color: Color(0xFF94A3B8),
                                    ),
                                  ),
                                ],
                              ),
                            ).animate().fadeIn().scale(
                                  begin: const Offset(0.92, 0.92),
                                ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
