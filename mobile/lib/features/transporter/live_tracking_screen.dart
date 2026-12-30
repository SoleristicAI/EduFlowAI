import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/socket_service.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class LiveTrackingScreen extends ConsumerStatefulWidget {
  final String vehicleId;
  final String vehicleNumber;

  const LiveTrackingScreen({
    super.key,
    required this.vehicleId,
    required this.vehicleNumber,
  });

  @override
  ConsumerState<LiveTrackingScreen> createState() => _LiveTrackingScreenState();
}

class _LiveTrackingScreenState extends ConsumerState<LiveTrackingScreen> {
  final SocketService _socketService = SocketService();
  final MapController _mapController = MapController();

  LatLng? _busLocation;
  double _currentSpeedKmh = 0.0;
  bool _isLive = false;
  bool _isSatellite = true;
  bool _autoFollow = true;

  String _routeName = '';
  String _tripType = '';
  Map<String, dynamic>? _driver;
  List<Map<String, dynamic>> _stops = [];
  Map<String, dynamic>? _nextStop;

  @override
  void initState() {
    super.initState();
    _hydrateTripMeta();
    _initLiveTracking();
  }

  Future<void> _hydrateTripMeta() async {
    try {
      final res = await ApiClient.dio.get('/transport/trips/active');
      final trips = (res.data is Map && res.data['trips'] is List)
          ? (res.data['trips'] as List).whereType<Map<String, dynamic>>().toList()
          : [];
      for (final t in trips) {
        final veh = t['vehicle'] is Map ? t['vehicle'] as Map : null;
        if (veh?['_id']?.toString() == widget.vehicleId) {
          final rt = t['route'] is Map ? t['route'] as Map : null;
          final drv = t['driver'] is Map ? t['driver'] as Map : null;
          final loc =
              (t['lastLocation'] is Map && t['lastLocation']['lat'] != null)
                  ? t['lastLocation'] as Map
                  : (veh?['lastLocation'] is Map &&
                          veh!['lastLocation']['lat'] != null
                      ? veh['lastLocation'] as Map
                      : null);

          if (!mounted) return;
          setState(() {
            _routeName = (rt?['routeName'] ?? '').toString();
            _tripType = (t['tripType'] ?? '').toString();
            _driver = drv != null ? Map<String, dynamic>.from(drv) : null;
            _stops = rt?['stops'] is List
                ? (rt!['stops'] as List)
                    .whereType()
                    .map((e) => Map<String, dynamic>.from(e))
                    .toList()
                : [];
            if (loc != null && _busLocation == null) {
              _busLocation = LatLng(
                (loc['lat'] as num).toDouble(),
                (loc['lng'] as num).toDouble(),
              );
              _currentSpeedKmh = (loc['speed'] as num?)?.toDouble() ?? 0.0;
              _isLive = true;
            }
          });
          break;
        }
      }
    } catch (_) {}
  }

  void _initLiveTracking() {
    _socketService.initSocket();
    _socketService.joinBusRoom(widget.vehicleId);
    _socketService.onReceiveLocation((data) {
      if (!mounted) return;
      final lat = (data['latitude'] as num?)?.toDouble();
      final lng = (data['longitude'] as num?)?.toDouble();
      if (lat == null || lng == null) return;
      final spd = data['speedKmh'] != null
          ? (data['speedKmh'] as num).toDouble()
          : ((data['speed'] as num?)?.toDouble() ?? 0.0) * 3.6;

      setState(() {
        _busLocation = LatLng(lat, lng);
        _currentSpeedKmh = spd;
        _isLive = true;
        if (data['nextStop'] is Map) {
          _nextStop = Map<String, dynamic>.from(data['nextStop'] as Map);
        }
      });

      if (_autoFollow) {
        try {
          _mapController.move(
            _busLocation!,
            _mapController.camera.zoom > 15.5
                ? _mapController.camera.zoom
                : 16.5,
          );
        } catch (_) {}
      }
    });
  }

  @override
  void dispose() {
    _socketService.offReceiveLocation();
    super.dispose();
  }

  void _showStopsSheet(
      Color cardColor, Color borderCol, Color textPrimary, Color textSec) {
    showModalBottomSheet(
      context: context,
      backgroundColor: cardColor,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (_) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              "${_routeName.isEmpty ? 'ROUTE' : _routeName} STOPS (${_stops.length})",
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w900,
                color: textPrimary,
              ),
            ),
            const SizedBox(height: 12),
            if (_stops.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 20),
                child: Text("No stops listed.",
                    style: TextStyle(color: textSec, fontSize: 12)),
              )
            else
              Flexible(
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: _stops.length,
                  itemBuilder: (_, i) {
                    final s = _stops[i];
                    final hasPin = s['location'] is Map &&
                        s['location']['lat'] is num &&
                        s['location']['lng'] is num;
                    return Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: borderCol),
                      ),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 13,
                            backgroundColor: const Color(0xFF42A5F5),
                            child: Text(
                              "${i + 1}",
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  (s['stopName'] ?? '').toString(),
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w900,
                                    color: textPrimary,
                                  ),
                                ),
                                Text(
                                  "Pick: ${s['pickupTime'] ?? '--'} • Drop: ${s['dropTime'] ?? '--'}",
                                  style: TextStyle(
                                      fontSize: 10.5, color: textSec),
                                ),
                              ],
                            ),
                          ),
                          if (hasPin)
                            const Icon(Icons.location_on,
                                size: 16, color: Color(0xFF10B981)),
                        ],
                      ),
                    );
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardSolid = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color cardGlass = cardSolid.withValues(alpha: 0.92);
    final Color borderCol =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final Color textSec =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    final pinnedStops = _stops
        .where((s) =>
            s['location'] is Map &&
            s['location']['lat'] is num &&
            s['location']['lng'] is num)
        .toList();

    final LatLng? fallbackCenter = pinnedStops.isNotEmpty
        ? LatLng(
            (pinnedStops.first['location']['lat'] as num).toDouble(),
            (pinnedStops.first['location']['lng'] as num).toDouble(),
          )
        : null;
    final LatLng? activeCenter = _busLocation ?? fallbackCenter;
    final drvPhone = (_driver?['phone'] ?? '').toString();

    return Scaffold(
      backgroundColor: bgColor,
      extendBodyBehindAppBar: true,
      appBar: AppBar(
        backgroundColor: cardGlass,
        elevation: 0,
        iconTheme: IconThemeData(color: textPrimary),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              "BUS: ${widget.vehicleNumber}",
              style: TextStyle(
                color: textPrimary,
                fontSize: 14,
                fontWeight: FontWeight.w900,
              ),
            ),
            Text(
              _routeName.isNotEmpty
                  ? "$_routeName ${_tripType.isNotEmpty ? '• $_tripType' : ''}"
                  : "LIVE FLEET TRACKER",
              style: const TextStyle(
                color: Color(0xFF42A5F5),
                fontSize: 10.5,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            onPressed: () => setState(() => _autoFollow = !_autoFollow),
            tooltip: _autoFollow ? "Auto-Follow ON" : "Auto-Follow OFF",
            icon: Icon(
              _autoFollow
                  ? Icons.my_location_rounded
                  : Icons.location_searching_rounded,
              color: _autoFollow ? const Color(0xFF10B981) : textSec,
            ),
          ),
          IconButton(
            onPressed: () => setState(() => _isSatellite = !_isSatellite),
            tooltip: "Switch Map Layer",
            icon: Icon(
              _isSatellite ? Icons.map_rounded : Icons.satellite_alt_rounded,
              color: const Color(0xFF42A5F5),
            ),
          ),
          if (drvPhone.isNotEmpty)
            IconButton(
              onPressed: () async {
                final uri = Uri.parse('tel:$drvPhone');
                if (await canLaunchUrl(uri)) await launchUrl(uri);
              },
              icon: const Icon(Icons.phone_rounded, color: Color(0xFF10B981)),
            ),
        ],
      ),
      body: Stack(
        children: [
          if (activeCenter == null)
            Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const CustomLoader(),
                  const SizedBox(height: 16),
                  Text(
                    "Waiting for bus GPS signal...",
                    style: TextStyle(fontWeight: FontWeight.bold, color: textSec),
                  ),
                ],
              ),
            )
          else
            FlutterMap(
              mapController: _mapController,
              options: MapOptions(
                initialCenter: activeCenter,
                initialZoom: 16.5,
                maxZoom: 22.0,
              ),
              children: [
                TileLayer(
                  urlTemplate: _isSatellite
                      ? 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'
                      : 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
                  userAgentPackageName: 'com.soleristicai.eduflowai',
                  maxNativeZoom: 20,
                  maxZoom: 22,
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
                      return Marker(
                        point: LatLng(
                          (st['location']['lat'] as num).toDouble(),
                          (st['location']['lng'] as num).toDouble(),
                        ),
                        width: 26,
                        height: 26,
                        child: Container(
                          decoration: BoxDecoration(
                            color: const Color(0xFF1E6FD9),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white, width: 2),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            "${idx + 1}",
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 10,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                        ),
                      );
                    }),
                    if (_busLocation != null)
                      Marker(
                        point: _busLocation!,
                        width: 56,
                        height: 56,
                        child: Container(
                          decoration: BoxDecoration(
                            color: const Color(0xFF10B981),
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white, width: 3),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(0xFF10B981)
                                    .withValues(alpha: 0.55),
                                blurRadius: 15,
                                spreadRadius: 3,
                              )
                            ],
                          ),
                          child: const Icon(
                            Icons.directions_bus_rounded,
                            color: Colors.white,
                            size: 26,
                          ),
                        )
                            .animate(onPlay: (c) => c.repeat(reverse: true))
                            .scale(
                              begin: const Offset(1, 1),
                              end: const Offset(1.1, 1.1),
                            ),
                      ),
                  ],
                ),
              ],
            ),

          // FLOATING BOTTOM TELEMETRY CARD
          Positioned(
            left: 16,
            right: 16,
            bottom: 28,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: cardGlass,
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(color: borderCol),
                    boxShadow: const [
                      BoxShadow(
                          color: Colors.black26,
                          blurRadius: 18,
                          offset: Offset(0, 8))
                    ],
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(9),
                                decoration: BoxDecoration(
                                  color: (_isLive
                                          ? const Color(0xFF10B981)
                                          : Colors.amber)
                                      .withValues(alpha: 0.14),
                                  shape: BoxShape.circle,
                                ),
                                child: Icon(
                                  Icons.speed_rounded,
                                  color: _isLive
                                      ? const Color(0xFF10B981)
                                      : Colors.amber,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    "LIVE SPEED",
                                    style: TextStyle(
                                      color: textSec,
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w900,
                                    ),
                                  ),
                                  Text(
                                    "${_currentSpeedKmh.toStringAsFixed(1)} km/h",
                                    style: TextStyle(
                                      fontSize: 18,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                          Row(
                            children: [
                              if (_stops.isNotEmpty)
                                TextButton.icon(
                                  onPressed: () => _showStopsSheet(
                                    cardSolid,
                                    borderCol,
                                    textPrimary,
                                    textSec,
                                  ),
                                  icon: const Icon(Icons.list_alt_rounded,
                                      size: 16),
                                  label: Text("Stops (${_stops.length})"),
                                ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 5),
                                decoration: BoxDecoration(
                                  color: _isLive
                                      ? const Color(0xFF10B981)
                                      : Colors.grey,
                                  borderRadius: BorderRadius.circular(16),
                                ),
                                child: Text(
                                  _isLive ? "LIVE" : "WAIT",
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w900,
                                    fontSize: 10.5,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      if (_nextStop != null) ...[
                        const SizedBox(height: 8),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 7),
                          decoration: BoxDecoration(
                            color: const Color(0xFF42A5F5)
                                .withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            "Nearest Stop: ${_nextStop!['stopName']} (~${_nextStop!['etaMins']} min)",
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF42A5F5),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}