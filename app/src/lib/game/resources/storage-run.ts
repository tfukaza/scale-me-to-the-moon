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
type Step = { index: number } | { request: Packet; index: number; began: number; leg: number; lost?: boolean };
export interface RequestSchedule {
	readonly linkLoss?: readonly import('../engine/link-loss').LinkLoss[];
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
		const cross = (event: Extract<Step, { request: Packet }>, from: string, to: string, at: number, reply = false) => {
			const { traffic, linkLoss } = this.engine;
			const cable = from + '>' + to;
			if (reply) traffic.countReply(cable);
			else traffic.count(cable);
			traffic.leg(event.request, from, to, at, at + 4, reply);
			this.engine.schedule(at + 4, { ...event, leg: event.leg + 1,
				lost: linkLoss.drops(reply ? to : from, reply ? from : to) });
		};
		this.engine = new Engine<Step>(
			{
				open() {},
				close: () => this.engine.traffic.roll(),
				handle: (at, event) => {
					const { index } = event;
					const req = requests[index % requests.length];
					const store = req.store;
					if (!('request' in event)) {
						this.offered++;
						this.pending.set(store, this.depth(store) + 1);
						const request: Packet = { id: this.engine.allocateId(), key: req.request, kind: req.write ? 'edit' : 'read' };
						return cross({ request, index, began: at, leg: 0 }, input, app, at);
					}
					if (event.lost || event.leg === 5) {
						this.pending.set(store, this.depth(store) - 1);
						this.engine.traffic.end(event.request.id, at, !!event.lost);
						if (event.lost) return;
						const latency = at - event.began;
						if (req.valid && latency <= deadline) this.good++;
						this.longest = Math.max(this.longest, latency);
						return;
					}
					if (event.leg === 1) return cross(event, app, store, at);
					if (event.leg === 2) {
						const start = this.lanes.reserve(store, at, req.work), end = start + req.work;
						this.engine.traffic.stay(event.request, store, at, start, end);
						return this.engine.schedule(end, { ...event, leg: 3 });
					}
					if (event.leg === 3) return cross(event, app, store, at, true);
					cross(event, input, app, at, true);
				},
			},
			seed,
			{ intervalMs: interval, durationMs: duration, linkLoss: schedule.linkLoss },
		);
		waves.forEach((at, i) => {
			for (let j = 0; j < count; j++) this.engine.schedule(at + j * spacing, { index: i * count + j });
		});
	}
}
