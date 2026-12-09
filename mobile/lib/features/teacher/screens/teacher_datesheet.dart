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
import 'package:open_filex/open_filex.dart';
import 'package:dio/dio.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/constants/app_config.dart';

class TeacherDatesheet extends ConsumerStatefulWidget {
  const TeacherDatesheet({super.key});

  @override
  ConsumerState<TeacherDatesheet> createState() => _TeacherDatesheetState();
}

class _TeacherDatesheetState extends ConsumerState<TeacherDatesheet> {
  bool isLoading = true;
  bool isDownloading = false;

  List<dynamic> datesheets = [];
  List<String> availableBaseClasses = [];
  Map<String, List<String>> myTimetableMap = {}; // Exact Class -> Subjects taught
  String assignedClassRaw = '';
  String assignedBaseClass = '';

  String currentView = 'list'; // 'list' | 'view'
  Map<String, dynamic>? selectedDatesheet;
  String focusedClass = 'ALL'; // 'ALL' or specific class
  bool highlightMySubjects = true;

  final TextEditingController _searchCtrl = TextEditingController();
  String searchQuery = '';

  @override
  void initState() {
    super.initState();
    _initData();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadLocalTeacherMeta() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');
      if (userStr != null) {
        final userObj = jsonDecode(userStr);
        final raw = (userObj['assignedClass'] ?? '').toString().trim();
        assignedClassRaw = raw;
        assignedBaseClass =
            raw.isNotEmpty ? raw.split('-').first.trim().toUpperCase() : '';
      }
    } catch (e) {
      debugPrint("Teacher local parse error: $e");
    }
  }

  Future<void> _initData({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isLoading = true);

    await _loadLocalTeacherMeta();

    try {
      final results = await Future.wait([
        ApiClient.dio.get('/notices/meta/classes').catchError((_) => Response(
            requestOptions: RequestOptions(path: ''), data: [])),
        ApiClient.dio.get('/datesheet/teacher-datesheets'),
        ApiClient.dio
            .get('/timetable/teacher/personal-schedule')
            .catchError((_) => Response(
                requestOptions: RequestOptions(path: ''),
                data: {'schedule': []})),
      ]);

      // 1. Deduplicate base classes ("10-A", "10-B" -> "10")
      final rawClasses = (results[0].data as List<dynamic>?) ?? [];
      final Set<String> baseSet = {};
      for (final c in rawClasses) {
        final b = c.toString().split('-').first.trim().toUpperCase();
        if (b.isNotEmpty) baseSet.add(b);
      }

      // 2. Build exact Class -> Subjects map from teacher's live timetable
      final Map<String, Set<String>> mapSets = {};
      final dynamic schedPayload = results[2].data;
      final List<dynamic> personalDays = (schedPayload is Map &&
              schedPayload['schedule'] is List)
          ? (schedPayload['schedule'] as List<dynamic>)
          : [];

      for (final dayNode in personalDays) {
        final List<dynamic> periods = (dayNode['periods'] is List)
            ? (dayNode['periods'] as List<dynamic>)
            : [];
        for (final p in periods) {
          final sub = (p['subject'] ?? '').toString().trim().toUpperCase();
          final exactGrade = (p['grade'] ?? '').toString().trim().toUpperCase();
          if (sub.isEmpty || sub == 'BREAK' || exactGrade.isEmpty) continue;

          final baseGrade = exactGrade.split('-').first.trim();
          mapSets.putIfAbsent(exactGrade, () => <String>{}).add(sub);
          if (baseGrade.isNotEmpty && baseGrade != exactGrade) {
            mapSets.putIfAbsent(baseGrade, () => <String>{}).add(sub);
          }
        }
      }

      final Map<String, List<String>> finalMap = {};
      mapSets.forEach((k, v) => finalMap[k] = v.toList());

      if (mounted) {
        setState(() {
          availableBaseClasses = baseSet.toList();
          datesheets = (results[1].data as List<dynamic>?) ?? [];
          myTimetableMap = finalMap;
        });
      }
    } catch (e) {
      _showToast("Failed to load institutional schedules.", isError: true);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  void _handleBack() {
    if (currentView != 'list') {
      setState(() {
        currentView = 'list';
        selectedDatesheet = null;
        focusedClass = 'ALL';
      });
    } else {
      if (context.canPop()) {
        context.pop();
      } else {
        context.go('/teacher/home');
      }
    }
  }

  void _handleSelectDatesheet(Map<String, dynamic> ds) {
    setState(() {
      selectedDatesheet = ds;
      focusedClass = 'ALL';
      currentView = 'view';
    });
  }

  // Exact class-specific check: only true if THIS teacher teaches this subject in THIS class
  bool _isMySubjectInClass(String cls, String? subjectName) {
    if (cls.isEmpty || subjectName == null) return false;
    final cleanSub = subjectName.trim().toUpperCase();
    if (cleanSub.isEmpty || cleanSub == '-' || cleanSub == 'NO EXAM') {
      return false;
    }

    final normCls = cls.trim().toUpperCase();
    final allowed = myTimetableMap[normCls];
    if (allowed == null || allowed.isEmpty) return false;

    return allowed.any(
      (s) => cleanSub == s || cleanSub.contains(s) || s.contains(cleanSub),
    );
  }

  String _getExamForClass(dynamic classExams, String cls) {
    if (classExams is! Map) return '-';
    if (classExams[cls] != null) return classExams[cls].toString();
    final target = cls.trim().toUpperCase();
    for (final entry in classExams.entries) {
      if (entry.key.toString().trim().toUpperCase() == target) {
        return (entry.value ?? '-').toString();
      }
    }
    return '-';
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

  Future<pw.MemoryImage?> _loadPdfImage(dynamic raw) async {
    if (raw == null) return null;
    final str = raw.toString().trim();
    if (str.isEmpty) return null;
    try {
      if (str.startsWith('data:image/')) {
        final idx = str.indexOf(',');
        if (idx == -1) return null;
        return pw.MemoryImage(base64Decode(str.substring(idx + 1)));
      }
      final fullUrl = AppConfig.getAbsoluteUrl(str);
      final response = await ApiClient.dio.get(
        fullUrl,
        options: Options(responseType: ResponseType.bytes),
      );
      if (response.data is List<int>) {
        return pw.MemoryImage(Uint8List.fromList(response.data));
      }
    } catch (e) {
      debugPrint("PDF image skipped: $e");
    }
    return null;
  }

  // ==================== 1. DOWNLOAD HANDLER ====================
  Future<void> _handleDownload() async {
    if (selectedDatesheet == null || isDownloading) return;

    setState(() => isDownloading = true);
    try {
      if (selectedDatesheet!['isManual'] == true) {
        await _downloadManualResource(
          selectedDatesheet!['fileUrl']?.toString(),
          "${selectedDatesheet!['title'] ?? 'Exam'}_Datesheet",
        );
      } else {
        _showToast("Generating Official PDF... ⏳");
        await _generateAndSaveAIPdf();
      }
    } finally {
      if (mounted) setState(() => isDownloading = false);
    }
  }

  // FIXED: Supports both Base64 Data URLs & Remote URLs
  Future<void> _downloadManualResource(String? urlStr, String fileName) async {
    if (urlStr == null || urlStr.trim().isEmpty) {
      _showToast("Document file is missing!", isError: true);
      return;
    }

    _showToast("Preparing Document... ⏳");
    final safeName = _sanitizeFilename(fileName);

    try {
      final Directory dir = await getApplicationDocumentsDirectory();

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
    } catch (e) {
      debugPrint("Manual doc open error: $e");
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

  // ==================== 2. NATIVE LANDSCAPE/PORTRAIT PDF GENERATOR ====================
  Future<void> _generateAndSaveAIPdf() async {
    final ds = selectedDatesheet!;
    final List<dynamic> schedule = (ds['schedule'] is List) ? ds['schedule'] : [];
    final List<String> allClasses =
        List<String>.from((ds['classes'] as List? ?? []).map((e) => e.toString()));
    final List<String> targetClasses =
        focusedClass == 'ALL' ? allClasses : [focusedClass];

    if (schedule.isEmpty || targetClasses.isEmpty) {
      _showToast("No schedule matrix available to export!", isError: true);
      return;
    }

    final pdf = pw.Document();
    final String title = (ds['title'] ?? 'EXAMINATION').toString().toUpperCase();
    final String schoolName =
        (ds['schoolName'] ?? 'EduFlowAI Public School').toString().toUpperCase();
    final String timing = (ds['timing'] ?? 'TBA').toString();
    final String resultDate = _formatDateSafe(ds['resultDate']);
    final String notesStr = (ds['notes'] ?? '').toString();

    final imgs = await Future.wait([
      _loadPdfImage(ds['schoolLogo']),
      _loadPdfImage(ds['signatures']?['incharge']),
      _loadPdfImage(ds['signatures']?['principal']),
    ]);
    final pw.MemoryImage? logoImg = imgs[0];
    final pw.MemoryImage? inchargeImage = imgs[1];
    final pw.MemoryImage? principalImage = imgs[2];

    final headers = ['DATE & DAY', ...targetClasses.map((c) => 'CLASS $c')];
    final tableData = schedule.map((col) {
      final row = ["${col['date'] ?? ''}\n${col['day'] ?? ''}"];
      for (final cls in targetClasses) {
        String sub = _getExamForClass(col['classExams'], cls).trim().toUpperCase();
        if (sub.isEmpty || sub == '-' || sub == 'NO EXAM') sub = '-';
        row.add(sub);
      }
      return row;
    }).toList();

    final PdfPageFormat format = targetClasses.length > 3
        ? PdfPageFormat.a4.landscape
        : PdfPageFormat.a4;

    pdf.addPage(
      pw.MultiPage(
        pageFormat: format,
        margin: const pw.EdgeInsets.all(26),
        build: (pw.Context context) {
          return [
            pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.center,
              children: [
                if (logoImg != null) ...[
                  pw.Image(logoImg, width: 40, height: 40),
                  pw.SizedBox(width: 12),
                ],
                pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.center,
                  children: [
                    pw.Text(
                      schoolName,
                      style: pw.TextStyle(
                          fontSize: 19, fontWeight: pw.FontWeight.bold),
                    ),
                    pw.SizedBox(height: 3),
                    pw.Text(
                      "$title — ${focusedClass == 'ALL' ? 'MASTER SCHEDULE' : 'CLASS $focusedClass'}",
                      style: pw.TextStyle(
                        fontSize: 13,
                        fontWeight: pw.FontWeight.bold,
                        color: PdfColors.blue800,
                      ),
                    ),
                    pw.SizedBox(height: 2),
                    pw.Text(
                      "TIMING: $timing   |   RESULT DATE: $resultDate",
                      style: const pw.TextStyle(fontSize: 9.5),
                    ),
                  ],
                ),
              ],
            ),
            pw.SizedBox(height: 16),

            pw.Table.fromTextArray(
              headers: headers,
              headerStyle: pw.TextStyle(
                fontWeight: pw.FontWeight.bold,
                color: PdfColors.white,
                fontSize: 9,
              ),
              headerDecoration: const pw.BoxDecoration(color: PdfColors.blue800),
              cellStyle: const pw.TextStyle(fontSize: 8.5),
              cellPadding:
                  const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 6),
              cellAlignment: pw.Alignment.center,
              data: tableData,
            ),
            pw.SizedBox(height: 18),

            pw.Text(
              "IMPORTANT INSTRUCTIONS:",
              style: pw.TextStyle(
                fontWeight: pw.FontWeight.bold,
                fontSize: 10,
                decoration: pw.TextDecoration.underline,
              ),
            ),
            pw.SizedBox(height: 6),
            pw.Bullet(text: "Examination Timing: $timing"),
            if (ds['resultDate'] != null)
              pw.Bullet(text: "Result Declaration: $resultDate"),
            ...notesStr
                .split('\n')
                .where((n) => n.trim().isNotEmpty)
                .map((note) => pw.Bullet(
                      text: note.trim().replaceFirst(RegExp(r'^\d+\.\s*'), ''),
                    )),

            pw.SizedBox(height: 34),
            pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
              crossAxisAlignment: pw.CrossAxisAlignment.end,
              children: [
                pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    if (inchargeImage != null)
                      pw.Image(inchargeImage, height: 36),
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
                      pw.Image(principalImage, height: 36),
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
      final String suffix =
          focusedClass == 'ALL' ? 'Master_Schedule' : 'Class_$focusedClass';
      final String safeName = _sanitizeFilename("${title}_$suffix");
      final String filePath = "${dir.path}/$safeName.pdf";

      await File(filePath).writeAsBytes(await pdf.save());
      _showToast("PDF Ready! Opening... ✅");
      await OpenFilex.open(filePath);
    } catch (e) {
      debugPrint("Teacher PDF save error: $e");
      _showToast("Failed to open PDF", isError: true);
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
                  fontSize: 12,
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

  @override
  Widget build(BuildContext context) {
    if (isLoading) return const CustomLoader();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF475569);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: RefreshIndicator(
          color: const Color(0xFF42A5F5),
          backgroundColor: cardColor,
          onRefresh: () => _initData(isRefresh: true),
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(
                parent: ClampingScrollPhysics()),
            slivers: [
              SliverToBoxAdapter(
                child: Column(
                  children: [
                    // --- HEADER SECTION (EXACT SAME COLOR & STYLE) ---
                    Container(
                      padding: const EdgeInsets.only(
                          top: 60, bottom: 40, left: 24, right: 24),
                      decoration: BoxDecoration(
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
                        crossAxisAlignment: CrossAxisAlignment.center,
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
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
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Text(
                                    "Date Sheet",
                                    style: TextStyle(
                                      fontSize: 24,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                      letterSpacing: -0.5,
                                    ),
                                  ),
                                  Text(
                                    currentView == 'view' &&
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
                            child: const Icon(Icons.calendar_today,
                                color: Colors.white, size: 24),
                          ),
                        ],
                      ),
                    ).animate().slideY(begin: -0.15, duration: 400.ms),

                    // --- MAIN CONTENT AREA ---
                    Transform.translate(
                      offset: const Offset(0, -20),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        child: AnimatedSwitcher(
                          duration: const Duration(milliseconds: 300),
                          child: currentView == 'list'
                              ? _buildListView(isDarkMode, cardColor,
                                  cardBorder, textColorPrimary, textColorSecondary)
                              : _buildDetailView(isDarkMode, cardColor,
                                  cardBorder, textColorPrimary, textColorSecondary),
                        ),
                      ),
                    ),

                    const SizedBox(height: 50),
                  ],
                ),
              )
            ],
          ),
        ),
      ),
    );
  }

  // ==================== VIEW 1: DATESHEET LIST ====================
  Widget _buildListView(
    bool isDarkMode,
    Color cardColor,
    Color cardBorder,
    Color textColorPrimary,
    Color textColorSecondary,
  ) {
    final q = searchQuery.trim().toLowerCase();
    final filtered = datesheets.where((ds) {
      if (q.isEmpty) return true;
      final t = (ds['title'] ?? '').toString().toLowerCase();
      final classes = (ds['classes'] as List? ?? [])
          .map((c) => c.toString().toLowerCase())
          .join(' ');
      return t.contains(q) || classes.contains(q);
    }).toList();

    return Column(
      key: const ValueKey('list'),
      children: [
        if (datesheets.isNotEmpty) ...[
          // Search Bar
          Container(
            margin: const EdgeInsets.only(bottom: 16),
            padding: const EdgeInsets.symmetric(horizontal: 14),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: cardBorder),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withOpacity(isDarkMode ? 0.25 : 0.06),
                  blurRadius: 12,
                  offset: const Offset(0, 6),
                )
              ],
            ),
            child: TextField(
              controller: _searchCtrl,
              onChanged: (val) => setState(() => searchQuery = val),
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: textColorPrimary,
              ),
              decoration: InputDecoration(
                icon: Icon(Icons.search_rounded,
                    size: 19, color: textColorSecondary),
                hintText: "Search exam title or class...",
                hintStyle: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: textColorSecondary.withOpacity(0.75),
                ),
                suffixIcon: searchQuery.isNotEmpty
                    ? IconButton(
                        icon: Icon(Icons.close,
                            size: 16, color: textColorSecondary),
                        onPressed: () {
                          _searchCtrl.clear();
                          setState(() => searchQuery = '');
                        },
                      )
                    : null,
                border: InputBorder.none,
              ),
            ),
          ),
        ],

        if (filtered.isEmpty)
          Container(
            padding: const EdgeInsets.symmetric(vertical: 54, horizontal: 24),
            width: double.infinity,
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(36),
              border: Border.all(color: cardBorder, width: 1.5),
              boxShadow: const [
                BoxShadow(
                    color: Colors.black12, blurRadius: 15, offset: Offset(0, 5))
              ],
            ),
            child: Column(
              children: [
                Icon(Icons.calendar_month_rounded,
                    size: 56,
                    color: const Color(0xFF42A5F5).withOpacity(0.35)),
                const SizedBox(height: 16),
                Text(
                  datesheets.isEmpty
                      ? "NO SCHEDULES FOUND"
                      : "NO MATCHING SCHEDULES",
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w900,
                    color: textColorPrimary,
                    fontStyle: FontStyle.italic,
                    letterSpacing: 1,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  datesheets.isEmpty
                      ? "The administration has not published any schedules yet."
                      : "Try a different exam title or class.",
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: textColorSecondary,
                  ),
                ),
              ],
            ),
          ).animate().fadeIn()
        else
          ...filtered.asMap().entries.map((entry) {
            final int index = entry.key;
            final Map<String, dynamic> ds =
                Map<String, dynamic>.from(entry.value);
            final List<String> dsClasses = List<String>.from(
                (ds['classes'] as List? ?? []).map((e) => e.toString()));
            final bool isAllClasses = availableBaseClasses.isNotEmpty &&
                dsClasses.length >= availableBaseClasses.length;
            final bool includesMyClass = assignedBaseClass.isNotEmpty &&
                dsClasses
                    .any((c) => c.trim().toUpperCase() == assignedBaseClass);
            final bool isManual = ds['isManual'] == true;
            final int examDays =
                (ds['schedule'] is List) ? (ds['schedule'] as List).length : 0;

            return GestureDetector(
              onTap: () => _handleSelectDatesheet(ds),
              child: Container(
                margin: const EdgeInsets.only(bottom: 16),
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(
                    color: includesMyClass
                        ? const Color(0xFF42A5F5).withOpacity(0.55)
                        : cardBorder,
                    width: 1.4,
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
                          child: const Icon(Icons.file_present_rounded,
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
                                  fontSize: 15,
                                  fontWeight: FontWeight.w900,
                                  color: textColorPrimary,
                                  letterSpacing: 0.3,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                isAllClasses
                                    ? "ALL CLASSES (${dsClasses.length})"
                                    : "CLASSES: ${dsClasses.join(', ')}",
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF42A5F5),
                                  letterSpacing: 0.8,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (includesMyClass)
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 9, vertical: 5),
                            decoration: BoxDecoration(
                              color: const Color(0xFF10B981).withOpacity(0.14),
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: const Text(
                              "MY CLASS",
                              style: TextStyle(
                                fontSize: 9,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF10B981),
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Divider(height: 1, color: cardBorder.withOpacity(0.6)),
                    const SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            "${ds['timing'] ?? 'Refer to Document'}${examDays > 0 ? '  •  $examDays Day(s)' : (isManual ? '  •  Document' : '')}",
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: textColorSecondary,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        const Row(
                          children: [
                            Text(
                              "OPEN",
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF42A5F5),
                                letterSpacing: 1,
                              ),
                            ),
                            SizedBox(width: 4),
                            Icon(Icons.arrow_forward_ios_rounded,
                                size: 12, color: Color(0xFF42A5F5)),
                          ],
                        ),
                      ],
                    ),
                  ],
                ),
              )
                  .animate()
                  .fadeIn(delay: Duration(milliseconds: 60 * index))
                  .slideY(begin: 0.08),
            );
          }),
      ],
    );
  }

  // ==================== VIEW 2: ON-SCREEN MASTER SCHEDULE + DOWNLOAD ====================
  Widget _buildDetailView(
    bool isDarkMode,
    Color cardColor,
    Color cardBorder,
    Color textColorPrimary,
    Color textColorSecondary,
  ) {
    final ds = selectedDatesheet!;
    final bool isManual = ds['isManual'] == true;
    final String timing = (ds['timing'] ?? 'Refer to Document').toString();
    final String notes = (ds['notes'] ?? '').toString().trim();
    final List<dynamic> schedule = (ds['schedule'] is List) ? ds['schedule'] : [];
    final List<String> dsClasses = List<String>.from(
        (ds['classes'] as List? ?? []).map((e) => e.toString()));

    final Uint8List? inlineManualImg =
        isManual ? _tryDecodeBase64Image(ds['fileUrl']?.toString()) : null;

    // Next exam day lookup
    Map<String, dynamic>? nextExamDay;
    bool nextIsToday = false;
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    for (final row in schedule) {
      final dt = _parseDMY((row['date'] ?? '').toString());
      if (dt != null && !dt.isBefore(today)) {
        nextExamDay = Map<String, dynamic>.from(row);
        nextIsToday = dt.isAtSameMomentAs(today);
        break;
      }
    }

    return Column(
      key: const ValueKey('view'),
      children: [
        // 1. Top Summary & Download Card
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(28),
            border: Border.all(color: cardBorder),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(isDarkMode ? 0.3 : 0.08),
                blurRadius: 18,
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
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: isDownloading ? null : _handleDownload,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF42A5F5),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 15),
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
                        : (isManual
                            ? "OPEN / DOWNLOAD DOCUMENT"
                            : focusedClass == 'ALL'
                                ? "DOWNLOAD MASTER PDF"
                                : "DOWNLOAD CLASS $focusedClass PDF"),
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 1.1,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),

        // 2. Next Exam Day Highlight Banner
        if (nextExamDay != null) ...[
          const SizedBox(height: 14),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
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
                        nextIsToday
                            ? "EXAMINATION DAY TODAY"
                            : "NEXT UPCOMING EXAM DAY",
                        style: const TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.w900,
                          color: Color(0xFFD1FAE5),
                          letterSpacing: 1.3,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        "${nextExamDay['date']} (${nextExamDay['day']})",
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w900,
                          color: Colors.white,
                        ),
                      ),
                      if (assignedBaseClass.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text(
                          "Class $assignedBaseClass: ${_getExamForClass(nextExamDay['classExams'], assignedBaseClass)}",
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFFECFDF5),
                          ),
                        ),
                      ]
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],

        // 3. Manual Image Inline Preview
        if (inlineManualImg != null) ...[
          const SizedBox(height: 16),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: cardBorder),
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Image.memory(inlineManualImg, fit: BoxFit.contain),
            ),
          ),
        ],

        // 4. Interactive Master Matrix / Single-Class Focus Viewer
        if (schedule.isNotEmpty && dsClasses.isNotEmpty) ...[
          const SizedBox(height: 16),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(28),
              border: Border.all(color: cardBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Class Filter Chips Row
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _buildClassChip(
                        label: "ALL (${dsClasses.length})",
                        selected: focusedClass == 'ALL',
                        isMyClass: false,
                        isDarkMode: isDarkMode,
                        cardBorder: cardBorder,
                        textSecondary: textColorSecondary,
                        onTap: () => setState(() => focusedClass = 'ALL'),
                      ),
                      ...dsClasses.map((cls) {
                        final isMy = cls.trim().toUpperCase() == assignedBaseClass;
                        return _buildClassChip(
                          label: isMy ? "CLASS $cls ★" : "CLASS $cls",
                          selected: focusedClass == cls,
                          isMyClass: isMy,
                          isDarkMode: isDarkMode,
                          cardBorder: cardBorder,
                          textSecondary: textColorSecondary,
                          onTap: () => setState(() => focusedClass = cls),
                        );
                      }),
                    ],
                  ),
                ),

                // Exact Timetable-Aware "Highlight My Subjects" Toggle
                if (myTimetableMap.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  GestureDetector(
                    onTap: () => setState(
                        () => highlightMySubjects = !highlightMySubjects),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: highlightMySubjects
                            ? const Color(0xFF10B981).withOpacity(0.14)
                            : (isDarkMode
                                ? const Color(0xFF0F172A)
                                : const Color(0xFFF8FAFC)),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: highlightMySubjects
                              ? const Color(0xFF10B981).withOpacity(0.5)
                              : cardBorder,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            highlightMySubjects
                                ? Icons.check_circle_rounded
                                : Icons.circle_outlined,
                            size: 15,
                            color: highlightMySubjects
                                ? const Color(0xFF10B981)
                                : textColorSecondary,
                          ),
                          const SizedBox(width: 7),
                          Text(
                            "HIGHLIGHT MY TIMETABLE SUBJECTS",
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 0.7,
                              color: highlightMySubjects
                                  ? const Color(0xFF10B981)
                                  : textColorSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],

                const SizedBox(height: 14),

                // Render EITHER Horizontal Master Matrix (when ALL) OR Clean Stacked Cards (when 1 Class)
                if (focusedClass == 'ALL')
                  _buildHorizontalMasterTable(
                    schedule: schedule,
                    classes: dsClasses,
                    isDarkMode: isDarkMode,
                    cardBorder: cardBorder,
                    textPrimary: textColorPrimary,
                    textSecondary: textColorSecondary,
                  )
                else
                  _buildFocusedClassCards(
                    schedule: schedule,
                    cls: focusedClass,
                    timing: timing,
                    isDarkMode: isDarkMode,
                    cardColor: cardColor,
                    cardBorder: cardBorder,
                    textPrimary: textColorPrimary,
                    textSecondary: textColorSecondary,
                  ),
              ],
            ),
          ),
        ],

        // 5. Instructions Card
        if (notes.isNotEmpty) ...[
          const SizedBox(height: 16),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: cardBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  "EXAMINATION INSTRUCTIONS",
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.2,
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
    ).animate().fadeIn(duration: 260.ms);
  }

  Widget _buildClassChip({
    required String label,
    required bool selected,
    required bool isMyClass,
    required bool isDarkMode,
    required Color cardBorder,
    required Color textSecondary,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(right: 8),
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
        decoration: BoxDecoration(
          color: selected
              ? const Color(0xFF42A5F5)
              : isMyClass
                  ? const Color(0xFF42A5F5).withOpacity(0.12)
                  : (isDarkMode
                      ? const Color(0xFF0F172A)
                      : const Color(0xFFF8FAFC)),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: selected
                ? const Color(0xFF42A5F5)
                : isMyClass
                    ? const Color(0xFF42A5F5).withOpacity(0.45)
                    : cardBorder,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 10,
            fontWeight: FontWeight.w900,
            letterSpacing: 0.6,
            color: selected
                ? Colors.white
                : isMyClass
                    ? const Color(0xFF42A5F5)
                    : textSecondary,
          ),
        ),
      ),
    );
  }

  // Horizontal Master Matrix Table (for ALL classes)
  Widget _buildHorizontalMasterTable({
    required List<dynamic> schedule,
    required List<String> classes,
    required bool isDarkMode,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final headerBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9);

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: Table(
          defaultColumnWidth: const FixedColumnWidth(112),
          columnWidths: const {0: FixedColumnWidth(98)},
          border: TableBorder.all(color: cardBorder.withOpacity(0.7), width: 1),
          children: [
            // Header Row
            TableRow(
              decoration: BoxDecoration(color: headerBg),
              children: [
                Padding(
                  padding: const EdgeInsets.all(10),
                  child: Text(
                    "DATE",
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      color: textSecondary,
                    ),
                  ),
                ),
                ...classes.map((cls) {
                  final isMy = cls.trim().toUpperCase() == assignedBaseClass;
                  return Container(
                    color: isMy
                        ? const Color(0xFF42A5F5).withOpacity(0.14)
                        : Colors.transparent,
                    padding: const EdgeInsets.all(10),
                    child: Text(
                      isMy ? "CLASS $cls\n(MY CLASS)" : "CLASS $cls",
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: isMy ? const Color(0xFF42A5F5) : textPrimary,
                      ),
                    ),
                  );
                }),
              ],
            ),
            // Data Rows
            ...schedule.map((row) {
              final String dateStr = (row['date'] ?? '').toString();
              final String dayStr = (row['day'] ?? '').toString();
              final String shortDay = dayStr.length >= 3
                  ? dayStr.substring(0, 3).toUpperCase()
                  : dayStr.toUpperCase();

              return TableRow(
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(
                        vertical: 10, horizontal: 6),
                    child: Column(
                      children: [
                        Text(
                          dateStr,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF42A5F5),
                          ),
                        ),
                        Text(
                          shortDay,
                          style: TextStyle(
                            fontSize: 9,
                            fontWeight: FontWeight.w700,
                            color: textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  ...classes.map((cls) {
                    final rawVal = _getExamForClass(row['classExams'], cls).trim();
                    final isEmpty = rawVal.isEmpty ||
                        rawVal == '-' ||
                        rawVal.toLowerCase() == 'no exam';
                    final isMySub = highlightMySubjects &&
                        !isEmpty &&
                        _isMySubjectInClass(cls, rawVal);

                    return Container(
                      color: isMySub
                          ? const Color(0xFF10B981).withOpacity(0.16)
                          : Colors.transparent,
                      padding: const EdgeInsets.symmetric(
                          vertical: 12, horizontal: 6),
                      alignment: Alignment.center,
                      child: Text(
                        isEmpty ? "—" : rawVal.toUpperCase(),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight:
                              isEmpty ? FontWeight.w600 : FontWeight.w900,
                          color: isMySub
                              ? const Color(0xFF10B981)
                              : isEmpty
                                  ? textSecondary.withOpacity(0.5)
                                  : textPrimary,
                        ),
                      ),
                    );
                  }),
                ],
              );
            }),
          ],
        ),
      ),
    );
  }

  // Clean Stacked Cards (when a specific class chip is selected)
  Widget _buildFocusedClassCards({
    required List<dynamic> schedule,
    required String cls,
    required String timing,
    required bool isDarkMode,
    required Color cardColor,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
  }) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);

    return Column(
      children: schedule.map((row) {
        final String dateStr = (row['date'] ?? '').toString();
        final String dayStr = (row['day'] ?? '').toString();
        final String rawVal = _getExamForClass(row['classExams'], cls).trim();
        final bool isEmpty =
            rawVal.isEmpty || rawVal == '-' || rawVal.toLowerCase() == 'no exam';
        final bool isMySub =
            highlightMySubjects && !isEmpty && _isMySubjectInClass(cls, rawVal);

        final dt = _parseDMY(dateStr);
        final bool isToday = dt != null && dt.isAtSameMomentAs(today);
        final bool isDone = dt != null && dt.isBefore(today);

        return Container(
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: isMySub
                ? const Color(0xFF10B981).withOpacity(0.1)
                : (isDarkMode
                    ? const Color(0xFF0F172A)
                    : const Color(0xFFF8FAFC)),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: isMySub || isToday
                  ? const Color(0xFF10B981)
                  : cardBorder.withOpacity(0.8),
            ),
          ),
          child: Row(
            children: [
              Container(
                width: 82,
                padding:
                    const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
                decoration: BoxDecoration(
                  color: isToday ? const Color(0xFF10B981) : cardColor,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                      color: isToday ? const Color(0xFF10B981) : cardBorder),
                ),
                child: Column(
                  children: [
                    Text(
                      dateStr,
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color:
                            isToday ? Colors.white : const Color(0xFF42A5F5),
                      ),
                    ),
                    Text(
                      dayStr.length >= 3
                          ? dayStr.substring(0, 3).toUpperCase()
                          : dayStr.toUpperCase(),
                      style: TextStyle(
                        fontSize: 9,
                        fontWeight: FontWeight.w800,
                        color: isToday
                            ? const Color(0xFFD1FAE5)
                            : textSecondary,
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
                      isEmpty ? "No Exam" : rawVal.toUpperCase(),
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w900,
                        fontStyle:
                            isEmpty ? FontStyle.italic : FontStyle.normal,
                        color: isMySub
                            ? const Color(0xFF10B981)
                            : isEmpty
                                ? textSecondary
                                : textPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      isMySub ? "Your Subject • $timing" : timing,
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        color: isMySub
                            ? const Color(0xFF10B981)
                            : textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              if (!isEmpty)
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: isToday
                        ? const Color(0xFF10B981)
                        : isDone
                            ? cardBorder.withOpacity(0.5)
                            : const Color(0xFF42A5F5).withOpacity(0.14),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    isToday ? "TODAY" : isDone ? "DONE" : "UPCOMING",
                    style: TextStyle(
                      fontSize: 9,
                      fontWeight: FontWeight.w900,
                      color: isToday
                          ? Colors.white
                          : isDone
                              ? textSecondary
                              : const Color(0xFF42A5F5),
                    ),
                  ),
                ),
            ],
          ),
        );
      }).toList(),
    );
  }
}