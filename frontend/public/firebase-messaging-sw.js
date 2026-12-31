/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyDvGFCbDy4uFG1rH9JjGEPR76XFvewbYFY",
  authDomain: "eduflowai-ea857.firebaseapp.com",
  projectId: "eduflowai-ea857",
  storageBucket: "eduflowai-ea857.firebasestorage.app",
  messagingSenderId: "782105297044",
  appId: "1:782105297044:web:c217563081f11a54613481"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || payload.data?.title || 'EduFlowAI';
  const body = payload.notification?.body || payload.data?.body || '';
  const route = payload.data?.route || '/dashboard';

  self.registration.showNotification(title, {
    body,
    icon: '/logo192.png',
    badge: '/logo192.png',
    data: { route }
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetRoute = event.notification.data?.route || '/';
  const targetUrl = new URL(targetRoute, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});