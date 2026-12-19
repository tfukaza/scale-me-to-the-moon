// The same hinged nib as the removable desk, on a short traverse behind
// the half-tile file lift. No record is printed on the hardware sheet.
import { releaseFrame } from './models.js';
import { sqliteQuill } from './guestbook.js';
import { bedHeight, rollerPitch, rollers } from './roller-bed.js';
import { dark, iron, nickel, pewter, lamp, ease } from './mechanics.js';

const tile = 24 * Math.SQRT2;
const navy = 0x234461, blue = 0x4292c0, cream = 0xf9e6b8;
export const pivot = [36, 53];
export const poses = 24;

function rim(m, outside, opening, height, thick, metal) {
	const wall = (outside - opening) / 2;
	const mid = (outside + opening) / 4;
	for (const s of [-1, 1]) {
		m.block(s * mid, 0, height, wall, outside, thick, metal);
		m.block(0, s * mid, height, opening, wall, thick, metal);
	}
}

function motion(mode, step) {
	const t = step / poses;
	const write = mode === 'write';

	const down = ease(t / 0.44) - ease((t - 0.56) / 0.44);
	const scan = ease(t / 0.3) - ease((t - 0.7) / 0.3);
	// Exchange the contents below the sill. Reads instead present the
	// existing row above the bed and set it back on its original seat.
	const drop = Math.round(write ? 35 * down : -7 * scan);
	return { t, write, scan, drop };
}

export function fileStroke(mode) {
	return Array.from({ length: mode === 'idle' ? 1 : poses + 1 }, (_, i) => motion(mode, i).drop);
}

export function sqliteMount(mode, step, reverse) {
	const { t, write, scan, drop } = motion(mode, step);
	const engaged = mode !== 'idle';
	return releaseFrame((m, count, _, scene) => {
		const first = count();
		const { block, post, box, shaft } = m;
		block(0, 0, -7, tile, tile, 7, 0x172532);
		block(0, 0, 0, 33.1, 33.1, 1.6, pewter);
		block(0, 0, 1.6, 32, 32, 1.4, dark);
		rim(m, 30.8, 22, 3, 7.6, navy);
		rim(m, 31.8, 22.4, 10.6, 1.3, nickel);
		rim(m, 29.9, 21.8, 11.9, 0.9, dark);
		// Polished guides continue under the casting when the bed lowers.
		for (const side of [-1, 1]) {
			block(side * 10.7, 0, 3, 1.3, 17.5, 9.7, iron);
			block(side * 10.05, -7.5, 3, 1.25, 1.6, 13, nickel);
		}
		for (const side of [-1, 1]) {
			block(side * 11.8, 0, 12.8, 5.4, 18, 1.2, blue);
			block(side * 9.6, 0, 14, 1.6, 18, 1, nickel);
			block(0, side * 11.8, 12.8, 29.6, 5.5, 1.2, cream);
			for (const x of [-12.2, 12.2]) post(x, side * 12.6, 14, 1.45, 0.85, iron);
		}
		const top = bedHeight * (1 - drop / 11);
		if (top > 5.8) {
			post(0, 0, 3, 4.7, top - 5.8, iron);
			block(0, 0, top - 2.8, 17.4, 17.4, 2.3, iron);
			rollers(m, -rollerPitch, 0, top, 3, 16);
			const grip = engaged ? scan : 0;
			for (const s of [-1, 1]) {
				block(s * 9.6, 0, top - 3.2, 2, 20, 3.5, nickel);
				block(0, s * 9.6, top - 3.2, 17.2, 2, 3.5, blue);
				block(s * (10.3 - grip * 2), 2.6, top + 0.3, 2, 5.5, 1.7, 0x88633f);
				block(s * (10.2 - grip * 2), 2.6, top + 2, 1.8, 5.3, 0.8, cream);
			}
		}
		// The carriage runs on a polished rod over a narrow paper margin.
		const sweep = ease((t - 0.08) / 0.72);
		const x = 8 - 16 * scan * (write ? sweep : 1 - sweep);
		const y = 20 - 4.4 * scan;
		shaft(0, -13, 16.4, 1.2, 27, nickel, true);
		for (const s of [-1, 1]) block(12 * s, -13, 14.1, 4, 5, 5, navy);
		block(x, -13, 15, 6, 5, 3.8, blue);
		post(x, -13, 18.8, 2.2, 2, nickel);
		const nib = count();
		sqliteQuill(m, 0, 0, 0.25 + (0.42 - 0.87 * sweep) * scan * (write ? 1 : -1), 0.35);
		for (let i = nib; i < count(); i++) {
			const obj = scene.children[i];
			obj.scale.setScalar(0.68);
			obj.position.multiplyScalar(0.68);
			obj.position.x += x;
			obj.position.z -= 13;
			obj.position.y += y;
		}
		// Laminate, recessed pull and a porcelain pilot window.
		block(15.7, 0, 4, 0.8, 22.6, 5.9, dark);
		for (const h of [4.9, 7.1]) box(16.1, 0, h, 0.38, 18.8, 1.25, lamp(cream));
		block(16.46, 0, 5.2, 0.72, 9.6, 4.5, blue);
		block(16.37, 0, 9.7, 1, 10, 0.67, nickel);
		block(0, 15.58, 3.8, 25.6, 0.7, 6.1, cream);
		block(0, 16.06, 4.4, 19.9, 0.48, 4.9, dark);
		box(0, 16.42, 5.1, 16.5, 0.32, 3.4, lamp(!engaged ? 0x417797 : write ? 0xffaf34 : 0x87f6db));
		for (const u of [-11.3, 11.3]) shaft(u, 16, 6.9, 0.94, 0.85, iron);
		for (let i = first; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 72, 76, ...pivot, 6).data;

}
