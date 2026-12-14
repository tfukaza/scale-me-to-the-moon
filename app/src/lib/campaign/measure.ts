import type { Mission } from './runtime';
import type { MeasureSample, RunEvent } from '../measure/run';

const faultActions = new Set(['failure', 'fail-writer', 'cut', 'cut-public', 'cut-replica', 'lose-output', 'lose-index', 'isolate', 'pause']);
/** A sample of a campaign measurement. `metrics` is set where the journal read the run's meters. */
export interface CampaignSample extends MeasureSample {
	metrics?: Readonly<Record<string, number>>;
}

/**
 * The journal of a campaign measurement: one sample per interval of the run, so the host loop can advance the run
 * exactly as far as the playhead. Scheduled actions and the run's own events are reported in the interval they
 * happen in. The slower readings (status rows, changed meters, targets crossed) are taken at about ninety evenly
 * spaced points of the run, whatever the playback speed. Dispatch stays with the scenario clock.
 */
export function* campaignFrames(mission: Mission, run: ReturnType<Mission['start']>, replayBoundary?: number): Generator<CampaignSample, void> {
	const actions = run.actions.length ? run.actions : mission.events ?? [];
	const planned = [
		...(run.planned ?? []),
		...actions.map(({ at, action }) => ({ at: at / 1000, label: action.replaceAll('-', ' ') })),
	].sort((a, b) => a.at - b.at);
	let cursor = 0;
	let previous = run.liveSnapshot();
	let lastSample = previous;
	let nextSample = 0;
	let lastStatus = new Map<string, string | undefined>();
	const total = run.duration / 1000;
	const every = Math.max(1, Math.ceil(run.duration / run.interval / 90));
	let sinceReading = 0;
	while (!run.done) {
		const start = run.time;
		const events: RunEvent[] = [];
		run.step();
		while (cursor < actions.length && actions[cursor].at < run.time) {
			const { at, action } = actions[cursor++];
			events.push({ at: at / 1000, kind: faultActions.has(action) ? 'device' : 'traffic',
				label: 'Scheduled ' + action.replaceAll('-', ' '), critical: faultActions.has(action) });
		}
		events.push(...run.events());
		const sample: CampaignSample = { elapsed: run.time / 1000, total, stepSeconds: (run.time - start) / 1000, stage: mission.title, events, planned };
		if (++sinceReading < every && !run.done && run.time !== replayBoundary) {
			yield sample;
			continue;
		}
		sinceReading = 0;
		const time = run.time / 1000;
		const nextStatus = new Map<string, string | undefined>();
		for (const row of run.visuals() ?? []) {
			nextStatus.set(row.label, row.status);
			if (lastStatus.has(row.label) && row.status === lastStatus.get(row.label)) continue;
			events.push({ at: time, kind: row.status === 'missed' ? 'impact' : 'traffic',
				critical: row.status === 'missed', label: row.label, detail: row.detail });
		}
		lastStatus = nextStatus;
		const metrics = run.liveSnapshot();
		if (time >= nextSample && !run.done) {
			const changed = [...new Set([...(mission.observations ?? []), ...mission.targets.map(t => t.metric)])]
				.filter(key => Number.isFinite(metrics[key]) && metrics[key] !== lastSample[key]).slice(0,3);
			if (changed.length) events.push({at:time, kind:'traffic', label:changed[0] + ' · ' + Number(metrics[changed[0]].toFixed(2)),
				detail:changed.map(key => key + ' · ' + Number(metrics[key].toFixed(2))).join(' / ')});
			lastSample = metrics;
			nextSample = time + total / 6;
		}
		for (const target of mission.targets) {
			const value = metrics[target.metric];
			if (!Number.isFinite(value)) continue;
			if (run.done || (target.maximum && value > target.threshold && !(previous[target.metric] > target.threshold))) {
				const met = target.maximum ? value <= target.threshold : value >= target.threshold;
				events.push({ at: time, kind: run.done ? 'result' : 'impact', critical: !met,
					label: target.metric + ' · ' + Number(value.toFixed(2)),
					detail: (target.maximum ? 'Maximum ' : 'Minimum ') + target.threshold });
			}
		}
		previous = metrics;
		sample.metrics = metrics;
		yield sample;
	}
}
