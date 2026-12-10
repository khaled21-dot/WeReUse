// The notification sound: a short two-note chime made with the Web Audio API (no sound file to download).
// On/off is remembered in this browser. Browsers only allow sound after the person has clicked or typed
// on the page once, so the audio is unlocked on the first interaction.

const SETTING_KEY = 'wereuse:notificationSound'; // "on" (default) | "off"
const LAST_KEY = 'wereuse:lastChimeId'; //            the newest notification that already chimed (any tab)

let memorySetting = null; // used when storage is blocked
let memoryLast = null;
let ctx = null;

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the in-memory copy still works for this tab */
  }
};

export function isSoundOn() {
  const v = read(SETTING_KEY) ?? memorySetting;
  return v !== 'off';
}

export function setSoundOn(on) {
  memorySetting = on ? 'on' : 'off';
  write(SETTING_KEY, memorySetting);
}

function audioContext() {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call after a click/key press: lets later chimes play (browsers block sound before any interaction). */
export function unlockAudio() {
  const ac = audioContext();
  if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
}

/** Plays the chime (even when the setting is off - callers check isSoundOn). Never throws. */
export function playChime() {
  const ac = audioContext();
  if (!ac) return;
  try {
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const start = ac.currentTime + 0.02;
    [
      [880, 0], // A5
      [1318.5, 0.13], // E6
    ].forEach(([freq, offset]) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = start + offset;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(gain).connect(ac.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  } catch {
    /* no sound is better than an error */
  }
}

/**
 * Chimes for a new notification, once per notification across all open tabs, and only if sound is on.
 * Returns true when it played.
 */
export function chimeFor(notificationId) {
  if (!notificationId || !isSoundOn()) return false;
  const last = read(LAST_KEY) ?? memoryLast;
  if (last === String(notificationId)) return false; // another tab already played it
  memoryLast = String(notificationId);
  write(LAST_KEY, memoryLast);
  playChime();
  return true;
}
