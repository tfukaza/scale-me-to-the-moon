import { describe, expect, it } from 'vitest';
import { installedMission } from '../workshop-run';
import { starterInstallation } from '../workshop-design';
import { chapterLocation } from '../chapters';
import { node, policy } from '../lesson-design';
import { measure } from '../runtime';
import type { Installation } from '../equipment';

function fresh(goal: string) {
	return starterInstallation(chapterLocation(goal)!.chapter, goal);
}

function run(board: Installation, id: string) {
	return measure(installedMission(id, board), {}, 7143);
}

describe('Junior matched workloads', () => {
	it('keeps each publishing store viable when a rename must be immediately current', () => {
		const first = 'three-tier-blog', surge = 'blog-schema-design', rename = 'blog-author-rename';
		const board = fresh(first);
		policy(board, surge, 'db', 'index', 'No author index');
		expect(run(board, first).passed).toBe(true);
		expect(run(board, surge).passed).toBe(false);

		const app = node(board, 'app');
		app.settings.schemaStore = 'MongoDB';
		policy(board, surge, 'mongo', 'layout', 'MongoDB embedded author');
		expect(run(board, surge).passed).toBe(true);
		const stale = run(board, rename);
		expect(stale.passed).toBe(false);
		expect(stale.evidence?.[0].rows[0][0]).toContain('Stale post page');
		policy(board, surge, 'mongo', 'layout', 'MongoDB references');
		expect(run(board, rename).passed).toBe(true);
		app.settings.schemaStore = 'PostgreSQL';
		policy(board, surge, 'db', 'index', 'Index newest posts by author');
		expect(run(board, rename).passed).toBe(true);
	});

	it('uses the same readers and clip sizes when the ticket rush changes time', () => {
		const opening = 'shared-workers-opening', early = 'shared-workers';
		const board = fresh(opening);
		policy(board, early, 'encode', 'slots', '2');
		policy(board, early, 'encode', 'allocation', 'Lend idle slots');
		const atOpening = run(board, opening), overlap = run(board, early);
		for (const result of [atOpening, overlap]) {
			expect(result.metrics['Premiere web requests offered']).toBe(85);
			expect(result.metrics['Regular web requests offered']).toBe(45);
			expect(result.metrics['Premiere previews by 2 s']).toBe(4);
		}
		expect(atOpening.passed).toBe(true);
		expect(overlap.passed).toBe(false);
		expect(overlap.evidence?.[0].rows).toContainEqual(['Worker 1','Rendering preview 3 until 2000 ms']);
		policy(board, early, 'app','pool','4');
		expect(run(board, early).passed).toBe(true);
		expect(run(board, opening).passed).toBe(false);
	});

	it('preserves both capstone leases and reconciles each one to its sixteen customer receipts', () => {
		const id = 'packet-budget';
		for (const [bandwidth, depth, credits, lastReply] of [[64,8,12,3000],[128,16,16,2500]]) {
			const board = fresh(id);
			policy(board,'network-bandwidth','fiber','bandwidth',String(bandwidth));
			policy(board,'send-buffer','fiber','buffer','16');
			policy(board,'server-queue','app','depth',String(depth));
			policy(board,'cpu-contention','app','threads','8');
			const result = run(board,id);
			expect(result.passed).toBe(true);
			expect(result.metrics['Deadline headroom (ms)']).toBe(3000 - lastReply);
			const trace = result.evidence?.find(e => e.title === 'Packet path');
			expect(trace?.rows).toHaveLength(16);
			expect(trace?.rows.at(-1)?.slice(3)).toEqual([lastReply + ' ms','On time']);
			const lease = result.evidence?.find(e => e.title === 'Resource lease');
			expect(lease?.rows.slice(0,4).reduce((sum,row) => sum + Number(row[2]),0)).toBe(credits);
		}
	});
});
