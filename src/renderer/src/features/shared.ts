// Commands with a form: protect, compress, header/footer, numbering,
// watermark, stamps, export, batch, LGPD, Bates, PageLabels, A1 and forms.
import { formatBytes } from "../../../shared/i18n.ts";
import type { useApp } from "../state.tsx";

export type App = ReturnType<typeof useApp>;

export const base = (a: App) => a.doc!.name.replace(/\.pdf$/i, "");

export const fileName = (path: string) => path.split(/[\\/]/).pop()!;

export const size = (n: number, a: App) => formatBytes(n, a.lang);

export const samePath = (a: string | null, b: string) =>
  !!a && a.replace(/\//g, "\\").toLowerCase() === b.replace(/\//g, "\\").toLowerCase();

export const allPages = (a: App) => Array.from({ length: a.doc!.info.pageCount }, (_, i) => i);
