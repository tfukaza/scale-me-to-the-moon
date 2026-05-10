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

/**
 * Per-sound concurrent-voice cap. With hundreds of agents triggering the
 * same event in the same frame, naively spawning a BufferSource each time
 * stacks voices and clips/distorts. We instead bound each sound at this
 * many simultaneous voices — over-cap calls are dropped silently. Tune
 * lower if a sound still feels overpowering during big bursts.
 *
 * The cap is intentionally generous (vs. 3) because callers may use
 * `playSfxThrottled` to fire many distinct events per second when the
 * sim is running at high speed; we want the rate-limit to drive cadence,
 * not the voice cap.
 */
const MAX_VOICES_PER_SFX = 6;
const activeVoices = new Map<string, number>();
/** Per-name `performance.now()` of the last accepted play, for rate limiting. */
const lastPlayMs = new Map<string, number>();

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
 * context is unavailable, the browser is still blocking audio (the context
 * will unlock on the next user gesture and subsequent calls work), or the
 * per-sound concurrent-voice cap is already reached.
 */
export function playSfx(name: string, volume = 0.4): void {
	const c = getContext();
	if (!c) return;
	const buf = buffers.get(name);
	if (!buf) return;

	const inflight = activeVoices.get(name) ?? 0;
	if (inflight >= MAX_VOICES_PER_SFX) return;
	activeVoices.set(name, inflight + 1);
	lastPlayMs.set(name, performance.now());

	const src = c.createBufferSource();
	src.buffer = buf;
	const gain = c.createGain();
	gain.gain.value = volume;
	src.connect(gain).connect(c.destination);
	// Decrement the counter when this voice finishes (or errors out) so the
	// slot is freed for the next play. `onended` fires once per source.
	src.onended = () => {
		const n = activeVoices.get(name) ?? 0;
		if (n <= 1) activeVoices.delete(name);
		else activeVoices.set(name, n - 1);
	};
	src.start(0);
}

/**
 * Rate-limited variant: drops the call if the same sound was played
 * within the last `minIntervalMs` (real time). Useful for high-frequency
 * event streams (e.g. 3000 simulation drops in a burst) where you want
 * to *hear* the activity at a controlled cadence rather than a single
 * coalesced blip. `minIntervalMs <= 0` disables the gate, `Infinity`
 * suppresses entirely (used when sim is paused).
 */
export function playSfxThrottled(name: string, minIntervalMs: number, volume = 0.4): void {
	if (!Number.isFinite(minIntervalMs) || minIntervalMs < 0) return;
	const now = performance.now();
	const last = lastPlayMs.get(name) ?? -Infinity;
	if (now - last < minIntervalMs) return;
	playSfx(name, volume);
}
