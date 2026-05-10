import type { Packet } from './types';

/**
 * Capacity declares HOW an entity converts work into time.
 *
 * Two parameterisations of speed coexist by design:
 *
 * - `compute` entities own a vHz pool that is **shared** across all
 *   packets currently visiting them. Time per packet = `cost / (vHz / N)`,
 *   where N is the visitor count, capped per-tick by `coreCount`.
 *   This is the "indirect" parameterisation — the entity declares work
 *   in cycles and the host capacity converts it to wall time.
 *
 * - `link` entities own a `linkSpeed` that is **private** per visitor —
 *   never shared. Time per packet = `cost / linkSpeed`. Constant for that
 *   link regardless of how many packets are on it. This is the "direct"
 *   parameterisation: the link declares its own speed.
 *
 * - `passive` entities don't accumulate visitors or burn cycles. They
 *   exist for backpressure / admission control only (queue buffers,
 *   adapter buffers).
 *
 * Both paths end up specifying a speed, just in different ways. Time
 * always emerges from `cost / capacity` — never from a pre-set ms field
 * (see memory: feedback_component_owned_timing).
 */
export type Capacity =
	| { kind: 'compute'; vHz: number; coreCount?: number }
	| { kind: 'link'; linkSpeed: number }
	| { kind: 'passive' };

/**
 * Every visual entity has a sim peer that exposes a `Capacity` plus a
 * `costFor(packet)` returning cycles of work imposed on a visiting
 * packet. Cost may be a constant or depend on the packet's op-type
 * (e.g. SQLite `costFor` returns more cycles for write than read).
 *
 * See memory: feedback_universal_sim_peer.
 */
export interface SimEntity {
	readonly id: string;
	readonly capacity: Capacity;
	costFor(packet: Packet): number;
}
