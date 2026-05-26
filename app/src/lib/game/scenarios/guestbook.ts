import type { ScenarioDef, RoutingRule } from '../types';
import { LOOPBACK_IP } from '../routing';

/**
 * The Guestbook — the simplest possible dynamic backend.
 *
 * One web server with an embedded database. Two endpoints:
 *   - POST /api/sign     → leave a message      (a WRITE,  red)
 *   - GET  /api/entries  → read all messages    (a READ,   green)
 *
 * Only two nodes are on the canvas: the Internet (where visitors live)
 * and the Server (which does everything — parse, store, respond). There
 * is no gateway, no load balancer, no separate database box. The "database"
 * is embedded: each request routes to the loopback IP (127.0.0.1), so
 * ServerNode runs the store op synchronously inside the same machine
 * (see ServerNode.applyLoopbackStoreOp). No second node, no DB edge.
 *
 * This is deliberately the leanest scenario in the game — the goal is to
 * watch ONE packet travel the wire, enter the queue, burn CPU, and come
 * back, without a screen full of nodes to reason about.
 *
 * Traffic is UserManager-driven (not agent-driven): a couple of steady
 * "visitors" who mostly read, plus one "signer" who mostly writes.
 *
 * Internally we reuse the legacy `upload_post` / `read_blog` request types
 * (they already carry sensible packet sizes — an 8-byte write payload, an
 * 8-byte read response). These keys are never shown to the player; the
 * visible labels come from the endpoints below.
 */

const CLIENT_IP = '10.0.0.1';

const serverRules: RoutingRule[] = [
	// Sign the guestbook → embedded write (loopback).
	{
		id: 'rule-sign',
		match: { httpMethod: 'POST', endpoint: '/api/sign', purpose: 'request' },
		action: { purpose: 'write', targetIp: LOOPBACK_IP, color: '#e5534b' },
	},
	// Read the guestbook → embedded query (loopback).
	{
		id: 'rule-read',
		match: { httpMethod: 'GET', endpoint: '/api/entries', purpose: 'request' },
		action: { purpose: 'query', targetIp: LOOPBACK_IP, color: '#2da44e' },
	},
	// Embedded store op done → turn the ack/result into the HTTP response.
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

export const guestbookScenario: ScenarioDef = {
	id: 'guestbook',
	name: 'Guestbook',
	description:
		'One web server with an embedded database. Two endpoints — sign the guestbook and read it. The simplest dynamic backend there is.',
	nodes: [
		{
			id: 'internet', type: 'internet', label: 'Internet',
			x: 400, y: 360, maxQueueSize: 9999,
			// `internet` is a container node — it must carry a containerSize or
			// the renderer crashes. Default footprint is plenty for a few users.
			containerSize: { width: 720, height: 460 },
		},
		{
			id: 'server', type: 'server', label: 'Web Server',
			x: 1320, y: 400,
			// `server` is a container node. Sized for the two-pipeline stack
			// (POST /api/sign, GET /api/entries) plus the bottom-reserved
			// embedded-SQLite/loopback strip — far smaller than the 8-pipeline
			// Moonberry Pi box.
			containerSize: { width: 880, height: 520 },
			// Tight queue so it visibly fills (green → yellow → red) once the
			// CPU can't keep up, then drops fire.
			maxQueueSize: 8,
			routingRules: serverRules,
			// Embedded database: small enough that a stream of writes visibly
			// climbs toward the cap. Reused entries don't grow it, so a
			// read-heavy load never fills it — only signing does.
			maxStoreBytes: 64,
			evictionPolicy: 'fifo',
			// Single core, modest speed. Each loopback request costs ~7 vHz
			// (parse 4 + store 1 + respond 2) → ~2.8 req/s sustained. At the
			// ~1 req/s baseline that's ~35% utilization (comfortable); it
			// saturates and starts shedding load around 3×.
			cpuSpeed: 20,
			coreCount: 1,
			connectionMode: 'direct',
		},
	],
	edges: [
		{
			id: 'e-internet-server', from: 'internet', to: 'server',
			linkType: 'internet',
			// The internet is effectively unbounded; the server's NIC is the
			// real constraint. A slow-ish server adapter makes the 8-byte
			// write/read payloads take visibly longer than a tiny ack.
			fromAdapterSpeed: 9999, toAdapterSpeed: 64,
			fromAdapterIp: CLIENT_IP, toAdapterIp: '10.0.0.2',
			// Big buffer on the internet side so saturation drops show up at
			// the constrained server, not the user side.
			fromAdapterBufferMax: 4096,
			toAdapterBufferMax: 32,
		},
	],
	requestTypes: ['upload_post', 'read_blog'],
	userProfiles: [
		{
			id: 'visitor',
			name: 'Visitor',
			count: 2,
			pattern: 'steady',
			requestInterval: 3000,
			// Visitors mostly read the guestbook, occasionally sign it.
			requestWeights: { read_blog: 0.85, upload_post: 0.15 },
			latencyTolerance: 15000,
			timeout: 30000,
		},
		{
			id: 'signer',
			name: 'Signer',
			count: 1,
			pattern: 'steady',
			requestInterval: 5000,
			// The signer mostly leaves messages.
			requestWeights: { upload_post: 0.7, read_blog: 0.3 },
			latencyTolerance: 12000,
			timeout: 30000,
		},
	],
	requestWeights: { read_blog: 0.7, upload_post: 0.3 },
	defaultRps: 1,
	endpointMap: {
		upload_post: { method: 'POST', endpoint: '/api/sign' },
		read_blog: { method: 'GET', endpoint: '/api/entries' },
	},
};
