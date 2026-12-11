import { useId } from 'react';

/**
 * The WeReUse AI Assistant mark, drawn to match the WeReUse logo: the logo's blue and green recycling arrows in a ring,
 * with an AI "sparkle" in the middle (instead of the logo's people). Keeps its own colours in both themes.
 */
export default function ReUseAiMark({ className = 'h-5 w-5', title, style }) {
  const gradient = `reuse-ai-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} style={style} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1E7FD8" />
          <stop offset="1" stopColor="#3DAA4A" />
        </linearGradient>
      </defs>
      <path d="M3.92 14.94 A8.6 8.6 0 0 1 18.78 6.71" fill="none" stroke="#1E7FD8" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M20.08 9.06 A8.6 8.6 0 0 1 5.22 17.29" fill="none" stroke="#3DAA4A" strokeWidth="2.4" strokeLinecap="round" />
      {/* each arrow's tip is drawn over the other arrow's tail */}
      <path d="M16.36 7.83 L20.87 9.38 L20.46 4.63 Z" fill="#1E7FD8" stroke="#1E7FD8" strokeWidth="0.6" strokeLinejoin="round" />
      <path d="M7.64 16.17 L3.13 14.62 L3.54 19.37 Z" fill="#3DAA4A" stroke="#3DAA4A" strokeWidth="0.6" strokeLinejoin="round" />
      <path
        d="M12 7.4 C12.44 10.75 13.25 11.56 16.6 12 C13.25 12.44 12.44 13.25 12 16.6 C11.56 13.25 10.75 12.44 7.4 12 C10.75 11.56 11.56 10.75 12 7.4 Z"
        fill={`url(#${gradient})`}
      />
      <circle cx="16.3" cy="8.1" r="0.85" fill="#3DAA4A" />
      <circle cx="7.9" cy="15.9" r="0.7" fill="#1E7FD8" />
    </svg>
  );
}
