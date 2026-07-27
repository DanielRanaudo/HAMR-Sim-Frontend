// Pure 2D geometry helpers: quaternion→yaw and 2D affine transforms.
// No ROS or React imports — safe to unit-test / reuse anywhere.

import type { OccGrid, Transform2D } from "./types";

export function quatToYaw(q: { x: number; y: number; z: number; w: number }): number {
  return Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
}

export function yawToQuat(yaw: number) {
  return { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) };
}

// ── 2D affine transform, SVG matrix(a b c d e f) convention ──────────────────
//   x' = a*x + c*y + e
//   y' = b*x + d*y + f
export interface Affine {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** Compose two transforms: result applies N first, then M (M∘N). */
export function mul(m: Affine, n: Affine): Affine {
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  };
}

export function apply(m: Affine, x: number, y: number): { x: number; y: number } {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}

export function invert(m: Affine): Affine {
  const det = m.a * m.d - m.b * m.c;
  if (Math.abs(det) < 1e-12) return IDENTITY;
  const inv = 1 / det;
  return {
    a: m.d * inv,
    b: -m.b * inv,
    c: -m.c * inv,
    d: m.a * inv,
    e: (m.c * m.f - m.d * m.e) * inv,
    f: (m.b * m.e - m.a * m.f) * inv,
  };
}

export function toMatrixString(m: Affine): string {
  return `matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})`;
}

// ── frame builders ───────────────────────────────────────────────────────────

/** grid pixel (col,row) → map coordinates (metres in the grid's frame). */
export function gridToMap(grid: OccGrid): Affine {
  const { resolution: r, origin } = grid;
  const c = Math.cos(origin.yaw);
  const s = Math.sin(origin.yaw);
  return { a: r * c, b: r * s, c: -r * s, d: r * c, e: origin.x, f: origin.y };
}

/**
 * map coords → odom coords, given the published map→odom transform `t`
 * (stored as the pose of the odom frame expressed in map).
 * i.e. p_map = R(t.yaw)·p_odom + (t.x,t.y); we return the inverse.
 */
export function mapToOdom(t: Transform2D): Affine {
  const c = Math.cos(t.yaw);
  const s = Math.sin(t.yaw);
  // p_odom = R(-yaw)·(p_map - t)
  return {
    a: c,
    b: -s,
    c: s,
    d: c,
    e: -(c * t.x + s * t.y),
    f: s * t.x - c * t.y,
  };
}

/** odom coords → map coords (forward direction of the stored transform). */
export function odomToMap(t: Transform2D): Affine {
  const c = Math.cos(t.yaw);
  const s = Math.sin(t.yaw);
  return { a: c, b: s, c: -s, d: c, e: t.x, f: t.y };
}

/** odom coords → screen pixels, matching MapCanvas' own per-point transform. */
export function odomToScreen(scale: number, panX: number, panY: number, cx: number, cy: number): Affine {
  return { a: scale, b: 0, c: 0, d: -scale, e: cx - panX * scale, f: cy + panY * scale };
}

/**
 * Local coords of an <image> (u ∈ [0,sizeX] left→right, v ∈ [0,sizeY] top→bottom)
 * → world/odom metres, for a terrain image centred at (cx,cy) spanning sizeX×sizeY.
 */
export function imageRectToWorld(cx: number, cy: number, sizeX: number, sizeY: number): Affine {
  return { a: 1, b: 0, c: 0, d: -1, e: cx - sizeX / 2, f: cy + sizeY / 2 };
}

// ── occupancy lookup ─────────────────────────────────────────────────────────

/** value at an odom-frame point, or -1 (unknown/out-of-bounds). */
export function occupancyAt(
  grid: OccGrid,
  odomToMapT: Affine,
  invGridToMap: Affine,
  ox: number,
  oy: number,
): number {
  const m = apply(odomToMapT, ox, oy);
  const p = apply(invGridToMap, m.x, m.y);
  const col = Math.floor(p.x);
  const row = Math.floor(p.y);
  if (col < 0 || row < 0 || col >= grid.width || row >= grid.height) return -1;
  return grid.data[row * grid.width + col];
}
