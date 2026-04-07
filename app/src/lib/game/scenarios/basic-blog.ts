import type { ScenarioDef, RoutingRule } from '../types';

/**
 * The Moonberry Pi monolith: one server does everything.
 * Receives requests from the internet, processes them internally
 * (embedded database), and sends responses back. No separate
 * gateway, no external database — just a single box.
 */

const serverRules: RoutingRule[] = [
	{
		id: 'rule-1',
		match: { httpMethod: 'POST', endpoint: '/api/blog/upload', purpose: 'request' },
		action: { purpose: 'response', targetIp: '10.0.0.1', color: '#e5534b' },
	},
	{
		id: 'rule-2',
		match: { httpMethod: 'GET', endpoint: '/api/blog/read', purpose: 'request' },
		action: { purpose: 'response', targetIp: '10.0.0.1', color: '#2da44e' },
	},
];

export const basicBlogScenario: ScenarioDef = {
	id: 'moonberry-pi',
	name: 'Moonberry Pi',
	description: 'A Moonberry Pi running your blog. One server does everything — the simplest possible setup.',
	nodes: [
		{ id: 'internet', type: 'internet', label: 'Internet', x: 200, y: 300, maxQueueSize: 9999 },
		{
			id: 'server', type: 'server', label: 'Moonberry Pi', x: 560, y: 300, maxQueueSize: 6,
			routingRules: serverRules,
			maxStoreBytes: 64,
			cpuSpeed: 20, connectionMode: 'direct',
		},
	],
	edges: [
		{
			id: 'e-internet-server', from: 'internet', to: 'server',
			latency: 3600, fromAdapterSpeed: 9999, toAdapterSpeed: 32,
			fromAdapterIp: '10.0.0.1', toAdapterIp: '10.0.0.2',
		},
	],
	requestTypes: ['upload_post', 'read_blog'],
	userProfiles: [
		{
			id: 'reader',
			name: 'Reader',
			count: 2,
			pattern: 'steady',
			requestInterval: 4000,
			requestWeights: { upload_post: 0.1, read_blog: 0.9 },
			latencyTolerance: 20000,
			timeout: 30000,
		},
		{
			id: 'author',
			name: 'Author',
			count: 1,
			pattern: 'steady',
			requestInterval: 6000,
			requestWeights: { upload_post: 0.8, read_blog: 0.2 },
			latencyTolerance: 15000,
			timeout: 30000,
		},
	],
	requestWeights: { upload_post: 0.3, read_blog: 0.7 },
	defaultRps: 1,
	endpointMap: {
		upload_post: { method: 'POST', endpoint: '/api/blog/upload' },
		read_blog: { method: 'GET', endpoint: '/api/blog/read' },
	},
};
