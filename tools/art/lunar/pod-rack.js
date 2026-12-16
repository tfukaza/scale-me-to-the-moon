// Half-tile pitch along the blade bank and one tile between its rows.
// The top of the host's original twist-lock is the common mounting point.
import { releaseFrame } from './models.js';
import { iron, pewter, dark, nickel, lamp } from './mechanics.js';
const paint = 0x38679d;
const green = 0x357467;
const signal = 0x94ffe1;

function chassis({ block, box, post }, wide) {
	const a = wide ? 46 : 34;
	block(0, 0, 3, 55, 55, 6, dark);
	block(0, 0, 9, a * 2, 70, 3, iron);
	block(0, 0, 12, a * 2, 70, 3, pewter);
	block(0, 0, 15, a * 2 - 2, 68, 1, dark);
	for (const s of [-1, 1]) {
		block(s * (a - 1), 0, 15, 2.2, 68, 2, nickel);
		block(0, s * 34, 15, a * 2 - 5, 2.1, 2, nickel);
		for (const t of [-1, 1]) post(s * (a - 3), t * 31, 16, 1.65, 1.75, iron);
	}
	for (let i = -2; i <= 2; i++) {
		box(i * 11, 35.4, 10.5, 7, 1, 2, paint);
		box(a + 0.4, i * 11, 10.5, 1, 7, 2, paint);
	}
}

function unit({ block, post, box }, type, step) {
	block(0, 0, 16, 16.6, 29, 1.6, iron);
	block(0, 0, 17.6, 14, 26, 1.3, dark);
	if (type === 'empty') {
		for (const z of [-9, 9]) block(0, z, 19, 11, 2, 1, pewter);
		for (const x of [-4, 0, 4]) block(x, 0, 19, 1.6, 11, 0.6, iron);
		return;
	}
	const head = type !== 'support';
	const busy = step > 0;
	const starting = type === 'boot';
	const y = starting ? 20 : 24;
	block(0, 0, 18.9, 15.5, 27, y - 18.9, head ? green : paint);
	block(0, 0, y, 15.6, 27, 1.4, nickel);
	block(0, 0, y + 1.4, 14, 25, 1, iron);
	for (const z of [-10, 10]) {
		block(0, z, y + 2.4, 12, 3.2, 2.2, head ? green : paint);
		box(0, z, y + 4.6, 9, 2.2, 0.7, starting ? lamp(0xe4af6a) : busy ? lamp(signal) : nickel);
	}
	// One distributor per Pod. Additional units share its stroke.
	const rise = step ? 1 + (step - 1) * 0.9 : 0;
	if (head) {
		post(0, 0, y + 2.4, 6.6, 2, dark);
		post(0, 0, y + 4.4, 4.8, 2 + rise, pewter);
		post(0, 0, y + 6.4 + rise, 6.6, 2.4, green);
		post(0, 0, y + 8.8 + rise, 5.3, 1.3, busy ? lamp(signal) : nickel);
		post(0, 0, y + 10.1 + rise, 2.3, 0.8, dark);
	} else {
		for (const z of [-5, 0, 5]) {
			block(0, z, y + 2.4, 10, 3.2, 2 + rise * 0.45, paint);
			block(0, z, y + 4.4 + rise * 0.45, 10, 3.2, 1, busy ? lamp(0x83d9e7) : pewter);
		}
	}
}

export function rack(type, pose, reverse) {
	return releaseFrame((m, count, _move, scene) => {
		const start = count();
		if (type === 'base') chassis(m, pose);
		else unit(m, type, pose);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
