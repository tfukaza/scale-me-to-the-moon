import { releaseFrame } from './models.js';
import { lamp } from './mechanics.js';

// One tile. The rim and corner sockets meet the ordinary cable at an 8 px rise.
// A light chases the signal through a tinted inspection strip.
export function switchFrame(active, reverse) {
	return releaseFrame((m, first, move, scene) => {
		const base = first();
		const dark = 0x17232e, steel = 0x526272, aluminum = 0xa3aaa4, enamel = 0x23686f;
		m.plate(33.94, 0, dark, 2);
		m.plate(33, 2, steel, 1.5);
		m.plate(30, 3.5, dark, 10);
		m.plate(32.5, 13.5, aluminum, 2);
		m.plate(31, 15.5, enamel, 4);
		m.plate(29, 19.5, steel, 1.25);
		for (let side of [-1, 1]) {
			for (let d of [-1, 1]) {
				m.block(10 * d, 15 * side, 4, 4, 2.2, 8.6, steel);
				m.block(15 * side, 10 * d, 4, 2.2, 4, 8.6, steel);
				m.drum(10 * d, 10 * side, 20.75, 1.5, 0.8, aluminum);
			}
			m.block(15 * side, 0, 5.2, 2, 10.5, 7.5, enamel);
			m.block(0, 15 * side, 5.2, 10.5, 2, 7.5, enamel);
		}
		m.block(0, 0, 20.75, 21, 13, 1.1, dark);
		for (let i = 0; i < 3; i++) {
			m.box(6 * i - 6, 2, 21.85, 3, 5, 1.3, lamp(active === i + 1 ? 0xe1fffe : active ? 0x5debd8 : 0x86a6a2));
			m.box(6 * i - 6, -3, 21.85, 4, 2, 1, aluminum);
		}
		for (let i = base; i < scene.children.length; i++)
			scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
	}, 64, 64, 32, 42, 6).data;
}
