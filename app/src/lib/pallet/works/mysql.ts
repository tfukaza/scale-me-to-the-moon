import { box, packet, stamp } from '../cargo';
import { groundOffset } from './workshop-camera';
import frames from './mysql.json';
import type { MySQLTrace } from './mysql-trace';

export const mysqlArt = '/machines/pallet-mysql.png';

/** The near lip follows the drum wall, one aperture for each row. The
 * second guide accepts competing tickets without replacing a held carton. */
export function mysqlFloor(
	c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, trace: MySQLTrace, reduced: boolean,
) {
	stamp(c, art, x, y, frames.body[0]);
	const base = y - groundOffset;
	let beam = 0;
	for (let i = 0; i < trace.rows.length; i++) {
		const row = trace.rows[i], side = i ? 1 : -1;
		const center = x + side * 24;
		const stroke = reduced && row.stroke > 0 ? 0.5 : row.stroke;
		beam = Math.max(beam, stroke);
		const latch = row.held ?? row.leaving;
		if (!latch && !row.active.length) continue;
		c.save();
		c.beginPath();
		for (let u = -16; u < 16; u++) {
			const lip = Math.round((u + 0.5) * -side * 7 / 12);
			c.rect(center + u, base - 34, 1, 39 + lip);
		}
		c.clip();
		if (latch) {
			const travel = row.held ? 0 : reduced ? 1 : row.departure;
			box(c, center, base + 6 + Math.round(29 * travel * travel), latch.buyer, 1);
		}
		for (const visit of row.active) {
			const refused = trace.screen >= visit.end;
			const t = reduced ? 1 : refused ? row.recoil :
				Math.min(1, (trace.screen - visit.start) / Math.min(500, visit.end - visit.start));
			const sink = Math.round(29 * (1 - t * t * (3 - 2 * t)));
			if (visit.sideGuide) packet(c, center - 8 * side, base + 6 + sink, visit.buyer, false);
			else box(c, center, base + 6 + sink, visit.buyer, 1);
		}
		c.restore();
	}
	stamp(c, art, x, y, frames.front[0]);
	stamp(c, art, x, y, frames.beam[Math.round(beam * 10)]);
	for (let i = 0; i < trace.rows.length; i++) {
		const row = trace.rows[i];
		const phase = row.recoil ? 4 : row.sold ? 5 : row.held ? 3 : Math.round((reduced && row.stroke ? 0.5 : row.stroke) * 2);
		stamp(c, art, x, y, (i ? frames.right : frames.left)[phase]);
	}
}
