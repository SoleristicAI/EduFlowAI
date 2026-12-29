import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/permissions_helper.dart';
import '../../staff_ops/widgets/staff_ops_widgets.dart';

const List<String> _kDefaultAdmitInstructions = [
  'Carry this Hall Ticket along with School ID card to every exam.',
  'Report to the examination hall at least 15 minutes before exam timing.',
  'Electronic devices, smartwatches, and calculators are strictly prohibited.',
];

class AdminAdmitCardScreen extends StatefulWidget {
  const AdminAdmitCardScreen({super.key});

  @override
  State<AdminAdmitCardScreen> createState() => _AdminAdmitCardScreenState();
}

class _AdminAdmitCardScreenState extends State<AdminAdmitCardScreen> {
  String _tab = 'publish'; // 'publish' | 'published'
  bool _loading = true;
  bool _loadingRoster = false;
  bool _publishing = false;

  List<Map<String, dynamic>> _datesheets = [];
  List<Map<String, dynamic>> _published = [];

  String _selectedDatesheetId = '';
  List<Map<String, dynamic>> _roster = [];
  bool _blockFeeDefaulters = false;
  final Set<String> _exemptStudents = {};
  final Map<String, String> _heldStudents = {}; // studentId -> reason

  final _batchCtrl = TextEditingController(text: '2026-2027');
  final _examTypeCtrl = TextEditingController();
  final _instructionsCtrl =
      TextEditingController(text: _kDefaultAdmitInstructions.join('\n'));
  String _studentSearch = '';

  @override
  void initState() {
    super.initState();
    _fetchAll();
  }

  @override
  void dispose() {
    _batchCtrl.dispose();
    _examTypeCtrl.dispose();
    _instructionsCtrl.dispose();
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

  Future<void> _fetchAll() async {
    if (mounted) setState(() => _loading = true);
    try {
      final results = await Future.wait([
        ApiClient.dio.get('/admitcard/available-datesheets'),
        ApiClient.dio.get('/admitcard/all'),
      ]);
      if (!mounted) return;
      setState(() {
        _datesheets = results[0].data is List
            ? (results[0].data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        _published = results[1].data is List
            ? (results[1].data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load admit card studio', isError: true);
    }
  }

  Future<void> _selectDatesheet(String dsId) async {
    Map<String, dynamic>? ds;
    for (final d in _datesheets) {
      if (d['_id']?.toString() == dsId) {
        ds = d;
        break;
      }
    }
    setState(() {
      _selectedDatesheetId = dsId;
      _examTypeCtrl.text = (ds?['title'] ?? '').toString();
      _loadingRoster = true;
      _roster = [];
      _exemptStudents.clear();
      _heldStudents.clear();
    });

    try {
      final res = await ApiClient.dio.get('/admitcard/eligible-students/$dsId');
      final raw = (res.data is Map && res.data['students'] is List)
          ? res.data['students'] as List
          : [];
      if (!mounted) return;
      setState(() {
        _roster = raw
            .whereType()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
        _loadingRoster = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingRoster = false);
      _snack('Failed to load student roster', isError: true);
    }
  }

  Future<void> _publishAdmitCards() async {
    if (_selectedDatesheetId.isEmpty ||
        _batchCtrl.text.trim().isEmpty ||
        _examTypeCtrl.text.trim().isEmpty) {
      _snack('Select a Datesheet and enter Batch & Exam Type.', isError: true);
      return;
    }

    setState(() => _publishing = true);
    try {
      final instructions = _instructionsCtrl.text
          .split('\n')
          .map((l) => l.trim())
          .where((l) => l.isNotEmpty)
          .toList();

      final heldPayload = _heldStudents.entries
          .map((e) => {'studentId': e.key, 'reason': e.value})
          .toList();

      final res = await ApiClient.dio.post(
        '/admitcard/publish',
        data: {
          'datesheetId': _selectedDatesheetId,
          'batch': _batchCtrl.text.trim(),
          'examType': _examTypeCtrl.text.trim(),
          'instructions': instructions,
          'blockFeeDefaulters': _blockFeeDefaulters,
          'exemptStudents': _exemptStudents.toList(),
          'heldStudents': heldPayload,
        },
      );
      _snack((res.data?['message'] ?? 'Admit Cards Published!').toString());
      setState(() {
        _selectedDatesheetId = '';
        _roster = [];
        _tab = 'published';
      });
      await _fetchAll();
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response?.data['message']?.toString() ?? 'Publish failed')
          : 'Publish failed';
      _snack(msg, isError: true);
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  Future<void> _togglePublishedFeeHold(Map<String, dynamic> ac) async {
    final nextVal = !(ac['blockFeeDefaulters'] == true);
    try {
      await ApiClient.dio.put(
        '/admitcard/update-holds/${ac['_id']}',
        data: {
          'blockFeeDefaulters': nextVal,
          'exemptStudents': ac['exemptStudents'] ?? [],
          'heldStudents': ac['heldStudents'] ?? [],
        },
      );
      _snack(nextVal
          ? 'Auto-Hold Fee Defaulters Enabled'
          : 'Auto-Hold Fee Defaulters Disabled');
      _fetchAll();
    } catch (_) {
      _snack('Failed to update rule', isError: true);
    }
  }

  Future<void> _deleteCampaign(String id) async {
    try {
      await ApiClient.dio.delete('/admitcard/$id');
      _snack('Admit Card campaign revoked');
      _fetchAll();
    } catch (_) {
      _snack('Failed to revoke campaign', isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Admit Cards Control',
            subtitle: 'Generate Hall Tickets • Live Fee-Dues Hold & Overrides',
            onBack: () => Navigator.of(context).pop(),
            bottom: Row(
              children: [
                _tabBtn('publish', 'New Campaign'),
                const SizedBox(width: 8),
                _tabBtn('published', 'Published (${_published.length})'),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _tab == 'publish'
                    ? _buildPublishTab()
                    : _buildPublishedTab(),
          ),
        ],
      ),
    );
  }

  Widget _tabBtn(String id, String label) {
    final active = _tab == id;
    return GestureDetector(
      onTap: () => setState(() => _tab = id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: active ? Colors.white : Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(13),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w900,
            color: active ? StaffOpsColors.primaryDark : Colors.white,
          ),
        ),
      ),
    );
  }

  Widget _buildPublishTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    final defaultersCount = _roster.where((s) => s['hasFeeDue'] == true).length;
    final filteredRoster = _roster.where((s) {
      final q = _studentSearch.trim().toLowerCase();
      if (q.isEmpty) return true;
      return (s['name'] ?? '').toString().toLowerCase().contains(q) ||
          (s['enrollmentNo'] ?? '').toString().toLowerCase().contains(q) ||
          (s['grade'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    InputDecoration dec(String lbl, {bool isDense = false}) => InputDecoration(
          labelText: lbl,
          filled: true,
          fillColor: inputBg,
          isDense: isDense,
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
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: borderCol),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (_datesheets.isEmpty)
                const Text(
                  'No mapped datesheets found. Publish a datesheet with subject dates first.',
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: StaffOpsColors.rose,
                  ),
                )
              else
                DropdownButtonFormField<String>(
                  value: _selectedDatesheetId.isEmpty
                      ? null
                      : _selectedDatesheetId,
                  dropdownColor: cardBg,
                  isExpanded: true,
                  decoration: dec('1. Select Mapped Datesheet *'),
                  items: _datesheets
                      .map((ds) => DropdownMenuItem(
                            value: ds['_id'].toString(),
                            child: Text(
                              '${ds['title']} (${(ds['classes'] is List ? (ds['classes'] as List).join(', ') : '')})',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) _selectDatesheet(v);
                  },
                ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _batchCtrl,
                      style: TextStyle(color: textPrimary),
                      decoration: dec('Batch / Session *', isDense: true),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _examTypeCtrl,
                      style: TextStyle(color: textPrimary),
                      decoration: dec('Exam Title *', isDense: true),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _instructionsCtrl,
                maxLines: 3,
                style: TextStyle(color: textPrimary),
                decoration: dec('Hall Ticket Instructions (1 per line)'),
              ),
              const SizedBox(height: 6),
              SwitchListTile(
                value: _blockFeeDefaulters,
                contentPadding: EdgeInsets.zero,
                title: Text(
                  'Auto-Hold Students with Pending Fee Dues',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: textPrimary,
                  ),
                ),
                subtitle: Text(
                  _roster.isEmpty
                      ? 'Uses live fee ledger to lock hall tickets automatically'
                      : '$defaultersCount of ${_roster.length} eligible students have pending dues',
                  style: TextStyle(fontSize: 11.5, color: textMuted),
                ),
                onChanged: (v) => setState(() => _blockFeeDefaulters = v),
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: (_publishing || _selectedDatesheetId.isEmpty)
                      ? null
                      : _publishAdmitCards,
                  icon: const Icon(Icons.publish_rounded, size: 18),
                  label: Text(_publishing
                      ? 'Publishing...'
                      : 'Publish Admit Cards (${_roster.length} Students)'),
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
        if (_loadingRoster)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_roster.isNotEmpty) ...[
          const SizedBox(height: 14),
          TextField(
            onChanged: (v) => setState(() => _studentSearch = v),
            style: TextStyle(color: textPrimary),
            decoration: InputDecoration(
              hintText: 'Search eligible students to Exempt or Hold...',
              prefixIcon: const Icon(Icons.search, size: 18),
              filled: true,
              fillColor: cardBg,
              isDense: true,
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
          ...filteredRoster.take(80).map((s) {
            final sid = s['_id'].toString();
            final hasDue = s['hasFeeDue'] == true;
            final dueAmt = (s['dueAmount'] as num?) ?? 0;
            final isExempt = _exemptStudents.contains(sid);
            final isManualHeld = _heldStudents.containsKey(sid);
            final effectiveHeld =
                isManualHeld || (_blockFeeDefaulters && hasDue && !isExempt);

            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: cardBg,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: effectiveHeld
                      ? StaffOpsColors.rose.withValues(alpha: 0.45)
                      : borderCol,
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${s['name']} (Class ${s['grade']})',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                            color: textPrimary,
                          ),
                        ),
                        Text(
                          '${s['enrollmentNo'] ?? 'N/A'} • ${hasDue ? 'Due: ${formatINR(dueAmt)}' : 'No Dues'}',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: hasDue
                                ? StaffOpsColors.rose
                                : StaffOpsColors.emerald,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (_blockFeeDefaulters && hasDue)
                    TextButton(
                      onPressed: () {
                        setState(() {
                          if (isExempt) {
                            _exemptStudents.remove(sid);
                          } else {
                            _exemptStudents.add(sid);
                            _heldStudents.remove(sid);
                          }
                        });
                      },
                      child: Text(isExempt ? 'Exempted ✓' : 'Exempt'),
                    )
                  else
                    TextButton(
                      onPressed: () {
                        setState(() {
                          if (isManualHeld) {
                            _heldStudents.remove(sid);
                          } else {
                            _heldStudents[sid] =
                                'On Hold — Please contact Examination Office.';
                          }
                        });
                      },
                      style: TextButton.styleFrom(
                        foregroundColor: isManualHeld
                            ? StaffOpsColors.emerald
                            : StaffOpsColors.rose,
                      ),
                      child: Text(isManualHeld ? 'Release' : 'Hold'),
                    ),
                ],
              ),
            );
          }),
        ],
      ],
    );
  }

  Widget _buildPublishedTab() {
    final cardBg = StaffOpsColors.cardOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    if (_published.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(20),
        child: OpsEmptyState(
          icon: Icons.badge_outlined,
          title: 'No Published Admit Cards',
          message:
              'Switch to "New Campaign" to publish Hall Tickets for students.',
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _fetchAll,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _published.length,
        itemBuilder: (_, idx) {
          final ac = _published[idx];
          final ds = ac['datesheetId'] is Map ? ac['datesheetId'] as Map : {};
          final blocked = ac['blockFeeDefaulters'] == true;
          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(15),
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
                    Expanded(
                      child: Text(
                        (ac['examType'] ?? ds['title'] ?? 'Admit Card')
                            .toString(),
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                          color: textPrimary,
                        ),
                      ),
                    ),
                    OpsStatusPill(
                      text: (ac['batch'] ?? '').toString(),
                      color: StaffOpsColors.primary,
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Classes: ${ds['classes'] is List ? (ds['classes'] as List).join(', ') : 'N/A'}',
                  style: TextStyle(
                    fontSize: 12,
                    color: textMuted,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 8),
                SwitchListTile(
                  value: blocked,
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    'Auto-Hold Fee Defaulters',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: textPrimary,
                    ),
                  ),
                  onChanged: (_) => _togglePublishedFeeHold(ac),
                ),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    onPressed: () => _deleteCampaign(ac['_id'].toString()),
                    icon: const Icon(Icons.delete_outline_rounded, size: 16),
                    label: const Text('Revoke Campaign'),
                    style: TextButton.styleFrom(
                      foregroundColor: StaffOpsColors.rose,
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}