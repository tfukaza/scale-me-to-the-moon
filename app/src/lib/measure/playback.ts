import { beginMeasureMusic } from '$lib/audio/mixer';
import { playCue } from '$lib/audio/cues';
import { RunRecorder, type MeasureSample } from './run';

/** Playback speed as a multiplier of real time (1 = one simulated second per second), or paused. */
export type Pace = number | 'Paused';
/** Measurements run fast by default; the player can slow down to watch. */
export const measureSpeeds = [1, 2, 4, 8] as const;
export const defaultMeasurePace = 8;
export class MeasurePlayback<F extends MeasureSample> {
	private timer?: ReturnType<typeof setTimeout>;
	private pace: Pace = defaultMeasurePace;
	private frame?: F;
	private nextAlarm = 0;
	private closed = false;
	private readonly restoreMusic = beginMeasureMusic();
	constructor(private readonly trial: Generator<F, void>, readonly recorder: RunRecorder,
		private readonly render: (frame: F, critical: boolean) => void, private readonly done: () => void,
		private readonly failed?: (error: unknown) => void) {}
	start(paused = false) { if (paused) this.pace = 'Paused'; else this.advance(false); }
	setPace(pace: Pace) {
		this.pace = pace;
		clearTimeout(this.timer);
		if (pace !== 'Paused') { if (this.frame) this.schedule(); else this.advance(false); }
	}
	finish() { this.advance(true); }
	cancel() {
		if (this.closed) return;
		try { this.trial.return(); } finally { this.close(); }
	}
	private close() {
		this.closed = true;
		clearTimeout(this.timer);
		this.restoreMusic();
	}
	private advance(finish: boolean) {
		if (this.closed) return;
		clearTimeout(this.timer);
		const deadline = performance.now() + 16;
		try {
			do {
				const step = this.trial.next();
				if (step.done) { this.close(); this.done(); return; }
				const frame = step.value;
				const critical = this.recorder.record(frame);
				this.frame = frame;
				if (!finish) {
					if (critical && performance.now() >= this.nextAlarm) {
						this.nextAlarm = performance.now() + 1500;
						const cue = frame.events?.some(e => e.critical && e.kind === 'device') ? 'fault' : 'alarm';
						playCue(cue);
					} else if (frame.events?.some(e => e.kind === 'recovery')) playCue('online');
					this.render(frame, critical);
				} else if (performance.now() >= deadline) {
					this.timer = setTimeout(() => this.advance(true), 0);
					return;
				}
			} while (finish);
			this.schedule();
		} catch (error) { this.cancel(); if (this.failed) this.failed(error); else throw error; }
	}
	private schedule() {
		const frame = this.frame;
		if (!frame || this.closed) return;
		const speed = typeof this.pace === 'number' ? Math.max(this.pace, 0.01) : 1;
		// An alarm sounds its cue but never slows the run: the player chose this speed.
		const delay = frame.unit === 'cases' ? 0 : (frame.stepSeconds ?? 1) * 1000 / speed;
		this.timer = setTimeout(() => this.advance(false), delay);
	}
}
