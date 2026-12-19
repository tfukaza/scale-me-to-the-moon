import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, ivory, lamp } from './mechanics.js';

// The regular die admits a half-tile tray up to 14.4 model units high.
// The folded fin fits the 13 × 8 slip seat on a local punch.
const side = 12 * Math.SQRT2;
const bed = 3.2;
const porcelain = 0xfff3d7;
const steel = 0xd3ded8;
const orange = 0xe74b35;
function enamel(color, glow = 0.32) {
	return new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.6 });
}

// Separate sprung guides on the two visible edges keep their registration
// as the load crosses the rollers. The selected tray has a lit nickel rim.
function tray(m, compact, selected) {
	const size = compact ? 12.8 : side;
	const h = compact ? 2.35 : bed;
	m.block(0, 0, 0, size, size, 0.65, dark);
	m.block(0, 0, 0.65, size - 0.8, size - 0.8, h - 0.65, iron);
	const edge = size / 2 - 0.55;
	for (const [x, z, w, d] of [[0, edge, size - 2.4, 1], [edge, 0, 1, size - 2.4]]) {
		m.box(x, z, 0.7, w, d, h - 0.55, lamp(selected ? 0x55ffbc : 0x93a3a9));
	}
	if (!compact) for (const s of [-1, 1]) {
		m.block(s * 7.2, -s * 7.2, bed, 2, 2, 1.65, nickel);
		m.box(s * 7.2, -s * 7.2, bed + 1.65, 2.3, 2.3, 0.8, lamp(selected ? 0xabffd2 : ivory));
	}
}

function lathe(m, points, material) {
	const line = points.map(([r, h]) => new T.Vector2(r, h));
	return m.part(new T.LatheGeometry(line, 48), 0, 0, bed, material);
}

function cone(m) {
	m.drum(0, 0, bed, 7.4, 2.2, lamp(porcelain));
	lathe(m, [[7.45, 2.2], [6.25, 4], [4.8, 6.1], [3, 8.2], [0.7, 10.5], [0, 11]], enamel(0xe34427, 0.11));
	// One gloss strip follows the curvature of the enamel ogive.
	m.part(new T.CylinderGeometry(2.4, 5.65, 4, 12, 1, true, -0.04, 0.47), 0, 0, bed + 7.1, lamp(0xffb773));
}

function fin(m, compact) {
	// Stagger the two clamps on opposite sides of the tray. A short pair
	// lies in the local holder with the same blue leading edges exposed.
	const root = compact ? 2.35 : bed;
	const scale = compact ? 0.75 : 1;
	const height = compact ? 5.4 : 11;
	for (const s of [-1, 1]) {
		const z = -s * 3.7 * scale;
		m.block(s * 4 * scale, z, root, 7.85 * scale, 4.9 * scale, height * 0.19, nickel);
		const panel = (points, material, front) => {
			const contour = new T.Shape(points.map(([x, h]) => new T.Vector2(s * x * scale, h * height)));
			const plate = new T.ExtrudeGeometry(contour, { depth: (front ? 0.33 : 3.4) * scale, bevelEnabled: false });
			m.part(plate, 0, z + (front ? 1.7 : -1.7) * scale, root, material);
		};
		panel([[0.5, 0.19], [8, 0.19], [8, 0.48], [3.4, 1], [0.5, 1]], enamel(0x3789f5, 0.5));
		panel([[0.5, 0.26], [8, 0.26], [8, 0.46], [0.5, 0.46]], lamp(porcelain), true);
		panel([[5.4, 0.48], [8, 0.48], [3.4, 1], [0.8, 1]], lamp(0x9cdfff), true);
	}
}

function nozzle(m) {
	m.post(0, 0, bed, 5.3, 1.6, steel);
	m.post(0, 0, bed + 1.6, 3.8, 2.6, orange);
	lathe(m, [[3.8, 4.2], [4.5, 6.3], [7.8, 9.4], [7.8, 10]], steel);
	lathe(m, [[7.3, 10.1], [5.2, 8.7], [2.8, 6.5], [0, 6.5]], dark);
	m.ring(0, 0, bed + 10, 7.35, 0.9, lamp(0xfcfff5));
}

function capsule(m) {
	// Ceramic heat shield, a continuous band of blue glass and the red
	// docking hatch identify an urgent capsule even on the ordinary lane.
	lathe(m, [[7.6, 0], [8, 1.5], [5.25, 8.8], [4.4, 9.2], [0, 9.2]], enamel(porcelain, 0.23));
	lathe(m, [[7.8, 2.7], [6.15, 7.6]], dark);
	lathe(m, [[7.58, 3.6], [6.5, 7]], lamp(0x257bb3));
	m.part(new T.CylinderGeometry(6.75, 7.31, 1.7, 20, 1, true, -0.1, 0.85), 0, 0, bed + 5.9, lamp(0xbbfff8));
	m.drum(0, 0, bed + 9.2, 4.4, 1.8, enamel(orange, 0.56));
}

function tank(m) {
	const line = [[0, -8.2], [3.1, -7.5], [4.85, -5.3], [4.85, 5.3], [3.1, 7.5], [0, 8.2]];
	const barrel = lathe(m, line, enamel(0x1ac09c));
	barrel.position.y += 5.35;
	barrel.rotation.z = -Math.PI / 2;
	for (const s of [-1, 1]) {
		m.block(4 * s, 0, bed, 2.9, 8.7, 3.6, iron);
		m.ring(4 * s, 0, bed + 5.35, 4.9, 0.86, lamp(porcelain), 'x');
	}
	m.drum(0, 0, bed + 9.8, 2.4, 1.2, lamp(0xfcb348));
}

function review(m) {
	// A rolled drawing with three tabs, one for each required stamp.
	m.block(0, 0, bed, 14, 13, 6.1, 0x28589b);
	m.box(0, 0, bed + 6.1, 13, 12, 0.75, lamp(0x3f91cb));
	for (const side of [-1, 1]) m.shaft(0, side * 5.3, bed + 7.55, 2.05, 14, porcelain, true);
	for (const x of [-4.6, 0, 4.6]) m.box(x, 6.75, bed + 0.6, 2.5, 0.75, 5.8, lamp(0xffc572));
	m.box(0, 0, bed + 6.85, 8.8, 2.3, 0.4, lamp(porcelain));
	m.box(-2.5, 0, bed + 7.25, 2, 5.4, 0.38, lamp(porcelain));
}

function tool(m) {
	// Bronze spanner held above an indigo tool roll.
	m.block(0, 0, bed, 14.9, 12.7, 5.6, 0x744890);
	m.block(0, 0, bed + 5.6, 15, 13, 1.3, dark);
	const outline = new T.Shape([
		[-7.8, -4.9], [-3.4, -6.4], [-0.2, -1.65], [7.6, -1.65],
		[7.6, 1.65], [-0.2, 1.65], [-3.4, 6.4], [-7.8, 4.9],
		[-7.8, 2.6], [-3.7, 2.6], [-3.7, -2.6], [-7.8, -2.6],
	].map(([x, z]) => new T.Vector2(x, z)));
	m.part(new T.ExtrudeGeometry(outline, { depth: 3.4, bevelEnabled: false }), 0, 0, bed + 6.9,
		enamel(0xffb33f, 0.42)).rotation.x = -Math.PI / 2;
	m.drum(5.35, 0, bed + 7.4, 3.1, 3.45, lamp(0xffcb59));
	m.drum(5.35, 0, bed + 10.85, 1.45, 0.2, dark);
}

function publish(m) {
	// A sealed publication, distinct from a crew's status slip.
	m.block(0, 0, bed, 14.2, 14.2, 6, orange);
	m.box(0, 0, bed + 6, 14.4, 14.4, 1.6, lamp(porcelain));
	m.box(0, 0, bed + 7.6, 4, 14.5, 0.6, lamp(0xbc4435));
	m.drum(0, 0, bed + 8.2, 4.6, 2.3, enamel(0xe0492d));
	m.drum(0, 0, bed + 10.5, 2.3, 0.4, lamp(0xffcd4e));
}

const parts = { cone, fin, nozzle, capsule, tank, review, tool, publish };
export function jobFrame(load, selected, compact, reverse) {
	return releaseFrame((m, count, _, scene) => {
		const first = count();
		tray(m, compact, selected);
		parts[load](m, compact);
		const v = new T.Vector3();
		for (let i = first; i < count(); i++) {
			const mesh = scene.children[i];
			mesh.renderOrder = reverse ? count() - i : i;
			mesh.updateMatrix();
			const p = mesh.geometry.attributes.position;
			for (let j = 0; j < p.count; j++) {
				v.fromBufferAttribute(p, j).applyMatrix4(mesh.matrix);
				if (Math.max(Math.abs(v.x), Math.abs(v.z)) > (compact ? 6.5 : side / 2) + 0.0001 ||
					v.y > (compact ? 8 : 14.4) || v.y < -0.0001)
					throw new Error('Outside press gauge ' + load + ' at ' + v.toArray());
			}
		}
	}, 44, 40, 22, compact ? 30 : 28, 6).data;
}
