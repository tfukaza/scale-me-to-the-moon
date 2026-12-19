// Compact carriers for the six parts that fit a record box. The pallet and
// the machine stay separate from the insert, including on the return lift.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';
import { nozzle, tank } from './pallet-parts.js';

const side = 12 * Math.SQRT2;
const bed = 3.4;
const ceramic = 0xfff6d9;

function carrier({ block, box }, revised) {
	block(0, 0, 0, side, side, 1.1, dark);
	block(0, 0, 1.1, 16.4, 16.4, 1.8, nickel);
	block(0, 0, 2.9, 16.8, 16.8, 0.5, iron);
	// Both front rails carry key ink. Leave the side catches bare.
	for (const s of [-1, 1]) {
		block(s * 7.2, 7.2, bed, 2.3, 2.3, 2, nickel);
		block(s * 7.2, -7.2, bed, 2.3, 2.3, 2, nickel);
	}
	for (const [x, z, w, d] of [[0, 8.3, 11.2, 0.32], [8.3, 0, 0.32, 11.2]])
		box(x, z, 0.8, w, d, 2.4, lamp(0x1dafa0)).userData.band = true;
	if (revised) {
		// The receiver's right jamb covers the far corner. Lift the left
		// catch where both openings expose the ivory revision bar.
		block(-6.67, 7.25, bed + 2, 1.9, 2.2, 4.3, nickel);
		box(-5.54, 7.26, bed + 6.3, 4.16, 2, 5.5, lamp(0xe94b36));
		box(-5.54, 8.33, bed + 8, 3.9, 0.15, 1.8, lamp(ceramic));
	}
}

function lathe({ part }, profile, color) {
	const path = profile.map(([r, y]) => new T.Vector2(r, y));
	part(new T.LatheGeometry(path, 48), 0, 0, bed, color);
}

function cone(m) {
	m.post(0, 0, bed, 7.4, 1.8, nickel);
	lathe(m, [[7.4, 1.8], [7.8, 2.4], [7.8, 4.2]], lamp(ceramic));
	lathe(m, [[7.8, 4.2], [7.2, 6.5], [5.6, 9.8], [2.7, 13.7], [0, 16.5]], 0xe04436);
}

export function kitFins(m, enamel = 0x549fe6) {
	// Opposite slots leave daylight between the two swept leading edges.
	for (const s of [-1, 1]) {
		const z = -3.5 * s;
		m.block(s * 4, z, bed, 7.8, 5.1, 1.8, nickel);
		const panel = (points, at, thickness, color) => {
			const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(s * x, y)));
			m.part(new T.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false }), 0, z + at, bed, color);
		};
		panel([[0.45, 1.8], [8.1, 1.8], [8.1, 6.1], [2.9, 16.3], [0.45, 16.3]], -1.65, 3.3, enamel);
		panel([[0.45, 4.3], [8.1, 4.3], [7.9, 6.6], [0.45, 6.6]], 1.65, 0.33, lamp(ceramic));
		panel([[5.9, 6.6], [7.9, 6.6], [2.9, 16.3], [1, 16.3]], 1.65, 0.32, lamp(0x96cafa));
	}
}

function capsule(m) {
	m.post(0, 0, bed, 7.8, 2.1, dark);
	lathe(m, [[7.8, 2.1], [8.05, 3.6], [5.1, 12.5], [3.9, 13.7], [0, 13.7]], ceramic);
	const glass = (r, h, height, angle, color) => {
		const visor = new T.CylinderGeometry(r - height / 3, r, height, 40, 1, true, -0.35, angle);
		m.part(visor, 0, 0, bed + h + height / 2, color);
	};
	glass(7.7, 5.6, 5.9, 2.2, dark);
	glass(7.6, 6.65, 3.6, 1.7, lamp(0x31759c));
	glass(7.2, 8.9, 1.5, 0.85, lamp(0x99deec));
	m.post(0, 0, bed + 13.7, 4.1, 1.6, 0xde4435);
	m.post(0, 0, bed + 15.3, 2.5, 0.8, nickel);
}

function solar(m) {
	// Two staggered strings on the workshop axes, with ceramic bus bars.
	m.post(0, 0, bed, 3.5, 1.8, pewter);
	m.post(0, 0, bed + 1.8, 1.3, 9, nickel);
	for (const s of [-1, 1]) {
		const x = s * 4.4, z = -s * 2.8;
		m.block(x / 2, z, bed + 8, 6.8, 1.5, 2.6, nickel);
		m.block(x, z / 2, bed + 8.2, 2.6, 3, 2.2, pewter);
		m.block(x, z, bed + 2.2, 7.8, 2.1, 13.8, 0xe6bc69);
		m.box(x, z + 1.12, bed + 3, 6.7, 0.2, 12.2, dark);
		for (const col of [-1.55, 1.55])
			for (const h of [3.6, 7.6, 11.6])
				m.box(x + col, z + 1.31, bed + h, 2.2, 0.2, 3.1, lamp(h > 10 ? 0x6eb9ed : 0x4563bf));
	}
}

export { carrier as kitCarrier, bed as kitBed };

const parts = [cone, m => kitFins(m), nozzle, capsule, tank, solar];
export function kitCargoFrame(index, revised, mask, reverse) {
	return releaseFrame((m, count, _, scene) => {
		const first = count();
		carrier(m, revised);
		const part = count();
		const model = parts[index];
		model(m, 0);
		const v = new T.Vector3();
		for (let i = first; i < count(); i++) {
			const mesh = scene.children[i];
			// The loose brassware has a larger die. Reuse its curved shells
			// in a smaller fixture before projection and rasterization.
			if (i >= part && (model === nozzle || model === tank)) {
				const size = model === nozzle ? 0.82 : 0.9;
				mesh.scale.multiplyScalar(size);
				mesh.position.multiplyScalar(size);
				mesh.position.y += bed;
			}
			mesh.updateMatrix();
			const points = mesh.geometry.attributes.position;
			for (let j = 0; j < points.count; j++) {
				v.fromBufferAttribute(points, j).applyMatrix4(mesh.matrix);
				if (Math.max(Math.abs(v.x), Math.abs(v.z)) > side / 2 + 0.0001 || v.y > 20 || v.y < -0.0001)
					throw new Error('Outside kit fixture: ' + index + ' at ' + v.toArray());
			}
			mesh.renderOrder = reverse ? count() - i : i;
			if (mask) mesh.material = lamp(mesh.userData.band ? 0xffffff : 0);
		}
	}, 28, 32, 14, 22, 6).data;
}
