import { MonitorTransitions } from '../measure/run';
import { Traffic } from '../game/traffic';
import { CityWorld } from '../factory/city/world';
import { defaultPoolWaitMs, newPool, reserveConnection } from '../factory/database-pool';
import { FieldSession } from '../factory/field-db/session';
import { auctionWave, databaseScenarios } from '../factory/field-db/scenarios';
import { defaults } from '../factory/field-db/rules';
import { LinkExchange, preset } from '../factory/link-exchange';
import { PublicIngress, leaseFiber } from '../factory/public-ingress';
import { offers, starter, fiberConnection, link, type Board } from '../factory/topology';
import { Factory } from '../factory/engine';
import { timingMetrics } from '../factory/scorecard';
import type { Model } from './experiment';

const field: Model = s => {
	const source = databaseScenarios.find(d => d.id === s.scenario)!;
	const definition = s.bidPhase === 'rush' ? {
		...source, waves: [source.waves[0], auctionWave(true, false)],
	} : source;
	const settings = defaults(definition);
	for (const slot of definition.slots) {
		const option = slot.options.find(([value,label]) => s[slot.id] === label || s[slot.id] === value);
		if (option) settings[slot.id] = option[0];
	}
	const session = new FieldSession(definition, Number(s.wave ?? 0), settings);
	const auction = definition.id === 'auction-night';
	const monitor = new MonitorTransitions();
	const expectReceipt = (bid: { expected: string; incident: string }) => bid.expected === 'accepted' ? 'Accepted'
		: ['In flight at closing', 'After closing'].includes(bid.incident) ? 'Closed' : 'Outbid';
	return {roles: session.roles, practice: (role,count) => session.testTraffic(role,count), events: () => monitor.read(session.snapshot().monitor), step: () => session.tick(auction ? 50 : 1000), apply() {}, metrics() {
		const snap = session.snapshot();
		const auctionTiming = snap.auction ? timingMetrics(snap.latencies)[1].value : null;
		return {'Customer promises met': Number(snap.passed), 'Wrong replies': snap.outcomes.incorrect, 'Late replies': snap.outcomes.late,
			'Unanswered requests': snap.outcomes.unanswered, 'Record errors': snap.stateErrors,
			...(snap.auction ? { 'Bid checks at storage': snap.auction.storageChecks,
				'Wrong bidder receipts': snap.outcomes.unanswered + snap.auction.bids.filter(bid => bid.delivery !== undefined && bid.status !== expectReceipt(bid)).length,
				'Correct bid replies within 200 ms (%)': 100 * snap.auction.bids.filter(bid =>
					bid.delivery !== undefined && bid.delivery <= 200 && bid.status === expectReceipt(bid)).length / session.wave.arrivals.length,
			} : {}),
			...(typeof auctionTiming === 'number' ? { 'Bid reply p95 (ms)': auctionTiming } : {}) };
	}, visuals() {
		const snap = session.snapshot();
		const frame = snap.auction;
		if (!frame) return [];
		const latest = frame.bids.at(-1);
		return [...(s.bidPhase && s.bidPhase !== 'closing' ? [] : [{ label: 'Closing bell', detail: frame.bell + ' ms · ' + (frame.closed ? 'Closed' : 'Open'),
			status: frame.closed ? 'waiting' as const : undefined }]),
			{ label: 'Latest bidder', detail: latest ? latest.bidder + ' · ' + latest.lot + ' · ' + latest.status : 'Awaiting first bid',
				status: latest?.correct === false ? 'missed' : latest?.correct ? 'good' : 'waiting' },
			{ label: 'Storage', detail: frame.storageChecks + ' bid checks at storage' }];
	}, evidence() {
		const snap = session.snapshot();
		const frame = snap.auction;
		if (!frame) {
			const problem = snap.problem;
			const issue = problem ? problem.incident + ' · ' + (!problem.correct
				? 'The reply did not match the expected outcome.'
				: 'The correct reply arrived after the deadline.') : snap.finalProblem || undefined;
			return [{
				title: 'Request outcomes',
				columns: ['Request', 'Expected', 'Delivered', 'Time'],
				rows: snap.receipts.map(receipt => [
					receipt.incident,
					receipt.expected.status + (receipt.expected.result ? ' · ' + receipt.expected.result.join(', ') : ''),
					receipt.deliveryLatency === undefined ? 'No reply' : receipt.status +
						(receipt.result ? ' · ' + receipt.result.join(', ') : ''),
					receipt.deliveryLatency === undefined ? '—' : receipt.deliveryLatency + ' ms',
				]),
				issue,
			}];
		}
		const wrong = frame.bids.find(bid => bid.delivery !== undefined && bid.status !== expectReceipt(bid));
		const late = frame.bids.find(bid => (bid.delivery ?? 0) > 200);
		const overBudget = s.bidPhase === 'rush' && frame.storageChecks > Number(s.checkBudget);
		const excess = overBudget ? frame.bids.filter(bid => bid.commit !== undefined).sort((a, b) => a.commit! - b.commit!)[Number(s.checkBudget)] : undefined;
		const first = wrong ?? late ?? excess;
		const issue = first && (first.bidder + ' · ' + first.lot + ' · ' + first.amount + ' at ' + first.at + ' ms. ' +
			(wrong ? first.status + ' receipt, expected ' + expectReceipt(first) + '.'
				: late ? 'Reply took ' + first.delivery + ' ms against the 200 ms deadline.'
				: 'This bid exceeded the storage allowance of ' + s.checkBudget + ' checks.'));
		const ordered = first ? [first, ...frame.bids.filter(bid => bid !== first)] : frame.bids;
		return [{ title: s.bidPhase && s.bidPhase !== 'closing' ? 'Bids and receipts' : 'Bids and receipts · closing bell at ' + frame.bell + ' ms',
			issue: issue || snap.finalProblem || undefined,
			columns: ['Bid', 'Arrival', 'Read · high bid seen', 'Storage decision', 'Winner · stored high bid', 'Receipt / expected', 'Reply latency'],
			rows: ordered.map(bid => [bid.bidder + ' · ' + bid.lot + ' · ' + bid.amount, bid.at + ' ms',
				bid.read === undefined ? 'Pending' : bid.read + ' ms · ' + bid.highBidRead,
				bid.commit === undefined ? 'No storage check' : bid.commit + ' ms',
				bid.winner === undefined ? 'No write' : bid.winner + ' · ' + bid.highBid,
				bid.status + ' / ' + expectReceipt(bid), bid.delivery === undefined ? 'Pending' : bid.delivery + ' ms']) }];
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
	const maxWait = Number(s.waitTimeout ?? defaultPoolWaitMs);
	let served = 0, longestWait = 0;
	function admit(count: number, time: number) {
		let accepted = 0;
		for (let i = 0; i < count; i++) {
			const lease = reserveConnection(connections, 1, time, maxWait);
			if (!lease) continue;
			accepted++;
			longestWait = Math.max(longestWait, lease.start - time);
		}
		return accepted;
	}
	return {
		roles: ['Query client'],
		practice: (_, count) => [admit(count, 0) + '/' + count + ' queries admitted'],
		step(time) { served += admit(16, time); },
		apply() {},
		metrics: () => ({
			'Queries admitted': served,
			'Pool timeouts': connections.timeouts,
			'Peak backend connections': connections.peakActive,
			'Longest admitted wait (ms)': longestWait,
		}),
		evidence: () => [{
			title: 'Connection admission',
			columns: ['Admitted', 'Timed out', 'Peak connections', 'Longest admitted wait'],
			rows: [[String(served), String(connections.timeouts), String(connections.peakActive), longestWait + ' ms']],
			issue: connections.timeouts
				? connections.timeouts + ' callers reached their ' + maxWait + ' ms wait limit before getting a connection.'
				: undefined,
		}],
	};
};
const eviction: Model = (s, installed) => {
	const entries = Number(s.entries ?? 2);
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
			} else if (resident.size === entries) {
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
	const board: Board = installed ?? {
		nodes: [
			{ id: 'app', kind: 'app', label: 'Web app', art: 'nodejs', x: 150, y: 230, level: 1 },
			{ id: 'cache', kind: 'cache', label: 'Page cache', x: 335, y: 230, level: 1 },
			{ id: 'origin', kind: 'primary', label: 'Origin', x: 520, y: 230, level: 1 },
		],
		links: [['app', 'cache'], ['cache', 'origin']],
		authorPrimary: false,
		replicaShare: 0,
	};
	const cacheId = s.cacheNode ?? 'cache';
	const caller = s.cacheCaller ?? 'app';
	const origin = s.cacheOrigin ?? 'origin';
	const controlOwners = new Map([['eviction', cacheId]]);
	const traffic = new Traffic();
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
		return {
			board, controlOwners, flow: traffic.flow, replyFlow: traffic.replyFlow, traffic,
			queue: () => 0,
			condition: id => id === cacheId
				? (latest ? (latest[1] === 'Cache hit' ? 'Hit' : 'Miss') + ' · ' : '') + primary.resident.size + '/' + entries + ' slots'
				: '',
		};
	}, step(time) {
		const before = primary.rows.length;
		primary.read(time / 1000);
		contrast.read(time / 1000);
		const row = primary.rows.at(-1);
		if (row && primary.rows.length > before) {
			// The app asks the cache; on a miss the cache fetches from the origin before it answers.
			const packet = { id: primary.rows.length, kind: 'read' as const, key: row[0] };
			const path = row[1] === 'Origin fetch' ? [caller, cacheId, origin] : [caller, cacheId];
			traffic.trip(packet, path, time, 3);
		}
		traffic.advance(time);
		traffic.roll();
	}, apply() {}, metrics: () => ({
		'Cache hits': primary.hits, 'Cache hits with archive last': contrast.hits, 'Resident entries': primary.resident.size,
		...(s.cacheLease === undefined ? {} : { 'Redis lease ($/hr)': Number(s.cacheLease) }),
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
