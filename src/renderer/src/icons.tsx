// Own SVG icons (24×24 stroke).
import type { JSX } from "react";
import { ANNOTATE_DRAWINGS } from "./icons/annotate-drawings.tsx";
import { FILE_DRAWINGS } from "./icons/file-drawings.tsx";
import { PAGES_DRAWINGS } from "./icons/pages-drawings.tsx";
import { PROTECT_DRAWINGS } from "./icons/protect-drawings.tsx";
import { VIEW_DRAWINGS } from "./icons/view-drawings.tsx";

const P: Record<string, JSX.Element> = {
  ...ANNOTATE_DRAWINGS,
  ...FILE_DRAWINGS,
  ...PAGES_DRAWINGS,
  ...PROTECT_DRAWINGS,
  ...VIEW_DRAWINGS,
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {P[name] ?? <circle cx="12" cy="12" r="8" />}
    </svg>
  );
}
