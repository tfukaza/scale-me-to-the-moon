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
		return (p, second, { ids }) => {
			cache ??= new DnsCache(12, address, p.ttl);
			let misses = 0, resolved = 0;
			const passed: number[] = [], failed: number[] = [];
			const resolve = () => {
				misses++;
				return p.authority ? address : undefined;
			};
			for (let i = 0; i < p.requests; i++) {
				if (cache.lookup(second, p.ttl, resolve) !== undefined) {
					resolved++;
					passed.push(ids[i]);
				} else failed.push(ids[i]);
			}
			return {
				handled: { passed, failed },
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
	['requests', 'resolved'],
);
/** Serves the first requests to arrive, up to its capacity for the second. */
export const service = component(['requests', 'capacity'], ['served'], {}, () => (p, _second, { ids }) => {
	const served = Math.min(p.requests, p.capacity);
	return { ports: { served }, handled: { passed: ids.slice(0, served), failed: ids.slice(served, p.requests) } };
}, ['requests', 'served']);
/** One request of its own for every `per` that pass by. */
export const sampleEvery = component(['requests', 'per'], ['arrivals'], {}, () => (p, _second, { spawn }) => {
	const started = Array.from({ length: Math.ceil(p.requests / p.per) }, spawn);
	return { ports: { arrivals: started.length }, handled: { entered: started, passed: started, failed: [] } };
}, ['requests', 'arrivals']);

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
		// The sites number their own requests. A page asked for late in a second is answered early in the next: its
		// request goes on then.
		const requestOf = new Map<number, number>();
		let passed: number[] = [], failed: number[] = [], leftAt: number[] = [], opened = 0;
		const ended = (asked: number, into: number[]) => {
			const request = requestOf.get(asked);
			if (request === undefined) return false;
			requestOf.delete(asked);
			into.push(request);
			return true;
		};
		sites.network.onRead = (at, asked) => { if (ended(asked, passed)) leftAt.push(at - opened); };
		sites.network.onFailedRead = (_at, asked) => { ended(asked, failed); };
		return (p, second, { ids }) => {
			const { board, slots } = installed ??= servingBoard(p.sites, p.mainRate, p.siteRate);
			const fault: WorldIncident | null = p.mainOnline ? null : {
				kind: 'cable-down', target: 'transit-0', wireId: 'transit-0', label: 'Main transit',
				start: second, end: second + 1, seed,
			};
			passed = [];
			failed = [];
			leftAt = [];
			opened = second * 1000;
			const delivered = sites.second({ board, time: second, incident: fault, webSlots: slots }, network => {
				for (let i = 0; i < p.requests; i++) {
					requestOf.set(sequence, ids[i]);
					network.admit(0, sequence++, 'read', i * p.arrivalWindowMs / p.requests);
				}
			});
			return { ports: { served: delivered.reads }, handled: { passed, failed, leftAt } };
		};
	},
	['requests', 'served'],
);
