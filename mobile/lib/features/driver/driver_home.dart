import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/network/api_client.dart';
import '../../../core/services/driver_location_service.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';
import '../../../shared/widgets/global_sidebar_wrapper.dart';

class DriverHome extends ConsumerStatefulWidget {
  const DriverHome({super.key});

  @override
  ConsumerState<DriverHome> createState() => _DriverHomeState();
}

class _DriverHomeState extends ConsumerState<DriverHome>
    with WidgetsBindingObserver {
  final DriverLocationService _locationService = DriverLocationService();

  Map<String, dynamic>? user;
  Map<String, dynamic>? vehicleData;
  Map<String, dynamic>? routeData;
  bool isLoading = true;
  bool isSubmitting = false;

  bool isTripActive = false;
  String tripType = '';
  String? activeTripId;

  bool get _isHardwareGps =>
      (vehicleData?['trackingMode'] ?? 'DRIVER_PHONE').toString() ==
      'HARDWARE_GPS';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadUser();
    _fetchMyAssignment();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    // IMPORTANT: Do NOT stop _locationService here!
    // Foreground GPS must stay alive while navigating to Bus Attendance or locking phone.
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Phone unlock / app reopen hone par active trip ka foreground GPS & socket verify kar do
    if (state == AppLifecycleState.resumed &&
        isTripActive &&
        !_isHardwareGps &&
        vehicleData != null &&
        activeTripId != null) {
      _locationService.ensureRunning(
        vehicleId: vehicleData!['_id'].toString(),
        vehicleNumber: (vehicleData!['vehicleNumber'] ?? 'BUS').toString(),
        tripId: activeTripId!,
        tripType: tripType,
      );
    }
  }

  Future<void> _loadUser() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null && mounted) {
      setState(() => user = Map<String, dynamic>.from(jsonDecode(userStr)));
    }
  }

  // Google Play Prominent Disclosure & GPS Check
  Future<bool> _checkAndRequestLocationPermission({bool silent = false}) async {
    final bool serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      if (!silent) {
        _showToast("Please turn ON your phone's Location (GPS) first!",
            isError: true);
        await Geolocator.openLocationSettings();
      }
      return false;
    }

    LocationPermission permission = await Geolocator.checkPermission();

    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      if (silent || !mounted) return false;

      if (permission == LocationPermission.deniedForever) {
        _showToast(
          "Location is permanently blocked. Enable Location in App Settings.",
          isError: true,
        );
        await Geolocator.openAppSettings();
        return false;
      }

      final bool? userAccepted = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (ctx) => AlertDialog(
          backgroundColor: const Color(0xFF1E293B),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
          title: const Row(
            children: [
              Icon(Icons.location_on, color: Color(0xFF42A5F5)),
              SizedBox(width: 8),
              Text(
                "Live Trip Location",
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w900,
                  fontSize: 16,
                ),
              ),
            ],
          ),
          content: const Text(
            "EduFlowAI uses a foreground location notification during active trips to share live school bus location and stop alerts with parents and school administration until you tap End Trip.",
            style: TextStyle(color: Colors.white70, height: 1.5, fontSize: 13.5),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text(
                "DENY",
                style:
                    TextStyle(color: Colors.grey, fontWeight: FontWeight.bold),
              ),
            ),
            TextButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text(
                "ACCEPT",
                style: TextStyle(
                  color: Color(0xFF42A5F5),
                  fontWeight: FontWeight.w900,
                ),
              ),
            ),
          ],
        ),
      );

      if (userAccepted == true) {
        permission = await Geolocator.requestPermission();
        if (permission == LocationPermission.denied ||
            permission == LocationPermission.deniedForever) {
          _showToast("Location permission denied! Tracking cannot start.",
              isError: true);
          return false;
        }
        return true;
      }
      return false;
    }

    return true;
  }

  Future<void> _fetchMyAssignment() async {
    try {
      final res = await ApiClient.dio.get('/transport/driver/my-assignment');
      if (!mounted) return;

      final veh = res.data['vehicle'] is Map
          ? Map<String, dynamic>.from(res.data['vehicle'])
          : null;
      final rt = res.data['route'] is Map
          ? Map<String, dynamic>.from(res.data['route'])
          : null;
      final active = res.data['activeTrip'] is Map
          ? Map<String, dynamic>.from(res.data['activeTrip'])
          : null;

      setState(() {
        vehicleData = veh;
        routeData = rt;
        if (active != null) {
          isTripActive = true;
          tripType = (active['tripType'] ?? 'MORNING').toString();
          activeTripId = (active['_id'] ?? '').toString();
        } else {
          isTripActive = false;
          tripType = '';
          activeTripId = null;
        }
        isLoading = false;
      });

      // AUTO-RESUME ENGINE:
      // Agar phone OS ne app kill kar diya tha aur driver ne dobara app khola ->
      // backend par trip ACTIVE hai -> turant Foreground GPS wapas start kar do!
      if (active != null && veh != null) {
        final bool isHw =
            (veh['trackingMode'] ?? 'DRIVER_PHONE').toString() ==
                'HARDWARE_GPS';
        if (!isHw) {
          final hasPerm = await _checkAndRequestLocationPermission(silent: true);
          if (hasPerm) {
            await _locationService.ensureRunning(
              vehicleId: veh['_id'].toString(),
              vehicleNumber: (veh['vehicleNumber'] ?? 'BUS').toString(),
              tripId: active['_id'].toString(),
              tripType: (active['tripType'] ?? 'MORNING').toString(),
            );
          } else {
            _showToast(
              "Active trip resumed! Turn ON GPS to continue broadcasting.",
              isError: true,
            );
          }
        }
      } else if (_locationService.isRunning) {
        // Trip was ended externally (e.g. by Admin) -> stop leftover foreground service
        await _locationService.stopTracking();
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          vehicleData = null;
          routeData = null;
          isLoading = false;
        });
      }
    }
  }

  Future<void> _toggleTrip(String type) async {
    if (vehicleData == null || routeData == null) {
      _showToast("You need an active Bus & Route assignment to start a trip!",
          isError: true);
      return;
    }

    if (isTripActive) {
      _confirmEndTrip();
      return;
    }

    if (!_isHardwareGps) {
      final bool hasPermission = await _checkAndRequestLocationPermission();
      if (!hasPermission) {
        _showToast("Location permission is required to start phone tracking!",
            isError: true);
        return;
      }
    }

    setState(() => isSubmitting = true);
    try {
      final res = await ApiClient.dio.post('/transport/trips/start', data: {
        'vehicleId': vehicleData!['_id'],
        'routeId': routeData!['_id'],
        'tripType': type,
      });

      final String newTripId = (res.data['trip']?['_id'] ?? '').toString();

      if (mounted) {
        setState(() {
          isTripActive = true;
          tripType = type;
          activeTripId = newTripId;
          isSubmitting = false;
        });

        if (!_isHardwareGps) {
          await _locationService.startTracking(
            vehicleId: vehicleData!['_id'].toString(),
            vehicleNumber: (vehicleData!['vehicleNumber'] ?? 'BUS').toString(),
            tripId: newTripId,
            tripType: type,
          );
        }

        _showToast("$type Trip Started! Foreground GPS active.");
      }
    } catch (e) {
      if (mounted) {
        setState(() => isSubmitting = false);
        String errorMsg = "Failed to start trip!";
        if (e is DioException && e.response?.data is Map) {
          errorMsg = e.response?.data['message']?.toString() ?? errorMsg;
        }
        _showToast(errorMsg, isError: true);
      }
    }
  }

  void _confirmEndTrip() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF1E293B),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: const Text(
          "END TRIP?",
          style: TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.w900,
            fontStyle: FontStyle.italic,
          ),
        ),
        content: const Text(
          "Are you sure you want to end the current trip? Foreground GPS tracking will stop.",
          style: TextStyle(color: Colors.white70),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text("CANCEL", style: TextStyle(color: Colors.grey)),
          ),
          TextButton(
            onPressed: () async {
              Navigator.pop(ctx);
              setState(() => isSubmitting = true);
              try {
                if (activeTripId != null && activeTripId!.isNotEmpty) {
                  await ApiClient.dio.put('/transport/trips/end/$activeTripId');
                }
                await _locationService.stopTracking();
                if (mounted) {
                  setState(() {
                    isTripActive = false;
                    tripType = '';
                    activeTripId = null;
                    isSubmitting = false;
                  });
                  _showToast("Trip Ended Safely! Tracking Stopped.");
                }
              } catch (_) {
                if (mounted) {
                  setState(() => isSubmitting = false);
                  _showToast("Failed to end trip!", isError: true);
                }
              }
            },
            child: const Text(
              "END TRIP",
              style: TextStyle(
                color: Colors.redAccent,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _showBatteryGuideDialog(Color cardColor, Color textPrimary, Color textSec) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: cardColor,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: Text(
          "Stop Phone From Killing GPS",
          style: TextStyle(
            fontWeight: FontWeight.w900,
            fontSize: 16,
            color: textPrimary,
          ),
        ),
        content: Text(
          "Redmi, Vivo, Oppo & Realme phones aggressively stop apps when screen is locked.\n\n1. Tap 'Open App Settings' below.\n2. Open Battery / Battery Saver.\n3. Select 'Unrestricted' (or 'No Restrictions').\n\nAfter this one-time setup, GPS will stay live for the entire trip even with the screen locked.",
          style: TextStyle(fontSize: 12.5, height: 1.45, color: textSec),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text("CLOSE"),
          ),
          ElevatedButton(
            onPressed: () async {
              Navigator.pop(ctx);
              await Geolocator.openAppSettings();
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF42A5F5),
              foregroundColor: Colors.white,
            ),
            child: const Text("Open App Settings"),
          ),
        ],
      ),
    );
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    final overlay = Overlay.of(context);
    late OverlayEntry overlayEntry;
    overlayEntry = OverlayEntry(
      builder: (context) => Positioned(
        top: MediaQuery.of(context).padding.top + 20,
        left: 20,
        right: 20,
        child: Material(
          color: Colors.transparent,
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color:
                  isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
              borderRadius: BorderRadius.circular(20),
              boxShadow: const [
                BoxShadow(
                  color: Colors.black26,
                  blurRadius: 10,
                  offset: Offset(0, 5),
                )
              ],
            ),
            child: Row(
              children: [
                Icon(
                  isError ? Icons.error : Icons.check_circle,
                  color: Colors.white,
                  size: 20,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    message,
                    style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontStyle: FontStyle.italic,
                      fontSize: 12,
                      color: Colors.white,
                    ),
                  ),
                ),
              ],
            ),
          )
              .animate()
              .fadeIn(duration: 300.ms)
              .slideY(begin: -0.5, end: 0, curve: Curves.easeOutBack),
        ),
      ),
    );
    overlay.insert(overlayEntry);
    Future.delayed(const Duration(seconds: 3), () {
      if (overlayEntry.mounted) overlayEntry.remove();
    });
  }

  @override
  Widget build(BuildContext context) {
    if (isLoading) return const CustomLoader();

    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color cardColor = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary = isDark ? Colors.white : const Color(0xFF1E293B);
    final Color textSec =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    const Color activeColor = Color(0xFF10B981);
    final Color inactiveColor = vehicleData == null
        ? Colors.redAccent
        : (isDark ? const Color(0xFF1E3A8A) : const Color(0xFF42A5F5));

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        GlobalSidebarController.handleHomeBackPress(context, isDark);
      },
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
        child: ValueListenableBuilder<DriverTelemetry>(
          valueListenable: _locationService.telemetry,
          builder: (context, tel, _) {
            return Column(
              children: [
                // 1. LIVE ASSIGNMENT CARD
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(22),
                  decoration: BoxDecoration(
                    color: isTripActive ? activeColor : inactiveColor,
                    borderRadius: BorderRadius.circular(28),
                    boxShadow: [
                      BoxShadow(
                        color: (isTripActive ? activeColor : inactiveColor)
                            .withValues(alpha: 0.3),
                        blurRadius: 18,
                        offset: const Offset(0, 8),
                      )
                    ],
                  ),
                  child: Column(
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
                                  vehicleData == null
                                      ? "NO ASSIGNMENT FOUND"
                                      : "TODAY'S ASSIGNMENT",
                                  style: const TextStyle(
                                    color: Colors.white70,
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    letterSpacing: 1,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Row(
                                  children: [
                                    const Icon(Icons.directions_bus,
                                        color: Colors.white, size: 19),
                                    const SizedBox(width: 8),
                                    Flexible(
                                      child: Text(
                                        vehicleData == null
                                            ? "BUS: NOT ASSIGNED"
                                            : "BUS: ${vehicleData!['vehicleNumber']}"
                                                .toUpperCase(),
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 18,
                                          fontWeight: FontWeight.w900,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 5),
                                Row(
                                  children: [
                                    Icon(Icons.navigation,
                                        color: Colors.white
                                            .withValues(alpha: 0.85),
                                        size: 14),
                                    const SizedBox(width: 8),
                                    Flexible(
                                      child: Text(
                                        routeData == null
                                            ? "ROUTE: PENDING"
                                            : "ROUTE: ${routeData!['routeName']}"
                                                .toUpperCase(),
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color: Colors.white
                                              .withValues(alpha: 0.92),
                                          fontSize: 12,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                          if (isTripActive)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 12, vertical: 7),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(20),
                              ),
                              child: Row(
                                children: [
                                  const Icon(Icons.circle,
                                          color: Color(0xFF10B981), size: 9)
                                      .animate(
                                          onPlay: (c) =>
                                              c.repeat(reverse: true))
                                      .fadeOut(),
                                  const SizedBox(width: 6),
                                  const Text(
                                    "LIVE",
                                    style: TextStyle(
                                      color: Color(0xFF10B981),
                                      fontWeight: FontWeight.w900,
                                      fontSize: 11,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                      if (vehicleData != null) ...[
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 7),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                _isHardwareGps
                                    ? Icons.memory_rounded
                                    : Icons.gps_fixed_rounded,
                                color: Colors.white,
                                size: 14,
                              ),
                              const SizedBox(width: 6),
                              Flexible(
                                child: Text(
                                  _isHardwareGps
                                      ? "BUS HARDWARE GPS ACTIVE (PHONE GPS OFF)"
                                      : (tel.isRunning &&
                                              tel.lastSyncTime != null
                                          ? "FOREGROUND LIVE • ${tel.speedKmh.toStringAsFixed(0)} km/h • ${tel.lastSyncTime}"
                                          : "FOREGROUND PHONE GPS READY"),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ).animate().slideY(begin: -0.08),

                const SizedBox(height: 14),

                // 2. SELF-SERVICE + BATTERY WHITELIST STRIP
                Row(
                  children: [
                    Expanded(
                      child: GestureDetector(
                        onTap: () => context.push('/staff/my-attendance'),
                        child: Container(
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: cardBorder),
                          ),
                          child: const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.qr_code_scanner_rounded,
                                  size: 16, color: Color(0xFF42A5F5)),
                              SizedBox(width: 5),
                              Text(
                                "MY QR",
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF42A5F5),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: GestureDetector(
                        onTap: () => context.push('/staff/my-payslips'),
                        child: Container(
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: cardBorder),
                          ),
                          child: const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.account_balance_wallet_rounded,
                                  size: 16, color: Color(0xFF6366F1)),
                              SizedBox(width: 5),
                              Text(
                                "PAYSLIPS",
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF6366F1),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    if (!_isHardwareGps) ...[
                      const SizedBox(width: 8),
                      Expanded(
                        child: GestureDetector(
                          onTap: () => _showBatteryGuideDialog(
                              cardColor, textPrimary, textSec),
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            decoration: BoxDecoration(
                              color: cardColor,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: cardBorder),
                            ),
                            child: const Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(Icons.battery_saver_rounded,
                                    size: 16, color: Color(0xFFF59E0B)),
                                SizedBox(width: 5),
                                Text(
                                  "KEEP LIVE",
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w900,
                                    color: Color(0xFFF59E0B),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),

                const SizedBox(height: 18),

                // 3. DRIVER TRIP CONTROLS
                if (vehicleData == null || routeData == null) ...[
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: cardColor,
                      borderRadius: BorderRadius.circular(28),
                      border: Border.all(color: cardBorder),
                    ),
                    child: Column(
                      children: [
                        Icon(Icons.block,
                            size: 48,
                            color: Colors.redAccent.withValues(alpha: 0.5)),
                        const SizedBox(height: 14),
                        Text(
                          "NO TRIP AVAILABLE",
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          "Contact your Transport Manager to assign a bus and route for today.",
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12,
                            color: textSec,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ).animate().fadeIn(),
                ] else if (!isTripActive) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 16, vertical: 10),
                    margin: const EdgeInsets.only(bottom: 16),
                    decoration: BoxDecoration(
                      color: cardColor,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: cardBorder),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Icon(Icons.calendar_today,
                            size: 14, color: Color(0xFF42A5F5)),
                        const SizedBox(width: 8),
                        Text(
                          DateFormat('EEEE, dd MMMM yyyy')
                              .format(DateTime.now())
                              .toUpperCase(),
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 1,
                            color: textPrimary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  _buildBigButton(
                    "MORNING PICKUPS",
                    "Start Home to School Trip (Runs Even Screen Locked)",
                    Icons.wb_sunny,
                    const Color(0xFFF59E0B),
                    isSubmitting ? () {} : () => _toggleTrip('MORNING'),
                    cardColor,
                  ),
                  const SizedBox(height: 14),
                  _buildBigButton(
                    "EVENING DROPS",
                    "Start School to Home Trip (Runs Even Screen Locked)",
                    Icons.nights_stay,
                    const Color(0xFF6366F1),
                    isSubmitting ? () {} : () => _toggleTrip('EVENING'),
                    cardColor,
                  ),
                ] else ...[
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    margin: const EdgeInsets.only(bottom: 10),
                    decoration: BoxDecoration(
                      color: (tripType == 'MORNING'
                              ? const Color(0xFFF59E0B)
                              : const Color(0xFF6366F1))
                          .withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Text(
                      DateFormat('dd MMM yyyy')
                          .format(DateTime.now())
                          .toUpperCase(),
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 1,
                        color: tripType == 'MORNING'
                            ? const Color(0xFFF59E0B)
                            : const Color(0xFF6366F1),
                      ),
                    ),
                  ),
                  Text(
                    "TRIP IN PROGRESS: $tripType",
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w900,
                      color: textPrimary,
                      letterSpacing: 1,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _isHardwareGps
                        ? "Bus Hardware Tracker is sending live GPS to School & Parents"
                        : "Foreground Service Active — You can lock your phone safely; GPS will keep broadcasting until End Trip.",
                    style: TextStyle(fontSize: 11.5, color: textSec),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 24),
                  GestureDetector(
                    onTap: () {
                      context.push('/driver/bus-attendance', extra: {
                        'routeId': routeData!['_id'],
                        'tripId': activeTripId,
                        'tripType': tripType,
                      });
                    },
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(vertical: 26),
                      decoration: BoxDecoration(
                        color: const Color(0xFF42A5F5),
                        borderRadius: BorderRadius.circular(30),
                        boxShadow: [
                          BoxShadow(
                            color:
                                const Color(0xFF42A5F5).withValues(alpha: 0.3),
                            blurRadius: 15,
                            offset: const Offset(0, 8),
                          )
                        ],
                      ),
                      child: Column(
                        children: [
                          const Icon(Icons.people_alt,
                              color: Colors.white, size: 36),
                          const SizedBox(height: 10),
                          Text(
                            tripType == 'MORNING'
                                ? "MARK STOP PICKUPS"
                                : "MARK STOP DROPS",
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 15,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 1,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ).animate().scale(curve: Curves.easeOutBack),
                  const SizedBox(height: 18),
                  GestureDetector(
                    onTap: isSubmitting ? null : () => _toggleTrip(tripType),
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(vertical: 17),
                      decoration: BoxDecoration(
                        color: Colors.transparent,
                        borderRadius: BorderRadius.circular(26),
                        border: Border.all(color: Colors.redAccent, width: 2),
                      ),
                      child: const Text(
                        "END TRIP",
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: Colors.redAccent,
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 1,
                        ),
                      ),
                    ),
                  ),
                ],

                const SizedBox(height: 100),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _buildBigButton(
    String title,
    String subtitle,
    IconData icon,
    Color color,
    VoidCallback onTap,
    Color cardColor,
  ) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: cardColor,
          borderRadius: BorderRadius.circular(28),
          border: Border.all(color: color.withValues(alpha: 0.35), width: 2),
          boxShadow: [
            BoxShadow(
              color: color.withValues(alpha: 0.06),
              blurRadius: 10,
              offset: const Offset(0, 4),
            )
          ],
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.12),
                shape: BoxShape.circle,
              ),
              child: Icon(icon, color: color, size: 28),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w900,
                      color: color,
                      fontStyle: FontStyle.italic,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    subtitle,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.bold,
                      color: Colors.grey,
                    ),
                  ),
                ],
              ),
            ),
            Icon(Icons.arrow_forward_ios, color: color, size: 17),
          ],
        ),
      ),
    ).animate().fadeIn().slideX(begin: 0.08);
  }
}