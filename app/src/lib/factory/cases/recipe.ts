import { library } from '../components';
import type { PartBehaviour } from '../components/component';
/**
 * What an input is wired to: a fixed number, a design control (`$key`), the age of an event in seconds
 * (`clock.event`), the public requests (`traffic`), another part's output (`part.port`) or, on an input that
 * takes held work, the part that holds it (`part`).
 */
export type Signal = number | string;
export type Installation = {
	[K in keyof typeof library]: {
		kind: K;
		id: string;
		/** What the floor calls the part's machine when no monitor of the part names it. */
		label?: string;
		inputs: Record<(typeof library)[K]['inputs'][number], Signal>;
	};
}[keyof typeof library];
export interface PromiseMeter {
	label: string;
	goal: number;
	served: string;
	offered: string;
	counter?: string;
	/**
	 * The promise is kept by the end of the run: each second counts what was served in it. Without this, the
	 * promise is kept on arrival: each second counts the requests that set out in it and were served.
	 */
	settleByClose?: boolean;
	/** Longest permitted complete interruption after the first incident begins. */
	maxBlackoutSeconds?: number;
}
export interface Recipe {
	readonly linkLoss?: readonly import('../../game/engine/link-loss').LinkLoss[];
	forecast?: { duration: number; onset: [number, number] };
	traffic: { base: number; peak: number; surge: [number, number] };
	/** Offsets from the seeded forecast onset, in simulated seconds. */
	events: Record<string, number>;
	parts: Installation[];
	promises: PromiseMeter[];
	gauges?: { label: string; signal: string }[];
}

/** Where a stream of requests goes: the first taker goes on with each request, the others get one of their own. */
interface Outlet {
	readonly takers: Installed[];
	/** Parts that watch the requests pass. */
	readonly taps: Installed[];
}
interface Installed extends Outlet {
	readonly id: string;
	readonly index: number;
	readonly behaviour: PartBehaviour<string, string>;
	/** The output that counts the requests the part passes on, as `part.port`. */
	readonly out?: string;
	/** The parts that take the work this one holds, in the order the recipe lists them. */
	readonly crew: Installed[];
	/** Requests start at this part: it sends its own and takes none. */
	readonly starts: boolean;
}
