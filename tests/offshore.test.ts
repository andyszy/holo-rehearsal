// @vitest-environment node
/**
 * Offshore things and sites may be larger (LAWS/natural/building.md:
 * max_offshore_object_size_meters, max_offshore_site_radius_meters).
 */
import { describe, expect, test } from "vitest";

import { api, internal } from "../convex/_generated/api";
import { LAW } from "../convex/law";
import { starterGraph } from "../src/hooks/materials";
import { type MeasuredMesh, type Site, checkPlacements } from "../src/hooks/placement";
import type { HookCall, Vec3 } from "../src/hooks/plan";
import { distanceToShore, isOffshore, shorelinePoints } from "../src/hooks/shore";
import { siteRadiusLimit } from "../src/hooks/sites";
import { TERRAIN_HALF_SIZE, groundHeight } from "../src/hooks/terrain";
import { world } from "./setup";

const law = LAW.natural.building;
const near = law.offshoreMinDistanceMeters;

/** A hull `length` m long (east-west), `beam` m wide and 20 m tall, its base at the origin. */
const hull = (length: number, beam = 12): MeasuredMesh => ({
  triangles: 100,
  bytes: 4000,
  min: [-length / 2, 0, -beam / 2],
  max: [length / 2, 20, beam / 2],
  slots: ["a"],
});

/** Place a hull at (x, z) from a site there of `radius`, by default the largest the law allows at that place. */
function placeAt(length: number, x: number, z: number, y = -5, opts: { beam?: number; radius?: number } = {}) {
  const call: HookCall = { hook: "object.place", name: "ship", mesh: "k", materials: { a: "m" }, position: [x, y, z] as Vec3 };
  const site: Site = { x, z, radius: opts.radius ?? siteRadiusLimit(law, { x, z }).maxRadiusMeters };
  return checkPlacements({
    calls: [call],
    meshes: new Map([["k", hull(length, opts.beam)]]),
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
const SEA: [number, number] = [0, 250];
/** On land, near the summit. */
const LAND: [number, number] = [0, 0];

/** The z (south of the island, x = 0) where a hull `length` long first counts as offshore. */
function firstOffshoreZ(length: number): number {
  for (let z = 60; z < 300; z += 0.5) if (isOffshore(-length / 2, z - 6, length / 2, z + 6, near)) return z;
  throw new Error("no offshore water found");
}
/** The z (south of the island, x = 0) whose distance to the shoreline is about `d` metres, over the sea. */
function zAtShoreDistance(d: number): number {
  for (let z = 0; z < 300; z += 0.25) if (groundHeight(0, z) < 0 && distanceToShore(0, z, 0, z) >= d) return z;
  throw new Error("no such water");
}

describe("the offshore size limit", () => {
  test("the law carries the numbers", () => {
    expect(law.maxOffshoreObjectSizeMeters).toBe(120);
    expect(law.offshoreMinDistanceMeters).toBe(60);
    expect(law.maxObjectSizeMeters).toBe(40);
    expect(law.maxSiteRadiusMeters).toBe(30);
    expect(law.maxOffshoreSiteRadiusMeters).toBe(85);
    // An offshore site holds any footprint the offshore size limit allows, set in its middle: half the diagonal of 120 m by 120 m.
    expect(law.maxOffshoreSiteRadiusMeters).toBeGreaterThanOrEqual(Math.hypot(law.maxOffshoreObjectSizeMeters, law.maxOffshoreObjectSizeMeters) / 2);
  });

  test("the places the tests use are what they claim", () => {
    expect(groundHeight(...SEA)).toBeLessThan(0);
    expect(distanceToShore(SEA[0], SEA[1], SEA[0], SEA[1])).toBeGreaterThan(law.maxOffshoreSiteRadiusMeters + near);
    expect(Math.hypot(...SEA) + law.maxOffshoreSiteRadiusMeters).toBeLessThanOrEqual(LAW.natural.movement.worldRadiusMeters);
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

  test("a 120 m ship in an offshore site of the largest radius the law allows there passes placement", () => {
    expect(siteRadiusLimit(law, { x: SEA[0], z: SEA[1] }).maxRadiusMeters).toBe(85);
    expect(placeAt(120, ...SEA)).toEqual([]);
    // A thing 120 m across both ways, as wide as the law allows, fits too.
    expect(placeAt(120, ...SEA, -5, { beam: 120 })).toEqual([]);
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

describe("the offshore site limit (src/hooks/sites.ts)", () => {
  test("an 85 m site far offshore is allowed, an 86 m one is not", () => {
    const limit = siteRadiusLimit(law, { x: SEA[0], z: SEA[1] });
    expect(limit.maxRadiusMeters).toBe(85);
    expect(limit.words).toContain("at most 85 m offshore");
    expect(limit.law).toContain("max_offshore_site_radius_meters");
  });

  test("a site whose circle would come within 60 m of the shoreline at a larger radius is held to 30 m", () => {
    // Its middle 80 m from the shoreline: a 60 m circle would reach within 20 m of it.
    const z = zAtShoreDistance(80);
    const limit = siteRadiusLimit(law, { x: 0, z });
    expect(limit.maxRadiusMeters).toBe(30);
    expect(limit.words).toContain("at most 30 m");
    expect(limit.words).toContain("may have a radius of up to 85 m");
  });

  test("between the two, the limit is the largest circle still 60 m from the shoreline", () => {
    const z = zAtShoreDistance(110);
    const d = distanceToShore(0, z, 0, z);
    const limit = siteRadiusLimit(law, { x: 0, z });
    expect(limit.maxRadiusMeters).toBeCloseTo(d - near, 6);
    expect(limit.maxRadiusMeters).toBeGreaterThan(30);
    expect(limit.maxRadiusMeters).toBeLessThan(85);
    expect(limit.words).toContain("at least 60 m from the shoreline");
  });

  test("a site on land is held to 30 m, and its words name both limits", () => {
    const limit = siteRadiusLimit(law, { x: LAND[0], z: LAND[1] });
    expect(limit.maxRadiusMeters).toBe(30);
    expect(limit.words).toContain("at most 30 m");
    expect(limit.words).toContain("up to 85 m");
    expect(limit.law).toContain("max_site_radius_meters");
  });
});

describe("claiming a site through the server (convex/sites.ts asks the hook)", () => {
  /** andy, the founding citizen, with an agent key; then a site claimed with it. */
  async function claimAt(x: number, z: number, radius: number): Promise<string> {
    const t = world();
    const { code } = await t.mutation(internal.claim.mint, {});
    const result = await t.mutation(api.claim.claim, { code });
    if (result.status !== "complete") throw new Error("claim failed");
    const citizen = (await t.run((ctx) => ctx.db.query("citizens").first()))!._id;
    const key = await t.mutation(internal.agents.mintFor, { citizenName: "andy", name: "laptop" });
    try {
      await t.mutation(internal.sites.claim, { citizen, key: key.id, x, z, radius, title: "A ship", etaMinutes: 10 });
      return "ok";
    } catch (e) {
      return String((e as { data?: unknown }).data ? JSON.stringify((e as { data: unknown }).data) : e);
    }
  }

  test("an 85 m site far offshore is claimed; an 86 m one is refused", async () => {
    expect(await claimAt(...SEA, 85)).toBe("ok");
    const refused = await claimAt(...SEA, 86);
    expect(refused).toContain("SITE_TOO_BIG");
    expect(refused).toContain("at most 85 m offshore");
  });

  test("a 120 m ship is checked whole from an 85 m offshore site: recipe, site, size and every other limit", async () => {
    const t = world();
    const { code } = await t.mutation(internal.claim.mint, {});
    const result = await t.mutation(api.claim.claim, { code });
    if (result.status !== "complete") throw new Error("claim failed");
    const citizen = (await t.run((ctx) => ctx.db.query("citizens").first()))!._id;
    const key = await t.mutation(internal.agents.mintFor, { citizenName: "andy", name: "laptop" });
    await t.mutation(internal.sites.claim, { citizen, key: key.id, x: SEA[0], z: SEA[1], radius: 85, title: "A ship", etaMinutes: 10 });
    const plan = {
      calls: [
        { hook: "mesh.fromRecipe", id: "hull", language: "sculta", source: 'a = box(120, 20, 30) | mat("steel")' },
        { hook: "material.use", id: "m", starter: "rock" },
        { hook: "object.place", name: "Ship", mesh: "hull", materials: { steel: "m" }, position: [SEA[0], 5, SEA[1]], rotation: [0, 0.6, 0] },
      ],
    };
    const run = await t.action(internal.buildNode.run, { citizen, key: key.id, keyName: "laptop", plan, mode: "check" });
    expect(run.ok ? [] : run.refusals).toEqual([]);
    expect(run.ok).toBe(true);
  });

  test("a 31 m site on land is refused, naming both limits", async () => {
    const refused = await claimAt(20, -20, 31);
    expect(groundHeight(20, -20)).toBeGreaterThan(0);
    expect(refused).toContain("SITE_TOO_BIG");
    expect(refused).toContain("at most 30 m");
    expect(refused).toContain("up to 85 m");
  });

  test("a 60 m site that would reach within 60 m of the shoreline is refused, held to 30 m", async () => {
    const refused = await claimAt(0, zAtShoreDistance(80), 60);
    expect(refused).toContain("SITE_TOO_BIG");
    expect(refused).toContain("at most 30 m");
  });
});
