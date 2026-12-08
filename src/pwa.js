// ===========================================================================
// OBS Blade Web — Progressive Web App (PWA) Manager & Fullscreen Controller
// Subfolder-safe (IIS subsite & root hosting) for Chromium/Android/Desktop
// ===========================================================================

(function () {
  'use strict';

  // Strip temporary cache-buster query param (_cb) after a manual/auto full refresh
  try {
    const cleanUrl = new URL(window.location.href);
    if (cleanUrl.searchParams.has('_cb')) {
      cleanUrl.searchParams.delete('_cb');
      window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
  } catch (_) {}

  const ASSET_SIG_STORAGE_KEY = 'obs_blade_asset_sig_v1';
  const AUTO_RELOAD_GUARD_KEY = 'obs_blade_auto_reload_sig';
  const SOURCE_THUMBS_STORAGE_KEY = 'obs_blade_source_thumbs_v1';
  const WATCHED_ASSETS = ['./index.html', './app.js', './style.css'];
  let swRegistration = null;
  let initialAssetSig = '';
  let lastUpdateCheckAt = 0;
  let updateBannerDismissed = false;
  let updateBannerPending = false;

  function showUpdateBanner() {
    if (updateBannerDismissed) return;
    const banner = document.getElementById('pwa-update-banner');
    if (!banner) {
      updateBannerPending = true;
      return;
    }
    updateBannerPending = false;
    banner.hidden = false;
    banner.classList.add('open');
  }

  function hideUpdateBanner() {
    updateBannerDismissed = true;
    const banner = document.getElementById('pwa-update-banner');
    if (banner) {
      banner.classList.remove('open');
      banner.hidden = true;
    }
  }

  async function fetchAssetSignature() {
    try {
      const parts = await Promise.all(
        WATCHED_ASSETS.map((asset) =>
          fetch(asset, { method: 'HEAD', cache: 'no-cache', credentials: 'same-origin' })
            .then((res) => {
              if (!res.ok) return '';
              const etag = res.headers.get('etag') || '';
              const lm = res.headers.get('last-modified') || '';
              const cl = res.headers.get('content-length') || '';
              return `${asset}:${etag}|${lm}|${cl}`;
            })
            .catch(() => '')
        )
      );
      const valid = parts.filter(Boolean);
      return valid.length > 0 ? valid.join(';') : '';
    } catch (_) {
      return '';
    }
  }

  async function clearAllCacheAndReload(options = {}) {
    const clearThumbnails = options.clearThumbnails !== false;
    try {
      if (clearThumbnails) {
        localStorage.removeItem(SOURCE_THUMBS_STORAGE_KEY);
      }
      localStorage.removeItem(ASSET_SIG_STORAGE_KEY);
    } catch (_) {}

    try {
      if ('caches' in window && caches.keys) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
      }
    } catch (_) {}

    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
    } catch (_) {}

    try {
      const reloadUrl = new URL(window.location.href);
      reloadUrl.searchParams.set('_cb', String(Date.now()));
      window.location.replace(reloadUrl.toString());
    } catch (_) {
      window.location.reload();
    }
  }

  async function checkForAppUpdates(isInitialLoad) {
    const now = Date.now();
    if (!isInitialLoad && now - lastUpdateCheckAt < 60000) return;
    lastUpdateCheckAt = now;

    if (swRegistration && swRegistration.update) {
      swRegistration.update().catch(() => {});
    }

    const latestSig = await fetchAssetSignature();
    if (!latestSig) return;

    if (isInitialLoad) {
      initialAssetSig = latestSig;
      let prevSig = '';
      try {
        prevSig = localStorage.getItem(ASSET_SIG_STORAGE_KEY) || '';
        localStorage.setItem(ASSET_SIG_STORAGE_KEY, latestSig);
      } catch (_) {}

      // On close-and-reopen in plain HTTP / non-SW browsers, do a single cache-busted reload
      // if IIS/server ETag or Last-Modified changed since the previous session.
      const hasSwController = Boolean('serviceWorker' in navigator && navigator.serviceWorker.controller);
      if (!hasSwController && prevSig && prevSig !== latestSig) {
        let alreadyReloadedSig = '';
        try {
          alreadyReloadedSig = sessionStorage.getItem(AUTO_RELOAD_GUARD_KEY) || '';
        } catch (_) {}
        if (alreadyReloadedSig !== latestSig) {
          try {
            sessionStorage.setItem(AUTO_RELOAD_GUARD_KEY, latestSig);
          } catch (_) {}
          try {
            const reloadUrl = new URL(window.location.href);
            reloadUrl.searchParams.set('_cb', String(Date.now()));
            window.location.replace(reloadUrl.toString());
          } catch (_) {
            window.location.reload();
          }
          return;
        }
      }
      return;
    }

    // While already open: never force-reload; update stored signature (so close & reopen loads fresh)
    // and show a non-intrusive "New version available" banner.
    if (initialAssetSig && latestSig !== initialAssetSig) {
      try {
        localStorage.setItem(ASSET_SIG_STORAGE_KEY, latestSig);
      } catch (_) {}
      showUpdateBanner();
    }
  }

  // 1. Service Worker Registration (relative ./ for IIS subfolder portability)
  if ('serviceWorker' in navigator) {
    const hadInitialController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadInitialController) {
        showUpdateBanner();
      }
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => {
          swRegistration = reg;
          console.log('[PWA] Service Worker registered successfully with scope:', reg.scope);
          if (reg && reg.update) {
            reg.update().catch(() => {});
          }
        })
        .catch((err) => {
          console.warn('[PWA] Service Worker registration failed:', err);
        });
    });
  }

  window.addEventListener('load', () => {
    checkForAppUpdates(true);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForAppUpdates(false);
    }
  });

  // 2. Install Prompt State & Helpers (Chromium / Android / Desktop)
  let deferredInstallPrompt = null;

  function isStandalone() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches
    );
  }

  function updateInstallButtonState() {
    const installBtns = document.querySelectorAll('[data-pwa-install-btn]');
    const showInstall = !isStandalone() && Boolean(deferredInstallPrompt);

    installBtns.forEach((btn) => {
      if (showInstall) {
        btn.hidden = false;
        btn.style.display = '';
        btn.title = 'Install App on Device';
      } else {
        btn.hidden = true;
        btn.style.display = 'none';
      }
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    updateInstallButtonState();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    updateInstallButtonState();
    console.log('[PWA] App successfully installed');
  });

  function triggerPWAInstall() {
    if (!deferredInstallPrompt) return;

    // Close dropdown menu overlay if install was clicked from inside it
    const dropdownOverlay = document.getElementById('dropdown-menu-overlay');
    if (dropdownOverlay && dropdownOverlay.classList.contains('open')) {
      dropdownOverlay.classList.remove('open');
      if (window.DialogBackManager && typeof window.DialogBackManager.pop === 'function') {
        window.DialogBackManager.pop('dropdown-menu');
      }
    }

    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice
      .then((choiceResult) => {
        if (choiceResult && choiceResult.outcome === 'accepted') {
          console.log('[PWA] User accepted installation prompt');
        }
        deferredInstallPrompt = null;
        updateInstallButtonState();
      })
      .catch(() => {
        deferredInstallPrompt = null;
        updateInstallButtonState();
      });
  }

  // 3. Fullscreen Controller (Supports both Browser and Installed PWA)
  function isFullscreen() {
    return !!(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
    );
  }

  function toggleFullscreen() {
    if (!isFullscreen()) {
      const docEl = document.documentElement;
      if (docEl.requestFullscreen) {
        docEl.requestFullscreen().catch((err) => {
          console.warn('[PWA] Fullscreen error:', err.message);
        });
      } else if (docEl.webkitRequestFullscreen) {
        docEl.webkitRequestFullscreen();
      } else if (docEl.mozRequestFullScreen) {
        docEl.mozRequestFullScreen();
      } else if (docEl.msRequestFullscreen) {
        docEl.msRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      } else if (document.mozCancelFullScreen) {
        document.mozCancelFullScreen();
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen();
      }
    }
  }

  function updateFullscreenButtons() {
    const fsBtns = document.querySelectorAll('[data-fullscreen-btn]');
    const active = isFullscreen();

    fsBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('active-fullscreen', active);
      btn.title = active
        ? 'Exit Fullscreen Mode'
        : 'Enter Fullscreen Mode (Edge-to-Edge)';

      const enterIcon = btn.querySelector('[data-fs-icon-enter]');
      const exitIcon = btn.querySelector('[data-fs-icon-exit]');
      if (enterIcon) enterIcon.style.display = active ? 'none' : 'block';
      if (exitIcon) exitIcon.style.display = active ? 'block' : 'none';
    });
  }

  document.addEventListener('fullscreenchange', updateFullscreenButtons);
  document.addEventListener('webkitfullscreenchange', updateFullscreenButtons);

  // Listen for display-mode transitions
  ['standalone', 'fullscreen', 'minimal-ui'].forEach((mode) => {
    const mq = window.matchMedia(`(display-mode: ${mode})`);
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', updateInstallButtonState);
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    updateInstallButtonState();
    updateFullscreenButtons();

    // Auto-enter immersive fullscreen on first tap/interaction if launched in installed PWA mode
    const autoFullscreenHandler = () => {
      if (isStandalone() && !isFullscreen()) {
        const docEl = document.documentElement;
        if (docEl.requestFullscreen) {
          docEl.requestFullscreen().catch(() => {});
        } else if (docEl.webkitRequestFullscreen) {
          docEl.webkitRequestFullscreen();
        }
      }
      document.removeEventListener('click', autoFullscreenHandler);
      document.removeEventListener('touchstart', autoFullscreenHandler);
    };

    document.addEventListener('click', autoFullscreenHandler, { once: true });
    document.addEventListener('touchstart', autoFullscreenHandler, { once: true });

    document.querySelectorAll('[data-pwa-install-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        triggerPWAInstall();
      });
    });

    document.querySelectorAll('[data-fullscreen-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        toggleFullscreen();
      });
    });

    const btnUpdateReload = document.getElementById('btn-pwa-update-reload');
    const btnUpdateDismiss = document.getElementById('btn-pwa-update-dismiss');
    if (btnUpdateReload) {
      btnUpdateReload.addEventListener('click', (e) => {
        e.preventDefault();
        clearAllCacheAndReload({ clearThumbnails: false });
      });
    }
    if (btnUpdateDismiss) {
      btnUpdateDismiss.addEventListener('click', (e) => {
        e.preventDefault();
        hideUpdateBanner();
      });
    }
    if (updateBannerPending) {
      showUpdateBanner();
    }
  });

  window.PWA = {
    triggerInstall: triggerPWAInstall,
    toggleFullscreen: toggleFullscreen,
    isFullscreen: isFullscreen,
    isStandalone: isStandalone,
    clearAllCacheAndReload: clearAllCacheAndReload,
    checkForUpdates: () => checkForAppUpdates(false)
  };
})();
