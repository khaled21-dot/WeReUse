import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Gift, ShieldCheck, Wallet as WalletIcon } from 'lucide-react';
import Alert from '../components/Alert';
import Spinner from '../components/Spinner';
import { useRealtimeEvent } from '../context/RealtimeContext';
import { walletApi } from '../api';
import { parseApiError } from '../api/client';
import { formatDateTime } from '../utils/format';
import { TX_LABELS, formatTaka, signedTaka } from '../utils/payments';

const TX_ICON = { welcome: Gift, admin_credit: ArrowDownLeft, sale: ArrowDownLeft, admin_debit: ArrowUpRight, purchase: ArrowUpRight };

export default function Wallet() {
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | error
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await walletApi.get();
      setData(res.data.data);
      setState('ready');
    } catch (err) {
      setProblem(parseApiError(err).message);
      setState('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // a purchase, a sale or an admin changed the balance: reload the history too
  useRealtimeEvent('wallet:update', load);

  if (state === 'loading') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner className="h-8 w-8 text-blue-600" label="Loading your wallet" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold">My wallet</h1>
      <p className="mt-1 inline-flex items-center gap-1.5 text-ink-soft">
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        Demo money for trying out payments - it has no real value.
      </p>

      {state === 'error' ? (
        <Alert variant="error" className="mt-6">
          {problem}{' '}
          <button type="button" onClick={load} className="font-semibold underline">
            Try again
          </button>
        </Alert>
      ) : (
        <>
          <section className="mt-6 rounded-2xl bg-blue-700 p-6 text-white" aria-labelledby="balance-title">
            <h2 id="balance-title" className="inline-flex items-center gap-2 text-sm font-semibold text-blue-100">
              <WalletIcon className="h-4 w-4" aria-hidden="true" />
              Available balance
            </h2>
            <p className="mt-1 font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">{formatTaka(data.balance)}</p>
            <p className="mt-3 text-sm text-blue-100">Need more? Admins can add demo balance. Money from your sales arrives here instantly.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/listings" className="btn bg-surface !py-2 text-sm text-blue-800 hover:bg-blue-50">
                Browse items
              </Link>
              <Link to="/orders" className="btn border border-blue-300 !py-2 text-sm text-white hover:bg-blue-600">
                My orders
              </Link>
            </div>
          </section>

          <section className="mt-8" aria-labelledby="history-title">
            <h2 id="history-title" className="text-xl font-bold">
              History
            </h2>
            {data.transactions.length === 0 ? (
              <p className="mt-3 rounded-xl border border-line bg-surface p-6 text-center text-ink-faint">No wallet activity yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                {data.transactions.map((t) => {
                  const Icon = TX_ICON[t.type] || WalletIcon;
                  const incoming = t.amount >= 0;
                  return (
                    <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${incoming ? 'bg-green-100 text-green-700' : 'bg-coral-50 text-coral-600'}`}
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{TX_LABELS[t.type] || t.type}</p>
                        <p className="truncate text-sm text-ink-soft">
                          {[t.note, formatDateTime(t.createdAt)].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className={`font-bold ${incoming ? 'text-green-700' : 'text-coral-600'}`}>{signedTaka(t.amount)}</p>
                        <p className="text-xs text-ink-faint">Balance {formatTaka(t.balanceAfter)}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
