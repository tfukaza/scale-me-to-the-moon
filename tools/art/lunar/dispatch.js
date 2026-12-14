import * as T from 'three';
import { iron, dark, nickel, pewter, ivory, mint, ice, tau, lamp, ease, panel } from './mechanics.js';

// The tape register and line terminals sit inside one drawn enamel shell.
// Only the balanced key and two porcelain relay caps break the roof line.
export function modem(m, phase, receive, { idle = 0, shake = 0 } = {}) {
	const { block, casting, post, shaft, skid, ring, box, drum, tube, profile, smallScrew } = m;
	const clay = 0xb9675b,
		oxblood = 0x884a47,
		edge = 0xd38a78,
		porcelain = 0xefe6d4;
	const t = phase / 12,
		angle = 0.5 * Math.sin(t * tau) * (receive ? -1 : 1) + 0.13 * idle + 0.2 * shake;
	const pivot = 65.3;
	skid(oxblood);
	casting(-32, -29, 12, 64, 24, 57, 5, clay);
	casting(-31.7, 27.9, 12.3, 63.4, 23, 1.3, 4.6, oxblood);
	casting(-31.4, 29 + Math.abs(shake) * 3, 12.7, 62.8, 22.4, 1, 4.3, clay);
	block(0, 30.18, 32, 54, 0.3, 0.36, edge);
	for (const x of [-27, 27]) for (const y of [16, 30.5]) smallScrew(x, 30.3, y);
	// Three rolled louvers stand clear of the dark motor well. The rear
	// ribs are visible through the cutout between the blades.
	profile(panel(0, 0, 46, 19, 2.2), 32, 0, 24, 0.55, oxblood, true);
	block(32.7, 3, 16.4, 0.35, 29, 15.2, dark);
	for (const z of [-6, 3, 12]) block(32.96, z, 16.6, 0.45, 0.8, 14.8, pewter);
	const door = panel(0, 0, 45, 18, 2);
	door.holes.push(panel(-3, 0, 28, 14.8, 1));
	profile(door, 32.65, 0, 24, 0.95, clay, true);
	for (const z of [-20, 20]) for (const y of [17.4, 30.6]) smallScrew(33.7, z, y, true);
	for (const y of [20.7, 25.4, 30.1]) {
		block(33.85, 3, y - 0.56, 1.86, 28.5, 1.2, clay).rotation.z = -0.43;
		block(34.72, 3, y - 0.23, 0.46, 28.1, 0.38, edge);
	}
	block(33.76, 0, 32.55, 0.35, 41, 0.42, edge);
	// The insulated lead follows the back edge and turns into the door.
	tube(
		[
			[-16, -12, 37],
			[-16, -18, 37.5],
			[-11, -19, 37.5],
			[26, -19, 37.5],
			[32, -17, 36],
			[35, -15, 32],
			[35, -15, 26],
			[33.6, -15, 24],
		],
		0.87,
		pewter,
	);
	shaft(34, -15, 24, 2, 1.2, iron, true);
	shaft(34.8, -15, 24, 1.38, 0.7, pewter, true);
	for (const x of [-5, 20]) block(x, -19, 36, 1.1, 2.7, 2.5, oxblood);
	// A stamped cover vents the tape motor. Leave the surrounding enamel bare.
	block(-11, 15, 36, 25, 12, 0.42, oxblood);
	block(-11, 15, 36.42, 24, 11, 0.46, pewter);
	for (const x of [-21, -1]) for (const z of [11.5, 18.5]) post(x, z, 36.88, 0.49, 0.24, nickel);
	for (let i = -3; i <= 3; i++) {
		const x = -11 + 2.4 * i;
		block(x, 15, 36.9, 1.1, 7, 0.18, iron);
		block(x + 0.62, 15, 36.97, 0.48, 7, 0.54, nickel);
	}
	// The second lead runs under the lip to the moving register.
	tube(
		[
			[16, 4, 37.2],
			[16, 9, 37.5],
			[14, 13, 37.5],
			[10, 15, 37.5],
			[1, 15, 37.5],
		],
		0.75,
		pewter,
	);
	for (const x of [2, 8]) shaft(x, 15, 37.5, 1.14, 1.3, iron, true);
	casting(-24.5, 30.05, 24.6, 21, 5.8, 0.55, 1, pewter);
	for (const x of [-23, -5]) smallScrew(x, 30.8, 27.5);
	// Each contact closes against a single dark pole. The narrow exposed
	// windings sit under the ceramic sleeve, recessed behind its lip.
	for (const x of [-16, 16]) {
		post(x, -5, 36, 10.2, 1.4, oxblood);
		post(x, -5, 37.4, 9, 1.8, iron);
		post(x, -5, 39, 7.4, 4, dark);
		for (let i = 0; i < 5; i++) ring(x, -5, 39.5 + i * 0.65, 7.6, 0.29, 0xad7056);
		post(x, -5, 42.4, 9.1, 0.95, 0xc8bda9);
		post(x, -5, 43.25, 8.7, 7.75, porcelain);
		post(x, -5, 50.9, 8, 1.3, 0xd4cebb);
		post(x, -5, 52, 5, 2, iron);
		const active = phase && (x > 0 ? angle < -0.09 : angle > 0.09);
		drum(x, -5, 54, 3.6, 0.95, active ? lamp(receive ? ice : mint) : pewter);
	}
	for (const z of [-10, 0]) {
		casting(-3.2, z - 1, 36, 6.4, pivot - 32, 2, 2.6, oxblood);
		shaft(0, z, pivot, 2.2, 2.5, pewter);
	}
	shaft(0, 1.3, pivot, 1.3, 0.6, nickel);
	smallScrew(0, 1.9, pivot);
	block(0, -5, pivot - 1.6, 46, 7, 3.2, iron).rotation.z = angle;
	block(0, -5, pivot - 0.25, 45, 7.1, 0.5, pewter).rotation.z = angle;
	for (const x of [-16, 16]) {
		const y = pivot + x * Math.sin(angle);
		post(x * Math.cos(angle), -5, y - 3, 2.2, 6, pewter).rotation.z = angle;
	}
	// The paper comes straight out of a slot over a recessed pinch roller.
	block(-14, 30.38, 26, 16, 1, 3, oxblood);
	shaft(-14, 30.8, 27, 1.18, 14.5, iron, true);
	const feed = 5 * Math.sin(t * Math.PI);
	block(-14, 31.3, 15 - feed, 12, 0.4, 12 + feed, porcelain);
	for (let i = 0; i < 5; i++) {
		const y = 16.4 + i * 2.24 - feed;
		for (const x of [-18.5, -9.5]) block(x, 31.56, y, 0.52, 0.17, 0.55, pewter);
		for (let j = 0; j < 3; j++)
			if ((j + i + Math.floor(t * 3)) % 3 !== 1) block(-16 + j * 2, 31.56, y, 0.7, 0.17, 0.77, iron);
	}
	// A single moving glint behind smoked glass indicates the line direction.
	casting(-1, 30.1, 21, 23, 3, 0.45, 1.3, oxblood);
	block(10.5, 30.6, 21.75, 21, 0.3, 1.45, iron);
	if (phase) box(1.5 + 18 * (receive ? 1 - t : t), 30.9, 21.6, 3, 0.35, 1.85, lamp(receive ? ice : mint));
}

// A forged C-frame forms the worker's silhouette. Three fluted lift rods
// emerge from a celery-green ram. A job rides between two elevator wells.
export function celery(m, phase, { idle = 0, shake = 0 } = {}) {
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
	const slider = 53 - 14 * down;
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
		profile(side, x + 7, 0, 0, 1, green, true);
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
		post(x, 16, 75, 2.45, head - 75, x ? edge : green);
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
	for (const dy of [-2, 2]) block(28.9, -12, pinY + dy - 0.55, 1.6, 19.4, 1.1, nickel);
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
		post(-40, 20, 7, 2.7, deck - 7, nickel);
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
