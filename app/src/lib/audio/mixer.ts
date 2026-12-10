import { writable } from 'svelte/store';

type Channel = 'music' | 'effects';
type MusicTrack = 'title' | 'scenario' | 'measure';
const trackFiles: Record<MusicTrack, string> = {
	measure: '/sounds/pressure-test.mp3',
	title: '/sounds/orbital-swing.mp3',
	scenario: '/sounds/signal-drift.mp3',
};
const storageKey = 'moon-audio';
let settings = { music: true, effects: true };
const preferences = writable(settings);
export const audioSettings = { subscribe: preferences.subscribe };

let context: AudioContext | undefined;
let effects: GainNode | undefined;
let track: MusicTrack = 'title';
let music: { track: MusicTrack; source: AudioBufferSourceNode; gain: GainNode } | undefined;
const scores = new Map<MusicTrack, Promise<AudioBuffer>>();
let active = false;
let unlocked = false;

export function audioContext() {
	if (typeof window === 'undefined') return;
	if (!context) {
		const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Audio) return;
		try {
			context = new Audio();
			effects = context.createGain();
			effects.gain.value = Number(settings.effects);
			effects.connect(context.destination);
		} catch { return; }
	}
	return context;
}

export function effectsOutput() {
	if (active && unlocked && context?.state === 'running' && settings.effects && !document.hidden) return effects;
}

function stopMusic() {
	if (!music) return;
	const { source, gain } = music;
	const now = source.context.currentTime;
	gain.gain.cancelScheduledValues(now);
	gain.gain.setTargetAtTime(0, now, 0.008);
	source.stop(now + 0.05);
	music = undefined;
}

async function startMusic() {
	const ctx = context;
	const requested = measuring ? 'measure' : track;
	if (!ctx || !active || !unlocked || !settings.music || music?.track === requested || document.hidden) return;
	let score = scores.get(requested);
	if (!score) {
		score = fetch(trackFiles[requested]).then(async response => {
			if (!response.ok) throw new Error('Music unavailable');
			return ctx.decodeAudioData(await response.arrayBuffer());
		});
		scores.set(requested, score);
	}
	try {
		const buffer = await score;
		if (ctx !== context || !active || !settings.music || (measuring ? 'measure' : track) !== requested || music?.track === requested || document.hidden) return;
		stopMusic();
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.playbackRate.value = requested === 'measure' ? tempo : 1;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, ctx.currentTime);
		gain.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 0.12);
		source.connect(gain).connect(ctx.destination);
		source.onended = () => { source.disconnect(); gain.disconnect(); };
		source.start();
		music = { track: requested, source, gain };
	} catch {
		if (scores.get(requested) === score) scores.delete(requested);
	}
}

let measuring = false;
let tempo = 1;
let generation = 0;
export function beginMeasureMusic() {
	const id = ++generation;
	measuring = true;
	tempo = 1;
	stopMusic();
	void startMusic();
	return () => {
		if (id !== generation) return;
		measuring = false;
		stopMusic();
		void startMusic();
	};
}
export function setMeasureTempo(rate: number) {
	if (tempo === rate) return;
	tempo = rate;
	if (music?.track === 'measure') music.source.playbackRate.setTargetAtTime(rate, music.source.context.currentTime, 0.1);
}

export function setMusicTrack(next: MusicTrack) {
	track = next;
	void startMusic();
}

export function toggleChannel(channel: Channel) {
	settings = { ...settings, [channel]: !settings[channel] };
	preferences.set(settings);
	try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* Session preferences still apply. */ }
	if (effects && channel === 'effects') {
		effects.gain.setTargetAtTime(Number(settings.effects), effects.context.currentTime, 0.006);
	}
	if (channel === 'music') {
		if (settings.music) void startMusic();
		else stopMusic();
	}
}

export function mountMixer() {
	try {
		const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
		settings = { music: saved?.music !== false, effects: saved?.effects !== false };
		preferences.set(settings);
	} catch { /* Storage is optional. */ }
	active = true;
	if (effects) effects.gain.value = Number(settings.effects);

	function wake() {
		if (document.hidden) return;
		unlocked = true;
		const ctx = audioContext();
		if (!ctx) return;
		if (ctx.state !== 'running') void ctx.resume().catch(() => {});
		void startMusic();
	}
	function visibility() {
		if (document.hidden) void context?.suspend().catch(() => {});
		else if (unlocked) wake();
	}
	const events = ['pointerdown', 'pointerup', 'keydown', 'click'] as const;
	for (const event of events) window.addEventListener(event, wake, true);
	document.addEventListener('visibilitychange', visibility);
	return () => {
		active = unlocked = false;
		for (const event of events) window.removeEventListener(event, wake, true);
		document.removeEventListener('visibilitychange', visibility);
		stopMusic();
		void context?.close().catch(() => {});
		context = undefined;
		effects = undefined;
		scores.clear();
	};
}
