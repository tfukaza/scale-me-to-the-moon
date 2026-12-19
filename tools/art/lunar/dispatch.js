import * as T from 'three';
import { iron, dark, nickel, pewter, ivory, mint, ice, tau, lamp, ease, panel } from './mechanics.js';

// A forged C-frame forms the worker's silhouette. Three fluted lift rods
// emerge from a celery-green ram. A job rides between two elevator wells.
export function celery(m, phase, { idle = 0, shake = 0, clearance = 0, shoe, inset = 0 } = {}) {
	const {
		profile,
		block,
		casting,
		post,
		shaft,
		skid,
		rail,
		wheel,
		spring,
		strut,
		crate,
		box,
		tube,
		smallScrew,
		ring,
	} = m;
	const green = 0x98c859,
		enamel = 0x709b48,
		shade = 0x466747,
		edge = 0xcbe58c;
	// 24 poses give the elevator, rollers, press and free fall separate beats.
	const t = phase / 24;
	const down = Math.min(1, ease((phase - 9) / 3) - ease((phase - 13) / 3) + 0.23 * idle + Math.abs(shake) * 0.18);
	const slider = 53 - (14 - clearance) * down;
	skid(enamel);
	// End the motor casting at the inner wall of the crankcase.
	casting(-30, -30, 12, 49, 48, 16, 5, shade);

	const cheek = new T.Shape();
	cheek.moveTo(-25, 12);
	cheek.lineTo(19, 12);
	cheek.quadraticCurveTo(30, 12, 30, 25);
	cheek.lineTo(30, 50);
	cheek.quadraticCurveTo(30, 64, 16, 64);
	cheek.lineTo(-22, 64);
	cheek.quadraticCurveTo(-30, 64, -30, 55);
	cheek.lineTo(-30, 48);
	for (const x of [-30, 23]) {
		const side = cheek.clone();
		if (x < 0) {
			side.lineTo(0, 48);
			side.bezierCurveTo(18, 48, 18, 22, 0, 22);
		} else {
			// Continue the throat of the C into the wheel housing. The outer
			// lip overhangs the teeth while the inner cheek clears the axle.
			side.lineTo(1, 48);
			side.lineTo(12, 50);
			side.absarc(12, 36, 14, Math.PI / 2, -Math.PI / 2, true);
		}
		side.lineTo(-25, 22);
		side.closePath();
		profile(side, x, 0, 0, 7, enamel, true);
		const skin = profile(side, x + 7, 0, 0, 1, green, true);
		// Inset the enamel cover about the middle of the cheek. The
		// steel edge stays exposed instead of sharing a depth with it.
		if (inset) {
			const scale = 1 - inset / 30;
			skin.scale.set(scale, scale, 1);
			skin.position.y += 38 * (1 - scale);
		}
		for (const z of [-23, 22]) smallScrew(x + 8.3, z, 55, true);
	}
	// Closed arch over a die bed. The center rod and paired return springs
	// share the same stroke as the sliding crosshead and eccentric.
	casting(-24, -16, 49, 48, 13, 44, 3, green);
	block(0, 6, 62, 49, 43, 1.1, shade);
	block(0, 6, 63, 47, 41, 1, green);
	for (const x of [-18, 18]) {
		// Leave the roller path clear, including the width of the crate.
		const guide = 7;
		post(x, guide, 12, 3.5, 11, iron);
		post(x, guide, 22, 3.7, 2, nickel);
		post(x, guide, 22, 1.7, 31, nickel);
		post(x, guide, slider - 6, 3.3, 6, iron);
		spring(x, guide, 24, 2.5, slider - 30, 7, 0.57, pewter);
		post(x, guide, 63, 2.3, 1.4, enamel);
	}
	const ram = slider - 4;
	casting(-20, 5, slider - 6, 40, 5, 22, 1.3, enamel);
	block(0, 19, ram - 2, 25, 17, 4, iron);
	block(0, 19, ram - 3, 22, 15, 1.2, nickel);
	shoe?.(m, ram - 3, down);

	post(0, 16, slider - 1, 6, 22, nickel);
	for (const [h, r, d, c] of [
		[64, 11, 2, iron],
		[66, 9, 7, enamel],
		[73, 9.1, 0.74, edge],
		[74, 8, 1.6, shade],
	])
		post(0, 16, h, r, d, c);
	// The return rods charge before the stamp and rebound as the die lifts.
	const charge = ease((phase - 5) / 3) - ease((phase - 9) / 3);
	const rebound = ease((phase - 13) / 3) - ease((phase - 16) / 4);
	for (const x of [-5, 0, 5]) {
		const head = slider + 45 + 4 * shake - Math.abs(x) + 9 * charge + 5 * rebound;
		post(x, 16, 75, 2.45, head - 75 - inset, x ? edge : green);
		post(x, 16, head - 1.8, 2.55, 1.8, shade);
		post(x, 16, head, 1.75, 0.5, enamel);
		post(x, 16, head + 0.5, 0.9, 0.35, iron);
		block(x, 18.5, 75, 1, 0.5, Math.max(0.3, head - 76), ivory);
	}
	// Inlaid C on an unbroken face. A narrow reveal follows the header.
	for (let i = 0; i < 19; i++) {
		const u = 0.7 + (i * (tau - 1.4)) / 18;
		block(Math.cos(u) * 3.8, 28.3, 54.8 + Math.sin(u) * 3.8, 1.25, 0.55, 1.32, edge).rotation.z = u;
	}
	for (const y of [51, 60]) block(0, 28.15, y, 39, 0.32, 0.36, enamel);
	block(0, -5, 64, 24, 12, 0.24, shade);
	block(0, -5, 64.22, 23.3, 11.3, 0.34, enamel);
	for (const x of [-10, 10]) for (const z of [-9, -1]) post(x, z, 64.55, 0.68, 0.32, nickel);
	for (const z of [-8, -5, -2]) {
		block(0, z, 64.55, 14, 1.6, 0.22, iron);
		block(0, z + 0.75, 64.7, 14, 0.52, 0.45, green);
	}
	tube(
		[
			[8, 16, 70],
			[13, 16, 69],
			[16, 13, 65.5],
			[16, 0, 65.5],
			[16, -10, 65.5],
			[16, -12, 63],
		],
		0.85,
		pewter,
	);
	shaft(9, 16, 70, 1.5, 2, shade, true);
	post(16, -12, 64, 1.5, 1, enamel);
	// A cast liner surrounds a recessed wheel on the motor shaft. The
	// spindle runs through the backplate rather than the green cover.
	profile(panel(13, 36, 31, 47, 4), 18.8, 0, 0, 4.2, shade, true);
	shaft(23, -12, 36, 14.3, 1.5, dark, true);
	ring(23.7, -12, 36, 12.9, 0.66, pewter, 'x');
	shaft(22, -12, 36, 4.6, 6, iron, true);
	for (const z of [-23, 1]) smallScrew(31.25, z, 18.4, true);
	profile(panel(0, 55.5, 39, 9, 1.1), 31.12, 0, 0, 0.3, shade, true);
	profile(panel(0, 55.5, 38.1, 8.2, 1), 31.42 + 3 * Math.abs(shake), 0, 0, 0.34, green, true);
	for (const z of [-16, 16]) shaft(31.99, z, 55.5, 0.66, 0.64, pewter, true);
	block(31.94, 0, 59.26, 0.22, 36, 0.32, edge);
	// A Scotch yoke turns a full revolution into a 14-unit press stroke.
	// The pin slides along the slot while the crosshead stays on its guides.
	const a = Math.acos(1 - 2 * down) * (phase > 13 ? -1 : 1);
	const pinY = slider - 10;
	const pinZ = -12 - 7 * Math.sin(a);
	wheel(24.6, -12, 36, 11.9, 22, 0xb48360, Math.PI / 2 - a, true);
	for (const dy of [-2, 2]) block(28.9, -12, pinY + dy - 0.55, 1.6, 19.4 - 2 * inset, 1.1, nickel);
	for (const z of [-21.55, -2.45]) block(28.9, z, pinY - 2.55, 1.6, 1.2, 5.1, pewter);
	shaft(28.5, pinZ, pinY, 1.35, 4.2, iron, true);
	shaft(30, pinZ, pinY, 1.92, 0.85, nickel, true);
	smallScrew(30.75, pinZ, pinY, true);
	const bearing = pinY + 2.25;
	strut([28.9, -2.4, pinY], [28.9, 16, bearing], 1.22, pewter);
	block(17.5, 16, bearing - 2.2, 4.7, 6, 5.3, shade);
	shaft(23, 16, bearing, 1.7, 14.5, iron, true);
	shaft(29.8, 16, bearing, 2.4, 1.5, pewter, true);
	smallScrew(30.8, 16, bearing, true);
	block(0, 20, 12, 60, 18, 8, enamel);
	rail(0, 20, 20, 64, 16);
	block(0, 29.16, 17, 55, 0.55, 0.6, shade);
	for (const x of [-26, 26]) smallScrew(x, 29.35, 15.7);
	// Raised lips surround actual open wells. The elevator platform comes
	// up under the job and only retracts once the box has cleared it.
	for (const side of [-1, 1]) {
		block(40 * side, 20, 6, 16, 17, 1, dark);
		block(48 * side, 20, 7, 1.2, 17, 2, iron);
		for (const z of [11.5, 28.5]) {
			block(40 * side, z, 7, 17, 1, 2, iron);
			block(40 * side, z, 9, 16, 0.8, 0.45, pewter);
		}
	}
	const lift = ease((phase - 2) / 4) - ease((phase - 7) / 4);
	if (lift > 0) {
		const deck = 7 + 16.4 * lift;
		post(-40, 20, 7, 2.7, Math.max(0.1, deck - 7 - inset), nickel);
		block(-40, 20, Math.max(7, deck - 2), 14, 14, Math.min(2, deck - 7), pewter);
		block(-40, 27, deck - 0.75, 13, 0.78, 0.75, edge);
	}
	if (phase && phase < 24) {
		const x = 40 * (ease((phase - 6) / 4) + ease((phase - 15) / 4) - 1);
		const fall = Math.max(0, (phase - 19) / 5);
		const y = phase <= 2 ? -3 + phase * 5 : 7 + 16.4 * ease((phase - 2) / 4) - 30 * fall ** 1.45;
		// The job changes band under the die. The outlet is a gravity chute.
		crate(x, 20, y, phase > 12 ? 'reply' : 'request', 0.76, fall * 6, 7);
	}
	if (phase) box(0, 29.55, 16.65, 8, 0.6, 1.25, lamp(t > 0.5 ? ice : mint));
}
