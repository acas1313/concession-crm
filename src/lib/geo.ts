/** Distance from home base and the territory that follows from it. */

export interface Point {
  lat: number;
  lng: number;
}

export function milesBetween(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

const REGIONAL_STATES = new Set(["NJ", "NY", "PA", "CT"]);
const EXTENDED_STATES = new Set(["DE", "MD", "MA", "RI"]);

/**
 * Florida is a target market of its own: any Florida lead is "florida", whatever the distance.
 * Otherwise local is within 50 miles. Beyond that, distance decides when coordinates are
 * known; otherwise the state does. Nothing known = null, never a guess.
 */
export function territoryFor(miles: number | null, state: string | null): string | null {
  if (state === "FL") return "florida";
  if (miles !== null) {
    if (miles <= 50) return "local";
    if (miles <= 125) return "regional";
    if (miles <= 300) return "extended";
    return "national";
  }
  if (!state) return null;
  if (REGIONAL_STATES.has(state)) return "regional";
  if (EXTENDED_STATES.has(state)) return "extended";
  return "national";
}
