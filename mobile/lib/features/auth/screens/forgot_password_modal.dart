import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';

class ForgotPasswordModal extends ConsumerStatefulWidget {
  const ForgotPasswordModal({super.key});

  @override
  ConsumerState<ForgotPasswordModal> createState() =>
      _ForgotPasswordModalState();
}

class _ForgotPasswordModalState extends ConsumerState<ForgotPasswordModal> {
  int _step = 1; // 1 = Identity, 2 = 6-Box OTP + New Password
  final TextEditingController _identityCtrl = TextEditingController();
  final TextEditingController _newPassCtrl = TextEditingController();
  final TextEditingController _confirmPassCtrl = TextEditingController();

  // 6 individual OTP digit boxes for a crisp native mobile feel
  final List<TextEditingController> _otpCtrls =
      List.generate(6, (_) => TextEditingController());
  final List<FocusNode> _otpNodes = List.generate(6, (_) => FocusNode());

  String _maskedEmail = '';
  String _message = '';
  bool _isSuccessMsg = false;
  bool _loading = false;
  bool _showNewPass = false;
  bool _showConfirmPass = false;

  int _cooldown = 0;
  Timer? _cooldownTimer;

  @override
  void dispose() {
    _cooldownTimer?.cancel();
    _identityCtrl.dispose();
    _newPassCtrl.dispose();
    _confirmPassCtrl.dispose();
    for (final c in _otpCtrls) {
      c.dispose();
    }
    for (final n in _otpNodes) {
      n.dispose();
    }
    super.dispose();
  }

  void _startCooldown() {
    _cooldownTimer?.cancel();
    setState(() => _cooldown = 30);
    _cooldownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_cooldown <= 1) {
        timer.cancel();
        setState(() => _cooldown = 0);
      } else {
        setState(() => _cooldown--);
      }
    });
  }

  String get _enteredOtp => _otpCtrls.map((c) => c.text.trim()).join();

  void _clearOtpBoxes() {
    for (final c in _otpCtrls) {
      c.clear();
    }
  }

  void _handleOtpBoxChanged(int index, String value) {
    final digits = value.replaceAll(RegExp(r'\D'), '');

    // Handle full 6-digit OTP paste cleanly
    if (digits.length > 1) {
      for (int i = 0; i < 6; i++) {
        _otpCtrls[i].text = i < digits.length ? digits[i] : '';
      }
      final nextIdx = digits.length >= 6 ? 5 : digits.length;
      _otpNodes[nextIdx].requestFocus();
      setState(() {});
      return;
    }

    _otpCtrls[index].text = digits;
    _otpCtrls[index].selection =
        TextSelection.collapsed(offset: _otpCtrls[index].text.length);

    if (digits.isNotEmpty && index < 5) {
      _otpNodes[index + 1].requestFocus();
    } else if (digits.isEmpty && index > 0) {
      _otpNodes[index - 1].requestFocus();
    }
    setState(() {});
  }

  Future<void> _handleSendOtp({bool isResend = false}) async {
    FocusScope.of(context).unfocus();
    final identity = _identityCtrl.text.trim();
    if (identity.isEmpty) {
      setState(() {
        _message = "Please enter your Login ID.";
        _isSuccessMsg = false;
      });
      return;
    }

    setState(() {
      _loading = true;
      _message = '';
    });

    try {
      final res = await ApiClient.dio.post(
        '/auth/send-otp',
        data: {'identity': identity},
      );
      final data = res.data is Map ? res.data : {};

      if (mounted) {
        if (isResend) _clearOtpBoxes();
        setState(() {
          _loading = false;
          _maskedEmail = (data['maskedEmail'] ?? '').toString();
          _step = 2;
          _message = (data['message'] ??
                  '6-digit OTP sent to ${_maskedEmail.isNotEmpty ? _maskedEmail : 'your registered Gmail'}')
              .toString();
          _isSuccessMsg = true;
        });
        _startCooldown();
        Future.delayed(const Duration(milliseconds: 220), () {
          if (mounted) _otpNodes[0].requestFocus();
        });
      }
    } on DioException catch (e) {
      final errMsg = e.response?.data is Map
          ? (e.response?.data['message'] ?? 'Could not send OTP.')
          : 'Network error. Please try again.';
      if (mounted) {
        setState(() {
          _loading = false;
          _message = errMsg.toString();
          _isSuccessMsg = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _message = 'Something went wrong. Please try again.';
          _isSuccessMsg = false;
        });
      }
    }
  }

  Future<void> _handleResetPassword() async {
    FocusScope.of(context).unfocus();
    final identity = _identityCtrl.text.trim();
    final otp = _enteredOtp;
    final newPassword = _newPassCtrl.text;
    final confirmPassword = _confirmPassCtrl.text;

    if (otp.length != 6) {
      setState(() {
        _message = "Please enter the complete 6-digit OTP.";
        _isSuccessMsg = false;
      });
      return;
    }
    if (newPassword.length < 6) {
      setState(() {
        _message = "Password must be at least 6 characters long.";
        _isSuccessMsg = false;
      });
      return;
    }
    if (newPassword != confirmPassword) {
      setState(() {
        _message = "Passwords do not match!";
        _isSuccessMsg = false;
      });
      return;
    }

    setState(() {
      _loading = true;
      _message = '';
    });

    try {
      final res = await ApiClient.dio.post(
        '/auth/reset-password',
        data: {
          'identity': identity,
          'otp': otp,
          'newPassword': newPassword,
        },
      );
      final data = res.data is Map ? res.data : {};

      if (mounted) {
        setState(() {
          _loading = false;
          _message = (data['message'] ?? 'Password updated! Please log in.')
              .toString();
          _isSuccessMsg = true;
        });
        Future.delayed(const Duration(seconds: 2), () {
          if (mounted) Navigator.pop(context);
        });
      }
    } on DioException catch (e) {
      final errMsg = e.response?.data is Map
          ? (e.response?.data['message'] ?? 'Invalid or Expired OTP!')
          : 'Reset failed. Check connection.';
      if (mounted) {
        setState(() {
          _loading = false;
          _message = errMsg.toString();
          _isSuccessMsg = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _message = 'Reset failed. Please try again.';
          _isSuccessMsg = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    const accent = Color(0xFF42A5F5);
    const emerald = Color(0xFF10B981);

    return Container(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom + 24,
        top: 14,
        left: 22,
        right: 22,
      ),
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(36)),
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Drag Handle
            Center(
              child: Container(
                width: 46,
                height: 5,
                margin: const EdgeInsets.only(bottom: 18),
                decoration: BoxDecoration(
                  color: const Color(0xFFE2E8F0),
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
            ),

            // Header Row
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(11),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [Color(0xFF42A5F5), Color(0xFF2563EB)],
                    ),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: const Icon(
                    Icons.lock_reset_rounded,
                    color: Colors.white,
                    size: 22,
                  ),
                ),
                const SizedBox(width: 14),
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        "Account Recovery",
                        style: TextStyle(
                          fontSize: 19,
                          fontWeight: FontWeight.w900,
                          fontStyle: FontStyle.italic,
                          color: Color(0xFF1E293B),
                        ),
                      ),
                      Text(
                        "Verify via registered Gmail OTP",
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF94A3B8),
                        ),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close_rounded, color: Colors.grey),
                  onPressed: _loading ? null : () => Navigator.pop(context),
                ),
              ],
            ),

            const SizedBox(height: 18),

            // 2-Step Mobile Pill Stepper
            Row(
              children: [
                _buildStepPill(
                  number: '1',
                  label: 'Identify',
                  active: _step == 1,
                  completed: _step > 1,
                ),
                Expanded(
                  child: Container(
                    height: 2,
                    margin: const EdgeInsets.symmetric(horizontal: 8),
                    color: _step > 1 ? emerald : const Color(0xFFE2E8F0),
                  ),
                ),
                _buildStepPill(
                  number: '2',
                  label: 'Verify & Reset',
                  active: _step == 2,
                  completed: false,
                ),
              ],
            ),

            const SizedBox(height: 18),

            // Feedback Banner
            if (_message.isNotEmpty)
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                margin: const EdgeInsets.only(bottom: 16),
                decoration: BoxDecoration(
                  color: _isSuccessMsg
                      ? emerald.withValues(alpha: 0.1)
                      : Colors.redAccent.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: _isSuccessMsg
                        ? emerald.withValues(alpha: 0.35)
                        : Colors.redAccent.withValues(alpha: 0.35),
                  ),
                ),
                child: Row(
                  children: [
                    Icon(
                      _isSuccessMsg
                          ? Icons.check_circle_rounded
                          : Icons.error_outline_rounded,
                      color: _isSuccessMsg ? emerald : Colors.redAccent,
                      size: 18,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        _message,
                        style: TextStyle(
                          color: _isSuccessMsg ? emerald : Colors.redAccent,
                          fontWeight: FontWeight.w800,
                          fontSize: 12,
                        ),
                      ),
                    ),
                  ],
                ),
              ).animate().fadeIn().slideY(begin: -0.08),

            // ==================== STEP 1: IDENTIFY ACCOUNT ====================
            if (_step == 1) ...[
              const Text(
                "LOGIN ID",
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF94A3B8),
                  letterSpacing: 1.2,
                ),
              ),
              const SizedBox(height: 8),
              _buildField(
                controller: _identityCtrl,
                hint: "Enter your Login ID",
                icon: Icons.badge_outlined,
              ),
              const SizedBox(height: 10),
              const Text(
                "We will send a 6-digit OTP to the @gmail.com address linked to your account.",
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFF64748B),
                  height: 1.4,
                ),
              ),
              const SizedBox(height: 22),
              _buildActionButton(
                label: "SEND VERIFICATION OTP",
                isLoading: _loading,
                onTap: () => _handleSendOtp(),
                colors: const [accent, Color(0xFF2563EB)],
              ),
            ]

            // ==================== STEP 2: 6-BOX OTP + NEW PASSWORD ====================
            else ...[
              // Masked Gmail Chip + Change ID Action
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                decoration: BoxDecoration(
                  color: const Color(0xFFEFF6FF),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFFBFDBFE)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.mark_email_read_rounded,
                        color: accent, size: 20),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            "OTP SENT TO",
                            style: TextStyle(
                              fontSize: 9,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF64748B),
                              letterSpacing: 1,
                            ),
                          ),
                          Text(
                            _maskedEmail.isNotEmpty
                                ? _maskedEmail
                                : "Registered Gmail",
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w900,
                              color: accent,
                            ),
                          ),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: _loading
                          ? null
                          : () {
                              _clearOtpBoxes();
                              setState(() {
                                _step = 1;
                                _message = '';
                              });
                            },
                      child: const Text(
                        "CHANGE",
                        style: TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w900,
                          color: Color(0xFF475569),
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 18),

              // 6-Digit OTP Label + Resend Countdown
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    "ENTER 6-DIGIT OTP",
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF94A3B8),
                      letterSpacing: 1.2,
                    ),
                  ),
                  GestureDetector(
                    onTap: (_cooldown > 0 || _loading)
                        ? null
                        : () => _handleSendOtp(isResend: true),
                    child: Text(
                      _cooldown > 0 ? "Resend in ${_cooldown}s" : "RESEND OTP",
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w900,
                        color: _cooldown > 0 ? Colors.grey : accent,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              // 6 Individual Native OTP Digit Boxes
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: List.generate(6, (idx) {
                  final filled = _otpCtrls[idx].text.isNotEmpty;
                  return SizedBox(
                    width: 46,
                    height: 54,
                    child: TextField(
                      controller: _otpCtrls[idx],
                      focusNode: _otpNodes[idx],
                      textAlign: TextAlign.center,
                      keyboardType: TextInputType.number,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF1E293B),
                      ),
                      onChanged: (val) => _handleOtpBoxChanged(idx, val),
                      decoration: InputDecoration(
                        counterText: '',
                        filled: true,
                        fillColor: filled
                            ? const Color(0xFFEFF6FF)
                            : const Color(0xFFF8FAFC),
                        contentPadding: EdgeInsets.zero,
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(
                            color: filled ? accent : const Color(0xFFCBD5E1),
                            width: filled ? 1.8 : 1.2,
                          ),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide:
                              const BorderSide(color: accent, width: 2.2),
                        ),
                      ),
                    ),
                  );
                }),
              ),

              const SizedBox(height: 18),

              _buildField(
                controller: _newPassCtrl,
                hint: "New Password (min 6 chars)",
                icon: Icons.lock_outline_rounded,
                isPassword: true,
                visible: _showNewPass,
                onToggleVisible: () =>
                    setState(() => _showNewPass = !_showNewPass),
              ),
              const SizedBox(height: 12),
              _buildField(
                controller: _confirmPassCtrl,
                hint: "Confirm New Password",
                icon: Icons.verified_user_outlined,
                isPassword: true,
                visible: _showConfirmPass,
                onToggleVisible: () =>
                    setState(() => _showConfirmPass = !_showConfirmPass),
              ),

              const SizedBox(height: 20),
              _buildActionButton(
                label: "VERIFY & UPDATE PASSWORD",
                isLoading: _loading,
                onTap: _handleResetPassword,
                colors: const [Color(0xFF10B981), Color(0xFF059669)],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildStepPill({
    required String number,
    required String label,
    required bool active,
    required bool completed,
  }) {
    final Color color = completed
        ? const Color(0xFF10B981)
        : active
            ? const Color(0xFF42A5F5)
            : const Color(0xFF94A3B8);

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 24,
          height: 24,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: (active || completed) ? color : const Color(0xFFF1F5F9),
            shape: BoxShape.circle,
          ),
          child: completed
              ? const Icon(Icons.check, size: 14, color: Colors.white)
              : Text(
                  number,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    color: active ? Colors.white : const Color(0xFF94A3B8),
                  ),
                ),
        ),
        const SizedBox(width: 6),
        Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w900,
            color: (active || completed) ? color : const Color(0xFF94A3B8),
          ),
        ),
      ],
    );
  }

  Widget _buildField({
    required TextEditingController controller,
    required String hint,
    required IconData icon,
    bool isPassword = false,
    bool visible = false,
    VoidCallback? onToggleVisible,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: TextField(
        controller: controller,
        obscureText: isPassword && !visible,
        style: const TextStyle(
          fontWeight: FontWeight.bold,
          fontSize: 14,
          color: Color(0xFF1E293B),
        ),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: const TextStyle(
            color: Color(0xFF94A3B8),
            fontWeight: FontWeight.w600,
            fontSize: 13.5,
          ),
          prefixIcon: Icon(icon, color: const Color(0xFF42A5F5), size: 20),
          border: InputBorder.none,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
          suffixIcon: isPassword
              ? IconButton(
                  icon: Icon(
                    visible
                        ? Icons.visibility_off_outlined
                        : Icons.visibility_outlined,
                    color: const Color(0xFF94A3B8),
                    size: 20,
                  ),
                  onPressed: onToggleVisible,
                )
              : null,
        ),
      ),
    );
  }

  Widget _buildActionButton({
    required String label,
    required bool isLoading,
    required VoidCallback onTap,
    required List<Color> colors,
  }) {
    return GestureDetector(
      onTap: isLoading ? null : onTap,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(vertical: 17),
        decoration: BoxDecoration(
          gradient: LinearGradient(colors: colors),
          borderRadius: BorderRadius.circular(20),
          boxShadow: [
            BoxShadow(
              color: colors.first.withValues(alpha: 0.32),
              blurRadius: 14,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        child: Center(
          child: isLoading
              ? const SizedBox(
                  height: 20,
                  width: 20,
                  child: CircularProgressIndicator(
                    color: Colors.white,
                    strokeWidth: 2.4,
                  ),
                )
              : Text(
                  label,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w900,
                    fontSize: 12.5,
                    letterSpacing: 1.3,
                  ),
                ),
        ),
      ),
    );
  }
}
