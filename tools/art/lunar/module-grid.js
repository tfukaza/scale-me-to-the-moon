// One deck tile per casting. A Query bolts three of these together along
// one wall. Local +X follows travel, and the whole model rotates before bake.
import { bedHeight, rollerPitch, rollers } from './roller-bed.js';
import { conveyor, repeat, safetyOrange } from './conveyor.js';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

const half = repeat, edge = half / 2;
const liftStroke = 34 * bedHeight / 11;
const cream = 0xf8e7c4, red = 0xd64534, glass = 0x87ffdf;
const enamel = 0x385663;
const roof = 0xc4c5b5, rim = 0x909d97, mount = 0x7e8b84;

function casting({ block, post, box }, kind) {
	block(0, 0, -5, 2 * half, 2 * half, 6, 0x172532);
	// Every socket shares the same ceramic-painted deck. Leave that
	// plane exposed beside the dark machinery and below its rail edges.
	block(0, 0, 1, 32.6, 32.6, 1.7, rim);
	block(0, 0, 2.7, 30.9, 30.9, 0.9, roof);
	if (kind === 'socket') {
		for (const s of [-1, 1]) box(0, 0, 3.6, 4.5, 1.05, 0.27, mount).rotation.y = s * Math.PI / 4;
		return;
	}
	block(0, 0, 3.6, 27, 27, 2.4, 0x99a59a);
	block(0, 0, 6, 25.5, 25.5, 0.6, 0xb5b9a9);
	for (const x of [-12.5, 12.5]) for (const z of [-12.5, 12.5]) post(x, z, 6.6, 1.15, 0.8, mount);
}

function feed(m, side, phase, sign, arrow) {
	const swap = Boolean(side % 2), dir = side < 2 ? 1 : -1;
	const at = (u, v) => swap ? [v, u] : [u, v];
	const center = dir * half * 0.75;
	m.block(...at(center, 0), 5, ...at(edge, 21), 7.5, dark);
	for (const s of [-1, 1]) {
		m.block(...at(center, s * 9.6), 7, ...at(edge, 2), 6, iron);
		m.block(...at(center, s * 10), 11, ...at(edge, 1.6), 1.2, dark);
	}
	conveyor(m, center - edge / 2, center + edge / 2, 0, bedHeight, swap, dir * sign, phase, arrow, true);
}

function straight(m, phase) {
	// A continuous metal tread through the tile. Reserve the rotating
	// roller cassette for a real bend or merge.
	m.block(0, 0, 5, 2 * half, 21, 7.5, dark);
	for (const s of [-1, 1]) {
		m.block(0, s * 10, 6, 2 * half, 3, 7, iron);
		m.block(0, s * 10, 11, 2 * half, 1.6, 1.2, dark);
		m.block(0, s * 12, 7, 9, 2, 3, iron);
	}
	conveyor(m, -half, half, 0, bedHeight, false, 1, phase, 'through', true);
}

function elevator(m, lift, tint) {
	const { block } = m;
	block(0, 0, 6, half, half, 0.6, 0x0b141a);
	for (const side of [-1, 1]) for (const swap of [false, true]) {
		const xy = (u, v) => swap ? [v, u] : [u, v];
		const at = xy(side * (edge + 0.5), 0);
		block(...at, 6, ...xy(1, half), 6.1, dark);
		block(...at, 12.1, ...xy(1, half), 1, tint);
	}
	if (lift > 0) rollers(m, -rollerPitch, 0, bedHeight - liftStroke * (1 - lift), 3, 15);
}

function intake(m, lift) {
	elevator(m, lift, nickel);
	const { block, shaft } = m;
	block(-12, 0, 6, 7, 25, 11, cream);
	shaft(-12, 0, 17, 4.8, 21, cream);
	shaft(-12, 0, 17, 5, 15, enamel);
	for (const s of [-1, 1]) {
		block(-10, s * 12, 6, 10, 4, 13, red);
		shaft(-10, s * 12, 19, 5, 4, red);
		shaft(-10, s * 12, 16, 2, 5, nickel);
		block(1, s * 12, 6, 10, 4, 9, iron);
		block(1, s * 12, 15, 7, 3, 1, lamp(lift ? glass : red));
	}
	for (const z of [-5, 0, 5]) block(-10, z, 21, 3, 3, 1.5, lamp(lift ? glass : cream));
}

function transfer(m, kind, lift, proof, keys) {
	const { block, post, drum } = m;
	const send = kind === 'query';
	const tint = lift ? cream : nickel;
	elevator(m, lift, tint);
	// The continuous nickel casing runs parallel to the outer wall.
	const x = send ? 12 : -12;
	block(x, 0, 6, 8, 2 * half, 5, iron);
	block(x, 0, 11, 7, 2 * half, 1.5, nickel);
	block(x, 0, 12.5, 5, 23, 1, dark);
	block(x, 0, 13.5, 3, 17, 0.8, lamp(lift && !send ? glass : pewter));
	// A round hatch for a result, a square hatch with a split sill
	// for the alternative. Neither depends on the color of a lamp.
	if (kind === 'hit') {
		m.ring(0, 0, 13.4, 9.1, 1.05, pewter);
	} else if (!send) {
		for (const side of [-1, 1]) block(-8, 5 * side, 12.6, 3, 6, 1.6, pewter);
	}
	for (const s of [-1, 1]) {
		const z = 12 * s;
		if (send) {
			post(0, z, 6, 4.4, 7, 0x214967);
			post(0, z, 13, 4.4, 1.8, nickel);
			post(0, z, 14.8, 2.6, 5, iron);
			post(0, z, 15 + 2.6 * lift, 3.8, 1.8, pewter);
			drum(0, z, 20, 2, 0.8, lamp(lift === 1 ? tint : pewter));
		} else {
			block(1, z, 6, 13, 4, 6, 0x214967);
			block(1, z, 12, 10, 3, 1, lift ? lamp(glass) : pewter);
		}
		if (keys !== undefined) {
			const fitted = keys & (s < 0 ? 1 : 2);
			block(12, z, 12.5, 7, 8, 2, dark);
			block(12, z, 14.5, 5, 6, fitted ? 7 : 1, fitted ? (s < 0 ? 0xffb84a : glass) : pewter);
		}
		if (proof !== undefined && (s < 0 || (proof >= 2 && proof !== 5))) {
			const lit = s < 0 ? proof === 1 || proof === 3 || proof === 4 : proof === 4;
			post(12, z, 12.5, 3.8, 3, cream);
			drum(12, z, 15.5, 3, 2, lamp(lit ? glass : proof >= 5 ? 0x955522 : 0xffac42));
		}
	}
}

export function beltJoint(facing, connected) {
	return releaseFrame((m, count, _move, scene) => {
		const start = count();
		for (const v of [-9.4, 9.4]) {
			m.block(0, v, -2, 6.8, 3.4, 1.1, iron);
			if (connected) m.box(0, v, -0.9, 5.6, 2.4, 0.75, lamp(safetyOrange));
			else m.block(0, v, -0.9, 5.6, 2.4, 0.75, nickel);
			m.post(0, v, -0.14, 0.8, 0.5, dark);
		}
		if (!connected) {
			m.block(0, 0, -1.8, 2.8, 18.5, 1.7, dark);
			m.block(0, 0, -0.1, 2.1, 15.4, 0.65, pewter);
		}
		rotate(scene, start, -facing * Math.PI / 2);
	}, 104, 80, 52, 46, 4).data;
}

/**
 * The connector housing of an Ethernet module or a Query: a jack box bolted to the deck at its wall that reaches past
 * the rim by `overhang` of a tile, so the platform shows where a cable can plug in. Local +X points out of the wall.
 * The cable's jack meets the socket at its tip.
 */
export const connectorOverhang = 0.4;
export function connectorHousing(kind, outward) {
	return releaseFrame((m, count, _move, scene) => {
		const start = count(), reach = connectorOverhang * 2 * half, tip = half + reach;
		const body = kind === 'ethernet' ? enamel : 0x214967, light = kind === 'ethernet' ? 0xffb84a : glass;
		const from = half - 6, length = tip - from, middle = (from + tip) / 2;
		// A bracket under the overhang carries it from the deck's skirting.
		for (const z of [-5.5, 5.5]) m.block(half + reach / 2, z, -7, reach - 1, 1.6, 9, iron);
		m.block(middle, 0, 1.6, length, 15, 8.4, body);
		m.block(middle - 0.5, 0, 10, length - 2, 13, 1.3, nickel);
		m.block(from + 2.2, 0, 11.3, 3, 11, 1.4, dark);
		// The socket face: a cream bezel around a dark jack.
		m.block(tip - 0.7, 0, 2.4, 1.4, 11, 6.8, cream);
		m.block(tip - 0.15, 0, 3.8, 0.6, 6, 3.6, dark);
		m.box(tip - 4.5, 0, 11.3, 3.4, 3.4, 1.2, lamp(light));
		for (const z of [-5.2, 5.2]) m.post(tip - 4.5, z, 11.3, 0.8, 0.6, pewter);
		rotate(scene, start, -outward * Math.PI / 2);
	}, 104, 80, 52, 46, 4).data;
}

export function intakeBerth(inlet) {
	return releaseFrame((m, count, _move, scene) => {
		const start = count(), lip = -half + 4.1;
		// A low apron bolts onto the outside mouth of the Intake. Its
		// rails reach the tile edge and keep the roller tangent at belt level.
		m.block(lip, 0, 4, 8.2, 19.5, 5, dark);
		m.block(-half + 0.9, 0, 8, 1.8, 17.5, bedHeight - 8, nickel);
		for (const z of [-8.7, 8.7]) {
			m.block(lip, z, 8.6, 8, 2.2, 3.5, pewter);
			m.block(lip, z, 12.1, 8, 1.65, 1.4, nickel);
			m.post(lip + 2.3, z, 13.5, 0.65, 0.3, iron);
		}
		rollers(m, -half + 1.85, 0, bedHeight, 2, 15);
		rotate(scene, start, -inlet * Math.PI / 2);
	}, 104, 80, 52, 46, 4).data;
}

export function deckSkirting(faces, rise) {
	const floor = -rise / Math.sqrt(1 - (7 / 12) ** 2);
	return releaseFrame(m => {
		for (const side of [0, 1]) {
			if (!(faces & (1 << side))) continue;
			const xy = (u, v) => side ? [v, u] : [u, v];
			m.block(...xy(half - 1.5, 0), floor, ...xy(3, 2 * half), -floor - 3, 0x283d48);
			m.block(...xy(half - 0.8, 0), floor, ...xy(1.6, 2 * half), 1.6, 0x50636b);
			m.block(...xy(half - 0.7, 0), -6, ...xy(1.4, 2 * half), 1.3, 0x62787d);
			for (const at of [-1, 1])
				m.block(...xy(half - 0.6, at * (half - 1.7)), floor + 1.7, ...xy(1.2, 2.6), -floor - 7.9, 0x415761);
		}
	}, 104, 80, 52, 46, 4).data;
}

export function deckRim(faces, rear, lit = true, sideTip = false) {
	return releaseFrame(m => {
		for (const side of [0, 1]) {
			if (!(faces & (1 << side))) continue;
			const xy = (u, v) => side ? [v, u] : [u, v];
			if (rear) {
				// The low upstand traces the far edge above the pale panels.
				const cap = sideTip ? 9 : 0;
				m.block(...xy(-half + 1.5, 0), -2.4, ...xy(3, 2 * half), 10.8, 0x283b48);
				m.box(...xy(-half + 1.2, -cap / 2), 8.4, ...xy(2.4, 2 * half - cap), 1.7, lamp(0x9ba3a6));
				if (cap) m.block(...xy(-half + 1.2, half - cap / 2), 8.4, ...xy(2.4, cap), 1.7, 0xb2bac0);
			} else {
				// The nickel trim stops at each steel corner shoe.
				const shoe = faces === 3 ? 11.2 : sideTip ? -9 : 0;
				const cap = Math.abs(shoe), along = -shoe / 2, span = 2 * half - cap;
				m.block(...xy(half - 2, along), -7, ...xy(3, span), 9.3, 0x263846);
				m.block(...xy(half - 0.9, along), -3.8, ...xy(1.8, span), 2.6, 0x365760);
				m.box(...xy(half - 0.85, along), -1.2, ...xy(1.7, span), 3.6, lit ? lamp(0xacb6b8) : 0x465459);
				m.box(...xy(half - 1.25, along), 2.4, ...xy(2.5, span), 1.4, lit ? lamp(0xcbd3d2) : 0x657478);
				if (cap) {
					const pivot = Math.sign(shoe) * (half - cap / 2);
					// A recessed web between bright flanges carries the next upright.
					m.block(...xy(half - 1.55, pivot), -7.8, ...xy(3.2, cap), 11.9, 0x9ca5af);
					m.block(...xy(half - 1.6, pivot), -7.9, ...xy(4.4, cap), 2.1, 0xb2bac0);
					m.block(...xy(half - 1.75, pivot), 3.1, ...xy(5.1, cap), 2, 0xd9e0e4);
					for (const d of [-1, 1])
						m.block(...xy(half + 0.3, pivot + d * (cap / 2 - 2)), -3, ...xy(0.9, 1.9), 2, iron);
				}
			}
		}
	}, 104, 80, 52, 46, 4).data;
}

export function deckLoadWindow(occupied) {
	return releaseFrame(m => {
		for (const side of [false, true]) {
			const xy = (u, v) => side ? [v, u] : [u, v];
			const along = half - 13;
			m.block(...xy(half - 1.7, along), -9.3, ...xy(2.2, 11.4), 7.3, 0x192c38);
			m.block(...xy(half - 0.65, along), -8.6, ...xy(0.75, 9.6), 5.6, pewter);
			const pane = [...xy(half - 0.35, along), -8.05, ...xy(0.7, 8), 4.45];
			if (occupied) m.box(...pane, lamp(0xffa849));
			else m.block(...pane, 0x27343c);
		}
	}, 104, 80, 52, 46, 4).data;
}

function rotate(scene, start, angle) {
	for (let i = start; i < scene.children.length; i++) {
		const mesh = scene.children[i];
		mesh.position.applyAxisAngle(scene.up, angle);
		mesh.rotateOnWorldAxis(scene.up, angle);
	}
}

function junction(m, drive, t, count, scene, gate) {
	const { post, block, box, ring } = m;
	post(0, 0, 6, 11, 3, enamel);
	ring(0, 0, 9, 10.5, 1, pewter);
	if (gate) {
		// A broad polished dial around the roller cassette.
		ring(0, 0, 10.8, 11.8, 1.1, nickel);
		for (const s of [-1, 1]) post(-10, 10 * s, 7, 2.7, 5, iron);
	}
	const start = count();
	const side = drive === 'sort1' ? 1 : drive === 'sort3' ? -1 : 0;
	post(0, 0, 9, 9, 2, iron);
	rollers(m, -rollerPitch, 0, bedHeight, 3, 15);
	for (const s of [-1, 1]) {
		block(0, s * 8, 11, 12, 2, 3, gate ? cream : enamel);
		box(0, s * 8, 13.8, 10, 1.7, 0.8, lamp(safetyOrange));
	}
	if (gate) {
		const rise = Math.max(0, t * 2 - 1) * 5;
		block(-8, 0, 10, 2, 13, 3 + rise, red);
		block(-8, 0, 13 + rise, 2, 13, 1, nickel);
	}
	rotate(scene, start, (gate ? -side * Math.min(1, t * 1.5) : 1 - t) * Math.PI / 2);
}

function branchTable(m, outlets) {
	const tips = [[edge, 0], [0, edge], [-edge, 0], [0, -edge]];
	m.block(0, 0, 7, 17, 17, 3, iron);
	m.post(0, 0, 10, 7, 2, pewter);
	// The pale fork is a fixed guide. Each visible tread can turn
	// without swinging the other lane shut.
	for (const side of [2, ...outlets]) {
		const [x, z] = tips[side];
		m.strut([0, 0, 11.7], [x, z, 11.7], 2.2, nickel);
	}
	m.post(0, 0, 11, 1.7, 1.8, cream);
}

function mergeTray(m, slots) {
	for (const z of [-edge / 2, edge / 2]) {
		const occupied = slots & (z < 0 ? 1 : 2);
		m.block(0, z, 7, 18, edge - 0.4, 3.3, enamel);
		for (const x of [-6, -2, 2, 6]) m.shaft(x, z, 11, 1.25, edge - 2.1, pewter);
		m.block(-8, z, 10, 1.4, edge - 1.4, occupied ? 2.4 : 1.5, occupied ? cream : iron);
	}
	m.block(0, 0, 10, 18, 1.6, 1.7, nickel);
}

function filingWell(m, open) {
	const mouth = 18.2, rail = 1.4, span = mouth + rail * 2;
	const sill = mouth / 2 + rail / 2;
	m.block(0, 0, 6.6, span, span, 0.9, 0x13212a);
	for (const side of [-1, 1]) for (const transverse of [false, true]) {
		const [x, z] = transverse ? [0, side * sill] : [side * sill, 0];
		const [w, d] = transverse ? [mouth, rail] : [rail, span];
		const wall = m.block(x, z, 7.5, w, d, bedHeight - 7.5, iron);
		const lip = m.block(x, z, bedHeight - 0.65, w, d, 0.65, nickel);
		wall.userData.filingSill = lip.userData.filingSill = true;
	}
	// The two drop doors hinge into the die, well inside the belts on
	// its four sides. The black recess belongs to the file drawer.
	const leaf = mouth / 2;
	for (const side of [-1, 1]) {
		const hinge = side * leaf, z = side * leaf / 2, y = bedHeight - 0.9;
		const tilt = -side * (88 * Math.PI / 180) * open;
		const c = Math.cos(tilt), s = Math.sin(tilt);
		for (const door of [m.block(0, z, y, 17.5, leaf - 0.45, 0.9, pewter),
			m.block(0, z - side * (leaf / 2 - 0.6), y + 0.82, 14.8, 0.65, 0.16, nickel)]) {
			const dy = door.position.y - y, dz = door.position.z - hinge;
			door.position.y = y + dy * c - dz * s;
			door.position.z = hinge + dy * s + dz * c;
			door.rotation.x = tilt;
		}
	}
}

function pack(m, open, count, scene, file) {
	const { block, box, post } = m;
	if (file === undefined) block(0, 0, 6, 17, 17, 6, iron);
	else filingWell(m, file);
	for (const x of [-1, 1]) for (const z of [-1, 1]) {
		if (file === undefined) block(x * 5, z * 5, 12, 7, 7, 1.5, pewter);
		post(x * 12, z * 12, 6, 3.3, 6, 0x694c3a);
		post(x * 12, z * 12, 12, 2.5, 1.2, pewter);
		const jaw = count(), r = 9 + open * 4;
		for (const swap of [true, false]) {
			const a = x * (r - (swap ? 2 : 0)), b = z * (r - (swap ? 0 : 2));
			block(a, b, 14, swap ? 6 : 2, swap ? 2 : 6, 6, red);
			box(a, b, 20, swap ? 6 : 2, swap ? 2 : 6, 1, lamp(cream));
		}
		for (let i = jaw; i < count(); i++) scene.children[i].userData.jaw = true;
	}
}

function packWitness({ box }) {
	// The red markers sit on the outside collar of two opposing posts.
	// The fold-down doors and all four conveyor lanes stay inside them.
	for (const side of [-1, 1]) {
		const lit = lamp(0xff4b40);
		for (const piece of [box(side * 14.9, -side * 12.8, 11.6, 1.7, 2.8, 2.5, iron),
			box(side * 15.85, -side * 12.8, 11.95, 0.4, 2.1, 1.8, lit),
			box(side * 12.8, -side * 14.9, 11.6, 2.8, 1.7, 2.5, iron),
			box(side * 12.8, -side * 15.85, 11.95, 2.1, 0.4, 1.8, lit)]) {
			piece.castShadow = piece.receiveShadow = false;
		}
	}
}

const replyColors = { kept: 0x75ff9c, rejected: 0xff4b40, full: 0xffba34 };
function reply(m, lift, gate) {
	elevator(m, lift, nickel);
	for (const s of [-1, 1]) {
		const x = s * 12, z = -x;
		m.post(x, z, 6, 4.5, 5, cream);
		m.post(x, z, 11, 4.1, 4, iron);
		m.post(x, z, 11 + 2 * lift, 4.3, 2, red);
		m.post(x, z, 15, 4.3, 1.6, pewter);
		m.drum(x, z, 16.6, 2.1, 1, lamp(lift ? pewter : glass));
	}
	if (gate) {
		const color = replyColors[gate.state];
		m.post(13, 13, 6, 3.5, 2, dark).castShadow = false;
		m.drum(13, 13, 8, 3, 1 + gate.rise, lamp(color ?? pewter)).castShadow = false;
	}
}

/**
 * How many poses the strip of `drive` on a module of `kind` has. The floor shows one each frame of the 30 fps clock at
 * 1×: a belt's tread runs half a tile (one repeat of its print) in 6 frames, a lift takes up to 18 frames over its
 * travel, and a gate or a press takes 12 over its stroke. A Merge's seats and a Query's keys are states, not motion.
 */
export function poseCount(kind, drive) {
	if (drive.startsWith('belt') || drive.startsWith('out') || drive === 'inlet') return 6;
	if (drive === 'send' || drive === 'return') return 18;
	if (drive.startsWith('sort')) return 12;
	if (drive === 'tool' || drive === 'jaw') return kind === 'merge' ? 4 : ['ethernet', 'reply', 'empty'].includes(kind) ? 18 : 12;
	return 4;
}

export function moduleFrame(kind, facing, ports, drive = '', pose = -1, gate) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		casting(m, kind);
		if (kind === 'socket') return;
		const poses = poseCount(kind, drive);
		// A tread's pose is how far it has run; a stroke's is how far its part has gone, and the last pose is all the way.
		const tread = pose < 0 ? -1 : pose / poses;
		const stroke = (pose + 1) / poses;
		const lift = drive === 'tool' || drive === 'jaw' || drive === 'send' ? 1 - stroke : 1;
		if (kind === 'park') {
			m.block(0, 0, 6, 23, 23, 2, iron);
			m.block(0, 0, 8, 19, 19, 1.4, enamel);
			for (const x of [-5, 0, 5]) m.block(x, 0, 9.4, 1.3, 12, 0.6, dark);
		} else if (kind === 'query' || kind === 'hit' || kind === 'miss') {
			const send = kind === 'query';
			feed(m, send ? 2 : 0, drive === (send ? 'inlet' : 'belt' + facing) ? tread : -1,
				send ? -1 : 1, send ? 'in' : kind === 'hit' ? 'found' : 'miss');
			transfer(m, kind, send ? lift : drive === 'return' ? stroke : 0, gate, drive === 'keys' ? pose : undefined);
		} else if (kind === 'router' || kind === 'splitter') {
			// A Router has an outlet straight on and one on each side. A Splitter has a lane for each of its two results.
			const found = Math.floor(ports / 4), miss = ports % 4;
			for (const side of kind === 'router' ? [0, 1, 3] : new Set([found, miss]))
				feed(m, side, drive === 'out' + side ? tread : -1, 1, side === found ? side === miss ? 'both' : 'found' : 'miss');
			feed(m, 2, drive === 'inlet' ? tread : -1, -1, 'in');
			if (kind === 'splitter') branchTable(m, new Set([found, miss]));
			else junction(m, drive, drive.startsWith('sort') ? stroke : 0, count, scene, true);
		} else if (kind === 'turn' && (!ports || ports === 1 << ((facing + 2) % 4))) {
			straight(m, drive.startsWith('belt') ? tread : -1);
		} else {
			for (let side = 0; side < 4; side++) {
				const direction = (facing + side) % 4;
				const out = ['ethernet', 'turn', 'pack', 'merge'].includes(kind) && side === 0;
				if (out || (ports & (1 << direction)))
					feed(m, side, drive === 'belt' + direction ? tread : -1, out ? 1 : -1, out ? 'through' : 'in');
			}
			if (kind === 'reply') {
				rotate(scene, start, -facing * Math.PI / 2);
				reply(m, lift, gate);
				return;
			}
			if (kind === 'pack') {
				const file = drive === 'file' || drive === 'file-sill' || drive === 'file-witness' ? (pose + 1) / 4 : undefined;
				pack(m, lift, count, scene, file);
				if (drive === 'witness' || drive === 'file-witness') packWitness(m);
			}
			if (kind === 'merge') mergeTray(m, drive === 'tool' ? pose : 0);
			// A lift that raises trays rests down, ready for the next, like a Query's return well.
			if (kind === 'ethernet') intake(m, drive === 'tool' ? stroke : 0);
			if (kind === 'turn') junction(m, drive, drive === 'tool' ? stroke : 0, count, scene, false);
			if (kind === 'empty') {
				m.block(0, 0, 6, 17, 17, 6, 0x973827);
				m.block(0, 0, 12, 16, 16, 1 + 4 * lift, red);
				m.block(0, 0, 13 + 4 * lift, 12, 4, 1, cream);
			}
		}
		rotate(scene, start, -facing * Math.PI / 2);
		if (drive === 'jaw') for (let i = start; i < count(); i++) {
			const mesh = scene.children[i];
			mesh.visible = !!mesh.userData.stamp || !!mesh.userData.jaw && mesh.position.x > 0 && mesh.position.z > 0;
		}
		if (drive === 'file-sill') for (let i = start; i < count(); i++) {
			const mesh = scene.children[i];
			mesh.visible = !!mesh.userData.filingSill && mesh.position.x + mesh.position.z > 1;
		}
	}, 104, 80, 52, 46, 4).data;
}
