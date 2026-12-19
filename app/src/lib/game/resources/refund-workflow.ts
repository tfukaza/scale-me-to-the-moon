import { FiniteRun } from '../engine/finite-run';
import type { LinkLoss } from '../engine/link-loss';
import type { Mark } from '../packet-mark';
import { messageHopMs } from '../traffic';
import { fifo } from '../work-queue';
import { BrokerQueue, type Delivery } from './broker';
import { ClientAgent, type ClientReading } from './client';
import { DurableWork } from './durable-work';
import { EffectReceipts, type EffectReceipt } from './effect-receipts';
import { inspectOrder, piece, requestSlip } from './order';
import { WorkerSlots } from './workers';

export const refundPads = { client: 0, desk: 1, stock: 2, broker: 3, worker: 4, settlement: 5, ledger: 6 } as const;
const { client, desk, stock, broker, worker, settlement, ledger } = refundPads;

interface Reservation {
	readonly serial: number;
	readonly booking: number;
	readonly pilot: string;
	readonly deposit: number;
}
interface Refund {
	readonly serial: number;
	readonly booking: number;
	readonly amount: number;
}
interface StockState {
	readonly available: boolean;
	readonly cancelled?: boolean;
	readonly pickedUp?: boolean;
	readonly receipt?: EffectReceipt<Refund>;
}
interface RefundJob extends Delivery { readonly refund: Refund }
type Window = readonly [start: number, end: number];

export interface RefundLoad {
	readonly reservations: readonly Reservation[];
	readonly charges: Readonly<Record<number, number>>;
	readonly cancel: readonly { at: number; serial: number }[];
	readonly pickup: readonly { at: number; serial: number; pilot: string }[];
	readonly duration: number;
	readonly wait: number;
	readonly resumeStatusAt?: number;
	readonly abort?: Window;
	readonly deskRestart?: Window;
	readonly workerRestart?: Window;
	readonly linkLoss?: readonly LinkLoss[];
}

export interface RefundPolicy {
	readonly atomic: boolean;
	readonly recovery: 'publish' | 'outbox' | 'pending';
	readonly key: 'attempt' | 'booking' | 'effect';
	readonly ack: 'handoff' | 'commit';
	readonly retryMs: number;
	readonly checkStatus: boolean;
}

const hop = messageHopMs;
const contains = (window: Window | undefined, at: number) => !!window && at >= window[0] && at < window[1];
const overlaps = (window: Window | undefined, from: number, to: number) => !!window && from < window[1] && to >= window[0];
const label = (serial: number) => 'Nozzle ' + serial;

/** Reservation and payment are separate owners on the same simulation clock. */
export function runRefundWorkflow(load: RefundLoad, policy: RefundPolicy, seed: number) {
	const run = new FiniteRun(seed, load.duration, load.linkLoss);
	const clock = run.engine;
	const marks: Mark[] = [];
	const bySerial = new Map(load.reservations.map(row => [row.serial, row]));
	const state = new DurableWork<number, StockState, Refund>();
	for (const { serial } of load.reservations) state.commit(serial, { available: false });
	const receipts = new EffectReceipts<Refund>((a, b) => a.booking === b.booking && a.serial === b.serial && a.amount === b.amount);
	const refunded = new Map<number, number>();
	const payments = new Map<number, number>();
	const queue = new BrokerQueue<RefundJob>({ capacity: Infinity, policy: fifo, ack: policy.ack, deliveries: 4 });
	const slots = new WorkerSlots<RefundJob, typeof queue>();
	slots.add(String(worker), [queue], 2);
	const submitted = new Set<number>();
	const staging = new Set<number>();
	const people = new Map<string, ClientAgent>();
	const evidence: (() => ClientReading)[] = [];
	const firstCancellation = new Map<number, number>();
	const accepted = new Map<number, number>();
	let partial = 0, confirmations = 0, pickups = 0, providerCalls = 0;

	function note(at: number, pad: number, op: Mark['op'], serial: number, text: string, fields?: Partial<Mark>) {
		const mark = { at, pad, op, key: serial, text, ...fields };
		marks.push(mark);
		return mark;
	}
	function send(from: number, to: number, at: number, serial: number, text: string, arrived: (at: number) => void,
		options?: { reply?: boolean; paper?: boolean; part?: ReturnType<typeof piece>; visit?: Mark['visit']; lost?: (at: number) => void }) {
		const due = at + hop;
		const reply = options?.reply ?? false;
		const packet = { id: clock.allocateId(), kind: reply ? 'read' as const : 'job' as const, key: serial };
		const part = options?.part;
		const fields = { from, departed: at, visit: options?.visit, ...(options?.paper && { contents: 'receipts' as const }),
			...(part && { kitPart: part.part, stockKey: serial, version: part.revision }) };
		run.cross(packet, String(reply ? to : from), String(reply ? from : to), at, due, time => {
			note(time, to, reply ? 'reply' : 'work', serial, text, fields);
			arrived(time);
		}, time => {
			note(time, to, 'drop', serial, text + ' · Packet lost', {
				...fields, deliverySummary: text + ' · Packet lost', loss: { kind: 'link', at: time, from, to, departed: at, due },
			});
			options?.lost?.(time);
		}, reply);
	}
	function person(pilot: string) {
		let customer = people.get(pilot);
		if (!customer) people.set(pilot, customer = new ClientAgent(pilot));
		return customer;
	}

	function publish(refund: Refund, at: number) {
		if (contains(load.deskRestart, at) || submitted.has(refund.serial)) return;
		submitted.add(refund.serial);
		send(desk, broker, at, refund.serial, 'Refund work reaches RabbitMQ', time => {
			const job: RefundJob = { id: clock.allocateId(), kind: 'refund', key: refund.serial, refund, attempts: 0,
				eligible: time, state: 'waiting' };
			queue.admit(job);
			note(time, broker, 'wait', refund.serial, 'Refund queued', { stage: 'Queued', deliveryId: job.id });
			dispatch(time);
		}, { lost: () => submitted.delete(refund.serial) });
	}
	function recover(at: number) {
		if (contains(load.deskRestart, at)) return;
		const outbox = policy.recovery === 'outbox';
		send(desk, stock, at, 0, outbox ? 'Read refund outbox' : 'Scan pending cancellations', time => {
			const work: Refund[] = [];
			if (outbox) {
				for (const [serial, refund] of state.pending()) if (!submitted.has(serial)) work.push(refund);
			} else {
				for (const serial of bySerial.keys()) {
					const row = state.get(serial)!;
					if (row.cancelled && !row.receipt && !submitted.has(serial)) work.push(refundFor(serial));
				}
			}
			send(stock, desk, time, 0, work.length + ' refunds to hand off', returned => {
				for (const refund of work) publish(refund, returned);
			}, { reply: true, paper: true });
		});
	}
	function refundFor(serial: number) {
		const row = bySerial.get(serial)!;
		return { serial, booking: row.booking, amount: row.deposit };
	}
	function cancelAt(serial: number, at: number) {
		send(client, desk, at, serial, 'Cancel ' + label(serial), arrived => {
			if (contains(load.deskRestart, arrived)) return;
			send(desk, stock, arrived, serial, 'Open cancellation write', opened => {
				const previous = state.get(serial)!;
				if (staging.has(serial) || previous.cancelled || contains(load.abort, opened)) return;
				staging.add(serial);
				run.schedule(opened + 30, time => {
					if (overlaps(load.abort, opened, time)) return;
					if (!policy.atomic) state.commit(serial, { ...previous, available: true });
					note(time, stock, 'work', serial, policy.atomic ? 'Stage stock release' : 'Stock released before cancellation commit');
				});
				const abortAt = overlaps(load.abort, opened, opened + 60) ? load.abort![0] : undefined;
				if (abortAt !== undefined) {
					run.schedule(abortAt, time => {
						staging.delete(serial);
						if (state.get(serial)!.available) partial++;
						const text = policy.atomic ? 'Transaction aborted · reservation intact' : 'Write aborted · stock already made available';
						note(time, stock, 'drop', serial, text, { deliverySummary: text });
					});
					return;
				}
				run.schedule(opened + 60, time => {
					staging.delete(serial);
					const current = state.get(serial)!;
					const refund = refundFor(serial);
					state.commit(serial, { ...current, available: !current.pickedUp, cancelled: true },
						policy.recovery === 'outbox' ? refund : undefined);
					note(time, stock, 'write', serial, label(serial) + ' released · $' + refund.amount + ' refund pending',
						{ stage: 'Ledger', order: inspectOrder([piece(2, serial)], [piece(2, serial)]).order });
					send(stock, desk, time, serial, 'Cancellation committed', returned => {
						if (contains(load.deskRestart, returned)) return;
						send(desk, client, returned, serial, 'Cancellation accepted · refund pending',
							at => accepted.set(serial, at), { reply: true, paper: true });
						if (policy.recovery === 'publish') run.schedule(returned + 90, publishAt => publish(refund, publishAt));
					}, { reply: true });
				});
			});
		});
	}

	function refundKey(job: RefundJob) {
		const { booking, serial } = job.refund;
		if (policy.key === 'booking') return 'booking/' + booking;
		if (policy.key === 'attempt') return 'attempt/' + job.id + '/' + job.attempts;
		return 'refund/' + booking + '/' + serial;
	}
	function dispatch(at: number) {
		if (contains(load.workerRestart, at)) return;
		slots.dispatch(at, () => true, job => {
			const attempt = job.attempts;
			const timeout = at + 450;
			send(broker, worker, at, job.refund.serial, 'Worker takes refund · try ' + attempt, time => {
				if (active(job, attempt)) callProvider(job, attempt, refundKey(job), time, policy.checkStatus && attempt > 1);
			}, { paper: true });
			run.schedule(timeout, time => {
				slots.finish(time, waiting => fail(waiting, time, 'Worker timed out waiting for confirmation'));
				dispatch(time);
			});
			return timeout - at;
		});
	}
	function active(job: RefundJob, attempt: number) {
		return job.attempts === attempt && slots.slots.some(slot => slot.job === job);
	}
	function fail(job: RefundJob, at: number, reason: string) {
		const retryAt = at + policy.retryMs;
		const result = queue.fail(job, retryAt);
		note(at, worker, 'drop', job.refund.serial, reason + ' · ' + result,
			{ deliveryId: job.id, ...(result === 'retry' && { retryAt }) });
		if (result === 'retry') run.schedule(retryAt, dispatch);
	}
	function callProvider(job: RefundJob, attempt: number, key: string, at: number, lookup: boolean) {
		const refund = job.refund;
		const { serial, booking, amount } = refund;
		providerCalls++;
		send(worker, settlement, at, serial, (lookup ? 'Check receipt ' : 'Request $' + amount + ' · ') + key, received => {
			send(settlement, ledger, received, serial, lookup ? 'Read provider ledger' : 'Write provider ledger', input => {
				run.schedule(input + 40, commit => {
					const result = lookup ? undefined : receipts.apply(key, refund, () => {
						const total = refunded.get(booking) ?? 0;
						if (total + amount > (load.charges[booking] ?? 0)) return false;
						refunded.set(booking, total + amount);
						payments.set(serial, (payments.get(serial) ?? 0) + 1);
						return true;
					});
					const receipt = lookup ? receipts.find(key) : result?.receipt;
					const message = lookup ? (receipt ? 'Provider receipt found' : 'Provider receipt absent')
						: result?.reused ? 'Original provider receipt reused' : receipt ? 'Provider committed $' + amount : 'Provider rejected refund';
					note(commit, ledger, receipt && !lookup && !result?.reused ? 'write' : 'read', serial, message + ' · ' + key,
						{ stage: 'Ledger', contents: 'receipts', deliverySummary: label(serial) + ' · ' + message });
					send(ledger, settlement, commit, serial, message, ready =>
						send(settlement, worker, ready, serial, message, returned => {
							if (!active(job, attempt)) return;
							if (lookup && !receipt) return callProvider(job, attempt, key, returned, false);
							if (receipt?.value.serial !== serial) {
								slots.interrupt(returned, activeJob => activeJob === job);
								queue.settle(job);
								note(returned, worker, 'drop', serial, 'No matching receipt · refund still pending');
								return dispatch(returned);
							}
							run.schedule(returned + 40, time => {
								if (active(job, attempt)) saveReceipt(job, attempt, receipt, time);
							});
						}, { reply: true, paper: true }), { reply: true, paper: true });
				});
			});
		}, { paper: true });
	}
	function saveReceipt(job: RefundJob, attempt: number, receipt: EffectReceipt<Refund>, at: number) {
		const serial = job.refund.serial;
		send(worker, stock, at, serial, 'Save provider receipt #' + receipt.id, time => {
			if (!active(job, attempt)) return;
			state.commit(serial, { ...state.get(serial)!, receipt });
			state.complete(serial);
			send(stock, worker, time, serial, 'Durable receipt saved', returned => {
				if (!active(job, attempt)) return;
				slots.interrupt(returned, activeJob => activeJob === job);
				send(worker, broker, returned, serial, 'Acknowledge refund job', confirmed => {
					queue.settle(job);
					dispatch(confirmed);
				}, { paper: true, lost: lostAt => run.schedule(lostAt + 450, time => fail(job, time, 'Broker did not receive confirmation')) });
			}, { reply: true, paper: true });
		}, { paper: true });
	}
	if (load.workerRestart) {
		run.schedule(load.workerRestart[0], time => {
			note(time, worker, 'off', 0, 'Worker restarted', { until: load.workerRestart![1], notice: 'command' });
			slots.interrupt(time, job => { fail(job, time, 'Worker stopped before settling delivery'); return true; });
		}, 'command');
		run.schedule(load.workerRestart[1], dispatch);
	}
	if (load.deskRestart) run.schedule(load.deskRestart[0], time =>
		note(time, desk, 'off', 0, 'Desk restarted', { until: load.deskRestart![1], notice: 'command' }), 'command');
	if (policy.recovery !== 'publish') for (let at = 100; at < load.duration; at += 100) run.schedule(at, recover);

	for (const { at, serial } of load.cancel) {
		const row = bySerial.get(serial)!;
		run.schedule(at, time => cancelAt(serial, time));
		if (firstCancellation.has(serial)) continue;
		firstCancellation.set(serial, at);
		const due = at + load.wait;
		const visit = person(row.pilot).begin(at, { due });
		const focus = { id: row.pilot, start: at, submission: serial };
		let confirmed = false;
		let update: ClientReading['update'];
		for (let poll = Math.max(at + 250, load.resumeStatusAt ?? 0); poll < due; poll += 250) run.schedule(poll, time => {
			if (visit.closed) return;
			send(client, desk, time, serial, 'Check cancellation status', arrived => {
				if (contains(load.deskRestart, arrived)) return;
				send(desk, stock, arrived, serial, 'Read local receipt by nozzle', read => {
					const current = state.get(serial)!;
					const receipt = current.receipt;
					const status = receipt ? '$' + receipt.value.amount + ' refund confirmed' : current.cancelled ? 'Refund pending' : 'Reservation held';
					send(stock, desk, read, serial, status, ready =>
						send(desk, client, ready, serial, status, delivered => {
							if (visit.closed || delivered > due) return;
							if (receipt?.value.serial === serial && receipt.value.amount === row.deposit) {
								confirmed = true;
							confirmations++;
							visit.finish(delivered, true);
								marks.at(-1)!.deliverySummary = label(serial) + ' · ' + status;
							} else if (current.cancelled) update ??= { at: delivered, text: 'Refund pending' };
						}, { reply: true, paper: true, visit: focus }), { reply: true, paper: true });
				});
			});
		});
		run.schedule(due + 1, time => visit.close(time, 'unconfirmed'));
		evidence.push(() => {
			const acknowledged = accepted.get(serial);
			return { ...visit.reading(row.pilot, '$' + row.deposit + ' refund for ' + label(serial),
				confirmed ? 'Refund confirmed' : undefined, 'The desk never delivered a refund confirmation.'), submission: serial,
				update: acknowledged === undefined ? update : { at: acknowledged, text: 'Cancellation accepted · refund pending' } };
		});
	}

	for (const { at, serial, pilot } of load.pickup) {
		const pick = piece(2, serial);
		const visit = person(pilot).begin(at, { due: at + load.wait });
		const focus = { id: pilot, start: at, submission: serial };
		let delivered = false;
		run.schedule(at, time => send(client, desk, time, serial, 'Pick up ' + label(serial), arrived =>
			send(desk, stock, arrived, serial, 'Check stock for pickup', read => {
				if (contains(load.deskRestart, arrived)) return;
				const current = state.get(serial)!;
				if (!current.available || current.pickedUp) return;
				if (!current.cancelled) partial++;
				state.commit(serial, { ...current, available: false, pickedUp: true });
				send(stock, desk, read, serial, 'Collect ' + label(serial), ready =>
					send(desk, client, ready, serial, 'Delivered ' + label(serial), end => {
						if (visit.closed) return;
						delivered = true;
						pickups++;
						visit.finish(end, true);
						const mark = marks.at(-1)!;
						Object.assign(mark, inspectOrder([pick], [pick]));
						mark.deliverySummary = 'Picked up ' + label(serial);
						mark.request = requestSlip(at, 'Read', 'Package', label(serial));
					}, { reply: true, part: pick, visit: focus }), { reply: true, part: pick });
			})));
		run.schedule(at + load.wait + 1, time => visit.close(time));
		evidence.push(() => ({ ...visit.reading(pilot, 'Pickup of ' + label(serial), delivered ? 'Nozzle delivered' : undefined), submission: serial }));
	}

	run.finish();
	let settled = 0, duplicates = 0;
	for (const [serial, total] of payments) {
		if (firstCancellation.has(serial) && total === 1) settled++;
		duplicates += Math.max(0, total - 1);
	}
	return { marks: marks.sort((a, b) => a.at - b.at), clients: evidence.map(read => read()),
		settled, duplicates, confirmations, pickups, partial, providerCalls };
}
