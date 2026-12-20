import type { fiber } from '../fiber';
import { messageHopMs } from '../../game/traffic';
import type { Flight } from './flight-trace';
import { gateRelease, releasedFiber } from './gate-trace';
import { brokerRelease } from './broker-trace';
import { reelRelease } from './encoder';
import type { StationView } from './playback';

export const light = {
	fault: '#ff695e',
	reply: '#a5edff',
	urgent: '#f2a8ab',
	job: '#82e5c4',
	request: '#fff5dc',
};
const duplexLight = { ...light, reply: '#64f6ff' };

export function flightTint(f: Flight, duplex: boolean) {
	return f.light ?? (duplex ? duplexLight : light)[f.emitted];
}

export function beamTint(f: Flight, duplex: boolean) {
	if (f.mixed) return light.fault;
	return f.hue === f.emitted ? flightTint(f, duplex) : (duplex ? duplexLight : light)[f.hue];
}

export function flightRelease(mark: Flight['mark'], stations: readonly Pick<StationView, 'gate' | 'broker' | 'encoder'>[]) {
	const from = mark.loss?.from ?? mark.from;
	const sender = from === undefined ? undefined : stations[from];
	if (sender?.gate?.hasLead(mark)) return gateRelease;
	if (sender?.encoder?.hasReelLead(mark)) return reelRelease;
	return sender?.broker?.hasLead(mark) ? brokerRelease : 0;
}

export function fiberElapsed(elapsed: number, release: number) {
	return release && elapsed < messageHopMs
		? messageHopMs * releasedFiber(elapsed / messageHopMs, release) : elapsed;
}

/** A close-up follows the measured flight with the same tail and polarity. */
export function paintFlight(
	c: CanvasRenderingContext2D, line: ReturnType<typeof fiber> | undefined, f: Flight, duplex: boolean,
	following = false, raised = false, release = 0,
) {
	const palette = duplex ? duplexLight : light;
	const elapsed = fiberElapsed(f.elapsed, release);
	line?.pulse(c, elapsed, f.reverse, beamTint(f, duplex), f.strength,
		f.mixed ? palette.reply : undefined, following, raised);
}
