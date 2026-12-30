import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

List<List<String>> _parseCsv(String raw) {
  final clean = raw.replaceFirst(RegExp(r'^\uFEFF'), '');
  final lines = clean
      .split(RegExp(r'\r?\n'))
      .map((l) => l.trim())
      .where((l) => l.isNotEmpty)
      .toList();

  return lines.map((line) {
    final cols = <String>[];
    final buf = StringBuffer();
    bool inQuotes = false;
    for (int i = 0; i < line.length; i++) {
      final ch = line[i];
      if (ch == '"') {
        if (inQuotes && i + 1 < line.length && line[i + 1] == '"') {
          buf.write('"');
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch == ',' && !inQuotes) {
        cols.add(buf.toString().trim());
        buf.clear();
      } else {
        buf.write(ch);
      }
    }
    cols.add(buf.toString().trim());
    return cols;
  }).toList();
}

int _gradeWeight(String g) {
  final gl = g.toLowerCase().trim();
  if (gl.contains('play') || gl.contains('pre')) return -4;
  if (gl.contains('nur')) return -3;
  if (gl.contains('lkg') || gl.contains('kg1')) return -2;
  if (gl.contains('ukg') || gl.contains('kg2')) return -1;
  if (gl.contains('prep')) return 0;
  final m = RegExp(r'\d+').firstMatch(gl);
  return m != null ? int.parse(m.group(0)!) : 999;
}

const Map<String, String> _kRoleLabels = {
  'teacher': 'Teacher',
  'coordinator': 'Coordinator',
  'finance': 'Finance',
  'librarian': 'Librarian',
  'staff': 'Staff',
};

class AssignTransportScreen extends ConsumerStatefulWidget {
  const AssignTransportScreen({super.key});

  @override
  ConsumerState<AssignTransportScreen> createState() =>
      _AssignTransportScreenState();
}

class _AssignTransportScreenState extends ConsumerState<AssignTransportScreen> {
  bool isLoadingInit = true;
  bool isLoadingRoster = false;
  bool isSaving = false;
  String? removingId;

  // Target Route + Stop + Date
  List<Map<String, dynamic>> routes = [];
  String selectedRouteId = '';
  String selectedStopName = '';
  DateTime startDate = DateTime.now();

  // Mode: 'students' | 'staff'
  String riderTab = 'students';
  List<String> classes = [];
  String selectedClass = '';
  String staffRoleFilter = 'ALL';
  String statusFilter = 'ALL'; // ALL | UNASSIGNED | THIS_ROUTE | OTHER_ROUTE
  String searchQuery = '';

  List<Map<String, dynamic>> students = [];
  List<Map<String, dynamic>> staffList = [];
  final Set<String> selectedIds = {};

  @override
  void initState() {
    super.initState();
    _fetchInitial();
  }

  void _snack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: const TextStyle(fontWeight: FontWeight.w800)),
        backgroundColor:
            isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _fetchInitial() async {
    if (mounted) setState(() => isLoadingInit = true);
    try {
      final res = await Future.wait([
        ApiClient.dio.get('/transport/routes'),
        ApiClient.dio.get('/users/grades/all'),
        ApiClient.dio.get('/transport/staff-list'),
      ]);

      final rList = res[0].data is List
          ? (res[0].data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];

      final cList = res[1].data is List
          ? (res[1].data as List)
              .map((e) => e.toString())
              .where((e) => e.trim().isNotEmpty)
              .toList()
          : <String>[];
      cList.sort((a, b) {
        final cmp = _gradeWeight(a).compareTo(_gradeWeight(b));
        return cmp != 0 ? cmp : a.compareTo(b);
      });

      final sList = res[2].data is List
          ? (res[2].data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];

      if (!mounted) return;
      setState(() {
        routes = rList;
        classes = cList;
        staffList = sList;

        if (selectedRouteId.isEmpty && rList.isNotEmpty) {
          selectedRouteId = (rList.first['_id'] ?? '').toString();
          final stops = rList.first['stops'];
          if (stops is List && stops.isNotEmpty && stops.first is Map) {
            selectedStopName = (stops.first['stopName'] ?? '').toString();
          }
        }
        if (selectedClass.isEmpty && cList.isNotEmpty) {
          selectedClass = cList.first;
        }
        isLoadingInit = false;
      });

      if (selectedClass.isNotEmpty) {
        await _fetchStudents(selectedClass);
      }
    } catch (_) {
      if (mounted) setState(() => isLoadingInit = false);
      _snack("Failed to load transport data", isError: true);
    }
  }

  Future<void> _fetchStudents(String grade) async {
    if (grade.isEmpty) return;
    if (mounted) setState(() => isLoadingRoster = true);
    try {
      final res = await ApiClient.dio
          .get('/users/students/${Uri.encodeComponent(grade)}');
      final list = res.data is List
          ? (res.data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];
      if (mounted) {
        setState(() {
          students = list;
          isLoadingRoster = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => isLoadingRoster = false);
    }
  }

  Future<void> _fetchStaff() async {
    if (mounted) setState(() => isLoadingRoster = true);
    try {
      final res = await ApiClient.dio.get('/transport/staff-list');
      final list = res.data is List
          ? (res.data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];
      if (mounted) {
        setState(() {
          staffList = list;
          isLoadingRoster = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => isLoadingRoster = false);
    }
  }

  Future<void> _refreshRoutes() async {
    try {
      final res = await ApiClient.dio.get('/transport/routes');
      if (res.data is List && mounted) {
        setState(() {
          routes = (res.data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
        });
      }
    } catch (_) {}
  }

  Map<String, dynamic>? get _activeRoute {
    for (final r in routes) {
      if (r['_id']?.toString() == selectedRouteId) return r;
    }
    return null;
  }

  List<Map<String, dynamic>> get _activeStops {
    final rt = _activeRoute;
    if (rt == null || rt['stops'] is! List) return [];
    return (rt['stops'] as List)
        .whereType()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Map<String, dynamic>? get _activeStopObj {
    for (final s in _activeStops) {
      if (s['stopName']?.toString() == selectedStopName) return s;
    }
    return null;
  }

  Future<void> _handleBulkAssign() async {
    final rt = _activeRoute;
    final st = _activeStopObj;
    if (rt == null) {
      _snack("Select a bus route first!", isError: true);
      return;
    }
    if (st == null) {
      _snack("Select a boarding stop first!", isError: true);
      return;
    }
    if (selectedIds.isEmpty) {
      _snack("Tick at least one student or staff member!", isError: true);
      return;
    }

    final isoDate = DateFormat('yyyy-MM-dd').format(startDate);
    final stopFee =
        (st['monthlyFee'] ?? st['monthlyPrice'] ?? 0 as num).toDouble();
    final assignments = selectedIds
        .map((id) => {
              'studentId': id,
              'stopName': st['stopName'],
              'stopPrice': stopFee,
              'startDate': isoDate,
            })
        .toList();

    setState(() => isSaving = true);
    try {
      final res = await ApiClient.dio.put('/transport/assign-students', data: {
        'routeId': rt['_id'],
        'assignments': assignments,
      });
      final msg = res.data is Map
          ? (res.data['message']?.toString() ?? 'Assigned successfully!')
          : 'Assigned successfully!';
      _snack(msg);
      setState(() => selectedIds.clear());
      await Future.wait([
        _refreshRoutes(),
        riderTab == 'students'
            ? _fetchStudents(selectedClass)
            : _fetchStaff(),
      ]);
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Bulk assign failed')
          : 'Bulk assign failed';
      _snack(msg, isError: true);
    } catch (_) {
      _snack("Bulk assign failed", isError: true);
    } finally {
      if (mounted) setState(() => isSaving = false);
    }
  }

  Future<void> _handleRemoveOne(Map<String, dynamic> u) async {
    final uid = (u['_id'] ?? '').toString();
    final name = (u['name'] ?? 'Rider').toString();
    setState(() => removingId = uid);
    try {
      await ApiClient.dio.put('/transport/remove-student/$uid');
      _snack("Transport removed for $name");
      await Future.wait([
        _refreshRoutes(),
        riderTab == 'students'
            ? _fetchStudents(selectedClass)
            : _fetchStaff(),
      ]);
    } catch (_) {
      _snack("Failed to remove transport", isError: true);
    } finally {
      if (mounted) setState(() => removingId = null);
    }
  }

  // ==================== BULK CSV IMPORT SHEET ====================
  void _openBulkCsvSheet(
    Color cardColor,
    Color borderCol,
    Color textPrimary,
    Color textSec,
    Color inputBg,
  ) {
    final sampleRoute =
        (_activeRoute?['routeName'] ?? 'NORTH CITY ROUTE').toString();
    final sampleStop =
        (_activeStopObj?['stopName'] ?? 'SECTOR 15 CHOWK').toString();
    final isoDate = DateFormat('yyyy-MM-dd').format(startDate);
    final sampleCsv =
        'Identifier(EnrollNo_EmpID_Email_or_Phone),RouteName,StopName,StartDate(YYYY-MM-DD)\n'
        'STU10A001,$sampleRoute,$sampleStop,$isoDate\n'
        'EMP001,$sampleRoute,$sampleStop,$isoDate';

    List<Map<String, dynamic>> stagedRows = [];
    String fileName = '';
    bool importing = false;
    Map<String, dynamic>? result;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => StatefulBuilder(
        builder: (ctx, setModalState) => Container(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(ctx).size.height * 0.85,
          ),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
          ),
          padding: EdgeInsets.fromLTRB(
            20,
            20,
            20,
            MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "BULK ASSIGN VIA CSV",
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                            ),
                          ),
                          Text(
                            "Auto-matches Student Roll No, Staff EMP ID, Email or Phone",
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: textSec,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed:
                          importing ? null : () => Navigator.pop(sheetCtx),
                      icon: Icon(Icons.close_rounded, color: textPrimary),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () async {
                          await Clipboard.setData(
                              ClipboardData(text: sampleCsv));
                          _snack("Sample CSV copied to clipboard!");
                        },
                        icon: const Icon(Icons.copy_rounded, size: 15),
                        label: const Text("Copy Sample",
                            style: TextStyle(fontSize: 11.5)),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: importing
                            ? null
                            : () async {
                                const group = XTypeGroup(
                                  label: 'CSV Files',
                                  extensions: ['csv'],
                                );
                                final f =
                                    await openFile(acceptedTypeGroups: [group]);
                                if (f == null) return;
                                final text = await f.readAsString();
                                final parsed = _parseCsv(text);
                                if (parsed.length < 2) {
                                  _snack("CSV needs a header + at least 1 row",
                                      isError: true);
                                  return;
                                }
                                final mapped = parsed
                                    .sublist(1)
                                    .where((r) =>
                                        r.length >= 3 &&
                                        r[0].isNotEmpty &&
                                        r[1].isNotEmpty &&
                                        r[2].isNotEmpty)
                                    .map((r) => {
                                          'identifier': r[0],
                                          'routeName': r[1],
                                          'stopName': r[2],
                                          'startDate': r.length > 3 &&
                                                  r[3].isNotEmpty
                                              ? r[3]
                                              : isoDate,
                                        })
                                    .toList();
                                setModalState(() {
                                  fileName = f.name;
                                  stagedRows = mapped;
                                  result = null;
                                });
                              },
                        icon: const Icon(Icons.upload_file_rounded, size: 16),
                        label: const Text("Pick CSV",
                            style: TextStyle(fontSize: 11.5)),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF42A5F5),
                          foregroundColor: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ),
                if (stagedRows.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: inputBg,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: borderCol),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          "$fileName • ${stagedRows.length} rider(s) ready",
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF42A5F5),
                          ),
                        ),
                        const SizedBox(height: 6),
                        ...stagedRows.take(5).toList().asMap().entries.map(
                              (e) => Text(
                                "${e.key + 1}. ${e.value['identifier']} → ${e.value['routeName']} (${e.value['stopName']})",
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style:
                                    TextStyle(fontSize: 11, color: textPrimary),
                              ),
                            ),
                      ],
                    ),
                  ),
                ],
                if (result != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981).withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          (result!['message'] ?? 'Import done!').toString(),
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF10B981),
                          ),
                        ),
                        if (result!['errors'] is List &&
                            (result!['errors'] as List).isNotEmpty) ...[
                          const SizedBox(height: 6),
                          ...(result!['errors'] as List).take(6).map(
                                (err) => Text(
                                  "• $err",
                                  style: const TextStyle(
                                    fontSize: 10.5,
                                    color: Color(0xFFF43F5E),
                                  ),
                                ),
                              ),
                        ],
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: (importing || stagedRows.isEmpty)
                        ? null
                        : () async {
                            setModalState(() => importing = true);
                            try {
                              final res = await ApiClient.dio.post(
                                '/transport/bulk-import-assignments',
                                data: {'rows': stagedRows},
                              );
                              setModalState(() {
                                importing = false;
                                result = res.data is Map
                                    ? Map<String, dynamic>.from(res.data as Map)
                                    : {'message': 'Imported!'};
                              });
                              await _refreshRoutes();
                              if (selectedClass.isNotEmpty) {
                                await _fetchStudents(selectedClass);
                              }
                              await _fetchStaff();
                            } catch (_) {
                              setModalState(() => importing = false);
                              _snack("CSV import failed", isError: true);
                            }
                          },
                    icon: const Icon(Icons.cloud_upload_rounded, size: 17),
                    label: Text(
                      importing
                          ? "Assigning..."
                          : "Assign ${stagedRows.length} Rider(s) Now",
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF1E6FD9),
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(15),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (isLoadingInit) return const CustomLoader();

    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color inputBg =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9);
    final Color borderCol =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final Color textSec =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final activeList = riderTab == 'students' ? students : staffList;
    final q = searchQuery.toLowerCase().trim();

    final filteredRoster = activeList.where((u) {
      if (riderTab == 'staff' &&
          staffRoleFilter != 'ALL' &&
          u['role']?.toString() != staffRoleFilter) {
        return false;
      }
      final existingRt = u['transportRoute'];
      final curRouteId = existingRt is Map
          ? existingRt['_id']?.toString()
          : existingRt?.toString();
      if (statusFilter == 'UNASSIGNED' &&
          curRouteId != null &&
          curRouteId.isNotEmpty) {
        return false;
      }
      if (statusFilter == 'THIS_ROUTE' && curRouteId != selectedRouteId) {
        return false;
      }
      if (statusFilter == 'OTHER_ROUTE' &&
          (curRouteId == null ||
              curRouteId.isEmpty ||
              curRouteId == selectedRouteId)) {
        return false;
      }
      if (q.isEmpty) return true;
      return (u['name'] ?? '').toString().toLowerCase().contains(q) ||
          (u['enrollmentNo'] ?? '').toString().toLowerCase().contains(q) ||
          (u['employeeId'] ?? '').toString().toLowerCase().contains(q) ||
          (u['phone'] ?? '').toString().contains(q) ||
          (u['transportStop']?['stopName'] ?? '')
              .toString()
              .toLowerCase()
              .contains(q);
    }).toList();

    final validRouteIds =
        routes.map((r) => (r['_id'] ?? '').toString()).toSet();
    final safeRouteId =
        validRouteIds.contains(selectedRouteId) ? selectedRouteId : '';

    final stops = _activeStops;
    final validStopNames =
        stops.map((s) => (s['stopName'] ?? '').toString()).toSet();
    final safeStopName =
        validStopNames.contains(selectedStopName) ? selectedStopName : '';

    final rt = _activeRoute;
    final int busCap =
        (rt?['vehicle'] is Map ? (rt!['vehicle']['seatingCapacity'] as num?)?.toInt() : 0) ??
            0;
    final int busOcc = (rt?['occupiedSeats'] as num?)?.toInt() ?? 0;
    int projectedNew = 0;
    for (final id in selectedIds) {
      for (final u in activeList) {
        if (u['_id']?.toString() == id) {
          final er = u['transportRoute'];
          final erId = er is Map ? er['_id']?.toString() : er?.toString();
          if (erId != selectedRouteId) projectedNew++;
          break;
        }
      }
    }
    final bool exceedsCap = busCap > 0 && (busOcc + projectedNew) > busCap;

    return Scaffold(
      backgroundColor: bgColor,
      body: Stack(
        children: [
          Column(
            children: [
              // CURVED BLUE HEADER
              Container(
                width: double.infinity,
                padding: EdgeInsets.fromLTRB(
                  18,
                  MediaQuery.of(context).padding.top + 14,
                  18,
                  22,
                ),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: isDark
                        ? const [Color(0xFF1E3A8A), Color(0xFF3B82F6)]
                        : const [Color(0xFF64B5F6), Color(0xFF42A5F5)],
                  ),
                  borderRadius: const BorderRadius.vertical(
                    bottom: Radius.circular(36),
                  ),
                ),
                child: Row(
                  children: [
                    GestureDetector(
                      onTap: () => context.pop(),
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: const Icon(Icons.arrow_back_rounded,
                            color: Colors.white, size: 21),
                      ),
                    ),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "Bulk Transport Assign",
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 19.5,
                              fontWeight: FontWeight.w900,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                          Text(
                            "Students & Staff • Multi-Select • CSV Import",
                            style: TextStyle(
                              color: Colors.white70,
                              fontSize: 10.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    GestureDetector(
                      onTap: () => _openBulkCsvSheet(
                        cardColor,
                        borderCol,
                        textPrimary,
                        textSec,
                        inputBg,
                      ),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 11, vertical: 9),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: const Row(
                          children: [
                            Icon(Icons.upload_file_rounded,
                                color: Colors.white, size: 16),
                            SizedBox(width: 4),
                            Text(
                              "CSV",
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 10.5,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 120),
                  children: [
                    // 1. TARGET ROUTE + STOP + DATE + OCCUPANCY CARD
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: cardColor,
                        borderRadius: BorderRadius.circular(22),
                        border: Border.all(color: borderCol),
                      ),
                      child: Column(
                        children: [
                          DropdownButtonFormField<String>(
                            value: safeRouteId.isEmpty ? null : safeRouteId,
                            dropdownColor: cardColor,
                            isExpanded: true,
                            decoration: InputDecoration(
                              labelText: "1. Target Bus Route",
                              filled: true,
                              fillColor: inputBg,
                              isDense: true,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(14),
                                borderSide: BorderSide(color: borderCol),
                              ),
                            ),
                            items: routes
                                .map((r) => DropdownMenuItem(
                                      value: (r['_id'] ?? '').toString(),
                                      child: Text(
                                        "${r['routeName']} (${r['occupiedSeats'] ?? 0}/${r['vehicle']?['seatingCapacity'] ?? '?'} Seats)",
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w800,
                                          color: textPrimary,
                                        ),
                                      ),
                                    ))
                                .toList(),
                            onChanged: (v) {
                              if (v == null) return;
                              setState(() {
                                selectedRouteId = v;
                                final newStops = _activeStops;
                                selectedStopName = newStops.isNotEmpty
                                    ? (newStops.first['stopName'] ?? '')
                                        .toString()
                                    : '';
                              });
                            },
                          ),
                          const SizedBox(height: 10),
                          DropdownButtonFormField<String>(
                            value: safeStopName.isEmpty ? null : safeStopName,
                            dropdownColor: cardColor,
                            isExpanded: true,
                            decoration: InputDecoration(
                              labelText: "2. Boarding Stop & Monthly Rate",
                              filled: true,
                              fillColor: inputBg,
                              isDense: true,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(14),
                                borderSide: BorderSide(color: borderCol),
                              ),
                            ),
                            items: stops
                                .map((s) => DropdownMenuItem(
                                      value: (s['stopName'] ?? '').toString(),
                                      child: Text(
                                        "${s['stopName']} — ₹${s['monthlyFee'] ?? s['monthlyPrice'] ?? 0}/mo",
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w800,
                                          color: textPrimary,
                                        ),
                                      ),
                                    ))
                                .toList(),
                            onChanged: (v) {
                              if (v != null) {
                                setState(() => selectedStopName = v);
                              }
                            },
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: OutlinedButton.icon(
                                  onPressed: () async {
                                    final p = await showDatePicker(
                                      context: context,
                                      initialDate: startDate,
                                      firstDate: DateTime(2020),
                                      lastDate: DateTime(2035),
                                    );
                                    if (p != null) {
                                      setState(() => startDate = p);
                                    }
                                  },
                                  icon: const Icon(Icons.calendar_month_rounded,
                                      size: 16),
                                  label: Text(
                                    "Join: ${DateFormat('dd MMM yyyy').format(startDate)}",
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 12, vertical: 10),
                                decoration: BoxDecoration(
                                  color: (exceedsCap
                                          ? const Color(0xFFF43F5E)
                                          : const Color(0xFF42A5F5))
                                      .withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  "Seats: ${busOcc + projectedNew}/${busCap > 0 ? busCap : '—'}",
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w900,
                                    color: exceedsCap
                                        ? const Color(0xFFF43F5E)
                                        : const Color(0xFF42A5F5),
                                  ),
                                ),
                              ),
                            ],
                          ),
                          if (exceedsCap) ...[
                            const SizedBox(height: 8),
                            const Text(
                              "Warning: Selected riders exceed bus seating capacity!",
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFFF43F5E),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),

                    const SizedBox(height: 12),

                    // 2. STUDENTS vs TEACHERS/STAFF TABS
                    Row(
                      children: [
                        Expanded(
                          child: ChoiceChip(
                            label: const Center(child: Text("Students")),
                            selected: riderTab == 'students',
                            onSelected: (_) {
                              setState(() {
                                riderTab = 'students';
                                selectedIds.clear();
                              });
                            },
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: ChoiceChip(
                            label: Center(
                              child: Text("Staff (${staffList.length})"),
                            ),
                            selected: riderTab == 'staff',
                            onSelected: (_) {
                              setState(() {
                                riderTab = 'staff';
                                selectedIds.clear();
                              });
                            },
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),

                    // CLASS PILLS OR STAFF ROLE PILLS
                    if (riderTab == 'students')
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: classes
                              .map((cls) => Padding(
                                    padding: const EdgeInsets.only(right: 6),
                                    child: ChoiceChip(
                                      label: Text("Class $cls"),
                                      selected: selectedClass == cls,
                                      onSelected: (_) {
                                        setState(() {
                                          selectedClass = cls;
                                          selectedIds.clear();
                                        });
                                        _fetchStudents(cls);
                                      },
                                    ),
                                  ))
                              .toList(),
                        ),
                      )
                    else
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            'ALL',
                            'teacher',
                            'coordinator',
                            'finance',
                            'librarian',
                            'staff'
                          ]
                              .map((r) => Padding(
                                    padding: const EdgeInsets.only(right: 6),
                                    child: ChoiceChip(
                                      label: Text(r == 'ALL'
                                          ? 'All Staff'
                                          : (_kRoleLabels[r] ?? r)),
                                      selected: staffRoleFilter == r,
                                      onSelected: (_) =>
                                          setState(() => staffRoleFilter = r),
                                    ),
                                  ))
                              .toList(),
                        ),
                      ),

                    const SizedBox(height: 8),

                    // SEARCH & QUICK MULTI-SELECT CONTROLS
                    TextField(
                      onChanged: (v) => setState(() => searchQuery = v),
                      style: TextStyle(
                        color: textPrimary,
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                      decoration: InputDecoration(
                        hintText: "Search by name, ID, phone or stop...",
                        hintStyle: TextStyle(color: textSec, fontSize: 12.5),
                        prefixIcon: Icon(Icons.search_rounded, color: textSec),
                        filled: true,
                        fillColor: cardColor,
                        isDense: true,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(16),
                          borderSide: BorderSide(color: borderCol),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(16),
                          borderSide: BorderSide(color: borderCol),
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),

                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: [
                          ActionChip(
                            label: Text(
                              filteredRoster.isNotEmpty &&
                                      filteredRoster.every((u) => selectedIds
                                          .contains(u['_id']?.toString()))
                                  ? "Unselect All"
                                  : "Select All (${filteredRoster.length})",
                              style: const TextStyle(fontSize: 11),
                            ),
                            onPressed: () {
                              setState(() {
                                final visIds = filteredRoster
                                    .map((u) => (u['_id'] ?? '').toString())
                                    .where((id) => id.isNotEmpty)
                                    .toList();
                                final allSel = visIds.isNotEmpty &&
                                    visIds.every(selectedIds.contains);
                                if (allSel) {
                                  selectedIds.clear();
                                } else {
                                  selectedIds
                                    ..clear()
                                    ..addAll(visIds);
                                }
                              });
                            },
                          ),
                          const SizedBox(width: 6),
                          ActionChip(
                            label: const Text("Unassigned Only",
                                style: TextStyle(fontSize: 11)),
                            onPressed: () {
                              setState(() {
                                selectedIds
                                  ..clear()
                                  ..addAll(filteredRoster
                                      .where((u) => u['transportRoute'] == null)
                                      .map((u) => (u['_id'] ?? '').toString())
                                      .where((id) => id.isNotEmpty));
                              });
                            },
                          ),
                          const SizedBox(width: 6),
                          ChoiceChip(
                            label: const Text("Filter: Unassigned",
                                style: TextStyle(fontSize: 11)),
                            selected: statusFilter == 'UNASSIGNED',
                            onSelected: (_) => setState(() => statusFilter =
                                statusFilter == 'UNASSIGNED'
                                    ? 'ALL'
                                    : 'UNASSIGNED'),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 10),

                    // 3. ROSTER LIST WITH CHECKBOXES
                    if (isLoadingRoster)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 48),
                        child: Center(child: CircularProgressIndicator()),
                      )
                    else if (filteredRoster.isEmpty)
                      Container(
                        padding: const EdgeInsets.all(34),
                        decoration: BoxDecoration(
                          color: cardColor,
                          borderRadius: BorderRadius.circular(22),
                          border: Border.all(color: borderCol),
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          "No matching ${riderTab == 'students' ? 'students' : 'staff'} found.",
                          style: TextStyle(
                            color: textSec,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      )
                    else
                      ...filteredRoster.map((u) {
                        final uid = (u['_id'] ?? '').toString();
                        final checked = selectedIds.contains(uid);
                        final existingRt = u['transportRoute'];
                        final curRouteId = existingRt is Map
                            ? existingRt['_id']?.toString()
                            : existingRt?.toString();
                        final curRouteName = existingRt is Map
                            ? (existingRt['routeName'] ?? 'Assigned').toString()
                            : (curRouteId != null ? 'Assigned' : '');
                        final isOnSelected = curRouteId == selectedRouteId;

                        return GestureDetector(
                          onTap: () {
                            setState(() {
                              if (checked) {
                                selectedIds.remove(uid);
                              } else {
                                selectedIds.add(uid);
                              }
                            });
                          },
                          child: Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: checked
                                  ? const Color(0xFF42A5F5)
                                      .withValues(alpha: isDark ? 0.2 : 0.1)
                                  : cardColor,
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(
                                color: checked
                                    ? const Color(0xFF42A5F5)
                                    : (isOnSelected
                                        ? const Color(0xFF10B981)
                                            .withValues(alpha: 0.5)
                                        : borderCol),
                                width: checked ? 2 : 1,
                              ),
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  checked
                                      ? Icons.check_box_rounded
                                      : Icons.check_box_outline_blank_rounded,
                                  color: checked
                                      ? const Color(0xFF42A5F5)
                                      : textSec,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (u['name'] ?? '').toString(),
                                        style: TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                      Text(
                                        riderTab == 'students'
                                            ? "${u['enrollmentNo'] ?? ''} • Class ${u['grade'] ?? ''}"
                                            : "${u['employeeId'] ?? 'STAFF'} • ${_kRoleLabels[u['role']] ?? u['role']}",
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w700,
                                          color: textSec,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      if (curRouteName.isNotEmpty)
                                        Text(
                                          "$curRouteName • ${u['transportStop']?['stopName'] ?? ''} (₹${u['transportStop']?['price'] ?? 0})",
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w800,
                                            color: isOnSelected
                                                ? const Color(0xFF10B981)
                                                : const Color(0xFFF59E0B),
                                          ),
                                        )
                                      else
                                        Text(
                                          (u['address']?['fullAddress'] ??
                                                  'Unassigned')
                                              .toString(),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            color: textSec,
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                                if (curRouteName.isNotEmpty)
                                  IconButton(
                                    onPressed: removingId == uid
                                        ? null
                                        : () => _handleRemoveOne(u),
                                    icon: const Icon(
                                      Icons.delete_outline_rounded,
                                      color: Color(0xFFF43F5E),
                                      size: 20,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        );
                      }),
                  ],
                ),
              ),
            ],
          ),

          // STICKY BULK ASSIGN ACTION BAR
          if (selectedIds.isNotEmpty)
            Positioned(
              left: 16,
              right: 16,
              bottom: 18,
              child: Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(
                  color: const Color(0xFF0F172A),
                  borderRadius: BorderRadius.circular(22),
                  boxShadow: const [
                    BoxShadow(
                      color: Colors.black38,
                      blurRadius: 18,
                      offset: Offset(0, 8),
                    ),
                  ],
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            "${selectedIds.length} Selected",
                            style: const TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w900,
                              fontSize: 14,
                            ),
                          ),
                          Text(
                            "→ ${_activeRoute?['routeName'] ?? ''} • $selectedStopName",
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white70,
                              fontSize: 10.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    ElevatedButton.icon(
                      onPressed: isSaving ? null : _handleBulkAssign,
                      icon: const Icon(Icons.check_rounded, size: 17),
                      label: Text(isSaving ? "Saving..." : "Assign Now"),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF42A5F5),
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}