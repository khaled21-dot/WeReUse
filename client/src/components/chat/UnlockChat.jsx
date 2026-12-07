import { useState } from 'react';
import { KeyRound, Loader2, Lock } from 'lucide-react';
import PasswordField from '../PasswordField';
import { useE2EE } from '../../context/E2EEContext';

/**
 * Shown when this device does not have the chat keys unlocked yet (e.g. a new browser, or after the
 * browser data was cleared). The password unlocks the private key in the browser; it is checked by
 * decrypting the key, and is never stored.
 */
export default function UnlockChat({ compact = false }) {
  const { unlock, status } = useE2EE();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (status === 'checking') {
    return (
      <p className="inline-flex items-center gap-2 text-sm text-ink-soft" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Checking your secure chat keys…
      </p>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    if (!password) return setError('Enter your password');
    setBusy(true);
    setError('');
    try {
      await unlock(password);
      setPassword('');
    } catch (err) {
      setError(err.message || 'Could not unlock your messages.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`rounded-xl border border-blue-200 bg-blue-50/70 ${compact ? 'p-3' : 'p-4'}`} aria-label="Unlock secure chat">
      <p className="inline-flex items-center gap-2 font-semibold text-blue-900">
        <Lock className="h-4 w-4" aria-hidden="true" />
        Unlock your end-to-end encrypted messages
      </p>
      <p className="mt-1 text-sm text-ink-soft">
        Messages are encrypted so only you and the other student can read them. Enter your WeReUse password once on this device to unlock
        your key. Your password never leaves this page except to log in.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="flex-1">
          <PasswordField
            id="unlock-password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            error={error}
          />
        </div>
        <button type="submit" disabled={busy} className="btn btn-primary sm:mt-6">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
          Unlock
        </button>
      </div>
    </form>
  );
}
