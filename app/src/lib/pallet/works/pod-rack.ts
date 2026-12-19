import { logRolls } from './telemetry';
import { aperture, box, boxSeat, stamp, tray, traySeat } from '../cargo';
import { cartonTab } from '../queue-carton';
import { fullReel, gridLoad, renditionFrame } from './grid-cargo';
import { clearance } from './grid-cargo.json';
import type { ReplayScale } from '../../game/pace';
import { elapsedFrames } from '../../ui/animation-frames';
import { atOffset, groundOffset, halfTile, WorkshopCamera, type Foundation } from '$lib/render/workshop-camera';
import type { Fitted, Mark } from './types';
import type { WorkerTrace } from './worker-trace';
import { paintWriter, type DiskMount } from './disk-floor';
import { agent, agentBoot, bandFar, bandFeed, bandNear, bandPilot, base, boot, bootSupport, clamp, counterfoil, die, dieBoot, empty, fault, filmGate, filmPilot, filmPrinter, head, ram, readBridge, riser, saddle, shuttle, sidecar, spools, support, upgrade, video, web } from './pod-rack.json';

export const podArt = '/machines/pallet-pods.png';
type Host = NonNullable<Fitted['host']>;
type Pod = Host['placements'][number]['pods'][number];
type Read = NonNullable<Host['reads']>[number];

// A new placement snapshot can just mean a neighbour has changed. Keep
// the lamp's original start for as long as the same Pod is booting.
export function startupLight(host: Host, pace?: ReplayScale) {
	const starts = new Map<Pod, number>();
	const active = new Map<number, { at: number; row: number }>();
	for (let row = 0; row < host.placements.length; row++) {
		const placement = host.placements[row];
		for (const pod of placement.pods) {
			if (pod.ready || pod.failed || pod.draining) continue;
			const prior = active.get(pod.id);
			const at = prior && prior.row === row - 1 ? prior.at : placement.at;
			active.set(pod.id, { at, row });
			starts.set(pod, at);
		}
	}
	return (pod: Pod, now: number, still: boolean) => {
		const start = starts.get(pod);
		if (start === undefined || !pace || still) return boot.length - 1;
		const age = pace.screenAt(now) - pace.screenAt(start);
		return Math.min(boot.length - 1, elapsedFrames(Math.max(0, age)));
	};
}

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
	// The tall paper reels occupy both shoulders. The entire rear rim
	// passes behind their cassette, including the rising restart lamp.
	const cassette = pod.image === 'otel' || (pod.sidecar && slot === pod.offset + pod.units - 1);
	const height = groundOffset + (pod.ready || pod.failed || pod.draining || pod.image === 'otel' ? 22 : 19);
	const rear: Rail[] = [], lit: Rail[] = [], shaded: Rail[] = [];
	// Rasterize once per placement. Recess the back rail behind the
	// moving distributor, leaving both ends visible on the shoulder.
	function edge(x: number, y: number, width: number, slope: number, back: boolean) {
		for (let i = 0; i <= width; i++) {
			const dx = x + i;
			const dy = Math.round((y + slope * i) * halfTile.y / halfTile.x) - height;
			const runs = back && (cassette || Math.abs(dx) < 5) ? rear : slope > 0 ? lit : shaded;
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

export function housing(pod: Pod | undefined, unit: number, assembly = false, counters?: ReadonlyMap<number, unknown>) {
	if (!pod) return empty;
	if (pod.failed) return fault;
	if (pod.offset === unit && pod.servicePad !== undefined && counters?.has(pod.servicePad))
		return pod.ready || pod.draining ? die : dieBoot;
	const logger = pod.sidecar && unit === pod.offset + pod.units - 1;
	if (!pod.ready && !pod.draining) {
		if (pod.image === 'otel' && unit === pod.offset) return agentBoot;
		return unit === pod.offset || logger ? boot : bootSupport;
	}
	if (logger) return sidecar;
	if (unit !== pod.offset) return support;
	switch (pod.image) {
		case 'nodejs': return pod.version === 2 ? upgrade : web;
		case 'ffmpeg': return assembly ? head : video;
		case 'otel': return agent;
		default: return head;
	}
}

/** The GPU-backed image exposes its film printer. The same image on
 * an ordinary export slot retains its carton conveyor. */
export function filmPod(pod: Pod | undefined, unit: number) {
	return !!pod?.gpu && pod.image === 'ffmpeg' && !pod.failed && pod.offset === unit;
}

type PodLoad = Pick<Mark, 'key' | 'stockKey' | 'kitPart' | 'version' | 'product' | 'attempt' | 'waitingFor' | 'request' | 'inFlight'>;

// Both open and folded views register the lift to the cast well. The
// moving shuttle and its load share one rounded displacement, even at
// the crest of the stroke. The front shoe passes in front of the load.
export function podLift(c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	job: PodLoad, t: number, selected: boolean, reels?: HTMLImageElement) {
	const lip = y - groundOffset - 22;
	const intake = 1 - ease(t / 0.17);
	const compression = ease((t - 0.32) / 0.1) - ease((t - 0.63) / 0.12);
	// The film shuttle descends into the well under its own weight. The slower
	// start lets the reel clear the returning pressure gate before it drops.
	const lowering = Math.min(1, Math.max(0, (t - 0.82) / 0.18));
	const release = reels ? lowering ** 3 : ease(lowering);
	const frame = renditionFrame(job.request ?? job.inFlight) ?? fullReel;
	const travel = 5 + (reels ? clearance[frame] : 26);
	const offset = Math.round(travel * (intake + release) + 3 * compression - 5);
	if (offset > 0) aperture(c, x, lip, halfTile.x);
	const seat = lip + offset;
	const mount = seat + groundOffset + 3;
	stamp(c, sheet, x, mount, shuttle[0]);
	if (reels) gridLoad(c, reels, frame, x, seat, selected);
	else {
		parcel(c, x, seat + boxSeat, job);
		if (selected) cartonTab(c, x, seat);
	}
	stamp(c, sheet, x, mount, shuttle[1]);
	if (offset > 0) c.restore();
}

export function paintExportPod(c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	job: PodLoad | undefined, progress: number, reduced: boolean, selected: boolean) {
	const t = reduced ? 0.5 : progress;
	// The feed jaw closes first. The front clamp clears first on release.
	const rear = ease((t - 0.18) / 0.22) - ease((t - 0.66) / 0.18);
	const front = ease((t - 0.23) / 0.2) - ease((t - 0.62) / 0.18);
	// A complete turn feeds one strap and leaves the coil parked at the
	// same bearing before the jaws release the carton.
	const winding = job ? Math.round(bandFeed.length * ease((t - 0.18) / 0.43)) % bandFeed.length : 0;
	stamp(c, sheet, x, y, video[0]);
	stamp(c, sheet, x, y, bandFeed[winding]);
	stamp(c, sheet, x, y, bandFar[job ? Math.round((bandFar.length - 1) * rear) : 0]);
	if (job) podLift(c, sheet, x, y, job, t, selected);
	stamp(c, sheet, x, y, bandNear[job ? Math.round((bandNear.length - 1) * front) : 0]);
	// Stay lit until the reservation ends, including the last few
	// milliseconds when the carton is inside the discharge well.
	if (job && (selected || t >= 0.82)) stamp(c, sheet, x, y, bandPilot[0]);
}

/** Folded and open racks share the same reel axes and 27-unit grating.
 * Wind by measured work, so power loss freezes the original attempt
 * at its actual fraction. Only the receiving dock can show a master. */
export function paintFilmPod(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, cargo: HTMLImageElement | undefined, x: number, y: number,
	ready: boolean, job: PodLoad | undefined, progress: number, reduced: boolean, selected: boolean,
) {
	stamp(c, sheet, x, y, filmPrinter[Number(ready)]);
	if (!ready) return;
	const t = reduced ? 0.5 : Math.max(0, Math.min(1, progress));
	// Integrate a short acceleration and coast. Three full turns leave
	// both witness marks at their parked bearing when the load clears.
	const ramp = 0.14;
	const turn = t < ramp ? t * t / (2 * ramp)
		: t > 1 - ramp ? 1 - ramp - (1 - t) ** 2 / (2 * ramp) : t - ramp / 2;
	const winding = Math.round(36 * turn / (1 - ramp)) % 12;
	stamp(c, sheet, x, y, spools[job ? 1 + winding : 0]);
	if (job) {
		const reel = (job.attempt?.product ?? job.product) === 'rendered';
		podLift(c, sheet, x, y, job, t, selected, reel ? cargo : undefined);
	}
	const contact = job ? 1 + Math.round((filmGate.length - 2) * t) : 0;
	stamp(c, sheet, x, y, filmGate[contact]);
	if (job && selected) stamp(c, sheet, x, y, filmPilot[0]);
}

// Short web calls can outnumber the marks shown in the inspector. Index
// their measured intervals once, without adding another trace per request.
type Interval = NonNullable<Host['busy']>[number];
class Visits {
	private readonly times: Interval[] = [];
	// The reader advances during actual reservations. A frame may
	// cross several whole calls in a burst, or hold on one slow read.
	// Subtract every idle gap once, including when CPU lanes overlap.
	private readonly gaps: number[] = [];
	private through = 0;
	private cursor = 0;
	constructor(private readonly pace?: ReplayScale) {}

	private screen(t: number) {
		return this.pace?.screenAt(t) ?? t;
	}

	add(interval: Interval) {
		this.times.push(interval);
		this.gaps.push((this.gaps.at(-1) ?? 0) + Math.max(0, this.screen(interval[0]) - this.through));
		this.through = Math.max(this.through, this.screen(interval[1]));
	}

	phase(now: number) {
		const { times } = this;
		while (this.cursor && times[this.cursor][0] > now) this.cursor--;
		while (this.cursor + 1 < times.length && times[this.cursor + 1][0] <= now) this.cursor++;
		const [start, end] = times[this.cursor];
		return now >= start && now < end ? (now - start) / (end - start) : -1;
	}

	// Sample after phase(). A full turn takes 600 ms of visible work.
	// The compact roller and the exposed impeller have different pitches.
	rotor(now: number, compact = false, inspection = 0) {
		const elapsed = Math.max(0, this.screen(now) - this.gaps[this.cursor]);
		// A close-up opens one extra turn over the selected reservation.
		// At both boundaries it rejoins the continuous running phase.
		return rotorPose(elapsed, compact, inspection);
	}

	// Treat adjacent calls as a continuous stream through the slot. Only
	// cycle the lift at a real gap or when inspecting an individual call.
	depth(progress: number, inspected: boolean) {
		const [start, end] = this.times[this.cursor];
		const before = inspected || !this.cursor || this.times[this.cursor - 1][1] < start;
		const after = inspected || this.cursor + 1 === this.times.length || this.times[this.cursor + 1][0] > end;
		return ticketDepth(progress, before, after);
	}
}

/** A compact roller turns in 200 ms over 8 poses, the exposed impeller in 600 ms over 12. */
export function rotorPose(elapsed: number, compact = false, inspection = 0) {
	const frames = compact ? 8 : 12;
	return 1 + Math.floor(elapsed / (compact ? 25 : 50) + inspection * frames) % frames;
}

export function ticketDepth(t: number, enter = true, leave = true) {
	return Math.round(clearance[0] * (1 - ease(Math.min(enter ? t : 1, leave ? 1 - t : 1) / 0.24)));
}

// Register the scanner to the centre of the well. The rear shoe clears
// the incoming card before the lens crosses over its address.
export function paintTicket(c: CanvasRenderingContext2D, sheet: HTMLImageElement, cargo: HTMLImageElement,
	x: number, lip: number, t: number, sink: number, selected: boolean) {
	const sweep = Math.round(8 * ease((t - 0.22) / 0.56));
	const bridgeY = lip + groundOffset + 24;
	if (sweep < 2) stamp(c, sheet, x - halfTile.x, bridgeY, readBridge[sweep]);
	if (sink) aperture(c, x, lip, halfTile.x);
	gridLoad(c, cargo, 0, x, lip + sink, selected);
	if (sink) c.restore();
	if (sweep >= 2) stamp(c, sheet, x - halfTile.x, bridgeY, readBridge[sweep]);
}

export function readHeads(host: Host, pace?: ReplayScale) {
	const heads = new Map<number, Visits>();
	for (const interval of host.busy ?? []) {
		const slot = interval[2];
		if (!heads.has(slot)) heads.set(slot, new Visits(pace));
		heads.get(slot)!.add(interval);
	}
	return heads;
}

function parcel(c: CanvasRenderingContext2D, x: number, y: number, job: PodLoad) {
	const key = job.stockKey ?? job.key;
	if (job.waitingFor === 'read') tray(c, x, y, key, 1, false, false);
	else box(c, x, y, key, job.version ?? 1, false, job.kitPart);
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
	labelRise: 2 * halfTile.y,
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
	dx: number, dy: number, elevation: number, progress: number, job?: Mark, read?: Read, waiting?: readonly Mark[],
) {
	const exit = progress > 0.5;
	const phase = exit ? 1 - progress : progress;
	const start = exit ? port : -port;
	// Both endpoints are the same half-tile mounts as the blade bed.
	const across = (dx - start) / halfTile.x, down = (dy + elevation - apron) / halfTile.y;
	const u = (across + down) * 0.5 * ease((phase - (exit ? 0.18 : 0.28)) / 0.1);
	const v = (down - across) * 0.5 * ease((phase - (exit ? 0.28 : 0.18)) / 0.1);
	const pickup = read?.queued && !exit;
	// The low reader impeller clears the carriage one half-step
	// below a fully extended worker. Keep the load within that envelope.
	const travel = (read ? 31 - halfTile.y : 31) + elevation;
	const rise = rollers + travel * ease((phase - 0.08) / 0.10) -
		(travel - elevation - (read ? 19 : 22)) * ease((phase - 0.38) / 0.07);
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
// Only the head carries the load.
export function processorPose(progress: number, reduced: boolean, parts?: number) {
	if (reduced) return 5;
	if (parts) {
		// One stroke per item in the kit. Seat the carton before the
		// first stroke and release the die before the carton lowers.
		const phase = (progress * parts) % 1;
		const squeeze = ease(Math.min((phase - 0.22) / 0.32, (0.94 - phase) / 0.28));
		return 1 + Math.round(7 * squeeze);
	}
	const travel = (progress * 6) % 1;
	return 1 + Math.round(7 * (1 - Math.abs(2 * travel - 1)));
}

/** Both views seat the same carton between the first and last strokes.
 * A shift can close mid-stroke with a package still on the press. */
export function assemblyLoad(
	c: CanvasRenderingContext2D, x: number, lip: number, progress: number, job: Mark,
	reduced: boolean, feed: number, selected = false,
) {
	const travel = Math.min(0.075, 0.26 / (job.request?.order.actual.length || 1));
	const exit = job.stage === 'Held' || job.serviceEnd !== undefined ? 1 : 1 - progress;
	// At the exact pickup the tape breaks the surface. Slow-motion
	// fiber arrivals stretch this first part of the lift on screen.
	// Keep the die itself on measured service, even in a close-up.
	const entry = 17 * (1 - ease(Math.max(progress, feed) / travel));
	const sink = reduced ? 0 : Math.round(Math.max(entry, 26 * (1 - ease(exit / travel))));
	if (sink) aperture(c, x, lip, 12);
	const seat = lip + sink;
	box(c, x, seat + boxSeat, job.stockKey ?? job.key, job.version ?? 1);
	if (selected) cartonTab(c, x, seat);
	if (sink) c.restore();
}

function rackColumns(count: number) {
	// Use both rows before switching to narrower half-tile blades.
	// Three web Pods can then face a worker and its host logger.
	return count > 3 ? Math.ceil(count / 2) : count;
}

// A reusable local template. A half-tile pitch projects to whole native
// pixels, so translating it to the host preserves the exact slot centers.
const local = new WorkshopCamera({ w: 0, h: 0 });
function rackTemplate(count: number) {
	const cols = rackColumns(count);
	const rows = Math.ceil(count / cols);
	const seats = Array.from({ length: count }, (_, slot) => {
		const row = Math.floor(slot / cols);
		// Continue around the end so a Pod straddling both rows stays together.
		const column = row % 2 ? cols - 1 - (slot % cols) : slot % cols;
		const u = column * (cols <= 3 ? 2 : 1) - (cols <= 3 ? cols - 1 : Math.floor(cols / 2));
		const v = row * 2 - (rows - 1);
		return {
			id: slot,
			at: { u: u / 2, v: v / 2, z: rows > 1 && row === 0 ? 9 : 0 },
			footprint: { width: cols <= 3 ? 1 : 0.5, depth: 1 },
		};
	});
	const mounts = new Array<{ slot: number; dx: number; dy: number; elevation: number }>(count);
	const order = local.sprites(seats).map(({ part, anchor }) => {
		mounts[part.id] = { slot: part.id, dx: anchor.x, dy: anchor.y, elevation: part.at.z };
		return part.id;
	});
	return { mounts, order };
}

const templates = new Map<number, ReturnType<typeof rackTemplate>>();
export function rackLayout(count: number) {
	let template = templates.get(count);
	if (!template) {
		template = rackTemplate(count);
		if (count <= 10) templates.set(count, template);
	}
	return template;
}

function readerPose(cells: number[][], cpu: Visits | undefined, progress: number, now: number, still: boolean, focus: boolean) {
	if (progress < 0) return 0;
	if (still) return 5;
	return cells !== die && cpu ? cpu.rotor(now, true, focus ? progress : 0) : 1 + Math.min(7, Math.floor(progress * 8));
}

/** The control belongs to the service on this particular blade. A rack
 * can be repacked on reboot, so use the physical offset in each placement
 * and keep the scheduler slot for following the same CPU reservation. */
export function serviceBlades(host: Host, camera: WorkshopCamera, base: Foundation,
	counters: ReadonlyMap<number, unknown>, pace: ReplayScale) {
	const heads = readHeads(host, pace);
	const lamp = startupLight(host, pace);
	const origin = camera.anchor(atOffset(base, 0, 0, rackRise));
	const { mounts, order } = rackLayout(host.capacity);
	return new Map(host.placements.map(placement => {
		const blades = order.flatMap(offset => {
			const pod = placement.pods.find(p => p.offset === offset);
			if (!pod || pod.servicePad === undefined || pod.failed) return [];
			const cells = housing(pod, offset, host.assembly, counters);
			const cpu = heads.get(pod.slot);
			const { dx, dy } = mounts[offset];
			const anchor = { x: origin.x + dx, y: origin.y + dy };
			const targets = cells.map(frame => {
				const point = camera.frameOffset(anchor, frame, 0, 0);
				return { frame, transform: `translate(${point.x}px, ${point.y}px) scale(${camera.unit})` };
			});
			return [{
				service: pod.servicePad, slot: pod.slot, offset,
				target(now: number, still: boolean, focus: boolean) {
					if (cells.length === 1) return targets[0];
					if (cells === boot || cells === agentBoot) return targets[lamp(pod, now, still)];
					return targets[readerPose(cells, cpu, cpu?.phase(now) ?? -1, now, still, focus)];
				},
			}];
		});
		return [placement, blades];
	}));
}

/** The last contacts and their pitch, in physical slot order. A claim
 * follows the same bend as the rows of blades, including the return. */
export function rackEdge(count: number) {
	const { mounts } = rackLayout(count);
	const returning = rackColumns(count) < count;
	const width = Math.abs(mounts[1].dx - mounts[0].dx) / 2;
	return { mounts, end: mounts[count - 1], returning, width };
}

// The housing bolts to the existing server's four twist locks. One round
// distributor per Pod, followed by its extra cooling blades. A long job
// cycles all its blades together and releases them on the measured finish.
export function podRack(host: Host, worker?: WorkerTrace, pace?: ReplayScale, cargo?: HTMLImageElement,
	counters?: ReadonlyMap<number, unknown>, disk?: DiskMount) {
	const count = host.capacity;
	const cols = rackColumns(count);
	const rows = Math.ceil(count / cols);
	const wide = count >= 3;
	const rolls = logRolls(host, pace);
	const visits = readHeads(host, pace);
	const lamp = startupLight(host, pace);
	const { mounts, order } = rackLayout(count);
	const poses = host.placements.map(({ at, pods }) => {
		const blades = order.map((slot) => {
			const { dx, dy, elevation } = mounts[slot];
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
			const socket = pod && !pod.failed && slot === pod.offset &&
				(pod.ready || (pod.draining && pod.image === 'nodejs'));
			// The film printer carries its own full-width nickel surround.
			// The narrower standard rails would cross the moving carton.
			const film = !host.assembly && filmPod(pod, slot);
			const writer = disk && pod?.image === 'postgresql' && !(pod.sidecar && slot === pod.offset + pod.units - 1)
				? pod : undefined;
			const frame = pod && !film && !writer && podRim(pod, slot, cols, rows);
			const processor = socket && pod.image === 'ffmpeg';
			const cells = housing(pod, slot, host.assembly, counters);
			const logger = cells === sidecar || cells === agent;
			return { dx, dy, elevation, slot, index, bar, socket, processor, frame, cells, film, writer,
				starting: cells === boot || cells === agentBoot ? pod : undefined,
				roll: logger ? rolls.get(index) : undefined, cpu: logger ? undefined : visits.get(index) };
		});
		return { at, blades };
	});
	let i = 0;
	const reads = host.reads ?? [];
	return (c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number, now: number, still: boolean,
		waiting?: readonly Mark[], focus?: number, selected?: Read, refused?: number) => {
		while (i && poses[i].at > now) i--;
		while (i + 1 < poses.length && poses[i + 1].at <= now) i++;
		// stamp() already includes the common sixteen-pixel deck rise.
		const mount = y - rackRise;
		stamp(c, sheet, x, mount, base[Number(wide)]);
		if (rows > 1) for (let j = 0; j < cols; j++) {
			const { dx, dy, elevation } = mounts[j];
			stamp(c, sheet, x + dx, mount + dy + elevation, riser[Number(cols > 3)]);
		}
		let destination: (typeof poses)[number]['blades'][number] | undefined;
		let job: Mark | undefined, read: Read | undefined;
		// There is one transfer head on the rack. Follow its specific
		// delivery even if a second lane on the same Pod starts later.
		for (const visit of reads) {
			if (visit.start > now) break;
			if (visit.end <= now) continue;
			read ??= visit;
			if (focus === undefined || visit.slot === focus) { read = visit; break; }
		}
		if (selected && selected.start <= now && now < selected.end && selected.slot === focus) read = selected;
		let phase = 0;
		for (const blade of poses[i].blades) {
			const { dx, dy, index, cells, cpu, bar, frame } = blade;
			const load = worker?.slots[index];
			const feed = worker?.progress[index] ?? 0;
			const fraction = host.assembly && load && worker ? worker.fraction(index) : feed;
			const reader = cells === web || cells === upgrade || cells === die;
			const highlighted = reader && blade.socket && index === focus;
			let pose = 0, busy = -1;
			const serving = read?.slot === index ? read : undefined;
			if (blade.starting) pose = lamp(blade.starting, now, still);
			else if (blade.roll) pose = blade.roll.pose(now, still);
			else if (cells.length > 1 && cells !== sidecar && cells !== agent) {
				busy = cpu?.phase(now) ?? -1;
				const progress = serving ? (now - serving.start) / (serving.end - serving.start) : busy;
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
				if (progress >= 0) pose = readerPose(cells, reader && busy >= 0 ? cpu : undefined, progress, now, still, !!highlighted);
				else if (load) {
					pose = processorPose(fraction, still, host.assembly ? load.request?.order.actual.length : undefined);
				}
			}
			if (frame) rail(c, x + dx, mount + dy, frame.rear, frame.dark);
			if (blade.writer && disk) {
				paintWriter(c, disk, x + dx, mount + dy, blade.writer.group, blade.writer.id,
					blade.slot - blade.writer.offset, now, still);
			} else if (blade.film) {
				paintFilmPod(c, sheet, cargo, x + dx, mount + dy, !!blade.socket, load, fraction, still, index === focus);
			} else if (cells === video) {
				paintExportPod(c, sheet, x + dx, mount + dy, load, fraction, still, index === focus);
			} else if (blade.processor && host.assembly) {
				// Each stop raises the head by one native pixel. Keep the
				// seat on the nickel ledge throughout the complete stroke.
				const rise = Math.round(Math.max(0, pose - 1) * 3 / 7);
				stamp(c, sheet, x + dx, mount + dy, saddle[pose ? 1 + rise : 0]);
				if (load) assemblyLoad(c, x + dx, mount + dy - groundOffset - 25 - rise, fraction, load, still, feed, index === focus);
				else if (worker?.finished[index]) {
					// The compact shoe sits three model units above the open grating.
					stamp(c, sheet, x + dx, mount + dy - 2, counterfoil[worker.finished[index].slip?.late ? 1 : 0]);
				}
			} else {
				stamp(c, sheet, x + dx, mount + dy, cells[pose]);
				// A selected read already has a physical shuttle. Other busy
				// sockets expose their own neutral address through the well.
				if (cargo && cpu && busy >= 0 && !serving && !load && (cells === web || cells === upgrade))
					paintTicket(c, sheet, cargo, x + dx, mount + dy - groundOffset - 24,
						still ? 0.5 : busy, still ? 0 : cpu.depth(busy, !!highlighted), !!highlighted);
				if (blade.processor && load)
					podLift(c, sheet, x + dx, mount + dy, load, still ? 0.5 : fraction, index === focus);
			}
			if (frame) {
				const blocked = reader && blade.socket && index === refused;
				const seal = cells === die || cells === dieBoot;
				rail(c, x + dx, mount + dy, frame.lit, blocked ? '#ff8860' : highlighted ? '#ffedb2' : serving ? '#cafff0' : seal ? '#d0a9f1' : frame.light);
				rail(c, x + dx, mount + dy, frame.shaded, blocked ? '#c33230' : highlighted ? '#ffad40' : serving ? '#64ecce' : seal ? '#865ba5' : frame.dark);
			}
			if (bar) stamp(c, sheet, x + dx, mount + dy, bar);
		}
		if (destination) feed(c, sheet, x, mount, destination.dx, destination.dy, destination.elevation,
			still ? (read ? (phase >= 0.5 ? 0.6 : 0.4) : 0.5) : phase, job, read, waiting);
		else intakePile(c, x, mount, waiting);
	};
}
