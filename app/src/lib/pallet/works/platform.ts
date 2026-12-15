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
	/** Optional uplink to the secondary store. */
	secondary: number;
}

/** The same two mount points are used for floor art, cables, and hit testing.
 * Router labels and story names never decide what a bay can do. */
export function platformsFor(card: OrderCard): Platform[] {
	const bays = new Map<number, Bay[]>();
	for (const [index, { pad, module }] of card.sockets.entries()) {
		if (!module || module.input === 'return') continue;
		const row = bays.get(pad) ?? [];
		row.push({ index, pad, module, patch: card.sockets.findIndex((s) => s.patch?.from === index) });
		bays.set(pad, row);
	}
	const platforms: Platform[] = [];
	for (const [pad, row] of bays) {
		if (row.length !== 2) continue;
		const gate = card.sockets.findIndex((s) => s.pad === pad && s.module?.input === 'return');
		const secondary = card.sockets.findIndex((s) => s.jack === pad && s.pad === row[1].module.outputs?.[1]);
		platforms.push({ pad, bays: [row[0], row[1]], gate, secondary });
	}
	return platforms;
}

export function isDispatch(input?: Bay['module']['input']) {
	return input === 'blueprint' || input === 'package';
}

// Pin order is shared with the route socket. Removing the last fiber
// leaves a mounted, disconnected Router. An empty bay cannot drive a lead.
export function routePin(current: number, host: number) {
	if (current === 3) return current;
	if (current === 4) return host;
	if (current === 2) return 1 - host;
	return current === host ? 4 : 2;
}

export function toolAt(bay: Bay, value: number): PlatformModule {
	switch (bay.module.input) {
		case 'blueprint':
		case 'package':
			return value === 3 ? 'empty' : 'router';
		case 'matcher':
			return value ? 'filter' : 'empty';
		case 'router':
			return value ? 'router' : 'empty';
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
export function platformLayout(
	w: number,
	unit: number,
	compact: boolean,
	count: number,
	room?: number,
	stamps = false,
) {
	const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
	const apron = platformMount.label + Math.ceil((count === 3 ? 74 : 56) / unit);
	if (compact) {
		const margin = Math.max(76, w * 0.24);
		const y = Math.max(336, 292 + Math.ceil((count === 3 ? 78 : 38) / unit));

		const top = [pt(margin, 145), pt(w - margin, 143)];
		if (count === 3)
			return {
				h: y + apron,
				positions: [top[0], pt(w / 2, y), top[1]],
			};
		const hubMargin = stamps ? Math.max(146, Math.ceil(138 / unit)) : 140;
		const narrow = w < 280 + hubMargin;
		// In portrait the fibers run down both sides. Mount the two stamp
		// rails above the Filter so that neither return path runs behind them.
		const overhead = stamps ? Math.ceil(98 / unit) : 0;
		const hub = narrow ? pt(w / 2, 340 + overhead) : pt(w - hubMargin, 147 + overhead);
		const inlet = pt(narrow ? w / 2 : 80, narrow ? 129 : hub.y - 8);
		const first = hub.y + 122 + apron;
		const last = stamps ? first : first + 116 + apron;
		return {
			h: last + apron + (stamps ? 14 : 0),
			positions: [inlet, hub, pt(stamps ? margin : w / 2, first), pt(stamps ? w - margin : w / 2, last)],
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
		positions: [
			pt(w * 0.135, z * 0.6),
			pt(w * 0.425, z * (stamps ? 0.55 : 0.72)),
			pt(x, stamps ? 156 : 123),
			pt(x, z),
		],
	};
}
