// The pressure keys clip over the removable front stringer of Node.js.
// One key rises per actual waiting job. The parcels remain on their CPUs.
import { releaseFrame } from './models.js';
import { lamp } from './mechanics.js';

const dark = 0x122028, steel = 0x737f80, rim = 0xbac3bd, enamel = 0x365d51;
const mint = lamp(0x8cf4d0), coral = lamp(0xff7661);

function magazine(m, count, occupied, blocked) {
	const width = count * 17 + 15;
	const left = -49;
	const center = left + width / 2;
	m.block(center, 86, -11, width, 13, 8, dark);
	m.block(center, 86, -8, width + 1, 14, 3.5, enamel);
	m.block(center, 86, -4.5, width, 13.6, 1.2, rim);
	m.block(center, 86, -3.3, width - 1, 12.8, 1.5, dark);
	for (let i = 0; i < count; i++) {
		const u = left + 16 + i * 17;
		const raised = i < occupied;
		m.block(u, 86, -1.8, 15, 12, 2.5, steel);
		m.block(u, 86, 0.7, 13, 10, 0.5, dark);
		if (raised) {
			m.block(u, 86, 1.2, 11.5, 9.5, 4.2, enamel);
			m.block(u, 86, 5.4, 12, 10, 1.4, rim);
			m.box(u, 86, 6.8, 9, 7, 1, mint);
		}
		m.block(u, 93.2, -8, 12, 0.8, 3, dark);
		for (const s of [-1, 1]) m.block(u + s * 3, 93.7, -7.6, 2, 0.6, 2, steel);
	}
	// The relief latch stays installed when the rack is removed.
	m.block(left + 4, 86, -1.8, 6, 11.5, 3, enamel);
	m.box(left + 4, 86, 1.2, 5.2, 10, blocked ? 5 : 1.3, blocked ? coral : lamp(0x698984));
}

export function rackFrame(count, occupied, blocked, reverse) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			magazine(m, count, occupied, blocked);
			for (let i = start; i < scene.children.length; i++)
				scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
		},
		112, 80, 118, 0, 6,
	).data;
}
