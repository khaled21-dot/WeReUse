import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, CheckCheck, ImageOff, Loader2, Lock, MapPin, Send, ShieldCheck, Tag, UserRound, Wallet, WifiOff } from 'lucide-react';
import Alert from '../components/Alert';
import Spinner from '../components/Spinner';
import AvatarLink from '../components/chat/AvatarLink';
import OfferCard from '../components/chat/OfferCard';
import OfferForm from '../components/chat/OfferForm';
import UnlockChat from '../components/chat/UnlockChat';
import LocationMessage from '../components/chat/LocationMessage';
import ShareLocationDialog from '../components/chat/ShareLocationDialog';
import { decodeLocation, encodeLocation } from '../utils/chatLocation';
import { plainOf, useDecrypted, useE2EE } from '../context/E2EEContext';
import { mapLinkFor } from '../utils/map';
import CheckoutDialog from '../components/CheckoutDialog';
import PriceInsight from '../components/ai/PriceInsight';
import { formatTaka } from '../utils/payments';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useRealtime, useRealtimeEvent } from '../context/RealtimeContext';
import { chatApi, listingApi } from '../api';
import { parseApiError } from '../api/client';
import { clock, dayLabel, mergeMessages, sameDay } from '../utils/chat';
import { imageUrl, priceLabel } from '../utils/listings';

const MAX_LENGTH = 1000;
const REFRESH_CODES = ['LISTING_CLOSED', 'LISTING_DELETED', 'DEAL_AGREED', 'OFFER_NOT_PENDING', 'RECIPIENT_KEY_CHANGED'];

/** What to show instead of an encrypted message that this device cannot read (yet) */
function lockedText(p, status) {
  if (p && p.error) return p.error === 'KEY_NOT_ON_DEVICE' ? 'Encrypted for an older key - it cannot be read on this account any more.' : 'This message could not be decrypted.';
  return status === 'ready' || status === 'checking' ? 'Decrypting…' : 'Encrypted message - unlock to read it.';
}

export default function Conversation() {
  const { id } = useParams();
  const { user, syncAccount } = useAuth();
  const myId = user.marketplaceId || user.id; // an admin chats as their marketplace account
  const toast = useToast();
  const e2ee = useE2EE();
  const { connected, refreshUnread } = useRealtime();

  const [conv, setConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [state, setState] = useState('loading'); // loading | ready | missing | error
  const [problem, setProblem] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [offerOpen, setOfferOpen] = useState(false);
  const [busyOffer, setBusyOffer] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [marking, setMarking] = useState(false);
  const [paying, setPaying] = useState(false);
  const [sharingLocation, setSharingLocation] = useState(false);
  // WeReUse AI Assistant's suggested offer (from the item page, or the AI card below)
  const location = useLocation();
  const [offerAmount, setOfferAmount] = useState(location.state?.offerAmount || null);
  const [offerFromAi, setOfferFromAi] = useState(Boolean(location.state?.offerAmount));

  const listRef = useRef(null);
  const endRef = useRef(null);
  const stickToBottom = useRef(true);

  // ---------- loading ----------
  const markRead = useCallback(() => {
    if (document.visibilityState === 'hidden') return;
    chatApi
      .markRead(id)
      .then(() => refreshUnread())
      .catch(() => {});
  }, [id, refreshUnread]);

  const loadConversation = useCallback(async () => {
    const res = await chatApi.get(id);
    setConv(res.data.data.conversation);
  }, [id]);

  const load = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([chatApi.get(id), chatApi.messages(id, { limit: 30 })]);
      setConv(c.data.data.conversation);
      setMessages(m.data.data.messages);
      setHasMore(m.data.data.hasMore);
      setState('ready');
      markRead();
    } catch (err) {
      const parsed = parseApiError(err);
      setProblem(parsed.message);
      setState(parsed.status === 404 ? 'missing' : 'error');
    }
  }, [id, markRead]);

  // arriving with a suggested offer: open the offer form, filled in
  useEffect(() => {
    if (location.state?.offerAmount) {
      setOfferAmount(location.state.offerAmount);
      setOfferFromAi(true);
      setOfferOpen(true);
    }
  }, [location.state]);

  useEffect(() => {
    setState('loading');
    setMessages([]);
    setConv(null);
    stickToBottom.current = true;
    load();
  }, [load]);

  // The server answers for whoever owns the login cookie. If that is not the account this tab shows
  // (someone logged in as another student in a different tab), reload instead of mixing up the two.
  useEffect(() => {
    if (conv && conv.me && conv.me.id !== myId) syncAccount();
  }, [conv, myId, syncAccount]);

  // end-to-end encryption: decrypt the thread in this browser
  const conversationIdOf = useCallback(() => id, [id]);
  const plain = useDecrypted(messages, conversationIdOf);
  const textOf = (m) => {
    if (!m.encrypted) return m.text;
    const p = plainOf(plain, m);
    return p && 'text' in p ? p.text : null;
  };

  // the other student may set up secure chat while this page is open: fetch their key again after unlocking
  useEffect(() => {
    if (e2ee.status === 'ready' && conv && !conv.keys?.theirs) loadConversation().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e2ee.status]);

  /** Pick up anything missed (after a dropped connection, or while polling). */
  const syncLatest = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([chatApi.get(id), chatApi.messages(id, { limit: 30 })]);
      setConv(c.data.data.conversation);
      setMessages((list) => mergeMessages(list, m.data.data.messages));
      markRead();
    } catch {
      /* try again next time */
    }
  }, [id, markRead]);

  // no live connection: check for new messages every 8 seconds
  useEffect(() => {
    if (connected || state !== 'ready') return undefined;
    const timer = setInterval(syncLatest, 8000);
    return () => clearInterval(timer);
  }, [connected, state, syncLatest]);

  // coming back to this tab: I have now seen everything
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && state === 'ready' && markRead();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [state, markRead]);

  // ---------- live events ----------
  useRealtimeEvent('message:new', ({ conversationId, message }) => {
    if (conversationId !== id) return;
    setMessages((list) => mergeMessages(list, [message]));
    if (message.senderId !== myId) markRead();
    if (message.type === 'system') loadConversation().catch(() => {});
  });
  useRealtimeEvent('offer:updated', ({ conversationId, messageId, status, message }) => {
    if (conversationId !== id) return;
    setMessages((list) => list.map((m) => (m.id === messageId && m.offer ? { ...m, offer: { ...m.offer, ...(message ? message.offer : {}), status } } : m)));
    if (status === 'accepted') setConv((c) => (c ? { ...c, agreedOffer: messageId } : c));
  });
  useRealtimeEvent('conversation:read', ({ conversationId, readAt }) => {
    if (conversationId === id) setConv((c) => (c ? { ...c, theirReadAt: readAt } : c));
  });
  useRealtimeEvent('resync', () => {
    if (state === 'ready') syncLatest();
  });

  // ---------- scrolling ----------
  useEffect(() => {
    if (stickToBottom.current && endRef.current) endRef.current.scrollIntoView({ block: 'end' });
  }, [messages]);

  const onScroll = () => {
    const el = listRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const loadOlder = async () => {
    if (loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    const el = listRef.current;
    const heightBefore = el ? el.scrollHeight : 0;
    try {
      const res = await chatApi.messages(id, { limit: 30, before: messages[0].id });
      stickToBottom.current = false;
      setMessages((list) => mergeMessages(list, res.data.data.messages));
      setHasMore(res.data.data.hasMore);
      // keep the message the person was reading where it was
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - heightBefore;
      });
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setLoadingOlder(false);
    }
  };

  // ---------- actions ----------
  const handleFailure = (err) => {
    const parsed = parseApiError(err);
    if (REFRESH_CODES.includes(parsed.code)) loadConversation().catch(() => {});
    return parsed.message;
  };

  /** Encrypts for the other student's current key (fetching it again if it is missing or just changed). */
  const seal = async (text, retry = true) => {
    let target = conv;
    if (!target.keys || !target.keys.theirs) {
      target = (await chatApi.get(id)).data.data.conversation;
      setConv(target);
    }
    try {
      return await e2ee.encrypt(target, text);
    } catch (err) {
      if (retry && err.code === 'NO_RECIPIENT_KEY' && target === conv) return seal(text, false);
      throw err;
    }
  };

  /** Sends, and if the other side's key changed meanwhile, encrypts again for the new key once. */
  const sendSealed = async (build, text) => {
    try {
      return await chatApi.send(id, build(text ? await seal(text) : null));
    } catch (err) {
      if (parseApiError(err).code !== 'RECIPIENT_KEY_CHANGED' || !text) throw err;
      const fresh = (await chatApi.get(id)).data.data.conversation;
      setConv(fresh);
      return chatApi.send(id, build(await e2ee.encrypt(fresh, text)));
    }
  };

  const sendText = async (e) => {
    if (e) e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError('');
    try {
      const res = await sendSealed((encrypted) => ({ encrypted }), text);
      stickToBottom.current = true;
      setMessages((list) => mergeMessages(list, [res.data.data.message]));
      setDraft('');
    } catch (err) {
      setSendError(err.response ? handleFailure(err) : err.message);
    } finally {
      setSending(false);
    }
  };

  /** A location is an ordinary encrypted message (see utils/chatLocation) */
  const sendLocation = async (spot) => {
    try {
      const res = await sendSealed((encrypted) => ({ encrypted }), encodeLocation(spot));
      stickToBottom.current = true;
      setMessages((list) => mergeMessages(list, [res.data.data.message]));
    } catch (err) {
      throw new Error(err.response ? handleFailure(err) : err.message);
    }
  };

  const sendOffer = async ({ offer, text }) => {
    try {
      const res = await sendSealed((encrypted) => ({ offer, ...(encrypted ? { encrypted } : {}) }), text);
      const replaced = res.data.data.supersededOffers || [];
      stickToBottom.current = true;
      setMessages((list) =>
        mergeMessages(
          list.map((m) => (replaced.includes(m.id) && m.offer ? { ...m, offer: { ...m.offer, status: 'superseded' } } : m)),
          [res.data.data.message]
        )
      );
      setOfferOpen(false);
    } catch (err) {
      throw new Error(err.response ? handleFailure(err) : err.message);
    }
  };

  const answerOffer = async (message, action) => {
    setBusyOffer(message.id);
    try {
      const res = await chatApi.answer(id, message.id, action);
      stickToBottom.current = true;
      setMessages((list) => mergeMessages(list, [res.data.data.message, res.data.data.systemMessage]));
      if (action === 'accept') setConv((c) => (c ? { ...c, agreedOffer: message.id } : c));
    } catch (err) {
      toast.error(handleFailure(err));
      syncLatest();
    } finally {
      setBusyOffer(null);
    }
  };

  const markSold = async () => {
    setMarking(true);
    try {
      await listingApi.setStatus(conv.listing.id, 'closed');
      toast.success('Marked as sold. Other students can no longer see the item.');
      await loadConversation();
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setMarking(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendText();
    }
  };

  // ---------- screens ----------
  if (state === 'loading') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner className="h-8 w-8 text-blue-600" label="Loading conversation" />
      </div>
    );
  }

  if (state !== 'ready') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-bold">{state === 'missing' ? 'Conversation not found' : 'Something went wrong'}</h1>
        <p className="mt-2 text-ink-soft">{state === 'missing' ? 'It may not exist, or it is not one of your chats.' : problem}</p>
        <div className="mt-5 flex justify-center gap-3">
          <Link to="/messages" className="btn btn-primary">
            Back to messages
          </Link>
          {state === 'error' && (
            <button type="button" onClick={load} className="btn btn-secondary">
              Try again
            </button>
          )}
        </div>
      </div>
    );
  }

  const { listing, other } = conv;
  const me = conv.me || { id: myId, name: user.name, avatar: user.avatar };
  const theirKeyMissing = !conv.keys || !conv.keys.theirs;
  const deleted = listing.deleted;
  const closed = !deleted && listing.status !== 'available';
  const agreed = Boolean(conv.agreedOffer);
  const canOffer = !deleted && !closed && !agreed && listing.listingType !== 'donate';
  // Demo payment: the buyer can pay for an item on sale - at the agreed price once an offer is accepted
  const paidOrder = conv.order;
  const agreedMessage = agreed ? messages.find((m) => m.id === conv.agreedOffer) : null;
  const payAmount = agreedMessage && agreedMessage.offer && agreedMessage.offer.kind === 'price' ? agreedMessage.offer.amount : agreed ? null : listing.price;
  const canPay = conv.myRole === 'buyer' && !deleted && !closed && !paidOrder && listing.listingType === 'sell';
  const lastMine = [...messages].reverse().find((m) => m.senderId === myId);
  const seen = lastMine && conv.theirReadAt && new Date(conv.theirReadAt) >= new Date(lastMine.createdAt);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <Link to="/messages" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All messages
      </Link>

      {/* who + which item */}
      <header className="mt-3 rounded-xl border border-line bg-surface p-3.5">
        <div className="flex items-center gap-3">
          <AvatarLink to={`/users/${other.id}`} name={other.name} src={other.avatar} />
          <div className="min-w-0 flex-1">
            <h1 className="flex flex-wrap items-center gap-2 text-lg font-bold">
              <Link to={`/users/${other.id}`} className="hover:text-blue-700 hover:underline">
                {other.name}
              </Link>
              {other.isVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Verified student
                </span>
              )}
            </h1>
            <p className="text-sm text-ink-soft">{conv.myRole === 'seller' ? 'is interested in your item' : 'is the seller'}</p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-green-700" title="Only you and the other student can read the messages - not WeReUse, not the admins.">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              End-to-end encrypted
            </p>
          </div>
          <Link to={`/users/${other.id}`} className="btn btn-ghost shrink-0 !px-2.5 !py-1.5 text-sm">
            <UserRound className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Profile · rate · report</span>
            <span className="sm:hidden">Profile</span>
          </Link>
        </div>
        <div className="mt-3 flex items-center gap-3 rounded-lg bg-paper p-2.5">
          <span className="h-12 w-14 shrink-0 overflow-hidden rounded-md border border-line bg-surface" aria-hidden="true">
            {listing.image ? <img src={imageUrl(listing.image)} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-ink-faint"><ImageOff className="h-5 w-5" /></span>}
          </span>
          <div className="min-w-0 flex-1">
            {deleted ? (
              <p className="truncate font-semibold">{listing.title}</p>
            ) : (
              <Link to={`/listings/${listing.id}`} className="block truncate font-semibold hover:text-blue-700">
                {listing.title}
              </Link>
            )}
            <p className="text-sm text-ink-soft">{deleted ? 'This item was deleted' : closed ? 'No longer available' : priceLabel(listing)}</p>
          </div>
        </div>
      </header>

      {/* state banners */}
      {deleted && (
        <Alert variant="warning" className="mt-3">
          This item was deleted, so you can read this conversation but not reply.
        </Alert>
      )}
      {closed && !paidOrder && (
        <Alert variant="info" className="mt-3">
          This item is no longer available. You can keep chatting, but offers are closed.
        </Alert>
      )}
      {paidOrder && (
        <Alert variant="success" className="mt-3" title={conv.myRole === 'buyer' ? `You paid ${formatTaka(paidOrder.amount)}` : `${other.name} paid ${formatTaka(paidOrder.amount)}`}>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Pickup: {paidOrder.pickupLocation.label}
            {paidOrder.pickupLocation.details ? ` (${paidOrder.pickupLocation.details})` : ''}
            {paidOrder.pickupLocation.suggestedByBuyer ? ' - suggested by the buyer, confirm it here' : ''}
          </span>
          {mapLinkFor(paidOrder.pickupLocation) && (
            <a href={mapLinkFor(paidOrder.pickupLocation)} target="_blank" rel="noreferrer" className="ml-2 font-semibold underline">
              Open map
            </a>
          )}
          <Link to="/orders" className="ml-2 font-semibold underline">
            {conv.myRole === 'buyer' ? 'Rate the seller' : 'View sale'}
          </Link>
        </Alert>
      )}
      {canPay && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3.5">
          <p className="text-sm text-ink-soft">
            {agreed ? 'Your offer was accepted. Pay the agreed price with your demo wallet.' : 'Happy with the price? Pay now with your demo wallet, or make an offer first.'}
          </p>
          <button type="button" onClick={() => setPaying(true)} className="btn btn-primary !py-2 text-sm">
            <Wallet className="h-4 w-4" aria-hidden="true" />
            {payAmount ? `Pay ${formatTaka(payAmount)}` : 'Pay with wallet'}
          </button>
        </div>
      )}
      {paying && (
        <CheckoutDialog
          listingId={listing.id}
          conversationId={conv.id}
          onClose={() => setPaying(false)}
          onPaid={(order) => {
            setPaying(false);
            toast.success(`Paid ${formatTaka(order.amount)}. Pick it up at: ${order.pickupLocation.label}.`);
            stickToBottom.current = true;
            syncLatest();
          }}
        />
      )}
      {agreed && !deleted && !paidOrder && (
        <Alert variant="success" className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>A deal is agreed. Arrange the handover here.</span>
            {conv.myRole === 'seller' && !closed && (
              <button type="button" onClick={markSold} disabled={marking} className="btn btn-primary !px-3 !py-1.5 text-sm">
                {marking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Mark item as sold
              </button>
            )}
          </div>
        </Alert>
      )}
      {!connected && (
        <p className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-100 px-3 py-1.5 text-sm text-amber-800" role="status">
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          Not connected live - new messages appear within a few seconds.
        </p>
      )}

      {/* the thread */}
      <div
        ref={listRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-label={`Messages with ${other.name}`}
        className="mt-3 h-[min(55vh,34rem)] space-y-2.5 overflow-y-auto rounded-xl border border-line bg-paper/60 p-3.5"
      >
        {hasMore && (
          <div className="text-center">
            <button type="button" onClick={loadOlder} disabled={loadingOlder} className="btn btn-ghost !py-1.5 text-sm">
              {loadingOlder && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Load earlier messages
            </button>
          </div>
        )}

        {messages.length === 0 && (
          <p className="py-10 text-center text-ink-faint">
            {conv.myRole === 'buyer' ? `Say hello to ${other.name}. Ask about the item, or make an offer.` : 'No messages yet.'}
          </p>
        )}

        {messages.map((m, i) => {
          const mine = m.senderId === myId;
          const shown = textOf(m);
          const prev = messages[i - 1];
          const next = messages[i + 1];
          const newDay = i === 0 || !sameDay(prev.createdAt, m.createdAt);
          // consecutive messages from the same person form a group: name on the first, photo on the last
          const firstOfGroup = newDay || !prev || prev.type === 'system' || prev.senderId !== m.senderId;
          const lastOfGroup = !next || next.type === 'system' || next.senderId !== m.senderId || !sameDay(next.createdAt, m.createdAt);
          const sender = mine ? me : other;
          return (
            <div key={m.id}>
              {newDay && (
                <p className="my-2 text-center text-xs font-semibold text-ink-faint">{dayLabel(m.createdAt)}</p>
              )}
              {m.type === 'system' ? (
                <p className="mx-auto max-w-md rounded-lg bg-surface px-3 py-2 text-center text-[13px] text-ink-soft">{m.text}</p>
              ) : (
                <div className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''} ${firstOfGroup && i > 0 ? 'pt-1.5' : ''}`}>
                  {lastOfGroup ? (
                    <AvatarLink
                      to={mine ? '/profile' : `/users/${other.id}`}
                      name={sender.name}
                      label={mine ? 'View your profile' : undefined}
                      src={sender.avatar}
                      size="sm"
                    />
                  ) : (
                    <span className="w-8 shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    {firstOfGroup && (
                      <p className={`mb-0.5 px-1 text-xs font-semibold text-ink-soft ${mine ? 'text-right' : ''}`}>{mine ? 'You' : sender.name}</p>
                    )}
                    {m.type === 'offer' && m.offer ? (
                      <OfferCard
                        message={m.encrypted ? { ...m, text: shown ?? lockedText(plainOf(plain, m), e2ee.status) } : m}
                        mine={mine}
                        otherName={other.name}
                        busy={busyOffer === m.id}
                        onAnswer={answerOffer}
                      />
                    ) : shown && decodeLocation(shown) ? (
                      <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <LocationMessage location={decodeLocation(shown)} mine={mine} createdAt={m.createdAt} id={m.id} />
                      </div>
                    ) : (
                      <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${mine ? 'rounded-br-md bg-blue-600 text-white' : 'rounded-bl-md border border-line bg-surface'}`}>
                          <span className="sr-only">{mine ? 'You' : sender.name}: </span>
                          {shown !== null ? (
                            <p className="whitespace-pre-line break-words text-[15px]">{shown}</p>
                          ) : (
                            <p className={`inline-flex items-center gap-1.5 text-[14px] italic ${mine ? 'text-blue-100' : 'text-ink-soft'}`}>
                              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              {lockedText(plainOf(plain, m), e2ee.status)}
                            </p>
                          )}
                          <p className={`mt-0.5 text-right text-[11px] ${mine ? 'text-blue-100' : 'text-ink-faint'}`}>{clock(m.createdAt)}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {mine && lastMine && lastMine.id === m.id && seen && (
                <p className="mt-0.5 flex items-center justify-end gap-1 pr-10 text-[11px] text-ink-faint">
                  <CheckCheck className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                  Seen
                </p>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* composer */}
      {!deleted && e2ee.status !== 'ready' && (
        <div className="mt-3">
          <UnlockChat />
        </div>
      )}
      {!deleted && e2ee.status === 'ready' && (
        <div className="mt-3 space-y-3">
          {theirKeyMissing && (
            <Alert variant="info">
              {other.name} has not opened secure chat yet, so text messages cannot be encrypted for them. They only need to log in once. You can
              still make an offer or pay.
            </Alert>
          )}
          {conv.myRole === 'buyer' && canOffer && listing.listingType === 'sell' && !offerOpen && (
            <PriceInsight
              compact
              listingId={listing.id}
              onSuggestOffer={(amount) => {
                setOfferAmount(amount);
                setOfferFromAi(true);
                setOfferOpen(true);
              }}
            />
          )}
          {offerOpen && canOffer && (
            <OfferForm
              key={offerAmount || 'blank'}
              listingType={listing.listingType}
              initialAmount={offerAmount}
              aiHint={offerFromAi && offerAmount ? `WeReUse AI Assistant suggested ${formatTaka(offerAmount)} based on similar items. You can change it.` : ''}
              onSubmit={sendOffer}
              onCancel={() => {
                setOfferOpen(false);
                setOfferFromAi(false);
              }}
            />
          )}

          <form onSubmit={sendText} aria-label="Send a message" className="flex items-end gap-2">
            <div className="flex-1">
              <label htmlFor="chat-draft" className="sr-only">
                Message
              </label>
              <textarea
                id="chat-draft"
                rows={2}
                maxLength={MAX_LENGTH}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={theirKeyMissing ? 'Waiting for the other student to set up secure chat…' : 'Write an encrypted message…'}
                disabled={theirKeyMissing}
                className="input resize-none"
                aria-invalid={sendError ? 'true' : 'false'}
              />
              {draft.length > 800 && <p className="mt-1 text-right text-xs text-ink-faint">{draft.length} / {MAX_LENGTH}</p>}
            </div>
            <button type="submit" disabled={sending || !draft.trim()} className="btn btn-primary h-[3.1rem]" aria-label="Send message">
              {sending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
            </button>
          </form>
          {sendError && (
            <p role="alert" className="text-[13px] font-medium text-coral-600">
              {sendError}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {canOffer && !offerOpen && (
              <button type="button" onClick={() => setOfferOpen(true)} className="btn btn-secondary !py-2 text-sm">
                <Tag className="h-4 w-4" aria-hidden="true" />
                {listing.listingType === 'sell' ? 'Make an offer' : 'Propose an exchange'}
              </button>
            )}
            {!theirKeyMissing && (
              <button type="button" onClick={() => setSharingLocation(true)} className="btn btn-secondary !py-2 text-sm">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                Share location
              </button>
            )}
          </div>
          {sharingLocation && <ShareLocationDialog otherName={other.name} onSend={sendLocation} onClose={() => setSharingLocation(false)} />}
        </div>
      )}
    </div>
  );
}