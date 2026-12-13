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

	/** A measurement of the first incident case, with the playback that plays it. */
	function incidentPlayback(modelTime = false) {
		const test = new IncidentTrial(cases[0], designFor(cases[0]), 851);
		const monitor = new MonitorTransitions(), record = new RunRecorder(851, cases[0].name);
		function* frames(): Generator<MeasureSample, void> {
			while (!test.done) { test.tick(); yield { elapsed:test.time, total:test.duration, stage:test.frames.at(-1)!.phase,
				events:monitor.read(test.dashboard) }; }
		}
		const closed = vi.fn(), shown: number[] = [];
		const player = new MeasurePlayback(frames(), record, frame => shown.push(frame.elapsed), closed, undefined,
			modelTime ? () => test.time * 1000 : undefined);
		return { test, record, player, closed, shown };
	}

	it('records the same incident and score at each playback speed and when finishing early', () => {
		function play(msPerFrame: number | 'skip') {
			const { test, record, player, closed } = incidentPlayback();
			let playhead = player.start();
			if (msPerFrame === 'skip') player.finish();
			for (let frame = 0; !player.over && frame < 100_000; frame++) {
				playhead = Math.min(playhead + (msPerFrame === 'skip' ? 0 : msPerFrame), player.reached + 1);
				player.advance(playhead);
			}
			expect(closed).toHaveBeenCalledOnce();
			return { log: record.log, score: test.result };
		}
		const skipped = play('skip');
		// A slow speed, a fast one, and one that covers several samples in a frame.
		expect(play(4)).toEqual(skipped);
		expect(play(67)).toEqual(skipped);
		expect(play(2600)).toEqual(skipped);
	});

	it('advances a measurement only as far as the playhead, and never by itself', () => {
		vi.useFakeTimers();
		try {
			const { test, player, shown } = incidentPlayback(true);
			// The first sample is taken at once; the playhead starts just before it.
			expect(player.start()).toBe(0);
			expect([test.time, shown]).toEqual([1, [1]]);
			// The measured model already covers the first second.
			expect(player.advance(400)).toBe(1000);
			expect(test.time).toBe(1);
			// A paused loop stops calling: nothing moves, however long the pause.
			vi.advanceTimersByTime(60_000);
			expect(test.time).toBe(1);
			// Three seconds of playhead take three samples; the window is shown the newest.
			expect(player.advance(3400)).toBe(4000);
			expect([test.time, shown]).toEqual([4, [1, 4]]);
			player.cancel();
			expect(player.over).toBe(true);
			expect(player.advance(60_000)).toBe(4000);
		} finally { vi.useRealTimers(); }
	});

	it('plays fault cases one after another without waiting for the playhead', () => {
		const record = new RunRecorder(1, 'Cases');
		function* frames(): Generator<MeasureSample, void> {
			yield { elapsed: 1, total: 1, stage: 'Peak traffic' };
			for (let done = 1; done <= 6; done++)
				yield { elapsed: done, total: 6, stage: 'Incident tests', unit: 'cases', caseLog: { name: 'Case ' + done, events: [], passed: true } };
		}
		const closed = vi.fn();
		const player = new MeasurePlayback(frames(), record, () => {}, closed);
		player.start();
		// The loop holds the playhead at what the model has covered, so each frame asks for a little more.
		let calls = 0;
		for (; !player.over && calls < 100; calls++) player.advance(player.reached + 1);
		// Cases have no clock of their own: they run within a frame's budget, not one per frame.
		expect(calls).toBeLessThan(7);
		expect(closed).toHaveBeenCalledOnce();
		expect(record.log.cases.map(entry => entry.name)).toEqual(['Cases', 'Case 1', 'Case 2', 'Case 3', 'Case 4', 'Case 5', 'Case 6']);
	});

	it('hands a failure in the trial to the host and stops', () => {
		const record = new RunRecorder(1, 'Broken');
		function* frames(): Generator<MeasureSample, void> {
			yield { elapsed: 1, total: 3, stage: 'Sampling' };
			throw new Error('model failed');
		}
		const failed = vi.fn(), closed = vi.fn();
		const player = new MeasurePlayback(frames(), record, () => {}, closed, failed);
		player.start();
		player.advance(5000);
		expect(failed).toHaveBeenCalledOnce();
		expect(closed).not.toHaveBeenCalled();
		expect(player.over).toBe(true);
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
