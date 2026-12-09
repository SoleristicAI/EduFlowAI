import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:path_provider/path_provider.dart';
import 'package:dio/dio.dart';
import 'package:pdf/pdf.dart';
import 'package:intl/intl.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:open_filex/open_filex.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/constants/app_config.dart';

class StudentDatesheet extends ConsumerStatefulWidget {
  const StudentDatesheet({super.key});

  @override
  ConsumerState<StudentDatesheet> createState() => _StudentDatesheetState();
}

class _StudentDatesheetState extends ConsumerState<StudentDatesheet> {
  bool isInitialLoading = true;
  bool isDownloading = false;
  List<dynamic> datesheets = [];
  Map<String, dynamic>? user;
  String currentSchoolName = "EduFlowAI Public School";
  Set<String> verifiedIds = {};

  // Views: 'list', 'vault', 'success', 'download'
  String currentView = 'list';
  Map<String, dynamic>? selectedDatesheet;
  bool isValidated = false;

  // Form State
  final TextEditingController _nameCtrl = TextEditingController();
  final TextEditingController _phoneCtrl = TextEditingController();
  final TextEditingController _enrollCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _initializeData();
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _enrollCtrl.dispose();
    super.dispose();
  }

  String get _studentExactGrade =>
      (user?['grade'] ?? '').toString().trim().toUpperCase();

  String get _studentBaseGrade =>
      _studentExactGrade.split('-').first.trim().toUpperCase();

  Future<void> _initializeData() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');

      if (userStr != null) {
        user = jsonDecode(userStr);
        if (user?['schoolId'] != null &&
            user!['schoolId'] is Map<String, dynamic>) {
          final sName = user!['schoolId']['schoolName'] ?? user!['schoolId']['name'];
          if (sName != null && sName.toString().trim().isNotEmpty) {
            currentSchoolName = sName.toString();
          }
        }
      }
    } catch (e) {
      debugPrint("Local Data Parsing Error: $e");
    } finally {
      await _fetchDatesheets(isRefresh: false);
    }
  }

  Future<void> _syncVerifiedCache(List<dynamic> list) async {
    final prefs = await SharedPreferences.getInstance();
    final enrollNo = (user?['enrollmentNo'] ?? '').toString();
    final Set<String> found = {};
    for (final ds in list) {
      final id = (ds['_id'] ?? '').toString();
      if (id.isNotEmpty &&
          prefs.getString('datesheet_verified_${enrollNo}_$id') == 'true') {
        found.add(id);
      }
    }
    verifiedIds = found;
  }

  Future<void> _fetchDatesheets({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isInitialLoading = true);

    try {
      final response = await ApiClient.dio.get('/datesheet/my-datesheet');
      final list = (response.data as List<dynamic>?) ?? [];
      await _syncVerifiedCache(list);
      if (mounted) {
        setState(() {
          datesheets = list;
          isInitialLoading = false;
        });
      }
    } catch (err) {
      _showToast("Failed to load datesheet.", isError: true);
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _handleRefresh() async {
    await _fetchDatesheets(isRefresh: true);
  }

  Future<void> _handleSelectDatesheet(Map<String, dynamic> ds) async {
    final dsId = (ds['_id'] ?? '').toString();
    final isVerified = verifiedIds.contains(dsId);

    setState(() {
      selectedDatesheet = ds;
      isValidated = isVerified;
      if (isVerified) {
        currentView = 'download';
      } else {
        _nameCtrl.clear();
        _phoneCtrl.clear();
        _enrollCtrl.clear();
        currentView = 'vault';
      }
    });
  }

  Future<void> _handleValidationSubmit() async {
    FocusScope.of(context).unfocus();

    final nameMatch = _nameCtrl.text.trim().toLowerCase() ==
        (user?['name'] ?? '').toString().trim().toLowerCase();
    final cleanEnteredPhone = _phoneCtrl.text.replaceAll(RegExp(r'\D'), '');
    final cleanUserPhone =
        (user?['phone'] ?? '').toString().replaceAll(RegExp(r'\D'), '');
    final phoneMatch =
        cleanEnteredPhone.isNotEmpty && cleanEnteredPhone == cleanUserPhone;
    final enrollMatch = _enrollCtrl.text.trim().toLowerCase() ==
        (user?['enrollmentNo'] ?? '').toString().trim().toLowerCase();

    if (nameMatch && phoneMatch && enrollMatch) {
      final prefs = await SharedPreferences.getInstance();
      final enrollNo = (user?['enrollmentNo'] ?? '').toString();
      final dsId = (selectedDatesheet?['_id'] ?? '').toString();
      await prefs.setString('datesheet_verified_${enrollNo}_$dsId', 'true');

      setState(() {
        isValidated = true;
        if (dsId.isNotEmpty) verifiedIds.add(dsId);
        currentView = 'success';
      });

      await Future.delayed(const Duration(milliseconds: 1600));
      if (mounted) setState(() => currentView = 'download');
    } else {
      _showToast("Access Denied! Incorrect Credentials. ⚠️", isError: true);
    }
  }

  // Extract Class-Specific Rows from Schedule Matrix
  List<Map<String, dynamic>> _extractMyExamRows(Map<String, dynamic>? ds) {
    if (ds == null || ds['schedule'] is! List) return [];
    final List<dynamic> schedule = ds['schedule'] as List<dynamic>;
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);

    return schedule.map((col) {
      String subject = '-';
      if (col['classExams'] is Map) {
        final Map rawMap = col['classExams'] as Map;
        for (final entry in rawMap.entries) {
          final k = entry.key.toString().trim().toUpperCase();
          if (k == _studentExactGrade) {
            subject = (entry.value ?? '-').toString();
            break;
          }
        }
        if (subject == '-') {
          for (final entry in rawMap.entries) {
            final k = entry.key.toString().trim().toUpperCase();
            if (k == _studentBaseGrade) {
              subject = (entry.value ?? '-').toString();
              break;
            }
          }
        }
      }

      final cleanSub = subject.trim();
      final bool isNoExam = cleanSub.isEmpty ||
          cleanSub == '-' ||
          cleanSub.toLowerCase() == 'no exam';

      final String dateStr = (col['date'] ?? '').toString();
      final String dayStr = (col['day'] ?? '').toString();
      final DateTime? parsedDt = _parseDMY(dateStr);

      String state = 'upcoming';
      if (parsedDt != null) {
        if (parsedDt.isBefore(today)) {
          state = 'completed';
        } else if (parsedDt.isAtSameMomentAs(today)) {
          state = 'today';
        }
      }

      return {
        'date': dateStr,
        'day': dayStr,
        'subject': isNoExam ? 'NO EXAM' : cleanSub.toUpperCase(),
        'isNoExam': isNoExam,
        'state': state,
      };
    }).toList();
  }

  DateTime? _parseDMY(String dmy) {
    final parts = dmy.split('-');
    if (parts.length != 3) return null;
    final d = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    final y = int.tryParse(parts[2]);
    if (d == null || m == null || y == null) return null;
    return DateTime(y, m, d);
  }

  String _formatDateSafe(dynamic val) {
    if (val == null) return 'TBA';
    final dt = DateTime.tryParse(val.toString());
    if (dt == null) return val.toString();
    return DateFormat('dd MMM yyyy').format(dt);
  }

  String _sanitizeFilename(String raw) {
    final cleaned = raw.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
    return cleaned.isEmpty ? 'Datesheet' : cleaned;
  }

  Future<pw.MemoryImage?> _loadPdfImage(dynamic raw) async {
    if (raw == null) return null;
    final str = raw.toString().trim();
    if (str.isEmpty) return null;

    try {
      if (str.startsWith('data:image/')) {
        final commaIdx = str.indexOf(',');
        if (commaIdx == -1) return null;
        final bytes = base64Decode(str.substring(commaIdx + 1));
        return pw.MemoryImage(bytes);
      }
      final String fullUrl = AppConfig.getAbsoluteUrl(str);
      final response = await ApiClient.dio.get(
        fullUrl,
        options: Options(responseType: ResponseType.bytes),
      );
      if (response.data is List<int>) {
        return pw.MemoryImage(Uint8List.fromList(response.data));
      }
    } catch (e) {
      debugPrint("PDF image load skipped: $e");
    }
    return null;
  }

  Future<void> _handleDownload() async {
    if (selectedDatesheet == null || isDownloading) return;

    setState(() => isDownloading = true);
    try {
      if (selectedDatesheet!['isManual'] == true) {
        await _downloadResource(
          selectedDatesheet!['fileUrl']?.toString(),
          "${selectedDatesheet!['title'] ?? 'Exam'}_Datesheet",
        );
      } else {
        _showToast("Generating PDF File... ⏳");
        await _generateAndSaveAIPdf();
      }
    } finally {
      if (mounted) setState(() => isDownloading = false);
    }
  }

  Future<void> _generateAndSaveAIPdf() async {
    final pdf = pw.Document();

    final String title =
        (selectedDatesheet!['title'] ?? 'EXAMINATION').toString().toUpperCase();
    final String schoolName =
        (selectedDatesheet!['schoolName'] ?? currentSchoolName)
            .toString()
            .toUpperCase();
    final String gradeStr = _studentBaseGrade.isNotEmpty ? _studentBaseGrade : 'N/A';
    final String timing = (selectedDatesheet!['timing'] ?? 'TBA').toString();
    final String resultDate = _formatDateSafe(selectedDatesheet!['resultDate']);
    final String notesStr = (selectedDatesheet!['notes'] ?? '').toString();
    final rows = _extractMyExamRows(selectedDatesheet);

    // Load optional logo & signatures safely (handles both Base64 and Network URLs)
    final results = await Future.wait([
      _loadPdfImage(selectedDatesheet!['schoolLogo']),
      _loadPdfImage(selectedDatesheet!['signatures']?['incharge']),
      _loadPdfImage(selectedDatesheet!['signatures']?['principal']),
    ]);
    final pw.MemoryImage? logoImg = results[0];
    final pw.MemoryImage? inchargeImage = results[1];
    final pw.MemoryImage? principalImage = results[2];

    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(28),
        build: (pw.Context context) {
          return [
            // Header
            pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.center,
              children: [
                if (logoImg != null) ...[
                  pw.Image(logoImg, width: 42, height: 42),
                  pw.SizedBox(width: 12),
                ],
                pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.center,
                  children: [
                    pw.Text(
                      schoolName,
                      style: pw.TextStyle(
                        fontSize: 20,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                    pw.SizedBox(height: 4),
                    pw.Text(
                      title,
                      style: pw.TextStyle(
                        fontSize: 15,
                        fontWeight: pw.FontWeight.bold,
                        color: PdfColors.blue800,
                      ),
                    ),
                    pw.SizedBox(height: 2),
                    pw.Text(
                      "DATE SHEET FOR CLASS - $gradeStr  |  TIMING: $timing",
                      style: const pw.TextStyle(fontSize: 10),
                    ),
                  ],
                ),
              ],
            ),
            pw.SizedBox(height: 18),

            // Table
            pw.Table.fromTextArray(
              headers: ['DATE', 'DAY', 'SUBJECT'],
              headerStyle: pw.TextStyle(
                fontWeight: pw.FontWeight.bold,
                color: PdfColors.white,
                fontSize: 10,
              ),
              headerDecoration: const pw.BoxDecoration(color: PdfColors.blue800),
              cellStyle: const pw.TextStyle(fontSize: 10),
              cellPadding: const pw.EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              cellAlignment: pw.Alignment.center,
              data: rows.map((r) {
                return [
                  r['date'].toString(),
                  r['day'].toString(),
                  r['isNoExam'] == true ? 'No Exam' : r['subject'].toString(),
                ];
              }).toList(),
            ),
            pw.SizedBox(height: 20),

            // Notes
            pw.Text(
              "IMPORTANT INSTRUCTIONS:",
              style: pw.TextStyle(
                fontWeight: pw.FontWeight.bold,
                fontSize: 11,
                decoration: pw.TextDecoration.underline,
              ),
            ),
            pw.SizedBox(height: 8),
            pw.Bullet(text: "Examination Timing: $timing"),
            if (selectedDatesheet!['resultDate'] != null)
              pw.Bullet(text: "Result Declaration: $resultDate"),
            ...notesStr
                .split('\n')
                .where((n) => n.trim().isNotEmpty)
                .map((note) => pw.Bullet(
                      text: note.trim().replaceFirst(RegExp(r'^\d+\.\s*'), ''),
                    )),

            // Signatures Block
            pw.SizedBox(height: 40),
            pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
              crossAxisAlignment: pw.CrossAxisAlignment.end,
              children: [
                pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    if (inchargeImage != null)
                      pw.Image(inchargeImage, height: 38),
                    pw.SizedBox(height: 6),
                    pw.Container(
                      width: 130,
                      decoration: const pw.BoxDecoration(
                        border: pw.Border(top: pw.BorderSide(width: 1.5)),
                      ),
                    ),
                    pw.SizedBox(height: 4),
                    pw.Text(
                      "EXAMINATION INCHARGE",
                      style: pw.TextStyle(
                          fontWeight: pw.FontWeight.bold, fontSize: 9),
                    ),
                  ],
                ),
                pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.end,
                  children: [
                    if (principalImage != null)
                      pw.Image(principalImage, height: 38),
                    pw.SizedBox(height: 6),
                    pw.Container(
                      width: 130,
                      decoration: const pw.BoxDecoration(
                        border: pw.Border(top: pw.BorderSide(width: 1.5)),
                      ),
                    ),
                    pw.SizedBox(height: 4),
                    pw.Text(
                      "PRINCIPAL",
                      style: pw.TextStyle(
                          fontWeight: pw.FontWeight.bold, fontSize: 9),
                    ),
                  ],
                ),
              ],
            ),
          ];
        },
      ),
    );

    try {
      final Directory dir = await getApplicationDocumentsDirectory();
      final String safeName = _sanitizeFilename("${title}_Class_$gradeStr");
      final String filePath = "${dir.path}/$safeName.pdf";

      final file = File(filePath);
      await file.writeAsBytes(await pdf.save());

      _showToast("PDF Ready! Opening... ✅");
      await OpenFilex.open(filePath);
    } catch (e) {
      debugPrint("PDF save/open error: $e");
      _showToast("Failed to open PDF", isError: true);
    }
  }

  // FIXED: Handles both Base64 Data URLs (PDF/Images) & Remote URLs
  Future<void> _downloadResource(String? urlStr, String fileName) async {
    if (urlStr == null || urlStr.trim().isEmpty) {
      _showToast("Document file is missing!", isError: true);
      return;
    }

    _showToast("Preparing Document... ⏳");
    final String safeName = _sanitizeFilename(fileName);

    try {
      final Directory dir = await getApplicationDocumentsDirectory();

      // Case 1: Base64 Data URL stored in MongoDB
      if (urlStr.startsWith('data:')) {
        final commaIdx = urlStr.indexOf(',');
        if (commaIdx == -1) throw Exception("Malformed data URL");
        final header = urlStr.substring(0, commaIdx).toLowerCase();
        String ext = 'pdf';
        if (header.contains('image/png')) ext = 'png';
        else if (header.contains('image/jpeg') || header.contains('image/jpg')) ext = 'jpg';
        else if (header.contains('image/webp')) ext = 'webp';

        final bytes = base64Decode(urlStr.substring(commaIdx + 1));
        final String filePath = "${dir.path}/$safeName.$ext";
        await File(filePath).writeAsBytes(bytes);

        _showToast("Document Ready! Opening... ✅");
        await OpenFilex.open(filePath);
        return;
      }

      // Case 2: Remote HTTP / Relative URL
      final String remoteUrl = AppConfig.getAbsoluteUrl(urlStr);
      final String ext = remoteUrl.toLowerCase().contains('.png')
          ? 'png'
          : (remoteUrl.toLowerCase().contains('.jpg') ||
                  remoteUrl.toLowerCase().contains('.jpeg'))
              ? 'jpg'
              : 'pdf';
      final String filePath = "${dir.path}/$safeName.$ext";

      await ApiClient.dio.download(remoteUrl, filePath);
      _showToast("File Ready! Opening... ✅");
      await OpenFilex.open(filePath);
    } catch (err) {
      debugPrint("Resource open error: $err");
      if (!urlStr.startsWith('data:')) {
        final Uri url = Uri.parse(AppConfig.getAbsoluteUrl(urlStr));
        if (await canLaunchUrl(url)) {
          await launchUrl(url, mode: LaunchMode.externalApplication);
          return;
        }
      }
      _showToast("Unable to open document on this device.", isError: true);
    }
  }

  void _handleBack() {
    if (currentView != 'list') {
      setState(() {
        currentView = 'list';
        selectedDatesheet = null;
      });
    } else {
      if (context.canPop()) {
        context.pop();
      } else {
        context.go('/');
      }
    }
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(isError ? Icons.error_outline : Icons.check_circle,
                color: Colors.white, size: 19),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                  fontWeight: FontWeight.w900,
                  fontStyle: FontStyle.italic,
                  fontSize: 13,
                ),
              ),
            ),
          ],
        ),
        backgroundColor:
            isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        margin: const EdgeInsets.all(16),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  Uint8List? _tryDecodeBase64Image(String? raw) {
    if (raw == null || !raw.startsWith('data:image/')) return null;
    try {
      final idx = raw.indexOf(',');
      if (idx == -1) return null;
      return base64Decode(raw.substring(idx + 1));
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading) return const CustomLoader();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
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
                      // --- BLUE HEADER SECTION (EXACT SAME COLOR & STYLE AS OTHER MODULES) ---
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.only(
                            top: 60, bottom: 80, left: 24, right: 24),
                        decoration: BoxDecoration(
                          color: const Color(0xFF42A5F5),
                          gradient: LinearGradient(
                            colors: isDarkMode
                                ? [
                                    const Color(0xFF1E3A8A),
                                    const Color(0xFF3B82F6)
                                  ]
                                : [
                                    const Color(0xFF64B5F6),
                                    const Color(0xFF42A5F5)
                                  ],
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                          ),
                          borderRadius: const BorderRadius.vertical(
                              bottom: Radius.circular(55)),
                          boxShadow: const [
                            BoxShadow(
                                color: Colors.black12,
                                blurRadius: 15,
                                offset: Offset(0, 10))
                          ],
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            GestureDetector(
                              onTap: _handleBack,
                              child: Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: Colors.white.withOpacity(0.2),
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                      color: Colors.white.withOpacity(0.3)),
                                ),
                                child: const Icon(Icons.arrow_back,
                                    color: Colors.white, size: 24),
                              ),
                            ),
                            Expanded(
                              child: Padding(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: 10),
                                child: Column(
                                  children: [
                                    const Text(
                                      "Date Sheet",
                                      style: TextStyle(
                                        fontSize: 28,
                                        fontWeight: FontWeight.w900,
                                        color: Colors.white,
                                        fontStyle: FontStyle.italic,
                                        letterSpacing: -1,
                                      ),
                                    ),
                                    Text(
                                      currentView == 'download' &&
                                              selectedDatesheet != null
                                          ? (selectedDatesheet!['title'] ??
                                                  'EXAMINATION SCHEDULE')
                                              .toString()
                                              .toUpperCase()
                                          : "EXAMINATION SCHEDULE",
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 9,
                                        fontWeight: FontWeight.w900,
                                        color: Colors.white.withOpacity(0.9),
                                        letterSpacing: 2,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.white.withOpacity(0.2),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                    color: Colors.white.withOpacity(0.3)),
                              ),
                              child: const Icon(Icons.calendar_month,
                                  color: Colors.white, size: 24),
                            ),
                          ],
                        ),
                      ).animate().slideY(begin: -0.15, duration: 400.ms),

                      // --- CONTENT AREA ---
                      Transform.translate(
                        offset: const Offset(0, -40),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 18),
                          child: _buildCurrentView(
                            isDarkMode,
                            cardColor,
                            borderColor,
                            textColorPrimary,
                            textColorSecondary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 36),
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

  Widget _buildCurrentView(
    bool isDarkMode,
    Color cardColor,
    Color borderColor,
    Color textColorPrimary,
    Color textColorSecondary,
  ) {
    switch (currentView) {
      case 'list':
        return _buildListView(
            isDarkMode, cardColor, borderColor, textColorPrimary, textColorSecondary);
      case 'vault':
        return _buildVaultView(
            isDarkMode, cardColor, borderColor, textColorPrimary, textColorSecondary);
      case 'success':
        return _buildSuccessView(cardColor, borderColor);
      case 'download':
        return _buildDownloadView(
            isDarkMode, cardColor, borderColor, textColorPrimary, textColorSecondary);
      default:
        return const SizedBox.shrink();
    }
  }

  // ==================== 1. LIST VIEW ====================
  Widget _buildListView(
    bool isDarkMode,
    Color cardColor,
    Color borderColor,
    Color textColorPrimary,
    Color textColorSecondary,
  ) {
    if (datesheets.isEmpty) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(36),
        decoration: BoxDecoration(
          color: cardColor,
          borderRadius: BorderRadius.circular(36),
          border: Border.all(color: borderColor),
          boxShadow: const [
            BoxShadow(color: Colors.black12, blurRadius: 16, offset: Offset(0, 8))
          ],
        ),
        child: Column(
          children: [
            Icon(Icons.calendar_month_rounded,
                size: 56,
                color: const Color(0xFF42A5F5).withOpacity(0.35)),
            const SizedBox(height: 14),
            Text(
              "NO EXAMS SCHEDULED",
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w900,
                color: textColorPrimary,
                fontStyle: FontStyle.italic,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              "Your examination datesheet has not been published yet.",
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: textColorSecondary,
              ),
            ),
          ],
        ),
      ).animate().fadeIn().slideY(begin: 0.08);
    }

    return Column(
      children: datesheets.asMap().entries.map((entry) {
        final int idx = entry.key;
        final Map<String, dynamic> ds = Map<String, dynamic>.from(entry.value);
        final String id = (ds['_id'] ?? '').toString();
        final bool unlocked = verifiedIds.contains(id);
        final int examDays = (ds['schedule'] is List) ? (ds['schedule'] as List).length : 0;
        final String timing = (ds['timing'] ?? 'Refer to Document').toString();

        return GestureDetector(
          onTap: () => _handleSelectDatesheet(ds),
          child: Container(
            margin: const EdgeInsets.only(bottom: 16),
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(28),
              border: Border.all(
                color: unlocked
                    ? const Color(0xFF10B981).withOpacity(0.45)
                    : borderColor,
                width: 1.3,
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withOpacity(isDarkMode ? 0.3 : 0.07),
                  blurRadius: 18,
                  offset: const Offset(0, 8),
                )
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF42A5F5).withOpacity(0.12),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: const Icon(Icons.description_rounded,
                          color: Color(0xFF42A5F5), size: 24),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (ds['title'] ?? '').toString().toUpperCase(),
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w900,
                              color: textColorPrimary,
                              letterSpacing: 0.3,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Row(
                            children: [
                              Icon(Icons.access_time_rounded,
                                  size: 13, color: textColorSecondary),
                              const SizedBox(width: 4),
                              Expanded(
                                child: Text(
                                  timing,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: textColorSecondary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: (unlocked
                                ? const Color(0xFF10B981)
                                : const Color(0xFF42A5F5))
                            .withOpacity(0.14),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            unlocked ? Icons.lock_open_rounded : Icons.lock_outline_rounded,
                            size: 11,
                            color: unlocked
                                ? const Color(0xFF10B981)
                                : const Color(0xFF42A5F5),
                          ),
                          const SizedBox(width: 4),
                          Text(
                            unlocked ? "VERIFIED" : "VERIFY",
                            style: TextStyle(
                              fontSize: 9,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 0.8,
                              color: unlocked
                                  ? const Color(0xFF10B981)
                                  : const Color(0xFF42A5F5),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Divider(height: 1, color: borderColor.withOpacity(0.6)),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      examDays > 0
                          ? "$examDays EXAM DAY(S)  •  TAP TO VIEW"
                          : "OFFICIAL DOCUMENT  •  TAP TO OPEN",
                      style: const TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF42A5F5),
                        letterSpacing: 0.8,
                      ),
                    ),
                    Icon(Icons.arrow_forward_ios_rounded,
                        size: 13, color: textColorSecondary),
                  ],
                ),
              ],
            ),
          ).animate().fadeIn(delay: Duration(milliseconds: 70 * idx)).slideY(begin: 0.08),
        );
      }).toList(),
    );
  }

  // ==================== 2. VAULT VIEW (SECURITY VERIFICATION) ====================
  Widget _buildVaultView(
    bool isDarkMode,
    Color cardColor,
    Color borderColor,
    Color textColorPrimary,
    Color textColorSecondary,
  ) {
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(32),
        border: Border.all(color: borderColor),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 20, offset: Offset(0, 10))
        ],
      ),
      child: Column(
        children: [
          Container(
            width: 68,
            height: 68,
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                  colors: [Color(0xFF64B5F6), Color(0xFF42A5F5)]),
              borderRadius: BorderRadius.circular(22),
              boxShadow: [
                BoxShadow(
                    color: const Color(0xFF42A5F5).withOpacity(0.3),
                    blurRadius: 14,
                    offset: const Offset(0, 6))
              ],
            ),
            child: const Icon(Icons.verified_user_rounded,
                color: Colors.white, size: 32),
          ),
          const SizedBox(height: 16),
          Text(
            "VERIFY YOUR DETAILS",
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w900,
              color: textColorPrimary,
              fontStyle: FontStyle.italic,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            "One-time check to unlock ${selectedDatesheet?['title'] ?? 'this schedule'}",
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: textColorSecondary,
            ),
          ),
          const SizedBox(height: 24),
          _buildVaultInput(
              "FULL NAME", Icons.person_outline, _nameCtrl, isDarkMode, borderColor),
          const SizedBox(height: 14),
          _buildVaultInput("REGISTERED PHONE", Icons.phone_outlined, _phoneCtrl,
              isDarkMode, borderColor,
              isPhone: true),
          const SizedBox(height: 14),
          _buildVaultInput("ENROLLMENT NUMBER", Icons.badge_outlined,
              _enrollCtrl, isDarkMode, borderColor),
          const SizedBox(height: 24),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _handleValidationSubmit,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF42A5F5),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 16),
                elevation: 4,
                shadowColor: const Color(0xFF42A5F5).withOpacity(0.4),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(20),
                ),
              ),
              child: const Text(
                "VERIFY & CONTINUE",
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 1.5,
                  fontStyle: FontStyle.italic,
                ),
              ),
            ),
          ),
        ],
      ),
    ).animate().fadeIn().slideY(begin: 0.08);
  }

  Widget _buildVaultInput(
    String hint,
    IconData icon,
    TextEditingController ctrl,
    bool isDarkMode,
    Color borderColor, {
    bool isPhone = false,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: borderColor),
      ),
      child: TextField(
        controller: ctrl,
        keyboardType: isPhone ? TextInputType.phone : TextInputType.text,
        style: TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w800,
          color: isDarkMode ? Colors.white : const Color(0xFF1E293B),
        ),
        decoration: InputDecoration(
          prefixIcon: Icon(icon, size: 19, color: const Color(0xFF94A3B8)),
          hintText: hint,
          hintStyle: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w800,
            color: Color(0xFF94A3B8),
            letterSpacing: 1,
          ),
          border: InputBorder.none,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        ),
      ),
    );
  }

  // ==================== 3. SUCCESS VIEW ====================
  Widget _buildSuccessView(Color cardColor, Color borderColor) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 54, horizontal: 24),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(36),
        border: Border.all(color: borderColor),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 20, offset: Offset(0, 10))
        ],
      ),
      child: Column(
        children: [
          Container(
            width: 100,
            height: 100,
            decoration: BoxDecoration(
              color: const Color(0xFFD1FAE5),
              shape: BoxShape.circle,
              border: Border.all(color: const Color(0xFFECFDF5), width: 6),
              boxShadow: [
                BoxShadow(
                    color: const Color(0xFF34D399).withOpacity(0.4),
                    blurRadius: 30)
              ],
            ),
            child: const Icon(Icons.check_rounded,
                    color: Color(0xFF10B981), size: 52)
                .animate()
                .scale(delay: 180.ms, duration: 350.ms, curve: Curves.easeOutBack),
          ).animate().scale(duration: 350.ms, curve: Curves.easeOutBack),
          const SizedBox(height: 24),
          const Text(
            "DETAILS MATCHED",
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w900,
              color: Color(0xFF10B981),
              letterSpacing: 2.5,
              fontStyle: FontStyle.italic,
            ),
          ).animate().fadeIn(delay: 250.ms),
        ],
      ),
    );
  }

  // ==================== 4. ON-SCREEN SCHEDULE & DOWNLOAD VIEW ====================
  Widget _buildDownloadView(
    bool isDarkMode,
    Color cardColor,
    Color borderColor,
    Color textColorPrimary,
    Color textColorSecondary,
  ) {
    final ds = selectedDatesheet!;
    final bool isManual = ds['isManual'] == true;
    final String timing = (ds['timing'] ?? 'Refer to Document').toString();
    final String notes = (ds['notes'] ?? '').toString().trim();
    final rows = _extractMyExamRows(ds);

    Map<String, dynamic>? nextExam;
    for (final r in rows) {
      if (r['isNoExam'] != true &&
          (r['state'] == 'today' || r['state'] == 'upcoming')) {
        nextExam = r;
        break;
      }
    }

    final Uint8List? inlineManualImg =
        isManual ? _tryDecodeBase64Image(ds['fileUrl']?.toString()) : null;

    return Column(
      children: [
        // Top Action & Download Card
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(30),
            border: Border.all(color: borderColor),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(isDarkMode ? 0.3 : 0.08),
                blurRadius: 20,
                offset: const Offset(0, 8),
              )
            ],
          ),
          child: Column(
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(13),
                    decoration: BoxDecoration(
                      color: const Color(0xFF42A5F5).withOpacity(0.12),
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: const Icon(Icons.verified_rounded,
                        color: Color(0xFF10B981), size: 26),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          (ds['title'] ?? '').toString().toUpperCase(),
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w900,
                            color: textColorPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          "Timing: $timing",
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: textColorSecondary,
                          ),
                        ),
                        if (ds['resultDate'] != null)
                          Text(
                            "Result Date: ${_formatDateSafe(ds['resultDate'])}",
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFF42A5F5),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: isDownloading ? null : _handleDownload,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF42A5F5),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    elevation: 4,
                    shadowColor: const Color(0xFF42A5F5).withOpacity(0.35),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(18),
                    ),
                  ),
                  icon: isDownloading
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(
                              color: Colors.white, strokeWidth: 2.5),
                        )
                      : const Icon(Icons.download_for_offline_rounded, size: 20),
                  label: Text(
                    isDownloading
                        ? "PREPARING FILE..."
                        : (isManual ? "OPEN / DOWNLOAD DOCUMENT" : "DOWNLOAD OFFICIAL PDF"),
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 1.2,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),

        // Next Upcoming Exam Banner
        if (nextExam != null) ...[
          const SizedBox(height: 14),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF10B981), Color(0xFF0D9488)],
              ),
              borderRadius: BorderRadius.circular(22),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF10B981).withOpacity(0.25),
                  blurRadius: 14,
                  offset: const Offset(0, 6),
                )
              ],
            ),
            child: Row(
              children: [
                const Icon(Icons.auto_awesome_rounded,
                    color: Colors.white, size: 22),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        nextExam['state'] == 'today'
                            ? "EXAM TODAY"
                            : "NEXT UPCOMING EXAM",
                        style: const TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.w900,
                          color: Color(0xFFD1FAE5),
                          letterSpacing: 1.4,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        nextExam['subject'].toString(),
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.2),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    nextExam['date'].toString(),
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w900,
                      color: Colors.white,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],

        // Inline Image Preview (If Manual Uploaded Datesheet is an Image)
        if (inlineManualImg != null) ...[
          const SizedBox(height: 16),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: borderColor),
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Image.memory(inlineManualImg, fit: BoxFit.contain),
            ),
          ),
        ],

        // On-Screen Class Schedule Cards (AI or Mapped Manual Datesheet)
        if (rows.isNotEmpty) ...[
          const SizedBox(height: 16),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(28),
              border: Border.all(color: borderColor),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      "CLASS $_studentBaseGrade SCHEDULE",
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 1.2,
                        color: textColorSecondary,
                      ),
                    ),
                    Text(
                      "${rows.where((r) => r['isNoExam'] != true).length} SUBJECT(S)",
                      style: const TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF42A5F5),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                ...rows.map((r) {
                  final bool isNoExam = r['isNoExam'] == true;
                  final String st = r['state'].toString();
                  final bool isToday = st == 'today';
                  final bool isDone = st == 'completed';

                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: isDarkMode
                          ? const Color(0xFF0F172A)
                          : const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(
                        color: isToday
                            ? const Color(0xFF10B981)
                            : borderColor.withOpacity(0.8),
                      ),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 84,
                          padding: const EdgeInsets.symmetric(
                              vertical: 8, horizontal: 6),
                          decoration: BoxDecoration(
                            color: isToday
                                ? const Color(0xFF10B981)
                                : cardColor,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: isToday
                                  ? const Color(0xFF10B981)
                                  : borderColor,
                            ),
                          ),
                          child: Column(
                            children: [
                              Text(
                                r['date'].toString(),
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: isToday
                                      ? Colors.white
                                      : const Color(0xFF42A5F5),
                                ),
                              ),
                              Text(
                                r['day'].toString().length >= 3
                                    ? r['day']
                                        .toString()
                                        .substring(0, 3)
                                        .toUpperCase()
                                    : r['day'].toString().toUpperCase(),
                                style: TextStyle(
                                  fontSize: 9,
                                  fontWeight: FontWeight.w800,
                                  color: isToday
                                      ? const Color(0xFFD1FAE5)
                                      : textColorSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                isNoExam ? "No Exam" : r['subject'].toString(),
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w900,
                                  fontStyle: isNoExam
                                      ? FontStyle.italic
                                      : FontStyle.normal,
                                  color: isNoExam
                                      ? textColorSecondary
                                      : textColorPrimary,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                timing,
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w600,
                                  color: textColorSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (!isNoExam)
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              color: isToday
                                  ? const Color(0xFF10B981)
                                  : isDone
                                      ? borderColor.withOpacity(0.5)
                                      : const Color(0xFF42A5F5)
                                          .withOpacity(0.14),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Text(
                              isToday
                                  ? "TODAY"
                                  : isDone
                                      ? "DONE"
                                      : "UPCOMING",
                              style: TextStyle(
                                fontSize: 9,
                                fontWeight: FontWeight.w900,
                                color: isToday
                                    ? Colors.white
                                    : isDone
                                        ? textColorSecondary
                                        : const Color(0xFF42A5F5),
                              ),
                            ),
                          ),
                      ],
                    ),
                  );
                }),
              ],
            ),
          ),
        ],

        // Instructions Card
        if (notes.isNotEmpty) ...[
          const SizedBox(height: 16),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: borderColor),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  "KINDLY NOTE",
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.3,
                    color: textColorSecondary,
                  ),
                ),
                const SizedBox(height: 10),
                ...notes
                    .split('\n')
                    .where((l) => l.trim().isNotEmpty)
                    .map((line) => Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text("•  ",
                                  style: TextStyle(
                                      color: Color(0xFF42A5F5),
                                      fontWeight: FontWeight.w900)),
                              Expanded(
                                child: Text(
                                  line
                                      .trim()
                                      .replaceFirst(RegExp(r'^\d+\.\s*'), ''),
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: textColorPrimary.withOpacity(0.85),
                                    height: 1.4,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        )),
              ],
            ),
          ),
        ],
      ],
    ).animate().fadeIn(duration: 280.ms);
  }
}