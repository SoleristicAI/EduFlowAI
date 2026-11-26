import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:convert';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class AssignTransportScreen extends ConsumerStatefulWidget {
  const AssignTransportScreen({super.key});

  @override
  ConsumerState<AssignTransportScreen> createState() => _AssignTransportScreenState();
}

class _AssignTransportScreenState extends ConsumerState<AssignTransportScreen> {
  int step = 1; // 1: Routes, 2: Classes, 3: Students
  List<dynamic> routes = [];
  List<dynamic> classes = [];
  List<dynamic> students = [];
  bool isLoadingStudents = false;

  Map<String, dynamic>? selectedRoute;
  String selectedClass = '';
  String searchQuery = '';

  Map<String, Map<String, dynamic>> pendingAssignments = {}; 
  
  // 🔥 PERSISTENT STATES 🔥
  List<String> completedRoutes = [];
  Map<String, List<String>> completedClasses = {}; 

  Map<String, dynamic>? activeStudent;
  Map<String, dynamic>? selectedStop;
  bool isUpdating = false;

  @override
  void initState() {
    super.initState();
    _loadSavedStates(); // 🔥 App khulte hi purana green state wapas aayega
    fetchRoutes();
    fetchClasses();
  }

  // ==========================================
  // 🔥 SHARED PREFERENCES LOGIC 🔥
  // ==========================================
  Future<void> _loadSavedStates() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      completedRoutes = prefs.getStringList('transport_completed_routes') ?? [];
      final classesStr = prefs.getString('transport_completed_classes');
      if (classesStr != null) {
        final Map<String, dynamic> decoded = jsonDecode(classesStr);
        completedClasses = decoded.map((k, v) => MapEntry(k, List<String>.from(v)));
      }
    });
  }

  Future<void> _saveRouteState() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList('transport_completed_routes', completedRoutes);
  }

  Future<void> _saveClassState() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('transport_completed_classes', jsonEncode(completedClasses));
  }
  // ==========================================

  Future<void> fetchRoutes() async {
    try {
      final res = await ApiClient.dio.get('/transport/routes');
      if (mounted) setState(() => routes = res.data);
    } catch (e) {
      debugPrint("Error fetching routes: $e");
    }
  }

  Future<void> fetchClasses() async {
    try {
      final res = await ApiClient.dio.get('/users/grades/all');
      if (mounted) setState(() => classes = res.data);
    } catch (e) {
      debugPrint("Error fetching classes: $e");
    }
  }

  Future<void> fetchStudents() async {
    setState(() {
      isLoadingStudents = true;
      students = [];
    });
    try {
      final res = await ApiClient.dio.get('/users/students/${Uri.encodeComponent(selectedClass)}');
      if (mounted) setState(() => students = res.data);
    } catch (e) {
      debugPrint("Error fetching students: $e");
    } finally {
      if (mounted) setState(() => isLoadingStudents = false);
    }
  }

  Future<void> handleGlobalUpdate() async {
    final assignmentArray = pendingAssignments.keys.map((studentId) => {
      'studentId': studentId,
      'stopName': pendingAssignments[studentId]!['stopName'],
      'stopPrice': pendingAssignments[studentId]!['price'],
      'startDate': pendingAssignments[studentId]!['startDate'],
    }).toList();

    if (assignmentArray.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text("No new changes to save!")));
      return;
    }

    setState(() => isUpdating = true);
    try {
      await ApiClient.dio.put('/transport/assign-students', data: {
        'routeId': selectedRoute!['_id'],
        'assignments': assignmentArray,
      });

      setState(() {
        final routeId = selectedRoute!['_id'];
        final currentClasses = completedClasses[routeId] ?? [];
        if (!currentClasses.contains(selectedClass)) {
          currentClasses.add(selectedClass);
        }
        completedClasses[routeId] = currentClasses;
        _saveClassState(); // 🔥 State saved permanently

        pendingAssignments.clear();
        searchQuery = '';
        step = 2;
      });
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text("Saved successfully! ✅")));
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text("Failed to save details.")));
    } finally {
      if (mounted) setState(() => isUpdating = false);
    }
  }

  void handleFinalizeRoute() {
    setState(() {
      if (selectedRoute != null) {
        if (!completedRoutes.contains(selectedRoute!['_id'])) {
          completedRoutes.add(selectedRoute!['_id']);
          _saveRouteState(); // 🔥 Route state saved permanently
        }
      }
      searchQuery = '';
      selectedClass = '';
      selectedRoute = null;
      step = 1;
    });
    Navigator.pop(context);
  }

  Map<String, dynamic>? studentToRemove; // Variable to hold student to remove

  Future<void> handleRemoveTransport() async {
    if (studentToRemove == null) return;
    
    setState(() => isUpdating = true);
    Navigator.pop(context); // Dialog close karne ke liye

    try {
      await ApiClient.dio.put('/transport/remove-student/${studentToRemove!['_id']}');

      setState(() {
        // UI ko turant update karne ke liye local list se route/stop hata do
        final index = students.indexWhere((s) => s['_id'] == studentToRemove!['_id']);
        if (index != -1) {
          students[index].remove('transportRoute');
          students[index].remove('transportStop');
        }
        studentToRemove = null;
      });

      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text("Transport removed successfully! 🗑️"),
        backgroundColor: Colors.green,
      ));
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text("Failed to remove transport! ❌"),
        backgroundColor: Colors.red,
      ));
    } finally {
      if (mounted) setState(() => isUpdating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    // 🔥 DARK MODE THEME VARIABLES 🔥
    final isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final bgColor = isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final cardColor = isDark ? const Color(0xFF1E293B) : Colors.white;
    final cardBorder = isDark ? const Color(0xFF334155) : const Color(0xFFF1F5F9);
    final textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final textSec = isDark ? const Color(0xFF94A3B8) : Colors.grey;
    final inputBg = isDark ? const Color(0xFF0F172A) : Colors.white;

    return Scaffold(
      backgroundColor: bgColor,
      body: Stack(
        children: [
          CustomScrollView(
            slivers: [
              SliverToBoxAdapter(
                child: Container(
                  padding: const EdgeInsets.fromLTRB(20, 60, 20, 40),
                  decoration: BoxDecoration(
                    color: isDark ? const Color(0xFF1E3A8A) : const Color(0xFF42A5F5),
                    borderRadius: const BorderRadius.only(bottomLeft: Radius.circular(36), bottomRight: Radius.circular(36)),
                  ),
                  child: Row(
                    children: [
                      GestureDetector(
                        onTap: () {
                          if (step > 1) {
                            setState(() => step--);
                          } else {
                            context.pop();
                          }
                        },
                        child: Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(16)),
                          child: const Icon(Icons.arrow_back, color: Colors.white),
                        ),
                      ),
                      const SizedBox(width: 16),
                      const Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text("Setup Transport", style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900, fontStyle: FontStyle.italic)),
                          Text("ADD STUDENTS TO BUSES", style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.bold, letterSpacing: 1.5)),
                        ],
                      ),
                    ],
                  ),
                ),
              ),

              SliverPadding(
                padding: const EdgeInsets.all(20),
                sliver: SliverList(
                  delegate: SliverChildListDelegate([
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(20), border: Border.all(color: cardBorder)),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  step == 1 ? 'Select a bus route' : step == 2 ? 'Choose a class' : 'Select bus stop',
                                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: textPrimary),
                                ),
                                Text(
                                  step == 1 ? 'Choose active route' : step == 2 ? 'Route: ${selectedRoute?['routeName']}' : 'Class: $selectedClass',
                                  style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: textSec),
                                ),
                              ],
                            ),
                          ),
                          if (step == 2 && (completedClasses[selectedRoute?['_id']] ?? []).isNotEmpty)
                            ElevatedButton(
                              onPressed: () => _showRouteConfirmDialog(isDark, cardColor, textPrimary, textSec),
                              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF10B981), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                              child: const Text("Done with Route", style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w900)),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),

                    TextField(
                      onChanged: (val) => setState(() => searchQuery = val),
                      style: TextStyle(color: textPrimary, fontWeight: FontWeight.bold),
                      decoration: InputDecoration(
                        hintText: step == 1 ? 'Search routes...' : step == 2 ? 'Search classes...' : 'Search students...',
                        hintStyle: TextStyle(color: textSec),
                        prefixIcon: Icon(Icons.search, color: textSec),
                        filled: true,
                        fillColor: inputBg,
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(20), borderSide: BorderSide.none),
                      ),
                    ),
                    const SizedBox(height: 16),

                    if (step == 1) ..._buildRouteList(isDark, cardColor, cardBorder, textPrimary, textSec),
                    if (step == 2) ..._buildClassList(isDark, cardColor, cardBorder, textPrimary, textSec),
                    if (step == 3) ..._buildStudentList(isDark, cardColor, cardBorder, textPrimary, textSec),

                    const SizedBox(height: 100),
                  ]),
                ),
              ),
            ],
          ),

          if (step == 3 && pendingAssignments.isNotEmpty)
            Positioned(
              left: 20, right: 20, bottom: 20,
              child: Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(color: cardColor, borderRadius: BorderRadius.circular(24), boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 20, offset: Offset(0, 10))]),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text("${pendingAssignments.length} Students Selected", style: TextStyle(fontWeight: FontWeight.w900, fontSize: 13, color: textPrimary)),
                          Text("Ready to save!", style: TextStyle(color: textSec, fontSize: 10, fontWeight: FontWeight.bold)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton(
                      onPressed: isUpdating ? null : handleGlobalUpdate,
                      style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF42A5F5), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
                      child: Text(isUpdating ? 'Saving...' : 'Save & Go Back', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900)),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  List<Widget> _buildRouteList(bool isDark, Color cardColor, Color cardBorder, Color textPrimary, Color textSec) {
    final filtered = routes.where((r) => r['routeName'].toLowerCase().contains(searchQuery.toLowerCase())).toList();
    if (filtered.isEmpty) return [Center(child: Padding(padding: const EdgeInsets.all(40), child: Text("No Routes Found", style: TextStyle(color: textSec))))];

    return filtered.map((route) {
      final isSelected = selectedRoute?['_id'] == route['_id'];
      final isCompleted = completedRoutes.contains(route['_id']);
      return GestureDetector(
        onTap: () {
          setState(() {
            selectedRoute = route;
            step = 2;
            searchQuery = '';
          });
        },
        child: Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: isSelected && !isDark ? const Color(0xFFEFF6FF) : cardColor,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: isSelected ? const Color(0xFF42A5F5) : isCompleted ? const Color(0xFF10B981) : cardBorder, width: 2),
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: isCompleted ? Colors.green.withValues(alpha: 0.1) : const Color(0xFF42A5F5).withValues(alpha: 0.1), borderRadius: BorderRadius.circular(14)),
                child: Icon(Icons.map, color: isCompleted ? Colors.green : const Color(0xFF42A5F5)),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(route['routeName'], style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: isCompleted ? Colors.green : textPrimary)),
                    Text(isCompleted ? 'Setup Done' : 'Stops: ${route['stops']?.length ?? 0}', style: TextStyle(fontSize: 10, color: isCompleted ? Colors.green : textSec, fontWeight: FontWeight.bold)),
                  ],
                ),
              ),
              Icon(Icons.chevron_right, color: textSec),
            ],
          ),
        ),
      );
    }).toList();
  }

  List<Widget> _buildClassList(bool isDark, Color cardColor, Color cardBorder, Color textPrimary, Color textSec) {
    final filtered = classes.where((c) => c.toLowerCase().contains(searchQuery.toLowerCase())).toList();
    if (filtered.isEmpty) return [Center(child: Padding(padding: const EdgeInsets.all(40), child: Text("No Classes Found", style: TextStyle(color: textSec))))];

    return [
      GridView.builder(
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 2, crossAxisSpacing: 12, mainAxisSpacing: 12, childAspectRatio: 1.3),
        itemCount: filtered.length,
        itemBuilder: (context, index) {
          final cls = filtered[index];
          final isCompleted = (completedClasses[selectedRoute?['_id']] ?? []).contains(cls);
          return GestureDetector(
            onTap: () {
              setState(() {
                selectedClass = cls;
                step = 3;
                searchQuery = '';
              });
              fetchStudents(); 
            },
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: cardColor,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: isCompleted ? Colors.green : cardBorder, width: 2),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.people, color: isCompleted ? Colors.green : const Color(0xFF42A5F5), size: 28),
                  const SizedBox(height: 8),
                  Text(cls, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: isCompleted ? Colors.green : textPrimary)),
                  if (isCompleted) const Text("Completed", style: TextStyle(fontSize: 8, fontWeight: FontWeight.bold, color: Colors.green)),
                ],
              ),
            ),
          );
        },
      )
    ];
  }

  List<Widget> _buildStudentList(bool isDark, Color cardColor, Color cardBorder, Color textPrimary, Color textSec) {
    if (isLoadingStudents) return [const Padding(padding: EdgeInsets.all(40), child: CustomLoader())];
    
    final filtered = students.where((s) => s['name'].toLowerCase().contains(searchQuery.toLowerCase())).toList();
    if (filtered.isEmpty) return [Center(child: Padding(padding: const EdgeInsets.all(40), child: Text("No Students Found", style: TextStyle(color: textSec))))];

    return filtered.map((student) {
      final pending = pendingAssignments[student['_id']];
      final existing = student['transportRoute'];
      final isAssignedHere = existing != null && existing['_id'] == selectedRoute?['_id'];

      return Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: cardColor,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: pending != null ? Colors.green : cardBorder),
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(student['name'], style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: textPrimary)),
                  const SizedBox(height: 4),
                  if (pending != null)
                    Text(
                      "Ready: ${pending['stopName']} • From ${pending['displayDate'] ?? pending['startDate'] ?? ''}",
                      style: const TextStyle(color: Colors.green, fontSize: 10, fontWeight: FontWeight.bold),
                    )
                  else if (existing != null)
                    Text(isAssignedHere ? "Already in this bus: ${student['transportStop']?['stopName']}" : "In other bus", style: const TextStyle(color: Colors.orange, fontSize: 10, fontWeight: FontWeight.bold))
                  else
                    Text(student['address']?['fullAddress'] ?? 'No Address', style: TextStyle(color: textSec, fontSize: 10, fontWeight: FontWeight.bold)),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                // Change / Add Button
                ElevatedButton(
                  onPressed: () => _showStopSelectionModal(student, isDark, cardColor, textPrimary, textSec),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: pending != null ? Colors.green : (existing != null ? Colors.orange : const Color(0xFF42A5F5)), 
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))
                  ),
                  child: Text(pending != null ? 'Added' : (existing != null ? 'Change' : 'Add to Bus'), style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w900)),
                ),
                
                // Remove Button (Only shows if student is already in a bus and no pending changes)
                if (existing != null && pending == null) ...[
                  const SizedBox(height: 8),
                  ElevatedButton.icon(
                    onPressed: () {
                      setState(() => studentToRemove = student);
                      _showRemoveConfirmDialog(student, cardColor, textPrimary, textSec);
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFFFF1F2),
                      foregroundColor: const Color(0xFFF43F5E),
                      elevation: 0,
                      side: const BorderSide(color: Color(0xFFFFE4E6)),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 0),
                    ),
                    icon: const Icon(Icons.delete_outline, size: 14),
                    label: const Text("Remove", style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900)),
                  ),
                ]
              ],
            ),
          ],
        ),
      );
    }).toList();
  }

  void _showStopSelectionModal(
    Map<String, dynamic> student,
    bool isDark,
    Color cardColor,
    Color textPrimary,
    Color textSec,
  ) {
    final stops = selectedRoute?['stops'] as List? ?? [];
    final existingPending = pendingAssignments[student['_id']];

    // Agar pehle se pending entry hai toh wahi date & stop pre-fill karo
    DateTime pickedDate = DateTime.now();
    if (existingPending != null && existingPending['startDate'] != null) {
      pickedDate = DateTime.tryParse(existingPending['startDate'].toString()) ?? DateTime.now();
    }

    Map<String, dynamic>? tempSelectedStop;
    if (existingPending != null) {
      for (final s in stops) {
        if (s['stopName'] == existingPending['stopName']) {
          tempSelectedStop = Map<String, dynamic>.from(s);
          break;
        }
      }
    }

    String? inlineError;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) {
        final Color boxBg = isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
        final Color borderCol = isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);

        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Container(
              constraints: BoxConstraints(
                maxHeight: MediaQuery.of(context).size.height * 0.85,
              ),
              padding: const EdgeInsets.fromLTRB(24, 14, 24, 24),
              decoration: BoxDecoration(
                color: cardColor,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
                border: Border(top: BorderSide(color: borderCol, width: 1.5)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Top Drag Handle
                  Center(
                    child: Container(
                      width: 48,
                      height: 5,
                      margin: const EdgeInsets.only(bottom: 16),
                      decoration: BoxDecoration(
                        color: borderCol,
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                  ),

                  // Header
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "Assign Bus",
                              style: TextStyle(
                                fontSize: 22,
                                fontWeight: FontWeight.w900,
                                color: textPrimary,
                                fontStyle: FontStyle.italic,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              "FOR: ${student['name'].toString().toUpperCase()}",
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF42A5F5),
                                letterSpacing: 1.2,
                              ),
                            ),
                          ],
                        ),
                      ),
                      GestureDetector(
                        onTap: () => Navigator.pop(sheetContext),
                        child: Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: boxBg,
                            shape: BoxShape.circle,
                          ),
                          child: Icon(Icons.close, color: textSec, size: 20),
                        ),
                      ),
                    ],
                  ),

                  const SizedBox(height: 18),

                  // 🔥 JOIN DATE (FEES START DATE) PICKER 🔥
                  Row(
                    children: [
                      const Icon(Icons.calendar_month_rounded, size: 15, color: Color(0xFF42A5F5)),
                      const SizedBox(width: 6),
                      Text(
                        "JOIN DATE (FEES START DATE)",
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w900,
                          color: textSec,
                          letterSpacing: 1.2,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  GestureDetector(
                    onTap: () async {
                      final DateTime? chosen = await showDatePicker(
                        context: sheetContext,
                        initialDate: pickedDate,
                        firstDate: DateTime(2020),
                        lastDate: DateTime(2035),
                        builder: (dateCtx, child) {
                          return Theme(
                            data: Theme.of(dateCtx).copyWith(
                              colorScheme: isDark
                                  ? const ColorScheme.dark(
                                      primary: Color(0xFF42A5F5),
                                      onPrimary: Colors.white,
                                      surface: Color(0xFF1E293B),
                                      onSurface: Colors.white,
                                    )
                                  : const ColorScheme.light(
                                      primary: Color(0xFF42A5F5),
                                      onPrimary: Colors.white,
                                      surface: Colors.white,
                                      onSurface: Color(0xFF1E293B),
                                    ),
                            ),
                            child: child!,
                          );
                        },
                      );
                      if (chosen != null) {
                        setSheetState(() => pickedDate = chosen);
                      }
                    },
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                      decoration: BoxDecoration(
                        color: boxBg,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: borderCol),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            DateFormat('dd MMM yyyy').format(pickedDate),
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                            ),
                          ),
                          const Icon(Icons.edit_calendar_rounded, color: Color(0xFF42A5F5), size: 20),
                        ],
                      ),
                    ),
                  ),

                  const SizedBox(height: 18),

                  // Boarding Stop Title
                  Text(
                    "SELECT BOARDING STOP",
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      color: textSec,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: 10),

                  // Stops List
                  Flexible(
                    child: stops.isEmpty
                        ? Padding(
                            padding: const EdgeInsets.symmetric(vertical: 24),
                            child: Center(
                              child: Text("No stops configured for this route", style: TextStyle(color: textSec)),
                            ),
                          )
                        : ListView.builder(
                            shrinkWrap: true,
                            itemCount: stops.length,
                            itemBuilder: (context, index) {
                              final stop = stops[index];
                              final bool isSel = tempSelectedStop?['stopName'] == stop['stopName'];
                              final fee = stop['monthlyPrice'] ?? stop['monthlyFee'] ?? 0;

                              return GestureDetector(
                                onTap: () {
                                  setSheetState(() {
                                    tempSelectedStop = Map<String, dynamic>.from(stop);
                                    inlineError = null;
                                  });
                                },
                                child: Container(
                                  margin: const EdgeInsets.only(bottom: 10),
                                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                                  decoration: BoxDecoration(
                                    color: isSel
                                        ? const Color(0xFF42A5F5).withValues(alpha: isDark ? 0.18 : 0.08)
                                        : boxBg,
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(
                                      color: isSel ? const Color(0xFF42A5F5) : borderCol,
                                      width: isSel ? 2 : 1,
                                    ),
                                  ),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Expanded(
                                        child: Row(
                                          children: [
                                            Container(
                                              width: 20,
                                              height: 20,
                                              decoration: BoxDecoration(
                                                shape: BoxShape.circle,
                                                border: Border.all(
                                                  color: isSel ? const Color(0xFF42A5F5) : textSec,
                                                  width: 2,
                                                ),
                                              ),
                                              child: isSel
                                                  ? Center(
                                                      child: Container(
                                                        width: 10,
                                                        height: 10,
                                                        decoration: const BoxDecoration(
                                                          color: Color(0xFF42A5F5),
                                                          shape: BoxShape.circle,
                                                        ),
                                                      ),
                                                    )
                                                  : null,
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Text(
                                                stop['stopName'].toString().toUpperCase(),
                                                style: TextStyle(
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w900,
                                                  color: isSel ? const Color(0xFF42A5F5) : textPrimary,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Text(
                                        "₹$fee",
                                        style: TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w900,
                                          color: isSel ? const Color(0xFF42A5F5) : textSec,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                  ),

                  if (inlineError != null) ...[
                    const SizedBox(height: 6),
                    Center(
                      child: Text(
                        inlineError!,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                          color: Color(0xFFF43F5E),
                        ),
                      ),
                    ),
                  ],

                  const SizedBox(height: 14),

                  // Continue Button
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      onPressed: () {
                        if (tempSelectedStop == null) {
                          setSheetState(() => inlineError = "Please select a stop first! 🛑");
                          return;
                        }
                        _showStopConfirmDialog(
                          sheetContext: sheetContext,
                          student: student,
                          stop: tempSelectedStop!,
                          pickedDate: pickedDate,
                          cardColor: cardColor,
                          textPrimary: textPrimary,
                          textSec: textSec,
                        );
                      },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: isDark ? const Color(0xFF42A5F5) : const Color(0xFF1E293B),
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                      ),
                      child: const Text(
                        "CONTINUE",
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 1.5,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  void _showStopConfirmDialog({
    required BuildContext sheetContext,
    required Map<String, dynamic> student,
    required Map<String, dynamic> stop,
    required DateTime pickedDate,
    required Color cardColor,
    required Color textPrimary,
    required Color textSec,
  }) {
    final String formattedDisplay = DateFormat('dd/MM/yyyy').format(pickedDate);
    final String isoDate = DateFormat('yyyy-MM-dd').format(pickedDate);

    showDialog(
      context: sheetContext,
      builder: (dialogContext) => AlertDialog(
        backgroundColor: cardColor,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
        title: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFF42A5F5).withValues(alpha: 0.12),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.check_circle_outline_rounded, color: Color(0xFF42A5F5), size: 36),
            ),
            const SizedBox(height: 12),
            Text(
              "Are you sure?",
              style: TextStyle(
                fontWeight: FontWeight.w900,
                color: textPrimary,
                fontSize: 20,
                fontStyle: FontStyle.italic,
              ),
            ),
          ],
        ),
        content: RichText(
          textAlign: TextAlign.center,
          text: TextSpan(
            style: TextStyle(color: textSec, fontSize: 12, fontWeight: FontWeight.bold, height: 1.5),
            children: [
              const TextSpan(text: "ADD "),
              TextSpan(
                text: student['name'].toString().toUpperCase(),
                style: TextStyle(color: textPrimary, fontWeight: FontWeight.w900),
              ),
              const TextSpan(text: " TO "),
              TextSpan(
                text: stop['stopName'].toString().toUpperCase(),
                style: const TextStyle(color: Color(0xFF42A5F5), fontWeight: FontWeight.w900),
              ),
              const TextSpan(text: " FROM "),
              TextSpan(
                text: formattedDisplay,
                style: const TextStyle(color: Color(0xFFF59E0B), fontWeight: FontWeight.w900),
              ),
              const TextSpan(text: "?"),
            ],
          ),
        ),
        actions: [
          Row(
            children: [
              Expanded(
                child: TextButton(
                  onPressed: () => Navigator.pop(dialogContext),
                  child: Text(
                    "CANCEL",
                    style: TextStyle(color: textSec, fontWeight: FontWeight.w900, fontSize: 11),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: ElevatedButton(
                  onPressed: () {
                    setState(() {
                      pendingAssignments[student['_id']] = {
                        'stopName': stop['stopName'],
                        'price': stop['monthlyPrice'] ?? stop['monthlyFee'] ?? 0,
                        'startDate': isoDate, // Backend ke liye exact YYYY-MM-DD
                        'displayDate': formattedDisplay, // Card UI ke liye DD/MM/YYYY
                      };
                    });
                    Navigator.pop(dialogContext); // Confirm dialog band
                    Navigator.pop(sheetContext); // Stop & Date sheet band
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF42A5F5),
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  child: const Text(
                    "YES, ADD",
                    style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 11),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  void _showRouteConfirmDialog(bool isDark, Color cardColor, Color textPrimary, Color textSec) {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: cardColor,
        title: Text("Done with this Route?", style: TextStyle(fontWeight: FontWeight.w900, color: textPrimary)),
        content: Text("Mark ${selectedRoute?['routeName']} as completely assigned?", style: TextStyle(color: textSec)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text("No", style: TextStyle(color: textSec))),
          ElevatedButton(
            onPressed: handleFinalizeRoute,
            style: ElevatedButton.styleFrom(backgroundColor: Colors.green),
            child: const Text("Yes, I'm Done", style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }

  void _showRemoveConfirmDialog(Map<String, dynamic> student, Color cardColor, Color textPrimary, Color textSec) {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: cardColor,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: Row(
          children: [
            const Icon(Icons.warning_amber_rounded, color: Colors.red, size: 28),
            const SizedBox(width: 10),
            Text("Remove Transport?", style: TextStyle(fontWeight: FontWeight.w900, color: textPrimary, fontSize: 18, fontStyle: FontStyle.italic)),
          ],
        ),
        content: RichText(
          text: TextSpan(
            style: TextStyle(color: textSec, fontSize: 13, fontWeight: FontWeight.bold),
            children: [
              const TextSpan(text: "Are you sure you want to remove "),
              TextSpan(text: student['name'], style: const TextStyle(color: Colors.red, fontWeight: FontWeight.w900)),
              const TextSpan(text: " from the bus?"),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () {
              setState(() => studentToRemove = null);
              Navigator.pop(context);
            },
            child: Text("Cancel", style: TextStyle(color: textSec, fontWeight: FontWeight.bold)),
          ),
          ElevatedButton(
            onPressed: isUpdating ? null : handleRemoveTransport,
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.red,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: const Text("Yes, Remove", style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900)),
          ),
        ],
      ),
    );
  }
}