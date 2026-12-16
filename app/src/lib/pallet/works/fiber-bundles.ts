import { raisedCable } from '../../factory/floor-cable';
import type { FiberRun } from '../fiber';
import { fiberShade } from '../fiber-material';
import type { Point } from '../../game/polyline';
import { groundOffset, halfTile } from './workshop-camera';

export { fiberColors } from '../fiber-material';

interface Sleeve {
	readonly start: Point;
	readonly end: Point;
	readonly colors: string[];
	readonly members: number[];
}

/** A shared run is a stretch of the same deck axis. A crossing, even
 * exactly on a grid point, has no shared edge. Normalize left to right
 * so the colors and suspension stay put when a fiber runs backwards. */
function fiberBundles(runs: readonly Point[][], jackets: readonly (string | undefined)[], ids?: readonly number[]) {
	const rows = new Map<number, Map<number, number[]>>();
	const order = runs.map((_, k) => k);
	if (ids) order.sort((a, b) => ids[a] - ids[b]);
	for (const k of order) {
		const path = runs[k];
		if (!jackets[k]) continue; // A cut, fault or a preview needs its own plane.
		for (let i = 1; i < path.length; i++) {
			const a = path[i - 1], b = path[i];
			const left = a.x < b.x ? a : b, right = left === a ? b : a;
			const rise = right.y > left.y ? halfTile.y : -halfTile.y;
			if ((right.x - left.x) % halfTile.x || (right.x - left.x) * rise !== (right.y - left.y) * halfTile.x) continue;
			const id = (left.y * halfTile.x - left.x * rise) * 2 + Number(rise > 0);
			let row = rows.get(id);
			if (!row) rows.set(id, row = new Map());
			for (let x = left.x; x < right.x; x += halfTile.x) {
				const members = row.get(x);
				if (!members) row.set(x, [k]);
				else if (members.at(-1) !== k) members.push(k);
			}
		}
	}
	const sleeves: Sleeve[] = [];
	for (const [id, row] of rows) {
		const rise = id % 2 ? halfTile.y : -halfTile.y;
		const at = (x: number) => ({ x, y: (Math.floor(id / 2) + rise * x) / halfTile.x });
		let last: Sleeve | undefined;
		for (const x of [...row.keys()].sort((a, b) => a - b)) {
			const members = row.get(x)!;
			if (members.length < 2) continue;
			if (last?.end.x === x && last.members.length === members.length &&
				members.every((k, i) => last!.members[i] === k)) {
				last.end.x += halfTile.x;
				last.end.y += rise;
			} else {
				const colors = members.map(k => jackets[k]!);
				last = { start: at(x), end: at(x + halfTile.x), members, colors };
				sleeves.push(last);
			}
		}
	}
	return sleeves;
}

// One centerline for the entire loom. A short neck at each end keeps
// individual elbows and jacks on the original cable sheet. Long stretches
// use its exact suspension curve, including the dip between supports.
function stripe({ start, end, members, colors }: Sleeve, joinLeft: boolean, joinRight: boolean) {
	const count = members.length;
	const pitch = count <= 3 ? 4 : count === 4 ? 3 : 2;
	const width = end.x - start.x;
	const rise = (end.y - start.y) / width;
	const left = joinLeft ? start : { x: start.x + 3, y: start.y + 3 * rise };
	const right = joinRight ? end : { x: end.x - 3, y: end.y - 3 * rise };
	const curve = raisedCable([left, right]).pts;
	const neck = Math.min(4, (right.x - left.x) / 2);
	const columns: number[] = [];
	const lanes = members.map((): Point[] => []);
	const toCollar = (x: number) => Math.min(joinLeft ? width : x - left.x, joinRight ? width : right.x - x);
	let i = 1;
	for (let x = left.x; x <= right.x; x++) {
		while (curve[i].x < x) i++;
		const a = curve[i - 1], b = curve[i];
		// Ease a continuing bundle around an elbow without narrowing it
		// back to a single strand. Both sides share the same tangent.
		const bevel = (n: number) => Math.max(0, 6 - n) ** 2 / 12;
		const bend = (joinLeft ? bevel(x - left.x) : 0) - (joinRight ? bevel(right.x - x) : 0);
		const y = Math.round(a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x) + rise * bend);
		columns.push(y);
		const flare = Math.min(1, toCollar(x) / neck);
		if (x === right.x || (x - left.x) % 3 === 0)
			for (let k = 0; k < count; k++)
				lanes[k].push({ x, y: y + Math.round((k - (count - 1) / 2) * pitch * flare) });
	}
	// Compact the enamel and shadow to two pixels on a full loom so
	// even adjacent crowded half-tile aisles keep separate silhouettes.
	const faces = colors.map(color => fiberShade(color, 0.82));
	const sides = colors.map(color => fiberShade(color, pitch === 2 ? 0.4 : 0.56));
	function paint(c: CanvasRenderingContext2D) {
		const top = -(count - 1) * pitch / 2;
		for (let j = 0; j < columns.length; j++) {
			const x = left.x + j, y = columns[j];
			const distance = toCollar(x);
			const flare = Math.min(1, distance / neck);
			const first = Math.round(flare * top), last = Math.round(-flare * top);
			c.fillStyle = '#121b25';
			c.fillRect(x, y + first - 2, 1, last - first + pitch + 2);
			if (distance < 2) {
				c.fillStyle = distance ? '#53626a' : '#a2afaf';
				c.fillRect(x, y + first - 1, 1, last - first + pitch);
				continue;
			}
			for (let k = 0; k < count; k++) {
				const row = y + Math.round(flare * (top + pitch * k));
				c.fillStyle = faces[k];
				c.fillRect(x, row, 1, 1);
				c.fillStyle = sides[k];
				c.fillRect(x, row + 1, 1, Math.max(1, pitch - 2));
			}
		}
	}
	return { start, end, left, right, lanes, members, paint };
}

type Stripe = ReturnType<typeof stripe>;

// Retain each unshared stretch as native hardware. Only the light follows
// that fiber's lane in the common sleeve. A reversed hop sees the same lane.
function thread(path: Point[], k: number, sleeves: Stripe[]): FiberRun {
	const leads: Point[][] = [];
	const pts: Point[] = [];
	let lead = [path[0]];
	function finish() {
		if (lead.every(p => p.x === lead[0].x && p.y === lead[0].y)) return;
		const part = raisedCable(lead);
		leads.push(part.mounts);
		pts.push(...part.pts);
	}
	for (let i = 1; i < path.length; i++) {
		const a = path[i - 1], b = path[i];
		const sign = Math.sign(b.x - a.x);
		const contains = (p: Point) => (p.x - a.x) * (p.x - b.x) <= 0 &&
			(p.x - a.x) * (b.y - a.y) === (p.y - a.y) * (b.x - a.x);
		const parts = sleeves.filter(s => contains(s.start) && contains(s.end));
		parts.sort((s, t) => sign * (s.start.x - t.start.x));
		for (const part of parts) {
			lead.push(sign > 0 ? part.left : part.right);
			finish();
			const lane = part.lanes[part.members.indexOf(k)];
			pts.push(...(sign > 0 ? lane : lane.slice().reverse()));
			lead = [sign > 0 ? part.right : part.left];
		}
		lead.push(b);
	}
	finish();
	return { mounts: raisedCable(path).mounts, leads, pts };
}

/** Computed only on a wiring edit. A missing jacket reserves an independent
 * fault or construction plane. Equal-colored fibers still own distinct slots. */
export function planFibers(runs: Point[][], jackets: readonly (string | undefined)[], ids?: readonly number[]) {
	const common = fiberBundles(runs, jackets, ids);
	const key = (p: Point, s: Sleeve) => [p.x, p.y, ...s.members].join();
	const starts = new Set(common.map(s => key(s.start, s)));
	const ends = new Set(common.map(s => key(s.end, s)));
	const sleeves = common.map(s => stripe(s, ends.has(key(s.start, s)), starts.has(key(s.end, s))));
	const parts = runs.map((): Stripe[] => []);
	for (const sleeve of sleeves)
		for (const k of sleeve.members) parts[k].push(sleeve);
	const paths = runs.map((path, k) => parts[k].length ? thread(path, k, parts[k]) : path);
	return {
		paths,
		paint(c: CanvasRenderingContext2D, _images: Record<string, HTMLImageElement>, owner?: number) {
			for (const sleeve of sleeves) {
				const first = sleeve.members[0];
				if (owner === undefined || owner === (ids?.[first] ?? first)) sleeve.paint(c);
			}
		},
	};
}

interface Branch {
	readonly index: number;
	readonly label: string;
	readonly samples: readonly Point[];
}

/** Locate the scissors on an exposed section of each branch. Short runs get
 * first pick. This is calculated on entering Remove, never during playback. */
export function cutSites(branches: Branch[], positions: readonly Point[], switches: readonly Point[]) {
	const placed: Point[] = [];
	return branches.sort((a, b) => a.samples.length - b.samples.length || a.index - b.index)
		.map(({ index, label, samples }) => {
			const middle = Math.floor(samples.length / 2);
			let best = -Infinity, point = samples[middle];
			const margin = Math.min(18, middle);
			for (let n = margin; n < samples.length - margin; n += 6) {
				const p = samples[n];
				let score = 1 - Math.abs(n - middle) / samples.length;
				for (const q of positions) {
					const dx = Math.abs(p.x - q.x), dy = p.y - q.y;
					if (dx < 64 && dy > 32 && dy < 104) score -= 2;
					if (dx < 76 && dy > -112 && dy < 26 - dx / 2) score -= 4;
				}
				for (const q of switches)
					if (Math.abs(p.x - q.x) < 40 && Math.abs(p.y - q.y + groundOffset + 9) < 36) score -= 8;
				for (const q of placed) {
					const span = Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));
					if (span < 48) score -= (48 - span) / 4;
				}
				if (score > best) {
					best = score;
					point = p;
				}
			}
			placed.push(point);
			return { index, label, point };
		})
		// Resizing can change which run is shortest. Keep each focused cut
		// button on the same socket when the handle positions are redrawn.
		.sort((a, b) => a.index - b.index || a.label.localeCompare(b.label));
}
