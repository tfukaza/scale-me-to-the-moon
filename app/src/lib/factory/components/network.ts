import { component, serveMs, status } from './component';
import { backbonePaths, repairSeconds } from './backbone-paths';
import { ServiceNetwork, emptyNetwork, maxQueueWaitMs, type NetworkEvent } from '../sandbox-network';
import type { Board, Machine } from '../topology';
import type { WorldIncident } from '../world-events';
import { DnsCache } from '../dns-cache';
import { Faults } from '../../game/engine/faults';
import type { Service, ServiceState } from '../../game/engine/kernel';
import { serveInTurn } from '../../game/stations/processor';

/** Resolver cohorts. Each caches the service address on its own. */
const cohorts = 12;

/** The backbone's schedule: which routes stand in each second of the isolation. No request passes through it. */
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
	(_seed, host) => {
		let age = -1, cut = false, external = false, independent = 0;
		let paths = backbonePaths(false, false, false);
		return {
			open() {
				age = host.read('age');
				const sites = host.read('sites');
				cut = age >= 0 && age < repairSeconds[host.read('repair')];
				external = host.read('externalDns') > 0;
				paths = backbonePaths(cut, external, sites > 0);
				independent = paths.secondary ? host.read('siteRate') * sites : 0;
			},
			level: port => Number(port === 'authority' ? paths.dns : paths.primary),
			phase: () => age < 0 ? undefined : cut ? 'Backbone isolated' : 'Backbone restored',
			status: () => ({
				authority: status(
					cut
						? 'Main BGP route withdrawn' + (external ? ' · external authority online' : '')
						: 'Main route advertised',
					paths.dns,
				),
				transit: status(
					(paths.primary ? 'Main transit reachable' : 'Main transit isolated') +
					(paths.secondary ? ' · independent transit ' + independent + ' requests/s' : ' · independent transit unconfigured'),
					paths.primary || paths.secondary,
				),
			}),
		};
	},
);
/** Each lookup is answered from its cohort's cached address, or by the authority when that address has expired. */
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
	(_seed, host) => {
		const address = 'feed';
		let cache: DnsCache | undefined;
		let asked = false, hits = 0, unanswered = 0;
		const resolve = () => {
			asked = true;
			return host.read('authority') ? address : undefined;
		};
		return {
			arrive(id, at) {
				const ttl = host.read('ttl') * 1000;
				cache ??= new DnsCache(cohorts, address, ttl);
				asked = false;
				const found = cache.lookup(at, ttl, resolve);
				if (!asked) hits++;
				if (found !== undefined) return host.pass(id, at + serveMs);
				unanswered++;
				host.fail(id, at + serveMs);
			},
			status: () => ({ resolvers: status(hits + ' cache hits · ' + unanswered + ' unanswered', unanswered === 0) }),
			close() { hits = unanswered = 0; },
		};
	},
	{ stream: ['requests', 'resolved'] },
);
/**
 * A machine that serves `capacity` requests a second, one at a time in arrival order, on the shared processor
 * station. A request that would wait too long for its turn is turned away.
 */
export const service = component(['requests', 'capacity'], ['served'], {}, (_seed, host) => {
	const node: Machine = { id: 'service', kind: 'app', label: 'Service', level: 1, x: 0, y: 0 };
	const state: ServiceState = { free: 0 };
	const floor: Service = {
		faults: new Faults(() => null),
		machine: () => state,
		second: () => Math.floor(host.now / 1000),
		patience: (_trace, at) => at + maxQueueWaitMs,
		rate: () => host.read('capacity'),
	};
	return {
		arrive(id, at) {
			const slot = serveInTurn({ id, kind: 'read', key: id, start: at, steps: [], version: 0, expected: 0, ms: 0, ok: true },
				node, at, floor);
			if ('failure' in slot) host.fail(id, at, true);
			else host.pass(id, slot.end);
		},
	};
}, { stream: ['requests', 'served'] });

/** Starts one request of its own for every `per` it watches pass. */
export const sampleEvery = component(['requests', 'per'], ['arrivals'], {}, (_seed, host) => {
	let seen = 0;
	return {
		passing(at) {
			if (seen++ % host.read('per') === 0) host.pass(host.spawn(), at);
		},
	};
}, { tap: ['requests', 'arrivals'] });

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

/**
 * The serving sites: a router, an application server and a feed copy behind each transit link, run as a web
 * floor on the shared stations. A page is served when a site's reply lands and fails when no path carries it or
 * no site answers in time.
 */
export const servingSites = component(
	['requests', 'sites', 'mainRate', 'siteRate', 'mainOnline'], ['served'], {},
	(seed, host) => {
		let installed: ReturnType<typeof servingBoard> | undefined;
		let opened = 0, issued = 0;
		// The sites schedule their own steps on the floor's clock: each is kept here until its moment comes.
		const steps = new Map<number, NetworkEvent>();
		const sites = new ServiceNetwork(emptyNetwork(), {
			linkLoss: host.linkLoss,
			schedule(at, event) {
				steps.set(issued, event);
				host.wake(at, issued++);
			},
		});
		sites.onRead = (at, id) => host.pass(id, at);
		sites.onFailedRead = (at, id) => host.fail(id, at);
		return {
			open(second) {
				const { board, slots } = installed ??= servingBoard(host.read('sites'), host.read('mainRate'), host.read('siteRate'));
				const fault: WorldIncident | null = host.read('mainOnline') ? null : {
					kind: 'cable-down', target: 'transit-0', wireId: 'transit-0', label: 'Main transit',
					start: second, end: second + 1, seed,
				};
				opened = second * 1000;
				sites.open({ board, time: second, incident: fault, webSlots: slots });
			},
			arrive(id, at) { sites.admit(0, id, 'read', at - opened); },
			wake(at, token) {
				const step = steps.get(token);
				if (!step) return;
				steps.delete(token);
				sites.handle(at, step);
			},
			close() { sites.close(); },
		};
	},
	{ stream: ['requests', 'served'] },
);
