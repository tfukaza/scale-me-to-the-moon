import { describe, expect, it, vi } from 'vitest';
import { modelMissions } from '../../campaign/__tests__/model-run';
import { initialSettings } from '../../campaign/runtime';
import { IncidentTrial } from '../../factory/cases/trial';
import { cases, designFor } from '../../factory/cases/catalog';
import { AvailabilityMonitor, MonitorTransitions, RunRecorder, type MeasureSample } from '../run';
import { MeasurePlayback } from '../playback';
import { CustomerMonitor } from '../../factory/monitor';

describe('Measure', () => {
	it('offers real practice requests on every campaign model', () => {
		for (const mission of modelMissions) {
			const run = mission.start(initialSettings(mission), 7143);
			expect(run.roles.length, mission.id).toBeGreaterThan(0);
			for (const role of run.roles) {
				const copy = mission.start(initialSettings(mission), 7143);
				const replies = copy.practice(role, 5);
				expect(replies.length, mission.id + ' · ' + role).toBeGreaterThan(0);
				expect(replies.join(' ')).not.toMatch(/NaN|undefined/);
			}
		}
	}, 30000);

	it('records the same incident and score at each playback speed and when finishing early', () => {
		vi.useFakeTimers();
		try {
			function play(pace: 4 | 1 | 'skip') {
				const test = new IncidentTrial(cases[0], designFor(cases[0]), 851);
				const monitor = new MonitorTransitions(), record = new RunRecorder(851, cases[0].name);
				function* frames(): Generator<MeasureSample, void> {
					while (!test.done) { test.tick(); yield { elapsed:test.time, total:test.duration, stage:test.frames.at(-1)!.phase,
						events:monitor.read(test.dashboard) }; }
				}
				const closed = vi.fn();
				const player = new MeasurePlayback(frames(),record,() => {},closed);
				player.start(); player.setPace('Paused');
				const time = test.time; vi.advanceTimersByTime(2500); expect(test.time).toBe(time);
				if (pace === 'skip') player.finish();
				else player.setPace(pace);
				vi.runAllTimers();
				expect(closed).toHaveBeenCalledOnce();
				return {log:record.log, score:test.result};
			}
			expect(play(4)).toEqual(play('skip'));
			expect(play(1)).toEqual(play('skip'));
		} finally { vi.useRealTimers(); }
	});

	it('detects downtime under demand and closes it on an actual reply', () => {
		const monitor = new AvailabilityMonitor();
		expect(monitor.sample(1, 10, 0)).toBeUndefined();
		expect(monitor.sample(2, 0, 0)).toBeUndefined();
		expect(monitor.sample(3, 10, 0)).toBeUndefined();
		expect(monitor.sample(4, 10, 0)?.kind).toBe('detection');
		expect(monitor.sample(5, 10, 0)).toBeUndefined();
		expect(monitor.sample(6, 10, 1)?.kind).toBe('recovery');
	});
	it('marks coincident events on the scoring timeline and keeps recent events newest first', () => {
		const record = new RunRecorder(17, 'Surge');
		record.record({ elapsed: 0, total: 30, clockAt: 4, stage: 'Warmup' });
		const scoring = { elapsed: 8, total: 30, clockAt: 13, stage: 'Peak traffic' };
		record.record({ ...scoring, events: [
			{ at: 7, kind: 'device', label: 'Primary offline', critical: true },
			{ at: 7, kind: 'impact', label: 'Slow replies' },
			{ at: 11, kind: 'recovery', label: 'Primary restored' },
		] });
		const markers = record.markers(scoring);
		expect(markers.map(marker => marker.at)).toEqual([0, 2, 6, 8]);
		expect(markers[1]).toMatchObject({ critical: true, labels: ['Device · Primary offline', 'Customer impact · Slow replies'] });
		expect(markers[2]).toMatchObject({ recovery: true });
		expect(record.recent().map(event => event.at)).toEqual([13, 11, 7, 7, 4]);
	});

	it('keeps case markers on their own scale', () => {
		const record = new RunRecorder(17, 'Traffic');
		record.record({ elapsed: 5, total: 5, stage: 'Traffic' });
		const caseFrame = { elapsed: 2, total: 3, stage: 'Failover', unit: 'cases' as const };
		record.record({ ...caseFrame, caseLog: { name: 'Failover', passed: false, events: [] } });
		expect(record.markers(caseFrame)).toEqual([{ at: 2, labels: ['Failover'], critical: true }]);
	});
	it('keeps separate timestamps for a recurring incident and its recovery', () => {
		const monitor = new CustomerMonitor(), transitions = new MonitorTransitions();
		const issue = {key:'incident',message:'Probe failed',target:'app'};
		monitor.observe(3,issue);
		expect(transitions.read(monitor.snapshot([]))[0]).toMatchObject({at:3,kind:'detection'});
		monitor.observe(4,issue);
		expect(transitions.read(monitor.snapshot([]))).toEqual([]);
		monitor.resolve(6,'incident','Probe recovered');
		expect(transitions.read(monitor.snapshot([]))[0]).toMatchObject({at:6,kind:'recovery'});
	});
});
