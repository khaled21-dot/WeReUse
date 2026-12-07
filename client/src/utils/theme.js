// Light / dark theme: a "dark" class on <html> (public/theme-init.js sets it before the first paint).
const KEY = 'wereuse:theme';

export const isDark = () => document.documentElement.classList.contains('dark');

export function setTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* private mode: just for this visit */
  }
}
