import { expect, it } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { podGauge, tryFit } from '../pod-gauge';
import { rackMounts } from '../pod-rack';
import { buildingTiles } from '../workshop-deck';
import { WorkshopCamera, halfTile } from '../workshop-camera';

const shift = campaign.find(s => s.key === 'kits/shared-machine/2')!;
const { sockets, pads } = shift.card;
const base = { u: -0.5, v: 2, z: 0 };
const camera = new WorkshopCamera({ w: 781, h: 509 }, 2);

function assembly(pad: number) {
	const site = { ...base, pad, tiles: buildingTiles(pads[pad]) };
	return podGauge(camera, site, sockets)!;
}

it('keeps every raised socket within its own detent, even at the turn between rows', () => {
	expect(buildingTiles(pads[1])).toBe(4);
	expect(assembly(0)).toBeUndefined();
	for (const pad of [1, 2]) {
		const gauge = assembly(pad);
		const mounts = rackMounts(10);
		for (const cell of gauge.cells) {
			const i = gauge.stops.findIndex(n => n > cell.slot);
			const hits = gauge.choices.filter(({ x, y, width, height, value }) => {
				const dx = (cell.x - x - width / 2) / halfTile.x;
				const dy = (cell.y - y - height / 2) / halfTile.y;
				const length = gauge.stops[value] - (gauge.stops[value - 1] ?? 0);
				return Math.abs(dx + dy) < length && Math.abs(dy - dx) < 2;
			});
			expect(hits).toEqual([gauge.choices[i]]);
			const origin = camera.anchor(base);
			expect(cell.x - mounts[cell.slot].dx).toBe(origin.x - (pad === 1 ? 2 * halfTile.x : 0));
			expect(Number.isInteger(cell.y)).toBe(true);
		}
	}
});

it('previews the real pending and occupied slots without mutating a paused run or its saved settings', () => {
	const play = new Playback(shift, [2, 0]);
	const stamps = assembly(1);
	const host = play.stations[2];
	play.seek(0);
	expect(host.reserved).toBe(4);
	expect(tryFit(play, stamps.choices[0])).toBeUndefined();
	const opening = tryFit(play, stamps.choices[2])!;
	expect(opening.used).toBe(8);
	expect(opening.controller).toMatchObject({ desired: 4, ready: 0, pending: 2 });
	play.seek(1004);
	const paused = tryFit(play, stamps.choices[2], 1004)!;
	expect(paused.controller).toMatchObject({ desired: 4, ready: 2, pending: 2 });
	expect(play.pins).toEqual([2, 0]);
	expect(host.reserved).toBe(4);
	expect(play.stations[1].pods).toMatchObject({ desired: 1, ready: 1 });
	expect(host.worker!.busy).toBe(1);
	const edited = new Playback(shift, paused.pins);
	edited.seek(1004);
	expect(edited.stations[1].pods).toEqual(paused.controller);
	edited.seek(0);
	expect(edited.stations[2].reserved).toBe(8);
});
