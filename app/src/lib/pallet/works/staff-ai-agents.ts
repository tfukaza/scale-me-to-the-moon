import { refundModel, runPlatform, type PlatformObserver } from '../../campaign/run-platform';
import { install, makeInstallation, lease } from '../../campaign/equipment';
import type { Target } from '../../campaign/runtime';
import { fifo } from '../../game/work-queue';
import { inspectOrder, piece, requestSlip, type Piece } from '../../game/resources/order';
import type { Batch, StationSettings } from './staff-ai';
import { jobStamp, type JobState } from './job-stamp';
import { Dock, PlatformTransfers } from './staff-ai-trace';
import type { Mark } from './types';

const jobStates = new Map<string, JobState>([
	['queued', 'Queued'],
	['running', 'Running'],
	['completed', 'Completed'],
	['failed', 'Failed'],
]);
const names = ['', 'Cone check', 'Nozzle check', 'Tank check', 'Tool call', 'Publish'];
const parts = [0, 2, 4];
const task = (payload: readonly Piece[]): 'review' | 'dispute' | 'refund' =>
	payload[0].part === 0 ? 'review' : payload[0].part === 3 ? 'dispute' : 'refund';
const jobLabels = { review: 'Review', dispute: 'Capsule', refund: 'Fin' };
const review = 'Review max (ms)',
	support = 'Support max (ms)',
	lag = 'Visibility max (ms)';
const snapshot = (parts: Piece[]) => inspectOrder(parts, parts).order;

export function runChecks(load: Batch, s: StationSettings, goals: readonly Target[], seed: number) {
	const board = makeInstallation();
	const fiber = install(board, 'fiber', 0, 0),
		app = install(board, 'app', 1, 0),
		db = install(board, 'db', 2, 0);
	const main = install(board, 'queue', 2, 1),
		worker = install(board, 'worker', 3, 1);
	const cache = s.context ? install(board, 'cache', 4, 1) : undefined;
	app.level = s.cpu;
	worker.level = s.slots;
	const lanes = ['Background'];
	if (!s.split) lanes.push('Urgent');
	if (!s.local) lanes.push('Routine');
	const rules = { capacity: Infinity, policy: fifo, ack: s.ack, deliveries: s.attempts };
	const queues = [
		{ id: main.id, lanes, rules },
		{ id: 'express', lanes: ['Urgent'], rules },
	];
	const workers = [{ id: worker.id, slots: s.slots, sources: [main.id], stores: [db.id], cache: cache?.id }];
	if (s.spare)
		workers.push({
			id: install(board, 'worker', 3, 2).id,
			slots: s.spare,
			sources: ['express'],
			stores: [db.id],
			cache: undefined,
		});
	// One press represents both pools. Preserve the actual slot within
	// each pool, even when the other line has no work or no subscriber.
	const slotSources = workers.flatMap(({ slots, sources }) =>
		Array<0 | 1>(slots).fill(sources[0] === main.id ? 0 : 1));
	const duration = 18000,
		dock = new Dock(duration);
	const requests = load.orders.map(({ at, parts, interrupt }, i) => {
		const key = i + 1,
			kind = task(parts);
		const request = requestSlip(at, 'Create', 'Package', jobLabels[kind] + ' #' + key, parts);
		dock.offer(key, request, 'Submit ' + request.address);
		return { start: at, kind, interrupt };
	});
	const held = new Map<number, Mark>();
	const transfers = new PlatformTransfers(dock);
	// Backoff changes the queue, without issuing another customer receipt.
	const retries: Mark[] = [];
	const stamps = load.orders.map(() => new Map<number, Piece>());
	const finished = new Map<number, number>();
	const name = (key: number, step: number) =>
		step === 5 ? dock.request(key).address : names[step] + ' #' + key;
	const ticket = (key: number, step: number) => key * 10 + step;
	const paid = new Map<number, number>();
	const dispatched = new Map<number, Mark>();
	const interrupted = new Map<number, Mark>();
	const refusals = new Map<number, { first: Mark; count: number }>();
	let restartedChecks = 0;
	const perCheck = s.context ? 200 : 400;
	let checks = 0;
	// Token costs accrue on each paid start, including interrupted checks.
	// Show the largest contributor by request kind at the work that spent it.
	const spend = { refund: 0, dispute: 0, review: 0 };
	function charge(key: number, work: Mark, tokens: number) {
		const kind = requests[key - 1].kind;
		paid.set(key, (paid.get(key) ?? 0) + tokens);
		spend[kind] += tokens;
		const host = work.pad === 1 ? 'Node.js' : 'Celery';
		work.diagnosis = {
			pad: work.pad,
			summary: host + ' · ' + jobLabels[kind] + ' jobs · ' + spend[kind] + ' tokens',
		};
		dock.sample('Tokens', work, spend[kind]);
	}
	// Follow one observer in the journal. The floor still carries every query
	// and its reply, including lookups that race the initial registration.
	const activity = new Map<number, Mark[]>([[0, []], [1, []], [4, []]]);
	function transfer(client: number | undefined, mark: Mark) {
		if (client !== undefined && client !== 0) activity.get(mark.pad)!.push(mark);
		else dock.mark(mark);
	}
	const trace: PlatformObserver = {
		firstByte(key, departed, at) {
			dock.mark({
				key, at, departed, pad: 1, from: 0, op: 'read',
				text: 'First byte · ' + dock.request(key).address,
			});
		},
		visit(key, node, departed, arrived, at, until, client) {
			if (at >= duration) return;
			const sql = node === db.id, read = client !== undefined;
			transfer(client, {
				key, at, until, departed, arrived, pad: sql ? 4 : 1, from: sql ? 1 : 0,
				op: read ? 'read' : sql ? 'write' : 'work',
				text: read ? 'Check ID #' + key : sql ? 'Save ID #' + key : 'Register ' + dock.request(key).address,
			});
		},
		statusReturn(key, client, departed, at, status) {
			transfer(client, {
				key, at, departed, pad: 1, from: 4, op: 'reply',
				text: 'PostgreSQL · ID #' + key + ' · ' + status,
			});
		},
		local(key, batch, ready, at, until) {
			const request = dock.request(key);
			const label = request.address + ' · batch ' + batch + '/' + refundModel.batches;
			const hostVisit = { arrived: ready, start: at, end: until, lane: 0, action: 'process' } as const;
			if (ready < at) {
				const wait = Math.min(duration, at) - ready;
				dock.mark({
					key, at: ready, until: ready + wait, pad: 1, op: 'wait', stage: 'Queued', request, hostVisit,
					order: request.order,
					text: label + ' · Node.js queue ' + wait + ' ms',
				});
			}
			if (at >= duration) return;
			const work = dock.mark({
				key, at, until, pad: 1, cpu: 0, op: 'work', stage: 'Processing', localWorkKind: 'celery', hostVisit,
				request, order: request.order,
				text: label + ' · CPU ' + (until - at) + ' ms · ' + refundModel.tokensPerBatch + ' tokens',
			});
			charge(key, work, refundModel.tokensPerBatch);
		},
		ack(key, at, departed) {
			const request = dock.request(key);
			const mark = dock.mark({
				at,
				departed,
				key,
				pad: 0,
				// An ID issued at enqueue or completion has no observed return trip.
				from: departed === undefined ? undefined : 1,
				op: 'reply',
				stage: 'Ledger',
				contents: 'receipts',
				request,
				order: snapshot([jobStamp(key)]),
				text: 'ID #' + key + ' issued after ' + (at - request.at) + ' ms',
			});
			mark.diagnosis = { pad: 1, summary: mark.text };
			dock.sample('POST max (ms)', mark, at - request.at);
		},
		poll(key, client, at, end, status, departed) {
			const done = finished.get(key),
				delay = done === undefined ? 0 : end - done;
			// Keep every final observation and the first observer's intermediate reads.
			if (client !== 0 && status !== 'completed') {
				transfer(client, {
					key, at: end, departed, pad: 0, from: 1, op: status === 'unknown' ? 'drop' : 'reply',
					text: 'GET #' + key + ' · ' + status,
				});
				return;
			}
			// A crew already holds this ID when it polls, even if the record
			// doesn't exist yet. Only the response can reveal the job state.
			const request = requestSlip(at, 'Read', 'Receipt', 'Job ' + key, [jobStamp(key)]);
			const state = jobStates.get(status);
			const contents = state ? [jobStamp(key, state)] : [];
			const m = dock.mark({
				key,
				at: end,
				departed,
				pad: 0,
				from: 1,
				op: status === 'unknown' ? 'drop' : 'reply',
				request,
				order: snapshot(contents),
				stage: 'Ledger',
				contents: 'receipts',
				text:
					'GET #' +
					key +
					' · ' +
					(status === 'unknown' ? '404 before ID was stored' : status) +
					(status === 'completed' ? ' · seen ' + delay + ' ms after save' : ''),
			});
			if (status === 'unknown') {
				m.diagnosis = { pad: 1, summary: m.text };
				dock.sample('Unknown IDs', m);
			}
			if (status === 'completed') dock.sample(lag, m, delay);
		},
		enqueue(key, step, at, queue) {
			const id = ticket(key, step);
			const mark = dock.mark({
				at,
				key: id,
				pad: 2,
				deliveryId: id,
				lane: queue === main.id ? 0 : 1,
				op: 'wait',
				until: duration,
				urgent: requests[key - 1].kind === 'dispute',
				text: 'Queued · ' + name(key, step),
			});
			held.set(id, mark);
			// One submission can fan out into several broker jobs. Follow-up
			// steps and reconstruction do not submit the request again.
			transfers.submission(key, mark);
		},
		requeue(key, step, at, queue, eligible) {
			const id = ticket(key, step);
			const mark: Mark = {
				at,
				key: id,
				deliveryId: id,
				pad: 2,
				op: 'wait',
				lane: queue === main.id ? 0 : 1,
				retryAt: eligible,
				until: duration,
				urgent: requests[key - 1].kind === 'dispute',
				text: 'Retry · ' + name(key, step),
			};
			const failure = interrupted.get(id);
			if (failure && failure.retryAt === undefined) failure.retryAt = eligible;
			held.set(id, mark);
			retries.push(mark);
		},
		ready(key, step, at) {
			const mark = held.get(ticket(key, step));
			if (mark) mark.retryAt = at;
			const failure = interrupted.get(ticket(key, step));
			if (failure) failure.retryAt = at;
		},
		dispatch(key, step, at, length, throttled, workerId, slot) {
			const id = ticket(key, step),
				wait = held.get(id);
			if (wait) {
				wait.until = at;
				held.delete(id);
			}
			const workerSlot = (workerId === worker.id ? 0 : worker.level) + slot;
			const intake = (slotSources[workerSlot] === 0 ? 'Main ' : 'Express ') + (slot + 1);
			const text = name(key, step) + ' · ' + intake +
				(throttled ? ' · provider full · ' + length + ' ms backoff' : ' · ' + length + ' ms');
			const m = dock.mark({
				at: at + 4,
				key: id,
				pad: 3,
				from: 2,
				deliveryId: id,
				workerSlot,
				lane: wait?.lane,
				urgent: wait?.urgent,
				departed: at,
				op: 'work',
				until: Math.min(duration, at + length),
				serviceEnd: at + length > duration ? at + length : undefined,
				text,
			});
			dispatched.set(id, m);
			if (throttled) {
				m.stage = 'Blocked';
				m.request = dock.request(key);
				m.order = step <= 3 ? snapshot([piece(parts[step - 1], m.request.at)]) : m.request.order;
				m.deliverySummary = text;
				const previous = refusals.get(key);
				if (previous) previous.count++;
				else refusals.set(key, { first: m, count: 1 });
				dock.sample('Provider retries', m);
				return;
			}
			const failure = interrupted.get(id);
			if (failure) {
				// The cooldown permits recovery to begin. A full pool or
				// missing inputs can keep this particular job waiting longer.
				if (step <= 3) restartedChecks++;
				const retry = name(key, step) + ' · picked up again after ' + (at - failure.at) + ' ms';
				m.request = dock.request(key);
				m.order = snapshot([...stamps[key - 1].values()]);
				m.stage = 'Processing';
				m.deliverySummary = retry;
				m.text = retry + ' · ' + intake;
				interrupted.delete(id);
			}
			if (step <= 3) {
				checks++;
				charge(key, m, perCheck);
				if (s.context)
					dock.mark({
						at: at + 8,
						key,
						pad: 5,
						from: 3,
						op: 'read',
						text: 'Shared review context · ' + perCheck + ' tokens',
					});
			} else if (requests[key - 1].kind !== 'review') charge(key, m, 600);
		},
		commit(key, step, at) {
			if (step > 3) return;
			const request = dock.request(key),
				row = stamps[key - 1];
			row.set(step, piece(parts[step - 1], request.at));
			const order = snapshot([...row.values()]);
			const checkpoint = name(key, step) + ' · ' + row.size + '/3 in ' + (s.durable ? 'PostgreSQL' : 'RAM');
			const mark = dock.mark({
				at,
				key,
				pad: s.durable ? 4 : 3,
				op: 'write',
				stage: 'Ledger',
				request,
				order,
				text: checkpoint,
				deliverySummary: checkpoint,
			});
			if (s.durable) transfers.commit(mark);
		},
		crash(key, at, step, saved, retry) {
			const current = [...stamps[key - 1].values()];
			const check = name(key, step);
			const id = ticket(key, step);
			const job = dispatched.get(id);
			// Clear all volatile evidence together. A later rebuild must
			// not briefly restore the other lost stamps as it replays one.
			if (!s.durable) stamps[key - 1].clear();
			const outcome = retry
				? 'requeued'
				: s.ack === 'handoff'
					? 'confirmed at pickup'
					: 'attempts exhausted';
			const m = dock.mark({
				at,
				key,
				pad: 3,
				op: 'drop',
				deliveryId: id,
				workerSlot: job?.workerSlot,
				lane: job?.lane,
				stockKey: id,
				stage: 'Held',
				request: dock.request(key),
				order: snapshot(s.durable ? current : []),
				input: { label: 'Before crash', text: 'Completed checks', order: snapshot(current) },
				text: check + ' interrupted · ' + saved + ' saved · ' + outcome,
				deliverySummary: check + (retry ? ' · ' + saved + ' saved' : ' lost') + ' · ' + outcome,
			});
			if (retry) interrupted.set(id, m);
			dock.sample('Crash', m, saved);
			if (!retry) {
				// Keep the deadline slip, but rewind to the moment redelivery became impossible.
				m.diagnosis = { pad: 2, summary: check + ' lost · ' + outcome };
				dock.sample('Lost runs', m);
				dock.sample('Correct outcomes', m);
			}
		},
		repeat(key, step, at) {
			stamps[key - 1].delete(step);
			const mark = dock.mark({
				key,
				at,
				pad: 3,
				op: 'work',
				stage: 'Processing',
				request: dock.request(key),
				order: snapshot([piece(parts[step - 1], dock.request(key).at)]),
				deliverySummary: name(key, step) + ' · redo lost check',
				text: name(key, step) + ' must repeat · checkpoint missing',
			});
			dock.sample('Repeated checks', mark);
		},
		done(key, at, departed, arrived) {
			finished.set(key, at);
			const request = dock.request(key),
				kind = requests[key - 1].kind;
			const wanted = request.order.actual;
			const actual =
				kind === 'review' ? [...stamps[key - 1].values()] : [piece(kind === 'dispute' ? 3 : 1, request.at)];
			const elapsed = at - request.at;
			const cost = paid.get(key) ?? 0;
			const local = kind === 'refund' && s.local;
			// The completed result changes the saved job. The POST acknowledgement
			// and subsequent GETs are the only replies the client receives.
			const m = dock.ship(
				key,
				at,
				local ? 1 : 3,
				wanted,
				actual,
				request.address + ' · saved in ' + elapsed + ' ms · ' + cost + ' tokens',
				{ storeAt: 4 },
			);
			if (local) Object.assign(m, { departed, arrived });
			else {
				m.from = undefined;
				transfers.commit(m);
			}
			m.deliverySummary = request.address + ' · saved in ' + elapsed + ' ms';
			const serial = kind === 'review' && !s.parallel;
			const path = serial ? 'Checks in order' : local ? 'Node.js' : 'Celery';
			const denied = refusals.get(key);
			const blocked = denied?.count ?? 0;
			if (denied?.first.order) m.input = {
				label: 'Provider full', at: denied.first.at, order: denied.first.order,
				text: denied.first.text + ' · striped stop',
			};
			m.diagnosis = {
				pad: blocked ? 3 : serial || local ? 1 : 3,
				summary: request.address + ' · ' + (blocked ? blocked + (blocked === 1 ? ' provider retry' : ' provider retries') : path) +
					' · saved in ' + elapsed + ' ms',
			};
			dock.sample(kind === 'review' ? review : support, m, elapsed);
		},
	};
	const run = runPlatform(
		{
			board,
			duration,
			lease: lease(board),
			fiber: fiber.id,
			queues,
			workers,
			requests,
			apis: [
				{
					node: app,
					db,
					queues: queues.map((q) => q.id),
					mode: s.mode,
					parallel: s.parallel,
					durable: s.durable,
				},
			],
			clients: load.clients,
			quota: 3,
			interval: s.poll,
			backoff: false,
			observe: trace,
		},
		seed,
	);
	transfers.observe(run, app.id, db.id, workers, queues, activity.get(4)!);
	dock.pending((key) => {
		const request = dock.request(key);
		const reason =
			requests[key - 1].kind === 'dispute' && s.split && !s.spare
				? 'no express worker'
				: 'no completed receipt';
		dock.ship(key, duration, 4, request.order.actual, [], request.address + ' · ' + reason, 'Held');
	});
	const m = run.metrics();
	// The engine counts every GET on issue. Sampled replies omit other
	// observers' intermediate reads and any request still in flight.
	if (load.clients) {
		const reads = m['Status reads'];
		const tally = dock.mark({
			at: duration,
			key: 0,
			pad: 0,
			op: 'work',
			text: reads + ' GETs · ' + load.clients + ' observers per job · ' + s.poll + ' ms after each reply',
		});
		dock.sample('Status reads', tally, reads);
	}
	const note = [m['Correct outcomes'] + ' saved', m.Tokens + ' tokens'];
	if (m['Provider retries']) note.push(m['Provider retries'] + ' provider retries (outside broker limit)');
	if (restartedChecks) note.push(restartedChecks + ' interrupted ' + (restartedChecks === 1 ? 'check' : 'checks') + ' retried');
	if (interrupted.size || restartedChecks || m['Repeated checks'])
		note.push(m['Repeated checks'] + ' completed checks redone');
	if (checks && !restartedChecks && !m['Provider retries']) note.push(checks + (checks === 1 ? ' check' : ' checks') + ' × ' + perCheck +
		(s.context ? ' with Redis' : ' without shared context'));
	if (m['Recovery (ms)'] && !interrupted.size)
		note.push('Work resumed within ' + m['Recovery (ms)'] + ' ms');
	else if (load.clients) note.push(m['Status reads'] + ' status reads');
	const receipt = dock.report(
		goals,
		m,
		[
			{ activity: activity.get(0) },
			{ tier: s.cpu, activity: activity.get(1) },
			{ lanes: s.split || s.spare ? 2 : 1, policy: fifo, activity: retries.length ? retries : undefined },
			{ tier: slotSources.length, slotSources },
			{ activity: activity.get(4) },
			{ offline: !s.context },
		],
		load.orders.some((o) => o.interrupt) ? 'Crash' : load.clients ? lag : review,
		note.join(' · '),
	);
	if (retries.length) {
		for (const m of receipt.marks) if (m.pad === 2 || m.from === 2) retries.push(m);
		retries.sort((a, b) => a.at - b.at);
	}
	for (const m of receipt.marks) activity.get(m.pad)?.push(m);
	for (const log of activity.values()) log.sort((a, b) => a.at - b.at);
	return receipt;
}
