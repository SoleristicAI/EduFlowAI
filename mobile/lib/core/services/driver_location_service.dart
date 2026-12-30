import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../network/api_client.dart';
import '../network/socket_service.dart';

class DriverTelemetry {
  final bool isRunning;
  final String? vehicleId;
  final String? vehicleNumber;
  final String? tripId;
  final String? tripType;
  final double speedKmh;
  final double? lastLat;
  final double? lastLng;
  final String? lastSyncTime;
  final String? errorText;

  const DriverTelemetry({
    this.isRunning = false,
    this.vehicleId,
    this.vehicleNumber,
    this.tripId,
    this.tripType,
    this.speedKmh = 0.0,
    this.lastLat,
    this.lastLng,
    this.lastSyncTime,
    this.errorText,
  });

  DriverTelemetry copyWith({
    bool? isRunning,
    String? vehicleId,
    String? vehicleNumber,
    String? tripId,
    String? tripType,
    double? speedKmh,
    double? lastLat,
    double? lastLng,
    String? lastSyncTime,
    String? errorText,
  }) {
    return DriverTelemetry(
      isRunning: isRunning ?? this.isRunning,
      vehicleId: vehicleId ?? this.vehicleId,
      vehicleNumber: vehicleNumber ?? this.vehicleNumber,
      tripId: tripId ?? this.tripId,
      tripType: tripType ?? this.tripType,
      speedKmh: speedKmh ?? this.speedKmh,
      lastLat: lastLat ?? this.lastLat,
      lastLng: lastLng ?? this.lastLng,
      lastSyncTime: lastSyncTime ?? this.lastSyncTime,
      errorText: errorText,
    );
  }
}

class DriverLocationService {
  static final DriverLocationService _instance =
      DriverLocationService._internal();
  factory DriverLocationService() => _instance;
  DriverLocationService._internal();

  static const String _kActiveTripCacheKey = 'active_driver_trip_cache';

  final SocketService _socketService = SocketService();
  final ValueNotifier<DriverTelemetry> telemetry =
      ValueNotifier<DriverTelemetry>(const DriverTelemetry());

  StreamSubscription<Position>? _posSub;
  Timer? _heartbeatTimer;

  DateTime _lastSocketPush = DateTime.fromMillisecondsSinceEpoch(0);
  DateTime _lastRestPush = DateTime.fromMillisecondsSinceEpoch(0);
  double? _lastLat;
  double? _lastLng;
  double _lastSpeedMps = 0.0;
  double _lastHeading = 0.0;

  bool get isRunning => telemetry.value.isRunning && _posSub != null;

  LocationSettings _buildLocationSettings({
    required String vehicleNumber,
    required String tripType,
  }) {
    if (defaultTargetPlatform == TargetPlatform.android) {
      return AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 0,
        forceLocationManager: false,
        intervalDuration: const Duration(seconds: 5),
        foregroundNotificationConfig: ForegroundNotificationConfig(
          notificationTitle: 'EduFlowAI Bus Tracking Live ($vehicleNumber)',
          notificationText:
              '$tripType Trip Active • Sharing live bus GPS with school & parents',
          notificationChannelName: 'Live Bus Tracking',
          enableWakeLock: true,
          enableWifiLock: true,
          setOngoing: true,
        ),
      );
    }

    if (defaultTargetPlatform == TargetPlatform.iOS ||
        defaultTargetPlatform == TargetPlatform.macOS) {
      return AppleSettings(
        accuracy: LocationAccuracy.high,
        activityType: ActivityType.automotiveNavigation,
        distanceFilter: 8,
        pauseLocationUpdatesAutomatically: false,
        showBackgroundLocationIndicator: true,
      );
    }

    return const LocationSettings(
      accuracy: LocationAccuracy.high,
      distanceFilter: 0,
    );
  }

  /// Starts Android Foreground Location Service + Live Socket + REST Backup
  Future<void> startTracking({
    required String vehicleId,
    required String vehicleNumber,
    required String tripId,
    required String tripType,
  }) async {
    // Already running cleanly for the same trip
    if (isRunning &&
        telemetry.value.vehicleId == vehicleId &&
        telemetry.value.tripId == tripId) {
      _socketService.initSocket();
      _socketService.joinBusRoom(vehicleId);
      return;
    }

    await _cancelStreamsOnly();

    // Save local active trip marker for instant auto-resume after OS kill
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _kActiveTripCacheKey,
      jsonEncode({
        'vehicleId': vehicleId,
        'vehicleNumber': vehicleNumber,
        'tripId': tripId,
        'tripType': tripType,
      }),
    );

    _socketService.initSocket();
    _socketService.joinBusRoom(vehicleId);

    telemetry.value = DriverTelemetry(
      isRunning: true,
      vehicleId: vehicleId,
      vehicleNumber: vehicleNumber,
      tripId: tripId,
      tripType: tripType,
      speedKmh: 0.0,
      lastSyncTime: DateFormat('hh:mm:ss a').format(DateTime.now()),
    );

    // Send 1 instant initial fix so maps load immediately
    try {
      final quickPos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 8),
        ),
      );
      _handlePosition(quickPos, vehicleId: vehicleId, forceRest: true);
    } catch (_) {}

    final settings = _buildLocationSettings(
      vehicleNumber: vehicleNumber,
      tripType: tripType,
    );

    _posSub = Geolocator.getPositionStream(locationSettings: settings).listen(
      (pos) => _handlePosition(pos, vehicleId: vehicleId),
      onError: (err) {
        debugPrint('Foreground GPS Stream Error: $err');
        telemetry.value = telemetry.value.copyWith(
          errorText: 'GPS signal weak — retrying automatically...',
        );
      },
      cancelOnError: false,
    );

    // Stationary / Locked-Screen Heartbeat every 15s (keeps socket & REST fresh)
    _heartbeatTimer = Timer.periodic(const Duration(seconds: 15), (_) async {
      if (!telemetry.value.isRunning) return;
      final vid = telemetry.value.vehicleId;
      if (vid == null || vid.isEmpty) return;

      if (!_socketService.socket.connected) {
        _socketService.initSocket();
        _socketService.joinBusRoom(vid);
      }

      final secsSinceLast = DateTime.now().difference(_lastRestPush).inSeconds;
      if (secsSinceLast >= 14) {
        if (_lastLat != null && _lastLng != null) {
          await _pushViaRest(
            vehicleId: vid,
            lat: _lastLat!,
            lng: _lastLng!,
            speedMps: _lastSpeedMps,
            heading: _lastHeading,
          );
        } else {
          try {
            final last = await Geolocator.getLastKnownPosition();
            if (last != null) {
              _handlePosition(last, vehicleId: vid, forceRest: true);
            }
          } catch (_) {}
        }
      }
    });
  }

  /// Ensures foreground stream & socket are alive when Driver reopens/unlocks app
  Future<void> ensureRunning({
    required String vehicleId,
    required String vehicleNumber,
    required String tripId,
    required String tripType,
  }) async {
    if (!isRunning || telemetry.value.vehicleId != vehicleId) {
      await startTracking(
        vehicleId: vehicleId,
        vehicleNumber: vehicleNumber,
        tripId: tripId,
        tripType: tripType,
      );
    } else {
      _socketService.initSocket();
      _socketService.joinBusRoom(vehicleId);
    }
  }

  void _handlePosition(
    Position pos, {
    required String vehicleId,
    bool forceRest = false,
  }) {
    final now = DateTime.now();
    final double safeSpeed = pos.speed > 0 ? pos.speed : 0.0;
    final double safeHeading = pos.heading > 0 ? pos.heading : 0.0;

    _lastLat = pos.latitude;
    _lastLng = pos.longitude;
    _lastSpeedMps = safeSpeed;
    _lastHeading = safeHeading;

    // Socket push throttled to max 1 ping per 4 seconds
    if (now.difference(_lastSocketPush).inMilliseconds >= 3800) {
      _lastSocketPush = now;
      _socketService.sendLocation(
        vehicleId: vehicleId,
        latitude: pos.latitude,
        longitude: pos.longitude,
        speed: safeSpeed,
        heading: safeHeading,
      );
    }

    // REST backup every 10 seconds (or immediately if socket is disconnected)
    // Guarantees locked-screen tracking works even if mobile network idles WebSocket!
    final bool needRest = forceRest ||
        !_socketService.socket.connected ||
        now.difference(_lastRestPush).inSeconds >= 10;
    if (needRest) {
      _lastRestPush = now;
      _pushViaRest(
        vehicleId: vehicleId,
        lat: pos.latitude,
        lng: pos.longitude,
        speedMps: safeSpeed,
        heading: safeHeading,
      );
    }

    telemetry.value = telemetry.value.copyWith(
      isRunning: true,
      speedKmh: safeSpeed * 3.6,
      lastLat: pos.latitude,
      lastLng: pos.longitude,
      lastSyncTime: DateFormat('hh:mm:ss a').format(now),
      errorText: null,
    );
  }

  Future<void> _pushViaRest({
    required String vehicleId,
    required double lat,
    required double lng,
    required double speedMps,
    required double heading,
  }) async {
    try {
      await ApiClient.dio.post('/transport/trips/location', data: {
        'vehicleId': vehicleId,
        'latitude': lat,
        'longitude': lng,
        'speed': speedMps,
        'heading': heading,
      });
    } catch (e) {
      debugPrint('REST Location Ping Retry Pending: $e');
    }
  }

  Future<void> _cancelStreamsOnly() async {
    _heartbeatTimer?.cancel();
    _heartbeatTimer = null;
    await _posSub?.cancel();
    _posSub = null;
  }

  /// Stops Foreground Service, removes sticky notification & clears trip cache
  Future<void> stopTracking() async {
    await _cancelStreamsOnly();
    _lastLat = null;
    _lastLng = null;
    _lastSpeedMps = 0.0;
    _lastHeading = 0.0;
    telemetry.value = const DriverTelemetry();

    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_kActiveTripCacheKey);
    } catch (_) {}

    _socketService.disconnect();
  }
}