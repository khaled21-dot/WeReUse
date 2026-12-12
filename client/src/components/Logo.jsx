import { Link } from 'react-router-dom';

export function LogoMark({ size = 40, className = '' }) {
  return <img src="/logo.png" alt="" width={size} height={size} className={`logo-mark shrink-0 ${className}`} />;
}

/** The wordmark in the logo's two colours: "We" in blue, "ReUse" in green */
export function Wordmark({ className = 'text-xl' }) {
  return (
    <span className={`font-display font-extrabold tracking-tight ${className}`}>
      <span className="text-blue-600">We</span>
      <span className="text-green-600">ReUse</span>
    </span>
  );
}

export default function Logo({ size = 44, to = '/', className = '', textClass = 'text-2xl', markClass = '' }) {
  return (
    <Link to={to} className={`inline-flex items-center gap-2.5 ${className}`} aria-label="WeReUse home">
      <LogoMark size={size} className={markClass} />
      <Wordmark className={textClass} />
    </Link>
  );
}
