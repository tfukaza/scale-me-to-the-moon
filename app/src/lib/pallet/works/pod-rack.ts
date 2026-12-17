import { aperture, box, boxSeat, stamp, tray, traySeat } from '../cargo';
import { atOffset, groundOffset, halfTile, type Foundation, type WorkshopCamera } from './workshop-camera';
import type { Fitted, Mark } from './types';
import type { WorkerTrace } from './worker-trace';
import { agent, base, boot, bootSupport, clamp, empty, fault, head, ram, shuttle, sidecar, support, upgrade, video, web } from './pod-rack.json';

export const podArt = '/machines/pallet-pods.png';
type Host = NonNullable<Fitted['host']>;
type Pod = Host['placements'][number]['pods'][number];
type Read = NonNullable<Host['reads']>[number];

interface Rail {
	x: number;
	y: number;
	width: number;
}

// The slots follow a U around the plate. Omit every seam inside the
// same reservation, including facing slots on the two different rows.
function podRim(pod: Pod, slot: number, cols: number, rows: number) {
	const owns = (i: number) => i >= pod.offset && i < pod.offset + pod.units;
	const returning = slot >= cols;
	const opposite = 2 * cols - 1 - slot;
	const column = returning ? opposite : slot;
	const step = returning ? -1 : 1;
	const left = column > 0 && owns(slot - step);
	const right = column < cols - 1 && owns(slot + step);
	// On the more widely spaced mounts, extend the rim across the gap
	// between two blades. Keep the two rows registered at the bend.
	const depth = halfTile.x;
	const end = (joined: boolean) => cols > 3 ? depth / 2 : joined ? depth : 8;
	const u0 = -end(left || (rows > 1 && column > 0));
	const u1 = end(right || (rows > 1 && column < cols - 1));
	const height = groundOffset + (pod.ready || pod.failed || pod.draining ? 22 : 19);
	const rear: Rail[] = [], lit: Rail[] = [], shaded: Rail[] = [];
	// Rasterize once per placement. Recess the back rail behind the
	// moving distributor, leaving both ends visible on the shoulder.
	function edge(x: number, y: number, width: number, slope: number, back: boolean) {
		for (let i = 0; i <= width; i++) {
			const dx = x + i;
			const dy = Math.round((y + slope * i) * halfTile.y / halfTile.x) - height;
			const runs = back && Math.abs(dx) < 5 ? rear : slope > 0 ? lit : shaded;
			const prior = runs.at(-1);
			if (prior && prior.y === dy && prior.x + prior.width === dx) prior.width++;
			else runs.push({ x: dx, y: dy, width: 1 });
		}
	}
	if (!returning || !owns(opposite)) edge(u0 + depth, u0 - depth, u1 - u0, 1, true);
	if (!left) edge(u0 - depth, u0 + depth, 2 * depth, -1, true);
	if (returning || !owns(opposite)) edge(u0 - depth, u0 + depth, u1 - u0, 1, false);
	if (!right) edge(u1 - depth, u1 + depth, 2 * depth, -1, false);
	// Keep the metal rim registered to its own generation until the Pod
	// leaves the rack. A drain keeps its original housing and closes intake.
	const web = pod.ready && pod.image === 'nodejs';
	const light = pod.failed ? '#ff9182' : pod.draining ? '#e1ba7e' : pod.ready && pod.version === 2 ? '#88f2d5'
		: web ? '#9ad9f1' : '#ded9c8';
	const dark = pod.failed ? '#cc504c' : pod.draining ? '#a58053' : pod.ready && pod.version === 2 ? '#43b699'
		: web ? '#508aac' : '#a9a597';
	return { rear, lit, shaded, light, dark };
}

function rail(c: CanvasRenderingContext2D, x: number, y: number, runs: Rail[], nickel: string) {
	if (!runs.length) return;
	c.fillStyle = '#0c1721';
	for (const run of runs) c.fillRect(x + run.x, y + run.y + 1, run.width, 2);
	c.fillStyle = nickel;
	for (const run of runs) c.fillRect(x + run.x, y + run.y, run.width, 1);
}

function housing(pod: Pod | undefined, unit: number, assembly = false) {
	if (!pod) return empty;
	if (pod.failed) return fault;
	const logger = pod.sidecar && unit === pod.offset + pod.units - 1;
	if (!pod.ready && !pod.draining) return unit === pod.offset || logger ? boot : bootSupport;
	if (logger) return sidecar;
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

// The collector has no CPU reservation. Its roll advances only for
// confirmed logs, including those omitted from the sampled journal.
class PaperRoll {
	readonly prints: number[] = [];
	private cursor = -1;

	pose(now: number, still: boolean) {
		while (this.cursor >= 0 && this.prints[this.cursor] > now) this.cursor--;
		while (this.cursor + 1 < this.prints.length && this.prints[this.cursor + 1] <= now) this.cursor++;
		if (this.cursor < 0 || now - this.prints[this.cursor] > 80) return 0;
		return still ? 5 : 1 + this.cursor % 8;
	}
}

function parcel(c: CanvasRenderingContext2D, x: number, y: number, job: Mark) {
	const key = job.stockKey ?? job.key;
	if (job.waitingFor === 'read') tray(c, x, y, key, 1, false, false);
	else box(c, x, y, key, job.version ?? 1);
}

// Centers of the two recessed beds on the host flange, relative to its
// twist locks. Lift clear of the blades before traversing the two deck axes.
const rackRise = 38;
const rackPlane = { socket: 16, lid: 20 };
const port = 2 * halfTile.x, apron = 4 * halfTile.y, rollers = 12, bed = apron - rollers;

/** Both the selection surface and the open contacts ride on the same
 * chassis. The blade cap is four native pixels above an empty contact. */
export function rackSurface(camera: WorkshopCamera, base: Foundation, surface: keyof typeof rackPlane) {
	return camera.anchor(atOffset(base, 0, 0, groundOffset + rackRise + rackPlane[surface]));
}

// The first tray rests on the receiving shoe. A refused one leaves at
// its outer edge. Register the spark there and clear the stack above it.
export const rackIntake = {
	x: -port,
	y: -rackRise - groundOffset + bed + traySeat,
	edge: -port - halfTile.x,
	labelRise: 14 * halfTile.y,
	// Keep rejected reads beside the intake when the rear row already
	// carries a pending footprint and a worker is handling a carton.
	labelShoulder: -4 * halfTile.x,
};
function ease(t: number) {
	const u = Math.min(1, Math.max(0, t));
	return u * u * (3 - 2 * u);
}

const trayPitch = 4;
function intakePile(c: CanvasRenderingContext2D, x: number, mount: number, waiting?: readonly Mark[]) {
	if (!waiting) return 0;
	const left = x + rackIntake.x;
	let stop = mount + rackRise + rackIntake.y;
	// Present the oldest of the next three trays on top. A boot wait
	// and a pending Pod have no physical cargo.
	let count = 0;
	while (count < 3 && waiting[count]?.waitingFor === 'read') count++;
	for (let i = count - 1; i >= 0; i--) {
		parcel(c, left, stop, waiting[i]);
		stop -= trayPitch;
	}
	for (let i = count; count < 3 && i < waiting.length; i++) {
		const mark = waiting[i];
		if (!mark.waitingFor && !mark.queue && mark.stage !== 'Queued' && mark.workerSlot === undefined &&
			mark.deliveryId === undefined && mark.stockKey === undefined && !mark.request) continue;
		parcel(c, left, stop, mark);
		stop -= mark.waitingFor === 'read' ? trayPitch : 11;
		count++;
	}
	return count;
}

function feed(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, mount: number,
	dx: number, dy: number, progress: number, job?: Mark, read?: Read, waiting?: readonly Mark[],
) {
	const exit = progress > 0.5;
	const phase = exit ? 1 - progress : progress;
	const start = exit ? port : -port;
	// Both endpoints are the same half-tile mounts as the blade bed.
	const across = (dx - start) / halfTile.x, down = (dy - apron) / halfTile.y;
	const u = (across + down) * 0.5 * ease((phase - (exit ? 0.18 : 0.28)) / 0.1);
	const v = (down - across) * 0.5 * ease((phase - (exit ? 0.28 : 0.18)) / 0.1);
	const pickup = read?.queued && !exit;
	// The low reader impeller clears the carriage one half-step
	// below a fully extended worker. Keep the load within that envelope.
	const travel = read ? 31 - halfTile.y : 31;
	const rise = rollers + travel * ease((phase - 0.08) / 0.10) -
		(travel - (read ? 19 : 22)) * ease((phase - 0.38) / 0.07);
	const cx = x + start + Math.round(halfTile.x * (u - v));
	const cy = mount + apron + Math.round(halfTile.y * (u + v) - rise);
	const sink = pickup ? 0 : Math.round(30 * (1 - ease(phase / 0.08)));
	// Expose only the ram between the carriage floor and the contact
	// below it. The drive retracts as its foot reaches the higher blades.
	const extension = Math.round(rise - rollers - (read ? 15 : 22) * ease((phase - 0.16) / 0.12));
	if (extension > 0) {
		const crop = ram[0][3] - extension + ram[0][5];
		stamp(c, sheet, cx, cy - crop, ram[0], crop);
	}
	// The parked stack hides the ram but sits behind the traveling jaws.
	const pile = intakePile(c, x, mount, waiting);
	if (sink >= 30) return;
	if (sink) aperture(c, cx, cy - groundOffset, halfTile.x);
	stamp(c, sheet, cx, cy + sink, shuttle[0]);
	const seat = cy + sink - groundOffset - 3;
	if (job) parcel(c, cx, seat + boxSeat, job);
	if (read) {
		// A queued pallet is already above the rollers. Raise it from the
		// pile, then reveal its copy through the bed at the serving head.
		const lift = pickup ? Math.round((Math.min(2, pile) * trayPitch - 3) * (1 - ease(phase / 0.16))) : 0;
		const y = seat + traySeat - lift;
		tray(c, cx, y, read.id, read.version, false, false);
		const depth = Math.round(26 * (1 - ease((progress - 0.4) / 0.2)));
		if (depth < 26) {
			if (depth) aperture(c, cx, y - 7 - boxSeat, halfTile.x);
			box(c, cx, y - 7 + depth, read.id, read.version);
			if (depth) c.restore();
		}
	}
	stamp(c, sheet, cx, cy + sink, shuttle[1]);
	if (sink) c.restore();
}

// Parallel processors have independent wells in the rack. Feed the
// original carton through its own blade, moving with that blade’s stroke.
// The head, not its additional cooling slots, owns the load.
function well(
	c: CanvasRenderingContext2D, x: number, y: number, top: number, progress: number, job: Mark,
) {
	// A power cut stops the processor under load. Only a finished
	// stroke lowers the carton through the outlet. The film seal is
	// pressed on the same keyed carton inside the masked chamber.
	const exit = job.stage === 'Held' || job.serviceEnd !== undefined ? 1 : 1 - progress;
	const seal = job.product === 'rendered';
	const press = seal ? Math.abs(progress - 0.72) : 1;
	const lift = ease(Math.min(progress, exit, press) / 0.075);
	if (!lift) return;
	const lip = y - groundOffset - 22;
	const contact = y - groundOffset + top + 4;
	if (lift < 1) aperture(c, x, lip, 12);
	const seat = Math.round(lip + 18 + (contact - lip - 18) * lift) + boxSeat;
	if (seal && progress > 0.72) box(c, x, seat, job.stockKey ?? job.key, job.version ?? 1, true);
	else parcel(c, x, seat, job);
	if (lift < 1) c.restore();
}

function rackColumns(count: number) {
	// Use both rows before switching to narrower half-tile blades.
	// Three web Pods can then face a worker and its host logger.
	return count > 3 ? Math.ceil(count / 2) : count;
}

// Project every blade once for the art and for the on-deck placement targets.
export function rackMounts(count: number) {
	const cols = rackColumns(count);
	const rows = Math.ceil(count / cols);
	return Array.from({ length: count }, (_, slot) => {
		const row = Math.floor(slot / cols);
		// Continue around the end so a Pod straddling both rows stays together.
		const column = row % 2 ? cols - 1 - (slot % cols) : slot % cols;
		const u = column * (cols <= 3 ? 2 : 1) - (cols <= 3 ? cols - 1 : Math.floor(cols / 2));
		const v = row * 2 - (rows - 1);
		return { slot, dx: (u - v) * halfTile.x, dy: (u + v) * halfTile.y };
	});
}

/** The last contacts and their pitch, in physical slot order. A claim
 * follows the same bend as the rows of blades, including the return. */
export function rackEdge(count: number) {
	const mounts = rackMounts(count);
	const returning = rackColumns(count) < count;
	const width = Math.abs(mounts[1].dx - mounts[0].dx) / 2;
	return { mounts, end: mounts[count - 1], returning, width };
}

// The housing bolts to the existing server's four twist locks. One round
// distributor per Pod, followed by its extra cooling blades. A long job
// cycles all its blades together and releases them on the measured finish.
export function podRack(host: Host, worker?: WorkerTrace) {
	const count = host.capacity;
	const cols = rackColumns(count);
	const rows = Math.ceil(count / cols);
	const wide = count >= 3;
	const rolls = new Map<number, PaperRoll>();
	for (const [at, slot] of host.prints ?? []) {
		if (!rolls.has(slot)) rolls.set(slot, new PaperRoll());
		rolls.get(slot)!.prints.push(at);
	}
	const visits = new Map<number, Visits>();
	for (const interval of host.busy ?? []) {
		const slot = interval[2];
		if (!visits.has(slot)) visits.set(slot, new Visits());
		visits.get(slot)!.times.push(interval);
	}
	const mounts = rackMounts(count);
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
			const socket = pod?.ready && !pod.failed && slot === pod.offset;
			const frame = pod && podRim(pod, slot, cols, rows);
			const processor = socket && pod.image === 'ffmpeg';
			const cells = housing(pod, slot, host.assembly);
			const logger = cells === sidecar || cells === agent;
			return { dx, dy, index, bar, socket, processor, frame, cells,
				roll: logger ? rolls.get(index) : undefined, cpu: logger ? undefined : visits.get(index) };
		});
		return { at, blades };
	});
	let i = 0;
	const reads = host.reads ?? [];
	return (c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number, now: number, still: boolean,
		waiting?: readonly Mark[]) => {
		while (i && poses[i].at > now) i--;
		while (i + 1 < poses.length && poses[i + 1].at <= now) i++;
		// stamp() already includes the common sixteen-pixel deck rise.
		const mount = y - rackRise;
		stamp(c, sheet, x, mount, base[Number(wide)]);
		let destination: (typeof poses)[number]['blades'][number] | undefined;
		let job: Mark | undefined, read: Read | undefined;
		// There is one transfer head on the rack. Follow its specific
		// delivery even if a second lane on the same Pod starts later.
		for (const visit of reads) {
			if (visit.start > now) break;
			if (visit.end > now) { read = visit; break; }
		}
		let phase = 0;
		for (const blade of poses[i].blades) {
			const { dx, dy, index, cells, cpu, bar, frame } = blade;
			let pose = 0;
			const serving = read?.slot === index ? read : undefined;
			if (blade.roll) pose = blade.roll.pose(now, still);
			else if (cells.length > 1 && cells !== sidecar && cells !== agent) {
				const progress = serving ? (now - serving.start) / (serving.end - serving.start) : cpu?.phase(now) ?? -1;
				if (blade.socket && !blade.processor) {
					const active = worker?.slots[index];
					if (serving) {
						destination = blade;
						phase = progress;
					} else if (!read && active && worker && (!job || active.at < job.at ||
						(active.at === job.at && index < (job.workerSlot ?? Infinity)))) {
						destination = blade;
						job = active;
						phase = worker.progress[index];
					}
				}
				if (progress >= 0) pose = still ? 5 : 1 + Math.min(7, Math.floor(progress * 8));
				else if (worker?.slots[index]) {
					const travel = (worker.progress[index] * 6) % 1;
					pose = still ? 5 : 1 + Math.round(7 * (1 - Math.abs(2 * travel - 1)));
				}
			}
			if (frame) rail(c, x + dx, mount + dy, frame.rear, frame.dark);
			stamp(c, sheet, x + dx, mount + dy, cells[pose]);
			if (blade.processor && worker?.slots[index])
				well(c, x + dx, mount + dy, cells[pose][5], still ? 0.5 : worker.progress[index], worker.slots[index]!);
			if (frame) {
				rail(c, x + dx, mount + dy, frame.lit, serving ? '#cafff0' : frame.light);
				rail(c, x + dx, mount + dy, frame.shaded, serving ? '#64ecce' : frame.dark);
			}
			if (bar) stamp(c, sheet, x + dx, mount + dy, bar);
		}
		if (destination) feed(c, sheet, x, mount, destination.dx, destination.dy,
			still ? (read ? (phase >= 0.5 ? 0.6 : 0.4) : 0.5) : phase, job, read, waiting);
		else intakePile(c, x, mount, waiting);
	};
}
