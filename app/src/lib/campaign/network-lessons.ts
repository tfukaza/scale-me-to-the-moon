import { createWorld } from '../game/world';
import { HttpService, type HttpReceipt } from '../factory/http-service';
import type { Model } from './experiment';
import { storageProbe } from './storage-probe';

const guestbook: Model = settings => storageProbe({
	storage: settings.destination === 'Remote database' ? 'remote' : 'local',
}, 'signature-1');

function gatewayLesson(matchEndpoints: boolean, publicOnly: boolean, filterLesson: boolean): ReturnType<Model> {
	const service = new HttpService({ gateway: true, matchEndpoints, publicOnly });
	const probes: HttpReceipt[] = [];
	const roles = ['Search visitor', 'Feed reader', 'Staff'];
	const paths = ['/api/search', '/api/feed', '/internal/status'];
	function send(path: string, at: number) { return service.request({ path, key: path, method: 'GET' }, at); }
	const workload = filterLesson ? [0, 1, 2, 0, 1, 2] : [0, 1, 0, 1, 0, 1, 0, 1];
	return {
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
				p.reached === (p.path === paths[0] ? 'search' : 'app')).length };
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
	const run: { location: Location; url: string; source: string; wanted: number; version?: number; ms?: number }[] = [];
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
					const url = versioned ? event.key + '-v' + wanted : event.key;
					const id = run.push({ location: locations[event.region], url, source: '', wanted }) - 1;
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
					const version = versioned ? trace.wanted : origin.get(event.key)!;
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
		return { 'Fresh versions delivered': fresh, 'Fresh asset delivery (%)': 100 * fresh / offered,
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
	}, evidence: () => [{ title: 'Asset delivery by location', columns: ['Location', 'Asset URL', 'Route', 'Expected', 'Delivered', 'Latency'],
		rows: run.map(trace => [trace.location.name, trace.url, trace.source, 'v' + trace.wanted,
			trace.version === undefined ? 'Pending' : 'v' + trace.version, trace.ms === undefined ? '—' : trace.ms + ' ms']) }, {
		title: 'Origin work', columns: ['Location', 'Origin fetches'], rows: locations.map(location => [location.name, String(location.fetches)]),
	}] };
};

const burst: Model = s => {
	const bandwidth = Number(s.bandwidth ?? 128), buffer = Number(s.buffer ?? 16);
	const depth = Number(s.depth ?? 16), threads = Number(s.threads ?? 16);
	let waiting = 0, availableBytes = 0, cpuTime = 0;
	// All jobs need one CPU-second. Active jobs share the leased threads equally.
	const finishes: number[] = [];
	const paced = s.arrivals === 'Paced';
	const deadline = Number(s.deadline ?? 2000);
	const lease = bandwidth / 32 + buffer / 4 + depth / 4 + threads / 2;
	let offered = 0, transmitted = 0, sendRejected = 0, appRejected = 0, timely = 0, completed = 0, drain = 0;
	let peakSend = 0, peakApp = 0;
	function arrive(count = paced ? 4 : 16) {
		offered += count;
		const accepted = Math.min(count, buffer - waiting);
		waiting += accepted;
		sendRejected += count - accepted;
		peakSend = Math.max(peakSend, waiting);
	}
	function step(time: number, scheduled = true) {
		for (let elapsed = time; elapsed < time + 50; elapsed += 10) {
			if (scheduled && (!elapsed || paced && elapsed < 1000 && elapsed % 250 === 0)) arrive();
			if (finishes.length) cpuTime += 10 * Math.min(1, threads / finishes.length);
			while (finishes.length && finishes[0] <= cpuTime + 1e-8) {
				finishes.shift();
				completed++;
				drain = (elapsed + 10) / 1000;
				if (elapsed + 10 <= deadline) timely++;
			}
			availableBytes += bandwidth / 100;
			const sent = Math.min(waiting, Math.floor((availableBytes + 1e-8) / 8));
			waiting -= sent;
			transmitted += sent;
			availableBytes = Math.min(bandwidth, availableBytes - 8 * sent);
			const accepted = Math.min(sent, depth - finishes.length);
			appRejected += sent - accepted;
			for (let i = 0; i < accepted; i++) finishes.push(cpuTime + 1000);
			peakApp = Math.max(peakApp, finishes.length);
		}
	}

	return {roles:['Reader'], practice:(_,count) => {
		arrive(count);
		for (let time = 0; time < deadline + 5000; time += 50) step(time,false);
		return [timely + '/' + count + ' completed within deadline · ' + (sendRejected + appRejected) + ' rejected'];
	}, step, apply() {}, metrics: () => ({
		'Packets admitted': offered - sendRejected, 'Requests completed': timely, 'Packets transmitted': transmitted,
		'Rejected at adapter': sendRejected, 'Rejected at server': appRejected, 'Finished after deadline': completed - timely,
		'Peak adapter backlog': peakSend, 'Peak server backlog': peakApp, 'Last completion (s)': drain,
		'Lease credits': lease,
	}), visuals: () => [
		{ label: 'Send buffer', detail: waiting + '/' + buffer + ' waiting · ' + sendRejected + ' rejected',
			tiles: Array.from({ length: Math.min(6, waiting) }, () => '▰'), status: sendRejected ? 'missed' : 'waiting' },
		{ label: 'Link', detail: transmitted + '/' + offered + ' transmitted at ' + bandwidth + ' bytes/s', transfers: transmitted },
		{ label: 'Server', detail: finishes.length + '/' + depth + ' active · ' + threads + ' CPU threads · ' + appRejected + ' rejected',
			tiles: Array.from({ length: Math.min(6, finishes.length) }, () => '▰'), status: appRejected ? 'missed' : 'waiting' },
		{ label: 'Readers', detail: timely + '/16 completed within ' + deadline / 1000 + ' s · ' + (completed - timely) + ' finished late' },
	] };
};
export const networkLessons = { guestbook, edgeRouting, httpIngress, staticAssets, burst };
