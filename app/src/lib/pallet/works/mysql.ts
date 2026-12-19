import { aperture, box, packet, stamp } from '../cargo';
import { groundOffset } from '$lib/render/workshop-camera';
import frames from './mysql.json';
import type { Claim, MySQLTrace } from './mysql-trace';

export const mysqlArt = '/machines/pallet-mysql.png';

function rowLift(c: CanvasRenderingContext2D, art: HTMLImageElement, x: number, y: number, bay: number,
	center: number, buyer: number, sink: number) {
	stamp(c, art, x, y + sink, frames.lift[bay]);
	box(c, center, y - groundOffset + 3 + sink, buyer, 1);
}

function intakeSink(visit: Claim, screen: number, recoil: number, reduced: boolean) {
	const t = reduced ? 1 : screen >= visit.end ? recoil :
		Math.min(1, (screen - visit.start) / Math.min(500, visit.end - visit.start));
	return Math.round(29 * (1 - t * t * (3 - 2 * t)));
}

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
		const swapping = !!row.replaced && !reduced;
		const releasingOld = swapping && row.exchange < 0.5;
		const latch = releasingOld ? row.replaced : row.held ?? row.leaving;
		if (!latch && !row.active.length) continue;
		c.save();
		c.beginPath();
		for (let u = -16; u < 16; u++) {
			const lip = Math.round((u + 0.5) * -side * 7 / 12);
			c.rect(center + u, base - 34, 1, 39 + lip);
		}
		c.clip();
		if (latch) {
			const travel = swapping ? 1 - Math.abs(1 - 2 * row.exchange)
				: row.held ? 0 : reduced ? 1 : row.departure;
			rowLift(c, art, x, y, i, center, latch.buyer, Math.round(29 * travel * travel));
		}
		for (const visit of row.active) {
			if (!visit.sideGuide) rowLift(c, art, x, y, i, center, visit.buyer, intakeSink(visit, trace.screen, row.recoil, reduced));
		}
		c.restore();
		const guide = center + 19 * side;
		for (const visit of row.active) {
			if (!visit.sideGuide) continue;
			aperture(c, guide, base + 3, 11);
			packet(c, guide, base + 2 + intakeSink(visit, trace.screen, row.recoil, reduced), visit.buyer, false);
			c.restore();
		}
	}
	stamp(c, art, x, y, frames.front[0]);
	stamp(c, art, x, y, frames.beam[Math.round(beam * 10)]);
	for (let i = 0; i < trace.rows.length; i++) {
		const row = trace.rows[i];
		const phase = row.recoil ? 4 : row.sold ? 5 : row.held ? 3 : Math.round((reduced && row.stroke ? 0.5 : row.stroke) * 2);
		stamp(c, art, x, y, (i ? frames.right : frames.left)[phase]);
	}
}
