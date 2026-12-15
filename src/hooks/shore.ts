/**
 * The island's shoreline, for the offshore size limit (LAWS/natural/building.md):
 * where the ground meets the sea (height 0), as a list of points, and the flat
 * distance from a thing's footprint to the nearest of them.
 *
 * The shoreline is traced once, on first use, from the same ground the server
 * checks against (`groundHeight`): the terrain patch is sampled every metre and
 * every grid edge whose ends lie on either side of the sea gives one shoreline
 * point, placed where the height crosses 0 along that edge. Tracing costs about
 * 80,000 height samples (tens of milliseconds) once per server process; each
 * check after that is one pass over the shoreline points (about two thousand).
 * All land lies well inside the patch (tests/offshore.test.ts checks this).
 */
import { TERRAIN_HALF_SIZE, groundHeight } from "./terrain";

/** Spacing of the samples the shoreline is traced from, metres. */
const STEP = 1;

let traced: Float64Array | null = null;

/** Shoreline points as [x0, z0, x1, z1, ...], world metres. */
export function shorelinePoints(): Float64Array {
  if (traced) return traced;
  const n = Math.round((2 * TERRAIN_HALF_SIZE) / STEP) + 1;
  const at = (i: number) => -TERRAIN_HALF_SIZE + i * STEP;
  const h = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) h[i * n + k] = groundHeight(at(i), at(k));
  const out: number[] = [];
  const edge = (xa: number, za: number, ha: number, xb: number, zb: number, hb: number) => {
    if (ha >= 0 === hb >= 0) return;
    const t = ha / (ha - hb);
    out.push(xa + (xb - xa) * t, za + (zb - za) * t);
  };
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      const here = h[i * n + k]!;
      if (i + 1 < n) edge(at(i), at(k), here, at(i + 1), at(k), h[(i + 1) * n + k]!);
      if (k + 1 < n) edge(at(i), at(k), here, at(i), at(k + 1), h[i * n + k + 1]!);
    }
  }
  traced = Float64Array.from(out);
  return traced;
}

/** Flat distance, metres, from the box [minX, maxX] x [minZ, maxZ] to the nearest shoreline point (0 if one lies inside it). */
export function distanceToShore(minX: number, minZ: number, maxX: number, maxZ: number): number {
  const pts = shorelinePoints();
  let best = Infinity;
  for (let j = 0; j < pts.length; j += 2) {
    const x = pts[j]!;
    const z = pts[j + 1]!;
    const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
    const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * Whether a footprint stands offshore: all of it over the sea, and its nearest
 * point at least `minDistance` metres from the shoreline, measured flat. A box
 * with no shoreline point in it is all sea or all land, so one sample of the
 * ground at its middle tells which.
 */
export function isOffshore(minX: number, minZ: number, maxX: number, maxZ: number, minDistance: number): boolean {
  if (![minX, minZ, maxX, maxZ, minDistance].every(Number.isFinite)) return false;
  if (!(groundHeight((minX + maxX) / 2, (minZ + maxZ) / 2) < 0)) return false;
  return distanceToShore(minX, minZ, maxX, maxZ) >= minDistance;
}
