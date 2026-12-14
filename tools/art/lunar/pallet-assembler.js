// The full-sized engine press also accepts a short rocket die. The measured
// top of each cone sets the ram travel, while the engine stays seated.
import { offset, pressFrame, stops } from './pallet-press.js';

export { offset };

export function assemblerFrame(pose, stop) {
	// The foundry reads its adjustable stops synchronously. Restore the
	// standard engine setting even if frame generation fails.
	const original = stops[pose];
	try {
		stops[pose] = stop;
		return pressFrame(pose);
	} finally {
		stops[pose] = original;
	}
}
