import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import Alert from '../components/Alert';
import Spinner from '../components/Spinner';
import { AiLabel, Factors, RangeBar } from '../components/ai/PriceInsight';
import { useToast } from '../context/ToastContext';
import { aiApi, categoryApi } from '../api';
import { parseApiError } from '../api/client';
import { formatDateTime } from '../utils/format';
import { CONDITION_OPTIONS, UNIT_OPTIONS } from '../utils/listings';
import { formatTaka } from '../utils/payments';

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-[13px] text-ink-faint">{label}</p>
      <p className="mt-0.5 text-2xl font-bold">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-faint">{hint}</p>}
    </div>
  );
}

// Try the model by hand
function Playground() {
  const [categories, setCategories] = useState([]);
  const [v, setV] = useState({ title: '', category: '', condition: 'good', usedValue: '6', usedUnit: 'months', price: '' });
  const [estimate, setEstimate] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    categoryApi
      .list({ status: 'active', limit: 100 })
      .then((res) => setCategories(res.data.data.categories || []))
      .catch(() => {});
  }, []);

  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const run = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await aiApi.estimate({
        title: v.title,
        category: v.category || undefined,
        condition: v.condition,
        ...(v.condition !== 'new' && v.usedValue ? { usedValue: Number(v.usedValue), usedUnit: v.usedUnit } : {}),
        ...(Number(v.price) > 0 ? { price: Number(v.price) } : {}),
      });
      setEstimate(res.data.data.estimate);
    } catch (err) {
      const parsed = parseApiError(err);
      setError(Object.values(parsed.fieldErrors)[0] || parsed.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-8 rounded-xl border border-line bg-surface p-5" aria-labelledby="try-title">
      <h2 id="try-title" className="text-lg font-bold">
        Try it
      </h2>
      <form onSubmit={run} className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="ai-title" className="label">
            Item title
          </label>
          <input id="ai-title" className="input" maxLength={100} value={v.title} onChange={set('title')} placeholder="e.g. Dell laptop core i5 8gb ram" />
        </div>
        <div>
          <label htmlFor="ai-category" className="label">
            Category
          </label>
          <select id="ai-category" className="input" value={v.category} onChange={set('category')}>
            <option value="">(none)</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ai-condition" className="label">
            Condition
          </label>
          <select id="ai-condition" className="input" value={v.condition} onChange={set('condition')}>
            {CONDITION_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {v.condition !== 'new' && (
          <div className="flex gap-2">
            <div className="w-24">
              <label htmlFor="ai-used" className="label">
                Used for
              </label>
              <input id="ai-used" inputMode="numeric" className="input" value={v.usedValue} onChange={(e) => setV((x) => ({ ...x, usedValue: e.target.value.replace(/\D/g, '').slice(0, 2) }))} />
            </div>
            <div className="flex-1">
              <label htmlFor="ai-unit" className="label">
                Unit
              </label>
              <select id="ai-unit" className="input" value={v.usedUnit} onChange={set('usedUnit')}>
                {UNIT_OPTIONS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        <div>
          <label htmlFor="ai-price" className="label">
            Asking price <span className="font-normal text-ink-faint">(optional)</span>
          </label>
          <input id="ai-price" inputMode="numeric" className="input" value={v.price} onChange={(e) => setV((x) => ({ ...x, price: e.target.value.replace(/\D/g, '').slice(0, 7) }))} />
        </div>
        <div className="sm:col-span-2">
          <button type="submit" disabled={busy} className="btn btn-primary">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Estimate
          </button>
        </div>
      </form>
      {error && (
        <Alert variant="error" className="mt-3">
          {error}
        </Alert>
      )}
      {estimate && (
        <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50/50 p-4" role="status">
          <AiLabel />
          <p className="mt-2 text-sm">{estimate.summary}</p>
          {estimate.advice && <p className="mt-1 text-sm font-semibold">{estimate.advice}</p>}
          <RangeBar low={estimate.low} typical={estimate.typical} high={estimate.high} price={estimate.price} />
          <p className="mt-2 text-xs text-ink-faint">
            Group: {estimate.category} · {estimate.similarItems} similar training items · confidence {estimate.confidence}
          </p>
          <Factors estimate={estimate} />
        </div>
      )}
    </section>
  );
}

export default function AdminAi() {
  const toast = useToast();
  const [model, setModel] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await aiApi.model();
      setModel(res.data.data.model);
    } catch (err) {
      setError(parseApiError(err).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const retrain = async () => {
    setBusy(true);
    try {
      const res = await aiApi.retrain();
      setModel(res.data.data.model);
      toast.success(res.data.message);
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const h = model?.metrics?.holdout;
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold">
        <AiLabel className="text-3xl" />
      </h1>
      <p className="mt-1 text-ink-soft">WeReUse AI Assistant prices items. It suggests fair price ranges to buyers and sellers. No outside AI service is used.</p>

      {error && (
        <Alert variant="error" className="mt-5">
          {error}
        </Alert>
      )}
      {!model && !error && (
        <div className="flex justify-center py-12">
          <Spinner className="h-7 w-7 text-blue-600" label="Loading the model" />
        </div>
      )}

      {model && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Accuracy (R²)" value={h.r2.toFixed(2)} hint="on items it never saw" />
            <Stat label="Average error" value={`${Math.round(h.mape * 100)}%`} hint={`about ${formatTaka(h.mae)}`} />
            <Stat label="Inside the fair range" value={`${Math.round(h.rangeCoverage * 100)}%`} hint="of real prices" />
            <Stat label="Known words" value={model.metrics.vocabulary} hint="brands, models, items" />
          </div>

          <section className="mt-6 rounded-xl border border-line bg-surface p-5" aria-labelledby="training-title">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="training-title" className="text-lg font-bold">
                  Training
                </h2>
                <p className="mt-1 text-sm text-ink-soft">{model.algorithm}</p>
              </div>
              <button type="button" onClick={retrain} disabled={busy} className="btn btn-secondary">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                Retrain now
              </button>
            </div>
            <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="inline text-ink-faint">Last trained: </dt>
                <dd className="inline font-semibold">{formatDateTime(model.trainedAt)}</dd>
              </div>
              {model.training && (
                <>
                  <div>
                    <dt className="inline text-ink-faint">Why: </dt>
                    <dd className="inline font-semibold">{model.training.reason}</dd>
                  </div>
                  <div>
                    <dt className="inline text-ink-faint">Generated training items: </dt>
                    <dd className="inline font-semibold">{model.training.syntheticRows.toLocaleString('en-US')}</dd>
                  </div>
                  <div>
                    <dt className="inline text-ink-faint">Real WeReUse sales learned from: </dt>
                    <dd className="inline font-semibold">{model.training.realSales} (each counts 3×)</dd>
                  </div>
                </>
              )}
            </dl>
            <p className="mt-3 text-[13px] text-ink-faint">
              It retrains by itself every 6 hours when new sales were made. The more students buy through the wallet, the better it knows campus prices.
            </p>
          </section>

          <Playground />
        </>
      )}
    </div>
  );
}
