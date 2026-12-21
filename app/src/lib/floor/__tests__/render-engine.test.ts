import { clampPlacement, footprintOf, project, rimEdge, socketRadius } from '../camera/isometric';
import { gridMachine, footprintRadius, occupiedAt, tileSize, type Machine } from '../../game/service/topology';
import { expect, it } from 'vitest';
import { waitingEthernet, type Grid, type Trace } from '../../game/resources/module-grid';
import type { AddressLookup } from '../../game/infrastructure/regions';
import { socketRise } from '../cable/fiber';
import { serviceDeckRise } from '../camera/deck-grid';
import { deckMount } from '../deck/open-deck';
import { conveyorPhase, gridCastings, kitFrame } from '../deck/grid-floor';
import { claimStaging, coupled, departureStaging, followStaging, gridDrives, gridMotion, ethernetInlet, liftDepth, mergeTrays, packRack, packTrays, trainMotion, type Drive, type GridMotion } from '../deck/grid-motion';
import { atOffset, placedAt, WorkshopCamera } from '$lib/floor/camera/workshop-camera';
import { QueueLine, type Delivery } from '../../game/resources/broker';
import { fiber } from '../cable/fiber';
import { messageHopMs } from '../../game/traffic';
import edgeAtlas from '../buildings/edge.json';
import { prepareCargo } from '../buildings/cargo';
import { forkPose } from '../buildings/vault';
import type { Tray } from '../buildings/yard';
import { InferenceStream } from '../../campaign/ai-workload';
import mysqlAtlas from '../buildings/mysql.json';
import { deckBounds, machineGrid, type Board } from '../../game/service/topology';
import type { TrafficLeg } from '../../game/traffic';
import { liveCamera } from '../paint';
import { lossesAt } from '../effects/losses';
import { livePace, PaceClock } from '../../game/pace';
import { modemPose } from '../buildings/modem';
import { cablePath, cableSeats } from '../cable/cable';
import { Floor } from '../../game/placeables/floor';
import { Platform } from '../../game/placeables/entities';
import { connectorOverhang, portOf } from '../../game/placeables/ports';
import { servingLayout } from '../../game/placeables/layouts';
import { lossHoldMs } from '../effects/packet-burst';

const board = { w: 960, h: 560 };
const base = { u: 0, v: 0, z: 0, pad: 0, tiles: 4 };
const view = new WorkshopCamera(board);

it('moves the empty PostgreSQL fork between the receiver and the shelf within the reserved stroke', () => {
	const home = forkPose(-1, false, 0, false, true);
	for (const slot of [0, 1]) {
		const shelf = forkPose(slot, true, 0.875, false, true);
		const half = forkPose(slot, false, 0.0625, false, true);
		expect(forkPose(slot, false, 0, false, true).record).toEqual(home.record);
		expect(half.record).not.toEqual(home.record);
		expect(half.record).not.toEqual(shelf.record);
		expect(forkPose(slot, false, 0.125, false, true)).toEqual(shelf);
		expect(forkPose(slot, true, 0.9375, false, true)).toEqual(half);
		expect(forkPose(slot, true, 1, false, true).record).toEqual(home.record);
		expect(forkPose(slot, true, 1, false, true, true)).toEqual(shelf);
	}
});

it('joins only usable deck outlets and caps the unused return on a shared Call lift', () => {
	const grid: Grid = [
		{ kind: 'query', direction: 3, found: 0, miss: 0 }, null, null,
		{ kind: 'ethernet', direction: 3 }, { kind: 'turn', direction: 1 }, null,
		{ kind: 'turn', direction: 1 }, { kind: 'turn', direction: 3 }, null,
	];
	const { outlets, cells } = gridCastings(grid, 3);
	expect(outlets).toEqual([
		{ index: 1, side: 1, connected: true },
		{ index: 3, side: 3, connected: true },
		{ index: 4, side: 1, connected: false },
		{ index: 6, side: 1, connected: false },
		{ index: 7, side: 3, connected: false },
	]);
	expect(cells[2].port).toBe('park');
	expect(cells[2].layers).toHaveLength(0);
});

it('advances the connected tread between pallets on the shared animation clock', () => {
	const chain: Grid = [
		{ kind: 'ethernet', direction: 0 }, { kind: 'turn', direction: 0 }, { kind: 'reply', direction: 0 },
		{ kind: 'turn', direction: 0 }, null, null,
	];
	const { cells, belts } = gridCastings(chain, 3);
	const through = cells[1].controls.get('belt0')!;
	expect(through).toBe(cells[1].controls.get('belt2'));
	expect(belts.has(through)).toBe(true);
	expect(belts.has(cells[3].controls.get('belt0')!)).toBe(false);
	expect([0, 33.33, 100, 200, 300, 400].map(at => conveyorPhase(at, false))).toEqual([-1, 0, 1, 2, 3, 0]);
	expect(conveyorPhase(200, true)).toBe(-1);
});

it('snaps a fractional pivot only after composing its parent and local offsets', () => {
	const parent = atOffset(base, 0.01, 0, 0);
	const at = atOffset(parent, 0.01, 0, 0);
	const [sprite] = view.sprites([{ id: 7, at, pivot: { x: 0.2, y: -0.4 }, footprint: { width: 1, depth: 1 } }]);
	expect(sprite.foot.x).toBe(480);
	expect(sprite.anchor.x).toBe(481);
});

it('resolves the frontmost part of a long rail by overlap even when its center is farther away', () => {
	const rail = { id: 2, at: base, footprint: { width: 8, depth: 1, height: 40 } };
	const lip = { id: 1, at: atOffset(base, -2, 1.25, 0), footprint: { width: 1, depth: 1, height: 18 } };
	const cap = { id: 0, at: atOffset(lip.at, -0.1, -0.1, 18), footprint: lip.footprint };
	for (const parts of [[cap, lip, rail], [rail, lip, cap]]) {
		expect(view.sprites(parts).map(({ part }) => part.id)).toEqual([2, 1, 0]);
	}
});

it('orders overlapping pads before rounding and resolves exact ties by stable identity', () => {
	const other = { ...base, pad: 1 };
	for (const v of [-0.001, 0, 0.001]) {
		const neighbor = { ...other, v };
		const scene = view.register([neighbor, base]);
		expect(scene.positions[0]).toEqual(scene.positions[1]);
		expect(scene.order.at(-1)).toBe(v < 0 ? 0 : 1);
		expect(view.register([base, neighbor]).order).toEqual(scene.order);
	}
});

it('passes a half-tile pallet across the common edge of two adjacent tiles in every direction', () => {
	const stride = { x: 24, y: 14 };
	for (const [out, u, v] of [[0, 1, 0], [1, 0, 1], [2, -1, 0], [3, 0, -1]] as const) {
		const trace: Trace = { id: 1, key: 'a', at: 0, end: 24, steps: [
			{ index: 0, arrive: 4, start: 4, end: 12, out },
			{ index: 1, arrive: 12, start: 12, end: 20 },
		] };
		const centers = [view.pixel(base), view.pixel(atOffset(base, u, v, 0))];
		const seam = atOffset(base, u / 2, v / 2, 0);
		const left = view.pixel(atOffset(seam, -0.25, 0.25, 0));
		const top = view.pixel(atOffset(seam, -0.25, -0.25, 0));
		for (const t of [11.999, 12, 12.001]) {
			const p = gridMotion(trace, t, stride)!;
			const center = centers[p.index];
			expect(center.x + Math.round(p.x) - 12).toBe(left.x);
			expect(center.y + Math.round(p.y) - p.lift - 7).toBe(top.y);
		}
	}
});

it('starts both committed Splitter loads at the divider and reaches a booked inlet continuously', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [null, null, null, { kind: 'ethernet', direction: 0 }, { kind: 'splitter', direction: 0 },
		{ kind: 'turn', direction: 0 }, null, { kind: 'turn', direction: 1 }, null];
	const divider = { index: 4, arrive: 7, start: 7, end: 15 };
	const parent: Trace = { id: 1, key: 'request', at: 0, end: 15, steps: [
		{ index: 3, arrive: 0, start: 0, end: 7, out: 0 }, divider,
	] };
	const branch = (out: 0 | 1, start: number): Trace => ({ id: out + 2, key: parent.key, at: divider.start, end: start + 12,
		steps: [{ ...divider, out }, { index: out === 0 ? 5 : 7, arrive: divider.end, start, end: start + 8 }] });
	expect(gridMotion(parent, divider.end - 0.001, stride, grid)).toMatchObject({ index: 4, x: 0, y: 0 });
	for (const [out, x] of [[0, -24], [1, 24]] as const) {
		const child = branch(out, 15);
		expect(gridMotion(child, 15, stride, grid)).toMatchObject({ x, y: -14, lift: 0 });
		expect(gridMotion(child, 17, stride, grid)).toMatchObject({ x: x / 2, y: -7 });
		expect(gridMotion(child, 19, stride, grid)).toMatchObject({ x: 0, y: 0 });
	}

	const waiting = branch(0, 20);
	const approachingSeam = gridMotion(waiting, 15.75, stride, grid)!;
	expect(approachingSeam.progress).toBeLessThan(0.5);
	expect(approachingSeam.staging).toMatchObject({ direction: 0, arrive: 15, start: 20 });
	for (const at of [17, 19.999, 20])
		expect(gridMotion(waiting, at, stride, grid)).toMatchObject({ x: -12, y: -7 });
	expect(gridMotion(waiting, 22, stride, grid)).toMatchObject({ x: -6, y: -3.5 });
	const brieflyWaiting = branch(0, 15.01);
	expect(gridMotion(brieflyWaiting, 15.01, stride, grid)!.x).toBeLessThan(-23.9);
	expect(gridMotion(brieflyWaiting, 17, stride, grid)).toMatchObject({ x: -12, y: -7 });

	const fitted = grid.with(7, { kind: 'merge', direction: 2 });
	const parked: Trace = { ...branch(1, 15), end: 15, parkedAtMerge: true,
		steps: [{ ...divider, out: 1 }, { index: 7, arrive: 15, start: 15, end: 15, merge: { lane: 0, received: 1, total: 2 } }] };
	expect(gridMotion(parked, 15, stride, fitted)).toMatchObject({ index: 7, x: 24, y: -14 });
	expect(gridMotion(parked, 19, stride, fitted)).toMatchObject({ index: 7, x: -6, y: 3.5 });
});

it('keeps the two live Pack inputs and the committed output on their physical path', () => {
	const stride = { x: 24, y: 14 };
	const first: Trace = { id: 1, key: 'x', initial: 'cone', at: 0, end: 10, parkedAtPack: true, steps: [
		{ index: 3, arrive: 0, start: 0, end: 10, out: 0 },
		{ index: 4, arrive: 10, start: 10, end: 10 },
	] };
	const last: Trace = { id: 2, key: 'x', initial: 'nozzle', at: 0, end: 12, steps: [
		{ index: 1, arrive: 0, start: 0, end: 12, out: 1 },
		{ index: 4, arrive: 12, start: 12, end: 12 },
	] };
	const merged: Trace = { id: 3, key: 'x', at: 12, end: 20, packInputs: [first, last],
		steps: [{ index: 4, arrive: 12, start: 12, end: 20 }] };
	expect(gridMotion(first, 11, stride)).toMatchObject({ index: 4, x: -12, y: -7, lift: 0, value: 'cone' });
	const collected: GridMotion[] = [];
	packTrays(merged, 12, stride, collected);
	expect(collected).toMatchObject([{ index: 4, x: -12, y: -7, lift: 0, value: 'cone' }]);
	expect(gridMotion(merged, 12, stride)).toMatchObject({ index: 4, x: 12, y: -7, lift: 0, value: 'nozzle' });
	expect(gridMotion(merged, 19.99, stride)).toMatchObject({ index: 4, x: 0, y: 0, lift: 0, value: 'nozzle' });
	const committed: Trace = { ...merged, end: 27, steps: [
		{ ...merged.steps[0], packed: 'rocket', out: 0 },
		{ index: 5, arrive: 20, start: 20, end: 27 },
	] };
	expect(gridMotion(committed, 20, stride)).toMatchObject({ index: 5, x: -24, y: -14, lift: 0, value: 'rocket' });
	expect(gridMotion(committed, 21, stride)!.x).toBeGreaterThan(-24);
	expect(gridMotion(committed, 24, stride)).toMatchObject({ index: 5, x: 0, y: 0, lift: 0, value: 'rocket' });
});

it('parks the Merge lanes separately and walks the joined payload into Pack through the measured approach', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [null, { kind: 'turn', direction: 1 }, null, { kind: 'turn', direction: 0 },
		{ kind: 'merge', direction: 0 }, { kind: 'pack', direction: 1 }, null, null, null];
	const first: Trace = { id: 1, key: 'x', initial: 'cone', at: 0, end: 10, parkedAtMerge: true, steps: [
		{ index: 3, arrive: 0, start: 0, end: 10, out: 0 },
		{ index: 4, arrive: 10, start: 10, end: 10, merge: { lane: 0, received: 1, total: 2 } },
	] };
	const last: Trace = { id: 2, key: 'x', initial: 'nozzle', at: 0, end: 12, mergeLane: 1, steps: [
		{ index: 1, arrive: 0, start: 0, end: 12, out: 1 },
	] };
	const joined: Trace = { id: 3, key: 'x', at: 12, end: 24, mergeInputs: [first, { ...last, steps: [
		...last.steps, { index: 4, arrive: 12, start: 12, end: 12, merge: { lane: 1, received: 2, total: 2 } },
	] }], steps: [
		{ index: 4, arrive: 12, start: 12, end: 12, out: 0, merge: { received: 2, total: 2 } },
		{ index: 5, arrive: 12, start: 16, end: 24 },
	] };
	const across = gridMotion(last, 11.999, stride, grid, 3)!;
	expect(across.index).toBe(4);
	expect(across.x).toBeCloseTo(-6);
	expect(across.y).toBeCloseTo(3.5);
	expect(gridMotion(first, 15, stride, grid)).toMatchObject({ index: 4, x: 6, y: -3.5, value: 'cone' });
	const tailAt = (trace: Trace, now: number, fitted = grid) => {
		const loads: GridMotion[] = [];
		mergeTrays(trace, now, stride, fitted, gridMotion(trace, now, stride, fitted), loads);
		return loads[0];
	};
	expect(tailAt(joined, 15)).toMatchObject({ index: 5, x: -18, y: -17.5, value: 'cone' });
	expect(gridMotion(joined, 15, stride, grid)).toMatchObject({ index: 5, x: -30, y: -10.5, value: 'nozzle' });
	const approaching = gridMotion(joined, 18.5, stride, grid)!;
	const following = tailAt(joined, 18.5);
	expect(approaching.x - following.x).toBeCloseTo(12);
	expect(approaching.y - following.y).toBeCloseTo(7);
	expect(tailAt(joined, 20)).toMatchObject({ index: 5, value: 'cone' });
	expect(tailAt(joined, 20).x).toBeGreaterThan(-12);
	expect(tailAt(joined, 22)).toBeUndefined();
	expect(gridMotion(joined, 22, stride, grid)).toMatchObject({ index: 5, x: 0, y: 0, value: 'nozzle' });

	const bend: Grid = [...grid.slice(0, 5), { kind: 'turn', direction: 1 }, null, null, { kind: 'pack', direction: 2 }];
	const routed: Trace = { ...joined, end: 25, steps: [joined.steps[0],
		{ index: 5, arrive: 12, start: 12, end: 16, out: 1 },
		{ index: 8, arrive: 16, start: 17, end: 25 },
	] };
	expect(tailAt(routed, 15.5, bend)).toMatchObject({ index: 5, value: 'cone' });
	expect(tailAt(routed, 15.5, bend).x).toBeLessThan(0);
	const onBend = tailAt(routed, 16, bend);
	expect(onBend).toMatchObject({ index: 5, value: 'cone' });
	expect(Math.hypot(onBend.x, onBend.y)).toBe(0);
	expect(gridMotion(routed, 16.5, stride, bend)).toMatchObject({ index: 8, x: 12, y: -7, value: 'nozzle' });
	expect(gridMotion(routed, 18, stride, bend)).toMatchObject({ index: 8, x: 6, y: -3.5, value: 'nozzle' });
	expect(tailAt(routed, 18, bend)).toMatchObject({ index: 5, x: -6, y: 3.5, value: 'cone' });
	expect(gridMotion(routed, 19, stride, bend)).toMatchObject({ index: 8, x: 0, y: 0, value: 'nozzle' });
	expect(tailAt(routed, 19, bend)).toMatchObject({ index: 8, x: 12, y: -7, value: 'cone' });
});

it('lowers a partial Pack carrier once seated and raises the filed sheet before the next booking', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'turn', direction: 0 }, { kind: 'pack', direction: 0 }];
	const partial: Trace = { id: 1, key: 'plan', initial: 'plan', at: 0, end: 13, steps: [
		{ index: 0, arrive: 0, start: 0, end: 10, out: 0 },
		{ index: 1, arrive: 10, start: 10, end: 13, pack: { received: 1, total: 2, strokes: 0, products: [] } },
	] };
	const next: Trace = { id: 2, key: 'next', at: 13, end: 22,
		steps: [{ index: 1, arrive: 13, start: 14, end: 22 }] };
	const { sample: rack, filings } = packRack(1, [partial, next], grid);
	expect(filings).toEqual([{ start: 11, end: 14 }]);
	expect(gridMotion(partial, 10.5, stride, grid)?.filing).toBeUndefined();
	expect(gridMotion(partial, 11, stride, grid)).toMatchObject({ x: 0, y: 0, lift: 0, filing: 0 });
	expect(gridMotion(partial, 12, stride, grid)).toMatchObject({ x: 0, y: 0, lift: -liftDepth / 2, filing: 0.5 });
	expect(rack(12.99)).toEqual({ sheets: 0, drop: 0 });
	expect(gridMotion(partial, 13, stride, grid)).toBeUndefined();
	expect(rack(13)).toEqual({ sheets: 1, drop: 1 });
	expect(rack(13.5)).toEqual({ sheets: 1, drop: 0.5 });
	expect(rack(14)).toEqual({ sheets: 1, drop: 0 });
	expect(packRack(1, [partial, { ...next, steps: [{ ...next.steps[0], start: 13 }] }], grid).sample(13))
		.toEqual({ sheets: 1, drop: 0 });
});

it('keeps the carrier on the Pack die until the completed product can move', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'pack', direction: 0 }, { kind: 'reply', direction: 0 }];
	const press = { index: 0, arrive: 12, start: 12, end: 20 };
	const live: Trace = { id: 1, key: 'kit', initial: 'nozzle', at: 12, end: 20, steps: [press] };
	const booked: Trace = { ...live, end: 35, steps: [
		{ ...press, packed: 'page', out: 0 },
		{ index: 1, arrive: 20, start: 28, end: 35 },
	] };
	expect(gridMotion(live, 19.99, stride, grid)).toMatchObject({ index: 0, x: 0, y: 0 });
	expect(gridMotion(booked, 19.99, stride, grid)).toMatchObject({ index: 0, x: 0, y: 0 });
	expect(gridMotion(booked, 20, stride, grid)).toMatchObject({ index: 1, x: -24, y: -14, value: 'page' });
	expect(gridMotion(booked, 25, stride, grid)).toMatchObject({ index: 1, x: -12, y: -7 });
	expect(gridMotion(booked, 28, stride, grid)).toMatchObject({ index: 1, x: -12, y: -7 });
	expect(gridMotion(booked, 29, stride, grid)!.x).toBeGreaterThan(-12);
});

it('lowers a live tray on the reserved Send and Reply strokes before dispatch is recorded', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'ethernet', direction: 0 }, { kind: 'query', direction: 0 }, { kind: 'reply', direction: 0 }];
	const send: Trace = { id: 1, key: 'x', at: 0, end: 18, steps: [
		{ index: 0, arrive: 0, start: 0, end: 8, out: 0 },
		{ index: 1, arrive: 8, start: 8, end: 18 },
	] };
	const earlier = gridDrives(send, 14, stride, grid);
	const later = gridDrives(send, 17, stride, grid);
	expect(earlier.pallet).toMatchObject({ index: 1, well: 'send' });
	expect(later.pallet!.lift).toBeLessThan(earlier.pallet!.lift);
	expect(later.drives.at(-1)).toMatchObject({ index: 1, part: 'send' });

	const reply: Trace = { ...send, steps: [send.steps[0], { ...send.steps[1], index: 2 }] };
	const exit = gridDrives(reply, 17, stride, grid);
	expect(exit.pallet).toMatchObject({ index: 2, well: 'out' });
	expect(exit.pallet!.lift).toBeLessThan(0);
	expect(exit.drives.at(-1)).toMatchObject({ index: 2, part: 'tool' });
	expect(gridMotion(reply, 18, stride, grid)).toBeUndefined();
});

it('clears the Reply well by departure whether delivery is known or still running', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'turn', direction: 0 }, { kind: 'reply', direction: 0 }];
	const live: Trace = { id: 1, key: 'pipe', initial: 'Purple', at: 0, end: 18, steps: [
		{ index: 0, arrive: 0, start: 0, end: 11, out: 0 },
		{ index: 1, arrive: 11, start: 11, end: 18 },
	] };
	const recorded = { ...live, end: 22 };
	for (const trace of [live, recorded]) {
		const before = gridDrives(trace, 17.5, stride, grid);
		expect(before.pallet).toMatchObject({ index: 1, well: 'out' });
		expect(before.pallet!.lift).toBeLessThan(-30);
		expect(gridDrives(trace, 18, stride, grid).pallet).toBeUndefined();
	}
	expect(gridDrives(recorded, 20, stride, grid).drives).toEqual([{ index: 1, part: 'tool', pose: 3 }]);
	expect(gridDrives(recorded, 21.5, stride, grid).drives).toEqual([{ index: 1, part: 'tool', pose: 1 }]);
	expect(gridDrives(recorded, 22, stride, grid).drives).toEqual([]);
});

it('holds booked deck work at one inlet contact and releases it from that same seam', () => {
	const stride = { x: 24, y: 14 };
	const grid: Grid = [{ kind: 'turn', direction: 0 }, { kind: 'pack', direction: 0 }, { kind: 'ethernet', direction: 3 }];
	const ticket = (id: number, arrive: number, start: number): Trace => ({ id, key: String(id), initial: 'cone', at: 0,
		end: start + 8, steps: [
			{ index: 0, arrive: 0, start: 0, end: arrive, out: 0 },
			{ index: 1, arrive, start, end: start + 8 },
		] });
	const active = ticket(1, 6, 6), first = ticket(2, 8, 14), second = ticket(3, 9, 22);
	const waiting = gridMotion(first, 10, stride, grid)!;
	expect(gridMotion(active, 10, stride, grid)).toMatchObject({ index: 1, x: 0, y: 0 });
	expect(waiting).toMatchObject({ index: 1, x: -12, y: -7, staging: { direction: 0, arrive: 8, start: 14 } });
	const approaching = gridMotion(first, 8 - 0.0001, stride, grid)!;
	expect(approaching.index).toBe(0);
	expect(approaching.x).toBeCloseTo(waiting.x + stride.x);
	expect(approaching.y).toBeCloseTo(waiting.y + stride.y);
	expect(gridMotion(first, 14, stride, grid)).toMatchObject({ index: 1, x: -12, y: -7 });
	expect(gridMotion(first, 15, stride, grid)!.x).toBeGreaterThan(-12);
	expect(gridDrives(first, 10, stride, grid).drives).toEqual([]);

	const staging = new Map<number, GridMotion>();
	const other = gridMotion(second, 10, stride, grid)!;
	for (const firstInPaint of [waiting, other]) {
		claimStaging(staging, firstInPaint, 3, 3);
		claimStaging(staging, firstInPaint === waiting ? other : waiting, 3, 3);
		expect([...staging.values()]).toEqual([waiting]);
		staging.clear();
	}
	const a = gridMotion(first, 15, stride, grid)!;
	claimStaging(staging, gridMotion(second, 15, stride, grid)!, 3, 3);
	claimStaging(staging, a, 3, 3);
	expect([...staging.values()]).toEqual([a]);

	const intake: Trace = { id: 4, key: 'k', at: 8, end: 21, steps: [
		{ index: 2, arrive: 8, start: 14, end: 21 },
	] };
	expect(waitingEthernet(grid, intake, 7.9)).toBeUndefined();
	expect(waitingEthernet(grid, intake, 8)).toBe(2);
	expect(waitingEthernet(grid, intake, 13.9)).toBe(2);
	expect(waitingEthernet(grid, intake, 14)).toBeUndefined();
	expect(waitingEthernet(grid, first, 10)).toBeUndefined();
	expect(gridMotion(intake, 8, stride, grid)).toMatchObject({ index: 2, x: -12, y: 7, lift: -liftDepth });
	expect(gridMotion(intake, 9, stride, grid)!.lift).toBeGreaterThan(-liftDepth);
	expect(gridMotion(intake, 9, stride, grid)!.lift).toBeLessThan(0);
	expect(gridDrives(intake, 9, stride, grid).drives).toEqual([]);
	expect(gridMotion(intake, 12, stride, grid)).toMatchObject({ index: 2, x: -12, y: 7, lift: 0 });
	expect(gridMotion(intake, 15, stride, grid)!.x).toBeGreaterThan(-12);
	expect(gridMotion(intake, 18, stride, grid)).toMatchObject({ index: 2, x: 0, y: 0, lift: 0 });
	// An Intake parallel to the edge picks the same exterior side when
	// the whole board rotates. The static berth uses this same direction.
	expect(ethernetInlet(0, 2, 3, 9)).toBe(1);
	expect(ethernetInlet(2, 3, 3, 9)).toBe(2);
	expect(ethernetInlet(8, 0, 3, 9)).toBe(3);
	expect(ethernetInlet(6, 1, 3, 9)).toBe(0);
});

it('keeps a trailing tray on its upstream belt through arrival and promotion', () => {
	const stride = { x: 24, y: 14 };
	const centers = [{ x: 0, y: 0 }, stride];
	const grid: Grid = [{ kind: 'turn', direction: 0 }, { kind: 'pack', direction: 0 }];
	const head: Trace = { id: 1, key: 'first', at: 0, end: 26, steps: [
		{ index: 0, arrive: 0, start: 0, end: 8, out: 0 },
		{ index: 1, arrive: 8, start: 18, end: 26 },
	] };
	const departing: Trace = { id: 2, key: 'second', at: 4, end: 10, steps: [
		{ index: 0, arrive: 4, start: 4, end: 10, out: 0 },
	] };
	const booked: Trace = { ...departing, end: 34, steps: [...departing.steps, { index: 1, arrive: 10, start: 26, end: 34 }] };
	const sample = (trace: Trace, at: number, occupied: readonly GridMotion[] = []) => {
		const leader = gridMotion(head, at, stride, grid)!;
		const follower = gridMotion(trace, at, stride, grid)!;
		if (!follower.staging) expect(departureStaging(follower, trace, grid, 2)).toBe(true);
		const holding = new Map<number, GridMotion>(), trailing = new Map<number, GridMotion>();
		claimStaging(holding, follower, 2, 2, trailing);
		claimStaging(holding, leader, 2, 2, trailing);
		expect(holding.get(0)).toBe(leader);
		expect(trailing.get(0)).toBe(follower);
		if (followStaging(leader, follower, centers, stride, occupied))
			return centers[follower.index].x + follower.x;
	};
	expect(sample(departing, 9.99)).toBe(0);
	expect(sample(booked, 10)).toBe(0);
	expect(sample(booked, 19)).toBeGreaterThan(0);
	expect(sample(booked, 20.666)).toBeCloseTo(12);
	const promoted = gridMotion(booked, 21, stride, grid)!;
	expect(centers[promoted.index].x + promoted.x).toBe(12);
	expect(sample(booked, 10, [{ index: 0, x: 0, y: 0, lift: 0 }])).toBeUndefined();
	expect(sample(booked, 10, [{ index: 0, x: 12 - 1e-13, y: 7, lift: 0 }])).toBe(0);
});

it('queues on the actual Call return tile through the receiving booking', () => {
	const stride = { x: 24, y: 14 };
	const width = 4;
	const grid: Grid = [null, { kind: 'query', source: 'writer', direction: 3 }, null, null,
		null, null, { kind: 'turn', direction: 1 }, null];
	const centers = grid.map((_, i) => ({ x: (i % width - Math.floor(i / width)) * stride.x,
		y: (i % width + Math.floor(i / width)) * stride.y }));
	const returned = (id: number, end: number): Trace => ({ id, key: 'page', at: 0, end, steps: [
		{ index: 1, port: 2, out: 1, arrive: 0, start: 0, end,
			call: { id, source: 'writer', depart: 4, arrive: 7, start: 7, end: 9, returned: end - 5,
				liftAt: end - 5, resume: end - 5, value: 'page', found: true } },
	] });
	const book = (trace: Trace, start: number): Trace => ({ ...trace, end: start + 4, steps: [
		...trace.steps, { index: 6, arrive: trace.end, start, end: start + 4 },
	] });
	const leader = book(returned(1, 15), 22);
	const live = returned(2, 20), booked = book(live, 27);
	const follow = (trace: Trace, at: number) => {
		const head = gridMotion(leader, at, stride, grid, width)!;
		const tail = gridMotion(trace, at, stride, grid, width)!;
		if (!tail.staging) expect(departureStaging(tail, trace, grid, width)).toBe(true);
		expect(head.staging?.approach).toBe(2);
		expect(tail.staging?.approach).toBe(2);
		expect(followStaging(head, tail, centers, stride, [head])).toBe(true);
		return { x: centers[tail.index].x + tail.x, y: centers[tail.index].y + tail.y };
	};
	expect(follow(live, 19.999)).toEqual(centers[2]);
	expect(follow(booked, 20)).toEqual(centers[2]);
	const before = follow(booked, 23.999);
	const promoted = gridMotion(booked, 24, stride, grid, width)!;
	expect(before.x).toBeCloseTo(centers[6].x + promoted.x);
	expect(before.y).toBeCloseTo(centers[6].y + promoted.y);
});

it('projects recorded train cars through their own contacts and couples only neighboring cars of one train', () => {
	const stride = { x: 24, y: 14 };
	const width = 4;
	const grid: Grid = [null, { kind: 'query', source: 'writer', direction: 3 }, null, null,
		null, { kind: 'turn', direction: 0 }, { kind: 'reply', direction: 0 }, null];
	const trace: Trace = {
		id: 1, key: 'page', at: 0, end: 28,
		steps: [{
			index: 1, arrive: 0, start: 0, end: 18,
			unanswered: { source: 'writer', depart: 2, arrive: 5, train: {
				id: -1, port: 2, direction: 1, at: 7, total: 2,
				cars: [
					{ row: 0, packet: -2, value: '21', cargo: 'plan', depart: 7, arrived: 10, deckAt: 10, raisedAt: 12, beltEnd: 16 },
					{ row: 1, packet: -3, value: '17', cargo: 'engine', depart: 9, arrived: 12, deckAt: 12, raisedAt: 14, beltEnd: 18 },
				],
			} },
		}],
		replyTrain: { id: -4, port: 6, direction: 0, at: 24, total: 2, cars: [
			{ row: 0, packet: -5, value: '21', cargo: 'plan', deckAt: 20, depart: 24 },
			{ row: 1, packet: -6, value: '17', cargo: 'engine', deckAt: 22, depart: 26 },
		] },
	};
	function cars(now: number) {
		const loads: GridMotion[] = [];
		trainMotion(trace, now, stride, grid, width, loads, []);
		return loads;
	}
	expect(cars(9.999)).toEqual([]);
	expect(cars(10)).toMatchObject([{ index: 2, lift: -liftDepth, value: 'plan' }]);
	const [first, second] = cars(14.5);
	expect(first).toMatchObject({ index: 6, from: 2, to: 6, value: 'plan' });
	expect(second).toMatchObject({ index: 2, from: 2, to: 6, value: 'engine' });
	expect(coupled(first, second)).toBe(true);
	const [lead, rear] = cars(22.75);
	expect(lead).toMatchObject({ index: 6, from: 5, value: 'plan' });
	expect(rear).toMatchObject({ index: 5, from: 5, value: 'engine' });
	expect(coupled(lead, rear)).toBe(true);
	expect(coupled(lead, { ...rear, stream: { id: -1, row: 1 } })).toBe(false);
	expect(cars(26)).toEqual([]);
});

it('starts scalar and streamed cargo on the booked return lift with their carriage', () => {
	const grid: Grid = [null, { kind: 'query', direction: 3 }, null, null, null, { kind: 'reply', direction: 0 }];
	const stride = { x: 24, y: 14 };
	for (const streaming of [false, true]) {
		const resume = 40;
		const arrive = streaming ? 47.5 : 45;
		const call = { id: 1, source: 'table', depart: 8, arrive: 12, start: 12, end: 16,
			returned: 20, liftAt: 20, resume, value: 'rocket', cleared: streaming ? 47 : undefined };
		const trace: Trace = { id: call.id, key: 'k', at: 20, end: arrive + 7, steps: [
			{ index: 1, port: 2, returnOnly: true, arrive: 20, start: 20, end: arrive, out: 1, call,
				belt: streaming ? [{ start: 45, end: arrive }] : undefined },
			{ index: 5, arrive, start: arrive, end: arrive + 7 },
		] };
		const at = (now: number) => gridDrives(trace, now, stride, grid);
		expect(at(resume - 0.01)).toEqual({ pallet: undefined, drives: [] });
		expect(at(resume).pallet).toMatchObject({ index: 2, lift: -liftDepth, well: 'return' });
		const middle = at(streaming ? 42.5 : 41.25);
		expect(middle.pallet).toMatchObject({ index: 2, x: 0, y: 0, lift: -liftDepth / 2 });
		expect(middle.drives).toEqual([{ index: 2, part: 'return', pose: 1 }]);
	}
});

it('waits below the return table for the next row without replaying intake or the send stroke', () => {
	const grid: Grid = [{ kind: 'query', direction: 0, found: 0 }, { kind: 'reply', direction: 0 }];
	const call = { id: 4, source: 'storage', depart: 10, arrive: 14, start: 14, end: 22,
		returned: 27, liftAt: 31, resume: 31, value: 'row:7:2' };
	const child: Trace = { id: 6, key: 'k', at: 27, end: 47, steps: [
		{ index: 0, returnOnly: true, arrive: 27, start: 27, end: 36, out: 0, call },
		{ index: 1, arrive: 36, start: 36, end: 43 },
	] };
	const at = (now: number) => gridDrives(child, now, { x: 24, y: 14 }, grid);
	expect(at(30)).toEqual({ pallet: undefined, drives: [] });
	const rising = at(32.25);
	expect(rising.pallet).toMatchObject({ x: 0, y: 0, lift: -liftDepth / 2, well: 'return', value: call.value });
	expect(rising.drives.map(d => d.part)).toEqual(['return']);
	expect(kitFrame(at(37).pallet?.value)).toBe(9);
	expect(kitFrame('row:7:3')).toBe(10);
	expect(kitFrame('receipt')).toBe(6);
	expect(at(28).pallet).toBeUndefined();
	// A dropped package has no return lift reservation, even on a stopped replay.
	const lost: Trace = { ...child, stop: 'unwired', end: 27, steps: [{ ...child.steps[0], end: 27, call: undefined }] };
	expect(gridMotion(lost, 27, { x: 24, y: 14 })).toBeUndefined();
});

it('couples adjacent rows through a shared seam without joining nearby results from another Call', () => {
	const stride = { x: 24, y: 14 };
	function row(id: number, ordinal: number, start: number): Trace {
		const call = { id, row: ordinal, source: 'table', depart: 1, arrive: 5, start: 5, end: 9,
			returned: start - 1, liftAt: start - 1, resume: start - 1, value: 'identical' };
		return { id: id + ordinal, key: 'same address', at: call.returned, end: start + 8, steps: [
			{ index: 0, returnOnly: true, arrive: call.returned, start: call.resume, end: start + 6, out: 0, call,
				belt: [{ start, end: start + 3 }] },
			{ index: 1, arrive: start + 6, start: start + 6, end: start + 8 },
		] };
	}
	const lead = row(1, 0, 16), tail = row(1, 1, 19.5);
	const seam = gridMotion(lead, 20.5, stride)!;
	expect(seam).toMatchObject({ x: 12, y: 7 });
	expect(coupled(seam, gridMotion(tail, 20.5, stride)!)).toBe(true);
	expect(coupled(seam, gridMotion(row(2, 1, 19.5), 20.5, stride)!)).toBe(false);
	expect(coupled(seam, gridMotion(row(1, 2, 19.5), 20.5, stride)!)).toBe(false);
	const before = gridMotion(lead, 21.999, stride)!;
	const after = gridMotion(lead, 22, stride)!;
	expect(Math.round(before.x)).toEqual(stride.x + Math.round(after.x));
	expect(Math.round(before.y)).toEqual(stride.y + Math.round(after.y));
	expect(coupled(after, gridMotion(tail, 22, stride)!)).toBe(true);
	expect(gridMotion(lead, 20.5, stride)).toEqual(seam);
});

it('shows each lost packet once where it was lost: on a deck, at a building or on a fiber', () => {
	const leg = (id: number, from: string, to: string, t1: number, lost: boolean, reply = false) =>
		({ id, kind: 'read' as const, key: id, cable: from + '>' + to, from, to, t0: t1 - 4, t1, reply, lost });
	const stay = (id: number, node: string, end: number, lost: boolean) =>
		({ id, kind: 'read' as const, key: id, node, arrive: end - 2, start: end - 1, end, rejected: lost, lost });
	const tray: Trace = { id: 7, key: '7', at: 8, end: 12, stop: 'unwired', steps: [{ index: 0, arrive: 8, start: 8, end: 12, out: 0 }] };
	const traffic = {
		legs: [leg(1, 'modem', 'app', 5, false), leg(2, 'app', 'db', 9, true), leg(3, 'app', 'modem', 9, true, true)],
		stays: [stay(4, 'db', 10, true), stay(5, 'db', 11, true), stay(6, 'db', 11, false), stay(7, 'app', 12, true)],
		walks: [{ node: 'app', trace: tray }],
		now: 30,
	};
	const hold = lossHoldMs * livePace;
	const places = (now: number, window = hold) => [...lossesAt(traffic, now, window).places.values()];
	expect(places(4)).toEqual([]);
	// One request lost on the fiber, two turned away at the database, one tray spilled on the deck. The error on
	// its way home and the platform's refusal of the spilled tray's request are the same losses, not more.
	expect(places(20)).toEqual([{ node: 'db', cable: undefined, count: 2, at: 11 }, { node: undefined, cable: 'app>db', count: 1, at: 9 }]);
	expect(lossesAt(traffic, 20, hold).trays).toBe(1);
	// The same playhead shows the same losses however it was reached, and only what was lost since the last frame is new.
	expect(places(20)).toEqual(places(20));
	expect(lossesAt(traffic, 12, 1)).toMatchObject({ trays: 1 });
	expect(places(12, 1)).toEqual([]);
	// A callout holds for its time after the latest loss at its place, and then clears.
	expect(places(22)).toEqual([{ node: 'db', cable: undefined, count: 1, at: 11 }]);
	expect(places(11 + hold)).toEqual([]);
});

it('ends every cable on a platform at the tip of the housing of its Ethernet module or Query, past the cell\'s edge', () => {
	const floor = Floor.fromRecord({
		buildings: [
			{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
			{ id: 'app', type: 'nodejs', at: { u: 8, v: 1 }, modules: servingLayout('app', 4, 4) },
			{ id: 'db', type: 'postgresql', at: { u: 16, v: -2 } },
		],
		cables: [{ id: 'c1', type: 'cable', from: 'modem', to: 'app' }, { id: 'c2', type: 'cable', from: 'app', to: 'db' }],
	});
	let ends = 0;
	for (const cable of floor.cables()) for (const end of [cable.from, cable.to]) {
		if (!(end instanceof Platform)) continue;
		const port = portOf(cable, end)!;
		const path = cablePath(cable.from, cable.to, cableSeats(cable));
		const tip = end === cable.from ? path[0] : path.at(-1)!;
		// The light in the fiber stops at the connector's socket: half a tile from the module's centre to the deck's
		// wall, then the length of the housing that reaches past it.
		const cell = end.cellPosition(port.cell);
		const foot = liveCamera.project({ u: cell.u, v: cell.v, z: 0 });
		const half = liveCamera.project({ u: cell.u + 0.5 + connectorOverhang, v: cell.v, z: 0 });
		const reach = Math.hypot(half.x - foot.x, half.y - foot.y);
		expect(Math.hypot(tip.x - foot.x, tip.y - foot.y)).toBeCloseTo(reach, 0);
		ends++;
	}
	expect(ends).toBe(2);
});

it('draws the whole world from one clock: a pause holds stage time, and a playhead is the same picture at any speed or frame rate', () => {
	const frame = 1000 / 30;
	const slow = new PaceClock(), fast = new PaceClock(), choppy = new PaceClock();
	for (let i = 0; i < 8; i++) slow.advance(frame, 1);
	for (let i = 0; i < 2; i++) fast.advance(frame, 4);
	for (let i = 0; i < 4; i++) choppy.advance(2 * frame, 1);
	expect(fast.playhead).toBeCloseTo(slow.playhead, 9);
	expect(choppy.playhead).toBeCloseTo(slow.playhead, 9);
	// Stage time is the playhead at 1×: eight frames of screen time, whichever way they were played.
	expect(slow.stageMs).toBeCloseTo(8 * frame, 6);
	expect(slow.stageMs).toBeCloseTo(slow.playhead / livePace, 9);
	expect(modemPose(fast.stageMs, false)).toBe(modemPose(slow.stageMs, false));
	// A paused floor is not advanced, so nothing read from the clock moves; a stalled frame plays at most a tenth of a second.
	const held = slow.stageMs;
	slow.advance(0, 1);
	expect(slow.stageMs).toBe(held);
	slow.advance(5000, 1);
	expect(slow.stageMs).toBeCloseTo(held + 100, 6);
});
