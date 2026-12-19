import { QueueLine, type Delivery } from '../../game/resources/broker';
import { messageHopMs } from '../../game/traffic';
import { RailLoads, usesRim, type MotionRate, type RailStart } from '../../factory/lunar-transit';
import { arrival as arrivalAt } from './replay-pace';
import type { Fitted, Mark } from './types';

// Reserve the beginning of a local crossing for the gate and its load.
export const brokerRelease = 0.48;

interface Parcel extends Delivery {
	readonly position: number;
}

interface Move {
	readonly at: number;
	readonly operation: 'admit' | 'ready' | 'take';
	readonly parcel: Parcel;
	readonly lane: number;
	readonly crossing?: Mark;
}

/** The player can change either the dispatch policy of a single queue
 * or the physical queues available to consumers. Replay actual pickups,
 * never a second dispatch decision based on label, colour or priority. */
export class BrokerTrace {
	readonly lines: QueueLine[];
	readonly releaseAt: Float64Array;
	readonly pickupStarts: Map<number, RailStart>[];
	private readonly rails = new RailLoads();
	private leads = new WeakSet<Mark>();
	private rate: MotionRate = 1;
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
		this.pickupStarts = this.lines.map(() => new Map());
		this.releaseAt = new Float64Array(this.lines.length).fill(-Infinity);
		// The service may have been sampled before its submission. Match
		// admitted parcels in arrival order, taking the actual delivery ID
		// where one exists. One business key can have several waiting jobs.
		const pending = this.lines.map(() => new Map<number, Parcel[]>());
		const first = this.lines.map(() => new Map<number, number>());
		const pickup = this.lines.map(() => -Infinity);
		const events = marks
			.filter((m) => {
				if (m.pad !== pad) return m.from === pad && m.op !== 'reply';
				// A closing slip reports a parcel already in the queue. Keep
				// real admissions, including direct pickups and retry attempts.
				return m.op === 'wait' && !(m.stage === 'Held' && m.slip);
			})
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
				const crossing = m.departed === at && arrivalAt(m) === at + messageHopMs ? m : undefined;
				this.moves.push({ at, operation: 'take', parcel, lane, crossing });
			}
		}
		this.moves.sort((a, b) => a.at - b.at);
	}

	hasLead(mark: Mark) {
		return this.leads.has(mark);
	}

	seek(now: number, rate: MotionRate = 1) {
		if (now < this.time || rate !== this.rate) {
			this.next = 0;
			this.lastAdmission = this.lastDispatch = -Infinity;
			this.releaseAt.fill(-Infinity);
			this.leads = new WeakSet();
			for (let i = 0; i < this.lines.length; i++) {
				const line = this.lines[i];
				line.lastAdmission = line.lastDispatch = -Infinity;
				line.admissions = line.departureCount = 0;
				this.jobs[i].length = 0;
				this.pickupStarts[i].clear();
				line.sample(0, Infinity, this.jobs[i]);
			}
		}
		this.rate = rate;
		this.time = now;
		while (this.next < this.moves.length && this.moves[this.next].at <= now) {
			const at = this.moves[this.next].at;
			let changed = 0;
			// Sample once per instant. A direct pickup never occupied a
			// visible socket, and simultaneous exits keep their old positions.
			do {
				const { operation, lane, parcel, crossing } = this.moves[this.next++];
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
					const raised = usesRim(line), starts = this.pickupStarts[lane];
					if (line.lastDispatch !== at) {
						this.releaseAt[lane] = -Infinity;
						if (!raised) this.rails.capture(line, at, rate, starts);
					}
					line.recordDispatch(parcel.id, at);
					// A direct pickup never spent time on the visible bed.
					const start = starts.get(parcel.id);
					if (crossing && line.departures[line.departureCount - 1]?.id === parcel.id &&
						(raised || (start && !start.hidden))) {
						this.releaseAt[lane] = at + messageHopMs * brokerRelease;
						this.leads.add(crossing);
					}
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
