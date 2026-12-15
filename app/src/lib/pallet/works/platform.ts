import type { OrderCard, Socket } from './types';
import type { PlatformModule } from './platform-art';

export const platformMount = { spacing: 48, body: -48, output: -3, reply: 25, label: 65 };

export interface Bay {
	index: number;
	pad: number;
	patch: number;
	module: NonNullable<Socket['module']>;
}
export interface Platform {
	pad: number;
	bays: [Bay, Bay];
	gate: number;
}

/** The same two mount points are used for floor art, cables, and hit testing.
 * Router labels and story names never decide what a bay can do. */
export function platformsFor(card: OrderCard): Platform[] {
	const bays = new Map<number, Bay[]>();
	for (const [index, { pad, module }] of card.sockets.entries()) {
		if (!module || (module.input !== 'cpu' && module.input !== 'loaded' && module.input !== 'empty'))
			continue;
		const row = bays.get(pad) ?? [];
		row.push({ index, pad, module, patch: card.sockets.findIndex((s) => s.patch?.from === index) });
		bays.set(pad, row);
	}
	const platforms: Platform[] = [];
	for (const [pad, row] of bays) {
		if (row.length !== 2) continue;
		const gate = card.sockets.findIndex((s) => s.pad === pad && s.module?.input === 'return');
		platforms.push({ pad, bays: [row[0], row[1]], gate });
	}
	return platforms;
}

export function toolAt(bay: Bay, value: number): PlatformModule {
	switch (bay.module.input) {
		case 'loaded':
			return value ? 'store' : 'echo';
		case 'empty':
			return value ? 'clone' : 'echo';
		default:
			return value === 1 ? 'filter' : value === 2 ? 'assemble' : 'empty';
	}
}

/** A two-bay base is wider than a tower. Reserve its entire footprint
 * including the controls on the apron, in the floor's native grid. */
export function platformLayout(w: number, unit: number, compact: boolean, count: number, room?: number) {
	const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
	const apron = platformMount.label + Math.ceil((count === 3 ? 74 : 56) / unit);
	if (compact) {
		const margin = Math.max(76, w * 0.24);
		const y = Math.max(336, 292 + Math.ceil((count === 3 ? 78 : 38) / unit));
		const z = y + 116 + apron;
		const top = [pt(margin, 145), pt(w - margin, 143)];
		if (count === 3)
			return {
				h: y + apron,
				positions: [top[0], pt(w / 2, y), top[1]],
			};
		return {
			h: z + apron,
			positions: [...top, pt(w / 2, y), pt(w / 2, z)],
		};
	}
	if (count === 3) {
		const h = Math.max(180 + apron, Math.min(368, Math.floor((room ?? 1000) / unit)));
		return { h, positions: [pt(w * 0.15, h * 0.54), pt(w * 0.5, h - apron), pt(w * 0.85, h * 0.45)] };
	}
	const z = 123 + 115 + apron;
	const x = Math.min(w * 0.77, w - Math.max(142, Math.ceil(135 / unit)));
	return {
		h: z + apron,
		positions: [pt(w * 0.135, z * 0.6), pt(w * 0.41, z * 0.72), pt(x, 123), pt(x, z)],
	};
}
