import { ActivityLog, type Activity, type ConsumerGroup } from '../factory/activity-history';
import { messageHopMs, Traffic } from '../game/traffic';
import type { SimulationComponent, Target } from './runtime';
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
		interruption: { start: 1, end: 6 },
		end: 8,
		brief: 'Two crawl requests name the same URL while the feed is unavailable. Index the page once by close.',
		targets: [
			{ metric: 'Distinct pages indexed', threshold: 1 },
			{ metric: 'Index writes', threshold: 1, maximum: true },
		],
	},
};

export class EventDelivery implements SimulationComponent<string> {
	private readonly log?: ActivityLog;
	private readonly broker?: Installed;
	private readonly readers: { spec: Reader; node: Installed; seen: Set<number>; versions: Map<string, number> }[] = [];
	private readonly pending: Activity[] = [];
	/** Each update waiting in the broker, then each copy delivered to a consumer. */
	readonly traffic = new Traffic();
	private readonly trace: string[][] = [];
	private readonly consumed = new Set<number>();
	private writes = 0;
	constructor(
		private readonly board: Installation,
		private readonly contract: StreamContract,
	) {
		const graph = new InstalledGraph(board);
		this.broker = graph.receiver('log') ?? graph.receiver('queue');
		if (!this.broker) return;
		if (this.broker.tool === 'log') this.log = new ActivityLog(this.broker.settings.storage === '20 seconds' ? 20 : 8);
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
	}
	apply() {}
	step(ms: number) {
		const t = ms / 1000;
		this.log?.expire(t);
		for (const [id, u] of this.contract.updates.entries())
			if (u.second === t && this.broker) {
				const event = { id, user: 0, at: t };
				this.traffic.enqueue({ id: id + 1, kind: 'job', key: u.key }, this.broker.id, ms);
				if (this.log) this.log.append(event);
				else this.pending.push(event);
			}
		this.traffic.advance(ms);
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
				this.traffic.dequeue(e.id + 1, ms);
				// Each consumer gets its own copy of the update.
				const copy = { id: (e.id + 1) * 64 + this.readers.indexOf(r), kind: 'job' as const, key: u.key };
				this.traffic.count(this.broker!.id + '>' + r.node.id);
				this.traffic.leg(copy, this.broker!.id, r.node.id, ms, ms + messageHopMs);
				this.traffic.stay(copy, r.node.id, ms + messageHopMs);
				this.trace.push([String(t), u.key, String(u.version), r.node.id]);
				return true;
			};
			if (this.log) this.log.consume(r.spec.group, r.node.level * 4, receive);
			else {
				let count = 0;
				for (const e of this.pending)
					if (!this.consumed.has(e.id) && count < r.node.level * 4) {
						this.consumed.add(e.id);
						receive(e);
						count++;
					}
			}
		}
		this.traffic.roll();
	}
	metrics() {
		const history = this.readers.find((r) => r.spec.group === 'history'),
			audit = this.readers.find((r) => r.spec.group === 'analytics');
		return {
			'Live records delivered': history?.seen.size ?? 0,
			'Audit records delivered': audit?.seen.size ?? 0,
			'Latest indexed version': history?.versions.get('driver A') ?? 0,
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
