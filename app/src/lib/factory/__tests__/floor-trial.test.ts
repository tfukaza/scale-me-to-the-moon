import { describe, expect, it } from 'vitest';
import { playBySecond, playIntervals, playSeconds } from '../floor/trial';
import { AccessSession } from '../access-session';
import { accessScenarios } from '../access-scenarios';
import { FieldSession } from '../field-db/session';
import { databaseScenarios } from '../field-db/scenarios';
import { LinkExchange } from '../link-exchange';

/** A model with a clock that stops for good at `end`. */
function clock(end = Infinity) {
	const model = { now: 0, log: [] as string[], play: (until: number) => { model.now = Math.min(until, end); } };
	return model;
}

describe('playBySecond', () => {
	it('opens and closes each second once, whatever the size of the slices', () => {
		const readings = [1000, 250, 17, 7.3].map(slice => {
			const model = clock();
			for (let to = slice; model.now < 3500; to += slice)
				playBySecond(model, Math.min(to, 3500), model.play, () => model.log.push('closed ' + model.now), () => model.log.push('opening ' + model.now));
			return model.log;
		});
		expect(readings[0]).toEqual(['opening 0', 'closed 1000', 'opening 1000', 'closed 2000', 'opening 2000', 'closed 3000', 'opening 3000']);
		for (const log of readings) expect(log).toEqual(readings[0]);
	});

	it('leaves a second that has ended closed and the next one not begun', () => {
		const model = clock();
		playBySecond(model, 2000, model.play, () => model.log.push('closed'), () => model.log.push('opening'));
		expect(model.now).toBe(2000);
		expect(model.log).toEqual(['opening', 'closed', 'opening', 'closed']);
	});

	it('stops when the model does', () => {
		const model = clock(1400);
		playBySecond(model, 5000, model.play, () => model.log.push('closed ' + model.now));
		expect(model.now).toBe(1400);
		expect(model.log).toEqual(['closed 1000']);
	});
});

describe('playIntervals', () => {
	it('plays an interval as the clock enters it and not before', () => {
		const model = clock(), step = () => { model.now += 250; };
		expect(playIntervals(0, () => model.now, step)).toBe(0);
		expect(model.now).toBe(0);
		expect(playIntervals(1, () => model.now, step)).toBe(1);
		expect(model.now).toBe(250);
		expect(playIntervals(250, () => model.now, step)).toBe(250);
		expect(model.now).toBe(250);
		expect(playIntervals(1000, () => model.now, step)).toBe(1000);
		expect(model.now).toBe(1000);
	});

	it('returns where a model stopped for good', () => {
		const model = clock(), step = () => { if (model.now < 500) model.now += 250; };
		expect(playIntervals(2000, () => model.now, step)).toBe(500);
		expect(playIntervals(3000, () => model.now, step)).toBe(500);
	});
});

describe('playSeconds', () => {
	it('finishes the second under way, then plays whole seconds', () => {
		const asked: number[] = [];
		const trial = { now: 2300, advanceTo(ms: number) { asked.push(ms); trial.now = ms; } };
		playSeconds(trial, 3);
		expect(asked).toEqual([3000, 4000, 5000]);
	});
});

describe('models a bay plays by the ms', () => {
	it('answers an access session the same in slices as in whole seconds', () => {
		for (const scenario of accessScenarios) {
			const whole = new AccessSession(scenario), sliced = new AccessSession(scenario);
			whole.finish();
			for (let to = 17; !sliced.done; to += 17) sliced.advanceTo(to);
			expect(sliced.snapshot()).toEqual(whole.snapshot());
			expect(sliced.time).toBe(whole.time);
		}
	});

	it('counts an access session\'s whole seconds between two of them', () => {
		const session = new AccessSession(accessScenarios[0]);
		session.advanceTo(1700);
		expect(session.now).toBe(1700);
		expect(session.time).toBe(1);
		session.tick();
		expect(session.now).toBe(2000);
	});

	it('plays a field session and a link exchange the same in slices as in whole seconds', () => {
		for (const definition of databaseScenarios) {
			const whole = new FieldSession(definition), sliced = new FieldSession(definition);
			while (!whole.done) whole.tick(1000);
			for (let to = 16.7; !sliced.done; to += 16.7) sliced.advanceTo(Math.floor(to), Math.floor(to) % 1000 === 0);
			expect(sliced.snapshot()).toEqual(whole.snapshot());
		}
		const whole = new LinkExchange(), sliced = new LinkExchange();
		while (!whole.done) whole.tick();
		for (let to = 23; !sliced.done; to += 23) sliced.advanceTo(to);
		expect(sliced.snapshot()).toEqual(whole.snapshot());
	});
});
