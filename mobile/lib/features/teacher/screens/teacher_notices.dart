import 'dart:convert';
import 'dart:ui';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

const List<Map<String, String>> _kTeacherCategories = [
  {'id': 'General', 'label': 'General'},
  {'id': 'Exam', 'label': 'Exam / Test'},
  {'id': 'Urgent', 'label': 'Urgent'},
  {'id': 'Event', 'label': 'Activity / Event'},
  {'id': 'Holiday', 'label': 'Holiday'},
];

const List<Map<String, String>> _kQuickTemplates = [
  {
    'label': 'Class Test',
    'title': 'Upcoming Class Test Reminder',
    'category': 'Exam',
    'content':
        'Dear Students,\n\nA class test will be conducted tomorrow on the recently completed chapters. Please revise your notes and bring your test notebooks.',
  },
  {
    'label': 'Notebook Check',
    'title': 'Homework & Notebook Submission',
    'category': 'General',
    'content':
        'All students are informed to complete their pending classwork and homework notebooks and submit them tomorrow morning for checking.',
  },
  {
    'label': 'Project Alert',
    'title': 'Project / Practical Submission',
    'category': 'Event',
    'content':
        'Reminder: Please submit your assigned subject project files neatly labelled with your Name, Class, and Roll Number by the due date.',
  },
  {
    'label': 'Parent Note',
    'title': 'Important Academic Update',
    'category': 'Urgent',
    'content':
        'Dear Parent,\n\nPlease ensure your ward completes daily revision and maintains regular attendance. Kindly reach out if you would like to discuss progress.',
  },
];

class TeacherNotices extends ConsumerStatefulWidget {
  const TeacherNotices({super.key});

  @override
  ConsumerState<TeacherNotices> createState() => _TeacherNoticesState();
}

class _TeacherNoticesState extends ConsumerState<TeacherNotices> {
  bool isLoading = true;
  bool isSubmitting = false;

  String teacherAssignedClass = '';
  bool isCoordinator = false;
  String currentUserId = '';
  List<Map<String, dynamic>> teachersList = [];
  String teacherSubMode = 'all'; // 'all' | 'specific'
  String teacherSearch = '';
  final List<String> selectedTeacherIds = [];
  final TextEditingController _teacherSearchCtrl = TextEditingController();
  List<String> classes = [];

  // Target Modes: 'classes' | 'students'
  String targetMode = 'classes';
  List<String> selectedClasses = [];

  // Specific Students Mode (Supports picking across multiple classes)
  String activeStudentClass = '';
  List<dynamic> classStudents = [];
  bool loadingStudents = false;
  String studentSearch = '';
  final Map<String, Map<String, dynamic>> selectedStudentsMap = {};

  // Notice Content
  String category = 'General';
  final TextEditingController _titleCtrl = TextEditingController();
  final TextEditingController _contentCtrl = TextEditingController();
  final TextEditingController _studentSearchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _initData();
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _contentCtrl.dispose();
    _studentSearchCtrl.dispose();
    _teacherSearchCtrl.dispose();
    super.dispose();
  }

  List<String> _sortGrades(List<dynamic> raw) {
    int getWeight(String grade) {
      final s = grade.toUpperCase().trim();
      if (s.contains('PLAY') || s.contains('PRE')) return -4;
      if (s.contains('NUR')) return -3;
      if (s.contains('LKG') || s.contains('KG1')) return -2;
      if (s.contains('UKG') || s.contains('KG2')) return -1;
      if (s.contains('PREP')) return 0;
      final m = RegExp(r'\d+').firstMatch(s);
      return m != null ? int.parse(m.group(0)!) : 999;
    }

    final list = raw.map((e) => e.toString()).where((s) => s.isNotEmpty).toList();
    list.sort((a, b) {
      final wa = getWeight(a);
      final wb = getWeight(b);
      if (wa != wb) return wa.compareTo(wb);
      return a.compareTo(b);
    });
    return list;
  }

  Future<void> _initData({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isLoading = true);

    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');
      if (userStr != null) {
        final userMap = jsonDecode(userStr);
        teacherAssignedClass = (userMap['assignedClass'] ?? '').toString().trim();
        isCoordinator =
            (userMap['role'] ?? '').toString().toLowerCase() == 'coordinator';
        currentUserId = (userMap['_id'] ?? userMap['id'] ?? '').toString();
      }
      

      final response = await ApiClient.dio.get('/notices/meta/classes');

      List<Map<String, dynamic>> onlyTeachers = [];
      if (isCoordinator) {
        try {
          final tRes = await ApiClient.dio.get('/notices/meta/teachers');
          if (tRes.data is List) {
            onlyTeachers = (tRes.data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .where((t) =>
                    t['role'] == 'teacher' &&
                    t['_id']?.toString() != currentUserId)
                .toList();
          }
        } catch (_) {}
      }
      final List<String> sorted =
          response.data is List ? _sortGrades(response.data) : [];

      if (mounted) {
        setState(() {
          classes = sorted;
          teachersList = onlyTeachers;
          if (!isRefresh &&
              selectedClasses.isEmpty &&
              teacherAssignedClass.isNotEmpty) {
            final match = sorted.where(
              (c) => c.trim().toLowerCase() == teacherAssignedClass.toLowerCase(),
            );
            if (match.isNotEmpty) {
              selectedClasses = [match.first];
            }
          }
          isLoading = false;
        });
      }
    } catch (e) {
      _showToast("Failed to load classes! ❌", isError: true);
      if (mounted) setState(() => isLoading = false);
    }
  }

  Future<void> _fetchStudentsForClass(String grade) async {
    setState(() {
      activeStudentClass = grade;
      studentSearch = '';
      _studentSearchCtrl.clear();
      classStudents = [];
      loadingStudents = true;
    });

    try {
      final res = await ApiClient.dio.get(
        '/notices/meta/students/${Uri.encodeComponent(grade)}',
      );
      if (mounted) {
        setState(() {
          classStudents = res.data is List ? List<dynamic>.from(res.data) : [];
        });
      }
    } catch (_) {
      _showToast("Failed to load students for Class $grade", isError: true);
    } finally {
      if (mounted) setState(() => loadingStudents = false);
    }
  }

  void _toggleClass(String cls) {
    setState(() {
      if (selectedClasses.contains(cls)) {
        selectedClasses.remove(cls);
      } else {
        selectedClasses.add(cls);
      }
    });
  }

  void _toggleStudent(Map<String, dynamic> stu) {
    final String id = (stu['_id'] ?? '').toString();
    if (id.isEmpty) return;
    setState(() {
      if (selectedStudentsMap.containsKey(id)) {
        selectedStudentsMap.remove(id);
      } else {
        selectedStudentsMap[id] = stu;
      }
    });
  }

  Map<String, dynamic> _buildPayload() {
    if (targetMode == 'classes') {
      final bool isAll =
          classes.isNotEmpty && selectedClasses.length == classes.length;
      final String summary = isAll
          ? 'All Classes'
          : selectedClasses.isEmpty
              ? 'No class selected'
              : selectedClasses.length <= 3
                  ? selectedClasses.map((c) => 'Class $c').join(', ')
                  : '${selectedClasses.length} Selected Classes';

      return {
        'audience': 'specific_grade',
        'targetGrade': isAll ? 'All' : selectedClasses,
        'targetUsers': <String>[],
        'targetSummary': summary,
      };
    }

    if (targetMode == 'teachers') {
      if (teacherSubMode == 'all') {
        return {
          'audience': 'specific_staff',
          'targetGrade': 'All',
          'targetUsers': teachersList.map((t) => t['_id'].toString()).toList(),
          'targetSummary': 'All Teachers (${teachersList.length})',
        };
      }
      final chosen = teachersList
          .where((t) => selectedTeacherIds.contains(t['_id'].toString()))
          .toList();
      final String summary = chosen.isEmpty
          ? 'No teacher selected'
          : chosen.length == 1
              ? '${chosen[0]['name']} (Teacher)'
              : '${chosen.length} Selected Teachers';
      return {
        'audience': 'specific_staff',
        'targetGrade': 'All',
        'targetUsers': List<String>.from(selectedTeacherIds),
        'targetSummary': summary,
      };
    }

    if (targetMode == 'admin') {
      return {
        'audience': 'direct_admin',
        'targetGrade': 'All',
        'targetUsers': <String>[],
        'targetSummary': 'Principal / School Admin (Direct)',
      };
    }

    final List<Map<String, dynamic>> chosen =
        selectedStudentsMap.values.toList();
    final List<String> ids = chosen.map((s) => s['_id'].toString()).toList();
    final String summary = chosen.isEmpty
        ? 'No student selected'
        : chosen.length == 1
            ? '${chosen[0]['name']} (Class ${chosen[0]['grade'] ?? 'N/A'})'
            : chosen.length <= 3
                ? '${chosen.length} Students: ${chosen.map((s) => s['name']).join(', ')}'
                : '${chosen.length} Selected Students';

    return {
      'audience': 'specific_students',
      'targetGrade': 'All',
      'targetUsers': ids,
      'targetSummary': summary,
    };
  }

  void _handleReviewTap(
    bool isDarkMode,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSecondary,
    Color inputBg,
  ) {
    final String titleText = _titleCtrl.text.trim();
    final String contentText = _contentCtrl.text.trim();

    if (titleText.isEmpty || contentText.isEmpty) {
      _showToast("Please enter both Subject and Notice Message! ⚠️",
          isError: true);
      return;
    }
    if (targetMode == 'classes' && selectedClasses.isEmpty) {
      _showToast("Please select at least one target class! ⚠️", isError: true);
      return;
    }
    if (targetMode == 'students' && selectedStudentsMap.isEmpty) {
      _showToast("Please select at least one student! ⚠️", isError: true);
      return;
    }
    if (targetMode == 'teachers') {
      if (teacherSubMode == 'all' && teachersList.isEmpty) {
        _showToast("No teachers found in school directory! ⚠️", isError: true);
        return;
      }
      if (teacherSubMode == 'specific' && selectedTeacherIds.isEmpty) {
        _showToast("Please select at least one teacher! ⚠️", isError: true);
        return;
      }
    }

    final payload = _buildPayload();

    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'ConfirmClassNotice',
      transitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (dialogCtx, _, __) {
        return Scaffold(
          backgroundColor: Colors.transparent,
          body: Stack(
            children: [
              GestureDetector(
                onTap: () => Navigator.pop(dialogCtx),
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
                  child: Container(
                    color: const Color(0xFF0F172A).withValues(alpha: 0.65),
                  ),
                ),
              ),
              Center(
                child: Container(
                  width: MediaQuery.of(context).size.width * 0.88,
                  padding: const EdgeInsets.all(26),
                  decoration: BoxDecoration(
                    color: cardColor,
                    borderRadius: BorderRadius.circular(36),
                    border: Border.all(color: cardBorder),
                    boxShadow: const [
                      BoxShadow(
                        color: Colors.black38,
                        blurRadius: 30,
                        offset: Offset(0, 14),
                      ),
                    ],
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 62,
                        height: 62,
                        decoration: BoxDecoration(
                          color:
                              const Color(0xFF42A5F5).withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: const Icon(
                          Icons.send_rounded,
                          color: Color(0xFF42A5F5),
                          size: 28,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        isCoordinator ? "Confirm Notice Send?" : "Send Class Notice?",
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w900,
                          fontStyle: FontStyle.italic,
                          color: textPrimary,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(color: cardBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  "TO",
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                    color: textSecondary,
                                    letterSpacing: 1,
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Text(
                                    payload['targetSummary'].toString(),
                                    textAlign: TextAlign.right,
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF42A5F5),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  "CATEGORY",
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                    color: textSecondary,
                                    letterSpacing: 1,
                                  ),
                                ),
                                Text(
                                  category.toUpperCase(),
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                ),
                              ],
                            ),
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 10),
                              child: Divider(height: 1, color: cardBorder),
                            ),
                            Text(
                              titleText,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w900,
                                color: textPrimary,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              contentText,
                              maxLines: 3,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                                color: textSecondary,
                                height: 1.4,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 22),
                      Row(
                        children: [
                          Expanded(
                            child: GestureDetector(
                              onTap: () => Navigator.pop(dialogCtx),
                              child: Container(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 15),
                                decoration: BoxDecoration(
                                  color: inputBg,
                                  borderRadius: BorderRadius.circular(18),
                                  border: Border.all(color: cardBorder),
                                ),
                                child: Text(
                                  "EDIT",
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
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 2,
                            child: GestureDetector(
                              onTap: () {
                                Navigator.pop(dialogCtx);
                                _confirmAndSend(payload);
                              },
                              child: Container(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 15),
                                decoration: BoxDecoration(
                                  gradient: const LinearGradient(
                                    colors: [
                                      Color(0xFF42A5F5),
                                      Color(0xFF2563EB),
                                    ],
                                  ),
                                  borderRadius: BorderRadius.circular(18),
                                  boxShadow: [
                                    BoxShadow(
                                      color: const Color(0xFF42A5F5)
                                          .withValues(alpha: 0.35),
                                      blurRadius: 12,
                                      offset: const Offset(0, 4),
                                    ),
                                  ],
                                ),
                                child: const Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Text(
                                      "NOTIFY NOW",
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w900,
                                        color: Colors.white,
                                        letterSpacing: 1.2,
                                      ),
                                    ),
                                    SizedBox(width: 6),
                                    Icon(Icons.send_rounded,
                                        color: Colors.white, size: 15),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ).animate().scale(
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

  Future<void> _confirmAndSend(Map<String, dynamic> payload) async {
    setState(() => isSubmitting = true);

    try {
      await ApiClient.dio.post('/notices/create', data: {
        'title': _titleCtrl.text.trim(),
        'content': _contentCtrl.text.trim(),
        'category': category,
        ...payload,
      });

      _showToast("Notice published successfully! 📡");

      Future.delayed(const Duration(milliseconds: 1400), () {
        if (mounted) context.go(isCoordinator ? '/coordinator/dashboard' : '/teacher/home');
      });
    } catch (e) {
      String err = "Failed to post notice. 🛡️";
      if (e is DioException) {
        err = e.response?.data?['message'] ?? err;
      }
      _showToast(err, isError: true);
      if (mounted) setState(() => isSubmitting = false);
    }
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
    if (isLoading) return const CustomLoader();

    final bool isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF4F7FB);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color inputBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final Map<String, dynamic> currentPayload = _buildPayload();
    final List<Map<String, dynamic>> selectedStudentsList =
        selectedStudentsMap.values.toList();

    final String stuQ = studentSearch.toLowerCase().trim();
    final List<dynamic> filteredClassStudents = classStudents.where((s) {
      if (stuQ.isEmpty) return true;
      return (s['name'] ?? '').toString().toLowerCase().contains(stuQ) ||
          (s['enrollmentNo'] ?? '').toString().toLowerCase().contains(stuQ);
    }).toList();

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (context.canPop()) {
          context.pop();
        } else {
          context.go(isCoordinator ? '/coordinator/dashboard' : '/teacher/home');
        }
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 400),
        color: bgColor,
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: RefreshIndicator(
            color: const Color(0xFF42A5F5),
            backgroundColor: cardColor,
            onRefresh: () => _initData(isRefresh: true),
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(
                parent: ClampingScrollPhysics(),
              ),
              slivers: [
                SliverToBoxAdapter(
                  child: Column(
                    children: [
                      // ==================== CURVED BLUE HEADER ====================
                      Container(
                        padding: const EdgeInsets.only(
                          top: 58,
                          bottom: 58,
                          left: 22,
                          right: 22,
                        ),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            colors: isDarkMode
                                ? [
                                    const Color(0xFF1E3A8A),
                                    const Color(0xFF3B82F6),
                                  ]
                                : [
                                    const Color(0xFF64B5F6),
                                    const Color(0xFF42A5F5),
                                  ],
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                          ),
                          borderRadius: const BorderRadius.vertical(
                            bottom: Radius.circular(48),
                          ),
                          boxShadow: const [
                            BoxShadow(
                              color: Colors.black12,
                              blurRadius: 15,
                              offset: Offset(0, 10),
                            ),
                          ],
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            GestureDetector(
                              onTap: () {
                                if (context.canPop()) {
                                  context.pop();
                                } else {
                                  context.go(isCoordinator ? '/coordinator/dashboard' : '/teacher/home');
                                }
                              },
                              child: Container(
                                padding: const EdgeInsets.all(11),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.2),
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3),
                                  ),
                                ),
                                child: const Icon(
                                  Icons.arrow_back,
                                  color: Colors.white,
                                  size: 22,
                                ),
                              ),
                            ),
                            Expanded(
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    isCoordinator ? "Coordinator Broadcast" : "Class Updates",
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: isCoordinator ? 20 : 25,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                      letterSpacing: -0.5,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    isCoordinator ? "CLASSES, STUDENTS, TEACHERS OR ADMIN" : "CLASSES OR SPECIFIC STUDENTS",
                                    style: TextStyle(
                                      fontSize: 8.5,
                                      fontWeight: FontWeight.w900,
                                      color:
                                          Colors.white.withValues(alpha: 0.88),
                                      letterSpacing: 1.8,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.all(11),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.3),
                                ),
                              ),
                              child: const Icon(
                                Icons.campaign_rounded,
                                color: Colors.white,
                                size: 22,
                              ),
                            ),
                          ],
                        ),
                      ).animate().slideY(begin: -0.15, duration: 400.ms),

                      // ==================== BODY COMPOSER ====================
                      Transform.translate(
                        offset: const Offset(0, -32),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 18),
                          child: Column(
                            children: [
                              // STEP 1: CHOOSE RECIPIENTS CARD
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(20),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(32),
                                  border: Border.all(color: cardBorder),
                                  boxShadow: const [
                                    BoxShadow(
                                      color: Colors.black12,
                                      blurRadius: 14,
                                      offset: Offset(0, 6),
                                    ),
                                  ],
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text(
                                          "1. CHOOSE RECIPIENTS",
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w900,
                                            color: textColorPrimary,
                                            letterSpacing: 1.3,
                                          ),
                                        ),
                                        Flexible(
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 10,
                                              vertical: 4,
                                            ),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF42A5F5)
                                                  .withValues(alpha: 0.12),
                                              borderRadius:
                                                  BorderRadius.circular(12),
                                            ),
                                            child: Text(
                                              "To: ${currentPayload['targetSummary']}",
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                fontSize: 9.5,
                                                fontWeight: FontWeight.w900,
                                                color: Color(0xFF42A5F5),
                                              ),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 14),

                                    // 2 Target Mode Cards
                                    Row(
                                      children: [
                                        Expanded(
                                          child: _buildModeCard(
                                            active: targetMode == 'classes',
                                            icon: Icons.school_rounded,
                                            title: "CLASS(ES)",
                                            subtitle: "1 or Multi",
                                            inputBg: inputBg,
                                            cardBorder: cardBorder,
                                            textPrimary: textColorPrimary,
                                            textSecondary: textColorSecondary,
                                            onTap: () => setState(
                                                () => targetMode = 'classes'),
                                          ),
                                        ),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: _buildModeCard(
                                            active: targetMode == 'students',
                                            icon: Icons.person_search_rounded,
                                            title: "STUDENTS",
                                            subtitle: "Pick 1, 2+",
                                            inputBg: inputBg,
                                            cardBorder: cardBorder,
                                            textPrimary: textColorPrimary,
                                            textSecondary: textColorSecondary,
                                            onTap: () {
                                              setState(() =>
                                                  targetMode = 'students');
                                              if (activeStudentClass.isEmpty &&
                                                  teacherAssignedClass
                                                      .isNotEmpty) {
                                                final match = classes.where(
                                                  (c) =>
                                                      c.trim().toLowerCase() ==
                                                      teacherAssignedClass
                                                          .toLowerCase(),
                                                );
                                                if (match.isNotEmpty) {
                                                  _fetchStudentsForClass(
                                                      match.first);
                                                }
                                              }
                                            },
                                          ),
                                        ),
                                      ],
                                    ),

                                    if (isCoordinator) ...[
                                      const SizedBox(height: 10),
                                      Row(
                                        children: [
                                          Expanded(
                                            child: _buildModeCard(
                                              active: targetMode == 'teachers',
                                              icon: Icons.groups_rounded,
                                              title: "TEACHERS",
                                              subtitle: "All or Specific",
                                              inputBg: inputBg,
                                              cardBorder: cardBorder,
                                              textPrimary: textColorPrimary,
                                              textSecondary: textColorSecondary,
                                              onTap: () => setState(() =>
                                                  targetMode = 'teachers'),
                                            ),
                                          ),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: _buildModeCard(
                                              active: targetMode == 'admin',
                                              icon: Icons.admin_panel_settings_rounded,
                                              title: "ADMIN",
                                              subtitle: "Direct Private",
                                              inputBg: inputBg,
                                              cardBorder: cardBorder,
                                              textPrimary: textColorPrimary,
                                              textSecondary: textColorSecondary,
                                              onTap: () => setState(
                                                  () => targetMode = 'admin'),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],

                                    const SizedBox(height: 14),

                                    // MODE A: MULTI-CLASS CHIP SELECTOR
                                    if (targetMode == 'classes')
                                      Container(
                                        width: double.infinity,
                                        padding: const EdgeInsets.all(14),
                                        decoration: BoxDecoration(
                                          color: inputBg,
                                          borderRadius:
                                              BorderRadius.circular(22),
                                          border: Border.all(color: cardBorder),
                                        ),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              mainAxisAlignment:
                                                  MainAxisAlignment
                                                      .spaceBetween,
                                              children: [
                                                Text(
                                                  "TARGET CLASSES (${selectedClasses.length})",
                                                  style: const TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.w900,
                                                    color: Color(0xFF42A5F5),
                                                    letterSpacing: 0.7,
                                                  ),
                                                ),
                                                if (classes.isNotEmpty)
                                                  GestureDetector(
                                                    onTap: () {
                                                      setState(() {
                                                        if (selectedClasses
                                                                .length ==
                                                            classes.length) {
                                                          selectedClasses = [];
                                                        } else {
                                                          selectedClasses =
                                                              List<String>.from(
                                                                  classes);
                                                        }
                                                      });
                                                    },
                                                    child: Text(
                                                      selectedClasses.length ==
                                                              classes.length
                                                          ? "CLEAR ALL"
                                                          : "SELECT ALL",
                                                      style: TextStyle(
                                                        fontSize: 10,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            textColorSecondary,
                                                      ),
                                                    ),
                                                  ),
                                              ],
                                            ),
                                            const SizedBox(height: 10),
                                            if (classes.isEmpty)
                                              Padding(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        vertical: 12),
                                                child: Center(
                                                  child: Text(
                                                    "No active classes found.",
                                                    style: TextStyle(
                                                      fontSize: 11,
                                                      fontWeight:
                                                          FontWeight.bold,
                                                      color: textColorSecondary,
                                                    ),
                                                  ),
                                                ),
                                              )
                                            else
                                              Wrap(
                                                spacing: 8,
                                                runSpacing: 8,
                                                children: classes.map((cls) {
                                                  final bool active =
                                                      selectedClasses
                                                          .contains(cls);
                                                  final bool isMine =
                                                      teacherAssignedClass
                                                              .isNotEmpty &&
                                                          cls
                                                                  .trim()
                                                                  .toLowerCase() ==
                                                              teacherAssignedClass
                                                                  .toLowerCase();
                                                  return GestureDetector(
                                                    onTap: () =>
                                                        _toggleClass(cls),
                                                    child: Container(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                        horizontal: 12,
                                                        vertical: 8,
                                                      ),
                                                      decoration: BoxDecoration(
                                                        color: active
                                                            ? const Color(
                                                                0xFF42A5F5)
                                                            : cardColor,
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(12),
                                                        border: Border.all(
                                                          color: active
                                                              ? const Color(
                                                                  0xFF42A5F5)
                                                              : cardBorder,
                                                        ),
                                                      ),
                                                      child: Row(
                                                        mainAxisSize:
                                                            MainAxisSize.min,
                                                        children: [
                                                          if (active) ...[
                                                            const Icon(
                                                              Icons
                                                                  .check_rounded,
                                                              size: 13,
                                                              color:
                                                                  Colors.white,
                                                            ),
                                                            const SizedBox(
                                                                width: 4),
                                                          ],
                                                          Text(
                                                            "CLASS ${cls.toUpperCase()}",
                                                            style: TextStyle(
                                                              fontSize: 10,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w900,
                                                              color: active
                                                                  ? Colors.white
                                                                  : textColorPrimary,
                                                            ),
                                                          ),
                                                          if (isMine) ...[
                                                            const SizedBox(
                                                                width: 5),
                                                            Container(
                                                              padding:
                                                                  const EdgeInsets
                                                                      .symmetric(
                                                                horizontal: 5,
                                                                vertical: 1,
                                                              ),
                                                              decoration:
                                                                  BoxDecoration(
                                                                color: active
                                                                    ? Colors
                                                                        .white
                                                                        .withValues(
                                                                            alpha:
                                                                                0.25)
                                                                    : const Color(
                                                                            0xFF42A5F5)
                                                                        .withValues(
                                                                            alpha:
                                                                                0.14),
                                                                borderRadius:
                                                                    BorderRadius
                                                                        .circular(
                                                                            6),
                                                              ),
                                                              child: Text(
                                                                "MINE",
                                                                style:
                                                                    TextStyle(
                                                                  fontSize: 8,
                                                                  fontWeight:
                                                                      FontWeight
                                                                          .w900,
                                                                  color: active
                                                                      ? Colors
                                                                          .white
                                                                      : const Color(
                                                                          0xFF42A5F5),
                                                                ),
                                                              ),
                                                            ),
                                                          ],
                                                        ],
                                                      ),
                                                    ),
                                                  );
                                                }).toList(),
                                              ),
                                          ],
                                        ),
                                      ),

                                    // MODE B: SPECIFIC STUDENTS MULTI-SELECT
                                    if (targetMode == 'students')
                                      Container(
                                        width: double.infinity,
                                        padding: const EdgeInsets.all(14),
                                        decoration: BoxDecoration(
                                          color: inputBg,
                                          borderRadius:
                                              BorderRadius.circular(22),
                                          border: Border.all(color: cardBorder),
                                        ),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            // Selected Student Chips (persist across classes)
                                            if (selectedStudentsList
                                                .isNotEmpty) ...[
                                              Row(
                                                mainAxisAlignment:
                                                    MainAxisAlignment
                                                        .spaceBetween,
                                                children: [
                                                  Text(
                                                    "SELECTED (${selectedStudentsList.length})",
                                                    style: const TextStyle(
                                                      fontSize: 10,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: Color(0xFF10B981),
                                                      letterSpacing: 0.7,
                                                    ),
                                                  ),
                                                  GestureDetector(
                                                    onTap: () => setState(() =>
                                                        selectedStudentsMap
                                                            .clear()),
                                                    child: const Text(
                                                      "CLEAR",
                                                      style: TextStyle(
                                                        fontSize: 10,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        color:
                                                            Color(0xFFF43F5E),
                                                      ),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              const SizedBox(height: 8),
                                              Wrap(
                                                spacing: 6,
                                                runSpacing: 6,
                                                children: selectedStudentsList
                                                    .map((stu) {
                                                  return Container(
                                                    padding: const EdgeInsets
                                                        .symmetric(
                                                      horizontal: 10,
                                                      vertical: 6,
                                                    ),
                                                    decoration: BoxDecoration(
                                                      color: const Color(
                                                          0xFF42A5F5),
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                              10),
                                                    ),
                                                    child: Row(
                                                      mainAxisSize:
                                                          MainAxisSize.min,
                                                      children: [
                                                        Text(
                                                          "${stu['name']} (${stu['grade'] ?? ''})",
                                                          style:
                                                              const TextStyle(
                                                            fontSize: 10,
                                                            fontWeight:
                                                                FontWeight.w900,
                                                            color: Colors.white,
                                                          ),
                                                        ),
                                                        const SizedBox(
                                                            width: 5),
                                                        GestureDetector(
                                                          onTap: () =>
                                                              _toggleStudent(
                                                                  stu),
                                                          child: const Icon(
                                                            Icons.close_rounded,
                                                            size: 13,
                                                            color: Colors.white,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  );
                                                }).toList(),
                                              ),
                                              const SizedBox(height: 12),
                                            ],

                                            // Class Dropdown
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 12),
                                              decoration: BoxDecoration(
                                                color: cardColor,
                                                borderRadius:
                                                    BorderRadius.circular(14),
                                                border: Border.all(
                                                    color: cardBorder),
                                              ),
                                              child: DropdownButtonHideUnderline(
                                                child: DropdownButton<String>(
                                                  isExpanded: true,
                                                  dropdownColor: cardColor,
                                                  value:
                                                      activeStudentClass.isEmpty
                                                          ? null
                                                          : activeStudentClass,
                                                  hint: Text(
                                                    "Choose Class to pick students...",
                                                    style: TextStyle(
                                                      fontSize: 12,
                                                      fontWeight:
                                                          FontWeight.bold,
                                                      color: textColorSecondary,
                                                    ),
                                                  ),
                                                  style: TextStyle(
                                                    fontSize: 13,
                                                    fontWeight: FontWeight.w900,
                                                    color: textColorPrimary,
                                                  ),
                                                  items: classes
                                                      .map((c) =>
                                                          DropdownMenuItem(
                                                            value: c,
                                                            child:
                                                                Text("Class $c"),
                                                          ))
                                                      .toList(),
                                                  onChanged: (val) {
                                                    if (val != null) {
                                                      _fetchStudentsForClass(
                                                          val);
                                                    }
                                                  },
                                                ),
                                              ),
                                            ),

                                            if (loadingStudents)
                                              const Padding(
                                                padding: EdgeInsets.symmetric(
                                                    vertical: 18),
                                                child: Center(
                                                  child: SizedBox(
                                                    width: 20,
                                                    height: 20,
                                                    child:
                                                        CircularProgressIndicator(
                                                      strokeWidth: 2.2,
                                                      color: Color(0xFF42A5F5),
                                                    ),
                                                  ),
                                                ),
                                              )
                                            else if (classStudents
                                                .isNotEmpty) ...[
                                              const SizedBox(height: 10),
                                              Container(
                                                decoration: BoxDecoration(
                                                  color: cardColor,
                                                  borderRadius:
                                                      BorderRadius.circular(14),
                                                  border: Border.all(
                                                      color: cardBorder),
                                                ),
                                                child: TextField(
                                                  controller:
                                                      _studentSearchCtrl,
                                                  onChanged: (v) => setState(
                                                      () => studentSearch = v),
                                                  style: TextStyle(
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.bold,
                                                    color: textColorPrimary,
                                                  ),
                                                  decoration: InputDecoration(
                                                    prefixIcon: Icon(
                                                      Icons.search_rounded,
                                                      size: 17,
                                                      color: textColorSecondary,
                                                    ),
                                                    hintText:
                                                        "Search student name or ID...",
                                                    hintStyle: TextStyle(
                                                      fontSize: 11,
                                                      color: textColorSecondary,
                                                    ),
                                                    border: InputBorder.none,
                                                    contentPadding:
                                                        const EdgeInsets
                                                            .symmetric(
                                                      vertical: 12,
                                                    ),
                                                  ),
                                                ),
                                              ),
                                              const SizedBox(height: 10),
                                              ConstrainedBox(
                                                constraints:
                                                    const BoxConstraints(
                                                        maxHeight: 200),
                                                child: ListView.builder(
                                                  shrinkWrap: true,
                                                  itemCount:
                                                      filteredClassStudents
                                                          .length,
                                                  itemBuilder: (context, idx) {
                                                    final stu = Map<String,
                                                            dynamic>.from(
                                                        filteredClassStudents[
                                                            idx]);
                                                    final String id =
                                                        (stu['_id'] ?? '')
                                                            .toString();
                                                    final bool checked =
                                                        selectedStudentsMap
                                                            .containsKey(id);

                                                    return GestureDetector(
                                                      onTap: () =>
                                                          _toggleStudent(stu),
                                                      child: Container(
                                                        margin: const EdgeInsets
                                                            .only(bottom: 6),
                                                        padding:
                                                            const EdgeInsets
                                                                .symmetric(
                                                          horizontal: 12,
                                                          vertical: 10,
                                                        ),
                                                        decoration:
                                                            BoxDecoration(
                                                          color: checked
                                                              ? const Color(
                                                                      0xFF42A5F5)
                                                                  .withValues(
                                                                  alpha:
                                                                      isDarkMode
                                                                          ? 0.2
                                                                          : 0.1,
                                                                )
                                                              : cardColor,
                                                          borderRadius:
                                                              BorderRadius
                                                                  .circular(14),
                                                          border: Border.all(
                                                            color: checked
                                                                ? const Color(
                                                                    0xFF42A5F5)
                                                                : cardBorder,
                                                          ),
                                                        ),
                                                        child: Row(
                                                          children: [
                                                            Icon(
                                                              checked
                                                                  ? Icons
                                                                      .check_box_rounded
                                                                  : Icons
                                                                      .check_box_outline_blank_rounded,
                                                              color: checked
                                                                  ? const Color(
                                                                      0xFF42A5F5)
                                                                  : textColorSecondary,
                                                              size: 19,
                                                            ),
                                                            const SizedBox(
                                                                width: 10),
                                                            Expanded(
                                                              child: Column(
                                                                crossAxisAlignment:
                                                                    CrossAxisAlignment
                                                                        .start,
                                                                children: [
                                                                  Text(
                                                                    (stu['name'] ??
                                                                            '')
                                                                        .toString(),
                                                                    maxLines: 1,
                                                                    overflow:
                                                                        TextOverflow
                                                                            .ellipsis,
                                                                    style:
                                                                        TextStyle(
                                                                      fontSize:
                                                                          12,
                                                                      fontWeight:
                                                                          FontWeight
                                                                              .w900,
                                                                      color:
                                                                          textColorPrimary,
                                                                    ),
                                                                  ),
                                                                  Text(
                                                                    (stu['enrollmentNo'] ??
                                                                            'N/A')
                                                                        .toString(),
                                                                    style:
                                                                        TextStyle(
                                                                      fontSize:
                                                                          9.5,
                                                                      fontWeight:
                                                                          FontWeight
                                                                              .bold,
                                                                      color:
                                                                          textColorSecondary,
                                                                    ),
                                                                  ),
                                                                ],
                                                              ),
                                                            ),
                                                          ],
                                                        ),
                                                      ),
                                                    );
                                                  },
                                                ),
                                              ),
                                            ] else if (activeStudentClass
                                                .isNotEmpty) ...[
                                              const SizedBox(height: 12),
                                              Center(
                                                child: Text(
                                                  "No active students in Class $activeStudentClass.",
                                                  style: TextStyle(
                                                    fontSize: 11,
                                                    fontWeight: FontWeight.bold,
                                                    color: textColorSecondary,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ],
                                        ),
                                      ),
                                      // MODE C: COORDINATOR -> TEACHERS PICKER
                                    if (isCoordinator &&
                                        targetMode == 'teachers')
                                      Container(
                                        width: double.infinity,
                                        padding: const EdgeInsets.all(14),
                                        decoration: BoxDecoration(
                                          color: inputBg,
                                          borderRadius:
                                              BorderRadius.circular(22),
                                          border: Border.all(color: cardBorder),
                                        ),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              children: [
                                                ChoiceChip(
                                                  label: Text(
                                                      'All Teachers (${teachersList.length})'),
                                                  selected:
                                                      teacherSubMode == 'all',
                                                  onSelected: (_) => setState(
                                                      () => teacherSubMode =
                                                          'all'),
                                                ),
                                                const SizedBox(width: 8),
                                                ChoiceChip(
                                                  label: Text(
                                                      'Specific (${selectedTeacherIds.length})'),
                                                  selected: teacherSubMode ==
                                                      'specific',
                                                  onSelected: (_) => setState(
                                                      () => teacherSubMode =
                                                          'specific'),
                                                ),
                                              ],
                                            ),
                                            if (teacherSubMode ==
                                                'specific') ...[
                                              const SizedBox(height: 10),
                                              TextField(
                                                controller: _teacherSearchCtrl,
                                                onChanged: (v) => setState(
                                                    () => teacherSearch = v),
                                                decoration: InputDecoration(
                                                  hintText:
                                                      'Search teacher name or ID...',
                                                  prefixIcon: const Icon(
                                                      Icons.search,
                                                      size: 17),
                                                  filled: true,
                                                  fillColor: cardColor,
                                                  isDense: true,
                                                  border: OutlineInputBorder(
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            14),
                                                  ),
                                                ),
                                              ),
                                              const SizedBox(height: 8),
                                              ConstrainedBox(
                                                constraints:
                                                    const BoxConstraints(
                                                        maxHeight: 190),
                                                child: ListView(
                                                  shrinkWrap: true,
                                                  children: teachersList
                                                      .where((t) {
                                                    final q = teacherSearch
                                                        .trim()
                                                        .toLowerCase();
                                                    if (q.isEmpty) return true;
                                                    return (t['name'] ?? '')
                                                            .toString()
                                                            .toLowerCase()
                                                            .contains(q) ||
                                                        (t['employeeId'] ?? '')
                                                            .toString()
                                                            .toLowerCase()
                                                            .contains(q);
                                                  }).map((t) {
                                                    final tid =
                                                        t['_id'].toString();
                                                    final checked =
                                                        selectedTeacherIds
                                                            .contains(tid);
                                                    return CheckboxListTile(
                                                      value: checked,
                                                      dense: true,
                                                      contentPadding:
                                                          EdgeInsets.zero,
                                                      title: Text(
                                                        (t['name'] ?? '')
                                                            .toString(),
                                                        style: TextStyle(
                                                          fontSize: 12.5,
                                                          fontWeight:
                                                              FontWeight.w800,
                                                          color:
                                                              textColorPrimary,
                                                        ),
                                                      ),
                                                      subtitle: Text(
                                                        (t['employeeId'] ?? '')
                                                            .toString(),
                                                        style: TextStyle(
                                                          fontSize: 10,
                                                          color:
                                                              textColorSecondary,
                                                        ),
                                                      ),
                                                      onChanged: (_) {
                                                        setState(() {
                                                          if (checked) {
                                                            selectedTeacherIds
                                                                .remove(tid);
                                                          } else {
                                                            selectedTeacherIds
                                                                .add(tid);
                                                          }
                                                        });
                                                      },
                                                    );
                                                  }).toList(),
                                                ),
                                              ),
                                            ],
                                          ],
                                        ),
                                      ),

                                    // MODE D: COORDINATOR -> DIRECT ADMIN
                                    if (isCoordinator && targetMode == 'admin')
                                      Container(
                                        width: double.infinity,
                                        padding: const EdgeInsets.all(14),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF1E6FD9)
                                              .withValues(alpha: 0.1),
                                          borderRadius:
                                              BorderRadius.circular(20),
                                          border: Border.all(
                                            color: const Color(0xFF1E6FD9)
                                                .withValues(alpha: 0.3),
                                          ),
                                        ),
                                        child: const Text(
                                          "Direct Private Notice: Delivered exclusively to the School Principal / Admin's Notice Board.",
                                          style: TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w800,
                                            color: Color(0xFF1E6FD9),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ).animate().fadeIn().slideY(begin: 0.06),

                              const SizedBox(height: 16),

                              // STEP 2: WRITE NOTICE CARD
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(20),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(32),
                                  border: Border.all(color: cardBorder),
                                  boxShadow: const [
                                    BoxShadow(
                                      color: Colors.black12,
                                      blurRadius: 14,
                                      offset: Offset(0, 6),
                                    ),
                                  ],
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      "2. WRITE NOTICE",
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w900,
                                        color: textColorPrimary,
                                        letterSpacing: 1.3,
                                      ),
                                    ),
                                    const SizedBox(height: 12),

                                    // Quick Templates
                                    Text(
                                      "QUICK TEMPLATES",
                                      style: TextStyle(
                                        fontSize: 9,
                                        fontWeight: FontWeight.w900,
                                        color: textColorSecondary,
                                        letterSpacing: 1.2,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Wrap(
                                      spacing: 7,
                                      runSpacing: 7,
                                      children: _kQuickTemplates.map((tpl) {
                                        return GestureDetector(
                                          onTap: () {
                                            setState(() {
                                              _titleCtrl.text = tpl['title']!;
                                              category = tpl['category']!;
                                              _contentCtrl.text =
                                                  tpl['content']!;
                                            });
                                          },
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 10,
                                              vertical: 6,
                                            ),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF42A5F5)
                                                  .withValues(alpha: 0.13),
                                              borderRadius:
                                                  BorderRadius.circular(11),
                                              border: Border.all(
                                                color: const Color(0xFF42A5F5)
                                                    .withValues(alpha: 0.28),
                                              ),
                                            ),
                                            child: Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                const Icon(
                                                  Icons.auto_awesome_rounded,
                                                  size: 11,
                                                  color: Color(0xFF42A5F5),
                                                ),
                                                const SizedBox(width: 4),
                                                Text(
                                                  tpl['label']!.toUpperCase(),
                                                  style: const TextStyle(
                                                    fontSize: 9.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: Color(0xFF42A5F5),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        );
                                      }).toList(),
                                    ),

                                    const SizedBox(height: 16),

                                    // Category Pills
                                    Text(
                                      "CATEGORY",
                                      style: TextStyle(
                                        fontSize: 9,
                                        fontWeight: FontWeight.w900,
                                        color: textColorSecondary,
                                        letterSpacing: 1.2,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Wrap(
                                      spacing: 7,
                                      runSpacing: 7,
                                      children: _kTeacherCategories.map((c) {
                                        final bool active = category == c['id'];
                                        return GestureDetector(
                                          onTap: () => setState(
                                              () => category = c['id']!),
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 12,
                                              vertical: 7,
                                            ),
                                            decoration: BoxDecoration(
                                              color: active
                                                  ? const Color(0xFF42A5F5)
                                                  : inputBg,
                                              borderRadius:
                                                  BorderRadius.circular(12),
                                              border: Border.all(
                                                color: active
                                                    ? const Color(0xFF42A5F5)
                                                    : cardBorder,
                                              ),
                                            ),
                                            child: Text(
                                              c['label']!.toUpperCase(),
                                              style: TextStyle(
                                                fontSize: 9.5,
                                                fontWeight: FontWeight.w900,
                                                color: active
                                                    ? Colors.white
                                                    : textColorSecondary,
                                                letterSpacing: 0.6,
                                              ),
                                            ),
                                          ),
                                        );
                                      }).toList(),
                                    ),

                                    const SizedBox(height: 18),

                                    // Subject Input
                                    Text(
                                      "SUBJECT / TITLE *",
                                      style: TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w900,
                                        color: textColorSecondary,
                                        letterSpacing: 1.4,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Container(
                                      decoration: BoxDecoration(
                                        color: inputBg,
                                        borderRadius: BorderRadius.circular(18),
                                        border: Border.all(color: cardBorder),
                                      ),
                                      child: TextField(
                                        controller: _titleCtrl,
                                        style: TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w900,
                                          color: textColorPrimary,
                                        ),
                                        decoration: InputDecoration(
                                          hintText:
                                              "e.g. Maths Class Test Tomorrow",
                                          hintStyle: TextStyle(
                                            fontSize: 13,
                                            color: textColorSecondary
                                                .withValues(alpha: 0.6),
                                          ),
                                          border: InputBorder.none,
                                          contentPadding:
                                              const EdgeInsets.all(15),
                                        ),
                                      ),
                                    ),

                                    const SizedBox(height: 16),

                                    // Message Details Textarea
                                    Text(
                                      "NOTICE MESSAGE *",
                                      style: TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w900,
                                        color: textColorSecondary,
                                        letterSpacing: 1.4,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Container(
                                      decoration: BoxDecoration(
                                        color: inputBg,
                                        borderRadius: BorderRadius.circular(18),
                                        border: Border.all(color: cardBorder),
                                      ),
                                      child: TextField(
                                        controller: _contentCtrl,
                                        maxLines: 5,
                                        style: TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w700,
                                          color: textColorPrimary,
                                          height: 1.45,
                                        ),
                                        decoration: InputDecoration(
                                          hintText:
                                              "Write full instructions or updates for students here...",
                                          hintStyle: TextStyle(
                                            fontSize: 12.5,
                                            color: textColorSecondary
                                                .withValues(alpha: 0.6),
                                          ),
                                          border: InputBorder.none,
                                          contentPadding:
                                              const EdgeInsets.all(15),
                                        ),
                                      ),
                                    ),

                                    const SizedBox(height: 24),

                                    // Review & Send CTA Button
                                    GestureDetector(
                                      onTap: isSubmitting
                                          ? null
                                          : () => _handleReviewTap(
                                                isDarkMode,
                                                cardColor,
                                                cardBorder,
                                                textColorPrimary,
                                                textColorSecondary,
                                                inputBg,
                                              ),
                                      child: Container(
                                        width: double.infinity,
                                        padding: const EdgeInsets.symmetric(
                                          vertical: 18,
                                        ),
                                        decoration: BoxDecoration(
                                          gradient: isSubmitting
                                              ? const LinearGradient(
                                                  colors: [
                                                    Colors.grey,
                                                    Colors.grey,
                                                  ],
                                                )
                                              : const LinearGradient(
                                                  colors: [
                                                    Color(0xFF42A5F5),
                                                    Color(0xFF2563EB),
                                                  ],
                                                ),
                                          borderRadius:
                                              BorderRadius.circular(24),
                                          boxShadow: isSubmitting
                                              ? []
                                              : [
                                                  BoxShadow(
                                                    color: const Color(
                                                            0xFF42A5F5)
                                                        .withValues(
                                                            alpha: 0.35),
                                                    blurRadius: 15,
                                                    offset: const Offset(0, 6),
                                                  ),
                                                ],
                                        ),
                                        child: Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.center,
                                          children: [
                                            if (isSubmitting)
                                              const SizedBox(
                                                width: 17,
                                                height: 17,
                                                child:
                                                    CircularProgressIndicator(
                                                  color: Colors.white,
                                                  strokeWidth: 2.3,
                                                ),
                                              )
                                            else
                                              const Icon(
                                                Icons.send_rounded,
                                                color: Colors.white,
                                                size: 17,
                                              ),
                                            const SizedBox(width: 10),
                                            Text(
                                              isSubmitting
                                                  ? "SENDING..."
                                                  : isCoordinator ? "REVIEW & SEND NOTICE" : "REVIEW & NOTIFY STUDENTS",
                                              style: const TextStyle(
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w900,
                                                color: Colors.white,
                                                letterSpacing: 1.5,
                                                fontStyle: FontStyle.italic,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ).animate().fadeIn(delay: 80.ms).slideY(
                                    begin: 0.06,
                                  ),

                              const SizedBox(height: 130),
                            ],
                          ),
                        ),
                      ),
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

  Widget _buildModeCard({
    required bool active,
    required IconData icon,
    required String title,
    required String subtitle,
    required Color inputBg,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 13),
        decoration: BoxDecoration(
          color: active ? const Color(0xFF42A5F5) : inputBg,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: active ? const Color(0xFF42A5F5) : cardBorder,
            width: 1.5,
          ),
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: active
                    ? Colors.white.withValues(alpha: 0.2)
                    : const Color(0xFF42A5F5).withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                icon,
                size: 18,
                color: active ? Colors.white : const Color(0xFF42A5F5),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w900,
                      color: active ? Colors.white : textPrimary,
                      letterSpacing: 0.6,
                    ),
                  ),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 9,
                      fontWeight: FontWeight.bold,
                      color: active
                          ? Colors.white.withValues(alpha: 0.85)
                          : textSecondary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}