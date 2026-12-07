import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { isDark, setTheme } from '../utils/theme';

/** The light / dark mode button in the top bar */
export default function ThemeToggle({ className = '' }) {
  const [dark, setDark] = useState(isDark);
  const toggle = () => {
    const next = !dark;
    setTheme(next ? 'dark' : 'light');
    setDark(next);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className={`rounded-lg p-2 text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink ${className}`}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={dark}
      title={dark ? 'Light mode' : 'Dark mode'}
    >
      {dark ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
    </button>
  );
}
