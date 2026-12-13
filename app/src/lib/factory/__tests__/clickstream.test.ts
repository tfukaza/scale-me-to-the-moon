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

describe('the click pipeline\'s packets', () => {
	const steady = clickProfiles.find(profile => profile.id === 'steady')!;
	/** A packet's crossings and stays in the order they happen. A stay that starts with a crossing comes first. */
	const journey = (sim: Clickstream, id: number) => [
		...sim.traffic.stays.filter(stay => stay.id === id).map(stay => ({ at: stay.arrive, what: '@ ' + stay.node + ' ' + stay.arrive + '-' + stay.end })),
		...sim.traffic.legs.filter(leg => leg.id === id).map(leg => ({ at: leg.t0, what: (leg.reply ? '< ' : '> ') + leg.cable + ' ' + leg.t0 + '-' + leg.t1 })),
	].sort((a, b) => a.at - b.at).map(entry => entry.what);

	it('carries an inline click to the store and its redirect back, ending when the model delivers it', () => {
		const sim = new Clickstream(starterPipeline(), 7143, 0, steady);
		sim.tick();
		expect(sim.redirectTimes[0]).toBe(160);
		expect(journey(sim, 1)).toEqual([
			'> clients>redirect 0-4', '@ redirect 4-4', '> redirect>workers 4-8', '@ workers 8-12', '> workers>sink 12-16', '@ sink 16-125',
			'< workers>sink 125-129', '< redirect>workers 129-133', '@ redirect 133-156', '< clients>redirect 156-160',
		]);
		expect(sim.traffic.legs.every(leg => !leg.lost)).toBe(true);
	});

	it('answers a buffered visitor at once while the count goes on as a job of its own', () => {
		const sim = new Clickstream({ ...buffered }, 7143, 0, steady);
		sim.tick();
		expect(sim.redirectTimes[0]).toBe(50);
		expect(journey(sim, 1)).toEqual(['> clients>redirect 0-4', '@ redirect 4-46', '< clients>redirect 46-50']);
		expect(journey(sim, -1)).toEqual(['> redirect>workers 4-8', '@ workers 8-8', '> workers>sink 8-12', '@ sink 12-125', '< workers>sink 125-129']);
		expect(sim.traffic.legs.find(leg => leg.id === -1)).toMatchObject({ kind: 'job', key: 1 });
	});

	it('records as many requests and redirects as the model counts, second by second', () => {
		for (const config of [starterPipeline(), buffered, { ...buffered, mirror: true }]) {
			const sim = new Clickstream({ ...config }, 7143, 10, clickProfiles[0]);
			let requests = 0, redirects = 0;
			while (!sim.done) {
				const from = sim.reached;
				sim.tick();
				const door = sim.traffic.legs.filter(leg => leg.cable === 'clients>redirect');
				requests += door.filter(leg => !leg.reply && leg.t0 >= from && leg.t0 < sim.reached).length;
				redirects += door.filter(leg => leg.reply && leg.t1 > from && leg.t1 <= sim.reached).length;
				expect([requests, redirects]).toEqual([sim.arrived, sim.acknowledged]);
			}
			expect(sim.arrived).toBeGreaterThan(400);
			// Nothing is left on the floor once the pipeline has drained.
			expect(sim.traffic.stays.filter(stay => stay.end === Infinity)).toHaveLength(sim.outstanding.size);
		}
	});

	it('turns an inline visitor away while no store is in reach, and loses the count the cut caught', () => {
		const sim = new Clickstream(starterPipeline(), 7143, 0, clickProfiles[0]);
		while (sim.time < sim.incident.start + 1) sim.tick();
		const cut = sim.incident.start * 1000;
		const refused = sim.traffic.stays.filter(stay => stay.rejected && stay.arrive >= cut);
		expect(refused.length).toBeGreaterThan(0);
		expect(refused.every(stay => stay.node === 'redirect')).toBe(true);
		const caught = sim.traffic.stays.filter(stay => stay.node === 'sink' && stay.lost);
		for (const stay of caught) expect(stay.end).toBe(cut);
	});

	it('keeps a buffered click waiting at the workers through the cut and counts it after', () => {
		const sim = new Clickstream({ ...buffered }, 7143, 10, clickProfiles[0]);
		while (sim.time < sim.incident.start + 2) sim.tick();
		const waiting = sim.traffic.stays.filter(stay => stay.end === Infinity);
		expect(waiting.length).toBe(sim.backlog);
		expect(waiting.every(stay => stay.node === 'workers' && stay.kind === 'job')).toBe(true);
		while (!sim.done) sim.tick();
		expect(sim.backlog).toBe(0);
		expect(sim.traffic.stays.some(stay => stay.end === Infinity)).toBe(false);
	});

	it('loses an inline visitor who is still waiting when the deadline passes', () => {
		const sim = new Clickstream({ ...starterPipeline(), workers: 1 }, 7143, 0, clickProfiles[0]);
		while (sim.time < 17) sim.tick();
		expect(sim.missing).toBeGreaterThan(0);
		const left = sim.traffic.stays.filter(stay => stay.node === 'redirect' && stay.lost && !stay.rejected);
		expect(left.length).toBeGreaterThan(0);
		// The visitor arrived a hop after the click and gave up at the first millisecond past 200.
		for (const stay of left) expect(stay.end - stay.arrive).toBe(201 - 4);
	});
});

