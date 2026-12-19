import * as T from 'three';
import { finish } from './clockwork.js';
import { dark, iron, nickel, pewter, lamp, tau } from './mechanics.js';
import { jib, mast, opticalRun, strand, boomLength, sheave, axle } from './crane-rig.js';

const red = 0xb95241,
	enamel = 0xca6450,
	wine = 0x763a38,
	lip = 0xe58d6b;
const trim = 0xb28052,
	linen = 0xdacdb1,
	teal = 0x2a5a66;
// The service line uses tinted glass cladding around the whole strand.
// A subdued base color keeps the unlit cable visible from the back.
const serviceCladding = new T.MeshStandardMaterial({
	color: 0x24333a,
	roughness: 0.66,
	emissive: 0x528397,
	emissiveIntensity: 0.3,
});

// Machinery below the revolving deck. The two ceramic bushings take the
// incoming pair through the centre of the turntable into the cable plinth.
function pedestal(m) {
	const { post, ring, strut, block, shaft, smallScrew, tube } = m;
	post(0, 0, 12, 32, 2, iron);
	post(0, 0, 14, 30, 3, pewter);
	post(0, 0, 17, 29.5, 1, dark);
	for (let i = 0; i < 44; i++) {
		const a = (i * tau) / 44;
		block(30 * Math.sin(a), 30 * Math.cos(a), 14.1, 2.3, 2.7, 2.7, iron).rotation.y = a;
	}
	post(0, 0, 17.8, 32, 2.6, red);
	ring(0, 0, 20, 30.9, 0.85, lip);
	post(0, 0, 19, 15, 24, dark);
	for (const sign of [-1, 1]) {
		const x = sign * 7.5;
		post(x, 17, 20, 5.8, 2, iron);
		post(x, 17, 22, 4, 13, teal);
		for (let i = 0; i < 5; i++) post(x, 17, 22 + i * 2.6, 4.9, 1.1, linen);
		post(x, 17, 35, 4.6, 1.5, trim);
		tube(
			[
				[x, 17, 36],
				[x, 17, 39],
				[x, 13, 42],
				[x, 8, 44],
			],
			1.5,
			pewter,
		);
		for (const b of [-1, 1]) {
			const p = [sign * 19, b * 18, 20];
			block(p[0], p[1], 20, 9, 9, 3, wine);
			strut(p, [sign * 27, b * 21, 44], 4.5, red, 8, 3.5);
			strut([sign * 18, b * 18, 22], [sign * 6, b * 18, 43], 1.7, iron);
			shaft(p[0], p[1] + b * 4, 22, 1.5, 1.9, pewter);
		}
	}
	block(0, 0, 42, 82, 53, 3, iron);
	block(1, 0, 45, 88, 56, 3, wine);
	block(1, 0, 48, 88, 56, 1.35, pewter);
	for (const z of [-27, 27]) {
		block(1, z, 45.5, 88, 2.5, 1.9, red);
		for (let x = -40; x <= 43; x += 8) smallScrew(x, z + 1.3, 46.4);
	}
}

// A bowed sheet-metal roof, mullioned green glass and a louvered engine
// compartment echo the enamel and porcelain of the tabletop telegraph.
function cabin(m) {
	const { block, post, shaft, profile, casting, smallScrew, tube, strut } = m;
	casting(2, -22, 49, 40, 34, 44, 3, red);
	casting(1, 21.9, 49, 41, 34, 1.4, 2.8, wine);
	casting(1.7, 23.25, 49.8, 39.6, 32.4, 0.7, 2.5, enamel);
	// Glazed operator bay. Deep iron reveals cast a shadow under the visor.
	block(17, 24, 62, 26, 0.6, 17, iron);
	for (const x of [8.8, 17, 25.2]) {
		block(x, 24.5, 63.25, 7.3, 0.45, 14.5, teal);
		block(x, 24.74, 68.2, 7.3, 0.18, 9.5, 0x437583);
		block(x, 24.95, 76.65, 7.25, 0.34, 0.8, dark);
		block(x - 2.65, 24.87, 65, 0.45, 0.18, 10.4, 0x81a5a4);
	}
	for (const x of [4.3, 12.8, 21.2, 29.6]) block(x, 25.12, 62, 0.8, 1.5, 16.8, wine);
	block(17, 25, 61.8, 27, 2.2, 1.05, linen);
	block(17, 25, 79, 28, 3.5, 1.5, red);
	// Split rear access door and a shaded run of vent blades.
	block(35.8, 24, 52.8, 8, 0.5, 26, wine);
	block(35.8, 24.4, 53.25, 7.25, 0.45, 25.1, red);
	for (let i = 0; i < 5; i++) block(35.8, 24.9, 65 + i * 2.2, 5, 0.78, 0.95, dark);
	block(38.3, 25.1, 55, 0.62, 0.9, 6, nickel);
	for (const x of [5, 29]) for (const y of [53, 59]) smallScrew(x, 24.3, y);
	// Three short bars in the optical register.
	block(17, 24.3, 54, 16, 0.65, 4, iron);
	for (const x of [12, 17, 22]) block(x, 24.8, 55.35, 3, 0.45, 1.4, x === 12 ? 0x75c9b5 : teal);
	block(42.4, 0, 52, 1.2, 36, 26, wine);
	block(43.35, 0, 53, 0.8, 34, 24, iron);
	for (let i = 0; i < 6; i++) block(44, 0, 54.5 + i * 3.8, 1.72, 32, 2.1, red).rotation.z = -0.35;
	for (const z of [-17, 17]) {
		block(44, z, 52, 1.9, 1.45, 26, enamel);
		for (const y of [54, 76]) smallScrew(45.2, z, y, true);
	}
	// Laminated iron counterweight, secured by two heavy straps.
	for (let i = 0; i < 4; i++) block(48, 0, 43.5 + i * 3.2, 10, 39, 3, i === 3 ? pewter : iron);
	for (const z of [-13, 13]) block(52.8, z, 43, 1.75, 3, 13, wine);
	// Roll the top of the roof around the short axis.
	const roof = new T.Shape();
	roof.moveTo(-25, 0);
	roof.lineTo(25, 0);
	roof.lineTo(25, 1.2);
	roof.quadraticCurveTo(0, 6.6, -25, 1.2);
	roof.closePath();
	profile(roof, 0, 0, 82.5, 44, linen, true);
	block(22, 0, 81.5, 44, 50, 1.35, wine);
	for (const x of [5, 21, 39]) {
		const curve = [];
		for (let i = -6; i <= 6; i++) curve.push([x, 4 * i, 86.55 - 2.65 * (i / 6) ** 2]);
		tube(curve, 0.53, pewter);
	}
	// A steel ladder reaches the catwalk from the revolving base.
	for (const x of [30, 39]) {
		strut([x, 29, 16], [x, 29, 58], 0.92, pewter);
		strut([x, 29, 20], [x - 10, 17, 20], 0.9, iron);
		strut([x, 29, 58], [x, 24, 59], 0.92, pewter);
	}
	for (let y = 18; y < 49; y += 4.1) shaft(34.5, 29, y, 0.64, 9.4, nickel, true);
	for (const x of [-42, -29, -15, 0, 14, 27]) post(x, 27.5, 49, 0.72, 10, iron);
	for (const y of [54, 59]) shaft(-7.5, 27.5, y, 0.62, 69.5, y === 59 ? nickel : iron, true);
	// Vent stack above the motor, with a rain cap.
	post(33, -10, 85, 4.2, 3, iron);
	post(33, -10, 87, 3, 8.6, pewter);
	post(33, -10, 94, 3.35, 1.7, dark);
	post(33, -10, 96.4, 4, 1.6, iron);
}

function derrick(m, pose) {
	const { block, post, shaft, wheel, strut, smallScrew, ring } = m;
	// A braced tower carries the luffing tackle above the jib pivot.
	for (const s of [-1, 1]) {
		const foot = [-20, 14 * s, 50],
			summit = [mast[0], 6 * s, mast[2]];
		strut(foot, summit, 3.65, red, 6, 2.45);
		block(37, s * 16, 85, 8, 7, 2.5, wine);
		shaft(37, s * 16, 88, 2.8, 7, red);
		shaft(37, s * 16, 88, 1.35, 8, nickel);
		strut([37, s * 16, 88], summit, 2.45, iron, 8, 1.85);
		for (const f of [0.1, 0.47, 0.82]) {
			const chord = (t) => foot.map((v, i) => v + (summit[i] - v) * t);
			strut(chord(f), chord(f + 0.052), 3.98, wine, 8);
		}
	}
	for (let i = 0; i < 4; i++) {
		const p = (j, s) => [-20 + (23 * j) / 4, s * (14 - (8 * j) / 4), 50 + (83 * j) / 4];
		const s = i % 2 ? -1 : 1;
		strut(p(i, s), p(i + 1, -s), 1.3, pewter);
		strut(p(i, 1), p(i, -1), 1.2, wine);
	}
	shaft(3, 0, 133, 3.25, 19, iron);
	for (const z of [-7, 7]) {
		shaft(3, z, 133, 6.25, 3.2, wine);
		shaft(3, z + 1.6, 133, 4.4, 0.88, red);
		shaft(3, z + 2.3, 133, 1.6, 1.3, nickel);
	}
	block(3, 0, 138, 7, 12, 2, iron);
	post(3, 0, 140, 2.3, 1.5, pewter);
	m.drum(3, 0, 141.5, 1.7, 3.5, lamp(0xffaf61));
	post(3, 0, 145, 1.9, 0.7, iron);
	// Two winding drums share a driveshaft inside the split gearbox.
	shaft(-12, 0, 66, 4.5, 47, iron);
	for (const z of [-16, -2, 2, 16]) shaft(-12, z, 66, 13.2, 1.6, wine);
	for (const s of [-1, 1]) {
		shaft(-12, 9 * s, 66, 10, 12, dark);
		for (let j = 0; j < 7; j++) ring(-12, 9 * s + (j - 3) * 1.68, 66, 10, 0.8, pewter, 'z');
	}
	shaft(-12, 16.5, 66, 12.5, 1.4, dark);
	wheel(-12, 18, 66, 11, 22, trim, -pose * 0.085);
	wheel(-0.4, 18, 57, 4.85, 10, pewter, pose * 0.187);
	shaft(-12, 21.9, 66, 2, 1.5, wine);
	smallScrew(-12, 22.7, 66);
	const guard = new T.Shape();
	guard.absarc(0, 0, 13.2, 0.3, Math.PI - 0.3, false);
	guard.absarc(0, 0, 10.25, Math.PI - 0.3, 0.3, true);
	guard.closePath();
	m.profile(guard, -12, 17.5, 66, 4.8, wine);
	m.profile(guard, -12, 22.25, 66, 0.62, red);
	for (const x of [-22.1, -1.9]) smallScrew(x, 23.15, 72);
}

function lattice(m, pose, span) {
	const { strut, shaft, smallScrew } = m;
	const at = jib(pose);
	const end = at(span, 0, 0);
	// Two tapered Warren trusses, tied together by transverse bars.
	const bays = Math.max(3, Math.round(span / 24));
	const joint = (n, s, upper) => {
		const t = n / bays;
		return at(span * t, s * (10.5 - 5.5 * t), upper ? 14 - 7 * t : -10 + 4 * t);
	};
	for (const s of [-1, 1]) {
		for (const above of [false, true]) {
			const a = joint(0, s, above),
				b = joint(bays, s, above);
			strut(a, b, 2.05, red, 8, 1.44);
		}
		for (let i = 0; i < bays; i++) {
			const lo = joint(i, s, i % 2 === 1),
				hi = joint(i + 1, s, i % 2 === 0);
			strut(lo, hi, 1.58, s > 0 ? enamel : wine, 6, 1.3);
			if (i === 0 || i === bays - 1) strut(joint(i, s, true), joint(i + 1, s, false), 1.35, wine);
		}
		for (let i = 0; i <= bays; i++) {
			const p = joint(i, s, i % 2 === 1);
			shaft(...p, 2.48, 1.45, wine);
			if (s > 0) shaft(p[0], p[1] + 0.82, p[2], 1.02, 0.75, nickel);
		}
		// Suspension stays on either side of the mast sheaves.
		const from = [3, 6 * s, 138],
			to = at(span - 16, 5 * s, 11);
		strut(at(span - 16, 5 * s, 6), to, 2.1, wine);
		shaft(...to, 2.55, 3.4, red);
		shaft(...to, 1.05, 3.95, nickel);
		strut(from, to, 0.89, pewter);
		const along = (t) => from.map((v, i) => v + (to[i] - v) * t);
		strut(along(0.75), along(0.82), 1.55, iron);
		strut(along(0.76), along(0.773), 1.9, trim);
		strut([3, 6 * s, 137], [37, 16 * s, 88], 0.89, pewter);
	}
	for (let i = 0; i <= bays; i++) {
		const a = joint(i, -1, true),
			b = joint(i, 1, true);
		strut(a, b, 1.13, iron);
		if (i < bays) strut(a, joint(i + 1, 1, true), 0.91, red);
	}
	shaft(...axle, 5.5, 37, iron);
	for (const z of [-16, 16]) {
		shaft(-22, z, 58, 6.4, 2, red);
		shaft(-22, z + 1.15, 58, 3.6, 0.65, pewter);
		smallScrew(-22, z + 1.66, 58);
	}
	// Twin staggered sheaves give both fibre jackets a clear vertical fall.
	for (const s of [-1, 1]) {
		const p = at(span + s * 6, s * 8, 0);
		strut(end, p, 4, iron);
		for (const side of [-1, 1]) shaft(p[0], p[1] + side * 3.5, p[2], 10.6, 1.2, wine);
		shaft(...p, sheave - 2.75, 6.5, iron);
		shaft(p[0], p[1] + 4.35, p[2], 9.4, 0.65, red);
		shaft(p[0], p[1] + 4.85, p[2], 7.2, 0.65, linen);
		m.wheel(p[0], p[1] + 5.3, p[2], 6.4, 12, iron, pose * 0.1);
		shaft(p[0], p[1] + 7.3, p[2], 2.3, 1.5, trim);
		// A narrow keeper across the axle prevents the fibre riding off.
		strut([p[0], p[1] + 7, p[2]], at(span - 19, s * 8 + 7, 0), 1.8, s > 0 ? enamel : wine);
	}
}

export function crane(m, pose, stage = () => {}, span = boomLength, vertical = false) {
 stage(0);
	pedestal(m);
	stage(1); cabin(m);
	stage(2); derrick(m, pose);
	stage(3); lattice(m, pose, span);stage(4);
	for (const s of [-1, 1]) {
		const curve = opticalRun(pose, s, span, vertical);
		const conduit = (path, r, c) => m.part(new T.TubeGeometry(path, 380, r, 16, false), 0, 0, 0, c);
		conduit(curve, 3.35, vertical ? serviceCladding : finish(0x202e38));
		conduit(strand(curve, 1.18), 2.58, finish(0x627880));
		conduit(strand(curve, 2.3), 1.66, finish(0x174757));
		conduit(strand(curve, 3.7), 1.04, lamp(s > 0 ? 0x60c6bd : 0x5899bb));
		const entry = jib(pose)(0, s * 8, 17);
		m.strut(entry, [-12, s * 9, 76], 3.1, iron);
		// Ferrules and a ribbed strain relief move with each payout.
		const length = curve.getLength();
		for (let i = 0; i <= 6; i++) {
			const t = (span + s * 6 + 34 + i * 2.25) / length;
			const p = curve.getPointAt(t),
				q = curve.getPointAt(t + 2.2 / length);
			m.strut(
				[p.x, p.z, p.y],
				[q.x, q.z, q.y],
				i === 0 || i === 6 ? 4.55 : 3.84,
				i === 0 || i === 6 ? trim : i % 2 ? iron : pewter,
			);
		}
	}
}
