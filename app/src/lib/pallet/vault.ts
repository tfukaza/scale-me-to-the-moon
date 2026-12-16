import type { Mount } from './tracking';
import { edgeLanding, edgeChamber, edgePocket, edgeBuffer } from './edge';
import { box, tray, stamp, boxSeat, traySeat } from './cargo';
import type { Item, Tray, Machine } from './yard';
import type { Mark } from '../game/packet-mark';
import anchors from './vault.json';
import { copyPort, shelfSeats, type VaultMounts } from './vault-mounts';
import { groundOffset } from './works/workshop-camera';
export { waitingDock } from './vault-mounts';

export const vaultArt = '/machines/pallet-vault.png';
type Pen = CanvasRenderingContext2D;
type Point = [number, number];
const datum = -groundOffset;
const steps = 36;
const home = anchors.positions[0].record;
// One orthographic tray pitch in front of the seated carriage.
export const waitingApron = anchors.apron.frame;
const waitingPitch = {
	x: anchors.apron.center[0] - anchors.positions[0].table[0],
	y: anchors.apron.center[1] - anchors.positions[0].table[1],
};
// Disk admission without a new fiber leg picks up the carrier already
// waiting at PostgreSQL. A PgBouncer-only wait still has its own hop.
export function waitingPickup(job?: Mark) {
	return job?.diskLane !== undefined && job.from === undefined && (!job.queue || job.queue.processor > 0);
}

/** A departing load is still beneath the other trays as it leaves the
 * queue. Lower the stack over the same admission stroke as the pickup. */
export function waitingRise(drives: readonly (Mark | undefined)[], now: number, still: boolean) {
	if (still) return 0;
	let height = 0;
	for (let i = 0; i < drives.length; i++) {
		const job = drives[i];
		if (!engaged(job, now) || !waitingPickup(job)) continue;
		const t = (now - job.at) / (job.until - job.at);
		if (t >= 0.125) continue;
		const write = job.op === 'write' || job.op === 'copy';
		const pitch = write ? 11 : 7;
		// The front carrier slides out. Side pickups descend under the
		// apron and clear the stack as soon as their top crosses its lip.
		const stroke = i ? depth(write ? job.version ?? 1 : undefined) : pitch;
		height += Math.max(0, pitch - Math.round(t * 8 * stroke));
	}
	return height;
}
// The side presses work independently. A read goes in empty and comes out
// with a clone. A write drops its load inside. A miss stays empty throughout.
function engaged(job: Mark | undefined, now: number): job is Mark & { until: number } {
	return job?.until !== undefined && now >= job.at && now < job.until;
}

export function drawerReach(job: Mark | undefined, now: number, still: boolean) {
	if (!engaged(job, now)) return 0;
	const t = (now - job.at) / (job.until - job.at);
	// One outward stroke on each side of the transfer. Retract behind the
	// hatch at admission, exchange and release, even for back-to-back work.
	const entry = waitingPickup(job) ? Math.max(0, (t - 0.125) / 0.14) : t / 0.18;
	return still ? 5 : Math.round(5 * Math.min(1, entry, (1 - t) / 0.18, Math.abs(t - 0.5) / 0.18));
}

export function drawerLoad(job: Mark, now: number) {
	if (!engaged(job, now)) return 0;
	const received = now - job.at >= (job.until - job.at) / 2;
	return (job.op === 'write' || job.op === 'copy') !== received ? job.version ?? 0 : 0;
}

function depth(version?: number) {
	const { tray, box, revised } = anchors.receiver;
	return version === undefined ? tray : version >= 2 ? revised : box;
}

// Each column ends on the last exposed pixel of the projected steel lip.
// A bare waiting box has no carrier. A bare tray has no revision.
function receiveCargo(
	ctx: Pen,
	x: number,
	y: number,
	drop: number,
	key: number,
	carrier: 'read' | 'write' | undefined,
	version?: number,
) {
	const { edge } = anchors.receiver;
	const showTray = carrier && drop < depth();
	const showBox = version !== undefined && drop < depth(version);
	if (!showTray && !showBox) return;
	const [u, v] = anchors.positions[0].table;
	if (drop) {
		ctx.save();
		ctx.beginPath();
		for (let i = 0; i < edge.length; i++)
			ctx.rect(x + u - 22 + i, y + datum - 36, 1, 37 + edge[i]);
		ctx.clip();
	}
	if (showTray) tray(ctx, x + u, y + datum + v + traySeat + drop, key, 1, false, carrier === 'write');
	if (showBox) box(ctx, x + home[0], y + datum + home[1] + boxSeat + drop, key, version);
	if (drop) ctx.restore();
}

export function drawDrives(
	ctx: Pen,
	art: HTMLImageElement,
	mounts: VaultMounts,
	drives: readonly (Mark | undefined)[],
	now: number,
	still: boolean,
) {
	// Paint from the bottom up so the next shelf hides the back of the lower one.
	const { casing, parked, positions } = anchors.magazine;
	for (let i = 1; i < drives.length && i <= mounts.drawers.length; i++) {
		const { x, y: base, slots } = mounts.drawers[i - 1];
		const job = drives[i];
		stamp(ctx, art, x, base, casing);
		if (!engaged(job, now)) {
			stamp(ctx, art, x, base, parked);
			continue;
		}
		// The carriage retracts during the exchange, but this disk is busy
		// until its reservation ends. Keep its fixed window lit throughout.
		const reach = drawerReach(job, now, still);
		const write = job.op === 'write' || job.op === 'copy';
		stamp(ctx, art, x, base, positions[Number(write)][reach]);
		const key = job.stockKey ?? job.key;
		const version = drawerLoad(job, now);
		if (reach && version) {
			const { x: u, y: v, runs } = slots[reach - 1];
			ctx.save();
			ctx.beginPath();
			for (let k = 0; k < runs.length; k += 3)
				ctx.rect(x + runs[k], base + datum + runs[k + 1], runs[k + 2], 1);
			ctx.clip();
			box(ctx, u, v, key, version);
			ctx.restore();
		}
		if (!still && waitingPickup(job)) {
			const t = (now - job.at) / (job.until - job.at);
			if (t >= 0 && t < 0.125) {
				// The side feed is below the apron. Seat the waiting carrier
				// before it emerges in the side press.
				const incoming = write ? (job.version ?? 1) : undefined;
				receiveCargo(
					ctx,
					mounts.pivot.x + waitingPitch.x,
					mounts.pivot.y + waitingPitch.y + (write ? boxSeat : 0),
					Math.round(t * 8 * depth(incoming)),
					key,
					write ? undefined : 'read',
					incoming,
				);
			}
		}
	}
}

export function landing(pad: Machine, x: number, y: number): Point {
	if (pad === 'edge') return edgeLanding(x, y);
	return pad === 'empty' ? [x - 29, y + 14] : [x + home[0], y + datum + home[1] + boxSeat];
}
export function chamberSlot(pad: Machine, x: number, y: number): Point {
	return pad === 'edge' ? edgeChamber(x, y) : [x + copyPort.x, y + copyPort.y + boxSeat];
}
export function pocket(pad: Machine, x: number, y: number, index: number): Point {
	if (pad === 'edge') return edgePocket(x, y, index);
	const seat = shelfSeats[index];
	return [x + seat.x, y + seat.y];
}
export function bufferSlot(pad: Machine, x: number, y: number): Point {
	return pad === 'edge' ? edgeBuffer(x, y) : [x + anchors.inlet[0], y + datum + anchors.inlet[1] + 5];
}
function moduleFrame(ctx: Pen, art: HTMLImageElement, x: number, y: number, index: number) {
	stamp(ctx, art, x, y, anchors.attachments[index]);
}

// As the high fork clears its shelf the top of a revised carton passes
// behind the crossmember. The front winch also crosses this opening, so
// keep those baked pixels intact instead of repainting the lintel over it.
function forkCargo(ctx: Pen, x: number, y: number, record: readonly number[], key: number, version: number) {
	const [u, v] = record;
	const raised = v < anchors.pockets[0][1];
	if (raised) {
		const { x: left, edge } = anchors.lintel;
		ctx.save();
		ctx.beginPath();
		for (let dx = u - 22; dx < u + 22; dx++) {
			const top = edge[Math.max(0, Math.min(edge.length - 1, dx - left))];
			ctx.rect(x + dx, y + datum + top, 1, 1 + v + boxSeat - top);
		}
		ctx.clip();
	}
	box(ctx, x + u, y + datum + v + boxSeat, key, version);
	if (raised) ctx.restore();
}
export function strokeProgress(job: Tray | undefined, now: number, still: boolean, batchPhase?: number) {
	if (!still && batchPhase !== undefined)
		return batchPhase >= 0.65 ? (1 - batchPhase) / 0.35 : batchPhase / 0.65;
	return job && job.end > job.start ? Math.min(1, Math.max(0, (now - job.start) / (job.end - job.start))) : 0;
}

export function driveFrame(contact: boolean, writing: boolean, progress: number, still: boolean) {
	const reach = contact ? (still ? 6 : Math.round(12 * Math.min(progress, 1 - progress))) : 0;
	return anchors.drive[reach > 0 && !writing ? reach + 6 : reach];
}

/** A missed lookup has no contact. A write may bring a new row.
 * The two front pockets are the only visible destinations. */
export function contactSlot(records: readonly Item[], job: Tray | undefined, writing: boolean, accepts: boolean) {
	if (!job || job.receipt?.matched !== undefined) return -1;
	let slot = 0;
	while (slot < records.length && records[slot].key !== job.order.key) slot++;
	if (writing ? !accepts : slot === records.length) return -1;
	return Math.min(slot, anchors.pockets.length - 1);
}

/** Return the registered casting for both the renderer and the pointer.
 * The fork travels only between the two receiver strokes. */
export function forkPose(slot: number, writing: boolean, progress: number, still: boolean, postgres: boolean) {
	if (slot < 0) return anchors.positions[0];
	const travel = postgres ? Math.min(1, Math.max(0, (progress * 8 - 1) / 6)) : progress;
	const step = still ? 16 : Math.round(steps * (writing ? travel : 1 - travel));
	return anchors.positions[step + slot * (steps + 1)];
}

export function coupling(copying: boolean, progress: number, still: boolean, phase = -1, purge = false) {
	const jaw = copying && !still ? Math.round(4 * Math.sin(Math.PI * progress)) : Math.max(0, phase);
	return anchors.attachments[jaw + (purge ? 6 : 1)];
}

// Project the carton, fork and carriage together. A read plays the same motion in reverse.
// Empty pockets never supply a carton. On a read the original stays in place.
export function vault(
	ctx: Pen,
	art: HTMLImageElement,
	x: number,
	y: number,
	replica: boolean,
	records: readonly Item[],
	job: Tray | undefined,
	now: number,
	still: boolean,
	phase: number,
	purge: boolean,
	alarm: boolean,
	mount: Mount,
	copying = false,
	postgres?: 'idle' | 'read' | 'write' | 'copy' | 'delete',
	magazine = false,
	queued = false,
	batchPhase?: number,
) {
	// A lease transfer or a recovered link may light the station, but
	// neither supplies a record for the fork to carry.
	if (postgres === 'idle') job = undefined;
	const order = job?.order;
	// The campaign supplies only admitted operations. A measured write
	// on the former follower is real after promotion. In the original
	// yard a follower still refuses direct writes and only applies copies.
	const withdrawing = postgres === 'delete';
	const writing = !withdrawing && (copying || !!order?.write);
	const accepts = !replica || copying || postgres === 'write';
	const slot = contactSlot(records, job, writing, accepts);
	const contact = slot >= 0;
	// After seating a batch, return the fork empty instead of flying
	// the carton back out or jumping straight to the receiving end.
	const returning = !still && batchPhase !== undefined && batchPhase >= 0.65;
	const progress = strokeProgress(job, now, still, batchPhase);
	// At each end of a PostgreSQL stroke the carriage seats over the
	// receiver. Move the load through the deck before the hoist travels.
	const dock = Math.min(progress, 1 - progress);
	const receive = postgres && !still ? Math.max(0, 1 - 8 * dock) : 0;
	const pose = forkPose(slot, writing, progress, still, !!postgres);
	stamp(ctx, art, x, y, postgres ? anchors.postgres : anchors.housing);
	stamp(ctx, art, x, y, pose.lift);
	if (postgres) {
		// The viewer's left ear drives a write, the right one a read. Each
		// stroke follows its own lift with no independent animation clock.
		stamp(ctx, art, x, y, driveFrame(contact, writing, progress, still));
	}
	if (replica) moduleFrame(ctx, art, x, y, 0);
	if (phase >= 0 || (postgres && replica)) {
		// A follower's coupling stays bolted to the housing between copies.
		stamp(ctx, art, x, y, coupling(copying, progress, still, phase, purge));
	}
	for (let j = 0; j < Math.min(records.length, anchors.pockets.length); j++) {
		// In the replay the new shelf entry is already recorded. Show it once,
		// supported by the moving fork, until it seats at the shelf.
		if (!returning && contact && j === slot) {
			if (writing && records[j].version === order?.version) continue;
			// An empty carriage arrives first. Take the original when the
			// fork begins to leave its pocket. Reads leave a copy behind.
			if (withdrawing && !(receive && progress < 0.5)) continue;
		}
		const item = records[j];
		const seat = shelfSeats[j];
		box(ctx, x + seat.x, y + seat.y, item.key, item.version);
	}
	if (magazine && !still) {
		const cover = anchors.shutter[Math.round(dock * 8 * anchors.shutter.length)];
		if (cover) stamp(ctx, art, x, y, cover);
	}
	if (job && order && !returning) {
		const { table, record } = pose;
		if (receive) {
			const carrier = writing ? 'write' : 'read';
			// A queued request is already visible on the apron. Slide the
			// actual tray past the near post instead of raising a second one.
			if (queued && progress < 0.5) {
				moduleFrame(ctx, art, x, y, alarm ? 12 : 11);
				const u = x + table[0] + Math.round(waitingPitch.x * receive);
				const v = y + datum + table[1] + traySeat;
				if (writing) {
					receiveCargo(ctx, x, y, Math.ceil(receive * depth()), order.key, carrier);
					box(ctx, u, v - boxSeat + Math.round((waitingPitch.y + boxSeat) * receive), order.key, order.version);
				} else tray(ctx, u, v + Math.round(waitingPitch.y * receive), order.key, order.version, false, false);
				return;
			}
			const loaded = writing ? progress < 0.5 : contact && progress > 0.5;
			const version = writing ? order.version : (records[slot]?.version ?? 1);
			const load = loaded ? version : undefined;
			receiveCargo(ctx, x, y, Math.ceil(receive * depth(load)), order.key, carrier, load);
			if (writing && contact && progress > 0.5)
				box(ctx, x + record[0], y + datum + record[1] + boxSeat, order.key, order.version);
		} else {
			tray(
				ctx,
				x + table[0],
				y + datum + table[1] + traySeat,
				order.key,
				order.version,
				!contact && writing,
				writing,
			);
			if (contact)
				forkCargo(
					ctx,
					x,
					y,
					record,
					order.key,
					writing ? order.version : records[slot].version,
				);
			mount(job, x + table[0], y + datum + table[1] + traySeat);
		}
	}
	moduleFrame(ctx, art, x, y, alarm ? 12 : 11);
}
