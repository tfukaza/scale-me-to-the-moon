import type { Packet } from './types';
import type { SimEntity, Capacity } from './sim-entity';

/**
 * The kind of physical link between two adapters. Each kind seeds the link's
 * own propagation-delay range — the time a signal takes to traverse the cable
 * (essentially distance / signal speed). Bandwidth is the Adapter's job; this
 * class contributes the second half of wire physics.
 *
 * - loopback : same machine, basically instant
 * - lan      : same datacenter, sub-ms RTT in real life
 * - wan      : cross-region inside a private network
 * - cdn-edge : geographically close edge node, between LAN and WAN
 * - internet : public internet RTT, the slow one
 */
export type LinkType = 'loopback' | 'lan' | 'wan' | 'cdn-edge' | 'internet';

interface PropagationProfile {
	/** Game-time ms for a signal to traverse the cable end-to-end. */
	propagationMs: number;
}

/**
 * Per-LinkType physical profile. Treat these as physics constants tied to the
 * cable kind, not as configurable latency. Game-time ms (display = ÷100). The
 * Link class owns these — neither scenarios nor any other caller may override.
 */
const PROPAGATION_BY_TYPE: Record<LinkType, PropagationProfile> = {
	loopback: { propagationMs: 5 },        // <0.05ms display: same-machine, no real cable
	lan: { propagationMs: 100 },           // 1ms display: same-DC fiber
	wan: { propagationMs: 1000 },          // 10ms display: cross-region
	'cdn-edge': { propagationMs: 600 },    // 6ms display: geographically near edge
	internet: { propagationMs: 1750 },     // 17.5ms display: public internet (game-tuned 2× faster than physics)
};

/**
 * Read-only accessor for a link type's propagation delay (game-time ms).
 * For UI/display use only — the Link class is still the runtime authority.
 * This is exposed as a function so renderers and tooltips don't have to
 * allocate a Link instance just to show "LAN ≈ 1ms display" in a label.
 */
export function propagationMsFor(linkType: LinkType): number {
	return PROPAGATION_BY_TYPE[linkType].propagationMs;
}

/**
 * The physical cable between two adapters. Mirrors `Adapter` (which models the
 * NIC at each end) — together they make up the wire. A Link's only output is a
 * propagation delay; total transit time emerges from `Adapter` serialization
 * (bandwidth) plus this propagation, plus receive-side serialization.
 *
 * Latency is NEVER configured here directly. The link declares its kind; the
 * propagation delay falls out of the kind. See docs (later) for the rationale.
 */
export class Link implements SimEntity {
	readonly type: LinkType;
	private readonly profile: PropagationProfile;

	constructor(type: LinkType) {
		this.type = type;
		this.profile = PROPAGATION_BY_TYPE[type];
	}

	/**
	 * Game-time ms a packet of this size takes to *propagate* along this link
	 * (independent of bandwidth — that's the Adapter's contribution). Currently
	 * size-independent; signature takes the packet so future link kinds with
	 * size-sensitive behavior (e.g. fragmenting links) can opt in without an
	 * API break.
	 */
	propagationDelayFor(_packet: Packet): number {
		return this.profile.propagationMs;
	}

	// ─── SimEntity ───
	//
	// Network links join the universal pattern: capacity declares
	// `linkSpeed = 1000 / propagationMs` (cycles/sec), cost is a unit
	// per packet, so `time = cost / linkSpeed = propagationMs / 1000s`.
	// Same shape as the intra-server pipeline links — every link in
	// the codebase now exposes capacity + costFor uniformly. Two
	// packets on the same wire propagate in identical time
	// (no sharing), exactly as the user requires for any link.

	get id(): string {
		return `link:${this.type}`;
	}
	get capacity(): Capacity {
		return { kind: 'link', linkSpeed: 1000 / this.profile.propagationMs };
	}
	costFor(_packet: Packet): number {
		return 1;
	}
}
