import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:path_provider/path_provider.dart';
import 'package:dio/dio.dart';
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:open_filex/open_filex.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/constants/app_config.dart';

class StudentAdmitCard extends ConsumerStatefulWidget {
  const StudentAdmitCard({super.key});

  @override
  ConsumerState<StudentAdmitCard> createState() => _StudentAdmitCardState();
}

class _StudentAdmitCardState extends ConsumerState<StudentAdmitCard> {
  bool isInitialLoading = true;
  bool isDownloading = false;
  List<dynamic> admitCards = [];
  Map<String, dynamic>? user;

  // Views: 'list', 'vault', 'success', 'download', 'held'
  String currentView = 'list';
  Map<String, dynamic>? selectedAdmitCard;
  bool isValidated = false;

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

  Future<void> _initializeData() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');
      if (userStr != null) {
        user = jsonDecode(userStr);
      }
    } catch (e) {
      debugPrint("Local Data Parsing Error: $e");
    } finally {
      await _fetchAdmitCards(isRefresh: false);
    }
  }

  Future<void> _fetchAdmitCards({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isInitialLoading = true);

    try {
      final response = await ApiClient.dio.get('/admitcard/my-admitcards');
      if (mounted) {
        setState(() {
          admitCards = (response.data as List<dynamic>?) ?? [];
          isInitialLoading = false;
        });
      }
    } catch (err) {
      _showToast("Failed to load admit cards.", isError: true);
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _handleRefresh() async {
    await _fetchAdmitCards(isRefresh: true);
  }

  Future<void> _handleSelectCard(Map<String, dynamic> ac) async {
    setState(() {
      selectedAdmitCard = ac;
    });

    if (ac['isHeld'] == true) {
      setState(() => currentView = 'held');
      return;
    }

    final prefs = await SharedPreferences.getInstance();
    final enrollNo = user?['enrollmentNo'] ?? '';
    final acId = ac['_id'] ?? '';
    final isVerified =
        prefs.getString('admitcard_verified_${enrollNo}_$acId') == 'true';

    if (isVerified) {
      setState(() {
        isValidated = true;
        currentView = 'download';
      });
    } else {
      setState(() {
        isValidated = false;
        _nameCtrl.clear();
        _phoneCtrl.clear();
        _enrollCtrl.clear();
        currentView = 'vault';
      });
    }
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
      setState(() => isValidated = true);

      final prefs = await SharedPreferences.getInstance();
      final enrollNo = user?['enrollmentNo'] ?? '';
      final acId = selectedAdmitCard?['_id'] ?? '';
      await prefs.setString('admitcard_verified_${enrollNo}_$acId', 'true');

      setState(() => currentView = 'success');
      await Future.delayed(const Duration(milliseconds: 1600));
      if (mounted) setState(() => currentView = 'download');
    } else {
      _showToast("Access Denied! Incorrect Credentials. ⚠️", isError: true);
    }
  }

  Future<pw.MemoryImage?> _loadAnyImage(dynamic raw) async {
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
      debugPrint("Admit card image load skipped: $e");
    }
    return null;
  }

  Future<void> _generatePDF() async {
    if (selectedAdmitCard == null || user == null) return;

    setState(() => isDownloading = true);
    _showToast("Generating Admit Card PDF... ⏳");

    try {
      final pdf = pw.Document();

      // Load Logo (from selectedAdmitCard or /school/logo fallback), Student Photo & Signature safely
      pw.MemoryImage? schoolLogoImg =
          await _loadAnyImage(selectedAdmitCard!['schoolLogo']);
      if (schoolLogoImg == null) {
        try {
          final logoRes = await ApiClient.dio.get('/school/logo');
          schoolLogoImg = await _loadAnyImage(logoRes.data?['logo']);
        } catch (_) {}
      }

      final studentPhotoImg = await _loadAnyImage(user!['avatar']);
      final inchargeSignImg = await _loadAnyImage(
          selectedAdmitCard!['datesheetId']?['signatures']?['incharge']);

      final pdfBlue = PdfColor.fromHex("#2B7A9F");
      final pdfRed = PdfColor.fromHex("#E31E24");

      String getOrdinal(int n) {
        if (n % 100 >= 11 && n % 100 <= 13) return "${n}th";
        switch (n % 10) {
          case 1:
            return "${n}st";
          case 2:
            return "${n}nd";
          case 3:
            return "${n}rd";
          default:
            return "${n}th";
        }
      }

      final String rawGrade = (user!['grade'] ?? '').toString();
      final int? gradeNum = int.tryParse(rawGrade.split('-')[0].trim());
      final String ordinalGrade =
          gradeNum != null ? getOrdinal(gradeNum) : rawGrade;
      final String baseGrade = rawGrade.split('-')[0].trim().toUpperCase();

      final List<dynamic> schedule =
          selectedAdmitCard!['datesheetId']?['schedule'] ?? [];
      final List<Map<String, dynamic>> validSubjects = [];

      for (int i = 0; i < schedule.length; i++) {
        final row = schedule[i];
        String subject = "-";
        if (row['classExams'] is Map) {
          final Map cm = row['classExams'];
          for (final entry in cm.entries) {
            final k = entry.key.toString().trim().toUpperCase();
            if (k == rawGrade.trim().toUpperCase() || k == baseGrade) {
              subject = (entry.value ?? '-').toString();
              break;
            }
          }
        }
        if (subject != "-" &&
            subject.trim().isNotEmpty &&
            subject.toLowerCase() != "no exam") {
          final clean = subject.replaceAll(' ', '');
          final prefix =
              clean.substring(0, clean.length >= 3 ? 3 : clean.length).toUpperCase();
          validSubjects.add({
            'code': "EXM$prefix${i + 1}",
            'subject': subject,
            'date': row['date'] ?? '',
            'timing': selectedAdmitCard!['datesheetId']?['timing'] ?? '',
          });
        }
      }

      final List<dynamic> rawInstructions =
          selectedAdmitCard!['instructions'] as List<dynamic>? ?? [];
      final List<String> numberedInstructions = [];
      for (int i = 0; i < rawInstructions.length; i++) {
        numberedInstructions.add(
            "${i + 1}.  ${rawInstructions[i].toString().replaceFirst(RegExp(r'^\d+\.\s*'), '')}");
      }

      pdf.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(28),
          build: (pw.Context context) {
            return [
              pw.Container(
                decoration:
                    pw.BoxDecoration(border: pw.Border.all(color: pdfBlue, width: 3)),
                child: pw.Column(
                  children: [
                    pw.Container(
                      padding: const pw.EdgeInsets.symmetric(
                          horizontal: 10, vertical: 10),
                      decoration: pw.BoxDecoration(
                          border: pw.Border(
                              bottom: pw.BorderSide(color: pdfBlue, width: 3))),
                      child: pw.Row(
                        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                        children: [
                          pw.Container(
                            width: 58,
                            height: 58,
                            decoration: pw.BoxDecoration(
                              shape: pw.BoxShape.circle,
                              border: pw.Border.all(
                                  color: PdfColors.grey300, width: 2),
                            ),
                            child: schoolLogoImg != null
                                ? pw.ClipOval(
                                    child: pw.Image(schoolLogoImg,
                                        fit: pw.BoxFit.cover))
                                : pw.Center(
                                    child: pw.Text("LOGO",
                                        style: const pw.TextStyle(
                                            fontSize: 9,
                                            color: PdfColors.grey))),
                          ),
                          pw.Expanded(
                            child: pw.Text(
                              (selectedAdmitCard!['schoolName'] ?? 'SCHOOL')
                                  .toString()
                                  .toUpperCase(),
                              textAlign: pw.TextAlign.center,
                              style: pw.TextStyle(
                                  fontSize: 20,
                                  fontWeight: pw.FontWeight.bold,
                                  color: pdfRed),
                            ),
                          ),
                          pw.Container(
                            width: 58,
                            height: 72,
                            decoration: pw.BoxDecoration(
                                border: pw.Border.all(
                                    color: PdfColors.grey400, width: 2),
                                color: PdfColors.grey100),
                            child: studentPhotoImg != null
                                ? pw.Image(studentPhotoImg,
                                    fit: pw.BoxFit.cover)
                                : pw.Center(
                                    child: pw.Text("PHOTO",
                                        style: const pw.TextStyle(
                                            fontSize: 8,
                                            color: PdfColors.grey))),
                          ),
                        ],
                      ),
                    ),
                    pw.Container(
                      width: double.infinity,
                      padding: const pw.EdgeInsets.symmetric(vertical: 8),
                      decoration: pw.BoxDecoration(
                          color: PdfColors.grey100,
                          border: pw.Border(
                              bottom: pw.BorderSide(color: pdfBlue, width: 3))),
                      child: pw.Column(
                        children: [
                          pw.Text("HALL TICKET",
                              style: pw.TextStyle(
                                  fontSize: 16,
                                  fontWeight: pw.FontWeight.bold,
                                  letterSpacing: 2)),
                          pw.Text(
                              (selectedAdmitCard!['batch'] ?? '')
                                  .toString()
                                  .toUpperCase(),
                              style: pw.TextStyle(
                                  fontSize: 10,
                                  fontWeight: pw.FontWeight.bold)),
                        ],
                      ),
                    ),
                    pw.Table(
                      border: pw.TableBorder.all(color: pdfBlue, width: 1),
                      children: [
                        _buildPdfRow(
                            "Admission No.:",
                            (user!['admissionNo'] ?? 'N/A').toString(),
                            "Enrollment No.:",
                            (user!['enrollmentNo'] ?? 'N/A').toString()),
                        pw.TableRow(
                          children: [
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                color: PdfColors.grey100,
                                child: pw.Text("Name of Student:",
                                    style: pw.TextStyle(
                                        fontSize: 10,
                                        fontWeight: pw.FontWeight.bold))),
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                child: pw.Text(
                                    (user!['name'] ?? 'N/A')
                                        .toString()
                                        .toUpperCase(),
                                    style: pw.TextStyle(
                                        fontSize: 10,
                                        fontWeight: pw.FontWeight.bold))),
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                color: PdfColors.grey100),
                            pw.Container(padding: const pw.EdgeInsets.all(5)),
                          ],
                        ),
                        _buildPdfRow(
                            "Father's Name:",
                            (user!['fatherName'] ?? '-').toString().toUpperCase(),
                            "Mother's Name:",
                            (user!['motherName'] ?? '-').toString().toUpperCase()),
                        pw.TableRow(
                          children: [
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                color: PdfColors.grey100,
                                child: pw.Text("Class:",
                                    style: pw.TextStyle(
                                        fontSize: 10,
                                        fontWeight: pw.FontWeight.bold))),
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                child: pw.Text(ordinalGrade,
                                    style: pw.TextStyle(
                                        fontSize: 12,
                                        fontWeight: pw.FontWeight.bold,
                                        color: pdfRed))),
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                color: PdfColors.grey100,
                                child: pw.Text("DOB:",
                                    style: pw.TextStyle(
                                        fontSize: 10,
                                        fontWeight: pw.FontWeight.bold))),
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                child: pw.Text(
                                    user!['dob'] != null
                                        ? DateFormat('dd/MM/yyyy').format(
                                            DateTime.parse(
                                                user!['dob'].toString()))
                                        : '-',
                                    style: const pw.TextStyle(fontSize: 10))),
                          ],
                        ),
                        _buildPdfRow(
                            "Exam Type:",
                            (selectedAdmitCard!['examType'] ?? 'N/A')
                                .toString()
                                .toUpperCase(),
                            "Date of Issue:",
                            DateFormat('dd/MM/yyyy').format(DateTime.now())),
                      ],
                    ),
                    pw.SizedBox(height: 5),
                    pw.Table(
                      border: pw.TableBorder.all(color: pdfBlue, width: 1),
                      children: [
                        pw.TableRow(
                          decoration:
                              const pw.BoxDecoration(color: PdfColors.grey200),
                          children: [
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                child: pw.Text("EXAM CODE",
                                    style: pw.TextStyle(
                                        fontSize: 9,
                                        fontWeight: pw.FontWeight.bold))),
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                child: pw.Text("SUBJECT NAME",
                                    style: pw.TextStyle(
                                        fontSize: 9,
                                        fontWeight: pw.FontWeight.bold))),
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                child: pw.Text("SESSION",
                                    style: pw.TextStyle(
                                        fontSize: 9,
                                        fontWeight: pw.FontWeight.bold))),
                            pw.Container(
                                padding: const pw.EdgeInsets.all(5),
                                child: pw.Text("DATE & TIME",
                                    style: pw.TextStyle(
                                        fontSize: 9,
                                        fontWeight: pw.FontWeight.bold))),
                          ],
                        ),
                        ...validSubjects.map((s) => pw.TableRow(
                              children: [
                                pw.Container(
                                    padding: const pw.EdgeInsets.all(5),
                                    child: pw.Center(
                                        child: pw.Text(s['code'],
                                            style: pw.TextStyle(
                                                fontSize: 9,
                                                fontWeight:
                                                    pw.FontWeight.bold)))),
                                pw.Container(
                                    padding: const pw.EdgeInsets.all(5),
                                    child: pw.Text(
                                        s['subject'].toString().toUpperCase(),
                                        style: pw.TextStyle(
                                            fontSize: 10,
                                            fontWeight: pw.FontWeight.bold))),
                                pw.Container(
                                    padding: const pw.EdgeInsets.all(5),
                                    child: pw.Center(
                                        child: pw.Text(
                                            (selectedAdmitCard!['batch'] ?? '')
                                                .toString()
                                                .toUpperCase(),
                                            style: const pw.TextStyle(
                                                fontSize: 9)))),
                                pw.Container(
                                    padding: const pw.EdgeInsets.all(5),
                                    child: pw.Column(
                                        crossAxisAlignment:
                                            pw.CrossAxisAlignment.center,
                                        children: [
                                          pw.Text(s['date'],
                                              style: pw.TextStyle(
                                                  fontSize: 9,
                                                  fontWeight:
                                                      pw.FontWeight.bold)),
                                          pw.Text(s['timing'],
                                              style: const pw.TextStyle(
                                                  fontSize: 8,
                                                  color: PdfColors.grey700)),
                                        ])),
                              ],
                            )),
                      ],
                    ),
                    pw.Container(
                      padding: const pw.EdgeInsets.only(
                          top: 38, bottom: 10, left: 30, right: 30),
                      decoration: pw.BoxDecoration(
                          border: pw.Border(
                              bottom: pw.BorderSide(color: pdfBlue, width: 3))),
                      child: pw.Row(
                        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                        crossAxisAlignment: pw.CrossAxisAlignment.end,
                        children: [
                          pw.Column(children: [
                            pw.Container(
                                width: 120,
                                decoration: const pw.BoxDecoration(
                                    border: pw.Border(
                                        top: pw.BorderSide(
                                            color: PdfColors.black,
                                            width: 1.5)))),
                            pw.SizedBox(height: 3),
                            pw.Text("CANDIDATE SIGNATURE",
                                style: pw.TextStyle(
                                    fontSize: 9,
                                    fontWeight: pw.FontWeight.bold))
                          ]),
                          pw.Column(children: [
                            if (inchargeSignImg != null)
                              pw.Image(inchargeSignImg, height: 34),
                            pw.SizedBox(height: 5),
                            pw.Container(
                                width: 120,
                                decoration: const pw.BoxDecoration(
                                    border: pw.Border(
                                        top: pw.BorderSide(
                                            color: PdfColors.black,
                                            width: 1.5)))),
                            pw.SizedBox(height: 3),
                            pw.Text("CONTROLLER OF EXAMS",
                                style: pw.TextStyle(
                                    fontSize: 9,
                                    fontWeight: pw.FontWeight.bold))
                          ]),
                        ],
                      ),
                    ),
                    pw.Container(
                      width: double.infinity,
                      padding: const pw.EdgeInsets.all(8),
                      decoration:
                          const pw.BoxDecoration(color: PdfColors.grey100),
                      child: pw.Text(
                          "Student must bring the School ID Card along with this Hall Ticket.",
                          textAlign: pw.TextAlign.center,
                          style: pw.TextStyle(
                              fontSize: 9, fontWeight: pw.FontWeight.bold)),
                    ),
                  ],
                ),
              ),
              if (numberedInstructions.isNotEmpty) ...[
                pw.SizedBox(height: 16),
                pw.Container(
                  width: double.infinity,
                  padding: const pw.EdgeInsets.symmetric(vertical: 6),
                  decoration: pw.BoxDecoration(
                      color: PdfColors.grey100,
                      border: pw.Border.all(color: pdfBlue, width: 2)),
                  child: pw.Text("INSTRUCTIONS TO CANDIDATES",
                      textAlign: pw.TextAlign.center,
                      style: pw.TextStyle(
                          fontSize: 11,
                          fontWeight: pw.FontWeight.bold,
                          letterSpacing: 1)),
                ),
                pw.Container(
                  padding: const pw.EdgeInsets.all(12),
                  decoration: pw.BoxDecoration(
                    border: pw.Border(
                      left: pw.BorderSide(color: pdfBlue, width: 2),
                      right: pw.BorderSide(color: pdfBlue, width: 2),
                      bottom: pw.BorderSide(color: pdfBlue, width: 2),
                    ),
                  ),
                  child: pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: numberedInstructions
                        .map((note) => pw.Padding(
                            padding: const pw.EdgeInsets.only(bottom: 5),
                            child: pw.Text(note,
                                style: const pw.TextStyle(fontSize: 9))))
                        .toList(),
                  ),
                ),
              ],
            ];
          },
        ),
      );

      final Directory dir = await getApplicationDocumentsDirectory();
      final String safeName = user!['name']
          .toString()
          .replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
      final String filePath = "${dir.path}/${safeName}_AdmitCard.pdf";

      await File(filePath).writeAsBytes(await pdf.save());
      _showToast("Admit Card Ready! Opening... ✅");
      await OpenFilex.open(filePath);
    } catch (err) {
      debugPrint("PDF Gen Error: $err");
      _showToast("PDF Generation Failed", isError: true);
    } finally {
      if (mounted) setState(() => isDownloading = false);
    }
  }

  pw.TableRow _buildPdfRow(
      String label1, String val1, String label2, String val2) {
    return pw.TableRow(
      children: [
        pw.Container(
            padding: const pw.EdgeInsets.all(5),
            color: PdfColors.grey100,
            child: pw.Text(label1,
                style:
                    pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold))),
        pw.Container(
            padding: const pw.EdgeInsets.all(5),
            child: pw.Text(val1, style: const pw.TextStyle(fontSize: 10))),
        pw.Container(
            padding: const pw.EdgeInsets.all(5),
            color: PdfColors.grey100,
            child: pw.Text(label2,
                style:
                    pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold))),
        pw.Container(
            padding: const pw.EdgeInsets.all(5),
            child: pw.Text(val2, style: const pw.TextStyle(fontSize: 10))),
      ],
    );
  }

  void _handleBack() {
    if (currentView != 'list') {
      setState(() {
        currentView = 'list';
        selectedAdmitCard = null;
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
            Icon(isError ? Icons.error : Icons.check_circle,
                color: Colors.white, size: 20),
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
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        margin: const EdgeInsets.all(20),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading) return const CustomLoader();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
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
                      // --- BLUE HEADER SECTION (EXACT SAME GRADIENT) ---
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
                            Column(
                              children: [
                                const Text(
                                  "Admit Card",
                                  style: TextStyle(
                                    fontSize: 32,
                                    fontWeight: FontWeight.w900,
                                    color: Colors.white,
                                    fontStyle: FontStyle.italic,
                                    letterSpacing: -1,
                                  ),
                                ),
                                Text(
                                  "EXAMINATION PASS",
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                    color: Colors.white.withOpacity(0.9),
                                    letterSpacing: 2,
                                  ),
                                ),
                              ],
                            ),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.white.withOpacity(0.2),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                    color: Colors.white.withOpacity(0.3)),
                              ),
                              child: const Icon(Icons.badge,
                                  color: Colors.white, size: 24),
                            ),
                          ],
                        ),
                      ).animate().slideY(begin: -0.2, duration: 500.ms),

                      // --- CONTENT AREA ---
                      Transform.translate(
                        offset: const Offset(0, -40),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 20),
                          child: _buildCurrentView(
                            isDarkMode,
                            cardColor,
                            textColorPrimary,
                            textColorSecondary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 50),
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

  Widget _buildCurrentView(bool isDarkMode, Color cardColor,
      Color textColorPrimary, Color textColorSecondary) {
    switch (currentView) {
      case 'list':
        return _buildListView(
            isDarkMode, cardColor, textColorPrimary, textColorSecondary);
      case 'held':
        return _buildHeldView(
            isDarkMode, cardColor, textColorPrimary, textColorSecondary);
      case 'vault':
        return _buildVaultView(
            isDarkMode, cardColor, textColorPrimary, textColorSecondary);
      case 'success':
        return _buildSuccessView();
      case 'download':
        return _buildDownloadView(
            isDarkMode, cardColor, textColorPrimary, textColorSecondary);
      default:
        return const SizedBox.shrink();
    }
  }

  Widget _buildListView(bool isDarkMode, Color cardColor,
      Color textColorPrimary, Color textColorSecondary) {
    if (admitCards.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(40),
        decoration: BoxDecoration(
          color: cardColor,
          borderRadius: BorderRadius.circular(40),
          border: Border.all(
              color: isDarkMode
                  ? const Color(0xFF334155)
                  : const Color(0xFFDDE3EA)),
        ),
        child: Column(
          children: [
            const Icon(Icons.assignment_ind,
                size: 56, color: Color(0xFFDBEAFE)),
            const SizedBox(height: 14),
            Text("NO ADMIT CARDS",
                style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                    color: textColorPrimary,
                    fontStyle: FontStyle.italic)),
            const SizedBox(height: 6),
            Text("Your hall ticket has not been issued yet.",
                textAlign: TextAlign.center,
                style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.bold,
                    color: textColorSecondary)),
          ],
        ),
      );
    }

    return Column(
      children: admitCards.asMap().entries.map((entry) {
        final ac = Map<String, dynamic>.from(entry.value);
        final bool isHeld = ac['isHeld'] == true;

        return GestureDetector(
          onTap: () => _handleSelectCard(ac),
          child: Container(
            margin: const EdgeInsets.only(bottom: 18),
            padding: const EdgeInsets.all(22),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(32),
              border: Border.all(
                color: isHeld
                    ? const Color(0xFFF43F5E).withOpacity(0.55)
                    : (isDarkMode
                        ? const Color(0xFF334155)
                        : const Color(0xFFE2E8F0)),
                width: 1.5,
              ),
              boxShadow: const [
                BoxShadow(
                    color: Colors.black12, blurRadius: 15, offset: Offset(0, 8))
              ],
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: (isHeld
                            ? const Color(0xFFF43F5E)
                            : const Color(0xFF42A5F5))
                        .withOpacity(0.14),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Icon(
                    isHeld ? Icons.gpp_bad_rounded : Icons.badge_rounded,
                    color: isHeld
                        ? const Color(0xFFF43F5E)
                        : const Color(0xFF42A5F5),
                    size: 26,
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        (ac['examType'] ?? '').toString().toUpperCase(),
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w900,
                          color: textColorPrimary,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        "BATCH: ${ac['batch']}",
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: textColorSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        isHeld ? "ON HOLD — TAP FOR DETAILS" : "AUTHENTICATE & DOWNLOAD",
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w900,
                          color: isHeld
                              ? const Color(0xFFF43F5E)
                              : const Color(0xFF10B981),
                          letterSpacing: 1,
                        ),
                      ),
                    ],
                  ),
                ),
                Icon(Icons.arrow_forward_ios_rounded,
                    size: 14, color: textColorSecondary),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildHeldView(bool isDarkMode, Color cardColor,
      Color textColorPrimary, Color textColorSecondary) {
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(36),
        border: Border.all(
            color: const Color(0xFFF43F5E).withOpacity(0.55), width: 2),
      ),
      child: Column(
        children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(
              color: const Color(0xFFF43F5E).withOpacity(0.14),
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.gpp_bad_rounded,
                color: Color(0xFFF43F5E), size: 36),
          ),
          const SizedBox(height: 16),
          Text(
            "ADMIT CARD ON HOLD",
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w900,
              color: textColorPrimary,
              fontStyle: FontStyle.italic,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            "${selectedAdmitCard?['examType'] ?? ''} • ${selectedAdmitCard?['batch'] ?? ''}",
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              color: textColorSecondary,
            ),
          ),
          const SizedBox(height: 18),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFFF43F5E).withOpacity(0.08),
              borderRadius: BorderRadius.circular(20),
              border:
                  Border.all(color: const Color(0xFFF43F5E).withOpacity(0.3)),
            ),
            child: Text(
              (selectedAdmitCard?['holdReason'] ??
                      'Please contact Accounts / Admin Office.')
                  .toString(),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: Color(0xFFF43F5E),
                height: 1.4,
              ),
            ),
          ),
          const SizedBox(height: 22),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _handleBack,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF42A5F5),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 15),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(18)),
              ),
              child: const Text("BACK TO LIST",
                  style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 1.2)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildVaultView(bool isDarkMode, Color cardColor,
      Color textColorPrimary, Color textColorSecondary) {
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(38),
        border: Border.all(
            color:
                isDarkMode ? const Color(0xFF1E3A8A) : Colors.blue.shade100),
      ),
      child: Column(
        children: [
          Container(
            width: 72,
            height: 72,
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                  colors: [Color(0xFF42A5F5), Color(0xFF64B5F6)]),
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.security, color: Colors.white, size: 32),
          ),
          const SizedBox(height: 16),
          Text("VERIFY YOUR IDENTITY",
              style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                  color: textColorPrimary,
                  fontStyle: FontStyle.italic)),
          const SizedBox(height: 6),
          Text("ENTER DETAILS TO UNLOCK\n${selectedAdmitCard?['examType']}",
              textAlign: TextAlign.center,
              style: const TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF42A5F5),
                  letterSpacing: 1.4)),
          const SizedBox(height: 24),
          _buildVaultInput("FULL NAME", _nameCtrl, isDarkMode),
          const SizedBox(height: 14),
          _buildVaultInput("REGISTERED PHONE", _phoneCtrl, isDarkMode,
              isPhone: true),
          const SizedBox(height: 14),
          _buildVaultInput("ENROLLMENT NUMBER", _enrollCtrl, isDarkMode),
          const SizedBox(height: 24),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _handleValidationSubmit,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF42A5F5),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 16),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(22)),
              ),
              child: const Text("AUTHENTICATE",
                  style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 2)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildVaultInput(
      String hint, TextEditingController ctrl, bool isDarkMode,
      {bool isPhone = false}) {
    return Container(
      decoration: BoxDecoration(
        color: isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
            color:
                isDarkMode ? const Color(0xFF334155) : Colors.blue.shade100),
      ),
      child: TextField(
        controller: ctrl,
        keyboardType: isPhone ? TextInputType.phone : TextInputType.text,
        style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.bold,
            color: isDarkMode ? Colors.white : const Color(0xFF1E293B)),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w800,
              color: Color(0xFF94A3B8),
              letterSpacing: 1.2),
          border: InputBorder.none,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        ),
      ),
    );
  }

  Widget _buildSuccessView() {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 60),
      child: Column(
        children: [
          Container(
            width: 110,
            height: 110,
            decoration: const BoxDecoration(
              color: Color(0xFFD1FAE5),
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.check, color: Color(0xFF10B981), size: 54),
          ),
          const SizedBox(height: 24),
          const Text("IDENTITY VERIFIED",
              style: TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF059669),
                  letterSpacing: 2.5)),
        ],
      ),
    );
  }

  Widget _buildDownloadView(bool isDarkMode, Color cardColor,
      Color textColorPrimary, Color textColorSecondary) {
    return Container(
      padding: const EdgeInsets.all(34),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(40),
        border: Border.all(
            color: isDarkMode
                ? const Color(0xFF334155)
                : const Color(0xFFDDE3EA)),
      ),
      child: Column(
        children: [
          Container(
            width: 84,
            height: 84,
            decoration: BoxDecoration(
              color: isDarkMode
                  ? const Color(0xFF1E3A8A).withOpacity(0.3)
                  : Colors.blue.shade50,
              borderRadius: BorderRadius.circular(26),
            ),
            child: const Icon(Icons.file_download,
                color: Color(0xFF42A5F5), size: 38),
          ),
          const SizedBox(height: 20),
          Text("ADMIT CARD READY",
              style: TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.w900,
                  color: textColorPrimary,
                  fontStyle: FontStyle.italic)),
          const SizedBox(height: 6),
          Text(selectedAdmitCard?['examType'] ?? '',
              textAlign: TextAlign.center,
              style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.bold,
                  color: textColorSecondary,
                  letterSpacing: 1.5)),
          const SizedBox(height: 30),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: isDownloading ? null : _generatePDF,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF42A5F5),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 18),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(24)),
              ),
              icon: isDownloading
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                          color: Colors.white, strokeWidth: 2.5),
                    )
                  : const Icon(Icons.download_for_offline, size: 22),
              label: Text(
                isDownloading ? "GENERATING..." : "DOWNLOAD PDF",
                style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.5),
              ),
            ),
          ),
        ],
      ),
    );
  }
}