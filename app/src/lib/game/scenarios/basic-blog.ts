import type { ScenarioDef, RoutingRule } from '../types';

const serverRules: RoutingRule[] = [
	{
		id: 'rule-1',
		match: { httpMethod: 'POST', endpoint: '/api/blog/upload', purpose: 'request' },
		action: { purpose: 'write', targetIp: '10.0.2.2', color: '#e5534b' },
	},
	{
		id: 'rule-2',
		match: { httpMethod: 'GET', endpoint: '/api/blog/read', purpose: 'request' },
		action: { purpose: 'query', targetIp: '10.0.2.2', color: '#2da44e' },
	},
	{
		id: 'rule-3',
		match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: '10.0.1.1' },
	},
	{
		id: 'rule-4',
		match: { purpose: 'write_ack' },
		action: { purpose: 'response', targetIp: '10.0.1.1' },
	},
];

export const basicBlogScenario: ScenarioDef = {
	id: 'basic-blog',
	name: 'Basic Blog',
	description: 'Simple blog with one server and one database. The starting point.',
	nodes: [
		{ id: 'internet', type: 'internet', label: 'Internet', x: 100, y: 300, maxQueueSize: 9999 },
		{ id: 'gateway', type: 'gateway', label: 'Gateway', x: 350, y: 300, maxQueueSize: 20 },
		{
			id: 'server', type: 'server', label: 'Server', x: 600, y: 300, maxQueueSize: 10,
			routingRules: serverRules,
		},
		{ id: 'database', type: 'database', label: 'Database', x: 850, y: 300, maxQueueSize: 8, maxStoreBytes: 256 },
	],
	edges: [
		{
			id: 'e-internet-gateway', from: 'internet', to: 'gateway',
			latency: 2400, fromAdapterSpeed: 9999, toAdapterSpeed: 128,
			fromAdapterIp: '10.0.0.1', toAdapterIp: '10.0.0.2',
		},
		{
			id: 'e-gateway-server', from: 'gateway', to: 'server',
			latency: 500, fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.1.1', toAdapterIp: '10.0.1.2',
		},
		{
			id: 'e-server-database', from: 'server', to: 'database',
			latency: 500, fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.1', toAdapterIp: '10.0.2.2',
		},
	],
	requestTypes: ['upload_post', 'read_blog'],
	users: ['Alice', 'Bob', 'Charlie'],
	requestWeights: { upload_post: 0.5, read_blog: 0.5 },
	defaultRps: 1,
	endpointMap: {
		upload_post: { method: 'POST', endpoint: '/api/blog/upload' },
		read_blog: { method: 'GET', endpoint: '/api/blog/read' },
	},
};
