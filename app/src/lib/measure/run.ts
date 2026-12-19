import type { MonitorSnapshot } from '../factory/monitor';

export type EventKind = 'traffic' | 'device' | 'detection' | 'impact' | 'recovery' | 'result';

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
