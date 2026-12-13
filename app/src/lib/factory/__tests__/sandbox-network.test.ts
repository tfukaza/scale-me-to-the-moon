import { describe, expect, it } from 'vitest';
import { Engine } from '../../game/engine/engine';
import { NetworkTrial, ServiceNetwork, emptyNetwork, type NetworkEvent } from '../sandbox-network';
import { resizeMachine, serviceCapacity, starter } from '../topology';

function board() {
	const b = starter('connected');
	b.links = b.links.filter(([from, to]) => from !== 'app2' && to !== 'app2');
	return b;
}
const slots = (count: number) => new Map([['app1', count]]);

describe('ServiceNetwork', () => {
	it('moves each request as events of the engine that hosts it', () => {
		const b = board(), memory = emptyNetwork();
		let network!: ServiceNetwork;
		const closed: number[] = [];
		const engine = new Engine<NetworkEvent>({
			open: index => {
				network.open({ board: b, time: index, incident: null, webSlots: slots(1) });
				if (index === 0) network.admit(0, 1, 'read', 250);
				return undefined;
			},
			close: () => { closed.push(network.close().reads); },
			handle: (at, event) => network.handle(at, event),
		}, 1);
		network = new ServiceNetwork(memory, { schedule: (at, event) => engine.schedule(at, event), traffic: engine.traffic });
		// Before the request enters, nothing has happened; once it has, it is on its way and not yet answered.
		engine.advanceTo(250);
		expect(memory.lastTrace).toBeUndefined();
		engine.advanceTo(260);
		expect(engine.traffic.legs.length).toBeGreaterThan(0);
		expect(memory.lastTrace).toBeUndefined();
		engine.advanceTo(2000);
		expect(closed).toEqual([1, 0]);
		expect(memory.lastTrace).toMatchObject({ ok: true, start: 250 });
		expect(memory.lastTrace!.ms).toBeGreaterThan(0);
		expect(memory.lastTrace!.replies!.at(-1)!.at).toBe(250 + memory.lastTrace!.ms);
	});

	it('resumes a second with what each machine has spent, and adds only the difference when a grant grows', () => {
		const b = board(), memory = emptyNetwork();
		let network!: ServiceNetwork;
		const setup = (grant: number) => ({ board: b, time: 0, incident: null, webSlots: slots(grant) });
		const model = {
			open: () => {
				network.open(setup(1));
				for (let i = 0; i < 40; i++) network.admit(0, i + 1, 'read', i * 20);
				return undefined;
			},
			close: () => { network.close(); },
			handle: (at: number, event: NetworkEvent) => network.handle(at, event),
		};
		const engine = new Engine<NetworkEvent>(model, 1);
		const host = { schedule: (at: number, event: NetworkEvent) => engine.schedule(at, event), traffic: engine.traffic };
		network = new ServiceNetwork(memory, host);
		engine.advanceTo(500);
		const before = { ...memory.second!.budgets.app1 }, spent = before.cap - before.remaining, served = network.tally.reads;
		expect(spent).toBeGreaterThan(0);
		expect(served).toBeGreaterThan(0);

		// The same grant read again changes nothing.
		network.resume(setup(1));
		expect(memory.second!.budgets.app1).toEqual(before);
		// A larger machine with more worker slots has a larger grant; what was spent stays spent.
		const app = b.nodes.find(n => n.id === 'app1')!;
		resizeMachine(app, 2);
		network.resume(setup(8));
		const grown = memory.second!.budgets.app1;
		expect(grown.cap).toBeGreaterThan(before.cap);
		expect(grown.remaining).toBe(grown.cap - spent);
		// Taking the slots away leaves nothing to serve with, and the work done is still on the books.
		network.resume(setup(0));
		expect(memory.second!.budgets.app1).toEqual({ cap: 0, remaining: -spent });
		resizeMachine(app, -2);
		network.resume(setup(1));
		expect(memory.second!.budgets.app1).toEqual(before);

		// A network built again over the same plain data goes on with the second: its tally and cable meters stand.
		network.flush();
		network = new ServiceNetwork(memory, host);
		network.resume(setup(1));
		expect(network.tally.reads).toBe(served);
		expect(network.links.flow.get('clients>lb1')).toBeGreaterThan(0);
		engine.advanceTo(1000);
		expect(network.tally.reads).toBeGreaterThan(served);
	});
});

describe('NetworkTrial', () => {
	const read = (trial: NetworkTrial, b: ReturnType<typeof board>, time: number, offsets: number[], grant = 2, online = true) =>
		trial.second({ board: b, time, incident: null, webSlots: slots(grant), online },
			network => offsets.forEach((offset, i) => network.admit(0, time * 100 + i, 'read', offset)));

	it('counts a reply in the second it arrives, not the second the request was sent', () => {
		const trial = new NetworkTrial(), b = board();
		expect(read(trial, b, 0, [0, 999]).reads).toBe(1);
		expect(read(trial, b, 1, []).reads).toBe(1);
		expect(read(trial, b, 2, []).reads).toBe(0);
	});

	it('turns a request away at once when a machine has spent the work granted for the second', () => {
		const trial = new NetworkTrial(), b = board(), offered = 2 * serviceCapacity(b.nodes.find(n => n.id === 'app1')!);
		const tally = read(trial, b, 0, Array.from({ length: offered }, (_, i) => i), 1);
		const turnedAway = Object.values(trial.network.blocked).reduce((sum, n) => sum + n, 0);
		expect(tally.reads).toBeGreaterThan(0);
		expect(turnedAway).toBeGreaterThan(0);
		expect(tally.reads + tally.failed).toBe(offered);
		// The rest of the failures were dropped by a full cable on the way.
		expect(tally.failed).toBeGreaterThanOrEqual(turnedAway);
		expect(trial.memory.lastFailedRead).toMatchObject({ ok: false });
		// The grant is per second: the next second serves again, and nothing is turned away.
		expect(read(trial, b, 1, [0]).reads).toBe(1);
		expect(trial.network.blocked).toEqual({});
	});

	it('does not count a reply as served while the public service is switched off', () => {
		const trial = new NetworkTrial(), b = board();
		const tally = read(trial, b, 0, [0], 2, false);
		expect(tally).toMatchObject({ reads: 0, failed: 1 });
		expect(trial.memory.lastTrace?.failure).toBe('Public service offline.');
	});

	it('keeps caches, cable meters and pending work between seconds, and plays seconds in order only', () => {
		const trial = new NetworkTrial(), b = board();
		read(trial, b, 0, [0]);
		expect(trial.network.links.flow.get('clients>lb1')).toBe(1);
		// A skipped second is simply quiet.
		expect(read(trial, b, 3, [0]).reads).toBe(1);
		expect(() => read(trial, b, 2, [0])).toThrow(RangeError);
	});
});
