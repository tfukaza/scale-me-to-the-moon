import type { Factory } from './engine';
import { hourly } from './topology';
import type { Trace } from './workload';

export const ttlSampleSeconds = 16;
const settlementSeconds = 3;

export interface TtlReading {
	ttl: number;
	offered: number;
	delivered: number;
	fresh: number;
	onTime: number;
	hits: number;
	misses: number;
	originRate: number;
	p95: number | null;
	cost: number;
	staleTrace: Trace | null;
}

export function ttlReady(reading: TtlReading | null) {
	return !!reading && reading.offered > 0 && reading.delivered > 0 &&
		reading.fresh / reading.delivered >= 0.8 && reading.onTime / reading.offered >= 0.95;
}

export class TtlMeasurement {
	private readonly timings: number[] = [];
	private offered = 0;
	private onTime = 0;
	private fresh = 0;
	private hits = 0;
	private misses = 0;
	private origin = 0;
	private staleTrace: Trace | null = null;
	private readonly end: number;

	constructor(readonly start: number, private readonly ttl: number, private readonly primary: string) {
		this.end = start + ttlSampleSeconds;
	}

	progress(time: number) {
		return { waiting: Math.max(0, this.start - time), sampled: Math.max(0, Math.min(ttlSampleSeconds, time - this.start)) };
	}

	observe = (trace: Trace) => {
		if (trace.start < this.start * 1000 || trace.start >= this.end * 1000) return;
		for (const step of trace.steps) if (step.node === this.primary) this.origin++;
		if (trace.cacheLookup?.outcome === 'hit') this.hits++;
		else if (trace.cacheLookup) this.misses++;
		if (trace.kind !== 'read' || !trace.ok) return;
		this.timings.push(trace.ms);
		if (trace.ms <= 200) this.onTime++;
		if (!trace.stale) this.fresh++;
		else if (trace.cacheLookup?.outcome === 'hit') this.staleTrace = trace;
	};

	tick(sim: Factory): TtlReading | null {
		const measuring = sim.time >= this.start && sim.time < this.end;
		sim.workloadReplyObserved = this.observe;
		sim.tick();
		sim.workloadReplyObserved = undefined;
		if (measuring) this.offered += sim.lastRate;
		if (sim.time < this.end + settlementSeconds) return null;
		this.timings.sort((a, b) => a - b);
		return {
			ttl: this.ttl, offered: this.offered, delivered: this.timings.length, fresh: this.fresh, onTime: this.onTime,
			hits: this.hits, misses: this.misses, originRate: Math.round(10 * this.origin / ttlSampleSeconds) / 10,
			p95: this.timings[Math.ceil(this.timings.length * 0.95) - 1] ?? null,
			cost: hourly(sim.board), staleTrace: this.staleTrace,
		};
	}
}

const percentage = (count: number, total: number) => total ? Math.round(1000 * count / total) / 10 + '%' : '—';

export function ttlRows(reading: TtlReading) {
	return [
		{ label: 'Cache lifetime', value: reading.ttl + ' s' },
		{ label: 'Fresh replies', value: percentage(reading.fresh, reading.delivered) },
		{ label: 'Answered within 200 ms', value: percentage(reading.onTime, reading.offered) },
		{ label: 'Cache hits / misses', value: reading.hits + ' / ' + reading.misses },
		{ label: 'Primary requests/s', value: String(reading.originRate) },
		{ label: 'Successful read p95', value: reading.p95 === null ? '—' : reading.p95 + ' ms' },
		{ label: 'Lease', value: '$' + reading.cost + '/hr' },
	];
}
