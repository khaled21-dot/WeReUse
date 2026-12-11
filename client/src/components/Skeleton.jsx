/**
 * Grey placeholder shapes shown while a page loads, laid out like the page that is coming, so the
 * screen does not jump when the content arrives. Screen readers hear one "Loading …" status instead.
 */

/** One grey block. Size and shape come from className (h-4 w-32, rounded-full, …). */
export function Skeleton({ className = '' }) {
  return <span className={`block animate-pulse rounded-md bg-ink/10 motion-reduce:animate-none ${className}`} aria-hidden="true" />;
}

/** Wraps skeleton shapes: announces `label` to screen readers once. */
export function SkeletonStatus({ label = 'Loading', className = '', children }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className={className}>
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}

/** A listing card: photo, title, price and the seller line. */
export function ListingCardSkeleton() {
  return (
    <div className="h-full overflow-hidden rounded-xl border border-line bg-surface shadow-card" aria-hidden="true">
      <Skeleton className="aspect-[4/3] w-full !rounded-none" />
      <div className="space-y-2 p-4">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-3 w-3/5" />
        <Skeleton className="h-3 w-2/5" />
      </div>
    </div>
  );
}

/** List rows with a picture or avatar on the left (messages, my listings, orders, admin lists). */
export function RowSkeleton({ round = false, lines = 2 }) {
  return (
    <div className="flex items-center gap-3 p-4" aria-hidden="true">
      <Skeleton className={`h-12 w-12 shrink-0 ${round ? '!rounded-full' : '!rounded-lg'}`} />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-2/5" />
        {lines > 1 && <Skeleton className="h-3 w-3/4" />}
        {lines > 2 && <Skeleton className="h-3 w-1/2" />}
      </div>
      <Skeleton className="h-3 w-12 shrink-0" />
    </div>
  );
}

export function ListSkeleton({ rows = 4, round = false, lines = 2, label = 'Loading', className = '' }) {
  return (
    <SkeletonStatus label={label} className={`divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface ${className}`}>
      {Array.from({ length: rows }, (_, i) => (
        <RowSkeleton key={i} round={round} lines={lines} />
      ))}
    </SkeletonStatus>
  );
}

/** A page heading with a line under it. */
function HeadSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <Skeleton className="h-8 w-56 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
  );
}

/** While the session is checked (first load of any page that needs a login). */
export function PageSkeleton({ label = 'Loading your session' }) {
  return (
    <SkeletonStatus label={label} className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <HeadSkeleton />
      <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <ListingCardSkeleton key={i} />
        ))}
      </div>
    </SkeletonStatus>
  );
}

/** One item: photos on the left, title, price, seller and buttons on the right. */
export function ListingDetailSkeleton() {
  return (
    <SkeletonStatus label="Loading item" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <Skeleton className="h-4 w-40" />
      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div aria-hidden="true">
          <Skeleton className="aspect-[4/3] w-full !rounded-2xl" />
          <div className="mt-3 flex gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-20 !rounded-lg" />
            ))}
          </div>
        </div>
        <div className="space-y-4" aria-hidden="true">
          <Skeleton className="h-6 w-24 !rounded-full" />
          <Skeleton className="h-8 w-4/5" />
          <Skeleton className="h-9 w-1/3" />
          <div className="space-y-2 pt-2">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-3 w-3/4" />
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-line p-4">
            <Skeleton className="h-12 w-12 !rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
          <Skeleton className="h-11 w-full !rounded-xl" />
          <Skeleton className="h-11 w-full !rounded-xl" />
        </div>
      </div>
    </SkeletonStatus>
  );
}

/** A student's public profile: photo, name, details, then their items. */
export function ProfileSkeleton() {
  return (
    <SkeletonStatus label="Loading profile" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <Skeleton className="h-4 w-24" />
      <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="rounded-xl border border-line bg-surface p-5" aria-hidden="true">
          <div className="flex flex-wrap items-center gap-4">
            <Skeleton className="h-24 w-24 !rounded-full" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <Skeleton className="h-8 w-3/5" />
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-28" />
            </div>
          </div>
        </div>
        <div className="space-y-3 rounded-xl border border-line bg-surface p-5" aria-hidden="true">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      </div>
      <Skeleton className="mt-8 h-6 w-40" />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <ListingCardSkeleton key={i} />
        ))}
      </div>
    </SkeletonStatus>
  );
}

/** A chat: the header with the other person, then message bubbles on both sides. */
export function ChatSkeleton({ label = 'Loading conversation', className = 'mx-auto max-w-3xl px-4 py-6 sm:px-6' }) {
  const bubbles = [
    ['mr-auto', 'w-48'],
    ['ml-auto', 'w-56'],
    ['mr-auto', 'w-64'],
    ['ml-auto', 'w-32'],
    ['mr-auto', 'w-40'],
  ];
  return (
    <SkeletonStatus label={label} className={className}>
      <div className="flex items-center gap-3 border-b border-line pb-4" aria-hidden="true">
        <Skeleton className="h-11 w-11 !rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <div className="space-y-3 py-6" aria-hidden="true">
        {bubbles.map(([side, width], i) => (
          <Skeleton key={i} className={`h-10 max-w-[80%] !rounded-2xl ${side} ${width}`} />
        ))}
      </div>
      <Skeleton className="h-12 w-full !rounded-xl" />
    </SkeletonStatus>
  );
}

/** Wallet: balance cards, then the history. */
export function WalletSkeleton() {
  return (
    <SkeletonStatus label="Loading your wallet" className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <HeadSkeleton />
      <div className="mt-6 grid gap-4 sm:grid-cols-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-3 rounded-xl border border-line bg-surface p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-32" />
          </div>
        ))}
      </div>
      <div className="mt-6 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {[0, 1, 2, 3].map((i) => (
          <RowSkeleton key={i} round />
        ))}
      </div>
    </SkeletonStatus>
  );
}

/** A form page (editing an item): fields stacked. */
export function FormSkeleton({ label = 'Loading' }) {
  return (
    <SkeletonStatus label={label} className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <HeadSkeleton />
      <div className="mt-6 space-y-5 rounded-xl border border-line bg-surface p-5" aria-hidden="true">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-[4/3] w-full !rounded-xl" />
          ))}
        </div>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-11 w-full !rounded-lg" />
          </div>
        ))}
      </div>
    </SkeletonStatus>
  );
}
