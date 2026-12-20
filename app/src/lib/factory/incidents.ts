
/** Trial incidents have their own random stream so a replay keeps the same traffic. */
export type Hazard = 'app-outage' | 'disk-pressure' | 'sink-outage';
/**
 * How much storage compaction slows a database's queries. Each query runs on one core, so scaling up does not
 * shorten a slowed query; this stays gentle enough that a slowed read still fits a 200 ms deadline.
 */
const diskPressureSlowdown = 2;
export const drills = {
	'app-outage': {
		name: 'Signal loss',
		asset: 'One application server',
		detail: 'A server loses power during peak traffic. Healthy routes can still accept work.',
		duration: 12,
	},
	'disk-pressure': {
		name: 'Disk pressure',
		asset: 'Primary storage',
		detail:
			'Background compaction halves primary throughput. Cache hits and replica reads keep their usual speed.',
		duration: 15,
	},
	'sink-outage': {
		name: 'Sink disconnect',
		asset: 'Analytics sink',
		detail:
			'The reporting store drops offline while clicks continue. Accepted events must survive the interruption.',
		duration: 10,
	},
} as const;
/** Identity and simulated interval of a fault at one machine. */
export interface TargetFault {
	target: string;
	label: string;
	start: number;
	end: number;
}
export interface Incident extends TargetFault {
	kind: Hazard;
	seed: number;
}

const earliestPlannedIncident = 19;
const latestPlannedIncident = 31;
export function planIncident(
	kind: Hazard,
	seed: number,
	targets: { id: string; label: string }[],
): Incident {
	let state = seed >>> 0;
	function draw() {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = Math.imul(state ^ (state >>> 15), state | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	}
	const start = earliestPlannedIncident + Math.floor(draw() * (latestPlannedIncident - earliestPlannedIncident + 1));
	const pool = [...targets].sort((a, b) => a.id.localeCompare(b.id));
	const target = pool[Math.floor(draw() * pool.length)];
	return {
		kind,
		seed,
		start,
		end: start + drills[kind].duration,
		target: target?.id ?? '',
		label: target?.label ?? 'No deployed target',
	};
}
export function inWindow(event: Incident, ms: number) {
	return ms >= event.start * 1000 && ms < event.end * 1000;
}
export function endOfService(begin: number, baseMs: number, event: Incident | null, id: string) {
	if (event?.kind !== 'disk-pressure' || event.target !== id) return begin + baseMs;
	const start = event.start * 1000,
		end = event.end * 1000;
	const before = Math.min(baseMs, Math.max(0, start - begin));
	const slow = Math.min((baseMs - before) * diskPressureSlowdown, Math.max(0, end - Math.max(begin, start)));
	return begin + baseMs + slow * (1 - 1 / diskPressureSlowdown);
}
