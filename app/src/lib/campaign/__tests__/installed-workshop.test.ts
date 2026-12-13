import { describe, expect, it } from 'vitest';
import { rankChapters } from '../rank-chapters';
import { chapters, chapterLocation } from '../chapters';
import { recipes } from '../catalog';
import { attach, install, installSqlite, toolkit, type Installation, type Tool } from '../equipment';
import { installedMission } from '../workshop-run';
import { policiesFor, policyKey, recipeById, starterInstallation } from '../workshop-design';
import { measure } from '../runtime';
import { isLabWorkload } from '../lab-profiles';
import { capacityField, inspectorSettings, recipeControl, setInspectorField } from '../inspector-profiles';
import { machine, solve, wire } from './lab-solutions';

function boardFor(id: string) {
	const { chapter, workload } = chapterLocation(id)!;
	return starterInstallation(chapter, workload);
}
function run(id: string, board: Installation) {
	return measure(installedMission(id, board), {}, 7143);
}

describe('installed workshop', () => {
	it('maps every released New Grad and Junior mission into one curriculum chapter', () => {
		// Fleet planning measures the warm and reserved contracts together as one goal. The other recipes
		// are retired goals that still define controls used by curriculum workloads.
		const parts = new Set(['warm-capacity', 'reserved-capacity', 'last-seat-owner', 'chat-catch-up-cursor',
			'chat-catch-up-group', 'send-buffer', 'cpu-contention']);
		const unplaced = recipes.filter((m) => (m.tier === 'New Grad' || m.tier === 'Junior') && !parts.has(m.id) && !chapterLocation(m.id));
		expect(unplaced.map((m) => m.id)).toEqual([]);
		for (const c of chapters) for (const w of c.workloads) expect(chapterLocation(w)?.chapter).toBe(c);
	});
	it('compiles every rank workload against its installation and cumulative palette', () => {
		for (const rank of ['New Grad', 'Junior', 'Senior', 'Staff'] as const) {
			const kit = toolkit(rank);
			for (const chapter of rankChapters(rank))
				for (const id of chapter.workloads) {
					const board = starterInstallation(chapter, id);
					expect(
						board.nodes.every((n) => kit.includes(n.tool)),
						id,
					).toBe(true);
					const mission = installedMission(id, board);
					expect(mission.tier, id).toBe(rank);
					expect(mission.targets.length, id).toBeGreaterThan(0);
					expect(() => mission.start({}).step(), id).not.toThrow();
				}
		}
	});
	it('inherits the equipment kit across ranks', () => {
		let earlier: Tool[] = [];
		for (const tier of ['New Grad', 'Junior', 'Senior', 'Staff'] as const) {
			const kit = toolkit(tier);
			for (const tool of earlier) expect(kit).toContain(tool);
			expect(kit.length).toBeGreaterThanOrEqual(earlier.length);
			earlier = kit;
		}
	});
	it('prices unplugged encoders and accepts alternative schedules and capacities', () => {
		const id = 'worker-capacity',
			board = boardFor(id);
		const queue = machine(board, 'queue'),
			encoder = machine(board, 'encode');
		expect(run(id, board).passed).toBe(false);
		const spare = install(board, 'encode', 410, 365);
		expect(run(id, board).metrics['Installed lease ($/hr)']).toBe(16);
		attach(board, queue, spare);
		queue.settings.discipline = 'Strict priority';
		expect(run(id, board).passed).toBe(false);
		queue.settings.preferred = 'Preview';
		const strict = run(id, board);
		expect(strict.passed).toBe(true);
		encoder.level = 2;
		queue.settings.discipline = 'Weighted 2:1';
		const weighted = run(id, board);
		expect(weighted.passed).toBe(true);
		expect(strict.metrics['Installed lease ($/hr)']).toBeLessThan(weighted.metrics['Installed lease ($/hr)']);
	});
	it('uses the same queue to balance parcel classes and preserve order', () => {
		const board = boardFor('priority-fairness'),
			queue = machine(board, 'queue');
		queue.settings.preferred = 'urgent';
		queue.settings.discipline = 'Strict priority';
		expect(run('priority-fairness', board).passed).toBe(false);
		queue.settings.discipline = 'Weighted 2:1';
		expect(run('priority-fairness', board).passed).toBe(true);
		expect(run('keyed-order', board).passed).toBe(false);
		queue.settings.ordering = 'FIFO per key';
		expect(run('keyed-order', board).passed).toBe(true);
		expect(policiesFor(queue.tool)).toEqual(policiesFor(machine(boardFor('worker-capacity'), 'queue').tool));
	});
	it('keeps FIFO within an order even when shipping has higher priority than reservation', () => {
		const board = boardFor('keyed-order');
		Object.assign(machine(board, 'queue').settings, {
			discipline: 'Strict priority',
			preferred: 'ship',
			ordering: 'FIFO per key',
		});
		expect(run('keyed-order', board).passed).toBe(true);
	});
	it('settles retries only after a durable write and the final acknowledgement', () => {
		const id = 'idempotent-writes',
			board = boardFor(id);
		machine(board, 'queue').settings.ack = 'After commit';
		expect(run(id, board).passed).toBe(false);
		machine(board, 'db').settings.dedup = 'Reuse receipt';
		expect(run(id, board).passed).toBe(true);
		board.links = board.links.filter(([, to]) => to !== machine(board, 'db').id);
		expect(run(id, board).passed).toBe(false);
	});
	it('delivers accepted work after ingress closes and rejects arrivals during the outage', () => {
		const board = boardFor('private-render');
		wire(board, 'encode', 'object');
		const result = run('private-render', board);
		expect(result.passed).toBe(true);
		expect(result.evidence?.[0].rows.map((row) => row.at(-1))).toEqual(['4 s', 'Ingress offline']);
	});
	it('applies queue capacity and admission retries to the same film batch', () => {
		const board = boardFor('worker-capacity'),
			queue = machine(board, 'queue');
		queue.settings.capacity = '6';
		const rejected = run('worker-capacity', board);
		expect(rejected.evidence?.[0].rows.filter((row) => row.at(-1) === 'Queue full')).toHaveLength(10);
		queue.settings.overflow = 'Retry admission';
		expect(run('worker-capacity', board).metrics['Jobs finished']).toBe(16);
	});
	it('uses only replicas connected to the writer and the reader', () => {
		const board = boardFor('replica-routing');
		machine(board, 'app').level = 3;
		machine(board, 'replica').level = 4;
		const r = recipeById.get('replica-routing')!;
		machine(board, 'app').settings[policyKey(r, r.dials[0])] = 'Public reads';
		wire(board, 'db', 'replica');
		expect(run(r.id, board).passed).toBe(false);
		wire(board, 'app', 'replica');
		expect(run(r.id, board).passed).toBe(true);
	});
	it('keeps Transit Alerts fresh at the full TTL once Redis deletes or updates the copy on edit', () => {
		const result = (writes?: string) => {
			const board = boardFor('transit-alerts');
			machine(board, 'app').level = 2;
			wire(board, 'app', 'cache', 'db');
			board.nodes = board.nodes.filter((n) => n.tool !== 'gateway');
			board.links = board.links.filter(([a, c]) => board.nodes.some((n) => n.id === a) && board.nodes.some((n) => n.id === c));
			wire(board, 'fiber', 'app');
			machine(board, 'db').level = 1;
			if (writes) machine(board, 'cache').settings.writes = writes;
			return run('transit-alerts', board);
		};
		expect(result()).toMatchObject({ passed: false });
		expect(result().metrics['Stale public replies']).toBeGreaterThan(0);
		for (const writes of ['Delete copy (invalidate)', 'Update copy (write-through)'])
			expect(result(writes)).toMatchObject({ passed: true, metrics: { 'Stale public replies': 0 } });
		// Write-behind acknowledges from Redis, so the dispatcher's reread of PostgreSQL misses the edit.
		expect(result('Redis first (write-behind)')).toMatchObject({ passed: false, metrics: { 'Fresh author rereads': 0 } });
	});
	it('charges for a misplaced worker and leaves incompatible jobs waiting', () => {
		const board = boardFor('worker-capacity');
		board.links = board.links.filter(([, to]) => to !== machine(board, 'encode').id);
		wire(board, 'queue', 'worker');
		const result = run('worker-capacity', board);
		expect(result.metrics['Jobs finished']).toBe(0);
		expect(result.metrics['Installed lease ($/hr)']).toBe(13);
	});
	// Lab workloads are covered by lab-workshops.test.ts.
	for (const chapter of chapters)
		for (const id of chapter.workloads.filter((id) => !isLabWorkload(id)))
			it(id + ' has a measurable design that meets its promises', () => {
				const b = boardFor(id);
				solve(id, b);
				const r = run(id, b);
				expect(r.passed, JSON.stringify(r.metrics)).toBe(true);
				b.links.length = 0;
				expect(run(id, b).passed, 'isolated equipment').toBe(false);
			});
	it('routes web queries through a connection pooler to the database behind it', () => {
		const board = boardFor('primary-capacity');
		const app = machine(board, 'app'), db = machine(board, 'db');
		db.level = 2;
		const pool = install(board, 'pool', 600, 100);
		attach(board, app, pool);
		attach(board, pool, db);
		board.links = board.links.filter(([from, to]) => from !== app.id || to !== db.id);
		const pooled = run('primary-capacity', board);
		expect(pooled.passed).toBe(true);
		// Redis is cache-aside: its cable to the pooler is idle, and the app's own pooled path serves misses.
		const cache = install(board, 'cache', 300, 300);
		attach(board, app, cache);
		attach(board, cache, pool);
		expect(run('primary-capacity', board).passed).toBe(true);
	});

	it('serves Redis misses from the calling app, never from a Redis cable to the database', () => {
		const board = boardFor('primary-capacity');
		const app = machine(board, 'app'), db = machine(board, 'db');
		db.level = 2;
		const cache = install(board, 'cache', 300, 300);
		attach(board, app, cache);
		attach(board, cache, db);
		board.links = board.links.filter(([from, to]) => from !== app.id || to !== db.id);
		expect(run('primary-capacity', board).passed).toBe(false);
		attach(board, app, db);
		expect(run('primary-capacity', board).passed).toBe(true);
	});
});
