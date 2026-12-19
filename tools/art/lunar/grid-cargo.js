import * as T from 'three';
import { releaseFrame } from './models.js';
import { finish } from './clockwork.js';
import { dark, iron, ivory, lamp, nickel, tau } from './mechanics.js';

// Each side projects to (±12, 7). The runners and slats follow the
// same shop axes as the table, rollers and lift guides.
const side = 12 * Math.SQRT2;
const deck = 5;
const enamel = [0xa343ff, 0x25cb62, 0xff6b14];
const tankColors = [0x0caea5, 0xa448ff, 0xff581d];

function pallet({ block }) {
	block(0, 0, 0, side, side, 1.2, dark);
	const pitch = side / 4;
	for (const s of [-1, 0, 1]) block(0, s * (side / 2 - 1.6), 1.2, side, 3.2, 1.8, 0xbb7346);
	block(0, 0, 3, side, side, 0.5, dark);
	for (let n = 0; n < 4; n++) {
		const x = (n - 1.5) * pitch;
		block(x, 0, 3.5, pitch - 1, side, deck - 3.5, 0xffbe80);
	}
}

function ticket({ block, box }) {
	// A white paper bundle with a shaded seam, a folded address slip
	// and a vermilion seal. No machinery is baked into the shipment.
	block(0, 0, deck, 14, 13.8, 5.6, 0xf3e7c9);
	block(0, 0, 10.6, 14.2, 14, 0.7, 0xad8969);
	block(0, 0, 11.3, 14.8, 14.5, 1.8, ivory);
	box(0, 0, 13.1, 14.8, 14.5, 0.4, lamp(0xfff9e6));
	for (const [z, w] of [[-3, 10], [0, 7]]) box(w / 2 - 5, z, 13.5, w, 1.7, 0.3, lamp(dark));
	box(3.4, 3.5, 13.5, 4, 3.5, 0.5, lamp(0xcf423b));
}

function pipe({ part, block }, color, bands = 0) {
	// The pipe lies along +Z. Its two flanges rest on the slats and
	// the dark recessed bore remains visible from the front of the deck.
	const r = 6.6;
	const height = deck + r;
	const paint = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.33 });
	function sleeve(radius, z, length, material, open = false) {
		const tube = new T.CylinderGeometry(radius, radius, length, 48, 1, open);
		part(tube, 0, z, height, material).rotation.x = Math.PI / 2;
	}
	sleeve(5.55, 0, 13, paint, true);
	for (let i = 0; i < bands; i++) sleeve(5.85, (i - (bands - 1) / 2) * 2.35, 1.06, finish(nickel), true);
	for (const end of [-1, 1]) {
		const flange = new T.Shape().absarc(0, 0, r, 0, tau, false);
		flange.holes.push(new T.Path().absarc(0, 0, 3.9, 0, tau, true));
		const lip = new T.ExtrudeGeometry(flange, { depth: 1.4, bevelEnabled: false, curveSegments: 24 });
		part(lip, 0, end * 7.35 - 0.7, height, finish(nickel));
		sleeve(5.9, end * 6.25, 0.8, finish(iron));
		block(end * 6.2, 0, deck, 2.7, 9, 2.8, 0xc17f51);
	}
	sleeve(3.9, 6.7, 0.2, lamp(0x101520));
	part(new T.TorusGeometry(4.3, 0.48, 8, 36), 0, 8, height, lamp(ivory));
}

// Match the silver engine bell in pallet-parts, with the rolled lip
// inside a half-tile seat and the flared exit open at the top.
function nozzle({ post, ring, part }, reinforced = false) {
	post(0, 0, deck, 6, 1.6, 0xced6cb);
	post(0, 0, deck + 1.6, 3.6, 4.6, iron);
	ring(0, 0, deck + 3.3, 4.2, 1.25, 0xe55b37);
	function shell(points, material) {
		part(new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), 48), 0, 0, deck, material);
	}
	shell([[3.6, 5.4], [4.1, 8.2], [5.6, 11.1], [8.2, 14.1], [8.2, 14.6]], 0xced6cb);
	for (const [r, h] of [[4, 7.2], [5.1, 10.1]]) ring(0, 0, deck + h, r, 0.6, nickel);
	shell([[7.5, 14.6], [5.4, 11.9], [3.2, 7], [0, 7]], 0x101b28);
	ring(0, 0, deck + 14.6, 7.45, 1, lamp(0xecf2ef));
	if (reinforced) ring(0, 0, deck + 11.2, 5.75, 1.25, finish(nickel));
}

function fins({ part, block }) {
	// Two upright swept fins in staggered slots along the shop axes.
	for (const s of [-1, 1]) {
		const z = -s * 3.4;
		block(s * 4.5, z, deck, 7.8, 5, 2, iron);
		function plate(points, color, offset, depth) {
			const profile = new T.Shape(points.map(([x, h]) => new T.Vector2(s * x, h)));
			part(new T.ExtrudeGeometry(profile, { depth, bevelEnabled: false }), 0, z + offset, deck, color);
		}
		plate([[0.7, 2], [8.2, 2], [8.2, 6], [2.7, 16], [0.7, 16]], 0x5ea8e8, -1.7, 3.4);
		plate([[0.7, 4], [8.2, 4], [7.9, 6.5], [0.7, 6.5]], lamp(0xfff6d9), 1.7, 0.4);
		plate([[6.2, 6.5], [7.9, 6.5], [2.7, 16], [1, 16]], lamp(0x9dc8e1), 1.7, 0.4);
	}
}

function receipt({ block, box }) {
	// A short green-bound docket. The tick follows the two print axes.
	block(0, 0, deck, 15, 15, 5, 0x198767);
	block(0, 0, deck + 5, 15.6, 15.6, 2, ivory);
	box(0, 0, deck + 7, 15.6, 15.6, 0.5, lamp(0xfff9e6));
	const ink = lamp(0x197448);
	box(-3.1, 4.1, deck + 7.5, 5.8, 3.6, 0.4, ink);
	box(1.6, 0, deck + 7.5, 3.6, 11.8, 0.4, ink);
}

// Cyanotype binder on the same half-tile carrier. One to three brass
// tabs stand proud of the spine for the rows this plan still references.
function drawing({ block, shaft, box }, engine, keys) {
	const field = engine ? 0x075d70 : 0x1c61a8, edge = engine ? 0x90f2d7 : 0x4ac9ff, paper = lamp(0xfff9db);
	block(0, 0, deck, 16, 16, 1.5, iron);
	block(0, 0, deck + 1.5, 15.5, 15.5, 4, engine ? 0xe0d6af : 0xd04732);
	block(0, 0, deck + 5.5, 16, 16, 3, field);
	// Two rolled edges, one flat drawing between. The blue sheet has
	// the outline of a bell or a finned hull in the paper's own axes.
	for (const side of [-1, 1]) {
		shaft(0, side * 6, deck + 9.5, 2.15, 15.5, edge, true);
		shaft(7.8, side * 6, deck + 9.5, 1.65, 0.6, paper, true);
	}
	const mark = (x, z, w, l) => box(x, z, deck + 8.55, w, l, 0.45, paper);
	if (engine) {
		mark(-4, 0, 2.8, 6.8);
		mark(0, 0, 5, 3.5);
		mark(4, 0, 3.5, 7);
	} else {
		mark(1.3, 0, 10, 3);
		mark(-3.3, 0, 2.5, 7);
	}
	block(0, 8, deck + 1.8, 16.2, 1, 6.9, field);
	for (let i = 0; i < keys; i++) {
		const x = (i - (keys - 1) / 2) * 5.6;
		block(x, 7, deck + 1, 4.2, 4.2, 11.5, 0xa86629);
		box(x, 7, deck + 12.65, 4.3, 4.8, 1.1, lamp(0xffdb65));
		box(x, 9.25, deck + 2, 3.2, 0.5, 9.5, lamp(0xffb732));
	}
}

// The press strips the pallet as it files each received sheet on its
// center die. Only the innermost collar remains above the guide.
function folio({ block, box }, count) {
	block(0, 0, 0, side, side, 1.4, iron);
	for (let i = 0; i < count; i++) {
		const y = 1.4 + 3.2 * i;
		block(0, 0, y, 16.6, 16.6, 2, i & 1 ? 0xc2ece1 : 0xffebbb);
		block(0, 0, y + 2, side, side, 1.2, 0x1266ad);
		box(-5 + 3.4 * i, 8, y + 0.2, 3.1, 1.3, 2.7, lamp(0xffbc45));
	}
	box(0, 0, 1.5 + count * 3.2, 10, 3, 0.5, lamp(0x95eaff));
}

function feedPage({ block, box }) {
	// Broad leaves under a flat binder. Step the exposed page corners
	// and cut a shadow line between leaves at the native art scale.
	block(0, 0, deck, 16, 15.2, 1.7, 0x394f55);
	for (let leaf = 0; leaf < 3; leaf++) {
		const x = leaf * 0.6 - 0.4, z = (leaf - 1) * 1.2, y = deck + 1.7 + leaf * 2.1;
		block(x, z, y, 14.8, 12.6, 1.45, leaf === 1 ? 0xdfcbb0 : ivory);
		block(x - 6.7, z, y, 1.4, 12.6, 1.75, 0x577275);
	}
	box(-5, 1, deck + 7.5, 4.2, 11.8, 1, 0x577275);
	box(2, 0.2, deck + 7.5, 5.8, 1.2, 0.5, 0x9ba092);
	box(1, 3.4, deck + 7.5, 3.8, 1.15, 0.5, 0x9ba092);
}

function headlineEdition({ block, box }) {
	// One proof sits upright in the shallow slot of a nickel holder.
	// The exposed edge and folded top corner retain the paper silhouette.
	block(0, 0, deck, 15, 9.4, 2.1, iron);
	for (const z of [-2.5, 2.5]) block(0, z, deck + 2.1, 14.4, 2.1, 1.45, nickel);
	block(-1.15, 0, deck + 2.2, 11.9, 2, 14.5, ivory);
	block(6, 0, deck + 2.2, 2.4, 2, 12.2, 0xe2d1b4);
	box(6, 0.75, deck + 14.15, 2.4, 0.65, 0.9, 0xbfad92);
	block(-0.9, 1.05, deck + 12.35, 8.2, 0.45, 1.6, 0x445052);
	for (const [y, width] of [[10, 9.3], [7.4, 6.5]])
		block(-1.5, 1.05, deck + y, width, 0.45, 0.85, 0x929089);
}

function kit({ block, box }) {
	// One closed carton represents the contents of a larger order.
	block(0, 0, deck, 15, 15, 10, 0xdf904c);
	block(0, 0, deck + 10, 15.5, 15.5, 2.2, 0xf7c278);
	box(0, 0, deck + 12.2, 3.6, 15.5, 0.4, iron);
	box(0, 7.85, deck + 7, 3.6, 0.45, 5.6, iron);
	box(4.6, 2.6, deck + 12.2, 4, 6, 0.4, lamp(0xfff9e6));
}

// Each family uses the same half-tile steel shoe and tapered shell.
// The porcelain collar has one, two or three index marks for the tank.
function cone({ post, part }, color, marks, reinforced = false) {
	post(0, 0, deck, 7.8, 1.5, iron);
	part(new T.CylinderGeometry(8.3, 8.3, 3.1, 48), 0, 0, deck + 3.05, lamp(0xfff6d9));
	for (let i = 0; i < marks; i++) {
		const a = Math.PI / 4 + (i - (marks - 1) / 2) * 0.47;
		part(new T.CylinderGeometry(8.4, 8.4, 2.5, 8, 1, true, a - 0.115, 0.23), 0, 0, deck + 3, lamp(dark));
	}
	const paint = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.2 });
	const profile = [[8.3, 4.6], [7.9, 7.8], [6.4, 11.6], [4.5, 15], [2.4, 18.3], [0.7, 20.6], [0, 21.2]];
	part(new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 48), 0, 0, deck, paint);
	// The porcelain foot encodes the tank. Reinforced nozzles need a
	// second load-bearing collar above it, visible even when stacked.
	if (reinforced) {
		part(new T.CylinderGeometry(8.15, 8.5, 2, 40), 0, 0, deck + 9.2, iron);
		part(new T.CylinderGeometry(7.5, 8.3, 3.5, 40), 0, 0, deck + 11.85, lamp(0xffcf60));
		part(new T.CylinderGeometry(6.45, 7.55, 1.3, 40), 0, 0, deck + 14.2, iron);
	}
}

// Turn each stack about the vertical shop axis. Heights are relative
// to the pallet deck, including the lip where the engine seats.
function shell({ part }, profile, color) {
	const points = profile.map(([r, y]) => new T.Vector2(r, y));
	return part(new T.LatheGeometry(points, 48), 0, 0, deck, color);
}

function rocket(m) {
	const red = new T.MeshStandardMaterial({ color: 0xf24737, emissive: 0x852b20 });
	// Four swept landing fins and a ceramic body with a smoked window band.
	for (let i = 0; i < 4; i++) {
		const path = new T.Shape();
		path.moveTo(3, 0);
		path.lineTo(8.35, 0);
		path.lineTo(8.35, 4);
		path.lineTo(3, 11);
		path.closePath();
		const fin = new T.ExtrudeGeometry(path, { depth: 2.7, bevelEnabled: false });
		fin.translate(0, 0, -1.35);
		m.part(fin, 0, 0, deck, red).rotation.y = i * Math.PI / 2;
	}
	shell(m, [[3.9, 0], [2.6, 4], [4.6, 5]], iron);
	rocketBody(m);
	shell(m, [[5.2, 19], [4.3, 21.8], [2.1, 25.4], [0, 28]], red);
}

function rocketBody(m) {
	shell(m, [[4.6, 5], [5.4, 9], [5.4, 13]], 0xfff6d9);
	shell(m, [[5.4, 13], [5.4, 16.5]], 0x194b75);
	shell(m, [[5.4, 16.5], [5.2, 19]], lamp(ivory));
}

function tankValve(m, y) {
	m.post(0, 0, y, 2.3, 2.8, nickel);
	m.post(0, 0, y + 2.8, 3.7, 1.5, 0xe3422d);
	m.post(0, 0, y + 4.3, 1.4, 0.4, iron);
}

function tank(m, variant) {
	// Strap a horizontal pressure bottle to two saddles. The fill valve
	// and shutoff wheel rise clear of the bottle's white end caps.
	const bottle = (profile, color) => {
		const body = shell(m, profile, color);
		body.position.y += 7.4;
		body.rotation.z = -Math.PI / 2;
	};
	bottle([[0, -8.4], [3.3, -8.2], [5.7, -6.7], [6.4, -4.3]], ivory);
	bottle([[6.4, -4.3], [6.4, 4.3]], variant === 'Cryogenic' ? 0xbfd7e0 : 0x44bda4);
	bottle([[6.4, 4.3], [5.7, 6.7], [3.3, 8.2], [0, 8.4]], ivory);
	for (const x of [-4.3, 4.3]) {
		m.block(x, 0, deck, 2.6, 13.8, 3.4, iron);
		m.ring(x, 0, deck + 7.4, 6.4, 0.68, iron, 'x');
	}
	tankValve(m, deck + 13);
	if (variant === 'Reinforced') m.ring(0, 0, deck + 7.4, 6.5, 0.9, nickel, 'x');
}

function engine(m) {
	// The packed engine stands on its exhaust bell. Two feed lines run
	// from the pump head down the sides of the combustion chamber.
	shell(m, [[7.6, 0], [7.6, 1.5], [5.1, 5], [3.4, 9]], 0x354a61);
	m.ring(0, 0, deck + 1.2, 7.45, 0.95, nickel);
	m.ring(0, 0, deck + 5.5, 4.9, 0.7, nickel);
	m.post(0, 0, deck + 8, 4.4, 2.5, 0xe27335);
	combustionChamber(m);
	m.post(0, 0, deck + 17.5, 5.9, 1.7, nickel);
	m.part(new T.TorusGeometry(5.1, 0.9, 8, 32), 0, 0, deck + 19.2, lamp(ivory)).rotation.x = Math.PI / 2;
	m.post(0, 0, deck + 19.2, 3.6, 2.2, iron);
	m.post(0, 0, deck + 21.4, 2, 0.5, ivory);
	for (const s of [-1, 1]) {
		m.pipe([[s * 3, 0, deck + 18], [s * 6.6, 0, deck + 16], [s * 6.6, 0, deck + 11], [s * 3, 0, deck + 9]], 1.2, lamp(0xff9851));
	}
}

function combustionChamber(m) {
	const blue = new T.MeshStandardMaterial({ color: 0x329dea, emissive: 0x164d7a });
	m.part(new T.CylinderGeometry(5.5, 5.5, 7, 32), 0, 0, deck + 14, blue);
}

function columnChamber(m, reinforced) {
	m.post(0, 0, deck + 8.1, 6.4, 2.4, nickel);
	combustionChamber(m);
	m.post(0, 0, deck + 17.4, 6.2, 1.8, nickel);
	m.post(0, 0, deck + 19.15, 4.25, 0.95, iron);
	m.post(0, 0, deck + 20.1, 2.7, 0.6, dark);
	if (reinforced) m.ring(0, 0, deck + 14, 5.5, 1.15, nickel);
}

function columnValve(m, bands) {
	const collar = deck + 5;
	m.shaft(0, 0, collar, 3.2, 16.6, iron, true);
	m.post(0, 0, deck + 1.4, 5, 7.5, nickel);
	for (const x of [-7.5, 7.5]) {
		m.shaft(x, 0, collar, 4.5, 1.35, nickel, true);
	}
	for (let i = 0; i < bands; i++) {
		m.ring(0, 0, deck + 3 + i * 1.8, 5, 0.5, iron);
	}
	tankValve(m, deck + 9);
	for (let i = 0; i < 4; i++) {
		const a = tau * i / 4;
		m.post(Math.cos(a) * 3.55, Math.sin(a) * 3.55, deck + 11.8, 0.8, 1.7, iron);
	}
}

const columnParts = {
	plan: m => drawing(m, false, 0),
	engine: m => engine(m),
	pipe: (m, bands) => pipe(m, 0x8296a4, bands),
	valve: (m, bands) => columnValve(m, bands),
	tank: (m, variant) => tank(m, variant),
	nozzle: (m, variant) => nozzle(m, variant === 'Reinforced'),
	cone: (m, variant) => cone(m, 0x929ea7, 0, variant === 'Reinforced'),
	body: (m, variant) => {
		m.post(0, 0, deck + 3.25, 4.9, 1.8, iron);
		rocketBody(m);
		m.post(0, 0, deck + 18.4, 4.8, 1.15, nickel);
		m.post(0, 0, deck + 19.4, 3.6, 0.2, dark);
		if (variant === 'Reinforced') m.ring(0, 0, deck + 11, 5.4, 0.95, nickel);
	},
	chamber: (m, variant) => columnChamber(m, variant === 'Reinforced'),
};

// An icon is a studio exposure of the registered part without its pallet.
// The released cargo sheet still uses the same position and full carrier.
export function blueprintColumnFrame(kind, variant, size, scale) {
	return releaseFrame((m, count, _, scene) => {
		const start = count();
		columnParts[kind](m, variant);
		for (const mesh of scene.children.slice(start)) {
			mesh.position.y -= deck;
			mesh.position.multiplyScalar(1.17);
			mesh.scale.multiplyScalar(1.17);
		}
	}, size, size, size / 2, 30, scale).data;
}

// Short rushes travel on a single turquoise spool. Full prints use
// a taller stack with vermilion flanges. Only the processed master
// carries a mint leader. The job's priority is a separate gate tab.
function reel(m, full, master) {
	const paint = full ? 0xe14830 : 0x00a8bc;
	const edge = full ? 0xff8250 : 0x58f5ff;
	const count = full ? 3 : 1;
	m.post(0, 0, deck, 7.2, 1.2, iron);
	let z = deck + 1.2;
	for (let i = 0; i < count; i++) {
		const stock = full ? 2.65 : 4.15;
		m.post(0, 0, z, 8.4, 1.05, paint);
		m.post(0, 0, z + 1.05, 7.3, stock, 0x242a36);
		// Dark film stock separates adjacent spools. Keep the bright
		// proof stripe exclusive to an actual delivered master.
		m.drum(0, 0, z + 1.25, 7.45, 0.7, master ? lamp(0x7ef3b6) : dark);
		m.drum(0, 0, z + stock + 1.05, 8.3, 1, i === count - 1 ? lamp(edge) : nickel);
		z += stock + 2.05;
	}
	m.post(0, 0, z, 8.2, 0.8, paint);
	m.ring(0, 0, z + 0.8, 7.85, 0.58, nickel);
	m.drum(0, 0, z + 0.8, 7.45, 0.4, lamp(master ? 0x9fffd1 : edge));
	for (let k = 0; k < 5; k++) {
		const a = tau * k / 5 + 0.39;
		m.post(Math.cos(a) * 4.9, Math.sin(a) * 4.9, z + 1.2, 1.64, 0.38, dark);
	}
	m.post(0, 0, z + 1.2, 2.5, 1.35, ivory);
	m.post(0, 0, z + 2.55, 1.35, 0.42, iron);
	// The paper seal folds straight down over the exposed edge.
	m.box(0, 7.8, deck + 2, 3.7, 1.05, z - deck - 1.1, lamp(master ? 0x56f5b2 : ivory));
}

// A drafting cage and its finished print share the locating pins and
// dimensions. The shop requests either a small nose study or a full
// finned vehicle. Their shapes stay legible under a priority tab.
function study(m, full, solid) {
	const rail = lamp(solid ? 0xaaffc6 : 0xffc250);
	const light = lamp(full ? 0xff984c : 0x60ffed);
	const color = full ? 0xfc4632 : 0x00bbc8;
	const tone = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.31 });
	const body = full ? 0x401d29 : 0x073e50;
	const radius = full ? 4.1 : 6.7;
	const shoulder = full ? 13.5 : 4.8;
	const tip = full ? 20.2 : 13.4;
	function stripe(height, radius, width, material) {
		m.part(new T.TorusGeometry(radius, width, 10, 48), 0, 0, deck + height, material).rotation.x = Math.PI / 2;
	}
	pallet(m);
	m.block(0, 0, deck, 15.9, 15.9, 1.6, iron);
	m.post(0, 0, deck + 1.6, 7.7, 1.2, dark);
	stripe(2.7, 7.3, 0.65, rail);
	for (const s of [-1, 1]) {
		m.box(s * 6.35, 7.8, deck + 0.1, 2.8, 1.6, 2.15, rail);
		m.box(7.8, s * 6.35, deck + 0.1, 1.6, 2.8, 2.15, rail);
	}
	if (full) {
		// Outriggers slot into the rim in all four deck directions.
		for (let n = 0; n < 4; n++) {
			const path = new T.Shape([[3, 3], [8.4, 3], [8.4, 5.4], [3, 10.5]]
				.map(([r, h]) => new T.Vector2(r, h)));
			const vane = new T.ExtrudeGeometry(path, { depth: 2.5, bevelEnabled: false });
			vane.translate(0, 0, -1.25);
			m.part(vane, 0, 0, deck, solid ? tone : 0x682333).rotation.y = n * tau / 4;
		}
		m.post(0, 0, deck + 2.8, 3.6, 1.4, nickel);
	}
	const foot = full ? 4.2 : 2.8;
	if (solid) {
		m.drum(0, 0, deck + foot, radius, shoulder - foot, lamp(ivory));
		if (full) {
			m.post(0, 0, deck + 9, radius + 0.15, 2.7, 0x143c55);
			m.drum(2.9, 2.9, deck + 9.45, 1.1, 1.9, lamp(0xa7f5fc));
		}
		shell(m, [[radius, shoulder], [radius * 0.73, shoulder + 3.4], [0, tip]], tone);
		// A silver cap catches the lamp above the smoked viewing band.
		if (!full) {
			shell(m, [[5.65, 7.5], [5.2, 8.6], [4.2, 9.65]], 0x103447);
			m.drum(0, 0, deck + 12, 1.65, 1.25, lamp(ivory));
		}
		stripe(shoulder, radius, 0.65, light);
	} else {
		// Dim, recessed core behind the luminous latitude rings. The
		// longitudinal ribs use the same world axes as the finished part.
		shell(m, [[radius - 1, foot], [radius - 1, shoulder], [0, tip - 0.9]], body);
		for (let n = 0; n < 4; n++) {
			const a = n * tau / 4;
			const x = radius * Math.cos(a), z = radius * Math.sin(a);
			m.pipe([[x, z, deck + foot], [x, z, deck + shoulder], [0, 0, deck + tip]], 0.67, light);
		}
		for (const h of full ? [foot, 9, shoulder] : [shoulder])
			stripe(h, radius, 0.72, light);
		stripe((shoulder + tip) / 2, radius * 0.56, 0.6, light);
	}
}

const cargo = [
	ticket, ...enamel.map((color) => (m) => pipe(m, color)), nozzle, fins, receipt, kit,
	...tankColors.map((color, i) => (m) => cone(m, color, i + 1)),
	rocket, tank, engine,
	...tankColors.map((color, i) => (m) => cone(m, color, i + 1, true)),
	...['rocket', 'engine'].flatMap(kind => [0, 1, 2, 3].map(n => m => drawing(m, kind === 'engine', n))),
];

// Each carrier supplies its own base.
const carriers = [
	...[1, 2, 3, 4].map(n => m => folio(m, n)),
	...[false, true].flatMap(master => [false, true].map(full => m => {
		pallet(m);
		reel(m, full, master);
	})),
	...[false, true].flatMap(solid => [false, true].map(full => m => study(m, full, solid))),
	...[feedPage, headlineEdition].map(load => m => {
		pallet(m);
		load(m);
	}),
];

export { ticket as gridTicket, receipt as gridReceipt, deck as gridBed };

export function gridCargoFrame(index, scale) {
	return releaseFrame((m) => {
		if (index >= cargo.length) return carriers[index - cargo.length](m);
		pallet(m);
		cargo[index](m);
	}, 32, 40, 16, 30, scale).data;
}

// The registered open inserts travel on this same bed. Project the top
// of the slats once so their half-tile contact stays on the native grid.
export function gridCargoBed(scale, reverse) {
	const origin = [16, 30];
	const seat = [origin[0], origin[1] - Math.round(deck * Math.cos(Math.asin(14 / 24)))];
	const { data } = releaseFrame((m, count, _, scene) => {
		const first = count();
		pallet(m);
		for (let i = first; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 32, 40, ...origin, scale);
	return { data, seat };
}
