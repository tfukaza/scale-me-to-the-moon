import * as T from 'three';
import { releaseFrame } from './models.js';
import { lamp, tau } from './mechanics.js';

// One billow of expanding rolled smoke per cell. The renderer staggers a
// few of these at a vent. Detached billows have their own drift and lifetime.
function puff(m, kind, frame) {
	const t = frame / 7;
	const size = [6, 10, 13][kind];
	const radius = size * (0.23 + 0.8 * Math.sin(t * 2.4));
	const y = [35, 58, 77][kind] * t + 2;
	const side = Math.sin(t * 5.1) * size * 0.4 + t * size * 0.35;
	for (let i = 0; i < 9; i++) {
		const a = (tau * i) / 9 + t * 2.1;
		const d = radius * (0.7 + t * 0.6);
		const x = side + Math.cos(a) * d;
		const h = y + Math.sin(a) * d;
		const z = Math.sin(i * 3.44 + t) * radius * 0.6;
		const r = radius * (0.68 + 0.25 * Math.sin(i * 13.7 + t * 3));
		const color = [0xc7e1dd, 0x72818a, 0x424955][kind];
		const mesh = m.part(new T.IcosahedronGeometry(r, 2), (x + z) / Math.SQRT2, (z - x) / Math.SQRT2, h, color);
		mesh.scale.y = 1.1;
	}
}
// Short jets with a hot interior and detached cinders. Shape changes are
// baked, including the lean of each tongue above the mouth of the valve.
function flame(m, frame) {
	const a = (tau * frame) / 8;
	for (let i = -1; i <= 1; i++) {
		const length = (i === 0 ? 29 : 16) + 6 * Math.sin(a * 2 + i * 1.7);
		for (let j = 0; j <= 10; j++) {
			const t = j / 10;
			const x = i * (3 + t * 5) + Math.sin(t * 5 + a + i) * t * 4;
			const r = (1 - t) * (i === 0 ? 5 : 2.7) + 0.4;
			const h = 1 + length * t;
			for (const [z, c, scale] of [
				[0, 0xe35331, 1],
				[2, 0xff982c, 0.76],
				[4, 0xffe599, 0.49],
			]) {
				if (t > 1 - z * 0.11) continue;
				m.part(new T.SphereGeometry(r * scale, 12, 8), (x + z) / Math.SQRT2, (z - x) / Math.SQRT2, h, lamp(c));
			}
		}
		const k = (frame / 8 + 1.4 * i + 3) % 1;
		m.part(new T.SphereGeometry(1.05, 8, 6), i * 6 + 5 * k, -i * 6, 16 + 30 * k, lamp(0xffb34f));
	}
}
export function exhaust(kind, frame) {
	return releaseFrame((m) => (kind === 3 ? flame(m, frame) : puff(m, kind, frame)), 64, 96, 32, 87, 6);
}
