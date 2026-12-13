import { describe, expect, it } from 'vitest';
import { rankChapters } from '../rank-chapters';
import { chapters, chapterLocation } from '../chapters';
import { missions } from '../catalog';
import { attach, install, installSqlite, toolkit, type Installation, type Tool } from '../equipment';
import { installedMission } from '../workshop-run';
import { policiesFor, policyKey, recipeById, starterInstallation } from '../workshop-design';
import { measure } from '../runtime';
import { isLabWorkload } from '../lab-profiles';
import { capacityField, inspectorSettings, recipeControl, setInspectorField } from '../inspector-profiles';

function boardFor(id: string) {
	const { chapter, workload } = chapterLocation(id)!;
	return starterInstallation(chapter, workload);
}
function machine(board: Installation, tool: Tool) {
	return board.nodes.find((n) => n.tool === tool) ?? install(board, tool, 280, 380);
}
function wire(board: Installation, ...path: Tool[]) {
	for (let i = 1; i < path.length; i++) attach(board, machine(board, path[i - 1]), machine(board, path[i]));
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
		const unplaced = missions.filter((m) => (m.tier === 'New Grad' || m.tier === 'Junior') && !parts.has(m.id) && !chapterLocation(m.id));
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
				function set(node: ReturnType<typeof machine>, key: string, value: string) {
					const field = inspectorSettings(id, chapter.tier, node, b).editable.find(
						(field) => field.key === key,
					);
					expect(field, node.tool + ': ' + key).toBeDefined();
					expect(setInspectorField(node, field!, value), key + '=' + value).toBe(true);
				}
				function tune(tool: Tool, values: Record<string, string>) {
					const node = machine(b, tool);
					for (const [key, value] of Object.entries(values)) set(node, key, value);
				}
				function dial(key: string, value: string, tool: Tool) {
					const recipe =
						id === 'fleet-planning' ? (key === 'reserved' ? 'reserved-capacity' : 'warm-capacity') : id;
					set(machine(b, tool), recipeControl(recipe, key), value);
				}
				switch (id) {
					case 'worker-capacity':
						tune('encode', { [capacityField]: '2' });
						tune('queue', { discipline: 'Strict priority', preferred: 'Preview' });
						break;
					case 'private-render':
						wire(b, 'encode', 'object');
						break;
					case 'priority-fairness':
						tune('queue', { discipline: 'Weighted 2:1', preferred: 'urgent' });
						break;
					case 'keyed-order':
						tune('queue', { ordering: 'FIFO per key' });
						break;
					case 'idempotent-writes':
						tune('queue', { ack: 'After commit' });
						tune('db', { dedup: 'Reuse receipt' });
						break;
					case 'embedded-store':
						installSqlite(machine(b, 'app'));
						tune('app', { destination: 'Embedded SQLite' });
						b.nodes = b.nodes.filter((n) => n.tool !== 'db');
						b.links = b.links.filter(([, to]) => b.nodes.some((n) => n.id === to));
						break;
					case 'primary-capacity':
						tune('db', { [capacityField]: '2' });
						break;
					case 'connection-pool': {
						wire(b, 'app', 'pool', 'db');
						const app = machine(b, 'app'), db = machine(b, 'db');
						b.links = b.links.filter(([from, to]) => from !== app.id || to !== db.id);
						tune('pool', { connections: '10' });
						break;
					}
					case 'redis-hot-key':
					case 'watch-party':
					case 'transit-alerts':
						tune('app', { [capacityField]: '2' });
						wire(b, 'app', 'cache', 'db');
						if (id !== 'watch-party') tune('cache', { ttl: '1' });
						if (id === 'transit-alerts') {
							b.nodes = b.nodes.filter((n) => n.tool !== 'gateway');
							b.links = b.links.filter(
								([a, c]) => b.nodes.some((n) => n.id === a) && b.nodes.some((n) => n.id === c),
							);
							wire(b, 'fiber', 'app');
							tune('db', { [capacityField]: '1' });
						}
						break;
					case 'wide-surge': {
						// Both apps share PgBouncer, sized near PostgreSQL's cores rather than its default 20.
						const db = machine(b, 'db'), pool = install(b, 'pool', 664, 370);
						for (const app of b.nodes.filter((n) => n.tool === 'app')) {
							b.links = b.links.filter(([from, to]) => from !== app.id || to !== db.id);
							attach(b, app, pool);
						}
						attach(b, pool, db);
						tune('pool', { connections: '10' });
						break;
					}
					case 'oncall-alert':
						// Too many connections: size PgBouncer for PostgreSQL 2×'s cores.
						tune('pool', { connections: '10' });
						break;
					case 'oncall-sale':
						// Both problems: size PgBouncer, then give PostgreSQL the capacity the sale needs.
						tune('pool', { connections: '10' });
						tune('db', { [capacityField]: '3' });
						break;
					case 'doorbusters': {
						const cache = install(b, 'cache', 300, 400);
						for (const app of b.nodes.filter((n) => n.tool === 'app')) attach(b, app, cache);
						break;
					}
					case 'cache-eviction':
						wire(b, 'app', 'cache', 'db');
						tune('cache', { eviction: 'Least recently used' });
						break;
					case 'service-growth':
						tune('app', { [capacityField]: '3' });
						dial('launch', 'Feed first', 'app');
						break;
					case 'fleet-planning':
						tune('app', { [capacityField]: '3' });
						dial('minimum', '2', 'app');
						dial('reserved', '2', 'app');
						break;
					case 'graceful-drain':
						tune('app', { [capacityField]: '3' });
						dial('remove', 'Drain outstanding work', 'app');
						break;
					case 'api-gateway': {
						const search = install(b, 'app', 300, 420);
						set(search, 'endpoint', '/api/search');
						attach(b, machine(b, 'gateway'), search);
						dial('route', 'Match endpoint', 'gateway');
						break;
					}
					case 'ingress-rate-limit':
						dial('limit', '4', 'gateway');
						break;
					case 'the-night-shift-policy':
						tune('app', {
							read: 'Report worker for this resource',
							write: 'Listing owner',
						});
						break;
					case 'last-seat-expiry':
						tune('mysql', {
							check: 'Database commit',
							owner: 'Seat + hold ID',
							expiry: 'clock < expiresAt',
						});
						break;
					case 'chat-catch-up-ordered':
						tune('db', {
							cursor: 'Sent time + message ID',
							group: 'Channel',
							ordered: 'Sent time + message ID',
						});
						break;
					case 'chat-reconnect':
						tune('worker', { resume: 'Committed offset' });
						break;
					case 'late-audit': {
						tune('log', { storage: '20 seconds' });
						const auditor = install(b, 'worker', 300, 410);
						set(auditor, 'group', 'Audit');
						set(auditor, 'resume', 'Committed offset');
						attach(b, machine(b, 'log'), auditor);
						break;
					}
					case 'location-index':
					case 'search-index':
						tune('index', { resume: 'Committed offset' });
						if (id === 'search-index') tune('index', { duplicate: 'Ignore indexed version' });
						break;
					case 'ingress-failover':
						attach(b, install(b, 'fiber', 110, 365), machine(b, 'app'));
						break;
					case 'replica-routing':
						tune('app', { [capacityField]: '3' });
						tune('replica', { [capacityField]: '4' });
						wire(b, 'db', 'replica');
						wire(b, 'app', 'replica');
						dial('route', 'Public reads', 'app');
						break;
					case 'reader-failover':
						wire(b, 'db', 'replica');
						wire(b, 'app', 'replica');
						break;
					case 'remote-commit':
						wire(b, 'db', 'replica');
						tune('db', { commit: 'Wait for replica' });
						break;
				}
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
