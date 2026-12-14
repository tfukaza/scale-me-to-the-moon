import type { Activity } from '../factory/activity-history';
import { Engine } from '../game/engine/engine';
import { Log, type ConsumerGroup } from '../game/resources/log';
import { messageHopMs } from '../game/traffic';
import type { PlayableModel, Target } from './runtime';
import { type Installation, type Installed } from './equipment';
import { InstalledGraph } from './workshop-design';

interface Update {
	key: string;
	version: number;
	second: number;
}
interface Reader {
	tool: 'worker' | 'app' | 'index';
	group: ConsumerGroup;
	joins: number;
}
interface StreamContract {
	trackedKey?: string;
	updates: Update[];
	readers: Reader[];
	end: number;
	brief: string;
	targets: Target[];
	interruption?: { start: number; end: number };
}
const history: Reader = { tool: 'worker', group: 'history', joins: 0 };
export const streams: Record<string, StreamContract> = {
	'late-audit': {
		updates: Array.from({ length: 32 }, (_, i) => ({ key: 'event-' + i, version: 1, second: Math.floor(i / 2) })),
		readers: [history, { ...history, group: 'analytics', joins: 12 }],
		end: 20,
		brief:
			'The live reader needs every event. An auditor joins at 12 seconds and needs the same 32 records by 20 seconds.',
		targets: [
			{ metric: 'Live records delivered', threshold: 32 },
			{ metric: 'Audit records delivered', threshold: 32 },
		],
	},
	'chat-reconnect': {
		updates: [
			{ key: 'message-1', version: 1, second: 2 },
			{ key: 'message-2', version: 1, second: 9 },
		],
		readers: [history],
		interruption: { start: 8, end: 12 },
		end: 15,
		brief:
			'Deliver the conversation to a reader whose connection drops from 8 to 12 seconds, including the message posted while offline.',
		targets: [{ metric: 'Live records delivered', threshold: 2 }],
	},
	'location-index': {
		trackedKey: 'driver A',
		updates: [
			{ key: 'driver A', version: 1, second: 0 },
			{ key: 'driver A', version: 2, second: 4 },
		],
		readers: [{ tool: 'index', group: 'history', joins: 0 }],
		interruption: { start: 1, end: 8 },
		end: 12,
		brief:
			'A driver changes position while the location index is disconnected. By close, return the latest position for that driver.',
		targets: [{ metric: 'Latest indexed version', threshold: 2 }],
	},
	'search-index': {
		updates: [
			{ key: '/moon', version: 1, second: 2 },
			{ key: '/moon', version: 1, second: 4 },
		],
		readers: [{ tool: 'index', group: 'history', joins: 0 }],
		interruption: { start: 1, end: 13 },
		end: 15,
		brief: 'Two crawl requests name the same URL while the feed is unavailable. Index the page once by close.',
		targets: [
			{ metric: 'Distinct pages indexed', threshold: 1 },
			{ metric: 'Index writes', threshold: 1, maximum: true },
		],
	},
};

/** A consumer polls its broker this often and takes up to this many records per process each time. */
const pollMs = 1000, recordsPerPoll = 4;
type StreamEvent = { kind: 'publish'; id: number } | { kind: 'poll' };

/**
 * Updates published to a broker and read by the consumers wired to it. A publication is an event at its own
 * moment; each consumer polls on its own cadence. A log keeps every record for its retention window and lets
 * each consumer group read at its own offset; a queue hands each record to one consumer and forgets it.
 */
export class EventDelivery implements PlayableModel {
	readonly planned;
	private readonly log?: Log<Activity>;
	private readonly broker?: Installed;
	private readonly readers: { spec: Reader; node: Installed; seen: Set<number>; versions: Map<string, number> }[] = [];
	private readonly pending: Activity[] = [];
	private readonly engine: Engine<StreamEvent>;
	/** Each update waiting in the broker, then each copy delivered to a consumer. */
	get traffic() { return this.engine.traffic; }
	private readonly trace: string[][] = [];
	private readonly consumed = new Set<number>();
	private writes = 0;
	constructor(
		private readonly board: Installation,
		private readonly contract: StreamContract,
	) {
		const outage = contract.interruption;
		this.planned = outage ? [
			{ at: outage.start, label: 'Reader offline' },
			...contract.updates.map(update => ({ at: update.second, label: update.key + ' · version ' + update.version })),
			{ at: outage.end, label: 'Reader reconnects' },
		].sort((a, b) => a.at - b.at) : [];
		this.engine = new Engine<StreamEvent>({
			open: () => undefined,
			close: () => this.traffic.roll(),
			handle: (at, event) => event.kind === 'publish' ? this.publish(at, event.id) : this.poll(at),
		}, 7143, { intervalMs: pollMs });
		const graph = new InstalledGraph(board);
		this.broker = graph.receiver('log') ?? graph.receiver('queue');
		if (!this.broker) return;
		if (this.broker.tool === 'log') this.log = new Log<Activity>(this.broker.settings.storage === '20 seconds' ? 20 : 8);
		for (const spec of contract.readers) {
			const node = graph
				.outputsOf(this.broker)
				.find(
					(n) =>
						n.tool === spec.tool &&
						(spec.tool === 'index' || (n.settings.group === 'Audit' ? 'analytics' : 'history') === spec.group),
				);
			if (node) this.readers.push({ spec, node, seen: new Set(), versions: new Map() });
		}
		// A second's publications are in the broker before that second's poll.
		for (const [id, update] of contract.updates.entries()) this.engine.schedule(update.second * 1000, { kind: 'publish', id });
		this.engine.schedule(0, { kind: 'poll' });
	}
	advanceTo(ms: number) {
		this.engine.advanceTo(ms);
	}
	private publish(at: number, id: number) {
		const event = { id, user: 0, at: at / 1000 };
		this.traffic.enqueue({ id: id + 1, kind: 'job', key: this.contract.updates[id].key }, this.broker!.id, at);
		if (this.log) this.log.append(event, 0);
		else this.pending.push(event);
	}
	/** Every connected consumer asks the broker for records. */
	private poll(at: number) {
		const t = at / 1000;
		if (at + pollMs <= this.contract.end * 1000) this.engine.schedule(at + pollMs, { kind: 'poll' });
		this.log?.expire(t);
		for (const r of this.readers) {
			const outage = this.contract.interruption;
			if (t < r.spec.joins || (outage && t >= outage.start && t < outage.end)) continue;
			const receive = (e: Activity) => {
				const u = this.contract.updates[e.id];
				const resume = Math.max(r.spec.joins, outage && t >= outage.end ? outage.end : 0);
				if (r.node.settings.resume !== 'Committed offset' && e.at < resume) return true;
				r.seen.add(e.id);
				if (
					r.node.tool === 'index' &&
					(r.node.settings.duplicate !== 'Ignore indexed version' || r.versions.get(u.key) !== u.version)
				)
					this.writes++;
				r.versions.set(u.key, u.version);
				this.traffic.dequeue(e.id + 1, at);
				// Each consumer gets its own copy of the update.
				const copy = { id: (e.id + 1) * 64 + this.readers.indexOf(r), kind: 'job' as const, key: u.key };
				this.traffic.count(this.broker!.id + '>' + r.node.id);
				this.traffic.leg(copy, this.broker!.id, r.node.id, at, at + messageHopMs);
				this.traffic.stay(copy, r.node.id, at + messageHopMs);
				this.trace.push([String(t), u.key, String(u.version), r.node.id]);
				return true;
			};
			const budget = r.node.level * recordsPerPoll;
			if (this.log) this.log.consume(r.spec.group, budget, receive);
			else {
				let count = 0;
				for (const e of this.pending)
					if (!this.consumed.has(e.id) && count < budget) {
						this.consumed.add(e.id);
						receive(e);
						count++;
					}
			}
		}
	}
	metrics() {
		const history = this.readers.find((r) => r.spec.group === 'history'),
			audit = this.readers.find((r) => r.spec.group === 'analytics');
		return {
			'Live records delivered': history?.seen.size ?? 0,
			'Audit records delivered': audit?.seen.size ?? 0,
			'Latest indexed version': this.contract.trackedKey ? history?.versions.get(this.contract.trackedKey) ?? 0 : 0,
			'Distinct pages indexed': history?.versions.size ?? 0,
			'Index writes': this.writes,
		};
	}
	evidence() {
		const issue = !this.broker
			? 'The event stream could not reach a broker.'
			: this.readers.length < this.contract.readers.length
				? 'A required consumer was missing from the broker’s connected subscriptions.'
				: undefined;
		return [{ title: 'Consumer deliveries', columns: ['Time (s)', 'Record', 'Version', 'Consumer'], rows: this.trace, issue }];
	}
	floor() {
		return {
			board: this.board,
			flow: this.traffic.flow,
			replyFlow: this.traffic.replyFlow,
			traffic: this.traffic,
			queue: () => 0,
			condition: () => '',
		};
	}
}
