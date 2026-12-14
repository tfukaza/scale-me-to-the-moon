import {aiById,reference} from '../ai-design';
import { designFor } from '../data-designs';
import { videoReferences } from '../video-designs';
import { renderReferences } from '../render-designs';
import { expect } from 'vitest';
import { footprintOccupied } from '../../factory/topology';
import { attach, install, installSqlite, type Installation, type Installed, type Tool } from '../equipment';
import { capacityField, inspectorSettings, recipeControl, setInspectorField, workshopTools } from '../inspector-profiles';
import { chapterLocation } from '../chapters';
import { requireInstalledProfile } from '../installed-profiles';

/**
 * The passing design for each chapter goal, reached the way a player reaches it: through the inspector's own
 * fields and the cables on the floor. `prepare` covers the lab goals and `solve` the rest. Shared by the
 * workshop tests and the golden-outcome tests.
 */
const rank = (id: string) => chapterLocation(id)?.chapter.tier ?? requireInstalledProfile(id).goal.tier;
export function find(board: Installation, tool: Tool) {
	const node = board.nodes.find(node => node.tool === tool);
	if (!node) throw new Error('Missing ' + tool);
	return node;
}
export function change(id: string, board: Installation, target: Tool | Installed, key: string, value: string) {
	const node = typeof target === 'string' ? find(board, target) : target;
	const field = inspectorSettings(id, rank(id), node, board).editable.find(field => field.key === key);
	if (!field) throw new Error('Missing editable setting ' + id + '/' + key);
	expect(setInspectorField(node, field, value), key).toBe(true);
}
export function addWiredApp(id: string, board: Installation) {
	expect(workshopTools(id, rank(id))).toContain('app');
	const point = { x: 296, y: 370 };
	expect(footprintOccupied(board, point)).toBe(false);
	const spare = install(board, 'app', point.x, point.y);
	expect(attach(board, find(board, 'gateway'), spare)).toBe(true);
	expect(attach(board, spare, find(board, 'db'))).toBe(true);
	return spare;
}
/** Puts Cloudflare between the public fiber and the origin, as the first festival goal teaches. */
export function addCdn(board: Installation) {
	const fiber = find(board, 'fiber'), app = find(board, 'app');
	const cdn = install(board, 'cdn', 296, 370);
	expect(attach(board, fiber, cdn)).toBe(true);
	expect(attach(board, cdn, app)).toBe(true);
	board.links = board.links.filter(([from, to]) => from !== fiber.id || to !== app.id);
}
export function prepare(id: string, board: Installation) {
	const set = (tool: Tool, key: string, value: string) => change(id, board, tool, key, value);
	const policy = (tool: Tool, key: string, value: string, source = id) => set(tool, recipeControl(source, key), value);
	switch (id) {
		case 'three-tier-blog': policy('db','index','No author index'); break;
		case 'blog-schema-design':

			policy('db','index','Index newest posts by author');
			policy('db','layout','Copy author name');
			break;
		case 'blog-author-rename': policy('db','index','Index newest posts by author'); policy('db','layout','PostgreSQL tables'); break;
		case 'market-day-policy': set('app', 'write', 'Listing owner'); set('db', 'ownershipCheck', 'At commit'); break;
		case 'firewall-rules': set('app', 'marketRoutes', 'Catalog and listings'); break;
		case 'edge-opening':
			addCdn(board);
			policy('cdn', 'assets', 'CDN');
			break;
		case 'edge-ticket': policy('app', 'publish', 'Overwrite and purge'); break;
		case 'edge-cdn': policy('app', 'publish', 'Publish versioned files'); break;
		case 'buffer-admission': policy('app', 'mode', 'Buffered'); break;
		case 'upload-status':
		case 'async-receipt': {
			const db=board.nodes.find(n=>n.tool==='db')??install(board,'db',460,370);
			attach(board,find(board,'app'),db);
			attach(board,find(board,'worker'),db);
			policy('fiber','poll','500','upload-status');
			if(id==='upload-status') break;
			policy('app', 'mode', 'Buffered');
			policy('app', 'transport', 'Stream chunks');
			policy('app', 'cleanup', 'Discard staged chunks');
			break;
		}
		case 'worker-ack':
		case 'dead-letters':
			set('queue', 'ack', 'After commit');
			set('db', 'dedup', 'Reuse receipt');
			if (id === 'dead-letters') { set('queue', 'deliveries', '3'); set('queue', 'retrySpacing', '2'); }
			break;
		case 'network-bandwidth':
		case 'server-queue':
			policy('fiber','bandwidth','128','network-bandwidth');
			policy('app','threads','16','cpu-contention');
			if (id === 'server-queue') policy('fiber','buffer','16','send-buffer');
			break;
		case 'packet-budget':
			policy('fiber', 'bandwidth', '64', 'network-bandwidth');
			policy('fiber', 'buffer', '16', 'send-buffer');
			policy('app', 'depth', '8', 'server-queue');
			policy('app', 'threads', '8', 'cpu-contention');
			break;
		case 'auction-night-check': set('db', 'check', 'Database commit'); break;
		case 'auction-night-queue':
		case 'auction-night-closing':
			set('db', 'check', 'Database commit');
			set('app', 'queue', 'Per auction');
			if (id === 'auction-night-closing') {
 set('db', 'closing', 'clock < closesAt');
 wire(board,'app','cache');set('cache','writes','Delete copy (invalidate)');
 }
			break;
		case 'lose-an-app': addWiredApp(id, board); break;
		case 'survivor-capacity': addWiredApp(id, board); set('db', capacityField, '2'); break;
	}
}

export function machine(board: Installation, tool: Tool) {
	return board.nodes.find((n) => n.tool === tool) ?? install(board, tool, 280, 380);
}
export function wire(board: Installation, ...path: Tool[]) {
	for (let i = 1; i < path.length; i++) attach(board, machine(board, path[i - 1]), machine(board, path[i]));
}
/** Builds the passing design for a goal outside the labs on its starter floor `b`. Does nothing for a lab goal. */
export function solve(id: string, b: Installation) {
 const goal=aiById.get(id); if(goal)return reference(b,goal);
	const design = designFor.get(id);
	if (design) return design.solve(id, b);
	const tier = rank(id);
	function set(node: ReturnType<typeof machine>, key: string, value: string) {
		const field = inspectorSettings(id, tier, node, b).editable.find(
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
			tune('encode', { [capacityField]: '2' });
			wire(b, 'encode', 'object');
			break;
		case 'priority-fairness':
			tune('queue', { discipline: 'Weighted 2:1', preferred: 'urgent' });
			break;
		case 'task-chain':
			tune('app', { workflow: 'Celery chain' });
			break;
		case 'order-recovery':
			wire(b, 'app', 'db');
			tune('app', { tracking: 'PostgreSQL' });
			break;
		case 'keyed-order':
			tune('app', { groupBy: 'Order ID' });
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
		case 'wide-surge':
			for (const app of b.nodes.filter(n => n.tool === 'app')) app.level = 1;
			tune('db', { [capacityField]: '2' });
			break;
		case 'oncall-alert': tune('app', { [capacityField]: '2' }); break;
		case 'oncall-sale': tune('db', { [capacityField]: '3' }); break;
		case 'doorbusters':
			for (const app of b.nodes.filter(n => n.tool === 'app')) app.level = 2;
			tune('cache', { writes: 'Delete copy (invalidate)' });
			break;
		case 'cache-eviction':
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
			if (id === 'search-index') tune('log', { storage: '20 seconds' });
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
		case 'video-first-design':
			wire(b, 'app', 'db');
			wire(b, 'app', 'object');
			tune('app', { [capacityField]: '2' });
			break;
		case 'video-uploads':
			// The starter already holds the first design: queue the transcodes and size FFmpeg instead of Node.js.
			wire(b, 'app', 'queue', 'encode', 'object');
			tune('encode', { [capacityField]: '2' });
			tune('app', { [capacityField]: '1' });
			break;
		case 'video-viral':
			videoReferences[2](b);
			break;
		// The starter holds the earlier goals' designs; each goal adds its own.
		case 'render-lane':
			renderReferences[0](b);
			break;
		case 'render-lending':
			renderReferences[1](b);
			break;
		case 'render-review':
			renderReferences[2](b);
			break;
		case 'video-views':
			videoReferences[3](b);
			break;
		case 'video-zone-failure':
			videoReferences[4](b);
			break;
		case 'video-debrief':
			// The starter already holds every reference design.
			break;
	}
}
