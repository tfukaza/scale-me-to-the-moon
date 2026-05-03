// Browser-side dev bridge: WebSocket client to the local MCP hub.
//
// Connects to ws://localhost:<MCP_DEV_PORT> on dev-server load, streams
// every event from event-log.ts, accepts inbound commands, and exposes a
// getState callback so the MCP server can pull a snapshot on demand.
//
// In production builds this module is shaken out — `+page.svelte` only
// imports it under `import.meta.env.DEV`.

import { subscribeEventSink, type LogEvent } from './event-log';

const DEFAULT_PORT = 8765;
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 10000;
const OUTBOX_CAP = 1000;

type CommandKind =
	| 'set_traffic'
	| 'set_time_scale'
	| 'set_cpu_speed'
	| 'set_core_count'
	| 'reload_scenario'
	| 'open_popup'
	| 'close_popup';

interface InboundCommand {
	id: string;
	kind: CommandKind;
	args: Record<string, unknown>;
}

interface InboundStateRequest {
	id: string;
	type: 'state';
}

type InboundMessage =
	| ({ type: 'command' } & InboundCommand)
	| InboundStateRequest;

type CommandHandler = (args: Record<string, unknown>) => unknown;
type StateProvider = () => Record<string, unknown>;

class DevBridge {
	private ws: WebSocket | null = null;
	private outbox: object[] = [];
	private handlers: Map<CommandKind, CommandHandler> = new Map();
	private stateProvider: StateProvider | null = null;
	private reconnectMs: number = RECONNECT_BASE_MS;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	private connected: boolean = false;
	private port: number = DEFAULT_PORT;

	start(port: number = DEFAULT_PORT): void {
		if (typeof window === 'undefined') return; // SSR safety
		this.port = port;
		this.connect();
		// Subscribe to event log — every logEvent call fans out to the WS.
		subscribeEventSink((event) => this.send({ type: 'event', event }));
	}

	registerCommand(kind: CommandKind, handler: CommandHandler): void {
		this.handlers.set(kind, handler);
	}

	registerStateProvider(provider: StateProvider): void {
		this.stateProvider = provider;
	}

	isConnected(): boolean {
		return this.connected;
	}

	private connect(): void {
		try {
			const url = `ws://localhost:${this.port}`;
			this.ws = new WebSocket(url);
			this.ws.addEventListener('open', () => this.onOpen());
			this.ws.addEventListener('close', () => this.onClose());
			this.ws.addEventListener('error', () => this.onClose());
			this.ws.addEventListener('message', (e) => this.onMessage(e));
		} catch (err) {
			console.warn('[dev-bridge] connect failed', err);
			this.scheduleReconnect();
		}
	}

	private onOpen(): void {
		this.connected = true;
		this.reconnectMs = RECONNECT_BASE_MS;
		console.info('[dev-bridge] connected');
		// Hello message identifies the session.
		this.sendNow({ type: 'hello', userAgent: navigator.userAgent, ts: Date.now() });
		// Flush queued events.
		while (this.outbox.length > 0) {
			const msg = this.outbox.shift();
			if (msg) this.sendNow(msg);
		}
	}

	private onClose(): void {
		if (!this.connected) {
			// Initial connect failed — schedule retry without spamming.
		}
		this.connected = false;
		this.ws = null;
		this.scheduleReconnect();
	}

	private scheduleReconnect(): void {
		if (this.reconnectTimer) return;
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = null;
			this.reconnectMs = Math.min(this.reconnectMs * 2, RECONNECT_MAX_MS);
			this.connect();
		}, this.reconnectMs);
	}

	private onMessage(e: MessageEvent): void {
		let msg: InboundMessage;
		try {
			msg = JSON.parse(e.data) as InboundMessage;
		} catch {
			console.warn('[dev-bridge] bad message', e.data);
			return;
		}
		if (msg.type === 'state') {
			const snapshot = this.stateProvider ? this.stateProvider() : {};
			this.sendNow({ type: 'state_response', id: msg.id, snapshot });
			return;
		}
		if (msg.type === 'command') {
			const handler = this.handlers.get(msg.kind);
			if (!handler) {
				this.sendNow({ type: 'command_response', id: msg.id, ok: false, reason: 'no_handler' });
				return;
			}
			try {
				const result = handler(msg.args);
				this.sendNow({ type: 'command_response', id: msg.id, ok: true, result });
			} catch (err) {
				this.sendNow({ type: 'command_response', id: msg.id, ok: false, reason: String(err) });
			}
		}
	}

	private send(msg: object): void {
		// Source of truth is the WS readyState — `this.connected` can lag
		// during reconnect or after HMR, and a stale false flag was causing
		// every event to land in the outbox while state requests (which use
		// sendNow directly) kept working.
		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			this.sendNow(msg);
		} else {
			this.outbox.push(msg);
			if (this.outbox.length > OUTBOX_CAP) this.outbox.shift();
		}
	}

	private sendNow(msg: object): void {
		if (!this.ws) return;
		try { this.ws.send(JSON.stringify(msg)); } catch { /* swallow */ }
	}
}

export const devBridge = new DevBridge();
export type { CommandKind, CommandHandler, StateProvider };

// Forward LogEvent type so callers don't need to import event-log directly.
export type { LogEvent };
