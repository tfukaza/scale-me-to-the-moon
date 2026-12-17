// A single local worker on the compact Node.js service deck. Machines
// use their full-size jigs, resized in the foundry before illumination.
import { atAxis, rollerSteel } from './pallet-cutaway.js';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { storage } from './storage.js';
import { celery } from './dispatch.js';
import { sqlite } from './guestbook.js';
import { finish } from './clockwork.js';
import { iron, nickel, pewter, dark, lamp } from './mechanics.js';

const ink = 0x15212a, green = 0x2d5649, enamel = 0x487860, alloy = 0xb7c5be;
const socket = 12 * Math.SQRT2;

// Two mirror-image transfer galleries replace the deck's side louvres.
// Each well, roller and guide shoe is inside the four-tile sill. One
// channel climbs to the spindle, the other carries the finished packet out.
const rail = -24 * Math.SQRT2;
function galleries(m) {
	for (const mirror of [true, false]) {
		const { box, shaft, post, bar } = atAxis(m, mirror);
		box(22, rail, 12.55, 82, 34, 1.2, ink);
		box(23, rail, 13.75, 79, 31, 1.15, 0x26343b);
		for (let n = 0; n < 5; n++)
			shaft(14 + n * 5.6, rail, 15.95, 1.95, 22, rollerSteel(n));
		for (const u of [0, 36 * Math.SQRT2]) {
			box(u, rail, 14.91, 22, 23, 1.8, pewter);
			box(u, rail, 16.71, 20, 21, 0.6, ink);
			for (const d of [-1, 1]) shaft(u + d * 8.2, rail, 17.6, 1.2, 19, iron);
			const direction = mirror ? -1 : 1;
			for (const d of [-1, 1])
				bar([u - direction * 3, rail + d * 5, 17.9], [u + direction * 2, rail, 17.9], 1.2, alloy);
		}
		for (const sign of [-1, 1]) {
			const side = rail + sign * 13.4;
			box(23, side, 15, 78, 4.4, 4, iron);
			box(23, side, 19, 78, 3.4, 1.4, alloy);
			for (const u of [-8, 12, 39, 59]) {
				box(u, side, 19.3, 5.2, 4.3, 2, enamel);
				post(u, side, 21.3, 1.15, 0.9, nickel);
			}
		}
	}
}

// Drop a mechanical stop into the inlet travel. Its pale crossbar and
// amber end caps remain lifted while a real request waits for a CPU.
function brake(m, step) {
	const { box, post } = atAxis(m, true);
	for (const d of [-13.6, 13.6]) {
		post(36, rail + d, 20.5, 2.4, 2 + step * 2, iron);
		post(36, rail + d, 22.5 + step * 2, 2, 2, step ? lamp(0xffb55a) : pewter);
	}
	if (step) {
		box(36, rail, 18.1 + step * 2, 3, 25.7, 3.5, ink);
		for (let i = -2; i <= 2; i++) box(36, rail + i * 4.9, 21.6 + step * 2, 3.2, 4.4, 1.4,
			i % 2 ? iron : lamp(0xffce87));
	}
}

function chassis(m, vacant) {
	// The launch grid advances 24 across and 14 down per side. Keep all
	// locks and plates inboard of this four-tile, square-cornered sill.
	const width = 96 * Math.SQRT2;
	m.block(0, 0, 0, width, width, 2, ink);
	for (const [w, y, h, c] of [
		[133, 2, 1.5, pewter], [130, 3.5, 6, green],
		[134, 9.5, 1, ink], [132, 10.5, 1.4, alloy], [128, 11.9, 0.6, iron],
	]) m.plate(w, y, finish(c), h);
	for (const reverse of [false, true]) {
		const wall = (u, v, h, w, d, t, color) => reverse
			? m.block(v, u, h, d, w, t, color)
			: m.block(u, v, h, w, d, t, color);
		for (const x of [-45, -15, 15, 45]) {
			wall(x, 65.4, 4, 28, 1, 5, enamel);
			for (const offset of [-11, 11]) wall(x + offset, 66, 6, 1.6, 0.7, 1.5, alloy);
			if (Math.abs(x) === 15) {
				wall(x, 66.1, 4, 18, 1, 4.5, ink);
				for (let k = -2; k <= 2; k++) wall(x + k * 3.6, 66.72, 4, 1.4, 1, 4.5, pewter);
			}
			// Bolt the service panels around the single recessed socket.
			for (const z of [-57, 57]) {
				const end = Math.abs(x) === 45;
				const center = end ? Math.sign(x) * 41 : x;
				const w = end ? 20 : 27;
				wall(center, z, 12.45, w, 10, 1.05, ink);
				wall(center, z, 13.5, w - 1, 7.7, 0.8, end ? 0x627570 : enamel);
				for (const sign of [-1, 1]) {
					const pin = center + sign * (w / 2 - 3.5);
					wall(pin, z, 14.3, 3, 3, 0.55, iron);
					wall(pin, z, 14.85, 1.5, 1.5, 0.3, nickel);
				}
			}
		}
		for (const corner of [-60, -30, 0, 30, 60]) {
			wall(corner, 66, 2.1, 4, 2, 8.3, iron);
			wall(corner, 67, 3.1, 2, 1, 6.8, pewter);
		}
	}
	galleries(m);
	// The standard JS head sits eight pixels left of center. Its coupler
	// and the raised sill are part of the chassis, even without a module.
	const hub = [-36 - 4 * Math.SQRT2, -36 + 4 * Math.SQRT2];
	for (const [h, r, t, color] of [
		[12.5, 21, 3.5, iron], [16, 20, 6, green], [22, 20.5, 1.4, pewter],
		[23.4, 21, 6, ink], [29.4, 22, 1.1, alloy],
	]) m.hex(...hub, h, r, t, color).rotation.y = Math.PI / 4;
	// Recessed indexed socket. Keep the aperture dark under an appliance.
	const square = (h, w, t, c) => m.block(socket, socket, h, w, w, t, c);
	square(12.5, 65, 1.5, ink);
	square(14, 63, 1.2, pewter);
	square(15.2, 60, 0.8, ink);
	if (!vacant) return;
	square(16, 54, 0.4, 0x263737);
	for (const k of [-1, 1]) {
		m.block(socket + 22 * k, socket, 16.4, 6, 43, 0.5, ink);
		for (let j = -3; j <= 3; j++) m.block(socket + 22 * k, socket + 5 * j, 16.9, 4, 2.6, 0.6, nickel);
		m.block(socket, socket + 25 * k, 16.4, 20, 3, 1, enamel);
	}
	m.block(socket, socket, 16.4, 6, 31, 1, nickel).rotation.y = Math.PI / 4;
	m.block(socket, socket, 17.4, 20, 7, 0.5, nickel).rotation.y = Math.PI / 4;
}

const paint = new Map([
	[0x98c859, 0x80a06c], [0x709b48, 0x4e744d], [0xcbe58c, 0xe1e5cc],
	[0xe87b37, 0xb86344], [0x70b980, 0x85cda7],
]);
const materials = new Map();
function refinish(mesh) {
	const source = mesh.material;
	const color = paint.get(source.color.getHex());
	if (color === undefined) return;
	if (!materials.has(source)) {
		const coated = source.clone();
		coated.color.setHex(color);
		materials.set(source, coated);
	}
	mesh.material = materials.get(source);
}

function ledger(m, phase) {
	// SQLite's pen is a narrow sidecar. Mount the two paper spools in a
	// wider blue steel cassette that latches into the same host socket.
	const blue = 0x346e95;
	for (const [w, y, h, c] of [[56, 0, 1.5, iron], [55, 1.5, 2, blue], [54, 3.5, 1.5, pewter]])
		m.plate(w, y, finish(c), h);
	for (const s of [-1, 1]) {
		m.block(s * 18, 0, 5, 12, 45, 7.5, blue);
		m.block(s * 18, 0, 12.5, 13, 46, 1.5, nickel);
		m.block(s * 18, 0, 14, 11, 44, 1.5, iron);
		for (let z = -16; z <= 16; z += 4) m.block(s * 18, z, 15.5, 9, 2, 1, pewter);
		m.block(s * 18, 23, 7, 7, 1.5, 3, dark);
	}
	sqlite({
		...m,
		// Inset the embossed vane on its darker blank. The pale sheet's
		// bevel otherwise shares an edge with the lower sheet.
		profile(shape, x, z, y, depth, c, side) {
			const vane = m.profile(shape, x, z, y, depth, c, side);
			if (c === 0x93ddf1) {
				vane.scale.set(0.92, 0.92, 1);
				vane.position.y += 1.1;
				vane.position.z -= 0.65;
			}
			return vane;
		},
		block(x, z, y, w, d, h, c) {
			return m.block(x, z, y, w === 3.4 ? 3.65 : w, d, h, c);
		},
		tube(points, radius, c) {
			const rib = c === 0x4193bf ? points.map(([x, z, y]) => [x + 0.23, z, y]) : points;
			return m.tube(rib, radius, c);
		},
	}, phase / 2, false);
}

function press(m, phase, crate) {
	// Extend the lower steel skid to carry the two projecting lifts.
	m.plate(79, 2, finish(ink), 2);
	m.plate(78, 4, finish(pewter), 1.75);
	// The cam's wells overhang this smaller skid. Box in their open sides
	// so the slip drops behind solid steel, even on the last falling pose.
	for (const side of [-1, 1]) {
		for (const [x, z, w, d] of [[40, 30.6, 21.6, 2], [50, 19.6, 2, 20]]) {
			m.block(side * x, z, 0.5, w, d, 14.5, iron);
			m.block(side * x, z, 15, w, d, 1.3, pewter);
		}
	}
	// The 7.85-unit courier case must clear the lowered die at 0.72 scale.
	celery({
		...m,
		crate,
		profile(shape, x, z, y, depth, c, side) {
			const cheek = m.profile(shape, x, z, y, depth, c, side);
			if (c === 0x98c859) {
				cheek.scale.set(0.986, 0.986, 1);
				cheek.position.y += 0.47;
			}
			return cheek;
		},
		// Leave an exposed dark cap on the three chrome rods.
		post(x, z, y, r, h, c) {
			if (r === 2.45) return m.post(x, z, y, r, h - 0.25, nickel);
			if (r === 2.7) return m.post(x, z, y, r, Math.max(0.1, h - 0.6), c);
			return m.post(x, z, y, r, h, c);
		},
	}, phase, { clearance: 2.5 });
}

function media(m, id, phase) {
	storage(m, id, {
		phase: phase / 24, state: phase ? 'working' : 'idle', idle: 0, shake: 0,
		stroke: Math.sin(phase * Math.PI / 24) ** 2,
	});
	if (id === 'ffmpeg') {
		// A lit perforation tracks the film crossing the optical gate.
		m.block(0, 28, 13, 43, 1.8, 3.8, ink);
		for (let i = 0; i < 8; i++)
			m.box(-18 + i * 5, 29.1, 14, 3.3, 0.8, 2.1,
				phase && Math.floor((phase - 1) / 3) === i ? lamp(0xb6ffe4) : pewter);
	}
}

export function localFrame(id, phase, icon, reverse, matte = false) {
	const deck = id === 'deck' || id === 'empty' || id === 'brake';
	let mount, proxy;
	const frame = releaseFrame((m, count, move, scene) => {
		const start = count();
		const scale = deck ? 1 : (icon ? 0.43 : 1) *
			(id === 'celery' ? 0.72 : id === 'sqlite' ? 1.02 : 0.87);
		if (id === 'brake') brake(m, phase);
		else if (deck) chassis(m, id === 'empty');
		else if (id === 'sqlite') ledger(m, phase);
		else if (id === 'celery') press(m, phase, (x, z, y, kind, size, tip, floor) => {
			// The shared cam owns the trajectory. Only the depth pass gets
			// a stand-in for the independent, native-size request slip.
			if (!matte) return;
			mount = projectPoint(x * scale, z * scale, y * scale);
			const base = Math.max(floor, y);
			proxy = m.box(x, z, base, 13 / scale, 13 / scale, y + 8 / scale - base, lamp(0xffffff));
		});
		else media(m, id, phase);
		for (let i = start; i < count(); i++) {
			const mesh = scene.children[i];
			mesh.renderOrder = reverse ? count() - i : i;
			if (deck) continue;
			if (mesh.userData.tape) {
				const band = lamp(phase <= 12 ? 0xe4ecda : 0x7fffe5).clone();
				band.clippingPlanes = mesh.material.clippingPlanes;
				mesh.material = band;
			}
			refinish(mesh);
			mesh.position.multiplyScalar(scale);
			mesh.scale.multiplyScalar(scale);
			if (matte) {
				if (mesh !== proxy) mesh.material = lamp(0);
				continue;
			}
			if (mesh.material.clippingPlanes)
				mesh.material.clippingPlanes[0].constant = -7 * scale;
		}
	}, icon ? 48 : deck ? 208 : 160, icon ? 40 : deck ? 192 : 176,
		icon ? 24 : deck ? 104 : 80, icon ? 29 : 122, 6);
	return matte ? { mount, data: frame.data } : frame.data;
}
