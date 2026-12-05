import type { QuarterTurn } from "./ocr-prep.ts";
import type { Rect, RGB } from "./types.ts";

export interface OcrSymbol {
  text: string;
  bbox: Rect;
  confidence: number;
}

export interface OcrWord {
  text: string;
  bbox: Rect;
  confidence?: number;
  symbols?: OcrSymbol[];
} // bbox in pixels of the image sent

export type Recognizer = ((png: Uint8Array) => Promise<OcrWord[]>) & {
  recognizeRgb?: (
    rgb: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    comps?: number,
  ) => Promise<OcrWord[]>;
  detectOrientation?: (
    rgb: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    comps?: number,
  ) => Promise<{
    angle: QuarterTurn;
    fixCwDeg: QuarterTurn;
    confidence: number;
  }>;
};

/** Looks on the system for a font equivalent to the PDF's (used when the embedded font lacks some letter). */
export type FontProvider = (pdfFontName: string) => { data: Uint8Array; subfont?: number; file?: string } | null;

// ---------- options of the features ----------

export interface ProtectOptions {
  userPassword?: string; // asked for when opening (optional)
  ownerPassword?: string; // gives full permissions
  permissions: { print: boolean; copy: boolean; edit: boolean; annotate: boolean };
  /** Name of who will receive it: becomes a watermark and footer in the copy (the open document does not change). */
  recipient?: string;
  /** Pages become images at this resolution (dpi): makes copying and editing the text harder. 0 = no. */
  imageOnly?: number;
}

export type MarginPos = "tl" | "tc" | "tr" | "bl" | "bc" | "br";

export interface HeaderFooterSpec {
  items: { pos: MarginPos; text: string }[];
  pages?: number[];
  size?: number;
  margin?: number;
  color?: RGB;
  startAt?: number;
}

export interface WatermarkSpec {
  text: string;
  /** Marked as a watermark, so that "Remove watermark" finds it (default). False for the recipient mark. */
  removable?: boolean;
  pages?: number[];
  size?: number; // automatic if left out
  opacity?: number;
  angle?: number;
  color?: RGB;
  behind?: boolean;
}

export interface ImagePageOptions {
  page?: "A4" | "Letter" | "image";
  margin?: number;
}
