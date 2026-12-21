// One bay between two copies of the same module grid. Both the corner truss and
// the jack riser stand on a cell centre, with the same pitch as the live deck.
import { releaseFrame } from './models.js';
import { repeat as half } from './conveyor.js';
import { connectorOverhang } from './module-grid.js';
import { dark, iron, nickel } from './mechanics.js';

const steel = 0x9ca5af, edge = 0xd9e0e4;

function truss({ block, strut }, corner, pitch) {
	const u = corner & 1 ? 1 : -1, v = corner & 2 ? 1 : -1;
	const x = u * (half - 1.8), z = v * (half - 1.8);
	// The foot seats on the corner casting. The upper shoe meets the underside of the next rim.
	const foot = 4, cap = pitch - 7;
	block(x, z, foot - 1, 8, 8, 3, steel);
	block(x, z, foot + 2, 8.4, 8.4, 1.5, edge);
	block(x, z, foot + 3.5, 5.6, 5.6, cap - foot - 4.5, iron);
	block(x, z, cap - 1, 8.4, 8.4, 3, steel);
	for (const along of [false, true]) {
		const at = (distance, y) => [x - (along ? distance * u : 0), z - (along ? 0 : distance * v), y];
		const length = 21;
		// Cross-braced flanges leave the tray lane clear.
		const joint = at(length, cap - 1);
		strut(at(1, foot + 4), joint, 1.8, edge);
		strut(at(2, cap - 2), at(length, foot + 1), 1.45, steel);
		block(...at(length, foot - 1), 4.2, 4.2, 3, iron);
		strut(at(2, cap - 2), joint, 1.25, nickel);
		block(...at(length, cap - 3), 4.2, 4.2, 4, steel);
		// The two flanges run into the web of the corner shoe on the deck above.
		block(...at(-2.9, foot + 3.5), along ? 1.5 : 6.8, along ? 6.8 : 1.5, cap - foot - 4.5, steel);
		block(...at(-3.7, foot + 3.5), along ? 0.8 : 2, along ? 2 : 0.8, cap - foot - 4.5, edge);
	}
}

function riser({ block, post }, outward, pitch) {
	const tip = half * (1 + 2 * connectorOverhang);
	// Leave the indicator on the nose and the horizontal plug clear.
	const axis = (tip - 9) * (outward < 2 ? 1 : -1);
	const x = outward % 2 ? 0 : axis, z = outward % 2 ? axis : 0;
	const base = 11, top = pitch + 2;
	post(x, z, base + 1, 3.05, top - base - 2, dark);
	post(x, z, base + 2.8, 3.45, top - base - 5.6, 0x70b6ed);
	for (const offset of [-1, 1]) {
		const dx = outward % 2 ? offset * 3.6 : 0;
		const dz = outward % 2 ? 0 : offset * 3.6;
		post(x + dx, z + dz, base + 2, 1.1, top - base - 4, iron);
	}
	for (const y of [base, top - 3]) {
		block(x, z, y, 8, 8, 1.5, iron);
		post(x, z, y + 1.5, 4.6, 1.5, edge);
	}
}

export function supportFrame(row, facing, rise, reverse) {
	const pitch = rise / Math.sqrt(1 - (7 / 12) ** 2);
	return releaseFrame((m, first, _move, scene) => {
		const start = first();
		(row ? riser : truss)(m, facing, pitch);
		for (let i = start; i < scene.children.length; i++)
			scene.children[i].renderOrder = reverse ? scene.children.length - i : i;
	}, 80, 80, 40, 52, 6).data;
}
