import { cableCurve } from '../../factory/ethernet-jack';
import { raisedCable } from '../../factory/floor-cable';
import type { FiberRun } from '../fiber';
import type { Point } from '../../game/polyline';
import { fiberPitchLimit } from './cable-key';
import { groundOffset, halfTile } from '../../factory/deck-grid';

export { fiberColors } from '../fiber-material';

// The lit jacket, its rubber edge and the dark seam project to seven
// vertical pixels. Only the two pixels of cast shadow may overlap.
export const fiberPitch = halfTile.y;
interface Rail {
	readonly id: number;
	readonly left: number;
	readonly right: number;
	readonly side: number;
	readonly order: number;
	readonly terminal: boolean;
	readonly pitches: number;
	offset: number;
	shared: boolean;
}

interface Bank {
	readonly level: number;
	readonly rails: Rail[];
	readonly above: { bank: Bank; separation: number }[];
	lift: number;
}

// Color collinear intervals, giving each fiber a fixed lane all the way
// between elbows. A through line keeps its place when a neighbor joins or
// leaves. Only reuse a lane if the previous interval has ended.
function pack(row: Rail[], level: number, banks: Bank[]) {
	row.sort((a, b) => a.left - b.left || b.right - a.right || a.id - b.id);
	for (let i = 0; i < row.length;) {
		let end = row[i].right;
		const slots: Rail[][] = [];
		const begin = i;
		while (i < row.length && row[i].left < end) {
			const rail = row[i++];
			const slot = slots.find(s => s.at(-1)!.right <= rail.left);
			if (slot) slot.push(rail);
			else slots.push([rail]);
			end = Math.max(end, rail.right);
		}

		// Branches approaching from opposite sides peel off the nearer
		// edge. Identical leads use stable socket IDs, never color or flow.
		slots.sort(([a], [b]) => a.side - b.side ||
			a.side * ((b.right - b.left) - (a.right - a.left)) || a.order - b.order);
		// A unique wall jack is already on the centerline. Favor the
		// middle slot to avoid a sharp jog immediately beside the wall.
		const wall = slots.findIndex(s => s.some(r => r.terminal));
		if (wall >= 0 && slots.length > 1) {
			const middle = Math.floor(slots.length / 2);
			const [fixed] = slots.splice(wall, 1);
			slots.splice(middle, 0, fixed);
		}
		const bank: Bank = { level, rails: row.slice(begin, i), above: [], lift: 0 };
		banks.push(bank);
		const widths = slots.map(slot => Math.max(...slot.map(r => r.pitches)));
		let edge = -widths.reduce((sum, width) => sum + width, 0) / 2;
		for (const [k, slot] of slots.entries()) {
			for (const rail of slot) {
				rail.shared = slots.length > 1;
				rail.offset = Math.round((edge + widths[k] / 2) * fiberPitch);
			}
			edge += widths[k];
		}
	}
}

// Adjacent half-tile corridors have only two jacket pitches between
// centerlines. If two wide banks meet, spread them apart as intact racks.
// Weight each side equally so neither bank is pushed under a nearby pad.
function separate(banks: Bank[]) {
	banks.sort((a, b) => a.level - b.level);
	for (let k = 0; k < banks.length; k++) {
		const lower = banks[k];
		for (let j = k - 1; j >= 0; j--) {
			const upper = banks[j];
			if (lower.level - upper.level > fiberPitchLimit * fiberPitch) break;
			let separation = -Infinity;
			for (const a of upper.rails) for (const b of lower.rails) {
				if (b.left >= a.right || a.left >= b.right) continue;
				const spacing = (a.pitches + b.pitches) / 2 * fiberPitch;
				separation = Math.max(separation, upper.level + a.offset + spacing - lower.level - b.offset);
			}
			if (separation > -fiberPitch) lower.above.push({ bank: upper, separation });
		}
	}
	const room = (fiberPitchLimit / 2 - 1) * fiberPitch;
	for (let n = 0; n < fiberPitchLimit; n++) {
		let moved = false;
		for (const lower of banks) for (const { bank: upper, separation } of lower.above) {
			const excess = upper.lift - lower.lift + separation;
			if (excess <= 0) continue;
			const up = Math.min(room + upper.lift, Math.max(Math.ceil(excess / 2), excess + lower.lift - room));
			upper.lift -= up;
			lower.lift = Math.min(room, lower.lift + excess - up);
			moved = true;
		}
		if (!moved) break;
	}
	for (const bank of banks) if (bank.lift)
		for (const rail of bank.rails) {
			rail.shared = true;
			rail.offset += bank.lift;
		}
}

function supportedRun(path: Point[], rails: Rail[], plugs: Map<string, number>): FiberRun {
	const mounts = raisedCable(path).mounts;
	const points: Point[] = [];
	// Move each elbow to the intersection of its two parallel offsets.
	// The deck axes project to slopes of ±7/12.
	const corners = mounts.map((p, i) => {
		const a = rails[i - 1]?.offset ?? 0;
		const b = rails[i]?.offset ?? 0;
		if (!i || i === mounts.length - 1) {
			// A shared socket bank in the fiber register has one jack per
			// lane. Installed buildings already have distinct fixed jacks.
			return plugs.get(p.x + ',' + p.y) === 1 ? { ...p } : { x: p.x, y: p.y + a + b };
		}
		const before = mounts[i - 1];
		const sign = Math.sign((p.x - before.x) * (p.y - before.y));
		const dx = Math.round(sign * (b - a) * halfTile.x / (2 * halfTile.y));
		return { x: p.x + dx, y: p.y + Math.round((a + b) / 2) };
	});
	// Leave a native elbow's width on a short return. A neighboring turn
	// that moved in the same direction already provided the clearance.
	for (let i = 1; i < corners.length; i++) {
		const sign = Math.sign(mounts[i].x - mounts[i - 1].x);
		const span = sign * (corners[i].x - corners[i - 1].x);
		if (span >= 6) continue;
		const excess = 6 - span;
		const start = !rails[i - 2] ? 0 : !rails[i] ? excess : Math.floor(excess / 2);
		corners[i - 1].x -= sign * start;
		corners[i].x += sign * (excess - start);
	}
	// A supported run may occupy a noncentral lane beside a wall. Take
	// a short S bend from that jack instead of moving the connector.
	function lead(i: number, next: number) {
		const a = corners[i], b = corners[next];
		const shift = rails[Math.min(i, next)].offset - (a.y - mounts[i].y);
		const span = Math.abs(b.x - a.x);
		if (!shift || span < halfTile.x) return;
		const sign = Math.sign(b.x - a.x);
		const rise = Math.sign((mounts[next].y - mounts[i].y) * sign);
		const step = Math.round(-shift * rise * halfTile.x / (2 * halfTile.y));
		const reach = halfTile.x - Math.min(0, step * sign);
		const n = Math.min(reach, Math.floor((span - step * sign) / 2));
		if (n <= 0 || n + step * sign <= 0) return;
		const from = { x: a.x + sign * n, y: a.y + Math.round(sign * n * rise * halfTile.y / halfTile.x) };
		const to = { x: from.x + step, y: from.y + Math.round(shift / 2) };
		if (!i) points.push(from, to);
		else points.push(to, from);
	}
	const last = corners.length - 1;
	points.push(corners[0]);
	lead(0, 1);
	for (let i = 1; i < last; i++) points.push(corners[i]);
	lead(last, last - 1);
	points.push(corners[last]);
	return { mounts: points, pts: cableCurve(points) };
}

/** Plan once per wiring edit. Crossings use different axes. Reserve
 * the lane through recoloring, preview and a timed break. Only
 * unassigned routes without a jacket sit outside the rack. */
export function planFibers(runs: Point[][], jackets: readonly (string | undefined)[], ids?: readonly number[], widths?: readonly number[]) {
	const rows = new Map<number, Rail[]>();
	const plugs = new Map<string, number>();
	for (const [k, path] of runs.entries()) {
		if (!jackets[k] || path.length < 2) continue;
		const mounts = raisedCable(path).mounts;
		for (const p of [mounts[0], mounts.at(-1)!]) {
			const key = p.x + ',' + p.y;
			plugs.set(key, (plugs.get(key) ?? 0) + 1);
		}
	}
	const segments = runs.map((path, k) => {
		const rails: Rail[] = [];
		if (!jackets[k] || path.length < 2) return rails;
		const first = path[0], last = path.at(-1)!;
		const sign = Math.sign(last.x - first.x || last.y - first.y);
		const mounts = raisedCable(path).mounts;
		const unique = (p: Point) => plugs.get(p.x + ',' + p.y) === 1;
		for (let i = 1; i < path.length; i++) {
			const a = path[i - 1], b = path[i];
			const left = a.x < b.x ? a : b, right = left === a ? b : a;
			const rise = right.y > left.y ? halfTile.y : -halfTile.y;
			const intercept = (p: Point) => p.y * halfTile.x - p.x * rise;
			const branch = (p?: Point) => p ? Math.sign(intercept(p) - intercept(a)) : 0;
			const side = branch(path[i - 2]) + branch(path[i + 1]);
			const id = ids?.[k] ?? k;
			const order = id * Math.sign(b.x - a.x) * sign;
			const terminal = (i === 1 && unique(mounts[0])) || (i === path.length - 1 && unique(mounts[i]));
			const rail = { id, order, terminal, left: left.x, right: right.x, side, offset: 0, shared: false, pitches: widths?.[k] ?? 1 };
			rails.push(rail);
			if (left.x === right.x || intercept(a) !== intercept(b)) continue;
			const row = intercept(left) * 2 + Number(rise > 0);
			const list = rows.get(row);
			if (list) list.push(rail);
			else rows.set(row, [rail]);
		}
		return rails;
	});
	const rising: Bank[] = [], falling: Bank[] = [];
	for (const [key, row] of rows)
		pack(row, Math.floor(key / 2) / halfTile.x, key % 2 ? falling : rising);
	separate(rising);
	separate(falling);
	const paths = runs.map((path, k) => segments[k].some(r => r.shared)
		? supportedRun(path, segments[k], plugs) : path);
	return { paths };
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
