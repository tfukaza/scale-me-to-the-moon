import type { NodeDef } from '../types';
import { GameNode } from './base';
import { InternetNode } from './internet';
import { GatewayNode } from './gateway';
import { ServerNode } from './server';
import { DatabaseNode } from './database';
import { CacheNode } from './cache';
import { QueueMsgNode } from './queue-node';
import { WorkerNode } from './worker';
import { CDNNode } from './cdn';
import { FirewallNode } from './firewall';
import { LoadBalancerNode } from './loadbalancer';

export { GameNode, type EmitResult } from './base';
export { InternetNode } from './internet';
export { GatewayNode } from './gateway';
export { ServerNode } from './server';
export { DatabaseNode } from './database';
export { CacheNode } from './cache';
export { QueueMsgNode } from './queue-node';
export { WorkerNode } from './worker';
export { CDNNode } from './cdn';
export { FirewallNode } from './firewall';
export { LoadBalancerNode } from './loadbalancer';

/** Create the appropriate GameNode subclass for a given node definition. */
export function createNode(def: NodeDef): GameNode {
	switch (def.type) {
		case 'internet':
			return new InternetNode(def);
		case 'gateway':
			return new GatewayNode(def);
		case 'server':
			return new ServerNode(def);
		case 'database':
			return new DatabaseNode(def);
		case 'cache':
			return new CacheNode(def);
		case 'queue':
			return new QueueMsgNode(def);
		case 'worker':
			return new WorkerNode(def);
		case 'cdn':
			return new CDNNode(def);
		case 'firewall':
			return new FirewallNode(def);
		case 'loadbalancer':
			return new LoadBalancerNode(def);
		default:
			throw new Error(`Unknown node type: ${(def as NodeDef).type}`);
	}
}
