import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../core/theme/theme_provider.dart';

class ClassDiary extends ConsumerStatefulWidget {
  const ClassDiary({super.key});

  @override
  ConsumerState<ClassDiary> createState() => _ClassDiaryState();
}

class _ClassDiaryState extends ConsumerState<ClassDiary> {
  bool loading = true;
  bool isFirstLoad = true;
  List<Map<String, dynamic>> homeworkList = [];
  Set<String> completedIds = {};

  late String todayStr;
  late String selectedDate;
  late List<Map<String, dynamic>> datesMenu;

  @override
  void initState() {
    super.initState();
    todayStr = DateFormat('yyyy-MM-dd').format(DateTime.now());
    selectedDate = todayStr;
    datesMenu = _getDates();
    _initAll();
  }

  List<Map<String, dynamic>> _getDates() {
    final List<Map<String, dynamic>> dates = [];
    for (int i = 0; i < 7; i++) {
      final DateTime d = DateTime.now().subtract(Duration(days: i));
      dates.add({
        'full': DateFormat('yyyy-MM-dd').format(d),
        'day': DateFormat('EEE').format(d),
        'date': d.day.toString(),
      });
    }
    return dates;
  }

  Future<void> _initAll() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getStringList('student_completed_hw') ?? [];
      completedIds = saved.toSet();
    } catch (_) {}
    await _fetchHomework();
  }

  Future<void> _fetchHomework() async {
    if (isFirstLoad && mounted) {
      setState(() => loading = true);
    }

    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');
      String className = '';
      if (userStr != null) {
        final user = jsonDecode(userStr);
        className = (user['grade'] ?? '').toString();
      }

      if (className.isEmpty) {
        if (mounted) setState(() => homeworkList = []);
        return;
      }

      final response = await ApiClient.dio.get(
        '/homework/view?className=${Uri.encodeComponent(className)}&date=$selectedDate',
      );

      if (mounted) {
        setState(() {
          homeworkList = response.data is List
              ? (response.data as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : [];
        });
      }
    } catch (err) {
      debugPrint("Diary Fetch Failed: $err");
      if (mounted) setState(() => homeworkList = []);
    } finally {
      if (mounted) {
        setState(() {
          loading = false;
          isFirstLoad = false;
        });
      }
    }
  }

  Future<void> _toggleCompleted(String hwId) async {
    setState(() {
      if (completedIds.contains(hwId)) {
        completedIds.remove(hwId);
      } else {
        completedIds.add(hwId);
      }
    });
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList('student_completed_hw', completedIds.toList());
  }

  Future<void> _pickAnyDate(bool isDarkMode) async {
    final DateTime initial = DateTime.tryParse(selectedDate) ?? DateTime.now();
    final DateTime? picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2024),
      lastDate: DateTime.now(),
      builder: (ctx, child) {
        return Theme(
          data: (isDarkMode ? ThemeData.dark() : ThemeData.light()).copyWith(
            colorScheme: ColorScheme.fromSeed(
              seedColor: const Color(0xFF42A5F5),
              brightness: isDarkMode ? Brightness.dark : Brightness.light,
            ),
          ),
          child: child!,
        );
      },
    );
    if (picked != null) {
      final formatted = DateFormat('yyyy-MM-dd').format(picked);
      if (formatted != selectedDate) {
        setState(() => selectedDate = formatted);
        _fetchHomework();
      }
    }
  }

  void _copyHomework(Map<String, dynamic> item) {
    final text =
        "${(item['subject'] ?? 'Homework').toString().toUpperCase()} ($selectedDate):\n${item['content'] ?? ''}";
    Clipboard.setData(ClipboardData(text: text));
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: const Text(
          "Homework copied to clipboard!",
          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
        ),
        backgroundColor: const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        margin: const EdgeInsets.all(16),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (loading && isFirstLoad) return const CustomLoader();

    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;

    final Color bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF475569);
    final Color borderColor =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color innerBoxColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final int doneCount = homeworkList
        .where((item) => completedIds.contains((item['_id'] ?? '').toString()))
        .length;
    final double progress =
        homeworkList.isNotEmpty ? doneCount / homeworkList.length : 0.0;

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
            onRefresh: _fetchHomework,
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(bottom: 50),
              child: Column(
                children: [
                  // ==================== HEADER (EXACT BLUE GRADIENT) ====================
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.only(top: 60, bottom: 60),
                    decoration: BoxDecoration(
                      color: const Color(0xFF42A5F5),
                      gradient: LinearGradient(
                        colors: isDarkMode
                            ? [const Color(0xFF1E3A8A), const Color(0xFF3B82F6)]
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
                    child: Column(
                      children: [
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 24),
                          child: Row(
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
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                        color: Colors.white.withOpacity(0.15)),
                                  ),
                                  child: const Icon(Icons.arrow_back,
                                      color: Colors.white, size: 24),
                                ),
                              ),
                              Column(
                                children: [
                                  const Text(
                                    "Class Diary",
                                    style: TextStyle(
                                      fontSize: 32,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                      letterSpacing: -1,
                                    ),
                                  ),
                                  Text(
                                    "DAILY LEARNING NOTES",
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.white.withOpacity(0.85),
                                      letterSpacing: 2,
                                    ),
                                  ),
                                ],
                              ),
                              GestureDetector(
                                onTap: () => _pickAnyDate(isDarkMode),
                                child: Container(
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                        color: Colors.white.withOpacity(0.15)),
                                  ),
                                  child: const Icon(Icons.calendar_month,
                                      color: Colors.white, size: 24),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 28),

                        // 7-Day Ribbon
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          physics: const BouncingScrollPhysics(),
                          padding: const EdgeInsets.symmetric(horizontal: 18),
                          child: Row(
                            children: datesMenu.map((d) {
                              final bool isSelected = selectedDate == d['full'];
                              final Color selectorBg = isSelected
                                  ? (isDarkMode
                                      ? const Color(0xFF1E293B)
                                      : Colors.white)
                                  : Colors.white.withOpacity(0.12);
                              final Color selectorText = isSelected
                                  ? const Color(0xFF42A5F5)
                                  : Colors.white;

                              return GestureDetector(
                                onTap: () {
                                  if (selectedDate != d['full']) {
                                    setState(() => selectedDate = d['full']!);
                                    _fetchHomework();
                                  }
                                },
                                child: AnimatedContainer(
                                  duration: const Duration(milliseconds: 250),
                                  margin:
                                      const EdgeInsets.symmetric(horizontal: 5),
                                  width: 64,
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 14),
                                  decoration: BoxDecoration(
                                    color: selectorBg,
                                    borderRadius: BorderRadius.circular(22),
                                    border: Border.all(
                                      color: isSelected
                                          ? Colors.transparent
                                          : Colors.white.withOpacity(0.2),
                                    ),
                                    boxShadow: isSelected
                                        ? [
                                            BoxShadow(
                                              color:
                                                  Colors.black.withOpacity(0.18),
                                              blurRadius: 10,
                                              offset: const Offset(0, 5),
                                            )
                                          ]
                                        : [],
                                  ),
                                  child: Column(
                                    children: [
                                      Text(
                                        d['full'] == todayStr
                                            ? "TODAY"
                                            : d['day']!.toUpperCase(),
                                        style: TextStyle(
                                          fontSize: 8,
                                          fontWeight: FontWeight.w900,
                                          color: selectorText,
                                          letterSpacing: 1.4,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        d['date']!,
                                        style: TextStyle(
                                          fontSize: 18,
                                          fontWeight: FontWeight.w900,
                                          color: selectorText,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            }).toList(),
                          ),
                        ),
                      ],
                    ),
                  ),

                  // ==================== BODY ====================
                  Transform.translate(
                    offset: const Offset(0, -30),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                      child: AnimatedSwitcher(
                        duration: const Duration(milliseconds: 280),
                        child: homeworkList.isNotEmpty
                            ? Column(
                                key: ValueKey('hw-$selectedDate'),
                                children: [
                                  // Progress Bar Card
                                  Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.all(18),
                                    decoration: BoxDecoration(
                                      color: cardColor,
                                      borderRadius: BorderRadius.circular(26),
                                      border: Border.all(color: borderColor),
                                      boxShadow: const [
                                        BoxShadow(
                                            color: Colors.black12,
                                            blurRadius: 12,
                                            offset: Offset(0, 5))
                                      ],
                                    ),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text(
                                              DateFormat('EEE, dd MMM yyyy')
                                                  .format(DateTime.parse(
                                                      selectedDate))
                                                  .toUpperCase(),
                                              style: TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w900,
                                                color: textColorSecondary,
                                                letterSpacing: 1,
                                              ),
                                            ),
                                            Text(
                                              "$doneCount / ${homeworkList.length} DONE",
                                              style: TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w900,
                                                color: progress == 1.0
                                                    ? const Color(0xFF10B981)
                                                    : const Color(0xFF42A5F5),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 10),
                                        ClipRRect(
                                          borderRadius:
                                              BorderRadius.circular(10),
                                          child: LinearProgressIndicator(
                                            value: progress,
                                            minHeight: 7,
                                            backgroundColor: innerBoxColor,
                                            valueColor:
                                                AlwaysStoppedAnimation<Color>(
                                              progress == 1.0
                                                  ? const Color(0xFF10B981)
                                                  : const Color(0xFF42A5F5),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 16),

                                  // Homework Cards
                                  ...homeworkList.asMap().entries.map((entry) {
                                    final int i = entry.key;
                                    final Map<String, dynamic> item =
                                        Map<String, dynamic>.from(entry.value);
                                    final String hwId =
                                        (item['_id'] ?? '$selectedDate-$i')
                                            .toString();
                                    final bool isDone =
                                        completedIds.contains(hwId);

                                    final String teacherName =
                                        item['teacherId'] is Map &&
                                                item['teacherId']['name'] !=
                                                    null
                                            ? item['teacherId']['name']
                                                .toString()
                                            : "Faculty";

                                    String updateTime = "N/A";
                                    if (item['updatedAt'] != null) {
                                      final dt = DateTime.tryParse(
                                          item['updatedAt'].toString());
                                      if (dt != null) {
                                        updateTime = DateFormat('hh:mm a')
                                            .format(dt.toLocal());
                                      }
                                    }

                                    return Container(
                                      margin: const EdgeInsets.only(bottom: 16),
                                      padding: const EdgeInsets.all(20),
                                      decoration: BoxDecoration(
                                        color: cardColor,
                                        borderRadius: BorderRadius.circular(28),
                                        border: Border.all(
                                          color: isDone
                                              ? const Color(0xFF10B981)
                                                  .withOpacity(0.55)
                                              : borderColor,
                                          width: isDone ? 1.5 : 1,
                                        ),
                                        boxShadow: const [
                                          BoxShadow(
                                              color: Colors.black12,
                                              blurRadius: 12,
                                              offset: Offset(0, 5))
                                        ],
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            children: [
                                              Container(
                                                width: 44,
                                                height: 44,
                                                decoration: BoxDecoration(
                                                  color: (isDone
                                                          ? const Color(
                                                              0xFF10B981)
                                                          : const Color(
                                                              0xFF42A5F5))
                                                      .withOpacity(0.14),
                                                  borderRadius:
                                                      BorderRadius.circular(14),
                                                ),
                                                child: Icon(
                                                  isDone
                                                      ? Icons.check_circle
                                                      : Icons.menu_book_rounded,
                                                  color: isDone
                                                      ? const Color(0xFF10B981)
                                                      : const Color(0xFF42A5F5),
                                                  size: 22,
                                                ),
                                              ),
                                              const SizedBox(width: 12),
                                              Expanded(
                                                child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      (item['subject'] ??
                                                              'SUBJECT')
                                                          .toString()
                                                          .toUpperCase(),
                                                      style: TextStyle(
                                                        fontSize: 16,
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        decoration: isDone
                                                            ? TextDecoration
                                                                .lineThrough
                                                            : null,
                                                        color: isDone
                                                            ? textColorSecondary
                                                            : textColorPrimary,
                                                      ),
                                                    ),
                                                    const SizedBox(height: 2),
                                                    Text(
                                                      "By Prof. $teacherName",
                                                      style: TextStyle(
                                                        fontSize: 11,
                                                        fontWeight:
                                                            FontWeight.w700,
                                                        color:
                                                            textColorSecondary,
                                                        fontStyle:
                                                            FontStyle.italic,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              IconButton(
                                                onPressed: () =>
                                                    _copyHomework(item),
                                                icon: Icon(
                                                  Icons.copy_rounded,
                                                  size: 18,
                                                  color: textColorSecondary,
                                                ),
                                                tooltip: "Copy homework",
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 14),
                                          Container(
                                            width: double.infinity,
                                            padding: const EdgeInsets.all(16),
                                            decoration: BoxDecoration(
                                              color: innerBoxColor,
                                              borderRadius:
                                                  BorderRadius.circular(20),
                                              border: Border.all(
                                                  color: borderColor),
                                            ),
                                            child: Text(
                                              (item['content'] ??
                                                      "No instructions provided.")
                                                  .toString(),
                                              style: TextStyle(
                                                fontSize: 13,
                                                fontWeight: FontWeight.w700,
                                                color: textColorPrimary
                                                    .withOpacity(0.88),
                                                height: 1.5,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(height: 14),
                                          Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.spaceBetween,
                                            children: [
                                              Row(
                                                children: [
                                                  Icon(Icons.access_time,
                                                      size: 13,
                                                      color:
                                                          textColorSecondary),
                                                  const SizedBox(width: 6),
                                                  Text(
                                                    updateTime,
                                                    style: TextStyle(
                                                      fontSize: 10,
                                                      fontWeight:
                                                          FontWeight.w800,
                                                      color: textColorSecondary,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              GestureDetector(
                                                onTap: () =>
                                                    _toggleCompleted(hwId),
                                                child: Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                      horizontal: 12,
                                                      vertical: 6),
                                                  decoration: BoxDecoration(
                                                    color: isDone
                                                        ? const Color(
                                                            0xFF10B981)
                                                        : innerBoxColor,
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            14),
                                                    border: Border.all(
                                                      color: isDone
                                                          ? const Color(
                                                              0xFF10B981)
                                                          : borderColor,
                                                    ),
                                                  ),
                                                  child: Row(
                                                    mainAxisSize:
                                                        MainAxisSize.min,
                                                    children: [
                                                      Icon(
                                                        isDone
                                                            ? Icons
                                                                .check_circle_outline
                                                            : Icons
                                                                .radio_button_unchecked,
                                                        size: 14,
                                                        color: isDone
                                                            ? Colors.white
                                                            : textColorSecondary,
                                                      ),
                                                      const SizedBox(width: 5),
                                                      Text(
                                                        isDone
                                                            ? "COMPLETED"
                                                            : "MARK DONE",
                                                        style: TextStyle(
                                                          fontSize: 10,
                                                          fontWeight:
                                                              FontWeight.w900,
                                                          color: isDone
                                                              ? Colors.white
                                                              : textColorSecondary,
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    )
                                        .animate()
                                        .fadeIn(
                                            delay:
                                                Duration(milliseconds: 60 * i))
                                        .slideY(begin: 0.08);
                                  }),
                                ],
                              )
                            : Container(
                                key: const ValueKey('empty-diary'),
                                width: double.infinity,
                                constraints:
                                    const BoxConstraints(minHeight: 360),
                                padding: const EdgeInsets.all(32),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(42),
                                  border:
                                      Border.all(color: borderColor, width: 1.5),
                                ),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(
                                      Icons.wb_sunny_rounded,
                                      size: 72,
                                      color: Color(0xFFFBBF24),
                                    )
                                        .animate(onPlay: (c) => c.repeat())
                                        .rotate(duration: 8.seconds),
                                    const SizedBox(height: 20),
                                    Text(
                                      "No Homework Found",
                                      style: TextStyle(
                                        fontSize: 19,
                                        fontWeight: FontWeight.w900,
                                        color: textColorPrimary,
                                        fontStyle: FontStyle.italic,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      "No diary entries posted for ${DateFormat('dd MMM yyyy').format(DateTime.parse(selectedDate))}. Enjoy your day!",
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: textColorSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ).animate().fadeIn(),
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