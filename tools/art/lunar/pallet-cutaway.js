// Open tools on a common pitch. +u runs through the cargo chamber. +v is
// always the near cheek. Swap the model axes before lighting the second view.
import { MeshBasicMaterial } from 'three';
import { releaseFrame } from './models.js';
import { lamp } from './mechanics.js';

const ink = 0x101922,
	iron = 0x313b42,
	slate = 0x47545a,
	steel = 0x889597,
	alloy = 0xb2b9b1,
	nickel = 0xd8ded4,
	ceramic = 0xe9e6d2,
	blue = 0x4581b7,
	violet = 0xa679a4,
	jade = 0x419f75,
	vermilion = 0xbb554a;
const cobalt = 0x4e799c;
const finishes = [blue, violet, jade, vermilion, cobalt];
const pitch = 24 * Math.SQRT2;
const signal = lamp(0x94fae3);
const ice = lamp(0xb7e7ff);
const shade = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const mask = new MeshBasicMaterial({ colorWrite: false });

// Alternate the shaft finish to separate the rollers on the shadow side.
import { rollerSteel, rollerPitch } from './roller-bed.js';
export { rollerSteel };

export function atAxis(m, axisZ) {
	const pt = (u, v, y) => (axisZ ? [v, u, y] : [u, v, y]);
	return {
		box(u, v, y, w, d, h, c) {
			const size = axisZ ? [d, w] : [w, d];
			const b = c.isMaterial ? m.box : m.block;
			return b(...pt(u, v, y), ...size, h, c);
		},
		post(u, v, y, r, h, c) {
			return (c.isMaterial ? m.drum : m.post)(...pt(u, v, y), r, h, c);
		},
		shaft(u, v, y, r, length, c, along = false) {
			return m.shaft(...pt(u, v, y), r, length, c, along !== axisZ);
		},
		bar(a, b, r, c) {
			const mesh = m.strut(pt(...a), pt(...b), r, c.isMaterial ? nickel : c);
			if (c.isMaterial) mesh.material = c;
			return mesh;
		},
	};
}

// A common cast shoe fills the entire cell. Its base overlaps the adjacent
// casting by one art pixel. Both roller channels end on the very same plane.
function bed({ box, post, shaft, bar }, color) {
	const span = pitch * 2;
	box(0, 0, 3.5, span + 1.5, span + 1.5, 3, ink);
	// All tools have a replaceable enamel shell. The pale cast rim
	// separates it from the dark host socket and the graphite channel.
	box(0, 0, 6.5, span + 0.5, span + 0.5, 2, steel);
	box(0, 0, 8.5, span, span, 5.3, color);
	box(0, 0, 13.8, span, span - 1, 1.7, nickel);
	box(0, 0, 15.5, span, span - 3, 0.6, alloy);

	// Inboard transfer rollers and two equal hoist pockets. The carriage
	// meets the load at 18, level with the joint and both nickel rails.
	box(0, 0, 16.1, span, 26, 0.4, ink);
	for (let i = -2; i <= 2; i++) shaft(i * rollerPitch, 0, 16.45, 1.55, 20.8, rollerSteel(i));
	for (const side of [-1, 1]) {
		box(0, side * 11.4, 16.5, span, 1.7, 1.5, ceramic);
		box(0, side * 14.25, 16.1, span, 4, 3.1, iron);
		box(0, side * 14.25, 19.2, span, 3.9, 1, alloy);
		const u = side * 22.7;
		box(u, 0, 16.5, 21, 21, 0.7, nickel);
		box(u, 0, 17.2, 18, 18, 0.4, ink);
		for (const v of [-1, 1]) {
			// The small rollers on the lift end flush with the transfer bed.
			shaft(u + v * 6.8, 0, 17.05, 0.95, 16.5, steel);
			bar([u - 3.2, v * 5.7, 17.95], [u + 2.5, 0, 17.95], 1.28, ceramic);
			// Stepped shoulders meet the next tool without exposed deck.
			box(side * 29.75, v * 23.3, 16.1, 8.3, 14.4, 3.7, steel);
			box(side * 29.75, v * 23.3, 19.8, 8.3, 14, 1.1, nickel);
			post(side * 30, v * 27, 20.9, 1.65, 0.9, ink);
		}
		box(side * 18, -16.65, 16.1, 15, 6.5, 7.4, color);
		box(side * 18, -16.65, 23.5, 15, 6, 0.8, nickel);
		// End plates run continuously along the perimeter of the line.
		box(0, side * 31, 16.1, span, 3.8, 1.2, color);
		for (const d of [-1, 1]) {
			box(d * 23.5, side * pitch, 8, 6, 1.2, 6.5, slate);
			shaft(d * 23.5, side * (pitch + 0.7), 11, 1.4, 0.8, nickel);
		}
	}
	box(0, -20, 16.1, 42, 13, 7.9, alloy);
	box(0, -13.3, 16.1, 51, 2.5, 4.9, nickel);
}

// This low fascia is in front of passing cargo. The open cut in its centre
// leaves the barcode and the bottom edge of the box in sight.
function cheek({ box, shaft }, color, phase) {
	box(0, 16, 16.1, 50, 7, 4.5, iron);
	box(0, 13.5, 20.6, 54, 2.8, 1.5, nickel);
	box(0, 22, 16.1, 37, 7, 2, color);
	box(0, 32.8, 11.5, 34, 2.7, 5.5, color);
	box(0, 34.4, 11, 11, 0.6, 4.2, ink);
	box(0, 35, 11.7, 8, 0.6, 2.6, phase ? signal : nickel);
	for (const s of [-1, 1]) {
		box(s * 21, 16.7, 16.2, 10, 8, 7.8, color);
		box(s * 21, 16.7, 24, 10, 8, 1, steel);
		box(s * 21, 15.8, 25, 8, 4.4, 0.9, nickel);
		shaft(s * 21, 21, 20.2, 2.1, 2.5, iron);
		shaft(s * 21, 22, 20.2, 1.1, 1.5, nickel);
		for (let i = 0; i < 3; i++) box(s * (9 + i * 2.7), 34.65, 11, 1.3, 0.7, 4.8, ink);
	}
}

// Travelling optical comb. The carriage rides an exposed shaft along +u.
function filter({ box, post, shaft }, phase, split, route, sweep) {
	const u = sweep === undefined ? [-18, -14, -6, 2, 13, 19][phase] : -18 + 37 * sweep;
	box(0, -21.5, 24, 52, 10, 10, blue);
	for (const s of [-1, 1]) {
		box(23.5 * s, -21, 34, 6, 12, 8, steel);
		post(23.5 * s, -21, 42, 1.5, 1.5, nickel);
	}
	shaft(0, -21, 38, 2, 50, nickel, true);
	box(u, -20, 28, 11, 11, 15, blue);
	box(u, -20, 43, 13, 12, 2, nickel);
	split();
	box(u, -9.5, 45, 11, 32, 6, blue);
	box(u, -9.5, 51, 8, 31, 1, 0x79acd0);
	box(u, -18, 52, 6, 9, 2, steel);
	for (let i = -2; i <= 2; i++) box(u, -5 + i * 3, 52, 5, 1.1, 0.75, iron);
	box(u, -2.5, 40, 7.5, 21, 5, steel);
	box(u, -2.5, 37, 6.5, 20, 3, ink);
	box(u, -2.5, 35.5, 5, 19, 1.5, phase ? ice : blue);
	box(u, 7, 39, 10, 4, 10, blue);
	shaft(u, 9.1, 44, 2.6, 1, ink);
	// The lens seats on the socket face at v=9.6. Penetrating the rim
	// exposes a depth tie on the edge during the optical sweep.
	box(u, 9.775, 42.8, 2.7, 0.35, 2.5, phase ? ice : nickel);
}

// Hydraulic press with a stepped cast column. The dies close on the parcel
// without driving their working face through the load or its carrier.
function assemble({ box, post, shaft }, phase, split, route, sweep) {
	// Leave the raised revision tab visible under the closed shoe.
	const h = sweep === undefined ? [47, 43, 39, 36, 37, 44][phase] : 47 - 11 * sweep;
	box(0, -20.5, 24, 23, 13, 28, violet);
	box(0, -20, 51, 26, 15, 4, steel);
	for (const s of [-1, 1]) {
		post(s * 12, -18, 24, 2.5, 29, nickel);
		post(s * 12, -18, 26, 4, 10, iron);
	}
	split();
	box(0, -10, 52, 17, 26, 7, violet);
	post(0, 0, 52, 12, 6, violet);
	post(0, 0, 58, 12.5, 1.6, nickel);
	post(0, 0, 59.6, 10.5, 2.2, iron);
	post(0, 0, 61.8, 7, 2, violet);
	post(0, 0, 63.8, 3.5, 1.4, phase === 3 ? signal : nickel);
	post(0, -1.75, h + 5, 5, 51 - h, nickel);
	post(0, -1.75, h + 4, 7.5, 3, violet);
	box(0, -1.75, h + 1, 18, 14, 4, steel);
	box(0, -1.75, h, 16, 13, 1.2, ceramic);
	for (const s of [-1, 1]) {
		shaft(s * 6, 5.25, h + 3, 1.3, 1.2, iron);
		box(s * 5, 9.1, 53, 1.8, 1, 4, ink);
	}
}

// Two copying heads cycle in sequence. The drum over the incoming half
// reads the original and the drum over the far half stamps the copy.
function clone({ box, post, shaft }, phase, split, route, sweep) {
	box(0, -21, 24, 42, 10, 10, jade);
	for (const s of [-1, 1]) {
		const u = s * 11;
		post(u, -20, 33, 5.5, 6, steel);
		post(u, -20, 39, 6.5, 10, jade);
	}
	split();
	for (const s of [-1, 1]) {
		const u = s * 11;
		// A complete cycle spans three beats. The receiver descends
		// while the reader retracts. Both are parked at either end.
		const h = sweep === undefined
			? (s < 0 ? [44, 41, 36, 39, 42, 44] : [44, 44, 41, 39, 36, 40])[phase]
			: 44 - 8 * Math.max(0, 1 - Math.abs(3 * sweep - (s < 0 ? 1 : 2)));
		box(u, -11, 47, 11, 23, 6, jade);
		post(u, 0, 46, 9, 7.5, jade);
		post(u, 0, 53.5, 9.55, 1.5, nickel);
		post(u, 0, 55, 7.7, 1.2, iron);
		post(u, 0, 56.2, 5.6, 1.5, h < 38 ? signal : jade);
		post(u, 0, h + 2, 4, 47 - h, nickel);
		post(u, 0, h + 1, 7, 3.8, jade);
		post(u, 0, h, 6.8, 1.2, h < 38 ? signal : steel);
		shaft(u, 7.5, 50, 1.8, 2.2, nickel);
	}
}

// A two-throw selector. A and B have an independent receiver, so a parallel
// route can close both contacts. The blade clears the opening on the way back.
function router({ box, post, bar }, phase, split, route, sweep) {
	const hot = sweep ?? [0, 0.2, 0.68, 1, 0.88, 0.34][phase];
	const selected = (s) => route === 'both' ||
		(s < 0 ? route === 'a' || route === 'solo' : route === 'b' || route === 'soloB');
	box(0, -20, 24, 41, 12, 10, vermilion);
	post(0, -19, 34, 7, 8, iron);
	post(0, -19, 42, 7.5, 2, steel);
	post(0, -19, 44, 5.3, 2.2, vermilion);
	for (const s of [-1, 1]) {
		// Switching one order must not retract the other installed
		// receiver. Only an absent secondary outlet folds into the base.
		const enabled = selected(s);
		const fitted = enabled || (sweep !== undefined && route !== 'solo' && route !== 'soloB');
		const lift = enabled ? hot : 0;
		const top = fitted ? 55 + 4 * lift : 42;
		const u = s * 16;
		post(u, -20, 31, 6.6, 8, iron);
		post(u, -20, 39, 3.7, top - 41, nickel);
		post(u, -20, top - 2, 6.6, 4, fitted ? vermilion : slate);
		post(u, -20, top + 2, 7, 1.3, nickel);
		post(u, -20, top + 3.3, 5.3, 1.2, ink);
		post(u, -20, top + 4.5, 3.9, 1, lift > 0.65 ? signal : enabled ? 0x65a37a : iron);
	}
	split();
	for (const s of [-1, 1]) {
		const lift = selected(s) ? hot : 0;
		const a = [s * 3, -18, 40];
		const b = [s * (5 + 11 * lift), -2 + 9 * lift, 42 - 4 * lift];
		const middle = a.map((v, i) => v + (b[i] - v) * 0.5);
		bar(middle, b, 3.4, nickel);
		bar(a, middle, 4.4, vermilion);
		post(...b, 4, 3, vermilion);
		post(b[0], b[1], b[2] + 3, 3.5, 1, lift ? ice : steel);
	}
}

// The Store head addresses an incoming row. A double-acting horizontal
// shuttle lowers a single write shoe, then retracts for the outgoing call.
// A twin-post punch. The pale crosshead rides down the exposed rods,
// leaving a clear view of the load through the open side of the yoke.
function store({ box, shaft, post, bar }, phase, split, route, sweep) {
	const stroke = sweep ?? [0, 0.19, 0.58, 1, 0.76, 0.34][phase];
	const h = 51 - 15 * stroke;
	const brass = 0xc28a4b;
	box(0, -21, 24, 42, 10, 9, cobalt);
	box(0, -21, 33, 42, 10, 1.5, iron);
	for (const side of [-1, 1]) {
		const x = side * 14;
		post(x, -20, 34.5, 4.9, 3, brass);
		post(x, -20, 37.5, 2.9, 19, nickel);
		post(x, -20, 56.5, 4, 2, iron);
		post(x, -20, h + 2, 4.6, 4, cobalt);
	}
	box(0, -20, 58.5, 38, 10, 2.5, iron);
	box(0, -20, 61, 36, 10, 1, steel);
	box(0, -20, 62, 35, 9, 1, cobalt);
	for (const u of [-14, 14]) post(u, -20, 63, 2.5, 1.5, nickel);
	// The pressure gauge reads the actual descent, including a partial
	// stroke. Its needle rides above the moving head on the fixed beam.
	shaft(0, -19, 66, 8.4, 7.5, iron);
	shaft(0, -15, 66, 7.5, 1.4, brass);
	shaft(0, -14, 66, 6.3, 1, ceramic);
	const angle = (stroke - 0.5) * Math.PI * 0.95;
	bar([0, -13, 65], [Math.sin(angle) * 5, -13, 65 + Math.cos(angle) * 5.2], 1.08, ink);
	shaft(0, -12, 65, 1.6, 1.5, vermilion);
	split();
	box(0, -20, h + 3, 28, 9, 4, cobalt);
	box(0, -9, h + 3.2, 17, 24, 3.8, cobalt);
	box(0, -9, h + 7, 17, 24, 1.2, nickel);
	box(0, -9, h + 8.2, 14, 22, 1, cobalt);
	for (let i = 0; i < 3; i++)
		box(0, -14 + i * 5, h + 9.2, 10, 2.7, 0.8, i < Math.round(3 * stroke) ? ice : ink);
	post(0, 0, h + 1, 4.5, 2.2, brass);
	box(0, -1, h, 16, 9, 1.5, stroke >= 0.9 ? ice : nickel);
	box(0, -1, h + 1.5, 16, 9, 1.2, iron);
	for (const side of [-1, 1]) shaft(side * 5, 3.4, h + 5, 1.5, 1.8, brass);
}

const actions = [filter, assemble, clone, router, store];
function model(m, row, phase, axisZ, route, split, sweep) {
	const body = atAxis(m, axisZ);
	const color = finishes[row];
	bed(body, color);
	actions[row](body, phase, split, route, sweep);
	cheek(body, color, phase);
}

export function cutawayFrame(row, phase, axisZ, route, layer, reverse = false, sweep) {
	const stock = layer === 'stock';
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			let seam;
			// Each tool calls split after its rear supports and before its
			// working head. In the near pass those supports still mask any
			// head surfaces that would be hidden in the solid model.
			model(m, row, phase, axisZ, route, () => (seam = first()), sweep);
			for (let i = start; i < scene.children.length; i++) {
				const mesh = scene.children[i];
				// Keep depth testing enabled. The bake checks each visible
				// pass in both orders, with the depth mask always going first.
				mesh.renderOrder = reverse ? scene.children.length - i : i;
				if (stock) {
					mesh.position.multiplyScalar(0.38);
					mesh.scale.multiplyScalar(0.38);
				} else if (layer === 'front' && i < seam) {
					mesh.renderOrder = -1;
					mesh.material = mask;
				} else if (layer === 'back' && i >= seam) {
					mesh.material = shade;
				}
			}
		},
		stock ? 40 : 104,
		stock ? 44 : 112,
		stock ? 20 : 52,
		stock ? 32 : 80,
		6,
	).data;
}
