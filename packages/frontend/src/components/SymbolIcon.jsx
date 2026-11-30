import React from 'react';

export function SymbolIcon({ symbolId, size = 44, color = '#FFFFFF' }) {
  switch (symbolId) {
    case 'TRIANGLE':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <polygon points="24,6 44,40 4,40" fill={color} />
        </svg>
      );
    case 'DIAMOND':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <polygon points="24,4 44,24 24,44 4,24" fill={color} />
        </svg>
      );
    case 'CIRCLE':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="18" fill={color} />
        </svg>
      );
    case 'SQUARE':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="8" y="8" width="32" height="32" rx="4" fill={color} />
        </svg>
      );
    default:
      return null;
  }
}
