import type { Point } from '../game/polyline';
import { socketRise } from './floor-cable';
import { project, rimSides, unproject } from './isometric';
import type { JackFacing } from './ethernet-jack';

export const cableUnderpassArt = '/ethernet-underpass.png';

type Owner = string | number;
interface Foundation<T extends Owner> extends Point {
	id: T;
	halfWidth: number;
	halfDepth: number;
}
interface Run<T extends Owner> {
	from: T;
	to: T;
	pts: readonly Point[];
	fabric?: boolean;
}
export interface Underpass extends Point {
	face: JackFacing;
	size: number;
}

function group(entries: Underpass[]) {
	const mouths: Underpass[] = [];
	for (const face of rimSides) {
		const row = entries.filter(entry => entry.face === face).sort((a, b) => a.x - b.x);
		// Combine adjacent openings into a wider lintel before the two
		// sets of legs can overlap. Measure across the actual wall.
		const radius = (entry: Underpass) => entry.size ? 7.75 : 3.5;
		for (let i = 0; i < row.length;) {
			const first = row[i++];
			const left = first.x - radius(first);
			let right = first.x + radius(first);
			while (i < row.length) {
				const candidate = row[i], r = radius(candidate);
				if (candidate.x - r > right + 4 || candidate.x + r - left > 48) break;
				right = Math.max(right, candidate.x + r);
				i++;
			}
			const x = Math.round((left + right) / 2);
			const slope = face === 'right' || face === 'left' ? -14 / 24 : 14 / 24;
			mouths.push({ x, y: Math.round(first.y + (x - first.x) * slope), face,
				size: Math.max(0, Math.ceil(((right - left) / Math.SQRT2 - 5.05) / 6)) });
		}
	}
	return mouths;
}

/** Fittings belong to the wall a physical cable penetrates. Use the flat
 * routing plane here and apply socket height only to the stamped result. */
export function cableUnderpasses<T extends Owner>(foundations: readonly Foundation<T>[], runs: readonly Run<T>[]) {
	const faces = new Map<T, { front: Underpass[]; rear: Underpass[] }>();
	const boxes = foundations.map(base => ({ ...base, ...unproject(base) }));
	for (const run of runs) {
		const points = run.pts.map(unproject);
		for (const base of boxes) {
			if (base.id === run.from || base.id === run.to) continue;
			const { x, y, halfWidth, halfDepth } = base;
			for (let i = 1; i < points.length; i++) {
				const a = points[i - 1], b = points[i];
				const dx = b.x - a.x, dy = b.y - a.y;
				for (const face of rimSides) {
					const horizontal = face === 'left' || face === 'right';
					const front = face === 'right' || face === 'bottom';
					const sign = front ? 1 : -1;
					const edge = horizontal ? x + sign * halfWidth : y + sign * halfDepth;
					const delta = horizontal ? dx : dy;
					// Packed elbows can turn beside a wall. Only a span
					// approaching it head-on can seat this rigid collar.
					if (Math.abs(delta) < 3 * Math.abs(horizontal ? dy : dx) || Math.abs(delta) < 2) continue;
					const start = horizontal ? a.x : a.y;
					const first = sign * (start - edge);
					const last = first + sign * delta;
					if (Math.min(first, last) > -2 || Math.max(first, last) < -0.5) continue;
					const t = (edge - start) / delta;
					if (t < -0.005 || t > 1.005) continue;
					const along = horizontal ? a.y + dy * t : a.x + dx * t;
					const margin = run.fabric ? 10 : 5;
					if (Math.abs(along - (horizontal ? y : x)) > (horizontal ? halfDepth : halfWidth) - margin) continue;
					const p = project(horizontal ? { x: edge, y: along } : { x: along, y: edge });
					const sleeve = { x: Math.round(p.x), y: Math.round(p.y) - socketRise, face, size: Number(!!run.fabric) };
					let sides = faces.get(base.id);
					if (!sides) faces.set(base.id, sides = { front: [], rear: [] });
					const row = front ? sides.front : sides.rear;
					row.push(sleeve);
				}
			}
		}
	}
	for (const row of faces.values()) {
		row.front = group(row.front);
		row.rear = group(row.rear);
	}
	return faces;
}

export function paintUnderpass(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, sleeve: Underpass) {
	const width = 88, height = 64;
	ctx.drawImage(sheet, rimSides.indexOf(sleeve.face) * width, sleeve.size * height, width, height,
		sleeve.x - width / 2, sleeve.y - height / 2, width, height);
}
