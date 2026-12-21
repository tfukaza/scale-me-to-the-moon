// The simulation owns incident lifetimes. The HUD only chooses which metrics to pin.
export interface MonitorMetric {
	id: string;
	label: string;
	value: string | number;
}

interface MonitorIssue {
	key: string;
	message: string;
	target: string;
	detail?: string;
	critical?: boolean;
}
export interface Bulletin extends MonitorIssue {
	transition?: 'opened' | 'recovered';
	id: number;
	opened: number;
	at: number;
	resolved: boolean;
}
export interface MonitorSnapshot {
	run: object;
	metrics: MonitorMetric[];
	history: Bulletin[];
	bulletin?: Bulletin;
}
const historyLimit = 32;
const bulletinSeconds = 10;

export class CustomerMonitor {
	private readonly run = {};
	private serial = 0;
	private history: Bulletin[] = [];
	private now = 0;

	advance(time: number) {
		this.now = Math.max(this.now, time);
	}
	observe(time: number, issue: MonitorIssue) {
		this.advance(time);
		const open = this.history.find((item) => item.key === issue.key && !item.resolved);
		if (open) {
			Object.assign(open, issue, { at: time, detail: issue.detail, critical: issue.critical });
			return;
		}
		this.add({ ...issue, transition: 'opened', id: ++this.serial, opened: time, at: time, resolved: false });
	}
	resolve(time: number, key: string, message: string, target?: string) {
		this.advance(time);
		const issue = this.history.find((item) => item.key === key && !item.resolved);
		if (!issue) return;
		issue.resolved = true;
		this.add({
			key,
			message,
			target: target ?? issue.target,
			transition: 'recovered',
			id: ++this.serial,
			opened: time,
			at: time,
			resolved: true,
		});
	}
	private add(item: Bulletin) {
		if (this.history.length >= historyLimit) {
			const closed = this.history.findIndex((previous) => previous.resolved);
			this.history.splice(closed < 0 ? 0 : closed, 1);
		}
		this.history.push(item);
	}
	snapshot(metrics: MonitorMetric[], time = this.now): MonitorSnapshot {
		const history = this.history.map((item) => ({ ...item })).reverse();
		let bulletin: Bulletin | undefined;
		for (const item of history) {
			if (time - item.opened >= bulletinSeconds) continue;
			// Resolving an issue creates a newer recovery entry for the same key.
			if (item.resolved && history.some((newer) => newer.id > item.id && newer.key === item.key))
				continue;
			bulletin ??= item;
			if (item.critical && !item.resolved) {
				bulletin = item;
				break;
			}
		}
		return { run: this.run, metrics, history, bulletin };
	}
}

export type EventKind = 'traffic' | 'device' | 'detection' | 'impact' | 'recovery' | 'result';

export interface RunEvent {
	at: number;
	kind: EventKind;
	label: string;
	detail?: string;
	target?: string;
	critical?: boolean;
}
/** Known before playback. Positions use the progress bar unit (seconds by default). */
export interface PlannedEvent { at: number; label: string }
