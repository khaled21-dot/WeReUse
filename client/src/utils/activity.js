// When did the person last click, type, scroll or touch (in ANY tab of this browser)?
// Used for the session timeout: background refreshes (unread counts, notifications) are not activity.
const KEY = 'wereuse:lastActive';
const ACTIVE_WINDOW_MS = 2 * 60 * 1000; // requests within this long after real activity renew the login

let lastActive = Date.now();

function readShared() {
  try {
    const n = Number(localStorage.getItem(KEY));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/** Remembers "the person did something now" (written to storage at most every few seconds). */
export function markActive(now = Date.now()) {
  const wasStale = now - lastActive > 5000;
  lastActive = now;
  if (wasStale) {
    try {
      localStorage.setItem(KEY, String(now));
    } catch {
      /* storage blocked: this tab still knows */
    }
  }
}

/** The newest activity in this tab or any other tab. */
export function lastActivityAt() {
  return Math.max(lastActive, readShared());
}

/** Did the person do something in the last couple of minutes? (Then a request renews the login.) */
export function isRecentlyActive(now = Date.now()) {
  return now - lastActivityAt() < ACTIVE_WINDOW_MS;
}

const EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'];

/** Starts listening for activity; returns a function that stops it. */
export function trackActivity() {
  const onActivity = () => markActive();
  let lastMove = 0;
  const onMove = () => {
    const now = Date.now();
    if (now - lastMove > 10000) {
      lastMove = now;
      markActive(now);
    }
  };
  EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));
  window.addEventListener('mousemove', onMove, { passive: true });
  return () => {
    EVENTS.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
    window.removeEventListener('mousemove', onMove);
  };
}
