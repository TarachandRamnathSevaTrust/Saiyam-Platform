import React from 'react';
import { CheckCircle2, X } from 'lucide-react';

interface ActionToastProps {
  message: string | null;
  flashKey?: number;
  onDismiss?: () => void;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Viewport-fixed floating toast notification with an initial blink/pulse animation.
 * Ensures feedback is always visible even when the user is scrolled down a long form.
 */
export const ActionToast: React.FC<ActionToastProps> = ({
  message,
  flashKey = 0,
  onDismiss,
  actionLabel,
  onAction,
}) => {
  if (!message) return null;

  return (
    <div
      key={flashKey}
      role="status"
      aria-live="polite"
      className="fixed bottom-20 sm:bottom-5 right-3 left-3 sm:left-auto sm:right-6 sm:max-w-md z-50 bg-emerald-700 text-white border-2 border-[#dfaf27] rounded-2xl p-3.5 sm:p-4 shadow-2xl flex items-center justify-between gap-3 animate-toast-flash"
    >
      <div className="flex items-center space-x-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-emerald-600 border border-emerald-400/50 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5 text-[#dfaf27]" />
        </div>
        <span className="text-xs sm:text-sm font-bold leading-snug break-words">
          {message}
        </span>
      </div>

      <div className="flex items-center space-x-2 shrink-0">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="text-xs font-extrabold bg-[#dfaf27] hover:bg-[#f0da9a] text-[#233d76] px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
          >
            {actionLabel}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-1 rounded-lg text-emerald-100 hover:text-white hover:bg-emerald-600/70 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
