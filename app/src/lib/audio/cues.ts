import { effectsOutput } from './mixer';

// Pitched, short mallet sounds leave room for the score and for each other.
const cues = {
	select: [79],
	alarm: [70, 64, 63],
	fault: [51, 44],
	install: [48, 55, 64],
	connect: [72, 79],
	online: [60, 67, 74],
	goal: [67, 71, 74, 79],
	scenario: [67, 71, 74, 79, 76, 81, 83, 86],
	miss: [65, 62],
	complete: [67, 67],
	// Pulling a cable: lift the plug, click onto a building, push it home.
	grab: [74],
	snap: [86],
	unplug: [79, 72],
	drop: [55],
	// A tray falls off a belt or jams on a module that refuses it.
	spill: [58, 49],
} as const;
const quick = new Set<keyof typeof cues>(['select', 'grab', 'snap', 'drop', 'spill']);
let lastCue = -Infinity;
const brushBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function brushAttack(output: GainNode, level: number) {
	const ctx = output.context;
	let buffer = brushBuffers.get(ctx);
	if (!buffer) {
		buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.12), ctx.sampleRate);
		const samples = buffer.getChannelData(0);
		let filtered = 0;
		const cutoff = 1 - Math.exp(-2 * Math.PI * 2600 / ctx.sampleRate);
		for (let i = 0; i < samples.length; i++) {
			const t = i / ctx.sampleRate;
			filtered += cutoff * (Math.random() * 2 - 1 - filtered);
			samples[i] = filtered * Math.min(1, t / 0.004) * Math.exp(-46 * t);
		}
		brushBuffers.set(ctx, buffer);
	}
	const source = ctx.createBufferSource();
	const gain = ctx.createGain();
	source.buffer = buffer;
	gain.gain.value = level;
	source.connect(gain).connect(output);
	source.onended = () => { source.disconnect(); gain.disconnect(); };
	source.start();
}

function strike(output: GainNode, note: number, start: number, duration: number, level: number, type: OscillatorType) {
	const ctx = output.context;
	const source = ctx.createOscillator();
	const envelope = ctx.createGain();
	source.type = type;
	source.frequency.value = 440 * 2 ** ((note - 69) / 12);
	envelope.gain.setValueAtTime(0.0001, start);
	envelope.gain.exponentialRampToValueAtTime(level, start + 0.006);
	envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
	source.connect(envelope).connect(output);
	source.onended = () => { source.disconnect(); envelope.disconnect(); };
	source.start(start);
	source.stop(start + duration);
}

// Two quick impacts: the plug catches high and releases low.

export function playCue(cue: keyof typeof cues) {
	const output = effectsOutput();
	if (!output) return;
	const now = performance.now();
	if (quick.has(cue) && now - lastCue < 80) return;
	lastCue = now;
	const start = output.context.currentTime;
	const short = quick.has(cue);
	const win = cue === 'goal' || cue === 'scenario';
	const spacing = win ? 0.095 : cue === 'connect' ? 0.08 : 0.13;
	const notes = cues[cue];
	brushAttack(output, short ? 0.055 : 0.15);
	for (const [i, note] of notes.entries()) {
		// Leave a beat after the shared rising phrase, then resolve the scenario with a chord.
		const at = start + (i + (win && i >= 4 ? 1 : 0)) * spacing;
		const final = win && i === notes.length - 1;
		const duration = final ? 0.8 : win ? 0.43 : short ? 0.065 : 0.31;
		strike(output, note, at, duration, short ? 0.042 : 0.12,
			cue === 'install' || cue === 'miss' ? 'triangle' : 'sine');
		if (win) strike(output, note + 12, at, 0.16, 0.024, 'sine');
		if (final && cue === 'scenario') {
			strike(output, 67, at, 1, 0.09, 'triangle');
			strike(output, 71, at, 0.9, 0.07, 'sine');
		}
	}
}

let lastPull = -Infinity;
/** A soft tick while a cable pays out. It climbs as the lead gets longer. */
export function playPull(length: number) {
	const output = effectsOutput();
	if (!output) return;
	const now = performance.now();
	if (now - lastPull < 45) return;
	lastPull = now;
	brushAttack(output, 0.025);
	strike(output, 60 + Math.min(24, Math.round(length / 40)), output.context.currentTime, 0.05, 0.022, 'triangle');
}
