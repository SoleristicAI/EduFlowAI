import 'dart:convert';
import 'dart:io';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../network/api_client.dart';
import '../../routes/app_router.dart';

/// Top-level background handler (required by firebase_messaging)
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp();
}

class PushNotificationService {
  static final FirebaseMessaging _messaging = FirebaseMessaging.instance;
  static final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();

  static bool _initialized = false;
  static String? _pendingRoute;
  static bool _routerListenerAttached = false;

  static const AndroidNotificationChannel _urgentChannel =
      AndroidNotificationChannel(
    'eduflow_urgent',
    'Urgent Alerts & Transport',
    description: 'Absent alerts, bus tracking, exam results & urgent school notices.',
    importance: Importance.max,
    playSound: true,
    enableVibration: true,
  );

  static const AndroidNotificationChannel _generalChannel =
      AndroidNotificationChannel(
    'eduflow_general',
    'School Updates & Notices',
    description: 'Class diary, assignments, attendance, notices & general updates.',
    importance: Importance.high,
    playSound: true,
  );

  static Future<void> init() async {
    if (_initialized) return;
    _initialized = true;

    try {
      // 1. Register background handler
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

      // 2. Request permission (Android 13+ & iOS)
      await _messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
        provisional: false,
      );

      // iOS foreground display options
      await _messaging.setForegroundNotificationPresentationOptions(
        alert: true,
        badge: true,
        sound: true,
      );

      // 3. Init local notifications plugin (for Foreground Heads-Up Banners)
      const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
      const iosInit = DarwinInitializationSettings(
        requestAlertPermission: false,
        requestBadgePermission: false,
        requestSoundPermission: false,
      );

      await _localNotifications.initialize(
        const InitializationSettings(android: androidInit, iOS: iosInit),
        onDidReceiveNotificationResponse: (NotificationResponse resp) {
          if (resp.payload != null && resp.payload!.isNotEmpty) {
            try {
              final decoded = jsonDecode(resp.payload!);
              if (decoded is Map<String, dynamic>) {
                _handleRouteNavigation(decoded['route']?.toString());
              }
            } catch (_) {
              _handleRouteNavigation(resp.payload);
            }
          }
        },
      );

      // 4. Create Android Notification Channels
      final androidPlugin = _localNotifications
          .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin>();
      await androidPlugin?.createNotificationChannel(_urgentChannel);
      await androidPlugin?.createNotificationChannel(_generalChannel);

      // 5. Foreground Push Listener -> Show heads-up local notification
      FirebaseMessaging.onMessage.listen(_showForegroundNotification);

      // 6. Background Tap Listener (App minimized -> user taps notification)
      FirebaseMessaging.onMessageOpenedApp.listen((RemoteMessage message) {
        _handleRouteNavigation(message.data['route']?.toString());
      });

      // 7. Terminated App Tap Listener (App completely closed -> opened via tap)
      final initialMessage = await _messaging.getInitialMessage();
      if (initialMessage != null) {
        _queueOrNavigate(initialMessage.data['route']?.toString());
      }

      // 8. Token Refresh Listener -> Re-sync automatically
      _messaging.onTokenRefresh.listen((newToken) {
        syncTokenWithBackend(explicitToken: newToken);
      });

      // 9. Sync immediately if user is already logged in
      await syncTokenWithBackend();
    } catch (e) {
      debugPrint('PUSH_INIT_WARN: $e');
    }
  }

  static Future<void> _showForegroundNotification(RemoteMessage message) async {
    final title =
        message.notification?.title ?? message.data['title']?.toString() ?? 'EduFlowAI';
    final body =
        message.notification?.body ?? message.data['body']?.toString() ?? '';
    if (title.isEmpty && body.isEmpty) return;

    final isUrgent = (message.notification?.android?.channelId == 'eduflow_urgent') ||
        (message.data['type']?.toString().contains('ABSENT') ?? false) ||
        (message.data['type']?.toString().contains('TRANSPORT') ?? false) ||
        (message.data['type']?.toString().contains('RESULT') ?? false) ||
        (message.data['type']?.toString().contains('PAYSLIP') ?? false);

    final channel = isUrgent ? _urgentChannel : _generalChannel;

    await _localNotifications.show(
      DateTime.now().millisecondsSinceEpoch ~/ 1000,
      title,
      body,
      NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          channel.name,
          channelDescription: channel.description,
          importance: channel.importance,
          priority: Priority.high,
          playSound: true,
          icon: '@mipmap/ic_launcher',
        ),
        iOS: const DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        ),
      ),
      payload: jsonEncode({
        'route': message.data['route']?.toString() ?? '/dashboard',
        'type': message.data['type']?.toString() ?? 'GENERAL',
      }),
    );
  }

  /// Sync current device FCM token with backend for active logged-in account
  static Future<void> syncTokenWithBackend({String? explicitToken}) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');
      if (userStr == null) return;

      final token = explicitToken ?? await _messaging.getToken();
      if (token == null || token.trim().isEmpty) return;

      final platform = kIsWeb
          ? 'web'
          : (Platform.isIOS ? 'ios' : 'android');

      await ApiClient.dio.post('/auth/fcm-token', data: {
        'token': token,
        'platform': platform,
        'deviceName': Platform.isIOS ? 'iOS Device' : 'Android Device',
      });
    } catch (e) {
      debugPrint('FCM_SYNC_WARN: $e');
    }
  }

  /// Unregister this device token on full logout
  static Future<void> removeTokenFromBackend() async {
    try {
      final token = await _messaging.getToken();
      if (token == null || token.trim().isEmpty) return;
      await ApiClient.dio.post('/auth/fcm-token/remove', data: {'token': token});
    } catch (e) {
      debugPrint('FCM_REMOVE_WARN: $e');
    }
  }

  /// Maps backend routes cleanly to exact Flutter GoRouter paths based on user role
  static Future<String?> _resolveMobileRoute(String? rawRoute) async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr == null) return null;

    final userMap = jsonDecode(userStr) as Map<String, dynamic>;
    final role = (userMap['role'] ?? 'student').toString().toLowerCase();
    final route = (rawRoute ?? '/dashboard').trim();

    String homeForRole() {
      switch (role) {
        case 'teacher':
          return '/teacher/home';
        case 'coordinator':
          return '/coordinator/dashboard';
        case 'finance':
          return '/finance/dashboard';
        case 'transport_incharge':
          return '/transporter/dashboard';
        case 'driver':
          return '/driver/home';
        case 'librarian':
          return '/librarian/dashboard';
        case 'superadmin':
          return '/superadmin/dashboard';
        default:
          return '/';
      }
    }

    switch (route) {
      case '/dashboard':
      case '/':
        return homeForRole();
      case '/live-class':
        return '/live-classes';
      case '/admin/payroll':
      case '/finance/payroll':
        return '/payroll';
      case '/admin/staff-leaves':
        return '/staff/attendance';
      case '/staff/leaves':
        return '/staff/my-attendance';
      case '/staff/my-arrangements':
        return role == 'coordinator' ? '/staff/arrangements' : '/teacher/home';
      case '/teacher/my-plans':
        return '/my-teaching-plan';
      case '/notice-feed':
        return role == 'teacher' ? '/teacher/notices' : '/notice-feed';
      case '/holidays':
        if (role == 'teacher') return '/teacher/calendar';
        return '/holidays';
      default:
        return route.startsWith('/') ? route : '/$route';
    }
  }

  static void _queueOrNavigate(String? rawRoute) {
    if (rawRoute == null || rawRoute.isEmpty) return;
    _pendingRoute = rawRoute;

    if (!_routerListenerAttached) {
      _routerListenerAttached = true;
      appRouter.routerDelegate.addListener(_tryFlushPendingRoute);
    }
    Future.delayed(const Duration(milliseconds: 800), _tryFlushPendingRoute);
  }

  static Future<void> _tryFlushPendingRoute() async {
    if (_pendingRoute == null) return;
    final currentPath = appRouter.routerDelegate.currentConfiguration.uri.path;
    if (currentPath == '/splash' || currentPath == '/login') return;

    final target = _pendingRoute;
    _pendingRoute = null;
    await _handleRouteNavigation(target);
  }

  static Future<void> _handleRouteNavigation(String? rawRoute) async {
    final resolved = await _resolveMobileRoute(rawRoute);
    if (resolved == null) return;
    try {
      final currentPath = appRouter.routerDelegate.currentConfiguration.uri.path;
      if (currentPath == '/splash') {
        _queueOrNavigate(rawRoute);
        return;
      }
      appRouter.push(resolved);
    } catch (_) {
      try {
        appRouter.go(resolved);
      } catch (e) {
        debugPrint('PUSH_NAV_WARN: $e');
      }
    }
  }
}