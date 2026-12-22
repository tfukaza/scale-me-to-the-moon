import { aperture, box, boxSeat, prepareCargo, stamp } from './cargo';
import { gridLoad, kitFrame } from '../deck/grid-cargo';
import type { TrafficStay, StoreLoad } from '../../game/traffic';
import { storeTransitMs } from '../../game/traffic';
import { phasePose } from '../animation/clip';
import { groundOffset } from '../camera/workshop-camera';
import atlas from './vault.json';

export const vaultArt = '/machines/pallet-vault.png';
export const vaultCargo = '/machines/pallet-yard.png';
const { dock, lift, bay, mouth, well, wellRadius, pitch, baseCount, indicator, lamps } = atlas.mounts;

export const platterCount = (level = 1) => baseCount + Math.max(0, Math.floor(level) - 1);
export const vaultHeight = (level: number) => (platterCount(level) - 1) * pitch - atlas.hoist[5];

/** Match the baked outline of the top platter and hoist above the footprint. */
export function onVault(level: number, x: number, y: number) {
	const rim = atlas.rim[Math.floor(x) - atlas.body[4]];
	return rim < 0 && y >= rim - (platterCount(level) - 1) * pitch && y < 0;
}

function ease(value: number) {
	const t = Math.max(0, Math.min(1, value));
	return t * t * (3 - 2 * t);
}

const between = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

const parked = { liftY: well, shuttleX: dock[0], shuttleY: well, hatch: -1, head: 0, cover: 0, opening: 0, carrying: false, returnLoad: false };

function serviceProgress(stay: TrafficStay, now: number) {
	return Math.min(1, Math.max(0, (Math.min(now, stay.end) - stay.start) / (stay.store!.plannedEnd - stay.start)));
}

/** Sample in the original reservation, even when power cuts it short. */
export function vaultPose(stay: TrafficStay | undefined, now: number, still: boolean) {
	const work = stay?.store;
	if (!stay || !work || now < stay.start) return parked;
	const count = platterCount(work.level);
	const hatch = ((Number(stay.key) || 0) % count + count) % count;
	const height = hatch * pitch;
	const end = work.plannedEnd;
	const transit = work.transit ?? storeTransitMs(stay.start, end);
	if (now >= end || transit <= 0) return parked;
	// A power cut freezes the original stroke. An ordinary handoff has
	// already shut the shaft by the moment the cable may carry its reply.
	const at = Math.min(now, stay.end);
	const returning = at >= end - transit;
	const progress = Math.min(1, (at - stay.start) / transit, (end - at) / transit);
	// The leaves retract during the hidden approach. Accelerate once through
	// the shaft, brake at the stop, then let the shuttle take the load.
	const cover = still ? 1 : ease(progress / 0.18);
	const stop = lift[1] - height;
	const liftY = still ? (returning ? dock[1] : stop) : between(well, stop, travel((progress - 0.085) / 0.465));
	// Keep the side shutter open until the shuttle withdraws.
	const door = still ? 1 : ease((progress - 0.46) / 0.17);
	const side = still ? 0 : travel((progress - 0.57) / 0.29);
	return {
		liftY, hatch, head: Math.round((atlas.head.length - 1) * ease((progress - 0.68) / 0.3)),
		opening: Math.round(atlas.hatch.length * door), cover: Math.round(atlas.cover.length * cover),
		shuttleX: between(dock[0], bay[0], side), shuttleY: between(liftY, bay[1] - height, side),
		carrying: !returning || !!work.result, returnLoad: returning,
	};
}

// A motor ramps up and brakes over a fifth of the run at either end.
function travel(t: number) {
	const ramp = 0.2;
	const u = Math.min(1, Math.max(0, t));
	const edge = Math.min(u, 1 - u);
	const distance = edge < ramp ? edge * edge / (2 * ramp) : edge - ramp / 2;
	return (u < 0.5 ? distance : 1 - ramp - distance) / (1 - ramp);
}

/** One extra turn per disk transfer, easing into and out of the idle spin. */
export function vaultLogoPose(stage: number, stay: TrafficStay | undefined, now: number, still: boolean) {
	if (still) return 0;
	const extra = stay?.store ? ease(serviceProgress(stay, now)) : 0;
	return phasePose(stage / 6400 + extra, atlas.logo.length);
}

interface VaultArt {
	readonly vault: HTMLImageElement;
	readonly parts: HTMLImageElement;
	readonly cartons?: HTMLImageElement;
}

function cargo(c: CanvasRenderingContext2D, art: VaultArt, x: number, y: number, load?: StoreLoad) {
	if (load && !load.part && art.cartons) {
		prepareCargo(art.cartons);
		box(c, x, y - groundOffset + boxSeat, load.key, load.version);
	} else gridLoad(c, art.parts, load ? kitFrame(load.part ?? 'record') : 0, x, y - groundOffset);
}

function draw(c: CanvasRenderingContext2D, art: VaultArt, x: number, y: number,
	replica: boolean, stay: TrafficStay | undefined, now: number, stage: number, still: boolean, active: number, offline: boolean, level: number) {
	const { liftY, shuttleX, shuttleY, carrying, returnLoad, hatch, head, opening, cover } = vaultPose(stay, now, still);
	// Finish an existing trip before retiring its shelf on a downgrade.
	const count = Math.max(platterCount(level), hatch + 1);
	const top = y - (count - 1) * pitch;
	stamp(c, art.vault, x, y, atlas.body);
	for (let i = 0; i < count; i++) {
		const stop = y - i * pitch;
		stamp(c, art.vault, x, stop, stop === top ? atlas.platter : atlas.lower);
		if (stop === top) stamp(c, art.vault, x, top, atlas.logo[vaultLogoPose(stage, stay, now, still || offline)]);
		stamp(c, art.vault, x, stop, atlas.head[hatch === i && !still ? head : 0]);
	}
	stamp(c, art.vault, x, top, atlas.hoist);
	const underDeck = liftY >= dock[1] - 8;
	const load = returnLoad ? stay?.store?.result : stay?.store?.load;
	if (hatch >= 0 && cover === atlas.cover.length) {
		if (underDeck) aperture(c, x + dock[0], y - groundOffset + dock[1], wellRadius);
		stamp(c, art.vault, x, y + liftY - dock[1], atlas.lift);
		const entering = shuttleX !== dock[0];
		if (entering) {
			// The bed and its load share the jamb. Above the shutter, even a
			// tall part disappears behind the chamber ceiling.
			c.save();
			c.beginPath();
			const sill = y - groundOffset - hatch * pitch;
			c.rect(x + atlas.body[4], sill - 64, mouth - atlas.body[4], 96);
			if (opening) {
				const [, , width, , left] = atlas.hatch[0];
				for (let u = 0; u < width; u++)
					c.rect(x + left + u, sill + atlas.header[u], 1, atlas.hatch.length);
			}
			c.clip();
		}
		stamp(c, art.vault, x + shuttleX - dock[0], y + shuttleY - dock[1], atlas.shuttle);
		if (carrying) cargo(c, art, x + shuttleX, y + shuttleY, load);
		if (entering) c.restore();
		if (underDeck) c.restore();
	}
	if (cover < atlas.cover.length) stamp(c, art.vault, x, y, atlas.cover[cover]);
	for (let i = 0; i < count; i++) {
		const door = hatch === i ? opening : 0;
		if (door < atlas.hatch.length) stamp(c, art.vault, x, y - i * pitch, atlas.hatch[door]);
		stamp(c, art.vault, x, y - i * pitch, atlas.front);
	}
	stamp(c, art.vault, x, top, atlas.crown);
	if (hatch >= 0 && !offline) {
		c.fillStyle = stay?.store?.operation === 'read' ? '#85d6ff' : '#a1edb9';
		c.fillRect(x + indicator[0] - 1, y - groundOffset + indicator[1] - hatch * pitch, 3, 2);
	}
	if (replica) stamp(c, art.vault, x, y, atlas.coupling);
	for (let i = 0; i < lamps.length; i++) {
		const [u, v] = lamps[i];
		c.fillStyle = i < active ? (stay?.store?.operation === 'read' ? '#85d6ff' : '#a1edb9') : '#233f51';
		c.fillRect(x + u, y - groundOffset + v, 2, 1);
	}
}

let buffer: CanvasRenderingContext2D | null | undefined;
export function vault(c: CanvasRenderingContext2D, art: VaultArt, x: number, y: number,
	replica: boolean, stay: TrafficStay | undefined, now: number, stage: number, still: boolean, active: number, offline: boolean, level: number) {
	if (!offline) return draw(c, art, x, y, replica, stay, now, stage, still, active, false, level);
	// Tint the assembled silhouette once so the layers still occlude the cable behind the vault.
	if (buffer === undefined) {
		const canvas = document.createElement('canvas');
		canvas.width = 160;
		canvas.height = 0;
		buffer = canvas.getContext('2d');
	}
	if (!buffer) return draw(c, art, x, y, replica, stay, now, stage, still, 0, true, level);
	const anchor = vaultHeight(Math.max(level, stay?.store?.level ?? 1)) + groundOffset + 16;
	if (buffer.canvas.height < anchor + 48) buffer.canvas.height = anchor + 48;
	buffer.clearRect(0, 0, 160, buffer.canvas.height);
	draw(buffer, art, 80, anchor, replica, stay, now, stage, still, 0, true, level);
	buffer.globalCompositeOperation = 'source-atop';
	buffer.fillStyle = 'rgba(13,24,42,0.64)';
	buffer.fillRect(0, 0, 160, buffer.canvas.height);
	buffer.globalCompositeOperation = 'source-over';
	c.drawImage(buffer.canvas, x - 80, y - anchor);
}
