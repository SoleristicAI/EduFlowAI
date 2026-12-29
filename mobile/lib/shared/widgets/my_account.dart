import 'dart:convert';
import 'dart:io';
import 'dart:ui';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/constants/app_config.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../features/auth/providers/auth_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class MyAccount extends ConsumerStatefulWidget {
  const MyAccount({super.key});

  @override
  ConsumerState<MyAccount> createState() => _MyAccountState();
}

class _NavbarHeader extends StatelessWidget {
  final VoidCallback onBackPressed;
  final VoidCallback? onTitlePressed;
  final VoidCallback? onCameraPressed;
  final String title;
  final String subtitle;
  final bool isDarkMode;

  const _NavbarHeader({
    required this.onBackPressed,
    this.onTitlePressed,
    this.onCameraPressed,
    required this.title,
    required this.subtitle,
    required this.isDarkMode,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.only(top: 58, bottom: 88, left: 22, right: 22),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: isDarkMode
              ? [const Color(0xFF1E3A8A), const Color(0xFF3B82F6)]
              : [const Color(0xFF64B5F6), const Color(0xFF42A5F5)],
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
        ),
        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(52)),
        boxShadow: const [
          BoxShadow(
            color: Colors.black12,
            blurRadius: 15,
            offset: Offset(0, 10),
          ),
        ],
      ),
      child: Row(
        children: [
          GestureDetector(
            onTap: onBackPressed,
            child: Container(
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: Colors.white.withValues(alpha: 0.3)),
              ),
              child:
                  const Icon(Icons.arrow_back, color: Colors.white, size: 22),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: GestureDetector(
              onTap: onTitlePressed,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          title,
                          style: const TextStyle(
                            fontSize: 21,
                            fontWeight: FontWeight.w900,
                            color: Colors.white,
                            fontStyle: FontStyle.italic,
                            letterSpacing: -0.4,
                          ),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(width: 4),
                      const Icon(
                        Icons.keyboard_arrow_down_rounded,
                        color: Colors.white,
                        size: 22,
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 9.5,
                      fontWeight: FontWeight.w800,
                      color: Colors.white.withValues(alpha: 0.85),
                      letterSpacing: 1.2,
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (onCameraPressed != null)
            GestureDetector(
              onTap: onCameraPressed,
              child: Container(
                padding: const EdgeInsets.all(11),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(16),
                  border:
                      Border.all(color: Colors.white.withValues(alpha: 0.3)),
                ),
                child: const Icon(
                  Icons.camera_alt_rounded,
                  color: Colors.white,
                  size: 20,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _MyAccountState extends ConsumerState<MyAccount> {
  bool isInitialLoading = true;
  bool isUploading = false;
  bool isSwitching = false;
  bool copiedId = false;

  Map<String, dynamic>? user;
  Map<String, dynamic>? schoolData;
  String? avatarPreview;
  List<dynamic> savedAccounts = [];

  @override
  void initState() {
    super.initState();
    _loadProfileData();
  }

  Future<void> _loadProfileData({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isInitialLoading = true);

    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');

      if (userStr != null) {
        user = Map<String, dynamic>.from(jsonDecode(userStr));
        _sanitizeAvatarPath();

        final accountsJson = prefs.getString('saved_accounts');
        if (accountsJson != null) {
          savedAccounts = List<dynamic>.from(jsonDecode(accountsJson));
        } else {
          savedAccounts = [user];
        }

        // Safely sync latest profile fields (employeeId, father/mother, address, avatar) from backend
        final String? uid = (user?['_id'] ?? user?['id'])?.toString();
        if (uid != null && uid.isNotEmpty) {
          try {
            final freshRes = await ApiClient.dio.get('/users/$uid');
            if (freshRes.data is Map) {
              final freshMap = Map<String, dynamic>.from(freshRes.data);
              // Preserve token & schoolData from local session
              final merged = <String, dynamic>{
                ...user!,
                ...freshMap,
                if (user!['token'] != null) 'token': user!['token'],
                if (user!['schoolData'] != null)
                  'schoolData': user!['schoolData'],
              };
              user = merged;
              _sanitizeAvatarPath();
              await prefs.setString('user', jsonEncode(user));

              final int idx = savedAccounts.indexWhere(
                (acc) => (acc['_id'] ?? acc['id'])?.toString() == uid,
              );
              if (idx != -1) {
                savedAccounts[idx] = {
                  ...Map<String, dynamic>.from(savedAccounts[idx]),
                  ...merged,
                };
                await prefs.setString(
                  'saved_accounts',
                  jsonEncode(savedAccounts),
                );
              }
            }
          } catch (_) {
            // Keep cached user seamlessly if offline
          }
        }
      }

      if (user?['role'] == 'admin') {
        final response = await ApiClient.dio.get('/school/subscription-status');
        if (response.data != null) {
          schoolData = response.data['school'];
        }
      }
    } catch (e) {
      debugPrint("Profile Load Error: $e");
    } finally {
      if (mounted) {
        setState(() => isInitialLoading = false);
      }
    }
  }

  void _sanitizeAvatarPath() {
    if (user?['avatar'] != null && user!['avatar'].toString().isNotEmpty) {
      avatarPreview = AppConfig.getAbsoluteUrl(user!['avatar'].toString());
    } else {
      avatarPreview = null;
    }
  }

  Future<void> _handleRefresh() async {
    await _loadProfileData(isRefresh: true);
  }

  Future<void> _copyPrimaryId(String val) async {
    if (val.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: val));
    if (mounted) {
      setState(() => copiedId = true);
      _showToast("Copied: $val");
      Future.delayed(const Duration(seconds: 2), () {
        if (mounted) setState(() => copiedId = false);
      });
    }
  }

  // ==================== UPGRADED PHOTO UPLOAD SHEET (PREVIEW & CONFIRM) ====================
  void _openPhotoUploadSheet(
    bool isDarkMode,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSecondary,
    Color boxBg,
  ) {
    final ImagePicker picker = ImagePicker();
    XFile? stagedFile;
    int stagedBytes = 0;
    bool uploadingNow = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            Future<void> pickFrom(ImageSource source) async {
              final XFile? picked = await picker.pickImage(
                source: source,
                imageQuality: 65,
              );
              if (picked == null) return;

              final int size = await File(picked.path).length();
              if (size > 5 * 1024 * 1024) {
                _showToast("Image too large! Max 5MB allowed. ⚠️",
                    isError: true);
                return;
              }
              setSheetState(() {
                stagedFile = picked;
                stagedBytes = size;
              });
            }

            Future<void> uploadStaged() async {
              if (stagedFile == null) return;
              setSheetState(() => uploadingNow = true);
              if (mounted) setState(() => isUploading = true);

              try {
                String fileName = stagedFile!.name;
                if (!fileName.contains('.')) fileName = '$fileName.jpg';

                final formData = FormData.fromMap({
                  'avatar': await MultipartFile.fromFile(
                    stagedFile!.path,
                    filename: fileName,
                  ),
                });

                final response = await ApiClient.dio.put(
                  '/auth/update-profile',
                  data: formData,
                );

                if (response.data != null && response.data['avatar'] != null) {
                  final prefs = await SharedPreferences.getInstance();
                  user!['avatar'] = response.data['avatar'];
                  await prefs.setString('user', jsonEncode(user));

                  final int index = savedAccounts.indexWhere(
                    (acc) =>
                        (acc['_id'] ?? acc['id']) ==
                        (user?['_id'] ?? user?['id']),
                  );
                  if (index != -1) {
                    savedAccounts[index]['avatar'] = response.data['avatar'];
                    await prefs.setString(
                      'saved_accounts',
                      jsonEncode(savedAccounts),
                    );
                  }

                  if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                  if (mounted) {
                    setState(() => _sanitizeAvatarPath());
                    _showToast("Profile photo updated successfully! ✅");
                  }
                }
              } catch (e) {
                String err = "Upload failed! Check network. ⚠️";
                if (e is DioException) {
                  err = e.response?.data?['message'] ?? err;
                }
                setSheetState(() => uploadingNow = false);
                _showToast(err, isError: true);
              } finally {
                if (mounted) setState(() => isUploading = false);
              }
            }

            return Container(
              padding: const EdgeInsets.fromLTRB(24, 14, 24, 28),
              decoration: BoxDecoration(
                color: cardColor,
                borderRadius:
                    const BorderRadius.vertical(top: Radius.circular(36)),
                border: Border(top: BorderSide(color: cardBorder, width: 1.5)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 48,
                    height: 5,
                    margin: const EdgeInsets.only(bottom: 18),
                    decoration: BoxDecoration(
                      color: cardBorder,
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFF42A5F5)
                                  .withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: const Icon(
                              Icons.camera_alt_rounded,
                              color: Color(0xFF42A5F5),
                              size: 20,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "Update Profile Photo",
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w900,
                                  color: textPrimary,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                              Text(
                                "JPG, PNG or WEBP • Max 5MB",
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.bold,
                                  color: textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      GestureDetector(
                        onTap:
                            uploadingNow ? null : () => Navigator.pop(sheetCtx),
                        child: Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: boxBg,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Icon(
                            Icons.close_rounded,
                            color: textSecondary,
                            size: 19,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 22),

                  // Preview or Source Picker
                  if (stagedFile != null) ...[
                    Container(
                      width: 132,
                      height: 132,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: const Color(0xFF42A5F5),
                          width: 4,
                        ),
                        boxShadow: const [
                          BoxShadow(
                            color: Colors.black26,
                            blurRadius: 16,
                            offset: Offset(0, 8),
                          ),
                        ],
                      ),
                      child: ClipOval(
                        child: Image.file(
                          File(stagedFile!.path),
                          fit: BoxFit.cover,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      "${(stagedBytes / 1024).toStringAsFixed(0)} KB • Ready to upload",
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.bold,
                        color: textSecondary,
                      ),
                    ),
                    const SizedBox(height: 10),
                    GestureDetector(
                      onTap: uploadingNow
                          ? null
                          : () => setSheetState(() => stagedFile = null),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.refresh_rounded,
                            size: 14,
                            color: Color(0xFF42A5F5),
                          ),
                          SizedBox(width: 5),
                          Text(
                            "CHOOSE DIFFERENT PHOTO",
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF42A5F5),
                              letterSpacing: 0.8,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ] else ...[
                    Row(
                      children: [
                        Expanded(
                          child: GestureDetector(
                            onTap: () => pickFrom(ImageSource.gallery),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 22),
                              decoration: BoxDecoration(
                                color: boxBg,
                                borderRadius: BorderRadius.circular(24),
                                border: Border.all(color: cardBorder),
                              ),
                              child: Column(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF42A5F5)
                                          .withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(16),
                                    ),
                                    child: const Icon(
                                      Icons.photo_library_rounded,
                                      color: Color(0xFF42A5F5),
                                      size: 24,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  Text(
                                    "GALLERY",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                      letterSpacing: 1,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: GestureDetector(
                            onTap: () => pickFrom(ImageSource.camera),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 22),
                              decoration: BoxDecoration(
                                color: boxBg,
                                borderRadius: BorderRadius.circular(24),
                                border: Border.all(color: cardBorder),
                              ),
                              child: Column(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF10B981)
                                          .withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(16),
                                    ),
                                    child: const Icon(
                                      Icons.photo_camera_rounded,
                                      color: Color(0xFF10B981),
                                      size: 24,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  Text(
                                    "CAMERA",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                      letterSpacing: 1,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],

                  const SizedBox(height: 22),
                  Row(
                    children: [
                      Expanded(
                        child: GestureDetector(
                          onTap: uploadingNow
                              ? null
                              : () => Navigator.pop(sheetCtx),
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 15),
                            decoration: BoxDecoration(
                              color: boxBg,
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: cardBorder),
                            ),
                            child: Text(
                              "CANCEL",
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: textSecondary,
                                letterSpacing: 1.2,
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        flex: 2,
                        child: GestureDetector(
                          onTap: (stagedFile == null || uploadingNow)
                              ? null
                              : uploadStaged,
                          child: Opacity(
                            opacity: stagedFile == null ? 0.45 : 1,
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 15),
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(
                                  colors: [
                                    Color(0xFF42A5F5),
                                    Color(0xFF2563EB),
                                  ],
                                ),
                                borderRadius: BorderRadius.circular(18),
                              ),
                              child: uploadingNow
                                  ? const Center(
                                      child: SizedBox(
                                        width: 17,
                                        height: 17,
                                        child: CircularProgressIndicator(
                                          color: Colors.white,
                                          strokeWidth: 2.3,
                                        ),
                                      ),
                                    )
                                  : const Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          Icons.check_rounded,
                                          color: Colors.white,
                                          size: 16,
                                        ),
                                        SizedBox(width: 6),
                                        Text(
                                          "SAVE PHOTO",
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w900,
                                            color: Colors.white,
                                            letterSpacing: 1.2,
                                          ),
                                        ),
                                      ],
                                    ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  // ==================== FULL-SIZE AVATAR LIGHTBOX ====================
  void _showAvatarLightbox() {
    if (avatarPreview == null || avatarPreview!.isEmpty) return;

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'AvatarLightbox',
      transitionDuration: const Duration(milliseconds: 240),
      pageBuilder: (dialogCtx, _, __) {
        return Scaffold(
          backgroundColor: Colors.transparent,
          body: Stack(
            children: [
              GestureDetector(
                onTap: () => Navigator.pop(dialogCtx),
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
                  child: Container(
                    color: Colors.black.withValues(alpha: 0.8),
                  ),
                ),
              ),
              Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Align(
                        alignment: Alignment.centerRight,
                        child: GestureDetector(
                          onTap: () => Navigator.pop(dialogCtx),
                          child: Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.16),
                              shape: BoxShape.circle,
                            ),
                            child: const Icon(
                              Icons.close_rounded,
                              color: Colors.white,
                              size: 22,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(28),
                        child: ConstrainedBox(
                          constraints: BoxConstraints(
                            maxHeight:
                                MediaQuery.of(context).size.height * 0.65,
                          ),
                          child: InteractiveViewer(
                            child: Image.network(
                              avatarPreview!,
                              fit: BoxFit.contain,
                              errorBuilder: (_, __, ___) => const Icon(
                                Icons.broken_image_rounded,
                                color: Colors.white54,
                                size: 64,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ).animate().scale(
                      begin: const Offset(0.92, 0.92),
                      duration: 240.ms,
                      curve: Curves.easeOutBack,
                    ),
              ),
            ],
          ),
        );
      },
    );
  }

  // ==================== MULTI-ACCOUNT SWITCHER SHEET (PRESERVED) ====================
  void _showAccountsBottomSheet(
    bool isDarkMode,
    Color cardBg,
    Color cardBorder,
    Color textColorPrimary,
  ) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) {
        return Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: cardBg,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(40)),
            border: Border.all(color: cardBorder),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 50,
                  height: 5,
                  decoration: BoxDecoration(
                    color: Colors.grey.withValues(alpha: 0.3),
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    "SWITCH ACCOUNTS",
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF42A5F5),
                      letterSpacing: 2,
                      fontStyle: FontStyle.italic,
                    ),
                  ),
                  Text(
                    "${savedAccounts.length} SAVED",
                    style: const TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      color: Colors.grey,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 230),
                child: RawScrollbar(
                  thumbColor: isDarkMode ? Colors.white24 : Colors.black26,
                  radius: const Radius.circular(10),
                  thickness: 4,
                  child: SingleChildScrollView(
                    physics: const BouncingScrollPhysics(),
                    padding: const EdgeInsets.only(right: 8),
                    child: Column(
                      children: savedAccounts.map((acc) {
                        final bool isCurrent = (acc['_id'] ?? acc['id']) ==
                            (user?['_id'] ?? user?['id']);
                        final String avatarUrl = acc['avatar'] != null
                            ? AppConfig.getAbsoluteUrl(acc['avatar'])
                            : '';

                        return Container(
                          margin: const EdgeInsets.only(bottom: 12),
                          decoration: BoxDecoration(
                            color: isCurrent
                                ? const Color(0xFF42A5F5).withValues(alpha: 0.1)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: isCurrent
                                  ? const Color(0xFF42A5F5)
                                  : cardBorder,
                            ),
                          ),
                          child: ListTile(
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 16,
                              vertical: 4,
                            ),
                            leading: CircleAvatar(
                              backgroundColor: const Color(0xFF42A5F5)
                                  .withValues(alpha: 0.2),
                              backgroundImage: avatarUrl.isNotEmpty
                                  ? NetworkImage(avatarUrl)
                                  : null,
                              child: avatarUrl.isEmpty
                                  ? Text(
                                      acc['name']?[0]?.toUpperCase() ?? 'U',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        color: Color(0xFF42A5F5),
                                      ),
                                    )
                                  : null,
                            ),
                            title: Text(
                              (acc['name'] ?? 'User').toString().toUpperCase(),
                              style: TextStyle(
                                fontWeight: FontWeight.w900,
                                fontSize: 14,
                                color: textColorPrimary,
                                fontStyle: FontStyle.italic,
                              ),
                            ),
                            subtitle: Text(
                              acc['role'] == 'student'
                                  ? "CLASS: ${acc['grade'] ?? 'N/A'}\nSTUDENT"
                                  : _roleLabelFor(
                                      (acc['role'] ?? '').toString(),
                                      acc['grade'],
                                    ).toUpperCase(),
                              style: const TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: Colors.grey,
                              ),
                            ),
                            trailing: isCurrent
                                ? const Icon(
                                    Icons.check_circle,
                                    color: Color(0xFF42A5F5),
                                  )
                                : IconButton(
                                    icon: const Icon(
                                      Icons.delete_outline,
                                      size: 20,
                                      color: Color(0xFFF43F5E),
                                    ),
                                    onPressed: () {
                                      showDialog(
                                        context: context,
                                        builder: (dialogCtx) => AlertDialog(
                                          backgroundColor: isDarkMode
                                              ? const Color(0xFF1E293B)
                                              : Colors.white,
                                          shape: RoundedRectangleBorder(
                                            borderRadius:
                                                BorderRadius.circular(25),
                                          ),
                                          title: Row(
                                            children: [
                                              const Icon(
                                                Icons.warning_amber_rounded,
                                                color: Color(0xFFF43F5E),
                                              ),
                                              const SizedBox(width: 10),
                                              Text(
                                                "Remove Account?",
                                                style: TextStyle(
                                                  color: textColorPrimary,
                                                  fontWeight: FontWeight.w900,
                                                  fontSize: 16,
                                                  fontStyle: FontStyle.italic,
                                                ),
                                              ),
                                            ],
                                          ),
                                          content: Text(
                                            "Are you sure you want to remove ${acc['name']} from saved accounts?",
                                            style: TextStyle(
                                              color: isDarkMode
                                                  ? const Color(0xFF94A3B8)
                                                  : const Color(0xFF64748B),
                                              fontWeight: FontWeight.bold,
                                              fontSize: 13,
                                            ),
                                          ),
                                          actions: [
                                            TextButton(
                                              onPressed: () =>
                                                  Navigator.pop(dialogCtx),
                                              child: const Text(
                                                "CANCEL",
                                                style: TextStyle(
                                                  color: Colors.grey,
                                                  fontWeight: FontWeight.w900,
                                                ),
                                              ),
                                            ),
                                            TextButton(
                                              onPressed: () async {
                                                Navigator.pop(dialogCtx);
                                                Navigator.pop(ctx);

                                                setState(
                                                    () => isSwitching = true);
                                                await Future.delayed(
                                                  const Duration(
                                                      milliseconds: 600),
                                                );

                                                await ref
                                                    .read(authProvider.notifier)
                                                    .removeAccount(
                                                      acc['_id'] ?? acc['id'],
                                                    );
                                                await _loadProfileData();

                                                if (mounted) {
                                                  setState(() =>
                                                      isSwitching = false);
                                                }
                                                _showToast(
                                                    "Account removed! 🗑️");
                                              },
                                              child: const Text(
                                                "REMOVE",
                                                style: TextStyle(
                                                  color: Color(0xFFF43F5E),
                                                  fontWeight: FontWeight.w900,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                      );
                                    },
                                  ),
                            onTap: isCurrent
                                ? null
                                : () async {
                                    Navigator.pop(ctx);
                                    setState(() => isSwitching = true);
                                    await Future.delayed(
                                      const Duration(milliseconds: 800),
                                    );

                                    await ref
                                        .read(authProvider.notifier)
                                        .switchAccount(acc);

                                    if (context.mounted) {
                                      final role = acc['role'];
                                   if (role == 'superadmin') {
                                     context.go('/superadmin/dashboard');
                                   } else if (role == 'finance') {
                                     context.go('/finance/dashboard');
                                   } else if (role == 'teacher') {
                                     context.go('/teacher/home');
                                   } else if (role == 'coordinator') {
                                     context.go('/coordinator/dashboard');
                                   } else if (role == 'transport_incharge') {
                                     context.go('/transporter/dashboard');
                                   } else if (role == 'driver') {
                                     context.go('/driver/home');
                                   } else if (role == 'librarian') {
                                     context.go('/librarian/dashboard');
                                   } else {
                                     context.go('/');
                                   }
                                    }
                                  },
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              GestureDetector(
                onTap: () async {
                  Navigator.pop(ctx);

                  final prefs = await SharedPreferences.getInstance();
                  final currentUser = prefs.getString('user');

                  if (currentUser != null) {
                    await prefs.setString('backup_user', currentUser);
                  }
                  await prefs.remove('user');

                  if (ctx.mounted) {
                    ctx.push('/login').then((_) async {
                      final prefsAfter = await SharedPreferences.getInstance();
                      if (!prefsAfter.containsKey('user') &&
                          prefsAfter.containsKey('backup_user')) {
                        await prefsAfter.setString(
                          'user',
                          prefsAfter.getString('backup_user')!,
                        );
                      }
                      await prefsAfter.remove('backup_user');
                      _loadProfileData();
                    });
                  }
                },
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  decoration: BoxDecoration(
                    color: const Color(0xFF42A5F5),
                    borderRadius: BorderRadius.circular(25),
                  ),
                  child: const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.add, color: Colors.white, size: 20),
                      SizedBox(width: 8),
                      Text(
                        "ADD ANOTHER ACCOUNT",
                        style: TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w900,
                          fontSize: 12,
                          letterSpacing: 1,
                          fontStyle: FontStyle.italic,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
            ],
          ),
        );
      },
    );
  }

  String _roleLabelFor(String role, dynamic grade) {
    switch (role.toLowerCase()) {
      case 'admin':
        return 'Master Admin Authorized';
      case 'superadmin':
        return 'Super Admin';
      case 'student':
        return 'Class ${grade ?? 'N/A'}';
      case 'coordinator':
        return 'Academic Coordinator';
      case 'transport_incharge':
        return 'Head of Transport';
      case 'librarian':
        return 'Chief Librarian';
      case 'finance':
        return 'Finance Officer';
      case 'driver':
        return 'Bus Driver';
      default:
        return 'Faculty Member';
    }
  }

  String _formatDate(String? dateStr) {
    if (dateStr == null || dateStr.isEmpty) return "N/A";
    try {
      final parsed = DateTime.parse(dateStr);
      return DateFormat('dd MMM yyyy').format(parsed);
    } catch (_) {
      return "N/A";
    }
  }

  String _formatAddress() {
    final addr = user?['address'];
    if (addr is! Map) return "Address not added yet";

    final String line1 = (addr['fullAddress'] ?? '').toString().trim();
    final List<String> cityState = [
      (addr['district'] ?? '').toString().trim(),
      (addr['state'] ?? '').toString().trim(),
    ].where((s) => s.isNotEmpty).toList();
    final String pin = (addr['pincode'] ?? '').toString().trim();

    final List<String> lines = [
      if (line1.isNotEmpty) line1,
      if (cityState.isNotEmpty) cityState.join(', '),
      if (pin.isNotEmpty) 'PIN - $pin',
    ];
    return lines.isEmpty ? "Address not added yet" : lines.join('\n');
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(
              isError ? Icons.error : Icons.check_circle,
              color: Colors.white,
              size: 19,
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

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading || isSwitching) return const CustomLoader();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF4F7FB);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color boxBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final String role = (user?['role'] ?? 'student').toString().toLowerCase();
    final bool isAdmin = role == 'admin';

    final String computedProfileName = isAdmin
        ? (schoolData?['schoolName'] ?? user?['name'] ?? "School Admin")
            .toString()
        : (user?['name'] ?? "User").toString();

    final String? primaryIdCode = isAdmin
        ? (schoolData?['affiliationNo'] ??
                user?['schoolData']?['affiliationNo'] ??
                user?['schoolId']?['affiliationNo'])
            ?.toString()
        : role == 'student'
            ? user != null
                ? user!['enrollmentNo']?.toString()
                : null
            : (user?['employeeId'] ?? user?['customId'])?.toString();

    final String primaryIdBadgeText =
        primaryIdCode != null && primaryIdCode.trim().isNotEmpty
            ? (isAdmin
                ? "AFF: $primaryIdCode"
                : role == 'student'
                    ? "ROLL NO: $primaryIdCode"
                    : "EMP ID: $primaryIdCode")
            : "";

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
                      _NavbarHeader(
                        isDarkMode: isDarkMode,
                        onBackPressed: () {
                          if (context.canPop()) {
                            context.pop();
                          } else {
                            context.go('/');
                          }
                        },
                        onTitlePressed: () => _showAccountsBottomSheet(
                          isDarkMode,
                          cardColor,
                          cardBorder,
                          textColorPrimary,
                        ),
                        onCameraPressed: isUploading
                            ? null
                            : () => _openPhotoUploadSheet(
                                  isDarkMode,
                                  cardColor,
                                  cardBorder,
                                  textColorPrimary,
                                  textColorSecondary,
                                  boxBg,
                                ),
                        title: isAdmin ? "INSTITUTIONAL" : "MY ACCOUNT",
                        subtitle: "TAP TO SWITCH ACCOUNTS",
                      ).animate().slideY(begin: -0.15, duration: 450.ms),

                      // --- PROFILE CARD ---
                      Transform.translate(
                        offset: const Offset(0, -48),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 20),
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 400),
                            padding: const EdgeInsets.fromLTRB(22, 24, 22, 28),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(42),
                              border: Border.all(color: cardBorder),
                              boxShadow: const [
                                BoxShadow(
                                  color: Colors.black12,
                                  blurRadius: 20,
                                  offset: Offset(0, 10),
                                ),
                              ],
                            ),
                            child: Column(
                              children: [
                                // --- AVATAR HERO (Tap avatar -> Lightbox, Tap camera -> Upload Sheet) ---
                                Stack(
                                  alignment: Alignment.center,
                                  children: [
                                    GestureDetector(
                                      onTap: _showAvatarLightbox,
                                      child: Container(
                                        width: 124,
                                        height: 124,
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          color: boxBg,
                                          border: Border.all(
                                            color: cardColor,
                                            width: 5,
                                          ),
                                          boxShadow: const [
                                            BoxShadow(
                                              color: Colors.black26,
                                              blurRadius: 16,
                                              offset: Offset(0, 8),
                                            ),
                                          ],
                                        ),
                                        child: isUploading
                                            ? const Center(
                                                child:
                                                    CircularProgressIndicator(
                                                  color: Color(0xFF42A5F5),
                                                ),
                                              )
                                            : ClipOval(
                                                child: avatarPreview != null
                                                    ? Image.network(
                                                        avatarPreview!,
                                                        fit: BoxFit.cover,
                                                        errorBuilder:
                                                            (_, __, ___) =>
                                                                Icon(
                                                          Icons.account_circle,
                                                          size: 100,
                                                          color:
                                                              textColorSecondary
                                                                  .withValues(
                                                                      alpha:
                                                                          0.4),
                                                        ),
                                                      )
                                                    : Icon(
                                                        Icons.account_circle,
                                                        size: 100,
                                                        color:
                                                            textColorSecondary
                                                                .withValues(
                                                                    alpha: 0.4),
                                                      ),
                                              ),
                                      ),
                                    ),
                                    Positioned(
                                      bottom: 2,
                                      right: 2,
                                      child: GestureDetector(
                                        onTap: isUploading
                                            ? null
                                            : () => _openPhotoUploadSheet(
                                                  isDarkMode,
                                                  cardColor,
                                                  cardBorder,
                                                  textColorPrimary,
                                                  textColorSecondary,
                                                  boxBg,
                                                ),
                                        child: Container(
                                          padding: const EdgeInsets.all(10),
                                          decoration: BoxDecoration(
                                            color: const Color(0xFF42A5F5),
                                            shape: BoxShape.circle,
                                            border: Border.all(
                                              color: cardColor,
                                              width: 3,
                                            ),
                                            boxShadow: const [
                                              BoxShadow(
                                                color: Colors.black26,
                                                blurRadius: 8,
                                                offset: Offset(0, 3),
                                              ),
                                            ],
                                          ),
                                          child: const Icon(
                                            Icons.camera_alt_rounded,
                                            color: Colors.white,
                                            size: 16,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),

                                const SizedBox(height: 16),

                                Text(
                                  computedProfileName.toUpperCase(),
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 21,
                                    fontWeight: FontWeight.w900,
                                    color: textColorPrimary,
                                    fontStyle: FontStyle.italic,
                                    letterSpacing: -0.4,
                                  ),
                                ),

                                const SizedBox(height: 12),

                                // --- ROLE + COPYABLE ID + CLASS TEACHER / SESSION PILLS ---
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  alignment: WrapAlignment.center,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 14,
                                        vertical: 7,
                                      ),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF42A5F5)
                                            .withValues(alpha: 0.12),
                                        borderRadius: BorderRadius.circular(24),
                                        border: Border.all(
                                          color: const Color(0xFF42A5F5)
                                              .withValues(alpha: 0.25),
                                        ),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const Icon(
                                            Icons.auto_awesome_rounded,
                                            size: 12,
                                            color: Color(0xFF42A5F5),
                                          ),
                                          const SizedBox(width: 5),
                                          Text(
                                            _roleLabelFor(role, user?['grade'])
                                                .toUpperCase(),
                                            style: const TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w900,
                                              color: Color(0xFF42A5F5),
                                              letterSpacing: 0.6,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),

                                    // Primary ID Pill (Tap to Copy)
                                    if (primaryIdBadgeText.isNotEmpty)
                                      GestureDetector(
                                        onTap: () =>
                                            _copyPrimaryId(primaryIdCode!),
                                        child: Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 14,
                                            vertical: 7,
                                          ),
                                          decoration: BoxDecoration(
                                            color: boxBg,
                                            borderRadius:
                                                BorderRadius.circular(24),
                                            border:
                                                Border.all(color: cardBorder),
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              Text(
                                                primaryIdBadgeText
                                                    .toUpperCase(),
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w900,
                                                  color: textColorPrimary,
                                                  letterSpacing: 0.8,
                                                ),
                                              ),
                                              const SizedBox(width: 6),
                                              Icon(
                                                copiedId
                                                    ? Icons.check_rounded
                                                    : Icons.copy_rounded,
                                                size: 12,
                                                color: copiedId
                                                    ? const Color(0xFF10B981)
                                                    : textColorSecondary,
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),

                                   if (role == 'teacher' || role == 'coordinator')
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 14,
                                          vertical: 7,
                                        ),
                                        decoration: BoxDecoration(
                                          color: (user?['assignedClass'] != null
                                                  ? const Color(0xFF10B981)
                                                  : const Color(0xFFF43F5E))
                                              .withValues(alpha: 0.12),
                                          borderRadius:
                                              BorderRadius.circular(24),
                                          border: Border.all(
                                            color: (user?['assignedClass'] !=
                                                        null
                                                    ? const Color(0xFF10B981)
                                                    : const Color(0xFFF43F5E))
                                                .withValues(alpha: 0.3),
                                          ),
                                        ),
                                        child: Text(
                                          user?['assignedClass'] != null
                                              ? "CLASS TEACHER: ${user?['assignedClass']}"
                                                  .toUpperCase()
                                              : "NO ASSIGNED CLASS",
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color:
                                                user?['assignedClass'] != null
                                                    ? const Color(0xFF10B981)
                                                    : const Color(0xFFF43F5E),
                                            letterSpacing: 0.5,
                                          ),
                                        ),
                                      ),

                                    if (isAdmin &&
                                        schoolData?['activeSession'] != null)
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 14,
                                          vertical: 7,
                                        ),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF10B981)
                                              .withValues(alpha: 0.12),
                                          borderRadius:
                                              BorderRadius.circular(24),
                                          border: Border.all(
                                            color: const Color(0xFF10B981)
                                                .withValues(alpha: 0.3),
                                          ),
                                        ),
                                        child: Text(
                                          "SESSION ${schoolData!['activeSession']}"
                                              .toUpperCase(),
                                          style: const TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF10B981),
                                            letterSpacing: 0.6,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),

                                const SizedBox(height: 28),

                                // --- SECTION HEADER ---
                                Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  children: [
                                    Text(
                                      isAdmin
                                          ? 'ACCOUNT & INSTITUTION'
                                          : 'PERSONAL & PROFILE DETAILS',
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w900,
                                        color: textColorSecondary,
                                        letterSpacing: 2,
                                        fontStyle: FontStyle.italic,
                                      ),
                                    ),
                                    GestureDetector(
                                      onTap: isUploading
                                          ? null
                                          : () => _openPhotoUploadSheet(
                                                isDarkMode,
                                                cardColor,
                                                cardBorder,
                                                textColorPrimary,
                                                textColorSecondary,
                                                boxBg,
                                              ),
                                      child: const Text(
                                        "UPDATE PHOTO",
                                        style: TextStyle(
                                          fontSize: 9.5,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFF42A5F5),
                                          letterSpacing: 0.8,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 12),
                                Divider(color: cardBorder, height: 1),
                                const SizedBox(height: 16),

                                // --- DETAILS BODY ---
                                Column(
                                  children: isAdmin
                                      ? _buildAdminFields(
                                          isDarkMode,
                                          textColorPrimary,
                                          textColorSecondary,
                                          boxBg,
                                          cardBorder,
                                        )
                                      : _buildClientFields(
                                          role,
                                          isDarkMode,
                                          textColorPrimary,
                                          textColorSecondary,
                                          boxBg,
                                          cardBorder,
                                        ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 40),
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

  List<Widget> _buildAdminFields(
    bool isDarkMode,
    Color textPrimary,
    Color textSecondary,
    Color boxBg,
    Color cardBorder,
  ) {
    return [
      _buildInfoTile(
        icon: Icons.business_rounded,
        label: "SCHOOL NAME",
        value: (schoolData?['schoolName'] ?? user?['name'] ?? "N/A").toString(),
        accent: const Color(0xFF42A5F5),
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        isDarkMode: isDarkMode,
      ),
      _buildInfoTile(
        icon: Icons.tag_rounded,
        label: "AFFILIATION NUMBER",
        value: (schoolData?['affiliationNo'] ??
                user?['schoolData']?['affiliationNo'] ??
                user?['schoolId']?['affiliationNo'] ??
                "N/A")
            .toString()
            .toUpperCase(),
        accent: const Color(0xFF6366F1),
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        isDarkMode: isDarkMode,
      ),
      _buildInfoTile(
        icon: Icons.verified_user_rounded,
        label: "PRIMARY OPERATOR",
        value:
            (schoolData?['adminDetails']?['fullName'] ?? user?['name'] ?? "N/A")
                .toString(),
        accent: const Color(0xFF10B981),
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        isDarkMode: isDarkMode,
      ),
      _buildInfoTile(
        icon: Icons.phone_android_rounded,
        label: "CONTACT NUMBER",
        value:
            (schoolData?['adminDetails']?['mobile'] ?? user?['phone'] ?? "N/A")
                .toString(),
        accent: const Color(0xFFF59E0B),
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        isDarkMode: isDarkMode,
      ),
      _buildInfoTile(
        icon: Icons.alternate_email_rounded,
        label: "REGISTERED EMAIL",
        value:
            (schoolData?['adminDetails']?['email'] ?? user?['email'] ?? "N/A")
                .toString()
                .toLowerCase(),
        accent: const Color(0xFF42A5F5),
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        isDarkMode: isDarkMode,
      ),
      _buildAddressBox(
        label: "CAMPUS ADDRESS",
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        accent: const Color(0xFF42A5F5),
        isDarkMode: isDarkMode,
      ),
    ];
  }

  List<Widget> _buildClientFields(
    String role,
    bool isDarkMode,
    Color textPrimary,
    Color textSecondary,
    Color boxBg,
    Color cardBorder,
  ) {
    final bool isCustomIdRole =
        role == 'transport_incharge' || role == 'driver' || role == 'librarian';

    return [
      if (role == 'student')
        _buildInfoTile(
          icon: Icons.tag_rounded,
          label: "ADMISSION NUMBER",
          value:
              (user?['admissionNo'] ?? "NOT LOGGED").toString().toUpperCase(),
          accent: const Color(0xFF42A5F5),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),

      if (isCustomIdRole)
        _buildInfoTile(
          icon: Icons.fingerprint_rounded,
          label: "CUSTOM LOGIN ID",
          value: (user?['customId'] ?? "N/A").toString().toLowerCase(),
          accent: const Color(0xFF6366F1),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),

      // Shown for Student, Teacher, Finance, Librarian & Transport Incharge (hidden only for Driver)
      if (role != 'driver') ...[
        _buildInfoTile(
          icon: Icons.person_outline_rounded,
          label: "FATHER'S NAME",
          value: (user?['fatherName'] != null &&
                  user!['fatherName'].toString().trim().isNotEmpty)
              ? user!['fatherName'].toString()
              : "Unspecified",
          accent: const Color(0xFF64748B),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),
        _buildInfoTile(
          icon: Icons.favorite_border_rounded,
          label: "MOTHER'S NAME",
          value: (user?['motherName'] != null &&
                  user!['motherName'].toString().trim().isNotEmpty)
              ? user!['motherName'].toString()
              : "Unspecified",
          accent: const Color(0xFFF43F5E),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),
      ],

      _buildInfoTile(
        icon: Icons.calendar_today_rounded,
        label: "DATE OF BIRTH",
        value: _formatDate(user?['dob']?.toString()),
        accent: const Color(0xFFF59E0B),
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        isDarkMode: isDarkMode,
      ),
      _buildInfoTile(
        icon: Icons.people_outline_rounded,
        label: "GENDER",
        value: (user?['gender'] ?? "N/A").toString(),
        accent: const Color(0xFF6366F1),
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        isDarkMode: isDarkMode,
      ),
      _buildInfoTile(
        icon: Icons.phone_android_rounded,
        label: "CONTACT NUMBER",
        value: (user?['phone'] ?? "N/A").toString(),
        accent: const Color(0xFF10B981),
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        isDarkMode: isDarkMode,
      ),

      if (role != 'driver')
        _buildInfoTile(
          icon: Icons.shield_outlined,
          label: "RELIGION",
          value: (user?['religion'] != null &&
                  user!['religion'].toString().trim().isNotEmpty)
              ? user!['religion'].toString()
              : "N/A",
          accent: const Color(0xFF64748B),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),

      if (role == 'student' ||
       role == 'teacher' ||
       role == 'coordinator' ||
       role == 'finance') ...[
        _buildInfoTile(
          icon: Icons.fingerprint_rounded,
          label: "LOGIN ID",
          value: (user?['email'] ?? "N/A").toString().toLowerCase(),
          accent: const Color(0xFF64748B),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),
        _buildInfoTile(
          icon: Icons.alternate_email_rounded,
          label: "REGISTERED EMAIL (GMAIL)",
          value: (user?['registeredEmail'] != null &&
                  user!['registeredEmail'].toString().trim().isNotEmpty)
              ? user!['registeredEmail'].toString().trim().toLowerCase()
              : "Not Linked Yet",
          accent: const Color(0xFF42A5F5),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),
      ] else
        _buildInfoTile(
          icon: Icons.alternate_email_rounded,
          label: "REGISTERED EMAIL",
          value: (user?['email'] ?? "N/A").toString().toLowerCase(),
          accent: const Color(0xFF42A5F5),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),

      if (role == 'teacher' || role == 'coordinator')
        _buildInfoTile(
          icon: Icons.menu_book_rounded,
          label: "ASSIGNED SUBJECTS",
          value: (user?['subjects'] is List &&
                  (user!['subjects'] as List).isNotEmpty)
              ? (user!['subjects'] as List).join(', ')
              : "No subjects assigned",
          accent: const Color(0xFF6366F1),
          boxBg: boxBg,
          cardBorder: cardBorder,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDarkMode: isDarkMode,
        ),

      _buildAddressBox(
        label: "HOME ADDRESS",
        boxBg: boxBg,
        cardBorder: cardBorder,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
        accent: const Color(0xFF64748B),
        isDarkMode: isDarkMode,
      ),
    ];
  }

  Widget _buildInfoTile({
    required IconData icon,
    required String label,
    required String value,
    required Color accent,
    required Color boxBg,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
    required bool isDarkMode,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: boxBg,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: cardBorder),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: isDarkMode ? 0.18 : 0.12),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: accent.withValues(alpha: 0.25),
              ),
            ),
            child: Icon(icon, color: accent, size: 19),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                    color: textSecondary,
                    letterSpacing: 1.4,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  value,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w900,
                    color: textPrimary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAddressBox({
    required String label,
    required Color boxBg,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
    required Color accent,
    required bool isDarkMode,
  }) {
    return Container(
      margin: const EdgeInsets.only(top: 2),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: boxBg,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: cardBorder),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: isDarkMode ? 0.18 : 0.12),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: accent.withValues(alpha: 0.25)),
            ),
            child: Icon(Icons.location_on_rounded, color: accent, size: 19),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                    color: textSecondary,
                    letterSpacing: 1.5,
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  _formatAddress(),
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.bold,
                    color: textPrimary,
                    height: 1.45,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
