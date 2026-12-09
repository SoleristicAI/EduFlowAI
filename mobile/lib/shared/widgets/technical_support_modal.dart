import 'dart:io';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:file_selector/file_selector.dart';
import 'package:dio/dio.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';

class TechnicalSupportModal extends ConsumerStatefulWidget {
  const TechnicalSupportModal({super.key});

  @override
  ConsumerState<TechnicalSupportModal> createState() =>
      _TechnicalSupportModalState();
}

class _TechnicalSupportModalState extends ConsumerState<TechnicalSupportModal> {
  String activeTab = 'new'; // 'new' or 'history'
  bool isSubmitting = false;
  bool isFetchingHistory = false;

  List<dynamic> history = [];

  // Form State
  String issueType = '';
  String priority = 'Medium';
  final TextEditingController _descCtrl = TextEditingController();
  XFile? screenshot;

  final List<String> issueTypes = [
    "Bug Report",
    "App Crash",
    "Login Issue",
    "Attendance Issue",
    "Results Issue",
    "Timetable Issue",
    "Notification Issue",
    "App Performance",
    "UI / Design Issue",
    "Feature Request",
    "Other"
  ];

  final List<String> priorities = ["Low", "Medium", "High", "Critical"];

  @override
  void dispose() {
    _descCtrl.dispose();
    super.dispose();
  }

  Future<void> _fetchHistory() async {
    setState(() => isFetchingHistory = true);
    try {
      final response = await ApiClient.dio.get('/technical/my-history');
      if (mounted) {
        setState(() {
          history = (response.data as List<dynamic>?) ?? [];
        });
      }
    } catch (err) {
      debugPrint("History Fetch Error: $err");
    } finally {
      if (mounted) setState(() => isFetchingHistory = false);
    }
  }

  void _switchTab(String tab) {
    if (activeTab == tab) return;
    setState(() => activeTab = tab);
    if (tab == 'history') {
      _fetchHistory();
    }
  }

  Future<void> _pickImage() async {
    final XFile? file = await openFile(acceptedTypeGroups: [
      const XTypeGroup(
        label: 'Images',
        extensions: ['jpg', 'png', 'jpeg', 'webp'],
      )
    ]);
    if (file != null) {
      setState(() => screenshot = file);
    }
  }

  void _showCategoryPicker(
      Color sheetBg, Color textColorPrimary, Color borderColor) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (context) {
        return Container(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(context).size.height * 0.65,
          ),
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
          decoration: BoxDecoration(
            color: sheetBg,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 42,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.shade400.withOpacity(0.5),
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
              const SizedBox(height: 16),
              Text(
                "SELECT ISSUE CATEGORY",
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 1.4,
                  color: textColorPrimary.withOpacity(0.6),
                ),
              ),
              const SizedBox(height: 14),
              Expanded(
                child: ListView.separated(
                  itemCount: issueTypes.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (context, index) {
                    final type = issueTypes[index];
                    final bool isSelected = issueType == type;
                    return GestureDetector(
                      onTap: () {
                        setState(() => issueType = type);
                        Navigator.pop(context);
                      },
                      child: Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(
                            horizontal: 18, vertical: 15),
                        decoration: BoxDecoration(
                          color: isSelected
                              ? const Color(0xFF42A5F5)
                              : Colors.transparent,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: isSelected
                                ? const Color(0xFF42A5F5)
                                : borderColor,
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              type,
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                                color: isSelected
                                    ? Colors.white
                                    : textColorPrimary,
                              ),
                            ),
                            if (isSelected)
                              const Icon(Icons.check_circle,
                                  color: Colors.white, size: 18),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _handleSubmit() async {
    if (issueType.isEmpty) {
      _showToast("Select an Issue Category first!", isError: true);
      return;
    }
    if (_descCtrl.text.trim().isEmpty) {
      _showToast("Please describe the issue briefly.", isError: true);
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() => isSubmitting = true);

    try {
      final FormData formData = FormData.fromMap({
        'issueType': issueType,
        'priority': priority,
        'platform': 'Mobile App',
        'description': _descCtrl.text.trim(),
      });

      if (screenshot != null) {
        formData.files.add(MapEntry(
          'screenshot',
          await MultipartFile.fromFile(
            screenshot!.path,
            filename: screenshot!.name,
          ),
        ));
      }

      final response =
          await ApiClient.dio.post('/technical/report', data: formData);
      final String successMsg = (response.data is Map &&
              response.data['message'] != null)
          ? response.data['message'].toString()
          : "Support ticket submitted successfully!";

      _showToast(successMsg);

      if (mounted) {
        setState(() {
          issueType = '';
          priority = 'Medium';
          _descCtrl.clear();
          screenshot = null;
          activeTab = 'history';
        });
        _fetchHistory();
      }
    } catch (err) {
      _showToast("Submission failed. Please check internet & retry.",
          isError: true);
    } finally {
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
              isError ? Icons.warning_amber_rounded : Icons.check_circle,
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
        margin: const EdgeInsets.all(16),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  Color _priorityColor(String p) {
    switch (p) {
      case 'Critical':
        return const Color(0xFFF43F5E);
      case 'High':
        return const Color(0xFFF59E0B);
      case 'Low':
        return const Color(0xFF64748B);
      default:
        return const Color(0xFF42A5F5);
    }
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeProvider);
    final bool isDarkMode = themeMode == ThemeMode.dark;
    final Size screenSize = MediaQuery.of(context).size;

    final Color cardColor =
        isDarkMode ? const Color(0xFF131C31) : Colors.white;
    final Color cardBorder =
        isDarkMode ? const Color(0xFF26334D) : const Color(0xFFE2E8F0);
    final Color textColorPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textColorSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color inputBg =
        isDarkMode ? const Color(0xFF0B1120) : const Color(0xFFF8FAFC);

    return BackdropFilter(
      filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
      child: Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 20),
        child: Container(
          width: double.infinity,
          constraints: BoxConstraints(
            maxWidth: 460,
            maxHeight: screenSize.height * 0.86,
          ),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(30),
            border: Border.all(color: cardBorder, width: 1.2),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(isDarkMode ? 0.55 : 0.14),
                blurRadius: 32,
                offset: const Offset(0, 12),
              )
            ],
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(30),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                // --- BRANDED GRADIENT HEADER ---
                Container(
                  padding: const EdgeInsets.fromLTRB(20, 18, 16, 18),
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      colors: [Color(0xFF42A5F5), Color(0xFF1E6FD9)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                  ),
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.white.withOpacity(0.2),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: Colors.white.withOpacity(0.25),
                          ),
                        ),
                        child: const Icon(
                          Icons.support_agent_rounded,
                          color: Colors.white,
                          size: 22,
                        ),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "Technical Support",
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w900,
                                color: Colors.white,
                                letterSpacing: -0.3,
                              ),
                            ),
                            SizedBox(height: 2),
                            Text(
                              "Report issues & track live updates",
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFFDBEAFE),
                              ),
                            ),
                          ],
                        ),
                      ),
                      GestureDetector(
                        onTap: () => Navigator.pop(context),
                        child: Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: Colors.white.withOpacity(0.18),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Icon(Icons.close,
                              size: 18, color: Colors.white),
                        ),
                      ),
                    ],
                  ),
                ),

                // --- SEGMENTED TABS ---
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
                  child: Row(
                    children: [
                      Expanded(
                        child: Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: inputBg,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: cardBorder),
                          ),
                          child: Row(
                            children: [
                              _buildTabBtn(
                                id: 'new',
                                label: 'New Ticket',
                                icon: Icons.add_comment_outlined,
                                cardColor: cardColor,
                                textSecondary: textColorSecondary,
                              ),
                              _buildTabBtn(
                                id: 'history',
                                label: 'My Tickets',
                                icon: Icons.history_rounded,
                                cardColor: cardColor,
                                textSecondary: textColorSecondary,
                              ),
                            ],
                          ),
                        ),
                      ),
                      if (activeTab == 'history') ...[
                        const SizedBox(width: 8),
                        GestureDetector(
                          onTap: isFetchingHistory ? null : _fetchHistory,
                          child: Container(
                            padding: const EdgeInsets.all(11),
                            decoration: BoxDecoration(
                              color: inputBg,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: cardBorder),
                            ),
                            child: Icon(
                              Icons.refresh_rounded,
                              size: 18,
                              color: isFetchingHistory
                                  ? const Color(0xFF42A5F5)
                                  : textColorSecondary,
                            ),
                          ),
                        ),
                      ]
                    ],
                  ),
                ),

                // --- SCROLLABLE BODY ---
                Flexible(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(18, 6, 18, 20),
                    physics: const BouncingScrollPhysics(),
                    child: activeTab == 'new'
                        ? _buildNewQueryForm(
                            inputBg,
                            cardBorder,
                            textColorPrimary,
                            textColorSecondary,
                            isDarkMode,
                          )
                        : _buildHistoryList(
                            inputBg,
                            cardBorder,
                            textColorPrimary,
                            textColorSecondary,
                          ),
                  ),
                ),
              ],
            ),
          ),
        ).animate().scale(duration: 300.ms, curve: Curves.easeOutBack),
      ),
    );
  }

  Widget _buildTabBtn({
    required String id,
    required String label,
    required IconData icon,
    required Color cardColor,
    required Color textSecondary,
  }) {
    final bool selected = activeTab == id;
    return Expanded(
      child: GestureDetector(
        onTap: () => _switchTab(id),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(
            color: selected ? const Color(0xFF42A5F5) : Colors.transparent,
            borderRadius: BorderRadius.circular(12),
          ),
          alignment: Alignment.center,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                icon,
                size: 15,
                color: selected ? Colors.white : textSecondary,
              ),
              const SizedBox(width: 6),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: selected ? Colors.white : textSecondary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // --- NEW TICKET FORM ---
  Widget _buildNewQueryForm(
    Color inputBg,
    Color cardBorder,
    Color textColorPrimary,
    Color textColorSecondary,
    bool isDarkMode,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // 1. Issue Category
        _fieldLabel("ISSUE CATEGORY *", textColorSecondary),
        GestureDetector(
          onTap: () => _showCategoryPicker(
            isDarkMode ? const Color(0xFF131C31) : Colors.white,
            textColorPrimary,
            cardBorder,
          ),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
            decoration: BoxDecoration(
              color: inputBg,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: issueType.isNotEmpty
                    ? const Color(0xFF42A5F5)
                    : cardBorder,
              ),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  issueType.isEmpty ? "Tap to choose issue type..." : issueType,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight:
                        issueType.isEmpty ? FontWeight.w600 : FontWeight.w800,
                    color: issueType.isEmpty
                        ? textColorSecondary
                        : textColorPrimary,
                  ),
                ),
                Icon(Icons.keyboard_arrow_down_rounded,
                    color: textColorSecondary, size: 22),
              ],
            ),
          ),
        ),

        const SizedBox(height: 16),

        // 2. Urgency / Priority Pills
        _fieldLabel("URGENCY LEVEL", textColorSecondary),
        Row(
          children: priorities.map((p) {
            final bool active = priority == p;
            final Color pColor = _priorityColor(p);
            return Expanded(
              child: GestureDetector(
                onTap: () => setState(() => priority = p),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  margin: EdgeInsets.only(right: p == 'Critical' ? 0 : 6),
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  decoration: BoxDecoration(
                    color: active ? pColor : inputBg,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: active ? pColor : cardBorder),
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    p,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      color: active ? Colors.white : textColorSecondary,
                    ),
                  ),
                ),
              ),
            );
          }).toList(),
        ),

        const SizedBox(height: 16),

        // 3. Description
        _fieldLabel("DETAILED DESCRIPTION *", textColorSecondary),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          decoration: BoxDecoration(
            color: inputBg,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: cardBorder),
          ),
          child: TextField(
            controller: _descCtrl,
            maxLines: 3,
            maxLength: 500,
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: textColorPrimary,
            ),
            decoration: InputDecoration(
              hintText: "Explain what happened and on which screen...",
              hintStyle: TextStyle(
                fontSize: 13,
                color: textColorSecondary.withOpacity(0.75),
              ),
              counterStyle: TextStyle(fontSize: 10, color: textColorSecondary),
              border: InputBorder.none,
            ),
          ),
        ),

        const SizedBox(height: 14),

        // 4. Screenshot Upload
        _fieldLabel("SCREENSHOT (OPTIONAL)", textColorSecondary),
        screenshot == null
            ? GestureDetector(
                onTap: _pickImage,
                child: Container(
                  width: double.infinity,
                  padding:
                      const EdgeInsets.symmetric(vertical: 18, horizontal: 16),
                  decoration: BoxDecoration(
                    color: const Color(0xFF42A5F5).withOpacity(0.08),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: const Color(0xFF42A5F5).withOpacity(0.35),
                      width: 1.4,
                    ),
                  ),
                  child: const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.add_photo_alternate_outlined,
                          color: Color(0xFF42A5F5), size: 22),
                      SizedBox(width: 10),
                      Text(
                        "Attach Screenshot",
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF42A5F5),
                        ),
                      ),
                    ],
                  ),
                ),
              )
            : Container(
                width: double.infinity,
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: inputBg,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: cardBorder),
                ),
                child: Stack(
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: Image.file(
                        File(screenshot!.path),
                        height: 120,
                        width: double.infinity,
                        fit: BoxFit.cover,
                      ),
                    ),
                    Positioned(
                      top: 6,
                      right: 6,
                      child: GestureDetector(
                        onTap: () => setState(() => screenshot = null),
                        child: Container(
                          padding: const EdgeInsets.all(6),
                          decoration: const BoxDecoration(
                            color: Color(0xFFF43F5E),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(Icons.close,
                              color: Colors.white, size: 14),
                        ),
                      ),
                    )
                  ],
                ),
              ),

        const SizedBox(height: 20),

        // 5. Submit CTA
        SizedBox(
          width: double.infinity,
          child: ElevatedButton(
            onPressed: isSubmitting ? null : _handleSubmit,
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF42A5F5),
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 16),
              elevation: 4,
              shadowColor: const Color(0xFF42A5F5).withOpacity(0.4),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (isSubmitting)
                  const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(
                        color: Colors.white, strokeWidth: 2.5),
                  )
                else
                  const Icon(Icons.send_rounded, size: 17),
                const SizedBox(width: 10),
                Text(
                  isSubmitting ? "SUBMITTING..." : "SUBMIT TICKET",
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
    ).animate().fadeIn(duration: 200.ms);
  }

  Widget _fieldLabel(String text, Color color) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 7),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 10,
          fontWeight: FontWeight.w900,
          letterSpacing: 1.2,
          color: color,
        ),
      ),
    );
  }

  // --- TICKET HISTORY LIST ---
  Widget _buildHistoryList(
    Color inputBg,
    Color cardBorder,
    Color textColorPrimary,
    Color textColorSecondary,
  ) {
    if (isFetchingHistory) {
      return const Padding(
        padding: EdgeInsets.all(42),
        child: Center(
          child: CircularProgressIndicator(color: Color(0xFF42A5F5)),
        ),
      );
    }

    if (history.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 46),
        child: Column(
          children: [
            Icon(Icons.inbox_rounded,
                size: 54, color: textColorSecondary.withOpacity(0.35)),
            const SizedBox(height: 12),
            Text(
              "No support tickets yet",
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w800,
                color: textColorSecondary,
              ),
            ),
            const SizedBox(height: 14),
            TextButton(
              onPressed: () => setState(() => activeTab = 'new'),
              child: const Text(
                "+ Raise New Ticket",
                style: TextStyle(
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF42A5F5),
                ),
              ),
            ),
          ],
        ),
      );
    }

    return Column(
      children: history.map((h) {
        final String status = (h['status'] ?? 'Pending').toString();
        final String ticketCode = (h['ticketCode'] ?? '').toString();
        final String prio = (h['priority'] ?? '').toString();
        final String adminNote = (h['adminNote'] ?? '').toString().trim();

        Color statusColor = const Color(0xFFF59E0B);
        if (status == 'Resolved') statusColor = const Color(0xFF10B981);
        else if (status == 'In Progress' || status == 'Received') {
          statusColor = const Color(0xFF6366F1);
        }

        return Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: inputBg,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: cardBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Wrap(
                      spacing: 6,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        if (ticketCode.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 7, vertical: 3),
                            decoration: BoxDecoration(
                              color: cardBorder.withOpacity(0.6),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              ticketCode,
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w900,
                                color: textColorSecondary,
                              ),
                            ),
                          ),
                        Text(
                          (h['issueType'] ?? 'Support Issue').toString(),
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w900,
                            color: textColorPrimary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Text(
                    h['createdAt'] != null
                        ? DateFormat('dd MMM')
                            .format(DateTime.parse(h['createdAt']))
                        : '',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: textColorSecondary,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                "\"${h['description'] ?? 'No description provided.'}\"",
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: textColorSecondary,
                  height: 1.4,
                ),
              ),

              // SuperAdmin Reply Note (if available)
              if (adminNote.isNotEmpty) ...[
                const SizedBox(height: 10),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: const Color(0xFF10B981).withOpacity(0.1),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: const Color(0xFF10B981).withOpacity(0.3),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        "SUPPORT TEAM REPLY",
                        style: TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 1,
                          color: Color(0xFF10B981),
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        adminNote,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: textColorPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
              ],

              const SizedBox(height: 12),
              Row(
                children: [
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    decoration: BoxDecoration(
                      color: statusColor.withOpacity(0.12),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: statusColor.withOpacity(0.35)),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 6,
                          height: 6,
                          decoration: BoxDecoration(
                            color: statusColor,
                            shape: BoxShape.circle,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          status.toUpperCase(),
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w900,
                            color: statusColor,
                            letterSpacing: 0.8,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (prio.isNotEmpty) ...[
                    const SizedBox(width: 8),
                    Text(
                      "• $prio Priority",
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: textColorSecondary,
                      ),
                    ),
                  ]
                ],
              ),
            ],
          ),
        ).animate().fadeIn(duration: 200.ms);
      }).toList(),
    );
  }
}