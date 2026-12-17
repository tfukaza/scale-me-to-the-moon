// Launch catalog. All three engines mate at the same payload flange.
// Local X runs horizontally across the open case, +Z points at the viewer.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, nickel, iron, lamp } from './mechanics.js';
import { finish } from './clockwork.js';

const tilt = Math.asin(14 / 24);
const flange = 17.6;
const travel = [10, 9, 6, 3, 1, 0];
const up = new T.Vector3(0, 1, 0);

// Reference cards sit on the same tray as a loose nose cone. The enamel
// pips face the operator and remain bright against the recessed channel.
function link(m, pips) {
	const plate = (x, y, width, height, depth, forward, material) => {
		const tile = m.box(x, 0, 5 + y - height / 2, width, depth, height, material);
		tile.rotation.set(-tilt, Math.PI / 4, 0, 'YXZ');
		tile.position.applyAxisAngle(up, Math.PI / 4);
		tile.translateZ(forward);
	};
	plate(0, 0, 14, 10, 2, 0, nickel);
	plate(0, 0, 12, 7, 0.6, 1.2, dark);
	for (let i = 0; i < pips; i++) plate(4 * i - 2 * (pips - 1), 0, 2.5, 4, 0.45, 1.65, lamp(0x7cfcff));
}

function launcher(m, style, index, frame) {
	if (style === 'link') return link(m, index + 1);
	if (style === 'key') return link(m, 0);
	const ghost = style === 'ghost';
	const engine = index % 3;
	const ivory = 0xfff8df;
	const accent = [0x37a99a, 0xb5a0db, 0xd94638][engine];
	const payload = 0xf4f4f4;
	const face = Math.PI / 4;
	const hull = 4.1;
	const color = (paint, shade = 0x43586b) => (ghost ? lamp(shade) : finish(paint));

	// Turn the entire stack about its centerline. Short sectors give the
	// sunward side of the curved enamel a clean specular strip at deck scale.
	function tube(x, base, r, h, top, material, start = -Math.PI, sweep = 2 * Math.PI) {
		const geo = new T.CylinderGeometry(top, r, h, 32, 1, sweep < 2 * Math.PI, start, sweep);
		const mesh = m.part(geo, x, 0, base + h / 2, material);
		mesh.position.applyAxisAngle(up, face);
		mesh.rotation.y = face;
		return mesh;
	}
	function band(x, y, radius, h, paint, shade = 0x71858a) {
		tube(x, y, radius, h, radius, ghost ? lamp(shade) : lamp(paint));
	}
	function bell(x, radius, base = 1.3) {
		// The flared skirt and bright rolled edge stay visible below the
		// turbines, even when the fairing covers the top of the engine.
		tube(x, base + 0.9, radius, 3.9, radius * 0.46, color(iron, 0x213140));
		tube(x, base + 0.9, radius + 0.08, 3.9, radius * 0.46 + 0.08, color(nickel), -1.1, 0.87);
		band(x, base, radius, 1.35, 0xdce6dc);
		band(x, base + 4.7, radius * 0.61, 1.6, dark, 0x192734);
	}
	if (style !== 'cone') {
		band(0, 6.5, hull, 1.4, dark, 0x213140);
		tube(0, 7.9, hull, 9.7, hull, color(ivory));
		band(0, 8, hull + 0.05, 2.2, accent);
		band(0, 16.4, hull + 0.05, 1.2, 0xe5eddc);
		if (!ghost) tube(0, 10.2, hull + 0.03, 6.2, hull + 0.03, lamp(ivory), -1.13, 1.2);
		// Dark inspection port in a turned socket with a recessed glass face.
		function port(dx, height, z, size, material) {
			const disc = m.part(new T.CylinderGeometry(size, size, 0.65, 24), dx, z, height, material);
			disc.position.applyAxisAngle(up, face);
			disc.rotation.set(Math.PI / 2 - tilt, face, 0, 'YXZ');
		}
		if (!ghost) {
			port(0, 13.55, hull, 2.4, lamp(0x16232e));
			port(0, 14.1, hull + 0.76, 1.48, lamp(0x21639b));
			port(-0.56, 14.95, hull + 1.18, 0.84, lamp(0xbcedf8));
		}
		if (engine === 0) {
			bell(0, 3.05);
			for (const side of [-1, 1]) {
				const shape = new T.Shape();
				shape.moveTo(side * 3.1, 7.2);
				shape.lineTo(side * 7.8, 1.05);
				shape.lineTo(side * 7.8, 7.8);
				shape.lineTo(side * 3.1, 15.7);
				shape.closePath();
				const geo = new T.ExtrudeGeometry(shape, {
					depth: 2.5, bevelThickness: 0.45, bevelSize: 0.36, bevelSegments: 1,
				});
				const fin = m.part(geo, 0, -1.25, 0, color(accent));
				if (!ghost) fin.material = [lamp(side < 0 ? accent : 0x248c8d), color(0x9bfff2)];
				fin.position.applyAxisAngle(up, face);
				fin.rotation.y = face;
			}
		} else if (engine === 1) {
			for (const side of [-1, 1]) {
				const x = side * 4.95;
				bell(x, 2.75);
				band(x, 6.3, 2.8, 1.3, dark, 0x213140);
				tube(x, 7.6, 2.5, 5.35, 2.5, ghost ? color(accent) : lamp(0x895d90));
				tube(x, 12.95, 2.5, 5.45, 0.3, color(0xd8b8f5));
				if (!ghost) tube(x, 7.6, 2.56, 5.35, 2.56, lamp(accent), -1.2, 1.3);
				band(x, 7.9, 2.54, 1.15, 0xd4c3e9);
			}
		} else {
			bell(0, 2.7);
			for (const side of [-1, 1]) {
				const x = side * 5.9;
				bell(x, 2);
				tube(x, 6.5, 2.1, 10.1, 2.1, color(ivory));
				if (!ghost) tube(x, 8, 2.14, 8.6, 2.14, lamp(ivory), -1.2, 1.08);
				tube(x, 16.6, 2.1, 4.1, 0.24, ghost ? color(accent) : lamp(accent));
				if (!ghost) tube(x, 7.8, 2.18, 8.8, 2.18, lamp(iron), -side * 1.03 - 0.38, 0.76);
				band(x, 6.4, 2.16, 1.6, 0x485868, 0x213140);
			}
		}
	}
	if (style !== 'engine') {
		const y = style === 'cone' ? 1 : flange + travel[frame] / Math.cos(tilt);
		band(0, y, hull + 0.08, 2.75, 0xd9ded3);
		const profile = [[2.75, 4.15], [4, 4.05], [7.2, 3.2], [10.8, 1.67], [13.55, 0.16]];
		for (let i = 1; i < profile.length; i++) {
			const [base, r] = profile[i - 1], [end, top] = profile[i];
			tube(0, y + base, r, end - base, top, color(payload)).userData.cone = true;
			if (!ghost && i < 4)
				tube(0, y + base, r + 0.04, end - base, top + 0.04, lamp(0xffedd7), -0.86, 0.31);
		}
	}
}

// The material ID pass uses the real depth test. The nickel collar,
// specular stripe, bell skirts and engine shells are never part of the paint.
export function modelFrame(style, index, frame, mask = false) {
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			launcher(m, style, index, frame);
			if (mask)
				for (const mesh of scene.children.slice(start))
					mesh.material = lamp(mesh.userData.cone ? 0xffffff : 0x000000);
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}
