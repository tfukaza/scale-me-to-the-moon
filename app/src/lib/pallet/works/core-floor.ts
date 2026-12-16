import type { Point } from '../../game/polyline';
import { chamberPoint, deckPainter, type Well } from './platform-floor';
import { mounts, platformMount, tierRise } from './platform';
import type { CoreTrace } from './cores';

// Horizontal capacity buys two independent chambers. Vertical capacity
// repeats the entire pair, including the input plates, on the same host.
export function coreFloor(
	c: CanvasRenderingContext2D,
	all: Record<string, HTMLImageElement>,
	{ x, y }: Point,
	trace: CoreTrace,
) {
	const bays = [{ index: 0 }, { index: 1 }];
	const { count, tool } = trace.bank;
	const layout: (Well | undefined)[] = [undefined, undefined, undefined];
	for (let i = 0; i < Math.min(2, count); i++) {
		const cx = x + mounts[i].x,
			cy = y + mounts[i].y,
			axisZ = i === 1;
		layout[i] = {
			tool: tool === 'clone' ? 'clone' : 'store',
			bay: bays[i],
			axisZ,
			x: cx,
			y: cy,
			route: i,
			path: Array.from({ length: 73 }, (_, j) => chamberPoint(cx, cy, axisZ, j - 24)),
			ports: {
				loaded: 0,
				empty: 0,
				inputs: tool === 'store' ? ['tray'] : ['tray', 'saved'],
				outputs: ['primary'],
			},
		};
	}
	return deckPainter(c, all, { x, y }, trace.pad, count > 2, bays, layout, () => 'unwired');
}

// The equipment always owns its full physical mounting plate, including
// an unpopulated host. Reserve space for the rack and controls together.
export function coreLayout(
	w: number,
	unit: number,
	count: number,
	stacked: readonly number[],
	compact: boolean,
) {
	const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
	const label = Math.ceil(75 / unit);
	const apron = platformMount.label + label;
	const rise = (i: number) => (stacked.includes(i) ? tierRise : 0);
	if (count === 5 && !compact && w >= 790) {
		const base = 136 + 37 + label + 122 + Math.max(rise(1), rise(3), rise(4));
		return {
			h: base + apron,
			positions: [
				pt(Math.max(90, w * 0.115), 135),
				pt(Math.max(129, w * 0.16), base),
				pt(w * 0.82, 135),
				pt(w * 0.5, base),
				pt(Math.min(w - 129, w * 0.84), base),
			],
		};
	}
	if (!compact && count < 5 && w >= 690) {
		const y = 218 + Math.floor(rise(1) / 2);
		const h = Math.max(y + apron, count === 4 ? Math.max(440, 145 + 37 + label + 139 + 37 + label) : 360);
		return {
			h,
			positions: [
				pt(w * 0.15, 198),
				pt(w * 0.49, y),
				pt(w * 0.84, 145),
				...(count === 4 ? [pt(w * 0.84, h - 37 - label)] : []),
			],
		};
	}
	const margin = Math.max(79, Math.floor(w * 0.21));
	let y = 151 + 37 + label + 120 + rise(1);
	const positions = [pt(margin, 142), pt(w * 0.5, y), pt(w - margin, 149)];
	for (let i = 3; i < count; i++) {
		y += apron + (count === 5 ? 125 + rise(i) : 139);
		positions.push(pt(w * 0.5, y));
	}
	return { positions, h: y + apron };
}
