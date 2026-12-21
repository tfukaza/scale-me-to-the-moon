// All dimensions use the floor's model units. Z faces the left of the screen.
import * as T from 'three';
import { brokerShutter, gateLens, gatePose, rabbitLift, rimHeight, rollerHeight } from './infrastructure.js';

const iron = 0x283438,
	dark = 0x151f26,
	nickel = 0x98aba8,
	porcelain = 0xdadbd0,
	paint = 0xe88556,
	edge = 0xffb787,
	oxide = 0x994734,
	bronze = 0xbc8763,
	worn = 0x657774;
const tau = 2 * Math.PI;

// Fixed mottling, pits, fine scoring and runoff. Keep material wear glued to the part.
function foundryMap() {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 1024;
	const g = canvas.getContext('2d');
	let seed = 71;
	const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
	g.fillStyle = '#fafafa';
	g.fillRect(0, 0, 1024, 1024);
	for (let i = 0; i < 460; i++) {
		const x = rand() * 1024,
			y = rand() * 1024,
			r = 5 + rand() ** 4 * 85;
		const stain = g.createRadialGradient(x, y, 0, x, y, r);
		stain.addColorStop(0, 'rgba(50,37,28,' + rand() * 0.36 + ')');
		stain.addColorStop(1, 'rgba(55,46,33,0)');
		g.fillStyle = stain;
		g.fillRect(x - r, y - r, r * 2, r * 2);
	}
	for (let i = 0; i < 23500; i++) {
		g.fillStyle = i % 3 ? '#33291936' : '#ffffff94';
		g.fillRect(rand() * 1024, rand() * 1024, rand() * 4, 1 + rand() ** 20 * 55);
	}
	const tex = new T.CanvasTexture(canvas);
	tex.wrapS = tex.wrapT = T.RepeatWrapping;
	return tex;
}
const surface = foundryMap();
const finishes = new Map();
export function finish(color) {
	if (!finishes.has(color))
		finishes.set(
			color,
			new T.MeshStandardMaterial({
				color,
				roughness: 0.61,
				metalness: 0.19,
				map: surface,
				bumpMap: surface,
				bumpScale: 0.14,
			}),
		);
	return finishes.get(color);
}

export function castings({ part, box, drum }) {
	const block = (x, z, y, w, d, h, c) => box(x, z, y, w, d, h, finish(c));
	const post = (x, z, y, r, h, c) => drum(x, z, y, r, h, finish(c));
	function shaft(x, z, y, r, len, c, side = false) {
		const m = post(x, z, y - len / 2, r, len, c);
		if (side) m.rotation.z = Math.PI / 2;
		else m.rotation.x = Math.PI / 2;
		return m;
	}
	function profile(shape, x, z, y, depth, c, side = false) {
		const geo = new T.ExtrudeGeometry(shape, {
			depth,
			bevelThickness: 0.16,
			bevelSize: 0.15,
			bevelSegments: 2,
			curveSegments: 36,
		});
		// Extrusion UVs use model units. Unwrap the rolled lip by arc length.
		const uv = geo.attributes.uv,
			pos = geo.attributes.position;
		for (let i = 0; i < uv.count; i++) {
			const u = pos.getX(i),
				v = pos.getY(i);
			if (Math.abs(geo.attributes.normal.getZ(i)) < 0.5)
				uv.setXY(i, pos.getZ(i) / 52, (Math.atan2(v, u) + Math.PI) / tau);
			else uv.setXY(i, u / 44 + 0.5, v / 44 + 0.5);
		}
		const m = part(geo, x, z, y, finish(c));
		if (side) m.rotation.y = Math.PI / 2;
		return m;
	}
	// Cut teeth and spoke windows into one wheel blank. A stepped boss holds the shaft.
	function wheel(x, z, y, r, teeth, c, angle, side = false) {
		const s = new T.Shape();
		for (let i = 0; i < teeth; i++)
			for (const [k, f] of [
				[0, 0.86],
				[0.22, 0.86],
				[0.32, 1],
				[0.65, 1],
				[0.75, 0.86],
			]) {
				const a = ((i + k) * tau) / teeth;
				s[i || k ? 'lineTo' : 'moveTo'](r * f * Math.cos(a), r * f * Math.sin(a));
			}
		s.closePath();
		const spokes = 6;
		for (let i = 0; i < spokes; i++) {
			const a = (i * tau) / spokes + 0.11,
				b = ((i + 1) * tau) / spokes - 0.11;
			const hole = new T.Path();
			hole.absarc(0, 0, r * 0.69, a, b, false);
			hole.absarc(0, 0, r * 0.32, b - 0.1, a + 0.1, true);
			hole.closePath();
			s.holes.push(hole);
		}
		const m = profile(s, x, z, y, 1.8, c, side);
		m.rotateZ(angle);
		shaft(x, z, y, r * 0.24, 5, iron, side);
		shaft(x, z, y, r * 0.15, 6.2, nickel, side);
		shaft(x, z, y, r * 0.07, 6.7, dark, side);
	}
	function casting(x, z, y, w, h, d, r, c, eye = false) {
		const s = new T.Shape();
		s.moveTo(r, 0);
		s.lineTo(w - r, 0);
		s.quadraticCurveTo(w, 0, w, r);
		s.lineTo(w, h - r);
		s.quadraticCurveTo(w, h, w - r, h);
		s.lineTo(r, h);
		s.quadraticCurveTo(0, h, 0, h - r);
		s.lineTo(0, r);
		s.quadraticCurveTo(0, 0, r, 0);
		if (eye) {
			const hole = new T.Path();
			hole.moveTo(37, 13);
			hole.lineTo(37, 25);
			hole.lineTo(49, 25);
			hole.lineTo(49, 13);
			hole.closePath();
			s.holes.push(hole);
		}
		profile(s, x, z, y, d, c);
	}
	const smallScrew = (x, z, y, side = false) => {
		shaft(x, z, y, 0.96, 0.7, iron, side);
		shaft(x, z, y, 0.67, 1.05, nickel, side);
		const slot = block(
			x + (side ? 0.6 : 0),
			z + (side ? 0 : 0.6),
			y - 0.1,
			side ? 0.18 : 1.1,
			side ? 1.1 : 0.18,
			0.2,
			dark,
		);
		if (side) slot.rotation.x = -0.56;
		else slot.rotation.z = 0.56;
	};
	return { block, post, shaft, profile, wheel, casting, smallScrew };
}

function queueWell(block, right, offset) {
	const hatch = (u, v, y, w, d, h, c) =>
		right ? block(v, u, y + offset, d, w, h, c) : block(u, v, y + offset, w, d, h, c);
	hatch(-37, 42, 5.9, 19, 16, 0.5, iron);
	hatch(-37, 42, 6.4, 15.5, 13, 0.4, 0x060c10);
	for (const v of [35.8, 48.2]) {
		hatch(-37, v, 6.6, 17, 1, 2.8, iron);
		for (const u of [-42, -37, -32]) hatch(u, v, 6.65, 1, 1.4, 2.4, worn);
	}
	hatch(-45, 42, 6, 1, 14, 4, iron);
	hatch(-29, 42, 6, 1, 14, 2.85, nickel);
	for (const u of [-44, -30]) hatch(u, 42, 6.8, 0.6, 11, 0.4, right ? 0x317494 : 0x298567);
	for (const v of [35, 49]) {
		hatch(-37, v, 8.25, 18, 1.6, 1.9, worn);
		for (const u of [-44, -40, -36, -32]) hatch(u, v, 10.15, 2, 1.6, 0.36, right ? 0x7db9ed : 0x89e7bf);
	}
	hatch(-46, 42, 7.8, 2, 15, 3.4, iron);
	hatch(-46, 42, 11.2, 1.5, 11, 0.55, right ? 0x7db9ed : 0x89e7bf);
}

// The priority conveyor replaces only the rail. A common sump runs under
// both banks. Draw the near wall last so it hides falling boxes at depth.
export function conveyorRim(tools, front) {
	const { block, post, shaft } = castings(tools);
	const top = rimHeight;
	if (!front) {
		block(0, 0, 6, 64, 64, rabbitLift, dark);
		for (const x of [-30, 30])
			for (const z of [-30, 30]) {
				post(x, z, 6, 4, rabbitLift, nickel);
				for (const y of [6, 6 + rabbitLift - 3]) post(x, z, y, 4.5, 3, oxide);
			}
		block(-37, 42, 6, 19, 15, top - 9, iron);
		queueWell(block, false, top - rollerHeight);
		block(42, -37, 6, 15, 20, top - 5, iron);
		block(42, -37, top + 1, 14, 18, 1, worn);
		for (const z of [-41, -38, -35, -32]) block(42, z, top + 2, 9, 1, 0.4, dark);
		block(42, -27, top, 14, 2, 4, oxide);
		block(42, -27, top + 4, 14, 2, 0.5, nickel);
		// Transfer table where the two straight tracks meet.
		post(42, 42, 6, 7.3, top - 7, iron);
		post(42, 42, top - 1, 7.3, 1, worn);
		for (let j = -4; j <= 4; j += 2) block(42 + j, 42, top, 0.7, 9, 0.4, nickel);
	}
	for (const side of [false, true]) {
		const beam = (u, v, y, w, d, h, c) => (side ? block(v, u, y, d, w, h, c) : block(u, v, y, w, d, h, c));
		if (!front) {
			beam(3, 42, 6.8, 64, 14, 0.5, 0x060c10);
			beam(3, 33.4, 6, 64, 3, top - 5, iron);
			beam(3, 34.5, top, 64, 1.2, 1, nickel);
			beam(3, 33, top + 1, 64, 2, 1.8, dark);
			beam(3, 34, top + 2.7, 64, 0.7, 0.55, bronze);
			for (const u of [-28, -26, 33.9]) shaft(side ? 42 : u, side ? u : 42, top - 1, 0.94, 13, worn, side);
		} else {
			beam(10, 49, 6, 78, 2.2, top - 6, iron);
			beam(10, 49, top - 2, 78, 2.4, 2.3, worn);
			beam(10, 49, top + 0.3, 78, 2.3, 0.7, nickel);
			beam(10, 50, 7, 78, 0.8, 1.2, worn);
			for (let u = -18; u <= 27; u += 15) {
				beam(u, 50, 10, 12.5, 0.6, 7, dark);
				beam(u, 50.35, 11, 11.5, 0.45, 5.6, 0x435864);
				beam(u, gateLens.face, gateLens.base, gateLens.length, 0.3, 1, 0x8dc8cf);
				beam(u - 7.5, 49.4, 8, 1.2, 2.6, top - 7, iron);
				shaft(side ? 50.6 : u - 7.5, side ? u - 7.5 : 50.6, top - 2, 0.63, 0.9, nickel, side);
			}
			beam(42, 50, 9, 8, 1, top - 11, worn);
			beam(42, 50.5, 10, 5, 0.5, top - 13, dark);
		}
	}
}

// One reusable gate per orientation, rendered in the model's real light.
export function rollerGate(tools, side, frame, x = 0, z = 0, y = 0) {
	const { block, shaft } = castings(tools);
	const { height, open } = gatePose(frame);
	for (const sign of [-1, 1]) {
		const length = 6.6 - 6.25 * open;
		const v = sign * (6.75 - length / 2);
		for (const u of [-5, -1.7, 1.7, 5]) {
			shaft(
				x + (side ? v : u),
				z + (side ? u : v),
				y + height - 1.3,
				1.3,
				length,
				Math.abs(u) > 3 ? worn : nickel,
				side,
			);
		}
		const carrier = (u, v, h, w, d, t, c) =>
			block(x + (side ? v : u), z + (side ? u : v), y + h, side ? d : w, side ? w : d, t, c);
		carrier(0, sign * 6.9, height - 2.9, 13.7, 0.9, 3.4, iron);
		carrier(0, sign * 6.9, height + 0.5, 12.5, 0.9, 0.5, open ? 0x9feef1 : nickel);
		for (const u of [-4.8, 4.8]) carrier(u, sign * 6.95, -3.5, 1, 1, height + 1, bronze);
	}
}

export function clockwork(tools, name, phase, { idle = 0, shake = 0 } = {}) {
	const { part, pipe } = tools;
	const { block, post, shaft, wheel, casting, smallScrew } = castings(tools);
	if (name.startsWith('crate')) {
		const band = {
			neutral: 0xf1f1f1,
			request: 0x69eca0,
			reply: 0x66bcff,
			waiting: 0x86d9a5,
			urgent: 0xff8c35,
		}[name.slice(5)];
		const a = name === 'craterequest' || name === 'cratereply' ? 6.25 : 4.45;
		const plank = (2 * a) / 3,
			h = 1.65 * a;
		block(0, 0, 0, a * 2, a * 2, h, 0x4e3025);
		for (let i = -1; i <= 1; i++) {
			const wood = [0xc28854, 0xe0aa70, 0xbc804c][i + 1];
			block(i * plank, 0, h, plank - 0.23, 2 * a, 0.42, wood);
			for (const sign of [-1, 1]) {
				block(i * plank, sign * a, 0, plank - 0.19, 0.4, h, wood);
				block(sign * a, i * plank, 0, 0.4, plank - 0.19, h, wood);
			}
		}
		for (const i of [-1, 1]) {
			for (const j of [-1, 1]) block(i * a, j * a, 0, 1.1, 1.1, h + 1, 0xffd39a);
			for (const y of [0, h - 0.45]) {
				block(0, i * a, y, 2 * a, 1, 1.25, 0xf1c18a);
				block(i * a, 0, y, 1, 2 * a, 1.25, 0xf1c18a);
			}
			block(0, i * (a + 0.55), h / 2 - 0.6, a * 2, 0.55, 1.2, 0xffce91).rotation.z = 0.62;
			block(i * (a + 0.55), 0, h / 2 - 0.6, 0.55, a * 2, 1.2, 0xffce91).rotation.x = 0.62;
			block(0, i * (a + 0.9), h * 0.56, a * 0.82, 0.4, h * 0.55, band).userData.tape = true;
			for (const s of [-1, 1]) {
				shaft(s * a, i * (a + 0.6), h - 0.1, 0.22, 0.3, iron);
				shaft(i * (a + 0.6), s * a, h - 0.1, 0.22, 0.3, iron, true);
			}
		}
		block(0, 0, h + 0.55, a * 0.82, a * 2 + 1.7, 0.65, band).userData.tape = true;
		return;
	}
	// An 8-unit-wide crate rides the 16-unit perimeter of the foundation.
	if (name === 'rabbitRail' || name.startsWith('rabbitStudy')) {
		for (const side of [false, true]) {
			const beam = (u, v, y, w, d, h, c) => (side ? block(v, u, y, d, w, h, c) : block(u, v, y, w, d, h, c));
			beam(10, 42, 4, 78, 15, 3, dark);
			for (let i = -27; i <= 33; i += 3)
				shaft(side ? 42 : i, side ? i : 42, 7.4, 1.35, 13, i % 2 ? worn : nickel, side);
			for (const v of [35, 49]) {
				const len = v === 35 ? 64 : 78;
				beam(len / 2 - 29, v, 6, len, 1.5, 3, iron);
				beam(len / 2 - 29, v, 9, len, 1.4, 0.55, nickel);
				for (let t = -28; t < len - 29; t += 8) beam(t, v, 6, 1, 2, 3, bronze);
			}
		}
		post(42, 42, 7, 7, 1.6, worn);
		for (let j = -4; j <= 4; j += 2) block(42 + j, 42, 8.6, 0.7, 9, 0.4, nickel);
		// The wells are recessed in the platform, with raised guide lips.
		for (const right of [false, true]) {
			queueWell(block, right, 0);
		}
		if (name === 'rabbitRail') return;
	}
	// Independent strokes for an admitted delivery and a worker handoff.
	// Keyed on the twelve steps of the cycle. A phase between two steps is between their keys.
	const keyed = (keys) => {
		const step = Math.floor(phase), next = keys[step + 1] ?? keys[step];
		return keys[step] + (next - keys[step]) * (phase - step);
	};
	const intake = name.endsWith('Out')
		? 0
		: keyed([0, 0, 0.08, 0.32, 0.66, 0.92, 1, 0.96, 0.74, 0.45, 0.18, 0.05, 0]);
	const release = name.endsWith('In') ? 0 : keyed(brokerShutter);
	block(0, 0, 6, 67.8, 67.8, 4, iron);
	block(0, 0, 10, 67, 67, 1.4, nickel);
	block(-2, -2, 11, 56, 54, 29, dark);
	for (const x of [-30, 30])
		for (const z of [-30, 30]) {
			block(x, z, 11, 7, 7, 4, oxide);
			post(x, z, 14, 2.5, 26, worn);
			for (const y of [15, 17, 35, 38]) post(x, z, y, 3.4, 1.5, y === 17 ? bronze : iron);
		}
	// Intake press. The yoke and sprung dies descend as the ears retract.
	for (const x of [-22, -5]) {
		post(x, 29, 13, 1.1, 26, nickel);
		const coil = Array.from({ length: 113 }, (_, i) => {
			const a = (tau * i) / 16;
			return new T.Vector3(
				x + 1.86 * Math.cos(a),
				28 - 9 * intake + ((10 + 9 * intake) * i) / 112,
				29 + 1.86 * Math.sin(a),
			);
		});
		part(new T.TubeGeometry(new T.CatmullRomCurve3(coil), 154, 0.44, 8, false), 0, 0, 0, finish(bronze));
	}
	block(-13.5, 29, 24 - 9 * intake, 23, 7, 4, paint);
	block(-13.5, 29, 22 - 9 * intake, 21, 6, 2, nickel);
	block(-13.5, 29, 12, 23, 7, 2, worn);
	post(-13.5, 29, 27 - 9 * intake, 2.8, 14 + 9 * intake, nickel);
	// A sliding crank pin drives the press through a slotted crosshead.
	const pinY = 26 - 9 * intake;
	const angle = Math.asin((pinY - 24) / 7);
	wheel(12, 28, 24, 12, 24, bronze, angle);
	block(3, 32, pinY - 1, 19, 1.6, 2, nickel);
	for (const dy of [-2, 2]) block(17, 32, pinY + dy - 0.6, 10, 1.6, 1.2, nickel);
	block(22, 32, pinY - 2, 1.1, 1.6, 4, nickel);
	shaft(12 + 7 * Math.cos(angle), 32, pinY, 1.4, 3.6, bronze);
	// The side hatch rolls up into the lintel. A weight drops beside it.
	for (const z of [-20, 9]) {
		block(29, z, 11, 7, 4, 27, oxide);
		block(33.1, z, 12.1, 2, 2.6, 22.7, iron);
		block(34.3, z, 12.7, 1.2, 1.65, 21.8, 0xb4c2bb);
		for (const y of [14, 32]) smallScrew(35.1, z, y, true);
	}
	for (let i = 0; i < 6; i++) {
		const y = 12 + i * 3.8 + release * 21;
		if (y >= 35) continue;
		block(30, -5.5, y, 3, 25, Math.min(3.45, 35 - y), worn);
		// The nickel shoe marks the lower edge as it rises in the dark guide.
		if (!i) {
			block(31.6, -5.5, y + 0.15, 1.1, 23, 1.9, 0xcbd4ca);
			block(31.7, -5.5, y + 2.08, 0.9, 22.8, 0.85, nickel);
		}
	}
	block(31, -5.5, 35, 6, 34, 4, paint);
	for (const z of [16, 23]) post(30, z, 11, 0.75, 29, nickel);
	const counterweight = 28 - release * 15;
	block(31.3, 19.5, counterweight, 7.4, 10, 7, iron);
	block(35.1, 19.5, counterweight + 0.9, 1.9, 8.3, 5.1, 0xa3b4ae);
	block(36.12, 19.5, counterweight + 2.15, 0.65, 6.8, 2.25, worn);
	shaft(30, 19.5, 36, 4, 5, iron, true);
	// A low compressed-air tank fits behind the head.
	shaft(0, -21, 49, 12, 54, worn, true);
	for (const x of [-26, -16, 16, 26]) shaft(x, -21, 49, 12.8, 1.8, iron, true);
	shaft(28, -21, 49, 10, 2, bronze, true);
	shaft(30, -21, 49, 7, 2, iron, true);
	for (const x of [-22, 1]) {
		pipe(
			[
				[x, -20, 60],
				[x, -17, 67],
				[x, 1, 68],
				[x, 10, 63],
			],
			1.7,
			finish(bronze),
		);
	}
	// Rounded cast casing with an actual square aperture in the front wall.

	casting(-33, -10, 38, 66, 34, 39, 4, paint);
	casting(-33, 28, 38, 66, 34, 2, 4, oxide, true);
	casting(-33, 30, 38, 66, 34, 2, 4, paint, true);
	block(10, 29.6, 51.4, 11.3, 0.6, 11.3, porcelain);
	// Square porcelain eye shutter linked to the outgoing gate.
	if (release) block(10, 30.7, 63 - 10 * release, 11.6, 0.8, 10 * release, iron);
	for (const y of [41, 69]) block(0, 32.15, y, 57, 0.45, 0.48, edge);
	// Service panel: recessed jamb, clipped corners, key slots and an oil sight.

	for (const x of [-30, 30]) {
		for (const y of [42, 68]) smallScrew(x, 32.4, y);
		block(x, 32.2, 46, 0.5, 0.42, 18, oxide);
		block(x - Math.sign(x), 32.2, 46, 0.38, 0.36, 18, edge);
	}
	// Offset inspection hatch and a segmented liquid level behind smoked glass.
	casting(-26, 32.1, 46, 15.5, 18, 1, 1.8, oxide);
	casting(-25.5, 32.7, 46.5, 14.5, 17, 1, 0.9, paint);
	for (const x of [-23.4, -13]) for (const y of [48.5, 61.5]) smallScrew(x, 33.7, y);
	block(-18.3, 33.8, 48.5, 4.6, 0.85, 13, iron);
	for (let i = 0; i < 5; i++) {
		block(-18.3, 34.3, 49.4 + i * 2.3, 2.4, 0.5, 1.65, i < 3 + 2 * intake ? 0x87d8cb : worn);
		block(-14, 33.8, 50.5 + i * 2.2, i % 2 ? 1.2 : 2.3, 0.36, 0.35, oxide);
	}
	// Separate stepped bezel around the square indicator and its sliding shutter.
	for (const x of [3.45, 16.55]) block(x, 32.25, 50, 1.1, 0.75, 14, oxide);
	for (const y of [50, 63]) block(10, 32.25, y, 13, 0.75, 1, y === 63 ? oxide : edge);
	for (let i = 0; i < 4; i++) block(24, 32.3, 47 + 2 * i, 4, 0.6, 0.65, oxide);
	// Louvered fan housing with a mesh backing and riveted service straps.
	block(33.15, 7.5, 45, 1, 30, 21, oxide);
	block(33.85, 7.5, 46, 0.65, 28, 19, iron);
	for (let z = -5; z <= 20; z += 2) block(34.2, z, 47, 0.35, 0.42, 17, worn);
	for (let i = 0; i < 7; i++) {
		const blade = block(34.8, 7.5, 47 + i * 2.55, 2, 26, 0.85, i % 2 ? paint : 0xde7748);
		blade.rotation.z = 0.42 + 0.51 * shake;
	}
	for (const z of [-7, 22]) {
		block(34, z, 45, 1.6, 1.65, 21, paint);
		for (const y of [46, 64]) smallScrew(35, z, y, true);
	}
	for (const z of [-6, 25]) for (const y of [42, 68]) smallScrew(33.2, z, y, true);
	// Hinges and two lengths of high-pressure line coupling the rear accumulator to the top deck.
	for (const x of [-28, 24]) {
		shaft(x, -7, 72, 1.65, 7, bronze, true);
		for (const dx of [-2.6, 2.6]) shaft(x + dx, -7, 72, 2.1, 0.9, iron, true);
	}
	for (const x of [-20, -9]) {
		pipe(
			[
				[x, -26, 58],
				[x, -25, 68],
				[x, -20, 74],
				[x, -8, 75],
				[x, 1, 75],
				[x, 3, 72],
			],
			1.2,
			finish(bronze),
		);
		for (const z of [-13, -4]) shaft(x, z, 75, 1.7, 1.4, nickel);
		post(x, 3, 72, 2.4, 1.3, iron);
	}
	// Removable top hatch, return pipe and lifting hooks.
	block(20, 10, 72, 18, 29, 1, oxide);
	block(20, 10, 73 + 3.5 * Math.abs(shake), 16, 27, 0.55, paint);
	for (const x of [13, 27]) for (const z of [-1, 21]) post(x, z, 73.4, 0.85, 0.45, nickel);
	for (const z of [1, 18]) shaft(20, z, 74, 1.2, 11, worn, true);
	for (let i = 0; i < 6; i++) block(20, 4.5 + i * 2, 73.65, 9, 0.8, 0.25, oxide);
	for (const z of [-25, -16]) {
		pipe(
			[
				[28, z, 49],
				[34, z, 49],
				[35, z, 39],
				[34, z, 33],
				[29, z, 32],
			],
			1.1,
			finish(bronze),
		);
		for (const y of [40, 46]) post(35, z, y, 1.5, 1.2, iron);
	}
	// Cable, pulley, hooks and a chain on the sliding counterweight.
	for (const z of [17, 22]) {
		post(31, z, 29 - release * 15, 0.52, 8 + release * 15, dark);
		post(31, z, 27 - release * 15, 1.15, 1.7, nickel);
	}
	shaft(33, 19.5, 36, 3, 0.75, bronze, true);
	shaft(34, 19.5, 36, 1.35, 1.5, nickel, true);
	for (let i = 0; i < 8; i++) shaft(31.5, -16 + i * 3, 36.6, 0.5, 0.6, iron, true);
	for (const x of [-30, 30]) {
		for (const y of [19, 32]) post(x, 30, y, 2.9, 1.2, bronze);
		for (const dx of [-2, 2]) post(x + dx, 32, 15, 0.65, 0.9, nickel);
	}
	// The two uprights form the stepped profile of the RabbitMQ mark.
	for (const x of [-26, 0]) {
		const lift = 7 * (1 - intake) - 3.5 * idle + shake * (x < -12 ? -3 : 3);
		block(x, 21, 71, 11, 16, lift + 4, iron);
		for (const z of [16, 25]) post(x + 5.6, z, 72, 1, lift + 3, nickel);
		casting(x - 6.7, 11, 72 + lift, 13.4, 20, 21, 1.6, paint);
		block(x, 20, 92 + lift, 10, 14, 0.6, oxide);
		for (let j = -2; j < 3; j++) block(x, 20 + j * 2.5, 92.6 + lift, 8, 1, 0.4, iron);
		for (const dx of [-5, 5]) {
			for (const y of [75, 89]) smallScrew(x + dx, 32.2, y + lift);
			block(x + dx, 32.1, 77 + lift, 0.35, 0.35, 10, edge);
		}
		for (let i = 0; i < 3; i++) {
			block(x, 32.15, 78 + lift + i * 2.4, 6, 0.45, 0.7, oxide);
			block(x + 6.7, 21, 77 + lift + i * 3, 0.65, 11, 1, oxide);
		}
		for (const z of [12, 30]) block(x, z, 71.9, 14, 1.8, 1.7, bronze);
		block(x, 31.9, 74 + lift, 10, 0.5, 1.1, edge);
	}
}
