import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Only one pop-up at a time: the phone menu, the notifications list, the account / admin menus and the
 * assistant chat share this. Opening one closes whichever other one was open, so they never pile up
 * on top of each other on a small screen.
 */
let current = null;
const listeners = new Set();
const setCurrent = (value) => {
  if (value === current) return;
  current = value;
  listeners.forEach((fn) => fn());
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const read = () => current;

/** Which pop-up is open right now (or null). */
export const useActiveOverlay = () => useSyncExternalStore(subscribe, read, read);

/** [open, setOpen] for one named pop-up; setOpen takes a value or a function, like useState. */
export function useOverlay(name) {
  const active = useActiveOverlay();
  const open = active === name;
  const setOpen = useCallback(
    (value) => {
      const next = typeof value === 'function' ? value(current === name) : value;
      if (next) setCurrent(name);
      else if (current === name) setCurrent(null);
    },
    [name]
  );
  useEffect(() => () => current === name && setCurrent(null), [name]); // closed when its owner goes away
  return [open, setOpen];
}

/** for tests: start every test with nothing open */
export const resetOverlays = () => setCurrent(null);

/** Does the screen match a media query (updates when it changes, e.g. turning a phone)? */
export function useMediaQuery(query) {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener?.('change', onChange);
    return () => list.removeEventListener?.('change', onChange);
  }, [query]);
  return matches;
}

/** phones: up to 639px wide (Tailwind's `sm` starts at 640px) */
export const PHONE = '(max-width: 639px)';

/**
 * While `locked`, the page behind a full-screen pop-up does not scroll (scrolling the pop-up never moves
 * the page). Counted, so two locks at once release correctly; the scroll position is kept.
 */
let locks = 0;
export function useScrollLock(locked) {
  useEffect(() => {
    if (!locked) return undefined;
    const root = document.documentElement;
    if (locks++ === 0) {
      root.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    }
    return () => {
      if (--locks === 0) {
        root.style.overflow = '';
        document.body.style.overflow = '';
      }
    };
  }, [locked]);
}
