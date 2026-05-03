// Lightweight structured event log for dev observability.
//
// Every notable simulation event flows through `logEvent(category, level, payload)`.
// In dev mode it pushes to:
//   - an in-memory ring buffer (cap 2000, available via `getRecentEvents`)
//   - `console.debug` so DevTools shows the same stream
//   - any registered sink (the dev-bridge installs itself here to forward to MCP)
//
// In production, the call is a single early-return — no allocation, no overhead.
//
// The cost is one object literal per call site. We deliberately avoid
// JSON.stringify here; sinks decide when to serialize.

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEvent {
	/** Monotonic ms since first event (browser performance.now()) */
	t: number;
	category: string;
	level: LogLevel;
	payload: Record<string, unknown>;
}

export type EventSink = (event: LogEvent) => void;

const RING_CAPACITY = 2000;
const ring: LogEvent[] = [];
let head = 0;
let totalCount = 0;
const sinks: EventSink[] = [];
const epoch = (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Tree-shaken in production via `import.meta.env.DEV`.
const ENABLED = typeof import.meta !== 'undefined' && import.meta.env?.DEV !== false;

export function logEvent(category: string, level: LogLevel, payload: Record<string, unknown> = {}): void {
	if (!ENABLED) return;
	const event: LogEvent = {
		t: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - epoch,
		category,
		level,
		payload,
	};

	// Ring buffer push (overwrite oldest).
	if (ring.length < RING_CAPACITY) {
		ring.push(event);
	} else {
		ring[head] = event;
		head = (head + 1) % RING_CAPACITY;
	}
	totalCount++;

	// Mirror to console.debug at the appropriate level so the same data is
	// visible in DevTools regardless of MCP connectivity.
	const tag = `[${category}]`;
	switch (level) {
		case 'error': console.error(tag, payload); break;
		case 'warn':  console.warn(tag, payload); break;
		case 'info':  console.info(tag, payload); break;
		default:      console.debug(tag, payload);
	}

	// Forward to subscribed sinks (dev-bridge).
	for (const sink of sinks) {
		try { sink(event); } catch (e) { console.error('event sink threw', e); }
	}
}

/** Snapshot of the ring buffer in chronological order (oldest first). */
export function getRecentEvents(): LogEvent[] {
	if (ring.length < RING_CAPACITY) return [...ring];
	// Reorder around head.
	return [...ring.slice(head), ...ring.slice(0, head)];
}

/** Total events ever logged (useful to detect drops in the ring). */
export function getTotalEventCount(): number {
	return totalCount;
}

/** Subscribe a sink. Returns an unsubscribe function. */
export function subscribeEventSink(sink: EventSink): () => void {
	sinks.push(sink);
	return () => {
		const idx = sinks.indexOf(sink);
		if (idx >= 0) sinks.splice(idx, 1);
	};
}

/** Clear the ring (useful between test scenarios). */
export function clearEventLog(): void {
	ring.length = 0;
	head = 0;
	totalCount = 0;
}
