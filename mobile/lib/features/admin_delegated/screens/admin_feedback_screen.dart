import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../staff_ops/widgets/staff_ops_widgets.dart';

const String _kFeedbackBase = '/feedback';

class AdminFeedbackScreen extends StatefulWidget {
  const AdminFeedbackScreen({super.key});

  @override
  State<AdminFeedbackScreen> createState() => _AdminFeedbackScreenState();
}

class _AdminFeedbackScreenState extends State<AdminFeedbackScreen> {
  bool _loading = true;
  bool _creating = false;
  List<Map<String, dynamic>> _sessions = [];
  final _titleCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _fetchSessions();
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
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

  Future<void> _fetchSessions() async {
    if (mounted) setState(() => _loading = true);
    try {
      final res = await ApiClient.dio.get('$_kFeedbackBase/sessions');
      if (!mounted) return;
      setState(() {
        _sessions = res.data is List
            ? (res.data as List)
                .whereType()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
            : [];
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
      _snack('Failed to load feedback sessions', isError: true);
    }
  }

  Future<void> _createSession() async {
    final title = _titleCtrl.text.trim();
    if (title.isEmpty) {
      _snack('Enter a feedback session title.', isError: true);
      return;
    }
    setState(() => _creating = true);
    try {
      final res = await ApiClient.dio
          .post('$_kFeedbackBase/create-session', data: {'title': title});
      _titleCtrl.clear();
      _snack((res.data?['message'] ?? 'Feedback session created!').toString());
      await _fetchSessions();
    } catch (_) {
      _snack('Failed to create session', isError: true);
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _toggleSession(String id) async {
    try {
      final res = await ApiClient.dio.put('$_kFeedbackBase/toggle-session/$id');
      _snack((res.data?['message'] ?? 'Status updated').toString());
      await _fetchSessions();
    } catch (_) {
      _snack('Failed to toggle session', isError: true);
    }
  }

  Future<void> _deleteSession(String id) async {
    try {
      await ApiClient.dio.delete('$_kFeedbackBase/session/$id');
      _snack('Feedback session deleted');
      await _fetchSessions();
    } catch (_) {
      _snack('Failed to delete session', isError: true);
    }
  }

  Future<void> _openResultsSheet(Map<String, dynamic> session) async {
    final id = session['_id'].toString();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: StaffOpsColors.cardOf(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (sheetCtx) {
        final inputBg = StaffOpsColors.inputBgOf(sheetCtx);
        final borderCol = StaffOpsColors.borderOf(sheetCtx);
        final textPrimary = StaffOpsColors.textDarkOf(sheetCtx);
        final textMuted = StaffOpsColors.textMutedOf(sheetCtx);

        return DraggableScrollableSheet(
          initialChildSize: 0.78,
          maxChildSize: 0.94,
          minChildSize: 0.45,
          expand: false,
          builder: (_, scrollCtrl) {
            return FutureBuilder(
              future: ApiClient.dio.get('$_kFeedbackBase/session-results/$id'),
              builder: (_, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                final raw = snap.data?.data is List
                    ? (snap.data!.data as List)
                        .whereType()
                        .map((e) => Map<String, dynamic>.from(e))
                        .toList()
                    : <Map<String, dynamic>>[];

                return ListView(
                  controller: scrollCtrl,
                  padding: const EdgeInsets.all(18),
                  children: [
                    Text(
                      (session['title'] ?? 'Feedback Results').toString(),
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w900,
                        color: textPrimary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    if (raw.isEmpty)
                      const OpsEmptyState(
                        icon: Icons.reviews_outlined,
                        title: 'No Submissions Yet',
                        message:
                            'Faculty ratings and student comments will appear here once submitted.',
                      )
                    else
                      ...raw.map((t) {
                        final comments = t['detailedComments'] is List
                            ? t['detailedComments'] as List
                            : [];
                        return Container(
                          margin: const EdgeInsets.only(bottom: 12),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: inputBg,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: borderCol),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${t['teacherName']} (${t['teacherEmpId']})',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w900,
                                        fontSize: 14,
                                        color: textPrimary,
                                      ),
                                    ),
                                  ),
                                  OpsStatusPill(
                                    text:
                                        '★ ${t['averageRating']} (${t['totalReviews']})',
                                    color: StaffOpsColors.amber,
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'Positive: ${t['positivePct'] ?? 0}%',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                  color: StaffOpsColors.emerald,
                                ),
                              ),
                              if (comments.isNotEmpty) ...[
                                Divider(height: 14, color: borderCol),
                                ...comments.take(5).map((c) => Padding(
                                      padding: const EdgeInsets.only(bottom: 4),
                                      child: Text(
                                        '• [${c['grade'] ?? ''} • ★${c['rating']}] ${c['text']}',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: textMuted,
                                        ),
                                      ),
                                    )),
                              ],
                            ],
                          ),
                        );
                      }),
                  ],
                );
              },
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final cardBg = StaffOpsColors.cardOf(context);
    final inputBg = StaffOpsColors.inputBgOf(context);
    final borderCol = StaffOpsColors.borderOf(context);
    final textPrimary = StaffOpsColors.textDarkOf(context);
    final textMuted = StaffOpsColors.textMutedOf(context);

    return Scaffold(
      backgroundColor: StaffOpsColors.bgOf(context),
      body: Column(
        children: [
          StaffOpsHeader(
            title: 'Feedback Engine',
            subtitle: 'Broadcast student feedback polls & review ratings',
            onBack: () => Navigator.of(context).pop(),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _fetchSessions,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Container(
                    padding: const EdgeInsets.all(15),
                    decoration: BoxDecoration(
                      color: cardBg,
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(color: borderCol),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'LAUNCH NEW FEEDBACK POLL',
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w900,
                            color: textMuted,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _titleCtrl,
                                style: TextStyle(color: textPrimary),
                                decoration: InputDecoration(
                                  hintText: 'e.g. Term-1 Faculty Feedback',
                                  filled: true,
                                  fillColor: inputBg,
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
                            ),
                            const SizedBox(width: 8),
                            ElevatedButton(
                              onPressed: _creating ? null : _createSession,
                              style: ElevatedButton.styleFrom(
                                backgroundColor: StaffOpsColors.primaryDark,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 13,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                              child: Text(_creating ? '...' : 'Launch'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (_loading)
                    const Center(child: CircularProgressIndicator())
                  else if (_sessions.isEmpty)
                    const OpsEmptyState(
                      icon: Icons.reviews_outlined,
                      title: 'No Feedback Sessions',
                      message:
                          'Launch a feedback session above to collect anonymous student ratings.',
                    )
                  else
                    ..._sessions.map((s) {
                      final active = s['isActive'] == true;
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
                                Expanded(
                                  child: Text(
                                    (s['title'] ?? 'Session').toString(),
                                    style: TextStyle(
                                      fontSize: 14.5,
                                      fontWeight: FontWeight.w800,
                                      color: textPrimary,
                                    ),
                                  ),
                                ),
                                OpsStatusPill(
                                  text: active ? 'Active' : 'Closed',
                                  color: active
                                      ? StaffOpsColors.emerald
                                      : textMuted,
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Submissions: ${s['submissionCount'] ?? 0}',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: StaffOpsColors.primary,
                              ),
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: ElevatedButton.icon(
                                    onPressed: () => _openResultsSheet(s),
                                    icon: const Icon(Icons.bar_chart_rounded,
                                        size: 16),
                                    label: const Text('View Ratings'),
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor:
                                          StaffOpsColors.primaryDark,
                                      foregroundColor: Colors.white,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                OutlinedButton(
                                  onPressed: () =>
                                      _toggleSession(s['_id'].toString()),
                                  child: Text(active ? 'Close' : 'Reopen'),
                                ),
                                IconButton(
                                  onPressed: () =>
                                      _deleteSession(s['_id'].toString()),
                                  icon: const Icon(Icons.delete_outline_rounded,
                                      color: StaffOpsColors.rose),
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