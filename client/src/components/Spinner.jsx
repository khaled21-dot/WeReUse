import { Loader2 } from 'lucide-react';

export default function Spinner({ className = 'h-5 w-5 text-blue-600', label = 'Loading' }) {
  return <Loader2 className={`animate-spin ${className}`} role="status" aria-label={label} />;
}

// while the session is checked, the page shows grey placeholder shapes instead of a spinner
export { PageSkeleton as FullPageSpinner } from './Skeleton';
