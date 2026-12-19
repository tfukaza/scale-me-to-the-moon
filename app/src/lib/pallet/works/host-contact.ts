import { describeSlot, ownerAt } from './cluster-racks';
import { rackLayout, rackSurface } from './pod-rack';
import type { ReadWindow } from './read-trace';
import { halfTile, type Foundation, type WorkshopCamera } from '$lib/render/workshop-camera';
import type { Playback } from './playback';
import type { AssemblyWindow } from './assembly-trace';

/** Slot centers use the same projected contact plane and order as the
 * physical rack. Their touch alternatives live on the host's label. */
export function hostSlots(camera: WorkshopCamera, base: Foundation, capacity: number) {
	const { x, y } = rackSurface(camera, base, 'lid');
	return rackLayout(capacity).mounts.map(({ slot, dx, dy }) => ({
		slot, x: x + dx - 2 * halfTile.x, y: y + dy - 2 * halfTile.y,
		width: 4 * halfTile.x, height: 4 * halfTile.y,
	}));
}

export interface HostSlot {
	readonly pad: number;
	readonly slot: number;
	readonly detail: string;
	readonly change?: number;
	readonly contact?: ReadWindow;
	readonly work?: AssemblyWindow;
}

/** Moving the replay is a separate action from inspecting an idle slot.
 * A neighbouring Pod changing state does not count as this slot starting. */
export function inspectSlot(play: Playback, pad: number, slot: number, at: number): HostSlot | undefined {
	const frames = play.receipt.fitted?.[pad]?.host?.placements;
	if (!frames) return;
	const index = frames.findLastIndex(f => f.at <= at);
	const state = frames[index];
	if (!state) return;
	const pod = ownerAt(state, slot);
	let change: number | undefined;
	for (let i = index + 1; i < frames.length; i++) {
		const next = frames[i];
		const occupant = ownerAt(next, slot);
		if (next.phase !== state.phase || occupant?.id !== pod?.id || occupant?.ready !== pod?.ready ||
			occupant?.failed !== pod?.failed || occupant?.draining !== pod?.draining) {
			change = next.at;
			break;
		}
	}
	// A sidecar is part of a Pod, but only the head accepts a parcel.
	const station = play.stations[pad];
	const lead = pod?.offset === slot;
	const task = lead && station.worker?.slots[pod.slot];
	const kit = task && play.assembly?.owner(task);
	const work = kit ? play.assembly?.inspect(kit, at) : undefined;
	const contact = lead && pod.image === 'nodejs' ? play.reads?.atCell(pad, slot, at) : undefined;
	const detail = play.shift.card.pads[pad].name + ' · Slot ' + (slot + 1) + ' · ' +
		describeSlot(state, slot, station, contact?.from === at);
	return { pad, slot, detail, change, contact, work };
}
