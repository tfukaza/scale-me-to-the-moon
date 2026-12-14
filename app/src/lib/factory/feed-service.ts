import { Engine } from '../game/engine/engine';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import { FeedProjection } from '../game/resources/feed-projection';
import { WorkLanes } from '../game/resources/lanes';
import { fifo } from '../game/work-queue';
import { messageHopMs as hop, type Packet } from '../game/traffic';
import type { Board } from './topology';
import type { RunEvent } from '../measure/run';

interface Update extends Delivery {
	post: number;
	key: number;
	published: number;
	kind: 'job';
}
interface Read {
	packet: Packet;
	at: number;
	current: boolean;
}
export interface FeedLoad {
	audiences: number[];
	writers: number[];
	burst: number;
}
interface Routes {
	input: string;
	app: string;
	db: string;
	queue?: string;
	worker?: string;
}
export const feedDuration = 6000;
const spacing = 1800,
	first = 200,
	visitsAfter = 600;

/** Bounded episode. A write worker spends 20 ms per list entry. The query lane
 * spends 10 ms per ordered list, including its contribution to the merge. */
export class FeedService {
	private readonly broker = new BrokerQueue<Update>({ capacity: 2048, policy: fifo, ack: 'commit', deliveries: 1 });
	private readonly workers = new WorkerSlots<Update, BrokerQueue<Update>>();
	private readonly engine: Engine<Read>;
	private readonly data: FeedProjection;
	private readonly queries: WorkLanes;
	private readonly eventsDue: RunEvent[] = [];
	private readonly examples: string[][] = [];
	private sequence = 0;
	private writes = 0;
	private worstLag = 0;
	private offered = 0;
	private timely = 0;
	private outdated = 0;
	private lookups = 0;
	private longest = 0;
	private peak = 0;
	readonly planned: { at: number; label: string }[] = [];
	constructor(
		private readonly board: Board,
		private readonly route: Routes,
		private readonly load: FeedLoad,
		threshold: number,
		slots: number,
		seed: number,
	) {
		this.data = new FeedProjection(load.audiences, threshold);
		for (let author = 0; author < load.audiences.length; author++) {
			const followers = this.data.publish(author, author + 1);
			for (let reader = 0; reader < followers; reader++) this.data.deliver(reader, author + 1);
		}
		for (let i = 0; i < load.writers.length; i++) {
			const at = first + spacing * i;
			this.planned.push(
				{ at: at / 1000, label: 'Publish to ' + load.audiences[load.writers[i]] + ' followers' },
				{ at: (at + visitsAfter) / 1000, label: load.burst === 1 ? 'One visit' : load.burst + ' visits' },
			);
		}
		if (route.worker) this.workers.add(route.worker, [this.broker], slots);
		this.engine = new Engine<Read>(
			{
				open: (tick) => {
					this.step(tick * 10);
					return undefined;
				},
				close: (tick) => {
					if (tick % 100 === 99) this.engine.traffic.roll();
				},
				handle: (at, read) => {
					this.engine.traffic.end(read.packet.id, at, false);
					const delay = at - read.at;
					this.longest = Math.max(this.longest, delay);
					if (!read.current) this.outdated++;
					else if (delay <= 200) this.timely++;
				},
			},
			seed,
			{ intervalMs: 10, durationMs: feedDuration },
		);
		this.queries = new WorkLanes([route.db]);
	}
	private publish(author: number, post: number, at: number) {
		const { app, db, input, queue } = this.route;
		const traffic = this.engine.traffic;
		traffic.trip({ id: ++this.sequence, kind: 'edit', key: post }, [input, app, db], at - 20, 6);
		const count = this.data.publish(author, post);
		this.eventsDue.push({
			at: at / 1000,
			kind: 'traffic',
			label: 'Post ' + post + ' saved · ' + count + ' list updates',
		});
		if (queue)
			for (let rank = 0; rank < count; rank++) {
				const job: Update = {
					id: ++this.sequence,
					key: count - rank - 1,
					kind: 'job',
					state: 'waiting',
					attempts: 0,
					eligible: at + hop,
					published: at,
					post,
				};
				if (this.broker.admit(job)) {
					traffic.count(app + '>' + queue);
					traffic.leg(job, app, queue, at, at + hop);
				}
			}
		this.peak = Math.max(this.peak, this.broker.depth);
	}
	private visit(reader: number, at: number, example: boolean) {
		const { input, app, db } = this.route;
		const traffic = this.engine.traffic;
		const packet: Packet = { id: ++this.sequence, kind: 'read', key: reader };
		const { lookups, expected, result } = this.data.read(reader);
		const current = result.length === expected.length && expected.every((v, i) => result[i] === v);
		this.offered++;
		this.lookups += lookups;
		traffic.count(input + '>' + app);
		traffic.count(app + '>' + db);
		traffic.leg(packet, input, app, at, at + hop);
		traffic.leg(packet, app, db, at + hop, at + 2 * hop);
		const stay = traffic.stay(packet, db, at + 2 * hop, Infinity, Infinity);
		this.queries.enqueue(0, lookups, false, () => {
			const end = this.engine.now + 10;
			traffic.settle(stay, end - lookups * 10, end);
			traffic.countReply(app + '>' + db);
			traffic.countReply(input + '>' + app);
			traffic.leg(packet, app, db, end, end + hop, true);
			traffic.leg(packet, input, app, end + hop, end + 2 * hop, true);
			this.engine.schedule(end + 2 * hop, { packet, at, current });
			if (example) this.examples.push([String(at), expected.join(', '), result.join(', '), String(end + 2 * hop - at)]);
		});
	}
	private step(at: number) {
		const { queue, worker, db } = this.route;
		const traffic = this.engine.traffic;
		this.workers.finish(at, (job) => {
			this.data.deliver(job.key, job.post);
			this.writes++;
			this.worstLag = Math.max(this.worstLag, at - job.published);
			this.broker.settle(job);
			traffic.end(job.id, at, false);
		});
		const wave = Math.floor((at - first) / spacing);
		if (wave >= 0 && wave < this.load.writers.length) {
			const offset = at - first - wave * spacing;
			if (!offset) this.publish(this.load.writers[wave], this.load.audiences.length + wave + 1, at);
			if (offset === visitsAfter + 10) {
				this.eventsDue.push({
					at: (at - 10) / 1000,
					kind: 'traffic',
					label: this.load.burst === 1 ? 'One reader opens the list' : this.load.burst + ' readers open their lists',
				});
				for (let i = 0; i < this.load.burst; i++) this.visit(i, at - 10, i === this.load.burst - 1);
			}
		}
		if (worker && queue)
			this.workers.dispatch(
				at,
				() => true,
				(job) => {
					traffic.stay(job, queue, job.eligible, at, at);
					traffic.count(queue + '>' + worker);
					traffic.leg(job, queue, worker, at, at + hop);
					traffic.count(worker + '>' + db);
					traffic.leg(job, worker, db, at + hop, at + 2 * hop);
					traffic.stay(job, db, at + 2 * hop, at + 2 * hop, at + 20);
					return 20;
				},
			);
		this.queries.step(1);
	}
	advanceTo(ms: number) {
		this.engine.advanceTo(ms);
	}
	events() {
		return this.eventsDue.splice(0);
	}
	evidence() {
		return [
			{
				title: 'Last visitor in each group · newest first',
				columns: ['At (ms)', 'Expected IDs', 'Shown IDs', 'Wait (ms)'],
				rows: this.examples,
			},
		];
	}
	metrics() {
		const age = this.broker.jobs.length ? this.engine.now - this.broker.jobs[0].published : 0;
		return {
			'Timely current lists (%)': this.offered ? (100 * this.timely) / this.offered : 0,
			'List writes': this.writes,
			'Peak queue': this.peak,
			'Pending updates': this.broker.jobs.length,
			'Longest update (ms)': Math.max(this.worstLag, age),
			'Outdated lists': this.outdated,
			'Lookups per visit': this.offered ? this.lookups / this.offered : 0,
			'Longest visit (ms)': this.longest,
		};
	}
	floor() {
		const traffic = this.engine.traffic;
		return {
			board: this.board,
			traffic,
			flow: traffic.flow,
			replyFlow: traffic.replyFlow,
			queue: (n: { id: string }) =>
				n.id === this.route.queue ? this.broker.depth : n.id === this.route.db ? this.queries.depth(0) : 0,
			condition: () => '',
		};
	}
}
