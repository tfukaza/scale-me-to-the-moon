import { effectsOutput } from './mixer';

// The draft is in projected floor pixels, independent of camera zoom.
export function stretchPitch(length: number) {
	return 175 + 100 * length / (length + 320);
}

function makeVoice(output: GainNode, pitch: number) {
	const ctx = output.context;
	const tone = ctx.createOscillator();
	const wobble = ctx.createOscillator();
	const depth = ctx.createGain();
	const volume = ctx.createGain();
	tone.type = 'triangle';
	tone.frequency.value = pitch * 0.83;
	wobble.frequency.value = 8;
	depth.gain.value = 34; // cents
	volume.gain.value = 0;
	wobble.connect(depth).connect(tone.detune);
	tone.connect(volume).connect(output);
	tone.onended = () => {
		tone.disconnect();
		wobble.disconnect();
		depth.disconnect();
		volume.disconnect();
	};
	tone.start();
	wobble.start();
	return { tone, wobble, volume, until: 0 };
}

/** One elastic voice per moving plug. Pointer events extend the note instead of stacking plucks. */
export class CableStretch {
	private voice?: ReturnType<typeof makeVoice>;

	move(length: number) {
		const output = effectsOutput();
		if (!output || length <= 0) {
			this.stop();
			return;
		}
		const now = output.context.currentTime;
		const pitch = stretchPitch(length);
		let voice = this.voice;
		if (!voice || voice.tone.context !== output.context || now >= voice.until) {
			this.voice = voice = makeVoice(output, pitch);
		}
		const { tone, wobble, volume } = voice;
		tone.frequency.setTargetAtTime(pitch, now, 0.035);
		volume.gain.cancelScheduledValues(now);
		volume.gain.setTargetAtTime(0.065, now, 0.008);
		// Schedule the tail on the audio clock so even one small move gets a complete sound.
		volume.gain.setTargetAtTime(0, now + 0.045, 0.024);
		voice.until = now + 0.24;
		tone.stop(voice.until);
		wobble.stop(voice.until);
	}

	stop() {
		const voice = this.voice;
		this.voice = undefined;
		if (!voice) return;
		const now = voice.tone.context.currentTime;
		if (now >= voice.until) return;
		voice.volume.gain.cancelScheduledValues(now);
		voice.volume.gain.setTargetAtTime(0, now, 0.005);
		voice.tone.stop(now + 0.035);
		voice.wobble.stop(now + 0.035);
	}
}
