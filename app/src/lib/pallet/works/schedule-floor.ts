import { pixelDigits } from '../../factory/traffic-playback';
import { aperture, packet, stamp } from '../cargo';
import { claim } from '../status-art';
import { paper as tickets } from '../receipts.json';
import { web } from './pod-rack.json';
import type { ScheduleTrace } from './schedule-trace';

type Pen = CanvasRenderingContext2D;

// The controller and the billing printer use the terminal's existing
// phosphor surface, carriage and rear roll. Register the raster columns
// against the glass, one native pixel at a time on its 24:14 projection.
function display(c: Pen, x: number, y: number, value: string, blocked: boolean, worker = false) {
	const left = x - 22;
	const top = y - 81;
	const baseline = (u: number) => top + Math.round(u * 14 / 24);
	for (let i = 0; i < 27; i++) {
		c.fillStyle = worker ? (i % 3 ? '#34253f' : '#3e2f4c') : (i % 3 ? '#103b39' : '#143f3e');
		c.fillRect(left + i, baseline(i), 1, 17);
	}
	const scale = value.length <= 3 ? 2 : 1;
	const width = (value.length * 4 - 1) * scale;
	let u = Math.round((27 - width) / 2);
	const sink = {
		fillRect(dx: number, dy: number, w: number, h: number) {
			for (let i = dx; i < dx + w; i++)
				c.fillRect(left + i, baseline(i) + dy, 1, h);
		},
	};
	c.fillStyle = blocked ? '#ffd88b' : worker ? '#f0c0ff' : '#a7ffcb';
	// A resident worker has no timer. Show a continuous loop in the
	// same violet phosphor as the press, without printing timed orders.
	if (value === '∞') {
		for (let dx = -5; dx <= 5; dx++) {
			const dy = Math.min(Math.abs(dx), 5 - Math.abs(dx));
			sink.fillRect(12 + 2 * dx, 7 - 2 * dy, 2, 3);
			sink.fillRect(12 + 2 * dx, 7 + 2 * dy, 2, 3);
		}
		return;
	}
	const v = scale === 2 ? 4 : 6;
	for (const char of value) {
		if (char === 's') {
			for (let row = 0; row <= 6; row += 3) sink.fillRect(u, v + 2 + row, 5, 2);
			sink.fillRect(u, v + 4, 2, 1);
			sink.fillRect(u + 3, v + 7, 2, 1);
		} else if (char === '.') sink.fillRect(u, v + 4 * scale, scale, scale);
		else pixelDigits(sink, char, u, v, scale);
		u += 4 * scale;
	}
}

function print(c: Pen, paper: HTMLImageElement, x: number, y: number, stroke: number, mark: number) {
	// Crop the moving sheet at the carriage, then put the front lip
	// back over its foot. The paper never floats above the terminal.
	const rollX = x + 14, rollY = y - 96;
	const [, , width, , left] = tickets[mark];
	c.save();
	c.beginPath();
	for (let i = left; i < left + width; i++)
		c.rect(rollX + i, rollY - 26, 1, 26 + Math.round(i * 14 / 24));
	c.clip();
	claim(c, paper, rollX, rollY + Math.round(20 * (1 - stroke)), mark);
	c.restore();
	for (let i = -8; i < 8; i++) {
		const lip = rollY + Math.round(i * 14 / 24);
		c.fillStyle = '#17212a';
		c.fillRect(rollX + i, lip, 1, 3);
		c.fillStyle = '#879a92';
		c.fillRect(rollX + i, lip + 2, 1, 1);
	}
}

function socket(c: Pen, pods: HTMLImageElement, x: number, y: number, trace: ScheduleTrace, still: boolean) {
	const { current, previous, age } = trace;
	if (!current) return;
	const held = current.waiting ?? 0;
	const ready = current.value;
	const bed = y - 54;
	const released = !held && previous?.waiting && ready > previous.value && !still;
	// The server casting already has a circular seat and four twist
	// locks. The order stops inside that seat until actual provision.
	aperture(c, x, bed, 18);
	if (held || (released && age < 66)) {
		const sink = held ? 0 : Math.round(18 * age / 66);
		packet(c, x, bed + 3 + sink, trace.kind === 'depot' ? 1 : 0, false);
	} else if (ready) {
		const sink = released ? Math.round(20 * Math.max(0, 1 - (age - 66) / 125) ** 2) : 0;
		stamp(c, pods, x, bed + 22 + sink, web[0]);
	}
	c.restore();
	// Left and right banks are independent, so starting a second
	// rental never blanks the first ready hosts. One pip per host.
	for (let i = 0; i < 18; i++) {
		const offset = (i % 9) * 4 + 4;
		const v = y - 32 - Math.round(offset * 14 / 24) + Math.floor(i / 9) * 4;
		c.fillStyle = i < ready ? '#95efc1' : '#29323a';
		c.fillRect(x + offset, v, 2, 3);
		c.fillStyle = i < held ? '#ffce86' : '#29323a';
		c.fillRect(x - offset - 2, v, 2, 3);
	}
}

/** Sample the shared playhead. No work or dispatch is generated here. */
export function scheduleFloor(
	c: Pen, pods: HTMLImageElement, paper: HTMLImageElement, x: number, y: number,
	trace: ScheduleTrace, still: boolean, closed: boolean,
	film: (name: string, x: number, y: number, pose: number, work: boolean, alarm: boolean) => void,
) {
	const { kind, current, age, previous } = trace;
	const host = kind === 'rentals' || kind === 'depot';
	const billing = kind === 'billing';
	const progress = Math.min(1, age / (host || billing ? 195 : 540));
	const moving = progress < 1 && !(host && !previous && !current?.waiting);
	const casing = host ? kind === 'rentals' ? 'node-cloud' : 'node-server' : 'terminal';
	film(casing, x, y, moving && !still ? Math.floor(progress * 6) : 0, moving, false);
	const ink = c.fillStyle;
	if (host) socket(c, pods, x, y, trace, still);
	else if (trace.every === 0) display(c, x, y, '∞', false, true);
	else if (trace.every && !current) display(c, x, y, trace.every + 's', false, true);
	else if (current) {
		const held = !!current.waiting;
		const issued = kind !== 'controller' || current.value !== previous?.value;
		const value = trace.every ? trace.every + 's' : String(current.value);
		display(c, x, y, value, held, kind === 'controller');
		// A charge remains printed through close. A task order clears the
		// roller after issue unless the controller still needs a host.
		if (billing || held || (issued && progress < 1)) {
			const out = still || held || (billing && closed) ? 1
				: billing ? 0.28 + 0.72 * Math.min(1, 1.65 * progress)
				: Math.min(1, 0.22 + progress * 3, (1 - progress) * 3);
			print(c, paper, x, y, out, billing ? 2 : Number(kind === 'controller'));
		}
	}
	c.fillStyle = ink;
}
