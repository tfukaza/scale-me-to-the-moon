#!/usr/bin/env node
//
// moonberry-mcp-dev — local MCP server for the Moonberry Pi dev loop.
//
// Architecture:
//   - WebSocket hub on localhost:MCP_DEV_PORT (default 8765).
//   - The browser game connects via ws://localhost:8765 (lib/dev/dev-bridge.ts),
//     streams structured events, accepts commands, and answers state queries.
//   - This process is launched by Claude Code via .mcp.json, talks MCP over
//     stdio, and translates MCP tool calls to WS messages.
//
// IMPORTANT: stdout is reserved for MCP framing. All logging goes to stderr.

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { WebSocketServer } from 'ws';

const PORT = Number.parseInt(process.env.MCP_DEV_PORT ?? '8765', 10);
const EVENT_RING_CAP = 5000;
const STATE_TIMEOUT_MS = 1000;
const COMMAND_TIMEOUT_MS = 5000;
const WAIT_MAX_SECONDS = 60;

// ─── State held in this process ───
const events = []; // ring of LogEvent
let totalEvents = 0;
let latestSnapshot = null;
const connectedSockets = new Set();
const pendingStateRequests = new Map();
const pendingCommands = new Map();
let nextRequestId = 0;

const log = (...args) => console.error('[moonberry-mcp]', ...args);

// ─── WebSocket hub ───
const wss = new WebSocketServer({ port: PORT });
wss.on('listening', () => log(`ws hub listening on ws://localhost:${PORT}`));
wss.on('error', (err) => log('ws server error:', err.message));

wss.on('connection', (ws) => {
	connectedSockets.add(ws);
	log(`browser connected (${connectedSockets.size} total)`);
	ws.on('message', (data) => {
		let msg;
		try { msg = JSON.parse(data.toString()); } catch { return; }
		if (msg.type === 'event' && msg.event) {
			if (events.length >= EVENT_RING_CAP) events.shift();
			events.push(msg.event);
			totalEvents++;
			return;
		}
		if (msg.type === 'state_response') {
			const resolver = pendingStateRequests.get(msg.id);
			if (resolver) { resolver(msg.snapshot); pendingStateRequests.delete(msg.id); }
			latestSnapshot = msg.snapshot;
			return;
		}
		if (msg.type === 'command_response') {
			const resolver = pendingCommands.get(msg.id);
			if (resolver) { resolver(msg); pendingCommands.delete(msg.id); }
			return;
		}
		if (msg.type === 'hello') {
			log('hello from browser:', msg.userAgent ?? 'unknown');
			return;
		}
	});
	ws.on('close', () => {
		connectedSockets.delete(ws);
		log(`browser disconnected (${connectedSockets.size} remaining)`);
	});
	ws.on('error', () => {
		connectedSockets.delete(ws);
	});
});

function broadcast(msg) {
	const text = JSON.stringify(msg);
	for (const ws of connectedSockets) {
		try { ws.send(text); } catch { /* swallow */ }
	}
}

function requestState(timeoutMs = STATE_TIMEOUT_MS) {
	return new Promise((resolve) => {
		if (connectedSockets.size === 0) {
			resolve({ connected: false, snapshot: latestSnapshot ?? null });
			return;
		}
		const id = `state-${nextRequestId++}`;
		pendingStateRequests.set(id, (snap) => resolve({ connected: true, snapshot: snap }));
		broadcast({ type: 'state', id });
		setTimeout(() => {
			if (pendingStateRequests.has(id)) {
				pendingStateRequests.delete(id);
				resolve({ connected: connectedSockets.size > 0, snapshot: latestSnapshot, error: 'state_timeout' });
			}
		}, timeoutMs);
	});
}

function sendCommand(kind, args, timeoutMs = COMMAND_TIMEOUT_MS) {
	return new Promise((resolve) => {
		if (connectedSockets.size === 0) {
			resolve({ ok: false, reason: 'no_browser_connected' });
			return;
		}
		const id = `cmd-${nextRequestId++}`;
		pendingCommands.set(id, (resp) => resolve(resp));
		broadcast({ type: 'command', id, kind, args });
		setTimeout(() => {
			if (pendingCommands.has(id)) {
				pendingCommands.delete(id);
				resolve({ ok: false, reason: 'command_timeout' });
			}
		}, timeoutMs);
	});
}

function filterEvents(opts = {}) {
	const limit = Math.max(1, Math.min(opts.limit ?? 100, 1000));
	const categoryPrefix = opts.category;
	const minLevel = opts.level;
	const levelOrder = { debug: 0, info: 1, warn: 2, error: 3 };
	const minLevelOrder = minLevel ? (levelOrder[minLevel] ?? 0) : 0;
	const sinceT = opts.sinceT ?? -Infinity;
	const filtered = [];
	for (let i = events.length - 1; i >= 0; i--) {
		const e = events[i];
		if (e.t < sinceT) break; // events are append-order, monotonic-ish
		if (categoryPrefix && !e.category.startsWith(categoryPrefix)) continue;
		if (minLevel && (levelOrder[e.level] ?? 0) < minLevelOrder) continue;
		filtered.push(e);
		if (filtered.length >= limit) break;
	}
	return filtered;
}

function asJsonContent(obj) {
	return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── MCP server ───
const tools = [
	{
		name: 'recent_events',
		description: 'Get recent structured events from the running game. Filter by category prefix and minimum level. Returns newest first.',
		inputSchema: {
			type: 'object',
			properties: {
				limit: { type: 'number', description: 'Max events to return (1-1000, default 100)' },
				category: { type: 'string', description: 'Prefix match, e.g. "server.loopback" or "agent."' },
				level: { type: 'string', enum: ['debug', 'info', 'warn', 'error'], description: 'Minimum severity' },
			},
		},
	},
	{
		name: 'state',
		description: 'Live snapshot of the running game: scenario, RPS, agent counts/satisfaction, server CPU/store, etc.',
		inputSchema: { type: 'object' },
	},
	{
		name: 'set_traffic',
		description: 'Set the TRAFFIC multiplier (scales agent population). 1=baseline, 5=5x agents, etc.',
		inputSchema: {
			type: 'object',
			properties: { value: { type: 'number' } },
			required: ['value'],
		},
	},
	{
		name: 'set_time_scale',
		description: 'Set the playback speed. 0=pause, 1=normal, 4=fast, 16=very fast.',
		inputSchema: {
			type: 'object',
			properties: { value: { type: 'number' } },
			required: ['value'],
		},
	},
	{
		name: 'set_cpu_speed',
		description: "Set the server node's per-core vHz (default Moonberry Pi: 80, range 1-200).",
		inputSchema: {
			type: 'object',
			properties: { nodeId: { type: 'string' }, value: { type: 'number' } },
			required: ['nodeId', 'value'],
		},
	},
	{
		name: 'set_core_count',
		description: "Set the server node's CPU core count (1-8).",
		inputSchema: {
			type: 'object',
			properties: { nodeId: { type: 'string' }, value: { type: 'number' } },
			required: ['nodeId', 'value'],
		},
	},
	{
		name: 'reload_scenario',
		description: 'Reload the current (or specified) scenario. Resets sim, clears stores, respawns agents.',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string', description: 'Scenario id; omit to reload current' } },
		},
	},
	{
		name: 'open_popup',
		description: 'Open the popup for a given node id (e.g. "internet" or "server").',
		inputSchema: {
			type: 'object',
			properties: { nodeId: { type: 'string' } },
			required: ['nodeId'],
		},
	},
	{
		name: 'close_popup',
		description: 'Close any open popup.',
		inputSchema: { type: 'object' },
	},
	{
		name: 'wait',
		description: 'Sleep N seconds (max 60), then return events captured during the wait. The MOST important debugging tool — combine with set_traffic to drive a scenario then inspect.',
		inputSchema: {
			type: 'object',
			properties: {
				seconds: { type: 'number' },
				category: { type: 'string', description: 'Filter events captured during the wait (prefix match)' },
				level: { type: 'string', enum: ['debug', 'info', 'warn', 'error'] },
			},
			required: ['seconds'],
		},
	},
	{
		name: 'clear_events',
		description: 'Clear the event ring buffer.',
		inputSchema: { type: 'object' },
	},
	{
		name: 'connection_status',
		description: 'Report whether the browser game is connected, plus event/state freshness.',
		inputSchema: { type: 'object' },
	},
];

const server = new Server(
	{ name: 'moonberry-mcp-dev', version: '0.1.0' },
	{ capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
	const { name, arguments: args = {} } = request.params;
	try {
		switch (name) {
			case 'recent_events': {
				const filtered = filterEvents(args);
				return asJsonContent({
					connected: connectedSockets.size > 0,
					totalEverLogged: totalEvents,
					ringSize: events.length,
					ringCap: EVENT_RING_CAP,
					returned: filtered.length,
					events: filtered,
				});
			}
			case 'state': {
				const result = await requestState();
				return asJsonContent(result);
			}
			case 'set_traffic':
			case 'set_time_scale': {
				const r = await sendCommand(name, { value: args.value });
				return asJsonContent(r);
			}
			case 'set_cpu_speed':
			case 'set_core_count': {
				const r = await sendCommand(name, { nodeId: args.nodeId, value: args.value });
				return asJsonContent(r);
			}
			case 'reload_scenario': {
				const r = await sendCommand('reload_scenario', { id: args.id }, 10000);
				return asJsonContent(r);
			}
			case 'open_popup': {
				const r = await sendCommand('open_popup', { nodeId: args.nodeId });
				return asJsonContent(r);
			}
			case 'close_popup': {
				const r = await sendCommand('close_popup', {});
				return asJsonContent(r);
			}
			case 'wait': {
				const seconds = Math.max(0.1, Math.min(args.seconds ?? 5, WAIT_MAX_SECONDS));
				const startCount = totalEvents;
				const startT = events.length > 0 ? events[events.length - 1].t : -Infinity;
				await sleep(seconds * 1000);
				const captured = filterEvents({
					limit: 1000,
					category: args.category,
					level: args.level,
					sinceT: startT,
				});
				return asJsonContent({
					waitedSeconds: seconds,
					eventsBefore: startCount,
					eventsAfter: totalEvents,
					capturedDuringWait: captured.length,
					events: captured,
				});
			}
			case 'clear_events': {
				events.length = 0;
				totalEvents = 0;
				return asJsonContent({ ok: true });
			}
			case 'connection_status': {
				return asJsonContent({
					connected: connectedSockets.size > 0,
					socketCount: connectedSockets.size,
					port: PORT,
					eventsBuffered: events.length,
					eventsTotal: totalEvents,
					hasLatestSnapshot: latestSnapshot != null,
				});
			}
			default:
				return { content: [{ type: 'text', text: `unknown tool: ${name}` }], isError: true };
		}
	} catch (err) {
		log('tool error:', err);
		return { content: [{ type: 'text', text: `error: ${err?.message ?? err}` }], isError: true };
	}
});

const transport = new StdioServerTransport();
await server.connect(transport);
log('mcp ready (stdio)');
