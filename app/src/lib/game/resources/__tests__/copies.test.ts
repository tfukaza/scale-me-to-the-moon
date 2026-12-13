import { describe, expect, it } from 'vitest';
import { CopyGroup, ScaleSignal, type GroupLimits } from '../copies';

const limits = (minimum: number, maximum: number, auto = true): GroupLimits => ({ minimum, maximum, auto });
const group = (policy: GroupLimits, prewarmed = true) => new CopyGroup(policy, 5000, () => ({ served: 0 }), prewarmed);
const phases = (copies: CopyGroup<unknown>) => copies.copies.map(copy => copy.phase);

describe('ScaleSignal', () => {
	it('calls for a copy after two busy periods in a row and starts counting again once acted on', () => {
		const signal = new ScaleSignal();
		signal.observe(85, 1, 100);
		expect(signal.grow).toBe(false);
		signal.observe(84, 1, 100);
		signal.observe(90, 1, 100);
		expect(signal.grow).toBe(false);
		signal.observe(90, 1, 100);
		expect(signal.grow).toBe(true);
		signal.grew();
		expect(signal.grow).toBe(false);
	});

	it('lets a copy go after five quiet periods, unless the group may not shrink', () => {
		const signal = new ScaleSignal(), pinned = new ScaleSignal();
		for (let period = 0; period < 5; period++) {
			expect(signal.shrink).toBe(false);
			// Two copies of 100: one alone would run at 64%, under the 65% line.
			signal.observe(64, 2, 100);
			pinned.observe(64, 2, 100, false);
		}
		expect(signal.shrink).toBe(true);
		expect(pinned.shrink).toBe(false);
	});

	it('never calls an idle group with no copies busy, and reads its thresholds from the rule', () => {
		const idle = new ScaleSignal();
		idle.observe(0, 0, 100);
		idle.observe(0, 0, 100);
		expect(idle.grow).toBe(false);
		const eager = new ScaleSignal({ busyShare: 0.5, busyPeriods: 1, quietShare: 0.2, quietPeriods: 1 });
		eager.observe(50, 1, 100);
		expect(eager.grow).toBe(true);
	});
});

describe('CopyGroup', () => {
	it('starts with its minimum ready and takes the startup time to ready a new copy', () => {
		const copies = group(limits(1, 3));
		expect(phases(copies)).toEqual(['ready']);
		expect(copies.add(2000)).toBe(true);
		copies.advance(6999);
		expect(phases(copies)).toEqual(['ready', 'starting']);
		copies.advance(7000);
		expect(phases(copies)).toEqual(['ready', 'ready']);
	});

	it('refuses a copy over its maximum and reuses the lowest free place', () => {
		const copies = group(limits(2, 2));
		expect(copies.add(0)).toBe(false);
		const crashed = copies.crash(1000, copies.copies[0].id);
		expect(crashed?.slot).toBe(0);
		// The group is under its minimum, so a replacement starts at once in the place that came free.
		expect(copies.copies.map(copy => [copy.slot, copy.phase])).toEqual([[1, 'ready'], [0, 'starting']]);
	});

	it('keeps a draining copy until its grace period and its accepted work are both over', () => {
		const copies = group(limits(1, 2));
		copies.add(0, true);
		copies.copies[1].busyUntil = 4200;
		expect(copies.drainOne(3000)).toBe(true);
		copies.advance(4000);
		expect(phases(copies)).toEqual(['ready', 'draining']);
		copies.advance(4200);
		expect(phases(copies)).toEqual(['ready']);
		// One ready copy is the minimum: it cannot be drained.
		expect(copies.drainOne(5000)).toBe(false);
	});

	it('hands requests to ready copies in turn and skips the rest', () => {
		const copies = group(limits(2, 4));
		copies.add(0, true);
		copies.add(0);
		// Places 0 and 1 stay ready, 2 drains and 3 is still starting.
		expect(copies.drainOne(0)).toBe(true);
		const turns = Array.from({ length: 4 }, () => copies.next()!.slot);
		expect(turns).toEqual([1, 0, 1, 0]);
		expect(group(limits(0, 2), false).next()).toBeUndefined();
	});

	it('autoscales: one more copy after two busy periods, none while one is starting, one fewer after five quiet ones', () => {
		const copies = group(limits(1, 3));
		expect(copies.autoscale(90, 100, 1000)).toBeUndefined();
		expect(copies.autoscale(90, 100, 2000)).toBe('grow');
		expect(copies.autoscale(90, 100, 3000)).toBeUndefined();
		expect(copies.autoscale(90, 100, 4000)).toBeUndefined();
		expect(copies.copies).toHaveLength(2);
		copies.advance(7000);
		const steps = Array.from({ length: 5 }, (_, period) => copies.autoscale(10, 100, 8000 + period * 1000));
		expect(steps).toEqual([undefined, undefined, undefined, undefined, 'shrink']);
		expect(phases(copies)).toEqual(['ready', 'draining']);
		expect(group(limits(1, 3, false)).autoscale(500, 100, 1000)).toBeUndefined();
	});

	it('rolls a new release in one extra copy at a time and finishes when no old copy is left', () => {
		const copies = group(limits(2, 2, false));
		copies.deploy(true);
		const steps: (string | undefined)[] = [];
		for (let at = 1000; at <= 16000; at += 1000) {
			copies.advance(at);
			steps.push(copies.control(10, 100, at));
		}
		expect(steps.filter(Boolean)).toEqual(['surge', 'drain', 'surge', 'drain', 'rolled']);
		expect(copies.copies.map(copy => [copy.phase, copy.revision])).toEqual([['ready', 2], ['ready', 2]]);
	});

	it('keeps the previous release in service when the new one never becomes ready', () => {
		const copies = group(limits(1, 1, false));
		copies.deploy(false);
		expect(copies.control(10, 100, 1000)).toBe('surge');
		copies.advance(5000);
		expect(copies.control(10, 100, 5000)).toBeUndefined();
		copies.advance(6000);
		expect(copies.control(10, 100, 6000)).toBe('unready');
		expect(copies.copies.map(copy => [copy.phase, copy.revision])).toEqual([['ready', 1], ['starting', 2]]);
		// A further release replaces the candidate that never served.
		copies.deploy(true);
		expect(copies.copies).toHaveLength(1);
	});

	it('moves the desired count with the load when automatic, and by hand otherwise', () => {
		const auto = group(limits(1, 3));
		auto.control(90, 100, 1000);
		expect(auto.control(90, 100, 2000)).toBe('start');
		expect(auto.desired).toBe(2);
		const manual = group(limits(1, 4, false));
		manual.setDesired(3, 0);
		expect(phases(manual)).toEqual(['ready', 'starting', 'starting']);
		manual.setDesired(9, 0);
		expect(manual.desired).toBe(4);
	});
});
