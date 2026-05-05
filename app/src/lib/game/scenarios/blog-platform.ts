import type { ScenarioDef, RoutingRule } from '../types';

// ─── Routing Rules ───

const firewallRules: RoutingRule[] = [
	{ id: 'fw-1', match: { purpose: 'request' }, action: { purpose: 'request', targetIp: '10.0.1.20' } },
	{ id: 'fw-2', match: { purpose: 'response' }, action: { purpose: 'response', targetIp: '203.0.113.2' } },
];

const loadBalancerRules: RoutingRule[] = [
	{ id: 'lb-1', match: { purpose: 'request' }, action: { purpose: 'request', targetIp: '10.0.2.1' } },
	{ id: 'lb-2', match: { purpose: 'response' }, action: { purpose: 'response', targetIp: '10.0.1.2' } },
];

const apiGatewayRules: RoutingRule[] = [
	// Upload post → Blog Service 1
	{ id: 'gw-1', match: { httpMethod: 'POST', endpoint: '/api/posts', purpose: 'request' },
		action: { purpose: 'request', targetIp: '10.0.2.10', color: '#e16f24' } },
	// Read blog → Blog Service 2
	{ id: 'gw-2', match: { httpMethod: 'GET', endpoint: '/api/posts/:id', purpose: 'request' },
		action: { purpose: 'request', targetIp: '10.0.2.11', color: '#2da44e' } },
	// Login → User Service 1
	{ id: 'gw-3', match: { httpMethod: 'POST', endpoint: '/api/auth/login', purpose: 'request' },
		action: { purpose: 'request', targetIp: '10.0.2.20', color: '#0969da' } },
	// Search → Search Service
	{ id: 'gw-4', match: { httpMethod: 'GET', endpoint: '/api/search', purpose: 'request' },
		action: { purpose: 'request', targetIp: '10.0.2.30', color: '#e5534b' } },
	// Feed → Blog Service 1
	{ id: 'gw-5', match: { httpMethod: 'GET', endpoint: '/api/feed', purpose: 'request' },
		action: { purpose: 'request', targetIp: '10.0.2.10', color: '#e16f24' } },
	// All responses back to LB
	{ id: 'gw-6', match: { purpose: 'response' },
		action: { purpose: 'response', targetIp: '10.0.1.21' } },
];

// Blog Service 1: handles uploads + feed
const blogService1Rules: RoutingRule[] = [
	// Upload → write to NoSQL shard 1
	{ id: 'bs1-1', match: { httpMethod: 'POST', endpoint: '/api/posts', purpose: 'request' },
		action: { purpose: 'write', targetIp: '10.0.4.12', color: '#e16f24' } },
	// Feed → query cache
	{ id: 'bs1-2', match: { httpMethod: 'GET', endpoint: '/api/feed', purpose: 'request' },
		action: { purpose: 'query', targetIp: '10.0.3.10', color: '#e16f24' } },
	// Write ack → respond to gateway (queue notification is fire-and-forget, handled separately later)
	{ id: 'bs1-3', match: { purpose: 'write_ack' },
		action: { purpose: 'response', targetIp: '10.0.2.2' } },
	// Query response (from cache/DB) → respond to gateway
	{ id: 'bs1-4', match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: '10.0.2.2' } },
];

// Blog Service 2: handles reads
const blogService2Rules: RoutingRule[] = [
	// Read → query cache
	{ id: 'bs2-1', match: { httpMethod: 'GET', endpoint: '/api/posts/:id', purpose: 'request' },
		action: { purpose: 'query', targetIp: '10.0.3.11', color: '#2da44e' } },
	// Cache/DB response → respond
	{ id: 'bs2-2', match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: '10.0.2.3' } },
];

// User Service 1: handles login
const userService1Rules: RoutingRule[] = [
	// Login → query SQL replica
	{ id: 'us1-1', match: { httpMethod: 'POST', endpoint: '/api/auth/login', purpose: 'request' },
		action: { purpose: 'query', targetIp: '10.0.4.30', color: '#0969da' } },
	// Response → back to gateway
	{ id: 'us1-2', match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: '10.0.2.4' } },
];

// User Service 2: overflow instance (same rules, different IPs)
const userService2Rules: RoutingRule[] = [
	{ id: 'us2-1', match: { httpMethod: 'POST', endpoint: '/api/auth/login', purpose: 'request' },
		action: { purpose: 'query', targetIp: '10.0.4.31', color: '#0969da' } },
	{ id: 'us2-2', match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: '10.0.2.5' } },
];

// Search Service
const searchServiceRules: RoutingRule[] = [
	// Search → query SQL replica (slow JOIN path)
	{ id: 'ss-1', match: { httpMethod: 'GET', endpoint: '/api/search', purpose: 'request' },
		action: { purpose: 'query', targetIp: '10.0.4.32', color: '#e5534b' } },
	{ id: 'ss-2', match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: '10.0.2.6' } },
];

// ─── Scenario ───

export const blogPlatformScenario: ScenarioDef = {
	id: 'blog-platform',
	name: 'Social Blog Platform',
	description: 'Microservice architecture with load balancing, caching, sharding, message queues, and search.',

	nodes: [
		// Tier 0: External
		{ id: 'internet', type: 'internet', label: 'Internet', x: 80, y: 400, maxQueueSize: 9999 },

		// Tier 1: Edge / Boundary
		{ id: 'cdn', type: 'cdn', label: 'CDN', x: 240, y: 160, maxQueueSize: 16 },
		{ id: 'firewall', type: 'firewall', label: 'Firewall', x: 240, y: 400, maxQueueSize: 32,
			routingRules: firewallRules },

		// Tier 2: Distribution
		{ id: 'loadbalancer', type: 'loadbalancer', label: 'Load Balancer', x: 400, y: 400, maxQueueSize: 24,
			routingRules: loadBalancerRules },

		// Tier 3: API Gateway
		{ id: 'api-gateway', type: 'gateway', label: 'API Gateway', x: 580, y: 400, maxQueueSize: 20,
			routingRules: apiGatewayRules },

		// Tier 4: Microservices
		{ id: 'blog-service-1', type: 'server', label: 'Blog Svc 1', x: 760, y: 200, maxQueueSize: 10,
			routingRules: blogService1Rules, cpuSpeed: 50, connectionMode: 'pool-async',
			connectionPools: { 'nosql-shard-1': 5, 'redis-cache': 5 } },
		{ id: 'blog-service-2', type: 'server', label: 'Blog Svc 2', x: 760, y: 340, maxQueueSize: 10,
			routingRules: blogService2Rules, cpuSpeed: 50, connectionMode: 'pool-async',
			connectionPools: { 'redis-cache': 5 } },
		{ id: 'user-service-1', type: 'server', label: 'User Svc 1', x: 760, y: 480, maxQueueSize: 10,
			routingRules: userService1Rules, cpuSpeed: 50, connectionMode: 'pool-sync',
			connectionPools: { 'sql-replica': 5 } },
		{ id: 'user-service-2', type: 'server', label: 'User Svc 2', x: 760, y: 620, maxQueueSize: 10,
			routingRules: userService2Rules, cpuSpeed: 50, connectionMode: 'pool-sync',
			connectionPools: { 'sql-replica': 5 } },
		{ id: 'search-service', type: 'server', label: 'Search Svc', x: 760, y: 760, maxQueueSize: 8,
			routingRules: searchServiceRules, cpuSpeed: 50, connectionMode: 'pool-sync',
			connectionPools: { 'sql-replica': 3 } },

		// Tier 5: Middleware
		{ id: 'redis-cache', type: 'cache', label: 'Redis Cache', x: 960, y: 200, maxQueueSize: 16, maxStoreBytes: 64 },
		{ id: 'message-queue', type: 'queue', label: 'Message Queue', x: 960, y: 620, maxQueueSize: 32 },

		// Tier 6: Data stores & Workers
		{ id: 'nosql-shard-1', type: 'database', label: 'NoSQL Shard 1', x: 1160, y: 100, maxQueueSize: 8, maxStoreBytes: 256, maxConnections: 12, cpuThreads: 4 },
		{ id: 'nosql-shard-2', type: 'database', label: 'NoSQL Shard 2', x: 1160, y: 240, maxQueueSize: 8, maxStoreBytes: 256, maxConnections: 12, cpuThreads: 4 },
		{ id: 'sql-primary', type: 'database', label: 'SQL Primary', x: 1160, y: 380, maxQueueSize: 8, maxStoreBytes: 256, maxConnections: 10, cpuThreads: 2 },
		{ id: 'sql-replica', type: 'database', label: 'SQL Replica', x: 1160, y: 520, maxQueueSize: 8, maxStoreBytes: 256, maxConnections: 10, cpuThreads: 2 },
		{ id: 'notif-worker', type: 'worker', label: 'Notif Worker', x: 1160, y: 660, maxQueueSize: 6 },
		{ id: 'search-index', type: 'database', label: 'Search Index', x: 1160, y: 800, maxQueueSize: 8, maxStoreBytes: 256, maxConnections: 8, cpuThreads: 2 },
	],

	edges: [
		// ── Internet to Edge ──
		{ id: 'e-inet-cdn', from: 'internet', to: 'cdn', linkType: 'cdn-edge',
			fromAdapterSpeed: 9999, toAdapterSpeed: 256,
			fromAdapterIp: '203.0.113.1', toAdapterIp: '10.0.1.10' },
		{ id: 'e-inet-fw', from: 'internet', to: 'firewall', linkType: 'internet',
			fromAdapterSpeed: 9999, toAdapterSpeed: 256,
			fromAdapterIp: '203.0.113.2', toAdapterIp: '10.0.1.1' },

		// ── Firewall to LB ──
		{ id: 'e-fw-lb', from: 'firewall', to: 'loadbalancer', linkType: 'lan',
			fromAdapterSpeed: 256, toAdapterSpeed: 256,
			fromAdapterIp: '10.0.1.2', toAdapterIp: '10.0.1.20' },

		// ── LB to API Gateway ──
		{ id: 'e-lb-apigw', from: 'loadbalancer', to: 'api-gateway', linkType: 'lan',
			fromAdapterSpeed: 256, toAdapterSpeed: 128,
			fromAdapterIp: '10.0.1.21', toAdapterIp: '10.0.2.1' },

		// ── API Gateway to Microservices ──
		{ id: 'e-apigw-blog1', from: 'api-gateway', to: 'blog-service-1', linkType: 'lan',
			fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.2', toAdapterIp: '10.0.2.10' },
		{ id: 'e-apigw-blog2', from: 'api-gateway', to: 'blog-service-2', linkType: 'lan',
			fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.3', toAdapterIp: '10.0.2.11' },
		{ id: 'e-apigw-user1', from: 'api-gateway', to: 'user-service-1', linkType: 'lan',
			fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.4', toAdapterIp: '10.0.2.20' },
		{ id: 'e-apigw-user2', from: 'api-gateway', to: 'user-service-2', linkType: 'lan',
			fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.5', toAdapterIp: '10.0.2.21' },
		{ id: 'e-apigw-search', from: 'api-gateway', to: 'search-service', linkType: 'lan',
			fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.6', toAdapterIp: '10.0.2.30' },

		// ── Blog Services to Cache ──
		{ id: 'e-blog1-cache', from: 'blog-service-1', to: 'redis-cache', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 128,
			fromAdapterIp: '10.0.2.12', toAdapterIp: '10.0.3.10' },
		{ id: 'e-blog2-cache', from: 'blog-service-2', to: 'redis-cache', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 128,
			fromAdapterIp: '10.0.2.13', toAdapterIp: '10.0.3.11' },

		// ── Blog Service 1 direct to NoSQL (write path bypasses cache) ──
		{ id: 'e-blog1-nosql1', from: 'blog-service-1', to: 'nosql-shard-1', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.14', toAdapterIp: '10.0.4.12' },

		// ── Cache to NoSQL (miss path) ──
		{ id: 'e-cache-nosql1', from: 'redis-cache', to: 'nosql-shard-1', linkType: 'lan',
			fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.3.12', toAdapterIp: '10.0.4.10' },
		{ id: 'e-cache-nosql2', from: 'redis-cache', to: 'nosql-shard-2', linkType: 'lan',
			fromAdapterSpeed: 128, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.3.13', toAdapterIp: '10.0.4.11' },

		// ── User Services to SQL ──
		{ id: 'e-user1-sqlreplica', from: 'user-service-1', to: 'sql-replica', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.24', toAdapterIp: '10.0.4.30' },
		{ id: 'e-user2-sqlreplica', from: 'user-service-2', to: 'sql-replica', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.25', toAdapterIp: '10.0.4.31' },

		// ── Search Service to SQL Replica (slow JOIN path) ──
		{ id: 'e-search-sqlreplica', from: 'search-service', to: 'sql-replica', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.33', toAdapterIp: '10.0.4.32' },

		// ── Blog Services to Message Queue (async notifications) ──
		{ id: 'e-blog1-queue', from: 'blog-service-1', to: 'message-queue', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 128,
			fromAdapterIp: '10.0.2.18', toAdapterIp: '10.0.3.50' },

		// ── Message Queue to Worker ──
		{ id: 'e-queue-worker', from: 'message-queue', to: 'notif-worker', linkType: 'lan',
			fromAdapterSpeed: 128, toAdapterSpeed: 32,
			fromAdapterIp: '10.0.3.52', toAdapterIp: '10.0.4.50' },

		// ── SQL Replication ──
		{ id: 'e-sql-replication', from: 'sql-primary', to: 'sql-replica', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.4.22', toAdapterIp: '10.0.4.33' },

		// ── Search Service to Search Index ──
		{ id: 'e-search-searchindex', from: 'search-service', to: 'search-index', linkType: 'lan',
			fromAdapterSpeed: 64, toAdapterSpeed: 64,
			fromAdapterIp: '10.0.2.34', toAdapterIp: '10.0.3.40' },
	],

	requestTypes: ['upload_post', 'read_blog', 'user_login', 'search_blogs', 'view_feed'],
	userProfiles: [
		{
			id: 'casual-browser',
			name: 'Casual Browser',
			count: 3,
			pattern: 'steady',
			requestInterval: 2000,
			requestWeights: { read_blog: 0.5, view_feed: 0.4, search_blogs: 0.1 },
			latencyTolerance: 15000,
			timeout: 30000,
		},
		{
			id: 'active-blogger',
			name: 'Active Blogger',
			count: 1,
			pattern: 'burst',
			burstSize: 3,
			burstCooldown: 10000,
			requestWeights: { upload_post: 0.6, read_blog: 0.2, view_feed: 0.2 },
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
		{
			id: 'power-searcher',
			name: 'Power Searcher',
			count: 1,
			pattern: 'burst',
			burstSize: 5,
			burstCooldown: 6000,
			requestWeights: { search_blogs: 0.7, read_blog: 0.3 },
			latencyTolerance: 8000,
			timeout: 20000,
		},
		{
			id: 'new-user',
			name: 'New User',
			count: 1,
			pattern: 'idle',
			requestInterval: 8000,
			requestWeights: { user_login: 0.4, view_feed: 0.4, read_blog: 0.2 },
			latencyTolerance: 20000,
			timeout: 30000,
			sequences: [
				{
					name: 'Login then browse',
					totalLatencyTolerance: 25000,
					steps: [
						{
							name: 'Login',
							action: { requestType: 'user_login' },
							delayAfter: 1000,
							latencyTolerance: 10000,
						},
						{
							name: 'Browse feed',
							action: { requestType: 'view_feed' },
							latencyTolerance: 15000,
						},
					],
				},
			],
		},
	],
	requestWeights: {
		upload_post: 0.15,
		read_blog: 0.35,
		user_login: 0.10,
		search_blogs: 0.15,
		view_feed: 0.25,
	},
	defaultRps: 2,
	endpointMap: {
		upload_post: { method: 'POST', endpoint: '/api/posts' },
		read_blog: { method: 'GET', endpoint: '/api/posts/:id' },
		user_login: { method: 'POST', endpoint: '/api/auth/login' },
		search_blogs: { method: 'GET', endpoint: '/api/search' },
		view_feed: { method: 'GET', endpoint: '/api/feed' },
	},
};
