import { groupKey } from '../../game/resources/workflow';
import { Engine } from '../../game/engine/engine';
import { messageHopMs, type Packet } from '../../game/traffic';
import { WorkLanes } from '../../game/resources/lanes';
import { LockTable } from '../../game/resources/locks';
import { partitions, RowStore, type Row, type Value } from '../../game/resources/rows';
import { CustomerMonitor } from '../monitor';
import { allows, defaults, field, operand, validate, type Arrival, type BidBook, type DatabaseScenario, type Expected,
	type Mutation, type Page, type Settings } from './rules';

/** The disk does one round of work every ten milliseconds, five units per partition. */
const quantum = 10;
const diskBudget = 5;
const deadline = 200;
const commitOrder = '$commitOrder';
interface Receipt extends Expected {
	id: string; logicalId: string; op: string; incident: string; input: Row; at: number; readAt: number; commitAt: number;
	read?: Row; before?: Row; after?: Row; latency: number; deliveryLatency?: number; correct: boolean; lost: boolean;
	cursor?: Value[]; watermark?: number; rows?: number; partitions: number[]; expected: Expected;
}
interface ClientPage { after?: Value[]; max: number }
interface Customer { op: string; first: number; correct: boolean; delivered: boolean; firstCorrect?: number }
function describeReply(r: Receipt, bids?: BidBook) {
	if (bids && r.op === bids.operation && r.status === 'accepted' && r.expected.status === 'declined'
		&& Number(r.before?.[bids.highBid]) > Number(r.input[bids.amount]))
		return String(r.input[bids.bidder]) + ' replaced a higher bid with a lower one.';
	if (r.status !== r.expected.status)
		return r.op + ' was ' + r.status + '. The customer expected ' + r.expected.status + '.';
	if (r.status === 'page') return 'The reader received the wrong set or order of messages.';
	return r.op + ' returned different data than the customer expected.';
}
const same = (a: Value[] = [], b: Value[] = []) => a.length === b.length && a.every((v, i) => v === b[i]);
const decisionText = { accepted: 'Accepted', outbid: 'Outbid', closed: 'Closed' };

type FieldEvent = { kind: 'disk' } | { kind: 'arrival' | 'read' | 'write' | 'reply'; id: string };
interface Attempt {
	arrival: Arrival;
	trace: Receipt;
	lock?: string;
	key?: Value;
	partition?: number;
}

export class FieldSession {
	private readonly monitor = new CustomerMonitor();
	private readonly affected = new Set<string>();
	readonly settings: Settings;
	readonly wave;
	/**
	 * The session's clock. Arrivals, reads, writes and replies are events at their exact milliseconds; the disk
	 * does a round of work after everything else due at each tenth millisecond.
	 */
	private readonly engine: Engine<FieldEvent>;
	/** Every request as it crosses the floor. */
	get traffic() { return this.engine.traffic; }
	get flow() { return this.traffic.flow; }
	get replyFlow() { return this.traffic.replyFlow; }
	private readonly packets = new Map<string, Packet>();
	private readonly arrivals = new Map<string, Arrival>();
	private readonly attempts = new Map<string, Attempt>();
	private readonly disk: WorkLanes;
	private readonly store: RowStore<Row>;
	private readonly customers = new Map<string, Customer>();
	private readonly pages = new Map<string, ClientPage>();
	private commitSequence = 0;
	/** One writer at a time per lock: a lock per key, or one for the whole store. */
	private readonly locks = new LockTable<string>();
	private readonly completed = new Set<string>();
	private readonly waiting = new Map<string, string[]>();
	private readonly receipts: Receipt[] = [];
	private readonly bids = new Map<string, Receipt>();
	readonly duration: number;
	private stateErrors = 0;
	private finalProblem = '';
	constructor(
		readonly definition: DatabaseScenario,
		readonly stage = 0,
		settings = defaults(definition),
		private readonly seed = 7143,
	) {
		validate(definition);
		this.settings = { ...settings };
		for (const s of definition.slots) {
			if (!s.options.some(([v]) => v === settings[s.id])) throw new Error('Unknown choice for ' + s.label);
		}
		this.wave = definition.waves[stage];
		const id = definition.idField;
		this.store = new RowStore({ id, group: field(definition.group ?? id, this.settings), buckets: 1,
			order: definition.orderedSlot && this.settings[definition.orderedSlot] === 'off' ? [{ field: id }] : definition.order ?? [] });
		for (const row of this.wave.initial) this.put(row);
		let last = 0;
		for (const a of this.wave.arrivals) last = Math.max(last, a.at);
		this.duration = last + 2200;
		this.engine = new Engine<FieldEvent>({
			open: () => undefined,
			close() {},
			handle: (_at, event) => this.dispatch(event),
		}, seed, { durationMs: this.duration });
		this.disk = new WorkLanes(partitions.map(p => 'p' + p), 'store', this.engine.traffic, () => this.engine.now);
		for (const a of this.wave.arrivals) {
			const logical = a.logicalId ?? a.id;
			if (!this.customers.has(logical))
				this.customers.set(logical, { op: a.op, first: Infinity, delivered: false, correct: true });
			this.arrivals.set(a.id, a);
			this.engine.schedule(a.at, { kind: 'arrival', id: a.id });
		}
		this.engine.schedule(0, { kind: 'disk' }, 'sample');
	}
	/** The simulated ms the session has played up to. */
	get time() { return this.engine.now; }
	currentValue(key:Value,field:string){return this.store.primary.get(key)?.[field]}
	get done() { return this.time >= this.duration; }
	queue(p: number) { return this.disk.depth(p); }
	private later(ms: number, event: FieldEvent) { this.engine.schedule(this.time + ms, event); }
	private dispatch(event: FieldEvent) {
		if (event.kind === 'disk') {
			this.disk.step(diskBudget);
			if (this.time + quantum < this.duration) this.engine.schedule(this.time + quantum, event, 'sample');
			return;
		}
		if (event.kind === 'arrival') {
			const a = this.arrivals.get(event.id)!;
			if (!a.after || this.completed.has(a.after)) this.arrive(a);
			else {
				let list = this.waiting.get(a.after);
				if (!list) this.waiting.set(a.after, list = []);
				list.push(a.id);
			}
			return;
		}
		const attempt = this.attempts.get(event.id)!;
		const { arrival, trace } = attempt;
		const op = this.definition.operations[arrival.op];
		switch (event.kind) {
			case 'read': {
				const packet = this.packet(arrival.id), at = this.time;
				this.traffic.dequeue(packet.id, at);
				this.traffic.count('edge>store');
				this.traffic.leg(packet, 'edge', 'store', at, at + messageHopMs);
				if (op.kind !== 'page') this.traffic.stay(packet, 'store', at + messageHopMs, at + messageHopMs, at + 30);
				if (op.kind === 'page') this.readPage(op, arrival, trace);
				else this.readWrite(op, arrival, trace, attempt.key!);
				break;
			}
			case 'write':
				if (op.kind !== 'page') this.enqueue(attempt.partition!, 4, () => this.commit(op, attempt), arrival.id);
				break;
			case 'reply': this.deliver(arrival, trace); this.attempts.delete(event.id); break;
		}
	}
	private release(id: string) {
		const lock = this.attempts.get(id)?.lock;
		if (!lock) return;
		const next = this.locks.release(lock);
		if (next !== undefined) this.later(10, { kind: 'read', id: next });
	}
	private put(row: Row) {
		this.store.seed({ ...row, [commitOrder]: ++this.commitSequence });
	}
	private packet(id: string) {
		let packet = this.packets.get(id);
		if (!packet) {
			const a = this.arrivals.get(id);
			const op = a && this.definition.operations[a.op];
			packet = { id: this.engine.allocateId(), kind: op?.kind === 'page' ? 'read' : 'edit', key: id };
			this.packets.set(id, packet);
		}
		return packet;
	}
	private enqueue(partition: number, work: number, finish: () => void, id: string) {
		this.disk.enqueue(partition, work, false, finish, this.packet(id));
	}
	private arrive(a: Arrival) {
		const at = this.time;
		const customer = this.customers.get(a.logicalId ?? a.id)!;
		customer.first = Math.min(at, customer.first);
		const packet = this.packet(a.id);
		this.traffic.count('clients>edge');
		this.traffic.leg(packet, 'clients', 'edge', at, at + messageHopMs);
		// It waits at the edge for its read, longer when a lock holds it back.
		this.traffic.enqueue(packet, 'edge', at + messageHopMs);
		const r: Receipt = { id: a.id, logicalId: a.logicalId ?? a.id, op: a.op, incident: a.incident, input: a.input, at, readAt: at, commitAt: at,
			status: 'declined', expected: a.expect, latency: 0, correct: false, lost: !!a.lost, partitions: [] };
		if (this.definition.bids?.operation === a.op) this.bids.set(a.id, r);
		const op = this.definition.operations[a.op];
		const attempt: Attempt = { arrival: a, trace: r };
		this.attempts.set(a.id, attempt);
		if (op.kind === 'page') { this.later(10, { kind: 'read', id: a.id }); return; }
		const key = a.input[field(op.key, this.settings)];
		const queue = op.queueSlot && this.settings[op.queueSlot];
		const scope = queue === 'single' ? 'global' : queue === 'perKey' || queue?.startsWith('field:') ? 'record' : 'request';
		const group = queue?.startsWith('field:') ? a.input[queue.slice(6)] : key;
		const lock = groupKey(scope, JSON.stringify([group]), undefined, '*');
		attempt.key = key;
		attempt.lock = lock;
		// A request that finds its lock held waits in that lock's line and reads when its turn comes.
		if (!lock || this.locks.acquire(lock, a.id)) this.later(10, { kind: 'read', id: a.id });
	}
	private readWrite(op: Mutation, a: Arrival, trace: Receipt, key: Value) {
		const read = this.store.primary.get(key);
		trace.read = read; trace.readAt = this.time;
		const checkedAtRead = op.timing && this.settings[op.timing] === 'read';
		const allowed = (checkedAtRead || op.rejectKnownFailures) && allows(op, read, a.input, this.time, this.settings);
		if (op.rejectKnownFailures && !allowed) {
			trace.commitAt = this.time;
			trace.before = trace.after = read;
			this.release(a.id);
			this.reply(a, trace);
			return;
		}
		const group = this.store.primary.def.group;
		const destination = { ...read, [this.definition.idField]: key };
		if (op.set[group] !== undefined) {
			const value = operand(op.set[group], read, a.input, this.time, this.settings);
			if (value !== undefined) destination[group] = value;
		}
		const partition = this.store.primary.partition(destination);
		this.attempts.get(a.id)!.partition = partition;
		this.later(30, { kind: 'write', id: a.id });
	}
	private commit(op: Mutation, attempt: Attempt) {
		const { arrival: a, trace } = attempt;
		const key = attempt.key!, partition = attempt.partition!, read = trace.read;
		const checkedAtRead = op.timing && this.settings[op.timing] === 'read';
		const allowed = checkedAtRead && allows(op, read, a.input, trace.readAt, this.settings);
		const current = this.store.primary.get(key);
		trace.partitions.push(partition); trace.commitAt = this.time; trace.before = current;
		trace.after = current;
		if (op.kind === 'receipt' && current) {
			const matches = op.match?.every(ref => {
				const k = field(ref, this.settings);
				return current[k] === a.input[k];
			}) ?? true;
			trace.status = matches ? 'accepted' : 'conflict';
		} else if (checkedAtRead ? allowed : allows(op, current, a.input, this.time, this.settings)) {
			const updated = { ...current, [this.definition.idField]: key };
			for (const [k, ref] of Object.entries(op.set)) {
				const value = operand(ref, checkedAtRead ? read : current, a.input, this.time, this.settings);
				if (value === undefined) throw new Error('Missing assignment value for ' + k);
				updated[k] = value;
			}
			this.put(updated);
			trace.after = updated; trace.status = 'accepted';
		}
		if (trace.status === 'accepted' && op.result && trace.after) trace.result = [trace.after[op.result]];
		this.release(a.id);
		this.reply(a, trace);
	}
	private readPage(op: Page, a: Arrival, trace: Receipt) {
		const session = JSON.stringify([a.op, a.input[op.session], a.input[op.group]]);
		const cursor = (!a.refresh && this.pages.get(session)) || { max: this.commitSequence };
		trace.readAt = this.time; trace.cursor = cursor.after; trace.watermark = cursor.max;
		const plan = this.store.read({ field: op.group, value: a.input[op.group], order: op.order, limit: op.limit,
			after: cursor.after, watermark: { field: commitOrder, max: cursor.max } });
		trace.partitions = plan.nodes; trace.rows = plan.rows;
		trace.result = plan.found.map(row => row[this.definition.idField]);
		trace.status = 'page';
		let remaining = plan.nodes.length;
		for (let i = 0; i < plan.nodes.length; i++) this.enqueue(plan.nodes[i], plan.work[i], () => {
			if (--remaining) return;
			trace.commitAt = this.time;
			const last = plan.found.at(-1);
			if (last && !a.lost) this.pages.set(session, { max: cursor.max,
				after: op.order.slice(0, Number(this.settings[op.cursorSlot])).map(o => last[o.field]) });
			this.reply(a, trace);
		}, a.id);
	}
	private reply(a: Arrival, r: Receipt) {
		const at = this.time;
		this.traffic.countReply('edge>store');
		this.traffic.leg(this.packet(a.id), 'edge', 'store', at, at + messageHopMs, true);
		this.later(10, { kind: 'reply', id: a.id });
	}
	private deliver(a: Arrival, r: Receipt) {
		r.latency = this.time - r.at;
		r.correct = r.status === a.expect.status && same(r.result, a.expect.result);
		const customer = this.customers.get(a.logicalId ?? a.id)!;
		customer.correct &&= r.correct;
		const packet = this.packet(a.id);
		if (r.lost) this.traffic.end(packet.id, this.time, true);
		else {
			this.traffic.countReply('clients>edge');
			this.traffic.leg(packet, 'clients', 'edge', this.time, this.time + messageHopMs, true);
			this.traffic.end(packet.id, this.time + messageHopMs, false);
			r.deliveryLatency = this.time - customer.first;
			if (r.correct) customer.firstCorrect ??= r.deliveryLatency;
			customer.delivered = true;
		}
		const cohort = [a.op, a.incident, a.expect.status].join('/');
		const time = this.time / 1000;
		const incorrect = !r.correct;
		const late = r.deliveryLatency !== undefined && (customer.firstCorrect ?? 0) > deadline;
		if (incorrect || late) {
			this.affected.add(a.logicalId ?? a.id);
			if (incorrect) this.monitor.observe(time, {
				key: cohort + '/incorrect', target: a.id, message: describeReply(r, this.definition.bids),
				detail: a.incident + ' · expected ' + [a.expect.status, ...(a.expect.result ?? [])].join(' ') +
					', received ' + [r.status, ...(r.result ?? [])].join(' '),
			});
			if (late) this.monitor.observe(time, {
				key: cohort + '/late', target: a.id, message: a.op + ' took ' + customer.firstCorrect + ' ms.',
				detail: a.incident + ' · 200 ms deadline',
			});
		} else if (!r.lost && customer.correct) {
			const recovered = a.incident + ' · a comparable ' + a.op + ' met its promise.';
			this.monitor.resolve(time, cohort + '/incorrect', recovered, a.id);
			this.monitor.resolve(time, cohort + '/late', recovered, a.id);
		}
		this.receipts.push(r); // At most one receipt per authored arrival.
		this.completed.add(a.id);
		for (const id of this.waiting.get(a.id) ?? []) this.arrive(this.arrivals.get(id)!);
		this.waiting.delete(a.id);
	}
	tick(ms = 100) { this.advanceTo(this.time + quantum * Math.ceil(ms / quantum), true); }
	/**
	 * Plays up to `ms`, in slices of any size. The cable meters cover the time since they were last published:
	 * `publish` closes that stretch, and a host that plays in small slices asks for it once a second.
	 */
	advanceTo(ms: number, publish: boolean) {
		if (this.done) return;
		this.engine.advanceTo(ms);
		if (publish || this.done) this.traffic.roll();
		if (this.done) this.closeWave();
	}
	private closeWave() {
		let unanswered = 0;
		for (const [id, customer] of this.customers) {
			if (customer.delivered) continue;
			this.affected.add(id);
			unanswered++;
		}
		if (unanswered) this.monitor.observe(this.time / 1000, { key: 'unanswered', target: 'result',
			message: unanswered + ' requests ended the wave without a reply.' });
		const records = Array.from(this.store.primary.values());
		if (this.wave.exactCount !== undefined && records.length !== this.wave.exactCount) {
			this.stateErrors++;
			this.finalProblem = 'Expected ' + this.wave.exactCount + ' stored records, found ' + records.length + '.';
		}
		for (const expected of this.wave.final) {
			if (records.some(row => Object.entries(expected).every(([k,v]) => row[k] === v))) continue;
			this.stateErrors++;
			const key = expected[this.definition.idField];
			const actual = this.store.primary.get(key);
			this.finalProblem ||= this.definition.storeName + ' · expected ' + JSON.stringify(expected)
				+ ' · stored ' + (actual ? JSON.stringify(actual) : 'no record');
		}
		if (this.stateErrors) this.monitor.observe(this.time / 1000, { key: 'records', target: 'result',
			message: 'The final records broke ' + this.stateErrors + (this.stateErrors === 1 ? ' promise.' : ' promises.'), detail: this.finalProblem });
	}
	private userType(op: string) {
		return this.definition.roles?.[op] ?? op;
	}
	get roles() { return [...new Set(this.wave.arrivals.map(a => this.userType(a.op)))]; }
	testTraffic(role: string, count: 1 | 5, settings = this.settings) {
		const examples = this.wave.arrivals.filter(a => this.userType(a.op) === role || a.op === role);
		if (!examples.length) return [];
		const arrivals = Array.from({ length: count }, (_,i) => ({ ...examples[i % examples.length], id: 'test-' + i,
			logicalId: 'test-' + i, after: undefined, lost: false, at: 0 }));
		const wave = { ...this.wave, arrivals };
		const trial = new FieldSession({ ...this.definition, waves: this.definition.waves.map((w,i) => i === this.stage ? wave : w) }, this.stage, settings, this.seed);
		trial.tick(trial.duration);
		return trial.snapshot().receipts.map(r => r.op + ' · ' + r.status + (r.deliveryLatency === undefined ? '' : ' · ' + r.deliveryLatency + ' ms'));
	}
	replay(settings = this.settings) { return new FieldSession(this.definition, this.stage, settings, this.seed); }
	next() {
		return this.stage + 1 < this.definition.waves.length && this.snapshot().passed
			? new FieldSession(this.definition, this.stage + 1, this.settings, this.seed) : null;
	}
	get bell() {
		const profile = this.definition.bids;
		const at = profile && this.wave.initial[0]?.[profile.closesAt];
		return typeof at === 'number' ? at : undefined;
	}
	private offerReadout() {
		const profile = this.definition.bids, bell = this.bell;
		if (!profile || bell === undefined) return;
		const rule = this.definition.operations[profile.operation];
		if (rule.kind === 'page') return;
		const lot = field(rule.key, this.settings);
		const [slot, enabled] = profile.closing;
		const enforce = this.settings[slot] === enabled;
		const position = (ms: number) => (ms - (bell - 100)) / 2;
		const offers = [...this.bids.values()];
		return {
			bell, closed: this.time >= bell,
			storageChecks: offers.filter(bid => bid.partitions.length > 0).length,
			bids: offers.map(bid => {
				const commit = bid.partitions.length ? bid.commitAt : undefined;
				const cutoff = Number(bid.before?.[profile.closesAt] ?? bell);
				const actual = bid.status === 'accepted' ? 'accepted' :
					enforce && (commit ?? bid.readAt) >= cutoff ? 'closed' : 'outbid';
				const expected = bid.expected.status === 'accepted' ? 'accepted' : bid.expected.reason ?? 'outbid';
				const delivered = bid.deliveryLatency !== undefined;
				return {
					id: bid.id, lot: String(bid.input[lot]), bidder: String(bid.input[profile.bidder]), amount: bid.input[profile.amount],
					incident: bid.incident, at: bid.at, read: bid.read ? bid.readAt : undefined, highBidRead: bid.read?.[profile.highBid],
					commit, winner: bid.after?.[profile.winner], highBid: bid.after?.[profile.highBid],
					markers: this.arrivals.get(bid.id)?.traceDecision ? [
						{ label: 'Arrival', at: bid.at, position: position(bid.at) },
						...(bid.read ? [{ label: 'Read', at: bid.readAt, position: position(bid.readAt) }] : []),
						...(commit !== undefined ? [{ label: 'Storage decision', at: commit, position: position(commit) }] : []),
					] : [],
					status: delivered ? decisionText[actual] : 'Waiting for reply',
					expected: bid.expected.status, correct: delivered ? bid.correct : undefined,
					expectedText: decisionText[expected], correctDecision: delivered && actual === expected,
					delivery: bid.deliveryLatency,
				};
			}),
		};
	}
	snapshot() {
		const classes = new Map<string, { op: string; offered: number; good: number }>();
		const outcomes = { incorrect: 0, late: 0, unanswered: 0 };
		const latencies: number[] = [];
		let errors = 0;
		for (const c of this.customers.values()) {
			let group = classes.get(c.op);
			if (!group) classes.set(c.op, group = { op: c.op, offered: 0, good: 0 });
			group.offered++;
			const unanswered = this.done && !c.delivered;
			if (!c.correct || unanswered) errors++;
			if (!c.correct) outcomes.incorrect++;
			if (unanswered) outcomes.unanswered++;
			if (c.firstCorrect !== undefined) {
				latencies.push(c.firstCorrect);
				if (c.firstCorrect > deadline) outcomes.late++;
				else if (c.correct) group.good++;
			}
		}
		const stateErrors = this.stateErrors;
		const stats = [...classes.values()];
		const incidents = new Map<string, Receipt[]>();
		for (const receipt of this.receipts) {
			let group = incidents.get(receipt.incident);
			if (!group) incidents.set(receipt.incident, group = []);
			group.push(receipt);
		}
		const problem = this.receipts.find(r => !r.correct)
			?? this.receipts.find(r => r.deliveryLatency !== undefined && r.deliveryLatency > deadline
				&& this.affected.has(r.logicalId));
		const monitor = this.monitor.snapshot([
			{ id: 'met', label: 'Correct replies within 200 ms', value: stats.reduce((sum, c) => sum + c.good, 0) },
			{ id: 'affected', label: 'Affected logical requests', value: this.affected.size },
			{ id: 'late', label: 'Late first correct replies', value: outcomes.late },
			{ id: 'late-attempts', label: 'Attempts answered after the customer deadline',
				value: this.receipts.filter(r => (r.deliveryLatency ?? 0) > deadline).length },
			{ id: 'incorrect', label: 'Incorrect outcomes', value: outcomes.incorrect },
			{ id: 'unanswered', label: 'Unanswered requests', value: this.done ? outcomes.unanswered : 'In progress' },
			{ id: 'records', label: 'Final state discrepancies', value: this.done ? stateErrors : 'Awaiting final state' },
			{ id: 'receipts', label: 'Requests processed', value: this.receipts.length },
		], this.time / 1000);
		const auction = this.offerReadout();
		return { monitor, stats, outcomes, latencies, finalProblem: this.finalProblem, errors: errors + stateErrors, stateErrors, time: this.time, done: this.done,
			auction,
			passed: this.done && !errors && !stateErrors && stats.every(c => c.good >= c.offered * 0.95),
			incidents, receipts: this.receipts.slice(), queues: partitions.map(p => this.queue(p)), problem };
	}
}
