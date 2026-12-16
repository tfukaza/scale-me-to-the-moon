import { crate, rim, track, strokes } from './lunar-atlas.json';
import { crates, gates, sorterPose, usesRim, type CrateMount, type MotionRate, type Stamp } from './lunar-transit';
import { crateSheets, type CrateFinish, type CrateKind } from './lunar-crates';
import type { QueueLine } from '../game/resources/broker';
import { pixelCount } from './traffic-playback';

type Context = CanvasRenderingContext2D;
export const sorterSheet = '/machines/sorter.png';

/** An accepted batch and a simultaneous pickup drive opposite ears of the same chassis. */
export function paintSorter(ctx: Context, sheet: HTMLImageElement, line: Pick<QueueLine, 'lastAdmission' | 'lastDispatch'>, x: number, y: number, now: number, still: boolean, motionRate: MotionRate = 1) {
	const { lastAdmission, lastDispatch } = line;
	const phase = sorterPose(now, lastAdmission, lastDispatch, still, motionRate);
	if (!phase) return false;
	const action = lastAdmission === lastDispatch ? 2 : lastAdmission > lastDispatch ? 0 : 1;
	const cell = action * strokes + phase - 1;
	ctx.drawImage(sheet, (cell % 6) * 160, Math.floor(cell / 6) * 160, 160, 160, x - 80, y - 110, 160, 160);
	return true;
}

// Fixed rails stay on the pad. A priority conveyor raises the body and
// opens its individual roller pairs at the broker's recorded pickup slots.
export async function conveyorPainter(conveyor: HTMLImageElement, treatment: string, finish?: CrateFinish) {
	const packets = await crateSheets('strip', finish);
	const dither = treatment === 'Dither';
	const column = dither ? 2 : Number(treatment === 'Flat');
	function railing(ctx: Context, x: number, y: number, front: boolean) {
		ctx.drawImage(
			conveyor,
			column * 160,
			front ? rim.height : 0,
			160,
			rim.height,
			Math.round(x) - 80,
			Math.round(y) - rim.originY,
			160,
			rim.height
		);
	}
	const gate: Stamp<Context, 'left' | 'right'> = (ctx, side, x, y, phase = 0) => {
		const w = rim.gate.size;
		ctx.drawImage(
			conveyor,
			(dither ? phase : strokes + 1 + column) * w,
			rim.height * 2 + (side === 'right' ? w : 0),
			w,
			w,
			Math.round(x) - w / 2,
			Math.round(y) - rim.gate.originY,
			w,
			w
		);
	};
	const packet: Stamp<Context, CrateKind> = (ctx, kind, x, y, phase = 0, sink = 0) => {
		const drop = Math.round(sink);
		const height = drop ? crate.origin[1] + 4 - drop : crate.size;
		ctx.drawImage(
			packets[kind],
			(dither ? phase : strokes + 1 + column) * crate.size,
			0,
			crate.size,
			height,
			Math.round(x) - crate.origin[0],
			Math.round(y) - crate.origin[1] + drop,
			crate.size,
			height
		);
	};
	return {
		railing,
		unload(ctx: Context, line: QueueLine, x: number, y: number, now: number, still: boolean, motionRate: MotionRate = 1, mount?: CrateMount) {
			const raised = usesRim(line);
			if (raised) gates(ctx, gate, line, x, y, now, still, motionRate);
			crates(ctx, packet, line, x, y, now, still, motionRate, mount);
			if (raised) railing(ctx, x, y, true);
			if (line.depth > track.length) {
				ctx.fillStyle = '#fff9df';
				pixelCount(ctx, line.depth - track.length, x - 8, y + 29, 2);
			}
			if (line.depth >= line.capacity) {
				ctx.fillStyle = '#ffab50';
				ctx.fillRect(x - 64, y - 13, 3, 14);
			}
		},
	};
}
