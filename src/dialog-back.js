// ===========================================================================
// Shared Dialog Back-Gesture Stack Manager
// Intercepts browser / mobile Back gestures to close open dialogs one layer
// at a time instead of navigating away from the current page.
// ===========================================================================
(function () {
  if (window.DialogBackManager) return;

  const sessionId = `vv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  let tokenSeq = 0;
  const entries = [];
  let queuedBackSteps = 0;
  let flushScheduled = false;
  let pendingProgrammaticPops = 0;
  let lastHandledPopstateEvent = null;
  const settledCallbacks = [];
  let settleFallbackTimer = null;

  function flushSettledCallbacks() {
    if (settleFallbackTimer) {
      clearTimeout(settleFallbackTimer);
      settleFallbackTimer = null;
    }
    while (settledCallbacks.length > 0) {
      const cb = settledCallbacks.shift();
      try {
        cb();
      } catch (_) {}
    }
  }

  function scheduleSettleFallback() {
    if (settleFallbackTimer) clearTimeout(settleFallbackTimer);
    settleFallbackTimer = setTimeout(() => {
      settleFallbackTimer = null;
      pendingProgrammaticPops = 0;
      flushSettledCallbacks();
    }, 250);
  }

  function buildHistoryState(entry) {
    const current = (window.history.state && typeof window.history.state === 'object')
      ? window.history.state
      : {};
    return {
      ...current,
      __vvDialogBack: {
        sessionId,
        token: entry.token,
        id: entry.id
      }
    };
  }

  function scheduleBackFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    const run = () => {
      flushScheduled = false;
      const steps = queuedBackSteps;
      queuedBackSteps = 0;
      if (steps > 0) {
        pendingProgrammaticPops += 1;
        scheduleSettleFallback();
        try {
          window.history.go(-steps);
        } catch (err) {
          pendingProgrammaticPops = Math.max(0, pendingProgrammaticPops - 1);
          if (pendingProgrammaticPops === 0) {
            flushSettledCallbacks();
          }
        }
      } else if (pendingProgrammaticPops === 0) {
        flushSettledCallbacks();
      }
    };
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(run);
    } else {
      Promise.resolve().then(run);
    }
  }

  function push(id, onBack) {
    if (!id) return;
    const existing = entries.find((e) => e.id === id);
    if (existing) {
      existing.onBack = onBack;
      return;
    }
    const entry = {
      id,
      onBack,
      token: ++tokenSeq
    };
    entries.push(entry);
    try {
      if (queuedBackSteps > 0) {
        queuedBackSteps -= 1;
        window.history.replaceState(buildHistoryState(entry), '');
      } else {
        window.history.pushState(buildHistoryState(entry), '');
      }
    } catch (err) {
      // Ignore History API restrictions in sandboxed environments
    }
  }

  function pop(id) {
    if (!id) return;
    const idx = entries.findIndex((e) => e.id === id);
    if (idx === -1) return;
    entries.splice(idx, 1);
    queuedBackSteps += 1;
    scheduleBackFlush();
  }

  function has(id) {
    return entries.some((e) => e.id === id);
  }

  function isHandledEvent(ev) {
    return Boolean(ev && ev === lastHandledPopstateEvent);
  }

  function whenSettled(cb) {
    if (typeof cb !== 'function') return;
    if (queuedBackSteps === 0 && pendingProgrammaticPops === 0) {
      cb();
      return;
    }
    settledCallbacks.push(cb);
  }

  window.addEventListener('popstate', (ev) => {
    if (pendingProgrammaticPops > 0) {
      lastHandledPopstateEvent = ev;
      pendingProgrammaticPops -= 1;
      if (pendingProgrammaticPops === 0 && queuedBackSteps === 0) {
        flushSettledCallbacks();
      }
      return;
    }
    if (entries.length === 0) return;
    const top = entries.pop();
    if (!top) return;
    lastHandledPopstateEvent = ev;
    const keepOpen = () => {
      push(top.id, top.onBack);
    };
    if (typeof top.onBack === 'function') {
      top.onBack(keepOpen);
    }
  });

  window.DialogBackManager = {
    push,
    pop,
    has,
    isHandledEvent,
    whenSettled
  };
})();
