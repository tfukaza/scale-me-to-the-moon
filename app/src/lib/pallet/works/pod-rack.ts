import { stamp } from '../cargo';
import type { Fitted } from './types';
import type { WorkerTrace } from './worker-trace';
import { base, boot, empty, head, support } from './pod-rack.json';

export const podArt = '/machines/pallet-pods.png';
type Host = NonNullable<Fitted['host']>;

// The housing bolts to the existing server's four twist locks. One round
// distributor per Pod, followed by its extra cooling blades. A long job
// cycles all its blades together and releases them on the measured finish.
export function podRack(host: Host, worker?: WorkerTrace) {
	const count = host.capacity;
	const cols = Math.min(5, count);
	const rows = Math.ceil(count / cols);
	const wide = count >= 3;
	const mounts = Array.from({ length: count }, (_, slot) => {
		const row = Math.floor(slot / cols);
		// Continue around the end so a Pod straddling both rows stays together.
		const column = row % 2 ? cols - 1 - (slot % cols) : slot % cols;
		const u = column * (cols <= 3 ? 2 : 1) - (cols <= 3 ? cols - 1 : Math.floor(cols / 2));
		const v = row * 2 - (rows - 1);
		return { slot, dx: (u - v) * 12, dy: (u + v) * 7 };
	}).sort((a, b) => a.dy - b.dy);
	const poses = host.placements.map(({ at, pods }) => {
		const blades = mounts.map(({ slot, dx, dy }) => {
			const pod = pods.find((pod) => slot >= pod.offset && slot < pod.offset + pod.units);
			const cells = !pod ? empty : !pod.ready ? boot : slot === pod.offset ? head : support;
			return { dx, dy, index: pod?.slot ?? -1, cells };
		});
		return { at, blades };
	});
	let i = 0;
	return (c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number, now: number, still: boolean) => {
		while (i && poses[i].at > now) i--;
		while (i + 1 < poses.length && poses[i + 1].at <= now) i++;
		// stamp() already includes the common sixteen-pixel deck rise.
		const mount = y - 38;
		stamp(c, sheet, x, mount, base[Number(wide)]);
		for (const { dx, dy, index, cells } of poses[i].blades) {
			let pose = 0;
			if (cells.length > 1 && worker?.slots[index]) {
				const travel = (worker.progress[index] * 6) % 1;
				pose = still ? 5 : 1 + Math.round(7 * (1 - Math.abs(2 * travel - 1)));
			}
			stamp(c, sheet, x + dx, mount + dy, cells[pose]);
		}
	};
}
