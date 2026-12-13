import { describe, expect, it } from 'vitest';
import { Engine, type EngineOptions } from '../engine';

type Event = { name: string; again?: number };

/** A model that plans two arrivals per interval at random moments and logs everything it is told. */
function makeRun(seed = 19, options: EngineOptions<Event> = {}) {
	const log: string[] = [];
	const engine: Engine<Event, number, { served: number }> = new Engine<Event, number, { served: number }>({
		open(index) {
			log.push('open ' + index);
			for (let i = 0; i < 2; i++) {
				const at = (index + engine.random()) * engine.intervalMs;
				engine.schedule(at, { name: 'arrival ' + engine.allocateId(), again: 30 });
			}
			return index * 10;
		},
		close(index, carried) { log.push('close ' + index + ' with ' + carried); },
		handle(at, event) {
			log.push(event.name + ' at ' + at.toFixed(3));
			const state = engine.states.get('app') ?? { served: 0 };
			engine.states.set('app', state);
			state.served++;
			if (event.again) engine.schedule(at + event.again, { name: 'reply to ' + event.name });
		},
	}, seed, options);
	return { engine, log };
}
function play(stepMs: number, untilMs: number, seed = 19) {
	const { engine, log } = makeRun(seed);
	while (engine.now < untilMs) engine.advanceTo(Math.min(untilMs, engine.now + stepMs));
	return log;
}

describe('Engine', () => {
	it('opens and closes each interval in turn, and rests on a boundary with the next one not begun', () => {
		const { engine, log } = makeRun();
		expect(engine.opened).toBe(false);
		expect(engine.advanceTo(400)).toBe(0);
		expect(engine.opened).toBe(true);
		expect(log[0]).toBe('open 0');
		expect(engine.advanceTo(2000)).toBe(2);
		expect(engine.now).toBe(2000);
		expect(engine.interval).toBe(2);
		expect(engine.opened).toBe(false);
		expect(engine.closed).toBe(2);
		expect(log.filter(line => /^(open|close)/.test(line))).toEqual(['open 0', 'close 0 with 0', 'open 1', 'close 1 with 10']);
		expect(engine.advanceTo(2000)).toBe(0);
		expect(engine.advanceTo(1500)).toBe(0);
	});

	it('gives the same run whatever the step size', () => {
		const whole = play(1000, 5000);
		expect(whole.length).toBeGreaterThan(25);
		for (const stepMs of [1, 7, 50, 333.25]) expect(play(stepMs, 5000), stepMs + ' ms').toEqual(whole);
		expect(play(1000, 5000, 20)).not.toEqual(whole);
	});

	it('runs a command applied on a boundary after that interval has opened and before its arrivals', () => {
		const { engine, log } = makeRun();
		engine.schedule(1000, { name: 'arrival on the boundary' });
		engine.advanceTo(1000);
		engine.apply({ name: 'edit' });
		engine.advanceTo(1001);
		const from = log.indexOf('close 0 with 0');
		expect(log.slice(from, from + 4)).toEqual(['close 0 with 0', 'open 1', 'edit at 1000.000', 'arrival on the boundary at 1000.000']);
	});

	it('runs commands known in advance before the opening of their moment', () => {
		const { engine, log } = makeRun(19, { commands: [{ at: 0, event: { name: 'cut' } }, { at: 1000, event: { name: 'repair' } }] });
		engine.advanceTo(1500);
		expect(log.slice(0, 2)).toEqual(['cut at 0.000', 'open 0']);
		const repair = log.indexOf('repair at 1000.000');
		expect(log[repair - 1]).toBe('close 0 with 0');
		expect(log[repair + 1]).toBe('open 1');
	});

	it('stops at the end of a graded run with its last interval closed', () => {
		const { engine, log } = makeRun(19, { durationMs: 2000, intervalMs: 500 });
		expect(engine.done).toBe(false);
		expect(engine.advanceTo(60_000)).toBe(4);
		expect(engine.now).toBe(2000);
		expect(engine.done).toBe(true);
		expect(log.filter(line => line.startsWith('open'))).toEqual(['open 0', 'open 1', 'open 2', 'open 3']);
		expect(log.at(-1)).toBe('close 3 with 30');
		expect(engine.advanceTo(90_000)).toBe(0);
		expect(() => makeRun(19, { intervalMs: 0 })).toThrow();
		expect(() => makeRun(19, { durationMs: -1 })).toThrow();
	});

	it('keeps each named random stream apart from the main one and from the others', () => {
		const { engine } = makeRun();
		const plain = makeRun().engine;
		const faults = engine.stream('faults'), keys = engine.stream('keys');
		const drawn = [faults(), faults(), keys(), faults()];
		for (const draw of drawn) expect(draw).toBeGreaterThanOrEqual(0), expect(draw).toBeLessThan(1);
		expect(new Set(drawn).size).toBe(4);
		// Drawing from a named stream does not move the main stream.
		expect(engine.random()).toBe(plain.random());
		// The same name continues the same stream, whoever asks.
		const again = makeRun().engine.stream('faults');
		expect([again(), again()]).toEqual(drawn.slice(0, 2));
		expect(engine.stream('faults')()).not.toBe(drawn[0]);
		expect(makeRun(20).engine.stream('faults')()).not.toBe(drawn[0]);
	});

	it('carries a run on from a save taken at any moment, named streams included', () => {
		const whole = makeRun();
		whole.engine.stream('faults')();
		whole.engine.advanceTo(6000);
		const expected = [...whole.log, whole.engine.stream('faults')()];
		for (const saveAt of [0, 437.5, 1000, 2999, 3000]) {
			const first = makeRun();
			first.engine.stream('faults')();
			first.engine.advanceTo(saveAt);
			const saved = JSON.parse(JSON.stringify({ clock: first.engine.checkpoint(), states: [...first.engine.states] }));
			const second = makeRun(7);
			second.log.length = 0;
			second.engine.restore(saved.clock, new Map(saved.states));
			expect(second.engine.now).toBe(saveAt);
			expect(second.engine.opened).toBe(saveAt % 1000 !== 0);
			second.engine.advanceTo(6000);
			expect([...first.log, ...second.log, second.engine.stream('faults')()], saveAt + ' ms').toEqual(expected);
			expect(second.engine.states.get('app')).toEqual(whole.engine.states.get('app'));
		}
	});

	it('opens the next interval first when a save holds neither end of one', () => {
		const first = makeRun();
		first.engine.advanceTo(2000);
		const saved = first.engine.checkpoint();
		const second = makeRun();
		second.log.length = 0;
		second.engine.restore({ ...saved, streams: undefined, events: saved.events.filter(({ value }) => !('clock' in value)) }, new Map());
		second.engine.advanceTo(2001);
		expect(second.log[0]).toBe('open 2');
	});

	it('refuses a damaged save and stays as it was', () => {
		const { engine, log } = makeRun();
		engine.advanceTo(1500);
		const saved = engine.checkpoint();
		expect(() => engine.restore({ ...saved, streams: [['faults', -1]] }, new Map())).toThrow();
		expect(() => engine.restore({ ...saved, nextId: 0 }, new Map())).toThrow();
		expect(engine.now).toBe(1500);
		expect(engine.opened).toBe(true);
		const before = log.length;
		engine.advanceTo(2000);
		expect(log.slice(before).at(-1)).toBe('close 1 with 10');
	});
});
