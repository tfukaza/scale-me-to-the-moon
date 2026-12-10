// Run with node tools/audio/signal-drift.mjs to render the scenario music loop.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const sampleRate = 32000;
const measure = process.argv.includes('--measure');
const beat = 60 / (measure ? 126 : 92);
const tau = 2 * Math.PI;
const chords = {
	Dm9: [38, [53, 57, 60, 64]],
	Bbmaj7: [34, [53, 57, 62, 65]],
	Fmaj9: [41, [52, 55, 57, 60]],
	Cadd9: [36, [52, 55, 62, 67]],
	Gm9: [43, [53, 57, 58, 62]],
	A7sus: [45, [55, 57, 62, 64]],
	A7: [45, [55, 57, 61, 64]],
};
const bars = [
	'Dm9', 'Bbmaj7', 'Fmaj9', 'Cadd9', 'Dm9', 'Bbmaj7', 'Gm9', 'A7sus',
	'Dm9', 'Bbmaj7', 'Fmaj9', 'Cadd9', 'Gm9', 'Bbmaj7', 'A7sus', 'A7',
	'Bbmaj7', 'Cadd9', 'Dm9', 'Fmaj9', 'Gm9', 'Bbmaj7', 'A7sus', 'A7',
];
// Beat offset, MIDI pitch, and length in beats for the lead.
const phrases = [
	[[0.75, 69, 0.5], [1.5, 72, 0.5], [2.25, 76, 1.25]],
	[[0.5, 74, 1], [2, 72, 0.5], [2.75, 69, 0.85]],
	[[1, 67, 0.5], [1.75, 69, 0.5], [2.5, 72, 1]],
	[[0.5, 71, 0.5], [1.5, 67, 1.4]],
	[[0.75, 69, 0.5], [1.5, 72, 0.5], [2.25, 77, 1.25]],
	[[0.5, 76, 0.5], [1.5, 74, 1.25]],
	[[0.75, 70, 0.6], [1.75, 69, 0.55], [2.75, 67, 0.8]],
	[[1, 64, 1.7]],
];
const frames = Math.round(bars.length * 4 * beat * sampleRate);
const left = new Float32Array(frames);
const right = new Float32Array(frames);
let seed = 92;

function noise() {
	seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
	return seed / 4294967296 - 0.5;
}

function render(position, length, pan, sample) {
	const start = Math.round(position * beat * sampleRate);
	const duration = length * beat;
	for (let i = 0; i < duration * sampleRate; i++) {
		const t = i / sampleRate;
		const envelope = Math.min(1, t / 0.008, (duration - t) / 0.055);
		const value = sample(t) * envelope;
		const frame = (start + i) % frames;
		left[frame] += value * (1 - pan);
		right[frame] += value * (1 + pan);
	}
}

function note(voice, pitch, position, length, level, pan) {
	const frequency = 440 * 2 ** ((pitch - 69) / 12);
	render(position, length, pan, t => {
		const phase = tau * frequency * t;
		if (voice === 'bass')
			return level * Math.exp(-1.8 * t) * (Math.sin(phase) + 0.26 * Math.sin(phase * 2));
		if (voice === 'keys')
			return level * Math.exp(-2.8 * t) * Math.sin(phase + 1.3 * Math.exp(-6 * t) * Math.sin(2 * phase));
		return level * Math.exp(-1.7 * t) * (Math.sin(phase) + 0.16 * Math.sin(3 * phase)) *
			(0.92 + 0.08 * Math.sin(tau * 4.5 * t));
	});
}

function kick(position) {
	render(position, 0.48, 0, t => {
		const phase = tau * (47 * t + 2.4 * (1 - Math.exp(-29 * t)));
		return 0.25 * Math.exp(-16 * t) * Math.sin(phase);
	});
}

function percussion(position, length, level, pan) {
	let previous = 0;
	render(position, length, pan, t => {
		const current = noise();
		const high = current - previous;
		previous = current;
		return level * high * Math.exp(-4 * t / (length * beat));
	});
}

if (measure) {
	const bass = [38, 38, 41, 40, 39, 38, 33, 37];
	for (let bar = 0; bar < 24; bar++) {
		const at = bar * 4, root = bass[bar % bass.length];
		for (const [i, step] of [0, 7, 10, 6].entries()) {
			note('bass', root + step, at + i, 0.8, 0.22, -0.08);
			percussion(at + i + 0.66, 0.24, 0.072, 0.24);
		}
		for (const offset of [1, 3]) percussion(at + offset, 0.48, 0.11, -0.24);
		for (const pitch of [root + 15, root + 22, root + 26])
			note('keys', pitch, at + (bar % 2 ? 2.66 : 0.66), 1.15, 0.085, 0.13);
		if (bar % 4 === 3) note('keys', root + 32, at + 3.66, 0.45, 0.12, -0.18);
	}
} else for (const [bar, symbol] of bars.entries()) {
	const start = bar * 4;
	const [root, voicing] = chords[symbol];
	const breakdown = bar >= 16 && bar < 20;
	note('bass', root, start, 1.6, 0.19, 0);
	note('bass', root, start + 2.5, 0.95, 0.15, 0);
	if (!breakdown) {
		note('bass', root + 12, start + 1.75, 0.45, 0.12, 0);
		kick(start);
		kick(start + 2.5);
	}
	for (const [i, pitch] of voicing.entries()) {
		note('keys', pitch, start + 0.035 * i, 2.65, 0.054, -0.28 + i * 0.14);
		note('keys', pitch, start + 2.75 + 0.018 * i, 1.5, 0.033, -0.28 + i * 0.14);
	}
	for (const offset of [0.5, 1.5, 2.5, 3.5])
		percussion(start + offset, 0.14, 0.045, 0.26);
	percussion(start + 1, 0.34, breakdown ? 0.06 : 0.12, -0.16);
	percussion(start + 3, 0.34, breakdown ? 0.06 : 0.12, -0.16);
	const phrase = phrases[bar % phrases.length];
	for (const [offset, pitch, length] of phrase) {
		const melodyPitch = breakdown ? pitch - 12 : pitch;
		note('lead', melodyPitch, start + offset, length, 0.095, 0.14);
		note('lead', melodyPitch, start + offset + 0.75, length, 0.031, -0.43);
	}
}

const pcm = Buffer.alloc(frames * 4);
for (let i = 0; i < frames; i++) {
	pcm.writeInt16LE(Math.round(30000 * Math.tanh(1.6 * left[i])), i * 4);
	pcm.writeInt16LE(Math.round(30000 * Math.tanh(1.6 * right[i])), i * 4 + 2);
}
const path = fileURLToPath(new URL(measure ? '../../app/static/sounds/pressure-test.mp3' : '../../app/static/sounds/signal-drift.mp3', import.meta.url));
const result = spawnSync('ffmpeg', [
	'-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', String(sampleRate),
	'-ac', '2', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-q:a', '4', '-metadata', measure ? 'title=Pressure Test' : 'title=Signal Drift', path,
], { input: pcm });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(String(result.stderr));
