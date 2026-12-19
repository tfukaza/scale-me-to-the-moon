import type { Mount } from './tracking';
import { edgeLanding, edgeChamber, edgePocket, edgeBuffer } from './edge';
import { box, tray, stamp, boxSeat, traySeat } from './cargo';
import type { Item, Tray, Machine } from './yard';
import type { Mark } from '../game/packet-mark';
import anchors from './vault.json';
import { copyPort, shelfSeats, type VaultMounts } from './vault-mounts';
import { groundOffset } from './works/workshop-camera';
import { gridLoad, pipeFrame } from './works/grid-cargo';
import type { ReplayScale } from '../game/pace';

export const vaultArt = '/machines/pallet-vault.png';
// Full travel of the hoist and the bolted replica coupling, in native pixels.
export const vaultCell = { width: 160, height: 160, x: 80, y: 132 } as const;
type Pen = CanvasRenderingContext2D;
type Point = [number, number];
const datum = -groundOffset;
const steps = 36;
const home = anchors.positions[0].record;
export function settledQueueShutter(waiting: number) {
	return 3 * Math.min(waiting, 3);
}

// A queued request is still optical. The three amber shutters on the
// jamb signal the backlog until a real carrier rises inside the machine.
export function queueShutter(waiting: readonly Mark[], pace: ReplayScale, screen: number, still: boolean) {
	const count = Math.min(waiting.length, 3);
	if (!count || still) return settledQueueShutter(count);
	const mark = waiting[count - 1];
	const start = pace.screenAt(mark.at);
	const duration = mark.until === undefined ? 120 : Math.min(120, (pace.screenAt(mark.until) - start) / 2);
	const t = duration > 0 ? Math.min(1, Math.max(0, (screen - start) / duration)) : 1;
	return 3 * (count - 1) + 1 + Math.round(2 * t * (2 - t));
}

export function drawQueueRegister(ctx: Pen, art: CanvasImageSource, x: number, y: number, step: number) {
	stamp(ctx, art, x, y, anchors.register[step]);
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
	const entry = t / 0.18;
	return still ? 5 : Math.round(5 * Math.min(1, entry, (1 - t) / 0.18, Math.abs(t - 0.5) / 0.18));
}

export function drawerLoad(job: Mark, now: number) {
	if (!engaged(job, now) || job.readMiss) return 0;
	const received = now - job.at >= (job.until - job.at) / 2;
	return (job.op === 'write' || job.op === 'copy') !== received ? job.version ?? 0 : 0;
}

function depth(version?: number) {
	const { tray, box, revised } = anchors.receiver;
	return version === undefined ? tray : version >= 2 ? revised : box;
}

// Each column ends on the last exposed pixel of the projected steel lip.
function clipReceiver(ctx: Pen, x: number, y: number) {
	const { edge } = anchors.receiver;
	const u = x + anchors.positions[0].table[0];
	ctx.save();
	ctx.beginPath();
	for (let i = 0; i < edge.length; i++)
		ctx.rect(u - 22 + i, y + datum - 36, 1, 37 + edge[i]);
	ctx.clip();
}

function recordCargo(ctx: Pen, x: number, y: number, item: Item, art?: HTMLImageElement) {
	const frame = pipeFrame(item.cargo);
	if (art && frame !== undefined) gridLoad(ctx, art, frame, x, y);
	else box(ctx, x, y, item.key, item.version, false, item.kitPart);
}

function receiveCargo(
	ctx: Pen,
	x: number,
	y: number,
	drop: number,
	key: number,
	carrier: 'read' | 'write',
	item?: Item,
	art?: HTMLImageElement,
) {
	const showTray = drop < depth();
	const showBox = item !== undefined && drop < depth(item.version);
	if (!showTray && !showBox) return;
	const [u, v] = anchors.positions[0].table;
	if (drop) clipReceiver(ctx, x, y);
	if (showTray) tray(ctx, x + u, y + datum + v + traySeat + drop, key, 1, false, carrier === 'write');
	if (showBox) recordCargo(ctx, x + home[0], y + datum + home[1] + boxSeat + drop, item, art);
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
			box(ctx, u, v, key, version, false, job.kitPart);
			ctx.restore();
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
function moduleFrame(ctx: Pen, art: CanvasImageSource, x: number, y: number, index: number) {
	stamp(ctx, art, x, y, anchors.attachments[index]);
}

// As the high fork clears its shelf the top of a revised carton passes
// behind the crossmember. The front winch also crosses this opening, so
// keep those baked pixels intact instead of repainting the lintel over it.
function clipFork(ctx: Pen, x: number, y: number, record: readonly number[]) {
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
	return raised;
}
function forkCargo(ctx: Pen, x: number, y: number, record: readonly number[], item: Item, art?: HTMLImageElement) {
	const raised = clipFork(ctx, x, y, record);
	recordCargo(ctx, x + record[0], y + datum + record[1] + boxSeat, item, art);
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

/** The table reader uses the standard casing with the fork parked.
 * The hydraulic head still follows disk service independently of output. */
export function readerHousing(ctx: Pen, art: HTMLImageElement, x: number, y: number,
	working: boolean, writing: boolean, progress: number, still: boolean, alarm: boolean) {
	stamp(ctx, art, x, y, anchors.postgres);
	stamp(ctx, art, x, y, anchors.positions[0].lift);
	stamp(ctx, art, x, y, driveFrame(working, writing, progress, still));
	moduleFrame(ctx, art, x, y, alarm ? 12 : 11);
}

/** A missed lookup has no contact. A write may bring a new row.
 * The two front pockets are the only visible destinations. */
export function contactSlot(records: readonly Item[], job: Tray | undefined, writing: boolean, accepts: boolean) {
	// Different records can share a carton shape. A measured miss must
	// leave the fork empty even if a similar carton sits on the shelf.
	if (!job || job.stage === 'miss' || job.receipt?.matched !== undefined) return -1;
	let slot = 0;
	while (slot < records.length) {
		const row = records[slot];
		if (row.code !== undefined && job.order.code !== undefined
			? row.code === job.order.code : row.key === job.order.key) break;
		slot++;
	}
	if (writing ? !accepts : slot === records.length) return -1;
	return Math.min(slot, anchors.pockets.length - 1);
}

function forkFrame(slot: number, travel: number, still: boolean) {
	if (slot < 0) return anchors.positions[0];
	const step = still ? 16 : Math.round(steps * travel);
	return anchors.positions[step + slot * (steps + 1)];
}

function forkTransfer(writing: boolean, progress: number, internalFeed: boolean) {
	const travel = internalFeed ? Math.min(1, Math.max(0, (progress * 8 - 1) / 6)) : progress;
	return writing ? travel : 1 - travel;
}

/** One casting for the visible fork and its pointer target. The empty
 * fork uses the receiver stroke to reach or leave the shelf. */
export function forkPose(slot: number, writing: boolean, progress: number, still: boolean, internalFeed: boolean,
	batch = false) {
	const travel = forkTransfer(writing, progress, internalFeed);
	const end = internalFeed && !batch ? Math.min(1, 8 * (writing ? 1 - progress : progress)) : 1;
	return forkFrame(slot, travel * end * end * (3 - 2 * end), still);
}

export function coupling(copying: boolean, progress: number, still: boolean, phase = -1, purge = false) {
	const jaw = copying && !still ? Math.round(4 * Math.sin(Math.PI * progress)) : Math.max(0, phase);
	return anchors.attachments[jaw + (purge ? 6 : 1)];
}

function housing(
	ctx: Pen, art: CanvasImageSource, x: number, y: number, pose: ReturnType<typeof forkPose>,
	postgres: boolean, replica: boolean, contact: boolean, writing: boolean, progress: number,
	still: boolean, copying: boolean, phase = -1, purge = false,
) {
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
}

// The same castings and hoist serve a desk, a drawing archive and a pallet
// workshop. A load is registered at its contact centre, behind the guard.
// Standby writes in the single-table view are applications of a copy.
export function paintPostgres(
	ctx: Pen, art: CanvasImageSource, x: number, y: number, replica: boolean, active: boolean,
	writing: boolean, progress: number, still: boolean, alarm = false,
	cargo?: (x: number, y: number, moving: boolean) => void,
	backlog: number | null = 0,
) {
	const pose = forkPose(active ? 0 : -1, writing, progress, still, true);
	housing(ctx, art, x, y, pose, true, replica, active, writing, progress, still, active && replica && writing);
	if (cargo) {
		const [u, v] = anchors.pockets[0];
		// The incoming record slides into the back of an occupied shelf.
		// The committed face stays visible until the write completes.
		if (!writing) cargo(x + u, y + datum + v, false);
		if (active) {
			// The archive uses the same steel lip as the record store. The
			// load must clear it before the light can leave the cabinet.
			const load = forkFrame(0, forkTransfer(writing, progress, true), still).record;
			const fraction = still ? 1 : Math.min(1, 8 * (writing ? progress : 1 - progress));
			const drop = Math.round(depth(1) * (1 - fraction * fraction * (3 - 2 * fraction)));
			const raised = clipFork(ctx, x, y, load);
			if (drop) clipReceiver(ctx, x, y);
			cargo(x + load[0], y + datum + load[1] + drop, true);
			if (drop) ctx.restore();
			if (raised) ctx.restore();
		}
		if (writing) cargo(x + u, y + datum + v, false);
	}
	moduleFrame(ctx, art, x, y, alarm ? 12 : 11);
	if (backlog !== null) drawQueueRegister(ctx, art, x, y, backlog);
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
	internalFeed = false,
	batchPhase?: number,
	cargoArt?: HTMLImageElement,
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
	const receive = internalFeed && !still ? Math.max(0, 1 - 8 * dock) : 0;
	const pose = forkPose(slot, writing, progress, still, internalFeed, batchPhase !== undefined);
	housing(ctx, art, x, y, pose, !!postgres, replica, contact, writing, progress, still, copying, phase, purge);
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
		recordCargo(ctx, x + seat.x, y + seat.y, item, cargoArt);
	}
	if (magazine && !still) {
		const cover = anchors.shutter[Math.round(dock * 8 * anchors.shutter.length)];
		if (cover) stamp(ctx, art, x, y, cover);
	}
	if (job && order && !returning) {
		const { table, record } = forkFrame(slot, forkTransfer(writing, progress, internalFeed), still);
		if (receive) {
			const carrier = writing ? 'write' : 'read';
			const loaded = writing ? progress < 0.5 : contact && progress > 0.5;
			const item = loaded ? writing ? order : records[slot] : undefined;
			receiveCargo(ctx, x, y, Math.ceil(receive * depth(item?.version)), order.key, carrier, item, cargoArt);
			if (writing && contact && progress > 0.5)
				recordCargo(ctx, x + record[0], y + datum + record[1] + boxSeat, order, cargoArt);
		} else {
			tray(
				ctx,
				x + table[0],
				y + datum + table[1] + traySeat,
				order.key,
				order.version,
				!contact && writing,
				writing,
				order.kitPart,
			);
			if (contact) forkCargo(ctx, x, y, record, writing ? order : records[slot], cargoArt);
			mount(job, x + table[0], y + datum + table[1] + traySeat);
		}
	}
	moduleFrame(ctx, art, x, y, alarm ? 12 : 11);
}
