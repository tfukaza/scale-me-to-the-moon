import type { Trace } from './workload';

export type ServicePhase = 'preparing' | 'online' | 'offline';
export interface AudienceRow { label: string; visits: number; satisfaction: number | null }

export function newService(phase: ServicePhase = 'preparing') {
	return { phase, elapsed: 0, available: 0, preparation: 0, shutdownAt: -1 };
}
export type ServiceRecord = ReturnType<typeof newService>;

export function restoreService(saved: ServiceRecord | undefined, legacyLive: boolean) {
	if (saved && ['preparing', 'online', 'offline'].includes(saved.phase) &&
		[saved.elapsed, saved.available, saved.preparation].every(n => Number.isSafeInteger(n) && n >= 0) &&
		saved.available <= saved.elapsed && Number.isSafeInteger(saved.shutdownAt))
		return { ...saved };
	return newService(legacyLive ? 'online' : 'preparing');
}

export function changeService(record: ServiceRecord) {
	if (record.phase === 'online') {
		record.phase = 'offline';
		record.shutdownAt = record.elapsed;
	} else if (record.phase === 'preparing' || record.elapsed > record.shutdownAt) {
		record.phase = 'online';
	}
}

export function sampleService(record: ServiceRecord, served: number) {
	if (record.phase === 'preparing') { record.preparation++; return; }
	record.elapsed++;
	if (record.phase === 'online' && served > 0) record.available++;
}

export function serviceSnapshot(record: ServiceRecord) {
	return { ...record, uptime: record.elapsed ? 100 * record.available / record.elapsed : null };
}

export function serviceHealth(record: ServiceRecord, served: number) {
	if (record.phase === 'preparing') return 'Preparing';
	if (record.phase === 'offline') return 'Offline';
	if (!record.elapsed) return 'Awaiting traffic';
	return served ? 'Serving public reads' : 'No public replies';
}

export function audienceRow(label: string, visits: number, happy: number): AudienceRow {
	return { label, visits, satisfaction: visits ? Math.round(100 * happy / visits) : null };
}

export const audienceWindowSeconds = 5;
type Cohort = 'public' | 'author';
interface Visits {
	offered: number;
	resolved: number;
	fulfilled: number;
	trace?: Trace;
	miss?: Trace;
}
type AudienceSecond = Record<Cohort, Visits>;

export class RecentAudience {
	private readonly seconds = new Map<number, AudienceSecond>();

	offer(cohort: Cohort, at: number) {
		const second = Math.floor(at / 1000);
		let sample = this.seconds.get(second);
		if (!sample) {
			sample = { public: { offered: 0, resolved: 0, fulfilled: 0 }, author: { offered: 0, resolved: 0, fulfilled: 0 } };
			this.seconds.set(second, sample);
		}
		sample[cohort].offered++;
	}

	resolve(cohort: Cohort, at: number, trace: Trace, fulfilled: boolean) {
		const sample = this.seconds.get(Math.floor(at / 1000))?.[cohort];
		if (!sample) return;
		sample.resolved++;
		if (fulfilled) sample.fulfilled++;
		else sample.miss = trace;
		sample.trace = trace;
	}

	advance(time: number) {
		for (const second of this.seconds.keys()) {
			if (second >= time - audienceWindowSeconds) break;
			this.seconds.delete(second);
		}
	}

	snapshot(cohort: Cohort, label: string, promise: string, time: number) {
		let offered = 0, resolved = 0, fulfilled = 0;
		let trace: Trace | undefined, miss: Trace | undefined;
		for (const [second, row] of this.seconds) {
			if (second >= time) break;
			const sample = row[cohort];
			offered += sample.offered;
			resolved += sample.resolved;
			fulfilled += sample.fulfilled;
			trace = sample.trace ?? trace;
			miss = sample.miss ?? miss;
		}
		return { cohort, label, promise, offered, fulfilled, pending: offered - resolved,
			satisfaction: resolved ? Math.round(100 * fulfilled / resolved) : null, trace: miss ?? trace };
	}

	save() { return [...this.seconds]; }
	restore(saved: ReturnType<RecentAudience['save']> = []) {
		this.seconds.clear();
		for (const [second, row] of saved) this.seconds.set(second, row);
	}
}
