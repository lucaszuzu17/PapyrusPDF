import type { JSX } from "react";

export const PROTECT_DRAWINGS: Record<string, JSX.Element> = {
  sign: (
    <>
      <path d="M3 18c4 0 4-10 7-10s0 9 3 9 2-4 4-4 2 3 4 3" />
      <path d="M3 21h18" />
    </>
  ),
  clear: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M8 8l8 8" />
    </>
  ),
  redact: (
    <>
      <rect x="3" y="8" width="18" height="8" fill="currentColor" />
      <path d="M3 4h10M3 20h14" />
    </>
  ),
  apply: (
    <>
      <path d="M5 12l4 4 10-10" />
    </>
  ),
  ocr: (
    <>
      <path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" />
      <path d="M8 9h8M8 12h8M8 15h5" />
    </>
  ),
  ocrAll: (
    <>
      <path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" />
      <path d="M8 8h8M8 11h8M8 14h8M8 17h4" />
    </>
  ),
  form: (
    <>
      <rect x="3" y="5" width="18" height="14" />
      <path d="M6 10h6M6 14h12" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="1.5" />
      <path d="M8 11V8a4 4 0 018 0v3" />
      <path d="M12 15v2.5" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="1.5" />
      <path d="M8 11V8a4 4 0 017.5-2" />
      <path d="M12 15v2.5" />
    </>
  ),
  language: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c3 3.2 3 13.8 0 17M12 3.5c-3 3.2-3 13.8 0 17" />
    </>
  ),
  flatten: (
    <>
      <path d="M4 17l8 4 8-4M4 12l8 4 8-4M12 3l8 4-8 4-8-4z" />
    </>
  ),
  sanitize: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  smartRedact: (
    <>
      <rect x="3" y="9" width="13" height="6" fill="currentColor" />
      <path d="M3 5h9M3 19h11" />
      <path d="M19 4l1 2.5L22.5 7.5 20 8.5 19 11l-1-2.5L15.5 7.5 18 6.5z" />
    </>
  ),
  certSign: (
    <>
      <rect x="3" y="4" width="18" height="13" rx="1.5" />
      <path d="M7 9h6M7 12h4" />
      <circle cx="16.5" cy="14" r="3" />
      <path d="M15 16.5L14 21l2.5-1.5L19 21l-1-4.5" />
    </>
  ),
  certVerify: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" />
      <path d="M8.5 12l2.3 2.3 4.7-4.8" />
    </>
  ),
  formField: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="1.5" />
      <path d="M7 10v4M11 12h6" />
    </>
  ),
  autoForm: (
    <>
      <rect x="3" y="6" width="14" height="12" rx="1.5" />
      <path d="M6 10h6M6 14h8" />
      <path d="M19 4l.8 2.2L22 7l-2.2.8L19 10l-.8-2.2L16 7l2.2-.8z" />
    </>
  ),
};
