import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../features/auth/screens/login_screen.dart';
import '../features/student/screens/student_home.dart';
import '../features/student/screens/student_attendance.dart';
import '../features/student/screens/student_timetable.dart';
import '../features/student/screens/student_fees.dart';
import '../features/student/screens/student_checkout.dart';
import '../features/student/screens/student_payment_methods.dart';
import '../features/student/screens/class_diary.dart';
import '../features/student/screens/notice_feed.dart';
import '../features/student/screens/student_performance.dart';
import '../features/student/screens/mentorship.dart';
import '../features/student/screens/student_calendar.dart';
import '../features/student/screens/student_my_subjects.dart';
import '../features/student/screens/student_live_classes.dart';
import '../features/student/screens/student_erp_notices.dart';
import '../features/student/screens/student_feedback.dart';
import '../features/student/screens/student_settings.dart';
import '../features/student/screens/change_password.dart';
import '../features/student/screens/library.dart';
import '../features/student/screens/student_transport.dart';
import '../features/student/screens/student_assignments.dart';
import '../features/student/screens/student_leave_request.dart';
import '../features/student/screens/student_leave_history.dart';
import '../features/student/screens/student_syllabus.dart';
import '../features/student/screens/student_datesheet.dart';
import '../features/student/screens/student_exam_result.dart';
import '../features/student/screens/student_admit_card.dart';
import '../shared/widgets/technical_support_modal.dart';
import '../shared/widgets/my_account.dart';
import '../features/student/screens/student_support.dart';
import '../features/teacher/screens/teacher_home.dart';
import '../features/teacher/screens/teacher_attendance.dart';
import '../features/teacher/screens/teacher_leave_requests.dart';
import '../features/teacher/screens/teacher_timetable.dart';
import '../features/teacher/screens/teacher_notices.dart';
import '../features/teacher/screens/teacher_support.dart';
import '../features/teacher/screens/teacher_student_list.dart';
import '../features/teacher/screens/teacher_academic_calendar.dart';
import '../features/teacher/screens/teacher_live_class.dart';
import '../features/teacher/screens/teacher_datesheet.dart';
import '../features/teacher/screens/teacher_upload_result.dart';
import '../features/teacher/screens/teacher_upload_syllabus.dart';
import '../features/teacher/screens/teacher_assignments.dart';
import '../features/finance/screens/finance_dashboard.dart';
import '../features/finance/screens/finance_add_payment.dart';
import '../features/finance/screens/finance_fee_receipt.dart';
import '../features/finance/screens/finance_fee_reports.dart';
import '../features/finance/screens/finance_fee_setup.dart';
import '../features/finance/screens/finance_fees_notice.dart';
import '../features/finance/screens/finance_fees_tracker.dart';
import '../features/finance/screens/finance_student_ledger.dart';
import '../features/finance/screens/finance_transport_ledger.dart';
import '../features/finance/screens/finance_gateway.dart';
import '../features/finance/screens/finance_concessions.dart';
import '../features/finance/screens/finance_extra_charges.dart';
import '../features/finance/screens/finance_alumni_dues.dart';
import '../features/transporter/transporter_dashboard.dart';
import '../features/transporter/manage_fleet_screen.dart';
import '../features/driver/driver_home.dart';
import '../features/transporter/live_tracking_screen.dart';
import '../features/transporter/assign_transport_screen.dart';
import '../features/transporter/route_students_screen.dart';
import '../features/student/screens/student_transport_fees.dart';
import '../features/transporter/bus_attendance_screen.dart';
import '../features/transporter/route_attendance_viewer_screen.dart';
import '../features/transporter/transport_exemptions_screen.dart';
import '../features/librarian/screens/librarian_dashboard.dart';
import '../features/librarian/screens/librarian_issue_return.dart';
import '../features/librarian/screens/librarian_book_catalogue.dart';
import '../features/librarian/screens/librarian_members.dart';
import '../features/librarian/screens/librarian_overdue_books.dart';
import '../features/librarian/screens/librarian_settings.dart';
import '../features/librarian/screens/librarian_reports.dart';
import '../shared/widgets/layout_wrapper.dart';
import '../shared/widgets/global_sidebar_wrapper.dart';
import '../splash_screen.dart';

final appRouter = GoRouter(
  initialLocation: '/splash',
  redirect: (context, state) async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    final isLoggedIn = userStr != null;

    final isGoingToLogin = state.uri.path == '/login';
    final isGoingToSplash = state.uri.path == '/splash';
    final isGoingToRoot = state.uri.path == '/';

    // 1. Agar Splash Screen par hai, toh usko wahi rehne do
    if (isGoingToSplash) return null;

    // 2. Agar Login NAHI hai, aur Splash ya Login ke alawa kahin ja raha hai -> Login pe dalo
    if (!isLoggedIn && !isGoingToLogin) {
      return '/login';
    }

    // 3. 🔥 MAIN FIX YAHAN HAI 🔥
    if (isLoggedIn) {
      // ignore: unnecessary_non_null_assertion
      final role = jsonDecode(userStr!)['role'] ?? 'student';

      // Agar user Login screen ya Root '/' screen par ja raha hai, toh use uske role ke hisaab se patko
      if (isGoingToLogin || isGoingToRoot) {
        if (role == 'superadmin') return '/superadmin/dashboard';
        if (role == 'finance') return '/finance/dashboard';
        if (role == 'teacher') return '/teacher/home';
        if (role == 'transport_incharge') return '/transporter/dashboard';
        if (role == 'driver') return '/driver/home';
        if (role == 'librarian') return '/librarian/dashboard';

        if (isGoingToLogin) return '/'; // Student
      }
    }

    return null;
  },
  routes: [
    // --- SPLASH SCREEN ROUTE ---
    GoRoute(
      path: '/splash',
      builder: (context, state) => const SplashScreen(),
    ),

    GoRoute(
      path: '/login',
      builder: (context, state) => const LoginScreen(),
    ),

    ShellRoute(
      builder: (context, state, child) => GlobalSidebarWrapper(child: child),
      routes: [
        GoRoute(
          path: '/attendance',
          builder: (context, state) => const StudentAttendance(),
        ),
        GoRoute(
          path: '/timetable',
          builder: (context, state) => const StudentTimetable(),
        ),
        GoRoute(
          path: '/student/fees',
          builder: (context, state) => const StudentFees(),
        ),
        GoRoute(
          path: '/student/checkout',
          builder: (context, state) {
            final extra = (state.extra as Map<String, dynamic>?) ?? {};
            return StudentCheckout(
              feeType: extra['feeType'] ?? 'Academic',
            );
          },
        ),
        GoRoute(
          path: '/student/payment-methods',
          builder: (context, state) {
            final extra = (state.extra as Map<String, dynamic>?) ?? {};
            return StudentPaymentMethods(
              feeType: extra['feeType'] ?? 'Academic',
              payableAmount: (extra['payableAmount'] as num?)?.toDouble() ?? 0,
              fullOutstanding:
                  (extra['fullOutstanding'] as num?)?.toDouble() ?? 0,
              paymentNote: extra['paymentNote'] ?? 'Fee Payment',
            );
          },
        ),
        GoRoute(
          path: '/class-diary',
          builder: (context, state) => const ClassDiary(),
        ),
        GoRoute(
          path: '/notice-feed',
          builder: (context, state) => const NoticeFeed(),
        ),
        GoRoute(
          path: '/performance',
          builder: (context, state) => const StudentPerformance(),
        ),
        GoRoute(
          path: '/mentors',
          builder: (context, state) => const Mentorship(),
        ),
        GoRoute(
          path: '/holidays',
          builder: (context, state) => const StudentAcademicCalendar(),
        ),
        GoRoute(
          path: '/my-subjects',
          builder: (context, state) => const StudentMySubjects(),
        ),
        GoRoute(
          path: '/live-classes',
          builder: (context, state) => const StudentLiveClass(),
        ),
        GoRoute(
          path: '/erp-notices',
          builder: (context, state) => const StudentErpNotices(),
        ),
        GoRoute(
          path: '/feedback',
          builder: (context, state) => const StudentFeedback(),
        ),
        GoRoute(
          path: '/settings',
          builder: (context, state) => const StudentSettings(),
        ),
        GoRoute(
          path: '/change-password',
          builder: (context, state) => const ChangePassword(),
        ),
        GoRoute(
          path: '/library',
          builder: (context, state) => const StudentLibraryScreen(),
        ),
        GoRoute(
          path: '/transport',
          builder: (context, state) => const StudentTransportScreen(),
        ),
        GoRoute(
          path: '/assignments',
          builder: (context, state) => const StudentAssignments(),
        ),
        GoRoute(
          path: '/leave',
          builder: (context, state) => const StudentLeaveRequest(),
        ),
        GoRoute(
          path: '/student/leave-history',
          builder: (context, state) => const StudentLeaveHistory(),
        ),
        GoRoute(
          path: '/syllabus',
          builder: (context, state) => const StudentSyllabus(),
        ),
        GoRoute(
          path: '/exam-datesheet',
          builder: (context, state) => const StudentDatesheet(),
        ),
        GoRoute(
          path: '/exam-results',
          builder: (context, state) => const StudentExamResult(),
        ),
        GoRoute(
          path: '/admit-card',
          builder: (context, state) => const StudentAdmitCard(),
        ),
        GoRoute(
          path: '/support',
          builder: (context, state) => const StudentSupport(),
        ),
        GoRoute(
          path: '/my-account',
          builder: (context, state) => const MyAccount(),
        ),
        GoRoute(
          path: '/teacher/home',
          builder: (context, state) {
            return LayoutWrapper(
              role: 'teacher',
              childBuilder: (query) => TeacherHome(searchQuery: query),
            );
          },
        ),
        GoRoute(
          path: '/teacher/attendance',
          builder: (context, state) => const TeacherAttendance(),
        ),
        GoRoute(
          path: '/teacher/leave-requests',
          builder: (context, state) => const TeacherLeaveRequests(),
        ),
        GoRoute(
          path: '/teacher/timetable',
          builder: (context, state) => const TeacherTimetable(),
        ),
        GoRoute(
          path: '/teacher/notices',
          builder: (context, state) => const TeacherNotices(),
        ),
        GoRoute(
          path: '/teacher/support',
          builder: (context, state) => const TeacherSupport(),
        ),
        GoRoute(
          path: '/teacher/students',
          builder: (context, state) => const TeacherStudentList(),
        ),
        GoRoute(
          path: '/teacher/calendar',
          builder: (context, state) => const TeacherAcademicCalendar(),
        ),
        GoRoute(
          path: '/teacher/live-class',
          builder: (context, state) => const TeacherLiveClass(),
        ),
        GoRoute(
          path: '/teacher/datesheet',
          builder: (context, state) => const TeacherDatesheet(),
        ),
        GoRoute(
          path: '/teacher/results',
          builder: (context, state) => const TeacherUploadResult(),
        ),
        GoRoute(
          path: '/teacher/upload-syllabus',
          builder: (context, state) => const TeacherUploadSyllabus(),
        ),
        GoRoute(
          path: '/teacher/assignments',
          builder: (context, state) => const TeacherAssignments(),
        ),
        GoRoute(
          path: '/finance/dashboard',
          builder: (context, state) {
            return LayoutWrapper(
              role: 'finance',
              childBuilder: (query) => FinanceDashboard(searchQuery: query),
            );
          },
        ),
        GoRoute(
          path: '/finance/add-payment',
          builder: (context, state) => const FinanceAddPayment(),
        ),
        GoRoute(
          path: '/finance/receipt/:id',
          builder: (context, state) {
            final id = state.pathParameters['id']!;
            return FinanceFeeReceipt(receiptId: id);
          },
        ),
        GoRoute(
          path: '/finance/reports',
          builder: (context, state) => const FinanceFeeReports(),
        ),
        GoRoute(
          path: '/finance/fee-setup',
          builder: (context, state) => const FinanceFeeSetup(),
        ),
        GoRoute(
          path: '/finance/fees-notice',
          builder: (context, state) => const FinanceFeesNotice(),
        ),
        GoRoute(
          path: '/finance/fees-tracker',
          builder: (context, state) => const FinanceFeesTracker(),
        ),
        GoRoute(
          path: '/finance/student-ledger/:id',
          builder: (context, state) {
            final id = state.pathParameters['id']!;
            return FinanceStudentLedger(studentId: id);
          },
        ),
        GoRoute(
          path: '/finance/transport-ledger/:studentId',
          builder: (context, state) {
            final studentId = state.pathParameters['studentId']!;
            return FinanceTransportLedger(studentId: studentId);
          },
        ),
        GoRoute(
          path: '/finance/gateway',
          builder: (context, state) => const FinanceGateway(),
        ),
        GoRoute(
          path: '/finance/concessions',
          builder: (context, state) {
            final studentId = state.uri.queryParameters['studentId'];
            return FinanceConcessions(initialStudentId: studentId);
          },
        ),
        GoRoute(
          path: '/finance/extra-charges',
          builder: (context, state) {
            final studentId = state.uri.queryParameters['studentId'];
            return FinanceExtraCharges(initialStudentId: studentId);
          },
        ),
        GoRoute(
          path: '/finance/alumni-dues',
          builder: (context, state) => const FinanceAlumniDues(),
        ),
        GoRoute(
          path: '/transporter/dashboard',
          builder: (context, state) {
            return const LayoutWrapper(
              role:
                  'transport_incharge', // 🔥 Is role ki wajah se Bottom Nav automatically HIDE ho jayega
              child:
                  TransporterDashboard(), // 🔥 Iski wajah se premium Navbar automatically AA jayega
            );
          },
        ),
        GoRoute(
          path: '/transporter/manage',
          builder: (context, state) => const ManageFleetScreen(),
        ),
        GoRoute(
          path: '/driver/home',
          builder: (context, state) {
            return const LayoutWrapper(
              role:
                  'driver', // 🔥 Ye role pass hote hi LayoutWrapper BottomNav hide kar dega
              child: DriverHome(), // 🔥 Yahan se Driver ka UI render hoga
            );
          },
        ),
        GoRoute(
          path: '/transport/live-tracking',
          builder: (context, state) {
            final extra =
                state.extra as Map<String, dynamic>?; // Argument lenge
            return LiveTrackingScreen(
              vehicleId: extra?['vehicleId'] ?? '',
              vehicleNumber: extra?['vehicleNumber'] ?? 'Unknown',
            );
          },
        ),
        GoRoute(
          path: '/transport/assign',
          builder: (context, state) => const AssignTransportScreen(),
        ),
        GoRoute(
          path: '/transport/route-students',
          builder: (context, state) => const RouteStudentsScreen(),
        ),
        GoRoute(
          path: '/driver/bus-attendance',
          builder: (context, state) {
            final extra = state.extra as Map<String, dynamic>;
            return BusAttendanceScreen(extraData: extra);
          },
        ),
        GoRoute(
          path: '/transport/attendance-viewer',
          builder: (context, state) => const RouteAttendanceViewerScreen(),
        ),
        GoRoute(
          path: '/transport/exemptions',
          builder: (context, state) => const TransportExemptionsScreen(),
        ),
        GoRoute(
          path: '/student/transport-fees',
          builder: (context, state) => const StudentTransportFees(),
        ),
        GoRoute(
          path: '/librarian/dashboard',
          builder: (context, state) {
            return const LayoutWrapper(
              role: 'librarian',
              child: LibrarianDashboard(),
            );
          },
        ),
        GoRoute(
          path: '/library/issue-return',
          builder: (context, state) => const LibrarianIssueReturn(),
        ),
        GoRoute(
          path: '/library/catalogue',
          builder: (context, state) => const LibrarianBookCatalogue(),
        ),
        GoRoute(
          path: '/library/members',
          builder: (context, state) => const LibrarianMembers(),
        ),
        GoRoute(
          path: '/library/overdue',
          builder: (context, state) => const LibrarianOverdueBooks(),
        ),
        GoRoute(
          path: '/library/settings',
          builder: (context, state) => const LibrarianSettings(),
        ),
        GoRoute(
          path: '/library/reports',
          builder: (context, state) => const LibrarianReports(),
        ),
        GoRoute(
          path: '/',
          builder: (context, state) {
            return LayoutWrapper(
              role: 'student',
              childBuilder: (query) => StudentHome(searchQuery: query),
            );
          },
        ),
        GoRoute(
          path: '/superadmin/dashboard',
          builder: (context, state) => const LayoutWrapper(
            role: 'superadmin',
            child: Center(child: Text('Super Admin Hub')),
          ),
        ),
      ], // 👈 ShellRoute routes close
    ), // 👈 ShellRoute close
  ],
);
