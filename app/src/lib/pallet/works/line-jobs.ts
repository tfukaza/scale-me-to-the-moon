import { FiniteRun } from '../../game/engine/finite-run';
import { BrokerQueue, type Delivery } from '../../game/resources/broker';
import { WorkerSlots } from '../../game/resources/workers';
import { Continuations, groupKey } from '../../game/resources/workflow';
import type { Mark } from './types';
import { workClass, type Batch, type StationPlan, type Tape, type Work } from './line-core';
import { Effects, ms } from './line-effects';
import { jobProducer } from './line-producer';
import { productionClients } from './production-clients';
import { intakeFor, jobCost } from './host-work';
import { messageHopMs } from '../../game/traffic';

interface Parcel extends Delivery {
	work: Work;
	terminal?: string;
	queued?: Mark;
}
type Queue = BrokerQueue<Parcel>;

/** The same admission, slot and acknowledgement path for every finite work batch. */
export function runJobs(batch: Batch, plan: StationPlan, seed: number, tape: Tape) {
	const run = new FiniteRun(seed, batch.duration, batch.linkLoss);
	const { schedule } = run;
	const effects = new Effects(batch, plan, tape);
	const intake = intakeFor(batch, plan, tape, effects, schedule);
	const producer = plan.producer && jobProducer(run, plan.producer, tape, effects);
	const preferred = producer ? 'express' : batch.priority;
	const next = new Continuations<Parcel>();
	const held = new Map<number, Parcel>();
	const rules = {
		capacity: plan.brokerCapacity ?? batch.work.length,
		ack: plan.confirm,
		deliveries: plan.tries,
		policy: {
			discipline: plan.discipline,
			turns: [plan.first, plan.second, plan.third],
			preferred: preferred ?? '',
			ordering: 'keyed' as const,
		},
	};
	const general = new BrokerQueue<Parcel>(rules);
	const quick = new BrokerQueue<Parcel>(rules);
	const workers = new WorkerSlots<Parcel, Queue>();
	const capacity = plan.slots + plan.extra;
	tape.count('lease', (batch.base ?? 0) + capacity * batch.lease);
	const gate = plan.balancer;
	if (gate !== undefined) {
		if (plan.upstream && plan.serverA) workers.add('2', [general], Math.ceil(capacity / 2));
		if (plan.upstream && plan.serverB) workers.add('3', [general], Math.floor(capacity / 2));
	} else if (intake) workers.add('2', plan.subscribed ? [general] : [], capacity);
	else if (plan.reserved) {
		// Slots check their own lane before helping, and never interrupt a running job.
		workers.add('2', plan.lend ? [general, quick] : [general], plan.slots - plan.reserved);
		workers.add('3', plan.borrow ? [quick, general] : [quick], plan.reserved + plan.extra);
	} else if (batch.publish !== undefined) {
		workers.add('2', [general], plan.slots);
		workers.add('3', [general], plan.extra);
	} else {
		workers.add('2', [general], Math.ceil(capacity / 2));
		workers.add('3', [general], Math.floor(capacity / 2));
	}

	// A dedicated queue is a physical source, independent of pickup priority.
	// Every slot on a worker checks the same sources in this exact order.
	const lane = (source: Queue): 0 | 1 => (source === quick ? 1 : 0);
	const sources = (node: string) => workers.slots.find((s) => s.node === node)?.sources.map(lane) ?? [];
	tape.fitted = [
		intake ? { localCpus: plan.hostFloors } : {},
		{ lanes: plan.reserved ? 2 : 1, policy: general.rules.policy },
		{
			tier: workers.slots.filter((s) => s.node === '2').length,
			sources: sources('2'),
			...(batch.publish !== undefined && { encoder: { slots: plan.slots, archive: false } }),
		},
		{
			tier: workers.slots.filter((s) => s.node === '3').length,
			sources: sources('3'),
			offline: gate === undefined && !workers.slots.some((s) => s.node === '3'),
			...(batch.publish !== undefined && { encoder: { slots: plan.extra, archive: false } }),
		},
	];
	if (intake) {
		tape.fitted.pop();
		tape.fitted[2].offline = !capacity;
	}
	if (batch.signals || batch.publish !== undefined || batch.work.some((w) => w.credit))
		tape.fitted.push({
			...(batch.publish !== undefined && { bucketSources: [2, 3] }),
			offline: batch.signals ? !plan.durable : batch.publish !== undefined && !plan.privateA && !plan.privateB,
		});

	if (gate !== undefined) tape.fitted[gate] = {};

	// A preview and a final can share a business key. Track the broker's delivery
	// across every handoff and retry, even when a slot helps the other queue.
	function identify(mark: Mark | undefined, job: Parcel, source: Queue) {
		if (!mark) return;
		// A local handoff shares a timestamp. A fiber sets its actual
		// departure below after reserving the delivery.
		if (mark.from !== undefined) mark.departed = mark.at;
		mark.deliveryId = job.id;
		if (gate !== undefined && (mark.op === 'work' || mark.op === 'copy' || (mark.op === 'wait' && mark.from === 0))) {
			const part = job.work.box?.payload[0];
			if (part) {
				mark.kitPart = part.part;
				mark.version = part.revision;
			}
		}
		if (job.work.product || producer) mark.inFlight = effects.inputFor(job.work);
		mark.lane = lane(source);
		if ((mark.op === 'wait' || mark.op === 'work') && job.kind === preferred) mark.urgent = true;
	}

	function admit(job: Parcel, at: number) {
		const q = plan.reserved && job.kind === preferred ? quick : general;
		job.eligible = at;
		if (!q.admit(job)) {
			const rejection = tape.record(at, 1, 'drop', job.work.key, job.work.kind + ' · Queue full', 0);
			identify(rejection, job, q);
			if (rejection) {
				rejection.bufferFull = 'intake';
				if (intake || producer) rejection.departed = at - messageHopMs;
			}
			return false;
		}
		job.queued = tape.record(
			at,
			1,
			'wait',
			job.work.key,
			job.work.kind + ' #' + job.work.key + ' · ' + q.depth + ' waiting',
			0,
			batch.duration,
		);
		identify(job.queued, job, q);
		if ((intake || producer) && job.queued) job.queued.departed = at - messageHopMs;
		schedule(at, pump);
		return true;
	}
	function submit(job: Parcel, at: number) {
		// A producer stamps a delivery, never the customer's original.
		// The worker still owes exactly the pieces and deadline on that job.
		if (producer) producer(job.work, job.id, at, (arrival, priority) =>
			admit({ ...job, kind: priority ? 'express' : 'standard' }, arrival));
		else admit(job, at);
	}
	function release(key: number, at: number, success: boolean) {
		const job = held.get(key);
		if (!job) return;
		held.delete(key);
		next.resolve(key, success, at);
		if (job.terminal) tape.record(at, 0, 'drop', key, 'Cancelled #' + key + ' · failed reservation');
		else submit(job, job.eligible);
	}
	function lost(job: Parcel, source: Queue, from: number, to: number, depart: number, at: number) {
		const mark = tape.record(at, to, 'drop', job.work.key, 'Packet lost on the fiber', from);
		if (mark) {
			identify(mark, job, source);
			mark.loss = { kind: 'link', at, from, to, departed: depart, due: at };
		}
		const due = at + plan.delay;
		if (source.fail(job, due) === 'retry') schedule(due, pump);
		else tape.count('lost');
	}

	// A reply takes the same physical path back. The worker can accept
	// new work while its confirmation is still crossing the two fibers.
	function reply(job: Parcel, queue: Queue, pad: number, at: number, text: string,
		receive: (arrival: number, from: number) => Mark | undefined) {
		if (gate === undefined) {
			identify(receive(at, pad), job, queue);
			return;
		}
		const via = at + messageHopMs;
		run.arrival(String(pad), String(gate), via, arrival => {
			const ack = tape.record(arrival, gate, 'reply', job.work.key, text, pad);
			identify(ack, job, queue);
			if (ack) {
				ack.departed = at;
				ack.gate = 'return';
			}
			run.arrival(String(gate), '1', arrival + messageHopMs, end => {
				const result = receive(end, gate);
				identify(result, job, queue);
				if (result) result.departed = via;
				schedule(end, pump);
			}, end => lost(job, queue, gate, 1, via, end));
		}, arrival => lost(job, queue, pad, gate, at, arrival));
	}

	function acknowledge(job: Parcel, source: Queue, pad: number, at: number, text: string) {
		reply(job, source, pad, at, text, (arrival, from) => {
			if (plan.confirm === 'commit') source.settle(job);
			return tape.record(arrival, 1, 'reply', job.work.key, text, from);
		});
	}

	function complete(job: Parcel, pad: number, queue: Queue, started: number, at: number) {
		const w = job.work;
		switch (w.operation) {
			case 'reserve':
			case 'edit':
				release(w.key, at, effects.save(w, at, pad));
				break;
			case 'ship':
			case 'print':
				effects.send(w, at, pad);
				break;
			case 'produce':
				effects.output(w, started, at, pad, schedule);
				break;
			case 'credit': {
				const failure = effects.credit(w, at, pad, job.attempts);
				if (failure) {
					reply(job, queue, pad, at, failure, (arrival, from) => {
						const due = arrival + plan.delay;
						const result = queue.fail(job, due);
						const retry = result === 'retry';
						const status = retry ? 'Retry at ' + due + ' ms' : result === 'dead' ? 'Quarantined' : 'Lost';
						job.queued = tape.record(arrival, 1, retry ? 'wait' : 'drop', w.key,
							'#' + w.key + ' · ' + failure + ' · ' + status, from, retry ? due : undefined);
						if (job.queued && retry) job.queued.retryAt = job.eligible;
						if (job.queued && w.box) effects.receipt(w, job.queued);
						if (retry) schedule(due, pump);
						else if (result === 'dead' && !w.credit?.valid) tape.count('quarantine');
						else tape.count('lost');
						return job.queued;
					});
					return;
				}
				if (plan.confirm === 'commit') {
					acknowledge(job, queue, pad, at, 'ACK #' + w.key);
					return;
				}
				break;
			}
		}
		queue.settle(job);
	}
	// A subscribed slot reserves its job during the broker → worker hop.
	// Start the measured service only after the payload reaches the worker.
	const transfer = gate !== undefined ? 2 * messageHopMs : intake || producer ? messageHopMs : 0;
	function pump(at: number) {
		workers.finish(at, (job, slot, source) => complete(job, Number(slot.node), source, slot.started + transfer, at));
		workers.dispatch(
			at,
			() => true,
			(job, slot, source) => {
				const w = job.work;
				const pad = Number(slot.node);
				const service = jobCost(batch, w);
				if (job.queued) job.queued.until = job.queued.at < at ? at : undefined;
				const label = w.kind + ' #' + w.key;
				const turn = source.lastTurn < 0 ? '' : ' · Turn ' + (source.lastTurn + 1);
				const info = w.credit ? ' · Try ' + job.attempts : ' · Picked up after ' + ms(at - job.eligible) + ' ms';
				const done = at + transfer + service;
				const via = gate === undefined ? at : at + messageHopMs;
				const receive = (arrival: number) => {
					const pickup = tape.record(arrival, pad, 'work', w.key, label + turn + info, gate ?? 1, done);
					if (!pickup) return;
					identify(pickup, job, source);
					pickup.departed = via;
					pickup.workerSlot = slot.index;
					if (plan.confirm === 'handoff')
						acknowledge(job, source, pad, arrival, 'ACK before write #' + w.key);
					if (done > batch.duration) pickup.serviceEnd = done;
				};
				const miss = (from: number, to: number, depart: number) => (time: number) => {
					workers.interrupt(time, candidate => candidate === job);
					lost(job, source, from, to, depart, time);
					schedule(time, pump);
				};
				if (gate !== undefined) run.arrival('1', String(gate), via, time => {
					const routed = tape.record(time, gate, 'copy', w.key, label + ' · Forward to Server platform ' + pad, 1);
					identify(routed, job, source);
					if (routed) { routed.departed = at; routed.gate = 'forward'; }
					run.arrival(String(gate), String(pad), time + messageHopMs, receive, miss(gate, pad, time));
				}, miss(1, gate, at));
				else if (transfer) run.arrival('1', String(pad), at + transfer, receive, miss(1, pad, at));
				else receive(at);
				schedule(done, pump);
				return transfer + service;
			},
			plan.routing,
		);
	}

	const outage = batch.incident;
	if (outage)
		schedule(outage.start, (at) => tape.record(at, 0, 'off', 0, 'Public uploads offline', undefined, outage.end));
	for (const w of batch.work) {
		const id = run.engine.allocateId();
		const job: Parcel = {
			id,
			key: groupKey(plan.group, w.key, id, 0),
			kind: workClass(w),
			work: w,
			attempts: 0,
			state: 'waiting',
			eligible: w.at,
		};
		if (w.credit?.offlineUntil)
			tape.record(
				0,
				4,
				'off',
				w.key,
				'Shard for #' + w.key + ' offline until ' + w.credit.offlineUntil + ' ms',
				undefined,
				w.credit.offlineUntil,
			);
		if (((batch.signals && plan.fields.length) || plan.chain) && w.operation === 'ship') {
			next.hold(w.key, job);
			held.set(w.key, job);
			tape.record(w.at, 0, 'wait', w.key, 'Hold shipment #' + w.key);
			continue;
		}
		schedule(w.at, (at) => {
			if (outage && at >= outage.start && at < outage.end) effects.blocked(w, at);
			else if (intake) intake(w, (arrival) => submit(job, arrival));
			else submit(job, at);
		});
	}
	if (batch.signals) for (const signal of batch.signals.arrivals) {
		schedule(signal.at, (at) => effects.arrive(signal, at));
		schedule(signal.at + (plan.durable ? batch.signals.writeMs : 0), (at) => {
			if (effects.remember(signal, at, held.has(signal.key))) release(signal.key, at, true);
		});
	}
	if (batch.restart !== undefined) schedule(batch.restart, (at) => effects.restart(at));
	run.finish();
	for (const job of held.values()) effects.pending(job.work);
	for (const queue of [general, quick]) {
		for (const job of queue.jobs) {
			const { work, eligible, state } = job;
			if (state === 'waiting' && work.operation === 'produce') effects.unfinished(work, 1);
			if (!work.box || !work.credit) continue;
			const why = eligible > batch.duration ? 'next attempt at ' + eligible + ' ms' : 'still in progress';
			const open = tape.record(
				batch.duration,
				1,
				'drop',
				work.key,
				'#' + work.key + ' · unresolved at close · ' + why,
			);
			if (open) {
				identify(open, job, queue);
				effects.receipt(work, open);
				open.stage = 'Held';
				if (open.slip) open.slip = { ...open.slip, late: true };
			}
		}
	}
	for (const slot of workers.slots) {
		const work = slot.job?.work;
		if (work?.box && work.operation === 'produce' && slot.due > batch.duration) {
			effects.unfinished(work, Number(slot.node), slot.due - batch.duration);
		}
	}
	const priority = batch.work.filter((w) => workClass(w) === batch.priority).length;
	if (!intake && batch.msPerPiece && batch.priority && batch.publish === undefined && plan.discipline === 'fifo') {
		const previews = tape.marks.filter((m) => m.slip && String(m.order?.actual[0]?.part) === batch.priority);
		const loans = previews.filter((m) => plan.reserved && m.pad === 2);
		const box = loans[0] ?? previews[0];
		if (box)
			tape.review = {
				box,
				note:
					(plan.reserved ? loans.length + ' previews on idle final slots' : 'One shared queue') +
					' · ' +
					capacity +
					' slots · $' +
					tape.values.lease +
					'/hr',
			};
	}
	if (plan.discipline === 'weighted' && batch.msPerPiece) {
		const box = tape.marks.findLast(
			(m) => m.slip?.complete && !m.slip.late && String(m.order?.actual[0]?.part) === batch.priority,
		);
		const late = tape.marks.reduce((n, m) => n + Number(!!m.slip?.late), 0);
		if (box) tape.review = { box, note: late + ' late · both groups have on-time quotas' };
	}
	if (priority) tape.count('quickRate', Math.round((1000 * (tape.values.priority ?? 0)) / priority) / 10);
	if (producer) tape.clients = productionClients(batch, tape, effects);
}
