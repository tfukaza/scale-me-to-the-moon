import * as T from 'three';

// The renderer projects each tile to (24,14). Keep the pad, port and optical
// centreline in the same coordinate system as the chassis.
const unit = (24 * Math.SQRT2) / 32;
const lift = Math.sqrt(1 - (14 / 24) ** 2);
export const rise = 16;
export const nodePitch = 13;
export const sqliteMount = { x: 42, z: -2 };
export const pedestal = rise / lift;
// Keep both conveyors on the same two runs. Only the deck heights change.
export const queueSlots = [-18, -3, 12, 27].map((u) => [u, 42]).concat([27, 12, -3, -18].map((u) => [42, u]));
export const gateLens = { face: 50.7, base: 13.1, length: 7 };
export function pickupLenses() {
	const { face, base, length } = gateLens;
	return queueSlots.map(([x, z]) => {
		const left = z === 42;
		// Sample the centres of the five pixels along the inlaid glass.
		return [-2, -1, 0, 1, 2].map(i => {
			const u = (left ? x : z) + i * length / 5;
			return projectPoint(left ? u : face, left ? face : u, base + 0.5);
		});
	});
}
export const rollerHeight = 8.8;
export const rimHeight = rollerHeight + 10 / lift;
export const rabbitLift = 14 / lift;
export const brokerShutter = [0, 0.05, 0.34, 0.79, 0.98, 1, 1, 0.94, 0.73, 0.46, 0.19, 0.04, 0];

// Each split roller lifts, withdraws into opposing sleeves, then resets.
// During the return stroke the unsupported box falls through the opening.
export function gatePose(frame) {
	const up = [0, 0.1, 0.55, 1, 1, 1, 0.85, 0.45, 0.1, 0, 0, 0, 0][frame];
	const open = [0, 0, 0, 0, 0.38, 1, 1, 1, 1, 1, 1, 0.5, 0][frame];
	return { height: (6 * up) / lift, open };
}
const portHeight = 11;
const iron = 0x222e39,
	rubber = 0x10181d,
	steel = 0x53636b,
	trim = 0x98a5a1,
	brass = 0xc38459,
	glass = 0x338c95;
const bright = new T.MeshBasicMaterial({ color: 0x70d5cd });
const groove = new T.MeshBasicMaterial({ color: 0x326473 });
export function foundation({ box, plate, drum }, finish, stage) {
	const h = pedestal;
	stage?.(0);
	plate(101, 0, rubber);
	plate(100, 1.7, steel);
	stage?.(1);
	plate(98, 3, iron, h);
	stage?.(3);
	plate(100, h + 1, rubber);
	plate(101, h + 3, trim);
	plate(99, h + 4, steel);
	stage?.(4);
	plate(79, h + 4.25, iron);
	plate(74, h + 5, steel);
	// Recessed equipment trays on both visible retaining walls. The central
	// panel accepts the external plug anywhere along the cable routing strip.
	for (const side of [false, true]) {
		const slab = (u, v, y, w, d, t, c) =>
			box(side ? v : u, side ? u : v, y, side ? d : w, side ? w : d, t, finish(c));
		stage?.(2);
		slab(0, 49, 4, 90, 1.6, h - 3, iron);
		slab(0, 50, 6, 86, 0.65, h - 7, rubber);
		for (const sign of [-1, 1]) {
			slab(sign * 32, 50.4, 6, 20, 1, h - 7, steel);
			for (let j = 0; j < 6; j++) slab(sign * (26 + j * 2.3), 51, 8, 1.3, 1, h - 11, rubber);
			for (const u of [22, 43]) {
				slab(sign * u, 50.1, 3, 3, 2, h - 2, wornIron);
				for (const y of [5, h - 2]) {
					const bolt = drum(side ? 51.2 : sign * u, side ? sign * u : 51.2, y, 0.74, 0.9, trim);
					if (side) bolt.rotation.z = Math.PI / 2;
					else bolt.rotation.x = Math.PI / 2;
				}
			}
		}
		slab(0, 50, 4, 87, 1, 1, trim);
		slab(0, 50, h, 87, 1.5, 1.3, steel);
		for (const u of [-11, 0, 11]) slab(u, 50, 8, 7, 1, 5, iron);
		stage?.(3);
		// Service seams and recessed tiedowns in the top flange.
		for (const u of [-35, 0, 35]) {
			slab(u, 42, h + 5.95, 0.8, 13, 0.25, iron);
			for (const t of [-3, 3]) drum(side ? 44 : u + t, side ? u + t : 44, h + 6, 0.7, 0.4, iron);
		}
	}
}
const wornIron = 0x647279;

// Study decks use one straight link and two handed bends. The 64-unit
// gap between the foundations is measured at both raised outer faces.
export const links = { fiberStraight: 0, fiberNorth: -32, fiberSouth: -32 };
function guide(dz, side) {
	const point = (x, z, h = portHeight) =>
		side
			? new T.Vector3((z - dz / 2) * unit, h, (x - 32) * unit)
			: new T.Vector3((x - 32) * unit, h, (z - dz / 2) * unit);
	const path = new T.CurvePath();
	const line = (p, q) => path.add(new T.LineCurve3(p, q));
	const a = point(0, 0),
		b = point(64, dz);
	if (!dz) {
		line(a, point(12, 0));
		path.add(new T.CubicBezierCurve3(point(12, 0), point(28, 0, 4), point(36, 0, 4), point(52, 0)));
		line(point(52, 0), b);
	} else {
		const s = Math.sign(dz);
		line(a, point(12, 0));
		path.add(new T.CubicBezierCurve3(point(12, 0), point(29, 0, 10), point(32, s * 3, 6), point(32, s * 13, 6)));
		line(point(32, s * 13, 6), point(32, dz - s * 13, 6));
		path.add(
			new T.CubicBezierCurve3(
				point(32, dz - s * 13, 6),
				point(32, dz - s * 3, 6),
				point(35, dz, 10),
				point(52, dz),
			),
		);
		line(point(52, dz), b);
	}
	return path;
}

export function fiber({ part }, name) {
	const side = name === 'fiberSouth',
		dz = links[name],
		path = guide(dz, side);
	// The glass strip is laid along the upper surface of a round insulated hose.
	const tube = (curve, r, color) => part(new T.TubeGeometry(curve, 120, r, 20, false), 0, 0, 0, color);
	tube(path, 4.2, rubber);
	const strand = (x, y, z) =>
		new T.CatmullRomCurve3(path.getSpacedPoints(96).map((p) => p.add(new T.Vector3(x, y, z))));
	tube(strand(0.75, 1.6, 0.75), 3.05, steel);
	tube(strand(1.05, 3.45, 1.05), 1.55, groove);
	tube(strand(1.05, 4.6, 1.05), 0.54, bright);
	// Compound strain relief, collets and a flanged gland at each terminal.
	for (const sign of [-1, 1]) {
		const collar = (d, r, len, c, facets = 32) => {
			const x = sign * (32 * unit - d),
				z = (sign * dz * unit) / 2;
			const m = part(new T.CylinderGeometry(r, r, len, facets), side ? z : x, side ? x : z, portHeight, c);
			if (side) m.rotation.x = Math.PI / 2;
			else m.rotation.z = Math.PI / 2;
		};
		collar(0, 9, 3.4, iron, 8);
		collar(2, 8, 1.6, trim, 8);
		collar(5, 6.9, 5, rubber);
		collar(4, 7, 0.9, brass);
		collar(6.4, 7, 1.6, glass);
		collar(8.5, 6.2, 2.2, steel, 12);
		for (let i = 0; i < 3; i++) collar(10 + i * 1.9, 5.7 - i * 0.36, 1.15, iron);
	}
	const axis = new T.Vector3(0, 1, 0);
	for (const t of dz ? [0.32, 0.68] : [0.5]) {
		const pos = path.getPointAt(t);
		const band = part(new T.CylinderGeometry(5.15, 5.15, 1.5, 24), pos.x, pos.z, pos.y, iron);
		band.quaternion.setFromUnitVectors(axis, path.getTangentAt(t));
	}
}

export function projectPoint(x, z, h) {
	return [Math.round((x - z) / Math.SQRT2), Math.round(((x + z) * 14) / (24 * Math.SQRT2) - h * lift)];
}
export function fiberManifest() {
	return Object.entries(links).map(([name, dz]) => {
		const side = name === 'fiberSouth';
		const samples = guide(dz, side).getSpacedPoints(128);
		const path = [];
		for (const p of samples) {
			const [x, y] = projectPoint(p.x + 1.05, p.z + 1.05, p.y + 4.6);
			if (path[path.length - 2] !== x || path[path.length - 1] !== y) path.push(x, y);
		}
		return { name, dx: (side ? -1 : 1) * (64 - dz) * 0.75, dy: ((64 + dz) * 14) / 32, path };
	});
}
