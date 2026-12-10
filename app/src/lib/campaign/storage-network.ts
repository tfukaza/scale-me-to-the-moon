import { MonitorTransitions } from '../measure/run';
import { CityWorld } from '../factory/city/world';
import { acquire, newPool } from '../factory/database-pool';
import { FieldSession } from '../factory/field-db/session';
import { databaseScenarios } from '../factory/field-db/scenarios';
import { defaults } from '../factory/field-db/rules';
import { LinkExchange, preset } from '../factory/link-exchange';
import { PublicIngress, leaseFiber } from '../factory/public-ingress';
import { offers, starter, fiberConnection, link, type Board } from '../factory/topology';
import { Factory } from '../factory/engine';
import { timingMetrics } from '../factory/scorecard';
import type { Model } from './experiment';

const field: Model = s => {
	const definition = databaseScenarios.find(d => d.id === s.scenario)!;
	const settings = defaults(definition);
	for (const slot of definition.slots) {
		const option = slot.options.find(([value,label]) => s[slot.id] === label || s[slot.id] === value);
		if (option) settings[slot.id] = option[0];
	}
	const session = new FieldSession(definition, Number(s.wave ?? 0), settings);
	const auction = definition.id === 'auction-night';
	const monitor = new MonitorTransitions();
	return {roles: session.roles, practice: (role,count) => session.testTraffic(role,count), events: () => monitor.read(session.snapshot().monitor), step: () => session.tick(auction ? 50 : 1000), apply() {}, metrics() {
		const snap = session.snapshot();
		const auctionTiming = snap.auction ? timingMetrics(snap.latencies)[1].value : null;
		return {'Customer promises met': Number(snap.passed), 'Wrong replies': snap.outcomes.incorrect, 'Late replies': snap.outcomes.late,
			'Unanswered requests': snap.outcomes.unanswered, 'Record errors': snap.stateErrors,
			...(snap.auction ? { 'Bid checks at storage': snap.auction.storageChecks } : {}),
			...(typeof auctionTiming === 'number' ? { 'Bid reply p95 (ms)': auctionTiming } : {}) };
	}, visuals() {
		const snap = session.snapshot();
		const frame = snap.auction;
		if (!frame) return [];
		const latest = frame.bids.at(-1);
		return [{ label: 'Closing bell', detail: frame.bell + ' ms · ' + (frame.closed ? 'Closed' : 'Open'),
			status: frame.closed ? 'waiting' : undefined },
			{ label: 'Latest bidder', detail: latest ? latest.bidder + ' · ' + latest.lot + ' · ' + latest.status : 'Awaiting first bid',
				status: latest?.correct === false ? 'missed' : latest?.correct ? 'good' : 'waiting' },
			{ label: 'Storage', detail: frame.storageChecks + ' bid checks at storage' }];
	}, evidence() {
		const frame = session.snapshot().auction;
		if (!frame) return [];
		return [{ title: 'Bids and receipts · closing bell at ' + frame.bell + ' ms',
			columns: ['Bid', 'Arrival (ms)', 'Read (ms) · high bid seen', 'Storage decision (ms)', 'Winner · stored high bid', 'Receipt'],
			rows: frame.bids.map(bid => [bid.bidder + ' · ' + bid.lot + ' · ' + bid.amount, String(bid.at),
				bid.read + ' ms · ' + bid.highBidRead, bid.commit === undefined ? 'Declined at read' : String(bid.commit),
				bid.winner + ' · ' + bid.highBid, bid.status + (bid.correct === false ? ' · expected ' + bid.expected : '')]) }];
	}};
};
const links: Model = s => {
	const layout = preset(s.family === 'Indexed SQL' ? 'Indexed SQL' : 'Key-value');
	const sim = new LinkExchange(Number(s.wave ?? 1), {...layout, group:s.group === 'Creator' ? 'Creator' : 'Short code', secondary:s.lookup !== 'Primary only',
		buckets:s.buckets === '4' ? 4 : 1, order:s.order === 'Short code' ? 'Short code' : 'Creation time'}, undefined, s.probe === 'index-gap');
	const monitor = new MonitorTransitions();
	return {roles: sim.roles, practice: (role,count) => sim.testTraffic(role,count), events: () => monitor.read(sim.snapshot().monitor), step: () => sim.tick(), apply() {}, evidence: () => sim.indexProbeEvidence(), metrics() {
		const snap = sim.snapshot();
		return {'On-time creator pages (%)':snap.pages ?? 0,'On-time redirects (%)':snap.redirects ?? 0,'Stale creator pages':snap.stalePages,'Immediate redirects correct':snap.immediateRedirect,'Partitions read per redirect':snap.last.Redirect?.partitions.length ?? 0,'Hourly cost':snap.cost};
	}};
};
const network: Model = s => {
	const board = starter('connected');
	const ingress = new PublicIngress(Number(s.ttl ?? 4));
	const wired = (n: typeof board.nodes[number]) => fiberConnection(board,n.id).connected;
	const extra = leaseFiber(board)!;
	link(board,extra,board.nodes.find(n => n.id === 'lb1')!);
	ingress.begin(board,wired,0);
	ingress.setWeight(extra.id, s.weight ? Number(s.weight) : 0);
	let admitted = 0;
	const replyRun: Factory | undefined = s.ttl ? new Factory(board, offers[0], 7143, undefined, {
		readsPerSecond: () => replyRun && replyRun.time < 6 ? 60 : 0, hot: offers[0].hot,
	}, ingress) : undefined;
	return {roles: ['Visitor'], practice: (_,count) => {
		const rows: string[] = [];
		for (let i = 0; i < count; i++) rows.push(ingress.admit(i) ? 'Connection admitted' : 'Connection failed');
		return rows;
	}, apply(action) {
		if (action === 'cut') { ingress.cut('clients',1); ingress.setWeight(extra.id,1); }
	}, step(ms) {
		if (replyRun) { replyRun.tick(); return; }
		ingress.begin(board,wired,ms/1000);
		for (let i=0;i<60;i++) if (ingress.admit(ms+i*10)) admitted++;
	},metrics: () => ({'Successful connections':replyRun ? ingress.snapshot().reduce((sum, line) => sum + line.served, 0) : admitted,'Connections assigned to second IP':ingress.snapshot()[1].assigned})};
};
const pool: Model = s => {
	const connections = newPool();
	connections.limit = Number(s.connections);
	let served = 0;
	return {roles: ['Query client'], practice: (_,count) => {
		let accepted = 0;
		for (let i = 0; i < count; i++) if (acquire(connections,1,0)) accepted++;
		return [accepted + '/' + count + ' queries admitted'];
	}, step(time) { for(let i=0;i<16;i++) if(acquire(connections,1,time)) served++; },
		apply() {}, metrics: () => ({'Queries admitted':served,'Pool timeouts':connections.timeouts})};
};
const eviction: Model = s => {
	const replay = (last: string, title: string) => {
		const keys = ['featured', 'archive', 'featured', 'new', last];
		const resident = new Set<string>();
		const rows: string[][] = [];
		let hits = 0;
		return { title, rows, resident, get hits() { return hits; }, read(index: number) {
			const key = keys[index];
			const hit = resident.has(key);
			let evicted = '—';
			if (hit) {
				hits++;
				if (s.eviction === 'Least recently used') resident.delete(key);
			} else if (resident.size === 2) {
				evicted = resident.values().next().value!;
				resident.delete(evicted);
			}
			resident.add(key);
			const [oldest, newest] = resident;
			rows.push([key, hit ? 'Cache hit' : 'Origin fetch', evicted, oldest ?? '—', newest ?? '—']);
		}};
	};
	const primary = replay('featured', 'Featured requested last');
	const contrast = replay('archive', 'Archive requested last');
	const board: Board = {
		nodes: [
			{ id: 'app', kind: 'app', label: 'Web app', art: 'nodejs', x: 150, y: 230, level: 1 },
			{ id: 'cache', kind: 'cache', label: 'Page cache', x: 335, y: 230, level: 1 },
			{ id: 'origin', kind: 'primary', label: 'Origin', x: 520, y: 230, level: 1 },
		],
		links: [['app', 'cache'], ['cache', 'origin']],
		authorPrimary: false,
		replicaShare: 0,
	};
	const controlOwners = new Map([['eviction', 'cache']]);
	return { roles: ['Article reader'], practice: (_, count) => {
		const sample = replay('featured', 'Practice reads');
		for (let index = 0; index < count; index++) sample.read(index);
		return sample.rows.map(([key, outcome]) => key + ' · ' + outcome);
	}, events() {
		const latest = primary.rows.at(-1);
		if (!latest) return [];
		const [key, outcome, evicted] = latest;
		return [{ at: primary.rows.length, kind: 'traffic', label: key + ' · ' + outcome,
			detail: evicted === '—' ? undefined : 'Evicted ' + evicted }];
	}, floor() {
		const latest = primary.rows.at(-1);
		const flow = new Map<string, number>();
		if (latest) {
			flow.set('app>cache', 1);
			if (latest[1] === 'Origin fetch') flow.set('cache>origin', 1);
		}
		return {
			board, controlOwners, flow, replyFlow: flow,
			queue: () => 0,
			condition: id => id === 'cache'
				? (latest ? (latest[1] === 'Cache hit' ? 'Hit' : 'Miss') + ' · ' : '') + primary.resident.size + '/2 slots'
				: '',
		};
	}, step(time) {
		primary.read(time / 1000);
		contrast.read(time / 1000);
	}, apply() {}, metrics: () => ({
		'Cache hits': primary.hits, 'Cache hits with archive last': contrast.hits, 'Resident entries': primary.resident.size,
	}), evidence: () => [primary, contrast].map(({ title, rows }) => ({
		title, rows, columns: ['Requested', 'Result', 'Evicted', 'Oldest by policy', 'Newest by policy'],
	}))};
};
const city: Model = s => {
	const world = new CityWorld();
	const publicLine = world.s.layout.cables.find(line => line.from === 'fiber')!;
	const indexLine = world.s.layout.cables.find(line => line.from === 'log' && line.to === 'index')!;
	const monitor = new MonitorTransitions();
	return {roles: world.roles, practice: (role,count) => world.testTraffic(role,count), events: () => monitor.read(world.monitorSnapshot()), step: () => world.tick(), apply(action) {
		switch(action) {
			case 'subscribe': world.act('subscribe'); break;
			case 'cut': case 'reconnect': world.toggle(publicLine.id); break;
			case 'message': world.act('message'); break;
			case 'resume-chat': if(s.chat === 'Resubscribe') world.act('subscribe'); break;
			case 'lose-index': world.toggle(indexLine.id); break;
			case 'restore-index': if(s.index === 'Reconnect index') world.toggle(indexLine.id); break;
			case 'location': world.act('location'); break;
			case 'crawl': world.act('crawl'); break;
			case 'delete': world.deleteHeadline('writer'); break;
			case 'restore': if(s.backup === 'Restore snapshot') world.captureBackup('backup'); break;
			case 'fail-writer': world.toggle('writer'); break;
			case 'promote': if(s.writer === 'Promote replica') world.promote('reader'); break;
			case 'verify-write': world.act('publish'); break;
			default: throw new Error('Unknown city action ' + action);
		}
	},metrics() {
		const index = world.s.consumers.index;
		return {'Recovered chat messages':world.s.sessions.chat?.recovered ?? 0,'Indexed location version':index.location,
			'Distinct URLs indexed':index.crawled,'Headline restored':Number(!world.s.dbs.writer?.deleted),
			'Available promoted writer':Number(world.net.units.get('reader')?.role === 'writer' && world.s.lastManual?.operation === 'publish' && world.s.lastManual.ok)};
	}};
};
export const storageNetworkModels = { field, links, city, network, pool, eviction };
