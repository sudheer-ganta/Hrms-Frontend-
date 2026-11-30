import React from 'react';

/** A small spinning ring. `className` sets size and colour (default: 20px, brand blue). */
export const Spinner: React.FC<{ className?: string; label?: string }> = ({ className = 'w-5 h-5 text-[#1184b0]', label = 'Loading' }) => (
  <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" role="status" aria-label={label}>
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);
