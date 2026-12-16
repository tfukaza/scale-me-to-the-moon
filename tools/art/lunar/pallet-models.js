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
function link(m, index) {
	const plate = (x, y, width, height, depth, forward, material) => {
		const tile = m.box(x, 0, 5 + y - height / 2, width, depth, height, material);
		tile.rotation.set(-tilt, Math.PI / 4, 0, 'YXZ');
		tile.position.applyAxisAngle(up, Math.PI / 4);
		tile.translateZ(forward);
	};
	plate(0, 0, 14, 10, 2, 0, nickel);
	plate(0, 0, 12, 7, 0.6, 1.2, dark);
	for (let i = 0; i <= index; i++) plate(4 * i - 2 * index, 0, 2.5, 4, 0.45, 1.65, lamp(0x7cfcff));
}

function launcher(m, style, index, frame) {
	if (style === 'link') return link(m, index);
	const ghost = style === 'ghost';
	const engine = index % 3;
	const shell = [0x54e699, 0xb574ef, 0xfff4dc][engine];
	const payload = 0xf4f4f4;
	const color = (paint, shade = 0x43586b) => (ghost ? lamp(shade) : finish(paint));
	function lathe(x, y, radius, h, top, paint, shade) {
		const mesh = m.part(new T.CylinderGeometry(top, radius, h, 24), x, 0, y + h / 2, color(paint, shade));
		mesh.userData.cone = paint === payload;
		mesh.position.applyAxisAngle(up, Math.PI / 4);
	}
	function bell(x, radius) {
		lathe(x, 1, radius, 1.3, radius, nickel, 0x71858a);
		lathe(x, 2.3, radius, 3, radius * 0.63, iron, 0x213140);
		lathe(x, 5.3, radius * 0.63, 1.7, radius * 0.63, dark, 0x192734);
	}
	if (style !== 'cone') {
		lathe(0, 6.5, 4.6, 1.3, 4.6, dark, 0x213140);
		lathe(0, 7.8, 4.6, 8.5, 4.6, shell);
		lathe(0, 16.3, 4.6, 1.3, 4.6, nickel, 0x71858a);
		if (engine === 0) {
			// Single large bell with two swept landing fins.
			bell(0, 3.5);
			if (!ghost) m.drum(0, 0, 9.5, 4.67, 1.4, lamp(0x45d788));
			for (const side of [-1, 1]) {
				const shape = new T.Shape();
				shape.moveTo(side * 3, 6.5);
				shape.lineTo(side * 7.3, 2.5);
				shape.lineTo(side * 7.3, 7.5);
				shape.lineTo(side * 3, 15.5);
				shape.closePath();
				const geo = new T.ExtrudeGeometry(shape, {
					depth: 2.2,
					bevelThickness: 0.25,
					bevelSize: 0.25,
					bevelSegments: 2,
				});
				const fin = m.part(geo, 0, -1.1, 0, ghost ? color(shell) : lamp(0x4fd994));
				fin.position.applyAxisAngle(up, Math.PI / 4);
				fin.rotation.y = Math.PI / 4;
			}
		} else if (engine === 1) {
			// A wide double skirt protects the two separate bells.
			for (const side of [-1, 1]) {
				bell(side * 3.5, 3);
				lathe(side * 3.5, 6, 3.3, 6, 3.3, shell);
				lathe(side * 3.5, 12, 3.3, 2, 1.4, shell);
				lathe(side * 3.5, 6, 3.4, 1.2, 3.4, dark, 0x213140);
				if (!ghost) lathe(side * 3.5, 7.2, 3.34, 1.4, 3.34, 0xf2bcff);
			}
		} else {
			bell(0, 2.7);
			for (const side of [-1, 1]) {
				const x = side * 5.8;
				bell(x, 1.9);
				lathe(x, 5.6, 2.15, 11.2, 2.15, shell);
				lathe(x, 16.8, 2.15, 4, 0.4, 0xbb4d3f, 0x71858a);
				lathe(x, 6, 2.15, 1.5, 2.15, iron, 0x192734);
			}
		}
	}
	if (style !== 'engine') {
		const y = style === 'cone' ? 1 : flange + travel[frame] / Math.cos(tilt);
		lathe(0, y, 5, 1.8, 5, 0xf6f1df, 0x71858a);
		lathe(0, y + 1.8, 5, 2.3, 4.85, payload);
		lathe(0, y + 4.1, 4.85, 6.5, 0.8, payload);
		lathe(0, y + 10.6, 0.8, 0.9, 0.55, 0xffefc3, 0x71858a);
	}
}

// The material ID pass uses the real depth test. The nickel collar,
// nose tip, bell skirts and engine shells are never part of the paint.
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
