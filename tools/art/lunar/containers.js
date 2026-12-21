import * as T from 'three';
import { dark, iron, pewter, nickel, ice, mint, lamp, panel } from './mechanics.js';

const navy = 0x154477,
	enamel = 0x197dbb,
	blue = 0x249cda,
	frost = 0x9ad8ef;

// A broadside view of a container ship on its launch cradle. The tail
// counterbalances a hydraulic elevator beneath the center stack.
export function containers(m, art, { idle, stroke, shake }) {
	if (art !== 'docker') throw new Error('Unknown cargo machine ' + art);
	const yaw = Math.PI / 7;
	const axis = new T.Vector3(0, 1, 0);
	function mount(mesh) {
		mesh.position.applyAxisAngle(axis, yaw);
		mesh.rotateOnWorldAxis(axis, yaw);
	}
	const { block, post, shaft, profile } = m;
	m.skid(navy);
	m.post(0, 0, 12, 29, 3, iron);
	m.ring(0, 0, 15, 27, 1, pewter);
	m.post(0, 0, 15, 24, 3, dark);
	for (let i = 0; i < 8; i++) {
		const a = (i * Math.PI) / 4;
		post(Math.cos(a) * 26, Math.sin(a) * 26, 15, 0.9, 1.3, nickel);
	}
	const gap = 2.4 * Math.abs(shake);
	for (const z of [-12, 12]) {
		mount(block(-5, z, 17, 40, 4, 6, iron));
		for (const x of [-19, 9]) {
			mount(post(x, z, 18, 3.5, 7, pewter));
			mount(post(x, z, 24, 2, 7, nickel));
		}
	}
	// The mount is visible through the split between the hull and its cheeks.
	const hull = new T.Shape();
	hull.moveTo(-35, 44);
	hull.lineTo(20, 44);
	hull.quadraticCurveTo(27, 44, 32, 50);
	hull.quadraticCurveTo(18, 21, -7, 21);
	hull.quadraticCurveTo(-32, 21, -35, 44);
	hull.closePath();
	mount(profile(hull, 0, -15, 0, 30, navy));
	mount(profile(hull, 0, 15 + gap, 0, 2.4, enamel));
	mount(block(-7, 0, 44, 55.6, 34, 1.8, frost));
	mount(block(-7, 0, 45.8, 54, 32, 1.2, navy));
	for (const x of [-30, -18, -6, 6, 18]) mount(shaft(x, 18 + gap, 41.8, 0.65, 1, nickel));
	mount(shaft(-23, 18 + gap, 36, 2.5, 1.4, navy));
	mount(shaft(-23, 19 + gap, 36, 1.24, 1.6, ice));
	for (let i = 0; i < 6; i++) mount(block(-7 + 2.9 * i, 17.5 + gap, 30 + i * 0.24, 0.95, 1, 5, navy));
	// A forked fluke pivots about the rear trunnion. Its connecting rod
	// follows the moving pin, keeping it supported at both ends of travel.
	const angle = 0.08 + 0.14 * idle - 0.76 * stroke + 0.12 * shake;
	const tail = new T.Shape();
	tail.moveTo(-3, 0);
	tail.bezierCurveTo(-2, 8, -12, 10, -9, 23);
	tail.quadraticCurveTo(2, 19, 3, 11);
	tail.quadraticCurveTo(9, 16, 19, 13);
	tail.quadraticCurveTo(15, 2, 4, 3);
	tail.lineTo(1, -2);
	tail.closePath();
	const fin = profile(tail, 25, -6, 44, 12, blue);
	fin.rotation.z = angle;
	mount(fin);
	mount(shaft(25, 0, 44, 4.4, 15, navy));
	mount(shaft(25, 0, 44, 2.2, 17, nickel));
	const pin = [25 - 6 * Math.sin(angle), 8, 44 + 6 * Math.cos(angle)];
	mount(m.strut([13, 8, 38], pin, 1.55, nickel));
	mount(shaft(...pin, 2, 4, iron));
	// Corrugated modules key into corner shoes. The center cassette
	// separates to reveal the telescoping rails during an image pull.
	function cargo(x, y, c) {
		mount(block(x, 0, y, 9.4, 26, 9.5, navy));
		mount(block(x, 0, y + 0.6, 9.1, 26.8, 8.8, c));
		mount(block(x, 0, y + 9.35, 9.4, 26.7, 0.56, frost));
		for (const dx of [-4, 4]) mount(block(x + dx, 13.7, y + 0.8, 0.68, 0.68, 8.35, frost));
		for (const dx of [-2, 0, 2]) mount(block(x + dx, 13.55, y + 2, 0.86, 0.5, 5.8, enamel));
		for (let z = -11; z <= 11; z += 2.5) mount(block(x + 4.6, z, y + 1.1, 0.7, 1, 7.6, navy));
	}
	const lift = 14 * stroke + gap;
	for (let i = 0; i < 5; i++) {
		const x = -28 + i * 10.5;
		cargo(x, 47, i % 2 ? enamel : blue);
		if (i > 0 && i < 4) cargo(x, 58, i % 2 ? blue : 0x60b7df);
	}
	for (const z of [-9, 9]) {
		mount(post(-7, z, 67, 2.6, 2.2 + lift * 0.54, iron));
		mount(post(-7, z, 68, 1.6, 2 + lift, nickel));
	}
	mount(block(-7, 0, 68 + lift, 10, 27, 1.8, iron));
	cargo(-7, 70 + lift, blue);
	mount(profile(panel(0, 0, 4.8, 1.1, 0.35), -7, 14.2, 74 + lift, 0.5, lamp(stroke ? mint : ice)));
	// Vent the pressure chest behind the last stack.
	mount(post(14, -9, 56, 3.6, 9, iron));
	mount(post(14, -9, 64 + gap, 4.2, 2.2, pewter));
	mount(post(14, -9, 66 + gap, 2.85, 0.45, dark));
	const vent = new T.Vector3(14, 66 + gap, -9).applyAxisAngle(axis, yaw);
	return [vent.x, vent.z, vent.y];
}
