import { describe, expect, it } from 'vitest';
import { ClassStats, classSampleCap, egressHourly } from '../class-stats';
import { classArrivals, type RequestClass, type Trace } from '../workload';

const pages: RequestClass = { id: 'page', label: 'Pages', op: 'page', perSecond: 2.5, sizeMB: 0, hot: 0, keys: 10, promiseMs: 200 };
const segments: RequestClass = { id: 'segment', label: 'Segments', op: 'segment', perSecond: 1, sizeMB: 2, hot: 0, keys: 10, promiseMs: 300 };
function trace(cls: RequestClass, ms: number, ok = true, kinds: Trace['steps'][number]['kind'][] = []): Trace {
	return { id: 1, kind: 'read', key: 0, start: 0, steps: kinds.map(kind => ({ name: '', kind, wait: 0 })), version: 0, expected: 0,
		ms, ok, cls: cls.id, op: cls.op, sizeMB: cls.sizeMB };
}

describe('request classes', () => {
	it('spreads a fractional rate across seconds without losing requests', () => {
		const counts = Array.from({ length: 4 }, (_, sec) => classArrivals(pages, sec));
		expect(counts).toEqual([2, 3, 2, 3]);
		expect(classArrivals({ ...pages, from: 2, until: 3 }, 1)).toBe(0);
		expect(classArrivals({ ...pages, from: 2, until: 3 }, 2)).toBe(2);
		expect(classArrivals({ ...pages, from: 2, until: 3 }, 3)).toBe(0);
	});
});

describe('ClassStats', () => {
	it('reports percentiles of successful replies and counts failures apart', () => {
		const stats = new ClassStats([pages]);
		for (let ms = 1; ms <= 100; ms++) stats.observe(trace(pages, ms));
		stats.observe(trace(pages, 5000, false));
		expect(stats.percentile('page', 95)).toBe(95);
		expect(stats.percentile('page', 50)).toBe(50);
		expect(stats.failed('page')).toBe(1);
		expect(stats.onTime('page')).toBe(100);
		expect(stats.failedShare()).toBeCloseTo(100 / 101);
	});
	it('keeps a bounded ring of samples', () => {
		const stats = new ClassStats([pages]);
		for (let i = 0; i < classSampleCap + 10; i++) stats.observe(trace(pages, i < 10 ? 9999 : 1));
		expect(stats.percentile('page', 100)).toBe(1);
	});
	it('bills egress only for files object storage sent', () => {
		const stats = new ClassStats([segments]);
		stats.observe(trace(segments, 50, true, ['client', 'app', 'object']));
		stats.observe(trace(segments, 10, true, ['client', 'cache']));
		expect(stats.egressMB).toBe(2);
		expect(egressHourly(1024, 3600)).toBe(0.05);
	});
});
