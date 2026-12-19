import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, ivory, lamp, tau, panel } from './mechanics.js';

const copper = 0xda7845, oxide = 0x984c31, enamel = 0x267876;
const paper = 0xfff1c3, yellow = 0xffdc21, ink = 0x0b534d;

// Shared platen. The front reel and the rear counter bolt to the same
// receiver, even when only one of those accessories is fitted.
function platen({ plate, block, post, shaft }) {
	plate(54, 0, dark, 2);
	plate(53, 2, pewter, 1.5);
	plate(52, 3.5, iron, 2);
	plate(51, 5.5, enamel, 0.8);
	for (const x of [-21, 21]) for (const z of [-21, 21]) {
		post(x, z, 6.3, 1.8, 0.8, dark);
		post(x, z, 7.1, 1.1, 0.7, nickel);
	}
	block(13, 6, 6.3, 24, 20, 5.6, dark);
	block(16, 6, 11.9, 12, 18, 2.5, nickel);
	for (const x of [4, 8, 23]) shaft(x, 6, 12.4, 1.95, 17, pewter);
	for (const x of [5, 12, 19]) block(x, 16.1, 7, 4, 1, 3, pewter);
}

// Paper leaves the supply drum tangentially and runs through the nip at
// the foot of the incline. Register the holes to distance along the paper.
function ribbon({ box, shaft, block }, phase) {
	const angle = Math.PI / 4;
	const length = 21.25;
	const pitch = 8;
	function strip(s, z, h, along, width, depth, material) {
		const x = -15 + (12.2 + s + h) * Math.SQRT1_2;
		const y = 21.5 + (12.2 - s + h) * Math.SQRT1_2;
		box(x, z, y - depth / 2, along, width, depth, material).rotation.z = -angle;
	}
	strip(length / 2, 6, 0, length, 16, 0.75, paper);
	for (let s = phase - pitch; s < length; s += pitch) {
		for (const [offset, z, width, color] of [[0, 0, 2, dark], [0, 12, 2, dark], [1.5, 6, 5.5, ink], [5, 8, 2, ink]]) {
			const at = s + offset;
			if (at >= 1 && at < length - 1) strip(at, z, 0.43, 2, width, 0.13, color);
		}
	}
	block(17.3, 6, 14.45, 16, 16, 0.45, paper);
	shaft(25.2, 6, 13.5, 1.4, 16, paper);
	box(26.35, 6, 1, 0.55, 16, 13, lamp(0xf4e8bc));
	for (const side of [0, 12]) for (let j = 0; j < 2; j++)
		block(26.7, side, 3 + 5 * j, 0.15, 2, 2, dark);
	box(26.7, 6, 4, 0.15, 6, 6, lamp(0x2ea590));
}

function feeder(m, feed) {
	const { block, shaft, ring, wheel, profile } = m;
	const phase = Math.max(0, feed - 2);
	const angle = -phase * tau / 8;
	for (const z of [-6.5, 17]) profile(panel(0, 10, 11, 20, 3), -15, z, 6.3, 2.5, iron);
	shaft(-15, 6, 21.5, 4, 31.5, nickel);
	shaft(-15, 6, 21.5, 12, 16, paper);
	for (const z of [-3.2, 15.2]) {
		shaft(-15, z, 21.5, 13.8, 1.8, oxide);
		ring(-15, z, 21.5, 12.9, 1.1, copper, 'z');
	}
	shaft(-15, 16.3, 21.5, 11.25, 0.8, dark);
	wheel(-15, 19.7, 21.5, 11.5, 12, copper, angle);
	shaft(-15 + 8 * Math.cos(angle), 22.1, 21.5 + 8 * Math.sin(angle), 1.75, 1.4, ivory);
	block(-14, -14, 6.3, 15, 10, 9, iron);
	for (const x of [-18, -14, -10]) block(x, -14, 15.3, 2.3, 8, 1, nickel);
	if (feed >= 2) ribbon(m, phase);
	shaft(10.25, 6, 18.1, 3.25, 18, iron);
	for (const z of [-4.2, 16.2]) {
		block(10.25, z, 10, 5, 2, 8, pewter);
		shaft(10.25, z, 18.1, 3.1, 2.6, copper);
	}
	shaft(10.25, 17.7, 18.1, 1.5, 0.9, ivory);
}

// A fly press descends onto the platen, then the independent tally flag
// rises past the right cheek. The tab stays raised after a completed batch.
function counter({ block, post, profile, shaft, box }, stroke) {
	const travel = [0, 0, 2, 6, 11, 12.85, 8, 4, 0][stroke];
	const flag = [0, 0, 0, 0, 0, 1, 3, 6, 8][stroke];
	profile(panel(0, 14, 16, 28, 3), 13, -19, 6.3, 12, iron);
	block(13, -12, 8, 17.3, 11, 5, oxide);
	for (const y of [17, 21, 25]) block(21, -12, y, 1.5, 9, 1.7, pewter);
	block(19.5, -4, 33, 10, 24, 4, pewter);
	post(19.5, 5, 33.9, 6.5, 3.8, iron);
	post(19.5, 5, 37.7, 5.8, 1, copper);
	post(19.5, 5, 28 - travel, 2.8, 24, nickel);
	post(19.5, 5, 52 - travel, 4.6, 2.4, yellow);
	block(19.5, 5, 28 - travel, 10.4, 15, 1.6, dark);
	block(19.5, 5, 29.6 - travel, 10.8, 17, 6.5, yellow);
	box(25, 5, 31 - travel, 0.8, 14, 3, lamp(0xffcc31));
	shaft(19.5, 14, 33 - travel, 2.1, 1.5, ivory);
	block(13, -16, 32.4, 14, 6, 3, dark);
	if (flag) {
		block(13, -16, 35.4, 9, 2.2, flag, nickel);
		// The in-flight tab is amber until the posting is committed.
		box(13, -16, 35.5 + flag, 14, 4, 5.7, lamp(stroke === 8 ? 0x76f4c8 : 0xffb441));
	}
}

export function stampFrame(feed, stroke, reverse = false) {
	return releaseFrame((m, first, _, scene) => {
		const start = first();
		platen(m);
		if (feed) feeder(m, feed);
		if (stroke) counter(m, stroke);
		for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, 88, 72, 44, 48, 6).data;
}
