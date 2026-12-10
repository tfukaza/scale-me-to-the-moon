import { describe, expect, it } from 'vitest';
import { traceOutcome, type Trace } from '../workload';

const read: Trace = { id: 1, kind: 'read', key: 0, start: 9000, steps: [], version: 2, expected: 2, ms: 27, ok: true };

describe('request trace outcome', () => {
	it('identifies a fresh receipt, a stale receipt, and a failure without a recorded hop', () => {
		expect(traceOutcome(read)).toBe('Reply received');
		expect(traceOutcome({ ...read, version: 1, stale: true })).toBe('Stale reply');
		expect(traceOutcome({ ...read, ok: false })).toBe('Request failed');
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
