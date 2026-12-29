import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import '../../../core/network/api_client.dart';
import '../../staff_ops/widgets/staff_ops_widgets.dart';

const List<String> _kTitlePresets = [
  'UNIT TEST - I',
  'MID-TERM EXAMINATION',
  'HALF YEARLY EXAMINATION',
  'PRE-BOARD EXAMINATION',
  'ANNUAL FINAL EXAMINATION',
];

const String _kDefaultExamNotes =
    '1. Students must report 15 minutes before scheduled timing.\n'
    '2. School ID Card and Admit Card are compulsory.\n'
    '3. Electronic gadgets are strictly prohibited.';

class AdminDatesheetScreen extends StatefulWidget {
  const AdminDatesheetScreen({super.key});

  @override
  State<AdminDatesheetScreen> createState() => _AdminDatesheetScreenState();
}

class _AdminDatesheetScreenState extends State<AdminDatesheetScreen> {
  bool _loading = true;
  bool _generating = false;
  bool _publishing = false;

  List<String> _availableClasses = [];
  final List<String> _selectedClasses = [];

  final _titleCtrl = TextEditingController();
  final _timingCtrl = TextEditingController(text: '09:00 AM - 12:00 PM');
  final _notesCtrl = TextEditingController(text: _kDefaultExamNotes);

  DateTime? _startDate;
  DateTime? _resultDate;
  dynamic _gapDays = 1; // int or 'random'
  bool _skipHolidays = true;

  String _schoolName = 'EduFlowAI Public School';
  List<Map<String, dynamic>>? _schedule;
  List<String> _skippedHolidays = [];

  @override
  void initState() {
    super.initState();
    _loadClasses();
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _timingCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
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

  Future<void> _loadClasses() async {
    try {
      final res = await ApiClient.dio.get('/notices/meta/classes');
      final raw = res.data is List ? res.data as List : [];
      final base = raw
          .map((c) => c.toString().split('-').first.trim().toUpperCase())
          .where((c) => c.isNotEmpty)
          .toSet()
          .toList()
        ..sort();
      if (mounted) {
        setState(() {
          _availableClasses = base;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load classes', isError: true);
    }
  }

  Future<void> _generatePreview() async {
    if (_titleCtrl.text.trim().isEmpty ||
        _selectedClasses.isEmpty ||
        _startDate == null ||
        _resultDate == null ||
        _timingCtrl.text.trim().isEmpty) {
      _snack('Title, Classes, Start Date, Result Date & Timing are required.',
          isError: true);
      return;
    }

    setState(() => _generating = true);
    try {
      final res = await ApiClient.dio.post(
        '/datesheet/generate-preview',
        data: {
          'title': _titleCtrl.text.trim().toUpperCase(),
          'classes': _selectedClasses,
          'startDate': DateFormat('yyyy-MM-dd').format(_startDate!),
          'resultDate': DateFormat('yyyy-MM-dd').format(_resultDate!),
          'gapDays': _gapDays,
          'timing': _timingCtrl.text.trim(),
          'skipHolidays': _skipHolidays,
          'notes': _notesCtrl.text.trim(),
        },
      );
      final d = res.data as Map<String, dynamic>;
      final rawSched = d['schedule'] is List ? d['schedule'] as List : [];
      if (!mounted) return;
      setState(() {
        _schedule = rawSched
            .whereType()
            .map((e) => {
                  'date': (e['date'] ?? '').toString(),
                  'day': (e['day'] ?? '').toString(),
                  'classExams': e['classExams'] is Map
                      ? Map<String, dynamic>.from(e['classExams'])
                      : <String, dynamic>{},
                })
            .toList();
        _skippedHolidays = d['skippedHolidays'] is List
            ? (d['skippedHolidays'] as List).map((e) => e.toString()).toList()
            : [];
        if (d['schoolName'] != null) {
          _schoolName = d['schoolName'].toString();
        }
      });
      _snack('Preview ready! Tap any subject to edit before publishing.');
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Generation failed')
          : 'Generation failed';
      _snack(msg, isError: true);
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  Future<void> _exportPdf() async {
    if (_schedule == null || _schedule!.isEmpty) return;
    try {
      final doc = pw.Document();
      final headers = [
        'CLASS',
        ..._schedule!.map((col) => '${col['date']}\n${col['day']}'),
      ];
      final rows = _selectedClasses.map((cls) {
        return [
          'Class $cls',
          ..._schedule!.map((col) =>
              ((col['classExams'] as Map)[cls] ?? '—').toString()),
        ];
      }).toList();

      doc.addPage(
        pw.Page(
          pageFormat: PdfPageFormat.a4.landscape,
          margin: const pw.EdgeInsets.all(24),
          build: (_) => pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Center(
                child: pw.Text(
                  _schoolName.toUpperCase(),
                  style: pw.TextStyle(
                    fontSize: 16,
                    fontWeight: pw.FontWeight.bold,
                  ),
                ),
              ),
              pw.Center(
                child: pw.Text(
                  '${_titleCtrl.text.trim().toUpperCase()} — DATE SHEET',
                  style: pw.TextStyle(
                    fontSize: 12,
                    fontWeight: pw.FontWeight.bold,
                    color: PdfColor.fromHex('#1E6FD9'),
                  ),
                ),
              ),
              pw.SizedBox(height: 4),
              pw.Center(
                child: pw.Text(
                  'Timing: ${_timingCtrl.text.trim()}  |  Result Date: ${DateFormat('dd MMM yyyy').format(_resultDate!)}',
                  style: const pw.TextStyle(fontSize: 9.5),
                ),
              ),
              pw.SizedBox(height: 14),
              pw.TableHelper.fromTextArray(
                headers: headers,
                data: rows,
                headerStyle: pw.TextStyle(
                  fontWeight: pw.FontWeight.bold,
                  color: PdfColors.white,
                  fontSize: 8.5,
                ),
                headerDecoration:
                    pw.BoxDecoration(color: PdfColor.fromHex('#1E6FD9')),
                cellStyle: const pw.TextStyle(fontSize: 8.5),
                cellAlignment: pw.Alignment.center,
                cellPadding: const pw.EdgeInsets.all(5),
              ),
              pw.SizedBox(height: 14),
              pw.Text(
                'IMPORTANT INSTRUCTIONS:\n${_notesCtrl.text.trim()}',
                style: const pw.TextStyle(fontSize: 8.5),
              ),
            ],
          ),
        ),
      );

      final dir = await getTemporaryDirectory();
      final safe =
          _titleCtrl.text.trim().replaceAll(RegExp(r'[^a-zA-Z0-9]'), '_');
      final file = File('${dir.path}/Datesheet_$safe.pdf');
      await file.writeAsBytes(await doc.save());
      await OpenFilex.open(file.path);
    } catch (_) {
      _snack('Failed to export PDF', isError: true);
    }
  }

  Future<void> _publishLive() async {
    if (_schedule == null) return;
    setState(() => _publishing = true);
    try {
      await ApiClient.dio.post(
        '/datesheet/save',
        data: {
          'title': _titleCtrl.text.trim().toUpperCase(),
          'classes': _selectedClasses,
          'startDate': DateFormat('yyyy-MM-dd').format(_startDate!),
          'resultDate': DateFormat('yyyy-MM-dd').format(_resultDate!),
          'gapDays': _gapDays == 'random' ? 0 : _gapDays,
          'timing': _timingCtrl.text.trim(),
          'notes': _notesCtrl.text.trim(),
          'schedule': _schedule,
        },
      );
      if (!mounted) return;
      _snack('Datesheet published live to Students & Teachers!');
      Navigator.of(context).pop();
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Publish failed')
          : 'Publish failed';
      _snack(msg, isError: true);
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  Future<void> _editCell(int colIdx, String cls) async {
    final currentVal =
        ((_schedule![colIdx]['classExams'] as Map)[cls] ?? '').toString();
    final ctrl = TextEditingController(text: currentVal);
    final next = await showDialog<String>(
      context: context,
      builder: (dlgCtx) => AlertDialog(
        backgroundColor: StaffOpsColors.cardOf(dlgCtx),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        title: Text(
          'Class $cls • ${_schedule![colIdx]['date']}',
          style: TextStyle(
            fontWeight: FontWeight.w900,
            color: StaffOpsColors.textDarkOf(dlgCtx),
          ),
        ),
        content: TextField(
          controller: ctrl,
          textCapitalization: TextCapitalization.characters,
          style: TextStyle(color: StaffOpsColors.textDarkOf(dlgCtx)),
          decoration: InputDecoration(
            labelText: 'Subject (leave blank for Holiday/Off)',
            filled: true,
            fillColor: StaffOpsColors.inputBgOf(dlgCtx),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: BorderSide(color: StaffOpsColors.borderOf(dlgCtx)),
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dlgCtx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () =>
                Navigator.pop(dlgCtx, ctrl.text.trim().toUpperCase()),
            style: ElevatedButton.styleFrom(
              backgroundColor: StaffOpsColors.primaryDark,
              foregroundColor: Colors.white,
            ),
            child: const Text('Update'),
          ),
        ],
      ),
    );
    if (next != null) {
      setState(() {
        (_schedule![colIdx]['classExams'] as Map)[cls] = next;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: _schedule == null ? 'Datesheet Studio' : 'Review Datesheet',
            subtitle: _schedule == null
                ? 'Holiday-free exam generator & live publisher'
                : 'Tap any cell to tweak before PDF export or publish',
            onBack: () {
              if (_schedule != null) {
                setState(() => _schedule = null);
              } else {
                Navigator.of(context).pop();
              }
            },
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _schedule != null
                    ? _buildPreviewView()
                    : _buildFormView(),
          ),
        ],
      ),
    );
  }

  Widget _buildFormView() {
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    InputDecoration dec(String lbl) => InputDecoration(
          labelText: lbl,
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
        );

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 36),
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: cardBg,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: borderCol),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: _titleCtrl,
                textCapitalization: TextCapitalization.characters,
                style: TextStyle(color: textPrimary),
                decoration: dec('Examination Title *'),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _kTitlePresets
                    .map((p) => ActionChip(
                          label:
                              Text(p, style: const TextStyle(fontSize: 10.5)),
                          onPressed: () => setState(() => _titleCtrl.text = p),
                        ))
                    .toList(),
              ),
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'SELECT CLASSES (${_selectedClasses.length}/${_availableClasses.length})',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w900,
                      color: textMuted,
                    ),
                  ),
                  TextButton(
                    onPressed: () {
                      setState(() {
                        if (_selectedClasses.length ==
                            _availableClasses.length) {
                          _selectedClasses.clear();
                        } else {
                          _selectedClasses
                            ..clear()
                            ..addAll(_availableClasses);
                        }
                      });
                    },
                    child: const Text('Toggle All'),
                  ),
                ],
              ),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _availableClasses.map((cls) {
                  final sel = _selectedClasses.contains(cls);
                  return FilterChip(
                    label: Text('Class $cls'),
                    selected: sel,
                    onSelected: (_) {
                      setState(() {
                        if (sel) {
                          _selectedClasses.remove(cls);
                        } else {
                          _selectedClasses.add(cls);
                        }
                      });
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        final p = await showDatePicker(
                          context: context,
                          initialDate: _startDate ?? DateTime.now(),
                          firstDate: DateTime.now(),
                          lastDate: DateTime(2030),
                        );
                        if (p != null) setState(() => _startDate = p);
                      },
                      icon: const Icon(Icons.date_range, size: 16),
                      label: Text(_startDate == null
                          ? 'Start Date *'
                          : DateFormat('dd MMM yyyy').format(_startDate!)),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        final p = await showDatePicker(
                          context: context,
                          initialDate: _resultDate ??
                              (_startDate ?? DateTime.now())
                                  .add(const Duration(days: 15)),
                          firstDate: _startDate ?? DateTime.now(),
                          lastDate: DateTime(2030),
                        );
                        if (p != null) setState(() => _resultDate = p);
                      },
                      icon: const Icon(Icons.event_available, size: 16),
                      label: Text(_resultDate == null
                          ? 'Result Date *'
                          : DateFormat('dd MMM yyyy').format(_resultDate!)),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                'PREPARATION GAP (DAYS)',
                style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w900,
                  color: textMuted,
                ),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                children: [0, 1, 2, 3, 'random'].map((g) {
                  final active = _gapDays == g;
                  return ChoiceChip(
                    label: Text(g == 'random'
                        ? 'Random'
                        : g == 0
                            ? 'None'
                            : '${g}d'),
                    selected: active,
                    onSelected: (_) => setState(() => _gapDays = g),
                  );
                }).toList(),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _timingCtrl,
                style: TextStyle(color: textPrimary),
                decoration: dec('Exam Timing *'),
              ),
              SwitchListTile(
                value: _skipHolidays,
                contentPadding: EdgeInsets.zero,
                title: Text(
                  'Auto-Skip Sundays & School Holidays',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: textPrimary,
                  ),
                ),
                onChanged: (v) => setState(() => _skipHolidays = v),
              ),
              TextField(
                controller: _notesCtrl,
                maxLines: 3,
                style: TextStyle(color: textPrimary),
                decoration: dec('Important Instructions'),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _generating ? null : _generatePreview,
                  icon: const Icon(Icons.bolt_rounded),
                  label: Text(_generating
                      ? 'Generating...'
                      : 'Generate Editable Preview'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: StaffOpsColors.primaryDark,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 15),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildPreviewView() {
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (_skippedHolidays.isNotEmpty)
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: StaffOpsColors.emerald.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Text(
              'Auto-skipped ${_skippedHolidays.length} holiday(s): ${_skippedHolidays.take(3).join(', ')}',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                color: StaffOpsColors.emerald,
              ),
            ),
          ),
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: _exportPdf,
                icon: const Icon(Icons.picture_as_pdf_rounded, size: 17),
                label: const Text('Export PDF'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: ElevatedButton.icon(
                onPressed: _publishing ? null : _publishLive,
                icon: const Icon(Icons.publish_rounded, size: 17),
                label: Text(_publishing ? 'Publishing...' : 'Publish Live'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: StaffOpsColors.emerald,
                  foregroundColor: Colors.white,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 14),
        ...List.generate(_schedule!.length, (colIdx) {
          final col = _schedule![colIdx];
          final exams = col['classExams'] as Map<String, dynamic>;
          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: cardBg,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: borderCol),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${col['date']} • ${col['day']}',
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w900,
                    color: StaffOpsColors.primary,
                  ),
                ),
                Divider(color: borderCol),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _selectedClasses.map((cls) {
                    final sub = (exams[cls] ?? '—').toString();
                    return InkWell(
                      onTap: () => _editCell(colIdx, cls),
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 11,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: inputBg,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: borderCol),
                        ),
                        child: Text(
                          'Class $cls: ${sub.isEmpty ? '—' : sub}',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: textPrimary,
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ],
            ),
          );
        }),
      ],
    );
  }
}