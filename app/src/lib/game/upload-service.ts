import { ms, uploadReadings } from './upload-readings';
import type { Board, Machine } from '../factory/topology';
import type { Trace } from '../factory/workload';
import { ConnectionPool } from '../factory/connection-pool';
import { queuedTasks } from '../factory/machine-service';
import { Engine } from './engine/engine';
import type { ServiceState } from './engine/kernel';
import { steadyService } from './engine/service';
import { serveInTurn, serviceRate } from './stations/processor';
import { BrokerQueue, type Delivery } from './resources/broker';
import { WorkerSlots } from './resources/workers';
import { fifo } from './work-queue';
import type { PlayableModel } from './model-run';

export interface UploadFile {
	name: string;
	size: number;
	start: number;
	cancelAt?: number;
	announcement?: string;
	work: number;
}
export interface UploadPlan {
	files: UploadFile[];
	deadline: number;
	ackMs: number;
	delayMs: number;
	duration: number;
	memoryLimit?: number;
	queryWork: number;
	maxWait: number;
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
export interface Job extends UploadFile {
	id: number;
	bytes: number;
	buffer: number;
	staged: number;
	aborted?: boolean;
	final?: number;
	ack?: number;
	startWork?: number;
	ready?: number;
	observed?: number;
	status?: State;
	error?: string;
	unknown?: boolean;
	rejected?: boolean;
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
export function uploadService(p: UploadPlan): PlayableModel {
	const jobs: Job[] = p.files.map((file, i) => ({
		...file,
		id: i + 1,
		bytes: 0,
		buffer: 0,
		staged: 0,
		seen: 0,
		polls: 0,
		history: [],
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
		7143,
		{ durationMs: p.duration },
	);
	const traffic = engine.traffic;
	const service = steadyService(engine);
	service.patience = (_, at) => at + p.maxWait;
	const rate = serviceRate(p.api, service);
	const pool = new ConnectionPool(12, p.maxWait);
	const schedule = (at: number, run: Event['run']) => {
		if (at < p.duration) engine.schedule(at, { run });
	};
	let sequence = 0,
		peak = 0,
		writes = 0,
		peakAt = 0,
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
	const depth = () => queuedTasks(service.machine(p.api.id), rate, engine.now);
	// POST admission occurs at the final byte. A status read goes through the
	// same processor, then borrows a connection for its indexed lookup.
	function request(
		job: Job,
		at: number,
		read: boolean,
		from: string,
		node: Machine,
		done: (end: number, ok: boolean) => void,
	) {
		const trace: Trace = {
			id: ++sequence,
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
		const sample = bucket(at);
		if (api) {
			if (read) sample.gets++;
			else sample.posts++;
		}
		traffic.count(cable);
		traffic.leg(trace, from, node.id, api && !read ? job.start : Math.max(0, at - 4), at);
		const grant = api ? undefined : pool.reserve(at);
		const slot =
			api || grant ? serveInTurn(trace, node, grant?.start ?? at, service, api ? 1 : p.queryWork) : undefined;
		if (!slot || 'failure' in slot) {
			if (grant) pool.commit(grant, grant.start);
			traffic.stay(trace, node.id, at, at, at, { rejected: true });
			traffic.end(trace.id, at, true);
			if (api) {
				sample.failed++;
				refused++;
			}
			done(at, false);
			return;
		}
		if (grant) pool.commit(grant, slot.end);
		traffic.stay(trace, node.id, at, slot.start, slot.end);
		if (api) {
			if (!read) job.wait = slot.start - at;
			sample.depth = Math.max(sample.depth, depth());
			for (let t = slot.start; t < Math.min(slot.end, p.duration);) {
				const next = Math.min(slot.end, (Math.floor(t / 1000) + 1) * 1000);
				bucket(t).busy += next - t;
				t = next;
			}
		}
		schedule(slot.end, (end) => {
			if (api) bucket(end).served++;
			if (!api) {
				traffic.countReply(cable);
				traffic.leg(trace, from, node.id, end, end + 4, true);
			}
			traffic.end(trace.id, end + 4, false);
			done(end, true);
		});
	}
	function update(job: Job, state: State, from: string, at: number, next?: (time: number) => void) {
		const save = (end: number, ok: boolean) => {
			if (!ok) {
				job.error = 'PostgreSQL could not save ' + state + ' before the query timed out.';
				return;
			}
			job.status = state;
			next?.(end);
		};
		if (p.db) request(job, at, false, from, p.db, save);
		else save(at, true);
	}
	function watch(job: Job, index: number, at: number) {
		let stopped = false,
			pending = 0,
			nextAt = at;
		function answer(time: number, status: State | '404' | '503') {
			pending--;
			if (stopped) return;
			if (index === 0 && !job.history.length) job.firstPollOk = status !== '503' && status !== '404';
			if (index === 0 && job.history.length < 100) job.history.push(ms(time) + ' · ' + status);
			if (status === '404') {
				job.unknown = true;
				stopped = true;
			}
			if (status === 'Completed') {
				job.seen++;
				job.observed = Math.max(job.observed ?? 0, time);
				stopped = true;
			}
			if (!p.clients) stopped = true;
			if (!stopped && status === 'Queued' && p.backoff) {
				nextAt = time + 1500;
				schedule(nextAt, poll);
			}
		}
		function poll(time: number) {
			if (stopped || time !== nextAt) return;
			if (p.clients) {
				nextAt = time + p.interval;
				schedule(nextAt, poll);
			}
			if (pending >= 4) return;
			pending++;
			job.polls++;
			request(job, time, true, p.fiber, p.api, (end, ok) => {
				if (!ok) return answer(end, '503');
				const read = (t: number, success: boolean) => {
					const status = success ? (job.status ?? '404') : '503';
					// The HTTP response cannot leave until the status lookup has finished.
					const reply = { id: ++sequence, kind: 'read' as const, key: job.id };
					traffic.countReply(p.fiber + '>' + p.api.id);
					traffic.leg(reply, p.fiber, p.api.id, t, t + 4, true);
					traffic.end(reply.id, t + 4, false);
					schedule(t + 4, (arrival) => answer(arrival, status));
				};
				if (p.db) request(job, end, true, p.api.id, p.db, read);
				else read(end, true);
			});
		}
		schedule(at, poll);
	}
	function acknowledge(job: Job, at: number) {
		const reply = { id: ++sequence, kind: 'edit' as const, key: job.id };
		traffic.countReply(p.fiber + '>' + p.api.id);
		traffic.leg(reply, p.fiber, p.api.id, at, at + 4, true);
		traffic.end(reply.id, at + 4, false);
		schedule(at + 4, (time) => {
			job.ack = time;
			for (let i = 0; i < Math.max(1, p.clients); i++) watch(job, i, time + i * p.stagger);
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
				job.startWork = at;
				if (writers.has(slot.node)) update(job, 'Running', slot.node, at);
				const packet = { id: ++sequence, kind: 'job' as const, key: job.id };
				const source = p.broker ?? p.api.id;
				traffic.count(source + '>' + slot.node);
				traffic.leg(packet, source, slot.node, at, at);
				traffic.stay(packet, slot.node, at, at, at + job.work);
				traffic.end(packet.id, at + job.work, false);
				schedule(at + job.work, dispatch);
				return job.work;
			},
		);
	}
	function submit(job: Job, time: number) {
		job.final = time;
		request(job, time, false, p.fiber, p.api, (at, ok) => {
			if (!ok) {
				job.rejected = true;
				job.error =
					'503 · The API queue exceeded the ' +
					p.maxWait +
					' ms wait limit. ' +
					bucket(at).gets +
					' status polls had already arrived this second. The upload never reached a worker.';
				return;
			}
			update(job, 'Queued', p.api.id, at, (end) => {
				if (p.broker) {
					traffic.count(p.api.id + '>' + p.broker);
					traffic.leg({ id: ++sequence, kind: 'job', key: job.id }, p.api.id, p.broker, at, end);
					traffic.end(sequence, end, false);
				}
				queue.admit({ id: job.id, kind: 'upload', key: job.name, eligible: end, attempts: 0, state: 'waiting', job });
				waiting++;
				if (!p.inline && !p.early) acknowledge(job, end);
				dispatch(end);
			});
		});
	}
	// All chunks arriving together occupy memory before any flush.
	const rounds = new Set<number>();
	for (const job of jobs)
		for (let i = 0; i < (job.cancelAt ?? job.size) / p.chunk; i++) rounds.add(job.start + i * p.tick);
	for (const at of rounds)
		schedule(at, (time) => {
			let held = 0;
			for (const job of jobs) {
				if (!job.aborted && job.final === undefined && time >= job.start && (time - job.start) % p.tick === 0) {
					if (!job.bytes && p.early) acknowledge(job, time);
					const bytes = Math.min(p.chunk, job.size - job.bytes);
					job.buffer += bytes;
					job.bytes += bytes;
				}
				held += job.buffer;
			}
			if (held > peak) {
				peak = held;
				peakAt = time;
			}
			for (const job of jobs) {
				if (!job.buffer) continue;
				if (p.stream || job.bytes === job.size) {
					writes++;
					job.staged += job.buffer;
					job.buffer = 0;
				}
				if (job.cancelAt && job.bytes >= job.cancelAt) {
					job.aborted = true;
					job.buffer = 0;
					if (p.discard) job.staged = 0;
				} else if (job.bytes === job.size) submit(job, time);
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
			return peak;
		},
		get peakAt() {
			return peakAt;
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
		planned: [
			...p.files.flatMap(file => file.announcement ? [{ at: file.start / 1000, label: file.announcement }] : []),
			{ at: p.deadline / 1000, label: 'Preview deadline' },
		],
		timing: { pace: 1, speeds: [1, 2, 4] },
		advanceTo: (ms) => engine.advanceTo(ms),
		metrics,
		evidence,
		visuals: () => [
			{ label: 'Node.js', detail: depth() + ' queued · ' + refused + ' rejected · ' + busy + ' busy workers' },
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
