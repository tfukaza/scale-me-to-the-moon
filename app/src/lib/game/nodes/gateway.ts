import type { Packet, NodeDef, EdgeDef } from '../types';
import { RoutingEngine } from '../routing';
import { GameNode, type EmitResult } from './base';

/**
 * Gateway node — routes traffic between the external boundary and internal services.
 *
 * If routing rules are configured, uses the RoutingEngine to match and resolve targets.
 * Otherwise, acts as a simple passthrough:
 *   - Requests are forwarded on the first outgoing edge (edge.from === nodeId).
 *   - Responses are sent back on an incoming edge (edge.to === nodeId) that is
 *     NOT the edge the packet arrived on.
 */
export class GatewayNode extends GameNode {
	private router: RoutingEngine | null;

	constructor(def: NodeDef) {
		super(def);
		this.router = def.routingRules?.length
			? new RoutingEngine(def.routingRules)
			: null;
	}

	onPacketProcessed(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		if (this.router) {
			return this.applyRules(packet, edges);
		}
		return this.passthrough(packet, edges);
	}

	private applyRules(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const rule = this.router!.match(packet.meta);
		if (!rule) {
			this.drop();
			return [];
		}

		const target = RoutingEngine.resolveTarget(this.def.id, rule.action.targetIp, edges);
		if (!target) {
			this.drop();
			return [];
		}

		const newMeta = { ...packet.meta, purpose: rule.action.purpose, color: rule.action.color };
		if (rule.action.purpose === 'response') {
			newMeta.httpStatus = 200;
		}

		return [{ edgeId: target.edgeId, direction: target.direction, meta: newMeta }];
	}

	private passthrough(packet: Packet, edges: EdgeDef[]): EmitResult[] {
		const meta = packet.meta;

		if (meta.purpose === 'request') {
			const outEdge = this.findOutgoingEdge(edges);
			if (outEdge) {
				return [this.emitForward(outEdge, { ...meta })];
			}
		} else if (meta.purpose === 'response') {
			const returnEdge = this.findReturnEdge(edges, meta.sourceEdgeId);
			if (returnEdge) {
				return [this.emitBack(returnEdge, { ...meta })];
			}
		} else {
			this.drop();
		}

		return [];
	}
}
