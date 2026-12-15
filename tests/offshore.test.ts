// @vitest-environment node
/** Offshore things may be larger (LAWS/natural/building.md#max_offshore_object_size_meters). */
import { describe, expect, test } from "vitest";

import { LAW } from "../convex/law";
import { starterGraph } from "../src/hooks/materials";
import { type MeasuredMesh, type Site, checkPlacements } from "../src/hooks/placement";
import type { HookCall, Vec3 } from "../src/hooks/plan";
import { distanceToShore, isOffshore, shorelinePoints } from "../src/hooks/shore";
import { TERRAIN_HALF_SIZE, groundHeight } from "../src/hooks/terrain";

const law = LAW.natural.building;
const near = law.offshoreMinDistanceMeters;

/** A hull `length` m long (east-west), 12 m wide and 20 m tall, its base at the origin. */
const hull = (length: number): MeasuredMesh => ({
  triangles: 100,
  bytes: 4000,
  min: [-length / 2, 0, -6],
  max: [length / 2, 20, 6],
  slots: ["a"],
});

function placeAt(length: number, x: number, z: number, y = -5) {
  const call: HookCall = { hook: "object.place", name: "ship", mesh: "k", materials: { a: "m" }, position: [x, y, z] as Vec3 };
  const site: Site = { x, z, radius: length };
  return checkPlacements({
    calls: [call],
    meshes: new Map([["k", hull(length)]]),
    materials: new Map([["m", starterGraph("rock")]]),
    authorName: "andy",
    site,
    requireSite: true,
    protectedThings: LAW.civil.protected,
    existing: new Map(),
    handlesTaken: new Set(),
    worldRadius: LAW.natural.movement.worldRadiusMeters,
    law,
  }).refusals;
}
const tooBig = (refusals: { code: string; message: string }[]) => refusals.filter((r) => r.code === "TOO_BIG");

/** Out at sea, south of the island, far from any shore. */
const SEA: [number, number] = [0, 200];
/** On land, near the summit. */
const LAND: [number, number] = [0, 0];

/** The z (south of the island, x = 0) where a hull `length` long first counts as offshore. */
function firstOffshoreZ(length: number): number {
  for (let z = 60; z < 300; z += 0.5) if (isOffshore(-length / 2, z - 6, length / 2, z + 6, near)) return z;
  throw new Error("no offshore water found");
}

describe("the offshore size limit", () => {
  test("the law carries the two numbers", () => {
    expect(law.maxOffshoreObjectSizeMeters).toBe(120);
    expect(law.offshoreMinDistanceMeters).toBe(60);
    expect(law.maxObjectSizeMeters).toBe(40);
  });

  test("the places the tests use are what they claim", () => {
    expect(groundHeight(...SEA)).toBeLessThan(0);
    expect(distanceToShore(SEA[0] - 61, SEA[1] - 6, SEA[0] + 61, SEA[1] + 6)).toBeGreaterThan(near);
    expect(groundHeight(...LAND)).toBeGreaterThan(0);
  });

  test("all the island's land lies inside the patch the shoreline is traced from", () => {
    expect(shorelinePoints().length).toBeGreaterThan(200);
    for (let a = 0; a < 720; a++) {
      const t = (a / 720) * 2 * Math.PI;
      for (let r = TERRAIN_HALF_SIZE - 2; r <= LAW.natural.movement.worldRadiusMeters; r += 4) {
        expect(groundHeight(r * Math.cos(t), r * Math.sin(t))).toBeLessThan(0);
      }
    }
  });

  test("a 120 m ship offshore passes", () => {
    expect(placeAt(120, ...SEA)).toEqual([]);
  });

  test("a 121 m ship offshore is refused and told the offshore limit", () => {
    const [r] = tooBig(placeAt(121, ...SEA));
    expect(r?.message).toContain("offshore the law allows 120 m");
    expect((r as { law?: string }).law).toContain("max_offshore_object_size_meters");
  });

  test("a 41 m thing on land is refused, told the land limit and that offshore things may be larger", () => {
    const [r] = tooBig(placeAt(41, ...LAND, groundHeight(...LAND)));
    expect(r?.message).toContain("the law allows 40 m");
    expect(r?.message).toContain("at least 60 m from the shoreline, may be up to 120 m");
  });

  test("a 100 m ship within 60 m of the beach, or straddling it, is refused", () => {
    const z0 = firstOffshoreZ(100);
    expect(distanceToShore(-50, z0 - 6, 50, z0 + 6)).toBeGreaterThanOrEqual(near);
    expect(tooBig(placeAt(100, 0, z0 + 1))).toEqual([]);
    // Over water but 15 m too close to the beach.
    expect(groundHeight(0, z0 - 15)).toBeLessThan(0);
    expect(distanceToShore(-50, z0 - 21, 50, z0 - 9)).toBeLessThan(near);
    expect(tooBig(placeAt(100, 0, z0 - 15))[0]?.message).toContain("the law allows 40 m");
    // Straddling the shoreline: its middle on the beach where the ground meets the sea.
    let shoreZ = 0;
    while (groundHeight(0, shoreZ) >= 0) shoreZ += 0.25;
    expect(tooBig(placeAt(100, 0, shoreZ))[0]?.message).toContain("the law allows 40 m");
  });

  test("a 40 m thing still passes anywhere", () => {
    expect(tooBig(placeAt(40, ...SEA))).toEqual([]);
    expect(tooBig(placeAt(40, ...LAND, groundHeight(...LAND)))).toEqual([]);
    expect(tooBig(placeAt(40, 0, firstOffshoreZ(40) - 30))).toEqual([]);
  });
});
