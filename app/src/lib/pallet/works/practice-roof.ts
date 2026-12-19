import { lookupGrid, roofTiles, roofWidth } from '../../game/resources/node-program';
import { moduleDuration, returnDuration } from '../../game/resources/module-grid';
import type { Line } from './types';
import type { PathCard, PathSettings } from './path';
import { programPins, programSockets } from './roof-program';

/** Retrofit a storage service with the same editable contacts as a new
 * installation. Disk lanes, CPU slots and wire choices stay on the machines. */
export function practiceRoofs<T extends PathCard>(line: Line<T>): Line<T> {
	const hardware = new Map<PathCard['sockets'], PathCard['sockets']>();
	function mount(card: T): T {
		if (card.roof) return card;
		const cache = card.load.edge !== undefined;
		const options = { cache, openService: true };
		const offset = card.sockets.length;
		let sockets = hardware.get(card.sockets);
		if (!sockets) {
			sockets = [...card.sockets.map(s => s.coreSizes || s.waitingRack ? { ...s, dial: true, dialLabel: true } : s),
				...programSockets<PathSettings>(1, roofTiles, undefined, options)];
			hardware.set(card.sockets, sockets);
		}
		const cached = cache && card.startWithCache !== false;
		const cells = lookupGrid('storage', cached ? 'cache' : undefined, card.openReturn);
		// The original CPU budget now pays for the instructions on the direct path.
		// A longer path always consumes extra cycles. The adapter owns its own clock rate.
		const cycles = moduleDuration('in') + moduleDuration('read') + returnDuration() + moduleDuration('reply');
		const speed = card.sockets.some(s => s.parts.some(p => p.transfer)) ? 1.5 : cycles / (card.load.appMs ?? 5);
		return { ...card, sockets, roof: { offset, width: roofWidth, speed, options },
			start: [...card.start, ...programPins(cells, undefined, options)] };
	}
	const extra = new Map<T, T>();
	const cards = line.cards.map(card => {
		const fitted = mount(card);
		const other = line.extra?.get(card);
		if (other) extra.set(fitted, mount(other));
		return fitted;
	});
	return { cards, extra, run: line.run };
}
