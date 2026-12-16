import { Engine } from '../../game/engine/engine';
import { Wakes } from '../../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../../game/resources/broker';
import { packPage } from '../../game/resources/packing-slip';
import { WorkerSlots, type WorkerSlot } from '../../game/resources/workers';
import { serveProcessor } from '../../game/stations/processor';
import { messageHopMs } from '../../game/traffic';
import { fifo } from '../../game/work-queue';
import type { Check, Fitted, Mark, OrderCard, Receipt } from './types';

interface Worker {
	pad: number;
	localPin: number;
	helpPin: number;
	outPin: number;
}

export interface PoolCard extends OrderCard {
	pools: readonly {
		queue: number;
		store: number;
		lanePin: number;
		workers: readonly Worker[];
	}[];
	waves: readonly { at: number; name: string; counts: readonly number[] }[];
	serviceMs: number;
	writeMs: number;
	deadlineMs: number;
	workerRent: number;
	laneRent: number;
	budget: number;
	duration: number;
	unitName: string;
	product?: Mark['product'];
}

interface Job extends Delivery {
	readonly wave: number;
	readonly origin: number;
	readonly queued: Mark;
	readonly history: Mark[];
	picked?: number;
	upload?: Mark;
	result?: Mark;
}

type Queue = BrokerQueue<Job>;
type Slot = WorkerSlot<Job, Queue>;
type Event = { run: (at: number) => void };

// Keep one delivery identity through a borrowed slot. An output belongs to
// the source batch even when a different room's store accepted the write.
function record(job: Job, entry: Omit<Mark, 'key' | 'deliveryId'>) {
	const mark: Mark = { ...entry, key: job.id, deliveryId: job.id };
	job.history.push(mark);
	return mark;
}

/** All pools share one clock. Dispatch uses the mounted cables, never
 * the count of requests needed to clear a goal or the location on screen. */
export function runPool(card: PoolCard, pins: readonly number[], seed: number): Receipt {
	const engine = new Engine<Event>({
		open() {}, close() {},
		handle(at, event) { event.run(at); },
	}, seed);
	const schedule = (at: number, run: Event['run']) => {
		if (at <= card.duration) engine.schedule(at, { run });
	};
	const wake = new Wakes((at) => schedule(at, dispatch));
	const jobs: Job[] = [];
	const fitted: Fitted[] = card.pads.map(() => ({}));
	const queues = new Map<number, Queue>();
	const workers = new WorkerSlots<Job, Queue>();
	const home: number[] = [];
	const output: boolean[] = [];
	let extraLanes = 0, subscriptions = 0;

	const stores = card.pools.map(({ queue, store, lanePin, workers }) => {
		queues.set(queue, new BrokerQueue<Job>({ capacity: Infinity, ack: 'handoff', deliveries: 1, policy: fifo }));
		fitted[queue] = { lanes: 1, policy: fifo };
		const lanes = 1 + pins[lanePin];
		extraLanes += lanes - 1;
		fitted[store] = {
			diskLanes: lanes,
			bucketSources: workers.filter((w) => pins[w.outPin]).map((w) => w.pad),
		};
		return { free: 0, lanes: Array<number>(lanes).fill(0) };
	});

	for (const [index, pool] of card.pools.entries()) {
		// Resolve ties with single-input machines first so the choice of
		// physical seat for a spare cable never changes who can still help.
		const order = [...pool.workers].sort((a, b) => pins[a.helpPin] - pins[b.helpPin]);
		for (const { pad, localPin, helpPin, outPin } of order) {
			const sources: Queue[] = [];
			if (pins[localPin]) sources.push(queues.get(pool.queue)!);
			if (pins[helpPin]) sources.push(queues.get(card.sockets[helpPin].jack!)!);
			home[pad] = index;
			output[pad] = !!pins[outPin];
			const leased = !!sources.length || output[pad];
			fitted[pad] = { tier: Number(leased), offline: !leased };
			if (!leased) continue;
			if (!sources.length) fitted[pad].missingPort = 'input';
			else if (!output[pad]) fitted[pad].missingPort = 'output';
			if (pins[helpPin]) subscriptions += card.sockets[helpPin].subscriptionRent ?? 0;
			workers.add(String(pad), sources);
		}
	}

	function save(job: Job, pad: number, at: number) {
		const writer = stores[home[pad]];
		const store = card.pools[home[pad]].store;
		const slot = serveProcessor(writer, at, 1000 * writer.lanes.length, Infinity, undefined, card.writeMs);
		if (slot === 'queue') throw new Error('Unbounded upload lane refused a write');
		const { start, end, lane } = slot;
		job.upload = record(job, {
			pad: store, op: 'wait', at, from: pad, departed: at - messageHopMs, arrived: at,
			until: Math.min(end, card.duration), stage: 'Held', product: card.product, waitingFor: 'write', diskLane: lane,
			queue: { pool: 0, processor: start - at, service: end - start },
			text: card.pads[store].name + ' · ' + (start - at) + ' ms waiting · ' + card.writeMs + ' ms writing',
		});
		schedule(end, (done) => {
			job.result = record(job, {
				pad: store, op: 'write', at: done, stage: 'Stored', product: card.product, diskLane: lane, completesService: true,
				text: card.unitName + ' #' + job.id + ' saved at ' + card.pads[store].name + ' in ' + (done - job.eligible) + ' ms',
			});
		});
	}

	function dispatch(at: number) {
		wake.begin(at);
		// A slot can fetch the next payload while its output is in transit.
		workers.finish(at, (job, slot, source) => {
			const pad = Number(slot.node);
			source.settle(job);
			if (output[pad]) schedule(at + messageHopMs, (arrived) => save(job, pad, arrived));
			else {
				const text = card.pads[pad].name + ' · no output to ' + card.pads[card.pools[home[pad]].store].name;
				job.result = record(job, {
					pad, at, op: 'drop', stage: 'Blocked', text,
					loss: { kind: 'unsent', from: pad, at }, diagnosis: { pad, summary: text },
				});
			}
		});
		function start(job: Job, slot: Slot) {
			const pad = Number(slot.node);
			job.picked = at;
			job.queued.until = at > job.eligible ? at : undefined;
			if (at > job.eligible) job.queued.text += ' · waited ' + (at - job.eligible) + ' ms';
			const end = at + messageHopMs + card.serviceMs;
			schedule(at + messageHopMs, (arrived) => record(job, {
				pad, at: arrived, op: 'work', workerSlot: slot.index, from: job.queued.pad,
				departed: at, until: Math.min(end, card.duration), lane: 0, stage: 'Processing',
				serviceEnd: end > card.duration ? end : undefined,
				text: card.pads[pad].name + ' · ' + card.unitName + ' #' + job.id + ' · waited ' + (at - job.eligible) + ' ms',
			}));
			wake.at(end);
			return end - at;
		}
		// First give *every* pool its local work. Only then can an idle
		// worker consume a neighbor's backlog, regardless of pool order.
		workers.dispatch(at, (slot, job) => home[Number(slot.node)] === job.origin, start);
		workers.dispatch(at, () => true, start);
	}

	for (const [wave, batch] of card.waves.entries()) schedule(batch.at, (at) => {
		for (const [origin, count] of batch.counts.entries()) {
			const pad = card.pools[origin].queue;
			const broker = queues.get(pad)!;
			for (let i = 0; i < count; i++) {
				const id = engine.allocateId();
				const queued: Mark = {
					at, pad, key: id, deliveryId: id, op: 'wait', lane: 0, stage: 'Queued', until: card.duration,
					text: card.unitName + ' #' + id + ' · ' + card.pads[pad].name,
				};
				const job: Job = {
					id, key: id, kind: card.unitName, eligible: at, attempts: 0, state: 'waiting',
					origin, wave, queued, history: [queued],
				};
				broker.admit(job);
				jobs.push(job);
			}
		}
		wake.at(at);
	});
	// The shared clock excludes its right endpoint. Include a commit on
	// the last allowed millisecond, with no events scheduled past the bell.
	engine.advanceTo(card.duration + 1);
	return report(card, fitted, jobs, workers.slots.length, extraLanes, subscriptions);
}

/** Grade each original submission exactly once. Changing the promise
 * cannot affect the queues, reservations, dispatch or store contents. */
function report(card: PoolCard, fitted: Fitted[], jobs: Job[], leases: number, extraLanes: number, subscriptions: number): Receipt {
	const rooms = card.pools.map(({ queue }, i) => ({
		pad: queue, missing: 0, waves: card.waves.map(({ counts }) => ({ sent: counts[i], onTime: 0 })),
	}));
	const activity: Mark[][] = fitted.map(() => []);
	const samples = rooms.map(() => new Map<number, Job>());
	const first = new Map<number, Job>();
	const failed = new Map<number, Mark>();
	for (const job of jobs) {
		const { origin, wave, queued, picked, upload, id } = job;
		const label = card.unitName + ' #' + id;
		const pad = upload?.pad ?? queued.pad;
		const result = job.result ?? record(job, {
			at: card.duration, pad, op: 'work', completesService: true,
			stage: picked === undefined ? 'Queued' : 'Processing',
			text: label + (picked === undefined ? ' still queued' : ' unfinished') + ' · ' + card.pads[pad].name,
		});
		const saved = result.op === 'write';
		const elapsed = result.at - job.eligible;
		result.slip = packPage([id], saved ? [id] : [], () => 'primary', elapsed, card.deadlineMs);
		const timely = saved && !result.slip.late;
		if (timely) rooms[origin].waves[wave].onTime++;
		else {
			if (saved && upload?.queue && upload.from !== undefined && picked !== undefined) {
				// If an immediately available upload lane would still miss,
				// point to the pickup delay at the original queue instead.
				const blocked = upload.at - job.eligible + card.writeMs <= card.deadlineMs;
				const cause = blocked ? result.pad : queued.pad;
				const delay = blocked ? upload.queue.processor : picked - job.eligible;
				const late = (elapsed - card.deadlineMs) + ' ms late';
				// A borrowed worker writes to its own store. Keep the actual
				// route and the wait that cost the deadline on one receipt.
				const wait = ' (' + delay + ' ms wait)';
				result.text = label + ' · ' + card.pads[queued.pad].name + (blocked ? '' : wait) +
					' → ' + card.pads[upload.from].name + ' → ' + card.pads[result.pad].name +
					(blocked ? wait : '') + ' · ' + elapsed + ' ms · ' + late;
				result.diagnosis = {
					pad: cause,
					summary: label + ' · ' + card.pads[cause].name + ' wait ' + delay + ' ms · ' + late,
				};
			} else result.diagnosis ??= { pad, summary: result.text };
			if (!failed.has(wave)) failed.set(wave, result);
		}
		// Retain a representative failure (or last successful commit)
		// per input and the first pickup to give both hops replay time.
		const previous = samples[origin].get(wave);
		if (!previous || (previous.result?.slip?.complete && !previous.result.slip.late &&
			(!timely || result.at >= previous.result.at))) samples[origin].set(wave, job);
		if (picked !== undefined && !first.has(wave)) first.set(wave, job);
		for (const m of job.history) {
			activity[m.pad].push(m);
			if (m.op === 'work' && m.from !== undefined) activity[m.from].push(m);
		}
	}
	const sort = (a: Mark, b: Mark) => a.at - b.at;
	for (const room of rooms) room.missing = room.waves.reduce((n, batch) => n + batch.sent - batch.onTime, 0);
	for (const [i, fitting] of fitted.entries()) fitting.activity = activity[i].sort(sort);
	const featured = new Set(first.values());
	for (const group of samples) for (const job of group.values()) featured.add(job);
	const marks = Array.from(featured).flatMap((job) => job.history).sort(sort);
	const checks: Check[] = card.waves.map(({ name, at }, wave) => {
		const focus = failed.get(wave);
		return {
			name,
			dueAt: at + card.deadlineMs,
			value: rooms.reduce((n, room) => n + room.waves[wave].onTime, 0),
			target: rooms.reduce((n, room) => n + room.waves[wave].sent, 0),
			...(focus && { focus: marks.indexOf(focus) }),
		};
	});
	const rent = leases * card.workerRent + extraLanes * card.laneRent + subscriptions;
	const bill = '$' + leases * card.workerRent + ' workers · $' + extraLanes * card.laneRent +
		' extra lanes' + (subscriptions ? ' · $' + subscriptions + ' shared inputs' : '');
	checks.push({
		name: 'Rent', value: rent, target: card.budget, max: true, unit: '$/hr',
		bill: { text: bill },
	});
	const connected = fitted.reduce((n, station) => n + Number(!station.offline), 0);
	return { duration: card.duration, checks, marks, fitted, rooms, connected };
}
