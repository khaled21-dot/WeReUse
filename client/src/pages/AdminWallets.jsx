import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, Loader2, Minus, Plus, Search, ShieldAlert, Wallet, X } from 'lucide-react';
import ModerationPanel from '../components/ModerationPanel';
import Alert from '../components/Alert';
import Spinner from '../components/Spinner';
import Avatar from '../components/chat/Avatar';
import { Stars } from '../components/StarRating';
import { useToast } from '../context/ToastContext';
import { adminApi } from '../api';
import { parseApiError } from '../api/client';
import { formatDateTime } from '../utils/format';
import { TX_LABELS, formatTaka, signedTaka } from '../utils/payments';
import { ACCOUNT_STATUS } from '../utils/support';

const MAX_ADJUST = 1000000;

// Add or remove demo balance for one student
function AdjustForm({ user, onDone, onCancel }) {
  const toast = useToast();
  const [type, setType] = useState('credit');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const n = Number(amount);
    if (!amount || !Number.isInteger(n) || n < 1) return setError('Enter a whole amount of at least 1');
    if (n > MAX_ADJUST) return setError(`At most ${formatTaka(MAX_ADJUST)} at a time`);
    if (type === 'debit' && n > user.walletBalance) return setError(`${user.name} only has ${formatTaka(user.walletBalance)}`);
    setBusy(true);
    setError('');
    try {
      const res = await adminApi.adjustWallet(user.id, { type, amount: n, note: note.trim() });
      toast.success(res.data.message);
      onDone(user.id, res.data.data.balance);
    } catch (err) {
      const parsed = parseApiError(err);
      setError(parsed.fieldErrors.amount || parsed.fieldErrors.note || parsed.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <form onSubmit={submit} noValidate className="mt-3 rounded-lg border border-blue-200 bg-blue-50/50 p-3.5" aria-label={`Change ${user.name}'s balance`}>
      <div className="flex flex-wrap items-end gap-3">
        <fieldset>
          <legend className="label">Action</legend>
          <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
            {[
              { v: 'credit', l: 'Add', icon: Plus },
              { v: 'debit', l: 'Remove', icon: Minus },
            ].map(({ v, l, icon: Icon }) => (
              <label key={v} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold ${type === v ? (v === 'credit' ? 'bg-green-600 text-white' : 'bg-coral-600 text-white') : 'text-ink-soft'}`}>
                <input type="radio" name={`type-${user.id}`} value={v} checked={type === v} onChange={() => setType(v)} className="sr-only" />
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {l}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor={`amount-${user.id}`} className="label">
            Amount (৳)
          </label>
          <input
            id={`amount-${user.id}`}
            inputMode="numeric"
            className="input w-36"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))}
            aria-invalid={error ? 'true' : 'false'}
          />
        </div>
        <div className="min-w-[12rem] flex-1">
          <label htmlFor={`note-${user.id}`} className="label">
            Note <span className="font-normal text-ink-faint">(shown to the student)</span>
          </label>
          <input id={`note-${user.id}`} className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Demo top-up" />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-coral-600">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={busy} className={`btn !py-2 text-sm ${type === 'credit' ? 'btn-success' : 'btn-danger'}`}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {type === 'credit' ? 'Add balance' : 'Remove balance'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className="btn btn-secondary !py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}

function WalletHistory({ userId }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    adminApi
      .walletHistory(userId)
      .then((res) => setRows(res.data.data.transactions))
      .catch((err) => setError(parseApiError(err).message));
  }, [userId]);

  if (error) return <p className="mt-3 text-sm text-coral-600">{error}</p>;
  if (!rows) return <Spinner className="mt-3 h-5 w-5 text-blue-600" label="Loading history" />;
  if (rows.length === 0) return <p className="mt-3 text-sm text-ink-faint">No wallet activity yet.</p>;
  return (
    <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
      {rows.slice(0, 20).map((t) => (
        <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
          <span className="min-w-0">
            <span className="font-semibold">{TX_LABELS[t.type] || t.type}</span>
            <span className="block truncate text-ink-faint">{[t.note, formatDateTime(t.createdAt)].filter(Boolean).join(' · ')}</span>
          </span>
          <span className={`shrink-0 font-bold ${t.amount >= 0 ? 'text-green-700' : 'text-coral-600'}`}>{signedTaka(t.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function AdminWallets() {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState({ id: null, panel: null }); // panel: adjust | history
  const latest = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const res = await adminApi.wallets({ search, page, limit: 20 });
      if (id !== latest.current) return;
      setData(res.data.data);
      setError('');
    } catch (err) {
      if (id !== latest.current) return;
      setError(parseApiError(err).message);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (id, panel) => setOpen((o) => (o.id === id && o.panel === panel ? { id: null, panel: null } : { id, panel }));

  const onAdjusted = (userId, balance) => {
    setData((d) => {
      const before = d.users.find((u) => u.id === userId)?.walletBalance || 0;
      return { ...d, totalBalance: d.totalBalance + (balance - before), users: d.users.map((u) => (u.id === userId ? { ...u, walletBalance: balance } : u)) };
    });
    setOpen({ id: userId, panel: 'history' });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="inline-flex items-center gap-2.5 text-3xl font-bold">
        <Wallet className="h-8 w-8 text-blue-600" aria-hidden="true" />
        Demo wallets
      </h1>
      <p className="mt-1 text-ink-soft">Add or remove demo balance, or block / remove a student. Every change is logged.</p>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
          <label htmlFor="wallet-search" className="sr-only">
            Search students
          </label>
          <input id="wallet-search" className="input pl-9" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search name, e-mail or reg. number" />
        </div>
        {data && (
          <p className="text-sm text-ink-soft">
            Total demo money in wallets: <span className="font-bold text-ink">{formatTaka(data.totalBalance)}</span>
          </p>
        )}
      </div>

      {error && (
        <Alert variant="error" className="mt-4">
          {error}
        </Alert>
      )}

      {loading && !data && (
        <div className="flex justify-center py-12">
          <Spinner className="h-7 w-7 text-blue-600" label="Loading wallets" />
        </div>
      )}

      {data && (
        <>
          {data.users.length === 0 ? (
            <p className="mt-4 rounded-xl border border-line bg-surface p-8 text-center text-ink-faint">No students found.</p>
          ) : (
            <ul className={`mt-4 space-y-3 ${loading ? 'opacity-60' : ''}`}>
              {data.users.map((u) => (
                <li key={u.id} className="rounded-xl border border-line bg-surface p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <Avatar name={u.name} src={u.avatar} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        <Link to={`/users/${u.id}`} className="hover:text-blue-700 hover:underline">
                          {u.name}
                        </Link>
                        {u.status !== 'active' && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${(ACCOUNT_STATUS[u.status] || ACCOUNT_STATUS.active).badge}`}>{(ACCOUNT_STATUS[u.status] || ACCOUNT_STATUS.active).label}</span>}
                        {u.verificationStatus !== 'verified' && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{u.verificationStatus}</span>}
                      </p>
                      <p className="truncate text-sm text-ink-soft">
                        {u.email} · {u.universityRegNumber}
                      </p>
                      <Stars value={u.rating} count={u.ratingCount} size="xs" />
                    </div>
                    <p className="text-right">
                      <span className="block text-xs text-ink-faint">Balance</span>
                      <span className="text-xl font-bold">{formatTaka(u.walletBalance)}</span>
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => toggle(u.id, 'adjust')} className="btn btn-secondary !py-1.5 text-sm" aria-expanded={open.id === u.id && open.panel === 'adjust'}>
                      {open.id === u.id && open.panel === 'adjust' ? <X className="h-4 w-4" aria-hidden="true" /> : <Wallet className="h-4 w-4" aria-hidden="true" />}
                      Add / remove balance
                    </button>
                    <button type="button" onClick={() => toggle(u.id, 'history')} className="btn btn-ghost !py-1.5 text-sm" aria-expanded={open.id === u.id && open.panel === 'history'}>
                      <History className="h-4 w-4" aria-hidden="true" />
                      History
                    </button>
                    <button type="button" onClick={() => toggle(u.id, 'moderate')} className="btn btn-ghost !py-1.5 text-sm" aria-expanded={open.id === u.id && open.panel === 'moderate'}>
                      <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                      Block / remove
                    </button>
                  </div>
                  {open.id === u.id && open.panel === 'moderate' && (
                    <div className="mt-3">
                      <ModerationPanel account={u} onChanged={(next) => setData((d) => ({ ...d, users: d.users.map((x) => (x.id === u.id ? { ...x, ...next } : x)) }))} />
                    </div>
                  )}
                  {open.id === u.id && open.panel === 'adjust' && <AdjustForm user={u} onDone={onAdjusted} onCancel={() => setOpen({ id: null, panel: null })} />}
                  {open.id === u.id && open.panel === 'history' && <WalletHistory key={`${u.id}-${u.walletBalance}`} userId={u.id} />}
                </li>
              ))}
            </ul>
          )}

          {data.pagination.pages > 1 && (
            <nav className="mt-5 flex items-center justify-center gap-3" aria-label="Pages">
              <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading} className="btn btn-secondary !py-2 text-sm">
                Previous
              </button>
              <span className="text-sm text-ink-soft">
                Page {page} of {data.pagination.pages}
              </span>
              <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page >= data.pagination.pages || loading} className="btn btn-secondary !py-2 text-sm">
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
