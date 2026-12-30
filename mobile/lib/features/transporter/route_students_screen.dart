import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class RouteStudentsScreen extends ConsumerStatefulWidget {
  const RouteStudentsScreen({super.key});

  @override
  ConsumerState<RouteStudentsScreen> createState() =>
      _RouteStudentsScreenState();
}

class _RouteStudentsScreenState extends ConsumerState<RouteStudentsScreen> {
  List<Map<String, dynamic>> routes = [];
  List<Map<String, dynamic>> riders = [];
  Map<String, dynamic>? selectedRoute;
  String searchQuery = '';
  String roleFilter = 'ALL'; // ALL | student | staff
  String stopFilter = 'ALL';
  bool isLoading = false;

  @override
  void initState() {
    super.initState();
    _fetchRoutes();
  }

  Future<void> _fetchRoutes() async {
    try {
      final res = await ApiClient.dio.get('/transport/routes');
      if (mounted && res.data is List) {
        setState(() {
          routes = (res.data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _fetchRidersForRoute(Map<String, dynamic> route) async {
    setState(() {
      selectedRoute = route;
      searchQuery = '';
      roleFilter = 'ALL';
      stopFilter = 'ALL';
      isLoading = true;
    });
    try {
      final res = await ApiClient.dio
          .get('/transport/routes/${route['_id']}/students?includeStaff=true');
      if (mounted && res.data is List) {
        setState(() {
          riders = (res.data as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
        });
      }
    } catch (_) {
      if (mounted) setState(() => riders = []);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  Future<void> _removeRider(Map<String, dynamic> r) async {
    try {
      await ApiClient.dio.put('/transport/remove-student/${r['_id']}');
      if (mounted) {
        setState(() => riders.removeWhere((x) => x['_id'] == r['_id']));
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: Colors.green,
            content: Text("Removed ${r['name']} from bus route"),
          ),
        );
      }
      _fetchRoutes();
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final Color textSec =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final q = searchQuery.toLowerCase().trim();
    final filteredRoutes = routes
        .where((r) => (r['routeName'] ?? '').toString().toLowerCase().contains(q))
        .toList();

    final filteredRiders = riders.where((r) {
      if (roleFilter == 'student' && r['role'] != 'student') return false;
      if (roleFilter == 'staff' && r['role'] == 'student') return false;
      if (stopFilter != 'ALL' &&
          (r['transportStop']?['stopName'] ?? '').toString() != stopFilter) {
        return false;
      }
      if (q.isEmpty) return true;
      return (r['name'] ?? '').toString().toLowerCase().contains(q) ||
          (r['enrollmentNo'] ?? '').toString().toLowerCase().contains(q) ||
          (r['employeeId'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    final routeStops = selectedRoute?['stops'] is List
        ? (selectedRoute!['stops'] as List)
            .whereType()
            .map((e) => (e['stopName'] ?? '').toString())
            .where((s) => s.isNotEmpty)
            .toList()
        : <String>[];

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (selectedRoute != null) {
          setState(() => selectedRoute = null);
        } else {
          context.pop();
        }
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: Container(
                padding: EdgeInsets.fromLTRB(
                  18,
                  MediaQuery.of(context).padding.top + 16,
                  18,
                  28,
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
                      onTap: () {
                        if (selectedRoute != null) {
                          setState(() => selectedRoute = null);
                        } else {
                          context.pop();
                        }
                      },
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: const Icon(Icons.arrow_back_rounded,
                            color: Colors.white),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            selectedRoute == null
                                ? "Route Directory"
                                : (selectedRoute!['routeName'] ?? 'Route')
                                    .toString(),
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 20,
                              fontWeight: FontWeight.w900,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                          Text(
                            selectedRoute == null
                                ? "STUDENTS & STAFF BOARDING LIST"
                                : "${riders.length} RIDERS ASSIGNED",
                            style: const TextStyle(
                              color: Colors.white70,
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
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
              padding: const EdgeInsets.all(16),
              sliver: SliverList(
                delegate: SliverChildListDelegate([
                  TextField(
                    onChanged: (val) => setState(() => searchQuery = val),
                    style: TextStyle(
                        color: textPrimary, fontWeight: FontWeight.w700),
                    decoration: InputDecoration(
                      hintText: selectedRoute == null
                          ? 'Search routes...'
                          : 'Search student or staff...',
                      hintStyle: TextStyle(color: textSec),
                      prefixIcon: Icon(Icons.search_rounded, color: textSec),
                      filled: true,
                      fillColor: cardColor,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(18),
                        borderSide: BorderSide(color: cardBorder),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(18),
                        borderSide: BorderSide(color: cardBorder),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (selectedRoute == null)
                    ...filteredRoutes.map((route) {
                      final cap =
                          (route['vehicle']?['seatingCapacity'] as num?)
                                  ?.toInt() ??
                              0;
                      final occ = (route['occupiedSeats'] as num?)?.toInt() ?? 0;
                      return GestureDetector(
                        onTap: () => _fetchRidersForRoute(route),
                        child: Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(15),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: cardBorder),
                          ),
                          child: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(11),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF42A5F5)
                                      .withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: const Icon(Icons.map_rounded,
                                    color: Color(0xFF42A5F5)),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      (route['routeName'] ?? '').toString(),
                                      style: TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w900,
                                        color: textPrimary,
                                      ),
                                    ),
                                    Text(
                                      "${route['vehicle']?['vehicleNumber'] ?? 'No Bus'} • Seats $occ${cap > 0 ? '/$cap' : ''}",
                                      style: TextStyle(
                                        fontSize: 11,
                                        color: textSec,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Icon(Icons.chevron_right_rounded, color: textSec),
                            ],
                          ),
                        ),
                      );
                    })
                  else ...[
                    Row(
                      children: ['ALL', 'student', 'staff'].map((rf) {
                        return Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(
                            label: Text(rf == 'ALL'
                                ? 'All'
                                : rf == 'student'
                                    ? 'Students'
                                    : 'Staff'),
                            selected: roleFilter == rf,
                            onSelected: (_) => setState(() => roleFilter = rf),
                          ),
                        );
                      }).toList(),
                    ),
                    if (routeStops.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: ['ALL', ...routeStops].map((st) {
                            return Padding(
                              padding: const EdgeInsets.only(right: 6),
                              child: ChoiceChip(
                                label: Text(st == 'ALL' ? 'All Stops' : st,
                                    style: const TextStyle(fontSize: 11)),
                                selected: stopFilter == st,
                                onSelected: (_) =>
                                    setState(() => stopFilter = st),
                              ),
                            );
                          }).toList(),
                        ),
                      ),
                    ],
                    const SizedBox(height: 12),
                    if (isLoading)
                      const Padding(
                        padding: EdgeInsets.all(40),
                        child: CustomLoader(),
                      )
                    else if (filteredRiders.isEmpty)
                      Center(
                        child: Padding(
                          padding: const EdgeInsets.all(40),
                          child: Text(
                            "No students or staff found.",
                            style: TextStyle(color: textSec),
                          ),
                        ),
                      )
                    else
                      ...filteredRiders.map((rider) {
                        final isStu = rider['role'] == 'student';
                        final phone = (rider['phone'] ?? '').toString();
                        return GestureDetector(
                          onTap: () => _showRiderModal(
                              rider, isDark, cardColor, textPrimary, textSec),
                          child: Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(color: cardBorder),
                            ),
                            child: Row(
                              children: [
                                CircleAvatar(
                                  radius: 22,
                                  backgroundImage: NetworkImage(
                                    (rider['avatar'] ??
                                            'https://cdn-icons-png.flaticon.com/512/149/149071.png')
                                        .toString(),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (rider['name'] ?? '').toString(),
                                        style: TextStyle(
                                          fontSize: 14.5,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                      Text(
                                        isStu
                                            ? "Class ${rider['grade'] ?? ''} • ${rider['enrollmentNo'] ?? ''}"
                                            : "${(rider['role'] ?? 'STAFF').toString().toUpperCase()} • ${rider['employeeId'] ?? ''}",
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w800,
                                          color: isStu
                                              ? const Color(0xFF42A5F5)
                                              : const Color(0xFF6366F1),
                                        ),
                                      ),
                                      const SizedBox(height: 3),
                                      Text(
                                        "${rider['transportStop']?['stopName'] ?? 'N/A'} • ₹${rider['transportStop']?['price'] ?? 0}/mo",
                                        style: const TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w800,
                                          color: Color(0xFF10B981),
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
                                        color: Color(0xFF10B981), size: 19),
                                  ),
                                IconButton(
                                  onPressed: () => _removeRider(rider),
                                  icon: const Icon(Icons.delete_outline_rounded,
                                      color: Color(0xFFF43F5E), size: 19),
                                ),
                              ],
                            ),
                          ),
                        );
                      }),
                  ],
                  const SizedBox(height: 60),
                ]),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showRiderModal(Map<String, dynamic> r, bool isDark, Color cardColor,
      Color textPrimary, Color textSec) {
    final bool isStu = r['role'] == 'student';
    showModalBottomSheet(
      context: context,
      backgroundColor: cardColor,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (_) => Padding(
        padding: const EdgeInsets.all(22),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircleAvatar(
              radius: 36,
              backgroundImage: NetworkImage(
                (r['avatar'] ??
                        'https://cdn-icons-png.flaticon.com/512/149/149071.png')
                    .toString(),
              ),
            ),
            const SizedBox(height: 10),
            Text(
              (r['name'] ?? '').toString(),
              style: TextStyle(
                fontSize: 19,
                fontWeight: FontWeight.w900,
                color: textPrimary,
              ),
            ),
            Text(
              isStu
                  ? "Class ${r['grade'] ?? ''} • ${r['enrollmentNo'] ?? ''}"
                  : "${(r['role'] ?? 'STAFF').toString().toUpperCase()} • ${r['employeeId'] ?? ''}",
              style: TextStyle(fontSize: 11, color: textSec),
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: isDark
                    ? const Color(0xFF0F172A)
                    : const Color(0xFFF8FAFC),
                borderRadius: BorderRadius.circular(18),
              ),
              child: Column(
                children: [
                  ListTile(
                    dense: true,
                    leading: const Icon(Icons.location_on, color: Colors.green),
                    title: Text("Stop",
                        style: TextStyle(fontSize: 10, color: textSec)),
                    subtitle: Text(
                      "${r['transportStop']?['stopName'] ?? 'N/A'} (₹${r['transportStop']?['price'] ?? 0}/mo)",
                      style: TextStyle(
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                    ),
                  ),
                  ListTile(
                    dense: true,
                    leading: const Icon(Icons.phone, color: Color(0xFF42A5F5)),
                    title: Text("Phone",
                        style: TextStyle(fontSize: 10, color: textSec)),
                    subtitle: Text(
                      (r['phone'] ?? 'N/A').toString(),
                      style: TextStyle(
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                    ),
                  ),
                  ListTile(
                    dense: true,
                    leading: const Icon(Icons.home, color: Colors.purple),
                    title: Text("Address",
                        style: TextStyle(fontSize: 10, color: textSec)),
                    subtitle: Text(
                      (r['address']?['fullAddress'] ?? 'Not registered')
                          .toString(),
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: textPrimary,
                      ),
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