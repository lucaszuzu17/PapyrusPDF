// Types shared by the engine (MuPDF) and the interface.
// Every page coordinate is in MuPDF's "page space":
// points (1/72"), origin at the top left corner, y down.

export type Rect = [number, number, number, number];
export type Quad = [number, number, number, number, number, number, number, number];
export type Point = [number, number];
export type RGB = [number, number, number];

export interface PageInfo {
  x: number; // page origin (may not be 0 when there is a CropBox)
  y: number;
  width: number;
  height: number;
  label: string;
}

export interface OutlineNode {
  title: string;
  page: number;
  children: OutlineNode[];
}

export interface DocInfo {
  pageCount: number;
  pages: PageInfo[];
  outline: OutlineNode[];
  title: string;
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
  encrypted: boolean; // has an open password and/or restrictions
  /** The document has at least one digital signature (a signature field with a value). */
  signed: boolean;
  /** How the next save writes the file (see `SaveMode`). */
  saveMode: SaveMode;
}

/**
 * How `PdfEngine.save()` writes the file:
 * - `"normal"`: an unsigned document, rewritten and compacted as always;
 * - `"incremental"`: a signed document whose changes are appended, so its signatures stay valid;
 * - `"rewrite"`: a signed document rewritten from scratch, so its signatures will no longer be valid
 *   (a rewriting action ran since it was opened or last saved, or this file cannot be appended to).
 */
export type SaveMode = "normal" | "incremental" | "rewrite";

export interface TextChar {
  c: string;
  quad: Quad;
}

export interface TextLine {
  bbox: Rect;
  text: string;
  font: string;
  size: number;
  color: RGB;
  origin: Point; // baseline of the first character
  chars: TextChar[];
}

export interface TextBlock {
  bbox: Rect;
  lines: TextLine[];
}

export type AnnotKind =
  | "Highlight"
  | "Underline"
  | "StrikeOut"
  | "Squiggly"
  | "Text"
  | "FreeText"
  | "Ink"
  | "Square"
  | "Circle"
  | "Line"
  | "Stamp"
  | "Redact";

export interface AnnotInfo {
  id: number; // number of the PDF object (stable while the document is open)
  kind: string;
  rect: Rect;
  contents: string;
  author: string;
  color: number[];
}

export type NewAnnot =
  | { kind: "Highlight" | "Underline" | "StrikeOut" | "Squiggly"; quads: Quad[]; color?: RGB }
  | { kind: "Text"; at: Point; contents: string; color?: RGB }
  | { kind: "FreeText"; rect: Rect; contents: string; size?: number; color?: RGB }
  | { kind: "Ink"; strokes: Point[][]; color?: RGB; width?: number }
  | { kind: "Square" | "Circle"; rect: Rect; color?: RGB; width?: number }
  | { kind: "Line"; from: Point; to: Point; arrow?: boolean; color?: RGB; width?: number }
  | { kind: "Stamp"; rect: Rect; png: Uint8Array }
  | { kind: "Redact"; rect: Rect; overlayText?: string };

export interface FieldInfo {
  id: number;
  type: string; // text | checkbox | radiobutton | combobox | listbox | button | signature
  name: string;
  value: string;
  options: string[];
  rect: Rect;
  readOnly: boolean;
  multiline: boolean;
}

export interface SearchHit {
  page: number;
  quads: Quad[];
}

export interface EditTextRequest {
  page: number;
  area: Rect; // region of the original text (removed)
  areas?: Rect[]; // rectangles per line (avoids erasing neighbouring text in tables/columns)
  text: string; // new text; "\n" breaks the line
  origin: Point; // baseline of the first line
  size: number;
  color: RGB;
  font: string; // name of the original font (mapped to a Base-14 one)
  maxWidth?: number; // automatic line wrap
  lineHeight?: number;
  align?: "left" | "center" | "right";
  erase?: boolean; // default true; false = only insert new text without redacting the area
}

/** Result of a text edit: which fonts the new part used. */
export interface EditTextResult {
  info: DocInfo;
  fonts: {
    original: string | null; // font embedded in the document itself
    system: string | null; // Windows font embedded because the original lacked letters
    fallback: boolean; // some letter came out in a standard PDF font
    substituted?: number; // characters that existed in no font and became "?"
  };
}

export interface CropMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ComparePageDiff {
  page: number;
  status: "same" | "changed" | "onlyA" | "onlyB";
  visualDiffPct: number;
  added: string[];
  removed: string[];
  diffPng: Uint8Array | null;
}

export interface CompareReport {
  nameA: string;
  nameB: string;
  pagesA: number;
  pagesB: number;
  same: number;
  changed: number;
  onlyA: number;
  onlyB: number;
  pages: ComparePageDiff[];
}

// ---------- Tier 1: smart redaction, optimiser, Bates, labels, comments, attachments, layers, links ----------

export type RedactPatternId = "cpf" | "cnpj" | "email" | "phone" | "cep" | "rg" | "card";

export interface SmartRedactRequest {
  patterns: RedactPatternId[];
  customQuery?: string;
  isRegex?: boolean;
  overlayText?: string;
  pages?: number[];
}

export interface SmartRedactResult {
  marked: number;
  pages: number;
  byLabel: Record<string, number>;
  info: DocInfo;
}

export interface SpaceAudit {
  totalBytes: number;
  images: number;
  fonts: number;
  streams: number;
  metadata: number;
  attachments: number;
  other: number;
  imageCount: number;
  fontCount: number;
  attachmentCount: number;
}

export interface OptimizeOptions {
  level: "none" | "light" | "medium" | "strong";
  subsetFonts?: boolean;
  deduplicate?: boolean;
  stripMetadata?: boolean;
  stripAttachments?: boolean;
  stripBookmarks?: boolean;
  stripThumbnails?: boolean;
  stripJavaScript?: boolean;
}

export interface OptimizeResult {
  bytes: Uint8Array;
  before: number;
  after: number;
  images: number;
}

export interface BatesSpec {
  prefix?: string;
  suffix?: string;
  startNumber: number;
  digits?: number;
  pos?: "tl" | "tc" | "tr" | "bl" | "bc" | "br";
  size?: number;
  margin?: number;
  color?: RGB;
  pages?: number[];
}

export type PageLabelStyle = "D" | "R" | "r" | "A" | "a" | "none";

export interface PageLabelRule {
  startPage: number; // 0-based index
  style: PageLabelStyle;
  prefix?: string;
  startAt?: number;
}

export interface CommentSummaryItem {
  page: number;
  pageLabel: string;
  kind: string;
  author: string;
  contents: string;
  quote: string;
  color: number[];
}

export interface AttachmentInfo {
  key: string;
  filename: string;
  mimetype: string;
  size: number;
}

export interface LayerInfo {
  index: number;
  name: string;
  visible: boolean;
}

export interface LinkInfo {
  index: number;
  rect: Rect;
  uri: string;
  isExternal: boolean;
  targetPage: number; // >= 0 for an internal link, -1 for external or with no destination
}

export type BatchAction =
  | { kind: "compress"; level: "light" | "medium" | "strong"; optimize?: OptimizeOptions }
  | { kind: "watermark"; text: string; opacity?: number; angle?: number; color?: RGB }
  | { kind: "number"; fmt: string; pos: "bc" | "br" | "bl" | "tc" | "tr" | "tl" }
  | {
      kind: "bates";
      prefix?: string;
      suffix?: string;
      startNumber: number;
      digits?: number;
      pos?: "tl" | "tc" | "tr" | "bl" | "bc" | "br";
      size?: number;
      continuous?: boolean;
    }
  | { kind: "normalize"; target: "A4" | "Letter" }
  | { kind: "sanitize" }
  | { kind: "flatten" }
  | {
      kind: "redactPatterns";
      patterns: RedactPatternId[];
      customQuery?: string;
      isRegex?: boolean;
      overlayText?: string;
    }
  | { kind: "ocr"; langs: string };

export interface BatchResult {
  processed: number;
  failed: { file: string; error: string }[];
  batesEnd?: number;
  /** File names of digitally signed PDFs whose signatures were invalidated by batch edits. */
  signedBroken?: string[];
}

export interface OcrProgress {
  page: number;
  done: number;
  total: number;
}

// ---------- Tier 2: A1 digital signature, form maker, pre-OCR ----------

export interface PfxCertInfo {
  commonName: string;
  issuer: string;
  serial: string;
  validFrom: string;
  validTo: string;
  expired: boolean;
}

export interface DigitalSignOptions {
  pfxBytes: Uint8Array;
  password: string;
  reason?: string;
  location?: string;
  contactInfo?: string;
  /** Visible rectangle of the signature (left out = invisible signature). */
  visible?: { page: number; rect: Rect };
}

export interface SignatureVerifyInfo {
  fieldName: string;
  signerName: string;
  issuer: string;
  serial: string;
  validFrom: string;
  validTo: string;
  signingTime: string;
  reason: string;
  location: string;
  subFilter: string;
  /** Cryptographic integrity of the ByteRange and a signature valid by the public key of the embedded certificate. */
  integrityValid: boolean;
  /** The ByteRange covers the whole file (no data added outside the signature). */
  coversWholeDocument: boolean;
  /** True when the embedded signer certificate is outside its validity dates at verification time. */
  certExpired?: boolean;
  /** Offline verification never consults a CA trust store or OCSP/CRL revocation service. */
  trustVerified?: boolean;
  /** True when the embedded signer certificate's subject matches its issuer. */
  selfSigned?: boolean;
  status: "valid" | "tampered" | "invalid";
  note: string;
}

export type NewFieldKind = "text" | "checkbox" | "combobox" | "signature";

export interface CreateFieldSpec {
  page: number;
  kind: NewFieldKind;
  name: string;
  rect: Rect;
  multiline?: boolean;
  options?: string[];
  defaultValue?: string;
}

export interface OcrOptions {
  dpi?: number;
  langs?: string;
  quality?: "fast" | "best";
  cleanup?: boolean;
}
