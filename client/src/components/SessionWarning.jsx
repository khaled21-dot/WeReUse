import { Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/** Shown in the last 2 minutes before an inactive session ends, with a button to stay logged in. */
export default function SessionWarning() {
  const { user, idleSecondsLeft, stayLoggedIn, logout } = useAuth();
  if (!user || idleSecondsLeft == null) return null;
  const m = Math.floor(idleSecondsLeft / 60);
  const s = String(idleSecondsLeft % 60).padStart(2, '0');
  return (
    <div className="fixed inset-x-3 bottom-3 z-[70] flex justify-center sm:inset-x-auto sm:right-4 sm:bottom-4">
      <div
        role="alertdialog"
        aria-labelledby="session-warning-title"
        aria-describedby="session-warning-text"
        className="w-full max-w-sm rounded-xl border border-amber-300 bg-surface p-4 shadow-lg"
      >
        <p id="session-warning-title" className="flex items-center gap-2 font-semibold">
          <Clock className="h-5 w-5 text-amber-600" aria-hidden="true" />
          Are you still there?
        </p>
        <p id="session-warning-text" className="mt-1 text-sm text-ink-soft">
          For your security you will be logged out in{' '}
          <strong className="tabular-nums text-ink">
            {m}:{s}
          </strong>{' '}
          because there has been no activity.
        </p>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => logout()} className="btn btn-ghost !py-1.5 text-sm">
            Log out now
          </button>
          <button type="button" onClick={stayLoggedIn} className="btn btn-primary !py-1.5 text-sm" autoFocus>
            Stay logged in
          </button>
        </div>
      </div>
    </div>
  );
}
