import {lookup,fill} from '../game/resources/cache';
import { MonitorTransitions } from '../measure/run';
import { CityWorld } from '../factory/city/world';
import { FieldSession } from '../factory/field-db/session';
import { auctionWave, databaseScenarios } from '../factory/field-db/scenarios';
import { defaults } from '../factory/field-db/rules';
import { LinkExchange, preset } from '../factory/link-exchange';
import { Factory } from '../factory/engine';
import { newService } from '../factory/service';
import { copyBoard, link, type Board, type Offer } from '../factory/topology';
import type { Trace } from '../factory/workload';
import { timingMetrics } from '../factory/scorecard';
import type { Model } from './experiment';
import { byInterval } from '../game/model-run';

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
	const tickMs = auction ? 50 : 1000;
	const copies = new Map<string, { expires: number; value: unknown }>();
	let reads = 0,
		stale = 0,
		previous: unknown;
	const spectators = s.bidPhase === 'closing' && !!s.observerKey;
	function tick() {
		session.tick(tickMs);
		if (!spectators || session.time > 6000) return;
		const key = s.observerKey,
			price = session.currentValue(key, s.observerField);
		if (price !== previous && s.observerWrites === 'Delete copy (invalidate)') copies.delete(key);
		previous = price;
		const hit = lookup(copies, key, session.time);
		if (!hit) {
			reads++;
			fill(copies, key, { expires: session.time + Number(s.observerTTL), value: price }, session.time, 1);
		} else if (hit.value !== price) stale++;
	}
	const bell = session.wave.initial[0]?.closesAt;
	const planned = auction ? [
		...session.wave.arrivals.filter(a => a.incident === 'Closing rush' || a.incident === 'Two bids for Luna')
			.filter((a, i, all) => all.findIndex(other => other.incident === a.incident) === i)
			.map(a => ({ at: a.at / 1000, label: a.incident })),
		...(s.bidPhase === 'closing' && typeof bell === 'number' ? [{ at: bell / 1000, label: 'Closing bell' }] : []),
	] : definition.id === 'last-seat' ? session.wave.arrivals
		.filter((a,i,all) => all.findIndex(other=>other.incident===a.incident)===i)
		.map(a=>({at:a.at/1000,label:a.incident})) : undefined;
	return {planned, events: () => monitor.read(session.snapshot().monitor), advanceTo: byInterval(tickMs,tick), metrics() {
		const snap = session.snapshot();
		const auctionTiming = snap.auction ? timingMetrics(snap.latencies)[1].value : null;
		return {...(spectators?{'Spectator storage reads':reads,'Outdated prices':stale}:{}),'Customer promises met': Number(snap.passed), 'Wrong replies': snap.outcomes.incorrect, 'Late replies': snap.outcomes.late,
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
	return {events: () => monitor.read(sim.snapshot().monitor), advanceTo: byInterval(1000, () => sim.tick()), evidence: () => sim.indexProbeEvidence(), metrics() {
		const snap = sim.snapshot();
		return {'On-time creator pages (%)':snap.pages ?? 0,'On-time redirects (%)':snap.redirects ?? 0,'Stale creator pages':snap.stalePages,'Immediate redirects correct':snap.immediateRedirect,'Partitions read per redirect':snap.last.Redirect?.partitions.length ?? 0,'Hourly cost':snap.cost};
	}};
};
/** The pages readers ask for in the eviction replays, by record key. */
const pages = ['featured', 'archive', 'new'];
/** The replay's own reads are the whole workload: no public traffic is generated. */
const replayOffer: Offer = { id: 'cache-eviction', name: 'Eviction replay', client: '', number: '', description: '',
	peak: 0, hot: 0, keys: pages.length, budget: 0, reward: 0, mix: '' };
const referenceBoard: Board = {
	nodes: [
		{ id: 'reader', kind: 'client', label: 'Readers', x: 0, y: 230, level: 1 },
		{ id: 'app', kind: 'app', label: 'Web app', art: 'nodejs', x: 150, y: 230, level: 1 },
		{ id: 'cache', kind: 'cache', label: 'Page cache', x: 335, y: 230, level: 1 },
		{ id: 'origin', kind: 'primary', label: 'Origin', x: 520, y: 230, level: 1 },
	],
	links: [['reader', 'app'], ['app', 'cache'], ['cache', 'origin']],
	authorPrimary: false,
	replicaShare: 0,
};

/**
 * Two reading patterns replayed on the installed floor, one read a second. The requests are real ones on the
 * factory engine, so the cache station does the keeping and the evicting; this model only says which pages are
 * asked for and reads back what the cache did.
 */
const eviction: Model = (s, installed) => {
	const entries = Number(s.entries ?? 2);
	const cacheId = s.cacheNode ?? 'cache';
	const base = installed ?? referenceBoard;
	// The lesson is about which copy is dropped, so copies never expire during a replay.
	const policy = { entries, eviction: s.eviction === 'Least recently used' ? 'lru' as const : 'fifo' as const, ttl: 3600 };
	const board: Board = { ...base, nodes: base.nodes.map(node => node.id === cacheId ? { ...node, cachePolicy: policy } : node) };
	const replay = (last: string, title: string) => {
		const asked = ['featured', 'archive', 'featured', 'new', last];
		const sim = new Factory(copyBoard(board), replayOffer, 7143, newService('online'), {
			readsPerSecond: () => 0, hot: 0,
			script: asked.map((page, index) => ({ at: index * 1000, key: pages.indexOf(page) })),
		});
		const replies: Trace[] = [];
		sim.workloadReplyObserved = trace => { replies.push(trace); };
		const rows: string[][] = [];
		let hits = 0, resident: number[] = [];
		return { title, rows, sim, get hits() { return hits; }, get resident() { return resident.length; },
			/** Plays the second in which read `index` is sent, then notes what the cache did with it. */
			read(index: number) {
				if (index >= asked.length) return;
				sim.tick();
				const reply = replies[index], before = resident;
				resident = sim.cacheKeys(cacheId);
				const hit = reply?.cacheLookup?.outcome === 'hit';
				if (hit) hits++;
				const evicted = before.find(key => !resident.includes(key));
				rows.push([asked[index], !reply?.ok ? 'No reply' : hit ? 'Cache hit' : 'Origin fetch',
					evicted === undefined ? '—' : pages[evicted], resident.length ? pages[resident[0]] : '—',
					resident.length > 1 ? pages[resident[resident.length - 1]] : '—']);
			} };
	};
	const primary = replay('featured', 'Featured requested last');
	const contrast = replay('archive', 'Archive requested last');
	const controlOwners = new Map([['eviction', cacheId]]);
	return { events() {
		const latest = primary.rows.at(-1);
		if (!latest) return [];
		const [key, outcome, evicted] = latest;
		return [{ at: primary.rows.length, kind: 'traffic', label: key + ' · ' + outcome,
			detail: evicted === '—' ? undefined : 'Evicted ' + evicted }];
	}, floor() {
		const latest = primary.rows.at(-1), sim = primary.sim;
		return {
			board: sim.board, controlOwners, flow: sim.flow, replyFlow: sim.replyFlow, traffic: sim.traffic,
			queue: node => sim.queue(node),
			condition: id => id === cacheId
				? (latest ? (latest[1] === 'Cache hit' ? 'Hit' : 'Miss') + ' · ' : '') + primary.resident + '/' + entries + ' slots'
				: '',
		};
	}, advanceTo: byInterval(1000, time => {
		primary.read(time / 1000);
		contrast.read(time / 1000);
	}), metrics: () => ({
		'Cache hits': primary.hits, 'Cache hits with archive last': contrast.hits, 'Resident entries': primary.resident,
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
	return {events: () => monitor.read(world.monitorSnapshot()), advanceTo: byInterval(1000, () => world.tick()), apply(action) {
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
export const storageNetworkModels = { field, links, city, eviction };
