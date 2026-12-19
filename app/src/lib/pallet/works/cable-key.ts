/** Physical contacts per tile. This only sets the packing of the artwork. */
export const fiberPitchLimit = 6;
// A two-tile panel has three contacts per wall and one uplink.
export const fabricBranches = 4 * 3 - 1;

/** A physical fiber has the same key in both directions. Keep the short
 * identifiers for single-digit pads. Larger endpoints own disjoint ranges
 * starting at n², so 0–12 and 1–2 can coexist on the same floor. */
export function cableKey(a: number, b: number) {
	const low = Math.min(a, b), high = Math.max(a, b);
	return high < 10 ? 10 * low + high : high * high + low;
}
