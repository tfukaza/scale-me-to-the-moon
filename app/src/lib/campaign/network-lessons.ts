import { burst } from './depth-capacity-packets';
import { webTiming } from '../game/pace';
import { createWorld } from '../game/world';
import { HttpService, type HttpReceipt, type HttpDesign } from '../factory/http-service';
import type { Model } from './experiment';
import { storageProbe } from './storage-probe';

const guestbook: Model = settings => storageProbe({
	storage: settings.destination === 'Remote database' ? 'remote' : 'local',
}, 'signature-1');

export function gatewayLesson(matchEndpoints: boolean, publicOnly: boolean, filterLesson: boolean, installed?:HttpDesign): ReturnType<Model> {
	const service = new HttpService({ gateway: true, matchEndpoints, publicOnly,...installed });
	const probes: HttpReceipt[] = [];
	const roles = ['Search visitor', 'Feed reader', 'Staff'];
	const paths = ['/api/search', '/api/feed', '/internal/status'];
	function send(path: string, at: number) { return service.request({ path, key: path, method: 'GET' }, at); }
	const workload = filterLesson ? [0, 1, 2, 0, 1, 2] : [0, 1, 0, 1, 0, 1, 0, 1];
	return {
		timing: webTiming,
		floor: () => service.floor(),
		roles: filterLesson ? roles : roles.slice(0, 2),
		practice(role, count) {
			const rows = Array.from({ length: count }, () => send(paths[roles.indexOf(role)], service.time));
			service.advanceTo(service.time + 1000);
			return rows.map(row => role + ' · ' + (row.status ? 'HTTP ' + row.status : 'No reply'));
		},
		step() {
			if (!probes.length) workload.forEach((role, i) => probes.push(send(paths[role], service.time + i * (filterLesson ? 1000 : 500))));
			service.advanceTo(service.time + 1000);
		},
		apply() {},
		metrics(): Record<string, number> {
			if (!filterLesson) return { 'Requests routed to their service': probes.filter(p =>
				p.end !== undefined && p.status === 200 && (installed?.endpoints ? installed.endpoints[p.reached ?? ''] === p.path : p.reached === (p.path === paths[0] ? 'search' : 'app'))).length };
			return { 'Public replies delivered': probes.filter(p => p.path !== paths[2] && p.end !== undefined && p.status === 200).length,
				'Staff requests crossed boundary': probes.filter(p => p.path === paths[2] && p.crossed).length,
				'Requests rejected at gateway': service.rejected };
		},
		visuals: () => filterLesson ? paths.map((path, i) => {
			const group = probes.filter(p => p.path === path && p.start < service.time);
			const reached = group.filter(p => i === 2 ? p.crossed : p.end !== undefined && p.status === 200).length;
			return { label: ['Search', 'Feed', 'Staff route'][i], detail: reached + '/' + group.length +
				(i === 2 ? ' crossed the public boundary' : ' received a successful reply'), status: i === 2 && reached ? 'missed' : undefined };
		}) : [],
		evidence: () => filterLesson ? [{ title: 'HTTP gateway requests',
			columns: ['Route', 'Reached the app', 'Reply'],
			rows: probes.map(probe => [probe.path, probe.crossed ? 'Yes' : 'No',
				probe.end === undefined ? 'No reply' : 'HTTP ' + probe.status]),
			issue: probes.some(probe => probe.path === paths[2] && probe.crossed)
				? 'A staff-only request passed the public gateway.' : undefined,
		}] : [],
	};
}
const edgeRouting: Model = s => gatewayLesson(s.route === 'Match endpoint', false, false);
const httpIngress: Model = s => gatewayLesson(true, s.filter === 'Public routes only', true);

const staticAssets: Model = settings => {
	type Asset = 'Poster' | 'Map';
	const locations = [{ name: 'Near', cache: new Map<string, number>(), fetches: 0, purgeDelay: 0, extraOriginMs: 0 }];
	if (settings.regions === 'Two locations')
		locations.push({ name: 'Far', cache: new Map(), fetches: 0, purgeDelay: 1000, extraOriginMs: 70 });
	type Location = typeof locations[number];
	const printed = settings.posterLink === 'printed';
	const run: { location: Location; start: number; url: string; source: string; wanted: number; keyVersion: number; version?: number; ms?: number }[] = [];
	const origin = new Map([['Poster', 1], ['Map', 1]]);
	const versioned = settings.assets === 'CDN + versioned URLs';
	const viaEdge = settings.assets !== 'Origin';
	const updateAt = 4000;
	type Event = { kind: 'publish' } | { kind: 'purge'; region: number }
		| { kind: 'request'; key: Asset; region: number }
		| { kind: 'lookup' | 'origin'; id: number; key: Asset; start: number }
		| { kind: 'reply'; id: number; version: number; start: number };
	const world = createWorld<null, Event, null>({
		initial: () => null, view: () => null,
		handle: (_, event, clock) => {
			const at = clock.timeMs;
			switch (event.kind) {
				case 'publish': origin.set('Poster', 2); return;
				case 'purge': locations[event.region].cache.delete('Poster'); return;
				case 'request': {
					const wanted = origin.get(event.key)!;
					const keyVersion = printed ? 1 : wanted;
					const url = versioned ? event.key + '-v' + keyVersion : event.key;
					const id = run.push({ location: locations[event.region], url, start: at, source: '', wanted, keyVersion }) - 1;
					clock.schedule(at + 25, { kind: 'lookup', key: event.key, id, start: at });
					return;
				}
				case 'lookup': {
					const trace = run[event.id];
					const cached = viaEdge ? trace.location.cache.get(trace.url) : undefined;
					if (cached !== undefined) {
						trace.source = 'Edge hit';
						clock.schedule(at + 25, { ...event, kind: 'reply', version: cached });
					} else {
						trace.source = viaEdge ? 'Edge miss → origin' : 'Direct origin';
						trace.location.fetches++;
						clock.schedule(at + 150 + trace.location.extraOriginMs, { ...event, kind: 'origin' });
					}
					return;
				}
				case 'origin': {
					const trace = run[event.id];
					const version = versioned ? trace.keyVersion : origin.get(event.key)!;
					if (viaEdge) trace.location.cache.set(trace.url, version);
					clock.schedule(at + (viaEdge ? 25 : 0), { ...event, kind: 'reply', version });
					return;
				}
				case 'reply':
					run[event.id].version = event.version;
					run[event.id].ms = at - event.start;
			}
		},
	}, 7143);
	world.schedule(updateAt, { kind: 'publish' });
	if (settings.assets === 'CDN + invalidate')
		locations.forEach((location, region) => world.schedule(updateAt + location.purgeDelay, { kind: 'purge', region }));
	let offered = 0;
	function request(time: number, key: Asset, region: number) {
		offered++;
		world.schedule(time, { kind: 'request', key, region });
	}
	const near: Asset[] = ['Poster', 'Poster', 'Map', 'Poster', 'Poster', 'Map', 'Poster', 'Map'];
	near.forEach((key, index) => request(index * 1000, key, 0));
	if (locations[1]) {
		for (const time of [300, 1300, 4300, 5300, 6300]) request(time, 'Poster', 1);
	}
	return {roles:locations.map(l => l.name + ' viewer'), practice:(role,count) => {
		const region = locations.findIndex(l => role === l.name + ' viewer');
		// The first scheduled fixture is at t=0; probe replies have their own request IDs.
		world.advanceTo(0);
		const first = run.length;
		for (let i = 0; i < count; i++) request(1,'Poster',region);
		world.advanceTo(299);
		return run.slice(first,first + count).map(trace => trace.location.name + ' · ' + trace.source + ' · ' + trace.ms + ' ms');
	}, step(time) {
		world.advanceTo(time + 50);
	}, apply() {}, metrics() {
		const received = run.filter(trace => trace.version !== undefined);
		const fresh = received.filter(trace => trace.version === trace.wanted).length;
		const outsideWindow = received.filter(trace => trace.version !== trace.wanted && (!printed || trace.start >= updateAt + 1000)).length;
		return { 'Incorrect replies outside correction window': outsideWindow, 'Fresh versions delivered': fresh, 'Fresh asset delivery (%)': 100 * fresh / offered,
			'Fast replies within 100 ms': received.filter(trace => (trace.ms ?? Infinity) <= 100).length,
			'Origin fetches': locations.reduce((sum, location) => sum + location.fetches, 0),
			'Most origin fetches per location': Math.max(...locations.map(location => location.fetches)),
			'Viewer requests offered': offered, 'Viewer replies delivered': received.length, 'Stale viewer replies': received.length - fresh };
	}, visuals() {
		const trace = run.at(-1);
		return [{ label: 'Viewer', detail: trace ? trace.location.name + ' · ' + trace.url + ' · expects v' + trace.wanted +
			(trace.version ? ' · received v' + trace.version : ' · awaiting reply') : 'Awaiting first asset',
			tiles: trace?.source ? [trace.source] : [],
			status: !trace?.version ? 'waiting' : trace.version === trace.wanted ? 'good' : 'missed' },
			...locations.map(location => ({ label: location.name + ' edge',
				detail: location.fetches + ' origin fetches · ' + (location.cache.size ? Array.from(location.cache, ([key, version]) =>
					versioned ? key : key + ' v' + version).join(' · ') : 'Cache empty') })),
			{ label: 'Origin', detail: 'Current poster v' + origin.get('Poster') }];
	}, evidence() {
		const wrong = run.find(trace => trace.version !== undefined && trace.version !== trace.wanted && (!printed || trace.start >= updateAt + 1000));
		const slow = run.find(trace => (trace.ms ?? 0) > 100);
		const excess = locations.find(location => location.fetches > 3);
		const issue = wrong ? wrong.location.name + ' viewer at ' + wrong.start / 1000 + ' s requested ' + wrong.url + ' and received v' + wrong.version + ' in ' + wrong.ms + ' ms. The current poster was v' + wrong.wanted + '.'
			: excess ? excess.name + ' made ' + excess.fetches + ' origin fetches, above the limit of three. ' + (slow ? slow.url + ' took ' + slow.ms + ' ms.' : '') : undefined;
		const ordered = wrong ? [wrong, ...run.filter(trace => trace !== wrong)] : run;
		return [{ title: 'Asset delivery by location', issue, columns: ['Location', 'Asset URL', 'Route', 'Expected', 'Delivered', 'Latency'],
		rows: ordered.map(trace => [trace.location.name, trace.url, trace.source, 'v' + trace.wanted,
			trace.version === undefined ? 'Pending' : 'v' + trace.version, trace.ms === undefined ? '—' : trace.ms + ' ms']) }, {
		title: 'Origin work', columns: ['Location', 'Origin fetches'], rows: locations.map(location => [location.name, String(location.fetches)]),
	}]; } };
};

export const networkLessons = { guestbook, edgeRouting, httpIngress, staticAssets, burst };
