import { describe, expect, it } from 'vitest';
import { goals, plan } from '../replicas-plan';
import { endpoints, solve, starter } from '../replicas-design';
import { startSimulation } from '../simulation-profile';
import { score } from '../runtime';

function replay(id: string, board = starter(id)) {
	const run = startSimulation({ prepare: () => plan(id, board, 7143) }, {});
	run.finish();
	return score({ ...goals.find(g => g.id === id)!, dials: [], tier: 'New Grad', start: () => run }, run);
}
describe('replication lessons', () => {
	it.each(goals)('$id changes a measured promise', ({ id }) => {
		const board = starter(id);
		expect(replay(id, board).passed).toBe(false);
		solve(id, board);
		const outcome = replay(id, board);
		expect(outcome.passed, JSON.stringify(outcome)).toBe(true);
	});
	it('distinguishes immediate rereads from public staleness', () => {
		const id = 'old-headline', board = starter(id);
		expect(replay(id, board).metrics['Fresh editor checks']).toBe(0);
		solve(id, board);
		const { metrics } = replay(id, board);
		expect(metrics['Stale public reads']).toBeGreaterThan(0);
		expect(metrics['Replication lag (ms)']).toBe(350);
		for (const [from, to] of board.links) {
			if (to !== endpoints(board).replica?.id) continue;
			expect(replay(id, { ...board, links: board.links.filter(([a,b]) => a !== from || b !== to) }).passed).toBe(false);
		}
	});
	it('keeps an unconfirmed commit distinct from a refusal', () => {
		const result = replay('broken-connection');
		expect(result.metrics['Unconfirmed commits']).toBe(1);
		expect(result.metrics['Declined before commit']).toBe(0);
	});
});
