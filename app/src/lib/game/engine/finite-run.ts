import type { Phase } from '../world';
import { Engine } from './engine';
import type { LinkLoss } from './link-loss';
import type { Packet } from '../traffic';

type Action = (at: number) => void;

/** One-shot applications can schedule closures on the normal engine. The
 * queue, phases, ids and random streams all belong to that engine. */
export class FiniteRun {
	readonly engine: Engine<{ run: Action }>;
	private horizon = 0;

	constructor(seed: number, private readonly cutoffMs?: number, linkLoss?: readonly LinkLoss[]) {
		this.engine = new Engine<{ run: Action }>({
			open() {},
			close() {},
			handle(at, event) { event.run(at); },
		}, seed, { linkLoss });
	}

	/** A finite model with its own journal can use the same delivery decision. */
	arrival(from: string, to: string, due: number, arrive: Action, lost: Action) {
		const dropped = this.engine.linkLoss.drops(from, to);
		this.schedule(due, dropped ? lost : arrive);
	}

	/** An admitted crossing either reaches its receiver or leaves it untouched. */
	cross(packet: Packet, from: string, to: string, at: number, due: number, arrive: Action, lost?: Action, reply = false) {
		const { traffic } = this.engine;
		const cable = from + '>' + to;
		if (reply) traffic.countReply(cable);
		else traffic.count(cable);
		traffic.leg(packet, from, to, at, due, reply);
		this.arrival(reply ? to : from, reply ? from : to, due,
			time => { traffic.end(packet.id, time, false); arrive(time); },
			time => { traffic.end(packet.id, time, true); lost?.(time); });
	}

	/** An observation can extend an open-ended trace without scheduling work. */
	include(at: number) {
		this.horizon = Math.max(this.horizon, at);
	}

	readonly schedule = (at: number, run: Action, phase?: Phase) => {
		if (this.cutoffMs !== undefined && at > this.cutoffMs) return;
		this.include(at);
		this.engine.schedule(at, { run }, phase);
	};

	finish(minimumMs = 0) {
		// Engine.advanceTo stops before deliveries at the boundary. Include
		// the final millisecond, but never admit work beyond a fixed cutoff.
		if (this.cutoffMs !== undefined) {
			this.engine.advanceTo(this.cutoffMs + 1);
			return;
		}
		// A delivery may have scheduled more work or extended a trace.
		do {
			this.engine.advanceTo(Math.max(minimumMs, this.horizon + 1));
		} while (this.engine.now <= this.horizon);
	}
}
