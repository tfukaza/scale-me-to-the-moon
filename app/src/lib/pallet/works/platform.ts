import type { OrderCard, Socket } from './types';
import type { PlatformModule } from './platform-art';

export const platformMount = { spacing: 48, body: -48, output: -3, reply: 25, label: 65 };

export interface Bay {
	index: number;
	pad: number;
	patch: number;
	peer: number;
	/** A single reversible cable has three states: open, forward, reverse. */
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
}

/** The same two mount points are used for floor art, cables, and hit testing.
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
			peer: lead ? (reverse ? lead.from : lead.to) : -1,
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
		case 'read-cpu':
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

export function leadPin(source: Bay, current: number, destination?: Bay) {
	if (source.patch < 0) return;
	if (destination ? source.peer !== destination.index : source.unplug === 0) return;
	const next = destination ? source.link : 0;
	return current === next ? source.unplug : next;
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

export function swapTools(pins: readonly number[], a: Bay, b: Bay) {
	if (a.module.input !== b.module.input || a === b) return;
	const left = toolAt(a, pins[a.index]),
		right = toolAt(b, pins[b.index]);
	if (left === right) return;
	// A swap moves the module, keeping the deck's physical wiring intact.
	const x = a.module.parts.findIndex((_, value) => toolAt(a, value) === right);
	const y = b.module.parts.findIndex((_, value) => toolAt(b, value) === left);
	if (x < 0 || y < 0) return;
	const next = [...pins];
	next[a.index] = x;
	next[b.index] = y;
	return next;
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
) {
	const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
	const apron = platformMount.label + Math.ceil((count === 3 ? 74 : 56) / unit);
	if (count === 6) {
		// The crew filters live on the two aprons. Leave a clear aisle between
		// those controls and the roofs below them, even at phone densities.
		if (compact) {
			const inset = Math.max(141, Math.ceil(76 / unit));
			const narrow = w < 278 + inset;
			const hub = pt(narrow ? w / 2 : w - inset, narrow ? 324 : 124);
			const inlet = pt(narrow ? w / 2 : 79, 141);
			const margin = Math.max(w * 0.235, Math.ceil(78 / unit));
			const mid = hub.y + platformMount.label + Math.ceil(96 / unit) + 125;
			const last = mid + 37 + Math.ceil(96 / unit) + 130;
			return {
				h: last + 37 + Math.ceil(86 / unit),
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
		const inlet = pt(narrow ? w / 2 : 80, narrow ? 129 : hub.y + (stamps ? 15 : -8));
		if (stamps) {
			const stores = hub.y + 205 + Math.ceil(28 / unit);
			return {
				h: stores + 37 + Math.ceil(44 / unit),
				positions: [inlet, hub, pt(margin, stores), pt(w - margin, stores)],
			};
		}
		const first = hub.y + 122 + apron;
		const last = first + 116 + apron;
		return {
			h: last + apron,
			positions: [inlet, hub, pt(w / 2, first), pt(w / 2, last)],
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
