import type { ScenarioDef, RoutingRule } from '../types';
import { LOOPBACK_IP } from '../routing';

/**
 * The Moonberry Pi monolith: one server does everything.
 *
 * Eight endpoints, one per agent-prototype "button" (see
 * lib/agent-prototype/Frontend.ts). All persistence happens on the
 * embedded DataStore via the 127.0.0.1 loopback path. No separate
 * gateway, no external database — just a single box.
 */

const CLIENT_IP = '10.0.0.1';

/**
 * Eight request rules + two ack/response rules. Each request rule
 * targets the loopback IP so ServerNode.handleLoopback runs the store
 * op synchronously (single segment, no hibernation). The two trailing
 * rules turn the synthesized write_ack / query_response into the final
 * HTTP response back to the client.
 */
/**
 * Per-rule thread cap. With population scaling, traffic 30× spawns ~270
 * agents. Each agent has at most one in-flight request at a time, so the
 * worst-case fan-out per rule is the population. Set the cap well above
 * that so we don't bottleneck on the per-rule limit by default; the player
 * can dial it down via the popup to feel that bottleneck deliberately.
 */
const HIGH_THREAD_CAP = 512;

const serverRules: RoutingRule[] = [
	// ─── Auth ───
	{
		id: 'rule-register',
		match: { httpMethod: 'POST', endpoint: '/api/register', purpose: 'request' },
		action: { purpose: 'write', targetIp: LOOPBACK_IP, color: '#e5534b' },
		maxThreads: HIGH_THREAD_CAP,
	},
	{
		id: 'rule-login',
		match: { httpMethod: 'POST', endpoint: '/api/login', purpose: 'request' },
		action: { purpose: 'query', targetIp: LOOPBACK_IP, color: '#e16f24' },
		maxThreads: HIGH_THREAD_CAP,
	},
	// ─── Blogger ops (writes) ───
	{
		id: 'rule-claim-blogger',
		match: { httpMethod: 'POST', endpoint: '/api/blogger/claim', purpose: 'request' },
		action: { purpose: 'write', targetIp: LOOPBACK_IP, color: '#e5534b' },
		maxThreads: HIGH_THREAD_CAP,
	},
	{
		id: 'rule-publish-post',
		match: { httpMethod: 'POST', endpoint: '/api/posts', purpose: 'request' },
		action: { purpose: 'write', targetIp: LOOPBACK_IP, color: '#e5534b' },
		maxThreads: HIGH_THREAD_CAP,
	},
	// ─── Reads ───
	{
		id: 'rule-list-bloggers',
		match: { httpMethod: 'GET', endpoint: '/api/bloggers', purpose: 'request' },
		action: { purpose: 'query', targetIp: LOOPBACK_IP, color: '#2da44e' },
		maxThreads: HIGH_THREAD_CAP,
	},
	{
		id: 'rule-search',
		match: { httpMethod: 'GET', endpoint: '/api/search', purpose: 'request' },
		action: { purpose: 'query', targetIp: LOOPBACK_IP, color: '#0969da' },
		maxThreads: HIGH_THREAD_CAP,
	},
	{
		id: 'rule-fetch-feed',
		match: { httpMethod: 'GET', endpoint: '/api/feed', purpose: 'request' },
		action: { purpose: 'query', targetIp: LOOPBACK_IP, color: '#2da44e' },
		maxThreads: HIGH_THREAD_CAP,
	},
	{
		id: 'rule-fetch-post',
		match: { httpMethod: 'GET', endpoint: '/api/posts', purpose: 'request' },
		action: { purpose: 'query', targetIp: LOOPBACK_IP, color: '#2da44e' },
		maxThreads: HIGH_THREAD_CAP,
	},
	// ─── Loopback ack → response (shared) ───
	{
		id: 'rule-write-respond',
		match: { purpose: 'write_ack' },
		action: { purpose: 'response', targetIp: CLIENT_IP },
	},
	{
		id: 'rule-query-respond',
		match: { purpose: 'query_response' },
		action: { purpose: 'response', targetIp: CLIENT_IP },
	},
];

export const basicBlogScenario: ScenarioDef = {
	id: 'moonberry-pi',
	name: 'Moonberry Pi',
	description: 'A Moonberry Pi running your blog. One server does everything — the simplest possible setup.',
	agentDriven: true,
	nodes: [
		{ id: 'internet', type: 'internet', label: 'Internet', x: 200, y: 300, maxQueueSize: 9999 },
		{
			id: 'server', type: 'server', label: 'Moonberry Pi', x: 560, y: 300,
			// Big enough that 30× traffic (≈270 agents, each with ≤1 in-flight)
			// fits in the engine without spilling.
			maxQueueSize: 1024,
			routingRules: serverRules,
			// Big store + LRU so foundational records (user:*, blogger:*) stay
			// hot through reads. With FIFO and a small store, blogger records
			// were getting evicted as posts piled up, causing fetch_feed to
			// 404 on a known-good blogger_id.
			maxStoreBytes: 4096,
			evictionPolicy: 'lru',
			// Sized so the demo is sustainable at TRAFFIC × 30 out of the box.
			// Player can dial cpuSpeed down (or drop coreCount to 1) via the
			// popup to deliberately feel saturation as a teaching moment.
			cpuSpeed: 200,
			coreCount: 4,
			connectionMode: 'direct',
		},
	],
	edges: [
		{
			id: 'e-internet-server', from: 'internet', to: 'server',
			latency: 3600, fromAdapterSpeed: 9999, toAdapterSpeed: 256,
			fromAdapterIp: CLIENT_IP, toAdapterIp: '10.0.0.2',
			// "The internet" is effectively unbounded — bump its NIC buffer
			// well above the default 32 packets so saturation drops show up
			// at the constrained server NIC, not the user side.
			fromAdapterBufferMax: 4096,
			// Server-side recv buffer also needs to be generous at 30× — the
			// internet sends a flurry of packets at the server's NIC; default
			// (~32) overflows immediately.
			toAdapterBufferMax: 1024,
		},
	],
	requestTypes: [
		'register', 'login', 'claim_blogger_identity', 'publish_post',
		'list_bloggers', 'search', 'fetch_feed', 'fetch_post',
	],
	// Even split across the 8 endpoints when UserManager is the traffic source.
	// (The agent system will replace this in Phase D — agents pick their own
	// actions based on lifecycle, ignoring these weights.)
	userProfiles: [
		{
			id: 'casual',
			name: 'Casual user',
			count: 2,
			pattern: 'steady',
			requestInterval: 5000,
			requestWeights: {
				register: 0.05, login: 0.05, claim_blogger_identity: 0.02,
				publish_post: 0.03, list_bloggers: 0.10, search: 0.20,
				fetch_feed: 0.20, fetch_post: 0.35,
			},
			latencyTolerance: 20000,
			timeout: 30000,
		},
		{
			id: 'author',
			name: 'Author',
			count: 1,
			pattern: 'steady',
			requestInterval: 6000,
			requestWeights: {
				register: 0.05, login: 0.05, claim_blogger_identity: 0.05,
				publish_post: 0.45, list_bloggers: 0.05, search: 0.05,
				fetch_feed: 0.10, fetch_post: 0.20,
			},
			latencyTolerance: 15000,
			timeout: 30000,
		},
	],
	requestWeights: {
		register: 0.05, login: 0.05, claim_blogger_identity: 0.03,
		publish_post: 0.10, list_bloggers: 0.10, search: 0.15,
		fetch_feed: 0.20, fetch_post: 0.32,
	},
	defaultRps: 1,
	endpointMap: {
		register: { method: 'POST', endpoint: '/api/register' },
		login: { method: 'POST', endpoint: '/api/login' },
		claim_blogger_identity: { method: 'POST', endpoint: '/api/blogger/claim' },
		publish_post: { method: 'POST', endpoint: '/api/posts' },
		list_bloggers: { method: 'GET', endpoint: '/api/bloggers' },
		search: { method: 'GET', endpoint: '/api/search' },
		fetch_feed: { method: 'GET', endpoint: '/api/feed' },
		fetch_post: { method: 'GET', endpoint: '/api/posts' },
	},
};
