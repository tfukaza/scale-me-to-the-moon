import { aperture, box, boxSeat, stamp } from './cargo';
import { idle, read, write, rise } from './sqlite-mount.json';
import { atOffset, groundOffset, type Foundation } from '$lib/render/workshop-camera';
import type { Point } from '../game/polyline';
import type { StationView } from './works/playback';

export const sqliteMountArt = '/machines/sqlite-mount.png';
type Row = { key: number; version: number; kitPart?: number };

export function sqliteFooting(base: Foundation): Foundation {
	const depth = base.depth ?? base.tiles;
	const row = depth % 2 === 0 ? 0.5 : 0;
	return { ...atOffset(base, base.tiles / 2 + 0.5, row, 0), tiles: 1, depth: 1, pad: base.pad };
}

export function drawStationFile(
	c: CanvasRenderingContext2D, image: HTMLImageElement, file: Point, station: StationView, reduced: boolean,
) {
	const work = station.local?.mark.localWorkKind === 'sqlite' ? station.local : undefined;
	const progress = !work ? -1 : reduced ? 0 : station.localProgress;
	drawSqliteMount(c, image, file.x, file.y, station.localRow, progress,
		work?.mark.op === 'write' ? work.item : undefined);
}

export function drawSqliteMount(
	c: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number,
	row: Row | undefined, progress = -1, incoming?: Row,
) {
	const strip = progress < 0 ? idle : incoming ? write : read;
	const index = Math.round(Math.max(0, Math.min(1, progress)) * (strip.length - 1));
	const { cell, drop } = strip[index];
	stamp(c, image, x, y + groundOffset, cell);
	// While the window is closed, the old row clears the lift. The new
	// insert is still in the amber write stroke until the measured commit.
	const item = incoming && progress >= 0.5 ? incoming : row;
	if (!item) return;
	if (drop > 0) aperture(c, x, y - rise, 12);
	box(c, x, y - rise + boxSeat + drop, item.key, item.version, false, item.kitPart);
	if (drop > 0) c.restore();
}
