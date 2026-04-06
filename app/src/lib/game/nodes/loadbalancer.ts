import type { Packet, NodeDef, EdgeDef } from '../types';
import { RoutingEngine } from '../routing';
import { GameNode, type EmitResult } from './base';

/**
 * Load balancer node — distributes traffic across backend servers.
 *
 * Behavior is identical to GatewayNode:
 *   - With routing rules: uses RoutingEngine to match and resolve targets.
 *   - Without rules: passthrough (requests forward, responses reverse).
 */
export class LoadBalancerNode extends GameNode {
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
