// The dolphin from the production MySQL machine drives the two row clamps.
// The stepped blue drum is continuous with the recessed claim windows.
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';
import { storage, bench } from './storage.js';
import { finish } from './clockwork.js';
import { rollers, rollerPitch } from './roller-bed.js';

const blue = 0x28506a, enamel = 0x357384, ink = 0x101923;
const rowOffset = 40 - 24 * Math.SQRT2;

function drum(m) {
	m.block(0, 0, 0, 72 * Math.SQRT2, 72 * Math.SQRT2, 2, ink);
	for (const [width, base, height, paint] of [
		[101, 2, 2, pewter], [99, 4, 8, iron], [100, 12, 2, nickel], [97, 14, 1.3, dark],
	]) m.plate(width, base, finish(paint), height);
	for (const s of [-1, 1]) for (const t of [-1, 1]) {
		m.post(s * 41, t * 41, 15.3, 3.6, 1.2, pewter);
		m.hex(s * 41, t * 41, 16.5, 1.75, 1.3, nickel);
	}
	m.post(0, 0, 15.3, 37, 32, blue);
	for (const h of [17, 31, 44]) m.ring(0, 0, h, 37.2, 1.3, pewter);
	m.post(0, 0, 47.3, 39, 3, pewter);
	m.post(0, 0, 50.3, 37, 2, iron);
	for (const s of [-1, 1]) {
		const f = bench(m, s > 0 ? Math.PI / 2 : 0), u = -s * rowOffset;
		f.box(u, 34, 15.3, 48, 12, 33, blue);
		f.box(u, 40, 18, 42, 1, 28, ink);
		for (const t of [-1, 1]) {
			f.box(u + t * 16, 41, 19, 1.8, 1.8, 26, pewter);
			f.box(u + t * 12, 41, 19, 1, 1, 25, iron);
		}
		for (let i = 0; i < 6; i++) f.box(u - 4 * i * s + 9 * s, 45, 16, 2.8, 10, 1.8, nickel);
		// A ticket can rise on the outer guide without sharing the carton lift.
		f.box(u + s * 20, 46.8, 15.35, 16, 7.7, 1.8, iron);
		f.box(u + s * 20, 46.8, 17.15, 14.5, 6.2, 1, nickel);
		f.box(u + s * 20, 50.3, 16.3, 14.5, 1.1, 2.5, enamel);
	}
}

function rim(m, side, pose) {
	const f = bench(m, side > 0 ? Math.PI / 2 : 0), u = -side * rowOffset;
	if (pose === undefined) {
		for (const d of [-22, 22]) {
			f.box(u + d, 40.4, 17, 4, 5, 30, pewter);
			f.box(u + d, 43.3, 20, 2, 1.2, 24, iron);
		}
		for (const y of [15.4, 46.4]) {
			f.box(u, 40.6, y, 48, 6, 3, enamel);
			f.box(u, 41, y + 3, 48, 6, 1, nickel);
			for (const d of [-21, 21]) f.axle(u + d, 44.2, y + 1.6, 1.4, 1.4, nickel);
		}
		return;
	}
	const down = [0, 5, 10, 16, 11, 2][pose];
	const light = [iron, 0x81c7dd, 0x81c7dd, 0x77ebba, 0xff6061, 0xf4e9c7][pose];
	for (const d of [-1, 1]) {
		f.box(u + d * 17, 42, 43 - down, 2.8, 3, 4 + down, nickel);
		f.box(u + d * 14, 43, 41 - down, 8, 4, 4, pose === 4 ? 0xba5145 : blue);
		f.axle(u + d * 14, 45.3, 43 - down, 1.5, 2, nickel);
	}
	f.box(u, 44.4, 16, 16, 1, 2.6, pose ? lamp(light) : iron);
}

function rowLift(m, side) {
	const f = bench(m, side > 0 ? Math.PI / 2 : 0), u = -side * rowOffset;
	f.box(u, 40, 18.6, 28, 13.8, 1.9, iron);
	rollers({ shaft: f.axle }, u - 2 * rollerPitch, 40, 22.8, 5, 12.8);
	for (const edge of [-1, 1]) {
		f.box(u + 13.7 * edge, 41, 19.9, 1.6, 13.5, 3.3, enamel);
		f.box(u + 13.7 * edge, 41.1, 23.2, 1.6, 12.3, 0.8, nickel);
	}
	f.box(u, 46.9, 19, 27, 1.5, 1.3, nickel);
}

export function mysqlFrame(kind, pose, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const first = count();
		if (kind === 'body') drum(m);
		else if (kind === 'beam') {
			storage({ ...m, skid: () => {} }, 'mysql', {
				state: 'work', phase: pose / 20, stroke: pose / 10, idle: 0, shake: 0,
			});
			move(first, 40.3);
		} else if (kind === 'front') {
			for (const s of [-1, 1]) rim(m, s);
		} else if (kind === 'lift') rowLift(m, pose ? 1 : -1);
		else rim(m, kind === 'right' ? 1 : -1, pose);
		for (let i = first; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
