import { celery } from './dispatch.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';
import { clockwork } from './clockwork.js';
import { releaseFrame } from './models.js';

// Keep RabbitMQ's original pneumatic timing and Celery's cam profile. The
// campaign uses an oxide paint stripe and a parkerized green steel press.
// Refinish geometry before lighting. Preserve the worker's well clip plane.
const materials = new Map([
	[0xe88556, 0x885143],
	[0xffb787, 0xbab2a4],
	[0x994734, 0x533c39],
	[0xbc8763, 0x90867b],
	[0x98c859, 0x707f72],
	[0x709b48, 0x46583f],
	[0x466747, 0x313b35],
	[0xcbe58c, 0xa6afa2],
	[0xb48360, 0x88877e],
	[0xc28854, 0x76838a],
	[0xe0aa70, 0xa1a8a7],
	[0xbc804c, 0x637479],
	[0xffd39a, 0xb5b9ad],
	[0xf1c18a, 0x9da6a6],
	[0xffce91, 0xc6cacc],
]);
const variants = new Map();

// The full-size tool has a replaceable bronze shoe on the near edge
// of the crosshead. Its two plungers telescope into the fixed header.
function shoe({ block, box, post, shaft }, contact, down) {
	const green = 0x496446;
	for (const x of [-16.5, 16.5]) {
		block(x, 29.6, 52, 7.6, 6.8, 6.8, green);
		post(x, 30.4, 50.6, 3.55, 2.1, iron);
		post(x, 30.4, 50.3, 3.2, 1.05, nickel);
		post(x, 30.4, contact + 3, 2.16, 48.6 - contact, 0xd0d9d5);
		shaft(x, 33, 55.3, 1.7, 1.2, nickel);
		block(x, 29, contact + 2.6, 6.7, 7.6, 3.5, iron);
		shaft(x, 32.8, contact + 4.4, 1.35, 1.1, nickel);
	}
	block(0, 28.5, contact + 1.35, 27, 4.8, 4.8, 0xba783e);
	block(0, 28.5, contact + 6.15, 27, 4.3, 0.65, dark);
	block(0, 28, contact, 24.6, 6.2, 1.4, nickel);
	// A polished edge stays visible inside the shadow of the arch.
	// The contact window only lights at the bottom of the cam stroke.
	box(0, 31.1, contact + 1.55, 25, 0.9, 3.85, lamp(0xc8d7d4));
	for (const x of [-10, 10]) shaft(x, 31.59, contact + 3.55, 1.2, 0.72, iron);
	box(0, 31.6, contact + 2.1, 12, 0.58, 2.8, down === 1 ? lamp(0x75ffbb) : iron);
}

// Box in both overhanging wells. The same lips occlude the carton in
// the depth pass so the outlet can catch a falling box above the deck.
function wells({ block }) {
	for (const side of [-1, 1]) {
		for (const [x, z, width, depth] of [[40, 30.65, 21.4, 2.6], [49.9, 19.5, 2.6, 20]]) {
			block(side * x, z, 0.55, width, depth, 12.05, iron);
			block(side * x, z, 12.6, width, depth, 1.8, pewter);
		}
	}
}

// Keep the pneumatic timing and the original press cam. For the workshop,
// a slightly shorter throw fits a full-size shared carton. The proxy used
// to measure occlusion is never part of the hardware sheet.
export function dispatchFrame(name, step, reverse = false) {
	const matte = name === 'matte';
	let mount;
	const frame = releaseFrame(
		(m, count, move, scene) => {
			const first = count();
			let load;
			function crate(x, z, y) {
				const sin = 14 / 24;
				mount = [
					Math.round((x - z) / Math.SQRT2),
					Math.round((x + z) * sin / Math.SQRT2 - y * Math.sqrt(1 - sin * sin)),
				];
				if (!matte) return;
				const floor = Math.max(y, 7);
				if (y + 14.4 > floor)
					load = m.box(x, z, floor, 17.5, 17.5, y + 14.4 - floor, lamp(0xffffff));
			}
			if (name === 'celery' || matte) {
				celery({ ...m, crate }, step, { clearance: 5.1, inset: 0.4, shoe });
				wells(m);
			} else clockwork(m, name, step);
			for (const [index, mesh] of scene.children.slice(first).entries()) {
				if (matte) {
					if (mesh !== load) mesh.material = lamp(0);
					else mesh.renderOrder = reverse ? -1 : 1;
					continue;
				}
				if (name === 'celery') mesh.renderOrder = reverse ? -index : index;
				const source = mesh.material;
				const paint = materials.get(source.color.getHex());
				if (!paint) continue;
				if (!variants.has(source)) {
					const panel = source.clone();
					panel.color.setHex(paint);
					variants.set(source, panel);
				}
				mesh.material = variants.get(source);
			}
		}, 160, 160, 80, 110, 6,
	);
	return matte ? { data: frame.data, mount } : frame.data;
}
