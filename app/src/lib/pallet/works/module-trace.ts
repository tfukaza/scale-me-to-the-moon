import type { RequestSlip } from '../../game/resources/order';
import { messageHopMs } from '../../game/traffic';
import { departure, type ReplayPace } from './replay-pace';
import type { Mark, OrderCard, Receipt, Socket } from './types';

type Input = NonNullable<Socket['module']>['input'];
interface Bay {
	phase: number;
	/** Recent handoff on the output jack, independent of the CPU's next job. */
	signal: number;
	queued: number;
	parcels: number[];
	blocked: boolean;
	destinations: number[];
	stamp?: { loaded: boolean; part: number };
}
interface Host {
	working?: boolean;
	offline: boolean;
	refused: boolean;
	returning: boolean;
}
export interface ModuleFrame {
	readonly sockets: readonly Readonly<Bay>[];
	readonly hosts: readonly Readonly<Host>[];
}
interface Frame {
	sockets: Bay[];
	hosts: Host[];
}
type Draw = (frame: Frame) => void;

/** Compile the measured intervals once. CPU work, waits and maintenance can
 * overlap on the same machine, so a single "last event" is insufficient. */
export class ModuleTrace {
	private readonly frames: { at: number; frame: ModuleFrame }[] = [];
	private readonly stages = new Map<Mark, number>();
	private readonly workers = new Map<RequestSlip, number>();
	private readonly rejected = new Map<RequestSlip, number>();

	constructor(card: OrderCard, receipt: Receipt, pins: readonly number[], pace: ReplayPace) {
		const mounts = card.pads.map(() => new Map<Input, number[]>());
		for (const [i, { pad, module }] of card.sockets.entries()) {
			if (!module) continue;
			const slots = mounts[pad].get(module.input) ?? [];
			slots.push(i);
			mounts[pad].set(module.input, slots);
		}
		const slot = (pad: number, input: Input, index = 0) => mounts[pad].get(input)?.[index] ?? -1;
		const edges: { at: number; draw: Draw; on: boolean }[] = [];
		function hold(start: number, end: number, draw: Draw) {
			if (end <= start) return;
			edges.push({ at: start, draw, on: true }, { at: end, draw, on: false });
		}
		function stroke(i: number, start: number, end: number) {
			if (i < 0) return;
			const step = (end - start) / 5;
			for (let phase = 1; phase <= 5; phase++) {
				hold(start + (phase - 1) * step, phase === 5 ? end : start + phase * step, (f) => {
					f.hosts[card.sockets[i].pad].working = true;
					f.sockets[i].phase = phase;
				});
			}
		}
		// Failure lamps linger for inspection. They never extend a reservation.
		const clear = (at: number) => pace.simulatedAt(pace.screenAt(at) + 480);
		// Light the actual output lead after a local handoff. Its glow decays
		// in replay time, never delaying service on the receiving CPU.
		function signal(i: number, at: number) {
			const start = pace.screenAt(at);
			for (let n = 0; n < 5; n++) {
				hold(n ? pace.simulatedAt(start + 80 * n) : at, pace.simulatedAt(start + 80 * (n + 1)), (f) => {
					f.sockets[i].signal = n + 1;
				});
			}
		}
		for (const m of receipt.marks) {
			const { pad, at, until, request, routeTo } = m;
			if (m.op === 'off' && until !== undefined) {
				hold(at, until, (f) => {
					f.hosts[pad].offline = true;
				});
			} else if (m.cpu !== undefined && until !== undefined) {
				const i = slot(pad, 'cpu', m.cpu);
				if (i < 0) continue;
				this.stages.set(m, i);
				if (request) {
					const previous = this.workers.get(request);
					if (previous !== undefined && previous !== i) signal(previous, at);
					this.workers.set(request, i);
				}
				if (m.stage === 'Queued')
					hold(at, until, (f) => {
						const bay = f.sockets[i];
						bay.queued++;
						if (bay.parcels.length < 3) bay.parcels.push(m.key % 3);
					});
				if (m.stage === 'Processing') stroke(i, at, until);
			} else if (m.stage === 'Incoming' && request) {
				if (m.op === 'drop') {
					this.rejected.set(request, pad);
					const source = this.workers.get(request);
					if (source !== undefined)
						hold(at, clear(at + 2 * messageHopMs), (f) => {
							f.sockets[source].blocked = true;
						});
					hold(at, clear(at + 2 * messageHopMs), (f) => {
						f.hosts[pad].refused = true;
					});
					continue;
				}
				if (request.object === 'Receipt') continue;
				const i = slot(pad, request.object === 'Blueprint' ? 'blueprint' : 'package');
				if (i < 0) continue;
				if (routeTo === undefined) {
					this.rejected.set(request, pad);
					hold(at, clear(at + messageHopMs), (f) => {
						f.sockets[i].blocked = true;
					});
				} else {
					stroke(i, at, at + messageHopMs);
					hold(at, at + messageHopMs, (f) => {
						f.sockets[i].destinations.push(routeTo);
					});
				}
			} else if (m.op === 'reply' && m.from !== undefined && m.stage === 'Result') {
				const source = m.from;
				const worker = request && this.workers.get(request);
				if (worker !== undefined) signal(worker, departure(m));
				hold(departure(m), at, (f) => {
					f.hosts[source].returning = true;
				});
			} else if (m.routeVia && routeTo !== undefined && until !== undefined) {
				// Both local operations share the original app reservation. The
				// outgoing fiber starts at its measured end in either layout.
				const matcher = slot(pad, 'matcher');
				const router = slot(pad, 'router');
				if (matcher < 0) continue;
				// The selected address remains legible until its call reaches
				// storage. This is not extra time on the Filter CPU.
				if (m.routeStamp !== undefined) {
					const stamp = { loaded: m.op === 'write', part: m.routeStamp };
					hold(at, until + messageHopMs, (f) => {
						f.sockets[matcher].stamp = stamp;
					});
				}
				if (m.routeVia === 'filter-router' && router >= 0) {
					const handoff = (at + until) / 2;
					stroke(matcher, at, handoff);
					signal(matcher, handoff);
					stroke(router, handoff, until);
					signal(router, until);
					hold(handoff, until + messageHopMs, (f) => {
						f.sockets[router].destinations.push(routeTo);
					});
				} else {
					stroke(matcher, at, until);
					hold(until, clear(until), (f) => {
						f.sockets[matcher].blocked = true;
					});
				}
			} else if ((m.op === 'write' || m.op === 'read') && until !== undefined) {
				stroke(slot(pad, m.op === 'write' ? 'loaded' : 'empty'), at, until);
			} else if (m.op === 'reply') {
				const i = slot(pad, 'return');
				if (i < 0) continue;
				if (pins[i]) stroke(i, at, at + messageHopMs);
				else
					hold(at, clear(at), (f) => {
						f.sockets[i].blocked = true;
					});
			}
		}
		const active = new Set<Draw>();
		const snapshot = (at: number) => {
			const frame: Frame = {
				sockets: card.sockets.map(() => ({
					phase: 0,
					signal: 0,
					queued: 0,
					parcels: [],
					blocked: false,
					destinations: [],
				})),
				hosts: mounts.map((pad) => ({
					working: pad.size ? false : undefined,
					offline: false,
					refused: false,
					returning: false,
				})),
			};
			for (const draw of active) draw(frame);
			this.frames.push({ at, frame });
		};
		snapshot(-Infinity);
		edges.sort((a, b) => a.at - b.at);
		for (const [i, { at, draw, on }] of edges.entries()) {
			if (on) active.add(draw);
			else active.delete(draw);
			if (edges[i + 1]?.at !== at) snapshot(at);
		}
	}

	at(now: number) {
		let lo = 0,
			hi = this.frames.length;
		while (lo + 1 < hi) {
			const mid = (lo + hi) >>> 1;
			if (this.frames[mid].at <= now) lo = mid;
			else hi = mid;
		}
		return this.frames[lo].frame;
	}

	/** Concurrent calls can share an address, arrival time and finish time.
	 * Follow the request object carried through reservation and delivery. */
	worker(mark?: Mark) {
		if (mark?.cpu !== undefined) return this.stages.get(mark);
		if (mark?.request && (mark.slip || mark.stage === 'Result')) return this.workers.get(mark.request);
	}

	rejectedAt(mark: Mark) {
		return mark.request && this.rejected.get(mark.request);
	}
}
