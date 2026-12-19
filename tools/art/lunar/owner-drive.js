import { releaseFrame } from './models.js';
import { dark, iron, ivory, nickel, pewter, lamp, tau } from './mechanics.js';

// A removable disk pack on the vault's equipment room. One seat is one
// tile across. Keep the head, queue flag and bright sector inside that bay.
export function driveFrame(spare, queued, step, reverse = false) {
	return releaseFrame(({ post, block, ring, box, drum }, first, _, scene) => {
		const start = first();
		const enamel = spare ? 0xf38735 : 0x4fbaca;
		const idle = step === 0;
		const writing = step > 4;
		const phase = idle ? 0 : (step - 1) % 4;
		const signal = lamp(writing ? 0xff8a70 : 0x82ffca);

		post(0, 0, 0, 15.45, 2.8, dark);
		post(0, 0, 2.8, 14.9, 1.4, nickel);
		post(0, 0, 4.2, 13.4, 5.5, iron);
		ring(0, 0, 6, 13.4, 0.8, pewter);
		post(0, 0, 9.7, 14.8, 3.4, enamel);
		ring(0, 0, 13.2, 13.8, 0.85, ivory);
		post(0, 0, 13.1, 11.7, 0.8, dark);
		post(0, 0, 13.9, 10.2, 0.5, 0x334654);
		ring(0, 0, 14.4, 7.8, 0.55, pewter);
		post(0, 0, 14.4, 4.7, 1.4, nickel);
		drum(0, 0, 15.8, 3.8, 1.3, idle ? iron : signal);
		// Witness stripe follows the measured service stroke. The two
		// opposed heads distinguish reads and writes even without color.
		const theta = tau * phase / 4;
		box(Math.sin(theta) * 8.6, Math.cos(theta) * 8.6, 14.8, 2.6, 4.2, 0.7,
			idle ? pewter : signal).rotation.y = theta;
		for (const side of [-1, 1]) {
			const engaged = !idle && side === (writing ? 1 : -1);
			const reach = engaged ? [4, 8, 9, 6][phase] : 2;
			block(side * 12, -5, 12.5, 4.6, 6, 4, iron);
			block(side * (12 - reach / 2), -5, 16.5, reach + 3, 3.2, 1.4, nickel);
			box(side * (12 - reach), -5, 17.9, 3.8, 4, 1.2, engaged ? signal : pewter);
		}
		// A separate spring-loaded semaphore rises only while another
		// request waits for this spindle. Its black stripe stays visible.
		block(-10, 6, 4, 6, 6, 10, iron);
		if (queued) {
			post(-10, 6, 14, 1.6, 9, nickel);
			box(-10, 6, 23, 8, 5, 6, lamp(0xffac3c));
			block(-10, 6, 25.5, 8.3, 5.3, 1.5, dark);
		}
		for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, 36, 48, 18, 36, 6).data;
}

// Low, isolated receiving socket on the ownership table. Its recessed
// spindle mount sits 17 foundry units (14 projected pixels) above the deck.
export function socketFrame(reverse = false) {
	return releaseFrame(({ plate, block, post, ring, box, shaft }, first, _, scene) => {
		const start = first();
		plate(58, 0, dark, 3);
		plate(56, 3, pewter, 2);
		plate(52, 5, iron, 8);
		plate(56, 13, 0xe87932, 2);
		plate(55, 15, ivory, 1);
		plate(53, 16, 0x47616a, 0.8);
		post(0, 0, 16.8, 17.2, 0.2, dark);
		ring(0, 0, 17.3, 18.8, 1.1, 0xea8a3b);
		for (const x of [-21, 21]) for (const z of [-21, 21]) {
			if (x > 0 && z > 0) continue;
			post(x, z, 16.8, 3.4, 1, iron);
			post(x, z, 17.8, 2.1, 1, nickel);
		}
		// Keep a half-tile return clear of the read head. A batch can
		// queue on the apron while the spindle finishes another job.
		block(24, 24, 11, 20, 20, 6.5, dark);
		for (const x of [15, 33]) block(x, 24, 17.5, 2, 20, 2.5, 0xf2ae5b);
		for (let i = 0; i < 5; i++) shaft(24, 16 + 4 * i, 18.5, 1.5, 16, nickel, true);
		for (const sign of [-1, 1]) {
			block(sign * 17, 26, 5.4, 4, 3, 7.4, nickel);
			block(26, sign * 17, 5.4, 3, 4, 7.4, nickel);
		}
		block(0, 26, 6, 25, 2, 6, dark);
		for (let i = -2; i <= 2; i++) block(5 * i, 27, 6.2, 2, 1, 5.6, pewter);
		block(26, 0, 6, 2, 26, 6, dark);
		box(27, 0, 8, 1, 18, 2, lamp(0xffb24e));
		for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, 96, 72, 48, 42, 6).data;
}
