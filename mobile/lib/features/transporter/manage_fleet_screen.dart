import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

// Clean CSV Parser (handles quoted commas & Excel UTF-8 BOM)
List<List<String>> _parseCsvText(String rawText) {
  final clean = rawText.replaceFirst(RegExp(r'^\uFEFF'), '');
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

int _timeStrToMinutes(String t) {
  try {
    final parts = t.trim().toUpperCase().split(RegExp(r'\s+'));
    final hm = parts[0].split(':');
    int h = int.parse(hm[0]);
    final int m = int.parse(hm[1]);
    if (parts.length > 1) {
      if (parts[1] == 'PM' && h != 12) h += 12;
      if (parts[1] == 'AM' && h == 12) h = 0;
    }
    return (h * 60) + m;
  } catch (_) {
    return 0;
  }
}

class ManageFleetScreen extends ConsumerStatefulWidget {
  const ManageFleetScreen({super.key});

  @override
  ConsumerState<ManageFleetScreen> createState() => _ManageFleetScreenState();
}

class _ManageFleetScreenState extends ConsumerState<ManageFleetScreen> {
  bool isLoading = true;
  bool isSubmitting = false;
  int _activeTabIndex = 0; // 0: DRIVERS, 1: BUSES, 2: ROUTES

  String _driverSearch = '';
  String _busSearch = '';
  String _routeSearch = '';

  List<Map<String, dynamic>> drivers = [];
  List<Map<String, dynamic>> vehicles = [];
  List<Map<String, dynamic>> routes = [];

  @override
  void initState() {
    super.initState();
    _initData();
  }

  Future<void> _initData({bool isRefresh = false}) async {
    if (!isRefresh && mounted) setState(() => isLoading = true);
    try {
      final res = await Future.wait([
        ApiClient.dio.get('/transport/drivers'),
        ApiClient.dio.get('/transport/vehicles'),
        ApiClient.dio.get('/transport/routes'),
      ]);

      if (!mounted) return;
      setState(() {
        drivers = res[0].data is List
            ? (res[0].data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        vehicles = res[1].data is List
            ? (res[1].data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        routes = res[2].data is List
            ? (res[2].data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
      });
    } catch (_) {
      _showToast("Failed to sync fleet data!", isError: true);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  Future<void> _confirmDelete(String type, String id) async {
    if (!mounted) return;
    Navigator.pop(context);
    setState(() => isLoading = true);
    try {
      final String endpoint = type == 'DRIVER'
          ? '/transport/drivers/$id'
          : type == 'VEHICLE'
              ? '/transport/vehicles/$id'
              : '/transport/routes/$id';
      await ApiClient.dio.delete(endpoint);
      _showToast("$type deleted successfully!");
      await _initData(isRefresh: true);
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ??
              "Cannot delete! Item is currently assigned.")
          : "Cannot delete! Item is currently assigned.";
      _showToast(msg, isError: true);
    } catch (_) {
      _showToast("Delete failed!", isError: true);
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    final overlay = Overlay.of(context);
    late OverlayEntry entry;
    entry = OverlayEntry(
      builder: (ctx) => Positioned(
        top: MediaQuery.of(ctx).padding.top + 16,
        left: 18,
        right: 18,
        child: Material(
          color: Colors.transparent,
          child: Container(
            padding: const EdgeInsets.all(15),
            decoration: BoxDecoration(
              color:
                  isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
              borderRadius: BorderRadius.circular(20),
              boxShadow: const [
                BoxShadow(
                  color: Colors.black26,
                  blurRadius: 12,
                  offset: Offset(0, 5),
                ),
              ],
            ),
            child: Row(
              children: [
                Icon(
                  isError ? Icons.error_outline : Icons.check_circle_outline,
                  color: Colors.white,
                  size: 20,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    message,
                    style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 12,
                      color: Colors.white,
                    ),
                  ),
                ),
              ],
            ),
          )
              .animate()
              .fadeIn(duration: 250.ms)
              .slideY(begin: -0.4, end: 0, curve: Curves.easeOutBack),
        ),
      ),
    );
    overlay.insert(entry);
    Future.delayed(const Duration(seconds: 3), () {
      if (entry.mounted) entry.remove();
    });
  }

  void _handleBack() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go('/transporter/dashboard');
    }
  }

  int _calculateAge(dynamic dob) {
    if (dob == null || dob.toString().isEmpty) return 0;
    final birthDate = DateTime.tryParse(dob.toString());
    if (birthDate == null) return 0;
    final today = DateTime.now();
    int age = today.year - birthDate.year;
    if (today.month < birthDate.month ||
        (today.month == birthDate.month && today.day < birthDate.day)) {
      age--;
    }
    return age < 0 ? 0 : age;
  }

  String _getDriverName(dynamic driverData) {
    if (driverData == null) return 'No Driver Assigned';
    if (driverData is Map) return (driverData['name'] ?? 'Unknown').toString();
    final idStr = driverData.toString();
    for (final d in drivers) {
      if (d['_id']?.toString() == idStr) {
        return (d['name'] ?? 'Unknown').toString();
      }
    }
    return 'Unknown';
  }

  String _getVehicleId(dynamic vehicleData) {
    if (vehicleData == null) return '';
    if (vehicleData is Map) return (vehicleData['_id'] ?? '').toString();
    return vehicleData.toString();
  }

  String _getVehicleNumber(dynamic vehicleData) {
    if (vehicleData == null) return 'Not Assigned';
    if (vehicleData is Map) {
      return (vehicleData['vehicleNumber'] ?? 'Unknown').toString();
    }
    final idStr = vehicleData.toString();
    for (final v in vehicles) {
      if (v['_id']?.toString() == idStr) {
        return (v['vehicleNumber'] ?? 'Unknown').toString();
      }
    }
    return 'Unknown';
  }

  Map<String, dynamic>? _expiryBadge(String label, dynamic dtVal) {
    if (dtVal == null || dtVal.toString().isEmpty) return null;
    final dt = DateTime.tryParse(dtVal.toString());
    if (dt == null) return null;
    final diffDays = dt.difference(DateTime.now()).inDays;
    if (diffDays < 0) {
      return {'text': '$label EXPIRED', 'color': const Color(0xFFF43F5E)};
    }
    if (diffDays <= 15) {
      return {'text': '$label ${diffDays}d left', 'color': const Color(0xFFF59E0B)};
    }
    return null;
  }

  Future<void> _callPhone(String phone) async {
    final clean = phone.trim();
    if (clean.isEmpty) return;
    final uri = Uri.parse('tel:$clean');
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri);
    }
  }

  Future<void> _pickTime(
      BuildContext ctx, String current, Function(String) onPicked) async {
    TimeOfDay initialTime = const TimeOfDay(hour: 8, minute: 0);
    try {
      final mins = _timeStrToMinutes(current);
      initialTime = TimeOfDay(hour: (mins ~/ 60) % 24, minute: mins % 60);
    } catch (_) {}

    final picked = await showTimePicker(context: ctx, initialTime: initialTime);
    if (picked != null && ctx.mounted) {
      final now = DateTime.now();
      final dt =
          DateTime(now.year, now.month, now.day, picked.hour, picked.minute);
      onPicked(DateFormat('hh:mm a').format(dt));
    }
  }

  // ==================== MAP PIN PICKER FOR ROUTE STOPS ====================
  Future<LatLng?> _openStopPinPicker(double? initLat, double? initLng) async {
    LatLng picked = LatLng(initLat ?? 28.9931, initLng ?? 77.0151);
    bool sat = true;
    final mapCtrl = MapController();

    return showDialog<LatLng>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (dCtx, setDState) => Dialog(
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
          clipBehavior: Clip.hardEdge,
          child: SizedBox(
            height: 460,
            child: Column(
              children: [
                Container(
                  color: const Color(0xFF1E6FD9),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  child: Row(
                    children: [
                      const Expanded(
                        child: Text(
                          "Tap Map to Pin Stop",
                          style: TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w900,
                            fontSize: 13.5,
                          ),
                        ),
                      ),
                      IconButton(
                        onPressed: () async {
                          try {
                            final pos = await Geolocator.getCurrentPosition(
                              locationSettings: const LocationSettings(
                                accuracy: LocationAccuracy.high,
                              ),
                            );
                            final next = LatLng(pos.latitude, pos.longitude);
                            setDState(() => picked = next);
                            mapCtrl.move(next, 16);
                          } catch (_) {
                            _showToast("Enable GPS to use current location",
                                isError: true);
                          }
                        },
                        tooltip: "Use My GPS",
                        icon: const Icon(Icons.my_location_rounded,
                            color: Colors.white, size: 19),
                      ),
                      IconButton(
                        onPressed: () => setDState(() => sat = !sat),
                        tooltip: "Switch Layer",
                        icon: Icon(
                          sat ? Icons.map_rounded : Icons.satellite_alt_rounded,
                          color: Colors.white,
                          size: 19,
                        ),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: FlutterMap(
                    mapController: mapCtrl,
                    options: MapOptions(
                      initialCenter: picked,
                      initialZoom: 16,
                      maxZoom: 22,
                      onTap: (_, pt) => setDState(() => picked = pt),
                    ),
                    children: [
                      TileLayer(
                        urlTemplate: sat
                            ? 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'
                            : 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
                        userAgentPackageName: 'com.soleristicai.eduflowai',
                        maxZoom: 22,
                        maxNativeZoom: 20,
                      ),
                      MarkerLayer(
                        markers: [
                          Marker(
                            point: picked,
                            width: 38,
                            height: 38,
                            child: const Icon(
                              Icons.location_on_rounded,
                              color: Color(0xFFF43F5E),
                              size: 38,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          "${picked.latitude.toStringAsFixed(5)}, ${picked.longitude.toStringAsFixed(5)}",
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: () => Navigator.pop(ctx),
                        child: const Text("Cancel"),
                      ),
                      ElevatedButton(
                        onPressed: () => Navigator.pop(ctx, picked),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF42A5F5),
                          foregroundColor: Colors.white,
                        ),
                        child: const Text("Save Pin"),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ==================== BULK CSV UPLOAD MODAL (ALL 3 TABS) ====================
  String _sampleCsvFor(String type) {
    if (type == 'DRIVERS') {
      return 'Name,Phone,Gmail,CustomLoginId,Password,Gender,DOB,Address\n'
          'Ramesh Kumar,9876543210,ramesh.driver@gmail.com,ramesh@drv,Pass@123,Male,1988-05-14,Sector 15 Sonipat\n'
          'Suresh Singh,9876543211,suresh.driver@gmail.com,suresh@drv,Pass@123,Male,1990-08-20,Model Town Rohtak';
    }
    if (type == 'VEHICLES') {
      return 'VehicleNumber,SeatingCapacity,TrackingMode,DeviceId,Provider,InsuranceExpiry,PollutionExpiry,FitnessExpiry\n'
          'HR10AB1234,42,DRIVER_PHONE,,,2027-03-31,2027-01-15,2027-06-30\n'
          'HR10CD5678,36,HARDWARE_GPS,IMEI86420199,Traccar,2027-04-20,2027-02-10,2027-08-15';
    }
    return 'RouteName,VehicleNumber,StopName,MonthlyFee,PickupTime,DropTime,Lat,Lng\n'
        'NORTH CITY ROUTE,HR10AB1234,SECTOR 15 CHOWK,1200,07:25 AM,02:20 PM,28.9931,77.0151\n'
        'NORTH CITY ROUTE,HR10AB1234,MODEL TOWN GATE,1000,07:40 AM,02:10 PM,28.9885,77.0220';
  }

  void _openBulkCsvSheet(
    String type,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSec,
    Color inputBg,
  ) {
    List<List<String>> stagedRows = [];
    String fileName = '';
    bool running = false;
    double progress = 0;
    int successCount = 0;
    List<String> importErrors = [];
    bool done = false;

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
            borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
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
                            "BULK CSV UPLOAD • $type",
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                            ),
                          ),
                          Text(
                            "Upload Excel-exported .csv file to import in seconds",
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
                      onPressed: running ? null : () => Navigator.pop(sheetCtx),
                      icon: Icon(Icons.close_rounded, color: textPrimary),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () async {
                          await Clipboard.setData(
                            ClipboardData(text: _sampleCsvFor(type)),
                          );
                          _showToast("Sample $type CSV copied to clipboard!");
                        },
                        icon: const Icon(Icons.copy_rounded, size: 15),
                        label: const Text(
                          "Copy Sample CSV",
                          style: TextStyle(fontSize: 11.5),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: running
                            ? null
                            : () async {
                                const group = XTypeGroup(
                                  label: 'CSV Files',
                                  extensions: ['csv'],
                                );
                                final XFile? file = await openFile(
                                  acceptedTypeGroups: [group],
                                );
                                if (file == null) return;
                                final text = await file.readAsString();
                                final parsed = _parseCsvText(text);
                                if (parsed.length < 2) {
                                  _showToast(
                                    "CSV must have a header + at least 1 row!",
                                    isError: true,
                                  );
                                  return;
                                }
                                setModalState(() {
                                  fileName = file.name;
                                  stagedRows = parsed
                                      .sublist(1)
                                      .where((r) => r.any((c) => c.isNotEmpty))
                                      .toList();
                                  done = false;
                                  importErrors = [];
                                  successCount = 0;
                                });
                              },
                        icon: const Icon(Icons.upload_file_rounded, size: 16),
                        label: const Text(
                          "Choose CSV",
                          style: TextStyle(fontSize: 11.5),
                        ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF42A5F5),
                          foregroundColor: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: inputBg,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: cardBorder),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        "REQUIRED COLUMNS",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: textSec,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        _sampleCsvFor(type).split('\n').first,
                        style: TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w700,
                          color: textPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
                if (stagedRows.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF42A5F5).withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          "$fileName • ${stagedRows.length} row(s) ready",
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF42A5F5),
                          ),
                        ),
                        const SizedBox(height: 6),
                        ...stagedRows.take(4).toList().asMap().entries.map(
                              (e) => Text(
                                "${e.key + 1}. ${e.value.join(' | ')}",
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style:
                                    TextStyle(fontSize: 10.5, color: textPrimary),
                              ),
                            ),
                      ],
                    ),
                  ),
                ],
                if (running) ...[
                  const SizedBox(height: 12),
                  LinearProgressIndicator(value: progress),
                  const SizedBox(height: 6),
                  Center(
                    child: Text(
                      "Importing... ${(progress * 100).round()}%",
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: textSec,
                      ),
                    ),
                  ),
                ],
                if (done) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981).withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          "Imported $successCount record(s) successfully!"
                          "${importErrors.isNotEmpty ? ' (${importErrors.length} skipped)' : ''}",
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF10B981),
                          ),
                        ),
                        if (importErrors.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          ...importErrors.take(6).map(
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
                    onPressed: (running || stagedRows.isEmpty)
                        ? null
                        : () async {
                            setModalState(() {
                              running = true;
                              progress = 0;
                              successCount = 0;
                              importErrors = [];
                              done = false;
                            });

                            String col(List<String> r, int i) =>
                                i < r.length ? r[i].trim() : '';

                            if (type == 'DRIVERS') {
                              for (int i = 0; i < stagedRows.length; i++) {
                                final r = stagedRows[i];
                                try {
                                  await ApiClient.dio
                                      .post('/transport/drivers', data: {
                                    'name': col(r, 0),
                                    'phone': col(r, 1),
                                    'email': col(r, 2).toLowerCase(),
                                    'customId': col(r, 3).toLowerCase(),
                                    'password': col(r, 4),
                                    'gender': col(r, 5).isEmpty
                                        ? 'Male'
                                        : col(r, 5),
                                    if (col(r, 6).isNotEmpty) 'dob': col(r, 6),
                                    'address': col(r, 7),
                                  });
                                  successCount++;
                                } on DioException catch (e) {
                                  final m = e.response?.data is Map
                                      ? (e.response?.data['message']
                                              ?.toString() ??
                                          'Failed')
                                      : 'Failed';
                                  importErrors.add("Row ${i + 2}: $m");
                                } catch (_) {
                                  importErrors.add("Row ${i + 2}: Failed");
                                }
                                setModalState(() {
                                  progress = (i + 1) / stagedRows.length;
                                });
                              }
                            } else if (type == 'VEHICLES') {
                              for (int i = 0; i < stagedRows.length; i++) {
                                final r = stagedRows[i];
                                final mode =
                                    col(r, 2).toUpperCase() == 'HARDWARE_GPS'
                                        ? 'HARDWARE_GPS'
                                        : 'DRIVER_PHONE';
                                try {
                                  await ApiClient.dio
                                      .post('/transport/vehicles', data: {
                                    'vehicleNumber': col(r, 0).toUpperCase(),
                                    'seatingCapacity':
                                        int.tryParse(col(r, 1)) ?? 35,
                                    'trackingMode': mode,
                                    'gpsTracker': {
                                      'deviceId': col(r, 3),
                                      'provider': col(r, 4),
                                    },
                                    'insuranceExpiry': col(r, 5).isEmpty
                                        ? null
                                        : col(r, 5),
                                    'pollutionExpiry': col(r, 6).isEmpty
                                        ? null
                                        : col(r, 6),
                                    'fitnessExpiry': col(r, 7).isEmpty
                                        ? null
                                        : col(r, 7),
                                  });
                                  successCount++;
                                } on DioException catch (e) {
                                  final m = e.response?.data is Map
                                      ? (e.response?.data['message']
                                              ?.toString() ??
                                          'Failed')
                                      : 'Failed';
                                  importErrors.add("Row ${i + 2}: $m");
                                } catch (_) {
                                  importErrors.add("Row ${i + 2}: Failed");
                                }
                                setModalState(() {
                                  progress = (i + 1) / stagedRows.length;
                                });
                              }
                            } else {
                              final vehByNum = <String, String>{};
                              for (final v in vehicles) {
                                final vn = (v['vehicleNumber'] ?? '')
                                    .toString()
                                    .toUpperCase();
                                if (vn.isNotEmpty) {
                                  vehByNum[vn] = v['_id'].toString();
                                }
                              }
                              final grouped = <String, Map<String, dynamic>>{};
                              for (final r in stagedRows) {
                                final rName = col(r, 0).toUpperCase();
                                final vNum = col(r, 1).toUpperCase();
                                final sName = col(r, 2).toUpperCase();
                                if (rName.isEmpty || sName.isEmpty) continue;
                                grouped.putIfAbsent(
                                  rName,
                                  () => {
                                    'routeName': rName,
                                    'vehicleId': vehByNum[vNum],
                                    'stops': <Map<String, dynamic>>[],
                                  },
                                );
                                final lat = double.tryParse(col(r, 6));
                                final lng = double.tryParse(col(r, 7));
                                (grouped[rName]!['stops']
                                        as List<Map<String, dynamic>>)
                                    .add({
                                  'stopName': sName,
                                  'monthlyFee': num.tryParse(col(r, 3)) ?? 0,
                                  'pickupTime': col(r, 4).isEmpty
                                      ? '07:30 AM'
                                      : col(r, 4),
                                  'dropTime': col(r, 5).isEmpty
                                      ? '02:15 PM'
                                      : col(r, 5),
                                  if (lat != null && lng != null)
                                    'location': {'lat': lat, 'lng': lng},
                                });
                              }
                              final list = grouped.values.toList();
                              for (int i = 0; i < list.length; i++) {
                                try {
                                  await ApiClient.dio
                                      .post('/transport/routes', data: list[i]);
                                  successCount++;
                                } on DioException catch (e) {
                                  final m = e.response?.data is Map
                                      ? (e.response?.data['message']
                                              ?.toString() ??
                                          'Failed')
                                      : 'Failed';
                                  importErrors
                                      .add("${list[i]['routeName']}: $m");
                                } catch (_) {
                                  importErrors
                                      .add("${list[i]['routeName']}: Failed");
                                }
                                setModalState(() {
                                  progress = (i + 1) /
                                      (list.isEmpty ? 1 : list.length);
                                });
                              }
                            }

                            setModalState(() {
                              running = false;
                              done = true;
                            });
                            _initData(isRefresh: true);
                          },
                    icon: const Icon(Icons.cloud_upload_rounded, size: 18),
                    label: Text(
                      running
                          ? "Uploading..."
                          : "Import ${stagedRows.length} Record(s)",
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF1E6FD9),
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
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

  // ==================== MAIN BUILD ====================
  @override
  Widget build(BuildContext context) {
    if (isLoading && drivers.isEmpty && vehicles.isEmpty && routes.isEmpty) {
      return const CustomLoader();
    }

    final bool isDark = ref.watch(themeProvider) == ThemeMode.dark;
    final Color bgColor =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
    final Color cardColor = isDark ? const Color(0xFF1E293B) : Colors.white;
    final Color cardBorder =
        isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0);
    final Color textPrimary =
        isDark ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final Color textSec =
        isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final Color inputBg =
        isDark ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9);
    const Color accent = Color(0xFF42A5F5);

    final String activeType = _activeTabIndex == 0
        ? 'DRIVERS'
        : _activeTabIndex == 1
            ? 'VEHICLES'
            : 'ROUTES';

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: RefreshIndicator(
          color: accent,
          backgroundColor: cardColor,
          onRefresh: () => _initData(isRefresh: true),
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(
              parent: ClampingScrollPhysics(),
            ),
            slivers: [
              // MATCHING CURVED BLUE HEADER + 3-TAB BAR
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 20),
                  child: Stack(
                    clipBehavior: Clip.none,
                    alignment: Alignment.bottomCenter,
                    children: [
                      Container(
                        margin: const EdgeInsets.only(bottom: 28),
                        padding: EdgeInsets.fromLTRB(
                          20,
                          MediaQuery.of(context).padding.top + 16,
                          20,
                          52,
                        ),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            colors: isDark
                                ? const [Color(0xFF1E3A8A), Color(0xFF3B82F6)]
                                : const [Color(0xFF64B5F6), Color(0xFF42A5F5)],
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                          ),
                          borderRadius: const BorderRadius.vertical(
                            bottom: Radius.circular(48),
                          ),
                          boxShadow: const [
                            BoxShadow(
                              color: Colors.black12,
                              blurRadius: 14,
                              offset: Offset(0, 8),
                            ),
                          ],
                        ),
                        child: Row(
                          children: [
                            GestureDetector(
                              onTap: _handleBack,
                              child: Container(
                                padding: const EdgeInsets.all(11),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.2),
                                  borderRadius: BorderRadius.circular(15),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3),
                                  ),
                                ),
                                child: const Icon(Icons.arrow_back_rounded,
                                    color: Colors.white, size: 22),
                              ),
                            ),
                            const SizedBox(width: 12),
                            const Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    "Fleet Setup Studio",
                                    style: TextStyle(
                                      fontSize: 20,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      fontStyle: FontStyle.italic,
                                    ),
                                  ),
                                  Text(
                                    "DRIVERS • BUSES & GPS • ROUTES & PINS",
                                    style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w800,
                                      color: Colors.white70,
                                      letterSpacing: 1.2,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            GestureDetector(
                              onTap: () => _openBulkCsvSheet(
                                activeType,
                                cardColor,
                                cardBorder,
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
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3),
                                  ),
                                ),
                                child: const Row(
                                  mainAxisSize: MainAxisSize.min,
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
                      Positioned(
                        bottom: 0,
                        left: 18,
                        right: 18,
                        child: Container(
                          height: 56,
                          decoration: BoxDecoration(
                            color: cardColor,
                            borderRadius: BorderRadius.circular(28),
                            border: Border.all(color: cardBorder),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.08),
                                blurRadius: 12,
                              ),
                            ],
                          ),
                          child: LayoutBuilder(
                            builder: (ctx, constraints) {
                              final tabW = (constraints.maxWidth - 8) / 3;
                              return Stack(
                                children: [
                                  AnimatedPositioned(
                                    duration: const Duration(milliseconds: 260),
                                    curve: Curves.easeOut,
                                    top: 4,
                                    bottom: 4,
                                    left: 4 + (_activeTabIndex * tabW),
                                    width: tabW,
                                    child: Container(
                                      decoration: BoxDecoration(
                                        color: accent,
                                        borderRadius: BorderRadius.circular(24),
                                      ),
                                    ),
                                  ),
                                  Row(
                                    children: [
                                      _buildTabItem(
                                          0,
                                          "DRIVERS (${drivers.length})",
                                          Icons.people_alt_rounded,
                                          textSec),
                                      _buildTabItem(
                                          1,
                                          "BUSES (${vehicles.length})",
                                          Icons.directions_bus_rounded,
                                          textSec),
                                      _buildTabItem(
                                          2,
                                          "ROUTES (${routes.length})",
                                          Icons.map_rounded,
                                          textSec),
                                    ],
                                  ),
                                ],
                              );
                            },
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 18),
                sliver: SliverToBoxAdapter(
                  child: _activeTabIndex == 0
                      ? _buildDriversTab(isDark, cardColor, cardBorder,
                          textPrimary, textSec, inputBg)
                      : _activeTabIndex == 1
                          ? _buildVehiclesTab(isDark, cardColor, cardBorder,
                              textPrimary, textSec, inputBg)
                          : _buildRoutesTab(isDark, cardColor, cardBorder,
                              textPrimary, textSec, inputBg),
                ),
              ),
              const SliverToBoxAdapter(child: SizedBox(height: 90)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTabItem(int idx, String label, IconData icon, Color textSec) {
    final selected = _activeTabIndex == idx;
    return Expanded(
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => setState(() => _activeTabIndex = idx),
        child: Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 13.5, color: selected ? Colors.white : textSec),
                const SizedBox(width: 4),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: selected ? Colors.white : textSec,
                      fontSize: 9.5,
                      fontWeight: FontWeight.w900,
                      fontStyle: FontStyle.italic,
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

  // ==================== TAB 1: DRIVERS ====================
  Widget _buildDriversTab(bool isDark, Color cardColor, Color cardBorder,
      Color textPrimary, Color textSec, Color inputBg) {
    final q = _driverSearch.toLowerCase().trim();
    final filtered = drivers.where((d) {
      if (q.isEmpty) return true;
      return (d['name'] ?? '').toString().toLowerCase().contains(q) ||
          (d['phone'] ?? '').toString().contains(q) ||
          (d['customId'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    return Column(
      children: [
        _buildSectionHeader(
          "Drivers Directory",
          "${drivers.length} Active Drivers",
          "Add Driver",
          () => _showDriverSheet(
              null, isDark, cardColor, cardBorder, textPrimary, textSec, inputBg),
          () => _openBulkCsvSheet(
              'DRIVERS', cardColor, cardBorder, textPrimary, textSec, inputBg),
          cardColor,
          cardBorder,
          textPrimary,
          textSec,
        ),
        _buildSearchBar(
          "Search driver by name, phone or login ID...",
          (v) => setState(() => _driverSearch = v),
          cardColor,
          cardBorder,
          textPrimary,
          textSec,
        ),
        if (filtered.isEmpty) _buildEmptyState("No Driver Found", textSec),
        ...filtered.map((drv) {
          Map<String, dynamic>? assignedBus;
          for (final v in vehicles) {
            final drvId =
                v['driver'] is Map ? v['driver']['_id'] : v['driver'];
            if (drvId?.toString() == drv['_id']?.toString()) {
              assignedBus = v;
              break;
            }
          }
          final phone = (drv['phone'] ?? '').toString();
          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: cardBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF42A5F5).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: const Icon(Icons.person_rounded,
                          color: Color(0xFF42A5F5), size: 22),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (drv['name'] ?? '').toString().toUpperCase(),
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                            ),
                          ),
                          Text(
                            "ID: ${drv['customId'] ?? drv['employeeId'] ?? 'N/A'} • Age ${_calculateAge(drv['dob'])}",
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w700,
                              color: textSec,
                            ),
                          ),
                        ],
                      ),
                    ),
                    _buildActionButtons(
                      () => _showDriverSheet(drv, isDark, cardColor, cardBorder,
                          textPrimary, textSec, inputBg),
                      () => _showDeleteConfirmModal(
                        'DRIVER',
                        drv['_id'].toString(),
                        (drv['name'] ?? '').toString(),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    GestureDetector(
                      onTap: () => _callPhone(phone),
                      child: Row(
                        children: [
                          const Icon(Icons.phone_rounded,
                              size: 13, color: Color(0xFF10B981)),
                          const SizedBox(width: 5),
                          Text(
                            phone.isEmpty ? 'No Phone' : phone,
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFF10B981),
                            ),
                          ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 9, vertical: 4),
                      decoration: BoxDecoration(
                        color: (assignedBus != null
                                ? const Color(0xFF10B981)
                                : textSec)
                            .withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        assignedBus != null
                            ? "BUS: ${assignedBus['vehicleNumber']}"
                            : "UNASSIGNED",
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w900,
                          color: assignedBus != null
                              ? const Color(0xFF10B981)
                              : textSec,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ).animate().fadeIn().slideX(begin: 0.04);
        }),
      ],
    );
  }

  // ==================== TAB 2: BUSES & GPS ====================
  Widget _buildVehiclesTab(bool isDark, Color cardColor, Color cardBorder,
      Color textPrimary, Color textSec, Color inputBg) {
    final q = _busSearch.toLowerCase().trim();
    final filtered = vehicles.where((v) {
      if (q.isEmpty) return true;
      return (v['vehicleNumber'] ?? '').toString().toLowerCase().contains(q) ||
          _getDriverName(v['driver']).toLowerCase().contains(q) ||
          (v['gpsTracker']?['deviceId'] ?? '')
              .toString()
              .toLowerCase()
              .contains(q);
    }).toList();

    return Column(
      children: [
        _buildSectionHeader(
          "Buses & GPS",
          "${vehicles.length} Registered Vehicles",
          "Add Bus",
          () => _showBusSheet(
              null, isDark, cardColor, cardBorder, textPrimary, textSec, inputBg),
          () => _openBulkCsvSheet(
              'VEHICLES', cardColor, cardBorder, textPrimary, textSec, inputBg),
          cardColor,
          cardBorder,
          textPrimary,
          textSec,
          btnColor: Colors.teal,
        ),
        _buildSearchBar(
          "Search bus number, driver or GPS device ID...",
          (v) => setState(() => _busSearch = v),
          cardColor,
          cardBorder,
          textPrimary,
          textSec,
        ),
        if (filtered.isEmpty) _buildEmptyState("No Bus Found", textSec),
        ...filtered.map((bus) {
          final bool isHw = bus['trackingMode'] == 'HARDWARE_GPS';
          final docBadges = [
            _expiryBadge('Ins', bus['insuranceExpiry']),
            _expiryBadge('PUC', bus['pollutionExpiry']),
            _expiryBadge('Fit', bus['fitnessExpiry']),
          ].whereType<Map<String, dynamic>>().toList();

          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: cardBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF42A5F5).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: const Icon(Icons.directions_bus_rounded,
                          color: Color(0xFF42A5F5)),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (bus['vehicleNumber'] ?? '')
                                .toString()
                                .toUpperCase(),
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            children: [
                              _miniTag(
                                "${bus['seatingCapacity'] ?? 0} SEATS",
                                Colors.teal,
                              ),
                              _miniTag(
                                isHw
                                    ? "GPS BOX: ${bus['gpsTracker']?['deviceId'] ?? 'UNLINKED'}"
                                    : "PHONE GPS",
                                isHw
                                    ? const Color(0xFF7C3AED)
                                    : const Color(0xFF42A5F5),
                              ),
                              ...docBadges.map(
                                (b) => _miniTag(
                                  b['text'].toString(),
                                  b['color'] as Color,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    _buildActionButtons(
                      () => _showBusSheet(bus, isDark, cardColor, cardBorder,
                          textPrimary, textSec, inputBg),
                      () => _showDeleteConfirmModal(
                        'VEHICLE',
                        bus['_id'].toString(),
                        (bus['vehicleNumber'] ?? '').toString(),
                      ),
                    ),
                  ],
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  child: Divider(height: 1, color: cardBorder),
                ),
                Row(
                  children: [
                    Icon(Icons.person_rounded, size: 14, color: textSec),
                    const SizedBox(width: 6),
                    Text(
                      "DRIVER: ${_getDriverName(bus['driver']).toUpperCase()}",
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        color: textPrimary,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ).animate().fadeIn().slideX(begin: 0.04);
        }),
      ],
    );
  }

  // ==================== TAB 3: ROUTES & STOPS ====================
  Widget _buildRoutesTab(bool isDark, Color cardColor, Color cardBorder,
      Color textPrimary, Color textSec, Color inputBg) {
    final q = _routeSearch.toLowerCase().trim();
    final filtered = routes.where((r) {
      if (q.isEmpty) return true;
      final stops = r['stops'] is List ? r['stops'] as List : [];
      return (r['routeName'] ?? '').toString().toLowerCase().contains(q) ||
          _getVehicleNumber(r['vehicle']).toLowerCase().contains(q) ||
          stops.any((s) =>
              s is Map &&
              (s['stopName'] ?? '').toString().toLowerCase().contains(q));
    }).toList();

    return Column(
      children: [
        _buildSectionHeader(
          "Routes & Stops",
          "${routes.length} Active Routes",
          "New Route",
          () => _showRouteSheet(
              null, isDark, cardColor, cardBorder, textPrimary, textSec, inputBg),
          () => _openBulkCsvSheet(
              'ROUTES', cardColor, cardBorder, textPrimary, textSec, inputBg),
          cardColor,
          cardBorder,
          textPrimary,
          textSec,
        ),
        _buildSearchBar(
          "Search route, bus number or stop name...",
          (v) => setState(() => _routeSearch = v),
          cardColor,
          cardBorder,
          textPrimary,
          textSec,
        ),
        if (filtered.isEmpty) _buildEmptyState("No Route Found", textSec),
        ...filtered.map((route) {
          final vehMap = route['vehicle'] is Map
              ? Map<String, dynamic>.from(route['vehicle'] as Map)
              : null;
          final drvMap = vehMap?['driver'] is Map
              ? Map<String, dynamic>.from(vehMap!['driver'] as Map)
              : null;
          final stops = route['stops'] is List
              ? (route['stops'] as List)
                  .whereType()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList()
              : <Map<String, dynamic>>[];
          final int pinnedCount = stops
              .where((s) =>
                  s['location'] is Map &&
                  s['location']['lat'] is num &&
                  s['location']['lng'] is num)
              .length;
          final int cap = (vehMap?['seatingCapacity'] as num?)?.toInt() ?? 0;
          final int occ = (route['occupiedSeats'] as num?)?.toInt() ?? 0;

          return Container(
            margin: const EdgeInsets.only(bottom: 16),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: cardBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF6366F1).withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: const Icon(Icons.navigation_rounded,
                          color: Color(0xFF6366F1)),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (route['routeName'] ?? '').toString().toUpperCase(),
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w900,
                              color: textPrimary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            children: [
                              _miniTag(
                                "BUS: ${_getVehicleNumber(route['vehicle'])}",
                                const Color(0xFF42A5F5),
                              ),
                              _miniTag(
                                cap > 0 ? "SEATS: $occ/$cap" : "$occ RIDERS",
                                const Color(0xFF6366F1),
                              ),
                              _miniTag(
                                "$pinnedCount/${stops.length} PINNED",
                                pinnedCount == stops.length && stops.isNotEmpty
                                    ? const Color(0xFF10B981)
                                    : const Color(0xFFF59E0B),
                              ),
                            ],
                          ),
                          if (drvMap != null) ...[
                            const SizedBox(height: 6),
                            GestureDetector(
                              onTap: () =>
                                  _callPhone((drvMap['phone'] ?? '').toString()),
                              child: Text(
                                "Driver: ${drvMap['name']} • ${drvMap['phone'] ?? ''}",
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: Color(0xFF10B981),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    _buildActionButtons(
                      () => _showRouteSheet(route, isDark, cardColor, cardBorder,
                          textPrimary, textSec, inputBg),
                      () => _showDeleteConfirmModal(
                        'ROUTE',
                        route['_id'].toString(),
                        (route['routeName'] ?? '').toString(),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                ...stops.asMap().entries.map((entry) {
                  final idx = entry.key;
                  final st = entry.value;
                  final hasPin = st['location'] is Map &&
                      st['location']['lat'] is num &&
                      st['location']['lng'] is num;
                  return Container(
                    margin: const EdgeInsets.only(bottom: 7),
                    padding: const EdgeInsets.all(11),
                    decoration: BoxDecoration(
                      color: inputBg,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: cardBorder),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                "${idx + 1}. ${(st['stopName'] ?? '').toString().toUpperCase()}",
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w900,
                                  color: textPrimary,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                "₹${st['monthlyFee'] ?? 0}/mo • Pick: ${st['pickupTime'] ?? '--'} • Drop: ${st['dropTime'] ?? '--'}",
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: textSec,
                                ),
                              ),
                            ],
                          ),
                        ),
                        _miniTag(
                          hasPin ? "PIN ✓" : "NO PIN",
                          hasPin
                              ? const Color(0xFF10B981)
                              : const Color(0xFFF59E0B),
                        ),
                      ],
                    ),
                  );
                }),
              ],
            ),
          ).animate().fadeIn().slideX(begin: 0.04);
        }),
      ],
    );
  }

  // ==================== REUSABLE WIDGETS ====================
  Widget _miniTag(String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(7),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 9,
          fontWeight: FontWeight.w900,
          color: color,
        ),
      ),
    );
  }

  Widget _buildEmptyState(String msg, Color textSec) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 42),
      child: Center(
        child: Column(
          children: [
            Icon(Icons.search_off_rounded,
                size: 42, color: textSec.withValues(alpha: 0.5)),
            const SizedBox(height: 10),
            Text(
              msg.toUpperCase(),
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                color: textSec,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSectionHeader(
    String title,
    String subtitle,
    String addText,
    VoidCallback onAdd,
    VoidCallback onCsv,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSec, {
    Color btnColor = const Color(0xFF42A5F5),
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      margin: const EdgeInsets.only(bottom: 14),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: cardBorder),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title.toUpperCase(),
                  style: TextStyle(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w900,
                    color: textPrimary,
                  ),
                ),
                Text(
                  subtitle.toUpperCase(),
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w800,
                    color: textSec,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            onPressed: onCsv,
            tooltip: "Bulk CSV Upload",
            icon: const Icon(Icons.upload_file_rounded,
                color: Color(0xFF6366F1), size: 21),
          ),
          GestureDetector(
            onTap: onAdd,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
              decoration: BoxDecoration(
                color: btnColor.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                children: [
                  Icon(Icons.add_rounded, color: btnColor, size: 16),
                  const SizedBox(width: 4),
                  Text(
                    addText.toUpperCase(),
                    style: TextStyle(
                      color: btnColor,
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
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

  Widget _buildSearchBar(String hint, Function(String) onChanged,
      Color cardColor, Color cardBorder, Color textPrimary, Color textSec) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: cardBorder),
      ),
      child: TextField(
        onChanged: onChanged,
        style: TextStyle(
          fontWeight: FontWeight.w700,
          fontSize: 13,
          color: textPrimary,
        ),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: TextStyle(color: textSec, fontSize: 12.5),
          prefixIcon: Icon(Icons.search_rounded, color: textSec, size: 20),
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(vertical: 14),
        ),
      ),
    );
  }

  Widget _buildActionButtons(VoidCallback onEdit, VoidCallback onDelete) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        GestureDetector(
          onTap: onEdit,
          child: Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: const Color(0xFF42A5F5).withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(11),
            ),
            child: const Icon(Icons.edit_rounded,
                size: 16, color: Color(0xFF42A5F5)),
          ),
        ),
        const SizedBox(width: 6),
        GestureDetector(
          onTap: onDelete,
          child: Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: const Color(0xFFF43F5E).withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(11),
            ),
            child: const Icon(Icons.delete_outline_rounded,
                size: 16, color: Color(0xFFF43F5E)),
          ),
        ),
      ],
    );
  }

  Widget _buildLabel(String text, Color textSec) {
    return Padding(
      padding: const EdgeInsets.only(left: 6, bottom: 6, top: 12),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 10,
          fontWeight: FontWeight.w900,
          color: textSec,
          letterSpacing: 0.8,
        ),
      ),
    );
  }

  Widget _buildTextField(
    TextEditingController ctrl,
    String hint,
    Color inputBg,
    Color cardBorder,
    Color textPrimary,
    Color textSec, {
    bool isNumber = false,
    bool enabled = true,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: enabled ? inputBg : inputBg.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: cardBorder),
      ),
      child: TextField(
        controller: ctrl,
        enabled: enabled,
        keyboardType: isNumber ? TextInputType.number : TextInputType.text,
        style: TextStyle(
          fontWeight: FontWeight.w700,
          fontSize: 13,
          color: enabled ? textPrimary : textSec,
        ),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: TextStyle(color: textSec, fontSize: 12.5),
          border: InputBorder.none,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        ),
      ),
    );
  }

  void _showOptionsSheet(
    String title,
    List<Map<String, dynamic>> options,
    Function(String) onSelect,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSec,
  ) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => Container(
        height: MediaQuery.of(ctx).size.height * 0.55,
        decoration: BoxDecoration(
          color: cardColor,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
        ),
        padding: const EdgeInsets.fromLTRB(20, 22, 20, 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              "SELECT $title",
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w900,
                color: textPrimary,
              ),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: ListView.builder(
                itemCount: options.length,
                itemBuilder: (_, index) {
                  return GestureDetector(
                    onTap: () {
                      onSelect(options[index]['value'] ?? '');
                      Navigator.pop(ctx);
                    },
                    child: Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(15),
                      decoration: BoxDecoration(
                        color: cardColor,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: cardBorder),
                      ),
                      child: Text(
                        (options[index]['label'] ?? '').toUpperCase(),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          color: textPrimary,
                        ),
                      ),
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

  void _showDeleteConfirmModal(String type, String id, String name) {
    final isDark = ref.read(themeProvider) == ThemeMode.dark;
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: isDark ? const Color(0xFF1E293B) : Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
        title: Text(
          "DELETE $type?",
          style: TextStyle(
            fontWeight: FontWeight.w900,
            color: isDark ? Colors.white : const Color(0xFF1E293B),
          ),
        ),
        content: Text(
          "Permanently delete $name? This action cannot be undone.",
          style: TextStyle(
            color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
            fontWeight: FontWeight.w600,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text("CANCEL"),
          ),
          ElevatedButton(
            onPressed: () => _confirmDelete(type, id),
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFF43F5E),
              foregroundColor: Colors.white,
            ),
            child: const Text("DELETE"),
          ),
        ],
      ),
    );
  }

  // ==================== MODAL 1: ADD / EDIT DRIVER ====================
  void _showDriverSheet(
    Map<String, dynamic>? driver,
    bool isDark,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSec,
    Color inputBg,
  ) {
    final nameCtrl = TextEditingController(text: driver?['name'] ?? '');
    final phoneCtrl = TextEditingController(text: driver?['phone'] ?? '');
    final customIdCtrl =
        TextEditingController(text: driver?['customId'] ?? '');
    final emailCtrl = TextEditingController(text: driver?['email'] ?? '');
    final addressCtrl =
        TextEditingController(text: driver?['address']?['fullAddress'] ?? '');
    final passCtrl = TextEditingController();
    final confirmPassCtrl = TextEditingController();
    bool obscurePass = true;
    bool obscureConfirmPass = true;
    bool saving = false;

    DateTime selectedDob = driver?['dob'] != null
        ? (DateTime.tryParse(driver!['dob'].toString()) ?? DateTime(1990))
        : DateTime(1990);
    String gender = (driver?['gender'] ?? 'Male').toString();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => StatefulBuilder(
        builder: (ctx, setModalState) => Container(
          height: MediaQuery.of(ctx).size.height * 0.9,
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(34)),
          ),
          padding: EdgeInsets.fromLTRB(
            20,
            24,
            20,
            MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    driver == null ? "ADD NEW DRIVER" : "EDIT DRIVER",
                    style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w900,
                      color: textPrimary,
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(sheetCtx),
                    icon: Icon(Icons.close_rounded, color: textPrimary),
                  ),
                ],
              ),
              Expanded(
                child: ListView(
                  children: [
                    _buildLabel("FULL NAME *", textSec),
                    _buildTextField(nameCtrl, "e.g. Ramesh Singh", inputBg,
                        cardBorder, textPrimary, textSec),
                    _buildLabel("PHONE NUMBER *", textSec),
                    _buildTextField(phoneCtrl, "10-Digit Number", inputBg,
                        cardBorder, textPrimary, textSec,
                        isNumber: true),
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _buildLabel("DATE OF BIRTH", textSec),
                              GestureDetector(
                                onTap: () async {
                                  final p = await showDatePicker(
                                    context: ctx,
                                    initialDate: selectedDob,
                                    firstDate: DateTime(1950),
                                    lastDate: DateTime.now(),
                                  );
                                  if (p != null) {
                                    setModalState(() => selectedDob = p);
                                  }
                                },
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 14, vertical: 14),
                                  decoration: BoxDecoration(
                                    color: inputBg,
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        DateFormat('dd MMM yyyy')
                                            .format(selectedDob),
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w800,
                                          color: textPrimary,
                                        ),
                                      ),
                                      const Icon(Icons.calendar_today,
                                          size: 15, color: Color(0xFF42A5F5)),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _buildLabel("GENDER", textSec),
                              GestureDetector(
                                onTap: () => _showOptionsSheet(
                                  "GENDER",
                                  [
                                    {'label': 'Male', 'value': 'Male'},
                                    {'label': 'Female', 'value': 'Female'},
                                    {'label': 'Other', 'value': 'Other'},
                                  ],
                                  (val) => setModalState(() => gender = val),
                                  cardColor,
                                  cardBorder,
                                  textPrimary,
                                  textSec,
                                ),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 14, vertical: 14),
                                  decoration: BoxDecoration(
                                    color: inputBg,
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(color: cardBorder),
                                  ),
                                  child: Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        gender.toUpperCase(),
                                        style: TextStyle(
                                          fontWeight: FontWeight.w800,
                                          fontSize: 12,
                                          color: textPrimary,
                                        ),
                                      ),
                                      const Icon(Icons.keyboard_arrow_down,
                                          color: Color(0xFF42A5F5), size: 17),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    _buildLabel("GMAIL ADDRESS *", textSec),
                    _buildTextField(emailCtrl, "driver@gmail.com", inputBg,
                        cardBorder, textPrimary, textSec),
                    _buildLabel("HOME ADDRESS", textSec),
                    _buildTextField(addressCtrl, "Full Address", inputBg,
                        cardBorder, textPrimary, textSec),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xFF42A5F5).withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(
                          color:
                              const Color(0xFF42A5F5).withValues(alpha: 0.3),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            "DRIVER LOGIN CREDENTIALS",
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF42A5F5),
                            ),
                          ),
                          _buildLabel("CUSTOM LOGIN ID *", textSec),
                          _buildTextField(
                            customIdCtrl,
                            "e.g. ramesh@drv",
                            inputBg,
                            cardBorder,
                            textPrimary,
                            textSec,
                            enabled: driver == null,
                          ),
                          if (driver == null) ...[
                            _buildLabel("PASSWORD (MIN 6) *", textSec),
                            Container(
                              decoration: BoxDecoration(
                                color: inputBg,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: cardBorder),
                              ),
                              child: TextField(
                                controller: passCtrl,
                                obscureText: obscurePass,
                                onChanged: (_) => setModalState(() {}),
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 13,
                                  color: textPrimary,
                                ),
                                decoration: InputDecoration(
                                  hintText: "••••••",
                                  border: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(
                                      horizontal: 16, vertical: 14),
                                  suffixIcon: IconButton(
                                    icon: Icon(
                                      obscurePass
                                          ? Icons.visibility_off
                                          : Icons.visibility,
                                      size: 18,
                                      color: textSec,
                                    ),
                                    onPressed: () => setModalState(
                                        () => obscurePass = !obscurePass),
                                  ),
                                ),
                              ),
                            ),
                            _buildLabel("CONFIRM PASSWORD *", textSec),
                            Container(
                              decoration: BoxDecoration(
                                color: inputBg,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: cardBorder),
                              ),
                              child: TextField(
                                controller: confirmPassCtrl,
                                obscureText: obscureConfirmPass,
                                onChanged: (_) => setModalState(() {}),
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 13,
                                  color: textPrimary,
                                ),
                                decoration: InputDecoration(
                                  hintText: "••••••",
                                  border: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(
                                      horizontal: 16, vertical: 14),
                                  suffixIcon: IconButton(
                                    icon: Icon(
                                      obscureConfirmPass
                                          ? Icons.visibility_off
                                          : Icons.visibility,
                                      size: 18,
                                      color: textSec,
                                    ),
                                    onPressed: () => setModalState(() =>
                                        obscureConfirmPass =
                                            !obscureConfirmPass),
                                  ),
                                ),
                              ),
                            ),
                            if (passCtrl.text.isNotEmpty &&
                                confirmPassCtrl.text.isNotEmpty &&
                                passCtrl.text != confirmPassCtrl.text)
                              const Padding(
                                padding: EdgeInsets.only(top: 6, left: 6),
                                child: Text(
                                  "Passwords do not match!",
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFFF43F5E),
                                  ),
                                ),
                              ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),
                    ElevatedButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (nameCtrl.text.trim().isEmpty ||
                                  phoneCtrl.text.trim().isEmpty ||
                                  emailCtrl.text.trim().isEmpty ||
                                  customIdCtrl.text.trim().isEmpty) {
                                _showToast("Fill all required fields!",
                                    isError: true);
                                return;
                              }
                              if (driver == null &&
                                  (passCtrl.text.length < 6 ||
                                      passCtrl.text != confirmPassCtrl.text)) {
                                _showToast(
                                    "Valid matching password (6+ chars) required!",
                                    isError: true);
                                return;
                              }
                              setModalState(() => saving = true);
                              final payload = <String, dynamic>{
                                'name': nameCtrl.text.trim(),
                                'phone': phoneCtrl.text.trim(),
                                'dob': DateFormat('yyyy-MM-dd')
                                    .format(selectedDob),
                                'gender': gender,
                                'email': emailCtrl.text.trim().toLowerCase(),
                                'address': addressCtrl.text.trim(),
                                'customId': customIdCtrl.text
                                    .replaceAll(' ', '')
                                    .toLowerCase(),
                              };
                              if (driver == null) {
                                payload['password'] = passCtrl.text;
                              }
                              try {
                                if (driver == null) {
                                  await ApiClient.dio.post('/transport/drivers',
                                      data: payload);
                                  _showToast("Driver added!");
                                } else {
                                  await ApiClient.dio.put(
                                      '/transport/drivers/${driver['_id']}',
                                      data: payload);
                                  _showToast("Driver updated!");
                                }
                                if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                _initData(isRefresh: true);
                              } on DioException catch (e) {
                                setModalState(() => saving = false);
                                final m = e.response?.data is Map
                                    ? (e.response?.data['message']
                                            ?.toString() ??
                                        'Failed to save driver')
                                    : 'Failed to save driver';
                                _showToast(m, isError: true);
                              } catch (_) {
                                setModalState(() => saving = false);
                                _showToast("Failed to save driver",
                                    isError: true);
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF42A5F5),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 15),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(18),
                        ),
                      ),
                      child: Text(
                        saving ? "SAVING..." : "SAVE DRIVER",
                        style: const TextStyle(fontWeight: FontWeight.w900),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ==================== MODAL 2: ADD / EDIT BUS (GPS MODE + COMPLIANCE) ====================
  void _showBusSheet(
    Map<String, dynamic>? bus,
    bool isDark,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSec,
    Color inputBg,
  ) {
    final vehicleCtrl =
        TextEditingController(text: bus?['vehicleNumber'] ?? '');
    final capCtrl =
        TextEditingController(text: bus?['seatingCapacity']?.toString() ?? '');
    final deviceIdCtrl = TextEditingController(
      text: (bus?['gpsTracker']?['deviceId'] ?? '').toString(),
    );
    final providerCtrl = TextEditingController(
      text: (bus?['gpsTracker']?['provider'] ?? '').toString(),
    );
    String? selectedDriverId = bus?['driver'] is Map
        ? bus!['driver']['_id']?.toString()
        : bus?['driver']?.toString();
    String trackingMode = (bus?['trackingMode'] ?? 'DRIVER_PHONE').toString();

    DateTime? insExp = bus?['insuranceExpiry'] != null
        ? DateTime.tryParse(bus!['insuranceExpiry'].toString())
        : null;
    DateTime? pucExp = bus?['pollutionExpiry'] != null
        ? DateTime.tryParse(bus!['pollutionExpiry'].toString())
        : null;
    DateTime? fitExp = bus?['fitnessExpiry'] != null
        ? DateTime.tryParse(bus!['fitnessExpiry'].toString())
        : null;
    bool saving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => StatefulBuilder(
        builder: (ctx, setModalState) => Container(
          height: MediaQuery.of(ctx).size.height * 0.88,
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(34)),
          ),
          padding: EdgeInsets.fromLTRB(
            20,
            24,
            20,
            MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    bus == null ? "ADD NEW BUS" : "EDIT BUS & GPS",
                    style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w900,
                      color: textPrimary,
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(sheetCtx),
                    icon: Icon(Icons.close_rounded, color: textPrimary),
                  ),
                ],
              ),
              Expanded(
                child: ListView(
                  children: [
                    _buildLabel("BUS NUMBER PLATE *", textSec),
                    _buildTextField(vehicleCtrl, "e.g. HR10AB1234", inputBg,
                        cardBorder, textPrimary, textSec),
                    _buildLabel("TOTAL SEATS *", textSec),
                    _buildTextField(capCtrl, "e.g. 42", inputBg, cardBorder,
                        textPrimary, textSec,
                        isNumber: true),
                    _buildLabel("ASSIGN DRIVER (OPTIONAL)", textSec),
                    GestureDetector(
                      onTap: () {
                        final options = <Map<String, dynamic>>[
                          {'label': 'No Driver (Unassign)', 'value': ''},
                        ];
                        for (final d in drivers) {
                          Map<String, dynamic>? otherBus;
                          for (final v in vehicles) {
                            final dId = v['driver'] is Map
                                ? v['driver']['_id']
                                : v['driver'];
                            if (dId?.toString() == d['_id']?.toString() &&
                                v['_id']?.toString() !=
                                    bus?['_id']?.toString()) {
                              otherBus = v;
                              break;
                            }
                          }
                          final label = otherBus != null
                              ? "${d['name']} — Swap from ${otherBus['vehicleNumber']}"
                              : "${d['name']} — Available";
                          options
                              .add({'label': label, 'value': d['_id'].toString()});
                        }
                        _showOptionsSheet(
                          "DRIVER",
                          options,
                          (val) => setModalState(
                            () => selectedDriverId = val.isEmpty ? null : val,
                          ),
                          cardColor,
                          cardBorder,
                          textPrimary,
                          textSec,
                        );
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 16, vertical: 14),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: cardBorder),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Flexible(
                              child: Text(
                                selectedDriverId == null
                                    ? "SELECT DRIVER"
                                    : _getDriverName(selectedDriverId)
                                        .toUpperCase(),
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12.5,
                                  color: selectedDriverId == null
                                      ? textSec
                                      : textPrimary,
                                ),
                              ),
                            ),
                            const Icon(Icons.keyboard_arrow_down,
                                color: Color(0xFF42A5F5), size: 18),
                          ],
                        ),
                      ),
                    ),
                    _buildLabel("LIVE TRACKING SOURCE", textSec),
                    Row(
                      children: [
                        Expanded(
                          child: ChoiceChip(
                            label: const Text("Driver Phone"),
                            selected: trackingMode == 'DRIVER_PHONE',
                            onSelected: (_) => setModalState(
                                () => trackingMode = 'DRIVER_PHONE'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: ChoiceChip(
                            label: const Text("Hardware GPS"),
                            selected: trackingMode == 'HARDWARE_GPS',
                            onSelected: (_) => setModalState(
                                () => trackingMode = 'HARDWARE_GPS'),
                          ),
                        ),
                      ],
                    ),
                    if (trackingMode == 'HARDWARE_GPS') ...[
                      _buildLabel("GPS DEVICE ID / IMEI *", textSec),
                      _buildTextField(deviceIdCtrl, "e.g. IMEI86420199",
                          inputBg, cardBorder, textPrimary, textSec),
                      _buildLabel("PROVIDER (OPTIONAL)", textSec),
                      _buildTextField(providerCtrl, "e.g. Traccar / Millitrack",
                          inputBg, cardBorder, textPrimary, textSec),
                    ],
                    _buildLabel("COMPLIANCE EXPIRY DATES (OPTIONAL)", textSec),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () async {
                              final p = await showDatePicker(
                                context: ctx,
                                initialDate: insExp ?? DateTime.now(),
                                firstDate: DateTime(2020),
                                lastDate: DateTime(2035),
                              );
                              if (p != null) setModalState(() => insExp = p);
                            },
                            child: Text(
                              insExp == null
                                  ? "Insurance"
                                  : DateFormat('dd/MM/yy').format(insExp!),
                              style: const TextStyle(fontSize: 11),
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () async {
                              final p = await showDatePicker(
                                context: ctx,
                                initialDate: pucExp ?? DateTime.now(),
                                firstDate: DateTime(2020),
                                lastDate: DateTime(2035),
                              );
                              if (p != null) setModalState(() => pucExp = p);
                            },
                            child: Text(
                              pucExp == null
                                  ? "PUC"
                                  : DateFormat('dd/MM/yy').format(pucExp!),
                              style: const TextStyle(fontSize: 11),
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () async {
                              final p = await showDatePicker(
                                context: ctx,
                                initialDate: fitExp ?? DateTime.now(),
                                firstDate: DateTime(2020),
                                lastDate: DateTime(2035),
                              );
                              if (p != null) setModalState(() => fitExp = p);
                            },
                            child: Text(
                              fitExp == null
                                  ? "Fitness"
                                  : DateFormat('dd/MM/yy').format(fitExp!),
                              style: const TextStyle(fontSize: 11),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 22),
                    ElevatedButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (vehicleCtrl.text.trim().isEmpty ||
                                  capCtrl.text.trim().isEmpty) {
                                _showToast(
                                    "Bus Number and Capacity are required!",
                                    isError: true);
                                return;
                              }
                              if (trackingMode == 'HARDWARE_GPS' &&
                                  deviceIdCtrl.text.trim().isEmpty) {
                                _showToast("Enter GPS Device ID / IMEI!",
                                    isError: true);
                                return;
                              }
                              setModalState(() => saving = true);
                              final payload = <String, dynamic>{
                                'vehicleNumber': vehicleCtrl.text
                                    .replaceAll(' ', '')
                                    .toUpperCase(),
                                'seatingCapacity':
                                    int.tryParse(capCtrl.text.trim()) ?? 30,
                                'driverId': selectedDriverId,
                                'trackingMode': trackingMode,
                                'gpsTracker': {
                                  'deviceId': deviceIdCtrl.text.trim(),
                                  'provider': providerCtrl.text.trim(),
                                },
                                'insuranceExpiry': insExp != null
                                    ? DateFormat('yyyy-MM-dd').format(insExp!)
                                    : null,
                                'pollutionExpiry': pucExp != null
                                    ? DateFormat('yyyy-MM-dd').format(pucExp!)
                                    : null,
                                'fitnessExpiry': fitExp != null
                                    ? DateFormat('yyyy-MM-dd').format(fitExp!)
                                    : null,
                              };
                              try {
                                if (bus == null) {
                                  await ApiClient.dio.post(
                                      '/transport/vehicles',
                                      data: payload);
                                  _showToast("Bus added!");
                                } else {
                                  await ApiClient.dio.put(
                                      '/transport/vehicles/${bus['_id']}',
                                      data: payload);
                                  _showToast("Bus updated!");
                                }
                                if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                _initData(isRefresh: true);
                              } on DioException catch (e) {
                                setModalState(() => saving = false);
                                final m = e.response?.data is Map
                                    ? (e.response?.data['message']
                                            ?.toString() ??
                                        'Failed to save bus')
                                    : 'Failed to save bus';
                                _showToast(m, isError: true);
                              } catch (_) {
                                setModalState(() => saving = false);
                                _showToast("Failed to save bus", isError: true);
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.teal,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 15),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(18),
                        ),
                      ),
                      child: Text(
                        saving ? "SAVING..." : "SAVE BUS DETAILS",
                        style: const TextStyle(fontWeight: FontWeight.w900),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ==================== MODAL 3: CREATE / EDIT ROUTE (BULK PASTE + MAP PIN) ====================
  void _showRouteSheet(
    Map<String, dynamic>? route,
    bool isDark,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSec,
    Color inputBg,
  ) {
    final nameCtrl = TextEditingController(text: route?['routeName'] ?? '');
    final bulkPasteCtrl = TextEditingController();
    bool showBulkPaste = false;
    bool saving = false;

    String? selectedVehicleId = route?['vehicle'] is Map
        ? route!['vehicle']['_id']?.toString()
        : route?['vehicle']?.toString();

    final stopsList = <Map<String, dynamic>>[];
    if (route != null && route['stops'] is List) {
      for (final raw in (route['stops'] as List).whereType()) {
        stopsList.add({
          'stopName':
              TextEditingController(text: (raw['stopName'] ?? '').toString()),
          'monthlyFee':
              TextEditingController(text: (raw['monthlyFee'] ?? '').toString()),
          'pickupTime': (raw['pickupTime'] ?? '07:30 AM').toString(),
          'dropTime': (raw['dropTime'] ?? '02:15 PM').toString(),
          'lat': raw['location'] is Map
              ? (raw['location']['lat'] as num?)?.toDouble()
              : null,
          'lng': raw['location'] is Map
              ? (raw['location']['lng'] as num?)?.toDouble()
              : null,
        });
      }
    }
    if (stopsList.isEmpty) {
      stopsList.add({
        'stopName': TextEditingController(),
        'monthlyFee': TextEditingController(),
        'pickupTime': '07:30 AM',
        'dropTime': '02:15 PM',
        'lat': null,
        'lng': null,
      });
    }

    void sortStops() {
      stopsList.sort((a, b) => _timeStrToMinutes(a['pickupTime'].toString())
          .compareTo(_timeStrToMinutes(b['pickupTime'].toString())));
    }

    sortStops();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => StatefulBuilder(
        builder: (ctx, setModalState) => Container(
          height: MediaQuery.of(ctx).size.height * 0.92,
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(34)),
          ),
          padding: EdgeInsets.fromLTRB(
            20,
            24,
            20,
            MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    route == null ? "CREATE BUS ROUTE" : "EDIT ROUTE & STOPS",
                    style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w900,
                      color: textPrimary,
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(sheetCtx),
                    icon: Icon(Icons.close_rounded, color: textPrimary),
                  ),
                ],
              ),
              Expanded(
                child: ListView(
                  children: [
                    _buildLabel("ROUTE NAME *", textSec),
                    _buildTextField(nameCtrl, "e.g. NORTH CITY ROUTE", inputBg,
                        cardBorder, textPrimary, textSec),
                    _buildLabel("ASSIGN BUS (OPTIONAL)", textSec),
                    GestureDetector(
                      onTap: () {
                        final options = <Map<String, dynamic>>[
                          {'label': 'No Bus (Unassign)', 'value': ''},
                        ];
                        for (final v in vehicles) {
                          Map<String, dynamic>? assignedRt;
                          for (final r in routes) {
                            if (_getVehicleId(r['vehicle']) ==
                                    v['_id'].toString() &&
                                r['_id'].toString() !=
                                    route?['_id']?.toString()) {
                              assignedRt = r;
                              break;
                            }
                          }
                          final label = assignedRt != null
                              ? "${v['vehicleNumber']} — On ${assignedRt['routeName']}"
                              : "${v['vehicleNumber']} (${v['seatingCapacity']} Seats) — Free";
                          options
                              .add({'label': label, 'value': v['_id'].toString()});
                        }
                        _showOptionsSheet(
                          "BUS",
                          options,
                          (val) => setModalState(
                            () => selectedVehicleId = val.isEmpty ? null : val,
                          ),
                          cardColor,
                          cardBorder,
                          textPrimary,
                          textSec,
                        );
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 16, vertical: 14),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: cardBorder),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Flexible(
                              child: Text(
                                selectedVehicleId == null
                                    ? "SELECT BUS"
                                    : _getVehicleNumber(selectedVehicleId)
                                        .toUpperCase(),
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12.5,
                                  color: selectedVehicleId == null
                                      ? textSec
                                      : textPrimary,
                                ),
                              ),
                            ),
                            const Icon(Icons.keyboard_arrow_down,
                                color: Color(0xFF42A5F5), size: 18),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          "BUS STOPS (${stopsList.length})",
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w900,
                            color: textPrimary,
                          ),
                        ),
                        Row(
                          children: [
                            TextButton.icon(
                              onPressed: () => setModalState(
                                  () => showBulkPaste = !showBulkPaste),
                              icon: const Icon(Icons.playlist_add, size: 16),
                              label: const Text("Bulk Paste",
                                  style: TextStyle(fontSize: 11)),
                            ),
                            GestureDetector(
                              onTap: () => setModalState(() {
                                stopsList.add({
                                  'stopName': TextEditingController(),
                                  'monthlyFee': TextEditingController(),
                                  'pickupTime': '07:30 AM',
                                  'dropTime': '02:15 PM',
                                  'lat': null,
                                  'lng': null,
                                });
                                sortStops();
                              }),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF42A5F5)
                                      .withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Text(
                                  "+ STOP",
                                  style: TextStyle(
                                    color: Color(0xFF42A5F5),
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    if (showBulkPaste) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        margin: const EdgeInsets.only(bottom: 12),
                        decoration: BoxDecoration(
                          color:
                              const Color(0xFF6366F1).withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: const Color(0xFF6366F1)
                                .withValues(alpha: 0.35),
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              "1 Stop per line: StopName, Fee, PickupTime, DropTime, Lat(opt), Lng(opt)",
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w700,
                                color: Color(0xFF6366F1),
                              ),
                            ),
                            const SizedBox(height: 8),
                            TextField(
                              controller: bulkPasteCtrl,
                              maxLines: 3,
                              style: TextStyle(fontSize: 12, color: textPrimary),
                              decoration: InputDecoration(
                                hintText:
                                    "SECTOR 15 CHOWK, 1200, 07:20 AM, 02:25 PM\nMODEL TOWN, 1000, 07:35 AM, 02:10 PM",
                                filled: true,
                                fillColor: cardColor,
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(12),
                                ),
                              ),
                            ),
                            const SizedBox(height: 8),
                            ElevatedButton(
                              onPressed: () {
                                final rows = _parseCsvText(bulkPasteCtrl.text);
                                int added = 0;
                                setModalState(() {
                                  stopsList.removeWhere((s) =>
                                      (s['stopName'] as TextEditingController)
                                          .text
                                          .trim()
                                          .isEmpty);
                                  for (final cols in rows) {
                                    if (cols.isEmpty || cols[0].isEmpty) {
                                      continue;
                                    }
                                    stopsList.add({
                                      'stopName': TextEditingController(
                                          text: cols[0].toUpperCase()),
                                      'monthlyFee': TextEditingController(
                                          text: cols.length > 1
                                              ? cols[1]
                                              : '1000'),
                                      'pickupTime': cols.length > 2 &&
                                              cols[2].isNotEmpty
                                          ? cols[2]
                                          : '07:30 AM',
                                      'dropTime': cols.length > 3 &&
                                              cols[3].isNotEmpty
                                          ? cols[3]
                                          : '02:15 PM',
                                      'lat': cols.length > 4
                                          ? double.tryParse(cols[4])
                                          : null,
                                      'lng': cols.length > 5
                                          ? double.tryParse(cols[5])
                                          : null,
                                    });
                                    added++;
                                  }
                                  if (stopsList.isEmpty) {
                                    stopsList.add({
                                      'stopName': TextEditingController(),
                                      'monthlyFee': TextEditingController(),
                                      'pickupTime': '07:30 AM',
                                      'dropTime': '02:15 PM',
                                      'lat': null,
                                      'lng': null,
                                    });
                                  }
                                  sortStops();
                                  bulkPasteCtrl.clear();
                                  showBulkPaste = false;
                                });
                                if (added > 0) {
                                  _showToast("Added $added stop(s)!");
                                }
                              },
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFF6366F1),
                                foregroundColor: Colors.white,
                              ),
                              child: const Text("Parse & Add Stops"),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 8),
                    ...stopsList.asMap().entries.map((entry) {
                      final idx = entry.key;
                      final stop = entry.value;
                      final bool hasPin =
                          stop['lat'] != null && stop['lng'] != null;
                      return Container(
                        key: ObjectKey(stop),
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(color: cardBorder),
                        ),
                        child: Column(
                          children: [
                            Row(
                              children: [
                                Text(
                                  "STOP ${idx + 1}",
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                    color: Color(0xFF42A5F5),
                                  ),
                                ),
                                const Spacer(),
                                GestureDetector(
                                  onTap: () async {
                                    final pt = await _openStopPinPicker(
                                      (stop['lat'] as num?)?.toDouble(),
                                      (stop['lng'] as num?)?.toDouble(),
                                    );
                                    if (pt != null) {
                                      setModalState(() {
                                        stop['lat'] = pt.latitude;
                                        stop['lng'] = pt.longitude;
                                      });
                                    }
                                  },
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 9, vertical: 5),
                                    decoration: BoxDecoration(
                                      color: (hasPin
                                              ? const Color(0xFF10B981)
                                              : const Color(0xFF42A5F5))
                                          .withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(9),
                                    ),
                                    child: Text(
                                      hasPin ? "PINNED ✓" : "PIN ON MAP",
                                      style: TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w900,
                                        color: hasPin
                                            ? const Color(0xFF10B981)
                                            : const Color(0xFF42A5F5),
                                      ),
                                    ),
                                  ),
                                ),
                                if (stopsList.length > 1) ...[
                                  const SizedBox(width: 8),
                                  GestureDetector(
                                    onTap: () => setModalState(
                                        () => stopsList.removeAt(idx)),
                                    child: const Icon(
                                      Icons.delete_outline_rounded,
                                      color: Color(0xFFF43F5E),
                                      size: 18,
                                    ),
                                  ),
                                ],
                              ],
                            ),
                            const SizedBox(height: 8),
                            _buildTextField(
                              stop['stopName'] as TextEditingController,
                              "Stop Name *",
                              cardColor,
                              cardBorder,
                              textPrimary,
                              textSec,
                            ),
                            const SizedBox(height: 8),
                            _buildTextField(
                              stop['monthlyFee'] as TextEditingController,
                              "Monthly Fee (₹) *",
                              cardColor,
                              cardBorder,
                              textPrimary,
                              textSec,
                              isNumber: true,
                            ),
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Expanded(
                                  child: GestureDetector(
                                    onTap: () => _pickTime(
                                      ctx,
                                      stop['pickupTime'].toString(),
                                      (t) => setModalState(() {
                                        stop['pickupTime'] = t;
                                        sortStops();
                                      }),
                                    ),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 11),
                                      decoration: BoxDecoration(
                                        color: cardColor,
                                        borderRadius: BorderRadius.circular(14),
                                        border: Border.all(color: cardBorder),
                                      ),
                                      alignment: Alignment.center,
                                      child: Text(
                                        "Pick: ${stop['pickupTime']}",
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: GestureDetector(
                                    onTap: () => _pickTime(
                                      ctx,
                                      stop['dropTime'].toString(),
                                      (t) => setModalState(
                                          () => stop['dropTime'] = t),
                                    ),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                          vertical: 11),
                                      decoration: BoxDecoration(
                                        color: cardColor,
                                        borderRadius: BorderRadius.circular(14),
                                        border: Border.all(color: cardBorder),
                                      ),
                                      alignment: Alignment.center,
                                      child: Text(
                                        "Drop: ${stop['dropTime']}",
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w900,
                                          color: textPrimary,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    }),
                    const SizedBox(height: 18),
                    ElevatedButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (nameCtrl.text.trim().isEmpty) {
                                _showToast("Route Name is required!",
                                    isError: true);
                                return;
                              }
                              final finalStops = <Map<String, dynamic>>[];
                              for (final s in stopsList) {
                                final sn = (s['stopName']
                                        as TextEditingController)
                                    .text
                                    .trim();
                                final mf = (s['monthlyFee']
                                        as TextEditingController)
                                    .text
                                    .trim();
                                if (sn.isEmpty) continue;
                                finalStops.add({
                                  'stopName': sn.toUpperCase(),
                                  'monthlyFee': num.tryParse(mf) ?? 0,
                                  'pickupTime': s['pickupTime'].toString(),
                                  'dropTime': s['dropTime'].toString(),
                                  if (s['lat'] != null && s['lng'] != null)
                                    'location': {
                                      'lat': s['lat'],
                                      'lng': s['lng'],
                                    },
                                });
                              }
                              if (finalStops.isEmpty) {
                                _showToast("Add at least 1 valid stop!",
                                    isError: true);
                                return;
                              }
                              finalStops.sort((a, b) =>
                                  _timeStrToMinutes(a['pickupTime'].toString())
                                      .compareTo(_timeStrToMinutes(
                                          b['pickupTime'].toString())));

                              setModalState(() => saving = true);
                              final payload = <String, dynamic>{
                                'routeName': nameCtrl.text.trim().toUpperCase(),
                                'vehicleId': selectedVehicleId,
                                'stops': finalStops,
                              };
                              try {
                                if (route == null) {
                                  await ApiClient.dio.post('/transport/routes',
                                      data: payload);
                                  _showToast("Route created!");
                                } else {
                                  await ApiClient.dio.put(
                                      '/transport/routes/${route['_id']}',
                                      data: payload);
                                  _showToast("Route updated!");
                                }
                                if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                _initData(isRefresh: true);
                              } on DioException catch (e) {
                                setModalState(() => saving = false);
                                final m = e.response?.data is Map
                                    ? (e.response?.data['message']
                                            ?.toString() ??
                                        'Failed to save route')
                                    : 'Failed to save route';
                                _showToast(m, isError: true);
                              } catch (_) {
                                setModalState(() => saving = false);
                                _showToast("Failed to save route",
                                    isError: true);
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF42A5F5),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 15),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(18),
                        ),
                      ),
                      child: Text(
                        saving ? "SAVING..." : "SAVE ROUTE & STOPS",
                        style: const TextStyle(fontWeight: FontWeight.w900),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}