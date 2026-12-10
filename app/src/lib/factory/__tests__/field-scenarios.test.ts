import { describe, expect, it } from 'vitest';
import { FieldSession } from '../field-db/session';
import { databaseScenarios } from '../field-db/scenarios';
import { defaults, validate, type DatabaseScenario, type Settings } from '../field-db/rules';

const [auction, seats, checkout, chat] = databaseScenarios;
function finish(sim: FieldSession, chunk = 100) {
	while (!sim.done) sim.tick(chunk);
	return sim.snapshot();
}
function run(def: DatabaseScenario, stage: number, settings: Settings = {}) {
	return finish(new FieldSession(def, stage, { ...defaults(def), ...settings }));
}

describe('field-driven scenarios', () => {
	it('validates field names, input types, and required request values', () => {
		for (const def of databaseScenarios) expect(() => validate(def)).not.toThrow();
		const bad = structuredClone(auction);
		delete bad.fields.winner;
		expect(() => validate(bad)).toThrow('Unknown field winner');
		const wrong = structuredClone(auction);
		wrong.request.amount = 'boolean';
		expect(() => validate(wrong)).toThrow('Incompatible');
		const missing = structuredClone(auction);
		delete missing.waves[0].arrivals[0].input.amount;
		expect(() => validate(missing)).toThrow('Missing request field');
	});
	it('checks the closing race at commit and keeps unrelated auctions out of a hot lot queue', () => {
		const loss = run(auction, 0);
		expect(loss.passed).toBe(false);
		expect(loss.problem).toMatchObject({ read: { highBid: 60 }, before: { highBid: 80 }, after: { highBid: 70 } });
		expect(run(auction, 0, { check: 'commit' }).passed).toBe(true);
		expect(run(auction, 1, { check: 'commit' }).problem?.incident).toBe('In flight at closing');
		const staleClose = run(auction, 1, { check: 'read', queue: 'perKey', closing: 'on' });
		expect(staleClose.problem).toMatchObject({ at: 4980, readAt: 4990, commitAt: 5020, status: 'accepted' });
		const atomic = run(auction, 1, { check: 'commit', queue: 'none', closing: 'on' });
		const keyed = run(auction, 1, { check: 'commit', queue: 'perKey', closing: 'on' });
		expect([atomic.passed, keyed.passed]).toEqual([true, true]);
		expect(keyed.auction?.storageChecks).toBeLessThan(atomic.auction!.storageChecks);
		expect(keyed.receipts.find(receipt => receipt.id === 'Bo-Luna-4980')).toMatchObject({ status: 'declined', after: { winner: 'Mira' } });
		const global = run(auction, 1, { check: 'commit', queue: 'single', closing: 'on' });
		expect(global.errors).toBe(0);
		expect(global.passed).toBe(false);
		expect(global.stats).toEqual([{ op: 'Bid', offered: 29, good: 10 }]);
		expect(global.outcomes).toEqual({ incorrect: 0, late: 19, unanswered: 0 });
		expect(global.monitor.history).toContainEqual(expect.objectContaining({
			key: 'Bid/Closing rush/accepted/late', resolved: false,
		}));
		expect(global.monitor.history.some(issue => issue.target === 'Bo-Luna-5030')).toBe(false);
	});
	it('handles conflicting holds, reassignment, and checkout exactly at expiry', () => {
		expect(run(seats, 0).passed).toBe(false);
		expect(run(seats, 0, { check: 'commit' }).passed).toBe(true);
		const incomplete = run(seats, 1, { check: 'commit', owner: 'holdId' });
		expect(incomplete.problem).toMatchObject({ incident: 'Expiry boundary', commitAt: 2040 });
		const result = run(seats, 1, { check: 'commit', owner: 'holdId', expiry: 'on' });
		expect(result.passed).toBe(true);
		expect(result.receipts.filter(r => r.incident === 'Reassigned hold').map(r => r.status)).toEqual(['accepted','declined','accepted']);
	});
	it('counts lost replies at the purchase level and persists the first receipt', () => {
		for (const identity of ['attemptId','customerId']) expect(run(checkout, 0, { identity }).passed).toBe(false);
		const first = run(checkout, 0, { identity: 'purchaseId' });
		expect(first.stats).toEqual([{ op: 'Charge', offered: 2, good: 2 }]);
		expect(first.passed).toBe(true);
		expect(first.receipts.find(r => r.id === 'A1')?.deliveryLatency).toBeUndefined();
		expect(first.receipts.find(r => r.id === 'A2')).toMatchObject({ latency: 50, deliveryLatency: 140 });
		expect(first.latencies).toEqual([140, 50]);
		expect(run(checkout, 1, { identity: 'purchaseId' }).passed).toBe(false);
		const result = run(checkout, 1, { identity: 'purchaseId', match: 'amount' });
		expect(result.passed).toBe(true);
		expect(result.receipts.filter(r => r.incident === 'Overlapping attempts').map(r => r.result)).toEqual([['R4'], ['R4']]);
	});
	it('seeks on composite cursors, pins opening history and uses the index to meet the deadline', () => {
		expect(run(chat, 0).problem?.result).toEqual(['m0002','m0001']);
		expect(run(chat, 0, { cursor: '2' }).passed).toBe(true);
		expect(run(chat, 1, { cursor: '2' }).passed).toBe(false);
		expect(run(chat, 1, { cursor: '2', group: 'channel' }).passed).toBe(false);
		expect(run(chat, 1, { cursor: '2', group: 'channel' }).outcomes)
			.toEqual({ incorrect: 0, late: 29, unanswered: 12 });
		const result = run(chat, 1, { cursor: '2', group: 'channel', ordered: 'on' });
		expect(result.passed).toBe(true);
		expect(result.receipts.find(r => r.id === 'page-3')).toMatchObject({ cursor: [99, 'm0004'], result: ['m0003','m0002','m0001'] });
		expect(result.receipts.at(-1)?.result?.[0]).toBe('m2002');
	});
	it('replays identical receipts across clock speeds and gates the next wave', () => {
		const sim = new FieldSession(seats);
		expect(sim.next()).toBeNull();
		expect(finish(sim)).toEqual(finish(sim.replay(), 400));
		const corrected = sim.replay({ ...sim.settings, check: 'commit' });
		finish(corrected);
		expect(corrected.next()?.settings.check).toBe('commit');
	});
});
