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
	id: 'intermediate-blog',
	name: 'Intermediate Blog',
	description: 'Blog with a gateway, server, and database. Learn routing and connection pooling.',
	nodes: [
		{ id: 'internet', type: 'internet', label: 'Internet', x: 100, y: 300, maxQueueSize: 9999 },
		{ id: 'gateway', type: 'gateway', label: 'Gateway', x: 360, y: 300, maxQueueSize: 20 },
		{
			id: 'server', type: 'server', label: 'Server', x: 600, y: 300, maxQueueSize: 10,
			routingRules: serverRules,
			connectionPools: { 'database': 5 },
		},
		{ id: 'database', type: 'database', label: 'Database', x: 860, y: 300, maxQueueSize: 8, maxStoreBytes: 256, maxConnections: 10, cpuThreads: 4 },
	],
	edges: [
		{
			id: 'e-internet-gateway', from: 'internet', to: 'gateway',
			linkType: 'internet', fromAdapterSpeed: 9999, toAdapterSpeed: 128,
			fromAdapterIp: '10.0.0.1', toAdapterIp: '10.0.0.2',
		},
		{
			id: 'e-gateway-server', from: 'gateway', to: 'server',
			linkType: 'lan', fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.1.1', toAdapterIp: '10.0.1.2',
		},
		{
			id: 'e-server-database', from: 'server', to: 'database',
			linkType: 'lan', fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.1', toAdapterIp: '10.0.2.2',
		},
	],
	requestTypes: ['upload_post', 'read_blog'],
	userProfiles: [
		{
			id: 'casual-reader',
			name: 'Casual Reader',
			count: 2,
			pattern: 'steady',
			requestInterval: 3000,
			requestWeights: { upload_post: 0.1, read_blog: 0.9 },
			latencyTolerance: 15000,
			timeout: 30000,
		},
		{
			id: 'blogger',
			name: 'Blogger',
			count: 1,
			pattern: 'burst',
			burstSize: 3,
			burstCooldown: 8000,
			requestWeights: { upload_post: 0.7, read_blog: 0.3 },
			latencyTolerance: 10000,
			timeout: 30000,
			sequences: [
				{
					name: 'Post then verify',
					totalLatencyTolerance: 12000,
					steps: [
						{
							name: 'Upload blog post',
							action: { requestType: 'upload_post', dataSize: [4, 8] },
							delayAfter: 500,
							latencyTolerance: 8000,
						},
						{
							name: 'Verify post is readable',
							action: { requestType: 'read_blog' },
							readAfterWrite: true,
							latencyTolerance: 5000,
						},
					],
				},
			],
		},
	],
	requestWeights: { upload_post: 0.5, read_blog: 0.5 },
	defaultRps: 1,
	endpointMap: {
		upload_post: { method: 'POST', endpoint: '/api/blog/upload' },
		read_blog: { method: 'GET', endpoint: '/api/blog/read' },
	},
};
