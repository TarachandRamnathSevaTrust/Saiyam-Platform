/**
 * Security & Validation Helpers for Saiyam Platform
 * Compliant with DPDP Act (2023) & OWASP Mobile/Web Top 10
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  ...ALLOWED_IMAGE_MIME_TYPES,
  'application/pdf',
]);

export const isValidUuid = (val?: string | null): val is string =>
  Boolean(val && UUID_REGEX.test(val.trim()));

export const normalizeOrgCode = (code?: string | null): string =>
  (code || '').trim().toUpperCase();

/**
 * Validates that a file URL is strictly HTTPS or a safe non-executable data URI
 * (JPEG, PNG, WEBP, or PDF). Blocks javascript:, vbscript:, data:text/html, and SVG XSS vectors.
 */
export const isSafeMediaUrl = (url?: string | null): boolean => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }

  return (
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) ||
    /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  );
};

/**
 * Validates that a URL is strictly safe for rendering inside an <img> tag
 * (HTTPS without embedded credentials, or JPEG/PNG/WEBP base64 data URI).
 */
export const isSafeImageUrl = (url?: string | null): boolean => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }

  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
};

/**
 * Validates file size and MIME type allowlist before reading or uploading user files.
 */
export const validateUploadFile = (
  file: File,
  allowPdf: boolean,
  maxBytes: number = MAX_UPLOAD_BYTES
): { valid: boolean; reason?: 'SIZE' | 'TYPE' } => {
  if (file.size > maxBytes) {
    return { valid: false, reason: 'SIZE' };
  }

  const mime = (file.type || '').toLowerCase();
  const allowed = allowPdf ? ALLOWED_DOCUMENT_MIME_TYPES : ALLOWED_IMAGE_MIME_TYPES;
  if (!allowed.has(mime)) {
    return { valid: false, reason: 'TYPE' };
  }

  return { valid: true };
};

/**
 * Purges Supabase Auth token entries from browser/WebView storage so offline sign-out
 * never leaves live credentials or cached tokens behind on shared devices.
 */
export const clearSupabaseAuthStorage = (): void => {
  try {
    for (const store of [window.localStorage, window.sessionStorage]) {
      if (!store) continue;
      const keys = Object.keys(store);
      for (const key of keys) {
        if (key.startsWith('sb-') && key.includes('-auth-token')) {
          store.removeItem(key);
        }
      }
    }
  } catch {
    // ignore storage access errors
  }
};
