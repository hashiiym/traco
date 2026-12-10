# TRACO Security & Privacy Model

## Core Privacy Guarantees

- **Zero SMS or Notification Permissions**: Traco never requests Android/iOS SMS or notification access.
- **Browser-Local PDF Extraction**: Google Pay PDF statements are parsed locally in the browser using `pdfjs-dist` (`public/pdf.worker.min.mjs`). Original PDFs, raw extracted text, and optional PDF unlock passwords never leave the browser.
- **Single-Account Isolation**: `ALLOWED_EMAIL` restricts access to the authorized Google account. Every API route verifies session identity and filters records by `user_id` derived from the verified session.

## Application & API Controls

- **CSRF & Origin Validation**: All mutating API routes verify same-origin headers (`assertSameOriginMutation`).
- **Rate Limiting**: Sliding-window per-user/IP rate limiter (`src/lib/security/rate-limit.ts`).
- **Private Cache Control**: All API responses return `Cache-Control: private, no-store, max-age=0`. The PWA service worker explicitly excludes `/api/*` from caching.
- **Spreadsheet & CSV Formula Injection Defense**: Untrusted text fields are escaped via `escapeSpreadsheetFormula` and `toSafeCsvCell` before writing to Google Sheets or exporting CSVs, and written using `RAW` / plain-text semantics.
- **Signed Apps Script Gateway**: Server-to-gateway requests are signed with HMAC-SHA256 (`timestamp.nonce.payload`), bounded to a 300-second window, and protected against replay via `CacheService`.
- **Content Security Policy**: Configured in `next.config.ts` with `frame-ancestors 'none'` and strict origin rules.
