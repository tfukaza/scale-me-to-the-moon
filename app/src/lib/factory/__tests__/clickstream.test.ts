import { describe, expect, it } from 'vitest';
import { Clickstream, clickProfiles, starterPipeline, type Pipeline } from '../clickstream';

const buffered: Pipeline = { ...starterPipeline(), mode: 'buffered' };
const totals = (sim: Clickstream) => ({
	time: sim.time, arrived: sim.arrived, acknowledged: sim.acknowledged, onTime: sim.onTime, missing: sim.missing,
	counted: sim.counted, backlog: sim.backlog, history: sim.history, waits: sim.settlementWait, dashboard: sim.dashboard,
});

describe('the click pipeline clock', () => {
	it('plays every whole second that has ended, whatever stride the host takes', () => {
		for (const config of [starterPipeline(), buffered]) {
			const ticked = new Clickstream({ ...config }, 7143, 0, clickProfiles[0]), strode = new Clickstream({ ...config }, 7143, 0, clickProfiles[0]);
			for (let second = 0; second < 30; second++) ticked.tick();
			// 30.9 s have passed: thirty seconds are over, the next is not.
			strode.advanceTo(30_900);
			expect(strode.reached).toBe(30_000);
			expect(totals(strode)).toEqual(totals(ticked));
		}
	});

	it('stops at the end of the trial and its drain', () => {
		const sim = new Clickstream({ ...buffered }, 7143, 10, clickProfiles[0]);
		sim.advanceTo(10_000_000);
		expect(sim.done).toBe(true);
		expect(sim.time).toBe(70);
		expect(sim.history).toHaveLength(70);
		sim.tick();
		expect(sim.time).toBe(70);
	});

	it('sends a practice volume for one second in place of the profile and then returns to it', () => {
		const sim = new Clickstream({ ...buffered }, 7143, 0, clickProfiles[0]);
		sim.tick(5);
		expect(sim.arrived).toBe(5);
		sim.tick();
		expect(sim.arrived).toBe(5 + clickProfiles[0].base);
	});
});

describe('counts on their way to a store that goes away', () => {
	it('puts a buffered click back in line and counts it once the link returns', () => {
		const sim = new Clickstream({ ...buffered, workers: 1 }, 7143, 20, { ...clickProfiles[0], outage: [2, 4] });
		while (sim.time < 2) sim.tick();
		const before = sim.counted;
		sim.tick();
		sim.tick();
		// Nothing lands while the only store is out of reach, and no accepted click is dropped.
		expect(sim.counted).toBe(before);
		expect(sim.backlog).toBeGreaterThan(0);
		while (!sim.done) sim.tick();
		expect(sim.counted).toBe(sim.acknowledged);
		expect(sim.duplicateReceipts).toBe(0);
		expect(sim.outstanding.size).toBe(0);
	});

	it('gives an inline visitor no redirect when there is no store to count in', () => {
		const sim = new Clickstream({ ...starterPipeline(), workers: 1 }, 7143, 0, { ...clickProfiles[0], outage: [2, 4] });
		while (sim.time < 2) sim.tick();
		const arrived = sim.arrived, missing = sim.missing;
		sim.tick();
		expect(sim.missing - missing).toBe(sim.arrived - arrived);
	});
});
