import { stamp } from '../cargo';
import type { Fitted } from './types';
import type { WorkerTrace } from './worker-trace';
import { agent, base, boot, clamp, empty, fault, head, sidecar, support, upgrade, video, web } from './pod-rack.json';

export const podArt = '/machines/pallet-pods.png';
type Host = NonNullable<Fitted['host']>;
type Pod = Host['placements'][number]['pods'][number];

function housing(pod: Pod | undefined, unit: number, assembly = false) {
	if (!pod) return empty;
	if (pod.failed) return fault;
	if (!pod.ready) return boot;
	if (pod.sidecar && unit === pod.offset + pod.units - 1) return sidecar;
	if (unit !== pod.offset) return support;
	switch (pod.image) {
		case 'nodejs': return pod.version === 2 ? upgrade : web;
		case 'ffmpeg': return assembly ? head : video;
		case 'otel': return agent;
		default: return head;
	}
}

// Short web calls can outnumber the marks shown in the inspector. Index
// their measured intervals once, without adding another trace per request.
type Interval = NonNullable<Host['busy']>[number];
class Visits {
	readonly times: Interval[] = [];
	private cursor = 0;
	phase(now: number) {
		const { times } = this;
		while (this.cursor && times[this.cursor][0] > now) this.cursor--;
		while (this.cursor + 1 < times.length && times[this.cursor + 1][0] <= now) this.cursor++;
		const [start, end] = times[this.cursor];
		return now >= start && now < end ? (now - start) / (end - start) : -1;
	}
}

// The housing bolts to the existing server's four twist locks. One round
// distributor per Pod, followed by its extra cooling blades. A long job
// cycles all its blades together and releases them on the measured finish.
export function podRack(host: Host, worker?: WorkerTrace) {
	const count = host.capacity;
	const cols = count > 5 ? Math.ceil(count / 2) : count;
	const rows = Math.ceil(count / cols);
	const wide = count >= 3;
	const visits = new Map<number, Visits>();
	for (const interval of host.busy ?? []) {
		const slot = interval[2];
		if (!visits.has(slot)) visits.set(slot, new Visits());
		visits.get(slot)!.times.push(interval);
	}
	const mounts = Array.from({ length: count }, (_, slot) => {
		const row = Math.floor(slot / cols);
		// Continue around the end so a Pod straddling both rows stays together.
		const column = row % 2 ? cols - 1 - (slot % cols) : slot % cols;
		const u = column * (cols <= 3 ? 2 : 1) - (cols <= 3 ? cols - 1 : Math.floor(cols / 2));
		const v = row * 2 - (rows - 1);
		return { slot, dx: (u - v) * 12, dy: (u + v) * 7 };
	});
	const backToFront = [...mounts].sort((a, b) => a.dy - b.dy);
	const poses = host.placements.map(({ at, pods }) => {
		const blades = backToFront.map(({ slot, dx, dy }) => {
			const pod = pods.find((pod) => slot >= pod.offset && slot < pod.offset + pod.units);
			const index = pod?.slot ?? -1;
			// The bar belongs to the nearer of the two feet, even on the return row.
			let bar: number[] | undefined;
			if (pod?.sidecar) {
				const tail = pod.offset + pod.units - 1;
				if (slot === tail || slot === tail - 1) {
					const mate = mounts[slot === tail ? tail - 1 : tail];
					if (dy > mate.dy) bar = clamp[dx < mate.dx ? 2 : cols <= 3 ? 1 : 0];
				}
			}
			return { dx, dy, index, bar, cells: housing(pod, slot, host.assembly), cpu: visits.get(index) };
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
		for (const { dx, dy, index, cells, cpu, bar } of poses[i].blades) {
			let pose = 0;
			if (cells.length > 1) {
				const progress = cpu?.phase(now) ?? -1;
				if (progress >= 0) pose = cells.length === 2 ? 1 : still ? 5 : 1 + Math.min(7, Math.floor(progress * 8));
				else if (worker?.slots[index]) {
					const travel = (worker.progress[index] * 6) % 1;
					pose = still ? 5 : 1 + Math.round(7 * (1 - Math.abs(2 * travel - 1)));
				}
			}
			stamp(c, sheet, x + dx, mount + dy, cells[pose]);
			if (bar) stamp(c, sheet, x + dx, mount + dy, bar);
		}
	};
}
