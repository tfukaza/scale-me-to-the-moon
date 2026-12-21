// The two precision instruments use the same pivot hardware. Build the
// instrument in its own tube coordinates so that lugs, glass and stays all
// follow the trunnions. The model, including its lighting, turns at bake time.
import * as T from 'three';
import { finish } from './clockwork.js';
import { dark, iron, nickel, pewter, lamp, tau } from './mechanics.js';
import { air, deep, paper, copper, glaze, gearbox, vent } from './network-works.js';

function opticalBench(m, origin, azimuth, elevation) {
	const { sin, cos } = Math;
	const direction = new T.Vector3(cos(azimuth) * cos(elevation), sin(elevation), sin(azimuth) * cos(elevation));
	const side = new T.Vector3(-sin(azimuth), 0, cos(azimuth));
	const up = new T.Vector3().crossVectors(side, direction);
	// CylinderGeometry is extruded on local Y. The radial axes must form
	// a right-handed basis with the sightline or the barrel will shear.
	const turn = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(up, direction, side.clone().negate()));
	const pos = (u, s = 0, t = 0) => {
		const p = origin.clone().addScaledVector(direction, u).addScaledVector(side, s).addScaledVector(up, t);
		return [p.x, p.z, p.y];
	};
	function fit(geo, u, color) {
		const part = m.part(geo, ...pos(u), color.isMaterial ? color : finish(color));
		part.quaternion.copy(turn);
		return part;
	}
	function tube(u, length, radius, color, end = radius) {
		fit(new T.CylinderGeometry(end, radius, length, 48), u + length / 2, color);
	}
	function ring(u, radius, thickness, color) {
		fit(new T.TorusGeometry(radius, thickness, 10, 64), u, color).rotateX(Math.PI / 2);
	}
	return { pos, tube, ring, fit };
}

// OpenTelemetry's telescope extends to collect a trace. The recorder below
// it pushes a pen along a strip of paper when the objective draws out.
export function otel(m, d) {
	const { post, strut, shaft, block } = m;
	const gold = 0xe7aa4c, marine = 0x467e9f;
	m.skid(deep);
	gearbox(m, d, marine, 30, 52);
	const scope = opticalBench(m, new T.Vector3(-2, 52, -5), -0.47, 0.44 + d.lift * 0.29);
	const slide = d.lift * 11;
	// Cheek plates around the shaft let the telescope rotate in elevation.
	for (const z of [-18, 8]) {
		m.casting(-7, z - 1, 30, 10, 26, 4, 4, deep);
		strut([-17, z, 30], [-2, z, 48], 2.4, nickel);
		strut([14, z, 30], [-2, z, 48], 2.4, nickel);
	}
	shaft(-2, -5, 52, 3.5, 36, iron);
	m.wheel(-2, 11.5, 52, 9, 18, copper, 0.44 + d.lift * 0.29);
	m.boss(-2, 14, 52, 4);
	m.wheel(-2, 11.5, 39, 5, 10, pewter, -d.lift * 0.52);
	scope.tube(-25, 8, 5.5, gold);
	scope.ring(-25, 5, 1.2, iron);
	scope.tube(-18, 24, 8, deep, 11);
	scope.tube(-14, 17, 8.9, marine, 11);
	scope.ring(-14, 8.7, 0.85, nickel);
	scope.ring(4, 10.6, 1, gold);
	scope.tube(5, 8 + slide, 8.8, nickel);
	scope.tube(10 + slide, 7, 10, gold, 13.2);
	scope.ring(16 + slide, 12.9, 0.94, paper);
	scope.tube(16 + slide, 6, 13, gold);
	scope.tube(22 + slide, 0.5, 11.8, iron);
	scope.ring(22 + slide, 12.5, 0.92, copper);
	scope.tube(22.6 + slide, 0.4, 10.1, deep);
	scope.tube(23 + slide, 0.33, 7.2, d.active ? lamp(air) : glaze);
	for (const s of [-1, 1]) {
		strut(scope.pos(-10, 0, s * 10), scope.pos(11 + slide, 0, s * 12), 0.67, copper);
		strut(scope.pos(-11, 0, s * 10), scope.pos(5, 0, s * 11.45), 1.24, iron);
	}
	// Contact recorder in front of the scope.
	for (const x of [-17, 17]) m.casting(x - 2, 16, 30, 4, 10, 8, 1.7, deep);
	shaft(0, 21, 35, 4.7, 31, paper, true);
	shaft(0, 21, 35, 1.1, 41, pewter, true);
	block(0, 26, 25, 30, 0.5, 10, paper);
	for (let i = 0; i < 3; i++) block(-6 + i * 2, 26.3, 27 + i * 2, 12 + i * 4, 0.4, 0.7, marine);
	strut([-18, 18, 41], [d.sweep * 11, 24, 39], 1.1, iron);
	post(d.sweep * 11, 24, 38, 1.43, 2, gold);
	return vent(m, 22, -16, 30, 9, deep);
}

// Deep-space uplink. A spun, shallow parabolic dish, held at its focus by
// three stays, sweeps in azimuth on a rotating fork. No flat billboard.
export function dish(m, d) {
	const { post, ring, strut, shaft } = m;
	const vermilion = 0xb65241;
	m.skid(vermilion);
	gearbox(m, d, pewter, 27, 48);
	const a = 0.95 + d.sweep * 0.68;
	const e = 0.67 + d.lift * 0.24;
	const scope = opticalBench(m, new T.Vector3(-4, 50, -4), a, e);
	post(-4, -4, 27, 20, 4, iron);
	post(-4, -4, 31, 18, 2, vermilion);
	ring(-4, -4, 33, 17.8, 0.68, nickel);
	post(-4, -4, 32, 14.6, 3, pewter);
	for (let i = 0; i < 12; i++) {
		const angle = a + (i * tau) / 12;
		post(-4 + 16.4 * Math.cos(angle), -4 + 16.4 * Math.sin(angle), 33, 0.68, 0.55, iron);
	}
	for (const s of [-1, 1]) {
		const pivot = scope.pos(0, s * 10.5);
		strut([pivot[0], pivot[1], 35], pivot, 3.4, vermilion);
		strut(scope.pos(0, s * 7), scope.pos(0, s * 14), 4.7, iron);
		strut(scope.pos(0, s * 14), scope.pos(0, s * 14.6), 3.2, nickel);
	}
	scope.tube(-9, 12, 7.6, pewter, 9.3);
	scope.tube(-8, 2.2, 8.3, vermilion);
	scope.tube(1, 5, 9.3, iron, 14.6);
	// Revolve the two concentric skins into one shell with a folded lip.
	const shell = [];
	for (let i = 0; i <= 24; i++) shell.push(new T.Vector2(i * 1.27, 3 + 9 * (i / 24) ** 2));
	for (let i = 24; i >= 0; i--) shell.push(new T.Vector2(i * 1.27, 4.2 + 9 * (i / 24) ** 2));
	scope.fit(new T.LatheGeometry(shell, 72), 0, paper);
	scope.ring(12.6, 30.5, 1.1, pewter);
	scope.ring(13.5, 30.4, 0.65, nickel);
	scope.tube(4, 1, 4.1, iron);
	for (let i = 0; i < 12; i++) {
		const rot = (tau * i) / 12, s = Math.sin(rot), t = Math.cos(rot);
		const edge = scope.pos(12.9, 30 * s, 30 * t);
		strut(scope.pos(2, 9 * s, 9 * t), edge, 0.58, pewter);
		if (i % 4 === 0) strut(edge, scope.pos(28, 2.6 * s, 2.6 * t), 0.92, iron);
	}
	scope.tube(23, 4, 5.8, vermilion, 3.8);
	scope.tube(27, 6, 4.1, iron);
	scope.ring(32, 4.1, 0.68, nickel);
	scope.tube(33, 1.1, 3.5, d.active ? lamp(air) : vermilion);
	const mast = vent(m, 23, 17, 27, 10, vermilion);
	for (const x of [-21, -15, -9]) {
		post(x, 19, 27, 2.25, 3, dark);
		shaft(x, 21, 28, 0.8, 1, nickel);
	}
	return mast;
}
