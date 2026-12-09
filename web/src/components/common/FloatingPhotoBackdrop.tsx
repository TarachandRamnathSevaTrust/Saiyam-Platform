import React, { useMemo } from 'react';
import { SessionLog } from '@saiyam/shared';
import { isSafeImageUrl } from '../../lib/security';

interface Props {
  /** Session logs to extract verified image URLs from. */
  logs: SessionLog[];
  /** Optional fallback logs when the primary scope has no images yet. */
  fallbackLogs?: SessionLog[];
}

const extractUniqueSafeImages = (logs: SessionLog[]): string[] => {
  const urls: string[] = [];
  for (const log of logs) {
    for (const media of log.media || []) {
      if (media.fileUrl && isSafeImageUrl(media.fileUrl) && !media.fileUrl.includes('example.com')) {
        urls.push(media.fileUrl);
      }
    }
  }
  return Array.from(new Set(urls));
};

/**
 * GPU-composited 60fps left-to-right floating session photo backdrop
 * with a balanced navy gradient scrim so foreground text stays high-contrast.
 */
export const FloatingPhotoBackdrop: React.FC<Props> = ({ logs, fallbackLogs = [] }) => {
  const floatingPhotos = useMemo(() => {
    const primary = extractUniqueSafeImages(logs);
    const unique = primary.length > 0 ? primary : extractUniqueSafeImages(fallbackLogs);
    if (unique.length === 0) return [];

    // Ensure enough tiles to span wide viewports seamlessly before duplicating 2x
    const baseSet: string[] = [];
    while (baseSet.length < Math.max(8, unique.length)) {
      baseSet.push(...unique);
    }
    return baseSet;
  }, [logs, fallbackLogs]);

  if (floatingPhotos.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 z-0 pointer-events-none select-none overflow-hidden"
    >
      <div
        className="flex h-full w-max animate-hero-float-ltr"
        style={
          {
            '--hero-float-duration': `${Math.max(28, floatingPhotos.length * 4.5)}s`,
          } as React.CSSProperties
        }
      >
        {[0, 1].map((dupIndex) => (
          <div key={dupIndex} className="flex items-stretch h-full gap-2.5 pr-2.5 shrink-0">
            {floatingPhotos.map((photoUrl, idx) => (
              <div
                key={`${dupIndex}-${idx}`}
                className="h-full aspect-[4/3] shrink-0 overflow-hidden opacity-80"
              >
                <img
                  src={photoUrl}
                  alt=""
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-r from-[#132347]/85 via-[#1a2d57]/68 to-[#132347]/80" />
    </div>
  );
};
