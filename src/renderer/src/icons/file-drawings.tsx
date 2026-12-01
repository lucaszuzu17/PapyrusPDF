import type { JSX } from "react";

export const FILE_DRAWINGS: Record<string, JSX.Element> = {
  open: (
    <>
      <path d="M3 7h6l2 2h10v10H3z" />
      <path d="M3 7V5h6l2 2" />
    </>
  ),
  save: (
    <>
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M8 3v6h8V3M8 21v-7h8v7" />
    </>
  ),
  saveAs: (
    <>
      <path d="M5 3h11l3 3v7M5 3v18h8" />
      <path d="M8 3v6h8V3" />
      <path d="M15 21l6-6M18 15h3v3" />
    </>
  ),
  merge: (
    <>
      <rect x="3" y="3" width="8" height="11" rx="1" />
      <rect x="13" y="10" width="8" height="11" rx="1" />
      <path d="M11 8h4v2" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12M18 6L6 18" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" />
      <path d="M4 16V4h12" />
    </>
  ),
  print: (
    <>
      <path d="M7 8V3h10v5" />
      <rect x="3" y="8" width="18" height="9" rx="1" />
      <path d="M7 14h10v7H7z" />
    </>
  ),
  compress: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M12 8v3M10 9.5l2 2 2-2M12 19v-3M10 17.5l2-2 2 2M9 13.5h6" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <circle cx="8.5" cy="10" r="1.6" />
      <path d="M21 16l-5-5-8 8" />
    </>
  ),
  imageOut: (
    <>
      <path d="M12 5H4v14h16v-7" />
      <path d="M20 15l-4-4-7 7" />
      <path d="M15 6h6M18 3l3 3-3 3" />
    </>
  ),
  folder: (
    <>
      <path d="M3 6h7l2 2h9v11H3z" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  toWord: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4" />
      <path d="M8.5 11l1.3 6 2.2-4.5 2.2 4.5 1.3-6" />
    </>
  ),
  toText: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4" />
      <path d="M9 11h7M9 14h7M9 17h4" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  csv: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="1" />
      <path d="M3 10h18M3 15h18M9 4v16M15 4v16" />
    </>
  ),
  batch: (
    <>
      <rect x="3" y="5" width="12" height="14" rx="1" />
      <path d="M7 3h10a2 2 0 012 2v12" />
      <path d="M7 10h4M7 13h4" />
    </>
  ),
  exportSummary: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4M9 12h6M9 15h4M16 17l2.5 2.5L21 17" />
    </>
  ),
  htmlPdf: (
    <>
      <path d="M8 7l-4 5 4 5M16 7l4 5-4 5M13 5l-2 14" />
    </>
  ),
  home: (
    <>
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5.5 9.5V20h13V9.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
};
