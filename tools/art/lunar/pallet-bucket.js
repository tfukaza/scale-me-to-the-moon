// A cutaway object store. The incoming sleeves end inside the casting.
// Both bays use the same registered window, with independent jaw positions.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { dark, iron, nickel, pewter, lamp, tau } from './mechanics.js';
import { bench } from './storage.js';

const green = 0x386d54, jade = 0x619a76, ink = 0x111d25;
const axis = 5.5, faceDepth = 24 * Math.SQRT2 + axis;

function housing(m, face) {
	const width = 72 * Math.SQRT2;
	m.block(0, 0, 0, width, width, 2, ink);
	for (const [size, y, h, paint] of [
		[101, 2, 2, pewter], [99, 4, 10, iron], [100, 14, 1.5, nickel], [98, 15.5, 1, dark],
	]) m.plate(size, y, finish(paint), h);
	for (const s of [-1, 1]) {
		for (let i = 0; i < 4; i++) {
			const u = (32 + i * 3) * s;
			m.block(u, 49.7, 5, 1.7, 1, 7, dark);
			m.block(49.7, u, 5, 1, 1.7, 7, dark);
		}
		// Slotted guideposts carry the pin that swings the steel bail.
		const u = 39 * s;
		face.post(u, 0, 16.5, 4, 40, pewter);
		face.post(u, 0, 56.5, 3.2, 9, nickel);
		face.axle(u, 2, 65, 5.6, 6, iron);
		face.axle(u, 5, 65, 3.3, 2, nickel);
	}
	m.post(0, 0, 16.5, 35, 3, pewter);
	m.post(0, 0, 19.5, 33, 4, dark);
	// The green double wall, steel rim and hinged handle retain the S3 silhouette.
	const wall = [[29, 23.5], [38, 76], [38, 79], [35, 79], [29, 56], [0, 56], [0, 23.5]];
	m.part(new T.LatheGeometry(wall.map(([r, h]) => new T.Vector2(r, h)), 64), 0, 0, 0, finish(green));
	for (const [r, h, color] of [[31, 26, iron], [35, 54, iron], [37, 70, jade], [38, 77.5, nickel]])
		m.ring(0, 0, h, r, 1.35, color);
	for (let i = 0; i < 16; i++) {
		const f = bench(m, tau * i / 16);
		f.rod([0, 31, 28], [0, 37.3, 75], 0.86, jade);
		f.axle(0, 37.8, 73.4, 1.35, 1.7, nickel);
	}
	const bail = (a) => [Math.cos(a) * 39, -Math.sin(a) * 28, 65 + Math.sin(a) * 36];
	face.line(Array.from({ length: 17 }, (_, i) => bail(Math.PI * i / 16)), 1.7, pewter);
	face.line([bail(1.21), bail(1.57), bail(1.93)], 3.1, 0xc8c6ae);
	m.post(0, 0, 56.1, 28.8, 1, dark);
	m.ring(0, 0, 57.3, 24, 1, iron);
	for (const s of [-1, 1]) {
		for (const t of [-1, 1]) {
			m.post(s * 39, t * 39, 16.5, 3, 1.2, pewter);
			m.hex(s * 39, t * 39, 17.7, 1.75, 1, nickel);
		}
		// Dock windows face the two deck axes. The rear casting is continuous
		// with the green wall. Each well follows a half-tile mount.
		const f = bench(m, s > 0 ? Math.PI / 2 : 0);
		const u = -axis * s;
		f.box(u, 34.6, 16.5, 49, 7.8, 47, iron);
		f.box(u, 38.7, 21.5, 43, 1.1, 40, ink);
		for (let i = 0; i < 7; i++) f.box(u, 39.4, 24 + i * 5.5, 39, 0.5, 1.2, iron);
		for (const dx of [-19, 19]) f.box(u + dx, 39.6, 22.5, 1.2, 0.7, 38, pewter);
		f.box(u, 39.8, 23, 8, 0.7, 35, dark);
		for (const dx of [-2, 2]) f.box(u + dx, 40.3, 24, 1, 0.6, 33, pewter);
	}
}

function bezel(m) {
	for (const s of [-1, 1]) {
		const f = bench(m, s > 0 ? Math.PI / 2 : 0);
		const u = -axis * s;
		for (const dx of [-22.5, 22.5]) {
			f.box(u + dx, 38.4, 19, 4.3, 4.3, 44, pewter);
			f.box(u + dx, 40.8, 22, 2, 0.7, 39, iron);
		}
		for (const y of [17, 61]) {
			f.box(u, 38.9, y, 50, 5.3, 4, green);
			f.box(u, 38.9, y + 4, 49.6, 5.5, 1.2, nickel);
			for (const dx of [-22, 22]) f.axle(u + dx, 41.7, y + 2, 1.15, 1.6, nickel);
		}
	}
}

function clamp(m, lane, step) {
	const u = lane ? -axis : axis;
	const f = bench(m, lane ? Math.PI / 2 : 0);
	const reach = [0, 1, 2, 4, 7, 5.2][step];
	for (const s of [-1, 1]) {
		f.box(u + s * (19 - reach), faceDepth + 1, 27, 4.4, 2.6, 10, nickel);
		f.box(u + s * (17.5 - reach), faceDepth + 2.5, 28.3, 1.8, 0.9, 7, green);
	}
	f.box(u, 42, 18.2, 15, 1.6, 2.6, step === 5 ? lamp(0x95f6c7) : step ? lamp(0x9ed4fa) : iron);
}

export function bucketFrame(kind, step, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		const f = bench(m, Math.PI / 4);
		if (kind === 'body') housing(m, f);
		else if (kind === 'rim') bezel(m);
		else clamp(m, kind === 'right', step);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
