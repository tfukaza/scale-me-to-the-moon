import type { MonitorSnapshot } from '../factory/monitor';

export type EventKind = 'traffic' | 'device' | 'detection' | 'impact' | 'recovery' | 'result';
export const eventLabels: Record<EventKind,string> = {
	traffic: 'Traffic', device: 'Device', detection: 'Monitor', impact: 'Customer impact', recovery: 'Recovery', result: 'Result',
};
export interface RunEvent {
	at: number;
	kind: EventKind;
	label: string;
	detail?: string;
	target?: string;
	critical?: boolean;
}
export interface CaseLog {
	name: string;
	events: RunEvent[];
	elapsed?: number;
	passed?: boolean;
}
export interface RunLog {
	version: 1;
	seed: number;
	cases: CaseLog[];
}
/** Known before playback. Positions use the progress bar unit (seconds by default). */
export interface PlannedEvent { at: number; label: string }
export interface MeasureSample {
	planned?: readonly PlannedEvent[];
	elapsed: number;
	total: number;
	stage: string;
	events?: readonly RunEvent[];
	caseLog?: CaseLog;
	unit?: 'cases' | 'days';
	/** Seconds simulated between consecutive samples. Playback starts its playhead this far before the first one. */
	stepSeconds?: number;
	/** Clock for journal entries when a progress bar measures only a scoring window. */
	clockAt?: number;
}
export interface MeasureMarker {
	at: number;
	labels: string[];
	critical?: boolean;
	recovery?: boolean;
}
export class RunRecorder {
	readonly log: RunLog;
	private stage = '';
	private readonly caseMarkers = new Map<number, MeasureMarker>();
	constructor(seed: number, name: string) {
		this.log = { version: 1, seed, cases: [{ name, events: [] }] };
	}
	record(frame: MeasureSample) {
		if (frame.caseLog) this.log.cases.push(frame.caseLog);
		if (frame.unit === 'cases') {
			this.caseMarkers.set(frame.elapsed, {
				at: frame.elapsed,
				labels: [frame.caseLog?.name ?? frame.stage],
				critical: frame.caseLog?.passed === false,
			});
			return false;
		}
		this.log.cases[0].elapsed = frame.clockAt ?? frame.elapsed;
		if (frame.stage !== this.stage) {
			this.stage = frame.stage;
			this.append({ at: frame.clockAt ?? frame.elapsed, kind: 'traffic', label: frame.stage });
		}
		let critical = false;
		for (const event of frame.events ?? []) {
			this.append(event);
			critical ||= !!event.critical;
		}
		return critical;
	}
	recent(limit = 8) {
		const events = this.log.cases[this.log.cases.length - 1].events;
		const last = events.slice(-limit);
		const critical = events.findLast(e => e.critical);
		if (critical && last.length && critical.at === last[last.length - 1].at && !last.includes(critical)) last[0] = critical;
		return last.reverse();
	}
	markers(frame: MeasureSample): MeasureMarker[] {
		if (frame.unit === 'cases') return [...this.caseMarkers.values()];
		const start = (frame.clockAt ?? frame.elapsed) - frame.elapsed;
		const markers = new Map<number, MeasureMarker>();
		for (const event of this.log.cases[0].events) {
			const at = Math.max(0, event.at - start);
			if (at > frame.elapsed || at > frame.total) continue;
			let marker = markers.get(at);
			if (!marker) {
				marker = { at, labels: [] };
				markers.set(at, marker);
			}
			marker.labels.push(eventLabels[event.kind] + ' · ' + event.label);
			marker.critical ||= event.critical;
			marker.recovery ||= event.kind === 'recovery';
		}
		return [...markers.values()];
	}
	private append(event: RunEvent) {
		const events = this.log.cases[0].events;
		if (events.length >= 256) {
			if (event.kind === 'traffic') return;
			const index = events.findIndex(item => item.kind === 'traffic');
			if (index < 0) return;
			events.splice(index, 1);
		}
		let index = events.length;
		while (index && events[index - 1].at > event.at) index--;
		events.splice(index, 0, event);
	}
}

/** The monitor gives each opening and recovery a monotonically increasing ID. */
export class MonitorTransitions {
	private lastId = 0;
	read(snapshot: MonitorSnapshot): RunEvent[] {
		const events: RunEvent[] = [];
		for (let i = snapshot.history.length - 1; i >= 0; i--) {
			const issue = snapshot.history[i];
			if (issue.id <= this.lastId) continue;
			this.lastId = issue.id;
			// Resolving an issue also marks its original opening as resolved in the monitor history.
			const recovery = issue.transition ? issue.transition === 'recovered' : issue.resolved;
			const kind = recovery ? 'recovery' : issue.key === 'equipment' ? 'device' : issue.key === 'incident' || issue.key === 'store' ? 'detection' : 'impact';
			events.push({ at: issue.opened, kind, label: issue.message, target: issue.target, detail: issue.detail, critical: !recovery && (issue.critical ?? true) });
		}
		return events;
	}
}

/** Samples one simulated second of public traffic. Idle seconds break a detection window. */
export class AvailabilityMonitor {
	private silentSeconds = 0;
	private down = false;
	sample(at: number, offered: number, delivered: number): RunEvent | undefined {
		this.silentSeconds = offered > 0 && delivered === 0 ? this.silentSeconds + 1 : 0;
		if (!this.down && this.silentSeconds === 2) {
			this.down = true;
			return { at, kind: 'detection', label: 'Public downtime detected', critical: true,
				detail: 'Requests arrived in two consecutive seconds without a successful public reply.' };
		}
		if (this.down && delivered > 0) {
			this.down = false;
			return { at, kind: 'recovery', label: 'Public replies resumed', detail: delivered + ' successful replies this second.' };
		}
	}
}
