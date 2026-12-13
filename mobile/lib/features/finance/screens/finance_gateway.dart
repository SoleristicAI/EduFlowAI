import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:dio/dio.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/constants/app_config.dart';

class FinanceGateway extends ConsumerStatefulWidget {
  const FinanceGateway({super.key});

  @override
  ConsumerState<FinanceGateway> createState() => _FinanceGatewayState();
}

class _FinanceGatewayState extends ConsumerState<FinanceGateway> {
  bool isInitialLoading = true;
  bool isFeedLoading = false;

  String activeTab = 'eazypay'; // 'eazypay' | 'upi' | 'bank' | 'rules'
  bool testingPanelOpen = false;
  String? savingTab; // 'eazypay' | 'upi' | 'bank' | 'rules' | 'testing' | null

  Map<String, bool> editMode = {
    'eazypay': false,
    'upi': false,
    'bank': false,
    'rules': false,
  };

  Map<String, dynamic> savedConfig = _emptyConfig();
  Map<String, dynamic> draftConfig = _emptyConfig();

  // Controllers
  final _merchantIdCtrl = TextEditingController();
  final _submerchantCtrl = TextEditingController();
  final _aesKeyCtrl = TextEditingController();
  final _upiIdCtrl = TextEditingController();
  final _merchantNameCtrl = TextEditingController();
  final _accHolderCtrl = TextEditingController();
  final _bankNameCtrl = TextEditingController();
  final _accNumberCtrl = TextEditingController();
  final _ifscCtrl = TextEditingController();
  final _minPartialCtrl = TextEditingController();

  List<dynamic> pendingVerifications = [];
  List<dynamic> resolvedSignals = [];
  String? activeSession;
  List<String> availableSessions = [];

  static Map<String, dynamic> _emptyConfig() => {
        'eazypay': {
          'isEnabled': false,
          'mode': 'LIVE',
          'merchantId': '',
          'submerchantId': '45',
          'aesKey': '',
          'hasAesKey': false,
        },
        'upi': {'isActive': false, 'upiId': '', 'merchantName': ''},
        'bankDetails': {
          'isEnabled': false,
          'accountHolder': '',
          'bankName': '',
          'accountNumber': '',
          'ifscCode': '',
        },
        'flexibleRules': {'allowPartialPayment': true, 'minPartialAmount': 500},
      };

  @override
  void initState() {
    super.initState();
    _initSession();
  }

  @override
  void dispose() {
    _merchantIdCtrl.dispose();
    _submerchantCtrl.dispose();
    _aesKeyCtrl.dispose();
    _upiIdCtrl.dispose();
    _merchantNameCtrl.dispose();
    _accHolderCtrl.dispose();
    _bankNameCtrl.dispose();
    _accNumberCtrl.dispose();
    _ifscCtrl.dispose();
    _minPartialCtrl.dispose();
    super.dispose();
  }

  Map<String, dynamic> _normalize(Map<String, dynamic> d) => {
        'eazypay': {
          'isEnabled': d['eazypay']?['isEnabled'] == true,
          'mode': (d['eazypay']?['mode'] ?? 'LIVE').toString(),
          'merchantId': (d['eazypay']?['merchantId'] ?? '').toString(),
          'submerchantId': (d['eazypay']?['submerchantId'] ?? '45').toString(),
          'aesKey': '',
          'hasAesKey': d['eazypay']?['hasAesKey'] == true,
        },
        'upi': {
          'isActive': d['upi']?['isActive'] == true,
          'upiId': (d['upi']?['upiId'] ?? '').toString(),
          'merchantName': (d['upi']?['merchantName'] ?? '').toString(),
        },
        'bankDetails': {
          'isEnabled': d['bankDetails']?['isEnabled'] == true,
          'accountHolder': (d['bankDetails']?['accountHolder'] ?? '').toString(),
          'bankName': (d['bankDetails']?['bankName'] ?? '').toString(),
          'accountNumber': (d['bankDetails']?['accountNumber'] ?? '').toString(),
          'ifscCode': (d['bankDetails']?['ifscCode'] ?? '').toString(),
        },
        'flexibleRules': {
          'allowPartialPayment': d['flexibleRules']?['allowPartialPayment'] != false,
          'minPartialAmount': ((d['flexibleRules']?['minPartialAmount'] ?? 500) as num).toInt(),
        },
      };

  void _syncControllersFrom(Map<String, dynamic> cfg, {String? onlyTab}) {
    if (onlyTab == null || onlyTab == 'eazypay') {
      _merchantIdCtrl.text = cfg['eazypay']['merchantId'] ?? '';
      _submerchantCtrl.text = cfg['eazypay']['submerchantId'] ?? '45';
      _aesKeyCtrl.text = '';
    }
    if (onlyTab == null || onlyTab == 'upi') {
      _upiIdCtrl.text = cfg['upi']['upiId'] ?? '';
      _merchantNameCtrl.text = cfg['upi']['merchantName'] ?? '';
    }
    if (onlyTab == null || onlyTab == 'bank') {
      _accHolderCtrl.text = cfg['bankDetails']['accountHolder'] ?? '';
      _bankNameCtrl.text = cfg['bankDetails']['bankName'] ?? '';
      _accNumberCtrl.text = cfg['bankDetails']['accountNumber'] ?? '';
      _ifscCtrl.text = cfg['bankDetails']['ifscCode'] ?? '';
    }
    if (onlyTab == null || onlyTab == 'rules') {
      _minPartialCtrl.text = (cfg['flexibleRules']['minPartialAmount'] ?? 500).toString();
    }
  }

  Future<void> _initSession() async {
    try {
      final sessionRes = await ApiClient.dio.get('/users/general/session-info');
      if (mounted) {
        activeSession = sessionRes.data['activeSession'];
        availableSessions = List<String>.from(sessionRes.data['allAvailableSessions'] ?? []);
      }
      await _loadInitial(sessionParam: activeSession);
    } catch (_) {
      await _loadInitial();
    }
  }

  Future<void> _loadInitial({String? sessionParam}) async {
    setState(() => isInitialLoading = true);
    try {
      final results = await Future.wait([
        ApiClient.dio.get('/fees/gateway/config'),
        ApiClient.dio.get('/fees/gateway/activity-feed${sessionParam != null ? "?session=$sessionParam" : ""}'),
      ]);

      final norm = _normalize(Map<String, dynamic>.from(results[0].data));
      final feed = Map<String, dynamic>.from(results[1].data);

      if (mounted) {
        savedConfig = _normalize(norm);
        draftConfig = _normalize(norm);
        _syncControllersFrom(norm);

        editMode = {
          'eazypay': norm['eazypay']['merchantId'].toString().isEmpty && norm['eazypay']['hasAesKey'] != true,
          'upi': norm['upi']['upiId'].toString().isEmpty,
          'bank': norm['bankDetails']['accountNumber'].toString().isEmpty,
          'rules': false,
        };

        if (kDebugMode && norm['eazypay']['isEnabled'] == true && norm['eazypay']['mode'] == 'SANDBOX') {
          testingPanelOpen = true;
        }

        pendingVerifications = feed['pending'] ?? [];
        resolvedSignals = feed['resolved'] ?? [];
      }
    } catch (_) {
      _showToast("Failed to sync Finance Terminal.", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _fetchFeedOnly({String? sessionParam}) async {
    setState(() => isFeedLoading = true);
    try {
      final res = await ApiClient.dio.get(
        '/fees/gateway/activity-feed${sessionParam != null ? "?session=$sessionParam" : ""}',
      );
      if (mounted) {
        setState(() {
          pendingVerifications = res.data['pending'] ?? [];
          resolvedSignals = res.data['resolved'] ?? [];
        });
      }
    } catch (_) {
      _showToast("Failed to refresh feed.", isError: true);
    } finally {
      if (mounted) setState(() => isFeedLoading = false);
    }
  }

  // Independent per-tab save (inline box loader only, no full screen reload)
  Future<void> _saveSection(String tabKey) async {
    setState(() => savingTab = tabKey);
    try {
      final payload = _normalize(savedConfig);

      if (tabKey == 'eazypay') {
        payload['eazypay'] = {
          'isEnabled': draftConfig['eazypay']['isEnabled'] == true,
          'mode': draftConfig['eazypay']['mode'] == 'UAT' ? 'UAT' : 'LIVE',
          'merchantId': _merchantIdCtrl.text.trim(),
          'submerchantId': _submerchantCtrl.text.trim().isEmpty ? '45' : _submerchantCtrl.text.trim(),
          'aesKey': _aesKeyCtrl.text.trim(),
        };
      } else if (tabKey == 'upi') {
        payload['upi'] = {
          'isActive': draftConfig['upi']['isActive'] == true,
          'upiId': _upiIdCtrl.text.trim(),
          'merchantName': _merchantNameCtrl.text.trim(),
        };
      } else if (tabKey == 'bank') {
        payload['bankDetails'] = {
          'isEnabled': draftConfig['bankDetails']['isEnabled'] == true,
          'accountHolder': _accHolderCtrl.text.trim(),
          'bankName': _bankNameCtrl.text.trim(),
          'accountNumber': _accNumberCtrl.text.trim(),
          'ifscCode': _ifscCtrl.text.trim().toUpperCase(),
        };
      } else if (tabKey == 'rules') {
        payload['flexibleRules'] = {
          'allowPartialPayment': draftConfig['flexibleRules']['allowPartialPayment'] != false,
          'minPartialAmount': int.tryParse(_minPartialCtrl.text.trim()) ?? 500,
        };
      }

      final saveRes = await ApiClient.dio.post('/fees/gateway/config', data: payload);
      final freshRes = await ApiClient.dio.get('/fees/gateway/config');
      final fresh = _normalize(Map<String, dynamic>.from(freshRes.data));

      if (mounted) {
        setState(() {
          savedConfig = _normalize(fresh);
          if (tabKey == 'eazypay') draftConfig['eazypay'] = Map<String, dynamic>.from(fresh['eazypay']);
          if (tabKey == 'upi') draftConfig['upi'] = Map<String, dynamic>.from(fresh['upi']);
          if (tabKey == 'bank') draftConfig['bankDetails'] = Map<String, dynamic>.from(fresh['bankDetails']);
          if (tabKey == 'rules') draftConfig['flexibleRules'] = Map<String, dynamic>.from(fresh['flexibleRules']);
          _syncControllersFrom(fresh, onlyTab: tabKey);
          editMode[tabKey] = false;
        });
        _showToast(saveRes.data['message']?.toString() ?? "Settings saved!");
      }
    } catch (e) {
      String msg = "Failed to save settings.";
      if (e is DioException && e.response?.data is Map) {
        msg = e.response?.data['message']?.toString() ?? msg;
      }
      _showToast(msg, isError: true);
    } finally {
      if (mounted) setState(() => savingTab = null);
    }
  }

  void _cancelEdit(String tabKey) {
    setState(() {
      if (tabKey == 'eazypay') draftConfig['eazypay'] = Map<String, dynamic>.from(savedConfig['eazypay']);
      if (tabKey == 'upi') draftConfig['upi'] = Map<String, dynamic>.from(savedConfig['upi']);
      if (tabKey == 'bank') draftConfig['bankDetails'] = Map<String, dynamic>.from(savedConfig['bankDetails']);
      if (tabKey == 'rules') draftConfig['flexibleRules'] = Map<String, dynamic>.from(savedConfig['flexibleRules']);
      _syncControllersFrom(savedConfig, onlyTab: tabKey);
      editMode[tabKey] = false;
    });
  }

  // Debug-only Sandbox Test Mode (automatically hidden in release builds!)
  Future<void> _toggleSandboxMode(bool enableSandbox) async {
    if (!kDebugMode) return;
    setState(() => savingTab = 'testing');
    try {
      final payload = _normalize(savedConfig);
      if (enableSandbox) {
        payload['eazypay']['isEnabled'] = true;
        payload['eazypay']['mode'] = 'SANDBOX';
        payload['upi']['isActive'] = false;
        payload['bankDetails']['isEnabled'] = false;
      } else {
        payload['eazypay']['isEnabled'] = false;
        payload['eazypay']['mode'] = 'LIVE';
      }

      await ApiClient.dio.post('/fees/gateway/config', data: payload);
      final freshRes = await ApiClient.dio.get('/fees/gateway/config');
      final fresh = _normalize(Map<String, dynamic>.from(freshRes.data));

      if (mounted) {
        setState(() {
          savedConfig = _normalize(fresh);
          draftConfig = _normalize(fresh);
          _syncControllersFrom(fresh);
          if (!enableSandbox) testingPanelOpen = false;
        });
        _showToast(enableSandbox
            ? "Sandbox Test Mode ACTIVE! Other tabs paused."
            : "Sandbox OFF. Normal tabs unlocked!");
      }
    } catch (_) {
      _showToast("Failed to update Test Mode.", isError: true);
    } finally {
      if (mounted) setState(() => savingTab = null);
    }
  }

  Future<void> _handleAuditAction(String feeId, String action) async {
    setState(() => isFeedLoading = true);
    try {
      final route = action == 'verify' ? '/fees/audit/verify-payment' : '/fees/audit/reject-payment';
      final res = await ApiClient.dio.post(route, data: {'feeId': feeId});
      if (res.data['success'] == true) {
        _showToast(action == 'verify' ? "Payment Approved & Ledger Updated!" : "Payment Rejected.");
        await _fetchFeedOnly(sessionParam: activeSession);
      }
    } catch (_) {
      _showToast("Action failed. Please retry.", isError: true);
      if (mounted) setState(() => isFeedLoading = false);
    }
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(isError ? Icons.error : Icons.check_circle, color: Colors.white, size: 18),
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

  void _showSignalModal(Map<String, dynamic> signal) {
    final isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final modalBg = isDark ? const Color(0xFF1E293B) : Colors.white;
    final cardBorder = isDark ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final subtleBg = isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final bool isPending = signal['status'] == 'Pending';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.88),
        decoration: BoxDecoration(
          color: modalBg,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
          border: Border.all(color: cardBorder),
        ),
        padding: const EdgeInsets.all(24),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text("TRANSACTION DETAILS", style: TextStyle(fontSize: 13, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5), letterSpacing: 1.5)),
                  IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                ],
              ),
              const SizedBox(height: 10),

              if (signal['paymentScreenshot'] != null && signal['paymentScreenshot'].toString().isNotEmpty)
                Container(
                  width: double.infinity,
                  height: 220,
                  margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(color: subtleBg, borderRadius: BorderRadius.circular(22), border: Border.all(color: cardBorder)),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(22),
                    child: Image.network(AppConfig.getAbsoluteUrl(signal['paymentScreenshot']), fit: BoxFit.contain),
                  ),
                ),

              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(color: subtleBg, borderRadius: BorderRadius.circular(20), border: Border.all(color: cardBorder)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text((signal['student']?['name'] ?? 'Student').toString(), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: textPrimary)),
                    const SizedBox(height: 4),
                    Text("${signal['student']?['grade'] ?? 'N/A'} • ${signal['student']?['enrollmentNo'] ?? 'N/A'}", style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.grey)),
                    if (signal['student']?['phone'] != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text("Phone: ${signal['student']['phone']}", style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.grey)),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  color: const Color(0xFF10B981).withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: const Color(0xFF10B981).withValues(alpha: 0.3)),
                ),
                child: Column(
                  children: [
                    Text("AMOUNT (${signal['feeType'] ?? 'Academic'})", style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: Color(0xFF10B981))),
                    Text("₹${NumberFormat('#,##0').format(signal['amountPaid'] ?? 0)}", style: TextStyle(fontSize: 30, fontWeight: FontWeight.w900, color: textPrimary)),
                    if (signal['gatewayTxnId'] != null || signal['utrNumber'] != null)
                      Text(
                        "UTR / TXN: ${signal['gatewayTxnId'] ?? signal['utrNumber']}",
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5)),
                      ),
                  ],
                ),
              ),

              if (isPending) ...[
                const SizedBox(height: 18),
                Row(
                  children: [
                    Expanded(
                      child: GestureDetector(
                        onTap: () {
                          Navigator.pop(ctx);
                          _handleAuditAction(signal['_id'], 'reject');
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF43F5E).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(18),
                          ),
                          child: const Text("REJECT", textAlign: TextAlign.center, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFFF43F5E))),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      flex: 2,
                      child: GestureDetector(
                        onTap: () {
                          Navigator.pop(ctx);
                          _handleAuditAction(signal['_id'], 'verify');
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          decoration: BoxDecoration(color: const Color(0xFF10B981), borderRadius: BorderRadius.circular(18)),
                          child: const Text("APPROVE & UPDATE", textAlign: TextAlign.center, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Colors.white)),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading) return const CustomLoader();

    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor = isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF4F7FB);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder = isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textPrimary = isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSecondary = isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color inputBg = isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final bool isSandboxActive = kDebugMode &&
        savedConfig['eazypay']['isEnabled'] == true &&
        savedConfig['eazypay']['mode'] == 'SANDBOX';
    final bool otherTabsLocked = kDebugMode && (testingPanelOpen || isSandboxActive);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) context.pop();
        else context.go('/finance/dashboard');
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        color: bgColor,
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: RefreshIndicator(
            color: const Color(0xFF42A5F5),
            onRefresh: () => _fetchFeedOnly(sessionParam: activeSession),
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(parent: ClampingScrollPhysics()),
              padding: const EdgeInsets.only(bottom: 50),
              child: Column(
                children: [
                  // HEADER
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.only(top: 58, bottom: 72, left: 20, right: 20),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        colors: isDarkMode
                            ? [const Color(0xFF1E3A8A), const Color(0xFF2563EB)]
                            : [const Color(0xFF42A5F5), const Color(0xFF1E6FD9)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(48)),
                    ),
                    child: Column(
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            GestureDetector(
                              onTap: () => context.canPop() ? context.pop() : context.go('/finance/dashboard'),
                              child: Container(
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(14)),
                                child: const Icon(Icons.arrow_back, color: Colors.white, size: 22),
                              ),
                            ),
                            const Column(
                              children: [
                                Text("Finance Gateway", style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: Colors.white, fontStyle: FontStyle.italic)),
                                Text("EAZYPAY • UPI • BANK • FLEXIBLE", style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Colors.white70, letterSpacing: 1.5)),
                              ],
                            ),
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(14)),
                              child: const Icon(Icons.security, color: Colors.white, size: 22),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),

                  Transform.translate(
                    offset: const Offset(0, -40),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // DEBUG-ONLY SEPARATE TEST MODE BAR (HIDDEN ON RELEASE BUILDS)
                          if (kDebugMode) ...[
                            Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: const Color(0xFF0F172A),
                                borderRadius: BorderRadius.circular(22),
                                border: Border.all(color: const Color(0xFF334155)),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: otherTabsLocked ? const Color(0xFFF59E0B) : const Color(0xFF1E293B),
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    child: Icon(Icons.science_rounded, size: 18, color: otherTabsLocked ? Colors.black : const Color(0xFFF59E0B)),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        const Text("LOCAL TESTING MODE", style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: Color(0xFFFCD34D), letterSpacing: 1)),
                                        Text(
                                          otherTabsLocked ? "Other tabs locked during testing" : "Auto-hidden in release APK",
                                          style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8)),
                                        ),
                                      ],
                                    ),
                                  ),
                                  GestureDetector(
                                    onTap: () {
                                      if (testingPanelOpen) {
                                        if (isSandboxActive) _toggleSandboxMode(false);
                                        else setState(() => testingPanelOpen = false);
                                      } else {
                                        setState(() => testingPanelOpen = true);
                                      }
                                    },
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                      decoration: BoxDecoration(
                                        color: testingPanelOpen ? const Color(0xFFF43F5E) : const Color(0xFFF59E0B),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        testingPanelOpen ? "EXIT TEST" : "TEST MODE",
                                        style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: testingPanelOpen ? Colors.white : Colors.black),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 14),
                          ],

                          // SETTINGS CARD WITH INLINE LOADER OVERLAY
                          Stack(
                            children: [
                              Container(
                                width: double.infinity,
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(30),
                                  border: Border.all(color: cardBorder),
                                  boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 12, offset: Offset(0, 5))],
                                ),
                                child: Column(
                                  children: [
                                    // 4 INDEPENDENT CHANNEL TABS
                                    Container(
                                      padding: const EdgeInsets.all(6),
                                      decoration: BoxDecoration(
                                        color: inputBg,
                                        borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
                                        border: Border(bottom: BorderSide(color: cardBorder)),
                                      ),
                                      child: Row(
                                        children: [
                                          _tabBtn('eazypay', 'Eazypay', Icons.bolt_rounded, otherTabsLocked,
                                              savedConfig['eazypay']['isEnabled'] == true && savedConfig['eazypay']['mode'] != 'SANDBOX'),
                                          _tabBtn('upi', 'UPI', Icons.smartphone_rounded, otherTabsLocked, savedConfig['upi']['isActive'] == true),
                                          _tabBtn('bank', 'Bank', Icons.account_balance_rounded, otherTabsLocked, savedConfig['bankDetails']['isEnabled'] == true),
                                          _tabBtn('rules', 'Flexible', Icons.tune_rounded, otherTabsLocked, savedConfig['flexibleRules']['allowPartialPayment'] == true),
                                        ],
                                      ),
                                    ),

                                    Padding(
                                      padding: const EdgeInsets.all(20),
                                      child: otherTabsLocked
                                          ? _buildTestingPanel(isSandboxActive)
                                          : _buildActiveTabBody(isDarkMode, inputBg, cardBorder, textPrimary, textSecondary),
                                    ),
                                  ],
                                ),
                              ),

                              // INLINE BOX LOADER (No full-page reload!)
                              if (savingTab != null)
                                Positioned.fill(
                                  child: Container(
                                    decoration: BoxDecoration(
                                      color: cardColor.withValues(alpha: 0.85),
                                      borderRadius: BorderRadius.circular(30),
                                    ),
                                    child: const Column(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        CircularProgressIndicator(color: Color(0xFF42A5F5)),
                                        SizedBox(height: 10),
                                        Text("SAVING SETTINGS...", style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5), letterSpacing: 1.5)),
                                      ],
                                    ),
                                  ),
                                ),
                            ],
                          ),

                          const SizedBox(height: 28),

                          // PENDING MANUAL APPROVALS
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Text("PENDING APPROVALS", style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFFF43F5E), letterSpacing: 1.5)),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(color: const Color(0xFFF43F5E).withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
                                child: Text("${pendingVerifications.length} PENDING", style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: Color(0xFFF43F5E))),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),

                          if (isFeedLoading)
                            const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator(color: Color(0xFF42A5F5))))
                          else if (pendingVerifications.isEmpty)
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.symmetric(vertical: 28),
                              decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(24), border: Border.all(color: cardBorder)),
                              child: Column(
                                children: [
                                  const Icon(Icons.check_circle_outline, size: 34, color: Color(0xFF10B981)),
                                  const SizedBox(height: 8),
                                  Text("ZERO PENDING PROOFS", style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: textSecondary, letterSpacing: 1.5)),
                                ],
                              ),
                            )
                          else
                            ...pendingVerifications.map((item) => _feedTile(item, cardColor, cardBorder, inputBg, textPrimary, textSecondary, isPending: true)),

                          const SizedBox(height: 28),

                          // ONLINE COLLECTION LEDGER
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text("ONLINE COLLECTION LEDGER", style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: textSecondary, letterSpacing: 1.5)),
                              PopupMenuButton<String>(
                                initialValue: activeSession,
                                color: cardColor,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                                onSelected: (val) {
                                  setState(() => activeSession = val);
                                  _fetchFeedOnly(sessionParam: val);
                                },
                                itemBuilder: (_) => availableSessions
                                    .map((s) => PopupMenuItem(value: s, child: Text(s, style: TextStyle(fontWeight: FontWeight.w900, color: s == activeSession ? const Color(0xFF42A5F5) : textPrimary))))
                                    .toList(),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                  decoration: BoxDecoration(color: const Color(0xFF42A5F5).withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.history, size: 13, color: Color(0xFF42A5F5)),
                                      const SizedBox(width: 4),
                                      Text(activeSession ?? '...', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: Color(0xFF42A5F5))),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),

                          if (resolvedSignals.isEmpty)
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.symmetric(vertical: 28),
                              decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(24), border: Border.all(color: cardBorder)),
                              child: Center(child: Text("NO ONLINE TRANSACTIONS YET", style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: textSecondary))),
                            )
                          else
                            ...resolvedSignals.map((item) => _feedTile(item, cardColor, cardBorder, inputBg, textPrimary, textSecondary, isPending: false)),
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

  Widget _tabBtn(String id, String label, IconData icon, bool locked, bool isActiveDot) {
    final bool selected = !locked && activeTab == id;
    return Expanded(
      child: GestureDetector(
        onTap: locked ? null : () => setState(() => activeTab = id),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(
            color: selected ? const Color(0xFF42A5F5) : Colors.transparent,
            borderRadius: BorderRadius.circular(18),
          ),
          child: Opacity(
            opacity: locked ? 0.35 : 1,
            child: Column(
              children: [
                Stack(
                  clipBehavior: Clip.none,
                  children: [
                    Icon(locked ? Icons.lock : icon, size: 17, color: selected ? Colors.white : const Color(0xFF64748B)),
                    if (isActiveDot && !locked)
                      Positioned(
                        top: -2,
                        right: -6,
                        child: Container(width: 6, height: 6, decoration: BoxDecoration(color: selected ? Colors.greenAccent : const Color(0xFF10B981), shape: BoxShape.circle)),
                      ),
                  ],
                ),
                const SizedBox(height: 3),
                Text(label.toUpperCase(), style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: selected ? Colors.white : const Color(0xFF64748B))),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildTestingPanel(bool isSandboxActive) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: const Color(0xFFF59E0B).withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFF59E0B).withValues(alpha: 0.35)),
          ),
          child: const Text(
            "Sandbox lets you test instant Eazypay auto-verification locally without ICICI credentials. Live UPI & Bank stay paused until you exit Testing Mode.",
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFFB45309)),
          ),
        ),
        const SizedBox(height: 16),
        if (isSandboxActive) ...[
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 14),
            decoration: BoxDecoration(color: const Color(0xFF10B981).withValues(alpha: 0.12), borderRadius: BorderRadius.circular(16)),
            child: const Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.check_circle, color: Color(0xFF10B981), size: 16),
                SizedBox(width: 6),
                Text("SANDBOX ACTIVE & SAVED", style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF10B981))),
              ],
            ),
          ),
          const SizedBox(height: 12),
          GestureDetector(
            onTap: () => _toggleSandboxMode(false),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 16),
              decoration: BoxDecoration(color: const Color(0xFFF43F5E), borderRadius: BorderRadius.circular(18)),
              child: const Text("TURN OFF TESTING & UNLOCK ALL TABS", textAlign: TextAlign.center, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Colors.white)),
            ),
          ),
        ] else ...[
          GestureDetector(
            onTap: () => _toggleSandboxMode(true),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 16),
              decoration: BoxDecoration(color: const Color(0xFF0F172A), borderRadius: BorderRadius.circular(18)),
              child: const Text("ACTIVATE SANDBOX TESTING", textAlign: TextAlign.center, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFFFCD34D))),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildActiveTabBody(bool isDark, Color inputBg, Color borderColor, Color textPrimary, Color textSecondary) {
    final bool isEd = editMode[activeTab] == true;

    Widget topBar(String title, String sub) => Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: textPrimary)),
                    Text(sub, style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: textSecondary)),
                  ],
                ),
              ),
              GestureDetector(
                onTap: () => isEd ? _cancelEdit(activeTab) : setState(() => editMode[activeTab] = true),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                  decoration: BoxDecoration(
                    color: isEd ? const Color(0xFFF43F5E).withValues(alpha: 0.12) : const Color(0xFF42A5F5).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      Icon(isEd ? Icons.close : Icons.edit, size: 13, color: isEd ? const Color(0xFFF43F5E) : const Color(0xFF42A5F5)),
                      const SizedBox(width: 4),
                      Text(isEd ? "CANCEL" : "EDIT", style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: isEd ? const Color(0xFFF43F5E) : const Color(0xFF42A5F5))),
                    ],
                  ),
                ),
              ),
            ],
          ),
        );

    Widget footer(String saveLabel) => Padding(
          padding: const EdgeInsets.only(top: 16),
          child: !isEd
              ? Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  decoration: BoxDecoration(
                    color: const Color(0xFF10B981).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: const Color(0xFF10B981).withValues(alpha: 0.3)),
                  ),
                  child: const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.check_circle, size: 16, color: Color(0xFF10B981)),
                      SizedBox(width: 6),
                      Text("SAVED", style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFF10B981), letterSpacing: 1.5)),
                    ],
                  ),
                )
              : GestureDetector(
                  onTap: () => _saveSection(activeTab),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Color(0xFF42A5F5), Color(0xFF1E6FD9)]),
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: Text(saveLabel.toUpperCase(), textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Colors.white, letterSpacing: 1)),
                  ),
                ),
        );

    Widget field(String label, TextEditingController ctrl, String hint, {bool obscure = false, TextInputType kb = TextInputType.text, int? maxLen}) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label.toUpperCase(), style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: textSecondary)),
              const SizedBox(height: 5),
              Container(
                decoration: BoxDecoration(
                  color: isEd ? inputBg : inputBg.withValues(alpha: 0.6),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: borderColor),
                ),
                child: TextField(
                  controller: ctrl,
                  enabled: isEd,
                  obscureText: obscure,
                  keyboardType: kb,
                  maxLength: maxLen,
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w900, color: isEd ? textPrimary : textSecondary),
                  decoration: InputDecoration(
                    counterText: '',
                    hintText: hint,
                    hintStyle: TextStyle(color: textSecondary.withValues(alpha: 0.5)),
                    border: InputBorder.none,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
                  ),
                ),
              ),
            ],
          ),
        );

    Widget toggleRow(String label, bool val, ValueChanged<bool> onChanged) => Container(
          margin: const EdgeInsets.only(bottom: 14),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(color: inputBg, borderRadius: BorderRadius.circular(16), border: Border.all(color: borderColor)),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(child: Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w900, color: textPrimary))),
              Switch(
                value: val,
                activeColor: const Color(0xFF10B981),
                onChanged: isEd ? onChanged : null,
              ),
            ],
          ),
        );

    if (activeTab == 'eazypay') {
      final mode = draftConfig['eazypay']['mode'] == 'UAT' ? 'UAT' : 'LIVE';
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          topBar("ICICI Eazypay", "Auto-verified UPI, Cards & NetBanking"),
          toggleRow(
            "Enable Eazypay Gateway",
            draftConfig['eazypay']['isEnabled'] == true && draftConfig['eazypay']['mode'] != 'SANDBOX',
            (v) => setState(() {
              draftConfig['eazypay']['isEnabled'] = v;
              if (draftConfig['eazypay']['mode'] == 'SANDBOX') draftConfig['eazypay']['mode'] = 'LIVE';
            }),
          ),
          Row(
            children: ['LIVE', 'UAT'].map((m) {
              final sel = mode == m;
              return Expanded(
                child: GestureDetector(
                  onTap: isEd ? () => setState(() => draftConfig['eazypay']['mode'] = m) : null,
                  child: Container(
                    margin: EdgeInsets.only(right: m == 'LIVE' ? 8 : 0, bottom: 12),
                    padding: const EdgeInsets.symmetric(vertical: 11),
                    decoration: BoxDecoration(
                      color: sel ? const Color(0xFF0F172A) : inputBg,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: sel ? const Color(0xFF0F172A) : borderColor),
                    ),
                    child: Text("ICICI $m", textAlign: TextAlign.center, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: sel ? Colors.white : textSecondary)),
                  ),
                ),
              );
            }).toList(),
          ),
          field("Merchant ID (ICID)", _merchantIdCtrl, "e.g. 384920"),
          field("Submerchant ID", _submerchantCtrl, "45"),
          field(
            "AES Encryption Key (16 chars)",
            _aesKeyCtrl,
            draftConfig['eazypay']['hasAesKey'] == true ? "•••••••••••• (Saved)" : "16-char ICICI Key",
            obscure: true,
            maxLen: 16,
          ),
          footer("Save Eazypay Settings"),
        ],
      );
    }

    if (activeTab == 'upi') {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          topBar("Direct UPI (Zero MDR)", "1-Tap Same-Phone UPI + QR + UTR"),
          toggleRow("Enable Direct UPI", draftConfig['upi']['isActive'] == true, (v) => setState(() => draftConfig['upi']['isActive'] = v)),
          field("School UPI ID (VPA)", _upiIdCtrl, "school@icici"),
          field("Account / Merchant Name", _merchantNameCtrl, "Institution Name"),
          footer("Save UPI Settings"),
        ],
      );
    }

    if (activeTab == 'bank') {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          topBar("Bank Transfer (NEFT/IMPS)", "Account & IFSC details for parents"),
          toggleRow("Enable Bank Transfer", draftConfig['bankDetails']['isEnabled'] == true, (v) => setState(() => draftConfig['bankDetails']['isEnabled'] = v)),
          field("Account Holder Name", _accHolderCtrl, "School Trust Name"),
          field("Bank Name", _bankNameCtrl, "ICICI Bank"),
          field("Account Number", _accNumberCtrl, "Account Number"),
          field("IFSC Code", _ifscCtrl, "ICIC0001234"),
          footer("Save Bank Details"),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        topBar("Flexible Fee Rules", "Control partial / custom parent payments"),
        toggleRow(
          "Allow Partial Payments",
          draftConfig['flexibleRules']['allowPartialPayment'] != false,
          (v) => setState(() => draftConfig['flexibleRules']['allowPartialPayment'] = v),
        ),
        if (draftConfig['flexibleRules']['allowPartialPayment'] != false)
          field("Minimum Partial Amount (₹)", _minPartialCtrl, "500", kb: TextInputType.number),
        footer("Save Flexible Rules"),
      ],
    );
  }

  Widget _feedTile(Map<String, dynamic> item, Color cardColor, Color cardBorder, Color inputBg, Color textPrimary, Color textSecondary, {required bool isPending}) {
    final bool isVerified = item['status'] == 'Verified';
    final String refStr = (item['gatewayTxnId'] ?? item['utrNumber'] ?? item['_id']?.toString().substring(item['_id'].toString().length - 8) ?? '').toString().toUpperCase();
    return GestureDetector(
      onTap: () => _showSignalModal(item),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(24), border: Border.all(color: cardBorder)),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(
                color: isPending
                    ? const Color(0xFFF59E0B).withValues(alpha: 0.12)
                    : (isVerified ? const Color(0xFF10B981).withValues(alpha: 0.12) : const Color(0xFFF43F5E).withValues(alpha: 0.12)),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Icon(
                isPending ? Icons.watch_later_outlined : (isVerified ? Icons.check_circle : Icons.close),
                size: 18,
                color: isPending ? const Color(0xFFF59E0B) : (isVerified ? const Color(0xFF10B981) : const Color(0xFFF43F5E)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text((item['student']?['name'] ?? 'Student').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: textPrimary)),
                  const SizedBox(height: 2),
                  Text(
                    "${item['student']?['grade'] ?? ''} • ${item['gateway'] == 'Eazypay' ? 'Eazypay Auto' : (item['paymentMode'] ?? 'UPI')} • $refStr",
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: textSecondary),
                  ),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text("₹${NumberFormat('#,##0').format(item['amountPaid'] ?? 0)}", style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: textPrimary)),
                Text(
                  isPending ? "REVIEW" : (item['verifiedBy'] == 'Eazypay-Auto' ? "AUTO ⚡" : (isVerified ? "VERIFIED" : "REJECTED")),
                  style: TextStyle(
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                    color: isPending ? const Color(0xFFF59E0B) : (isVerified ? const Color(0xFF10B981) : const Color(0xFFF43F5E)),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}