import { describe, expect, it } from 'vitest';
import { recordReply, serviceFocus, traceOutcome, type Trace } from '../workload';

const read: Trace = { id: 1, kind: 'read', key: 0, start: 9000, steps: [], version: 2, expected: 2, ms: 27, ok: true };

describe('request trace outcome', () => {
	it('identifies a fresh receipt, a stale receipt, and a failure without a recorded hop', () => {
		expect(traceOutcome(read)).toBe('Reply received');
		expect(traceOutcome({ ...read, version: 1, stale: true })).toBe('Stale reply');
		expect(traceOutcome({ ...read, ok: false })).toBe('Request failed');
	});

	it('finds the admitted queue, refusal or lost return on the request itself', () => {
		const server = { name: 'Receiver', wait: 17 };
		const store = { name: 'Storage', wait: 2 };
		const trace: Trace = { ...read, steps: [server, store] };
		expect(serviceFocus(read)).toBeUndefined();
		expect(serviceFocus(trace)).toBe(server);
		const refused = { ...store, wait: 1984, rejected: true };
		expect(serviceFocus({ ...trace, ok: false, steps: [server, refused] })).toBe(refused);
		expect(serviceFocus({ ...trace, ok: false })).toBe(store);
		recordReply(trace, store.name, server.name, 9025);
		recordReply(trace, server.name, 'Caller', 9027, true);
		expect(serviceFocus({ ...trace, ok: false })).toBe(server);
	});

	it('distinguishes queue rejection from a reply lost after a commit', () => {
		expect(traceOutcome({
			...read, ok: false, steps: [{ name: 'Primary database', wait: 2024, rejected: true }],
		})).toBe('Rejected');
		expect(traceOutcome({
			...read, kind: 'edit', ok: false, committed: true,
			replies: [{ from: 'Primary database', to: 'App server', at: 9027, lost: true }],
		})).toBe('Reply lost');
	});
});
