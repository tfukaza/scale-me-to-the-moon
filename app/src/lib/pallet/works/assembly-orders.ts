import type { InfrastructureFrame, InfrastructureRun } from '../../game/infrastructure/runtime';
import { ClientAgent, type ClientReading } from '../../game/resources/client';
import { piece, requestSlip, type RequestSlip } from '../../game/resources/order';
import type { Slip } from './fleet-model';
import { pack, PackageNumbers } from './fleet-orders';
import type { HostedPods } from './hosted-pods';
import type { Mark } from './types';

export interface AssemblyCustomer {
	readonly id: string;
	readonly name: string;
	readonly leader?: boolean;
	readonly due?: number;
}

export interface AssemblyShipment {
	readonly kind: 'assembly';
	readonly wanted: readonly number[];
	readonly contents: readonly number[];
	readonly msPerPart: number;
	readonly due: number;
	/** In admission order, independent of who picks up each kit. */
	readonly customers?: readonly AssemblyCustomer[];
}

export interface AssemblyAttempt {
	/** The original admission or this particular return to the broker. */
	readonly queued: Mark;
	readonly assigned: number;
	readonly host: string;
	readonly pad: number;
	readonly pod: number;
	readonly slot: number;
	readonly units: number;
	/** Reserved start. A crossing may still be underway at closing. */
	readonly start: number;
	/** Reserved completion. A retry or the end of the shift can interrupt it. */
	readonly end: number;
	readonly work: Mark;
	retry?: number;
}

export interface AssemblyVisit {
	readonly id: number;
	readonly key: number;
	/** Requested output. The receipt only carries it after completion. */
	readonly product?: Mark['product'];
	readonly request: RequestSlip;
	readonly customer?: AssemblyCustomer;
	readonly due: number;
	readonly queued: Mark;
	readonly attempts: readonly AssemblyAttempt[];
	readonly outcome: Mark;
}

export interface AssemblyReplay {
	readonly visits: readonly AssemblyVisit[];
	readonly queue: readonly { at: number; depth: number }[];
}

interface Delivery {
	queued: Mark;
	current: Mark;
	attempts: AssemblyAttempt[];
	outcome?: Mark;
}

/** Follow the original broker delivery through dispatch, interruption and
 * completion. A reserved service end alone never counts as a finished kit. */
export class ClusterJobs {
	private readonly deliveries = new Map<number, Delivery>();
	private readonly depths = new Map<number, number>();

	constructor(
		private readonly s: Slip,
		run: InfrastructureRun,
		hosts: HostedPods,
		private readonly shipment?: AssemblyShipment,
	) {
		const numbers = new PackageNumbers();
		const subject = shipment ? 'Package ' : 'File ';
		run.onJob = (event, id, at, _service, host, pod, start, end) => {
			// Keep the last depth after simultaneous admissions and pickups.
			if (event !== 'done') this.depths.set(at, run.waiting);
			const key = shipment ? numbers.numberFor(id) : id;
			const label = subject + key;
			if (event === 'queued') {
				const queued = s.mark(at, 0, 'wait', key, label + ' entered RabbitMQ.', undefined, s.duration);
				queued.deliveryId = id;
				if (shipment) {
					const cargo = shipment.contents.map(part => piece(part, key));
					const request = requestSlip(at, 'Create', 'Package', String(key), cargo);
					const customer = shipment.customers?.[key - 1];
					queued.request = customer ? { ...request, recipient: customer.name } : request;
					queued.order = request.order;
					queued.stage = 'Queued';
				}
				this.deliveries.set(id, { queued, current: queued, attempts: [] });
				return;
			}

			const job = this.deliveries.get(id)!;
			job.current.until = at;
			if (event === 'assigned') {
				const pad = host === undefined ? undefined : hosts.pads.get(host);
				const units = pod === undefined ? undefined : run.controller.pods.get(pod)?.group.spec.units;
				if (host === undefined || pad === undefined || pod === undefined || !units || start === undefined || end === undefined)
					throw new Error('Job assignment without a Pod reservation');
				const slot = hosts.slot(pod);
				const work = s.mark(start, pad, 'work', key,
					label + ' occupies ' + units + (units === 1 ? ' slot on ' : ' slots on ') + host + '.',
					0, Math.min(end, s.duration));
				work.departed = at;
				work.deliveryId = id;
				work.workerSlot = slot;
				work.request = job.queued.request;
				if (end > s.duration) work.serviceEnd = end;
				const attempt = { queued: job.current, assigned: at, host, pad, pod, slot, units, start, end, work };
				job.attempts.push(attempt);
				if (start >= s.duration) stopTransfer(attempt, s.duration);
				job.current = work;
			} else if (event === 'retry' || event === 'discarded') {
				const loss = interruptJob(s, job.attempts, at, event, label);
				if (loss) {
					job.outcome = loss;
					return;
				}
				const back = s.mark(at, 0, 'wait', key, label + ' returned to RabbitMQ.', undefined, s.duration);
				back.deliveryId = id;
				back.retryAt = at;
				back.inFlight = job.queued.request;
				job.current = back;
			} else {
				// The serving Pod releases this kit locally. Its controller
				// placed the Pod and never receives the completed package.
				const outcome = s.mark(at, job.current.pad, 'reply', key, label + ' ready at ' + at + ' ms.');
				outcome.deliveryId = id;
				job.outcome = outcome;
			}
		};
	}

	finish(frame: InfrastructureFrame, workload: string) {
		const { s, shipment } = this;
		const queue: AssemblyReplay['queue'][number][] = [];
		let prior = 0;
		for (const [at, depth] of this.depths) {
			queue.push({ at, depth });
			if (prior === depth) continue;
			const noun = shipment ? 'package' : 'file';
			s.mark(at, 0, 'work', depth, depth + ' ' + noun + (depth === 1 ? '' : 's') + ' waiting in RabbitMQ.');
			prior = depth;
		}
		if (!shipment) return;

		const agents = new Map<string, ClientAgent>();
		const clients: ClientReading[] = [];
		const visits: AssemblyVisit[] = [];
		const designated = shipment.customers?.some(c => c.leader);
		let first: Mark | undefined;
		let completed = 0;
		for (const [id, job] of this.deliveries) {
			const { queued, current, attempts } = job;
			const key = queued.key;
			const request = queued.request!;
			const customer = shipment.customers?.[key - 1];
			const due = customer?.due ?? shipment.due;
			const outcome = job.outcome ?? held(s, current, frame, workload);
			const wanted = shipment.wanted.map(part => piece(part, key));
			const delivered = outcome.op === 'reply';
			pack(outcome, request, wanted, delivered ? request.order.actual : [],
				delivered ? 'Result' : outcome.stage ?? 'Held', due - request.at);
			visits.push({ id, key, customer, request, due, queued, attempts, outcome });

			const complete = delivered && !!outcome.slip?.complete;
			if (complete) {
				completed++;
				// A lead kit is a specific order. With no such promise, any
				// correct shipment can establish the first completion time.
				if ((!designated || customer?.leader) && (!first || outcome.at < first.at)) first = outcome;
				if (outcome.slip?.late) {
					const service = outcome.at - current.at;
					const count = request.order.actual.length;
					outcome.diagnosis = service > due - request.at
						? { pad: current.pad, summary: '1 Pod · ' + count + (count === 1 ? ' part' : ' parts') + ' in ' + service + ' ms' }
						: { pad: 0, summary: 'Package ' + key + ' · ' + (current.at - request.at) + ' ms before service' };
				}
			} else {
				if (!s.focus.has('completed')) s.focus.set('completed', outcome);
				if (customer?.leader || !s.focus.has('first')) s.focus.set('first', outcome);
			}

			if (customer) {
				const { id, name } = customer;
				const agent = agents.get(id) ?? new ClientAgent(id);
				agents.set(id, agent);
				const visit = agent.begin(request.at, { due });
				if (delivered) visit.finish(outcome.at, complete);
				// A lost worker never told the crew. They wait until close.
				else visit.close(s.duration);
				const ready = 'My kit was ready at ' + outcome.at / 1000 + ' s.';
				const missed = outcome.stage === 'Discarded' ? 'My kit never arrived.'
					: !delivered ? heldReason(current) + '.'
					: !complete ? 'The parts did not match.' : outcome.slip?.late ? 'Late. ' + ready : undefined;
				const expectation = 'Kit #' + key + ' ready by ' + due / 1000 + ' s.';
				clients.push({
					...visit.reading(name, expectation, complete ? ready : undefined, missed),
					submission: key,
				});
			}
		}
		if (first) {
			s.focus.set('first', first);
			s.review = { box: first };
		}
		return { replay: { visits, queue }, clients, first: first?.at, completed };
	}
}

/** Clip the real attempt at the interruption. Only a retry can create a
 * new queue interval. The terminal loss stays local to the failed Pod. */
export function interruptJob(s: Slip, attempts: readonly AssemblyAttempt[], at: number,
	event: 'retry' | 'discarded', label: string) {
	const attempt = attempts.at(-1)!;
	const { work } = attempt;
	work.attempt ??= { due: attempt.end };
	work.serviceEnd = undefined;
	work.stage = 'Held';
	if (at <= attempt.start) {
		stopTransfer(attempt, at);
		work.cutAt = at;
	}
	if (event === 'retry') {
		attempt.retry = at;
		return;
	}
	const reason = 'Delivery stopped after ' + attempts.length + (attempts.length === 1 ? ' attempt' : ' attempts');
	const loss = s.mark(at, work.pad, 'drop', work.key, label + ' · ' + reason);
	loss.deliveryId = work.deliveryId;
	loss.workerSlot = work.workerSlot;
	loss.stage = 'Discarded';
	loss.diagnosis = { pad: work.pad, summary: reason };
	return loss;
}

/** A dispatch can be the last event before closing or a restart. Keep
 * that pickup on the rail but never put its future landing in the journal. */
export function stopTransfer(attempt: AssemblyAttempt, at: number) {
	const { work } = attempt;
	work.at = work.until = at;
	work.op = 'wait';
	work.serviceEnd = undefined;
	work.text = (work.inFlight?.address ?? (work.request ? 'Package ' : 'File ') + work.key)
		+ ' in transit to ' + attempt.host + '.';
}

function heldReason(current: Mark) {
	if (current.op === 'work') return 'Still in assembly';
	return current.from === undefined ? 'Waiting in RabbitMQ' : 'In transit to a Pod';
}

function held(s: Slip, current: Mark, frame: InfrastructureFrame, workload: string) {
	const { key, pad } = current;
	const mark = s.mark(s.duration, pad, 'drop', key, 'Package ' + key + ' · ' + heldReason(current));
	mark.deliveryId = current.deliveryId;
	const group = frame.groups.find(g => g.id === workload)!;
	const host = frame.nodes.length === 1 ? frame.nodes[0] : undefined;
	const capacity = host ? host.id + ' · ' + host.used + '/' + host.size + ' slots · ' : '';
	const summary = current.op === 'work' && group.pending
		? capacity + group.ready + '/' + group.desired + ' Pods ready · ' + group.pending + ' pending'
		: mark.text;
	mark.diagnosis = { pad, summary };
	return mark;
}
