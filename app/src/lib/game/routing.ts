import type { PacketMeta, RoutingRule, EdgeDef } from './types';

/**
 * Loopback IP for the embedded DataStore.
 *
 * When a routing rule's action.targetIp matches this, the server performs
 * the DataStore op synchronously within the same compute tick, with no
 * external packet, no correlation ID, and no hibernation. See
 * docs/game/infrastructure.md §"Embedded DB (127.0.0.1) — no split".
 */
export const LOOPBACK_IP = '127.0.0.1';

export interface RouteTarget {
	edgeId: string;
	side: 'from' | 'to';
	direction: 'forward' | 'reverse';
}

export class RoutingEngine {
	private rules: RoutingRule[];

	constructor(rules: RoutingRule[]) {
		this.rules = rules;
	}

	/** Find the first matching rule. Returns null if no match. */
	match(meta: PacketMeta): RoutingRule | null {
		for (const rule of this.rules) {
			if (this.ruleMatches(rule, meta)) return rule;
		}
		return null;
	}

	/**
	 * Resolve a target IP to an edge and direction.
	 * Given a source node and a target IP, find which edge connects them
	 * and determine which direction to send the packet.
	 */
	static resolveTarget(sourceNodeId: string, targetIp: string, edges: EdgeDef[]): RouteTarget | null {
		for (const edge of edges) {
			// Target IP belongs to the "to" side — source must be "from"
			if (edge.from === sourceNodeId && edge.toAdapterIp === targetIp) {
				return { edgeId: edge.id, side: 'from', direction: 'forward' };
			}
			// Target IP belongs to the "from" side — source must be "to"
			if (edge.to === sourceNodeId && edge.fromAdapterIp === targetIp) {
				return { edgeId: edge.id, side: 'to', direction: 'reverse' };
			}
		}
		return null;
	}

	/** Update rules (for player editing) */
	setRules(rules: RoutingRule[]): void {
		this.rules = rules;
	}

	get ruleCount(): number {
		return this.rules.length;
	}

	/**
	 * Check if a single rule matches the given packet metadata.
	 * Undefined fields in rule.match are wildcards (match anything).
	 * All defined fields must match for the rule to apply.
	 */
	private ruleMatches(rule: RoutingRule, meta: PacketMeta): boolean {
		const m = rule.match;

		if (m.httpMethod !== undefined && m.httpMethod !== meta.httpMethod) return false;
		if (m.endpoint !== undefined && m.endpoint !== meta.endpoint) return false;
		if (m.purpose !== undefined && m.purpose !== meta.purpose) return false;

		return true;
	}
}
