import type { RequestSlip } from '../../game/resources/order';
import { messageHopMs } from '../../game/traffic';
import { traceCargo, type MachineCargo } from './module-cargo';
import { departure, type ReplayPace } from './replay-pace';
import type { Mark, OrderCard, Receipt, Socket } from './types';
export { cargoPosition } from './module-cargo';

type Input = NonNullable<Socket['module']>['input'] | 'filter' | 'router' | 'clone';
export const visibleSlips = 8;
interface FloorBay extends MachineCargo {
	phase: number;
	/** The CPU is free while its chamber waits for a remote read. */
	readerStage?: 'prep' | 'pack';
	/** Direct request slips, including the one being drawn into the reader.
	 * The newest slip stays on top as the feeder takes from the bottom. */
	inlet?: {
		count: number;
		columns: number[];
		arrived: number;
		feed?: { start: number; end: number };
		/** Overlapping arrivals can lift at different times on the same bed. */
		lifts?: { start: number; end: number }[];
	};
	/** Screen bounds of one motor stroke, across all its indicator phases. */
	motor?: { readonly start: number; readonly end: number };
	/** Recent handoff on the output jack, independent of the CPU's next job. */
	signal: number;
	queued: number;
	blocked: boolean;
	/** The dispatch port is closed. An Echo or return fault leaves it open. */
	interlock?: boolean;
	destinations: number[];
	stamp?: { loaded: boolean; part: number; destination?: number };
	/** A reply leaving this bay, independent of the next CPU reservation. */
	reply?: { echo: boolean; copy?: { key: number; version: number } };
}
export interface Bay extends FloorBay {
	lower?: FloorBay;
}
export function emptyBay(): FloorBay {
	return { phase: 0, signal: 0, queued: 0, parcels: [], stackLifts: [], blocked: false, destinations: [] };
}
export interface ReturnStroke {
	readonly start: number;
	readonly end: number;
	readonly column: number;
	readonly side?: 0 | 1;
}
interface Host {
	working?: boolean;
	/** For asynchronous readers, only actual CPU work engages the spindle. */
	readerPhase?: number;
	offline: boolean;
	refused: boolean;
	returning: boolean;
	returnPhase: number;
	/** Two optical windows on the ground floor show the outgoing copies. */
	returns?: readonly (ReturnStroke | undefined)[];
	/** Optical switch returning the observed reply. No worker or receipt printer. */
	relay?: { start: number; end: number; blocked: boolean };
	/** Fault contacts stay legible at the delivered receipt after the lift returns home. */
	blueprintRefused?: boolean;
	packageRefused?: boolean;
}
export interface ModuleFrame {
	readonly sockets: readonly Readonly<Bay>[];
	readonly hosts: readonly Readonly<Host>[];
}
interface Frame {
	sockets: Bay[];
	hosts: Host[];
}
type Draw = (frame: Frame, at: number) => void;
type Strokes = Map<number, { start: number; end: number }[]>;

function reserve(strokes: Strokes, i: number, start: number, end: number) {
	const spans = strokes.get(i) ?? [];
	spans.push({ start, end });
	strokes.set(i, spans);
}

// A second read of the same pocket can arrive before the first clears.
// Sweep once through overlapping observations. Independent SQL visits
// that meet at a boundary still get their own reset and stroke.
function sweep(strokes: Strokes, continuous: boolean, draw: (i: number, start: number, end: number) => void) {
	for (const [index, runs] of strokes) {
		runs.sort((a, b) => a.start - b.start);
		for (let i = 0; i < runs.length; i++) {
			const start = runs[i].start;
			let end = runs[i].end;
			while (i + 1 < runs.length && (continuous ? runs[i + 1].start <= end : runs[i + 1].start < end))
				end = Math.max(end, runs[++i].end);
			draw(index, start, end);
		}
	}
}

/** Compile the measured intervals once. CPU work, waits and maintenance can
 * overlap on the same machine, so a single "last event" is insufficient. */
export class ModuleTrace {
	private readonly frames: { at: number; frame: ModuleFrame }[] = [];
	private readonly inspections = new Map<Mark, { arrival: ModuleFrame; result: ModuleFrame }>();
	private readonly stages = new Map<Mark, number>();
	private readonly workers = new Map<RequestSlip, number>();
	private readonly rejected = new Map<RequestSlip, number>();
	private readonly stride: number;

	constructor(card: OrderCard, receipt: Receipt, pins: readonly number[], pace: ReplayPace) {
		const stride = (this.stride = card.sockets.length);
		const automatic = new Set<number>();
		const access = new Set<number>();
		const mounts = card.pads.map(() => new Map<Input, number[]>());
		const lower = new Set<number>();
		const fromPeer = new Set<number>();
		for (const [i, { pad, module, legacyPin }] of card.sockets.entries()) {
			if (!module) continue;
			if (module.input === 'stamp-cpu') automatic.add(pad);
			if (module.input === 'access-cpu') access.add(pad);
			// The installed tool, not its side, determines where to light a
			// stamp or show a dispatch. A vacant bay is never an empty-tray lane.
			const tool = module.tools?.[pins[i] ?? legacyPin ?? 0];
			const reply = card.sockets.findIndex((s) => s.patch?.peerPin === 2 && s.patch.from === i);
			const peer = card.sockets[reply]?.patch?.to;
			// Identical sources coalesce to one lookup on the returning bay.
			const duplicate =
				pins[reply] === 2 && peer !== undefined && tool === card.sockets[peer].module?.tools?.[pins[peer]];
			const connected = reply < 0 || (pins[reply] !== 1 && !duplicate);
			if (pins[reply] === 2 && peer !== undefined && tool && tool !== 'empty') fromPeer.add(peer);
			const input = connected && tool && tool !== 'empty' ? tool : module.input;
			const slots = mounts[pad].get(input) ?? [];
			slots.push(i);
			mounts[pad].set(input, slots);
		}
		// Each copy shares the physical mounts. Give its lanes independent
		// trace addresses so simultaneous work never overwrites the roof.
		for (const [i, s] of card.sockets.entries()) {
			if (!s.floorScale || !pins[i]) continue;
			const row = mounts[s.pad].get('cpu');
			if (!row) continue;
			for (const bay of row) lower.add(bay);
			row.push(...row.map((bay) => bay + stride));
		}
		const lane = (f: Frame, i: number) => i < stride ? f.sockets[i] : f.sockets[i - stride].lower!;
		const slot = (pad: number, input: Input, index = 0) => mounts[pad].get(input)?.[index] ?? -1;
		const edges: { at: number; draw: Draw; on: boolean }[] = [];
		const readers: Strokes = new Map();
		const intakes = new Map<number, { at: number; end: number; staggered: boolean }>();
		const operations: Strokes = new Map();
		function hold(start: number, end: number, draw: Draw) {
			if (end <= start) return;
			edges.push({ at: start, draw, on: true }, { at: end, draw, on: false });
		}
		function stroke(i: number, start: number, end: number, screen = false) {
			if (i < 0) return;
			const step = (end - start) / 5;
			const time = (t: number) => (screen ? pace.simulatedAt(t) : t);
			const motor = screen ? { start, end } : { start: pace.screenAt(start), end: pace.screenAt(end) };
			for (let phase = 1; phase <= 5; phase++) {
				hold(time(start + (phase - 1) * step), time(phase === 5 ? end : start + phase * step), (f) => {
					const host = f.hosts[card.sockets[i % stride].pad];
					if (host.readerPhase === undefined) host.working = true;
					const bay = lane(f, i);
					bay.phase = phase;
					bay.motor = motor;
				});
			}
		}
		// The printer follows the measured return leg. It is not a CPU
		// reservation and can run while either worker starts another order.
		function print(host: number, mark: Mark) {
			const start = departure(mark);
			const step = (mark.at - start) / 5;
			for (let phase = 1; phase <= 5; phase++) {
				hold(start + (phase - 1) * step, phase === 5 ? mark.at : start + phase * step, (f) => {
					f.hosts[host].returning = true;
					f.hosts[host].returnPhase = phase;
				});
			}
		}
		// Failure lamps linger for inspection. They never extend a reservation.
		const clear = (at: number) => pace.simulatedAt(pace.screenAt(at) + 480);
		// Light the actual output lead after a local handoff. Its glow decays
		// in replay time, never delaying service on the receiving CPU.
		function signal(i: number, at: number, finish?: number) {
			const start = pace.screenAt(at);
			// A local stamp must cross completely before the Router emits its
			// outbound call. Independent lab CPUs keep their usual 400 ms glow.
			const end = finish === undefined ? start + 400 : Math.min(start + 400, pace.screenAt(finish));
			const step = (end - start) / 5;
			for (let n = 0; n < 5; n++) {
				const until = pace.simulatedAt(start + step * (n + 1));
				hold(n ? pace.simulatedAt(start + step * n) : at, Math.min(until, finish ?? Infinity), (f) => {
					lane(f, i).signal = n + 1;
				});
			}
		}
		traceCargo(
			receipt,
			pace,
			slot,
			(i) => !pins[i],
			(i, start, end, paint) => hold(pace.simulatedAt(start), pace.simulatedAt(end), (f) => paint(lane(f, i))),
			(i, start, end, action) => {
				if (action === 'stroke') return stroke(i, start, end, true);
				const at = pace.simulatedAt(start);
				const until = pace.simulatedAt(end);
				if (action === 'pass') return signal(i, at, until);
				// Blocking a request is a valid Filter decision. Only this
				// chamber lights up, and only while it holds the refusal.
				hold(at, until, (f) => {
					lane(f, i).blocked = true;
				});
			},
		);
		for (const m of receipt.marks) {
			const { pad, at, until, request, routeTo } = m;
			if (m.from !== undefined && request && m.slip && mounts[m.from].has('blueprint')) {
				const via = m.from;
				const start = departure(m);
				const relay = { start: pace.screenAt(start), end: pace.screenAt(at), blocked: m.stage === 'Blocked' };
				hold(start, at, (f) => {
					const host = f.hosts[via];
					// The shared beam still lifts for other crews.
					if (!host.relay || host.relay.blocked) host.relay = relay;
				});
				// Only a known refusal trips a contact. A later inspection of
				// the contents at the dock cannot retroactively block the return.
				if (relay.blocked)
					hold(start, clear(at), (f) => {
						if (request.object === 'Blueprint') f.hosts[via].blueprintRefused = true;
						if (request.object === 'Package') f.hosts[via].packageRefused = true;
					});
			}
			if (m.readerWork) {
				for (const { source, phase, arrive, start, end } of m.readerWork) {
					const i = slot(pad, source);
					if (i < 0) continue;
					hold(arrive, start, (f) => lane(f, i).queued++);
					// Only the receiving end gets a new slip. Downstream work
					// already has its tray riding across the shared joint,
					// even if an empty selector hands it off immediately.
					const intake = phase === 'prep' && !fromPeer.has(i);
					if (intake) {
						const arrived = pace.screenAt(arrive);
						const prev = intakes.get(i);
						const group = prev && prev.end > arrive ? prev : { at: arrive, end, staggered: false };
						group.staggered ||= group.at !== arrive;
						group.end = Math.max(group.end, end);
						intakes.set(i, group);
						const lift = { start: arrived, end: pace.screenAt(end) };
						hold(arrive, end, (f) => {
							const bay = lane(f, i);
							const inlet = (bay.inlet ??= { count: 0, columns: [], arrived });
							const j = inlet.count++ % visibleSlips;
							inlet.columns[j] = m.key % 3;
							if (group.staggered) (inlet.lifts ??= [])[j] = lift;
						});
					}
					if (start > receipt.duration) continue;
					const feed = intake ? { start: pace.screenAt(start), end: pace.screenAt(end) } : undefined;
					hold(start, end, (f) => {
						const bay = lane(f, i);
						bay.readerStage = phase;
						if (bay.inlet && feed) bay.inlet.feed = feed;
					});
					reserve(readers, pad, start, end);
				}
			}
			const fault = m.routeFault;
			if (m.op === 'drop' && fault?.kind === 'unwired' && fault.output !== undefined) {
				const output = fault.output;
				hold(at, clear(at), (f) => {
					f.sockets[output].interlock = f.sockets[output].blocked = true;
				});
			}
			// Drive the local return lead from the actual outgoing message.
			// Parsing an empty request, echoing it and failing to reach a store
			// all look alike at admission. None provides a kit to put on a tray.
			if (m.from !== undefined && m.from !== pad && request && m.slip && slot(m.from, 'return') >= 0) {
				const read = request.operation === 'Read';
				const i = slot(m.from, read ? 'empty' : 'loaded');
				if (i >= 0 && (m.op === 'reply' || m.op === 'drop')) {
					const start = departure(m);
					const returned = read && m.order?.actual[0];
					const reply = {
						echo: m.routeFault?.kind === 'echo',
						copy: returned ? { key: m.key % 3, version: returned.revision } : undefined,
					};
					hold(start, at, (f) => {
						f.sockets[i].reply = reply;
					});
				}
			}
			if (m.op === 'off' && until !== undefined) {
				hold(at, until, (f) => {
					f.hosts[pad].offline = true;
				});
			} else if (m.handoff && !m.handoff.full) {
				const i = slot(pad, m.handoff.source);
				if (i >= 0) signal(i, at, m.handoff.by);
			} else if (m.readVia && m.op !== 'wait' && m.from !== undefined) {
				// One query can serve both sources. During a Redis hit only
				// Clone still needs the DB. Signal both again at the final merge.
				const host = m.from;
				const reply = m.op === 'reply';
				for (const source of ['filter', 'clone'] as const) {
					if (m.readVia !== 'both' && m.readVia !== source) continue;
					const i = slot(host, source);
					if (i < 0) continue;
					if (reply) signal(i, departure(m), at);
					else if (until !== undefined) {
						reserve(operations, i, at, until);
						if (m.stage === 'Processing' && until === receipt.duration) {
							// Hold the last pose on the closing frame, never extend SQL time.
							const motor = { start: pace.screenAt(at), end: pace.screenAt(until) };
							hold(until, Infinity, (f) => {
								const bay = lane(f, i);
								bay.phase = 5;
								bay.motor = motor;
							});
						}
					}
				}
				if (reply) print(host, m);
			} else if (m.cpu !== undefined && until !== undefined) {
				const i = slot(pad, 'cpu', m.cpu);
				if (i < 0) continue;
				this.stages.set(m, i);
				if (request) {
					const previous = this.workers.get(request);
					if (previous !== undefined && previous !== i) signal(previous, at, until);
					this.workers.set(request, i);
				}
				if (m.stage === 'Queued') {
					// Count immediately, but the same box cannot sit in the stack
					// and on the local lead at the same time.
					hold(at, until, (f) => {
						lane(f, i).queued++;
					});
				}
				if (m.stage === 'Processing') stroke(i, at, until);
			} else if (m.stage === 'Incoming' && request) {
				if (m.op === 'drop') {
					this.rejected.set(request, pad);
					const source = this.workers.get(request);
					if (source !== undefined)
						hold(at, clear(at + 2 * messageHopMs), (f) => {
							lane(f, source).blocked = true;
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
						const bay = f.sockets[i];
						bay.destinations.push(routeTo);
						// A burst travels as one stack of request slips. No
						// local work is added to the existing outgoing hop.
						if (bay.parcels.length < 4) bay.parcels.push(m.key % 3);
					});
				}
			} else if (
				m.from !== undefined &&
				access.has(m.from) &&
				(m.op === 'reply' || m.op === 'drop') &&
				(m.stage === 'Result' || m.stage === 'Refused')
			) {
				print(m.from, m);
			} else if (m.op === 'reply' && m.from !== undefined && m.stage === 'Result') {
				const source = m.from;
				const worker = request && this.workers.get(request);
				if (worker !== undefined) signal(worker, departure(m));
				print(source, m);
			} else if (m.routeVia && until !== undefined) {
				// A new Filter stroke can overlap the preceding Router stroke.
				// Only measured CPU intervals drive motors on either side.
				const matcher = slot(pad, 'filter');
				const router = slot(pad, 'router');
				if (matcher < 0) continue;
				const first = m.localWork?.[0];
				const next = m.localWork?.[1];
				// The selected address remains legible until its call reaches
				// storage. This is not extra time on the Filter CPU.
				if (m.routeStamp !== undefined) {
					const stamp = { loaded: m.op === 'write', part: m.routeStamp };
					const sent = { ...stamp, destination: routeTo };
					// The next tray can be in the Filter while the previous
					// dispatch is still lit. Keep each stamp with its own call.
					const dispatch = next?.start ?? until;
					hold(at, until + messageHopMs, (f, now) => {
						f.sockets[matcher].stamp = now < dispatch ? stamp : sent;
					});
				}
				stroke(matcher, first?.start ?? at, first?.end ?? until);
				if (first && next && m.routeVia === 'filter-router' && router >= 0 && routeTo !== undefined) {
					signal(matcher, first.end, next.end);
					hold(first.end, next.start, (f) => {
						f.sockets[router].queued++;
					});
					stroke(router, next.start, next.end);
					signal(router, next.end);
					hold(next.start, next.end + messageHopMs, (f) => {
						f.sockets[router].destinations.push(routeTo);
					});
				} else {
					hold(until, clear(until), (f) => {
						f.sockets[matcher].blocked = true;
					});
				}
			} else if ((m.op === 'write' || m.op === 'read') && until !== undefined) {
				stroke(slot(pad, m.op === 'write' ? 'loaded' : 'empty'), at, until);
			} else if (m.op === 'reply' && m.from !== undefined && automatic.has(m.from)) {
				print(m.from, m);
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
		// One spindle per host. Consecutive reservations keep it moving
		// through a burst. Never stretch the motion across a storage wait.
		sweep(operations, false, stroke);
		sweep(readers, true, (pad, start, end) => {
			for (let step = 0; step < 5; step++) {
				hold(start + ((end - start) * step) / 5, start + ((end - start) * (step + 1)) / 5, (f) => {
					f.hosts[pad].working = true;
					f.hosts[pad].readerPhase = step + 1;
				});
			}
		});
		const active = new Set<Draw>();
		const snapshot = (at: number) => {
			const frame: Frame = {
				sockets: card.sockets.map((_, i) => {
					const bay: Bay = emptyBay();
					if (lower.has(i)) bay.lower = emptyBay();
					return bay;
				}),
				hosts: mounts.map((pad, i) => ({
					working: pad.size ? false : undefined,
					readerPhase: readers.has(i) ? 0 : undefined,
					offline: false,
					refused: false,
					returning: false,
					returnPhase: 0,
				})),
			};
			for (const draw of active) draw(frame, at);
			this.frames.push({ at, frame });
		};
		snapshot(-Infinity);
		edges.sort((a, b) => a.at - b.at);
		for (const [i, { at, draw, on }] of edges.entries()) {
			if (on) active.add(draw);
			else active.delete(draw);
			if (edges[i + 1]?.at !== at) snapshot(at);
		}
		// A late delivery can coincide with an unrelated tray entering the
		// Filter. Inspect the selected tray's stamp without moving the clock
		// or borrowing another call's service interval.
		for (const mark of receipt.marks) {
			const fault = mark.routeFault;
			if (!fault) continue;
			const filter = slot(fault.pad, 'filter');
			// A skipped reader is identified by its role, so the same receipt
			// still locates it when the chain is mounted on the opposite side.
			const output = fault.kind === 'skipped' && fault.source ? slot(fault.pad, fault.source) : fault.output;
			const stamp =
				mark.routeStamp === undefined
					? undefined
					: {
							loaded: mark.request?.operation !== 'Read',
							part: mark.routeStamp,
							destination: fault.destination,
						};
			const inspect = (at: number) => {
				const frame = this.at(at);
				const sockets = frame.sockets.map((bay, i) => {
					const lamp = output === undefined ? bay.blocked : i === output;
					if (mark.op === 'drop' && lamp && fault.kind === 'unwired' && i === output)
						return { ...bay, blocked: true, interlock: true };
					if (i === filter) return { ...bay, stamp, blocked: lamp };
					return bay.blocked === lamp ? bay : { ...bay, blocked: lamp };
				});
				return { ...frame, sockets };
			};
			this.inspections.set(mark, { arrival: inspect(mark.at), result: inspect(receipt.duration) });
		}
	}

	at(now: number, selected?: Mark): ModuleFrame {
		if (selected?.routeFault) {
			const inspection = this.inspections.get(selected);
			if (inspection) return now === selected.at ? inspection.arrival : inspection.result;
		}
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
	private address(mark?: Mark) {
		if (mark?.cpu !== undefined) return this.stages.get(mark);
		if (mark?.request && (mark.slip || mark.stage === 'Result')) return this.workers.get(mark.request);
	}

	worker(mark?: Mark) {
		const i = this.address(mark);
		return i !== undefined ? i % this.stride : undefined;
	}

	isLower(mark?: Mark) {
		const i = this.address(mark);
		return i !== undefined && i >= this.stride;
	}

	rejectedAt(mark: Mark) {
		return mark.request && this.rejected.get(mark.request);
	}
}
