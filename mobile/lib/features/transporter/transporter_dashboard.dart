import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/socket_service.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../shared/widgets/global_sidebar_wrapper.dart';

class TransporterDashboard extends ConsumerStatefulWidget {
  const TransporterDashboard({super.key});

  @override
  ConsumerState<TransporterDashboard> createState() =>
      _TransporterDashboardState();
}

class _TransporterDashboardState extends ConsumerState<TransporterDashboard> {
  final SocketService _socketService = SocketService();
  final MapController _mapController = MapController();

  bool isLoading = true;
  bool isSatellite = true;
  Timer? _autoPoll;

  List<Map<String, dynamic>> activeTrips = [];
  Map<String, Map<String, dynamic>> liveCoordsMap = {}; // vehicleId -> coords

  int totalDrivers = 0;
  int totalVehicles = 0;
  int totalRoutes = 0;
  int totalStudents = 0;
  int totalStaffRiders = 0;
  int totalCapacity = 0;
  int occupiedSeats = 0;
  int hardwareGpsCount = 0;
  List<Map<String, dynamic>> complianceAlerts = [];

  @override
  void initState() {
    super.initState();
    _initDashboard();
  }

  @override
  void dispose() {
    _autoPoll?.cancel();
    _socketService.offFleetLocationUpdate();
    super.dispose();
  }

  Future<void> _initDashboard() async {
    await _fetchLiveDashboardData();
    await _connectFleetSocket();
    _autoPoll = Timer.periodic(
      const Duration(seconds: 25),
      (_) => _fetchLiveDashboardData(silent: true),
    );
  }

  Future<void> _connectFleetSocket() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString('user');
      if (raw == null) return;
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return;
      final rawSchool = decoded['schoolId'];
      final String schoolId = rawSchool is Map
          ? (rawSchool['_id'] ?? '').toString()
          : (rawSchool ?? '').toString();
      if (schoolId.isEmpty) return;

      _socketService.initSocket();
      _socketService.joinFleetRoom(schoolId);
      _socketService.onFleetLocationUpdate((data) {
        if (!mounted) return;
        final vid = (data['vehicleId'] ?? '').toString();
        final lat = (data['latitude'] as num?)?.toDouble();
        final lng = (data['longitude'] as num?)?.toDouble();
        if (vid.isEmpty || lat == null || lng == null) return;
        final spd = data['speedKmh'] != null
            ? (data['speedKmh'] as num).toDouble()
            : ((data['speed'] as num?)?.toDouble() ?? 0.0) * 3.6;

        setState(() {
          liveCoordsMap[vid] = {
            'lat': lat,
            'lng': lng,
            'speedKmh': spd,
          };
        });
      });
    } catch (_) {}
  }

  Future<void> _fetchLiveDashboardData({bool silent = false}) async {
    if (!silent && mounted) setState(() => isLoading = true);
    try {
      final res = await Future.wait([
        ApiClient.dio.get('/transport/trips/active'),
        ApiClient.dio.get('/transport/stats'),
      ]);

      final rawTrips = (res[0].data is Map && res[0].data['trips'] is List)
          ? (res[0].data['trips'] as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];

      final stats = res[1].data is Map
          ? Map<String, dynamic>.from(res[1].data as Map)
          : <String, dynamic>{};

      final seeded = <String, Map<String, dynamic>>{};
      for (final t in rawTrips) {
        final veh = t['vehicle'] is Map ? t['vehicle'] as Map : null;
        final vid = (veh?['_id'] ?? '').toString();
        if (vid.isEmpty) continue;
        final loc = (t['lastLocation'] is Map && t['lastLocation']['lat'] != null)
            ? t['lastLocation'] as Map
            : (veh?['lastLocation'] is Map && veh!['lastLocation']['lat'] != null
                ? veh['lastLocation'] as Map
                : null);
        if (loc != null) {
          seeded[vid] = {
            'lat': (loc['lat'] as num).toDouble(),
            'lng': (loc['lng'] as num).toDouble(),
            'speedKmh': (loc['speed'] as num?)?.toDouble() ?? 0.0,
          };
        }
      }

      final rawAlerts = stats['complianceAlerts'] is List
          ? (stats['complianceAlerts'] as List)
              .whereType<Map<String, dynamic>>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];

      if (!mounted) return;
      setState(() {
        activeTrips = rawTrips;
        liveCoordsMap = {...seeded, ...liveCoordsMap};
        totalDrivers = (stats['totalDrivers'] as num?)?.toInt() ?? 0;
        totalVehicles = (stats['totalVehicles'] as num?)?.toInt() ?? 0;
        totalRoutes = (stats['totalRoutes'] as num?)?.toInt() ?? 0;
        totalStudents = (stats['totalStudents'] as num?)?.toInt() ?? 0;
        totalStaffRiders = (stats['totalStaffRiders'] as num?)?.toInt() ?? 0;
        totalCapacity = (stats['totalCapacity'] as num?)?.toInt() ?? 0;
        occupiedSeats = (stats['occupiedSeats'] as num?)?.toInt() ??
            (totalStudents + totalStaffRiders);
        hardwareGpsCount = (stats['hardwareGpsCount'] as num?)?.toInt() ?? 0;
        complianceAlerts = rawAlerts;
        isLoading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() => isLoading = false);
        if (!silent) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text("Failed to sync transport dashboard"),
              backgroundColor: Colors.redAccent,
            ),
          );
        }
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    const Color accent = Color(0xFF42A5F5);
    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color cardColor = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color borderCol =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final Color textSec =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    if (isLoading) {
      return SizedBox(
        height: MediaQuery.of(context).size.height * 0.7,
        child: const CustomLoader(),
      );
    }

    final int seatPct = totalCapacity > 0
        ? ((occupiedSeats / totalCapacity) * 100).round().clamp(0, 100)
        : 0;

    final List<Map<String, dynamic>> liveMarkers = [];
    for (final t in activeTrips) {
      final veh = t['vehicle'] is Map ? t['vehicle'] as Map : null;
      final vid = (veh?['_id'] ?? '').toString();
      final coords = liveCoordsMap[vid];
      if (vid.isNotEmpty && coords != null) {
        liveMarkers.add({
          'trip': t,
          'vid': vid,
          'busNo': (veh?['vehicleNumber'] ?? 'BUS').toString(),
          'lat': coords['lat'] as double,
          'lng': coords['lng'] as double,
          'speedKmh': coords['speedKmh'] as double,
        });
      }
    }

    final LatLng mapCenter = liveMarkers.isNotEmpty
        ? LatLng(liveMarkers.first['lat'] as double,
            liveMarkers.first['lng'] as double)
        : const LatLng(28.9931, 77.0151);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        GlobalSidebarController.handleHomeBackPress(context, isDark);
      },
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 110),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // 1. TOP 2x2 FLEET KPI GRID
            Row(
              children: [
                _buildStatCard(
                  title: "FLEET BUSES",
                  value: totalVehicles.toString().padLeft(2, '0'),
                  sub: "$totalDrivers Drivers • $hardwareGpsCount GPS",
                  icon: Icons.directions_bus_rounded,
                  color: const Color(0xFF10B981),
                  cardColor: cardColor,
                  borderCol: borderCol,
                  textPrimary: textPrimary,
                  textSec: textSec,
                ),
                const SizedBox(width: 12),
                _buildStatCard(
                  title: "ACTIVE RIDERS",
                  value: occupiedSeats.toString().padLeft(2, '0'),
                  sub: "$totalStudents Stu • $totalStaffRiders Staff",
                  icon: Icons.people_alt_rounded,
                  color: accent,
                  cardColor: cardColor,
                  borderCol: borderCol,
                  textPrimary: textPrimary,
                  textSec: textSec,
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                _buildStatCard(
                  title: "SEAT OCCUPANCY",
                  value: "$seatPct%",
                  sub: "$occupiedSeats / $totalCapacity Seats",
                  icon: Icons.event_seat_rounded,
                  color: const Color(0xFF6366F1),
                  cardColor: cardColor,
                  borderCol: borderCol,
                  textPrimary: textPrimary,
                  textSec: textSec,
                ),
                const SizedBox(width: 12),
                _buildStatCard(
                  title: "ROUTES & DOCS",
                  value: totalRoutes.toString().padLeft(2, '0'),
                  sub: complianceAlerts.isNotEmpty
                      ? "${complianceAlerts.length} Doc Alert(s)"
                      : "All Docs Valid",
                  icon: Icons.alt_route_rounded,
                  color: complianceAlerts.isNotEmpty
                      ? const Color(0xFFF43F5E)
                      : const Color(0xFFF59E0B),
                  cardColor: cardColor,
                  borderCol: borderCol,
                  textPrimary: textPrimary,
                  textSec: textSec,
                ),
              ],
            ),

            // 2. COMPLIANCE EXPIRY WARNING BANNER
            if (complianceAlerts.isNotEmpty) ...[
              const SizedBox(height: 14),
              GestureDetector(
                onTap: () => context.push('/transporter/manage'),
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF43F5E)
                        .withValues(alpha: isDark ? 0.2 : 0.1),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(
                      color: const Color(0xFFF43F5E).withValues(alpha: 0.4),
                    ),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.warning_amber_rounded,
                          color: Color(0xFFF43F5E), size: 22),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "COMPLIANCE ALERTS (${complianceAlerts.length})",
                              style: const TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFFF43F5E),
                              ),
                            ),
                            Text(
                              complianceAlerts
                                  .take(2)
                                  .map((a) =>
                                      "${a['vehicleNumber']} (${a['docName']})")
                                  .join(' • '),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: textPrimary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const Icon(Icons.chevron_right_rounded,
                          color: Color(0xFFF43F5E)),
                    ],
                  ),
                ),
              ),
            ],

            const SizedBox(height: 16),

            // 3. QUICK OPERATIONS DOCK (CLEAN 3x2 GRID)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: cardColor,
                borderRadius: BorderRadius.circular(26),
                border: Border.all(color: borderCol),
              ),
              child: GridView.count(
                crossAxisCount: 3,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 10,
                crossAxisSpacing: 10,
                childAspectRatio: 1.08,
                children: [
                  _quickTile("Manage Fleet", Icons.settings_rounded,
                      const Color(0xFF475569), () => context.push('/transporter/manage'), isDark, textPrimary),
                  _quickTile("Bulk Assign", Icons.person_add_alt_1_rounded,
                      accent, () => context.push('/transport/assign'), isDark, textPrimary),
                  _quickTile("Directory", Icons.map_rounded,
                      const Color(0xFF6366F1), () => context.push('/transport/route-students'), isDark, textPrimary),
                  _quickTile("Attendance", Icons.calendar_month_rounded,
                      const Color(0xFF10B981), () => context.push('/transport/attendance-viewer'), isDark, textPrimary),
                  _quickTile("Exemptions", Icons.money_off_rounded,
                      const Color(0xFFF43F5E), () => context.push('/transport/exemptions'), isDark, textPrimary),
                  _quickTile("My QR & Pay", Icons.qr_code_scanner_rounded,
                      const Color(0xFFF59E0B), () => context.push('/staff/my-attendance'), isDark, textPrimary),
                ],
              ),
            ),

            const SizedBox(height: 18),

            // 4. REAL LIVE MULTI-BUS FLEET RADAR MAP
            Container(
              decoration: BoxDecoration(
                color: cardColor,
                borderRadius: BorderRadius.circular(28),
                border: Border.all(color: borderCol),
              ),
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 14, 12, 12),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: const Color(0xFF10B981)
                                .withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Icon(Icons.radar_rounded,
                              color: Color(0xFF10B981), size: 18),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "LIVE FLEET RADAR",
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w900,
                                  color: textPrimary,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                              Text(
                                "${liveMarkers.length} Bus(es) broadcasting live GPS",
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w700,
                                  color: textSec,
                                ),
                              ),
                            ],
                          ),
                        ),
                        GestureDetector(
                          onTap: () =>
                              setState(() => isSatellite = !isSatellite),
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 6),
                            decoration: BoxDecoration(
                              color: accent.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Text(
                              isSatellite ? "STREET" : "SATELLITE",
                              style: const TextStyle(
                                fontSize: 9.5,
                                fontWeight: FontWeight.w900,
                                color: accent,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  ClipRRect(
                    borderRadius: const BorderRadius.vertical(
                      bottom: Radius.circular(27),
                    ),
                    child: SizedBox(
                      height: 230,
                      width: double.infinity,
                      child: Stack(
                        children: [
                          FlutterMap(
                            mapController: _mapController,
                            options: MapOptions(
                              initialCenter: mapCenter,
                              initialZoom: liveMarkers.isNotEmpty ? 14 : 11,
                              maxZoom: 22,
                            ),
                            children: [
                              TileLayer(
                                urlTemplate: isSatellite
                                    ? 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'
                                    : 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
                                userAgentPackageName:
                                    'com.soleristicai.eduflowai',
                                maxZoom: 22,
                                maxNativeZoom: 20,
                              ),
                              MarkerLayer(
                                markers: liveMarkers.map((m) {
                                  return Marker(
                                    point: LatLng(m['lat'] as double,
                                        m['lng'] as double),
                                    width: 96,
                                    height: 58,
                                    child: GestureDetector(
                                      onTap: () {
                                        context.push(
                                          '/transport/live-tracking',
                                          extra: {
                                            'vehicleId': m['vid'],
                                            'vehicleNumber': m['busNo'],
                                          },
                                        );
                                      },
                                      child: Column(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 7, vertical: 2),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF10B981),
                                              borderRadius:
                                                  BorderRadius.circular(10),
                                              border: Border.all(
                                                  color: Colors.white,
                                                  width: 1.5),
                                            ),
                                            child: Text(
                                              m['busNo'].toString(),
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                color: Colors.white,
                                                fontSize: 8.5,
                                                fontWeight: FontWeight.w900,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Container(
                                            padding: const EdgeInsets.all(6),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF1E6FD9),
                                              shape: BoxShape.circle,
                                              border: Border.all(
                                                  color: Colors.white,
                                                  width: 2),
                                            ),
                                            child: const Icon(
                                              Icons.directions_bus_rounded,
                                              color: Colors.white,
                                              size: 14,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  );
                                }).toList(),
                              ),
                            ],
                          ),
                          if (liveMarkers.isEmpty)
                            Positioned(
                              bottom: 12,
                              left: 14,
                              right: 14,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 12, vertical: 8),
                                decoration: BoxDecoration(
                                  color: Colors.black.withValues(alpha: 0.72),
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: const Text(
                                  "Waiting for active bus GPS pings...",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 22),

            // 5. ACTIVE TRIPS LIST
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  "ACTIVE TRIPS (${activeTrips.length})",
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w900,
                    color: textSec,
                    letterSpacing: 1.4,
                  ),
                ),
                GestureDetector(
                  onTap: () => _fetchLiveDashboardData(),
                  child: Icon(Icons.refresh_rounded, color: textSec, size: 20),
                ),
              ],
            ),
            const SizedBox(height: 12),

            if (activeTrips.isEmpty)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(vertical: 34),
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: borderCol),
                ),
                child: Column(
                  children: [
                    Icon(Icons.local_parking_rounded,
                        size: 38, color: textSec.withValues(alpha: 0.45)),
                    const SizedBox(height: 8),
                    Text(
                      "All buses are currently parked.",
                      style: TextStyle(
                        color: textSec,
                        fontWeight: FontWeight.w700,
                        fontSize: 12.5,
                      ),
                    ),
                  ],
                ),
              )
            else
              ...activeTrips.map((trip) {
                final veh = trip['vehicle'] is Map ? trip['vehicle'] as Map : null;
                final rt = trip['route'] is Map ? trip['route'] as Map : null;
                final drv = trip['driver'] is Map ? trip['driver'] as Map : null;
                if (veh == null || rt == null) return const SizedBox.shrink();

                final vid = (veh['_id'] ?? '').toString();
                final busNo = (veh['vehicleNumber'] ?? 'Bus').toString();
                final routeName = (rt['routeName'] ?? 'Route').toString();
                final tType = (trip['tripType'] ?? '').toString();
                final isHw = veh['trackingMode'] == 'HARDWARE_GPS';
                final live = liveCoordsMap[vid];
                final drvPhone = (drv?['phone'] ?? '').toString();

                return GestureDetector(
                  onTap: () {
                    context.push('/transport/live-tracking', extra: {
                      'vehicleId': vid,
                      'vehicleNumber': busNo,
                    });
                  },
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(15),
                    decoration: BoxDecoration(
                      color: cardColor,
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(color: borderCol),
                    ),
                    child: Column(
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(11),
                              decoration: BoxDecoration(
                                color: const Color(0xFF10B981)
                                    .withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(15),
                              ),
                              child: const Icon(Icons.directions_bus_rounded,
                                  color: Color(0xFF10B981)),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Wrap(
                                    spacing: 6,
                                    crossAxisAlignment:
                                        WrapCrossAlignment.center,
                                    children: [
                                      Text(
                                        busNo,
                                        style: TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 7, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF10B981)
                                              .withValues(alpha: 0.15),
                                          borderRadius:
                                              BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          tType,
                                          style: const TextStyle(
                                            fontSize: 9,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF10B981),
                                          ),
                                        ),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 7, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: (isHw
                                                  ? const Color(0xFF7C3AED)
                                                  : accent)
                                              .withValues(alpha: 0.15),
                                          borderRadius:
                                              BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          isHw ? "GPS BOX" : "PHONE",
                                          style: TextStyle(
                                            fontSize: 8.5,
                                            fontWeight: FontWeight.w900,
                                            color: isHw
                                                ? const Color(0xFF7C3AED)
                                                : accent,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    "$routeName • ${live != null ? '${(live['speedKmh'] as double).toStringAsFixed(0)} km/h' : 'Connecting...'}",
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                      color: textSec,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            if (drvPhone.isNotEmpty)
                              IconButton(
                                onPressed: () async {
                                  final uri = Uri.parse('tel:$drvPhone');
                                  if (await canLaunchUrl(uri)) {
                                    await launchUrl(uri);
                                  }
                                },
                                icon: const Icon(Icons.phone_rounded,
                                    color: Color(0xFF10B981), size: 20),
                              ),
                            const Icon(Icons.gps_fixed_rounded,
                                color: accent, size: 20),
                          ],
                        ),
                      ],
                    ),
                  ).animate().fadeIn().slideX(begin: 0.04),
                );
              }),
          ],
        ),
      ),
    );
  }

  Widget _quickTile(String label, IconData icon, Color color,
      VoidCallback onTap, bool isDark, Color textPrimary) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: color.withValues(alpha: isDark ? 0.16 : 0.08),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: color.withValues(alpha: 0.25)),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: color, size: 22),
            const SizedBox(height: 6),
            Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w900,
                color: textPrimary,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStatCard({
    required String title,
    required String value,
    required String sub,
    required IconData icon,
    required Color color,
    required Color cardColor,
    required Color borderCol,
    required Color textPrimary,
    required Color textSec,
  }) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: cardColor,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: borderCol),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w900,
                    color: textSec,
                    letterSpacing: 0.6,
                  ),
                ),
                Container(
                  padding: const EdgeInsets.all(7),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.14),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(icon, color: color, size: 17),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              value,
              style: TextStyle(
                fontSize: 23,
                fontWeight: FontWeight.w900,
                color: textPrimary,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              sub,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w700,
                color: textSec,
              ),
            ),
          ],
        ),
      ),
    );
  }
}