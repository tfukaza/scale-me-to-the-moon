import { deckTileSheet, stampDeckTile } from '../../factory/deck-sprites';
import { WorkshopCamera, atOffset } from '$lib/render/workshop-camera';
import type { ForecastRun } from './calendar-replay';

export const manifest = { w: 300, h: 164, trimX: 0, trimY: 22 };
const camera = new WorkshopCamera(manifest);
const capacity = 2;

export async function fleetArt() {
	const tiles = new Image(), cargo = new Image();
	tiles.src = deckTileSheet;
	cargo.src = '/machines/grid-cargo.png';
	await Promise.all([tiles.decode(), cargo.decode()]);
	return { tiles, cargo };
}

export function positions(forecast: ForecastRun) {
	return forecast.openings.map((wave, i) => {
		const u = i - (forecast.openings.length - 1) / 2;
		const at = { u, v: -u, z: -51 };
		const places = Array.from({ length: wave.wanted }, (_, id) => {
			const x = id % capacity === 0 ? -0.25 : 0.25;
			return {
				id, footprint: { width: 0.5, depth: 0.5 },
				at: atOffset(at, x, -x, Math.floor(id / capacity) * 12),
			};
		});
		const loads = camera.sprites(places);
		return { wave, u, foot: camera.pixel(at), loads };
	});
}

/** Each column shows a new hourly order size. During a run the current
 * hour's unfilled trays stay empty. */
export function manifestPainter(canvas: HTMLCanvasElement, art: Awaited<ReturnType<typeof fleetArt>>,
	columns: ReturnType<typeof positions>, frame: number) {
	const c = canvas.getContext('2d')!;
	return (active?: ForecastRun['openings'][number], filled = 0) => {
		c.clearRect(0, 0, canvas.width, canvas.height);
		for (const { foot, u } of columns) {
			stampDeckTile(c, art.tiles, u, 0, 3, foot.x, foot.y - 14);
		}
		for (const { wave, loads } of columns) {
			const delivered = active === wave;
			for (const { part, foot } of loads) {
				const top = part.id >= loads.length - capacity;
				const missing = delivered && part.id >= filled;
				c.globalAlpha = delivered || top ? 1 : 0.55;
				const source = missing ? 0 : top ? frame : 7;
				c.drawImage(art.cargo, source * 32, 0, 32, 40, foot.x - 16, foot.y - 30, 32, 40);
			}
		}
		c.globalAlpha = 1;
	};
}
