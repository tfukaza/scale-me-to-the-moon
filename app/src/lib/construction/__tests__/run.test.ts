import { expect, it } from 'vitest';
import { editions, credits, recovery } from '../profiles';
import { ConstructionRun } from '../run';
import type { ConstructionScenario, ProcessingGraph } from '../kit';
import { plan } from '../../campaign/feeds-plan';
import { starter } from '../../campaign/feeds-design';
const push: ProcessingGraph = { ...editions[0].starter, query: ['copy', null, null, null] };
const pull: ProcessingGraph = { ...editions[0].starter, publish: [null, null, null, null] };
const mixed: ProcessingGraph = {
	...push,
	publish: ['small', 'expand', 'send', null],
	query: ['copy', 'follow', 'large', 'read'],
};
const safe: ProcessingGraph = { ...credits.starter, consume: ['valid', 'once', 'ack', null] };
function play(s: ConstructionScenario, g: ProcessingGraph, step = 16000) {
	const run = new ConstructionRun(s, g);
	for (let at = step; at < s.duration; at += step) run.engine.advanceTo(at);
	run.engine.advanceTo(s.duration);
	return run.snapshot();
}
it('measures paired workloads including competing designs', () => {
	const goals = ['assemble-list', 'prepare-list', 'delivery-backlog', 'mixed-audience'];
	editions.forEach((s, i) => {
		for (const [name, g] of Object.entries({ push, pull, mixed })) {
			const b = starter(goals[i]),
				app = b.nodes.find((n) => n.tool === 'app')!;
			Object.assign(app.settings, {
				feedMode: name === 'pull' ? 'Build on read' : 'Prepare on publish',
				deliveryMax: name === 'mixed' ? '32' : name === 'pull' ? 'Never' : 'Always',
				directAbove: name === 'mixed' ? '32' : name === 'push' ? 'None' : 'All',
				readList: name === 'pull' ? 'Disabled' : 'Enabled',
			});
			const { model, duration } = plan(goals[i], b, 7143);
			model.advanceTo(duration);
			const actual = play(s, g);
			const baseline = model.metrics();
			if (name !== 'mixed' || i >= 2) {
				expect(actual.percent).toBeCloseTo(baseline['Timely current lists (%)']);
				expect(actual.writes).toBe(baseline['List writes']);
				expect(actual.pending).toBe(baseline['Pending updates']);
				expect(actual.longest).toBeCloseTo(baseline['Longest visit (ms)'] - 2);
			}
			expect(actual.pass).toBe([['pull'], ['push', 'mixed'], ['pull'], ['mixed']][i].includes(name));
		}
	});
});
it('returns an empty query after the round trip without reserving the database', () => {
	const result = play(editions[0], { ...push, query: [null, null, null, null] });
	expect(result.lookups).toBe(0);
	expect(result.longest).toBe(16);
	expect(result.pass).toBe(false);
});
it('handles early acknowledgement, wrong key, repeated delivery, invalid rows and alternative unique keys', () => {
	for (const op of ['once', 'pair', 'append', 'group'] as const) {
		const result = play(credits, { ...safe, consume: ['valid', op, 'ack', null] });
		expect(result.quarantined).toBe(1);
		expect(result.pass).toBe(op === 'pair' || op === 'once');
	}
	expect(play(credits, credits.starter).pass).toBe(false);
	expect(play(credits, { ...safe, consume: ['valid', 'ack', 'once', null] }).settled).toBe(5);
});
it('replays the same events across frame sizes, text and target changes', () => {
	for (const [s, g] of [
		[credits, safe],
		[editions[3], mixed],
	] as const) {
		const a = play(s, g);
		expect(play({ ...s, title: 'x', brief: 'y' }, g, 16.67)).toEqual(a);
		expect(play({ ...s, targets: { ...s.targets, writes: 0 } }, g)).toEqual({ ...a, pass: false });
	}
});
it('charges contention and reports missing rows, duplicate reads and illegal wiring', () => {
	const s = editions[3];
	expect(play(s, pull).longest).toBeGreaterThan(200);
	expect(play(s, { ...mixed, query: push.query }).missing).toBeGreaterThan(0);
	expect(play(s, { ...mixed, query: ['copy', 'follow', 'read', null] }).duplicates).toBeGreaterThan(0);
	expect(() => play(s, { ...mixed, query: ['ack'] })).toThrow();
	expect(() => play(s, { ...mixed, query: ['ack', null, null, null] })).toThrow();
});

it('rejects cycles and changes actual work when a cable skips a socket', () => {
	expect(() => play(credits, { ...safe, routes: { consume: [1, 0, 3, 4] } })).toThrow('forward');
	expect(play(credits, { ...safe, routes: { consume: [2, 2, 3, 4] } }).writes).toBe(0);
});
it('retains the timing dilemma under a shard outage', () => {
	for (const tries of [2, 3, 6])
		for (const retry of [0, 1000, 2000, 4000]) {
			const r = play(recovery, { ...safe, tries, retry });
			expect(r.pass).toBe(['2/4000', '3/1000', '3/2000', '6/0'].includes(tries + '/' + retry));
		}
});
it('detects gaps in partitions even under light load', () => {
	expect(play(editions[3], { ...mixed, maxGroup: 8 }).missing).toBeGreaterThan(0);
	expect(play(editions[3], { ...mixed, minGroup: 512 }).missing).toBeGreaterThan(0);
});
it('reuses group expansion and retry guards for warehouse duties and metering', () => {
	// Two depots subscribe to different delivery zones. A dispatch manifest must exclude other zones.
	const zones = {
		...editions[0],
		links: [
			[1, 2],
			[2, 3],
		],
		records: [{ at: 100, row: { id: 3, group: 1, target: -1, valid: true, value: 14 } }],
		visits: [
			{ at: 700, target: 1 },
			{ at: 700, target: 2 },
		],
	};
	const a = play(zones, push);
	expect(a.pass).toBe(true);
	expect(a.log.some((e) => e.text.includes('Visitor 1 · expected [1] → [1]'))).toBe(true);
	expect(a.log.some((e) => e.text.includes('Visitor 2 · expected [3,2,1] → [3,2,1]'))).toBe(true);
	const meter = {
		...credits,
		records: [{ at: 200, row: { id: 93, group: 31, target: 12, valid: true, value: 73 }, fault: 'after' as const }],
	};
	expect(play(meter, safe).ledger[0].amount).toBe(73);
	expect(play(meter, { ...safe, consume: ['append', 'ack', null, null] }).ledger[0].amount).toBe(146);
});

it('distinguishes meaningful policies from rotation or empty socket permutations', () => {
	// Unique reach sets on this dataset. The eight threshold and no filter produce equivalent
	// reach to explicit off/all for a dataset with only 16 and 256 destinations.
	for (const [i, s] of editions.entries()) {
		const outcomes = new Set<string>();
		let wins = 0;
		for (const publish of [0, 1, 2])
			for (const direct of [0, 1, 2])
				for (const inbox of [false, true]) {
					const g: ProcessingGraph = {
						...push,
						publish: publish === 0 ? pull.publish : publish === 1 ? mixed.publish : push.publish,
						query: [
							inbox ? 'copy' : null,
							direct ? 'follow' : null,
							direct === 1 ? 'large' : null,
							direct ? 'read' : null,
						],
					};
					const r = play(s, g);
					if (r.pass) wins++;
					outcomes.add([r.timely, r.writes, r.lookups, r.missing, r.duplicates, r.pending].join('/'));
				}
		expect([wins, outcomes.size]).toEqual(
			[
				[2, 8],
				[4, 8],
				[2, 17],
				[1, 18],
			][i],
		);
	}
});

it('cannot lose an acknowledgement the broker already received', () => {
	const early = play(credits, credits.starter);
	const late = play(credits, safe);
	expect(early.log.some((row) => row.text.includes('Lost acknowledgement'))).toBe(false);
	expect(late.log.some((row) => row.text.includes('Lost acknowledgement'))).toBe(true);
});
