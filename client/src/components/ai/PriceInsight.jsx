import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import ReUseAiMark from './ReUseAiMark';
import { aiApi } from '../../api';
import { formatTaka } from '../../utils/payments';

export const AI_NAME = 'WeReUse AI Assistant';

const VERDICTS = {
  great_deal: { label: 'Great deal', badge: 'bg-green-100 text-green-800' },
  fair: { label: 'Fair price', badge: 'bg-blue-50 text-blue-800' },
  high: { label: 'Above the usual price', badge: 'bg-amber-100 text-amber-800' },
  suspicious: { label: 'Unusually cheap', badge: 'bg-coral-50 text-coral-800' },
};
const CONFIDENCE = { high: 'High confidence', medium: 'Medium confidence', low: 'Rough guess' };

/** The "WeReUse AI Assistant" label: its mark (matching the WeReUse logo) and the name in the logo's colours */
export function AiLabel({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold ${className}`}>
      <ReUseAiMark className="h-[1.45em] w-[1.45em]" />
      <span aria-label={AI_NAME}>
        <span aria-hidden="true">
          <span className="text-blue-600">We</span>
          <span className="text-green-600">ReUse</span> <span className="text-blue-600">AI Assistant</span>
        </span>
      </span>
    </span>
  );
}

/** A horizontal bar: the fair range in the middle, a tick for the typical price, a dot for the asking price */
export function RangeBar({ low, typical, high, price }) {
  const min = Math.min(low, price || low) * 0.75;
  const max = Math.max(high, price || high) * 1.15;
  const at = (v) => `${(((v - min) / (max - min)) * 100).toFixed(1)}%`;
  return (
    <div className="pt-6" aria-hidden="true">
      <div className="relative h-2.5 rounded-full bg-line">
        <div className="absolute inset-y-0 rounded-full bg-gradient-to-r from-green-300 via-green-400 to-green-300" style={{ left: at(low), right: `calc(100% - ${at(high)})` }} />
        <div className="absolute -top-1 w-0.5 bg-green-700" style={{ left: at(typical), height: '1.1rem' }} />
        {price ? (
          <div className="absolute -top-6 -translate-x-1/2 text-center" style={{ left: at(price) }}>
            <span className="block whitespace-nowrap text-[11px] font-bold text-ink">{formatTaka(price)}</span>
            <span className="mx-auto mt-0.5 block h-3.5 w-3.5 rounded-full border-2 border-white bg-scrim shadow" />
          </div>
        ) : null}
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] text-ink-faint">
        <span className="absolute -translate-x-1/2" style={{ left: at(low) }}>
          {formatTaka(low)}
        </span>
        <span className="absolute -translate-x-1/2" style={{ left: at(high) }}>
          {formatTaka(high)}
        </span>
      </div>
    </div>
  );
}

const CONDITION_WORDS = { new: 'new', like_new: 'like new', good: 'good', fair: 'fair', poor: 'poor' };
const usedText = (months) => (!months ? '' : months < 12 ? `, ${months} mo` : `, ${(months / 12).toFixed(months < 36 ? 1 : 0).replace(/\.0$/, '')} yr`);

/** Why the AI thinks so: wear and use, the most similar items it learned from, and what it did not recognise */
export function Factors({ estimate }) {
  const [open, setOpen] = useState(false);
  const { factors = [], comparables = [], unrecognised = [] } = estimate || {};
  if (!factors.length && !comparables.length) return null;
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-1 text-[13px] font-semibold text-violet-700 hover:underline">
        Why this price?
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-1.5 space-y-2.5 text-[13px]">
          {factors.length > 0 && (
            <ul className="space-y-1">
              {factors.map((f) => (
                <li key={f.label} className="flex justify-between gap-3">
                  <span className="text-ink-soft">{f.label} (compared with new)</span>
                  <span className={`font-semibold ${f.effect < 0 ? 'text-coral-600' : 'text-green-700'}`}>
                    {f.effect > 0 ? '+' : ''}
                    {f.effect}%
                  </span>
                </li>
              ))}
            </ul>
          )}
          {comparables.length > 0 && (
            <div>
              <p className="font-semibold text-ink">Similar items it learned from</p>
              <ul className="mt-1 space-y-1">
                {comparables.map((c) => (
                  <li key={`${c.title}-${c.price}-${c.usedMonths}`} className="flex justify-between gap-3">
                    <span className="min-w-0 text-ink-soft">
                      <span className="break-words">{c.title}</span>
                      <span className="text-ink-faint">
                        {' '}
                        ({CONDITION_WORDS[c.condition] || c.condition}
                        {usedText(c.usedMonths)}){c.source === 'wereuse_sale' ? ' · sold on WeReUse' : ''}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold">{formatTaka(c.price)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {unrecognised.length > 0 && (
            <p className="text-ink-faint">
              Words it does not know yet: {unrecognised.join(', ')}. Real sales on WeReUse will teach it.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * WeReUse AI Assistant's price check for an item for sale. Shows nothing if the item is not for sale or the check fails.
 * onSuggestOffer(amount) - optional: shows an "Offer ৳X" button (for buyers).
 */
export default function PriceInsight({ listingId, mine = false, onSuggestOffer, compact = false }) {
  const [estimate, setEstimate] = useState(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    let active = true;
    setState('loading');
    aiApi
      .checkListing(listingId)
      .then((res) => {
        if (!active) return;
        setEstimate(res.data.data.estimate);
        setState('ready');
      })
      .catch(() => active && setState('hidden'));
    return () => {
      active = false;
    };
  }, [listingId]);

  if (state === 'hidden') return null;
  if (state === 'loading') {
    return (
      <div className="mt-5 animate-pulse rounded-xl border border-violet-100 bg-violet-50/50 p-4" aria-label={`${AI_NAME} is checking the price`}>
        <AiLabel />
        <div className="mt-3 h-3 w-2/3 rounded bg-violet-100" />
      </div>
    );
  }

  const verdict = VERDICTS[estimate.verdict];
  const advice = mine
    ? estimate.verdict === 'high'
      ? `Your price is above what similar items usually sell for (${formatTaka(estimate.low)} - ${formatTaka(estimate.high)}). Lowering it may help it sell faster.`
      : estimate.verdict === 'suspicious' || estimate.verdict === 'great_deal'
        ? `Your price is below the usual range (${formatTaka(estimate.low)} - ${formatTaka(estimate.high)}). You could ask for more.`
        : 'Your price is in the fair range - buyers should find it reasonable.'
    : estimate.advice;

  return (
    <section className={`${compact ? '' : 'mt-5'} rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-blue-50/40 p-4`} aria-labelledby={`ai-title-${listingId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`ai-title-${listingId}`} className="text-[15px]">
          <AiLabel />
          <span className="sr-only"> price check</span>
        </h2>
        <span className="flex items-center gap-2">
          {verdict && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${verdict.badge}`}>{verdict.label}</span>}
          <span className="text-[11px] text-ink-faint">{CONFIDENCE[estimate.confidence]}</span>
        </span>
      </div>

      <p className="mt-2 text-sm text-ink">
        Fair price: <span className="font-bold">{formatTaka(estimate.low)} - {formatTaka(estimate.high)}</span>
        <span className="text-ink-soft"> · typical {formatTaka(estimate.typical)}</span>
      </p>
      {!compact && <RangeBar low={estimate.low} typical={estimate.typical} high={estimate.high} price={estimate.price} />}
      <p className="mt-2 text-sm text-ink-soft">{advice}</p>

      {!mine && onSuggestOffer && estimate.suggestedOffer && (
        <button type="button" onClick={() => onSuggestOffer(estimate.suggestedOffer)} className="btn mt-3 border border-violet-300 bg-surface !py-1.5 text-sm text-violet-800 hover:bg-violet-50">
          <ReUseAiMark className="h-4 w-4" />
          Offer {formatTaka(estimate.suggestedOffer)}
        </button>
      )}
      {!compact && <Factors estimate={estimate} />}
      <p className="mt-2 text-[11px] text-ink-faint">An estimate from WeReUse AI Assistant, trained on campus sale prices. Always check the item yourself.</p>
    </section>
  );
}
