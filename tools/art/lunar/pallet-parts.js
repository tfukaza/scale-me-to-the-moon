// Miniature launch cargo. The carriage, nest and actual part share the return
// deck's local origin. Each step raises the socket by one projected art pixel.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';

export const names = ['Nose cone', 'Fins', 'Nozzle', 'Capsule', 'Fuel tank', 'Solar array'];
const red = 0xd94638,
	blue = 0x5ea8e8,
	alloy = 0xced6cb,
	porcelain = 0xfff6d9,
	teal = 0x37a99a;
const tilt = Math.asin(14 / 24);
const front = Math.PI / 4;
const along = (angle, x, y, z) => new T.Vector3(x, y, z).applyAxisAngle(new T.Vector3(0, 1, 0), angle);

function turn(object, angle, pitch = 0) {
	object.position.copy(along(angle, object.position.x, object.position.y, object.position.z));
	object.rotation.set(pitch, angle, 0, 'YXZ');
	return object;
}

// Small, smoothly turned enamel shells. The short arcs are glass panes
// and their sills, wrapped around the same axis as the pressure hull.
function shell(m, y, profile, color, start = -Math.PI, sweep = Math.PI * 2) {
	const points = profile.map(([r, h]) => new T.Vector2(r, h));
	const body = new T.LatheGeometry(points, 48, front + start, sweep);
	return m.part(body, 0, 0, y, color);
}

function nose(m, y) {
	// A continuous ogive over a ceramic separation band and a steel shoe.
	m.post(0, 0, y, 7.7, 1.4, iron);
	shell(m, y, [[7.7, 1.4], [8.35, 2], [8.35, 4.6]], lamp(porcelain));
	shell(m, y, [
		[8.35, 4.6], [7.9, 6.6], [6.6, 9.1], [4.9, 11.8], [3.1, 14.1], [0.9, 17.1],
	], red);
	shell(m, y, [[0.9, 17.1], [0.45, 18], [0, 18]], porcelain);
}

// The two fins cant away from their common titanium spar. Keep the slot
// between them open, even when the pair is reduced to inventory size.
function fins(m, y) {
	turn(m.block(0, 0, y, 15, 5, 2.3, nickel), front);
	for (const s of [-1, 1]) {
		const plate = (points, color, z, thickness) => {
			const path = new T.Shape(points.map(([x, h]) => new T.Vector2(s * x, h)));
			const metal = new T.ExtrudeGeometry(path, { depth: thickness, bevelEnabled: false });
			turn(m.part(metal, 0, z, y, color), front);
		};
		plate([[1.25, 2], [10.2, 2], [10.2, 6], [3.35, 17.7], [1.25, 17.7]], blue, -1.8, 3.6);
		plate([[1.25, 5.3], [10.2, 5.3], [9.12, 7.8], [1.25, 7.8]], lamp(porcelain), 1.8, 0.35);
		plate([[7.7, 7.9], [9, 7.9], [3.35, 17.7], [2.05, 17.7]], lamp(0x9dc8e1), 1.8, 0.3);
		turn(m.block(s * 5.5, 0, y + 1.7, 9.2, 4.4, 1.5, iron), front);
	}
}

function nozzle(m, y) {
	// A hollow bell, viewed from above on its own and inverted on the
	// mating press. The rolled exit lip seats at 18.85 - 15.75 = 3.1.
	m.post(0, 0, y, 6.1, 1.8, alloy);
	m.post(0, 0, y + 1.8, 3.6, 4.2, iron);
	m.ring(0, 0, y + 3, 4, 1, 0xbd5038);
	shell(m, y, [
		[3.6, 5.2], [4, 7.6], [4.9, 9.6], [6.1, 11.5], [8.55, 13.9], [8.55, 14.75],
	], alloy);
	for (const [r, h] of [[4, 6.6], [5.1, 9.4], [6.15, 11.4]]) m.ring(0, 0, y + h, r, 0.56, nickel);
	shell(m, y, [[7.8, 14.8], [5.5, 12.3], [3.6, 8.7], [3, 6], [0, 6]], 0x101b28);
	m.ring(0, 0, y + 14.75, 7.88, 1, lamp(0xecf2ef));
}

function capsule(m, y) {
	// Re-entry shield, broad ivory hull, wraparound smoked glass and a
	// red docking hatch. The port hood catches the light along one side.
	m.post(0, 0, y, 7.6, 1.7, dark);
	shell(m, y, [
		[7.6, 1.7], [8.8, 2.4], [8.7, 4.1], [6, 12.7], [5.2, 14.3], [4, 15], [0, 15],
	], porcelain);
	m.ring(0, 0, y + 2.3, 8.27, 0.66, 0x334f6d);
	shell(m, y, [[8.48, 5.6], [6.48, 12.25]], dark, -1.13, 2.26);
	shell(m, y, [[8.3, 6.7], [6.96, 11.1]], lamp(0x245583), -0.93, 1.86);
	shell(m, y, [[7.55, 9.44], [7.1, 11.1]], lamp(0x92ccde), -0.87, 0.84);
	m.post(0, 0, y + 15, 4.2, 1.45, red);
	m.post(0, 0, y + 16.45, 3, 0.75, iron);
	m.post(0, 0, y + 17.2, 2, 0.4, nickel);
}

function tank(m, y, mask = false) {
	// A horizontal pressure bottle with domed endcaps on saddles. Its
	// handwheel clears the raised coupling die at every mating position.
	const yaw = front - 0.065;
	const lathe = (profile, color, band = false) => {
		const part = shell(m, y + 6.35, profile, color);
		turn(part, yaw).rotation.z = -Math.PI / 2;
		part.userData.band = band;
	};
	if (mask) {
		// Split the skin at the paint boundaries only for the ID pass.
		// The valve, straps and saddles still occlude the enamel.
		const cuts = [-5, -3.65, -1.65, 1.65, 3.65, 5];
		for (let i = 1; i < cuts.length; i++)
			lathe([[5.5, cuts[i - 1]], [5.5, cuts[i]]], teal, i === 2 || i === 4);
	} else lathe([[5.5, -5], [5.5, 5]], teal);
	for (const s of [-1, 1]) {
		const cap = [[5.5, 5], [5.3, 6.5], [4.5, 8], [3, 9.1], [1.5, 9.6], [0, 9.8]];
		lathe(s > 0 ? cap : cap.map(([r, x]) => [r, -x]).reverse(), porcelain);
		lathe([[5.7, s * 4.8 - 0.6], [5.7, s * 4.8 + 0.6]], iron);
		turn(m.block(s * 4, 0, y, 2.3, 7, 3.4, pewter), yaw);
	}
	m.post(0, 0, y + 11.1, 2.35, 2.1, alloy);
	m.post(0, 0, y + 13.2, 1.25, 1.9, iron);
	m.post(0, 0, y + 15.1, 3.25, 1.4, 0xe44333);
	m.post(0, 0, y + 16.5, 1.3, 0.2, iron);
}

function solar(m, y) {
	// Tilt both arrays toward the sun. Each wing has two strings of
	// three cells separated by a continuous ceramic bus and a nickel rim.
	m.post(0, 0, y, 3.6, 2, pewter);
	m.post(0, 0, y + 2, 1.35, 9, alloy);
	turn(m.block(0, -1.7, y + 8.5, 14, 1.7, 2.6, nickel), front);
	turn(m.block(0, -0.2, y + 6.8, 3.1, 3.4, 6, porcelain), front);
	const pitch = -0.24;
	for (const x of [-5.5, 5.5]) {
		const tile = (dx, dy, z, width, height, depth, color) => {
			const p = new T.Vector3(dx, dy, z).applyAxisAngle(new T.Vector3(1, 0, 0), pitch);
			turn(m.box(x + dx, p.z, y + 10 + p.y - height / 2, width, depth, height, color), front, pitch);
		};
		tile(0, 0, 0, 8.65, 15.4, 1.1, alloy);
		tile(0, 0, 0.65, 7.65, 14, 0.2, dark);
		for (const dx of [-2, 2])
			for (const dy of [-4.45, 0, 4.45])
				tile(dx, dy, 0.85, 2.95, 3.3, 0.2, lamp(dy > 0 ? 0x66b6ea : 0x3987c4));
	}
}

// One backlit frame on the same lift as the source parts. A pale backing
// shows through the two rows of sprocket holes in the dark film carrier.
function film(m, y) {
	turn(m.block(0, 0, y, 13, 4.5, 2.5, nickel), front);
	turn(m.box(0, 0, y + 1, 20, 1.7, 17, lamp(alloy)), front);
	const strip = new T.Shape();
	strip.moveTo(-10, 1);
	strip.lineTo(10, 1);
	strip.lineTo(10, 18);
	strip.lineTo(-10, 18);
	strip.closePath();
	for (const u of [-8, 8]) {
		for (let v = 2.2; v < 16; v += 3.7) {
			const slot = new T.Path();
			slot.moveTo(u - 1, v);
			slot.lineTo(u - 1, v + 2);
			slot.lineTo(u + 1, v + 2);
			slot.lineTo(u + 1, v);
			slot.closePath();
			strip.holes.push(slot);
		}
	}
	turn(m.part(new T.ExtrudeGeometry(strip, { depth: 0.35, bevelEnabled: false }), 0, 0.85, y, dark), front);
	// Printed emulsion on the front face. Launch trail, hull and nose.
	const print = (points, z, ink) => {
		const shape = new T.Shape(points.map(([u, v]) => new T.Vector2(u, v)));
		turn(m.part(new T.ShapeGeometry(shape), 0, z, y, lamp(ink)), front);
	};
	print([[-6, 2], [6, 2], [6, 17], [-6, 17]], 1.23, 0x305fa3);
	print([[-6, 2], [6, 2], [6, 5], [-6, 8]], 1.26, 0x71cee2);
	print([[-5, 2], [-3, 8], [0, 7]], 1.29, 0xff9a34);
	print([[-5, 8], [-2, 13], [3, 9], [1, 5]], 1.32, red);
	print([[-3.7, 9], [0, 14], [3.6, 11], [0, 6.5]], 1.35, porcelain);
	print([[0, 14], [4.8, 16], [3.6, 11]], 1.38, 0xff6441);
	print([[0, 11], [1.4, 12.5], [2.6, 11], [1.2, 9.5]], 1.41, dark);
	print([[-5, 14], [-3, 14], [-3, 16], [-5, 16]], 1.41, porcelain);
}

const parts = [nose, fins, nozzle, capsule, tank, solar, film];

// Empty sockets carry die-cut outlines recessed into dark circular inserts.
// The inlays lie on the XY drawing plane before being set into the deck.
const icons = [
	[
		[0, 8],
		[6, -5],
		[6, -7],
		[-6, -7],
		[-6, -5],
	],
	[
		[-1, 8],
		[-2, 8],
		[-8, -3],
		[-8, -6],
		[8, -6],
		[8, -3],
		[2, 8],
		[1, 8],
		[1, -4],
		[-1, -4],
	],
	[
		[-7, 7],
		[7, 7],
		[7, 4],
		[3, -4],
		[5, -5],
		[5, -7],
		[-5, -7],
		[-5, -5],
		[-3, -4],
		[-7, 4],
	],
	[
		[-4, 7],
		[4, 7],
		[7, -6],
		[-7, -6],
	],
	[
		[-8, 3],
		[-5, 5],
		[-2, 5],
		[-2, 7],
		[2, 7],
		[2, 5],
		[5, 5],
		[8, 3],
		[8, -3],
		[5, -5],
		[-5, -5],
		[-8, -3],
	],
	[
		[-8, 6],
		[-2, 6],
		[-2, 1],
		[2, 1],
		[2, 6],
		[8, 6],
		[8, -6],
		[2, -6],
		[2, -1],
		[-2, -1],
		[-2, -6],
		[-8, -6],
	],
];
function template(m, index) {
	m.post(0, 0, 1.8, 8.9, 1.2, dark);
	const shape = new T.Shape(icons[index].map(([x, y]) => new T.Vector2(x * 0.9, y * 0.9)));
	if (index === 3) shape.holes.push(new T.Path().absarc(0, 0, 3.3, 0, Math.PI * 2, true));
	const plate = new T.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
	turn(m.part(plate, 0, 0, 3, lamp(0x97adae)), front, -Math.PI / 2);
	if (index === 0) turn(m.box(0, 3, 3.4, 10, 1.6, 0.3, dark), front);
	if (index === 2) turn(m.box(0, -4.8, 3.4, 10, 2.6, 0.3, dark), front);
	if (index === 4) for (const x of [-4, 4]) turn(m.box(x, 0, 3.4, 1.6, 10, 0.3, dark), front);
	if (index === 5) for (const x of [-5, 5]) turn(m.box(x, 0, 3.4, 6, 1.7, 0.3, dark), front);
}

// Check the actual rotated vertices, since a rotated bounding box around a
// rounded part overstates its footprint. Model X/Z stay inside an 18-unit die.
function clearance(scene, first, floor, limit) {
	const v = new T.Vector3();
	for (const mesh of scene.children.slice(first)) {
		mesh.updateMatrix();
		const points = mesh.geometry.attributes.position;
		for (let i = 0; i < points.count; i++) {
			v.fromBufferAttribute(points, i).applyMatrix4(mesh.matrix);
			if (Math.max(Math.abs(v.x), Math.abs(v.z)) > 9.0001 || v.y > floor + limit + 0.0001)
				throw new Error('Part outside die at ' + v.toArray().join(', '));
		}
	}
}

export function partFrame(index, frame, loadOnly = false, mask = false) {
	return releaseFrame(
		(m, count, _, scene) => {
			const first = count();
			if (frame === -1) {
				template(m, index);
				return clearance(scene, first, 0, 4);
			}
			const height = 3 + frame / Math.cos(tilt);
			if (!loadOnly) {
				// Seat the shaft inside the plate. Its cap must not coincide
				// with the exposed face between the pressure tank's saddles.
				m.post(0, 0, 1, 5.3, height - 1.9, iron);
				m.post(0, 0, height - 1.1, 7, 1.1, pewter);
			}
			parts[index](m, height, mask);
			if (mask)
				for (const mesh of scene.children.slice(first))
					mesh.material = lamp(mesh.userData.band ? 0xffffff : 0x000000);
			clearance(scene, first, height, 18);
		},
		160,
		176,
		80,
		122,
		6,
	).data;
}

// The coupling press uses the same meshes before the lift plate is attached.
export { tank, nozzle, clearance };
