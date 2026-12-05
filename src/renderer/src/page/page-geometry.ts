import type { Point, Quad, Rect } from "../api.ts";

// ---------- geometry ----------
export function qbox(q: Quad): Rect {
  const xs = [q[0], q[2], q[4], q[6]],
    ys = [q[1], q[3], q[5], q[7]];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
export const norm = (a: Point, b: Point): Rect => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[0], b[0]),
  Math.max(a[1], b[1]),
];
export const inside = (p: Point, r: Rect) =>
  p[0] >= r[0] - 2 && p[0] <= r[2] + 2 && p[1] >= r[1] - 2 && p[1] <= r[3] + 2;
export const area = (r: Rect) => (r[2] - r[0]) * (r[3] - r[1]);
export const rgbCss = (c: number[]) =>
  `rgb(${c
    .slice(0, 3)
    .map((v) => Math.round(v * 255))
    .join(",")})`;
