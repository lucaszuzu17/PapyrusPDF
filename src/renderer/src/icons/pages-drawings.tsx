import type { JSX } from "react";

export const PAGES_DRAWINGS: Record<string, JSX.Element> = {
  rotateCw: (
    <>
      <path d="M20 4v6h-6" />
      <path d="M20 10a8 8 0 10-2 7" />
    </>
  ),
  rotateCcw: (
    <>
      <path d="M4 4v6h6" />
      <path d="M4 10a8 8 0 112 7" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14" />
    </>
  ),
  blank: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M12 10v6M9 13h6" />
    </>
  ),
  insertFile: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4M9 14h6M12 11v6" />
    </>
  ),
  extract: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M12 9v8M9 14l3 3 3-3" />
    </>
  ),
  split: (
    <>
      <path d="M6 3h12v7H6zM6 14h12v7H6z" />
      <path d="M3 12h3M18 12h3" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" />
      <rect x="13" y="4" width="7" height="7" />
      <rect x="4" y="13" width="7" height="7" />
      <rect x="13" y="13" width="7" height="7" />
    </>
  ),
  pages: (
    <>
      <rect x="5" y="3" width="10" height="13" />
      <rect x="9" y="8" width="10" height="13" />
    </>
  ),
  bookmark: (
    <>
      <path d="M6 3h12v18l-6-4-6 4z" />
    </>
  ),
  header: (
    <>
      <rect x="5" y="3" width="14" height="18" />
      <path d="M8 6.5h8M8 17.5h8" />
    </>
  ),
  number: (
    <>
      <rect x="5" y="3" width="14" height="18" />
      <path d="M11 13l1.5-1v5M10.5 17h3" />
    </>
  ),
  watermark: (
    <>
      <rect x="5" y="3" width="14" height="18" />
      <path d="M8 16l8-8M8 12l4-4M12 16l4-4" />
    </>
  ),
  watermarkOff: (
    <>
      <rect x="5" y="3" width="14" height="18" />
      <path d="M8 16l8-8M8 12l4-4" />
      <circle cx="17" cy="17" r="4.2" fill="var(--bg, #fff)" />
      <path d="M15.3 15.3l3.4 3.4M18.7 15.3l-3.4 3.4" />
    </>
  ),
  onePage: (
    <>
      <rect x="7" y="3" width="10" height="13" />
      <path d="M7 19.5h10" />
    </>
  ),
  twoPages: (
    <>
      <rect x="2.5" y="4" width="8.5" height="12" />
      <rect x="13" y="4" width="8.5" height="12" />
      <path d="M2.5 19.5h19" />
    </>
  ),
  crop: (
    <>
      <path d="M6 2v14a2 2 0 002 2h14" />
      <path d="M18 22V8a2 2 0 00-2-2H2" />
    </>
  ),
  pageSize: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="1" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  bates: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <path d="M6.5 10h3M6.5 14h3M12 10h5.5M12 14h5.5" />
    </>
  ),
  pageLabel: (
    <>
      <path d="M4 7h11l5 5-5 5H4z" />
      <circle cx="8.5" cy="12" r="1.2" />
    </>
  ),
  attachments: (
    <>
      <path d="M21 11.5l-8.8 8.8a5 5 0 01-7.1-7.1l9.2-9.2a3.3 3.3 0 014.7 4.7l-9.2 9.2a1.7 1.7 0 01-2.4-2.4l8.5-8.5" />
    </>
  ),
  layers: (
    <>
      <path d="M12 3l9 4.5-9 4.5-9-4.5z" />
      <path d="M3 12l9 4.5 9-4.5" />
      <path d="M3 16.5L12 21l9-4.5" />
    </>
  ),
};
