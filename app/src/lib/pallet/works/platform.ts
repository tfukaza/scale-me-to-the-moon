import type { OrderCard, Socket } from './types';
import type { PlatformModule } from './platform-art';

export const tierRise = 88;
export const platformMount = { spacing: 48, body: -48, output: -3, reply: 25, label: 60 };

// Mount centers share the 12:7 axes of the projected deck. The white
// crosses lie four native pixels above each tool origin.
export const mounts = [
	{ x: -platformMount.spacing, y: -25 },
	{ x: platformMount.spacing, y: -25 },
	{ x: 0, y: 3 },
] as const;

export interface Bay {
	index: number;
	pad: number;
	patch: number;
	/** The saved output value when this CPU feeds the front mount. */
	link: 1 | 2;
	unplug: 0 | 1 | 2;
	module: NonNullable<Socket['module']>;
}
export interface Platform {
	pad: number;
	bays: [Bay, Bay];
	gate: number;
	/** Optional uplink to the secondary store. */
	secondary: number;
	scale: number;
}

/** Two logical CPUs can occupy three physical positions on the floor.
 * Router labels and story names never decide what a bay can do. */
export function platformsFor(card: OrderCard): Platform[] {
	const bays = new Map<number, Bay[]>();
	for (const [index, { pad, module }] of card.sockets.entries()) {
		if (!module || module.input === 'return') continue;
		const row = bays.get(pad) ?? [];
		const patch = card.sockets.findIndex(
			(s) => s.patch?.from === index || (s.patch?.reversible && s.patch.to === index),
		);
		const lead = card.sockets[patch]?.patch;
		const reverse = lead?.to === index;
		row.push({
			index,
			pad,
			module,
			patch,
			link: reverse ? 2 : (lead?.peerPin ?? 1),
			unplug: lead?.reversible ? 0 : lead?.peerPin === 2 ? 1 : 2,
		});
		bays.set(pad, row);
	}
	const platforms: Platform[] = [];
	for (const [pad, row] of bays) {
		if (row.length !== 2) continue;
		const gate = card.sockets.findIndex((s) => s.pad === pad && s.module?.input === 'return');
		const secondary = card.sockets.findIndex((s) => s.jack === pad && s.pad === row[1].module.outputs?.[1]);
		const scale = card.sockets.findIndex((s) => s.pad === pad && s.floorScale);
		platforms.push({ pad, bays: [row[0], row[1]], gate, secondary, scale });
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
		case 'read-cpu':
		case 'access-cpu':
		case 'stamp-cpu':
			return bay.module.tools?.[value] ?? 'empty';
		case 'loaded':
			return value ? 'store' : 'echo';
		case 'empty':
			return value ? 'clone' : 'echo';
		default:
			return value === 1 ? 'filter' : value === 2 ? 'assemble' : 'empty';
	}
}

export function leadMode(bay: Bay, setting: number) {
	if (setting === bay.unplug) return 'open';
	if (setting === bay.link) return 'peer';
	return bay.unplug === 0 ? 'inbound' : 'reply';
}

// A Filter may be fitted in either bay. Show its saved choices even
// when it is absent or unplugged so replacing it restores the same route.
export function readFilter(host: Platform | undefined, pins: readonly number[]) {
	if (host?.bays[0].module.input !== 'read-cpu') return;
	let installed = false;
	for (const bay of host.bays) {
		if (toolAt(bay, pins[bay.index]) !== 'filter') continue;
		const mode = leadMode(bay, pins[bay.patch]);
		const peer = host.bays[0] === bay ? host.bays[1] : host.bays[0];
		if (
			mode === 'reply' ||
			(mode === 'peer' &&
				toolAt(peer, pins[peer.index]) !== 'empty' &&
				leadMode(peer, pins[peer.patch]) === 'reply')
		)
			return 'ready';
		installed = true;
	}
	return installed ? 'unwired' : 'missing';
}

// Keep the lowest stamp clear of the enlarged touch targets on small grids.
export const stampClearance = (unit: number) => Math.max(110, Math.ceil(64 / unit));

/** A two-bay base is wider than a tower. Reserve its entire footprint
 * including the controls on the apron, in the floor's native grid. */
export function platformLayout(
	w: number,
	unit: number,
	compact: boolean,
	count: number,
	room?: number,
	stamps = false,
	stacked: readonly number[] = [],
	banks = true,
) {
	const firstRise = stacked.includes(2) ? tierRise : 0;
	const secondRise = stacked.includes(3) ? tierRise : 0;
	const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
	const apron = platformMount.label + Math.ceil((count === 3 ? 74 : 56) / unit);
	if (count === 6) {
		// The crew filters live on the two aprons. Leave a clear aisle between
		// those controls and the roofs below them, even at phone densities.
		if (compact) {
			const inset = Math.max(141, Math.ceil(76 / unit));
			const narrow = w < 278 + inset;
			const hub = pt(narrow ? w / 2 : w - inset, narrow ? 324 : 116);
			const inlet = pt(narrow ? w / 2 : 79, 133);
			const margin = Math.max(w * 0.235, Math.ceil(78 / unit));
			// A single cable button or access switch leaves a shorter apron
			// than the two crew banks. Keep the last row clear of the dock
			// even while the paused receipt is open on a portrait phone.
			const apronHeight = Math.ceil((banks ? 96 : 76) / unit);
			const mid = hub.y + platformMount.label + apronHeight + 102;
			const last = mid + 37 + apronHeight + 104;
			return {
				h: last + 37 + Math.ceil(78 / unit),
				positions: [inlet, hub, pt(margin, mid), pt(margin, last), pt(w - margin, last), pt(w - margin, mid)],
			};
		}
		const h = Math.max(303 + Math.ceil(190 / unit), Math.min(555, Math.floor((room ?? 555) / unit)));
		const y = h - 37 - Math.ceil(100 / unit);
		return {
			h,
			positions: [
				pt(w * 0.13, 149),
				pt(w * 0.43, 122),
				pt(w * 0.16, y),
				pt(w * 0.575, y + 34),
				pt(w * 0.84, y),
				pt(w * 0.72, 111),
			],
		};
	}
	if (compact) {
		const margin = Math.max(76, w * 0.24);
		const y = Math.max(336, 292 + Math.ceil((count === 3 ? 78 : 38) / unit));

		const top = [pt(margin, 145), pt(w - margin, 143)];
		if (count === 3)
			return {
				h: y + apron,
				positions: [top[0], pt(w / 2, y), top[1]],
			};
		const hubMargin = stamps ? Math.max(140, Math.min(w - 283, Math.ceil(137 / unit))) : 140;
		const narrow = w < 280 + hubMargin;
		// In portrait the fibers run down both sides. Mount the two stamp
		// rails above the Filter so that neither return path runs behind them.
		const overhead = stamps ? Math.ceil(91 / unit) + stampClearance(unit) - 110 : 0;
		const hub = narrow ? pt(w / 2, 340 + overhead) : pt(w - hubMargin, stamps ? 114 + overhead : 147);
		const inlet = pt(narrow ? w / 2 : 80, narrow ? 129 : Math.max(122, hub.y + (stamps ? 15 : -8)));
		if (stamps) {
			const stores = hub.y + 205 + Math.ceil(28 / unit);
			return {
				h: stores + 37 + Math.ceil(44 / unit),
				positions: [inlet, hub, pt(margin, stores), pt(w - margin, stores)],
			};
		}
		const first = hub.y + 122 + apron + firstRise;
		const last = first + 116 + apron + secondRise;
		return {
			h: last + apron,
			positions: [inlet, hub, pt(w / 2, first), pt(w / 2, last)],
		};
	}
	if (count === 3) {
		const h = Math.max(180 + apron, Math.min(368, Math.floor((room ?? 1000) / unit)));
		return { h, positions: [pt(w * 0.2, h * 0.54), pt(w * 0.5, h - apron), pt(w * 0.85, h * 0.45)] };
	}
	// A wide lab can keep both complete towers and their controls above the
	// parts rack. Leave enough room for a second floor before it is rented.
	if (!stamps && w >= 1010) {
		const z = 302;
		// Each tier switch extends 114.5 CSS pixels right of the host.
		// Leave room for its focus ring, including beside the next deck.
		const apronRight = Math.ceil(118 / unit);
		const b = Math.min(w * 0.858, w - apronRight);
		const a = Math.min(w * 0.607, b - Math.max(260, 128 + apronRight));
		return {
			h: z + apron,
			positions: [pt(w * 0.1, 175), pt(w * 0.335, 255), pt(a, 213), pt(b, z)],
		};
	}
	const z = 123 + 115 + apron + firstRise + secondRise;
	const x = Math.min(w * 0.77, w - Math.max(142, Math.ceil(135 / unit)));
	return {
		h: z + apron,
		positions: [
			pt(w * 0.135, z * 0.6),
			pt(w * 0.425, z * (stamps ? 0.55 : 0.72)),
			pt(x, stamps ? 156 : 123 + firstRise),
			pt(x, z),
		],
	};
}
