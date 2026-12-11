import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import ReUseAiMark from './ReUseAiMark';
import { aiApi } from '../../api';
import { parseApiError } from '../../api/client';
import { formatTaka } from '../../utils/payments';
import { AiLabel, Factors, RangeBar } from './PriceInsight';

/** In the "post / edit an item" form: ask WeReUse AI Assistant what the item is worth, and use its price. */
export default function PriceHelper({ values, onUse }) {
  const [estimate, setEstimate] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ask = async () => {
    if (values.title.trim().length < 2) return setError('Write the title first, so WeReUse AI Assistant knows what the item is.');
    if (!values.condition) return setError('Choose the condition first (below).');
    setBusy(true);
    setError('');
    try {
      const res = await aiApi.estimate({
        title: values.title.trim(),
        category: values.category || undefined,
        condition: values.condition,
        ...(values.condition !== 'new' && values.usedValue ? { usedValue: Number(values.usedValue), usedUnit: values.usedUnit } : {}),
        ...(Number(values.price) > 0 ? { price: Number(values.price) } : {}),
      });
      setEstimate(res.data.data.estimate);
    } catch (err) {
      const parsed = parseApiError(err);
      setError(Object.values(parsed.fieldErrors)[0] || parsed.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <div className="mt-2">
      <button type="button" onClick={ask} disabled={busy} className="btn border border-violet-300 bg-violet-50 !py-1.5 text-sm text-violet-800 hover:bg-violet-100">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ReUseAiMark className="h-4 w-4" />}
        {estimate ? 'Ask again' : 'Ask WeReUse AI Assistant for a fair price'}
      </button>
      {error && <p className="mt-1.5 text-[13px] font-medium text-coral-600">{error}</p>}
      {estimate && (
        <div className="mt-3 rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-blue-50/40 p-4" role="status">
          <AiLabel />
          <p className="mt-2 text-sm">{estimate.summary}</p>
          <RangeBar low={estimate.low} typical={estimate.typical} high={estimate.high} price={estimate.price} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => onUse(estimate.typical)} className="btn btn-primary !py-1.5 text-sm">
              Use {formatTaka(estimate.typical)}
            </button>
            <button type="button" onClick={() => onUse(estimate.high)} className="btn btn-secondary !py-1.5 text-sm">
              Use {formatTaka(estimate.high)} (leave room to negotiate)
            </button>
          </div>
          <Factors estimate={estimate} />
        </div>
      )}
    </div>
  );
}
