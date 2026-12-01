import type { Dispatch, RefObject, SetStateAction } from "react";
import type { AnnotInfo, PageInfo, Point, Quad, Rect, TextBlock, TextLine } from "../api.ts";
import type { RGB, Tool, useApp } from "../state.tsx";
import type { PlacingTools } from "./placing-tools.ts";

export type App = ReturnType<typeof useApp>;

export const TEXT_TOOLS: Tool[] = ["select", "highlight", "underline", "strikeout", "edittext"];
export const DRAG_TOOLS: Tool[] = [
  "freetext",
  "rect",
  "ellipse",
  "line",
  "arrow",
  "redact",
  "overlayimg",
  "measure",
  "link",
  "addfield",
];

export interface FlatChar {
  c: string;
  quad: Quad;
  line: TextLine;
}
export interface EditingState {
  block: TextBlock | null;
  origin: Point;
  area: Rect;
  areas?: Rect[];
  text: string;
  initialText: string;
  font: string;
  origBold: boolean;
  origItalic: boolean;
  size: number;
  bold: boolean;
  italic: boolean;
  color: RGB;
  align: "left" | "center" | "right";
  erase: boolean;
  lineHeight: number;
  maxWidth: number;
  origMaxWidth: number;
  freeWidth: number;
  manualWidth: boolean;
  boxHeight?: number;
}

/** The state of one page, and the parts of the page view that the pointer tools act on. */
export interface PointerTargets {
  app: App;
  index: number;
  info: PageInfo;
  toPt: (e: { clientX: number; clientY: number }) => Point;
  overlay: RefObject<HTMLDivElement | null>;
  blocks: TextBlock[] | null;
  annots: AnnotInfo[];
  sel: [number, number] | null;
  setSel: Dispatch<SetStateAction<[number, number] | null>>;
  nearest: (p: Point) => number;
  charsIn: (s: [number, number]) => FlatChar[];
  markSelection: (kind: "Highlight" | "Underline" | "StrikeOut", color: RGB, chars?: FlatChar[]) => Promise<void>;
  editing: EditingState | null;
  setEditing: Dispatch<SetStateAction<EditingState | null>>;
  freeText: { rect: Rect; text: string } | null;
  setFreeText: Dispatch<SetStateAction<{ rect: Rect; text: string } | null>>;
  setSelAnnot: Dispatch<SetStateAction<number | null>>;
  setMeasured: Dispatch<SetStateAction<{ a: Point; b: Point } | null>>;
  placing: PlacingTools;
}
