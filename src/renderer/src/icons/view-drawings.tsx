import type { JSX } from "react";

export const VIEW_DRAWINGS: Record<string, JSX.Element> = {
  select: (
    <>
      <path d="M5 3l14 8-6 2-2 6z" />
    </>
  ),
  hand: (
    <>
      <path d="M8 13V5a1.5 1.5 0 013 0v6M11 11V4a1.5 1.5 0 013 0v7M14 11V6a1.5 1.5 0 013 0v8c0 4-3 7-7 7-3 0-5-2-6-4l-2-4a1.5 1.5 0 012.5-1.5L8 14" />
    </>
  ),
  zoomIn: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="M14.5 14.5L20 20M7 10h6M10 7v6" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="M14.5 14.5L20 20M7 10h6" />
    </>
  ),
  fitWidth: (
    <>
      <path d="M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3" />
      <path d="M3 4v16M21 4v16" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 010 12h-3" />
    </>
  ),
  redo: (
    <>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H10a6 6 0 000 12h3" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="M14.5 14.5L20 20" />
    </>
  ),
  chevL: (
    <>
      <path d="M15 6l-6 6 6 6" />
    </>
  ),
  chevR: (
    <>
      <path d="M9 6l6 6-6 6" />
    </>
  ),
  fullscreen: (
    <>
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    </>
  ),
  compare: (
    <>
      <rect x="3" y="4" width="8" height="16" rx="1" />
      <rect x="13" y="4" width="8" height="16" rx="1" />
      <path d="M6 9h2M16 9h2M16 13h2" />
    </>
  ),
  readMode: (
    <>
      <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
    </>
  ),
  speak: (
    <>
      <path d="M4 9v6h4l5 4V5L8 9z" />
      <path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12" />
    </>
  ),
  pause: (
    <>
      <path d="M8 5v14M16 5v14" />
    </>
  ),
  stop: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="1" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M4.5 12H2M22 12h-2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" />
    </>
  ),
  moon: (
    <>
      <path d="M20.5 13.5A8.5 8.5 0 1110.5 3.5a6.8 6.8 0 0010 10z" />
    </>
  ),
  chevUp: (
    <>
      <path d="M6 15l6-6 6 6" />
    </>
  ),
  chevDown: (
    <>
      <path d="M6 9l6 6 6-6" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
    </>
  ),
  firstPage: (
    <>
      <path d="M7 6v12M17 6l-6 6 6 6" />
    </>
  ),
  lastPage: (
    <>
      <path d="M17 6v12M7 6l6 6-6 6" />
    </>
  ),
  back: (
    <>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </>
  ),
};
