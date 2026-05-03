/**
 * Tiny Web Audio wrapper for game sound effects.
 *
 * - One shared AudioContext, lazily created on first use.
 * - Buffer cache keyed by short logical name ("200_notif"), so callers say
 *   `playSfx('200_notif')` and don't deal with URLs.
 * - Polyphonic: each play creates a new BufferSource, so rapid-fire events
 *   layer correctly instead of cutting each other off (which is what
 *   <audio> elements do).
 * - Browser autoplay policy: AudioContexts start `suspended` until a user
 *   gesture. We attach one-shot pointerdown/keydown listeners that call
 *   `resume()` so the first click anywhere unlocks audio.
 *
 * SSR-safe: every entry point bails out cleanly when `window` is undefined.
 */

let ctx: AudioContext | null = null;
const buffers = new Map<string, AudioBuffer>();
const pendingLoads = new Map<string, Promise<void>>();
let resumeListenerAttached = false;

function getContext(): AudioContext | null {
	if (typeof window === 'undefined') return null;
	if (ctx) return ctx;
	const Ctor: typeof AudioContext | undefined =
		window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!Ctor) return null;
	try {
		ctx = new Ctor();
	} catch (e) {
		console.warn('AudioContext unavailable', e);
		return null;
	}
	attachResumeListener();
	return ctx;
}

function attachResumeListener(): void {
	if (resumeListenerAttached || typeof window === 'undefined') return;
	resumeListenerAttached = true;
	const resume = () => { void ctx?.resume(); };
	window.addEventListener('pointerdown', resume, { once: true });
	window.addEventListener('keydown', resume, { once: true });
}

/**
 * Fetch + decode a sound file into the cache. Idempotent: subsequent calls
 * with the same name are no-ops (or await the in-flight load).
 */
export async function loadSfx(name: string, url: string): Promise<void> {
	if (buffers.has(name)) return;
	const inflight = pendingLoads.get(name);
	if (inflight) return inflight;

	const c = getContext();
	if (!c) return;

	const p = (async () => {
		try {
			const res = await fetch(url);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const arr = await res.arrayBuffer();
			const buf = await c.decodeAudioData(arr);
			buffers.set(name, buf);
		} catch (e) {
			console.warn(`loadSfx(${name}) from ${url} failed`, e);
		} finally {
			pendingLoads.delete(name);
		}
	})();
	pendingLoads.set(name, p);
	return p;
}

/**
 * Fire a sound. Silent no-op if the buffer hasn't loaded yet, the audio
 * context is unavailable, or the browser is still blocking audio (the
 * context will unlock on the next user gesture and subsequent calls work).
 */
export function playSfx(name: string, volume = 0.4): void {
	const c = getContext();
	if (!c) return;
	const buf = buffers.get(name);
	if (!buf) return;

	const src = c.createBufferSource();
	src.buffer = buf;
	const gain = c.createGain();
	gain.gain.value = volume;
	src.connect(gain).connect(c.destination);
	src.start(0);
}
