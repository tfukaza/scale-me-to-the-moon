// Four water-cooled accelerator sockets. Every pose is unloaded. The
// registration is shared by the service shoe, the load and the front jaws.
import { releaseFrame } from './models.js';
import { iron, dark, nickel, pewter, lamp, mint, ice } from './mechanics.js';

const enamel = 0x447c71, copper = 0xb57b58;
function chassis(m) {
	m.plate(91, 0, dark, 3);
	m.plate(89, 3, nickel, 2);
	m.plate(88, 5, iron, 14);
	m.plate(89, 19, enamel, 3);
	m.plate(86, 22, pewter, 1);
	m.plate(80, 23, dark, 1);
	// Parallel fins, rear liquid manifold and recessed cooling fans.
	for (let x = -32; x <= 32; x += 4) {
		for (const side of [-1,1]) m.block(x, side * 44.25, 7.1, 2.2, 2.2, 9.8, pewter);
		m.block(44.25, x, 7.1, 2.2, 2.2, 9.8, pewter);
	}
	for (let i = 0; i < 2; i++) {
		const r = 40 + 3 * i;
		m.tube([[28, -r, 23], [25, -r, 32 + i * 5], [-31, -r, 32 + i * 5],
			[-r, -31, 32 + i * 5], [-r, 25, 32 + i * 5], [-r, 28, 23]], 1.6, copper);
	}
	for (const x of [-22, 22]) {
		m.block(x, -38, 23, 31, 9, 21, iron);
		m.shaft(x, -33, 34, 10, 2, nickel);
		m.shaft(x, -32, 34, 8.7, 2, dark);
	}
}
function fan(m, step) {
	for (const x of [-22, 22]) {
		for (let n = 0; n < 6; n++) {
			const a = (n + step / 6) * Math.PI / 3;
			const u = Math.sin(a), v = Math.cos(a);
			m.strut([x + 2 * u, -30, 34 + 2 * v], [x + 7 * u + v, -30, 34 + 7 * v - u], 1.2, pewter);
		}
		m.shaft(x, -29.5, 34, 2.7, 3.1, enamel);
	}
}
function socket(m, phase) {
	m.block(0, 0, 24, 30, 30, 2, iron);
	m.block(0, 0, 26, 28, 28, 1, nickel);
	if (phase < 0) {
		m.block(0, 0, 27, 27, 27, 1, pewter);
		for (let x = -9; x < 11; x += 3) m.block(x, 0, 28, 1.2, 17, 0.7, dark);
	} else {
		m.block(0, 0, 27, 26, 26, 1, dark);
		m.block(0, 0, 28, 23, 23, 1, enamel);
		for (let i = -8; i <= 8; i += 4) m.block(i, 0, 29, 2.8, 20, 1, pewter);
	}
}
function jaw(m, phase) {
	const radius = phase ? 11.3 : 14;
	for (let i = -8; i <= 8; i += 4) {
		m.block(i, radius, 28.1, 2.4, 3, 4.4, iron);
		m.block(radius, i, 28.1, 3, 2.4, 4.4, iron);
	}
	m.block(0, radius, 32.5, 19.8, 3.4, 1.3, nickel);
	m.block(radius, 0, 32.5, 3.4, 19.8, 1.3, nickel);
	m.box(0, radius + 1.8, 29, 11, 1, 2, phase ? lamp(phase === 1 ? ice : mint) : dark);
}
export function gpuFrame(layer, pose, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (layer === 'base') chassis(m);
		if (layer === 'fan') fan(m, pose);
		if (layer === 'seat') socket(m, pose - 1);
		if (layer === 'jaw') jaw(m, pose);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
