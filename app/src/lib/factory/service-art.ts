import type { StackArt } from '../technologies';

export const serviceArt = [
	'cache-bank',
	'log',
	'analytics',
	'search',
	'chat',
	'object-store',
	'worker',
	'vault',
	'kube-service',
	'pod',
	'virtual-db',
	'firewall',
	'dish',
	'terminal',
	'node-mount',
	'node-server',
	'node-cloud',
	'docker',
] as const;
export type ServiceArt = (typeof serviceArt)[number] | StackArt;
export type InstancePhase = 'ready' | 'starting' | 'draining' | 'failed' | 'offline';
