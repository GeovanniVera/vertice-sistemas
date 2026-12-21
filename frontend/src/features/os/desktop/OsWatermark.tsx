import React from 'react';

/**
 * Minimalist geometric Vértice OS watermark displayed on login and desktop backgrounds.
 */
export const OsWatermark: React.FC = () => (
  <div className="vos-watermark" aria-hidden="true">
    <svg viewBox="0 0 320 320" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="160" cy="160" r="132" strokeWidth="1.2" strokeDasharray="10 12" opacity="0.6" />
      <circle cx="160" cy="160" r="106" strokeWidth="0.9" opacity="0.4" />
      <path d="M92 106 L160 228 L228 106" strokeWidth="3.4" />
      <path d="M122 106 L160 176 L198 106" strokeWidth="1.6" opacity="0.8" />
      <line x1="80" y1="106" x2="240" y2="106" strokeWidth="1" opacity="0.35" />
      <circle cx="92" cy="106" r="4.5" fill="currentColor" opacity="0.8" />
      <circle cx="228" cy="106" r="4.5" fill="currentColor" opacity="0.8" />
      <circle cx="160" cy="228" r="5" fill="currentColor" opacity="0.95" />
      <text
        x="160"
        y="274"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontFamily="monospace"
        fontSize="11"
        letterSpacing="0.32em"
        opacity="0.7"
      >
        VÉRTICE OS
      </text>
    </svg>
  </div>
);
