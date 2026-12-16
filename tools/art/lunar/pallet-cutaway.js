// Open tools on a common pitch. +u runs through the cargo chamber. +v is
// always the near cheek. Swap the model axes before lighting the second view.
import { MeshBasicMaterial } from 'three';
import { releaseFrame } from './models.js';
import { lamp } from './mechanics.js';

const ink = 0x101922,
	iron = 0x313b42,
	slate = 0x47545a,
	steel = 0x79878a,
	nickel = 0xbfcac7,
	ceramic = 0xe9e6d2,
	blue = 0x4581b7,
	violet = 0x966c99,
	jade = 0x3c9669,
	vermilion = 0xae4942;
const finishes = [blue, violet, jade, vermilion];
const pitch = 24 * Math.SQRT2;
const signal = lamp(0x94fae3);
const ice = lamp(0xb7e7ff);
const shade = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const mask = new MeshBasicMaterial({ colorWrite: false });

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

// One smooth slide is machined into each tool. Its two plane faces stop at
// the exact shared pitch. 24 clear units across, load contact at h=18.
// Only the shorter, wider mounting shoe covers the deck's spring contacts.
function bed({ box, post, shaft, bar }, color) {
	box(0, 0, 3.5, 54, 50, 3, ink);
	for (const s of [-1, 1]) box(0, s * 26, 3.5, 50, 2, 3, ink);
	box(0, 0, 6.5, 52, 52, 1.5, steel);
	box(0, 0, 8, 54, 50, 6, iron);
	box(0, 0, 14, 53, 49, 1.25, color);
	box(0, 0, 15.25, 51, 47, 0.9, nickel);
	box(0, 0, 8.5, 2 * pitch, 30.5, 7, iron);
	box(0, 0, 15.5, 2 * pitch, 31, 1.4, steel);
	box(0, 0, 16.9, 2 * pitch, 25, 1.1, ink);
	for (const side of [-1, 1]) {
		box(0, side * 10, 18, 2 * pitch, 1, 0.1, steel);
		// Truncated lips leave the joint open all the way through.
		for (const v of [-13.8, 13.8]) {
			box(side * 30, v, 16.9, 7.8, 3.5, 3, slate);
			box(side * 30, v, 19.9, 7.8, 3.5, 0.8, nickel);
		}
		for (const u of [-21, 21]) {
			box(u, side * 25, 7, 4, 3, 7.5, slate);
			shaft(u, side * 26.5, 10, 1.35, 1.5, nickel);
		}
		for (const v of [-20, 20]) post(side * 22, v, 16, 1.4, 1, steel);
		// Recessed shell along the back of the cargo nest.
		box(side * 19, -16, 16, 15, 6, 7.5, color);
		box(side * 19, -16, 23.5, 15, 5.5, 0.8, nickel);
	}
	box(0, -20, 16, 42, 13, 8, slate);
	box(0, -13.3, 16, 52, 2.5, 5, steel);
	for (const v of [-1, 1]) {
		// Enamel arrow stamps in the mouth. They point along the slide.
		for (const u of [-29, 24])
			bar([u, v * 5.7, 17.9], [u + 5.7, 0, 17.9], 1.28, ceramic);
	}
}

// This low fascia is in front of passing cargo. The open cut in its centre
// leaves the barcode and the bottom edge of the box in sight.
function cheek({ box, shaft }, color, phase) {
	box(0, 16, 16.1, 50, 7, 4.5, iron);
	box(0, 13.5, 20.6, 54, 2.8, 1.5, nickel);
	box(0, 22, 16.1, 37, 7, 2, slate);
	box(0, 25, 10.2, 34, 1.5, 6.8, color);
	box(0, 25.9, 11, 11, 0.6, 4.2, ink);
	box(0, 26.5, 11.7, 8, 0.6, 2.6, phase ? signal : nickel);
	for (const s of [-1, 1]) {
		box(s * 21, 16.7, 16.2, 10, 8, 7.8, color);
		box(s * 21, 16.7, 24, 10, 8, 1, steel);
		box(s * 21, 15.8, 25, 8, 4.4, 0.9, nickel);
		shaft(s * 21, 21, 20.2, 2.1, 2.5, iron);
		shaft(s * 21, 22, 20.2, 1.1, 1.5, nickel);
		for (let i = 0; i < 3; i++) box(s * (9 + i * 2.7), 26, 11, 1.3, 0.7, 4.8, ink);
	}
}

// Travelling optical comb. The carriage rides an exposed shaft along +u.
function filter({ box, post, shaft }, phase, split) {
	const u = [-18, -14, -6, 2, 13, 19][phase];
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
	box(u, 9.7, 42.8, 2.7, 0.5, 2.5, phase ? ice : nickel);
}

// Hydraulic press with a stepped cast column. The dies close on the parcel
// without driving their working face through the load or its carrier.
function assemble({ box, post, shaft }, phase, split) {
	const h = [47, 43, 38, 34, 36, 44][phase];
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
function clone({ box, post, shaft }, phase, split) {
	box(0, -21, 24, 42, 10, 10, jade);
	for (const s of [-1, 1]) {
		const u = s * 11;
		post(u, -20, 33, 5.5, 6, steel);
		post(u, -20, 39, 6.5, 10, jade);
	}
	split();
	for (const s of [-1, 1]) {
		const u = s * 11;
		const h = (s < 0 ? [44, 40, 33, 37, 42, 44] : [44, 44, 41, 37, 33, 39])[phase];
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
function router({ box, post, bar }, phase, split, route) {
	const hot = [0, 0.2, 0.68, 1, 0.88, 0.34][phase];
	const connected = (s) => route === 'both' || (s < 0 ? route === 'a' : route === 'b');
	box(0, -20, 24, 41, 12, 10, vermilion);
	post(0, -19, 34, 7, 8, iron);
	post(0, -19, 42, 7.5, 2, steel);
	post(0, -19, 44, 5.3, 2.2, vermilion);
	for (const s of [-1, 1]) {
		const enabled = connected(s);
		const lift = enabled ? hot : 0;
		const top = enabled ? 55 + 4 * lift : 42;
		const u = s * 16;
		post(u, -20, 31, 6.6, 8, iron);
		post(u, -20, 39, 3.7, top - 41, nickel);
		post(u, -20, top - 2, 6.6, 4, enabled ? vermilion : slate);
		post(u, -20, top + 2, 7, 1.3, nickel);
		post(u, -20, top + 3.3, 5.3, 1.2, ink);
		post(u, -20, top + 4.5, 3.9, 1, lift > 0.65 ? signal : enabled ? 0x65a37a : iron);
	}
	split();
	for (const s of [-1, 1]) {
		const lift = connected(s) ? hot : 0;
		const a = [s * 3, -18, 40];
		const b = [s * (5 + 11 * lift), -2 + 9 * lift, 42 - 4 * lift];
		const middle = a.map((v, i) => v + (b[i] - v) * 0.5);
		bar(middle, b, 3.4, nickel);
		bar(a, middle, 4.4, vermilion);
		post(...b, 4, 3, vermilion);
		post(b[0], b[1], b[2] + 3, 3.5, 1, lift ? ice : steel);
	}
}

const actions = [filter, assemble, clone, router];
function model(m, row, phase, axisZ, route, split) {
	const body = atAxis(m, axisZ);
	const color = finishes[row];
	bed(body, color);
	actions[row](body, phase, split, route);
	cheek(body, color, phase);
}

export function cutawayFrame(row, phase, axisZ, route, layer, reverse = false) {
	const stock = layer === 'stock';
	return releaseFrame(
		(m, first, move, scene) => {
			const start = first();
			let seam;
			// Each tool calls split after its rear supports and before its
			// working head. In the near pass those supports still mask any
			// head surfaces that would be hidden in the solid model.
			model(m, row, phase, axisZ, route, () => (seam = first()));
			for (let i = start; i < scene.children.length; i++) {
				const mesh = scene.children[i];
				// Keep depth testing enabled. The bake checks each visible
				// pass in both orders, with the depth mask always going first.
				mesh.renderOrder = reverse ? scene.children.length - i : i;
				if (stock) {
					mesh.position.multiplyScalar(0.42);
					mesh.scale.multiplyScalar(0.42);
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
