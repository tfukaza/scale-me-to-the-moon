import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

// A plug-in confirmation register bolts to the near rail on either side.
// Each check latches a hinged flag. The confirmation lens is driven by the
// recorded state, even when the released flag is still swinging down.
export function checkBank(right, bits, moving, lift, reverse) {
	return releaseFrame(({ block, box, post }, next, _move, scene) => {
		const start = next();
		const pivot = right ? 64 : 67;
		const rail = right ? 0 : -8;
		function plate(t, n, y, length, width, h, color) {
			if (right) block(pivot + n, -t, y, width, length, h, color);
			else block(rail + t, pivot + n, y, length, width, h, color);
		}
		plate(0, -5, 5, 64, 21, 5, iron);
		plate(0, 0, 9, 62, 18, 6, pewter);
		plate(0, 0, 14, 59, 16, 3, dark);
		plate(0, 9, 9, 61, 2, 3, right ? 0x375782 : 0x466146);
		for (const sign of [-1, 1]) {
			plate(sign * 30, 0, 12, 2.8, 18.5, 6, nickel);
			plate(sign * 22, -7, 1, 6, 15, 6, dark);
		}
		for (let i = 0; i < 3; i++) {
			const u = (i - 1) * 20;
			const confirmed = !!(bits & (1 << i));
			plate(u, 0, 17, 13, 15, 1.8, 0x52433b);
			plate(u, -2, 18.8, 10, 10.5, 1.1, dark);
			plate(u, 4, 19.9, 11, 2.8, 2.4, 0x9c7953);
			plate(u, 6, 18.8, 8, 1.5, 2.4, confirmed ? lamp(0x8affcc) : 0x354442);
			for (const end of [-1, 1]) plate(u + end * 5.9, 2.8, 19.7, 1.8, 3.8, 2.9, nickel);
			if (moving === -2 || moving >= 0 && moving !== i) continue;
			const angle = (moving === i ? lift : Number(confirmed)) * 1.43;
			function flag(length, span, width, height, color) {
				const n = 2.3 - Math.cos(angle) * length;
				const y = 22 + Math.sin(angle) * length;
				const mesh = right
					? box(pivot + n, -u, y - height / 2, span, width, height, color)
					: box(rail + u, pivot + n, y - height / 2, width, span, height, color);
				if (right) mesh.rotation.z = -angle;
				else mesh.rotation.x = angle;
				mesh.castShadow = false;
			}
			flag(4.8, 9.6, 7, 1.8, 0x686e65);
			flag(9.8, 3.5, 8, 2.1, confirmed ? 0xe6d9b6 : 0x74776c);
		}
		for (let i = start; i < next(); i++) scene.children[i].renderOrder = reverse ? next() - i : i;
	}, 176, 180, 88, 122, 6).data;
}
