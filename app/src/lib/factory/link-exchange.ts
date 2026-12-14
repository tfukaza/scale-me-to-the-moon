import { cacheIsLive, defaultCachePolicy } from './cache-policy';
import { CacheWindow } from './cache-window';
import { Engine } from '../game/engine/engine';
import type { RunEvidence } from '../game/model-run';
import { CustomerMonitor } from './monitor';
import { RowStore } from '../game/resources/rows';
import { WorkLanes } from '../game/resources/lanes';
import { messageHopMs, type Packet } from '../game/traffic';
import { linkIndexDef, linkQuery, keepNewest, otherGroup, partitions, preset, type LinkLayout, type LinkRecord } from './link-index';
import { countMetric, timingMetrics, type Scorecard } from './scorecard';
export { preset, type LinkLayout, type StorageFamily } from './link-index';

// Request costs are discrete storage work units. The scheduler gives each connected shard its own queue.
export const exchangeWaves = [
	{ name: 'Launch day', request: 'Take visitors to the right link within 200 ms.' },
	{ name: 'Creator pages', request: 'Show creators their ten newest links within 200 ms.' },
	{ name: 'The big publisher', request: 'Launch Desk is flooding the store. Keep creator pages current and redirects fast.' },
] as const;
export const exchangeWinKey = 'moon-campaign-v3:link-exchange:won-v2';
const intakeSeconds = 16;
export const waveSeconds = intakeSeconds + 2;
const second = 1000;
/** The store's disk does one round of work every ten milliseconds, and the wave's requests arrive on those rounds. */
const quantum = 10;
const rounds = second / quantum;
export type Operation = 'Redirect' | 'Creator page' | 'Publish';
const operations = ['Redirect', 'Creator page', 'Publish'] as const;
export interface Trace {
	operation: Operation; input: string; rows: number; partitions: number[]; result: string[];
	latency: number; fresh: boolean; storageWrites?: number;
}
const creatorName = (n: number) => n === 0 ? 'Launch Desk' : 'Studio ' + n;
function record(id: number, creator: string, created: number): LinkRecord {
	const code = 'k' + id.toString(36);
	return { code, creator, created, destination: '/story/' + code };
}
export function openingCatalog() {
	return Array.from({ length: 800 }, (_, i) => record(i, creatorName(i % 32), Math.floor(i / 3)));
}
export interface ExchangeDemand {
	readonly bursts: readonly number[];
	readonly extraWrites?: number;
	readonly burstDurationMs?: number;
	readonly publishDeadlineMs?: number;
	readonly checkCreatorVisibility?: boolean;
	readonly repeatedCode?: string;
	readonly repeatCount?: number;
	readonly cache?: string;
	readonly cacheSeconds?: number;
	readonly correction?: { at: number; code: string; destination: string };
	readonly client: string;
	readonly app: string;
	readonly store: string;
	readonly servers?: readonly string[];
}
export class LinkExchange {
	readonly meter = new CacheWindow();
	private readonly cached = new Map<string, { destination: string; expires: number }>();
	hits = 0;
	staleRedirects = 0;
	readonly loads = partitions.map(() => ({ reads: 0, writes: 0, work: 0, peak: 0 }));
	private readonly client: string;
	private readonly app: string;
	private readonly database: string;
	readonly layout: Readonly<LinkLayout>;
	private readonly store: RowStore<LinkRecord>;
	private readonly catalog = new Map<string, LinkRecord>();
	private readonly latest = new Map<string, LinkRecord[]>();
	/**
	 * The wave's clock. Each ten-millisecond round opens with the requests due then and one round of disk work;
	 * every hundredth round closes a second and reports it to the monitor.
	 */
	private readonly engine: Engine<never>;
	/** Every request as it crosses the floor. */
	get traffic() { return this.engine.traffic; }
	private readonly disk: WorkLanes;
	/** The request being offered; reads and writes it starts carry it. */
	private current: Packet = { id: 0, kind: 'read' };
	private packets = 0;
	/** False for a practice run, which sends only what it is handed. */
	private workload = true;
	/** The promises met when the current second began. */
	private previous = { Redirect: 0, 'Creator page': 0, Publish: 0 };
	/** The clock in simulated ms. */
	get now() { return this.engine.now; }
	private serial = 0;
	private pendingIndex = 0;
	private promptPublishes = 0;
	private visibleOnPublish = 0;
	get publishStats() {
		const sent = this.sent.Publish;
		return {
			prompt: sent ? 100 * this.promptPublishes / sent : 0,
			visible: sent ? 100 * this.visibleOnPublish / sent : 0,
		};
	}
	private readonly publishedCodes: string[] = [];
	private immediateRedirect = 0;
	private readonly probeEvents: string[][] = [];
	private sameWaveRedirects = 0;
	private readonly monitor = new CustomerMonitor();
	private readonly failed = { Redirect: 0, 'Creator page': 0, Publish: 0 };
	private readonly missedExamples = new Map<Operation, Trace>();
	private readonly evidence = new Map<string, Trace>();
	evidenceFor(target: string) { return this.evidence.get(target); }
	indexProbeEvidence(): RunEvidence[] {
		if (this.demand?.checkCreatorVisibility && this.probeEvents.length) {
			return [{ title: 'First publish', columns: ['Event', 'Result'],
				rows: this.probeEvents.map(([event, , result]) => [event, result]) }];
		}
		return this.probeEvents.length ? [{
			title: 'Redirect immediately after publish', columns: ['Event', 'Run time (ms)', 'Result'], rows: this.probeEvents,
		}] : [];
	}
	private probeEvent(event: string, result: string) {
		this.probeEvents.push([event, String(this.now), result]);
	}
	private readonly reports = new Map<Operation, Trace>();
	private readonly sent = { Redirect: 0, 'Creator page': 0, Publish: 0 };
	private readonly good = { ...this.sent };
	private readonly replies = { ...this.sent };
	private readonly correct = { ...this.sent };
	private readonly late = { ...this.sent };
	private readonly observed = { Redirect: new Set<number>(), 'Creator page': new Set<number>(), Publish: new Set<number>() };
	private readonly serving = { Redirect: new Set<number>(), 'Creator page': new Set<number>(), Publish: new Set<number>() };
	private readonly responseTimes = { Redirect: [] as number[], 'Creator page': [] as number[], Publish: [] as number[] };
	private slowPage?: Trace;
	private stalePages = 0;
	get flow() { return this.traffic.flow; }
	get replyFlow() { return this.traffic.replyFlow; }
	constructor(readonly wave = 0, layout = preset('Key-value'), readonly initial: readonly LinkRecord[] = openingCatalog(),
		private readonly checkIndexOnAck = false, readonly seed = 7143 + wave, readonly demand?: ExchangeDemand) {
		this.client = demand?.client ?? 'clients';
		this.app = demand?.app ?? 'edge';
		this.database = demand?.store ?? 'store';
		this.layout = { ...layout };
		this.engine = new Engine<never>({
			open: round => this.open(round),
			close: round => this.close(round),
			handle() {},
		}, seed, { intervalMs: quantum, durationMs: waveSeconds * second });
		this.disk = new WorkLanes(partitions.slice(0, layout.partitionCount ?? 4).map(p => 'p' + p), 'store', demand ? undefined : this.engine.traffic, () => this.now);
		this.store = new RowStore(linkIndexDef(layout.group, layout),
			layout.secondary ? linkIndexDef(otherGroup(layout.group), layout) : undefined);
		for (const row of initial) {
			this.commit(row);
			this.store.seed(row);
		}
	}
	private commit(row: LinkRecord) {
		const edit = this.catalog.has(row.code);
		this.catalog.set(row.code, row);
		if (edit) return; // Editing a destination leaves the creator’s list of codes unchanged.
		let first = this.latest.get(row.creator);
		if (!first) this.latest.set(row.creator, first = []);
		keepNewest(first, row);
	}
	private draw(max: number) {
		return Math.floor(this.engine.random() * max);
	}
	/** A new request leaves the clients and crosses the edge to the store. */
	private send(kind: Packet['kind'], key?: string) {
		this.current = { id: ++this.packets, kind, key };
		const at = this.now;
		this.traffic.count(this.client + '>' + this.app);
		this.traffic.leg(this.current, this.client, this.app, at, at + messageHopMs);
	}
	private owner(index: number) { return this.demand?.servers?.[index] ?? this.database; }
	records(index: number) { return this.store.primary.sizeAt(index); }
	private query(target: string, offset = messageHopMs) {
		this.traffic.count(this.app + '>' + target);
		this.traffic.leg(this.current, this.app, target, this.now + offset, this.now + offset + messageHopMs);
	}
	private finish(trace: Trace, began: number, probe = false, packet?: Packet) {
		// The reply leaves at the end of the round that finished its storage work.
		const hit = !trace.partitions.length && this.demand?.cache;
		const miss = this.demand?.cache && !hit && trace.operation === 'Redirect';
		const hops = this.demand ? (miss ? 6 : 4) : 0;
		trace.latency = this.now - began + (hit ? 0 : quantum) + hops * messageHopMs;
		if (trace.operation === 'Publish' && trace.latency <= (this.demand?.publishDeadlineMs ?? 200)) this.promptPublishes++;
		this.replies[trace.operation]++;
		if (trace.operation === 'Redirect' && !trace.fresh) this.staleRedirects++;
		this.correct[trace.operation] += Number(trace.fresh);
		this.late[trace.operation] += Number(trace.latency > 200);
		this.responseTimes[trace.operation].push(trace.latency);
		this.serving[trace.operation].add(Math.floor(began / second));
		if (trace.fresh && trace.latency <= 200) this.good[trace.operation]++;
		else {
			this.failed[trace.operation]++;
			this.missedExamples.set(trace.operation, trace);
		}
		this.reports.set(trace.operation, trace);
		if (probe) {
			this.immediateRedirect = Number(trace.fresh && trace.latency <= 200);
			this.probeEvent('Redirect replied', trace.result[0] ?? 'Missing destination');
		}
		if (trace.operation === 'Creator page') {
			if (!trace.fresh) this.stalePages++;
			if (!this.slowPage || trace.latency > this.slowPage.latency) this.slowPage = trace;
		}
		const source = hit || this.owner(trace.partitions[0]);
		if (this.demand?.servers) {
			for (let i = 1; i < trace.partitions.length; i++) {
				const other = this.owner(trace.partitions[i]);
				this.traffic.countReply(this.app + '>' + other);
				if(packet) this.traffic.leg(packet,this.app,other,began+trace.latency-8,began+trace.latency-4,true);
			}
		}
		this.traffic.countReply(this.app + '>' + source);
		this.traffic.countReply(this.client + '>' + this.app);
		if (packet) {
			const at = this.demand ? began + trace.latency - 2 * messageHopMs : this.now;
			this.traffic.leg(packet, this.app, source, at, at + messageHopMs, true);
			this.traffic.leg(packet, this.client, this.app, at + messageHopMs, at + 2 * messageHopMs, true);
			this.traffic.end(packet.id, at + 2 * messageHopMs, false);
		}
	}
	private read(operation: 'Redirect' | 'Creator page', key: string, probe = false) {
		const cache = operation === 'Redirect' && this.demand?.cache;
		if (cache) {
			this.query(cache);
			const held = this.cached.get(key);
			const hit = !!held && cacheIsLive(held.expires, this.now);
			this.meter.record(Math.floor(this.time), hit);
			if (hit) {
				this.hits++;
				this.cached.delete(key);
				this.cached.set(key, held);
				this.finish({ operation, input: key, result: [held.destination], rows: 0, partitions: [],
					latency: 0, fresh: held.destination === this.catalog.get(key)?.destination }, this.now, probe, this.current);
				return;
			}
			this.traffic.countReply(this.app + '>' + cache);
			this.traffic.leg(this.current, this.app, cache, this.now + 2 * messageHopMs, this.now + 3 * messageHopMs, true);
		}
		const plan = this.store.read(linkQuery(operation, key));
		if (this.demand?.servers) for (const node of plan.nodes) this.query(this.owner(node), (cache ? 3 : 1) * messageHopMs);
		else this.query(this.database, (cache ? 3 : 1) * messageHopMs);
		// Compare against authoritative data at request arrival, including ordering and ties.
		const expected = operation === 'Creator page' ? this.latest.get(key) ?? [] : undefined;
		const fresh = expected ? expected.length === plan.found.length && expected.every((r, i) => r.code === plan.found[i].code)
			: plan.found.length === 1 && plan.found[0].destination === this.catalog.get(key)?.destination;
		const result = plan.found.map(r => operation === 'Redirect' ? r.destination : r.code);
		if (probe)
			this.probeEvent('Short-code lookup started', key + ' · ' + (result[0] ?? 'No matching record yet'));
		const began = this.now, packet = this.current;
		let remaining = plan.nodes.length;
		const trace = { operation, input: key, rows: plan.rows, partitions: plan.nodes, result, latency: 0, fresh };
		for (let i = 0; i < plan.nodes.length; i++) {
			const load = this.loads[plan.nodes[i]];
			load.reads++;
			load.work += plan.work[i];
			this.disk.enqueue(plan.nodes[i], plan.work[i], operation === 'Redirect' && plan.nodes.length === 1, () => {
				if (--remaining) return;
				if (cache && fresh) {
					this.cached.delete(key);
					if (this.cached.size >= defaultCachePolicy.entries) this.cached.delete(this.cached.keys().next().value!);
					this.cached.set(key, { destination: result[0], expires: this.now + (this.demand?.cacheSeconds ?? defaultCachePolicy.ttl) * 1000 });
				}
				this.finish(trace, began, probe, packet);
			}, packet);
		}
	}
	private publish(row: LinkRecord, probe = false) {
		const primary = this.store.primary.partition(row);
		this.query(this.owner(primary));
		if (this.demand?.servers && this.store.secondary) {
			const secondary = this.store.secondary.partition(row);
			if (primary !== secondary) this.query(this.owner(secondary));
		}
		this.publishedCodes.push(row.code);
		const began = this.now, packet = this.current;
		this.store.write(row, this.layout.family === 'Key-value',
			(p, units, finish) => {
				this.loads[p].writes++;
				this.loads[p].work += units;
				this.disk.enqueue(p, units, false, finish, packet);
			},
			nodes => {
				this.commit(row);
				this.finish({ operation: 'Publish', input: row.code, rows: 1, partitions: nodes,
					result: [row.code], latency: 0, fresh: true, storageWrites: this.store.secondary ? 2 : 1 }, began, false, packet);
				if (this.demand?.checkCreatorVisibility &&
					this.store.read(linkQuery('Creator page', row.creator)).found.some(item => item.code === row.code))
					this.visibleOnPublish++;
				if (probe) {
					this.probeEvent('Publish acknowledged', row.code);
                    if(this.demand && this.layout.secondary){
                        const visible=this.store.read(linkQuery('Creator page',row.creator)).found.some(item=>item.code===row.code);
                        this.probeEvent('Creator index at acknowledgement',visible?'New code visible':'New code still missing');
                    }
					this.offer('Redirect', row.code, true);
				}
			}, delta => this.pendingIndex += delta);
	}
	get roles() { return ['Link visitor','Profile visitor','Link creator']; }
	testTraffic(role: string, count: 1 | 5) {
		const names: Record<Operation,string> = {Redirect:'Link visitor', 'Creator page':'Profile visitor', Publish:'Link creator'};
		const op = operations.find(operation => operation === role || names[operation] === role);
		if (!op) return [];
		const trial = this.replay();
		trial.workload = false;
		for (let i = 0; i < count; i++) trial.offer(op);
		while (!trial.done && trial.replies[op] < count) trial.engine.advanceTo(trial.now + quantum);
		return [trial.replies[op] + '/' + count + ' replies · ' + trial.good[op] + ' correct within 200 ms',
			...trial.responseTimes[op].map((ms,i) => 'Reply ' + (i + 1) + ' · ' + ms + ' ms')];
	}
	private offer(operation: Operation, code?: string, probe = false) {
		this.sent[operation]++;
		this.observed[operation].add(Math.floor(this.time));
		this.send(operation === 'Publish' ? 'edit' : 'read', code);
		if (operation === 'Redirect') {
			const original = this.initial[this.draw(this.initial.length)].code;
			const recent = this.wave === 2 && this.sent.Redirect % 4 === 0 ? this.publishedCodes.at(-10) : undefined;
			if (code || recent) this.sameWaveRedirects++;
			this.read(operation, code ?? recent ?? original, probe);
		} else {
			const creator = this.wave === 2 && this.draw(10) < 9 ? creatorName(0) : creatorName(this.draw(32));
			if (operation === 'Creator page') this.read(operation, creator);
			else {
				const base = 10000 * (this.wave + 1);
				const created = base + Math.floor(this.now / (second / 10));
				this.publish(record(base + this.serial++, creator, created));
			}
		}
	}
	get time() { return this.now / second; }
	get done() { return this.time >= waveSeconds; }
	get cost() { return layoutCost(this.layout); }
	queue(index: number) { return this.disk.depth(index); }
	/** Plays the next second of the wave. */
	tick() {
		if (this.done) return;
		this.engine.advanceTo(this.now + second);
	}
	/** Plays up to `ms` of the wave, in slices of any size. */
	advanceTo(ms: number) { this.engine.advanceTo(ms); }
	/** A round opens: the requests due now are offered, then the disk does its round of work. */
	private open(round: number): undefined {
		const step = round % rounds;
		if (step === 0) {
			this.missedExamples.clear();
			this.previous = { ...this.good };
		}
		if (this.workload && this.now < intakeSeconds * second) {
			if (this.checkIndexOnAck && this.now === 0) {
				this.sent.Publish++;
				this.observed.Publish.add(0);
				this.send('edit');
				this.publish(record(9999, creatorName(0), 9999), true);
			}
			const edit = this.demand?.correction;
			if (edit && this.now === edit.at) {
				const original = this.catalog.get(edit.code);
				if (original) {
					this.sent.Publish++;
					this.observed.Publish.add(Math.floor(this.time));
					this.send('edit', edit.code);
					this.publish({ ...original, destination: edit.destination });
				}
			}
			if (this.demand?.bursts.includes(Math.floor(this.time)) && this.now % second < (this.demand.burstDurationMs ?? second)) {
				for (let i = 0; i < (this.demand.extraWrites ?? 0); i++) this.offer('Publish');
				for (let i = 0; i < (this.demand.repeatCount ?? 0); i++) this.offer('Redirect', this.demand.repeatedCode);
			}
			if (step % 5 === 0) this.offer('Redirect');
			if (this.wave === 2 ? step % 20 < 10 : step % 20 === 0) this.offer('Publish');
			if (this.wave && step % 20 === 19) this.offer('Creator page');
		}
		for (let i = 0; i < (this.layout.partitionCount ?? 4); i++)
			this.loads[i].peak = Math.max(this.loads[i].peak, this.disk.depth(i));
		this.disk.step(this.layout.capacity === 'Expanded' ? 12 : 5);
	}
	/** The last round of a second closes it: the monitor hears which promises the second kept and broke. */
	private close(round: number) {
		if ((round + 1) % rounds) return;
		this.traffic.roll();
		const previous = this.previous;
		for (const op of operations) {
			const missed = this.missedExamples.get(op);
			const example = missed ?? this.reports.get(op);
			if (!example || (!missed && previous[op] === this.good[op])) continue;
			const target = op + '/' + this.time;
			this.evidence.set(target, example); // Three operations per second in an 18-second wave.
			if (missed) this.monitor.observe(this.time, { key: op, target,
				message: op === 'Creator page' ? this.failed[op] + ' creator pages arrived late or with the wrong links.'
					: op === 'Publish' ? this.failed[op] + ' publishing requests missed their deadline.'
					: this.failed[op] + ' redirects arrived late or with the wrong destination.',
				detail: example.input + ' · ' + example.latency + ' ms' + (example.fresh ? '' : ' · wrong result') });
			else this.monitor.resolve(this.time, op, 'All completed ' + op.toLowerCase() + ' requests met their promise this second.', target);
		}
		if (this.done) {
			const unfinished = Object.values(this.sent).reduce((a,b) => a+b, 0) - this.metCount - this.missedCount;
			if (unfinished > 0) this.monitor.observe(this.time, { key: 'unfinished', target: 'result', message: unfinished + ' requests still awaited replies at closing.' });
		}
	}
	private get metCount() { return this.good.Redirect + this.good.Publish + this.good['Creator page']; }
	private get missedCount() { return this.failed.Redirect + this.failed.Publish + this.failed['Creator page']; }
	private percent(op: Operation) { return this.sent[op] ? this.good[op] * 100 / this.sent[op] : null; }
	private get passed() {
		return this.done && (this.percent('Redirect') ?? 0) >= 95 && (this.percent('Publish') ?? 0) >= 95
			&& (!this.wave || (this.percent('Creator page') ?? 0) >= 95);
	}
	scorecard(): Scorecard {
		const { family, group, secondary, order, buckets, capacity } = this.layout;
		return {
			scenario: 'link-exchange', stage: String(this.wave + 1),
			workload: `${exchangeWaves[this.wave].name} · seed ${this.seed} · ${this.time}s`,
			design: `${family} · ${group} primary · ${secondary ? 'Two lookups' : 'One lookup'} · ${order} order · ${buckets} creator ${buckets === 1 ? 'bucket' : 'buckets'} · ${capacity}`,
			passed: this.done ? this.passed : undefined,
			rows: [
				{ id: 'cost', label: 'Hourly lease', value: '$' + this.cost, unit: '/ hr' },
				{ id: 'same-wave-redirects', label: 'Redirects to links published this wave', value: this.sameWaveRedirects },
				...operations.filter(op => this.sent[op]).flatMap(op => [
					countMetric(op + '-goal', op + ' · Promise met', this.good[op], this.sent[op]),
					countMetric(op + '-replied', op + ' · Replies delivered', this.replies[op], this.sent[op]),
					countMetric(op + '-uptime', op + ' · Observed uptime', this.serving[op].size, this.observed[op].size),
					countMetric(op + '-correct', op + (op === 'Creator page' ? ' · Current pages' : ' · Correct replies'), this.correct[op], this.replies[op]),
					{ id: op + '-late', label: op + ' · Late replies', value: this.late[op] },
					{ id: op + '-missing', label: op + ' · Missing replies', value: this.sent[op] - this.replies[op] },
					...timingMetrics(this.responseTimes[op], op + ' response time'),
				]),
			],
		};
	}
	snapshot() {
		const redirects = this.percent('Redirect'), pages = this.percent('Creator page'), writes = this.percent('Publish');
		const sample = this.reports.get('Redirect');
		const example = sample && this.catalog.get(sample.input);
		const offered = this.sent.Redirect + this.sent.Publish + this.sent['Creator page'];
		const monitor = this.monitor.snapshot([
			{ id: 'met', label: 'Correct replies within 200 ms', value: this.metCount },
			{ id: 'affected', label: 'Missed promises', value: this.done ? offered - this.metCount : this.missedCount },
			{ id: 'waiting', label: 'Requests awaiting a reply', value: offered - this.metCount - this.missedCount },
			{ id: 'stale', label: 'Outdated creator pages', value: this.stalePages },
		], this.time);
		return { monitor, redirects, pages, writes, example: example ?? this.initial[0], cost: this.cost, economyWin: this.cost <= 15, pendingIndex: this.pendingIndex,
			passed: this.passed, immediateRedirect: this.immediateRedirect, sameWaveRedirects: this.sameWaveRedirects,
			last: Object.fromEntries(this.reports) as Partial<Record<Operation, Trace>>,
			slowPage: this.slowPage, stalePages: this.stalePages, queues: this.store.primary.nodes.map(i => this.queue(i)) };
	}
	replay(layout = this.layout, seed = this.seed) { return new LinkExchange(this.wave, layout, this.initial, this.checkIndexOnAck, seed, this.demand); }
	next(layout = this.layout) {
		if (!this.snapshot().passed || this.wave === exchangeWaves.length - 1) return null;
		return new LinkExchange(this.wave + 1, layout, Array.from(this.catalog.values()));
	}
}

export function layoutCost(layout: LinkLayout) {
	return 12 + (layout.secondary ? 3 : 0) + (layout.capacity === 'Expanded' ? 8 : 0);
}
