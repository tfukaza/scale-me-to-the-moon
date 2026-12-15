import { expect, it } from 'vitest';
import { Engine } from '../../engine/engine';
import { scheduleParcels, type ParcelTemplate } from '../cron';
import { piece, requestSlip, type RequestSlip } from '../order';

function setup() {
	const engine = new Engine<{ perform: () => void }>(
		{ open() {}, close() {}, handle: (_, event) => event.perform() },
		7143,
	);
	const clock = { at: (at: number, perform: () => void) => engine.schedule(at, { perform }) };
	return { engine, clock };
}

const poll: ParcelTemplate = { operation: 'Read', object: 'Receipt', address: 'job 17', parts: [] };

it('dispatches on the clock even while previous work is outstanding, regardless of step size', () => {
	function run(step: number) {
		const { engine, clock } = setup();
		const history: string[] = [];
		scheduleParcels(clock, { first: 500, every: 500, until: 2000 }, poll, (request) => {
			expect(request).toEqual(requestSlip(engine.now, 'Read', 'Receipt', 'job 17'));
			history.push('sent ' + engine.now);
			clock.at(engine.now + 750, () => history.push('done ' + engine.now));
		});
		for (let t = step; t < 3000; t += step) engine.advanceTo(t);
		engine.advanceTo(3000);
		return history;
	}
	const history = run(3000);
	expect(history).toEqual(['sent 500', 'sent 1000', 'done 1250', 'sent 1500', 'done 1750', 'done 2250']);
	expect(run(17)).toEqual(history);
});

it('takes a snapshot at setup and packs a fresh copy of the cargo for each write', () => {
	const { engine, clock } = setup();
	const part = { ...piece(4, 'T', 2) };
	const template = {
		operation: 'Create' as const,
		object: 'Package' as const,
		address: 'bay 3',
		parts: [part],
	};
	const schedule = { first: 0, every: 200, until: 201 };
	const sent: RequestSlip[] = [];
	scheduleParcels(clock, schedule, template, (request) => sent.push(request));
	template.address = 'bay 4';
	template.parts.push(piece(1, 'F'));
	part.revision++;
	schedule.every = 100;
	engine.advanceTo(202);
	expect(sent).toEqual(
		[0, 200].map((at) => requestSlip(at, 'Create', 'Package', 'bay 3', [piece(4, 'T', 2)])),
	);
	expect(sent[0].order.actual[0]).not.toBe(sent[1].order.actual[0]);
});

it('keeps only the next emission on the event queue and excludes a start at the cutoff', () => {
	const { engine, clock } = setup();
	scheduleParcels(clock, { first: 30, every: 1, until: 30 }, poll, () => expect.fail('outside the window'));
	scheduleParcels(clock, { first: 10, every: 100, until: 1_000_000 }, poll, () => {});
	engine.advanceTo(50);
	let pending = 0;
	engine.eachPending(() => pending++);
	expect(pending).toBe(1);
});

it('rejects invalid or non-advancing schedules before arming', () => {
	const { clock } = setup();
	for (const patch of [
		{ first: -1 },
		{ first: NaN },
		{ every: 0 },
		{ every: -1 },
		{ every: 0.5 },
		{ until: Infinity },
		{ until: -1 },
	]) {
		const schedule = { first: 0, every: 100, until: 500, ...patch };
		expect(() => scheduleParcels(clock, schedule, poll, () => {})).toThrow(RangeError);
	}
});
