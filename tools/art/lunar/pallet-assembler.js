// The full-sized engine press also accepts a short rocket die. The measured
// top of each cone sets the ram travel, while the engine stays seated.
import { offset, pressFrame } from './pallet-press.js';
import { dark, iron, nickel } from './mechanics.js';

export { offset };

export function assemblerFrame(pose, stop, feeder) {
	if (!feeder) return pressFrame(pose, stop);
	// Once the engine is seated the main carriage must stay locked. A
	// separate telescoping shoe delivers the cone from the left column.
	const [gap, lift, stroke] = stop;
	return pressFrame(pose, [0, 0, stroke], ({ bed, inset, pixel, box, post, ring }) => {
		const home = -22;
		const x = gap ? -gap : home;
		const top = bed + lift * pixel;
		post(home, inset, bed - 3, 6, 3, iron);
		if (lift) {
			post(home, inset, bed, 2.5, top - bed - 2, nickel);
			box((x + home) / 2, inset, top - 2, x - home + 5, 4, 2, iron);
		}
		post(x, inset, top, 5.5, 1, dark);
		ring(x, inset, top, 6, 1, nickel);
	});
}
