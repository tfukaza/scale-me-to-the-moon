import { corner, crate, rim, track, strokes } from './lunar-atlas.json';
import { RailLoads, gates, sorterPose, usesRim, type CrateMount, type CrateStamp, type MotionRate, type RailStart, type Stamp } from './lunar-transit';
import { crateSheets } from './lunar-crates';
import type { QueueLine } from '../game/resources/broker';
import { pixelCount } from './traffic-playback';

type Context = CanvasRenderingContext2D;
export const sorterSheet = '/machines/sorter.png';

/** An accepted batch and a simultaneous pickup drive opposite ears of the same chassis. */
export function sorterCell(line: Pick<QueueLine, 'lastAdmission' | 'lastDispatch'>, now: number, still: boolean,
	motionRate: MotionRate = 1, handoff = -Infinity) {
	const { lastAdmission, lastDispatch } = line;
	const phase = sorterPose(now, lastAdmission, lastDispatch, still, motionRate, handoff);
	if (!phase) return -1;
	const action = lastAdmission === lastDispatch ? 2 : lastAdmission > lastDispatch ? 0 : 1;
	return action * strokes + phase - 1;
}

export function paintSorter(ctx: Context, sheet: HTMLImageElement, line: Pick<QueueLine, 'lastAdmission' | 'lastDispatch'>, x: number, y: number, now: number, still: boolean, motionRate: MotionRate = 1) {
	const cell = sorterCell(line, now, still, motionRate);
	if (cell < 0) return false;
	ctx.drawImage(sheet, (cell % 6) * 160, Math.floor(cell / 6) * 160, 160, 160, x - 80, y - 110, 160, 160);
	return true;
}

// Fixed rails stay on the pad. A priority conveyor raises the body and
// opens its individual roller pairs at the broker's recorded pickup slots.
export async function conveyorPainter(conveyor: HTMLImageElement, treatment: string, cargo?: CrateStamp) {
	const column = treatment === 'Dither' ? 2 : Number(treatment === 'Flat');
	const packet = cargo ?? stripPacket(await crateSheets('strip'), column);
	let lower: ReturnType<typeof paintRail> | undefined;
	return {
		...paintRail(conveyor, column, packet),
		get lower() {
			if (lower) return lower;
			// Only a stacked broker needs the second strip. Keep the crate
			// sheet, pickup lights and queue counts at full brightness.
			const sheet = document.createElement('canvas');
			sheet.width = conveyor.naturalWidth;
			sheet.height = conveyor.naturalHeight;
			const ctx = sheet.getContext('2d')!;
			ctx.drawImage(conveyor, 0, 0);
			const frame = ctx.getImageData(0, 0, sheet.width, sheet.height);
			shadeLowerRail(frame.data, frame.width);
			ctx.putImageData(frame, 0, 0);
			return (lower = paintRail(sheet, column, packet));
		},
	};
}

// Distance below the upper lip follows the two projected runs through
// their corner. Each roller cell uses the slope of its own side.
export function shadeLowerRail(pixels: Uint8ClampedArray, width: number) {
	const gateY = rim.height * 2;
	const size = rim.gate.size;
	const slope = 14 / 24;
	for (let i = 0; i < pixels.length; i += 4) {
		if (!pixels[i + 3]) continue;
		// Keep the mint pickup signals on the withdrawing gates.
		if (pixels[i + 1] - pixels[i] > 40) continue;
		const x = (i / 4) % width;
		const y = Math.floor(i / 4 / width);
		const depth = y < gateY
			? (y % rim.height) + 0.5 - rim.originY - rim.trackY - corner[1] + Math.abs((x % 160) + 0.5 - 80) * slope
			: ((y - gateY) % size) + 0.5 - rim.gate.originY +
				((x % size) + 0.5 - size / 2) * (y < gateY + size ? -slope : slope);
		const light = 0.72 + 0.21 * Math.min(1, Math.max(0, (depth + 8) / 23));
		pixels[i] *= light;
		pixels[i + 1] *= light;
		pixels[i + 2] *= light;
	}
}

// The original art study uses a small wooden tipping crate. A workshop
// supplies the same parcel renderer as its workers and stores instead.
function stripPacket(packets: Awaited<ReturnType<typeof crateSheets>>, column: number): CrateStamp {
	return (ctx, kind, x, y, phase, sink) => {
		const drop = Math.round(sink);
		const height = drop ? crate.origin[1] + 4 - drop : crate.size;
		ctx.drawImage(
			packets[kind],
			(column === 2 ? phase : strokes + 1 + column) * crate.size,
			0,
			crate.size,
			height,
			Math.round(x) - crate.origin[0],
			Math.round(y) - crate.origin[1] + drop,
			crate.size,
			height
		);
	};
}

export function paintRail(conveyor: CanvasImageSource, column: number, packet: CrateStamp) {
	const loads = new RailLoads();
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
			(column === 2 ? phase : strokes + 1 + column) * w,
			rim.height * 2 + (side === 'right' ? w : 0),
			w,
			w,
			Math.round(x) - w / 2,
			Math.round(y) - rim.gate.originY,
			w,
			w
		);
	};
	return {
		railing,
		unload(ctx: Context, line: QueueLine, x: number, y: number, now: number, still: boolean, motionRate: MotionRate = 1,
			mount?: CrateMount, cargo = packet, handoff = -Infinity, starts?: ReadonlyMap<number, RailStart>) {
			const raised = usesRim(line);
			const pickup = raised && gates(ctx, gate, line, x, y, now, still, motionRate, handoff);
			loads.draw(ctx, cargo, line, x, y, now, still, motionRate, mount, handoff, starts);
			if (raised) railing(ctx, x, y, true);
			// A full load hides the moving rollers. Illuminate the inset on
			// the guard directly below each withdrawing pair until it resets.
			if (pickup) {
				ctx.fillStyle = pickup < 3 || pickup > 9 ? '#539b98' : '#9affdf';
				for (let i = 0; i < line.departureCount; i++) {
					const glass = rim.gate.lenses[track.length - 1 - line.departures[i].from];
					for (const pixel of glass) ctx.fillRect(Math.round(x) + pixel[0], Math.round(y) + pixel[1], 1, 1);
				}
			}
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
