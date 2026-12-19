import type { TrafficView } from '../../game/traffic';

interface Span { start: number; end: number }
interface Service extends Span {
	activity: 'read' | 'write';
	period: number;
}
interface Lane {
	service: Service[];
	waiting: Span[];
}
export interface DiskBank {
	readonly destination: boolean;
	readonly disks: readonly Lane[];
}

/** StorageRun and Migration reserve a single FIFO lane per disk. Snapshot
 * the measured stays before Traffic recycles them. The journal is bounded
 * by the finite run and stores transitions, never a sample per frame. */
export class DiskJournal {
	private readonly lanes = new Map<string, Lane>();
	constructor(private readonly duration: number) {}

	bank(nodes: readonly string[], destination = false): DiskBank {
		return {
			destination,
			disks: nodes.map(node => {
				const lane: Lane = { service: [], waiting: [] };
				this.lanes.set(node, lane);
				return lane;
			}),
		};
	}

	capture(traffic: TrafficView) {
		for (const { node, arrive, start, end, kind, rejected } of traffic.stays) {
			const lane = this.lanes.get(node);
			if (!lane || rejected || arrive > this.duration || (kind !== 'read' && kind !== 'edit')) continue;
			const { service, waiting } = lane;
			const previous = service.at(-1);
			// Consecutive samples overlap the retention window. A disk's
			// positive, serial reservations always finish in increasing order.
			if (previous && end <= previous.end) continue;
			if (arrive < start) {
				// A copy can reserve a future slot before another request
				// arrives. Merge overlapping waits even in reverse arrival order.
				let since = arrive;
				while (waiting.length && waiting[waiting.length - 1].end >= since)
					since = Math.min(since, waiting.pop()!.start);
				waiting.push({ start: since, end: start });
			}
			const activity = kind === 'edit' ? 'write' : 'read';
			const period = end - start;
			if (previous && previous.end === start && previous.activity === activity &&
				previous.period === period && Number.isInteger(period)) previous.end = end;
			else service.push({ start, end, period, activity });
		}
	}
}

function covering<T extends Span>(spans: readonly T[], now: number) {
	let lo = 0, hi = spans.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (spans[mid].end <= now) lo = mid + 1;
		else hi = mid;
	}
	return lo < spans.length && spans[lo].start <= now ? spans[lo] : undefined;
}

interface DiskState {
	activity: 'idle' | Service['activity'];
	queued: boolean;
	progress: number;
}

/** Reuse one state per physical disk, including empty bays on rewind. */
export class DiskBankTrace {
	readonly disks: DiskState[];
	readonly destination: boolean;
	constructor(private readonly bank: DiskBank) {
		this.destination = bank.destination;
		this.disks = bank.disks.map(() => ({ activity: 'idle', queued: false, progress: 0 }));
	}
	/** Step between the rise and fall of a real queue flag. Fast replay can
	 * cross an entire wait between two frames. Wrap like the transfer probe. */
	queueEdge(disk: number, now: number, duration: number) {
		const waits = this.bank.disks[disk].waiting;
		for (const wait of waits) {
			if (wait.start > now && wait.start < duration) return wait.start;
			if (wait.end > now && wait.end < duration) return wait.end;
		}
		const first = waits[0]?.start;
		return first < duration ? first : undefined;
	}
	seek(now: number) {
		for (let i = 0; i < this.disks.length; i++) {
			const state = this.disks[i], lane = this.bank.disks[i];
			const active = covering(lane.service, now);
			state.activity = active?.activity ?? 'idle';
			state.queued = !!covering(lane.waiting, now);
			state.progress = active ? ((now - active.start) % active.period) / active.period : 0;
		}
	}
}
