import { aperture, box, boxSeat, packet, tray, traySeat } from '../cargo';
import { tileSize, type RimPort } from '../../factory/topology';
import type { JackFacing } from '../../factory/ethernet-jack';
import { claim } from '../status-art';
import { gridLoad, renditionFrame } from './grid-cargo';
import { settledQueueShutter } from '../vault';
import { gridCastings, gridLayout, intakeShutterArt, moduleArt, paintBeltJoint, paintCasting, paintDeckEdge, paintDeckLoadWindow, paintDeckRim, paintIntakeShutters, registerMachine, rim } from './grid-floor';
import { groundOffset } from '$lib/render/workshop-camera';
import type { Mark } from './types';
import type { WorkerTrace } from './worker-trace';

export { moduleArt };
export const serviceArt = [moduleArt, intakeShutterArt] as const;
export const serviceCell = { width: 256, height: 168, x: 128, y: 109 };
type Pen = CanvasRenderingContext2D;
type Load = HTMLCanvasElement | Mark;

// A fixed handler has a single measured service span. Its fittings carry
// the admitted load straight through, without claiming any external Calls.
// Only workers with parallel sockets fit more than one row.
export const serviceLayout = gridLayout(4, 4, { w: 0, h: 0, center: { x: 0, y: 0 } });
const { order, centers, stride } = serviceLayout;
const rows = [3, 1, 0, 2]; // Keep a lone worker near the front of the deck.
export const serviceRow = rows.indexOf(0) - (rows.length - 1) / 2;
export const serviceReplyStart = 1 - 0.5 / serviceLayout.width;
// The first row's Intake casting opens on its negative u face.
export const serviceInlet: RimPort = { side: 'left', offset: serviceRow * tileSize };
const socket = registerMachine(null, 0);
const { cells, outlets } = gridCastings([
	{ kind: 'in', direction: 0 },
	{ kind: 'turn', direction: 0 },
	{ kind: 'turn', direction: 0 },
	{ kind: 'reply', direction: 0 },
], 4);
const intakeMount = cells[0].mount!;

function parcel(c: Pen, mark: Load, cx: number, foot: number,
	paper?: HTMLImageElement, cargo?: HTMLImageElement) {
	if (!('op' in mark)) return c.drawImage(mark, cx - 12, foot - 16);
	const key = mark.stockKey ?? mark.key;
	const frame = renditionFrame(mark.inFlight);
	if (frame !== undefined && cargo) gridLoad(c, cargo, frame, cx, foot);
	else if (mark.kitPart !== undefined) box(c, cx, foot + boxSeat, key, mark.version ?? 1, false, mark.kitPart);
	else if (paper && mark.stage === 'Save receipt') claim(c, paper, cx, foot, Math.abs(key) % 2);
	else if (mark.op === 'read') tray(c, cx, foot + traySeat, key, mark.version ?? 1, false, false);
	else if (mark.op === 'write' || mark.op === 'copy' || mark.op === 'reply')
		box(c, cx, foot + boxSeat, key, mark.version ?? 1);
	else packet(c, cx, foot + 5, key, !!mark.request && mark.request.operation !== 'Read');
}

const strokes = rows.map(() => ({ position: -1, drop: 0, item: undefined as Load | undefined }));

function serviceLanes(worker?: WorkerTrace, capacity = 1) {
	return worker ? Math.min(rows.length, Math.max(1, capacity, worker.slots.length)) : 1;
}

/** True when a fitted casting already occupies the fiber's edge seat.
 * A jack between two rows shares the seam with both castings. */
export function serviceCoversJack(side: JackFacing, along: number, worker?: WorkerTrace, capacity = 1) {
	const lanes = serviceLanes(worker, capacity);
	if (side === 'top') return rows[0] < lanes;
	if (side === 'bottom') return rows[rows.length - 1] < lanes;
	const row = along + rows.length / 2;
	return rows[Math.floor(row + 1e-6)] < lanes || rows[Math.ceil(row - 1e-6) - 1] < lanes;
}

/** Progress is the occupied fraction of a real service interval. The
 * first and last half-pitches operate the two lifts. Nothing runs while
 * waiting for a worker or backing off a rejected request. */
export function paintService(c: Pen, art: Parameters<typeof paintCasting>[1], x: number, y: number,
	progress = -1, offline = false, alarm = false, mark?: Load, paper?: HTMLImageElement,
	cargo?: HTMLImageElement, worker?: WorkerTrace, reduced = false, capacity = 1, beltPhase = -1, waiting = 0) {
	const lanes = serviceLanes(worker, capacity);
	for (let lane = 0; lane < lanes; lane++) {
		const stroke = strokes[lane];
		let item = lane === 0 ? mark : undefined, t = lane === 0 ? progress : -1;
		if (worker && worker.slots.length) {
			// On a wider bank show one physical slot per row. Prefer the
			// tracked job on its row and keep the other rows independent.
			let slot = lane;
			const selected = mark && 'op' in mark ? mark.workerSlot : undefined;
			if (selected !== undefined && selected % lanes === lane && worker.slots[selected] === mark)
				slot = selected;
			while (slot < worker.slots.length && (!worker.slots[slot] || worker.slots[slot]?.stage === 'Blocked'))
				slot += lanes;
			item = worker.slots[slot];
			t = item ? worker.progress[slot] : -1;
		}
		if (offline || !(t >= 0) || (item && 'op' in item && item.stage === 'Blocked')) {
			stroke.position = -1;
			stroke.item = undefined;
			continue;
		}
		if (reduced) t = 0.5;
		else if (item && 'op' in item && !item.attempt && worker?.interrupted(item)) t *= 0.5;
		const travel = serviceLayout.width * Math.min(1, t) - 0.5;
		stroke.position = Math.max(0, Math.min(serviceLayout.width - 1, travel));
		stroke.drop = Math.abs(travel - stroke.position) * 2;
		stroke.item = item;
	}
	y -= groundOffset;
	paintDeckEdge(c, art, serviceLayout, 'skirt', x, y);
	paintDeckEdge(c, art, serviceLayout, 'rear-rim', x, y);
	for (const i of order) {
		const p = centers[i], lane = rows[Math.floor(i / 4)], col = i % 4;
		const cell = lane < lanes ? cells[col] : socket;
		if (lane < lanes && !offline && !reduced) {
			const belt = cell.controls.get(col === 3 ? 'belt2' : 'belt0');
			if (belt) belt.pose = beltPhase;
			const { position, drop } = strokes[lane];
			if (position >= 0 && Math.abs(position - col) < 1) {
				if (belt && !drop) belt.pose = Math.round(position * 8) % 4;
				const tool = cell.controls.get('tool');
				if (tool) tool.pose = Math.round(4 * (col === 0 || col === 3 ? drop : 1 - Math.abs(position - col))) - 1;
			}
		}
		paintCasting(c, art, cell, x + p.x, y + p.y, null);
		for (const layer of cell.layers) layer.pose = -1;
		if ((alarm || offline) && !col && lane < lanes)
			rim(c, { x: x + p.x, y: y + p.y }, stride, false, offline ? '#ff8561' : '#f2c276');
	}
	paintDeckRim(c, art, serviceLayout, x, y);
	let occupied = false;
	for (let row = 0; row < 4; row++) {
		const lane = rows[row];
		if (lane >= lanes) continue;
		for (const { index, side, connected } of outlets) {
			const p = centers[row * 4 + index];
			paintBeltJoint(c, art, x + p.x, y + p.y, side, connected);
		}
	}
	for (let row = 0; row < 4; row++) {
		const lane = rows[row];
		if (lane >= lanes) continue;
		const { item, position, drop } = strokes[lane];
		const start = centers[row * 4];
		const depth = position * stride.y;
		const pose = lane === 0 && !offline ? settledQueueShutter(waiting) : 0;
		const inFront = depth <= intakeMount.depth;
		if (!inFront) paintIntakeShutters(c, art.shutters, intakeMount, x + start.x, y + start.y, pose);
		if (item && drop < 1) {
			occupied = true;
			const cx = x + start.x + Math.round(position * stride.x);
			const cy = y + start.y + Math.round(depth) - 11;
			if (drop) aperture(c, cx, cy, 12);
			parcel(c, item, cx, cy + Math.round(drop * 30), paper, cargo);
			if (drop) c.restore();
		}
		if (inFront) paintIntakeShutters(c, art.shutters, intakeMount, x + start.x, y + start.y, pose);
	}
	paintDeckLoadWindow(c, art, serviceLayout, occupied, x, y);
}
