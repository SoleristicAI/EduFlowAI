import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, onMessage, isSupported } from 'firebase/messaging';
import API from '../api';

const firebaseConfig = {
  apiKey: 'AIzaSyDvGFCbDy4uFG1rH9JjGEPR76XFvewbYFY',
  authDomain: 'eduflowai-ea857.firebaseapp.com',
  projectId: 'eduflowai-ea857',
  storageBucket: 'eduflowai-ea857.firebasestorage.app',
  messagingSenderId: '782105297044',
  appId: '1:782105297044:web:c217563081f11a54613481'
};

let messagingInstance = null;
let unsubscribeForeground = null;
let cachedWebToken = null;

const getMessagingClient = async () => {
  if (messagingInstance) return messagingInstance;
  const supported = await isSupported().catch(() => false);
  if (!supported || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  messagingInstance = getMessaging(app);
  return messagingInstance;
};

export const resolveWebPushRoute = (rawRoute, role = 'student') => {
  const r = String(rawRoute || '/').trim();
  const userRole = String(role || 'student').toLowerCase();

  switch (r) {
    case '/dashboard':
      return '/';
    case '/admin/payroll':
    case '/finance/payroll':
      return '/payroll';
    case '/admin/staff-leaves':
      return '/staff/attendance';
    case '/staff/leaves':
      return '/staff/my-attendance';
    case '/staff/my-arrangements':
      return ['admin', 'coordinator'].includes(userRole) ? '/staff/arrangements' : '/';
    case '/teacher/my-plans':
      return '/my-teaching-plan';
    case '/notice-feed':
      if (userRole === 'admin') return '/admin/global-notice';
      if (userRole === 'teacher') return '/teacher/notices';
      return '/notice-feed';
    case '/holidays':
      if (userRole === 'admin') return '/admin/academic-calendar';
      if (userRole === 'teacher') return '/teacher/calendar';
      return '/holidays';
    default:
      return r.startsWith('/') ? r : `/${r}`;
  }
};

export const initWebPush = async (onForegroundPush) => {
  try {
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!vapidKey || typeof Notification === 'undefined') return null;

    const messaging = await getMessagingClient();
    if (!messaging) return null;

    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') return null;

    const swRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swRegistration
    });

    if (token) {
      cachedWebToken = token;
      await API.post('/auth/fcm-token', {
        token,
        platform: 'web',
        deviceName: navigator.userAgent.slice(0, 60)
      });
    }

    if (unsubscribeForeground) {
      unsubscribeForeground();
      unsubscribeForeground = null;
    }

    unsubscribeForeground = onMessage(messaging, (payload) => {
      const title = payload.notification?.title || payload.data?.title || 'EduFlowAI';
      const body = payload.notification?.body || payload.data?.body || '';
      const route = payload.data?.route || '/';
      if (typeof onForegroundPush === 'function') {
        onForegroundPush({ title, body, route, type: payload.data?.type || 'GENERAL' });
      }
    });

    return token;
  } catch (err) {
    console.warn('WEB_PUSH_INIT_WARN:', err?.message || err);
    return null;
  }
};

export const unregisterWebPush = async () => {
  try {
    if (unsubscribeForeground) {
      unsubscribeForeground();
      unsubscribeForeground = null;
    }
    if (cachedWebToken) {
      await API.post('/auth/fcm-token/remove', { token: cachedWebToken }).catch(() => {});
      cachedWebToken = null;
    }
  } catch {
    // ignore
  }
};