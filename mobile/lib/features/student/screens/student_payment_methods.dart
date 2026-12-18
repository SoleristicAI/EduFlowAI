import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:dio/dio.dart';
import 'package:intl/intl.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';

class StudentPaymentMethods extends ConsumerStatefulWidget {
  final String feeType;
  final double payableAmount;
  final double fullOutstanding;
  final String paymentNote;

  const StudentPaymentMethods({
    super.key,
    this.feeType = 'Academic',
    this.payableAmount = 0,
    this.fullOutstanding = 0,
    this.paymentNote = 'Fee Payment',
  });

  @override
  ConsumerState<StudentPaymentMethods> createState() => _StudentPaymentMethodsState();
}

class _StudentPaymentMethodsState extends ConsumerState<StudentPaymentMethods> {
  Map<String, dynamic>? options;
  bool loading = true;
  bool isProcessing = false;

  late double amount;
  late double fullOutstanding;
  String? selectedChannel; // 'upi' | 'bank'
  Map<String, dynamic>? sandboxOrder;

  final TextEditingController _utrController = TextEditingController();
  File? screenshot;
  static const MethodChannel _upiChannel = MethodChannel('com.eduflowai/upi');
  List<Map<String, dynamic>> installedUpiApps = [];
  String? selectedUpiPackage;
  String selectedUpiName = '';

  @override
  void initState() {
    super.initState();
    amount = widget.payableAmount;
    fullOutstanding = widget.fullOutstanding;
    _initData();
  }

  @override
  void dispose() {
    _utrController.dispose();
    super.dispose();
  }

  Future<void> _initData() async {
    try {
      final futures = <Future<Response>>[
        ApiClient.dio.get('/fees/gateway/student-options'),
      ];
      if (amount <= 0) {
        final endpoint = widget.feeType == 'Transport'
            ? '/fees/transport-summary'
            : '/fees/student-summary';
        futures.add(ApiClient.dio.get(endpoint));
      }

      final results = await Future.wait(futures);
      final optData = Map<String, dynamic>.from(results[0].data);

      if (results.length > 1) {
        final sumData = Map<String, dynamic>.from(results[1].data);
        amount = ((sumData['grandTotal'] ?? 0) as num).toDouble();
        fullOutstanding = amount;
      }

      if (mounted) {

        await _loadInstalledUpiApps();
        if (!mounted) return;
        setState(() {
          options = optData;
          loading = false;
        });
      }
    } catch (e) {
      debugPrint("Payment Options Error: $e");
      if (mounted) {
        setState(() => loading = false);
        _showToast("Failed to load payment methods.", isError: true);
      }
    }
  }

  Future<void> _loadInstalledUpiApps() async {
    List<Map<String, dynamic>> apps = [];

    if (Platform.isAndroid) {
      try {
        final List<dynamic>? res =
            await _upiChannel.invokeMethod('getInstalledUpiApps');
        if (res != null) {
          apps = res
              .whereType()
              .map((item) => {
                    'name': (item['name'] ?? 'UPI App').toString(),
                    'packageName': (item['packageName'] ?? '').toString(),
                  })
              .where((a) => a['packageName']!.isNotEmpty)
              .toList();
        }
      } catch (e) {
        debugPrint("Native UPI list error: $e");
      }
    }

    // Fallback (iOS ya agar native list empty aaye)
    if (apps.isEmpty) {
      apps = [
        {'name': 'PhonePe', 'packageName': 'phonepe'},
        {'name': 'Google Pay', 'packageName': 'gpay'},
        {'name': 'Paytm', 'packageName': 'paytm'},
        {'name': 'BHIM UPI', 'packageName': 'bhim'},
      ];
    }

    if (mounted) {
      setState(() {
        installedUpiApps = apps;
      });
    }
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(isError ? Icons.warning_amber_rounded : Icons.check_circle_outline, color: Colors.white, size: 18),
            const SizedBox(width: 10),
            Expanded(child: Text(message, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12))),
          ],
        ),
        backgroundColor: isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        margin: const EdgeInsets.all(18),
      ),
    );
  }

  void _copyValue(String value, String label) {
    Clipboard.setData(ClipboardData(text: value));
    _showToast("$label copied!");
  }

  Future<void> _pickImage() async {
    final picked = await ImagePicker().pickImage(source: ImageSource.gallery);
    if (picked != null && mounted) {
      setState(() => screenshot = File(picked.path));
    }
  }

  // 1. LAUNCH ICICI EAZYPAY (IN-APP WEBVIEW OR SANDBOX)
  Future<void> _handleLaunchEazypay() async {
    setState(() => isProcessing = true);
    try {
      final res = await ApiClient.dio.post('/fees/eazypay/initiate', data: {
        'amount': amount.round(),
        'feeType': widget.feeType,
        'fullOutstanding': fullOutstanding.round(),
        'paymentNote': widget.paymentNote,
      });

      final data = Map<String, dynamic>.from(res.data);

      if (data['mode'] == 'SANDBOX') {
        if (mounted) {
          setState(() {
            sandboxOrder = data;
            isProcessing = false;
          });
        }
        return;
      }

      final String paymentUrl = (data['paymentUrl'] ?? '').toString();
      if (paymentUrl.isEmpty) {
        throw Exception("Payment URL missing");
      }

      if (!mounted) return;
      setState(() => isProcessing = false);

      // Open ICICI Eazypay INSIDE the Flutter app via WebView
      final result = await Navigator.of(context).push(
        MaterialPageRoute(
          fullscreenDialog: true,
          builder: (_) => _EazypayInAppWebView(
            paymentUrl: paymentUrl,
            amount: amount.round(),
          ),
        ),
      );

      if (!mounted) return;

      if (result != null && result['payment'] == 'success') {
        _showToast("Payment Auto-Verified! Receipt Ready.");
        if (context.canPop()) {
          context.pop(result);
        } else {
          context.go(widget.feeType == 'Transport' ? '/student/transport-fees' : '/student/fees');
        }
      } else if (result != null && result['payment'] == 'failed') {
        _showToast("Payment cancelled or failed. Try again.", isError: true);
      }
    } catch (e) {
      String msg = "Unable to launch Eazypay.";
      if (e is DioException && e.response?.data is Map) {
        msg = e.response?.data['message']?.toString() ?? msg;
      }
      _showToast(msg, isError: true);
      if (mounted) setState(() => isProcessing = false);
    }
  }

  Future<void> _handleSandboxComplete(bool simulateSuccess) async {
    if (sandboxOrder == null) return;
    setState(() => isProcessing = true);
    try {
      final res = await ApiClient.dio.post('/fees/eazypay/sandbox-complete', data: {
        'orderRef': sandboxOrder!['orderRef'],
        'simulateSuccess': simulateSuccess,
      });

      final data = Map<String, dynamic>.from(res.data);
      if (!mounted) return;

      if (data['success'] == true) {
        _showToast("Sandbox Payment Auto-Verified!");
        final payload = {'payment': 'success', 'feeId': data['feeId'], 'txn': data['txnId']};
        if (context.canPop()) {
          context.pop(payload);
        } else {
          context.go(widget.feeType == 'Transport' ? '/student/transport-fees' : '/student/fees');
        }
      } else {
        setState(() {
          sandboxOrder = null;
          isProcessing = false;
        });
        _showToast("Test payment cancelled.", isError: true);
      }
    } catch (_) {
      if (mounted) setState(() => isProcessing = false);
      _showToast("Sandbox verification error.", isError: true);
    }
  }

  // NPCI-compliant UPI query (keeps '@' raw in pa= so GPay/PhonePe/Paytm accept it)
  String _buildUpiQuery(String rawUpiId, String rawMerchantName) {
    final cleanUpi = rawUpiId.trim();
    final cleanMerchant =
        rawMerchantName.trim().isEmpty ? 'School' : rawMerchantName.trim();
    final cleanAmount = amount.toStringAsFixed(2);
    final note = '${widget.feeType} Fee';
    return 'pa=$cleanUpi&pn=${Uri.encodeComponent(cleanMerchant)}&am=$cleanAmount&cu=INR&tn=${Uri.encodeComponent(note)}';
  }

  // 2. LAUNCH SELECTED UPI APP (EXACT PACKAGE TARGETING ON ANDROID + SCHEME FALLBACK)
  Future<void> _launchUpiApp(String rawUpiId, String rawMerchantName) async {
    final cleanUpi = rawUpiId.trim();
    if (cleanUpi.isEmpty) {
      _showToast("School UPI ID not configured!", isError: true);
      return;
    }

    if (selectedUpiPackage == null || selectedUpiPackage!.isEmpty) {
      _showToast("Please select a UPI app first!", isError: true);
      return;
    }

    final query = _buildUpiQuery(cleanUpi, rawMerchantName);
    final upiUrl = 'upi://pay?$query';

    // Android par exact packageName ke saath launch karo (PhonePe select hai toh sirf PhonePe khulega)
    if (Platform.isAndroid && selectedUpiPackage!.contains('.')) {
      try {
        final bool? launched = await _upiChannel.invokeMethod('launchUpiApp', {
          'url': upiUrl,
          'packageName': selectedUpiPackage,
        });
        if (launched == true) return;
      } catch (e) {
        debugPrint("Native UPI launch failed: $e");
      }
    }

    // Scheme fallback (iOS ya fallback shortcuts ke liye)
    final List<String> candidates = [];
    if (selectedUpiPackage == 'phonepe') {
      candidates.add('phonepe://pay?$query');
    } else if (selectedUpiPackage == 'gpay') {
      candidates.addAll(['tez://upi/pay?$query', 'gpay://upi/pay?$query']);
    } else if (selectedUpiPackage == 'paytm') {
      candidates.add('paytmmp://pay?$query');
    } else if (selectedUpiPackage == 'bhim') {
      candidates.add('bhim://upi/pay?$query');
    } else {
      candidates.add(upiUrl);
    }

    for (final link in candidates) {
      try {
        final ok = await launchUrl(
          Uri.parse(link),
          mode: LaunchMode.externalApplication,
        );
        if (ok) return;
      } catch (_) {}
    }

    _showToast("Could not open $selectedUpiName. Copy UPI ID or scan QR.",
        isError: true);
  }

  // 3. SUBMIT DIRECT UPI / BANK PROOF (UTR + OPTIONAL SCREENSHOT)
  Future<void> _handleManualSubmit() async {
    final cleanUtr = _utrController.text.trim();
    if (screenshot == null && cleanUtr.isEmpty) {
      _showToast("Enter 12-digit UTR / Ref No. or upload screenshot!", isError: true);
      return;
    }

    setState(() => isProcessing = true);
    try {
      final Map<String, dynamic> fields = {
        'amount': amount.round(),
        'method': selectedChannel == 'bank' ? 'Bank Transfer' : 'UPI',
        'feeType': widget.feeType,
        'utrNumber': cleanUtr,
        'paymentNote': widget.paymentNote,
      };
      if (screenshot != null) {
        fields['screenshot'] = await MultipartFile.fromFile(screenshot!.path);
      }

      await ApiClient.dio.post('/fees/gateway/manual-submit', data: FormData.fromMap(fields));
      _showToast("Payment proof submitted for quick approval!");

      await Future.delayed(const Duration(milliseconds: 1200));
      if (!mounted) return;
      if (context.canPop()) {
        context.pop({'payment': 'pending'});
      } else {
        context.go(widget.feeType == 'Transport' ? '/student/transport-fees' : '/student/fees');
      }
    } catch (e) {
      String msg = "Submission failed. Check network.";
      if (e is DioException && e.response?.data is Map) {
        msg = e.response?.data['message']?.toString() ?? msg;
      }
      _showToast(msg, isError: true);
      if (mounted) setState(() => isProcessing = false);
    }
  }

  void _handleBack() {
    if (sandboxOrder != null) {
      setState(() => sandboxOrder = null);
    } else if (selectedChannel != null) {
      setState(() {
        selectedChannel = null;
        screenshot = null;
        _utrController.clear();
      });
    } else {
      if (context.canPop()) {
        context.pop();
      } else {
        context.go('/student/fees');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const CustomLoader();
    if (options == null) return const Scaffold(body: Center(child: Text("Failed to load payment options.")));

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor = isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF4F7FB);
    final Color cardBg = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color borderColor = isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textPrimary = isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary = isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color inputBg = isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final bool eazyEnabled = options!['eazypayEnabled'] == true;
    final bool upiEnabled = options!['upiEnabled'] == true;
    final bool bankEnabled = options!['bankEnabled'] == true && options!['bankDetails'] != null;
    final bool hasAny = eazyEnabled || upiEnabled || bankEnabled;

    final String upiId = (options!['upiId'] ?? '').toString();
    final String merchantName = (options!['merchantName'] ?? options!['schoolName'] ?? 'School').toString();
    final String upiDeepLink = upiId.trim().isNotEmpty
        ? "upi://pay?${_buildUpiQuery(upiId, merchantName)}"
        : '';

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        color: bgColor,
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: SafeArea(
            child: SingleChildScrollView(
              physics: const ClampingScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(18, 16, 18, 50),
              child: Column(
                children: [
                  // TOP AMOUNT HEADER BAR
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: cardBg,
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(color: borderColor),
                      boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 3))],
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        GestureDetector(
                          onTap: _handleBack,
                          child: Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(color: inputBg, borderRadius: BorderRadius.circular(14), border: Border.all(color: borderColor)),
                            child: const Icon(Icons.arrow_back, color: Color(0xFF42A5F5), size: 20),
                          ),
                        ),
                        Column(
                          children: [
                            Text(
                              "PAYING ${widget.feeType.toUpperCase()} FEES",
                              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: textSecondary, letterSpacing: 1.5),
                            ),
                            Text(
                              "₹${NumberFormat('#,##0').format(amount)}",
                              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5)),
                            ),
                          ],
                        ),
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: const Color(0xFF10B981).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(Icons.verified_user, color: Color(0xFF10B981), size: 20),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 22),

                  // SANDBOX SIMULATOR CARD
                  if (sandboxOrder != null)
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(26),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0F172A),
                        borderRadius: BorderRadius.circular(32),
                        border: Border.all(color: const Color(0xFF334155)),
                        boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 20)],
                      ),
                      child: Column(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                            decoration: BoxDecoration(
                              color: const Color(0xFFF59E0B).withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: const Text(
                              "ICICI EAZYPAY SANDBOX SIMULATOR",
                              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: Color(0xFFFCD34D), letterSpacing: 1),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            "₹${NumberFormat('#,##0').format(sandboxOrder!['amount'] ?? 0)}",
                            style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w900, color: Colors.white),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            "Ref: ${sandboxOrder!['orderRef']} • ${sandboxOrder!['schoolName'] ?? ''}",
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF94A3B8)),
                          ),
                          const SizedBox(height: 24),
                          Row(
                            children: [
                              Expanded(
                                child: GestureDetector(
                                  onTap: isProcessing ? null : () => _handleSandboxComplete(false),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(vertical: 15),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF43F5E).withValues(alpha: 0.18),
                                      borderRadius: BorderRadius.circular(18),
                                      border: Border.all(color: const Color(0xFFF43F5E).withValues(alpha: 0.4)),
                                    ),
                                    child: const Text("FAIL", textAlign: TextAlign.center, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFFFDA4AF))),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                flex: 2,
                                child: GestureDetector(
                                  onTap: isProcessing ? null : () => _handleSandboxComplete(true),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(vertical: 15),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF10B981),
                                      borderRadius: BorderRadius.circular(18),
                                    ),
                                    child: Text(
                                      isProcessing ? "VERIFYING..." : "PAY & AUTO-VERIFY ⚡",
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Colors.white),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ).animate().scale(duration: 280.ms)

                  // STEP 1: CHOOSE PAYMENT CHANNEL
                  else if (selectedChannel == null)
                    Column(
                      children: [
                        if (!hasAny)
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(34),
                            decoration: BoxDecoration(color: cardBg, borderRadius: BorderRadius.circular(32), border: Border.all(color: borderColor)),
                            child: Column(
                              children: [
                                Icon(Icons.shield_outlined, size: 46, color: textSecondary.withValues(alpha: 0.4)),
                                const SizedBox(height: 12),
                                Text("ONLINE PAYMENT NOT CONFIGURED", style: TextStyle(fontSize: 13, fontWeight: FontWeight.w900, color: textPrimary)),
                                const SizedBox(height: 6),
                                Text(
                                  "Please contact your school's Finance Office to enable Eazypay or UPI.",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: textSecondary),
                                ),
                              ],
                            ),
                          ),

                        // 1. ICICI EAZYPAY (RECOMMENDED)
                        if (eazyEnabled) ...[
                          GestureDetector(
                            onTap: isProcessing ? null : _handleLaunchEazypay,
                            child: Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(22),
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(colors: [Color(0xFF42A5F5), Color(0xFF1E6FD9)]),
                                borderRadius: BorderRadius.circular(30),
                                boxShadow: [BoxShadow(color: const Color(0xFF42A5F5).withValues(alpha: 0.35), blurRadius: 18, offset: const Offset(0, 8))],
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(18)),
                                    child: isProcessing
                                        ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5))
                                        : const Icon(Icons.bolt_rounded, color: Colors.white, size: 26),
                                  ),
                                  const SizedBox(width: 16),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(8)),
                                          child: const Text(
                                            "INSTANT RECEIPT • NO SCREENSHOT",
                                            style: TextStyle(fontSize: 8.5, fontWeight: FontWeight.w900, color: Colors.white, letterSpacing: 0.8),
                                          ),
                                        ),
                                        const SizedBox(height: 6),
                                        const Text("Pay via ICICI Eazypay", style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900, color: Colors.white)),
                                        const SizedBox(height: 2),
                                        const Text(
                                          "UPI, Cards & NetBanking inside app",
                                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Colors.white70),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const Icon(Icons.arrow_forward_ios, color: Colors.white70, size: 16),
                                ],
                              ),
                            ),
                          ).animate().fadeIn().slideY(begin: 0.1),
                          const SizedBox(height: 14),
                        ],

                        // 2. DIRECT UPI (SAME-PHONE + QR + UTR)
                        if (upiEnabled) ...[
                          GestureDetector(
                            onTap: () => setState(() => selectedChannel = 'upi'),
                            child: Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(22),
                              decoration: BoxDecoration(
                                color: cardBg,
                                borderRadius: BorderRadius.circular(30),
                                border: Border.all(color: borderColor),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF10B981).withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(18),
                                    ),
                                    child: const Icon(Icons.smartphone_rounded, color: Color(0xFF10B981), size: 24),
                                  ),
                                  const SizedBox(width: 16),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text("Direct UPI App / QR", style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: textPrimary)),
                                        const SizedBox(height: 3),
                                        Text("1-Tap GPay, PhonePe, Paytm + UTR", style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: textSecondary)),
                                      ],
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                    decoration: BoxDecoration(color: const Color(0xFF10B981).withValues(alpha: 0.12), borderRadius: BorderRadius.circular(8)),
                                    child: const Text("ZERO FEE", style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Color(0xFF10B981))),
                                  ),
                                ],
                              ),
                            ),
                          ).animate().fadeIn(delay: 80.ms).slideY(begin: 0.1),
                          const SizedBox(height: 14),
                        ],

                        // 3. BANK TRANSFER (NEFT / IMPS)
                        if (bankEnabled)
                          GestureDetector(
                            onTap: () => setState(() => selectedChannel = 'bank'),
                            child: Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(22),
                              decoration: BoxDecoration(
                                color: cardBg,
                                borderRadius: BorderRadius.circular(30),
                                border: Border.all(color: borderColor),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF6366F1).withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(18),
                                    ),
                                    child: const Icon(Icons.account_balance_rounded, color: Color(0xFF6366F1), size: 24),
                                  ),
                                  const SizedBox(width: 16),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text("Bank Transfer (NEFT / IMPS)", style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: textPrimary)),
                                        const SizedBox(height: 3),
                                        Text("Copy School Account / IFSC & enter UTR", style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: textSecondary)),
                                      ],
                                    ),
                                  ),
                                  Icon(Icons.arrow_forward_ios, color: textSecondary, size: 16),
                                ],
                              ),
                            ),
                          ).animate().fadeIn(delay: 140.ms).slideY(begin: 0.1),
                      ],
                    )

                  // STEP 2A: DIRECT UPI SCREEN
                  else if (selectedChannel == 'upi')
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(24),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(34),
                        border: Border.all(color: borderColor),
                      ),
                      child: Column(
                        children: [
                          Text("Direct UPI Payment", style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: textPrimary)),
                          const SizedBox(height: 4),
                          Text(
                            "Tap below to launch your UPI app directly with exact amount!",
                            textAlign: TextAlign.center,
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: textSecondary),
                          ),
                          const SizedBox(height: 18),

                          // STEP A: SELECT UPI APP FROM PHONE
                          Align(
                            alignment: Alignment.centerLeft,
                            child: Text(
                              "1. CHOOSE YOUR UPI APP (${installedUpiApps.length} AVAILABLE)",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: textSecondary,
                                letterSpacing: 1,
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),

                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: installedUpiApps.map((app) {
                              final String pkg = app['packageName']!;
                              final String name = app['name']!;
                              final bool isSelected = selectedUpiPackage == pkg;

                              return GestureDetector(
                                onTap: () {
                                  setState(() {
                                    selectedUpiPackage = pkg;
                                    selectedUpiName = name;
                                  });
                                },
                                child: AnimatedContainer(
                                  duration: const Duration(milliseconds: 200),
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 14, vertical: 11),
                                  decoration: BoxDecoration(
                                    color: isSelected
                                        ? const Color(0xFF10B981)
                                            .withValues(alpha: 0.14)
                                        : inputBg,
                                    borderRadius: BorderRadius.circular(15),
                                    border: Border.all(
                                      color: isSelected
                                          ? const Color(0xFF10B981)
                                          : borderColor,
                                      width: isSelected ? 1.8 : 1,
                                    ),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Icon(
                                        isSelected
                                            ? Icons.check_circle_rounded
                                            : Icons.account_balance_wallet_outlined,
                                        size: 16,
                                        color: isSelected
                                            ? const Color(0xFF10B981)
                                            : textSecondary,
                                      ),
                                      const SizedBox(width: 7),
                                      Text(
                                        name,
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w900,
                                          color: isSelected
                                              ? const Color(0xFF10B981)
                                              : textPrimary,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            }).toList(),
                          ),

                          const SizedBox(height: 16),

                          // STEP B: PAY VIA SELECTED APP BUTTON
                          GestureDetector(
                            onTap: () => _launchUpiApp(upiId, merchantName),
                            child: AnimatedOpacity(
                              duration: const Duration(milliseconds: 200),
                              opacity: selectedUpiPackage != null ? 1.0 : 0.65,
                              child: Container(
                                width: double.infinity,
                                padding: const EdgeInsets.symmetric(vertical: 16),
                                decoration: BoxDecoration(
                                  gradient: const LinearGradient(
                                    colors: [Color(0xFF10B981), Color(0xFF0D9488)],
                                  ),
                                  borderRadius: BorderRadius.circular(20),
                                  boxShadow: [
                                    BoxShadow(
                                      color: const Color(0xFF10B981)
                                          .withValues(alpha: 0.3),
                                      blurRadius: 12,
                                      offset: const Offset(0, 5),
                                    )
                                  ],
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(Icons.open_in_new_rounded,
                                        color: Colors.white, size: 18),
                                    const SizedBox(width: 8),
                                    Flexible(
                                      child: Text(
                                        selectedUpiName.isNotEmpty
                                            ? "PAY ₹${NumberFormat('#,##0').format(amount)} VIA ${selectedUpiName.toUpperCase()}"
                                            : "SELECT A UPI APP ABOVE TO PAY",
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white,
                                          letterSpacing: 0.8,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),

                          const SizedBox(height: 20),
                          // QR + COPY UPI ID
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(24),
                              border: Border.all(color: borderColor),
                            ),
                            child: Column(
                              children: [
                                QrImageView(data: upiDeepLink, version: QrVersions.auto, size: 155),
                                const SizedBox(height: 8),
                                GestureDetector(
                                  onTap: () => _copyValue(upiId, "UPI ID"),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(upiId, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFF1E293B))),
                                      const SizedBox(width: 6),
                                      const Icon(Icons.copy, size: 14, color: Color(0xFF42A5F5)),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),

                          const SizedBox(height: 22),
                          Divider(color: borderColor),
                          const SizedBox(height: 16),

                          _buildProofForm(isDarkMode, inputBg, borderColor, textPrimary, textSecondary, "Submit Payment Proof"),
                        ],
                      ),
                    )

                  // STEP 2B: BANK TRANSFER SCREEN
                  else if (selectedChannel == 'bank' && options!['bankDetails'] != null)
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(24),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(34),
                        border: Border.all(color: borderColor),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text("School Bank Account", style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: textPrimary)),
                          const SizedBox(height: 14),
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(color: inputBg, borderRadius: BorderRadius.circular(20), border: Border.all(color: borderColor)),
                            child: Column(
                              children: [
                                _bankRow("Account Holder", options!['bankDetails']['accountHolder'] ?? '-', textSecondary, textPrimary),
                                const SizedBox(height: 10),
                                _bankRow("Bank Name", options!['bankDetails']['bankName'] ?? '-', textSecondary, textPrimary),
                                const SizedBox(height: 10),
                                _bankRow(
                                  "Account No.",
                                  options!['bankDetails']['accountNumber'] ?? '-',
                                  textSecondary,
                                  const Color(0xFF42A5F5),
                                  onCopy: () => _copyValue(options!['bankDetails']['accountNumber'] ?? '', "Account Number"),
                                ),
                                const SizedBox(height: 10),
                                _bankRow(
                                  "IFSC Code",
                                  options!['bankDetails']['ifscCode'] ?? '-',
                                  textSecondary,
                                  const Color(0xFF42A5F5),
                                  onCopy: () => _copyValue(options!['bankDetails']['ifscCode'] ?? '', "IFSC Code"),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 20),
                          _buildProofForm(isDarkMode, inputBg, borderColor, textPrimary, textSecondary, "Submit Bank Transfer UTR"),
                        ],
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

  Widget _bankRow(String label, String val, Color labelCol, Color valCol, {VoidCallback? onCopy}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: labelCol)),
        GestureDetector(
          onTap: onCopy,
          child: Row(
            children: [
              Text(val, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w900, color: valCol)),
              if (onCopy != null) ...[
                const SizedBox(width: 5),
                const Icon(Icons.copy, size: 13, color: Color(0xFF42A5F5)),
              ],
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildProofForm(bool isDarkMode, Color inputBg, Color borderColor, Color textPrimary, Color textSecondary, String submitLabel) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text("ENTER 12-DIGIT UTR / REF NO.", style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: textSecondary, letterSpacing: 1)),
        const SizedBox(height: 8),
        Container(
          decoration: BoxDecoration(color: inputBg, borderRadius: BorderRadius.circular(18), border: Border.all(color: borderColor)),
          child: TextField(
            controller: _utrController,
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: textPrimary),
            decoration: InputDecoration(
              hintText: "e.g. 434512890321",
              hintStyle: TextStyle(color: textSecondary.withValues(alpha: 0.5)),
              border: InputBorder.none,
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            ),
          ),
        ),
        const SizedBox(height: 14),

        if (screenshot == null)
          GestureDetector(
            onTap: _pickImage,
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
              decoration: BoxDecoration(
                color: const Color(0xFF42A5F5).withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: const Color(0xFF42A5F5).withValues(alpha: 0.35)),
              ),
              child: const Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.cloud_upload_outlined, color: Color(0xFF42A5F5), size: 18),
                  SizedBox(width: 8),
                  Text("Upload Screenshot (Optional if UTR entered)", style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5))),
                ],
              ),
            ),
          )
        else
          Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                width: double.infinity,
                height: 140,
                decoration: BoxDecoration(color: inputBg, borderRadius: BorderRadius.circular(18), border: Border.all(color: borderColor)),
                child: ClipRRect(borderRadius: BorderRadius.circular(16), child: Image.file(screenshot!, fit: BoxFit.contain)),
              ),
              Positioned(
                top: -8,
                right: -8,
                child: GestureDetector(
                  onTap: () => setState(() => screenshot = null),
                  child: Container(
                    padding: const EdgeInsets.all(6),
                    decoration: const BoxDecoration(color: Color(0xFFF43F5E), shape: BoxShape.circle),
                    child: const Icon(Icons.close, size: 14, color: Colors.white),
                  ),
                ),
              ),
            ],
          ),

        const SizedBox(height: 18),
        GestureDetector(
          onTap: isProcessing ? null : _handleManualSubmit,
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 17),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFF42A5F5), Color(0xFF1E6FD9)]),
              borderRadius: BorderRadius.circular(20),
            ),
            child: Center(
              child: isProcessing
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                  : Text(submitLabel.toUpperCase(), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Colors.white, letterSpacing: 1)),
            ),
          ),
        ),
      ],
    );
  }
}

// =========================================================================
// IN-APP ICICI EAZYPAY WEBVIEW (OPENS INSIDE FLUTTER APP + UPI INTERCEPT)
// =========================================================================
class _EazypayInAppWebView extends StatefulWidget {
  final String paymentUrl;
  final int amount;

  const _EazypayInAppWebView({required this.paymentUrl, required this.amount});

  @override
  State<_EazypayInAppWebView> createState() => _EazypayInAppWebViewState();
}

class _EazypayInAppWebViewState extends State<_EazypayInAppWebView> {
  late final WebViewController _controller;
  bool isPageLoading = true;
  bool hasCompleted = false;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (_) {
            if (mounted) setState(() => isPageLoading = true);
          },
          onPageFinished: (_) {
            if (mounted) setState(() => isPageLoading = false);
          },
          onNavigationRequest: (NavigationRequest req) async {
            final url = req.url;

            // 1. Intercept UPI deep links so phone's GPay/PhonePe/Paytm opens directly
            if (url.startsWith('upi://') ||
                url.startsWith('tez://') ||
                url.startsWith('phonepe://') ||
                url.startsWith('paytmmp://') ||
                url.startsWith('gpay://')) {
              try {
                await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
              } catch (_) {}
              return NavigationDecision.prevent;
            }

            // 2. Intercept backend callback redirect back to EduFlowAI
            if (!hasCompleted && url.contains('payment=success')) {
              hasCompleted = true;
              final uri = Uri.tryParse(url);
              if (mounted) {
                Navigator.of(context).pop({
                  'payment': 'success',
                  'feeId': uri?.queryParameters['feeId'],
                  'txn': uri?.queryParameters['txn'],
                });
              }
              return NavigationDecision.prevent;
            }

            if (!hasCompleted && url.contains('payment=failed')) {
              hasCompleted = true;
              if (mounted) {
                Navigator.of(context).pop({'payment': 'failed'});
              }
              return NavigationDecision.prevent;
            }

            return NavigationDecision.navigate;
          },
        ),
      )
      ..loadRequest(Uri.parse(widget.paymentUrl));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF0F172A),
        foregroundColor: Colors.white,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text("ICICI Eazypay Secure Checkout", style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900)),
            Text("Amount: ₹${NumberFormat('#,##0').format(widget.amount)}", style: const TextStyle(fontSize: 11, color: Colors.white70)),
          ],
        ),
        leading: IconButton(
          icon: const Icon(Icons.close),
          onPressed: () => Navigator.of(context).pop({'payment': 'failed'}),
        ),
      ),
      body: Stack(
        children: [
          WebViewWidget(controller: _controller),
          if (isPageLoading)
            const LinearProgressIndicator(
              color: Color(0xFF42A5F5),
              backgroundColor: Colors.transparent,
              minHeight: 3,
            ),
        ],
      ),
    );
  }
}