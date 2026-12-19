import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, ivory, lamp, panel } from './mechanics.js';

export function entrance(letter, closed, power, selected, reverse) {
	return releaseFrame(({ block, box, post, shaft, profile, drum, ring }, first, move, scene) => {
		const start = first();
		const paint = power ? 0x25576b : iron;
		const h = 82;
		// Bolt directly to the server shoulder. The rack, including its
		// upper plinth, is absent during a complete regional outage.
		for (const x of [-1, 25]) {
			block(x, -43, 20, 14, 13, 6, iron);
			block(x, -43, 26, 13, 12, 2, nickel);
			post(x, -43, 27, 4.7, 34, pewter);
			for (const y of [28, 54]) post(x, -43, y, 5.6, 3, nickel);
			block(x + 2, -49, 57.5, 10, 19, 4, iron);
		}
		const head = first();
		profile(panel(0, 0, 51, 33, 5), 17, -54, h, 13, paint);
		profile(panel(0, 0, 36, 34, 4), 9, -44, h, 4, nickel);
		profile(panel(0, 0, 33, 31, 3), 9, -42, h, 3, dark);
		box(9, -38, h - 14, 28, 2, 28, lamp(power ? ivory : pewter));
		for (let r = 0; r < letter.length; r++) for (let i = 0; i < 5; i++)
			if (letter[r] & (16 >> i)) box(9 + (i - 2) * 4, -36.9, h + 8.2 - r * 3.4, 4, 0.7, 3.4, lamp(dark)).castShadow = false;

		for (let y = 73; y < 95; y += 4) block(43, -48, y, 2, 8, 2, dark);
		const on = selected && power;
		const color = !power ? dark : closed ? 0xff4e44 : on ? 0x85ffe6 : 0x477767;
		block(31, -47, 98, 16, 10, 2, iron);
		drum(31, -47, 99, 5.5, 5, lamp(color));
		post(31, -47, 104, 5.8, 1.7, nickel);
		// Semaphore pivot and its counterweight. A closed blade blocks only
		// public admission. The worker behind it can still serve private calls.
		const pivot = 39;
		shaft(pivot, -39, h, 10, 7, dark);
		shaft(pivot, -35, h, 9, 3, nickel);
		const angle = (1 - closed) * Math.PI * 0.44;
		function vane(offset, size, tint, rail = false) {
			const segment = box(pivot + Math.cos(angle) * offset, rail ? -33 : -31, h - 3 + Math.sin(angle) * offset,
				rail ? size : size - 0.2, rail ? 2.5 : 1.6, 6, lamp(tint));
			segment.rotation.z = angle;
		}
		vane(10, 36, power ? iron : dark, true);
		vane(10, 4, power ? ivory : pewter);
		vane(15, 6, color);
		vane(20, 4, power ? ivory : pewter);
		vane(25, 6, color);
		shaft(pivot, -30, h, 7.7, 2, iron);
		ring(pivot, -29, h, 7, 1, nickel, 'z');
		const lens = shaft(pivot, -28, h, 5.7, 2, dark);
		lens.material = lamp(color);
		if (on) box(pivot, -26.5, h - 2, 5, 1, 4, lamp(0xfffee0));
		// Cantilever beyond the last blade. Even the two-row host can
		// turn its rear impeller without crossing the illuminated letter.
		move(head, -6);
		for (let i = head; i < first(); i++) {
			scene.children[i].position.x += 4;
			scene.children[i].position.z -= 9;
		}
		for (let i = start; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, 80, 96, -8, 113, 6).data;
}
