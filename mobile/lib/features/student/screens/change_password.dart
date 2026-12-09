import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';

class ChangePassword extends ConsumerStatefulWidget {
  const ChangePassword({super.key});

  @override
  ConsumerState<ChangePassword> createState() => _ChangePasswordState();
}

class _ChangePasswordState extends ConsumerState<ChangePassword> {
  final TextEditingController _oldPassCtrl = TextEditingController();
  final TextEditingController _newPassCtrl = TextEditingController();
  final TextEditingController _confirmPassCtrl = TextEditingController();

  bool showOld = false;
  bool showNew = false;
  bool showConfirm = false;
  bool loading = false;

  int _passwordScore(String p) {
    if (p.isEmpty) return 0;
    int score = 0;
    if (p.length >= 6) score++;
    if (p.length >= 8) score++;
    if (RegExp(r'[A-Z]').hasMatch(p) && RegExp(r'[0-9]').hasMatch(p)) score++;
    if (RegExp(r'[^A-Za-z0-9]').hasMatch(p)) score++;
    return score.clamp(1, 4);
  }

  String _strengthLabel(int score) {
    switch (score) {
      case 1:
        return 'WEAK';
      case 2:
        return 'FAIR';
      case 3:
        return 'GOOD';
      case 4:
        return 'STRONG';
      default:
        return '';
    }
  }

  Color _strengthColor(int score) {
    switch (score) {
      case 1:
        return const Color(0xFFF43F5E);
      case 2:
        return const Color(0xFFF59E0B);
      case 3:
        return const Color(0xFF42A5F5);
      case 4:
        return const Color(0xFF10B981);
      default:
        return const Color(0xFFCBD5E1);
    }
  }

  Future<void> _handleUpdate() async {
    FocusScope.of(context).unfocus();

    final String oldPass = _oldPassCtrl.text;
    final String newPass = _newPassCtrl.text;
    final String confirmPass = _confirmPassCtrl.text;

    if (oldPass.isEmpty || newPass.isEmpty || confirmPass.isEmpty) {
      _showToast("All fields are required!", isError: true);
      return;
    }
    if (newPass.length < 6) {
      _showToast("New password must be at least 6 characters!", isError: true);
      return;
    }
    if (newPass == oldPass) {
      _showToast("New password must differ from current password!",
          isError: true);
      return;
    }
    if (newPass != confirmPass) {
      _showToast("New passwords do not match!", isError: true);
      return;
    }

    setState(() => loading = true);

    try {
      final response = await ApiClient.dio.put('/auth/change-password', data: {
        'oldPassword': oldPass,
        'newPassword': newPass,
      });

      final String okMsg = (response.data is Map &&
              response.data['message'] != null)
          ? response.data['message'].toString()
          : "Password changed successfully!";

      _showToast(okMsg);
      _oldPassCtrl.clear();
      _newPassCtrl.clear();
      _confirmPassCtrl.clear();

      await Future.delayed(const Duration(milliseconds: 1600));
      if (mounted) {
        if (context.canPop()) {
          context.pop();
        } else {
          context.go('/settings');
        }
      }
    } on DioException catch (e) {
      String errMsg = "Failed to update password. Check current password.";
      final data = e.response?.data;
      if (data is Map && data['message'] != null) {
        errMsg = data['message'].toString();
      }
      _showToast(errMsg, isError: true);
    } catch (_) {
      _showToast("Something went wrong. Please try again.", isError: true);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(
              isError ? Icons.warning_amber_rounded : Icons.verified_user,
              color: Colors.white,
              size: 18,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 13,
                ),
              ),
            ),
          ],
        ),
        backgroundColor:
            isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        margin: const EdgeInsets.only(bottom: 18, left: 16, right: 16),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  @override
  void dispose() {
    _oldPassCtrl.dispose();
    _newPassCtrl.dispose();
    _confirmPassCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0B1120) : const Color(0xFFF4F7FB);
    final Color cardColor =
        isDarkMode ? const Color(0xFF131C31) : Colors.white;
    final Color borderColor =
        isDarkMode ? const Color(0xFF26334D) : const Color(0xFFE2E8F0);
    final Color labelColor =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color inputBg =
        isDarkMode ? const Color(0xFF0B1120) : const Color(0xFFF8FAFC);
    final Color inputText =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);

    final String newPass = _newPassCtrl.text;
    final String confirmPass = _confirmPassCtrl.text;
    final int score = _passwordScore(newPass);
    final bool hasMinLen = newPass.length >= 6;
    final bool notSame = newPass.isNotEmpty && newPass != _oldPassCtrl.text;
    final bool matches = confirmPass.isNotEmpty && newPass == confirmPass;
    final bool hasMix = RegExp(r'[A-Za-z]').hasMatch(newPass) &&
        RegExp(r'[0-9]').hasMatch(newPass);
    final bool mismatchError = confirmPass.isNotEmpty && newPass != confirmPass;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) {
          context.pop();
        } else {
          context.go('/settings');
        }
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: SingleChildScrollView(
          physics: const BouncingScrollPhysics(),
          child: Column(
            children: [
              // --- HEADER ---
              Container(
                width: double.infinity,
                padding: const EdgeInsets.only(
                    top: 56, bottom: 72, left: 20, right: 20),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: isDarkMode
                        ? [const Color(0xFF1E3A8A), const Color(0xFF2563EB)]
                        : [const Color(0xFF42A5F5), const Color(0xFF1E6FD9)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius:
                      const BorderRadius.vertical(bottom: Radius.circular(42)),
                  boxShadow: const [
                    BoxShadow(
                      color: Colors.black12,
                      blurRadius: 16,
                      offset: Offset(0, 8),
                    )
                  ],
                ),
                child: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    Positioned(
                      right: -30,
                      bottom: -40,
                      child: Icon(
                        Icons.verified_user_rounded,
                        size: 170,
                        color: Colors.white.withOpacity(0.1),
                      ),
                    ),
                    Row(
                      children: [
                        GestureDetector(
                          onTap: () {
                            if (context.canPop()) {
                              context.pop();
                            } else {
                              context.go('/settings');
                            }
                          },
                          child: Container(
                            padding: const EdgeInsets.all(11),
                            decoration: BoxDecoration(
                              color: Colors.white.withOpacity(0.2),
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                  color: Colors.white.withOpacity(0.25)),
                            ),
                            child: const Icon(Icons.arrow_back,
                                color: Colors.white, size: 20),
                          ),
                        ),
                        const SizedBox(width: 14),
                        const Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "ACCOUNT SECURITY",
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFFDBEAFE),
                                  letterSpacing: 1.5,
                                ),
                              ),
                              SizedBox(height: 2),
                              Text(
                                "Change Password",
                                style: TextStyle(
                                  fontSize: 26,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  letterSpacing: -0.5,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),

              // --- MAIN FORM CARD ---
              Transform.translate(
                offset: const Offset(0, -38),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(22),
                    decoration: BoxDecoration(
                      color: cardColor,
                      borderRadius: BorderRadius.circular(28),
                      border: Border.all(color: borderColor),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black
                              .withOpacity(isDarkMode ? 0.35 : 0.08),
                          blurRadius: 24,
                          offset: const Offset(0, 10),
                        )
                      ],
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // 1. Current Password
                        _buildPasswordField(
                          label: "CURRENT PASSWORD *",
                          icon: Icons.lock_outline_rounded,
                          controller: _oldPassCtrl,
                          isObscure: !showOld,
                          onToggle: () => setState(() => showOld = !showOld),
                          onChanged: (_) => setState(() {}),
                          hintText: "Enter current password",
                          labelColor: labelColor,
                          inputBg: inputBg,
                          borderColor: borderColor,
                          textColor: inputText,
                          enabled: !loading,
                        ),
                        const SizedBox(height: 18),

                        // 2. New Password + Strength Indicator
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Padding(
                              padding: const EdgeInsets.only(left: 4, bottom: 7),
                              child: Text(
                                "NEW PASSWORD *",
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: labelColor,
                                  letterSpacing: 1.2,
                                ),
                              ),
                            ),
                            if (score > 0)
                              Padding(
                                padding: const EdgeInsets.only(right: 4, bottom: 7),
                                child: Text(
                                  _strengthLabel(score),
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                    color: _strengthColor(score),
                                    letterSpacing: 1,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        _buildPasswordField(
                          label: null,
                          icon: Icons.vpn_key_outlined,
                          controller: _newPassCtrl,
                          isObscure: !showNew,
                          onToggle: () => setState(() => showNew = !showNew),
                          onChanged: (_) => setState(() {}),
                          hintText: "Minimum 6 characters",
                          labelColor: labelColor,
                          inputBg: inputBg,
                          borderColor: borderColor,
                          textColor: inputText,
                          enabled: !loading,
                        ),

                        // 4-Bar Strength Meter
                        if (newPass.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Row(
                            children: List.generate(4, (i) {
                              final bool filled = score > i;
                              return Expanded(
                                child: AnimatedContainer(
                                  duration: const Duration(milliseconds: 250),
                                  height: 4,
                                  margin: EdgeInsets.only(right: i == 3 ? 0 : 6),
                                  decoration: BoxDecoration(
                                    color: filled
                                        ? _strengthColor(score)
                                        : borderColor,
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                ),
                              );
                            }),
                          ),
                        ],
                        const SizedBox(height: 18),

                        // 3. Confirm New Password
                        _buildPasswordField(
                          label: "CONFIRM NEW PASSWORD *",
                          icon: Icons.verified_user_outlined,
                          controller: _confirmPassCtrl,
                          isObscure: !showConfirm,
                          onToggle: () =>
                              setState(() => showConfirm = !showConfirm),
                          onChanged: (_) => setState(() {}),
                          hintText: "Re-enter new password",
                          labelColor: labelColor,
                          inputBg: inputBg,
                          borderColor: mismatchError
                              ? const Color(0xFFF43F5E)
                              : matches
                                  ? const Color(0xFF10B981)
                                  : borderColor,
                          textColor: inputText,
                          enabled: !loading,
                        ),
                        if (mismatchError)
                          const Padding(
                            padding: EdgeInsets.only(left: 6, top: 6),
                            child: Text(
                              "Passwords do not match",
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFFF43F5E),
                              ),
                            ),
                          ),

                        const SizedBox(height: 18),

                        // Live Checklist Box
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: inputBg,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: borderColor),
                          ),
                          child: Column(
                            children: [
                              _checkRow("At least 6 characters", hasMinLen,
                                  inputText, labelColor),
                              const SizedBox(height: 8),
                              _checkRow("Letters & numbers (recommended)",
                                  hasMix, inputText, labelColor),
                              const SizedBox(height: 8),
                              _checkRow("Different from current password",
                                  notSame, inputText, labelColor),
                              const SizedBox(height: 8),
                              _checkRow("Matches confirm password", matches,
                                  inputText, labelColor),
                            ],
                          ),
                        ),

                        const SizedBox(height: 22),

                        // Submit CTA
                        SizedBox(
                          width: double.infinity,
                          child: ElevatedButton(
                            onPressed: loading ? null : _handleUpdate,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF42A5F5),
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 16),
                              elevation: 4,
                              shadowColor:
                                  const Color(0xFF42A5F5).withOpacity(0.35),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16),
                              ),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                if (loading)
                                  const SizedBox(
                                    width: 17,
                                    height: 17,
                                    child: CircularProgressIndicator(
                                        color: Colors.white, strokeWidth: 2.5),
                                  )
                                else
                                  const Icon(Icons.shield_outlined, size: 18),
                                const SizedBox(width: 10),
                                Text(
                                  loading
                                      ? "UPDATING PASSWORD..."
                                      : "UPDATE PASSWORD",
                                  style: const TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w900,
                                    letterSpacing: 1.2,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ).animate().fadeIn(duration: 300.ms).slideY(begin: 0.06),
                ),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }

  Widget _checkRow(
      String text, bool ok, Color activeText, Color inactiveText) {
    return Row(
      children: [
        AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          width: 16,
          height: 16,
          decoration: BoxDecoration(
            color: ok ? const Color(0xFF10B981) : inactiveText.withOpacity(0.2),
            shape: BoxShape.circle,
          ),
          child: Icon(
            Icons.check,
            size: 11,
            color: ok ? Colors.white : inactiveText,
          ),
        ),
        const SizedBox(width: 9),
        Expanded(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: ok ? activeText : inactiveText,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildPasswordField({
    required String? label,
    required IconData icon,
    required TextEditingController controller,
    required bool isObscure,
    required VoidCallback onToggle,
    required ValueChanged<String> onChanged,
    required String hintText,
    required Color labelColor,
    required Color inputBg,
    required Color borderColor,
    required Color textColor,
    required bool enabled,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (label != null)
          Padding(
            padding: const EdgeInsets.only(left: 4, bottom: 7),
            child: Text(
              label,
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w900,
                color: labelColor,
                letterSpacing: 1.2,
              ),
            ),
          ),
        Container(
          decoration: BoxDecoration(
            color: inputBg,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: borderColor),
          ),
          child: Row(
            children: [
              Padding(
                padding: const EdgeInsets.only(left: 14, right: 10),
                child: Icon(icon, color: const Color(0xFF94A3B8), size: 19),
              ),
              Expanded(
                child: TextField(
                  controller: controller,
                  obscureText: isObscure,
                  enabled: enabled,
                  onChanged: onChanged,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: textColor,
                  ),
                  decoration: InputDecoration(
                    hintText: hintText,
                    hintStyle: TextStyle(
                      fontSize: 13,
                      color: labelColor.withOpacity(0.65),
                    ),
                    border: InputBorder.none,
                    contentPadding: const EdgeInsets.symmetric(vertical: 15),
                  ),
                ),
              ),
              GestureDetector(
                onTap: onToggle,
                child: Padding(
                  padding: const EdgeInsets.only(right: 14, left: 10),
                  child: Icon(
                    isObscure
                        ? Icons.visibility_off_outlined
                        : Icons.visibility_outlined,
                    color: const Color(0xFF94A3B8),
                    size: 19,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}