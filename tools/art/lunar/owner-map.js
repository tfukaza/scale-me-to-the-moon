// Clockwise addresses around the migration table. The drive itself is
// the same removable pack used on the service vaults in owner-drive.js.
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { dark, iron, ivory, nickel, pewter, lamp, panel } from './mechanics.js';

const brass = 0xc98f47, orange = 0xeb7335, cyan = 0x65d9e5;
const enamel = 0x182e3d, seal = 0x08171d;

// The two readouts sit in opposite inset bezels. Their actual centres
// are baked with the same camera as the nameplates.
export function dialMounts() {
	return [projectPoint(25, -10, 15), projectPoint(-10, 25, 15)];
}

function window({ block, profile, shaft }, version) {
	const x = version ? -10 : 18;
	const z = version ? 18 : -10;
	const right = !version;
	block(version ? -9 : 14, version ? 14 : -9, 0, 13, 13, 9, iron);
	for (const [offset, w, h, depth, tint] of [
		[0, 32, 29, 3.2, enamel],
		[3.3, 31, 28, 1.4, pewter],
		[4.8, 29, 26, 1.2, nickel],
		[6.1, 28, 25, 1, seal],
	]) profile(panel(0, 0, w, h, 4), x + (right ? offset : 0), z + (right ? 0 : offset), 15, depth, tint, right);
	for (const d of [-1, 1]) {
		const u = -10 + d * 12;
		shaft(right ? 25.5 : u, right ? u : 25.5, 15 + 10 * d, 0.78, 1.2, brass, right);
	}
}

function marker({ block, post, ring, box, drum }, state) {
	const color = state === 1 ? orange : cyan;
	const raised = state === 1;
	const grip = state === 2;
	post(0, 0, 0, 8.4, 2, dark);
	post(0, 0, 2, 7.6, 1.9, pewter);
	post(0, 0, 3.9, 6.8, 2, iron);
	if (raised) {
		post(0, 0, 5.9, 5.6, 14.1, color);
		for (const y of [6.3, 12, 18]) ring(0, 0, y, 5.7, 0.85, y === 12 ? brass : dark);
		for (const d of [-1, 1]) {
			block(d * 5.2, 0, 6, 2.3, 3, 15, ivory);
			box(0, d * 5.5, 7, 3.4, 1, 9, lamp(0xffb152));
		}
	}
	const y = raised ? 20 : 5.9;
	post(0, 0, y, 7, 1.6, iron);
	post(0, 0, y + 1.6, 6.5, 2, color);
	ring(0, 0, y + 3.6, 5.2, 0.86, ivory);
	drum(0, 0, y + 3.6, 4.8, 1, lamp(raised ? 0xffab41 : 0x66e0e5));
	// A folded orange latch shares the inactive endpoint. The two
	// finger grips on a deployed lever remain clear of the rail stops.
	if (grip || raised) {
		for (const d of [-1, 1]) {
			block(d * 7, 0, y - 0.2, 3.8, 8, 4, dark);
			box(d * 7, 0, y + 3.8, 3.8, 8, 2.5, lamp(0xff9b35));
		}
	}
}

function collar({ post, ring, box }, tone) {
	post(0, 0, 0, 19, 1.4, dark);
	ring(0, 0, 1.7, 17.3, 1.5, tone ? brass : pewter);
	for (let i = 0; i < 8; i++) {
		const angle = Math.PI * i / 4;
		box(17.5 * Math.sin(angle), 17.5 * Math.cos(angle), 1.7, 7, 3.3, 2.4,
			lamp(tone === 2 ? 0x72ffcd : tone ? 0xffca52 : 0x406170)).rotation.y = angle;
	}
}

// Cast directional teeth into each rail, in the four shop-axis directions.
function tooth({ strut }, direction) {
	const radians = Math.PI / 2 * direction;
	function at(u, v, h) {
		return [u * Math.cos(radians) - v * Math.sin(radians), u * Math.sin(radians) + v * Math.cos(radians), h];
	}
	for (const [y, r, color] of [[1, 2.6, dark], [2.4, 1.7, ivory]]) {
		for (const d of [-1, 1]) strut(at(-3, d * 5, y), at(3 + d * 0.08, d * 0.4, y + d * 0.05), r, color);
	}
}

function latch({ post, drum }) {
	post(0, 0, 0, 3.8, 2.1, iron);
	post(0, 0, 2.1, 3.4, 0.8, nickel);
	drum(0, 0, 2.9, 2.2, 0.6, lamp(0xffedc6));
}

// A queue holds the stock spindle's sprung tab up. A high-contrast
// jacket on that same tab clears the moving head and the two bezels.
function queueFlag({ block, box }) {
	block(-10, 6, 23, 12, 8, 9, dark);
	for (const y of [23.5, 28.5]) {
		box(-10, 6, y, 12.8, 8.6, 2.7, lamp(0xffac33));
	}
	box(-10, 6, 32, 9, 5, 0.7, lamp(0xffdd93));
}

export function mapFrame(kind, n, reverse = false) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		if (kind === 'dial') window(m, n === 1);
		else if (kind === 'collar') collar(m, n);
		else if (kind === 'marker') marker(m, n);
		else if (kind === 'queue') queueFlag(m);
		else if (kind === 'tooth') tooth(m, n);
		else latch(m);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
