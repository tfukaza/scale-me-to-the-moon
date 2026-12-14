import { describe, expect, it } from 'vitest';
import { attach, install, type Installation, type Tool } from '../equipment';
import { chapterLocation } from '../chapters';
import { measure } from '../runtime';
import { recipeControl, starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';

function boardFor(id: string) {
	return starterInstallation(chapterLocation(id)!.chapter, id);
}
const station = (board: Installation, tool: Tool) => board.nodes.find(node => node.tool === tool)!;
const run = (id: string, board: Installation) => measure(installedMission(id, board), {}, 7143);

describe('Public market qualification', () => {
	it('executes guest requests through both public entrances and accepts different ways to protect them', () => {
		const id = 'firewall-rules';
		const board = boardFor(id);
		const app = station(board, 'app'), fiber = station(board, 'fiber');
		station(board, 'gateway').settings[recipeControl(id, 'filter')] = 'Public routes only';
		const bypass = run(id, board);
		expect(bypass.metrics).toMatchObject({ 'Public paths tested': 2, 'Staff requests leaked': 1 });
		expect(bypass.evidence?.[0].issue).toContain('clients → app1');
		app.settings.marketRoutes = 'Catalog and listings';
		expect(run(id, board).passed).toBe(true);
		delete app.settings.marketRoutes;
		board.links = board.links.filter(([from, to]) => from !== fiber.id || to !== app.id);
		expect(run(id, board).passed).toBe(true);
	});
	it('checks the obsolete edit, an intermediate guest read, and the new owner edit', () => {
		const id = 'market-day-policy';
		const board = boardFor(id);
		station(board, 'app').settings.write = 'Listing owner';
		const stale = run(id, board);
		expect(stale.metrics['Former owner edits saved']).toBeGreaterThan(0);
		expect(stale.evidence?.[0].rows[0]).toContain('Ada → Bo');
		expect(stale.metrics['Correct listing reads (%)']).toBe(50);
		station(board, 'db').settings.ownershipCheck = 'At commit';
		expect(run(id, board).passed).toBe(true);
		station(board, 'app').settings.write = 'Nobody';
		expect(run(id, board).metrics['New owner edits saved (%)']).toBe(0);
	});
});

describe('Worker recovery qualification', () => {
	it('reuses a logical key after a different consumer receives the retry and catches a repeat in an independent store', () => {
		const id = 'worker-ack';
		const board = boardFor(id);
		station(board, 'queue').settings.ack = 'After commit';
		station(board, 'db').settings.dedup = 'Reuse receipt';
		const settled = run(id, board);
		expect(settled.passed).toBe(true);
		const attempts = settled.evidence?.[0].rows.filter(row => row[0] === 'change-2' && row[5].startsWith('Delivered')) ?? [];
		expect(new Set(attempts.map(row => row[3])).size).toBe(2);
		const second = install(board, 'db', 400, 400);
		second.settings.dedup = 'Reuse receipt';
		attach(board, station(board, 'worker'), second);
		const split = run(id, board);
		expect(split.passed).toBe(false);
		expect(split.metrics['Duplicate writes']).toBe(1);
		expect(split.evidence?.[0].issue).toContain('change-2');
	});
	it('grades the retry schedule and exposes the cost of two passing configurations', () => {
		const id = 'dead-letters';
		const board = boardFor(id);
		const queue = station(board, 'queue');
		expect(run(id, board).metrics['Valid jobs quarantined']).toBe(1);
		queue.settings.retrySpacing = '2';
		const paced = run(id, board);
		expect(paced.passed).toBe(true);
		Object.assign(queue.settings, { deliveries: '6', retrySpacing: '0' });
		const aggressive = run(id, board);
		expect(aggressive.passed).toBe(true);
		expect(aggressive.metrics['Delivery attempts']).toBeGreaterThan(paced.metrics['Delivery attempts']);
		queue.settings.retrySpacing = '4';
		expect(run(id, board).metrics['Malformed job quarantined']).toBe(0);
	});
});

describe('Auction Night qualification', () => {
	it('introduces the closing pair only after the storage budget and validates winning receipts', () => {
		const id = 'auction-night-queue';
		const board = boardFor(id);
		const independent = run(id, board);
		expect(independent.metrics).toMatchObject({ 'Bid checks at storage': 27, 'Wrong bidder receipts': 0 });
		expect(independent.passed).toBe(false);
		station(board, 'app').settings.queue = 'Per bidder';
		expect(run(id, board).passed).toBe(false);
		station(board, 'app').settings.queue = 'Per auction';
		const keyed = run(id, board);
		expect(keyed.passed).toBe(true);
		expect(keyed.metrics['Bid checks at storage']).toBe(23);
		expect(keyed.evidence?.[0].rows.some(row => row[1] === '4980 ms')).toBe(false);
		const close = 'auction-night-closing';
		const boundary = run(close, board);
		expect(boundary.metrics['Wrong bidder receipts']).toBeGreaterThan(0);
		expect(boundary.evidence?.[0].issue).toContain('expected Closed');
		station(board, 'db').settings.closing = 'clock < closesAt';
		expect(run(close,board).metrics['Spectator storage reads']).toBeGreaterThan(16);
 const cache=install(board,'cache',400,400);
 attach(board,station(board,'app'),cache);
 expect(run(close,board).metrics['Outdated prices']).toBeGreaterThan(0);
 cache.settings.writes='Delete copy (invalidate)';
 expect(run(close, board).passed).toBe(true);
	});
});
