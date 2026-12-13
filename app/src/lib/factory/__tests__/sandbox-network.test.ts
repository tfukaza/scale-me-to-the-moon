import { describe, expect, it } from 'vitest';
import { Engine } from '../../game/engine/engine';
import { NetworkTrial, ServiceNetwork, emptyNetwork, maxQueueWaitMs, type NetworkEvent } from '../sandbox-network';
import { machines, resizeMachine, serviceCapacity, starter } from '../topology';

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
		expect(Math.round(memory.lastTrace!.replies!.at(-1)!.at - 250)).toBe(memory.lastTrace!.ms);
	});

	it('resumes a second with the work each machine holds and the worker slots in force', () => {
		const b = board(), memory = emptyNetwork();
		let network!: ServiceNetwork;
		const setup = (grant: number) => ({ board: b, time: 0, incident: null, webSlots: slots(grant) });
		const model = {
			open: () => {
				network.open(setup(1));
				// More than one worker slot serves in a second, so the app builds a queue.
				for (let i = 0; i < 120; i++) network.admit(0, i + 1, 'read', i * 8);
				return undefined;
			},
			close: () => { network.close(); },
			handle: (at: number, event: NetworkEvent) => network.handle(at, event),
		};
		const engine = new Engine<NetworkEvent>(model, 1);
		const host = { schedule: (at: number, event: NetworkEvent) => engine.schedule(at, event), traffic: engine.traffic };
		network = new ServiceNetwork(memory, host);
		engine.advanceTo(500);
		const app = b.nodes.find(n => n.id === 'app1')!;
		const waiting = network.queued(app, engine.now), served = network.tally.reads;
		expect(waiting).toBeGreaterThan(0);
		expect(served).toBeGreaterThan(0);

		// The same floor read again changes nothing: the app still holds its queue.
		network.resume(setup(1));
		expect(network.queued(app, engine.now)).toBe(waiting);
		// A larger app with more worker slots serves the requests that arrive from now on faster. Work already
		// given a turn keeps it.
		const busyUntil = memory.machines.app1.free;
		resizeMachine(app, 1);
		network.resume(setup(2));
		expect(memory.machines.app1.free).toBe(busyUntil);
		expect(network.queued(app, engine.now)).toBeGreaterThan(waiting);
		// With no worker slot for web requests the app turns away whatever reaches it.
		network.resume(setup(0));
		const turnedAway = network.blocked.app1 ?? 0;
		engine.advanceTo(600);
		expect(network.blocked.app1).toBeGreaterThan(turnedAway);
		expect(memory.machines.app1.free).toBe(busyUntil);

		// A network built again over the same plain data goes on with the second: its queue, tally and cable meters stand.
		resizeMachine(app, -1);
		network.flush();
		network = new ServiceNetwork(memory, host);
		network.resume(setup(1));
		expect(network.tally.reads).toBeGreaterThanOrEqual(served);
		expect(network.links.flow.get('clients>lb1')).toBeGreaterThan(0);
		const before = network.tally.reads;
		engine.advanceTo(1000);
		expect(network.tally.reads).toBeGreaterThan(before);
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

	it('queues requests at a busy machine and turns away those that would wait too long', () => {
		const trial = new NetworkTrial(), b = board(), rate = machines.app.capacity, offered = 2 * serviceCapacity(b.nodes.find(n => n.id === 'app1')!);
		// One worker slot serves `rate` requests a second, and far more arrive late in the second.
		const first = read(trial, b, 0, Array.from({ length: offered }, (_, i) => 640 + 2 * i), 1);
		const turnedAway = trial.network.blocked.app1 ?? 0;
		expect(first.reads).toBeGreaterThan(0);
		expect(first.reads).toBeLessThanOrEqual(rate);
		expect(turnedAway).toBeGreaterThan(0);
		expect(trial.memory.lastFailedRead).toMatchObject({ ok: false });
		// The app holds at most the work it can start within the wait limit, and goes on with it in the next second.
		expect(trial.network.queued(b.nodes.find(n => n.id === 'app1')!, 1000)).toBeLessThanOrEqual(Math.ceil(rate * maxQueueWaitMs / 1000));
		const second = read(trial, b, 1, []);
		expect(second.reads).toBeGreaterThan(0);
		// Every request is answered, turned away or dropped by a full cable on the way.
		expect(first.reads + first.failed + second.reads + second.failed).toBe(offered);
		// The queue has drained: the next request is served at once, and nothing is turned away.
		expect(read(trial, b, 2, [0]).reads).toBe(1);
		expect(trial.network.blocked).toEqual({});
	});

	it('keeps serving at the slowest machine\'s rate while more arrives than it can serve', () => {
		const trial = new NetworkTrial(), b = board(), rate = serviceCapacity(b.nodes.find(n => n.id === 'db1')!);
		const offsets = Array.from({ length: 3 * rate }, (_, i) => i * 1000 / (3 * rate));
		let served = 0;
		for (let second = 0; second < 7; second++) served += read(trial, b, second, second < 5 ? offsets : [], 1).reads;
		// A request that waited its turn at the app is still taken by the database behind it, so the floor answers
		// what its slowest machine can serve, not only the requests that happened to wait least.
		expect(served).toBeGreaterThan(5 * rate * 0.9);
		expect(served).toBeLessThan(6.5 * rate);
	});

	it('halves a database under disk pressure and takes a device that is down out of service', () => {
		const offsets = Array.from({ length: 50 }, (_, i) => i * 20);
		const run = (kind: 'disk-pressure' | 'device-down' | null) => {
			const trial = new NetworkTrial(), b = board();
			let reads = 0;
			for (let time = 0; time < 4; time++) reads += trial.second({ board: b, time, webSlots: slots(2),
				incident: kind && { kind, target: 'db1', label: 'Primary', start: 0, end: 4, seed: 1 } },
				network => { if (time < 3) offsets.forEach((offset, i) => network.admit(1 + time * 100 + i, time * 100 + i, 'read', offset)); }).reads;
			return reads;
		};
		const healthy = run(null), slowed = run('disk-pressure');
		expect(healthy).toBe(150);
		expect(slowed).toBeLessThan(healthy * 0.75);
		expect(slowed).toBeGreaterThan(healthy * 0.4);
		expect(run('device-down')).toBe(0);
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
