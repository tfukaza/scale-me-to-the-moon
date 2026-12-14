import type { MeasureSample, RunLog } from '../measure/run';

export interface ScoreRow {
	id: string;
	label: string;
	value: string | number | null;
	unit?: string;
}

export interface ScoreGoal {
	id: string;
	label: string;
	actual: number | null;
	target: number;
	unit: '%' | '$/hr' | 'count';
	met: boolean | null;
	limit?: boolean;
	scaleMax?: number;
	pendingLabel?: string;
}

export interface BenchmarkFrame extends MeasureSample {
	stage: string;
	elapsed: number;
	total: number;
	goals: readonly ScoreGoal[];
	unit?: 'cases' | 'days';
}

export function goalReading(id: string, label: string, actual: number | null, target: number,
	unit: ScoreGoal['unit'], limit = false, scaleMax?: number): ScoreGoal {
	return { id, label, actual, target, unit, limit, scaleMax,
		met: actual === null ? null : limit ? actual <= target : actual >= target };
}

export interface CapacityWindow { start: number; end: number; duration: number; capacity: number }

export interface ScoreSummary {
	goals: readonly ScoreGoal[];
	qualification?: {
		passed: number;
		tested: number;
		weakest?: { machine: string; onset: number; capacityWindow?: CapacityWindow; incident: ScoreGoal; missed: readonly string[] };
	};
}

export interface Scorecard {
	playthrough?: string;
	log?: RunLog;
	version?: number;
	scenario: string;
	stage?: string;
	workload: string;
	design: string;
	changes?: readonly { at: number; action: string }[];
	passed?: boolean;
	rows: readonly ScoreRow[];
	summary?: ScoreSummary;
	baseline?: Scorecard;
}

export interface RecordedScorecard extends Scorecard {
	attempt: number;
	version: number;
}

export const scorecardVersion = 1;
export const scorecardEvent = 'moon-scorecards-changed';
const storageKey = 'moon-scorecards-v1';
const attemptLimit = 5;
const percentFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
type ScoreStorage = Pick<Storage, 'getItem' | 'setItem'>;
type Archive = Record<string, RecordedScorecard[]>;

export function countMetric(id: string, label: string, count: number, offered: number): ScoreRow {
	return {
		id, label,
		value: offered > 0 ? `${count.toLocaleString('en-US')} / ${offered.toLocaleString('en-US')} · ${percentFormat.format(100 * count / offered)}%` : null,
	};
}

function percentileRows(p50: number | null, p95: number | null, prefix: string, unit: string): ScoreRow[] {
	return [
		{ id: prefix + '-p50', label: prefix + ' median', value: p50, unit },
		{ id: prefix + '-p95', label: prefix + ' p95', value: p95, unit },
	];
}

export function timingMetrics(samples: readonly number[], prefix = 'Response time', unit = 'ms') {
	const sorted = [...samples].sort((left, right) => left - right);
	const percentile = (p: number) => sorted[Math.ceil(sorted.length * p) - 1] ?? null;
	return percentileRows(percentile(0.5), percentile(0.95), prefix, unit);
}

/** Millisecond bins through one second, then 10 ms bins through one minute. */
export type TimingHistogram = Record<number, number>;

export function recordTiming(histogram: TimingHistogram, milliseconds: number) {
	if (!Number.isFinite(milliseconds)) return;
	const whole = Math.max(0, Math.round(milliseconds));
	const bucket = whole > 60_000 ? 60_001 : whole > 1000 ? Math.ceil(whole / 10) * 10 : whole;
	histogram[bucket] = (histogram[bucket] ?? 0) + 1;
}

export function histogramMetrics(histogram: TimingHistogram, prefix = 'Response time') {
	const values = Object.keys(histogram).map(Number).sort((left, right) => left - right);
	const total = values.reduce((sum, value) => sum + histogram[value], 0);
	let count = 0;
	let p50: number | null = null;
	let p95: number | null = null;
	for (const value of values) {
		count += histogram[value];
		if (p50 === null && count >= Math.ceil(total * 0.5)) p50 = value;
		if (p95 === null && count >= Math.ceil(total * 0.95)) { p95 = value; break; }
	}
	return percentileRows(p50, p95, prefix, 'ms').map(row =>
		row.value === 60_001 ? { ...row, value: 'Over 60 s', unit: undefined } : row);
}

function key(scenario: string, stage?: string) {
	return JSON.stringify(scenario === 'Sandbox' || scenario === 'everything' ? [scenario, stage ?? ''] : ['campaign-v3', scenario, stage ?? '']);
}

function browserStorage() {
	try { return typeof window === 'undefined' ? undefined : window.localStorage; }
	catch { return undefined; }
}

function archive(storage: ScoreStorage): Archive {
	const raw = storage.getItem(storageKey);
	try {
		const data = JSON.parse(raw ?? '{}');
		return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
	} catch { return {}; }
}

function entries(data: Archive, bucket: string) {
	return Array.isArray(data[bucket]) ? data[bucket].filter(card => card && Number.isSafeInteger(card.attempt)
		&& typeof card.workload === 'string' && typeof card.design === 'string' && Array.isArray(card.rows)) : [];
}

export function readScorecards(scenario: string, stage?: string, storage = browserStorage() as ScoreStorage | undefined) {
	try {
		const cards = storage ? entries(archive(storage), key(scenario, stage)).slice(0, attemptLimit) : [];
		// Keep old attempts comparable after the rename without rewriting the archive.
		if (scenario === 'workshop:idempotent-writes') {
			for (const card of cards) if (card.workload === 'Lost receipt') card.workload = 'Lost acknowledgement';
		}
		return cards;
	}
	catch { return []; }
}

export function recordScorecard(card: Scorecard, storage = browserStorage() as ScoreStorage | undefined) {
	if (!storage) return;
	try {
		const data = archive(storage);
		const bucket = key(card.scenario, card.stage);
		const previous = entries(data, bucket);
		const attempt = Math.max(0, ...previous.map(item => item.attempt)) + 1;
		const result: RecordedScorecard = { ...card, attempt, version: card.version ?? scorecardVersion };
		data[bucket] = [result, ...previous].slice(0, attemptLimit);
		storage.setItem(storageKey, JSON.stringify(data));
		if (typeof window !== 'undefined') window.dispatchEvent(new Event(scorecardEvent));
		return result;
	} catch {
		/* Finished results remain available when browser storage is disabled. */
	}
}
