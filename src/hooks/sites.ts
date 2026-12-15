/**
 * How large a citizen's construction site may be (LAWS/natural/building.md).
 * The server asks this hook when a site is claimed (convex/sites.ts), so the
 * rule lives where a bill can reach it: a change to the rule is a change to
 * the law's text and to this function, and nothing else.
 *
 * A site whose circle stands offshore (all of it over the sea, and at least
 * the law's offshore distance from the shoreline, measured flat) may be larger
 * than one on land. The server asks with the site's middle only, so the limit
 * here is the largest radius whose circle would still be offshore: with its
 * middle over the sea and D metres from the shoreline, a circle of radius r is
 * offshore when D >= r + the offshore distance. Below the ordinary limit every
 * site is allowed anyway.
 */
import type { BuildingLaw } from "../law/types";
import { lawKey } from "./plan";
import { distanceToShore } from "./shore";
import { groundHeight } from "./terrain";

/** The largest radius the law allows a citizen's site at this place, and the words and law a refusal cites. */
export interface SiteLimit {
  maxRadiusMeters: number;
  /** What a refusal says, without its citation. */
  words: string;
  /** The law the limit comes from, as a refusal cites it. */
  law: string;
}

const m = (n: number) => `${Math.floor(n * 10) / 10} m`;

/** The limit for a citizen's site centred at (x, z). */
export function siteRadiusLimit(law: BuildingLaw, site: { x: number; z: number }): SiteLimit {
  const land = law.maxSiteRadiusMeters;
  const sea = law.maxOffshoreSiteRadiusMeters;
  const gap = law.offshoreMinDistanceMeters;
  const atSea = Number.isFinite(site.x) && Number.isFinite(site.z) && groundHeight(site.x, site.z) < 0;
  const shore = atSea ? distanceToShore(site.x, site.z, site.x, site.z) : 0;
  const offshoreRoom = Math.min(sea, shore - gap);
  if (atSea && offshoreRoom >= sea) {
    return {
      maxRadiusMeters: sea,
      words: `A site's radius is more than 0 and at most ${sea} m offshore`,
      law: lawKey("max_offshore_site_radius_meters"),
    };
  }
  if (atSea && offshoreRoom > land) {
    return {
      maxRadiusMeters: offshoreRoom,
      words:
        `Here a site's radius is more than 0 and at most ${m(offshoreRoom)}: its middle is ${m(shore)} from the shoreline, ` +
        `and a site larger than ${land} m must stand offshore, all of its circle over the sea and at least ${gap} m from the shoreline (up to ${sea} m radius)`,
      law: lawKey("max_offshore_site_radius_meters"),
    };
  }
  return {
    maxRadiusMeters: land,
    words: `A site's radius is more than 0 and at most ${land} m. A site standing offshore, all of its circle over the sea and at least ${gap} m from the shoreline, may have a radius of up to ${sea} m`,
    law: lawKey("max_site_radius_meters"),
  };
}
