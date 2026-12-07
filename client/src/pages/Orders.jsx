import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ImageOff, Loader2, MapPin, MessageCircle, ShoppingBag, Store } from 'lucide-react';
import Alert from '../components/Alert';
import Spinner from '../components/Spinner';
import Avatar from '../components/chat/Avatar';
import PickupLocations from '../components/PickupLocations';
import { StarInput, Stars } from '../components/StarRating';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useRealtimeEvent } from '../context/RealtimeContext';
import { orderApi } from '../api';
import { parseApiError } from '../api/client';
import { formatDateTime } from '../utils/format';
import { imageUrl } from '../utils/listings';
import { formatTaka } from '../utils/payments';

const TABS = [
  { key: 'buying', label: 'Purchases', icon: ShoppingBag },
  { key: 'selling', label: 'Sales', icon: Store },
];

// The buyer's rating form for one purchase
function RateSeller({ order, onRated }) {
  const toast = useToast();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!stars) return setError('Choose 1 to 5 stars');
    setBusy(true);
    setError('');
    try {
      const res = await orderApi.rate(order.id, { stars, comment: comment.trim() });
      toast.success(res.data.message);
      onRated(order.id, res.data.data.rating);
    } catch (err) {
      const parsed = parseApiError(err);
      setError(parsed.fieldErrors.stars || parsed.fieldErrors.comment || parsed.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <form onSubmit={submit} noValidate className="mt-3 rounded-lg border border-gold-200 bg-gold-50 p-3.5" aria-label={`Rate ${order.seller.name}`}>
      <p className="text-sm font-semibold">How was buying from {order.seller.name}?</p>
      <div className="mt-1.5">
        <StarInput value={stars} onChange={setStars} name={`stars-${order.id}`} disabled={busy} />
      </div>
      <label htmlFor={`comment-${order.id}`} className="sr-only">
        Comment
      </label>
      <textarea
        id={`comment-${order.id}`}
        rows={2}
        maxLength={500}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Add a short comment (optional)"
        className="input mt-2 resize-none"
      />
      {error && (
        <p role="alert" className="mt-1.5 text-[13px] font-medium text-coral-600">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn btn-primary mt-2.5 !py-2 text-sm">
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Submit rating
      </button>
    </form>
  );
}

function OrderCard({ order, onRated }) {
  const buying = order.myRole === 'buyer';
  const person = buying ? order.seller : order.buyer;
  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex gap-3">
        <span className="h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-paper" aria-hidden="true">
          {order.listing.image ? (
            <img src={imageUrl(order.listing.image)} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full items-center justify-center text-ink-faint">
              <ImageOff className="h-5 w-5" />
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3">
            {order.listing.deleted ? (
              <p className="truncate font-semibold">{order.listing.title}</p>
            ) : (
              <Link to={`/listings/${order.listing.id}`} className="truncate font-semibold hover:text-blue-700">
                {order.listing.title}
              </Link>
            )}
            <p className={`font-bold ${buying ? 'text-coral-600' : 'text-green-700'}`}>
              {buying ? '-' : '+'}
              {formatTaka(order.amount)}
            </p>
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-ink-soft">
            <Avatar name={person.name} src={person.avatar} size="xs" />
            {buying ? 'Seller' : 'Buyer'}:{' '}
            {person.id ? (
              <Link to={`/users/${person.id}`} className="font-semibold text-ink hover:text-blue-700 hover:underline">
                {person.name}
              </Link>
            ) : (
              <span className="font-semibold text-ink">{person.name}</span>
            )}
            {order.negotiated && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">Negotiated price</span>}
          </p>
          <p className="mt-1 inline-flex items-start gap-1.5 text-sm text-ink-soft">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Pickup: <span className="font-semibold text-ink">{order.pickupLocation.label}</span>
              {order.pickupLocation.details && ` - ${order.pickupLocation.details}`}
              {order.pickupLocation.suggestedByBuyer && <span className="text-ink-faint"> (suggested by the buyer - confirm in the chat)</span>}
            </span>
          </p>
          <p className="mt-1 text-xs text-ink-faint">Paid {formatDateTime(order.createdAt)}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
        {order.rating ? (
          <span className="inline-flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-soft">{buying ? 'Your rating:' : 'Buyer’s rating:'}</span>
            <Stars value={order.rating.stars} showValue={false} />
            {order.rating.comment && <span className="break-words text-ink-soft">“{order.rating.comment}”</span>}
          </span>
        ) : (
          !buying && <span className="text-sm text-ink-faint">Not rated yet</span>
        )}
        {order.conversationId && (
          <Link to={`/messages/${order.conversationId}`} className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline">
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Open chat
          </Link>
        )}
      </div>
      {buying && !order.rating && <RateSeller order={order} onRated={onRated} />}
    </li>
  );
}

export default function Orders() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const role = params.get('tab') === 'selling' ? 'selling' : 'buying';
  const [orders, setOrders] = useState([]);
  const [state, setState] = useState('loading');
  const [problem, setProblem] = useState('');
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = ++latest.current;
    try {
      const res = await orderApi.list(role);
      if (id !== latest.current) return;
      setOrders(res.data.data.orders);
      setState('ready');
    } catch (err) {
      if (id !== latest.current) return;
      setProblem(parseApiError(err).message);
      setState('error');
    }
  }, [role]);

  useEffect(() => {
    setState('loading');
    load();
  }, [load]);

  useRealtimeEvent('order:new', () => role === 'selling' && load());

  const onRated = (orderId, rating) => setOrders((list) => list.map((o) => (o.id === orderId ? { ...o, rated: true, rating } : o)));
  const total = orders.reduce((sum, o) => sum + o.amount, 0);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold">My orders</h1>
      <p className="mt-1 text-ink-soft">
        Items you bought and sold with the demo wallet.{' '}
        {user && (
          <Link to={`/users/${user.marketplaceId || user.id}`} className="font-semibold text-blue-700 hover:underline">
            See my public profile &amp; ratings
          </Link>
        )}
      </p>

      <div role="tablist" aria-label="Orders" className="mt-6 inline-flex rounded-xl border border-line bg-surface p-1">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={role === key}
            onClick={() => setParams(key === 'selling' ? { tab: 'selling' } : {}, { replace: true })}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              role === key ? 'bg-blue-600 text-white' : 'text-ink-soft hover:bg-blue-50'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {role === 'selling' && (
        <div className="mt-6">
          <PickupLocations />
        </div>
      )}

      <section className="mt-6" aria-live="polite">
        {state === 'loading' && (
          <div className="flex justify-center py-12">
            <Spinner className="h-7 w-7 text-blue-600" label="Loading orders" />
          </div>
        )}
        {state === 'error' && (
          <Alert variant="error">
            {problem}{' '}
            <button type="button" onClick={load} className="font-semibold underline">
              Try again
            </button>
          </Alert>
        )}
        {state === 'ready' && orders.length === 0 && (
          <div className="rounded-xl border border-line bg-surface p-8 text-center">
            <p className="font-semibold">{role === 'buying' ? 'You have not bought anything yet.' : 'You have not sold anything yet.'}</p>
            <Link to={role === 'buying' ? '/listings' : '/listings/new'} className="btn btn-primary mt-4">
              {role === 'buying' ? 'Browse items' : 'Post an item'}
            </Link>
          </div>
        )}
        {state === 'ready' && orders.length > 0 && (
          <>
            <p className="mb-3 text-sm text-ink-soft">
              {orders.length} {role === 'buying' ? 'purchase' : 'sale'}
              {orders.length === 1 ? '' : 's'} · {role === 'buying' ? 'spent' : 'earned'} <span className="font-semibold text-ink">{formatTaka(total)}</span>
            </p>
            <ul className="space-y-3">
              {orders.map((o) => (
                <OrderCard key={o.id} order={o} onRated={onRated} />
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
