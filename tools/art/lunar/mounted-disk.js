// A recorder fits the same one-tile twist lock as a service blade. Its
// spindle can live inside the Pod or in an independently powered cradle.
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, ivory, lamp, tau } from './mechanics.js';

const blue = 0x295b83, sea = 0x26615f, slot = 0x091628, copper = 0xb06236;
const gold = 0xffba50, mint = 0x8dfae0, orange = 0xff8848, ice = 0x99cdff;

// Read the top band even if a cabinet in front hides the lower collar.
// The gold magnetic pack only appears after the engine commits a row.
function spindle({ post, box, block }, x, z, y, r, loaded, active, phase) {
	const scale = r / 10;
	post(x, z, y, r, 1.6, iron);
	post(x, z, y + 1.6, r * .96, 1, nickel);
	post(x, z, y + 2.6, r * .90, .8, slot);
	let top = y + 3.4;
	if (loaded) {
		for (let i = 0; i < (scale > 1 ? 3 : 1); i++) {
			post(x, z, top, r * .8, 1.75 * scale, copper);
			post(x, z, top + 1.75 * scale, r * .9, 1.45, lamp(gold));
			top += 1.75 * scale + 1.45;
		}
		post(x, z, top, r * .72, .8, copper);
		top += .8;
	}
	const a = active ? phase * tau * .81 : 0;
	for (let i = 0; i < 3; i++) {
		const theta = i * tau / 3 + a;
		box(x + r * .55 * Math.cos(theta), z + r * .55 * Math.sin(theta), top,
			r * .46, r * .17, 1.25, active ? lamp(ivory) : loaded ? ivory : pewter).rotation.y = -theta;
	}
	post(x, z, top, r * .29, 2.2, nickel);
	post(x, z, top + 2.2, r * .17, 1.5, active ? lamp(ice) : iron);
	// A sled on parallel guides traverses the platter on real admissions.
	const t = active ? Math.sin(phase * Math.PI) ** 2 : 0;
	const slide = x + r * (.97 - .74 * t);
	const h = y + 4 + scale * 6.6;
	block(x + r * .97, z, y + 1, r * .24, r * .52, h - y - 1.3, pewter);
	block(x + r * .97, z, h - .25, r * .32, r * .62, 2.8, blue);
	block((slide + x + r) * .5, z, h + 2.55, x + r - slide + r * .24, r * .24, 1.4, nickel);
	block(slide, z, h + 3.95, r * .34, r * .38, 2.6, active ? lamp(mint) : ivory);
}

function cradle(m, mode, loaded, step) {
	const { block, post, plate } = m;
	const active = mode === 'read' || mode === 'write';
	const vacant = mode === 'vacant', loose = mode === 'detached';
	const indicator = lamp(loose ? orange : active ? ice : mint);
	plate(66, 0, dark, 4);
	plate(65, 4, pewter, 2);
	plate(63, 6, iron, 7);
	plate(66, 13, nickel, 1.4);
	plate(64, 14.4, slot, 1.5);
	for (const s of [-1,1]) {
		for (const t of [-1,1]) {
			post(s * 25, t * 25, 15.9, 4.2, 2.6, pewter);
			post(s * 25, t * 25, 18.5, 2.5, 1.5, nickel);
		}
		block(0, s * 18, 15.9, 49, 3.6, 3.3, pewter);
	}
	if (vacant) {
		for (const s of [-1, 1]) block(s * 18, 0, 16, 3, 25, 1.2, iron);
		for (const [u, v] of [[18, 5], [5, 18]]) block(0, 0, u === 18 ? 16 : 16.1, u, v, 1.6, ivory);
		return;
	}
	plate(53, 16, blue, 5.8);
	plate(54, 21.8, nickel, 1.6);
	plate(52, 23.4, sea, 15.2);
	for (let i = -17; i <= 4; i += 5) {
		block(26.3, i, 25, 1.8, 2.8, 11.5, iron);
		block(i, 26.3, 25, 2.8, 1.8, 11.5, dark);
	}
	block(15, 26.3, 25, 12, 2.8, 11, dark);
	block(15, 27.9, 27.1, 8.5, 1.8, 6.2, indicator);
	plate(55, 38.6, ivory, 2.2);
	plate(52, 40.8, iron, 1.2);
	for (const side of [-1,1]) {
		const gap = side * (loose ? 25.5 : 22);
		block(0, gap, 42, 18, 4.6, loose ? 8 : 3, loose ? copper : blue);
		block(0, gap, loose ? 50 : 45, 13, 3.9, 1.6, indicator);
	}
	spindle(m, 0, 0, 42, 19, loaded, active, step / 7);
}

function chassis({ block }, cold) {
	block(0, 0, 16, 29, 29, 3, dark);
	block(0, 0, 19, 27, 27, 6, cold ? iron : blue);
	block(0, 0, 25, 28, 28, 1.5, nickel);
	block(0, 0, 26.5, 27, 27, 1.5, slot);
	for (const s of [-1, 1]) {
		block(s * 8, 14, 20, 6, 2, 4, dark);
		block(s * 8, 15, 21, 4.5, 1.4, 2, lamp(cold ? orange : mint));
	}
}

// Two ceramic processing dies on a common nickel carrier. Each rises
// independently from its pin socket, leaving the single spindle next door.
function processor(m, mode, _, step) {
	const { block } = m;
	const cold = mode === 'start';
	chassis(m, cold);
	block(0, 0, 28, 25, 25, 2.1, sea);
	for (const side of [-1, 1]) {
		const x = 6.2 * side, z = -x;
		const phase = side < 0 ? step % 5 : Math.floor(step / 5);
		const lift = [0, 3, 7, 6, 2][phase];
		// Guide sleeve, piston, pin contacts and the two-tone package.
		block(x, z, 30.1, 12, 12, 2, nickel);
		block(x, z, 32.1, 10.8, 10.8, 2, slot);
		block(x, z, 34.1, 7, 7, lift + 1, pewter);
		for (const p of [-3.3, 0, 3.3]) {
			block(x + p, z + 4.9, 33.6, 1.65, 2.3, lift + 2, copper);
			block(x + 4.9, z + p, 33.6, 2.3, 1.65, lift + 2, copper);
		}
		block(x, z, 35.1 + lift, 10.5, 10.5, 2.5, cold ? pewter : ivory);
		block(x, z, 37.6 + lift, 7.4, 7.4, 1.4, blue);
		block(x, z, 39 + lift, 5.6, 5.6, 1.7, phase ? lamp(mint) : slot);
		// A low ribbed radiator leaves both raised heads visible.
		for (let i = 0; i < 3; i++)
			block(x, x + (i - 1) * 3.7, 30.1, 9.6, 2.2, 3.6, i === 1 && cold ? lamp(orange) : pewter);
	}
}

function blade(m, mode, loaded, step) {
	const active = mode === 'read' || mode === 'write';
	const start = mode === 'start', remote = mode === 'port' || mode === 'portStart' || mode === 'portLive';
	const { block, post } = m;
	const cold = start || mode === 'portStart';
	chassis(m, cold);
	if (remote) {
		// An empty split coupling replaces the disk. The jaws close
		// around a data contact while the Pod uses a mounted device.
		const gap = mode === 'portLive' ? 7.5 - Math.sin(step / 7 * Math.PI) * 3.5 : 9;
		post(0,0,28,6,2.5,iron);
		post(0,0,30.5,4,3,mode === 'portLive' ? lamp(ice) : nickel);
		for (const s of [-1,1]) {
			block(s * gap,0,28,6,17,8,sea);
			block(s * gap,0,36,5,16,1.5,lamp(cold ? orange : mint));
		}
	} else spindle(m, 0, 0, 28, 10.5, loaded, active, step / 7);
	if (cold) {
		block(0, -12, 28, 19, 5, 9, copper);
		block(0, -12, 37, 16, 4.2, 1.6, lamp(gold));
	}
}

export function mountedDisk(kind, mode, loaded, step, reverse) {
	return releaseFrame((m, count, _, scene) => {
		const start = count();
		(kind === 'bay' ? cradle : kind === 'cpu' ? processor : blade)(m, mode, loaded, step);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 104, 112, 52, 80, 6).data;
}
