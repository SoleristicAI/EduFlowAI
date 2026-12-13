import 'dart:io';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:open_filex/open_filex.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../shared/widgets/custom_loader.dart';

class FinanceFeeSetup extends ConsumerStatefulWidget {
  const FinanceFeeSetup({super.key});

  @override
  ConsumerState<FinanceFeeSetup> createState() => _FinanceFeeSetupState();
}

class _FinanceFeeSetupState extends ConsumerState<FinanceFeeSetup> {
  bool isInitialLoading = true;
  bool isSaving = false;
  bool isExporting = false;

  String selectedClass = '';
  bool isEditMode = true;
  List<dynamic> configuredList = [];

  String fieldSearch = '';
  String fieldFilter = 'ALL'; // ALL | ACTIVE | MONTHLY | ONETIME | CUSTOM

  final List<Map<String, String>> standardCategories = [
    {'key': 'tuitionFees', 'label': 'Tuition Fees', 'desc': 'Main academic fee (monthly)', 'cycle': 'monthly'},
    {'key': 'admissionFees', 'label': 'Admission Fees', 'desc': 'One-time fee at joining', 'cycle': 'one-time'},
    {'key': 'registrationFees', 'label': 'Registration Fees', 'desc': 'Paid while applying admission', 'cycle': 'one-time'},
    {'key': 'annualCharges', 'label': 'Annual Charges', 'desc': 'Yearly maintenance & campus fee', 'cycle': 'one-time'},
    {'key': 'examinationFees', 'label': 'Examination Fees', 'desc': 'Charged during exams', 'cycle': 'one-time'},
    {'key': 'smartClassFees', 'label': 'Smart Class Fees', 'desc': 'Digital / smart board learning', 'cycle': 'monthly'},
    {'key': 'laboratoryFees', 'label': 'Laboratory Fees', 'desc': 'Science / Computer labs', 'cycle': 'monthly'},
    {'key': 'libraryFees', 'label': 'Library Fees', 'desc': 'Library resources', 'cycle': 'monthly'},
    {'key': 'activityFees', 'label': 'Activity Fees', 'desc': 'Sports, clubs & events', 'cycle': 'monthly'},
    {'key': 'developmentFees', 'label': 'Development Fees', 'desc': 'Infrastructure development', 'cycle': 'one-time'},
    {'key': 'securityFees', 'label': 'Security Fees', 'desc': 'Refundable deposit', 'cycle': 'one-time'},
    {'key': 'uniformFees', 'label': 'Uniform Fees', 'desc': 'School uniform set', 'cycle': 'one-time'},
    {'key': 'booksStationeryFees', 'label': 'Books & Stationery', 'desc': 'Study material', 'cycle': 'one-time'},
    {'key': 'idCardFees', 'label': 'ID Card Fees', 'desc': 'Student identification', 'cycle': 'one-time'},
    {'key': 'lateFees', 'label': 'Late Fees / Fine', 'desc': 'Delayed payment charge', 'cycle': 'one-time'},
    {'key': 'readmissionFees', 'label': 'Re-Admission Fees', 'desc': 'Rejoining student charge', 'cycle': 'one-time'},
    {'key': 'miscellaneousCharges', 'label': 'Miscellaneous Charges', 'desc': 'Extra trips, events, etc.', 'cycle': 'one-time'},
  ];

  final List<String> allClassList = [
    'Nursery', 'LKG', 'UKG',
    'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5',
    'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10',
    'Class 11', 'Class 12'
  ];

  late final Set<String> _standardKeySet;
  Map<String, Map<String, dynamic>> feeData = {};
  final Map<String, TextEditingController> _amountControllers = {};
  final NumberFormat _inr = NumberFormat('#,##,##0');

  @override
  void initState() {
    super.initState();
    _standardKeySet = standardCategories.map((e) => e['key']!).toSet();
    _loadDefaultFees();
    _fetchConfiguredList();
  }

  @override
  void dispose() {
    for (final c in _amountControllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  String _humanizeKey(String key) {
    final spaced = key.replaceAllMapped(
      RegExp(r'([A-Z])'),
      (m) => ' ${m.group(1)}',
    );
    if (spaced.isEmpty) return key;
    return '${spaced[0].toUpperCase()}${spaced.substring(1)}'.trim();
  }

  String _toCamelKey(String label) {
    final words = label
        .replaceAll(RegExp(r'[^a-zA-Z0-9\s]'), ' ')
        .trim()
        .split(RegExp(r'\s+'))
        .where((w) => w.isNotEmpty)
        .toList();
    if (words.isEmpty) return 'customFee${DateTime.now().millisecondsSinceEpoch}';
    return words.asMap().entries.map((e) {
      final w = e.value;
      if (e.key == 0) return w.toLowerCase();
      return '${w[0].toUpperCase()}${w.substring(1).toLowerCase()}';
    }).join();
  }

  Map<String, Map<String, dynamic>> _buildDefaultFees() {
    final Map<String, Map<String, dynamic>> map = {};
    for (final cat in standardCategories) {
      map[cat['key']!] = {
        'amount': 0,
        'isNone': false,
        'billingCycle': cat['cycle']!,
        'label': cat['label']!,
        'desc': cat['desc']!,
        'isCustom': false,
      };
    }
    return map;
  }

  Map<String, Map<String, dynamic>> _normalizeIncomingFees(
      Map<String, dynamic>? incoming) {
    final base = _buildDefaultFees();
    if (incoming != null) {
      incoming.forEach((key, val) {
        if (val is Map) {
          final isStd = _standardKeySet.contains(key);
          final stdMeta = isStd
              ? standardCategories.firstWhere((c) => c['key'] == key)
              : null;
          final bool isNone = val['isNone'] == true;
          final num amt = isNone ? 0 : ((val['amount'] ?? 0) as num);
          final String cycle =
              val['billingCycle'] == 'monthly' ? 'monthly' : 'one-time';
          base[key] = {
            'amount': amt,
            'isNone': isNone,
            'billingCycle': cycle,
            'label': (val['label'] ?? stdMeta?['label'] ?? _humanizeKey(key))
                .toString(),
            'desc': (val['desc'] ??
                    stdMeta?['desc'] ??
                    'Custom school fee component')
                .toString(),
            'isCustom': !isStd,
          };
        }
      });
    }
    return base;
  }

  void _syncControllers() {
    for (final c in _amountControllers.values) {
      c.dispose();
    }
    _amountControllers.clear();
    feeData.forEach((key, item) {
      final num amt = (item['amount'] ?? 0) as num;
      _amountControllers[key] = TextEditingController(
        text: amt == 0
            ? ''
            : (amt == amt.roundToDouble() ? amt.toInt().toString() : amt.toString()),
      );
    });
  }

  void _loadDefaultFees() {
    feeData = _buildDefaultFees();
    _syncControllers();
  }

  Future<void> _fetchConfiguredList({bool hideLoader = false}) async {
    if (!hideLoader && mounted) setState(() => isInitialLoading = true);
    try {
      final res = await ApiClient.dio.get('/fees/structure/list/all');
      if (mounted) {
        final List<dynamic> rawList = List<dynamic>.from(res.data ?? []);
        rawList.sort((a, b) {
          final i1 = allClassList.indexOf((a['className'] ?? '').toString());
          final i2 = allClassList.indexOf((b['className'] ?? '').toString());
          return (i1 == -1 ? 999 : i1).compareTo(i2 == -1 ? 999 : i2);
        });
        setState(() => configuredList = rawList);
      }
    } catch (_) {
      _showToast("Failed to load class structures", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _fetchStructure(String className, {bool editMode = true}) async {
    setState(() {
      selectedClass = className;
      isEditMode = editMode;
      fieldSearch = '';
      fieldFilter = 'ALL';
      isInitialLoading = true;
    });

    try {
      final res = await ApiClient.dio
          .get('/fees/structure/${Uri.encodeComponent(className)}');
      if (mounted) {
        if (res.data != null &&
            res.data['notFound'] != true &&
            res.data['fees'] is Map) {
          feeData = _normalizeIncomingFees(
              Map<String, dynamic>.from(res.data['fees']));
          _syncControllers();
        } else {
          _loadDefaultFees();
          isEditMode = true;
        }
      }
    } catch (_) {
      _showToast("Could not fetch structure", isError: true);
      _loadDefaultFees();
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _copyFromClass(String sourceClass) async {
    setState(() => isInitialLoading = true);
    try {
      final res = await ApiClient.dio
          .get('/fees/structure/${Uri.encodeComponent(sourceClass)}');
      if (mounted && res.data?['fees'] is Map) {
        setState(() {
          feeData = _normalizeIncomingFees(
              Map<String, dynamic>.from(res.data['fees']));
          _syncControllers();
          isEditMode = true;
        });
        _showToast("Copied structure from $sourceClass! Edit or Save now.");
      }
    } catch (_) {
      _showToast("Could not copy from $sourceClass", isError: true);
    } finally {
      if (mounted) setState(() => isInitialLoading = false);
    }
  }

  Future<void> _handleSaveSingle() async {
    if (selectedClass.isEmpty) {
      return _showToast("Select a class first!", isError: true);
    }
    setState(() => isSaving = true);
    try {
      await ApiClient.dio.post('/fees/structure/update', data: {
        'className': selectedClass,
        'fees': feeData,
      });
      _showToast("$selectedClass structure saved & locked! ✅");
      if (mounted) setState(() => isEditMode = false);
      await _fetchConfiguredList(hideLoader: true);
    } catch (_) {
      _showToast("Failed to save structure ❌", isError: true);
    } finally {
      if (mounted) setState(() => isSaving = false);
    }
  }

  Future<void> _handleBulkApply(List<String> targetClasses) async {
    if (targetClasses.isEmpty) return;
    setState(() => isSaving = true);
    try {
      for (final cls in targetClasses) {
        await ApiClient.dio.post('/fees/structure/update', data: {
          'className': cls,
          'fees': feeData,
        });
      }
      _showToast("Applied same fees to ${targetClasses.length} class(es)! ✅");
      if (mounted) setState(() => isEditMode = false);
      await _fetchConfiguredList(hideLoader: true);
    } catch (_) {
      _showToast("Bulk apply failed on some classes.", isError: true);
    } finally {
      if (mounted) setState(() => isSaving = false);
    }
  }

  Future<void> _exportAllCsv() async {
    if (configuredList.isEmpty) {
      _showToast("Configure at least 1 class first.", isError: true);
      return;
    }
    setState(() => isExporting = true);
    try {
      final Map<String, Map<String, Map<String, dynamic>>> classMap = {};
      final Map<String, Map<String, String>> customMeta = {};

      for (final item in configuredList) {
        final cls = item['className'].toString();
        final res = await ApiClient.dio
            .get('/fees/structure/${Uri.encodeComponent(cls)}');
        if (res.data?['fees'] is Map) {
          final norm =
              _normalizeIncomingFees(Map<String, dynamic>.from(res.data['fees']));
          classMap[cls] = norm;
          norm.forEach((k, v) {
            if (!_standardKeySet.contains(k) && !customMeta.containsKey(k)) {
              customMeta[k] = {
                'key': k,
                'label': (v['label'] ?? _humanizeKey(k)).toString(),
                'cycle': (v['billingCycle'] ?? 'one-time').toString(),
              };
            }
          });
        }
      }

      final cols = [...standardCategories, ...customMeta.values];
      String esc(dynamic v) => '"${(v ?? '').toString().replaceAll('"', '""')}"';
      final buf = StringBuffer();
      buf.writeln([
        'Class',
        ...cols.map((c) =>
            '${c['label']} (${c['cycle'] == 'monthly' ? 'Monthly' : 'One-Time'})')
      ].map(esc).join(','));

      for (final cls in allClassList) {
        final existing = classMap[cls];
        buf.writeln([
          cls,
          ...cols.map((c) {
            final item = existing?[c['key']];
            if (item == null || item['isNone'] == true) return 0;
            return item['amount'] ?? 0;
          })
        ].map(esc).join(','));
      }

      final dir = await getApplicationDocumentsDirectory();
      final file = File('${dir.path}/EduFlowAI_FeeStructure.csv');
      await file.writeAsString(buf.toString());

      if (mounted) {
        _showToast("School Fee Chart CSV exported! Opening...");
        await OpenFilex.open(file.path);
      }
    } catch (_) {
      _showToast("CSV export failed ❌", isError: true);
    } finally {
      if (mounted) setState(() => isExporting = false);
    }
  }

  void _showAddCustomFieldSheet(bool isDark) {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final amtCtrl = TextEditingController();
    String cycle = 'monthly';

    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            final bg = isDark ? const Color(0xFF1E293B) : Colors.white;
            final inputBg =
                isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);
            final border =
                isDark ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
            final txt = isDark ? Colors.white : const Color(0xFF0F172A);

            return Padding(
              padding: EdgeInsets.only(
                  bottom: MediaQuery.of(context).viewInsets.bottom),
              child: Container(
                padding: const EdgeInsets.fromLTRB(22, 14, 22, 26),
                decoration: BoxDecoration(
                  color: bg,
                  borderRadius:
                      const BorderRadius.vertical(top: Radius.circular(34)),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(
                      child: Container(
                        width: 46,
                        height: 5,
                        margin: const EdgeInsets.only(bottom: 18),
                        decoration: BoxDecoration(
                          color: isDark
                              ? const Color(0xFF334155)
                              : Colors.grey.shade300,
                          borderRadius: BorderRadius.circular(10),
                        ),
                      ),
                    ),
                    const Text("ADD CUSTOM FEE FIELD",
                        style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF42A5F5),
                            letterSpacing: 1)),
                    const SizedBox(height: 14),
                    _sheetInput(nameCtrl, "Fee Name (e.g. Robotics Lab, Hostel) *",
                        inputBg, border, txt),
                    const SizedBox(height: 10),
                    _sheetInput(descCtrl, "Short Description (Optional)",
                        inputBg, border, txt),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: _sheetInput(amtCtrl, "Amount (₹)", inputBg,
                              border, txt,
                              keyboardType: TextInputType.number),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Row(
                            children: [
                              Expanded(
                                child: GestureDetector(
                                  onTap: () =>
                                      setModalState(() => cycle = 'monthly'),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 13),
                                    decoration: BoxDecoration(
                                      color: cycle == 'monthly'
                                          ? const Color(0xFF42A5F5)
                                          : inputBg,
                                      borderRadius: BorderRadius.circular(14),
                                      border: Border.all(
                                        color: cycle == 'monthly'
                                            ? const Color(0xFF42A5F5)
                                            : border,
                                      ),
                                    ),
                                    child: Text("MONTHLY",
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                            fontSize: 9.5,
                                            fontWeight: FontWeight.w900,
                                            color: cycle == 'monthly'
                                                ? Colors.white
                                                : Colors.grey)),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Expanded(
                                child: GestureDetector(
                                  onTap: () =>
                                      setModalState(() => cycle = 'one-time'),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 13),
                                    decoration: BoxDecoration(
                                      color: cycle == 'one-time'
                                          ? Colors.amber
                                          : inputBg,
                                      borderRadius: BorderRadius.circular(14),
                                      border: Border.all(
                                        color: cycle == 'one-time'
                                            ? Colors.amber
                                            : border,
                                      ),
                                    ),
                                    child: Text("ONE-TIME",
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                            fontSize: 9.5,
                                            fontWeight: FontWeight.w900,
                                            color: cycle == 'one-time'
                                                ? Colors.white
                                                : Colors.grey)),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    GestureDetector(
                      onTap: () {
                        final label = nameCtrl.text.trim();
                        if (label.isEmpty) {
                          _showToast("Enter a fee name first!", isError: true);
                          return;
                        }
                        String key = _toCamelKey(label);
                        if (feeData.containsKey(key)) {
                          key = '$key${10 + Random().nextInt(89)}';
                        }
                        final num amt = num.tryParse(amtCtrl.text.trim()) ?? 0;
                        setState(() {
                          feeData[key] = {
                            'amount': amt < 0 ? 0 : amt,
                            'isNone': false,
                            'billingCycle': cycle,
                            'label': label,
                            'desc': descCtrl.text.trim().isEmpty
                                ? 'Custom school fee component'
                                : descCtrl.text.trim(),
                            'isCustom': true,
                          };
                          _amountControllers[key] = TextEditingController(
                              text: amt <= 0 ? '' : amt.toString());
                          isEditMode = true;
                        });
                        Navigator.pop(sheetCtx);
                        _showToast('Added "$label" — tap Save to lock it!');
                      },
                      child: Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(vertical: 15),
                        decoration: BoxDecoration(
                          color: const Color(0xFF42A5F5),
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: Text(
                          "ADD FIELD TO ${selectedClass.toUpperCase()}",
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w900,
                              color: Colors.white,
                              letterSpacing: 1.2),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  void _showCopyFromSheet(bool isDark) {
    final others = configuredList
        .map((c) => c['className'].toString())
        .where((c) => c != selectedClass)
        .toList();
    if (others.isEmpty) {
      _showToast("No other configured class available to copy.", isError: true);
      return;
    }
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => Container(
        padding: const EdgeInsets.fromLTRB(22, 14, 22, 26),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF1E293B) : Colors.white,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(34)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text("COPY STRUCTURE FROM CLASS",
                style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF42A5F5),
                    letterSpacing: 1.2)),
            const SizedBox(height: 14),
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 300),
              child: ListView(
                shrinkWrap: true,
                children: others.map((cls) {
                  return GestureDetector(
                    onTap: () {
                      Navigator.pop(sheetCtx);
                      _copyFromClass(cls);
                    },
                    child: Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 16, vertical: 14),
                      decoration: BoxDecoration(
                        color: isDark
                            ? const Color(0xFF0F172A)
                            : const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Text(cls.toUpperCase(),
                          style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w900,
                              color: isDark ? Colors.white : Colors.black87)),
                    ),
                  );
                }).toList(),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showBulkApplySheet(bool isDark) {
    final Set<String> targets = {selectedClass};
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            final bg = isDark ? const Color(0xFF1E293B) : Colors.white;
            final chipBg =
                isDark ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9);
            final txt = isDark ? Colors.white : Colors.black87;

            final presets = [
              {'label': 'Pre-Primary', 'list': ['Nursery', 'LKG', 'UKG']},
              {'label': 'Primary 1–5', 'list': ['Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5']},
              {'label': 'Middle 6–8', 'list': ['Class 6', 'Class 7', 'Class 8']},
              {'label': 'Senior 9–12', 'list': ['Class 9', 'Class 10', 'Class 11', 'Class 12']},
              {'label': 'All', 'list': allClassList},
            ];

            return Container(
              height: MediaQuery.of(context).size.height * 0.72,
              padding: const EdgeInsets.fromLTRB(22, 14, 22, 24),
              decoration: BoxDecoration(
                color: bg,
                borderRadius:
                    const BorderRadius.vertical(top: Radius.circular(36)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 46,
                      height: 5,
                      margin: const EdgeInsets.only(bottom: 16),
                      decoration: BoxDecoration(
                        color: isDark
                            ? const Color(0xFF334155)
                            : Colors.grey.shade300,
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                  ),
                  const Text("APPLY TO MULTIPLE CLASSES",
                      style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w900,
                          color: Color(0xFF42A5F5),
                          letterSpacing: 1)),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: presets.map((p) {
                      return GestureDetector(
                        onTap: () => setModalState(() {
                          targets
                            ..clear()
                            ..addAll(List<String>.from(p['list'] as List));
                        }),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 6),
                          decoration: BoxDecoration(
                            color: const Color(0xFF42A5F5).withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            p['label'].toString().toUpperCase(),
                            style: const TextStyle(
                                fontSize: 9.5,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF42A5F5)),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 14),
                  Expanded(
                    child: GridView.count(
                      crossAxisCount: 3,
                      crossAxisSpacing: 8,
                      mainAxisSpacing: 8,
                      childAspectRatio: 2.3,
                      children: allClassList.map((cls) {
                        final sel = targets.contains(cls);
                        return GestureDetector(
                          onTap: () => setModalState(() {
                            if (sel) {
                              targets.remove(cls);
                            } else {
                              targets.add(cls);
                            }
                          }),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8),
                            decoration: BoxDecoration(
                              color: sel ? const Color(0xFF42A5F5) : chipBg,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Flexible(
                                  child: Text(
                                    cls,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w900,
                                      color: sel ? Colors.white : txt,
                                    ),
                                  ),
                                ),
                                if (sel) ...[
                                  const SizedBox(width: 4),
                                  const Icon(Icons.check,
                                      size: 13, color: Colors.white),
                                ],
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  GestureDetector(
                    onTap: targets.isEmpty
                        ? null
                        : () {
                            Navigator.pop(sheetCtx);
                            _handleBulkApply(targets.toList());
                          },
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(vertical: 15),
                      decoration: BoxDecoration(
                        color: const Color(0xFF10B981),
                        borderRadius: BorderRadius.circular(18),
                      ),
                      child: Text(
                        "APPLY TO ${targets.length} CLASS(ES)",
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w900,
                            color: Colors.white,
                            letterSpacing: 1.2),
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

  Widget _sheetInput(TextEditingController ctrl, String hint, Color bg,
      Color border, Color textColor,
      {TextInputType keyboardType = TextInputType.text}) {
    return Container(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: border),
      ),
      child: TextField(
        controller: ctrl,
        keyboardType: keyboardType,
        style: TextStyle(
            fontSize: 13, fontWeight: FontWeight.w800, color: textColor),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: const TextStyle(fontSize: 12, color: Colors.grey),
          border: InputBorder.none,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        ),
      ),
    );
  }

  void _showToast(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(isError ? Icons.error : Icons.check_circle,
                color: Colors.white, size: 18),
            const SizedBox(width: 10),
            Expanded(
              child: Text(message,
                  style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontStyle: FontStyle.italic,
                      fontSize: 12)),
            ),
          ],
        ),
        backgroundColor:
            isError ? const Color(0xFFF43F5E) : const Color(0xFF10B981),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        margin: const EdgeInsets.all(16),
        duration: const Duration(seconds: 3),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (isInitialLoading) return const CustomLoader();

    final isDarkMode = ref.watch(themeProvider) == ThemeMode.dark;
    final bgColor =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9);
    final cardColor = isDarkMode ? const Color(0xFF1E293B) : Colors.white;
    final cardBorder =
        isDarkMode ? const Color(0xFF334155) : const Color(0xFFDDE3EA);
    final textPrimary =
        isDarkMode ? const Color(0xFFF8FAFC) : const Color(0xFF1E293B);
    final textSecondary =
        isDarkMode ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final inputBg =
        isDarkMode ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC);

    final configuredSet =
        configuredList.map((e) => e['className'].toString()).toSet();

    // Compute live totals for editor view
    num monthlyTotal = 0;
    num oneTimeTotal = 0;
    int activeHeads = 0;
    int customHeads = 0;

    final customEntries = feeData.entries
        .where((e) => !_standardKeySet.contains(e.key))
        .toList();
    final stdEntries = standardCategories
        .map((c) => MapEntry(c['key']!, feeData[c['key']!]!))
        .toList();
    final orderedEntries = [...customEntries, ...stdEntries];

    for (final e in orderedEntries) {
      final item = e.value;
      if (item['isCustom'] == true) customHeads++;
      if (item['isNone'] != true && ((item['amount'] ?? 0) as num) > 0) {
        activeHeads++;
        if (item['billingCycle'] == 'monthly') {
          monthlyTotal += (item['amount'] as num);
        } else {
          oneTimeTotal += (item['amount'] as num);
        }
      }
    }

    final filteredEntries = orderedEntries.where((e) {
      final item = e.value;
      final num amt = (item['amount'] ?? 0) as num;
      final bool isNone = item['isNone'] == true;
      if (fieldFilter == 'ACTIVE' && (isNone || amt <= 0)) return false;
      if (fieldFilter == 'MONTHLY' && item['billingCycle'] != 'monthly') {
        return false;
      }
      if (fieldFilter == 'ONETIME' && item['billingCycle'] != 'one-time') {
        return false;
      }
      if (fieldFilter == 'CUSTOM' && item['isCustom'] != true) return false;

      if (fieldSearch.trim().isNotEmpty) {
        final q = fieldSearch.toLowerCase().trim();
        final hay =
            '${item['label'] ?? ''} ${item['desc'] ?? ''} ${e.key}'.toLowerCase();
        if (!hay.contains(q)) return false;
      }
      return true;
    }).toList();

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (selectedClass.isNotEmpty) {
          setState(() => selectedClass = '');
        } else if (context.canPop()) {
          context.pop();
        } else {
          context.go('/finance/dashboard');
        }
      },
      child: Scaffold(
        backgroundColor: bgColor,
        body: RefreshIndicator(
          color: const Color(0xFF42A5F5),
          backgroundColor: cardColor,
          onRefresh: () async {
            await _fetchConfiguredList(hideLoader: true);
            if (selectedClass.isNotEmpty) {
              await _fetchStructure(selectedClass, editMode: isEditMode);
            }
          },
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(
                parent: ClampingScrollPhysics()),
            slivers: [
              SliverToBoxAdapter(
                child: Column(
                  children: [
                    // --- HEADER ---
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.only(
                          top: 56, bottom: 76, left: 20, right: 20),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: isDarkMode
                              ? [const Color(0xFF1E3A8A), const Color(0xFF3B82F6)]
                              : [const Color(0xFF64B5F6), const Color(0xFF42A5F5)],
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                        ),
                        borderRadius: const BorderRadius.vertical(
                            bottom: Radius.circular(48)),
                        boxShadow: const [
                          BoxShadow(
                              color: Colors.black12,
                              blurRadius: 14,
                              offset: Offset(0, 8))
                        ],
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          GestureDetector(
                            onTap: () {
                              if (selectedClass.isNotEmpty) {
                                setState(() => selectedClass = '');
                              } else if (context.canPop()) {
                                context.pop();
                              } else {
                                context.go('/finance/dashboard');
                              }
                            },
                            child: Container(
                              padding: const EdgeInsets.all(11),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(15),
                                border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3)),
                              ),
                              child: const Icon(Icons.arrow_back,
                                  color: Colors.white, size: 22),
                            ),
                          ),
                          Column(
                            children: [
                              Text(
                                selectedClass.isEmpty
                                    ? "Fee Structure"
                                    : selectedClass,
                                style: const TextStyle(
                                  fontSize: 23,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  fontStyle: FontStyle.italic,
                                ),
                              ),
                              Text(
                                selectedClass.isEmpty
                                    ? "${configuredList.length} / ${allClassList.length} CLASSES SET"
                                    : (isEditMode
                                        ? "EDITING • CUSTOM FIELDS ENABLED"
                                        : "SAVED & LOCKED"),
                                style: TextStyle(
                                  fontSize: 8.5,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white.withValues(alpha: 0.9),
                                  letterSpacing: 1.5,
                                ),
                              ),
                            ],
                          ),
                          GestureDetector(
                            onTap: isExporting ? null : _exportAllCsv,
                            child: Container(
                              padding: const EdgeInsets.all(11),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(15),
                                border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.3)),
                              ),
                              child: isExporting
                                  ? const SizedBox(
                                      width: 20,
                                      height: 20,
                                      child: CircularProgressIndicator(
                                          strokeWidth: 2, color: Colors.white),
                                    )
                                  : const Icon(Icons.table_view_rounded,
                                      color: Colors.white, size: 21),
                            ),
                          ),
                        ],
                      ),
                    ).animate().slideY(begin: -0.15, duration: 400.ms),

                    // --- BODY ---
                    Transform.translate(
                      offset: const Offset(0, -38),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        child: selectedClass.isEmpty
                            ? _buildClassDirectory(
                                configuredSet,
                                cardColor,
                                cardBorder,
                                textPrimary,
                                textSecondary,
                                inputBg,
                              )
                            : _buildEditorBody(
                                isDarkMode: isDarkMode,
                                cardColor: cardColor,
                                cardBorder: cardBorder,
                                textPrimary: textPrimary,
                                textSecondary: textSecondary,
                                inputBg: inputBg,
                                monthlyTotal: monthlyTotal,
                                oneTimeTotal: oneTimeTotal,
                                activeHeads: activeHeads,
                                customHeads: customHeads,
                                totalHeads: orderedEntries.length,
                                entries: filteredEntries,
                              ),
                      ),
                    ),
                    const SizedBox(height: 110),
                  ],
                ),
              ),
            ],
          ),
        ),
        floatingActionButton: (selectedClass.isNotEmpty && isEditMode)
            ? Padding(
                padding: const EdgeInsets.symmetric(horizontal: 18),
                child: Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: GestureDetector(
                        onTap: isSaving
                            ? null
                            : () => _showBulkApplySheet(isDarkMode),
                        child: Container(
                          height: 54,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: const Color(0xFF0F172A),
                            borderRadius: BorderRadius.circular(20),
                            boxShadow: const [
                              BoxShadow(
                                  color: Colors.black26,
                                  blurRadius: 10,
                                  offset: Offset(0, 4))
                            ],
                          ),
                          child: const Text(
                            "APPLY MULTI",
                            style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w900,
                                color: Colors.white,
                                letterSpacing: 1),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      flex: 3,
                      child: GestureDetector(
                        onTap: isSaving ? null : _handleSaveSingle,
                        child: Container(
                          height: 54,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF42A5F5), Color(0xFF1E6FD9)],
                            ),
                            borderRadius: BorderRadius.circular(20),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(0xFF42A5F5)
                                    .withValues(alpha: 0.4),
                                blurRadius: 12,
                                offset: const Offset(0, 4),
                              ),
                            ],
                          ),
                          child: isSaving
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(
                                      color: Colors.white, strokeWidth: 2.5),
                                )
                              : Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(Icons.save_rounded,
                                        color: Colors.white, size: 17),
                                    const SizedBox(width: 6),
                                    Text(
                                      "SAVE ${selectedClass.toUpperCase()}",
                                      style: const TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w900,
                                          color: Colors.white,
                                          letterSpacing: 1),
                                    ),
                                  ],
                                ),
                        ),
                      ),
                    ),
                  ],
                ),
              )
            : null,
        floatingActionButtonLocation: FloatingActionButtonLocation.centerFloat,
      ),
    );
  }

  Widget _buildClassDirectory(
    Set<String> configuredSet,
    Color cardColor,
    Color cardBorder,
    Color textPrimary,
    Color textSecondary,
    Color inputBg,
  ) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: cardBorder),
        boxShadow: const [
          BoxShadow(color: Colors.black12, blurRadius: 10, offset: Offset(0, 4))
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text("ALL SCHOOL CLASSES",
                  style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w900,
                      color: textSecondary,
                      letterSpacing: 1.3)),
              Text("TAP TO VIEW OR EDIT",
                  style: TextStyle(
                      fontSize: 9,
                      fontWeight: FontWeight.w900,
                      color: const Color(0xFF42A5F5).withValues(alpha: 0.9))),
            ],
          ),
          const SizedBox(height: 12),
          ...allClassList.map((cls) {
            final isSet = configuredSet.contains(cls);
            return Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: inputBg,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: isSet
                      ? const Color(0xFF10B981).withValues(alpha: 0.35)
                      : cardBorder,
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: GestureDetector(
                      onTap: () => _fetchStructure(cls, editMode: !isSet),
                      child: Row(
                        children: [
                          Container(
                            width: 10,
                            height: 10,
                            decoration: BoxDecoration(
                              color: isSet
                                  ? const Color(0xFF10B981)
                                  : Colors.grey.shade400,
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(cls.toUpperCase(),
                                  style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w900,
                                      color: textPrimary)),
                              Text(
                                isSet
                                    ? "Configured • Tap to View"
                                    : "Not configured • Tap to Setup",
                                style: TextStyle(
                                    fontSize: 9.5,
                                    fontWeight: FontWeight.w700,
                                    color: isSet
                                        ? const Color(0xFF10B981)
                                        : textSecondary),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: () => _fetchStructure(cls, editMode: true),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: const Color(0xFF42A5F5).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            isSet ? Icons.edit_rounded : Icons.add_rounded,
                            size: 14,
                            color: const Color(0xFF42A5F5),
                          ),
                          const SizedBox(width: 4),
                          Text(
                            isSet ? "EDIT" : "SETUP",
                            style: const TextStyle(
                                fontSize: 9.5,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF42A5F5)),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildEditorBody({
    required bool isDarkMode,
    required Color cardColor,
    required Color cardBorder,
    required Color textPrimary,
    required Color textSecondary,
    required Color inputBg,
    required num monthlyTotal,
    required num oneTimeTotal,
    required int activeHeads,
    required int customHeads,
    required int totalHeads,
    required List<MapEntry<String, Map<String, dynamic>>> entries,
  }) {
    return Column(
      children: [
        // 1. LIVE SUMMARY STRIP
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: const Color(0xFF0F172A),
            borderRadius: BorderRadius.circular(24),
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text("MONTHLY",
                        style: TextStyle(
                            fontSize: 8.5,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF93C5FD))),
                    Text("₹${_inr.format(monthlyTotal)}/mo",
                        style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            color: Colors.white)),
                  ],
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text("ONE-TIME",
                        style: TextStyle(
                            fontSize: 8.5,
                            fontWeight: FontWeight.w900,
                            color: Colors.amberAccent)),
                    Text("₹${_inr.format(oneTimeTotal)}",
                        style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            color: Colors.white)),
                  ],
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    const Text("YEARLY EST.",
                        style: TextStyle(
                            fontSize: 8.5,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF6EE7B7))),
                    Text("₹${_inr.format(monthlyTotal * 12 + oneTimeTotal)}",
                        style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF34D399))),
                  ],
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 12),

        // 2. POWER TOOLBAR (Edit / + Custom Field / Copy From / Apply Multiple)
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (!isEditMode)
              _toolPill(
                "EDIT CLASS",
                Icons.edit_rounded,
                const Color(0xFF42A5F5),
                Colors.white,
                () => setState(() => isEditMode = true),
              )
            else
              _toolPill(
                "ADD CUSTOM FIELD",
                Icons.add_circle_outline_rounded,
                const Color(0xFF6366F1),
                Colors.white,
                () => _showAddCustomFieldSheet(isDarkMode),
              ),
            if (configuredList.isNotEmpty)
              _toolPill(
                "COPY FROM",
                Icons.copy_rounded,
                cardColor,
                textPrimary,
                () => _showCopyFromSheet(isDarkMode),
                borderColor: cardBorder,
              ),
            _toolPill(
              "APPLY TO MULTI",
              Icons.layers_rounded,
              const Color(0xFF10B981),
              Colors.white,
              () => _showBulkApplySheet(isDarkMode),
            ),
          ],
        ),

        const SizedBox(height: 12),

        // 3. SEARCH & FILTER PILLS
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: cardBorder),
          ),
          child: Column(
            children: [
              Container(
                decoration: BoxDecoration(
                  color: inputBg,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: cardBorder),
                ),
                child: TextField(
                  onChanged: (v) => setState(() => fieldSearch = v),
                  style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: textPrimary),
                  decoration: InputDecoration(
                    prefixIcon: Icon(Icons.search_rounded,
                        size: 18, color: textSecondary),
                    hintText: "Filter fee heads (Tuition, Lab, Custom)...",
                    hintStyle: TextStyle(fontSize: 11.5, color: textSecondary),
                    border: InputBorder.none,
                    contentPadding: const EdgeInsets.symmetric(vertical: 12),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    {'id': 'ALL', 'label': 'ALL ($totalHeads)'},
                    {'id': 'ACTIVE', 'label': 'ACTIVE ($activeHeads)'},
                    {'id': 'MONTHLY', 'label': 'MONTHLY'},
                    {'id': 'ONETIME', 'label': 'ONE-TIME'},
                    if (customHeads > 0)
                      {'id': 'CUSTOM', 'label': 'CUSTOM ($customHeads)'},
                  ].map((tab) {
                    final active = fieldFilter == tab['id'];
                    return GestureDetector(
                      onTap: () => setState(() => fieldFilter = tab['id']!),
                      child: Container(
                        margin: const EdgeInsets.only(right: 6),
                        padding: const EdgeInsets.symmetric(
                            horizontal: 11, vertical: 6),
                        decoration: BoxDecoration(
                          color: active ? const Color(0xFF42A5F5) : inputBg,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                              color: active
                                  ? const Color(0xFF42A5F5)
                                  : cardBorder),
                        ),
                        child: Text(
                          tab['label']!,
                          style: TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w900,
                              color: active ? Colors.white : textSecondary),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 14),

        // 4. FEE CARDS
        ...entries.map((entry) {
          final key = entry.key;
          final item = entry.value;
          final bool isNone = item['isNone'] == true;
          final bool isCustom = item['isCustom'] == true;
          final String cycle = (item['billingCycle'] ?? 'one-time').toString();
          final ctrl = _amountControllers.putIfAbsent(
            key,
            () => TextEditingController(
                text: (item['amount'] ?? 0) == 0
                    ? ''
                    : item['amount'].toString()),
          );

          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: isNone ? inputBg : cardColor,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(
                color: isNone
                    ? cardBorder
                    : (((item['amount'] ?? 0) as num) > 0
                        ? const Color(0xFF42A5F5).withValues(alpha: 0.45)
                        : cardBorder),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Flexible(
                                child: Text(
                                  (item['label'] ?? _humanizeKey(key))
                                      .toString()
                                      .toUpperCase(),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w900,
                                    color:
                                        isNone ? textSecondary : textPrimary,
                                    decoration: isNone
                                        ? TextDecoration.lineThrough
                                        : null,
                                  ),
                                ),
                              ),
                              if (isCustom) ...[
                                const SizedBox(width: 6),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF6366F1)
                                        .withValues(alpha: 0.15),
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: const Text("CUSTOM",
                                      style: TextStyle(
                                          fontSize: 8,
                                          fontWeight: FontWeight.w900,
                                          color: Color(0xFF6366F1))),
                                ),
                              ],
                            ],
                          ),
                          const SizedBox(height: 2),
                          Text(
                            (item['desc'] ?? 'Fee component').toString(),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w600,
                                color: textSecondary),
                          ),
                        ],
                      ),
                    ),
                    if (isCustom && isEditMode)
                      GestureDetector(
                        onTap: () {
                          setState(() {
                            feeData.remove(key);
                            _amountControllers.remove(key)?.dispose();
                          });
                        },
                        child: Container(
                          padding: const EdgeInsets.all(6),
                          margin: const EdgeInsets.only(right: 6),
                          decoration: BoxDecoration(
                            color:
                                const Color(0xFFF43F5E).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Icon(Icons.delete_outline_rounded,
                              size: 15, color: Color(0xFFF43F5E)),
                        ),
                      ),
                    GestureDetector(
                      onTap: !isEditMode
                          ? null
                          : () {
                              setState(() {
                                final nextNone = !isNone;
                                feeData[key]!['isNone'] = nextNone;
                                if (nextNone) {
                                  feeData[key]!['amount'] = 0;
                                  ctrl.clear();
                                }
                              });
                            },
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: isNone
                              ? cardBorder
                              : const Color(0xFF10B981).withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          isNone ? "N/A" : "ACTIVE",
                          style: TextStyle(
                            fontSize: 9,
                            fontWeight: FontWeight.w900,
                            color: isNone
                                ? textSecondary
                                : const Color(0xFF10B981),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: Container(
                        decoration: BoxDecoration(
                          color: isNone ? cardColor : inputBg,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: cardBorder),
                        ),
                        child: TextField(
                          controller: ctrl,
                          enabled: isEditMode && !isNone,
                          keyboardType: TextInputType.number,
                          style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w900,
                              color: isNone ? textSecondary : textPrimary),
                          decoration: InputDecoration(
                            prefixIcon: Padding(
                              padding:
                                  const EdgeInsets.only(left: 12, right: 6),
                              child: Icon(Icons.currency_rupee,
                                  size: 18,
                                  color: isNone
                                      ? textSecondary
                                      : const Color(0xFF42A5F5)),
                            ),
                            prefixIconConstraints: const BoxConstraints(
                                minWidth: 0, minHeight: 0),
                            hintText: "0",
                            border: InputBorder.none,
                            contentPadding:
                                const EdgeInsets.symmetric(vertical: 12),
                          ),
                          onChanged: (val) {
                            setState(() {
                              feeData[key]!['amount'] =
                                  val.isEmpty ? 0 : (num.tryParse(val) ?? 0);
                            });
                          },
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    // 1-Tap Monthly vs One-Time Toggle
                    Container(
                      padding: const EdgeInsets.all(3),
                      decoration: BoxDecoration(
                        color: inputBg,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: cardBorder),
                      ),
                      child: Row(
                        children: [
                          GestureDetector(
                            onTap: (!isEditMode || isNone)
                                ? null
                                : () => setState(
                                    () => feeData[key]!['billingCycle'] = 'monthly'),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 9, vertical: 8),
                              decoration: BoxDecoration(
                                color: cycle == 'monthly'
                                    ? const Color(0xFF42A5F5)
                                    : Colors.transparent,
                                borderRadius: BorderRadius.circular(9),
                              ),
                              child: Text("MO",
                                  style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w900,
                                      color: cycle == 'monthly'
                                          ? Colors.white
                                          : textSecondary)),
                            ),
                          ),
                          GestureDetector(
                            onTap: (!isEditMode || isNone)
                                ? null
                                : () => setState(() =>
                                    feeData[key]!['billingCycle'] = 'one-time'),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 9, vertical: 8),
                              decoration: BoxDecoration(
                                color: cycle == 'one-time'
                                    ? Colors.amber
                                    : Colors.transparent,
                                borderRadius: BorderRadius.circular(9),
                              ),
                              child: Text("1X",
                                  style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w900,
                                      color: cycle == 'one-time'
                                          ? Colors.white
                                          : textSecondary)),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          );
        }),
      ],
    );
  }

  Widget _toolPill(String label, IconData icon, Color bg, Color fg,
      VoidCallback onTap,
      {Color? borderColor}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 9),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(14),
          border: borderColor != null ? Border.all(color: borderColor) : null,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: fg),
            const SizedBox(width: 5),
            Text(label,
                style: TextStyle(
                    fontSize: 10, fontWeight: FontWeight.w900, color: fg)),
          ],
        ),
      ),
    );
  }
}