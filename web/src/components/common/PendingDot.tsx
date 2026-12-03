import React from 'react';

interface PendingDotProps {
  title?: string;
  placement?: 'corner' | 'inline';
}

/**
 * High-visibility pulsing red indicator dot for pending required uploads.
 */
export const PendingDot: React.FC<PendingDotProps> = ({
  title,
  placement = 'corner',
}) => {
  if (placement === 'inline') {
    return (
      <span
        className="w-2 h-2 rounded-full bg-rose-600 shrink-0 inline-block"
        title={title}
      />
    );
  }

  return (
    <span className="absolute -top-1 -right-1 flex h-3 w-3" title={title}>
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75"></span>
      <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-600 ring-2 ring-white"></span>
    </span>
  );
};
