import { logRolls } from './telemetry';
import type { Point } from '../../game/polyline';
import type { ReplayScale } from '../../game/pace';
import type { Fitted, Mark } from './types';
import type { StationView } from './playback';
import { stamp } from '../cargo';
import { halfTile } from '$lib/render/workshop-camera';
import { assemblyLoad, filmPod, housing, paintExportPod, paintFilmPod, podLift, paintTicket, ticketDepth, processorPose, readHeads, startupLight } from './pod-rack';
import { agentBoot, assemblyBed, boot, counterfoil, crosshead, impeller, pilot, reader, readLamp, video } from './pod-rack.json';

type Pen = CanvasRenderingContext2D;
type Host = NonNullable<Fitted['host']>;
type Placement = Host['placements'][number];
type Pod = Placement['pods'][number];
interface DeckSlot extends Point {
	readonly slot: number;
	readonly col: number;
	readonly row: number;
}

/** Unfold the service lid. Preserve the serpentine order and the Pod's
 * offset, including a reservation that turns onto the second row. */
export function openRack(host: Host, center: Point, station: StationView, shared = false, pace?: ReplayScale) {
	const count = host.capacity;
	const cols = count <= 3 ? count : Math.ceil(count / 2);
	const rows = Math.ceil(count / cols);
	const step = shared ? 2.5 : count > 4 ? 3 : 4;
	const radius = step * halfTile.x;
	const slots: DeckSlot[] = [];
	for (let slot = 0; slot < count; slot++) {
		const row = Math.floor(slot / cols);
		const col = row ? cols * 2 - 1 - slot : slot;
		const u = col - (cols - 1) / 2;
		const v = row - (rows - 1) / 2;
		slots.push({ slot, row, col,
			x: center.x + (u - v) * radius,
			y: Math.round(center.y + (u + v) * step * halfTile.y) });
	}
	const order = slots.slice().sort((a, b) => a.y - b.y);
	const visits = readHeads(host, pace);
	const lamp = startupLight(host, pace);
	const logs = logRolls(host, pace);

	function plate(c: Pen, state: Placement) {
		const powered = state.phase === 'ready';
		const cold = state.phase === 'starting';
		const disabled = state.phase === 'offline' || state.phase === 'unavailable';
		const rim = disabled ? '#c16154' : cold ? '#d5a470' : powered ? '#84999d' : '#515f70';
		for (const s of order) {
			const { x, y } = s;
			// Exposed steel walls below each socket. Stamp the hardware
			// separately so a near contact can occlude an occupied rear one.
			face(c, x, y + 14, radius, '#091421');
			face(c, x, y + 12, radius, '#394759', '#212d40');
			face(c, x, y + 9, radius, '#65737f', '#404e5e');
			face(c, x, y + 8, radius, '#192837');
			face(c, x, y + 5, radius, '#3e4d5d', '#28384b');
			face(c, x, y + 2, radius, '#111e2b');
			const short = state.waiting && state.waiting.free > 0 && !ownerAt(state, s.slot);
			face(c, x, y, radius, short ? '#ffb571' : rim);
			face(c, x, y, radius - 3, '#13272f', '#162234');
			face(c, x, y, radius - 7, powered ? '#324150' : '#202a39');
		}
		// One rim per physical Pod. Extension cells and sidecars join
		// across common edges, including across the return row.
		for (const pod of state.pods) {
			const ready = pod.ready && !pod.draining;
			const lit = pod.failed ? '#ed7466' : ready ? '#85efc8' : '#e4af74';
			const fill = pod.failed ? '#6c3431' : ready ? '#1c5156' : '#574440';
			for (const s of slots) {
				if (ownerAt(state, s.slot) !== pod) continue;
				face(c, s.x, s.y, radius - 3, lit);
				face(c, s.x, s.y, radius - 6, fill);
			}
			for (const s of slots) {
				if (ownerAt(state, s.slot) !== pod) continue;
				for (const n of slots) {
					if (n.slot <= s.slot || ownerAt(state, n.slot) !== pod) continue;
					if (Math.abs(n.col - s.col) + Math.abs(n.row - s.row) !== 1) continue;
					const x = (s.x + n.x) / 2, y = Math.round((s.y + n.y) / 2);
					face(c, x, y, radius / 2 + 1, lit);
					face(c, x, y, radius / 2 - 2, fill);
				}
			}
		}
	}

	// Cache one static cutaway for the current placement. A firing head
	// or a printer stroke changes independently of the host's reservations.
	let layer: HTMLCanvasElement | undefined, last: Placement | undefined;
	function paint(c: Pen, sheet: HTMLImageElement, cargo: HTMLImageElement, state: Placement,
		time: number, reduced: boolean, preview: boolean, closed: boolean, focus?: number, refused?: number, hover?: number) {
		if (!layer) {
			layer = document.createElement('canvas');
			layer.width = c.canvas.width;
			layer.height = c.canvas.height;
		}
		if (state !== last) {
			const ctx = layer.getContext('2d')!;
			ctx.clearRect(0, 0, layer.width, layer.height);
			plate(ctx, state);
			last = state;
		}
		c.drawImage(layer, 0, 0);
		for (const { x, y, slot } of order) {
			if (hover === slot && !preview) rimLight(c, x, y, radius - 3);
			const pod = ownerAt(state, slot);
			const lead = pod && pod.offset === slot;
			const assembly = host.assembly && pod?.image === 'ffmpeg';
			const film = !assembly && filmPod(pod, slot);
			const ready = pod && pod.ready && !pod.draining;
			// Capacity blades belong to the same motor. The lead alone
			// owns the package, the selected pilot and the progress lamps.
			const work = ready && (lead || assembly) && !preview ? station.worker?.slots[pod.slot] : undefined;
			// A draining reader may finish an earlier reservation while
			// the controller routes new arrivals to the other Pods.
			const head = lead && (ready || (pod.draining && pod.image === 'nodejs')) && !preview
				? visits.get(pod.slot) : undefined;
			const read = head?.phase(time) ?? -1;
			if (lead && pod.image === 'nodejs' && !pod.failed && !work) {
				// The impeller stays uncovered on the left. Each blade has
				// its own half-tile well to the right, even on a shared host.
				if (!preview && pod.slot === refused) {
					face(c, x, y, radius - 3, '#ff6745');
					face(c, x, y, radius - 6, '#782f2d');
				}
				const open = pod.ready || pod.draining;
				stamp(c, sheet, x, y + 26, reader[open ? pod.version === 2 ? 2 : 1 : 0]);
				if (!open) continue;
				const working = head && read >= 0;
				const selected = pod.slot === focus && !preview;
				const pose = working ? reduced ? 4 : head.rotor(time, false, selected ? read : 0) : 0;
				stamp(c, sheet, x, y + 26, impeller[pose]);
				if (working) paintTicket(c, sheet, cargo, x + halfTile.x, y - 14,
					reduced ? 0.5 : read, reduced ? 0 : head.depth(read, selected), selected);
				if (selected) stamp(c, sheet, x, y + 26, readLamp[0]);
				continue;
			}
			const feed = work && pod ? station.worker!.progress[pod.slot] : read;
			const progress = assembly && work && pod ? station.worker!.fraction(pod.slot) : feed;
			const parts = assembly ? work?.request?.order.actual.length : undefined;
			const active = progress >= 0;
			const log = ready && !preview && (pod.image === 'otel' || (pod.sidecar && slot === pod.offset + pod.units - 1))
				? logs.get(pod.slot) : undefined;
			const owed = !!work && closed && (work.attempt?.due ?? work.serviceEnd ?? time) > time;
			if (owed) {
				face(c, x, y, radius - 2, '#ff8b70');
				face(c, x, y, radius - 6, '#673541');
			}
			const cells = housing(pod, slot, host.assembly);
			const pose = (cells === boot || cells === agentBoot) && pod && !assembly ? lamp(pod, time, reduced || !!preview)
				: log ? log.pose(time, reduced) : work && cells.length > 1 ? processorPose(progress, reduced, parts)
				: active && cells.length > 1
				? Math.min(cells.length - 1, reduced ? 5 : 1 + Math.floor(progress * (cells.length - 1))) : 0;
			const frame = cells[pose];
			if (state.phase !== 'ready') c.globalAlpha = state.phase === 'starting' ? 0.72 : 0.42;
			if (film) {
				paintFilmPod(c, sheet, cargo, x, y + 26, !!ready, work, feed, reduced, pod?.slot === focus);
			} else if (cells === video) {
				paintExportPod(c, sheet, x, y + 26, work, feed, reduced, pod?.slot === focus);
			} else if (assembly && lead && !pod.failed) {
				const proof = ready && !preview ? station.worker?.finished[pod.slot] : undefined;
				press(c, sheet, x, y, pod.ready, pose, work, progress, feed, reduced, owed, proof);
				if (pod.slot === focus && !preview) stamp(c, sheet, x, y + 26, pilot[0]);
			} else stamp(c, sheet, x, y + 26, frame);
			c.globalAlpha = 1;
			if (!active || !lead || assembly) continue;
			// An actual read occupies the head, not the controller. The
			// ticket is present only during its measured service interval.
			if (work) {
				if (!film && cells !== video) podLift(c, sheet, x, y + 26, work, reduced ? 0.5 : progress, pod.slot === focus);
				// The six contacts along this slot's near lip follow its own
				// service reservation, independent of the other motors.
				for (let n = 0; n < 6; n++) {
					const u = Math.round((n + 1) * radius / 7);
					const v = Math.round(u * halfTile.y / halfTile.x);
					c.fillStyle = owed ? '#ff8b70' : progress * 6 >= n + 1 ? '#92edd1' : progress * 6 >= n ? '#ffb969' : '#192331';
					c.fillRect(x - radius + u - 1, y + v + 4, 3, 3);
				}
			} else {
				paintTicket(c, sheet, cargo, x, y - 14, reduced ? 0.5 : read,
					reduced ? 0 : ticketDepth(read), pod.slot === focus);
			}
		}
	}

	function describe(state: Placement, slot: number, now: number) {
		const pod = ownerAt(state, slot);
		const busy = pod && pod.offset === slot && (visits.get(pod.slot)?.phase(now) ?? -1) >= 0;
		return describeSlot(state, slot, station, !!busy);
	}
	return { slots, radius, paint, describe };
}

/** The folding bed exposes the crimping beam above the existing package
 * lift. Its grating at 27 model units projects to y − 12 in the open rack. */
function press(c: Pen, sheet: HTMLImageElement, x: number, y: number, ready: boolean, pose: number,
	work: Mark | undefined, progress: number, feed: number, reduced: boolean, owed: boolean, proof?: Mark) {
	stamp(c, sheet, x, y + 26, assemblyBed[Number(ready)]);
	if (!ready) return;
	if (work) assemblyLoad(c, x, y - 12, progress, work, reduced, feed);
	else if (proof) stamp(c, sheet, x, y + 26, counterfoil[proof.slip?.late ? 1 : 0]);
	if (work || proof) {
		// A row of pilot contacts on the near sill. Longer manifests
		// share the same seven light positions as a fractional gauge.
		const lights = Math.min(7, (work ?? proof)?.request?.order.actual.length || 1);
		for (let n = 0; n < lights; n++) {
			const u = Math.round(16 * ((n + 0.5) / lights - 0.5));
			const v = Math.round(u * halfTile.y / halfTile.x);
			c.fillStyle = owed || proof?.slip?.late ? '#ff8b70' : proof || progress * lights >= n + 1 ? '#92edd1'
				: progress * lights >= n ? '#ffb969' : '#192331';
			c.fillRect(x - 11 + u, y - 6 + v, 2, 2);
		}
	}
	stamp(c, sheet, x, y + 26, crosshead[pose]);
}

/** Slots are few and the same reservation can own several. */
export function ownerAt(state: Placement, slot: number): Pod | undefined {
	for (const pod of state.pods)
		if (slot >= pod.offset && slot < pod.offset + pod.units) return pod;
}

/** Inspect one physical contact, including an attached agent that shares
 * a Pod with the application. A worker job belongs to the head alone. */
export function describeSlot(state: Placement, slot: number, station: StationView, reading: boolean) {
	const pod = ownerAt(state, slot);
	if (!pod && state.waiting) return 'Vacant · Pod needs ' + state.waiting.units + ' slots together';
	if (!pod) return state.phase === 'ready' ? 'Vacant' : state.phase === 'starting' ? 'Host booting' : 'Host ' + state.phase;
	const lead = slot === pod.offset;
	const sidecar = pod.sidecar && slot === pod.offset + pod.units - 1;
	const image = sidecar ? 'Log sidecar' : !lead ? 'Extra capacity'
		: pod.image === 'nodejs' ? 'Node.js' : pod.image === 'ffmpeg' ? 'FFmpeg'
		: pod.image === 'otel' ? 'Log agent' : pod.image === 'postgresql' ? 'PostgreSQL' : 'Worker';
	const work = lead ? station.worker?.slots[pod.slot] : undefined;
	const task = work ? 'job #' + work.key +
		(work.attempt ? ' · ' + Math.floor(station.worker!.progress[pod.slot] * 100) + '%' : '') : reading ? 'reading' : pod.failed ? 'failed' : pod.draining ? 'draining' : pod.ready ? 'ready' : 'starting';
	return image + ' · Pod ' + pod.id + ' · ' + task;
}

/** Registered to the same two axes as the host sheet. No antialiasing. */
function face(c: Pen, x: number, y: number, r: number, left: string, right = left) {
	c.fillStyle = left;
	for (let dx = -r; dx < r; dx++) {
		if (dx === 0) c.fillStyle = right;
		const depth = Math.round((r - Math.abs(dx + 0.5)) * halfTile.y / halfTile.x);
		c.fillRect(x + dx, y - depth, 1, 2 * depth);
	}
}

/** A native edge light on the four sloped rails. The DOM diamond only
 * receives input. Painting a translucent polygon over it blurs the art. */
export function rimLight(c: Pen, x: number, y: number, radius: number) {
	c.fillStyle = '#fff1b8';
	for (let i = 0; i < radius; i++) {
		const rise = Math.round((radius - i - .5) * halfTile.y / halfTile.x);
		if (rise < 1) continue;
		c.fillRect(x - i - 1, y - rise, 1, 2);
		c.fillRect(x + i, y - rise, 1, 2);
		c.fillRect(x - i - 1, y + rise - 2, 1, 2);
		c.fillRect(x + i, y + rise - 2, 1, 2);
	}
}
