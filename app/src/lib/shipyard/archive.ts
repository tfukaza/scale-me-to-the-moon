import { paintPostgres, settledQueueShutter } from '../pallet/vault';
import type { Point } from '../game/polyline';
import { finCargo } from './fin-cargo';
import type { Fins } from './contracts';

/** The disk keeps the previous drawing until commit. Reads lift a copy.
 * Both the gallery and the floor pass actual parts to the common hoist. */
export function drawArchive(
	c: CanvasRenderingContext2D,
	vault: CanvasImageSource,
	cargo: HTMLImageElement,
	pivot: Point,
	replica: boolean,
	active: boolean,
	write: boolean,
	progress: number,
	still: boolean,
	stored?: Fins,
	load?: Fins,
	selected = false,
	dark = false,
	waiting = 0,
	refused = false,
) {
	paintPostgres(c, vault, pivot.x, pivot.y, replica, active, write, progress, still, refused, (x, y, moving) => {
		const fins = moving ? load : stored;
		if (!fins) return;
		const opacity = c.globalAlpha;
		if (dark) c.globalAlpha *= 0.45;
		finCargo(c, cargo, x, y, fins, moving && selected);
		c.globalAlpha = opacity;
	}, settledQueueShutter(waiting));
}
