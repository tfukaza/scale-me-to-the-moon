import { registration } from './registration';
import type { Point } from '../../game/polyline';
import { packet } from '../cargo';
import { deckPainter, type Well } from './platform-floor';
import { seatsAt } from './chamber-mounts';
import { platformMount, tierRise } from './platform';
import { intakeSpillMs, type CoreTrace } from './cores';
import type { Mark } from './types';

export const intakeArt = '/machines/pallet-intake-rack.png';

// Horizontal capacity buys two independent chambers. Vertical capacity
// repeats the entire pair, including the input plates, on the same host.
export function coreFloor(
	c: CanvasRenderingContext2D,
	all: Record<string, HTMLImageElement>,
	{ x, y }: Point,
	trace: CoreTrace,
	inspection: { readonly chosen?: Mark },
	seats = seatsAt({ x, y }),
) {
	const bays = [{ index: 0 }, { index: 1 }];
	const { count, tool, stackOnly } = trace.bank;
	const layout: (Well | undefined)[] = [undefined, undefined, undefined];
	for (let i = 0; i < Math.min(stackOnly ? 1 : 2, count); i++) {
		const { x: cx, y: cy } = seats[i].position;
		const axisZ = i === 1;
		layout[i] = {
			tool: tool === 'clone' ? 'clone' : 'store',
			bay: bays[i],
			axisZ,
			x: cx,
			y: cy,
			route: i,
			path: seats[i].path(axisZ),
			ports: {
				loaded: 0,
				empty: 0,
				inputs: tool === 'store' ? ['tray'] : ['tray', 'saved'],
				outputs: ['primary'],
			},
		};
	}
	const paint = deckPainter(c, all, { x, y }, trace.pad, count > (stackOnly ? 1 : 2), bays,
		layout, () => 'unwired', undefined, undefined, stackOnly || trace.bank.fixed, seats);
	const rack = trace.bank.rack;
	if (rack !== 0 && rack !== 2 && rack !== 6) return paint;
	const column = rack === 6 ? 4 : rack === 2 ? 1 : 0;
	const withRack: typeof paint = (frame, reduced, preview, screen) => {
		// Rejected packets fall outside the left input, behind the lip of
		// the platform. They never enter a chamber or occupy a rack key.
		const alpha = c.globalAlpha;
		for (let i = 0; i < trace.spills.length; i++) {
			const mark = trace.spills[i];
			const age = trace.spillAge(mark);
			const still = reduced || inspection.chosen === mark;
			const t = still ? 1 : Math.min(1, age / 320);
			const dx = 88 + Math.round((31 + (mark.key % 2) * 11) * t);
			const dy = -54 + Math.round((44 - (mark.key % 2) * 7) * t * t);
			c.globalAlpha = still ? alpha : alpha * Math.min(1, (intakeSpillMs - age) / 190);
			packet(c, x - dx, y + dy, mark.stockKey ?? mark.key, mark.request ? mark.request.operation !== 'Read' : tool === 'store');
		}
		c.globalAlpha = alpha;
		paint(frame, reduced, preview, screen);
		// The single intake clips onto the ground-level front stringer.
		const sx = (column + Math.min(rack, trace.waiting)) * 112;
		c.drawImage(all[intakeArt], sx, trace.spills.length ? 80 : 0, 112, 80, x - 118, y - 25, 112, 80);
		const clasp = preview?.marks.get(trace.pad)?.[3];
		if (clasp) registration(c, x - 93, y - 10, 16, clasp);
	};
	return withRack;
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
