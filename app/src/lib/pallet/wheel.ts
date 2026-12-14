import { stamp } from './cargo';
import type { Yard } from './yard';
import frames from './wheel.json';

export const wheelArt = '/machines/pallet-wheel.png';

// The catch holds its pin through the roller release. The next pin comes
// under the tooth after a third of a revolution. A solo pickup skips both.
const release = 10;
export function grippedTurn(yard: Yard) {
	const job = yard.routed;
	return job && yard.engine.now - job.dispatched < release ? job.turn : -1;
}

export function wheelFrame(yard: Yard, still: boolean) {
	const pins = yard.layout.turns;
	if (pins?.length !== 3 || yard.layout.policy !== 'weighted') return;
	const job = yard.routed;
	let index = yard.nextTurn,
		pose = 0;
	if (job && job.turn >= 0) {
		const elapsed = yard.engine.now - job.dispatched - release;
		const step = Math.max(0, Math.floor(elapsed / 3));
		if (step < frames[0].length && (!still || elapsed < 0)) {
			index = job.turn;
			pose = step;
		}
	}
	let mask = 0;
	for (let i = 0; i < 3; i++) if (pins[(index + i) % 3]) mask |= 1 << i;
	return frames[mask][pose];
}

export function drawWheel(
	c: CanvasRenderingContext2D,
	art: HTMLImageElement,
	x: number,
	y: number,
	yard: Yard,
	still: boolean,
) {
	const frame = wheelFrame(yard, still);
	if (frame) stamp(c, art, x, y, frame);
}
