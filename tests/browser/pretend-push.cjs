// Runs in the page before the app: a pretend timer address and push service, since test
// browsers can't reach the real ones. Permission and the timer's answers can be changed
// by a check through window.pretend.
module.exports = function pretendPush({ on = false, permission = 'granted' } = {}) {
  window.CYCLE_TIMER_URL = 'https://timer.test';
  const saved = JSON.parse(sessionStorage.getItem('pretend') || 'null');
  const p = (window.pretend = saved || { permission, sub: null, made: 0 });
  const keep = () => sessionStorage.setItem('pretend', JSON.stringify(p));
  Object.defineProperty(Notification, 'permission', { get: () => p.permission });
  Notification.requestPermission = async () => p.permission;
  const asSub = () => p.sub && { endpoint: p.sub, unsubscribe: async () => { p.sub = null; keep(); return true; } };
  const pushManager = {
    getSubscription: async () => asSub(),
    subscribe: async (o) => {
      if (!o.userVisibleOnly || o.applicationServerKey.length !== 65) throw new Error('bad subscribe');
      p.sub = 'https://fcm.googleapis.com/fcm/send/pretend-' + ++p.made;
      keep();
      return asSub();
    },
  };
  Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve({ pushManager }) });
  if (on && !localStorage.getItem('cycle-reminder-v1')) {
    localStorage.setItem('cycle-reminder-v1', JSON.stringify({ on: true, id: 'a'.repeat(64), key: { x: 'A'.repeat(43), y: 'A'.repeat(43), d: 'A'.repeat(43) }, since: '2026-12-01' }));
  }
};
