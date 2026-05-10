import type { ScenarioDef, RoutingRule } from '../types';
import { LOOPBACK_IP } from '../routing';
// pipelineCenterY no longer needed — port placement uses a proxy
// through the inner shared adapter (Phase 5.3).

// Server containerSize. Height was tuned (Phase 3) to accommodate the
// 8-pipeline stack at 1:1 — fitWorld no longer scales it down. The
// boundary adapter sits on the left edge aligned with the pipeline
// midpoint; the loopback adapter + SQLite DB sit below.
const SERVER_SIZE = { width: 1080, height: 1300 };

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
 * Per-rule thread cap. Tuned so that 1× traffic comfortably stays under the
 * cap (~9 agents, peaks ~2 active per rule) but a few × beyond starts hitting
 * caps on hot endpoints. The whole demo is a "tight Pi" — comfortable at 1×
 * with ~40% headroom, falls over by ~2-3×.
 */
const HIGH_THREAD_CAP = 8;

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
		{
			id: 'internet', type: 'internet', label: 'Internet',
			// Big enough to hold the agent grid + 8 frontend buttons + Beziers
			// inside, with internal scroll handling 30× population.
			x: 400, y: 350, maxQueueSize: 9999,
			containerSize: { width: 720, height: 460 },
		},
		{
			id: 'server', type: 'server', label: 'Moonberry Pi',
			// Wide enough for an 8-pipeline stack with extract-fields fanout.
			// Tall enough for 8 stacked rows of pipeline (upper portion) PLUS
			// the embedded SQLite database in the lower portion of the box.
			x: 1440, y: 430,
			containerSize: SERVER_SIZE,
			// Boundary 10.0.0.2 NIC sits on the LEFT edge aligned with the
			// pipeline area's vertical center, so the wire from internet
			// terminates AT the boundary adapter circle (not the box center).
			ports: {
				// Phase 5.3: proxy through to the shared inbound adapter inside
				// the pipelines slot. The wire from internet terminates AT the
				// inner adapter directly — eliminating the boundary-stub
				// Connection that used to bridge the two coord systems.
				'in@10.0.0.2': {
					kind: 'proxy',
					through: '__shared__adapter-in.outside',
				},
			},
			// Tight queue: at saturation (CPU ≥ 100%), surplus arrivals fill
			// this within a couple of seconds, then `compute_full` drops fire
			// visibly.
			maxQueueSize: 16,
			routingRules: serverRules,
			// "Tight Pi" — total capacity = cores × cpuSpeed = 30 vHz.
			// Each loopback request costs ~7 vHz (parse 4 + store 1 + respond 2).
			// At 1× traffic ≈ 2.4 req/s × 7 = ~17 vHz → ~57% util (40% margin).
			// At 2-3× traffic the system saturates and starts shedding load.
			cpuSpeed: 15,
			coreCount: 2,
			connectionMode: 'direct',
			// Storage is no longer embedded synchronously — the SQLite is its
			// own DatabaseNode reachable via the e-server-db edge. ServerNode
			// uses the canonical external-DB code path, with very low edge
			// latency simulating same-device IPC.
		},
		{
			// Embedded SQLite — modeled as a real database node connected to
			// the Moonberry Pi via a low-latency loopback edge. Conceptually
			// identical to inter-device DB access (same simulation code),
			// just with parameters tuned for "same machine" (latency ≈ 0,
			// bandwidth effectively unlimited). Visually placed inside the
			// Moonberry Pi container; the e-server-db wire is rendered as
			// an internal "loopback ethernet" line.
			id: 'pi-db', type: 'database', label: 'SQLite',
			// y positioned so the DB sits BELOW the in-container loopback
			// adapter (~world y 922 with the 1300-tall server) and inside
			// the server's bottom edge (world y 1080).
			x: 1440, y: 1010, maxQueueSize: 32,
			maxStoreBytes: 4096,
			evictionPolicy: 'lru',
			// Database vHz pool — independent of the server's CPU.
			// Combined with the per-op cycle costs in DATABASE_OP_CYCLES
			// this gives ~800ms write / ~400ms read at the default
			// dbSpeed of 10. Bumping this here so SQLite isn't quite
			// as slow as the legacy fixed-range default; the
			// write-vs-read asymmetry is the visible behavior change.
			dbSpeed: 12,
		},
	],
	edges: [
		{
			id: 'e-internet-server', from: 'internet', to: 'server',
			linkType: 'internet', fromAdapterSpeed: 9999, toAdapterSpeed: 9999,
			fromAdapterIp: CLIENT_IP, toAdapterIp: '10.0.0.2',
			toPortId: 'in@10.0.0.2',
			// "The internet" is effectively unbounded — bump its NIC buffer
			// well above the default 32 packets so saturation drops show up
			// at the constrained server, not the user side.
			fromAdapterBufferMax: 4096,
			// Tight server-side buffer so once the CPU can't keep up, the
			// queue + NIC fill within seconds and `adapter_drop`/`admit_drop`
			// fires visibly.
			toAdapterBufferMax: 64,
		},
		{
			// Server ↔ SQLite loopback edge — same simulation mechanism as any
			// inter-device DB edge, but the `loopback` link type carries a
			// negligible propagation delay (no real cable on a single machine)
			// and adapter speed is set effectively unlimited. Adapter IPs are
			// both 127.0.0.1 to reflect the loopback semantics.
			id: 'e-server-db', from: 'server', to: 'pi-db',
			linkType: 'loopback', fromAdapterSpeed: 99999, toAdapterSpeed: 99999,
			fromAdapterIp: LOOPBACK_IP, toAdapterIp: LOOPBACK_IP,
			fromAdapterBufferMax: 1024,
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
