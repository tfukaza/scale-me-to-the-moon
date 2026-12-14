import { Reservations } from './reservations';
import { Engine } from '../engine/engine';
import type { Packet } from '../traffic';
export interface Access {
	store: string;
	request: string;
	result: string;
	work: number;
	valid: boolean;
	write?: boolean;
}
interface Step {
	index: number;
	latency?: number;
}
export interface RequestSchedule {
	waves: readonly number[];
	count: number;
	spacing: number;
	deadline: number;
	duration: number;
	interval: number;
}
export class StorageRun {
	readonly engine: Engine<Step>;
	private readonly pending = new Map<string, number>();
	depth(id: string) {
		return this.pending.get(id) ?? 0;
	}
	private readonly lanes = new Reservations<string>();
	readonly planned;
	offered = 0;
	good = 0;
	longest = 0;
	constructor(
		readonly requests: Access[],
		input: string,
		app: string,
		schedule: RequestSchedule,
		seed: number,
	) {
		const { waves, count, spacing, deadline, duration, interval } = schedule;
		this.planned = waves.map((at) => ({ at: at / 1000, label: 'Request burst' }));
		this.engine = new Engine<Step>(
			{
				open() {},
				close: () => this.engine.traffic.roll(),
				handle: (at, { index, latency }) => {
					const req = requests[index % requests.length];
					const store = req.store;
					if (latency !== undefined) {
						this.pending.set(store, this.depth(store) - 1);
						if (req.valid && latency <= deadline) this.good++;
						this.longest = Math.max(this.longest, latency);
						for (const key of [input + '>' + app, app + '>' + store]) this.engine.traffic.countReply(key);
						return;
					}
					this.offered++;
					this.pending.set(store, this.depth(store) + 1);
					const p: Packet = { id: this.engine.allocateId(), key: req.request, kind: req.write ? 'edit' : 'read' };
					const start = this.lanes.reserve(store, at + 8, req.work),
						end = start + req.work;

					const t = this.engine.traffic;
					t.leg(p, input, app, at, at + 4);
					t.leg(p, app, store, at + 4, at + 8);
					t.stay(p, store, at + 8, start, end);
					t.leg(p, app, store, end, end + 4, true);
					t.leg(p, input, app, end + 4, end + 8, true);
					for (const key of [input + '>' + app, app + '>' + store]) t.count(key);
					this.engine.schedule(end + 8, { index, latency: end + 8 - at });
				},
			},
			seed,
			{ intervalMs: interval, durationMs: duration },
		);
		waves.forEach((at, i) => {
			for (let j = 0; j < count; j++) this.engine.schedule(at + j * spacing, { index: i * count + j });
		});
	}
}
