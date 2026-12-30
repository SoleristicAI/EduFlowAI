import 'dart:convert';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:latlong2/latlong.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/socket_service.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

double _haversineMeters(double lat1, double lon1, double lat2, double lon2) {
  const double r = 6371000;
  double toRad(double deg) => deg * math.pi / 180.0;
  final dLat = toRad(lat2 - lat1);
  final dLon = toRad(lon2 - lon1);
  final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
      math.cos(toRad(lat1)) *
          math.cos(toRad(lat2)) *
          math.sin(dLon / 2) *
          math.sin(dLon / 2);
  return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a));
}

class StudentTransportScreen extends ConsumerStatefulWidget {
  const StudentTransportScreen({super.key});

  @override
  ConsumerState<StudentTransportScreen> createState() =>
      _StudentTransportScreenState();
}

class _StudentTransportScreenState
    extends ConsumerState<StudentTransportScreen> {
  int activeTab = 0; // 0 = LIVE BUS, 1 = BOARDING ATTENDANCE
  bool isLoading = true;
  bool isSatellite = true;
  bool isMapFullscreen = false;

  String _myUserId = '';
  Map<String, dynamic>? busData;
  List<Map<String, dynamic>> todayAlerts = [];
  Map<String, dynamic>? attendanceData;
  DateTime currentMonth = DateTime.now();

  double? currentLat;
  double? currentLng;
  double speedKmh = 0.0;

  final SocketService _socketService = SocketService();
  final MapController _mapController = MapController();

  @override
  void initState() {
    super.initState();
    _initPortal();
  }

  @override
  void dispose() {
    _socketService.offReceiveLocation();
    _socketService.offTransportAlert();
    super.dispose();
  }

  Future<void> _initPortal() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('user');
    if (raw != null) {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        _myUserId = (decoded['_id'] ?? decoded['id'] ?? '').toString();
      }
    }
    await _fetchBusDetails();
  }

  Future<void> _fetchBusDetails() async {
    try {
      final res = await ApiClient.dio.get('/transport/my-bus');
      if (!mounted) return;
      final data = res.data is Map
          ? Map<String, dynamic>.from(res.data as Map)
          : null;

      double? seedLat;
      double? seedLng;
      double seedSpeed = 0;

      final activeLoc = data?['activeTrip']?['lastLocation'];
      final vehLoc = data?['vehicle']?['lastLocation'];
      final bestLoc = (activeLoc is Map && activeLoc['lat'] != null)
          ? activeLoc
          : (vehLoc is Map && vehLoc['lat'] != null ? vehLoc : null);

      if (bestLoc != null) {
        seedLat = (bestLoc['lat'] as num?)?.toDouble();
        seedLng = (bestLoc['lng'] as num?)?.toDouble();
        seedSpeed = (bestLoc['speed'] as num?)?.toDouble() ?? 0.0;
      }

      final rawAlerts = data?['todayAlerts'] is List
          ? (data!['todayAlerts'] as List)
              .whereType()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : <Map<String, dynamic>>[];

      setState(() {
        busData = data;
        todayAlerts = rawAlerts;
        if (seedLat != null && seedLng != null) {
          currentLat = seedLat;
          currentLng = seedLng;
          speedKmh = seedSpeed;
        }
        isLoading = false;
      });

     ApiClient.dio.put('/transport/my-alerts/read').then((_) {}, onError: (_) {});
      _startLiveTracking();
    } catch (_) {
      if (mounted) {
        setState(() {
          busData = null;
          isLoading = false;
        });
      }
    }
  }

  void _startLiveTracking() {
    final vehicleId = busData?['vehicle']?['_id']?.toString() ?? '';
    if (vehicleId.isEmpty) return;

    _socketService.initSocket();
    _socketService.joinBusRoom(vehicleId);
    if (_myUserId.isNotEmpty) {
      _socketService.joinUserRoom(_myUserId);
    }

    _socketService.onReceiveLocation((data) {
      if (!mounted) return;
      final lat = (data['latitude'] as num?)?.toDouble();
      final lng = (data['longitude'] as num?)?.toDouble();
      final spd = data['speedKmh'] != null
          ? (data['speedKmh'] as num).toDouble()
          : ((data['speed'] as num?)?.toDouble() ?? 0.0) * 3.6;

      if (lat != null && lng != null) {
        setState(() {
          currentLat = lat;
          currentLng = lng;
          speedKmh = spd;
        });
        try {
          _mapController.move(
            LatLng(lat, lng),
            _mapController.camera.zoom > 15 ? _mapController.camera.zoom : 16,
          );
        } catch (_) {}
      }
    });

    _socketService.onTransportAlert((alert) {
      if (!mounted) return;
      setState(() {
        todayAlerts.removeWhere((a) => a['_id'] == alert['_id']);
        todayAlerts.insert(0, alert);
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          backgroundColor: const Color(0xFF10B981),
          content: Text(
            "${alert['title'] ?? 'Bus Alert'}: ${alert['message'] ?? ''}",
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
        ),
      );
    });
  }

  Future<void> _fetchAttendance() async {
    try {
      final monthStr = DateFormat('yyyy-MM').format(currentMonth);
      final res =
          await ApiClient.dio.get('/transport/my-attendance?month=$monthStr');
      if (mounted) {
        setState(() => attendanceData = res.data is Map
            ? Map<String, dynamic>.from(res.data as Map)
            : {});
      }
    } catch (_) {}
  }

  void _changeMonth(int offset) {
    setState(() {
      currentMonth = DateTime(currentMonth.year, currentMonth.month + offset, 1);
      attendanceData = null;
    });
    _fetchAttendance();
  }

  String? _getStatusForDate(int day) {
    final hist = attendanceData?['history'];
    if (hist is! List) return null;
    final dateStr = DateFormat('yyyy-MM-dd')
        .format(DateTime(currentMonth.year, currentMonth.month, day));
    final logs = hist
        .whereType()
        .where((l) => l['date']?.toString() == dateStr)
        .toList();
    if (logs.isEmpty) return null;
    for (final l in logs) {
      if (l['tripType'] == 'MORNING') return l['status']?.toString();
    }
    return logs.first['status']?.toString();
  }

  void _handleBack() {
    if (isMapFullscreen) {
      setState(() => isMapFullscreen = false);
    } else {
      context.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (isLoading) return const CustomLoader();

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

    final String myStopName =
        (busData?['stop']?['stopName'] ?? '').toString();
    final List<Map<String, dynamic>> stops = busData?['stops'] is List
        ? (busData!['stops'] as List)
            .whereType()
            .map((e) => Map<String, dynamic>.from(e))
            .toList()
        : [];
    final List<Map<String, dynamic>> pinnedStops = stops
        .where((s) =>
            s['location'] is Map &&
            s['location']['lat'] is num &&
            s['location']['lng'] is num)
        .toList();

    Map<String, dynamic>? myStopObj;
    for (final s in stops) {
      if (s['stopName']?.toString() == myStopName) {
        myStopObj = s;
        break;
      }
    }

    // Live ETA to user's stop
    String? etaLabel;
    if (currentLat != null &&
        currentLng != null &&
        myStopObj?['location'] is Map &&
        myStopObj!['location']['lat'] is num) {
      final distM = _haversineMeters(
        currentLat!,
        currentLng!,
        (myStopObj['location']['lat'] as num).toDouble(),
        (myStopObj['location']['lng'] as num).toDouble(),
      );
      final effSpd = speedKmh > 8 ? speedKmh : 22.0;
      final mins = ((distM / 1000.0 / effSpd) * 60.0).round().clamp(1, 180);
      etaLabel = "~$mins min (${(distM / 1000).toStringAsFixed(1)} km)";
    }

    final LatLng mapCenter = (currentLat != null && currentLng != null)
        ? LatLng(currentLat!, currentLng!)
        : (myStopObj?['location'] is Map &&
                myStopObj!['location']['lat'] is num)
            ? LatLng(
                (myStopObj['location']['lat'] as num).toDouble(),
                (myStopObj['location']['lng'] as num).toDouble(),
              )
            : pinnedStops.isNotEmpty
                ? LatLng(
                    (pinnedStops.first['location']['lat'] as num).toDouble(),
                    (pinnedStops.first['location']['lng'] as num).toDouble(),
                  )
                : const LatLng(28.9931, 77.0151);

    final bool isTripLive = busData?['activeTrip'] != null;
    final staffFee = busData?['staffFeeSummary'] is Map
        ? Map<String, dynamic>.from(busData!['staffFeeSummary'] as Map)
        : null;

    Widget buildMapWidget({required bool interactive}) {
      return FlutterMap(
        mapController: _mapController,
        options: MapOptions(
          initialCenter: mapCenter,
          initialZoom: 16,
          maxZoom: 22,
          interactionOptions: InteractionOptions(
            flags: interactive ? InteractiveFlag.all : InteractiveFlag.none,
          ),
        ),
        children: [
          TileLayer(
            urlTemplate: isSatellite
                ? "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
                : "https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
            userAgentPackageName: 'com.soleristicai.eduflowai',
            maxZoom: 22,
            maxNativeZoom: 20,
          ),
          if (pinnedStops.length >= 2)
            PolylineLayer(
              polylines: [
                Polyline(
                  points: pinnedStops
                      .map((s) => LatLng(
                            (s['location']['lat'] as num).toDouble(),
                            (s['location']['lng'] as num).toDouble(),
                          ))
                      .toList(),
                  color: const Color(0xFF42A5F5).withValues(alpha: 0.9),
                  strokeWidth: 4.5,
                ),
              ],
            ),
          MarkerLayer(
            markers: [
              ...pinnedStops.asMap().entries.map((entry) {
                final idx = entry.key;
                final st = entry.value;
                final bool mine = st['stopName']?.toString() == myStopName;
                return Marker(
                  point: LatLng(
                    (st['location']['lat'] as num).toDouble(),
                    (st['location']['lng'] as num).toDouble(),
                  ),
                  width: mine ? 34 : 26,
                  height: mine ? 34 : 26,
                  child: Container(
                    decoration: BoxDecoration(
                      color: mine
                          ? const Color(0xFFF59E0B)
                          : const Color(0xFF1E6FD9),
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.white, width: 2.5),
                      boxShadow: const [
                        BoxShadow(color: Colors.black26, blurRadius: 6)
                      ],
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      mine ? "★" : "${idx + 1}",
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                );
              }),
              if (currentLat != null && currentLng != null)
                Marker(
                  point: LatLng(currentLat!, currentLng!),
                  width: 46,
                  height: 46,
                  child: Container(
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981),
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.white, width: 3),
                      boxShadow: [
                        BoxShadow(
                          color:
                              const Color(0xFF10B981).withValues(alpha: 0.55),
                          blurRadius: 14,
                        )
                      ],
                    ),
                    child: const Icon(
                      Icons.directions_bus_rounded,
                      color: Colors.white,
                      size: 24,
                    ),
                  ),
                ),
            ],
          ),
        ],
      );
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: Stack(
          children: [
            Column(
              children: [
                // MATCHING CURVED BLUE HEADER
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
                  child: Column(
                    children: [
                      Row(
                        children: [
                          GestureDetector(
                            onTap: _handleBack,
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
                                  "My School Bus",
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 20,
                                    fontWeight: FontWeight.w900,
                                    fontStyle: FontStyle.italic,
                                  ),
                                ),
                                Text(
                                  "Live Tracking • ETA • Picked/Dropped Alerts",
                                  style: TextStyle(
                                    color: Colors.white70,
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      if (busData != null) ...[
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            Expanded(
                              child: _tabChip(0, "Live Bus & Map"),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _tabChip(1, "Boarding Calendar"),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),

                Expanded(
                  child: RefreshIndicator(
                    color: const Color(0xFF42A5F5),
                    backgroundColor: cardColor,
                    onRefresh: () async {
                      await _fetchBusDetails();
                      if (activeTab == 1) await _fetchAttendance();
                    },
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 40),
                      children: [
                        if (busData == null)
                          Container(
                            padding: const EdgeInsets.all(36),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(28),
                              border: Border.all(color: borderCol),
                            ),
                            child: Column(
                              children: [
                                Icon(Icons.directions_bus_outlined,
                                    size: 52, color: textSec),
                                const SizedBox(height: 14),
                                Text(
                                  "NO BUS ASSIGNED",
                                  style: TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  "Contact the School Transport Office to get a route & stop assigned.",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: textSec,
                                  ),
                                ),
                              ],
                            ),
                          )
                        else if (activeTab == 0) ...[
                          // 1. LIVE MAP CARD
                          Container(
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(26),
                              border: Border.all(color: borderCol),
                            ),
                            child: Column(
                              children: [
                                Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Row(
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 10, vertical: 5),
                                        decoration: BoxDecoration(
                                          color: (isTripLive
                                                  ? const Color(0xFF10B981)
                                                  : textSec)
                                              .withValues(alpha: 0.14),
                                          borderRadius:
                                              BorderRadius.circular(12),
                                        ),
                                        child: Text(
                                          isTripLive
                                              ? "${busData!['activeTrip']['tripType']} LIVE"
                                              : "TRIP OFFLINE",
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w900,
                                            color: isTripLive
                                                ? const Color(0xFF10B981)
                                                : textSec,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      if (etaLabel != null && isTripLive)
                                        Expanded(
                                          child: Text(
                                            "ETA: $etaLabel",
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w900,
                                              color: Color(0xFFF59E0B),
                                            ),
                                          ),
                                        )
                                      else
                                        const Spacer(),
                                      IconButton(
                                        onPressed: () => setState(
                                            () => isSatellite = !isSatellite),
                                        icon: Icon(
                                          isSatellite
                                              ? Icons.map_rounded
                                              : Icons.satellite_alt_rounded,
                                          size: 20,
                                          color: const Color(0xFF42A5F5),
                                        ),
                                        padding: EdgeInsets.zero,
                                        constraints: const BoxConstraints(
                                            minWidth: 34, minHeight: 34),
                                      ),
                                      IconButton(
                                        onPressed: () => setState(
                                            () => isMapFullscreen = true),
                                        icon: const Icon(
                                          Icons.fullscreen_rounded,
                                          size: 22,
                                          color: Color(0xFF42A5F5),
                                        ),
                                        padding: EdgeInsets.zero,
                                        constraints: const BoxConstraints(
                                            minWidth: 34, minHeight: 34),
                                      ),
                                    ],
                                  ),
                                ),
                                GestureDetector(
                                  onTap: () =>
                                      setState(() => isMapFullscreen = true),
                                  child: ClipRRect(
                                    borderRadius: const BorderRadius.vertical(
                                      bottom: Radius.circular(25),
                                    ),
                                    child: SizedBox(
                                      height: 250,
                                      width: double.infinity,
                                      child: Stack(
                                        children: [
                                          buildMapWidget(interactive: false),
                                          if (currentLat != null)
                                            Positioned(
                                              bottom: 12,
                                              left: 12,
                                              child: Container(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        horizontal: 12,
                                                        vertical: 6),
                                                decoration: BoxDecoration(
                                                  color: cardColor.withValues(
                                                      alpha: 0.92),
                                                  borderRadius:
                                                      BorderRadius.circular(14),
                                                ),
                                                child: Text(
                                                  "${speedKmh.toStringAsFixed(1)} km/h",
                                                  style: TextStyle(
                                                    fontSize: 11.5,
                                                    fontWeight: FontWeight.w900,
                                                    color: textPrimary,
                                                  ),
                                                ),
                                              ),
                                            ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 14),

                          // 2. BUS, DRIVER & STAFF FEE STATUS CARD
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(24),
                              border: Border.all(color: borderCol),
                            ),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.all(12),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF42A5F5)
                                            .withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(16),
                                      ),
                                      child: const Icon(
                                        Icons.directions_bus_rounded,
                                        color: Color(0xFF42A5F5),
                                        size: 24,
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            (busData!['vehicle']
                                                        ?['vehicleNumber'] ??
                                                    'Pending')
                                                .toString()
                                                .toUpperCase(),
                                            style: TextStyle(
                                              fontSize: 17,
                                              fontWeight: FontWeight.w900,
                                              color: textPrimary,
                                            ),
                                          ),
                                          Text(
                                            "Route: ${busData!['route'] ?? ''}",
                                            style: TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w700,
                                              color: textSec,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 12),
                                Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: inputBg,
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.person_rounded,
                                          color: Colors.teal),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              (busData!['driver']?['name'] ??
                                                      'Not Assigned')
                                                  .toString(),
                                              style: TextStyle(
                                                fontSize: 13.5,
                                                fontWeight: FontWeight.w900,
                                                color: textPrimary,
                                              ),
                                            ),
                                            Text(
                                              (busData!['driver']?['phone'] ??
                                                      'No phone')
                                                  .toString(),
                                              style: TextStyle(
                                                fontSize: 11,
                                                color: textSec,
                                                fontWeight: FontWeight.w700,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      if ((busData!['driver']?['phone'] ?? '')
                                          .toString()
                                          .isNotEmpty)
                                        GestureDetector(
                                          onTap: () async {
                                            final uri = Uri.parse(
                                                'tel:${busData!['driver']['phone']}');
                                            if (await canLaunchUrl(uri)) {
                                              await launchUrl(uri);
                                            }
                                          },
                                          child: Container(
                                            padding: const EdgeInsets.all(10),
                                            decoration: const BoxDecoration(
                                              color: Colors.green,
                                              shape: BoxShape.circle,
                                            ),
                                            child: const Icon(Icons.phone,
                                                color: Colors.white, size: 18),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 10),
                                Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF59E0B)
                                        .withValues(alpha: 0.12),
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.location_on_rounded,
                                          color: Color(0xFFF59E0B)),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              "YOUR STOP: $myStopName",
                                              style: TextStyle(
                                                fontSize: 12.5,
                                                fontWeight: FontWeight.w900,
                                                color: textPrimary,
                                              ),
                                            ),
                                            if (myStopObj != null)
                                              Text(
                                                "Pick: ${myStopObj['pickupTime'] ?? '--'} • Drop: ${myStopObj['dropTime'] ?? '--'}",
                                                style: TextStyle(
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.w700,
                                                  color: textSec,
                                                ),
                                              ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                if (staffFee != null) ...[
                                  const SizedBox(height: 10),
                                  Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF42A5F5)
                                          .withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(16),
                                    ),
                                    child: Row(
                                      children: [
                                        const Icon(
                                            Icons.account_balance_wallet_rounded,
                                            color: Color(0xFF42A5F5),
                                            size: 19),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Text(
                                            (staffFee['label'] ??
                                                    'Free Staff Transport')
                                                .toString(),
                                            style: const TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w800,
                                              color: Color(0xFF42A5F5),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                          const SizedBox(height: 14),

                          // 3. TODAY'S LIVE ALERTS (5-MIN / PICKED UP / DROPPED)
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(24),
                              border: Border.all(color: borderCol),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  "TODAY'S BUS ALERTS (${todayAlerts.length})",
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w900,
                                    color: textSec,
                                    letterSpacing: 1,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                if (todayAlerts.isEmpty)
                                  Text(
                                    "Alerts for Bus Start, ~5 Min Approaching, Picked Up & Dropped Safely appear here live.",
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w600,
                                      color: textSec,
                                    ),
                                  )
                                else
                                  ...todayAlerts.map((al) => Container(
                                        margin:
                                            const EdgeInsets.only(bottom: 8),
                                        padding: const EdgeInsets.all(12),
                                        decoration: BoxDecoration(
                                          color: inputBg,
                                          borderRadius:
                                              BorderRadius.circular(14),
                                        ),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              (al['title'] ?? '').toString(),
                                              style: const TextStyle(
                                                fontSize: 12,
                                                fontWeight: FontWeight.w900,
                                                color: Color(0xFF42A5F5),
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              (al['message'] ?? '').toString(),
                                              style: TextStyle(
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w600,
                                                color: textPrimary,
                                              ),
                                            ),
                                          ],
                                        ),
                                      )),
                              ],
                            ),
                          ),
                        ] else ...[
                          // BOARDING ATTENDANCE CALENDAR TAB
                          Row(
                            children: [
                              Expanded(
                                child: Container(
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF10B981)
                                        .withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: Column(
                                    children: [
                                      const Text("BOARDED",
                                          style: TextStyle(
                                              fontSize: 9.5,
                                              fontWeight: FontWeight.w900,
                                              color: Color(0xFF10B981))),
                                      Text(
                                        "${attendanceData?['presentDays'] ?? 0}",
                                        style: const TextStyle(
                                            fontSize: 22,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFF10B981)),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Container(
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF43F5E)
                                        .withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: Column(
                                    children: [
                                      const Text("MISSED",
                                          style: TextStyle(
                                              fontSize: 9.5,
                                              fontWeight: FontWeight.w900,
                                              color: Color(0xFFF43F5E))),
                                      Text(
                                        "${attendanceData?['absentDays'] ?? 0}",
                                        style: const TextStyle(
                                            fontSize: 22,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFFF43F5E)),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 14),
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(26),
                              border: Border.all(color: borderCol),
                            ),
                            child: Column(
                              children: [
                                Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  children: [
                                    IconButton(
                                      onPressed: () => _changeMonth(-1),
                                      icon: Icon(Icons.chevron_left,
                                          color: textPrimary),
                                    ),
                                    Text(
                                      DateFormat('MMMM yyyy')
                                          .format(currentMonth)
                                          .toUpperCase(),
                                      style: TextStyle(
                                        fontSize: 13.5,
                                        fontWeight: FontWeight.w900,
                                        color: textPrimary,
                                      ),
                                    ),
                                    IconButton(
                                      onPressed: () => _changeMonth(1),
                                      icon: Icon(Icons.chevron_right,
                                          color: textPrimary),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceAround,
                                  children: [
                                    "MO",
                                    "TU",
                                    "WE",
                                    "TH",
                                    "FR",
                                    "SA",
                                    "SU"
                                  ]
                                      .map((d) => Text(d,
                                          style: TextStyle(
                                              fontSize: 9.5,
                                              fontWeight: FontWeight.w900,
                                              color: textSec)))
                                      .toList(),
                                ),
                                const SizedBox(height: 10),
                                GridView.builder(
                                  shrinkWrap: true,
                                  physics: const NeverScrollableScrollPhysics(),
                                  gridDelegate:
                                      const SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: 7,
                                    childAspectRatio: 1,
                                    mainAxisSpacing: 7,
                                    crossAxisSpacing: 7,
                                  ),
                                  itemCount: DateTime(currentMonth.year,
                                              currentMonth.month + 1, 0)
                                          .day +
                                      DateTime(currentMonth.year,
                                              currentMonth.month, 1)
                                          .weekday -
                                      1,
                                  itemBuilder: (_, idx) {
                                    final offset = DateTime(currentMonth.year,
                                                currentMonth.month, 1)
                                            .weekday -
                                        1;
                                    if (idx < offset) return const SizedBox();
                                    final day = idx - offset + 1;
                                    final st = _getStatusForDate(day);
                                    Color cBg = inputBg;
                                    Color cTxt = textSec;
                                    if (st == 'Present') {
                                      cBg = const Color(0xFF10B981)
                                          .withValues(alpha: 0.18);
                                      cTxt = const Color(0xFF10B981);
                                    } else if (st == 'Absent') {
                                      cBg = const Color(0xFFF43F5E)
                                          .withValues(alpha: 0.18);
                                      cTxt = const Color(0xFFF43F5E);
                                    }
                                    return Container(
                                      decoration: BoxDecoration(
                                        color: cBg,
                                        borderRadius: BorderRadius.circular(11),
                                      ),
                                      alignment: Alignment.center,
                                      child: Text(
                                        "$day",
                                        style: TextStyle(
                                          fontWeight: FontWeight.w900,
                                          fontSize: 12,
                                          color: cTxt,
                                        ),
                                      ),
                                    );
                                  },
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ),

            // FULLSCREEN MAP MODAL
            if (isMapFullscreen)
              Positioned.fill(
                child: Container(
                  color: bgColor,
                  child: Stack(
                    children: [
                      buildMapWidget(interactive: true),
                      Positioned(
                        top: MediaQuery.of(context).padding.top + 14,
                        left: 16,
                        right: 16,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            GestureDetector(
                              onTap: () =>
                                  setState(() => isMapFullscreen = false),
                              child: Container(
                                padding: const EdgeInsets.all(11),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(15),
                                  boxShadow: const [
                                    BoxShadow(
                                        color: Colors.black26, blurRadius: 10)
                                  ],
                                ),
                                child: Icon(Icons.close, color: textPrimary),
                              ),
                            ),
                            GestureDetector(
                              onTap: () =>
                                  setState(() => isSatellite = !isSatellite),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 10),
                                decoration: BoxDecoration(
                                  color: cardColor,
                                  borderRadius: BorderRadius.circular(15),
                                  boxShadow: const [
                                    BoxShadow(
                                        color: Colors.black26, blurRadius: 10)
                                  ],
                                ),
                                child: Text(
                                  isSatellite ? "STREET MAP" : "SATELLITE",
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      Positioned(
                        bottom: 30,
                        left: 18,
                        right: 18,
                        child: Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: cardColor.withValues(alpha: 0.94),
                            borderRadius: BorderRadius.circular(24),
                            border: Border.all(color: borderCol),
                            boxShadow: const [
                              BoxShadow(color: Colors.black26, blurRadius: 16)
                            ],
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text("LIVE SPEED",
                                      style: TextStyle(
                                          fontSize: 9.5,
                                          fontWeight: FontWeight.w900,
                                          color: textSec)),
                                  Text(
                                    "${speedKmh.toStringAsFixed(1)} km/h",
                                    style: TextStyle(
                                      fontSize: 20,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                    ),
                                  ),
                                ],
                              ),
                              if (etaLabel != null)
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    const Text("TO YOUR STOP",
                                        style: TextStyle(
                                            fontSize: 9.5,
                                            fontWeight: FontWeight.w900,
                                            color: Color(0xFFF59E0B))),
                                    Text(
                                      etaLabel,
                                      style: const TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w900,
                                        color: Color(0xFFF59E0B),
                                      ),
                                    ),
                                  ],
                                ),
                            ],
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
    );
  }

  Widget _tabChip(int idx, String label) {
    final active = activeTab == idx;
    return GestureDetector(
      onTap: () {
        setState(() => activeTab = idx);
        if (idx == 1 && attendanceData == null) _fetchAttendance();
      },
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 9),
        decoration: BoxDecoration(
          color: active ? Colors.white : Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(14),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w900,
            color: active ? const Color(0xFF1E6FD9) : Colors.white,
          ),
        ),
      ),
    );
  }
}