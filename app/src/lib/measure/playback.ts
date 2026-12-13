import { beginMeasureMusic } from '$lib/audio/mixer';
import { playCue } from '$lib/audio/cues';
import { RunRecorder, type MeasureSample } from './run';

/** How long one animation frame may spend pulling samples, in real ms. */
const frameBudgetMs = 12;
/** A new alarm cue waits this long after the last one, in real ms. */
const alarmGapMs = 1500;

/**
 * Plays a measurement on the host's pace loop. The loop moves the playhead at the level's pace and the chosen
 * speed and asks the playback to cover it; the playback pulls samples from the trial until the measured model
 * has reached the playhead. It keeps no timer: a measurement advances only when the loop calls `advance`, so
 * pausing the loop pauses the measurement.
 */
export class MeasurePlayback<F extends MeasureSample> {
	private frame?: F;
	private closed = false;
	private finishing = false;
	private nextAlarm = 0;
	private readonly restoreMusic = beginMeasureMusic();

	/**
	 * @param modelTime the simulated ms the measured model has reached, on the clock its traffic is recorded in.
	 *   Without it the playback reads the samples' own clock.
	 */
	constructor(private readonly trial: Generator<F, void>, readonly recorder: RunRecorder,
		private readonly render: (frame: F, critical: boolean) => void, private readonly done: () => void,
		private readonly failed?: (error: unknown) => void, private readonly modelTime?: () => number | undefined,
		private readonly realNow: () => number = () => performance.now()) {}

	/** The simulated ms the measurement has covered. */
	get reached() {
		const frame = this.frame;
		return this.modelTime?.() ?? (frame ? (frame.clockAt ?? frame.elapsed) * 1000 : 0);
	}
	get over() { return this.closed; }

	/** Takes the first sample, so the window has something to show. Returns where the playhead starts, in simulated ms. */
	start() {
		this.pull(true);
		const frame = this.frame;
		if (!frame || frame.unit === 'cases') return this.reached;
		return Math.max(0, this.reached - (frame.stepSeconds ?? 1) * 1000);
	}

	/**
	 * Runs the measurement until it covers `target` simulated ms and returns how far it got. Samples that have no
	 * clock of their own (fault cases) and a measurement told to finish run as fast as one frame's budget allows.
	 */
	advance(target: number) {
		if (this.closed) return this.reached;
		if (this.finishing || this.frame?.unit === 'cases' || this.reached < target) this.pull(false, target);
		return this.reached;
	}

	/** Runs the rest of the measurement without showing it. The loop must keep calling `advance`. */
	finish() { this.finishing = true; }

	cancel() {
		if (this.closed) return;
		try { this.trial.return(); } finally { this.close(); }
	}

	private close() {
		this.closed = true;
		this.restoreMusic();
	}

	private pull(once: boolean, target = 0) {
		const deadline = this.realNow() + frameBudgetMs;
		let shown: F | undefined, alarm = false;
		try {
			do {
				const step = this.trial.next();
				if (step.done) {
					this.close();
					this.done();
					return;
				}
				const frame = this.frame = step.value;
				const critical = this.recorder.record(frame);
				if (this.finishing) continue;
				shown = frame;
				alarm ||= critical;
				if (critical && this.realNow() >= this.nextAlarm) {
					this.nextAlarm = this.realNow() + alarmGapMs;
					// An alarm sounds its cue but never slows the run: the player chose this speed.
					playCue(frame.events?.some(e => e.critical && e.kind === 'device') ? 'fault' : 'alarm');
				} else if (frame.events?.some(e => e.kind === 'recovery')) playCue('online');
			} while (!once && (this.finishing || this.frame?.unit === 'cases' || this.reached < target) && this.realNow() < deadline);
		} catch (error) {
			this.cancel();
			if (this.failed) this.failed(error);
			else throw error;
			return;
		}
		if (shown) this.render(shown, alarm);
	}
}
