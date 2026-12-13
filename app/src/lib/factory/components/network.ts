import { component, status } from './component';
import { backbonePaths, repairSeconds } from './backbone-paths';
import { NetworkTrial } from '../sandbox-network';
import type { Board, Machine } from '../topology';
import type { WorldIncident } from '../world-events';
import { DnsCache } from '../dns-cache';
export const transit = component(
	['age', 'repair', 'externalDns', 'sites', 'siteRate'],
	['authority', 'mainOnline'],
	{
		authority: {
			name: 'Authoritative DNS',
			art: 'router',
			idle: 'Advertises the authoritative DNS route.',
		},
		transit: {
			name: 'Serving path',
			art: 'app',
			idle: 'Carries requests over reachable transit paths.',
		},
	},
	() => (p) => {
		const cut = p.age >= 0 && p.age < repairSeconds[p.repair];
		const paths = backbonePaths(cut, p.externalDns > 0, p.sites > 0);
		const independentCapacity = paths.secondary ? p.siteRate * p.sites : 0;
		const reachable = paths.primary || paths.secondary;
		return {
			ports: { authority: Number(paths.dns), mainOnline: Number(paths.primary) },
			phase: p.age < 0 ? undefined : cut ? 'Backbone isolated' : 'Backbone restored',
			status: {
				authority: status(
					cut
						? 'Main BGP route withdrawn' + (p.externalDns ? ' · external authority online' : '')
						: 'Main route advertised',
					paths.dns,
				),
				transit: status(
					(paths.primary ? 'Main transit reachable' : 'Main transit isolated') +
					(paths.secondary ? ' · independent transit ' + independentCapacity + ' requests/s' : ' · independent transit unconfigured'),
					reachable,
				),
			},
		};
	},
);
export const resolver = component(
	['requests', 'authority', 'ttl'],
	['resolved'],
	{
		resolvers: {
			name: 'Resolvers',
			art: 'cache',
			idle: 'Reuse the service address until its TTL expires.',
		},
	},
	() => {
		const address = 'feed';
		let cache: DnsCache | undefined;
		return (p, second) => {
			cache ??= new DnsCache(12, address, p.ttl);
			let misses = 0, resolved = 0;
			const resolve = () => {
				misses++;
				return p.authority ? address : undefined;
			};
			for (let i = 0; i < p.requests; i++) {
				if (cache.lookup(second, p.ttl, resolve) !== undefined) resolved++;
			}
			return {
				ports: { resolved },
				status: {
					resolvers: status(
						(p.requests - misses) + ' cache hits · ' + (p.requests - resolved) + ' unanswered',
						resolved === p.requests,
					),
				},
			};
		};
	},
);
export const service = component(['requests', 'capacity'], ['served'], {}, () => (p) => ({
	ports: { served: Math.min(p.requests, p.capacity) },
}));
export const sampleEvery = component(['requests', 'per'], ['arrivals'], {}, () => (p) => ({
	ports: { arrivals: Math.ceil(p.requests / p.per) },
}));

/** Install a distinct app and feed copy behind each transit link. */
function servingBoard(sites: number, mainRate: number, siteRate: number) {
	const node = (id: string, kind: Machine['kind']): Machine => ({ id, kind, label: id, level: 1, x: 0, y: 0 });
	const board: Board = { nodes: [node('clients', 'client')], links: [], authorPrimary: true, replicaShare: 0 };
	const slots = new Map<string, number>();
	for (let i = 0; i <= sites; i++) {
		const router = node('router-' + i, 'router');
		const app = node('feed-' + i, 'app');
		const db = node('copy-' + i, 'primary');
		app.baseCapacity = i === 0 ? mainRate : siteRate;
		db.datasetId = 'feed';
		slots.set(app.id, 1);
		board.nodes.push(router, app, db);
		board.links.push(['clients', router.id, 'transit-' + i], [router.id, app.id, 'ingress-' + i], [app.id, db.id, 'read-' + i]);
	}
	return { board, slots };
}

export const servingSites = component(
	['requests', 'sites', 'mainRate', 'siteRate', 'mainOnline', 'arrivalWindowMs'], ['served'], {},
	seed => {
		let installed: ReturnType<typeof servingBoard> | undefined;
		const sites = new NetworkTrial();
		let sequence = 0;
		return (p, second) => {
			const { board, slots } = installed ??= servingBoard(p.sites, p.mainRate, p.siteRate);
			const fault: WorldIncident | null = p.mainOnline ? null : {
				kind: 'cable-down', target: 'transit-0', wireId: 'transit-0', label: 'Main transit',
				start: second, end: second + 1, seed,
			};
			const delivered = sites.second({ board, time: second, incident: fault, webSlots: slots }, network => {
				for (let i = 0; i < p.requests; i++)
					network.admit(0, sequence++, 'read', i * p.arrivalWindowMs / p.requests);
			});
			return { ports: { served: delivered.reads } };
		};
	},
);
