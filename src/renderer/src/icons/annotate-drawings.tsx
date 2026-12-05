import type { JSX } from "react";

export const ANNOTATE_DRAWINGS: Record<string, JSX.Element> = {
  highlight: (
    <>
      <path d="M4 20h16" />
      <path d="M7 16l1-4 8-8 3 3-8 8z" />
    </>
  ),
  underline: (
    <>
      <path d="M7 4v7a5 5 0 0010 0V4M5 20h14" />
    </>
  ),
  strike: (
    <>
      <path d="M5 12h14M16 7a4 3 0 00-8 0c0 4 8 3 8 7a4 3 0 01-8 1" />
    </>
  ),
  note: (
    <>
      <path d="M4 4h16v12H9l-5 4z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
  freetext: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <path d="M8 9h8M12 9v7" />
    </>
  ),
  ink: (
    <>
      <path d="M3 17c3-6 5-6 6-3s3 3 5-2 4-6 7-4" />
    </>
  ),
  rect: (
    <>
      <rect x="4" y="6" width="16" height="12" />
    </>
  ),
  ellipse: (
    <>
      <ellipse cx="12" cy="12" rx="8" ry="6" />
    </>
  ),
  line: (
    <>
      <path d="M5 19L19 5" />
    </>
  ),
  arrow: (
    <>
      <path d="M5 19L19 5M10 5h9v9" />
    </>
  ),
  editText: (
    <>
      <path d="M4 6V4h12v2M10 4v14M7 18h6" />
      <path d="M14 20l6-6 2 2-6 6h-2z" />
    </>
  ),
  comments: (
    <>
      <path d="M4 4h16v12H9l-5 4z" />
    </>
  ),
  stamp: (
    <>
      <path d="M9 4h6v4l1.5 5h-9L9 8z" />
      <path d="M5 13h14v4H5zM5 20.5h14" />
    </>
  ),
  replace: (
    <>
      <path d="M4 7h10l-3-3M20 17H10l3 3" />
      <path d="M15 4h5v5M4 15h5v5" />
    </>
  ),
  addText: (
    <>
      <path d="M4 6V4h12v2M10 4v14M7 18h6" />
      <path d="M18 14v6M15 17h6" />
    </>
  ),
  overlayImg: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1" />
      <circle cx="7.5" cy="8.5" r="1.4" />
      <path d="M17 12l-3.5-3.5L7 15" />
      <path d="M18 14v7M14.5 17.5h7" />
    </>
  ),
  ruler: (
    <>
      <path d="M3 15L15 3l6 6L9 21z" />
      <path d="M7 11l2 2M10 8l2 2M13 5l2 2" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 005.6 0l2.8-2.8a4 4 0 00-5.6-5.6L11 7.4" />
      <path d="M14 10a4 4 0 00-5.6 0L5.6 12.8a4 4 0 005.6 5.6L13 16.6" />
    </>
  ),
};
