import { Link } from 'react-router-dom';
import { ImageOff } from 'lucide-react';
import { CONDITION_LABELS, TYPE_BADGE, TYPE_LABELS, formatUsed, imageUrl, priceLabel } from '../utils/listings';
import { timeAgo } from '../utils/format';

/** One product in the browse grid / "my listings". Render inside a <ul>. */
export default function ListingCard({ listing }) {
  const cover = listing.images[0];
  const closed = listing.status === 'closed';

  return (
    <li>
      <Link
        to={`/listings/${listing.id}`}
        className="group block h-full overflow-hidden rounded-xl border border-line bg-surface shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-pop focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
      >
        <div className="relative aspect-[4/3] overflow-hidden bg-paper">
          {cover ? (
            <img
              src={imageUrl(cover)}
              alt=""
              loading="lazy"
              className={`h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] ${closed ? 'opacity-50' : ''}`}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-ink-faint">
              <ImageOff className="h-8 w-8" aria-hidden="true" />
            </div>
          )}
          <span className={`absolute left-2.5 top-2.5 rounded-md px-2 py-0.5 text-xs font-semibold shadow-card ${TYPE_BADGE[listing.listingType]}`}>
            {TYPE_LABELS[listing.listingType]}
          </span>
          {closed && (
            <span className="absolute bottom-2 left-2 rounded-full bg-scrim px-2.5 py-1 text-xs font-semibold text-white">
              No longer available
            </span>
          )}
        </div>

        <div className="p-4">
          <h3 className="line-clamp-2 break-words text-[15px] font-semibold leading-snug group-hover:text-blue-700">{listing.title}</h3>
          <p className="mt-1 text-lg font-bold text-ink">{priceLabel(listing)}</p>
          <p className="mt-1 text-[13px] text-ink-soft">
            {CONDITION_LABELS[listing.condition]}
            {listing.usedFor ? ` · ${formatUsed(listing.usedFor).replace('Used for ', '')}` : ''}
          </p>
          <p className="mt-0.5 truncate text-[13px] text-ink-faint">
            {listing.category?.name || 'Uncategorised'} · {timeAgo(listing.createdAt)}
          </p>
        </div>
      </Link>
    </li>
  );
}