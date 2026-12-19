import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, ivory, mint, ice, lamp, tau } from './mechanics.js';

// A teleprinter clamped to the front rail of the crew's hydraulic lift.
// The paper feeds up the +Z face. The rear sockets remain free for the reply.
const paint = 0x375966, rim = 0xbb754d;
function receiver({ block, box, shaft, post }, step, settling) {
	const z = 37, x = -7, live = step > 0, done = settling !== null;
	for (const side of [-1, 1]) block(x + side * 19, z - 2.7, 4, 7.5, 16.5, 7.2, iron);
	block(x, z - 1, 10, 55, 11, 13.6, iron);
	block(x, z + 3, 14, 53.35, 9.25, 9.8, paint);
	block(x, z + 6, 11, 53, 8, 3, nickel);
	for (const s of [-1, 1]) {
		block(x + s * 22, z - 1, 18, 8.25, 15.1, 12.65, paint);
		block(x + s * 22, z - 1, 30, 8, 15, 2, nickel);
		post(x + s * 22, z + 3, 32, 1.7, 1.1, iron);
		shaft(x + s * 22, z + 6.7, 22, 3.7, 2.35, rim);
		shaft(x + s * 22, z + 7.5, 22, 2.4, 2.45, iron);
	}
	shaft(x, z - 4.4, 27, 3.5, 36.6, dark, true);
	shaft(x, z + 4, 26, 3.2, 36.7, nickel, true);
	// The index on the take-up wheel follows the same feed travel as the page.
	const travel = (Math.max(0, step - 1) - (settling ?? 0) * 18) * tau / 13;
	shaft(x + 27.4, z, 25, 5.7, 2.25, iron, true);
	shaft(x + 29, z, 25, 4.2, 1.6, rim, true);
	shaft(x + 30.05, z + 2.8 * Math.cos(travel), 25 + 2.8 * Math.sin(travel), 1.3, 0.85, nickel, true);
	block(x, z + 8, 15, 36, 3, 7, dark);
	for (let j = 0; j < 6; j++) {
		const lit = live && j <= (step - 1) * 6 / 16;
		box(x - 16.4 + j * 5.25, z + 9.6, 18, 3.7, 0.8, 3.2, done ? lamp(mint) : lit ? lamp(ice) : pewter);
	}
	if (!live) return;
	const raised = 44 + (step - 1) * 2.45;
	const top = raised - (raised - 34.5) * (settling ?? 0);
	// Tractor feed, line rules and a narrow red heading. Keep the first
	// line high enough above the print head to read at one physical pixel.
	box(x, z, 23, 32, 1.35, top - 23, lamp(ivory));
	box(x, z + 0.73, top - 5, 23, 0.08, 3.1, lamp(0xb14c3c));
	for (let y = top - 3; y > 29; y -= 5) {
		for (const side of [-1, 1]) box(x + side * 13.6, z + 0.73, y, 2.4, 0.08, 2.2, lamp(iron));
	}
	for (let row = 0; row < 10; row++) {
		const y = top - 10 - row * 4.6;
		if (y < 29) break;
		const w = [19, 14, 22, 9, 20][row % 5];
		box(x - 11 + w / 2, z + 0.73, y, w, 0.08, 2.15, lamp(iron));
	}
}
export function streamPrinter(step, settling, reverse) {
	return releaseFrame((m, count, _move, scene) => {
		const start = count();
		receiver(m, step, settling);
		for (let j = start; j < count(); j++) scene.children[j].renderOrder = reverse ? count() - j : j;
	}, 160, 160, 80, 122, 6).data;
}
