import { defaultRoof } from '../../game/resources/node-program';
import type { ScenarioDeck } from './scenario-deck';
import type { ServiceArt } from '../service-art';
import { equipment, equipmentName, mismatch, roofSpan, type Role } from './network';
import type { CityWorld } from './world';
import type { Board, Connection, Machine } from '../topology';
import { withMounted, type TrafficView } from '../../game/traffic';

export const cityArt: Partial<Record<Role, ServiceArt>> = {
	uplink: 'dish',
	app: 'node-server',
	gateway: 'envoy',
	writer: 'postgresql',
	reader: 'postgresql-replica',
	cache: 'redis',
	log: 'kafka',
	index: 'elasticsearch',
	chat: 'chat',
	object: 's3',
	worker: 'ffmpeg',
	collector: 'otel',
	analytics: 'analytics',
	backup: 'vault',
};

/** Project the installed network into the same board and traffic view used by the factory map. */
export function cityMap(world: CityWorld, deck?: ScenarioDeck, displayed?: ReadonlyMap<string, import('./operations').Operation>) {
	const { layout } = world.s;
	const sites = new Map(layout.sites.map((site) => [site.id, site]));
	const board: Board = {
		authorPrimary: true,
		replicaShare: 0,
		fabricWAN: layout.cables.filter(cable => cable.trunk).map(cable => cable.id),
		platforms: layout.sites.map(({ x, y, width, height }) => ({ x, y, width, height })),
		nodes: layout.units.map((n) => {
			const site = sites.get(n.site)!;
			const dataset = world.s.copies[n.id]?.dataset;
			return {
				id: n.id,
				label: n.role === 'reader' ? n.id + ' · PostgreSQL replica' + (dataset ? ' · ' + dataset : '') : equipmentName(n),
				kind: equipment[n.role][1],
				art: n.programs ? 'nodejs' : n.role === 'fiber' && n.x !== 0 ? 'terminal' : cityArt[n.role],
				span: n.roofSize && (n.roofSize.width !== defaultRoof.width || n.roofSize.height !== defaultRoof.height) ? roofSpan(n.roofSize) : undefined,
				program: n.programs && world.mountedProgram(n, displayed?.get(n.id)),
				cluster: n.role === 'app' && !n.programs ? { kind: 'host' as const, pods: world.s.fleets[n.id].copies.map(copy => ({
					id: copy.id, revision: copy.revision, workload: 'web' as const, phase: copy.phase,
					startProgress: copy.phase === 'starting' ? 1 - Math.max(0, copy.due - world.s.time) / 4 : undefined,
					remaining: copy.phase === 'starting' || copy.phase === 'draining' ? Math.max(0, copy.due - world.s.time) : 0,
				})) } : undefined,
				instancePhase: n.role === 'app' && !world.net.up(n.id) ? 'offline' as const : undefined,
				copies: n.role === 'app' ? undefined : world.s.fleets[n.id]?.copies.map((c) => (world.net.up(n.id) ? c.phase : 'offline')),
				x: site.x + n.x,
				y: site.y + n.y,
				level: 1,
			};
		}),
		links: layout.cables.map((c) => [c.from, c.to, c.id, undefined, c.rims] satisfies Connection),
	};
	const ingress = layout.units.find((n) => n.role === 'fiber');
	if (ingress) {
		const gateways = world.net.targets(ingress.id, 'gateway');
		const targets = gateways.length ? gateways : world.net.targets(ingress.id, 'app');
		const live = targets.find((node) => world.net.path(ingress.id, node.id, 0));
		board.publicIngress = {
			id: ingress.id,
			next: (live ?? targets[0])?.id,
			status: !world.net.up(ingress.id) ? 'Offline' : live ? '' : targets.length ? 'Cable offline' : 'Disconnected',
		};
	}
	const flow = new Map<string, number>(),
		replyFlow = new Map<string, number>();
	for (const c of layout.cables) {
		const key = c.from + '>' + c.to,
			sends = world.net.traffic.get(c.id),
			replies = world.net.replies.get(c.id);
		if (sends) flow.set(key, sends);
		if (replies) replyFlow.set(key, replies);
	}
	const racks = deck?.project(board, layout.sites[0], flow, replyFlow);
	// The racks' packets play on the same clock as the city's own.
	const traffic: TrafficView = deck ? withMounted(world.packets, [deck.mounted()]) : world.packets;
	return {
		activeCables: new Set([...flow.keys(), ...replyFlow.keys()]).size,
		board,
		sim: {
			flow,
			replyFlow,
			traffic,
			queue(n: Machine) {
				return world.waitingForEncoder(n.id);
			},
			condition(id: string) {
				if (!world.net.units.has(id)) return racks?.status.get(id) ?? '';
				if (!world.net.up(id)) return 'Offline';
				const f = world.s.fleets[id];
				if (f?.copies.some((c) => c.phase === 'failed')) return 'Readiness failed';
				return '';
			},
			lineDown(id: string) {
				const c = world.net.cables.get(id);
				return racks?.down.has(id) || (!!c && !world.net.open(c));
			},
			connectionIssue(a: string, b: string) {
				const from = world.net.units.get(a),
					to = world.net.units.get(b);
				if (
					from?.role === 'uplink' &&
					to?.role === 'uplink' &&
					world.s.layout.cables.some((c) => c.from === a && c.to === b)
				)
					return '';
				return from && to ? mismatch(from, to) : '';
			},
		},
	};
}
