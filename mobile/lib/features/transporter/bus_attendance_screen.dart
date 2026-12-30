import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class BusAttendanceScreen extends ConsumerStatefulWidget {
  final Map<String, dynamic> extraData;

  const BusAttendanceScreen({super.key, required this.extraData});

  @override
  ConsumerState<BusAttendanceScreen> createState() =>
      _BusAttendanceScreenState();
}

class _BusAttendanceScreenState extends ConsumerState<BusAttendanceScreen> {
  bool isLoading = true;
  List<Map<String, dynamic>> groupedStops = [];
  Map<String, String> attendanceState = {};
  Map<String, bool> savingStops = {};
  final Set<String> completedStops = {};

  late String routeId;
  late String tripId;
  late String tripType;

  @override
  void initState() {
    super.initState();
    routeId = (widget.extraData['routeId'] ?? '').toString();
    tripId = (widget.extraData['tripId'] ?? '').toString();
    tripType = (widget.extraData['tripType'] ?? 'MORNING').toString();
    _fetchBoardingList();
  }

  Future<void> _fetchBoardingList() async {
    try {
      final res = await ApiClient.dio.get(
        '/transport/driver/attendance-list/$routeId',
        queryParameters: {'tripType': tripType},
      );

      if (!mounted) return;
      final raw = res.data is Map && res.data['groupedData'] is List
          ? (res.data['groupedData'] as List)
              .whereType<Map<String, dynamic>>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];

      setState(() {
        groupedStops = raw;
        for (final stop in groupedStops) {
          final stopName = (stop['stopName'] ?? '').toString();
          final riders = stop['students'] is List ? stop['students'] as List : [];
          if (stop['isSavedToday'] == true) {
            completedStops.add(stopName);
            final saved =
                stop['savedRecords'] is List ? stop['savedRecords'] as List : [];
            for (final rec in saved) {
              if (rec is Map && rec['studentId'] != null) {
                attendanceState[rec['studentId'].toString()] =
                    (rec['status'] ?? 'Present').toString();
              }
            }
          }
          for (final r in riders) {
            if (r is Map && r['_id'] != null) {
              attendanceState[r['_id'].toString()] ??= 'Present';
            }
          }
        }
        isLoading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() => isLoading = false);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text("Failed to load boarding roster!")),
        );
      }
    }
  }

  Future<void> _saveStopAttendance(
      String stopName, List<dynamic> riders) async {
    if (riders.isEmpty) return;

    setState(() => savingStops[stopName] = true);

    final records = riders
        .whereType()
        .map((s) => {
              'studentId': s['_id'].toString(),
              'status': attendanceState[s['_id'].toString()] ?? 'Present',
            })
        .toList();

    try {
      await ApiClient.dio.post('/transport/driver/save-attendance', data: {
        'tripId': tripId,
        'routeId': routeId,
        'tripType': tripType,
        'stopName': stopName,
        'records': records,
      });

      if (mounted) {
        setState(() => completedStops.add(stopName));
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: Colors.green,
            content: Text(
              "Saved & ${tripType == 'MORNING' ? 'Picked-Up' : 'Dropped'} alerts sent for $stopName!",
            ),
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            backgroundColor: Colors.red,
            content: Text("Failed to save stop attendance!"),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => savingStops[stopName] = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color borderCol =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final Color textSec =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    if (isLoading) {
      return Scaffold(backgroundColor: bgColor, body: const CustomLoader());
    }

    final bool isMorning = tripType == 'MORNING';

    return Scaffold(
      backgroundColor: bgColor,
      body: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: Container(
              padding: const EdgeInsets.fromLTRB(20, 56, 20, 32),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: isMorning
                      ? const [Color(0xFFF59E0B), Color(0xFFD97706)]
                      : const [Color(0xFF6366F1), Color(0xFF4F46E5)],
                ),
                borderRadius: const BorderRadius.only(
                  bottomLeft: Radius.circular(36),
                  bottomRight: Radius.circular(36),
                ),
              ),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () => context.pop(),
                    child: Container(
                      padding: const EdgeInsets.all(11),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.2),
                        borderRadius: BorderRadius.circular(15),
                      ),
                      child: const Icon(Icons.arrow_back, color: Colors.white),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          isMorning ? "Morning Pickups" : "Evening Drops",
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 22,
                            fontWeight: FontWeight.w900,
                            fontStyle: FontStyle.italic,
                          ),
                        ),
                        Text(
                          "${DateFormat('dd MMM yyyy').format(DateTime.now()).toUpperCase()} • AUTO-ALERTS ACTIVE",
                          style: const TextStyle(
                            color: Colors.white70,
                            fontSize: 10,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 1.2,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.all(18),
            sliver: SliverList(
              delegate: SliverChildBuilderDelegate(
                (context, index) {
                  final stop = groupedStops[index];
                  final stopName = (stop['stopName'] ?? '').toString();
                  final riders =
                      stop['students'] is List ? stop['students'] as List : [];
                  final isSaving = savingStops[stopName] ?? false;
                  final isDone = completedStops.contains(stopName);

                  return Container(
                    margin: const EdgeInsets.only(bottom: 18),
                    decoration: BoxDecoration(
                      color: cardColor,
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(
                        color: isDone ? Colors.green : borderCol,
                        width: isDone ? 2 : 1,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(15),
                          decoration: BoxDecoration(
                            color: isDone
                                ? Colors.green.withValues(alpha: 0.1)
                                : (isDark
                                    ? const Color(0xFF0F172A)
                                    : const Color(0xFFF8FAFC)),
                            borderRadius: const BorderRadius.vertical(
                              top: Radius.circular(22),
                            ),
                          ),
                          child: Row(
                            children: [
                              Icon(
                                Icons.location_on,
                                color: isDone
                                    ? Colors.green
                                    : const Color(0xFF42A5F5),
                                size: 22,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      stopName,
                                      style: TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w900,
                                        color: textPrimary,
                                      ),
                                    ),
                                    Text(
                                      "Time: ${isMorning ? (stop['pickupTime'] ?? '--') : (stop['dropTime'] ?? '--')} • ${riders.length} Riders",
                                      style: TextStyle(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.bold,
                                        color: textSec,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (isDone)
                                const Icon(Icons.check_circle,
                                    color: Colors.green),
                            ],
                          ),
                        ),
                        if (riders.isEmpty)
                          Padding(
                            padding: const EdgeInsets.all(18),
                            child: Center(
                              child: Text(
                                "No students or staff assigned to this stop",
                                style: TextStyle(
                                  color: textSec,
                                  fontSize: 12,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                            ),
                          )
                        else
                          Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              children: riders.whereType().map((rider) {
                                final rId = rider['_id'].toString();
                                final status =
                                    attendanceState[rId] ?? 'Present';
                                final bool isStu = rider['role'] == 'student';
                                final String phone =
                                    (rider['phone'] ?? '').toString();

                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 10),
                                  child: Row(
                                    children: [
                                      CircleAvatar(
                                        radius: 19,
                                        backgroundImage: NetworkImage(
                                          (rider['avatar'] ??
                                                  'https://cdn-icons-png.flaticon.com/512/149/149071.png')
                                              .toString(),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              (rider['name'] ?? '').toString(),
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                fontSize: 13.5,
                                                fontWeight: FontWeight.w900,
                                                color: textPrimary,
                                              ),
                                            ),
                                            Text(
                                              isStu
                                                  ? "Class ${rider['grade'] ?? ''} • ${rider['enrollmentNo'] ?? ''}"
                                                  : "${(rider['role'] ?? 'STAFF').toString().toUpperCase()} • ${rider['employeeId'] ?? ''}",
                                              style: TextStyle(
                                                fontSize: 10,
                                                fontWeight: FontWeight.bold,
                                                color: isStu
                                                    ? textSec
                                                    : const Color(0xFF42A5F5),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      if (phone.isNotEmpty)
                                        IconButton(
                                          onPressed: () async {
                                            final uri = Uri.parse('tel:$phone');
                                            if (await canLaunchUrl(uri)) {
                                              await launchUrl(uri);
                                            }
                                          },
                                          icon: const Icon(Icons.phone_rounded,
                                              size: 18,
                                              color: Color(0xFF42A5F5)),
                                          padding: EdgeInsets.zero,
                                          constraints: const BoxConstraints(
                                              minWidth: 32, minHeight: 32),
                                        ),
                                      Row(
                                        children: [
                                          GestureDetector(
                                            onTap: () => setState(() =>
                                                attendanceState[rId] =
                                                    'Present'),
                                            child: Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 11,
                                                      vertical: 8),
                                              decoration: BoxDecoration(
                                                color: status == 'Present'
                                                    ? Colors.green
                                                    : (isDark
                                                        ? const Color(
                                                            0xFF0F172A)
                                                        : const Color(
                                                            0xFFF1F5F9)),
                                                borderRadius:
                                                    const BorderRadius
                                                        .horizontal(
                                                        left: Radius.circular(
                                                            11)),
                                              ),
                                              child: Text(
                                                isMorning ? "PICK" : "DROP",
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w900,
                                                  color: status == 'Present'
                                                      ? Colors.white
                                                      : textSec,
                                                ),
                                              ),
                                            ),
                                          ),
                                          GestureDetector(
                                            onTap: () => setState(() =>
                                                attendanceState[rId] =
                                                    'Absent'),
                                            child: Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 11,
                                                      vertical: 8),
                                              decoration: BoxDecoration(
                                                color: status == 'Absent'
                                                    ? Colors.redAccent
                                                    : (isDark
                                                        ? const Color(
                                                            0xFF0F172A)
                                                        : const Color(
                                                            0xFFF1F5F9)),
                                                borderRadius:
                                                    const BorderRadius
                                                        .horizontal(
                                                        right: Radius.circular(
                                                            11)),
                                              ),
                                              child: Text(
                                                "ABS",
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w900,
                                                  color: status == 'Absent'
                                                      ? Colors.white
                                                      : textSec,
                                                ),
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                );
                              }).toList(),
                            ),
                          ),
                        if (riders.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
                            child: ElevatedButton(
                              onPressed: isSaving
                                  ? null
                                  : () => _saveStopAttendance(stopName, riders),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: isDone
                                    ? Colors.green
                                    : const Color(0xFF42A5F5),
                                minimumSize: const Size(double.infinity, 48),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(15),
                                ),
                              ),
                              child: isSaving
                                  ? const SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                        color: Colors.white,
                                        strokeWidth: 2,
                                      ),
                                    )
                                  : Text(
                                      isDone
                                          ? "SAVED & ALERTS SENT ✓"
                                          : "SAVE STOP & SEND ALERTS",
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontWeight: FontWeight.w900,
                                        fontSize: 11.5,
                                        letterSpacing: 0.8,
                                      ),
                                    ),
                            ),
                          ),
                      ],
                    ),
                  ).animate().fadeIn().slideX(
                        begin: 0.04,
                        delay: Duration(milliseconds: index * 70),
                      );
                },
                childCount: groupedStops.length,
              ),
            ),
          ),
        ],
      ),
    );
  }
}