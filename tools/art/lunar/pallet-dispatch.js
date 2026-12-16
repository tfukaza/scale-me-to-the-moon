import { celery } from './dispatch.js';
import { lamp } from './mechanics.js';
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
			if (name === 'celery' || matte) celery({ ...m, crate }, step, { clearance: 5.1 });
			else clockwork(m, name, step);
			for (const mesh of scene.children.slice(first)) {
				if (matte) {
					if (mesh !== load) mesh.material = lamp(0);
					else mesh.renderOrder = reverse ? -1 : 1;
					continue;
				}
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
