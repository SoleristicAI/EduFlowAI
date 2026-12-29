import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../staff_ops/widgets/staff_ops_widgets.dart';

const List<String> _kEventTypes = ['Holiday', 'Exam', 'PTM', 'Event'];

class AdminAcademicCalendarScreen extends StatefulWidget {
  const AdminAcademicCalendarScreen({super.key});

  @override
  State<AdminAcademicCalendarScreen> createState() =>
      _AdminAcademicCalendarScreenState();
}

class _AdminAcademicCalendarScreenState
    extends State<AdminAcademicCalendarScreen> {
  bool _loading = true;
  String _activeSession = '2026-2027';
  String _selectedSession = '2026-2027';
  List<String> _allSessions = ['2026-2027'];
  String _categoryFilter = 'ALL';
  List<Map<String, dynamic>> _events = [];

  @override
  void initState() {
    super.initState();
    _init();
  }

  void _snack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: const TextStyle(fontWeight: FontWeight.w700)),
        backgroundColor:
            isError ? StaffOpsColors.rose : StaffOpsColors.primaryDark,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _init() async {
    if (mounted) setState(() => _loading = true);
    try {
      final sessRes = await ApiClient.dio.get('/users/general/session-info');
      if (sessRes.data is Map) {
        final d = sessRes.data as Map;
        final active = (d['activeSession'] ?? '2026-2027').toString();
        final list = d['allAvailableSessions'] is List
            ? (d['allAvailableSessions'] as List)
                .map((e) => e.toString())
                .toList()
            : [active];
        if (!list.contains(active)) list.insert(0, active);
        _activeSession = active;
        _selectedSession = active;
        _allSessions = list;
      }
    } catch (_) {}
    await _fetchEvents();
  }

  Future<void> _fetchEvents() async {
    if (mounted) setState(() => _loading = true);
    try {
      final res = await ApiClient.dio.get(
        '/academic-calendar/all-events?session=${Uri.encodeComponent(_selectedSession)}',
      );
      if (!mounted) return;
      setState(() {
        _events = res.data is List
            ? (res.data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load academic calendar', isError: true);
    }
  }

  DateTime _parseEventDate(String? raw) {
    if (raw == null || raw.trim().isEmpty) return DateTime.now();
    final parts = raw.trim().split('-').map(int.tryParse).toList();
    if (parts.length == 3 && parts.every((e) => e != null)) {
      if (parts[0]! > 31) {
        return DateTime(parts[0]!, parts[1]!, parts[2]!);
      }
      return DateTime(parts[2]!, parts[1]!, parts[0]!);
    }
    return DateTime.now();
  }

  Future<void> _openEventSheet({Map<String, dynamic>? existing}) async {
    final bool isEdit = existing != null;
    final titleCtrl =
        TextEditingController(text: (existing?['title'] ?? '').toString());
    final descCtrl = TextEditingController(
        text: (existing?['description'] ?? '').toString());
    String eventType = (existing?['eventType'] ?? 'Holiday').toString();
    if (!_kEventTypes.contains(eventType)) eventType = 'Holiday';
    DateTime pickedDate = isEdit
        ? _parseEventDate(existing['date']?.toString())
        : DateTime.now();
    bool saving = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: StaffOpsColors.cardOf(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            final inputBg = StaffOpsColors.inputBgOf(ctx);
            final borderCol = StaffOpsColors.borderOf(ctx);
            final textPrimary = StaffOpsColors.textDarkOf(ctx);
            return Padding(
              padding: EdgeInsets.fromLTRB(
                18,
                18,
                18,
                MediaQuery.of(ctx).viewInsets.bottom + 20,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      isEdit ? 'Edit Academic Event' : 'Declare Academic Event',
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: titleCtrl,
                      style: TextStyle(color: textPrimary),
                      decoration: InputDecoration(
                        labelText: 'Event Title *',
                        hintText: 'e.g. Diwali Break / Term-1 PTM',
                        filled: true,
                        fillColor: inputBg,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: borderCol),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: borderCol),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      children: _kEventTypes.map((t) {
                        return ChoiceChip(
                          label: Text(t),
                          selected: eventType == t,
                          onSelected: (_) => setSheetState(() => eventType = t),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: () async {
                          final p = await showDatePicker(
                            context: ctx,
                            initialDate: pickedDate,
                            firstDate: isEdit ? DateTime(2023) : DateTime.now(),
                            lastDate: DateTime(2032),
                          );
                          if (p != null) {
                            setSheetState(() => pickedDate = p);
                          }
                        },
                        icon: const Icon(Icons.calendar_month_rounded, size: 17),
                        label: Text(
                          'Date: ${DateFormat('dd-MM-yyyy (EEE)').format(pickedDate)}',
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: descCtrl,
                      maxLines: 3,
                      style: TextStyle(color: textPrimary),
                      decoration: InputDecoration(
                        labelText: 'Description / Notes (Optional)',
                        filled: true,
                        fillColor: inputBg,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: borderCol),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: borderCol),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: saving
                            ? null
                            : () async {
                                if (titleCtrl.text.trim().isEmpty) {
                                  _snack('Event title is required.',
                                      isError: true);
                                  return;
                                }
                                setSheetState(() => saving = true);
                                final formattedDate =
                                    DateFormat('dd-MM-yyyy').format(pickedDate);
                                try {
                                  if (isEdit) {
                                    await ApiClient.dio.put(
                                      '/academic-calendar/${existing['_id']}',
                                      data: {
                                        'title': titleCtrl.text.trim(),
                                        'description': descCtrl.text.trim(),
                                        'eventType': eventType,
                                        'date': formattedDate,
                                      },
                                    );
                                  } else {
                                    await ApiClient.dio.post(
                                      '/academic-calendar/declare',
                                      data: {
                                        'title': titleCtrl.text.trim(),
                                        'description': descCtrl.text.trim(),
                                        'eventType': eventType,
                                        'date': formattedDate,
                                        'session': _selectedSession,
                                      },
                                    );
                                  }
                                  if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                                  _snack(isEdit
                                      ? 'Event updated!'
                                      : 'Event declared successfully!');
                                  _fetchEvents();
                                } on DioException catch (e) {
                                  setSheetState(() => saving = false);
                                  final msg = e.response?.data is Map
                                      ? (e.response?.data['message']
                                              ?.toString() ??
                                          'Save failed')
                                      : 'Save failed';
                                  _snack(msg, isError: true);
                                }
                              },
                        icon: const Icon(Icons.save_rounded, size: 17),
                        label: Text(saving
                            ? 'Saving...'
                            : (isEdit ? 'Update Event' : 'Declare Event')),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: StaffOpsColors.primaryDark,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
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

  Future<void> _deleteEvent(String id) async {
    try {
      await ApiClient.dio.delete('/academic-calendar/$id');
      _snack('Event deleted');
      _fetchEvents();
    } catch (_) {
      _snack('Failed to delete event', isError: true);
    }
  }

  Future<void> _confirmResetYear() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (dlgCtx) => AlertDialog(
        backgroundColor: StaffOpsColors.cardOf(dlgCtx),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        title: Text(
          'Reset Academic Year?',
          style: TextStyle(
            fontWeight: FontWeight.w900,
            color: StaffOpsColors.textDarkOf(dlgCtx),
          ),
        ),
        content: Text(
          'This will permanently wipe all calendar events for session $_selectedSession.',
          style: TextStyle(color: StaffOpsColors.textMutedOf(dlgCtx)),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dlgCtx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(dlgCtx, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: StaffOpsColors.rose,
              foregroundColor: Colors.white,
            ),
            child: const Text('Reset Year'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await ApiClient.dio.delete(
        '/academic-calendar/actions/reset-year?session=${Uri.encodeComponent(_selectedSession)}',
      );
      _snack('Calendar reset for $_selectedSession');
      _fetchEvents();
    } catch (_) {
      _snack('Reset failed', isError: true);
    }
  }

  Color _typeColor(String type) {
    switch (type) {
      case 'Holiday':
        return StaffOpsColors.rose;
      case 'Exam':
        return StaffOpsColors.amber;
      case 'PTM':
        return const Color(0xFF7C3AED);
      default:
        return StaffOpsColors.primary;
    }
  }

  @override
  Widget build(BuildContext context) {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final filtered = _categoryFilter == 'ALL'
        ? _events
        : _events.where((e) => e['eventType'] == _categoryFilter).toList();

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openEventSheet(),
        backgroundColor: StaffOpsColors.primaryDark,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add_rounded),
        label: const Text('Declare Event',
            style: TextStyle(fontWeight: FontWeight.w900)),
      ),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Academic Calendar',
            subtitle: 'Declare holidays, PTMs, exams & school events',
            onBack: () => Navigator.of(context).pop(),
            actions: [
              IconButton(
                onPressed: _confirmResetYear,
                tooltip: 'Reset Year',
                icon: const Icon(Icons.delete_sweep_rounded,
                    color: Colors.white),
              ),
            ],
            bottom: Row(
              children: [
                const Text(
                  'SESSION:',
                  style: TextStyle(
                    color: Colors.white70,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: _allSessions.map((s) {
                        final active = _selectedSession == s;
                        return Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: GestureDetector(
                            onTap: () {
                              setState(() => _selectedSession = s);
                              _fetchEvents();
                            },
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 11,
                                vertical: 6,
                              ),
                              decoration: BoxDecoration(
                                color: active
                                    ? Colors.white
                                    : Colors.white.withValues(alpha: 0.16),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                s == _activeSession ? '$s (Active)' : s,
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w900,
                                  color: active
                                      ? StaffOpsColors.primaryDark
                                      : Colors.white,
                                ),
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _fetchEvents,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 90),
                children: [
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: ['ALL', ..._kEventTypes].map((cat) {
                        return Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(
                            label: Text(cat == 'ALL'
                                ? 'All (${_events.length})'
                                : cat),
                            selected: _categoryFilter == cat,
                            onSelected: (_) =>
                                setState(() => _categoryFilter = cat),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 60),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (filtered.isEmpty)
                    const OpsEmptyState(
                      icon: Icons.event_note_rounded,
                      title: 'No Events Found',
                      message:
                          'Tap "Declare Event" below to add holidays, PTMs, or school events.',
                    )
                  else
                    ...filtered.map((ev) {
                      final type = (ev['eventType'] ?? 'Event').toString();
                      final color = _typeColor(type);
                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(color: borderCol),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                OpsStatusPill(text: type, color: color),
                                Text(
                                  (ev['date'] ?? '').toString(),
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w900,
                                    color: StaffOpsColors.primary,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              (ev['title'] ?? '').toString(),
                              style: TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w800,
                                color: textPrimary,
                              ),
                            ),
                            if ((ev['description'] ?? '')
                                .toString()
                                .trim()
                                .isNotEmpty) ...[
                              const SizedBox(height: 4),
                              Text(
                                ev['description'].toString(),
                                style: TextStyle(
                                  fontSize: 12,
                                  color: textMuted,
                                ),
                              ),
                            ],
                            const SizedBox(height: 6),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                TextButton.icon(
                                  onPressed: () =>
                                      _openEventSheet(existing: ev),
                                  icon:
                                      const Icon(Icons.edit_rounded, size: 15),
                                  label: const Text('Edit'),
                                ),
                                TextButton.icon(
                                  onPressed: () =>
                                      _deleteEvent(ev['_id'].toString()),
                                  icon: const Icon(Icons.delete_outline_rounded,
                                      size: 16),
                                  label: const Text('Delete'),
                                  style: TextButton.styleFrom(
                                    foregroundColor: StaffOpsColors.rose,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    }),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}