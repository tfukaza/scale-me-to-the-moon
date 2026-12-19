import type { Board, Machine } from '../factory/topology';
import type { Trace } from '../factory/workload';
import { Engine } from '../game/engine/engine';
import type { ServiceState } from '../game/engine/kernel';
import { steadyService } from '../game/engine/service';
import { messageHopMs } from '../game/traffic';
import { serveInTurn, serviceRate } from '../game/stations/processor';
import { BrokerQueue, type BrokerRules, type Delivery } from '../game/resources/broker';
import { ConfirmationJoin } from '../game/resources/workflow';
import { WorkerSlots } from '../game/resources/workers';
import type { PlayableModel } from '../game/model-run';

// The small model yields the host between token batches. The remote
// specialist instead holds a worker slot and uses the provider quota.
export const refundModel = { batches: 2, tokensPerBatch: 100, msPerBatch: 80 } as const;

interface Api {
	node: Machine;
	db?: Machine;
	queues: string[];
	mode: string;
	parallel: boolean;
	durable: boolean;
}
// Replay receives primitive snapshots only. It never holds live jobs or mutable run state.
export interface PlatformObserver {
	firstByte?(id: number, sent: number, arrived: number): void;
	/** The tracking row exists, independently of when the caller receives its ID. */
	registered?(id: number, at: number): void;
	visit?(id: number, node: string, sent: number, arrived: number, start: number, end: number, client?: number): void;
	snapshot?(id: number, client: number, readAt: number, status: string): void;
	statusReturn?(id: number, client: number, sent: number, arrived: number, status: string): void;
	local?(id: number, batch: number, ready: number, start: number, end: number): void;
	ack(id: number, at: number, departed?: number): void;
	pollStart?(id: number, client: number, at: number): void;
	/** The status is the snapshot at readAt, even if a save overtakes the reply. */
	poll(id: number, client: number, at: number, end: number, status: string, departed: number, readAt: number): void;
	enqueue(id: number, step: number, at: number, queue: string, sent?: number): void;
	store?(id: number, step: number, sent: number, arrived: number, start: number, end: number): void;
	requeue?(id: number, step: number, at: number, queue: string, eligible: number): void;
	ready?(id: number, step: number, at: number): void;
	/** Occupied and intended durations both start at pickup. A crash shortens only the first. */
	dispatch(id: number, step: number, at: number, duration: number, throttled: boolean, worker: string, slot: number,
		intendedDuration: number, arrived: number, tokens: number, contextAt?: number): void;
	crash(id: number, time: number, step: number, saved: number, retry: boolean): void;
	repeat(id: number, step: number, at: number): void;
	commit(id: number, step: number, at: number): void;
	done(id: number, at: number, sent?: number, arrived?: number): void;
}
interface Platform {
	linkLoss?: readonly import('../game/engine/link-loss').LinkLoss[];
	observe?: PlatformObserver;
	board: Board;
	duration: number;
	lease: number;
	fiber: string;
	gateway?: string;
	apis: Api[];
	queues: { id: string; lanes: string[]; rules: BrokerRules }[];
	workers: { id: string; slots: number; sources: string[]; stores: string[]; cache?: string }[];
	clients: number;
	interval: number;
	backoff: boolean;
	quota: number;
	requests: { start: number; kind: 'review' | 'dispute' | 'refund'; interrupt?: number }[];
}
interface Run {
	id: number;
	start: number;
	kind: string;
	interrupt?: number;
	api: Api;
	queue: string;
	state: string;
	join: ConfirmationJoin;
	steps: Set<number>;
	saved: Set<number>;
	ack?: number;
	done?: number;
	seen: number;
	lag: number;
	crash?: number;
	recovery?: number;
	wait: number;
	cause: string;
	retry?: Task;
}
interface Task extends Delivery {
	run: Run;
	step: number;
	throttled: boolean;
	interrupted: boolean;
}
type Event = { run: (at: number) => void };

export function runPlatform(p: Platform, seed: number): PlayableModel {
	const engine = new Engine<Event, undefined, ServiceState>(
		{ open: () => undefined, close: () => engine.traffic.roll(), handle: (at, e) => e.run(at) },
		seed,
		{ durationMs: p.duration, linkLoss: p.linkLoss },
	);
	const service = steadyService(engine),
		traffic = engine.traffic;
	const schedule = (at: number, run: Event['run']) => {
		if (at < p.duration) engine.schedule(at, { run });
	};
	const queues = new Map(p.queues.map((q) => [q.id, new BrokerQueue<Task>(q.rules)]));
	const workers = new WorkerSlots<Task, BrokerQueue<Task>>();
	const machines = new Map(p.workers.map((w) => [w.id, w]));
	for (const w of p.workers)
		workers.add(
			w.id,
			w.sources.map((id) => queues.get(id)!),
			w.slots,
		);
	const runs: Run[] = [],
		exchanges: string[][] = [],
		incidents: string[][] = [];
	let seq = 0,
		tokens = 0,
		active = 0,
		throttles = 0,
		replayed = 0,
		lost = 0,
		unknown = 0,
		gets = 0,
		cursor = 0;
	const api = () => p.apis[cursor++ % p.apis.length];
	const trace = (r: Run, start: number, read = false): Trace => ({
		id: ++seq,
		kind: read ? 'read' : 'edit',
		key: r.id,
		start,
		steps: [],
		version: 0,
		expected: 0,
		ms: 0,
		ok: false,
	});
	function leg(packet: Trace, from: string, to: string, start: number, end: number, reply = false) {
		if (reply) traffic.countReply(from + '>' + to);
		else traffic.count(from + '>' + to);
		traffic.leg(packet, from, to, start, end, reply);
		const dropped = engine.linkLoss.drops(reply ? to : from, reply ? from : to);
		if (dropped) schedule(end, at => traffic.end(packet.id, at, true));
		return !dropped;
	}
	function reserve(t: Trace, node: Machine, at: number, ms: number) {
		const slot = serveInTurn(t, node, at, service, (ms * serviceRate(node, service)) / (1000 * node.level));
		if ('failure' in slot) return;
		traffic.stay(t, node.id, at, slot.start, slot.end);
		return slot;
	}
	function hop(t: Trace, from: string, to: string, at: number, reply: boolean, done: Event['run']) {
		const arrival = at + messageHopMs;
		if (leg(t, from, to, at, arrival, reply)) schedule(arrival, done);
	}
	const inlet = p.gateway ?? p.fiber;
	function incoming(t: Trace, at: number, done: Event['run']) {
		if (p.gateway) hop(t, p.fiber, p.gateway, at, false, done);
		else done(at);
	}
	function respond(t: Trace, a: Api, at: number, done: (end: number, departed: number) => void) {
		hop(t, inlet, a.node.id, at, true, (time) => {
			if (p.gateway) hop(t, p.fiber, p.gateway, time, true, (end) => done(end, time));
			else done(time, at);
		});
	}
	function process(
		t: Trace,
		from: string,
		node: Machine,
		start: number,
		ms: number,
		done: (end: number, arrived: number) => void,
		visit?: PlatformObserver['visit'],
		client?: number,
	) {
		hop(t, from, node.id, start, false, (time) => {
			const slot = reserve(t, node, time, ms);
			if (!slot) return;
			visit?.(t.key, node.id, start, time, slot.start, slot.end, client);
			schedule(slot.end, (end) => done(end, time));
		});
	}
	function request(r: Run, a: Api, t: Trace, done: Event['run'], client?: number) {
		const read = t.kind === 'read';
		incoming(t, t.start, (sent) => {
			process(t, inlet, a.node, sent, read ? 12 : 20, (end) => {
				if (a.db) process(t, a.node.id, a.db, end, 2, done, p.observe?.visit, client);
				else if (read) done(end);
				else r.cause = 'No run store';
			}, p.observe?.visit, client);
		});
	}
	function poll(r: Run, at: number, client: number) {
		const a = api(), t = trace(r, at, true);
		gets++;
		p.observe?.pollStart?.(r.id, client, at);
		request(r, a, t, (readAt) => {
			// A commit during either return hop cannot change the answer already read.
			const status = a.db && a.db === r.api.db ? r.state : 'unknown';
			const saved = status === 'unknown' ? 0 : r.saved.size;
			if (a.db) p.observe?.snapshot?.(r.id, client, readAt, status);
			const reply = (time: number) => respond(t, a, time, (end, departed) => received(end, departed, status, saved, readAt));
			if (a.db) hop(t, a.node.id, a.db.id, readAt, true, (time) => {
				p.observe?.statusReturn?.(r.id, client, readAt, time, status);
				reply(time);
			});
			else reply(readAt);
		}, client);
		function received(end: number, departed: number, status: string, saved: number, readAt: number) {
			p.observe?.poll(r.id, client, at, end, status, departed, readAt);
			if (status === 'unknown') unknown++;
			if (client === 0 && r.id <= 2 && exchanges.length < 120)
				exchanges.push([
					String(Math.round(end)),
					'GET /runs/' + r.id,
					status === 'unknown' ? '404' : '200',
					status,
					String(saved),
				]);
			if (status === 'completed') {
				r.seen++;
				r.lag = Math.max(r.lag, end - r.done!);
			} else if (status !== 'failed')
				schedule(end + (p.backoff && status === 'queued' ? 1500 : p.interval), (t) => poll(r, t, client));
		}
	}
	function ack(r: Run, at: number, departed?: number) {
		r.ack = at;
		p.observe?.ack(r.id, at, departed);
		if (p.clients && r.id <= 2)
			exchanges.push([
				String(Math.round(at)),
				'POST /runs',
				r.done ? '200' : '202',
				'/runs/' + r.id,
				String(r.saved.size),
			]);
		for (let i = 0; i < p.clients; i++) schedule(at, (t) => poll(r, t, i));
	}
	function complete(r: Run, at: number, sent?: number, arrived?: number) {
		r.done = at;
		p.observe?.done(r.id, at, sent, arrived);
		r.state = 'completed';
		if (!r.saved.size) r.saved.add(5);
		if (r.ack === undefined) ack(r, at);
	}
	function localBatch(r: Run, ready: number, batch: number) {
		const api = r.api.node;
		// This is work on the submitting CPU. There is no cable to itself.
		const slot = reserve(trace(r, ready), api, ready, refundModel.msPerBatch);
		if (!slot) return;
		p.observe?.local?.(r.id, batch, ready, slot.start, slot.end);
		schedule(slot.start, (start) => {
			r.state = 'running';
			r.wait = Math.max(r.wait, start - ready);
			tokens += refundModel.tokensPerBatch;
		});
		schedule(slot.end, (end) => {
			if (batch < refundModel.batches) localBatch(r, end, batch + 1);
			else process(trace(r, end), api.id, r.api.db!, end, 2, (at, arrived) => complete(r, at, end, arrived));
		});
	}
	function enqueue(r: Run, step: number, at: number, sent?: number) {
		const admitted = queues
			.get(r.queue)!
			.admit({
				id: ++seq,
				key: r.id,
				kind: r.kind === 'dispute' ? 'urgent' : r.kind === 'refund' ? 'routine' : 'background',
				eligible: at,
				attempts: 0,
				state: 'waiting',
				run: r,
				step,
				throttled: false,
				interrupted: false,
			});
		if (admitted) p.observe?.enqueue(r.id, step, at, r.queue, sent);
	}
	function finish(job: Task, node: string, at: number) {
		const { run: r, step } = job;
		const writer = machines.get(node)!;
		if ((step === 5 || r.api.durable) && !writer.stores.includes(r.api.db!.id)) {
			r.cause = 'No write to PostgreSQL';
			return;
		}
		const advance = (time: number) => {
			if (r.state === 'failed' || r.steps.has(step)) return;
			r.steps.add(step);
			p.observe?.commit(r.id, step, time);
			const joined = r.join.commit({ key: r.id, field: String(step) });
			if (r.api.durable) r.saved.add(step);
			if (step === 5) for (const completed of r.steps) r.saved.add(completed);
			if (step === 5) {
				complete(r, time);
				return;
			}
			// Rebuild through the ordinary join. When the next step already
			// belongs to the broker, release that delivery exactly once.
			const next = step === 4 ? 5 : joined ? 4 : !r.api.parallel ? step + 1 : undefined;
			if (r.retry && next === r.retry.step) {
				r.retry.eligible = time;
				p.observe?.ready?.(r.id, next, time);
				r.retry = undefined;
			} else if (next !== undefined) enqueue(r, next, time);
			dispatch(time);
		};
		if (r.api.durable || step === 5) process(trace(r, at), node, r.api.db!, at, 2, advance,
			(id, _node, sent, arrived, start, end) => p.observe?.store?.(id, step, sent, arrived, start, end));
		else advance(at);
	}
	// Checks 1–3 join before the tool (4). Publication (5) commits the final result.
	// Provider throttling holds a slot for backoff without consuming a broker retry.
	function dispatch(at: number) {
		workers.dispatch(
			at,
			() => true,
			(job, slot, owner) => {
				const { run: r, step } = job,
					worker = machines.get(slot.node)!;
				const check = step <= 3,
					model = check || r.kind !== 'review';
				const t = trace(r, at);
				const arrived = at + messageHopMs;
				if (!leg(t, r.queue, worker.id, at, arrived)) {
					schedule(arrived, time => {
						workers.interrupt(time, candidate => candidate === job);
						const retryAt = time + 500;
						if (owner.fail(job, retryAt) === 'retry') schedule(retryAt, dispatch);
						else { lost++; r.state = 'failed'; r.cause = 'Worker delivery lost'; }
						dispatch(time);
					});
					return messageHopMs + 1;
				}
				job.throttled = model && active >= p.quota;
				// A simultaneous slot release can redispatch a throttled job
				// before its old timer fires. Keep the decision on this attempt.
				const interrupted = !job.throttled && step === r.interrupt && r.crash === undefined;
				job.interrupted = interrupted;
				const intendedDuration = job.throttled ? 150 : check ? 400 : step === 4 ? 500 : model ? 350 : 100;
				const duration = interrupted ? intendedDuration / 2 : intendedDuration;
				let contextAt: number | undefined;
				if (check && worker.cache && !job.throttled) {
					const ready = arrived + messageHopMs;
					if (leg(trace(r, arrived, true), worker.id, worker.cache, arrived, ready)) contextAt = ready;
				}
				const cost = job.throttled ? 0 : check ? (contextAt === undefined ? 400 : 200) : model ? 600 : 0;
				if (job.throttled) throttles++;
				else {
					if (model) active++;
					tokens += cost;
					if (r.state !== 'failed') r.state = 'running';
					r.wait = Math.max(r.wait, at - job.eligible);
					if (r.crash !== undefined && at >= r.crash + 500 && r.recovery === undefined) r.recovery = at - r.crash;
				}
				traffic.stay(t, worker.id, arrived, arrived, at + duration);
				p.observe?.dispatch(r.id, step, at, duration, job.throttled, slot.node, slot.index, intendedDuration,
					arrived, cost, contextAt);
				schedule(at + duration, (time) => {
					if (interrupted) {
						workers.interrupt(time, (j) => j === job);
						if (model) active--;
						r.crash = time;
						// Parallel checks are independent. A later stage (or a
						// serial check) must wait for its lost inputs to be rebuilt.
						const rebuild = (step > 3 || !r.api.parallel) && r.steps.size > r.saved.size;
						const outcome = owner.fail(job, rebuild ? Infinity : time + 500);
						p.observe?.crash(r.id, time, step, r.saved.size, outcome === 'retry');
						if (rebuild && outcome === 'retry') r.retry = job;
						incidents.push([
							String(r.id),
							check ? 'File check' : 'Tool wait',
							String(r.steps.size),
							String(r.saved.size),
							outcome,
						]);
						if (outcome === 'retry') {
							p.observe?.requeue?.(r.id, step, time, r.queue, job.eligible);
							r.state = 'queued';
							// Lose volatile state at the crash. A different worker
							// can still commit during the redelivery delay.
							const lostChecks: number[] = [];
							r.join.restart();
							for (const completed of r.steps) {
								if (r.saved.has(completed)) continue;
								r.steps.delete(completed);
								// The join itself schedules the tool after all checks.
								if (completed <= 3) lostChecks.push(completed);
							}
							schedule(time + 500, (retry) => {
								for (const check of lostChecks) {
									replayed++;
									p.observe?.repeat(r.id, check, retry);
									if (r.api.parallel || check === 1) enqueue(r, check, retry);
								}
								dispatch(retry);
							});
						} else {
							lost++;
							r.cause = outcome;
							r.state = 'failed';
						}
					}
					workers.finish(time, (j, s, q) => {
						if (j.interrupted) return;
						if (j.throttled) {
							j.state = 'waiting';
							j.attempts--;
							j.eligible = time;
							p.observe?.requeue?.(j.run.id, j.step, time, j.run.queue, time);
							return;
						}
						if (j.step <= 3 || j.run.kind !== 'review') active--;
						q.settle(j);
						finish(j, s.node, time);
					});
					dispatch(time);
				});
				return duration;
			},
		);
	}
	for (const [i, input] of p.requests.entries()) {
		schedule(input.start, (start) => {
			if (!p.apis.length) return;
			const a = api();
			const r: Run = {
				...input,
				id: i + 1,
				api: a,
				queue: '',
				state: 'unknown',
				join: new ConfirmationJoin(a.durable, ['1', '2', '3']),
				steps: new Set(),
				saved: new Set(),
				seen: 0,
				lag: 0,
				wait: 0,
				cause: '',
			};
			runs.push(r);
			// The header can make a round trip while the body is still being sent.
			// Only the complete submission reserves registration time on the API.
			if (a.mode === 'Before handoff') {
				const header = trace(r, start);
				incoming(header, start, (sent) => hop(header, inlet, a.node.id, sent, false, (arrived) => {
					p.observe?.firstByte?.(r.id, sent, arrived);
					respond(header, a, arrived, (time, departed) => ack(r, time, departed));
				}));
			}
			schedule(start + 32, (at) => request(r, a, trace(r, at), register));
			function register(end: number) {
				r.state = 'queued';
				p.observe?.registered?.(r.id, end);
				const lane = r.kind === 'review' ? 'Background' : r.kind === 'dispute' ? 'Urgent' : 'Routine';
				const q = p.queues.find((q) => a.queues.includes(q.id) && q.lanes.includes(lane));
				if (q) {
					r.queue = q.id;
					hop(trace(r, end), a.node.id, q.id, end, false, (time) => {
						enqueue(r, r.kind === 'review' ? 1 : 5, time, end);
						if (r.kind === 'review' && a.parallel) {
							enqueue(r, 2, time);
							enqueue(r, 3, time);
						}
						if (a.mode === 'Buffered') ack(r, time);
						dispatch(time);
					});
				} else if (r.kind === 'refund') {
					if (a.mode === 'Buffered') ack(r, end);
					localBatch(r, end, 1);
				} else {
					r.state = 'failed';
					r.cause = 'No matching queue';
				}
			}
		});
	}
	function metrics() {
		let complete = 0,
			visible = 0,
			delay = 0,
			post = 0,
			support = 0,
			review = 0,
			recovery = 0;
		for (const r of runs) {
			if (r.done) {
				complete++;
				if (r.kind === 'review') review = Math.max(review, r.done - r.start);
				else support = Math.max(support, r.done - r.start);
			}
			if (p.clients && r.done && r.seen === p.clients) visible++;
			delay = Math.max(delay, r.lag);
			post = Math.max(post, (r.ack ?? engine.now) - r.start);
			if (r.crash !== undefined && r.state !== 'failed')
				recovery = Math.max(recovery, r.recovery ?? engine.now - r.crash);
		}
		return {
			'Correct outcomes': complete,
			Tokens: tokens,
			'Support max (ms)': Math.ceil(support),
			'Review max (ms)': Math.ceil(review),
			'POST max (ms)': Math.ceil(post),
			'Unknown IDs': unknown,
			'Runs seen': visible,
			'Visibility max (ms)': Math.ceil(delay),
			'Status reads': gets,
			'Provider retries': throttles,
			'Lost runs': lost,
			'Repeated checks': replayed,
			'Recovery (ms)': Math.ceil(recovery),
			'Lease ($/hr)': p.lease,
		};
	}
	return {
		advanceTo: (ms) => engine.advanceTo(ms),
		metrics,
		liveMetrics: metrics,
		evidence: () => [
			{
				title: 'Run trace',
				columns: ['ID', 'Work', 'Result', 'Queue wait (ms)', 'Total (ms)'],
				rows: runs.map((r) => [
					String(r.id),
					r.kind,
					r.cause || r.state,
					String(Math.round(r.wait)),
					r.done ? String(Math.round(r.done - r.start)) : '—',
				]),
			},
			...(p.clients
				? [
						{
							title: 'API trace · first dashboard',
							columns: ['ms', 'Request', 'HTTP', 'Location / state', 'Saved steps'],
							rows: exchanges,
						},
					]
				: []),
			...(p.requests.some((r) => r.interrupt)
				? [
						{
							title: 'Worker failures',
							columns: ['ID', 'Interrupted', 'Finished', 'Saved', 'Delivery'],
							rows: incidents,
						},
					]
				: []),
		],
		floor: () => ({
			board: p.board,
			traffic,
			flow: traffic.flow,
			replyFlow: traffic.replyFlow,
			queue: (n) => queues.get(n.id)?.depth ?? 0,
			condition: () => '',
		}),
	};
}
