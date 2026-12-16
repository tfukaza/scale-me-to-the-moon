import { toolAt, type Bay, type Platform } from './platform';
import type { PlatformModule } from './platform-art';

/** Rear left, rear right, and the shared downstream mount. */
export type Tile = 0 | 1 | 2;
type Move = { host: Platform; tile: Tile };

function movable(host: Platform) {
	const input = host.bays[0].module.input;
	return input === 'cpu' || input === 'read-cpu' || input === 'stamp-cpu' || input === 'access-cpu';
}

/** A peer lead puts its receiving bay at the front. Old loops have no
 * unique downstream bay, so leave both on their sides until edited.
 * Decoding never reconnects a manual lead or changes the measured run. */
export function deckTiles(host: Platform, pins: readonly number[]): readonly (Bay | undefined)[] {
	const [a, b] = host.bays;
	if (movable(host)) {
		const fromLeft = pins[a.patch] === a.link;
		const fromRight = pins[b.patch] === b.link;
		if (fromLeft && !fromRight && toolAt(b, pins[b.index]) !== 'empty') return [a, undefined, b];
		if (fromRight && !fromLeft && toolAt(a, pins[a.index]) !== 'empty') return [undefined, b, a];
	}
	return [a, b, undefined];
}

export type MountRoute = 'independent' | 'from-left' | 'from-right' | 'to-front-left' | 'to-front-right';

/** Show the result of one legal edit, including which end feeds the other.
 * Side-by-side means no physical handoff. Individual machines can still
 * need a peer to do useful work, e.g. a Router waiting for tags. */
export function placementPlan(host: Platform, pins: readonly number[]) {
	const [left, right, front] = deckTiles(host, pins).map((b) =>
		b && toolAt(b, pins[b.index]) !== 'empty' ? b.module.parts[pins[b.index]] : '',
	);
	const routes: (MountRoute | undefined)[] = [];
	let label = front || left || right || 'Clear mount';
	if (front && (left || right)) {
		label = (left || right) + ' → ' + front;
		routes[2] = left ? 'from-left' : 'from-right';
		routes[left ? 0 : 1] = left ? 'to-front-left' : 'to-front-right';
	} else if (left && right) {
		label = left + ' + ' + right;
		routes[0] = routes[1] = 'independent';
	}
	return { label, routes };
}

function contents(host: Platform, pins: readonly number[]) {
	return deckTiles(host, pins).map((bay) => (bay ? toolAt(bay, pins[bay.index]) : 'empty'));
}

/** Encode the complete physical layout in the existing two CPU pins and
 * their outputs. A lone front module keeps an empty upstream bay. Adding
 * either side later can reassign the front to the opposite logical CPU. */
function encode(pins: number[], host: Platform, tiles: PlatformModule[]) {
	const [left, right, front] = tiles;
	const [a, b] = host.bays;
	const inline = front !== 'empty';
	if (inline && left !== 'empty' && right !== 'empty') return false;
	if (inline && a.module.input === 'read-cpu' && (front === left || front === right)) return false;
	// One access rule and one source of saved answers per platform.
	if (
		a.module.input === 'access-cpu' &&
		((left !== 'empty' && (left === right || left === front)) || (right !== 'empty' && right === front))
	)
		return false;
	const head = right === 'empty' ? a : b;
	for (const bay of host.bays) {
		const tool = inline && bay !== head ? front : bay === a ? left : right;
		const pin = bay.module.parts.findIndex((_, i) => toolAt(bay, i) === tool);
		if (pin < 0) return false;
		pins[bay.index] = pin;
		// Zero returns independently, or opens the single shared stamp lead.
		pins[bay.patch] = 0;
	}
	if (inline) pins[head.patch] = head.link;
	return true;
}

/** Install from inventory, clear with 'empty', or exchange physical tiles.
 * Only the affected hosts are re-encoded. The caller commits one undo step
 * after both sides validate, including when moving between CPU hosts. */
export function placeTool(
	pins: readonly number[],
	host: Platform,
	tile: Tile,
	source: PlatformModule | Move,
): number[] | undefined {
	if (!movable(host)) return;
	const target = contents(host, pins);
	if (!target[tile]) return;
	const next = [...pins];
	if (typeof source === 'string') {
		if (target[tile] === source) return;
		target[tile] = source;
	} else {
		const origin = source.host;
		if (origin.bays[0].module.input !== host.bays[0].module.input) return;
		const local = origin.pad === host.pad;
		const previous = local ? target : contents(origin, pins);
		const incoming = previous[source.tile];
		if (!incoming || incoming === 'empty' || incoming === target[tile]) return;
		previous[source.tile] = target[tile];
		target[tile] = incoming;
		if (!local && !encode(next, origin, previous)) return;
	}
	return encode(next, host, target) ? next : undefined;
}
