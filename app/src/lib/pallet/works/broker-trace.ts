import { QueueLine, type Delivery } from '../../game/resources/broker';
import type { Fitted, Mark } from './types';

interface Parcel extends Delivery {
	readonly position: number;
}

interface Move {
	readonly at: number;
	readonly operation: 'admit' | 'ready' | 'take';
	readonly parcel: Parcel;
	readonly lane: number;
}

/** The player can change either the dispatch policy of a single queue
 * or the physical queues available to consumers. Replay actual pickups,
 * never a second dispatch decision based on label, colour or priority. */
export class BrokerTrace {
	readonly lines: QueueLine[];
	lastAdmission = -Infinity;
	lastDispatch = -Infinity;
	private readonly moves: Move[] = [];
	private readonly jobs: Parcel[][];
	private next = 0;
	private time = -Infinity;

	constructor(pad: number, marks: readonly Mark[], fitting?: Fitted) {
		this.lines = Array.from({ length: fitting?.lanes ?? 1 }, () => {
			const line = new QueueLine();
			line.sharedHead = fitting?.lanes === 2;
			if (fitting?.policy) line.policy = fitting.policy;
			return line;
		});
		this.jobs = this.lines.map(() => []);
		// The service may have been sampled before its submission. Match
		// admitted parcels in arrival order, taking the actual delivery ID
		// where one exists. One business key can have several waiting jobs.
		const pending = this.lines.map(() => new Map<number, Parcel[]>());
		const first = this.lines.map(() => new Map<number, number>());
		const pickup = this.lines.map(() => -Infinity);
		const events = marks
			.filter(
				(m) => (m.pad === pad && m.op === 'wait') || (m.pad !== pad && m.from === pad && m.op !== 'reply'),
			)
			.map((m) => ({ m, arrival: m.pad === pad, at: m.pad === pad ? m.at : (m.departed ?? m.at) }))
			.sort((a, b) => a.at - b.at || Number(b.arrival) - Number(a.arrival));
		for (const { m, arrival, at } of events) {
			const lane = m.lane ?? 0;
			const key = m.deliveryId ?? m.key;
			const queued = pending[lane];
			if (arrival) {
				// BrokerQueue.fail leaves the held delivery in its original
				// admission order, even when newer work arrived during service.
				if (m.retryAt === undefined) first[lane].set(key, this.moves.length);
				const parcel: Parcel = {
					position: first[lane].get(key) ?? this.moves.length,
					id: m.deliveryId ?? this.moves.length + 1,
					key: m.key,
					stockKey: m.stockKey,
					version: m.version,
					kind: m.urgent ? 'urgent' : 'waiting',
					eligible: m.retryAt ?? at,
					attempts: 0,
					state: 'waiting',
				};
				let entries = queued.get(key);
				if (!entries) queued.set(key, (entries = []));
				entries.push(parcel);
				this.moves.push({ at, operation: 'admit', parcel, lane });
				// Retry eligibility can change between broker pickups.
				if (parcel.eligible > at) this.moves.push({ at: parcel.eligible, operation: 'ready', parcel, lane });
			} else {
				const parcel = queued.get(key)?.shift();
				if (!parcel) continue;
				// A FIFO queue can feed several consumers in one dispatch.
				// Fit the same independent gates as a priority bank, leaving
				// its actual FIFO order and simultaneous pickup times intact.
				if (pickup[lane] === at) this.lines[lane].parallelPickup = true;
				pickup[lane] = at;
				this.moves.push({ at, operation: 'take', parcel, lane });
			}
		}
		this.moves.sort((a, b) => a.at - b.at);
	}

	seek(now: number) {
		if (now < this.time) {
			this.next = 0;
			this.lastAdmission = this.lastDispatch = -Infinity;
			for (let i = 0; i < this.lines.length; i++) {
				const line = this.lines[i];
				line.lastAdmission = line.lastDispatch = -Infinity;
				line.admissions = line.departureCount = 0;
				this.jobs[i].length = 0;
				line.sample(0, Infinity, this.jobs[i]);
			}
		}
		this.time = now;
		while (this.next < this.moves.length && this.moves[this.next].at <= now) {
			const at = this.moves[this.next].at;
			let changed = 0;
			// Sample once per instant. A direct pickup never occupied a
			// visible socket, and simultaneous exits keep their old positions.
			do {
				const { operation, lane, parcel } = this.moves[this.next++];
				const line = this.lines[lane];
				changed |= 1 << lane;
				if (operation === 'admit') {
					parcel.state = 'waiting';
					const jobs = this.jobs[lane];
					let place = jobs.length;
					while (place > 0 && jobs[place - 1].position > parcel.position) {
						jobs[place] = jobs[place - 1];
						place--;
					}
					jobs[place] = parcel;
					this.lastAdmission = at;
					line.recordAdmission(at);
				} else if (operation === 'take') {
					this.lastDispatch = at;
					line.recordDispatch(parcel.id, at);
					parcel.state = 'working';
				}
			} while (this.next < this.moves.length && this.moves[this.next].at === at);
			for (let i = 0; i < this.lines.length; i++) {
				if (!(changed & (1 << i))) continue;
				const jobs = this.jobs[i];
				let count = 0;
				for (const job of jobs) if (job.state === 'waiting') jobs[count++] = job;
				jobs.length = count;
				this.lines[i].sample(at, Infinity, jobs);
			}
		}
	}
}
