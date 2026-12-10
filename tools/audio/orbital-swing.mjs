// Run with node tools/audio/orbital-swing.mjs to render the original title and gameplay loop.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const sampleRate = 32000;
const beat = 60 / 76;
const swing = 0.64;
const tau = 2 * Math.PI;

// Root, piano voicing, and four walking-bass notes. The middle eight climb into F.
const chords = {
	C6: [36, [52, 57, 62, 67], [36, 40, 43, 44]],
	Am9: [33, [48, 55, 59, 64], [45, 43, 40, 39]],
	Dm9: [38, [53, 57, 60, 64], [38, 41, 45, 44]],
	G13: [31, [53, 57, 59, 64], [43, 38, 35, 37]],
	Em7: [40, [50, 55, 59, 64], [40, 43, 47, 46]],
	A7: [33, [49, 55, 58, 64], [45, 40, 37, 39]],
	F6: [41, [52, 57, 60, 67], [41, 45, 48, 47]],
	Fm6: [41, [50, 56, 60, 67], [41, 44, 48, 47]],
	Gm9: [31, [53, 58, 62, 69], [43, 46, 50, 49]],
	C13: [36, [52, 58, 62, 69], [48, 43, 40, 42]],
	D9: [38, [54, 57, 60, 64], [38, 42, 45, 46]],
};
const bars = [
	'C6','Am9','Dm9','G13','Em7','A7','Dm9','G13',
	'C6','Am9','Dm9','G13','F6','Fm6','C6','G13',
	'Gm9','C13','F6','F6','Fm6','Fm6','Em7','A7',
	'Dm9','G13','Em7','A7','Dm9','G13','C6','G13',
];

// Vibraphone phrases, in swung eighths. Space at the end of a phrase lets the trio answer.
const phrases = [
	[[1,67],[3,69],[4,76],[7,74]], [[0,71],[4,67]], [[1,69],[3,72],[6,76]], [[0,74],[5,71]],
	[[2,67],[3,71],[5,74]], [[0,76],[3,73]], [[0,72],[3,69],[5,65]], [],
	[[1,67],[3,69],[4,76],[7,79]], [[1,76],[4,71]], [[2,72],[4,69],[7,65]], [[0,67],[3,71]],
	[[1,69],[3,72],[6,76]], [[0,75],[4,72]], [[0,69],[3,67],[4,64]], [],
	[[1,70],[4,74],[7,77]], [[1,76],[4,74]], [[0,72],[3,69],[5,67]], [[3,69],[6,72]],
	[[0,75],[3,72],[5,68]], [[2,67],[5,65]], [[1,67],[4,71],[7,74]], [[0,73],[4,70]],
	[[1,69],[3,72],[4,77]], [[0,76],[3,74],[6,71]], [[1,67],[4,71]], [[0,73],[4,76]],
	[[1,77],[3,74],[5,72]], [[0,71],[4,69],[7,67]], [[0,64],[3,67],[4,69]], [[5,62]],
];
const frames = Math.round(bars.length * 4 * beat * sampleRate);
const left = new Float32Array(frames);
const right = new Float32Array(frames);
let seed = 116;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
function render(start, duration, pan, sample) {
	const offset = Math.round(start * sampleRate);
	for (let i = 0; i < duration * sampleRate; i++) {
		const t = i / sampleRate;
		const value = sample(t) * Math.min(1, t / 0.003, (duration - t) / 0.024);
		const index = (offset + i) % frames;
		left[index] += value * (1 - pan);
		right[index] += value * (1 + pan);
	}
}
function note(voice, midi, at, length, level) {
	const frequency = 440 * 2 ** ((midi - 69) / 12);
	const pan = { bass: 0, keys: -0.24, vibes: 0.20 }[voice];
	render(at * beat, length * beat, pan, t => {
		const phase = tau * frequency * t;
		if (voice === 'bass') return level * Math.exp(-2.4*t) * (
			Math.sin(phase) + 0.42*Math.sin(2*phase)*Math.exp(-5*t) + 0.14*Math.sin(3*phase)*Math.exp(-8*t));
		if (voice === 'keys') return level * Math.exp(-2.2*t) * Math.sin(phase + 0.92*Math.exp(-8*t)*Math.sin(2*phase));
		return level * Math.exp(-1.9*t) * (0.92 + 0.08*Math.cos(tau*4*t)) *
			(Math.sin(phase) + 0.33*Math.exp(-8*t)*Math.sin(4*phase));
	});
}
function brush(at, duration, level, pan) {
	let previous = 0;
	render(at * beat, duration, pan, t => {
		const noise = random() - 0.5;
		const high = noise - previous;
		previous = noise;
		return level * high * Math.exp(-5*t/duration);
	});
}
for (const [bar, symbol] of bars.entries()) {
	const start = bar * 4;
	const [, voicing, walk] = chords[symbol];
	const nextRoot = chords[bars[(bar + 1) % bars.length]][0];
	const bridge = bar >= 16 && bar < 24;
	for (let i = 0; i < 4; i++) {
		const pitch = i === 3 ? nextRoot + (walk[2] < nextRoot ? -1 : 1) : walk[i];
		if (bridge || i % 2 === 0 || (bar % 4 === 3 && i === 3)) {
			note('bass', pitch, start + i, bridge || i === 3 ? 0.85 : 1.65, 0.28);
		}
		if (i % 2) {
			brush(start+i+0.035, 0.48, 0.20, -0.18);
			if (bridge) brush(start+i+swing, 0.13, 0.070, 0.22);
		} else brush(start+i, 0.16, 0.085, 0.23);
	}
	const comp = [[0,2+swing],[swing],[0,2+swing],[1,3]][bar % 4];
	for (const [hit, offset] of comp.entries()) {
		for (const [key, midi] of voicing.entries()) {
			note('keys', midi, start+offset+key*0.013, hit === 0 ? 1.45 : 0.72, 0.069 + random()*0.012);
		}
	}
	for (const [index, [eighth, midi]] of phrases[bar].entries()) {
		const offset = Math.floor(eighth / 2) + (eighth % 2) * swing;
		note('vibes', midi, start+offset+0.022, index === phrases[bar].length-1 ? 1.5 : 0.83, 0.162);
	}
}
// A slightly uneven tape speed bends the whole quartet together. Both modulation
// periods fit the record length so the pitch drift continues across the seam.
function tapeSample(channel, position) {
	const index = Math.floor(position);
	const fraction = position - index;
	const wrapped = (index + frames) % frames;
	return channel[wrapped] * (1 - fraction) + channel[(wrapped + 1) % frames] * fraction;
}
const pcm = Buffer.alloc(frames * 4);
let hiss = 0;
let dust = 0;
for (let i = 0; i < frames; i++) {
	const turn = tau * i / frames;
	const head = i + 17 * Math.sin(43 * turn) + 1.3 * Math.sin(517 * turn);
	const early = head - 1223, late = head - 2647;
	const noise = random() * 2 - 1;
	hiss += 0.42 * (noise - hiss);
	dust *= 0.93;
	if (random() < 3 / sampleRate) dust += noise * 0.12;
	const surface = (0.045 + 0.009 * Math.sin(9 * turn)) * hiss + dust;
	const l = tapeSample(left, head) + 0.16*tapeSample(right, early) + 0.09*tapeSample(left, late);
	const r = tapeSample(right, head) + 0.14*tapeSample(left, early) + 0.10*tapeSample(right, late);
	pcm.writeInt16LE(Math.round(26000*Math.tanh(1.4*l + surface)), i*4);
	pcm.writeInt16LE(Math.round(26000*Math.tanh(1.4*r + surface)), i*4+2);
}
const path = fileURLToPath(new URL('../../app/static/sounds/orbital-swing.mp3', import.meta.url));
const result = spawnSync('ffmpeg', ['-hide_banner','-loglevel','error','-y','-f','s16le','-ar',String(sampleRate),'-ac','2','-i','pipe:0','-codec:a','libmp3lame','-q:a','4','-metadata','title=Orbital Swing',path], { input: pcm });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(String(result.stderr));
