import { Engine } from '../../game/engine/engine';
import { BrokerQueue, type Delivery } from '../../game/resources/broker';
import { WorkerSlots } from '../../game/resources/workers';
import { Continuations, groupKey } from '../../game/resources/workflow';
import type { Mark } from './types';
import type { Batch, StationPlan, Tape, Work } from './line-core';
import { Effects } from './line-effects';

interface Parcel extends Delivery {
	work: Work;
	terminal?: string;
	queued?: Mark;
}
type Queue = BrokerQueue<Parcel>;
type Event = { run: (at: number) => void };

/** The same admission, slot and acknowledgement path for every finite work batch. */
export function runJobs(batch: Batch, plan: StationPlan, seed: number, tape: Tape) {
	const engine = new Engine<Event>(
		{
			open() {},
			close() {},
			handle(at, event) {
				event.run(at);
			},
		},
		seed,
	);
	const schedule = (at: number, run: Event['run']) => engine.schedule(at, { run });
	const effects = new Effects(batch, plan, tape);
	const next = new Continuations<Parcel>();
	const held = new Map<number, Parcel>();
	const rules = {
		capacity: batch.work.length,
		ack: plan.confirm,
		deliveries: plan.tries,
		policy: {
			discipline: plan.discipline,
			turns: [plan.first, plan.second, plan.third],
			preferred: batch.priority ?? '',
			ordering: 'keyed' as const,
		},
	};
	const general = new BrokerQueue<Parcel>(rules);
	const quick = new BrokerQueue<Parcel>(rules);
	const workers = new WorkerSlots<Parcel, Queue>();
	const capacity = plan.slots + plan.extra;
	tape.count('lease', (batch.base ?? 0) + capacity * batch.lease);
	if (plan.reserved) {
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

	tape.fitted = [
		{},
		{},
		{ tier: workers.slots.filter((s) => s.node === '2').length },
		{
			tier: workers.slots.filter((s) => s.node === '3').length,
			offline: !workers.slots.some((s) => s.node === '3'),
		},
	];
	if (batch.signals || batch.publish !== undefined || batch.work.some((w) => w.credit))
		tape.fitted.push({
			offline: batch.signals ? !plan.durable : batch.publish !== undefined && !plan.privateA && !plan.privateB,
		});

	function admit(job: Parcel, at: number) {
		const q = plan.reserved && job.kind === batch.priority ? quick : general;
		job.eligible = at;
		q.admit(job);
		job.queued = tape.record(
			at,
			1,
			'wait',
			job.work.key,
			job.kind + ' #' + job.work.key + ' · ' + q.depth + ' waiting',
			0,
			batch.duration,
		);
		if (job.queued && job.kind === batch.priority) job.queued.urgent = true;
		schedule(at, pump);
	}
	function release(key: number, at: number, success: boolean) {
		const job = held.get(key);
		if (!job) return;
		held.delete(key);
		next.resolve(key, success, at);
		if (job.terminal) tape.record(at, 0, 'drop', key, 'Cancelled #' + key + ' · failed reservation');
		else admit(job, job.eligible);
	}

	function complete(job: Parcel, pad: number, queue: Queue, at: number) {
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
				effects.output(w, at, pad);
				break;
			case 'credit': {
				const failure = effects.credit(w, at, pad, job.attempts);
				if (failure) {
					const due = at + plan.delay;
					const result = queue.fail(job, due);
					const retry = result === 'retry';
					const status = retry ? 'Retry at ' + due + ' ms' : result === 'dead' ? 'Quarantined' : 'Lost';
					job.queued = tape.record(
						at,
						1,
						retry ? 'wait' : 'drop',
						w.key,
						'#' + w.key + ' · ' + failure + ' · ' + status,
						pad,
						retry ? due : undefined,
					);
					if (retry) schedule(due, pump);
					else if (result === 'dead' && !w.credit?.valid) tape.count('quarantine');
					else tape.count('lost');
					return;
				}
				if (plan.confirm === 'commit') tape.record(at, 1, 'reply', w.key, 'ACK #' + w.key, pad);
				break;
			}
		}
		queue.settle(job);
	}
	function pump(at: number) {
		workers.finish(at, (job, slot, source) => complete(job, Number(slot.node), source, at));
		workers.dispatch(
			at,
			() => true,
			(job, slot, source) => {
				const w = job.work;
				const pad = Number(slot.node);
				if (job.queued) job.queued.until = job.queued.at < at ? at : undefined;
				const label = job.kind + ' #' + w.key;
				const turn = source.lastTurn < 0 ? '' : ' · Turn ' + (source.lastTurn + 1);
				const info = w.credit ? ' · Try ' + job.attempts : ' · Wait ' + (at - job.eligible) + ' ms';
				tape.record(at, pad, 'work', w.key, label + turn + info, 1, at + w.work);
				if (plan.confirm === 'handoff') tape.record(at, 1, 'reply', w.key, 'ACK before write #' + w.key, pad);
				schedule(at + w.work, pump);
				return w.work;
			},
		);
	}

	const outage = batch.incident;
	if (outage)
		schedule(outage.start, (at) => tape.record(at, 0, 'off', 0, 'Public uploads offline', undefined, outage.end));
	for (const [i, w] of batch.work.entries()) {
		const job: Parcel = {
			id: i + 1,
			key: groupKey(plan.group, w.key, i + 1, 0),
			kind: w.kind,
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
		if ((batch.signals || plan.chain) && w.operation === 'ship') {
			next.hold(w.key, job);
			held.set(w.key, job);
			tape.record(w.at, 0, 'wait', w.key, 'Hold shipment #' + w.key);
			continue;
		}
		schedule(w.at, (at) => {
			if (outage && at >= outage.start && at < outage.end)
				tape.record(at, 0, 'drop', w.key, 'Upload #' + w.key + ' never reached the queue');
			else admit(job, at);
		});
	}
	for (const signal of batch.signals ?? []) {
		schedule(signal.at, (at) =>
			tape.record(at, 0, 'read', signal.key, signal.field + ' arrived · #' + signal.key),
		);
		schedule(signal.at + (plan.durable ? 50 : 0), (at) => {
			if (effects.remember(signal.key, signal.field, at)) release(signal.key, at, true);
		});
	}
	if (batch.restart !== undefined)
		schedule(batch.restart, (at) => {
			effects.confirmations.restart();
			tape.record(at, 0, 'off', 0, plan.durable ? 'Restart · Saved rows survive' : 'Restart · RAM cleared');
		});
	// Include a completion exactly on the last allowed millisecond.
	engine.advanceTo(batch.duration + 1);
	const priority = batch.work.filter((w) => w.kind === batch.priority).length;
	if (priority) tape.count('quickRate', Math.round((1000 * (tape.values.priority ?? 0)) / priority) / 10);
}
