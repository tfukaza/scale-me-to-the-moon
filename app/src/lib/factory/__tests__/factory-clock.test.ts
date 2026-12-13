import { describe, expect, it } from 'vitest';
import { Digest, withTraffic } from '../../game/__tests__/digest';
import { Factory } from '../engine';
import { offers, starter, type Board, type CacheWrites, type Offer } from '../topology';
import { wiredMachine } from './wired-machine';

/** A balancer, two apps, a database and a cache: every kind of event the web engine schedules. */
function floor(writes?: CacheWrites) {
	const board = starter('connected');
	const cache = wiredMachine(board, 'cache', 780, 70);
	cache.cacheWrites = writes;
	return board;
}

type Saved = ReturnType<Factory['checkpoint']>;
/** A value as a save would hold it. A request in flight across a save loses its unset fields, which is no difference. */
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null));
interface Play {
	/** How far each advance moves the clock. */
	sliceMs: number;
	/** Moments at which the run is saved and carried on by a fresh engine on its own copy of the board. */
	saveAt?: readonly number[];
	/** Rewrites a save before it is restored. */
	rewrite?: (saved: Saved) => Saved;
	/** Leave out inspector readings, which an older save does not carry. */
	outcomesOnly?: boolean;
}

/** Runs `seconds` of live play and folds every packet movement, every finished request and each second's readings. */
function play(board: Board, offer: Offer, seed: number, seconds: number, { sliceMs, saveAt = [], rewrite, outcomesOnly }: Play) {
	const digest = new Digest();
	return withTraffic(digest, () => {
		const engine = (on: Board) => {
			const fresh = new Factory(on, offer, seed);
			fresh.workloadReplyObserved = trace => digest.json(plain(trace));
			return fresh;
		};
		let sim = engine(board);
		const saves = [...saveAt];
		while (sim.now < seconds * 1000) {
			let until = Math.min(sim.now + sliceMs, (sim.time + 1) * 1000);
			if (saves.length && saves[0] <= until) until = saves[0];
			const closed = sim.advanceTo(until);
			if (closed) {
				digest.json(sim.flow).json(sim.replyFlow).num(sim.arrivals).json(plain(sim.history.at(-1))).json(plain(sim.surges.last));
				for (const node of sim.board.nodes) {
					digest.num(sim.queue(node)).str(sim.condition(node.id));
					if (!outcomesOnly) digest.json(plain(sim.connectionReading(node.id))).json(plain(sim.cacheReading(node.id)));
				}
			}
			if (saves.length && sim.now === saves[0]) {
				saves.shift();
				const saved: Saved = JSON.parse(JSON.stringify(sim.checkpoint()));
				sim = engine(structuredClone(sim.board));
				sim.restore(rewrite ? rewrite(saved) : saved);
			}
		}
		return { hex: digest.hex(), arrivals: sim.arrivals, surge: sim.surges.last?.score ?? null };
	});
}

const cases = offers.flatMap(offer => [undefined, 'behind' as const].map(writes => ({ offer, writes })));

describe('the factory clock', () => {
	it.each(cases)('plays $offer.id (cache writes: $writes) identically in 1, 7, 50 and 1000 ms steps', ({ offer, writes }) => {
		const whole = play(floor(writes), offer, 7143, 70, { sliceMs: 1000 });
		expect(whole.arrivals).toBeGreaterThan(1000);
		expect(whole.surge).not.toBeNull();
		for (const sliceMs of [1, 7, 50])
			expect(play(floor(writes), offer, 7143, 70, { sliceMs }), sliceMs + ' ms steps').toEqual(whole);
	});

	it.each(cases)('carries $offer.id (cache writes: $writes) on from a save taken at any millisecond', ({ offer, writes }) => {
		const whole = play(floor(writes), offer, 4919, 70, { sliceMs: 1000 });
		// Inside the first second, across the surge and its incident, on a whole second and a fraction of a millisecond.
		const saveAt = [437, 9_999, 31_337.25, 38_500, 45_000, 52_118, 60_999.5, 61_000, 66_006];
		expect(play(floor(writes), offer, 4919, 70, { sliceMs: 1000, saveAt })).toEqual(whole);
		expect(play(floor(writes), offer, 4919, 70, { sliceMs: 50, saveAt })).toEqual(whole);
	});

	it('opens the next second first when it restores a save from before seconds were events', () => {
		const older = (saved: Saved): Saved => {
			const { now: _now, second: _second, windows: _windows, ...rest } = saved;
			return { ...rest, scheduled: saved.scheduled.filter(({ value }) => value.kind !== 'open' && value.kind !== 'close') } as Saved;
		};
		for (const offer of offers) {
			const whole = play(floor(), offer, 7143, 70, { sliceMs: 1000, outcomesOnly: true });
			const resumed = play(floor(), offer, 7143, 70, { sliceMs: 1000, outcomesOnly: true, saveAt: [20_000, 47_000], rewrite: older });
			expect(resumed, offer.id).toEqual(whole);
		}
	});

	it('closes a second that ends where the clock stops, and begins the next only when it moves on', () => {
		const sim = new Factory(floor(), offers[0], 7143);
		expect(sim.advanceTo(999)).toBe(0);
		expect(sim.history).toHaveLength(0);
		expect(sim.advanceTo(1000)).toBe(1);
		expect(sim.history).toHaveLength(1);
		const arrivals = sim.arrivals;
		// Nothing of the second second has happened yet, so an edit made now still applies to it.
		expect(sim.advanceTo(1000)).toBe(0);
		expect(sim.arrivals).toBe(arrivals);
		expect(sim.advanceTo(3500)).toBe(2);
		expect(sim.arrivals).toBeGreaterThan(arrivals);
		expect(sim.now).toBe(3500);
	});

	it('applies a board edit made between two seconds to the second that follows', () => {
		const board = floor();
		const sim = new Factory(board, offers[0], 7143);
		sim.advanceTo(2000);
		board.links = board.links.filter(([from]) => from !== 'clients');
		sim.advanceTo(3000);
		expect(sim.flow.get('clients>lb1') ?? 0).toBe(0);
	});
});
