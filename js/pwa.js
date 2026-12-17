/* Travian Idle — PWA: app instalável, modo offline e notificações */
(function (root) {
  const TI = (root.TI = root.TI || {});
  const NOTIFY_KEY = 'travian_idle_notify';
  let deferredInstall = null;
  let swReg = null;
  const listeners = [];
  const changed = () => listeners.forEach((f) => { try { f(); } catch (_) {} });

  function lsGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }

  TI.pwa = {
    onChange(fn) { listeners.push(fn); },
    isOnline() { return typeof navigator === 'undefined' || navigator.onLine !== false; },
    isStandalone() {
      try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (_) { return false; }
    },
    canInstall() { return !!deferredInstall; },
    async promptInstall() {
      if (!deferredInstall) return false;
      deferredInstall.prompt();
      try { await deferredInstall.userChoice; } catch (_) {}
      deferredInstall = null;
      changed();
      return true;
    },
    swActive() { return !!(swReg && (swReg.active || swReg.waiting)); },
    notifySupported() { return typeof Notification !== 'undefined'; },
    notifyPermission() { return this.notifySupported() ? Notification.permission : 'unsupported'; },
    notifyEnabled() { return this.notifyPermission() === 'granted' && lsGet(NOTIFY_KEY) !== '0'; },
    async setNotify(on) {
      if (!this.notifySupported()) return false;
      if (!on) { lsSet(NOTIFY_KEY, '0'); changed(); return false; }
      let p = Notification.permission;
      if (p === 'default') { try { p = await Notification.requestPermission(); } catch (_) { p = 'denied'; } }
      lsSet(NOTIFY_KEY, p === 'granted' ? '1' : '0');
      changed();
      return p === 'granted';
    },
    // Só avisa quando a aba está em segundo plano (com a aba aberta, o jogo já mostra o aviso na tela)
    notify(title, body, tag, force) {
      if (!this.notifyEnabled()) return;
      if (!force && typeof document !== 'undefined' && document.visibilityState === 'visible') return;
      const opts = { body, tag: tag || undefined, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', renotify: !!tag };
      try {
        if (swReg && swReg.showNotification) swReg.showNotification(title, opts);
        else new Notification(title, opts);
      } catch (_) {
        try { new Notification(title, opts); } catch (__) {}
      }
    },
    init() {
      if (typeof window === 'undefined') return;
      window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; changed(); });
      window.addEventListener('appinstalled', () => { deferredInstall = null; changed(); });
      window.addEventListener('online', changed);
      window.addEventListener('offline', changed);
      if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
        navigator.serviceWorker.register('sw.js').then((r) => { swReg = r; changed(); }).catch(() => {});
        navigator.serviceWorker.ready.then((r) => { swReg = r; changed(); }).catch(() => {});
      }
    },
  };
  TI.pwa.init();
})(typeof window !== 'undefined' ? window : globalThis);
