import { effectsOutput } from './mixer';

// Pitched, short mallet sounds leave room for the score and for each other.
const cues = {
	select: [79],
	alarm: [70, 64, 63],
	fault: [51, 44],
	install: [48, 55, 64],
	connect: [72, 79],
	online: [60, 67, 74],
	pass: [67, 71, 74, 81],
	miss: [65, 62],
	complete: [67, 67],
} as const;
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

export function playCue(cue: keyof typeof cues) {
	const output = effectsOutput();
	if (!output) return;
	const now = performance.now();
	if (cue === 'select' && now - lastCue < 80) return;
	lastCue = now;
	const ctx = output.context;
	const short = cue === 'select';
	const duration = short ? 0.065 : 0.31;
	brushAttack(output, short ? 0.055 : 0.15);
	for (const [i, note] of cues[cue].entries()) {
		const start = ctx.currentTime + i * (cue === 'connect' ? 0.08 : 0.13);
		const source = ctx.createOscillator();
		const envelope = ctx.createGain();
		source.type = cue === 'install' || cue === 'miss' ? 'triangle' : 'sine';
		source.frequency.value = 440 * 2 ** ((note - 69) / 12);
		envelope.gain.setValueAtTime(0.0001, start);
		envelope.gain.exponentialRampToValueAtTime(short ? 0.042 : 0.12, start + 0.006);
		envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		source.connect(envelope).connect(output);
		source.onended = () => { source.disconnect(); envelope.disconnect(); };
		source.start(start);
		source.stop(start + duration);
	}
}

export function playResult(passed?: boolean) {
	if (passed === undefined) playCue('complete');
	else playCue(passed ? 'pass' : 'miss');
}
