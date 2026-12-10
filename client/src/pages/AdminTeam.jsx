import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Mail, MessagesSquare, Phone, RefreshCw, Search, UserMinus, Users } from 'lucide-react';
import Alert from '../components/Alert';
import Spinner from '../components/Spinner';
import Avatar from '../components/chat/Avatar';
import AdminBadge from '../components/AdminBadge';
import { useToast } from '../context/ToastContext';
import { adminApi } from '../api';
import { parseApiError } from '../api/client';
import { formatDate, timeAgo } from '../utils/format';

const matches = (admin, q) => [admin.name, admin.email, admin.phone].some((v) => (v || '').toLowerCase().includes(q));

function addedText(addedBy) {
  if (!addedBy) return null;
  const how = addedBy.how === 'promoted' ? 'Promoted from student' : 'Added';
  return addedBy.name ? `${how} by ${addedBy.name}` : how;
}

const REMOVE_MODES = [
  {
    value: 'student',
    label: 'Keep them as a student',
    text: 'They lose the admin role and stay as a regular student with the same e-mail and password. Their items, chats, orders and wallet stay. Their admin messages are removed.',
  },
  {
    value: 'delete',
    label: 'Delete their account completely',
    text: 'Their account is deleted together with their items, chats, wallet and admin messages. This cannot be undone.',
  },
];

/** "Remove admin": asks first, offers "keep as student" (default) or "delete", takes an optional reason (audit log) */
function RemoveAdminPanel({ admin, onRemoved, onCancel }) {
  const toast = useToast();
  const [mode, setMode] = useState('student');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = admin.name.split(' ')[0];

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await adminApi.removeAdmin(admin.id, { mode, reason: reason.trim() });
      toast.success(res.data.message);
      onRemoved(admin.id);
    } catch (err) {
      setError(parseApiError(err).message);
      setBusy(false);
    }
  };

  return (
    <div role="group" aria-label={`Remove ${admin.name}`} className="mt-3 rounded-lg border border-coral-600/40 bg-coral-50 p-3.5 text-sm">
      <p className="font-semibold text-coral-800">Remove {admin.name} as an admin?</p>
      <p className="mt-1 text-ink-soft">They are logged out of the admin account at once. The audit log keeps what they did.</p>
      <fieldset className="mt-3 space-y-2">
        <legend className="sr-only">What happens to {admin.name}</legend>
        {REMOVE_MODES.map((m) => (
          <label key={m.value} className={`flex cursor-pointer gap-2.5 rounded-lg border p-2.5 ${mode === m.value ? 'border-coral-600/60 bg-surface' : 'border-line'}`}>
            <input type="radio" name={`remove-mode-${admin.id}`} value={m.value} checked={mode === m.value} onChange={() => setMode(m.value)} className="mt-0.5" />
            <span>
              <span className="block font-semibold text-ink">{m.label}</span>
              <span className="block text-ink-soft">{m.text}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label htmlFor={`remove-reason-${admin.id}`} className="label mt-3">
        Reason <span className="font-normal text-ink-faint">(optional, kept in the audit log)</span>
      </label>
      <input id={`remove-reason-${admin.id}`} className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      {error && (
        <p role="alert" className="mt-2 font-medium text-coral-600">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={remove} disabled={busy} className="btn btn-danger !py-1.5 text-sm">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {mode === 'student' ? `Yes, make ${first} a student` : `Yes, delete ${first}'s account`}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className="btn btn-ghost !py-1.5 text-sm">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The admin team: every admin can see who the other admins are and how to reach them. */
export default function AdminTeam() {
  const [admins, setAdmins] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [removing, setRemoving] = useState(null); // id of the admin whose "Remove" panel is open

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.admins();
      setAdmins(res.data.data.admins);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return admins && q ? admins.filter((a) => matches(a, q)) : admins;
  }, [admins, search]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="inline-flex items-center gap-2.5 text-3xl font-bold">
        <Users className="h-8 w-8 text-blue-600" aria-hidden="true" />
        Admins
      </h1>
      <p className="mt-1 text-ink-soft">Everyone who runs WeReUse{admins ? ` (${admins.length})` : ''}.</p>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
          <label htmlFor="admin-search" className="sr-only">
            Search admins
          </label>
          <input id="admin-search" className="input pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, e-mail or phone" />
        </div>
        <button type="button" onClick={load} disabled={loading} className="btn btn-ghost !py-2 text-sm">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <Alert variant="error" className="mt-4">
          {error}
        </Alert>
      )}

      {loading && !admins && (
        <div className="flex justify-center py-12">
          <Spinner className="h-7 w-7 text-blue-600" label="Loading admins" />
        </div>
      )}

      {shown &&
        (shown.length === 0 ? (
          <p className="mt-4 rounded-xl border border-line bg-surface p-8 text-center text-ink-faint">No admins match “{search.trim()}”.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="Admin list">
            {shown.map((a) => (
              <li key={a.id} className={`rounded-xl border bg-surface p-4 ${a.isYou ? 'border-blue-300 ring-1 ring-blue-200' : 'border-line'}`}>
                <div className="flex items-start gap-3">
                  <Avatar name={a.name} src={a.avatar} tone="gold" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {a.marketplaceId && !a.isYou ? (
                        <Link to={`/users/${a.marketplaceId}`} className="hover:text-blue-700 hover:underline">
                          {a.name}
                        </Link>
                      ) : (
                        <span>{a.name}</span>
                      )}
                      <AdminBadge badge={a.adminBadge} size="sm" />
                      {a.isYou && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">You</span>}
                      {a.status !== 'active' && <span className="rounded-full bg-coral-100 px-2 py-0.5 text-xs font-semibold text-coral-800">Disabled</span>}
                    </p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ink-soft">
                      <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <a href={`mailto:${a.email}`} className="truncate hover:text-blue-700 hover:underline">
                        {a.email}
                      </a>
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-soft">
                      <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <a href={`tel:${a.phone}`} className="hover:text-blue-700 hover:underline">
                        {a.phone}
                      </a>
                    </p>
                    <p className="mt-2 text-xs text-ink-faint">
                      Admin since {formatDate(a.createdAt)}
                      {addedText(a.addedBy) ? ` · ${addedText(a.addedBy)}` : ''}
                      {' · '}
                      {a.lastLoginAt ? `last login ${timeAgo(a.lastLoginAt)}` : 'never logged in'}
                    </p>
                    {!a.isYou && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {a.status === 'active' && (
                          <Link to={`/admin/messages?with=${a.id}`} className="btn btn-secondary !py-1.5 text-sm" aria-label={`Message ${a.name}`}>
                            <MessagesSquare className="h-4 w-4" aria-hidden="true" />
                            Message
                          </Link>
                        )}
                        {removing !== a.id && (
                          <button type="button" onClick={() => setRemoving(a.id)} className="btn btn-ghost !py-1.5 text-sm text-coral-600" aria-label={`Remove admin ${a.name}`}>
                            <UserMinus className="h-4 w-4" aria-hidden="true" />
                            Remove admin
                          </button>
                        )}
                      </div>
                    )}
                    {removing === a.id && (
                      <RemoveAdminPanel
                        admin={a}
                        onCancel={() => setRemoving(null)}
                        onRemoved={(id) => {
                          setRemoving(null);
                          setAdmins((list) => list.filter((x) => x.id !== id));
                        }}
                      />
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
