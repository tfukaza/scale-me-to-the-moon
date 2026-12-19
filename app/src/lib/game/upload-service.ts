import { ms, uploadReadings } from './upload-readings';
import { serviceCapacity, type Board, type Machine } from '../factory/topology';
import type { Trace } from '../factory/workload';
import { ConnectionPool } from '../factory/connection-pool';
import { busyLanes, queuedTasks, setLanes } from '../factory/machine-service';
import { Engine } from './engine/engine';
import type { ServiceState } from './engine/kernel';
import { steadyService } from './engine/service';
import { serveInTurn, serveProcessor, serviceRate } from './stations/processor';
import { BrokerQueue, QueueLine, type Delivery } from './resources/broker';
import { ClientAgent, type ClientProfile, type ClientVisit } from './resources/client';
import { WorkerSlots } from './resources/workers';
import { StateRows, type StateRecord, type StorageMode } from './resources/state-rows';
import { messageHopMs } from './traffic';
import { fifo } from './work-queue';
import type { PlayableModel } from './model-run';

export interface UploadFile {
	/** Reuse the same observer or group across files. Each viewer keeps their own slot. */
	clientId?: string;
	clientName?: string;
	profile?: ClientProfile;
	name: string;
	size: number;
	start: number;
	cancelAt?: number;
	announcement?: string;
	work: number;
}
export interface UploadPlan {
	readonly linkLoss?: readonly import('./engine/link-loss').LinkLoss[];
	/** Omit for existing profiles where arrivals already include upstream travel. */
	hopMs?: number;
	statusStorage?: StorageMode;
	seed?: number;
	files: UploadFile[];
	deadline: number;
	ackMs: number;
	delayMs: number;
	maxGapMs?: number;
	maxReplyMs?: number;
	duration: number;
	memoryLimit?: number;
	queryWork: number;
	maxWait: number;
	/** POST and GET share these places, including the request running on the processor. */
	apiLimit?: number;
	/** Each parallel stack runs at the API machine's own speed. */
	apiStacks?: number;
	/** All status reads, including judges outside the sampled client history. */
	onPollAdmission?: (job: Job, sent: number, visit: PollVisit) => void;
	chunk: number;
	tick: number;
	clients: number;
	stagger: number;
	interval: number;
	backoff: boolean;
	stream: boolean;
	discard: boolean;
	early: boolean;
	inline: boolean;
	board: Board;
	api: Machine;
	fiber: string;
	broker?: string;
	db?: Machine;
	workers: { id: string; slots: number; writes: boolean }[];
}
type State = 'Queued' | 'Running' | 'Completed';
/** The reservation that served a status read, or a zero-length refusal at admission. */
export interface PollVisit {
	readonly arrive: number;
	readonly start: number;
	readonly end: number;
	/** Physical stack on a parallel API. Refused requests never acquire one. */
	readonly lane?: number;
	/** Only set when all places were occupied, independent of the patience limit. */
	readonly apiFull?: number;
}
/** One physical body operation, observed when the store completes or refuses it. */
export interface StagingVisit extends PollVisit {
	readonly sent: number;
	readonly operation: 'stage' | 'delete';
	readonly size: number;
	readonly stored: number;
	readonly refused: boolean;
}
export interface Poll {
	at: number;
	/** Node.js starts the HTTP response after the lookup has returned. */
	responded: number;
	reply: number;
	api: PollVisit;
	db?: PollVisit;
	recordedAt?: number;
	refusedBy?: string;
	state: State | '404' | '503';
}
export type StatusRow = StateRecord<State>;
export interface Job extends UploadFile {
	readonly clients: ClientVisit[];
	transfer?: number;
	queued?: number;
	enqueued?: number;
	running?: number;
	done?: number;
	latest?: Poll;
	/** Last observer to receive Completed, including the value captured at lookup. */
	lastSeen?: Poll;
	pollLog: Poll[];
	failures: number;
	id: number;
	bytes: number;
	buffer: number;
	staged: number;
	/** At most one visit per received chunk and one disconnect cleanup. */
	readonly staging: StagingVisit[];
	/** Staged data just before disconnect cleanup, including the last received chunk. */
	stagedAtDisconnect?: number;
	aborted?: boolean;
	abortedAt?: number;
	final?: number;
	submission?: PollVisit;
	ack?: number;
	startWork?: number;
	ready?: number;
	observed?: number;
	readonly status?: State;
	readonly records: readonly StatusRow[];
	error?: string;
	unknown?: boolean;
	rejected?: boolean;
	/** The original GET can return after a refused retry. Histories stay in reply order. */
	firstPoll?: Poll;
	firstPollOk?: boolean;
	seen: number;
	polls: number;
	history: string[];
	wait?: number;
}
interface Task extends Delivery {
	job: Job;
}
type Event = { run: (at: number) => void };

/** A finite upload batch. HTTP requests share one processor, background work runs independently. */
export function uploadService(p: UploadPlan): PlayableModel & {
	readonly jobs: readonly Job[];
	readonly bodyPeak: {
		readonly at: number;
		readonly size: number;
		readonly buffers: readonly { readonly id: number; readonly offset: number; readonly size: number }[];
	};
	readonly line: QueueLine;
	readonly traffic: import('./traffic').TrafficView;
	readonly now: number;
	readonly busy: number;
	readonly waiting: number;
	readonly refused: number;
	depth(): number;
} {
	const hop = p.hopMs ?? 0;
	const replyMs = hop || messageHopMs;
	const rows = new StateRows<State>(p.statusStorage);
	const line = new QueueLine();
	const people = new Map<string, ClientAgent>();
	const jobs: Job[] = p.files.map((file, i) => ({
		...file,
		clients: [],
		id: i + 1,
		get records() {
			return rows.records(i + 1);
		},
		get status() {
			return rows.records(i + 1).at(-1)?.state;
		},
		bytes: 0,
		buffer: 0,
		staged: 0,
		staging: [],
		seen: 0,
		polls: 0,
		history: [],
		pollLog: [],
		failures: 0,
	}));
	const queue = new BrokerQueue<Task>({ capacity: Infinity, policy: fifo, ack: 'handoff', deliveries: 1 });
	const workers = new WorkerSlots<Task, BrokerQueue<Task>>();
	const writers = new Set<string>();
	for (const worker of p.workers) {
		workers.add(worker.id, [queue], worker.slots);
		if (worker.writes) writers.add(worker.id);
	}
	const engine = new Engine<Event, undefined, ServiceState>(
		{
			open: () => undefined,
			close: () => engine.traffic.roll(),
			handle: (at, event) => event.run(at),
		},
		p.seed ?? 7143,
		{ durationMs: p.duration, linkLoss: p.linkLoss },
	);
	const traffic = engine.traffic;
	const service = steadyService(engine);
	service.patience = (_, at) => at + p.maxWait;
	const stacks = p.apiStacks ?? 1;
	if (!Number.isSafeInteger(stacks) || stacks < 1) throw new RangeError('Expected whole, positive API stacks.');
	const processor = service.machine(p.api.id);
	const singleRate = serviceRate(p.api, service), rate = singleRate * stacks;
	if (stacks > 1) service.rate = (node) => node === p.api ? rate : serviceCapacity(node);
	// Even without a cap, keep the parallel reservations to count exact
	// queue depth when several cores finish at slightly different times.
	const apiLimit = p.apiLimit ?? (stacks > 1 ? Infinity : undefined);
	if (apiLimit !== undefined) setLanes(processor, stacks, 0);
	const pool = new ConnectionPool(12, p.maxWait);
	const schedule = (at: number, run: Event['run']) => {
		if (at < p.duration) engine.schedule(at, { run });
	};
	// Reuse one snapshot of the simultaneous high-water mark, never a sum of individual peaks.
	const bodyPeak = { at: 0, size: 0, buffers: jobs.map(({ id }) => ({ id, offset: 0, size: 0 })) };
	let sequence = 0,
		writes = 0,
		refused = 0,
		waiting = 0,
		busy = 0;
	const seconds = Array.from({ length: Math.ceil(p.duration / 1000) }, () => ({
		gets: 0,
		posts: 0,
		failed: 0,
		served: 0,
		depth: 0,
		busy: 0,
	}));
	const bucket = (at: number) => seconds[Math.min(seconds.length - 1, Math.floor(at / 1000))];
	const depth = () => {
		if (!processor.held) return queuedTasks(processor, rate, engine.now);
		let pending = 0;
		for (const end of processor.held) if (end > engine.now) pending++;
		return pending - busyLanes(processor, engine.now);
	};
	// POST admission occurs at the final byte. A status read goes through the
	// same processor, then borrows a connection for its indexed lookup.
	function request(
		job: Job,
		at: number,
		read: boolean,
		from: string,
		node: Machine,
		done: (end: number, ok: boolean, visit: PollVisit, replied?: boolean) => void,
	) {
		const trace: Trace = {
			id: !read && node === p.api && job.transfer !== undefined ? job.transfer : ++sequence,
			kind: read ? 'read' : 'edit',
			key: job.id,
			start: at,
			steps: [],
			version: 0,
			expected: 0,
			ms: 0,
			ok: false,
		};
		const api = node === p.api,
			cable = from + '>' + node.id;
		// Schedule arrivals at send time so rendering never has to infer a trip retroactively.
		if (hop && (read || !api)) {
			traffic.leg(trace, from, node.id, at, at + hop);
			if (engine.linkLoss.drops(from, node.id)) {
				traffic.count(cable);
				schedule(at + hop, time => traffic.end(trace.id, time, true));
			} else schedule(at + hop, admit);
		} else {
			if (!hop) traffic.leg(trace, from, node.id, api && !read ? job.start : Math.max(0, at - messageHopMs), at);
			admit(at);
		}
		function admit(at: number) {
			const sample = bucket(at);
			if (api) {
				if (read) sample.gets++;
				else sample.posts++;
			}
			traffic.count(cable);
			const grant = api ? undefined : pool.reserve(at);
			const limit = api ? apiLimit : undefined;
			const slot = api || grant
				? serveInTurn(trace, node, grant?.start ?? at, service, api ? 1 : p.queryWork, limit)
				: undefined;
			if (!slot || 'failure' in slot) {
				if (grant) pool.commit(grant, grant.start);
				traffic.stay(trace, node.id, at, at, at, { rejected: true });
				traffic.end(trace.id, at, true);
				if (api) {
					sample.failed++;
					refused++;
				}
				// Count refusals at admission even when an earlier reply ends the watch in flight.
				if (read) job.failures++;
				// Admission has already released reservations ending at this instant.
				const full = limit !== undefined && (processor.held?.length ?? 0) >= limit;
				const visit = { arrive: at, start: at, end: at, ...(full && { apiFull: limit }) };
				if (api && read) p.onPollAdmission?.(job, trace.start, visit);
				done(at, false, visit);
				return;
			}
			if (grant) pool.commit(grant, slot.end);
			traffic.stay(trace, node.id, at, slot.start, slot.end);
			const visit = {
				arrive: at, start: slot.start, end: slot.end,
				...(api && stacks > 1 && { lane: slot.lane }),
			};
			if (api) {
				if (read) p.onPollAdmission?.(job, trace.start, visit);
				else {
					job.submission = visit;
					job.wait = slot.start - at;
				}
				sample.depth = Math.max(sample.depth, depth());
				for (let t = slot.start; t < Math.min(slot.end, p.duration);) {
					const next = Math.min(slot.end, (Math.floor(t / 1000) + 1) * 1000);
					// Fraction of the installed CPU pool occupied in this second.
					bucket(t).busy += (next - t) / stacks;
					t = next;
				}
			}
			schedule(slot.end, (end) => {
				if (api) bucket(end).served++;
				if (!api) {
					traffic.countReply(cable);
					traffic.leg(trace, from, node.id, end, end + replyMs, true);
					if (engine.linkLoss.drops(node.id, from)) {
						schedule(end + replyMs, time => traffic.end(trace.id, time, true));
						if (read) return;
						done(end, true, visit, false);
						return;
					}
				}
				traffic.end(trace.id, end + replyMs, false);
				done(end, true, visit);
			});
		}
	}
	function update(job: Job, state: State, from: string, at: number, next?: (time: number) => void) {
		const save = (end: number, ok: boolean, _slot?: PollVisit, replied = true) => {
			if (!ok) {
				job.error = 'PostgreSQL could not save ' + state + ' before the query timed out.';
				return;
			}
			rows.commit(job.id, state, end, from);
			if (state === 'Queued') job.queued = end;
			if (state === 'Running') job.running = end;
			if (state === 'Completed') job.done = end;
			if (next && replied) {
				if (hop && p.db) schedule(end + hop, next);
				else next(end);
			}
		};
		if (p.db) request(job, at, false, from, p.db, save);
		else save(at, true);
	}
	function startClients(job: Job, at: number) {
		for (let i = 0; i < Math.max(1, p.clients); i++) {
			const id = i === 0 && job.clientId !== undefined ? job.clientId : JSON.stringify([job.clientId ?? job.id, i]);
			let person = people.get(id);
			if (!person) people.set(id, person = new ClientAgent(id, job.profile));
			job.clients.push(person.begin(at, {
				due: p.deadline, maxReceiptMs: p.ackMs, maxGapMs: p.maxGapMs, maxReplyMs: p.maxReplyMs, maxDiscoveryMs: p.delayMs,
			}));
		}
	}
	function watch(job: Job, index: number, ack: number) {
		const client = job.clients[index];
		const at = ack + index * p.stagger;
		client.accept(job.id, ack, index * p.stagger);
		function answer(response: Poll) {
			const { reply: time, state: status } = response;
			if (client.closed) return;
			const known = status !== '503' && status !== '404';
			const accepted = client.receive(response.at, time, known ? status : undefined,
				response.recordedAt, status === '404' ? 'incorrect' : 'refused');
			if (index === 0) {
				job.latest = response;
				if (job.pollLog.length < 512) job.pollLog.push(response);
				if (response.at === at) {
					job.firstPoll = response;
					job.firstPollOk = status !== '503' && status !== '404';
				}
				if (job.history.length < 100) job.history.push(ms(time) + ' · ' + status);
			}
			if (status === '404') job.unknown = true;
			if (accepted && status === 'Completed') {
				job.seen++;
				job.observed = Math.max(job.observed ?? 0, time);
				// Keep the same observation if this is also the sampled client's poll.
				job.lastSeen = response;
				client.finish(time, true, job.ready);
			} else if (!p.clients || status === '404') {
				client.finish(time, accepted);
			} else if (accepted && status === 'Queued' && p.backoff) {
				client.defer(time + 1500);
				schedule(time + 1500, poll);
			}
		}
		function poll(time: number) {
			const ticket = client.ticket;
			if (ticket === undefined || time !== client.nextCheck) return;
			const send = client.check(time, p.clients ? p.interval : undefined);
			if (client.nextCheck !== undefined) schedule(client.nextCheck, poll);
			if (!send) return;
			job.polls++;
			request(job, time, true, p.fiber, p.api, (end, ok, api) => {
				let db: PollVisit | undefined;
				if (!ok) {
					if (!hop)
						return answer({ at: time, responded: end, reply: end, state: '503', refusedBy: p.api.id, api });
					return respond(end, '503', undefined, p.api.id);
				}
				const read = (t: number, success: boolean, visit?: PollVisit) => {
					db = visit;
					// Capture the committed value at lookup, even if a later write wins during the reply.
					const row = success ? rows.lookup(ticket).found[0] : undefined;
					const status = row?.state ?? (success ? '404' : '503');
					if (hop && p.db && success) schedule(t + hop, (arrival) => respond(arrival, status, row?.at));
					else respond(t, status, row?.at, success ? undefined : p.db?.id);
				};
				function respond(t: number, status: Poll['state'], recordedAt?: number, refusedBy?: string) {
					// The HTTP response cannot leave until the status lookup has finished.
					const reply = { id: ++sequence, kind: 'read' as const, key: job.id };
					traffic.countReply(p.fiber + '>' + p.api.id);
					traffic.leg(reply, p.fiber, p.api.id, t, t + replyMs, true);
					if (engine.linkLoss.drops(p.api.id, p.fiber)) {
						schedule(t + replyMs, time => traffic.end(reply.id, time, true));
						return;
					}
					traffic.end(reply.id, t + replyMs, false);
					schedule(t + replyMs, (arrival) =>
						answer({ at: time, responded: t, reply: arrival, state: status, recordedAt, refusedBy, api, db }),
					);
				}
				if (p.db) request(job, end, true, p.api.id, p.db, read);
				else read(end, true);
			});
		}
		schedule(at, poll);
	}
	function acknowledge(job: Job, at: number) {
		const reply = { id: ++sequence, kind: 'edit' as const, key: job.id };
		traffic.countReply(p.fiber + '>' + p.api.id);
		traffic.leg(reply, p.fiber, p.api.id, at, at + replyMs, true);
		if (engine.linkLoss.drops(p.api.id, p.fiber)) {
			schedule(at + replyMs, time => traffic.end(reply.id, time, true));
			return;
		}
		traffic.end(reply.id, at + replyMs, false);
		schedule(at + replyMs, (time) => {
			job.ack = time;
			for (let i = 0; i < job.clients.length; i++) watch(job, i, time);
		});
	}
	function dispatch(at: number) {
		workers.finish(at, (task, slot) => {
			const job = task.job;
			queue.settle(task);
			busy--;
			job.ready = at;
			if (writers.has(slot.node))
				update(job, 'Completed', slot.node, at, p.inline ? (time) => acknowledge(job, time) : undefined);
			else
				job.error =
					'Celery finished but could not update the job. Connect ' +
					slot.node +
					' to the same PostgreSQL database as Node.js.';
		});
		workers.dispatch(
			at,
			() => true,
			(task, slot) => {
				const job = task.job;
				waiting--;
				busy++;
				line.recordDispatch(job.id, at);
				const start = at + hop;
				const begin = () => {
					job.startWork = start;
					if (writers.has(slot.node)) update(job, 'Running', slot.node, start);
				};
				const packet = { id: ++sequence, kind: 'job' as const, key: job.id };
				const source = p.broker ?? p.api.id;
				traffic.count(source + '>' + slot.node);
				traffic.leg(packet, source, slot.node, at, start);
				if (engine.linkLoss.drops(source, slot.node)) {
					schedule(start, time => {
						traffic.end(packet.id, time, true);
						workers.interrupt(time, candidate => candidate === task);
						queue.fail(task, time);
						busy--;
						job.error = 'The worker never received the upload job.';
						dispatch(time);
					});
					return hop + 1;
				}
				if (hop) schedule(start, begin);
				else begin();
				traffic.stay(packet, slot.node, start, start, start + job.work);
				traffic.end(packet.id, start + job.work, false);
				schedule(start + job.work, dispatch);
				return hop + job.work;
			},
		);
		queue.readLine(at, line);
	}
	// The POST and the final disk flush can overlap. Both must have
	// succeeded before a durable Queued row can expose the job to workers.
	const bodies = jobs.map(() => ({ pending: 0, admitted: false, failed: false }));
	function publish(job: Job, time: number) {
		const body = bodies[job.id - 1];
		if (body.pending || body.failed || !body.admitted) return;
		update(job, 'Queued', p.api.id, time, (end) => {
			const arrival = p.broker ? end + hop : end;
			if (p.broker) {
				traffic.count(p.api.id + '>' + p.broker);
				traffic.leg({ id: ++sequence, kind: 'job', key: job.id }, p.api.id, p.broker, hop ? end : time, arrival);
				if (engine.linkLoss.drops(p.api.id, p.broker)) {
					const id = sequence;
					schedule(arrival, time => traffic.end(id, time, true));
					job.error = 'The broker never received the upload job.';
					return;
				}
				traffic.end(sequence, arrival, false);
			}
			const admit = (now: number) => {
				queue.admit({
					id: job.id,
					kind: 'upload',
					key: job.id,
					eligible: now,
					attempts: 0,
					state: 'waiting',
					job,
				});
				job.enqueued = now;
				line.recordAdmission(now);
				waiting++;
				if (!p.inline && !p.early) acknowledge(job, now);
				dispatch(now);
			};
			if (arrival > end) schedule(arrival, admit);
			else admit(end);
		});
	}
	function submit(job: Job, time: number) {
		job.final = time;
		for (const client of job.clients) client.expectReceipt(time);
		request(job, time, false, p.fiber, p.api, (at, ok, visit) => {
			if (!ok) {
				job.submission = visit;
				job.rejected = true;
				for (const client of job.clients) client.close(at, 'rejected');
				const reason = visit.apiFull !== undefined
					? 'API intake full (' + visit.apiFull + ').'
					: 'The API queue exceeded the ' + p.maxWait + ' ms wait limit.';
				job.error =
					'503 · ' + reason + ' ' +
					bucket(at).gets +
					' status polls had already arrived this second. The upload never reached a worker.';
				return;
			}
			bodies[job.id - 1].admitted = true;
			publish(job, at);
		});
	}

	// One statement per flush, sharing the status store's actual processor
	// and connections. Transfer of the body itself is charged by the chunk
	// schedule. Profiles without SQL have a local staging disk.
	function store(job: Job, sent: number, size: number, operation: StagingVisit['operation']) {
		const body = bodies[job.id - 1];
		const cleanup = operation === 'delete';
		if (!cleanup) body.pending += size;
		function commit(end: number, ok: boolean, slot: PollVisit, replied = true) {
			if (ok) {
				if (cleanup) job.staged = 0;
				else {
					writes++;
					job.staged += size;
				}
			} else {
				body.failed = true;
				job.error = cleanup ? 'Partial data could not be removed.' : 'The upload could not be staged.';
			}
			job.staging.push({ ...slot, sent, operation, size, stored: job.staged, refused: !ok });
			if (cleanup) return;
			if (!replied) {
				body.failed = true;
				job.error = 'The staged data was not confirmed to Node.js.';
				return;
			}
			const finish = (at: number) => {
				body.pending -= size;
				job.buffer -= size;
				if (!job.aborted) return publish(job, at);
				if (body.pending) return;
				job.stagedAtDisconnect = job.staged;
				if (p.discard && job.staged) store(job, at, job.staged, 'delete');
			};
			if (hop && p.db && ok) schedule(end + hop, finish);
			else finish(end);
		}
		if (p.db) return request(job, sent, false, p.api.id, p.db, commit);
		const disk = service.machine(p.api.id + '/disk');
		const slot = serveProcessor(disk, sent, singleRate / p.queryWork, sent + p.maxWait);
		if (slot === 'queue') return commit(sent, false, { arrive: sent, start: sent, end: sent });
		schedule(slot.end, (end) => commit(end, true, { arrive: sent, start: slot.start, end }));
	}
	// All chunks arriving together occupy memory before any flush.
	const rounds = new Set<number>();
	const lostBodies = new Set<number>();
	for (const job of jobs)
		for (let i = 0; i < (job.cancelAt ?? job.size) / p.chunk; i++) rounds.add(job.start + i * p.tick);
	for (const at of rounds)
		schedule(at, (time) => {
			let held = 0;
			for (const job of jobs) {
				if (!job.aborted && !lostBodies.has(job.id) && job.final === undefined && time >= job.start && (time - job.start) % p.tick === 0) {
					if (!job.bytes) startClients(job, time);
					if (!job.bytes && hop) {
						job.transfer = ++sequence;
						const final = time + (Math.ceil((job.cancelAt ?? job.size) / p.chunk) - 1) * p.tick;
						traffic.leg({ id: job.transfer, kind: 'edit', key: job.id }, p.fiber, p.api.id, time, final);
						if (engine.linkLoss.drops(p.fiber, p.api.id)) {
							const id = job.transfer;
							lostBodies.add(job.id);
							schedule(final, at => {
								traffic.end(id, at, true);
								job.error = 'The upload packet was lost before intake.';
							});
							continue;
						}
					}
					if (!job.bytes && p.early) acknowledge(job, time);
					const bytes = Math.min(p.chunk, (job.cancelAt ?? job.size) - job.bytes);
					job.buffer += bytes;
					job.bytes += bytes;
				}
				held += job.buffer;
			}
			if (held > bodyPeak.size) {
				bodyPeak.size = held;
				bodyPeak.at = time;
				for (const buffer of bodyPeak.buffers) {
					const job = jobs[buffer.id - 1];
					buffer.offset = job.bytes - job.buffer;
					buffer.size = job.buffer;
				}
			}
			for (const job of jobs) {
				// In-flight bytes still count against RAM. A later chunk never
				// sends those same bytes again, even on a saturated disk.
				const bytes = job.buffer - bodies[job.id - 1].pending;
				if (!bytes || job.aborted || job.final !== undefined) continue;
				const cancel = job.cancelAt !== undefined && job.bytes >= job.cancelAt;
				if (cancel) {
					if (job.transfer !== undefined) traffic.end(job.transfer, time, true);
					job.aborted = true;
					job.abortedAt = time;
					for (const client of job.clients) client.close(time, 'disconnected');
					if (!p.stream) {
						job.buffer = 0;
						job.stagedAtDisconnect = 0;
						continue;
					}
				}
				if (p.stream || job.bytes === job.size) store(job, time, bytes, 'stage');
				if (!cancel && job.bytes === job.size) submit(job, time);
			}
		});
	const { metrics, evidence } = uploadReadings(p, {
		jobs,
		seconds,
		depth,
		bucket,
		rate,
		slots: workers.slots.length,
		get now() {
			return engine.now;
		},
		get peak() {
			return bodyPeak.size;
		},
		get peakAt() {
			return bodyPeak.at;
		},
		get writes() {
			return writes;
		},
		get refused() {
			return refused;
		},
		get busy() {
			return busy;
		},
	});
	return {
		jobs,
		bodyPeak,
		line,
		traffic,
		depth,
		get now() {
			return engine.now;
		},
		get busy() {
			return busy;
		},
		get waiting() {
			return waiting;
		},
		get refused() {
			return refused;
		},
		planned: [
			...p.files.flatMap((file) =>
				file.announcement ? [{ at: file.start / 1000, label: file.announcement }] : [],
			),
			{ at: p.deadline / 1000, label: 'Preview deadline' },
		],
		timing: { pace: 1, speeds: [1, 2, 4] },
		advanceTo: (ms) => {
			if (engine.done) return;
			engine.advanceTo(ms);
			if (engine.done) for (const job of jobs) for (const client of job.clients) client.close(engine.now);
		},
		metrics,
		evidence,
		visuals: () => [
			{
				label: 'Node.js',
				detail: depth() + ' queued · ' + refused + ' rejected · ' + busy + ' busy workers',
			},
		],
		floor: () => ({
			board: p.board,
			traffic,
			flow: traffic.flow,
			replyFlow: traffic.replyFlow,
			queue: (n) => (n.id === p.api.id ? depth() : n.id === p.broker ? waiting : 0),
			condition: () => '',
		}),
	};
}
