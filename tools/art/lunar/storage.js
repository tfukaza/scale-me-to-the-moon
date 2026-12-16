// Storage, indexing and media machinery. The working head includes its own
// skid. Stack extensions sit below this datum so the outlet travels with it.
import * as T from 'three';
import { finish } from './clockwork.js';
import { dark, iron, pewter, nickel, ivory, mint, ice, lamp, panel, tau } from './mechanics.js';

const teal = 0x308b91,
	navy = 0x28506a,
	green = 0x42835c,
	jade = 0x70b980,
	corn = 0xe5b454,
	red = 0xc04b43,
	rust = 0x76393d,
	blue = 0x4786b5,
	copper = 0xaf7650,
	white = 0xdddcd0;
const up = new T.Vector3(0, 1, 0);

function circle(r, x = 0, y = 0) {
	const shape = new T.Shape();
	shape.absarc(x, y, r, 0, tau);
	return shape;
}

function contour(points) {
	return new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
}

// Stand a casting on a plane facing the reader. All the bearing seats,
// windows and sliding mechanisms in a head use the same local coordinates.
export function bench(m, angle = 0.54) {
	const s = Math.sin(angle),
		c = Math.cos(angle);
	const point = (u, v, y) => [u * c + v * s, v * c - u * s, y];
	const set = (piece, roll = 0) => {
		if (roll) piece.rotateZ(roll);
		piece.rotateOnWorldAxis(up, angle);
		return piece;
	};
	return {
		point,
		plate: (shape, x, z, y, d, paint, roll) => set(m.profile(shape, ...point(x, z, y), d, paint), roll),
		box: (x, z, y, w, d, h, paint) =>
			set(m.box(...point(x, z, y), w, d, h, paint.isMaterial ? paint : finish(paint))),
		axle: (x, z, y, r, len, paint) => set(m.shaft(...point(x, z, y), r, len, paint)),
		post: (x, z, y, r, len, paint) => m.post(...point(x, z, y), r, len, paint),
		rod: (a, b, radius, paint) => m.strut(point(...a), point(...b), radius, paint),
		line: (path, radius, paint) =>
			m.tube(
				path.map((p) => point(...p)),
				radius,
				paint,
			),
		ball(x, z, y, r, depth, paint) {
			const piece = m.part(new T.SphereGeometry(r, 48, 32), ...point(x, z, y), finish(paint));
			piece.scale.z = depth / r;
			return set(piece);
		},
	};
}

// Relief valve on a pressure riser. The ferrule throttles at rest and
// exposes its spring through a widening gap when the governor hunts.
function relief(m, q, x, z, top, paint) {
	const gap = q.state === 'overload' ? 4.2 + 2 * q.shake : 0.5 + 2 * q.idle + q.stroke;
	m.post(x, z, 12, 3.8, top - 23, iron);
	m.post(x, z, 13, 4, top - 26, paint);
	for (const y of [14, top - 16, top - 12]) m.post(x, z, y, 4.4, 1.3, pewter);
	m.post(x, z, top - 11, 2.1, 10, dark);
	m.spring(x, z, top - 11, 3, 5 + gap, 4, 0.54, nickel);
	m.post(x, z, top - 6 + gap, 4.25, 2.6, paint);
	m.post(x, z, top - 3.4 + gap, 4, 1, nickel);
	m.post(x, z, top - 2.4 + gap, 2.7, 0.2, dark);
	return [x, z, top - 2 + gap];
}

// Common recessed motor. A connecting rod on an eccentric pin reaches up
// behind the removable cover, whose opening partially masks the gear train.
function motor(m, q, paint, height = 16) {
	const { block, wheel, profile, smallScrew, strut } = m;
	const top = 12 + height,
		mid = 12 + height / 2;
	const gap = q.state === 'overload' ? 2.2 + 1.8 * q.shake : 0;
	block(0, -4, 12, 57, 40, height, iron);
	block(0, 16, 12, 54, 1, height, dark);
	block(0, 22, 12, 56, 12, 1.1, pewter);
	const a = q.turn,
		radius = Math.min(8, height * 0.43);
	for (const x of [-12, 2]) {
		const rot = x < 0 ? a : -a + Math.PI / 12;
		const pin = [x + 4 * Math.cos(rot), 22, mid + 4 * Math.sin(rot)];
		wheel(x, 19, mid, radius, 14, x < 0 ? nickel : copper, rot);
		strut(pin, [x, 22, top + Math.sin(rot)], 0.9, pewter);
		m.shaft(...pin, 1.2, 2, white);
	}
	const lid = panel(0, 0, 56, height - 1.4, 2);
	lid.holes.push(panel(-6, 0, 26, height - 5, 2.6));
	profile(lid, 0, 24.7 + gap, mid, 2.6, paint);
	for (const x of [-25, 25]) for (const y of [15, top - 3]) smallScrew(x, 27.5 + gap, y);
	for (let k = 0; k < 5; k++) block(11 + k * 2.2, 27.4 + gap, mid - 3, 1, 0.45, 6, iron);
	for (const side of [-1, 1]) {
		block(27 * side, 20, 12, 3, 9, height, iron);
		block(28.6 * side, -1, 12.5, 1.3, 44, height - 1, paint);
	}
	for (let i = -3; i <= 3; i++) block(29.3, 2 + 2.4 * i, mid - 3, 0.4, 1, 6, iron);
	for (const z of [-20, 18]) smallScrew(29.4, z, mid, true);
	block(0, 1, top - 0.8, 60, 53, 1, nickel);
	block(0, 1, top, 59, 52, 1, dark);
	return top + 1;
}

// A folded disk pack with a band of segment plates, a header pipe and a
// radial takeoff for the head drive. The sectors turn under fixed readers.
function disks(m, q, paint, layers = 2, r = 28) {
	m.post(0, 0, 12, r, 2, dark);
	for (let i = 0; i < layers; i++) {
		const y = 14 + 8 * i;
		m.post(0, 0, y, r - 2, 8, dark);
		m.post(0, 0, y, r, 5.4, paint);
		m.ring(0, 0, y + 5, r, 0.6, nickel);
		for (let k = 0; k < 12; k++) {
			const angle = (tau * k) / 12 + q.turn / 6;
			bench(m, angle).box(0, r - 1.9, y + 6, 5, 0.6, 1.4, k % 3 ? pewter : ivory);
		}
	}
	const top = 14 + 8 * layers;
	m.post(0, 0, top, r + 0.8, 2, pewter);
	m.post(0, 0, top + 2, r - 1, 1, dark);
	for (const a of [0, 1.21, 2.3, -1.1]) {
		const f = bench(m, a);
		f.box(0, r, 13, 4, 4, top - 11, iron);
		f.axle(0, r + 2, top - 1, 1, 1, nickel);
	}
	return top + 3;
}

function redis(m, q) {
	const { block, post, profile } = m;
	const draw = 14 * q.stroke + q.shake;
	const lift = 7 * q.stroke + 2.5 * q.idle + 2 * q.gap;
	m.skid(rust);
	const y = motor(m, q, rust);
	// The centre drawer withdraws on paired runners as the lid lifts.
	for (const x of [-22, 22]) {
		for (const z of [-22, 22]) {
			post(x, z, y, 2.9, 28 + lift, iron);
			post(x, z, y + 16, 2, 12 + lift, nickel);
			m.spring(x, z, y + 18, 3, 4 + lift, 4, 0.45, pewter);
		}
		m.shaft(x, 1, y + 10, 1.35, 52, pewter);
	}
	for (let i = 0; i < 3; i++) {
		const front = i === 1 ? draw : 0,
			h = y + i * 11 + (i === 2 ? lift : 0);
		profile(panel(0, 0, 54, 8, 1.3), 0, front - 24, h + 4, 48, i === 1 ? rust : red);
		block(0, front, h + 7.7, 52, 47, 0.65, i === 2 ? 0xe05e4b : iron);
		for (const x of [-23, 23]) m.smallScrew(x, 24.2 + front, h + 4);
		block(0, 24.3 + front, h + 3.6, 28, 0.5, 1.1, rust);
		for (let j = -3; j <= 3; j++) block(27.15, front + j * 3, h + 2, 0.4, 1.3, 4, rust);
		if (i === 1) {
			for (let j = -4; j <= 4; j++) block(j * 4, front + 13, h + 8.2, 3, 21, 1, j % 2 ? nickel : ivory);
			m.box(0, front + 24.6, h + 3, 17, 1, 2.3, lamp(q.state === 'idle' ? nickel : mint));
		}
	}
	const cover = y + 30.45 + lift;
	return redisKeys(m, cover, q.stroke);
}

// The live cache uses these same three casting dies above its open rack.
export function redisKeys({ post, profile, ring, block }, cover, stroke) {
	// Shaped plungers double as the marks on the top Redis plate.
	const star = Array.from({ length: 10 }, (_, i) => {
		const a = (i * tau) / 10,
			r = i % 2 ? 3.4 : 8.4;
		return [Math.sin(a) * r, Math.cos(a) * r];
	});
	for (const [x, z, key] of [
		[-11, -10, contour(star)],
		[11, 10, circle(7)],
		[
			-11,
			9,
			contour([
				[-8, 5],
				[9, 5],
				[8, -7],
			]),
		],
	]) {
		post(x, z, cover, 7.8, 0.5, rust);
		post(x, z, cover + 0.5, 4, 2.8 - 2.2 * stroke, nickel);
		profile(key, x, z, cover + 3.3 - 2.2 * stroke, 1.4, ivory).rotation.x = -Math.PI / 2;
	}
	ring(12, -11, cover, 7.6, 0.7, rust);
	post(12, -11, cover, 7.5, 1, dark);
	for (let i = -2; i <= 2; i++) block(12 + i * 2.7, -11, cover + 1, 1.2, 13 - i * i, 1, iron);
	return [12, -11, cover + 2];
}

// Slotted film flanges, spindle, and the visible wound material behind them.
export function reel(f, x, z, y, r, holes, turn, paint, stock) {
	f.axle(x, z - 3, y, r * 0.93, 6, stock);
	f.axle(x, z - 6, y, r, 1.3, iron);
	const flank = circle(r);
	for (let i = 0; i < holes; i++) {
		const a = (tau * i) / holes;
		flank.holes.push(circle(r * 0.225, 0.59 * r * Math.cos(a), 0.59 * r * Math.sin(a)));
	}
	f.plate(flank, x, z, y, 1.2, paint, turn);
	f.axle(x, z + 1.5, y, r * 0.22, 2, iron);
	f.axle(x, z + 2.6, y, r * 0.11, 0.8, nickel);
}

function kafka(m, q) {
	m.skid(iron);
	const deck = motor(m, q, pewter);
	const f = bench(m);
	// Four guide rings branch off a common capstan. The graph of the
	// Kafka mark is the tape path, read by a head between the lower arms.
	const hub = [-9, 53],
		guides = [
			[-9, 73],
			[14, 65],
			[14, 41],
			[-9, 33],
		];
	f.box(-9, -7, deck, 10, 13, 39, iron);
	f.box(14, -7, deck, 9, 13, 35, pewter);
	for (const [x, h] of guides) {
		f.rod([hub[0], -7, hub[1]], [x, -7, h], 4.5, iron);
		f.axle(x, -5, h, 3, 14, nickel);
	}
	f.axle(-9, 0, 53, 6, 18, iron);
	f.axle(-9, 1, 53, 11, 8, iron);
	f.axle(-9, 5, 53, 10.5, 4, white);
	f.axle(-9, 7, 53, 6.4, 1, dark);
	f.axle(-9, 8, 53, 3.1, 1, nickel);
	for (const [x, h] of guides) {
		const r = x < 0 ? 7.9 : 10.6;
		f.rod([-9, 2, 53], [x, 2, h], 2.3, white);
		reel(f, x, 5, h, r, 4, q.turn / 4, white, dark);
	}
	const line = [
		[-16.4, 2, 33],
		[-16.4, 2, 73],
		[-9, 2, 80.4],
		[16, 2, 74.7],
		[24, 2, 65],
		[24, 2, 41],
		[14, 2, 31],
		[-9, 2, 25.6],
		[-16.4, 2, 33],
	];
	f.line(line, 1, corn);
	// Index marks move together along the tape. The take-up shoe rides
	// between flanges as it appends a record.
	f.box(24, 2, 44, 1, 5, 18, ivory);
	for (let i = 0; i < 4; i++) f.box(24.6, 2, 44 + i * 4 + 4 * q.travel, 0.4, 3, 1.2, iron);
	const gap = 5 * (1 - q.stroke) + q.gap;
	f.box(29 + gap, 2, 48, 6, 10, 10, navy);
	f.box(25.5 + gap, 2, 49, 1.4, 8, 8, nickel);
	for (const y of [50, 56]) f.rod([11, -6, y], [30 + gap, -6, y], 1.6, nickel);
	f.box(29 + gap, -4, 50, 4, 4, 6, iron);
	// Perforated outgoing tape rolls over the front guide into the bowels
	// of the machine. The marks only advance when a record is appended.
	f.box(-3, 15, deck, 29, 12, 4, pewter);
	f.box(-3, 15, deck + 4, 18, 11, 0.6, ivory);
	for (const z of [10, 20]) {
		f.rod([-16, z, deck + 5], [10, z, deck + 5], 1.4, nickel);
		for (const x of [-15, 9]) f.box(x, z, deck + 2, 3, 3, 5, navy);
	}
	for (let i = 0; i < 3; i++) {
		const z = 11 + (i + q.travel) * 2.7;
		for (const x of [-10, 4]) f.box(x, z, deck + 4.6, 1.2, 1.3, 0.2, copper);
		f.box(-3, z, deck + 4.6, i % 2 ? 3 : 7, 1.2, 0.2, iron);
	}
	m.tube(
		[
			[20, -9, deck],
			[23, -14, deck + 5],
			[28, -18, deck + 5],
		],
		1.3,
		nickel,
	);
	return relief(m, q, 26, -23, 53, navy);
}

function cassandra(m, q) {
	m.skid(teal);
	const deck = disks(m, q, navy);
	const f = bench(m);
	f.box(0, -4, deck, 34, 16, 27, iron);
	for (let i = 0; i < 5; i++) {
		f.box(0, 6, deck + 4 * i, 35, 6, 3, i % 2 ? teal : navy);
		for (let j = -2; j <= 2; j++) f.box(j * 6, 9.3, deck + 4 * i + 1, 4, 0.6, 1, nickel);
	}
	// A wide-column reader. The iris travels on a rack inside an almond
	// shaped housing. The shutters retract completely during a scan.
	function lid(r, h) {
		const shape = new T.Shape();
		shape.moveTo(-r, 0);
		shape.bezierCurveTo(-r * 0.33, h * 1.38, r * 0.33, h * 1.28, r, 0);
		shape.bezierCurveTo(r * 0.33, -h * 1.26, -r * 0.33, -h * 1.34, -r, 0);
		shape.closePath();
		return shape;
	}
	const y = 56;
	f.plate(lid(33, 20.5), 0, -9, y, 9, navy);
	f.plate(lid(30, 17), 0, 0, y, 1.2, dark);
	const window = lid(33, 20.5);
	window.holes.push(lid(28, 15));
	f.plate(window, 0, 2, y, 6, 0x55b1bf);
	const brow = lid(30, 16.7);
	brow.holes.push(lid(28, 15));
	f.plate(brow, 0, 8, y, 0.9, white);
	for (let i = -4; i <= 4; i++) {
		const x = i * 6,
			h = y + 17 - (x * x) / 58;
		f.rod([x, 1, h], [x + i * 1.4, 1, h + 8 - Math.abs(i)], 1.45, i % 2 ? navy : teal);
	}
	const x = 10 * Math.sin(q.travel * tau) + 2.4 * q.idle + q.shake;
	for (const h of [y - 6, y + 6]) f.rod([-23, 2, h], [23, 2, h], 0.8, nickel);
	f.axle(x, 4, y, 11.3, 4, nickel);
	f.axle(x, 6, y, 10.5, 2, blue);
	f.axle(x, 7, y, 8.1, 2, teal);
	f.ball(x, 8, y, 6.4, 3.8, dark);
	f.ball(x - 2, 11.3, y + 2.1, 1.35, 0.75, white);
	for (const sign of [-1, 1]) {
		const h = 10 + 5 * q.stroke + 1.6 * q.idle - q.gap;
		f.box(0, 8.8, y + sign * h - (sign < 0 ? 4 : 0), 25, 2, 4, navy);
		f.box(0, 10, y + sign * h - 0.4, 24, 0.7, 0.8, nickel);
		f.box(17 * sign, 12, deck, 3, 8, 11, teal);
	}
	f.rod([-18, 14, deck + 3], [18, 14, deck + 3], 1.6, nickel);
	f.box(x, 14, deck + 1, 7, 7, 6, blue);
	f.box(x, 18, deck + 2, 4, 1, 3, q.state === 'idle' ? nickel : lamp(ice));
	return relief(m, q, 24, -23, 56, teal);
}

function mongodb(m, q) {
	m.skid(green);
	const y = motor(m, q, green),
		f = bench(m, 0.7);
	// A document press. The two stamped halves of the leaf slide on the
	// same central wire and separate under pressure, revealing the spine.
	f.box(0, -7, y, 15, 10, 33, iron);
	for (const x of [-11, 11]) {
		f.post(x, -7, y, 3.2, 30, green);
		f.post(x, -7, y + 30, 2.3, 7 + 3 * q.idle, nickel);
	}
	f.box(0, -7, y + 29, 27, 6, 5, pewter);
	f.box(0, 8, y, 29, 21, 2, copper);
	for (let i = 0; i < 3; i++) f.box(0, 8, y + 2 + 1.2 * i, 24, 17, 0.9, ivory);
	for (let i = 0; i < 4; i++) f.box(-2, 4 + i * 2.7, y + 5.4, 13, 0.6, 0.3, nickel);
	const h = y + 15 - q.stroke * 9 + 2 * q.idle;
	f.box(0, 8, h, 21, 11, 2, iron);
	f.box(0, 8, h + 2, 19, 10, 1, pewter);
	f.post(0, 7, h + 3, 2.4, 36, nickel);
	f.rod([0, -7, 57], [0, 7, 57], 2.3, iron);
	for (const sign of [-1, 1]) {
		const leaf = new T.Shape();
		leaf.moveTo(0, 0);
		leaf.bezierCurveTo(20 * sign, 10, 20 * sign, 22, 0, 37);
		leaf.quadraticCurveTo(-0.6 * sign, 22, 0, 0);
		const x = sign * (0.5 + 0.8 * q.idle + 1.25 * q.gap);
		f.plate(leaf, x, 3, h + 4, 8, sign > 0 ? 0x47a361 : 0x94d46e);
		for (let k = 0; k < 3; k++)
			f.rod(
				[x + sign, 11.3, h + 12 + k * 5],
				[x + sign * (9 - k), 11.3, h + 18 + k * 5],
				0.4,
				sign > 0 ? jade : green,
			);
	}
	f.rod([0, 11, h + 5], [0, 11, h + 40], 0.76, 0x214c34);
	for (const x of [-17, 17]) f.axle(x, 10, y + 2, 2.5, 15, pewter);
	return relief(m, q, -24, 2, 49, green);
}

function s3(m, q) {
	m.skid(green);
	m.post(0, 0, 12, 25, 3, iron);
	const lift = 19 + q.stroke * 44;
	// A double wall around an open bucket. Its lip hides both the trapped
	// load on the way down and the returning pallet on the way up.
	const points = [
		[19, 15],
		[26, 55],
		[26, 58],
		[23, 58],
		[16, 17],
		[19, 15],
	];
	m.part(
		new T.LatheGeometry(
			points.map(([r, y]) => new T.Vector2(r, y)),
			64,
		),
		0,
		0,
		0,
		finish(0x539c61),
	);
	m.post(0, 0, 15, 17, 2, dark);
	for (const [r, y, c] of [
		[19, 17, nickel],
		[20, 20, iron],
		[24, 40, jade],
		[26, 54, iron],
		[26, 56, jade],
	])
		m.ring(0, 0, y, r, 1.2, c);
	for (let i = 0; i < 12; i++) {
		const f = bench(m, (tau * i) / 12);
		f.rod([0, 20, 20], [0, 26, 54], 0.85, 0x35634a);
		f.axle(0, 26, 51, 1.25, 1.7, nickel);
	}
	// A steel bail rocks about the two trunnions as the hoist extends.
	const f = bench(m, 0.65);
	for (const x of [-28, 28]) {
		f.post(x, 0, 12, 3.6, 27, iron);
		f.post(x, 0, 39, 2.4, 11, nickel);
		f.rod([x * 0.8, 0, 49], [x * 1.1, 0, 49], 4.4, pewter);
		f.rod([x, 0, 49], [x * 1.16, 0, 49], 2.1, dark);
	}
	const a = 0.68 + 0.68 * q.stroke + 0.16 * q.idle + 0.07 * q.shake;
	const bail = (t) => [Math.cos(t) * 29, -Math.sin(t) * 29 * Math.cos(a), 49 + 29 * Math.sin(t) * Math.sin(a)];
	f.line(
		Array.from({ length: 13 }, (_, i) => bail((i * Math.PI) / 12)),
		1.65,
		nickel,
	);
	f.line([bail(1.2), bail(1.57), bail(1.94)], 2.6, ivory);
	m.post(0, 0, 16, 3.4, lift - 16, pewter);
	m.post(0, 0, lift - 2.3, 12, 2, nickel);
	m.post(0, 0, lift - 0.3, 11, 0.3, iron);
	m.crate(0, 0, lift, 'waiting', 1.55);
	// The side access panel lifts away under strain.
	f.box(0, 25, 32, 17, 3, 13, iron);
	f.box(0, 27.2 + q.gap, 33, 16, 1.6, 11, jade);
	for (let i = -2; i <= 2; i++) f.box(2.6 * i, 28.1 + q.gap, 36, 1.1, 0.4, 5, green);
	return relief(m, q, 23, -19, 47, green);
}

function elasticsearch(m, q) {
	m.skid(teal);
	const y = disks(m, q, teal, 1),
		f = bench(m, 0.59);
	// Three shelves cut from one round index. The contrasting segments
	// and seams preserve the stacked negative spaces of the Elastic mark.
	f.box(0, -8, y, 16, 12, 39, iron);
	for (let i = -1; i <= 1; i++) {
		const h = y + 23 + i * 14 + i * q.gap;
		const r = 23,
			bottom = i * 14 - 6.2,
			top = i * 14 + 6.2;
		const half = (v) => Math.sqrt(r * r - v * v);
		const slice = new T.Shape();
		slice.moveTo(-half(bottom), -6.2);
		slice.lineTo(half(bottom), -6.2);
		slice.quadraticCurveTo(2 * half(i * 14) - (half(bottom) + half(top)) / 2, 0, half(top), 6.2);
		slice.lineTo(-half(top), 6.2);
		slice.quadraticCurveTo((half(top) + half(bottom)) / 2 - 2 * half(i * 14), 0, -half(bottom), -6.2);
		f.plate(slice, 0, -5, h, 12, [0x47bcbb, navy, 0xffc450][i + 1]);
		f.box(-2, 7.2, h - 2.7, 17, 0.5, 1.1, dark);
		for (let j = -4; j <= 3; j++) f.box(j * 2.4, 7.7, h - 2.8, 1.1, 0.4, 1.3, j % 2 ? nickel : ivory);
	}
	// The lens slides along the front rail, physically linked to the
	// shoe and rack. Keep a clear aperture over the index labels.
	const x = -12 + 24 * q.stroke + 2 * q.idle + q.shake;
	for (const x of [-24, 24]) f.box(x, 16, y, 2.8, 6, 11, navy);
	for (const z of [14, 19]) f.rod([-25, z, y + 7], [25, z, y + 7], 1.3, nickel);
	f.box(x + 5, 17, y + 5, 12, 8, 5, pewter);
	f.rod([x + 8, 17, y + 7], [x, 17, y + 23], 2.3, iron);
	for (const [z, r, d, c] of [
		[13, 12.7, 5, iron],
		[18, 12.1, 1.6, ivory],
		[19.6, 10, 0.6, teal],
	]) {
		const rim = circle(r);
		rim.holes.push(circle(8.8));
		f.plate(rim, x, z, y + 26, d, c);
	}
	f.line(
		[
			[x - 7, 20, y + 27],
			[x - 5, 20, y + 31],
			[x - 2, 20, y + 33],
		],
		0.75,
		white,
	);
	return relief(m, q, -23, 5, 48, teal);
}

function clickhouse(m, q) {
	m.skid(corn);
	const y = motor(m, q, 0x9a6635),
		f = bench(m, 0.58);
	// An adding machine. Each bar doubles as a hydraulic accumulator for
	// one column of the aggregate, with a travelling sum carried in front.
	f.box(0, -8, y, 50, 7, 13, iron);
	for (let i = 0; i < 4; i++) {
		const x = (i - 1.5) * 13.5;
		const stroke = q.stroke * (0.64 + 0.36 * Math.cos(tau * q.travel - i * 1.01));
		const h = y + 32 + 17 * stroke + q.idle * (i % 2 ? 1 : 3) + (i % 2 ? q.shake : -q.shake);
		f.post(x, 0, y, 5.8, 17, iron);
		f.post(x, 0, y + 17, 4.3, h - y - 17, nickel);
		f.box(x, 0, y + 1, 11, 12, 14, i === 0 ? red : corn);
		f.box(x, 0, y + 15, 11, 12, 1.6, pewter);
		f.box(x, 0, h - 15, 10, 12, 16, corn);
		f.box(x, 0, h + 1 + q.gap, 11, 12.5, 1.4, ivory);
		f.post(x, 0, h, 3, 1.5 + q.gap, dark);
		for (const dx of [-3, 3]) f.axle(x + dx, 6, h - 13, 0.65, 0.8, copper);
		f.rod([x, 7, y + 1], [x, 7, y + 12], 0.8, iron);
		f.box(x, 7.4, y + 5 + stroke * 4, 2.5, 1.2, 2, white);
	}
	for (const x of [-20, 20]) f.box(x, 15, y, 4, 9, 9, pewter);
	f.rod([-20, 15, y + 4], [20, 15, y + 4], 1.4, nickel);
	for (let i = 0; i < 7; i++) {
		const x = i * 5 - 15;
		f.box(x, 15, y, 4, 7, 8, navy);
		f.box(x, 19, y + 2, 2.2, 0.7, 4, q.stroke > i / 7 ? lamp(corn) : nickel);
	}
	return relief(m, q, 18, -22, 50, copper);
}

function ffmpeg(m, q) {
	m.skid(green);
	const y = motor(m, q, green);
	// Cine projector. A pair of reels drive a perforated strip past a
	// shutter in the gate. The lamphouse and optical tube face the side.
	const f = bench(m, 0.25);
	f.plate(panel(0, 0, 50, 26, 4), -2, -16, y + 13, 24, green);
	f.plate(panel(0, 0, 48, 22, 3), -2, 8, y + 13, 1.5, iron);
	for (const x of [-16, 12]) {
		f.box(x, -7, y + 20, 7, 8, 18, iron);
		f.axle(x, -4, y + 37, 3.25, 20, nickel);
		reel(f, x, 6, y + 37, 13.5, 5, q.turn * 0.4, jade, dark);
		f.box(x, 2, y + 18, 1, 5, 13, iron);
		f.axle(x, 11, y + 20, 3.8, 4, pewter);
	}
	// Folded green chevrons on the film carriage.
	for (const x of [-9, 0]) {
		const shape = contour([
			[-5, -7],
			[3, 1],
			[-5, 9],
			[2, 9],
			[10, 1],
			[2, -7],
		]);
		f.plate(shape, x, 10, y + 12, 1.4, jade);
	}
	f.box(0, 18, y, 42, 8, 8, dark);
	for (let i = -4; i <= 4; i++) {
		const x = i * 4 + q.travel * 4 - 2;
		f.box(x, 18, y + 8, 3.4, 5, 0.4, i % 2 ? green : teal);
		for (const z of [14.9, 21.1]) f.box(x, z, y + 8, 1.1, 1, 0.3, nickel);
	}
	for (const [x, r, c] of [
		[24, 10, iron],
		[27, 9.4, nickel],
		[30 + q.stroke * 7, 9, dark],
		[33 + q.stroke * 7, 9.5, green],
	]) {
		f.rod([x - 6, -4, y + 14], [x + 1, -4, y + 14], r, c);
	}
	const front = 34 + q.stroke * 7;
	f.rod([front, -4, y + 14], [front + 0.5, -4, y + 14], 7.8, iron);
	f.rod([front, -4, y + 14], [front + 1, -4, y + 14], 6.2, q.stroke > 0.4 ? ivory : blue);
	f.box(7, 18, y + 8.5 + q.gap, 7, 9, 2, green);
	f.box(7, 14, y + 7, 6, 1, 4, nickel);
	return relief(m, q, -22, 19, 48, green);
}

function dynamodb(m, q) {
	m.skid(navy);
	const { post, ring } = m;
	// Blue partition drum. One continuous central shaft carries the lid.
	// A sliding index collar seeks a record between the vertical ribs.
	post(0, 0, 12, 26, 3, iron);
	post(0, 0, 15, 23.5, 42, navy);
	for (let i = 0; i < 3; i++) {
		const y = 16 + i * 13;
		post(0, 0, y, 24, 10, blue);
		ring(0, 0, y + 1, 24, 0.55, nickel);
		for (let j = 0; j < 16; j++) {
			const f = bench(m, (j * tau) / 16 + q.turn / 16);
			f.box(0, 24, y + 4, 6, 0.45, 1.2, j % 2 ? navy : white);
		}
	}
	const lid = 56 + 6 * q.stroke + 2.5 * q.idle + q.gap;
	post(0, 0, 53, 21, lid - 52, dark);
	post(0, 0, lid, 24, 5, blue);
	ring(0, 0, lid + 5, 23.5, 0.8, nickel);
	for (let j = 0; j < 4; j++) {
		const f = bench(m, (j * tau) / 4 + 0.22);
		f.box(0, 24, 14, 11, 11, 44, navy);
		f.box(0, 27, 15, 8, 7, 42, blue);
		f.post(0, 24, 51, 3.6, lid - 49, nickel);
		f.box(0, 24, lid, 11, 11, 6, blue);
		for (const y of [18, 53]) f.axle(0, 30.5, y, 1.1, 1, nickel);
		for (let i = -1; i <= 1; i++) f.box(1.7 * i, 30.7, 22, 0.84, 0.5, 10, navy);
		const h = 19 + 24 * q.stroke;
		f.box(0, 28, h, 12, 7, 6, iron);
		f.box(0, 31.7, h + 2, 8, 1, 2, q.state === 'idle' ? nickel : lamp(ice));
	}
	for (const [r, h, c] of [
		[14, 1, navy],
		[12, 2, pewter],
		[10, 2.7, dark],
	])
		post(0, 0, lid + 5, r, h, c);
	for (let j = 0; j < 6; j++) {
		const f = bench(m, (tau * j) / 6 + q.turn / 6);
		f.box(0, 5, lid + 7.7, 2.6, 8, 1, blue);
	}
	post(0, 0, lid + 7.7, 2.2, 1.6, nickel);
	return [0, 0, lid + 9];
}

function mysql(m, q) {
	m.skid(teal);
	const y = disks(m, q, navy),
		f = bench(m, 0.68);
	// A rocking dolphin beam on a central bearing. Its beak drives the
	// transaction latch while the tail raises the counterweight.
	const a = 0.19 - 0.59 * q.stroke + 0.1 * q.idle + 0.045 * q.shake;
	const h = y + 23;
	const pivot = (x, v) => [x * Math.cos(a) - v * Math.sin(a), h + x * Math.sin(a) + v * Math.cos(a)];
	f.box(0, -8, y, 8, 7, 23, pewter);
	f.axle(0, -3, h, 5.2, 15, iron);
	const dolphin = new T.Shape();
	dolphin.moveTo(-26, -7);
	dolphin.bezierCurveTo(-20, 4, -12, 9, -4, 10);
	dolphin.quadraticCurveTo(-5, 14, -12, 16);
	dolphin.quadraticCurveTo(-4, 18, 4, 11);
	dolphin.bezierCurveTo(14, 12, 22, 9, 23, 4);
	dolphin.lineTo(32, 2);
	dolphin.quadraticCurveTo(32, -0.8, 20, -1);
	dolphin.lineTo(12, -2);
	dolphin.quadraticCurveTo(7, -11, 1, -10);
	dolphin.lineTo(4, -2);
	dolphin.quadraticCurveTo(-9, 0, -24, -10);
	dolphin.quadraticCurveTo(-27, -17, -33, -17);
	dolphin.lineTo(-30, -9);
	dolphin.lineTo(-34, -5);
	dolphin.quadraticCurveTo(-30, -4, -26, -7);
	f.plate(dolphin, 0, -4.5, h, 10, 0x408da5, a);
	const body = new T.Shape();
	body.moveTo(-19, -5);
	body.quadraticCurveTo(-4, 11, 15, 6);
	body.quadraticCurveTo(8, 11, -4, 9);
	body.quadraticCurveTo(-13, 7, -19, -5);
	f.plate(body, 0, 5.7 + q.gap, h, 0.9, 0x86c7d7, a);
	const [x, v] = pivot(17, 5);
	f.axle(x, 5.7, v, 1.35, 1, dark);
	f.axle(0, 5.7, h, 2.4, 1, navy);
	f.axle(0, 6.5, h, 1.3, 1, nickel);
	for (const [tip, depth, x] of [
		[25, 1, 23],
		[-26, -8, -21],
	]) {
		const [px, py] = pivot(tip, depth);
		const bottom = py - 7;
		f.post(x, 1, y, 4, 6, iron);
		f.post(x, 1, y, 2.5, bottom - y, nickel);
		f.rod([x, 1, bottom], [px, 1, py], 1.4, copper);
		f.axle(px, 1, py, 1.6, 12, nickel);
	}
	f.box(0, 14, y, 26, 9, 3, teal);
	for (let i = -3; i <= 3; i++) {
		f.box(i * 3.2, 14, y + 3, 2.5, 7, 1.7, q.stroke * 7 > i + 3 ? corn : nickel);
	}
	return relief(m, q, 22, -20, 46, teal);
}

// The campaign optical printer and the gallery model share the cast hood.
export function blenderHood() {
	const shape = new T.Shape();
	shape.moveTo(-16, 10);
	shape.lineTo(-28, 10);
	shape.bezierCurveTo(-34, 10, -34, 16, -29, 16);
	shape.lineTo(-5, 16);
	shape.lineTo(-13, 23);
	shape.bezierCurveTo(-16, 27, -12, 30, -8, 28);
	shape.lineTo(15, 13);
	shape.bezierCurveTo(32, 0, 17, -17, 0, -17);
	shape.bezierCurveTo(-9, -17, -21, -12, -21, -2);
	shape.lineTo(-30, -10);
	shape.bezierCurveTo(-35, -14, -39, -9, -35, -6);
	shape.closePath();
	shape.holes.push(circle(11.7));
	return shape;
}

function blender(m, q) {
	const orange = 0xe87b37;
	m.skid(orange);
	const y = disks(m, q, iron, 1, 27),
		f = bench(m, 0.67);
	// Articulated optical head. The three branches of the orange casting
	// are light guides. The inner gimbal pivots on a horizontal trunnion.
	f.box(0, -11, y, 12, 8, 28, iron);
	f.axle(0, -7, 53, 6, 18, pewter);
	const rotate = -0.11 + 0.68 * q.stroke + 0.14 * q.idle + 0.07 * q.shake;
	const shape = blenderHood();
	f.plate(shape, 0, -5, 53, 12, orange, rotate);
	f.axle(0, 0, 53, 11.6, 13, iron);
	f.axle(0, 5, 53, 11.5, 4, ivory);
	f.ball(0, 7, 53, 8.8, 6.4, blue);
	f.ball(-2, 12.8, 56, 1.4, 0.65, white);
	for (const x of [-14, 14]) {
		f.post(x, 0, y, 2.8, 22, pewter);
		f.axle(x, 0, 47, 3.8, 13, orange);
		f.axle(x, 7, 47, 1.8, 1, iron);
	}
	// A row of render buckets fills under the traversing carriage.
	f.box(0, 13, y, 36, 13, 4, pewter);
	for (let i = 0; i < 6; i++)
		for (const z of [10, 16]) {
			f.box(i * 5 - 12.5, z, y + 4, 4.6, 5.4, 0.5, q.travel * 6 > i ? (z === 10 ? blue : orange) : navy);
		}
	f.box(-14 + 28 * q.stroke, 13, y + 5 + q.gap, 2, 15, 2, nickel);
	return relief(m, q, 22, -21, 45, orange);
}

function vault(m, q) {
	m.skid(0x475e78);
	const { profile, shaft, block, smallScrew } = m;
	const h = 42;
	// The locking wheel drives six bolts radially into the door surround.
	profile(panel(0, 0, 56, 58, 6), 0, -24, h, 39, navy);
	const face = panel(0, 0, 56, 58, 6);
	face.holes.push(circle(21.5));
	profile(face, 0, 15, h, 9, pewter);
	shaft(0, 15, h, 21.4, 3, dark);
	shaft(0, 18, h, 18.5, 4, navy);
	m.ring(0, 20, h, 16, 0.85, nickel, 'z');
	const turn = q.stroke * 1.3 + q.idle * 0.22 + 0.12 * q.shake;
	for (let i = 0; i < 6; i++) {
		const a = (tau * i) / 6,
			s = Math.sin(a),
			c = Math.cos(a);
		const dist = 21 - q.stroke * 6;
		m.strut([s * (dist - 8), 22, h + c * (dist - 8)], [s * dist, 22, h + c * dist], 2, nickel);
		const x = 11 * Math.sin(a + turn),
			v = 11 * Math.cos(a + turn);
		m.strut([0, 26, h], [x, 26, h + v], 1.4, copper);
		shaft(x, 26, h + v, 1.6, 2.3, ivory);
	}
	m.ring(0, 26, h, 11, 1.65, copper, 'z');
	shaft(0, 22, h, 4, 12, pewter);
	shaft(0, 28, h, 2.7, 2, nickel);
	for (const x of [-23, 23]) for (const y of [18, 66]) smallScrew(x, 24, y);
	for (const y of [23, 51]) {
		m.post(-26, 24, y, 2.8, 11, iron);
		m.post(-26, 24, y + 8, 3, 2, nickel);
	}
	block(28.7 + q.gap, -3, 21, 1.6, 27, 38, iron);
	block(29.5 + q.gap, -3, 22, 1.2, 25, 36, navy);
	for (let j = -3; j <= 3; j++) block(30.25 + q.gap, -3 + j * 2.5, 46, 0.4, 1.2, 8, dark);
	for (const y of [25, 55]) for (const z of [-12, 6]) smallScrew(30.2 + q.gap, z, y, true);
	// Recessed top entry for the backup ledger.
	block(0, -3, 71, 34, 17, 1.5, iron);
	block(0, -3, 72.5, 27, 7, 1, dark);
	block(0, -3, 72, 23, 2, 1 + 9 * q.stroke, ivory);
	for (const z of [-7, 1]) shaft(0, z, 73, 1.7, 29, nickel, true);
	return [0, -3, 73];
}

function virtualDb(m, q) {
	const plum = 0x8e699e,
		shadow = 0x5a4269;
	m.skid(shadow);
	const y = disks(m, q, plum, 1, 28);
	const f = bench(m, 0.63);
	// Thin plates are separated by a movable spacer on a hollow core.
	// A rotary reader runs on the twin arms of the open support yoke.
	const lift = 7 * q.stroke + 2 * q.idle;
	m.post(0, 0, y, 5, 35 + lift, pewter);
	for (const sign of [-1, 1]) {
		const x = sign * 24;
		f.box(x, 0, y, 6, 11, 41, shadow);
		f.post(x, 0, y + 41, 2.2, lift + 4, nickel);
		f.box(x, 0, y + 45 + lift, 7, 12, 2, plum);
		f.box(x, 6, y + 5, 3, 1, 26, dark);
		f.box(x, 7, y + 5 + q.stroke * 19, 4, 1.6, 7, nickel);
	}
	for (let i = 0; i < 3; i++) {
		const h = y + 5 + i * (12 + lift * 0.5 + 0.5 * q.gap);
		m.post(0, 0, h, 19, 2, shadow);
		m.post(0, 0, h + 2, 18, 6, plum);
		m.ring(0, 0, h + 7, 18, 0.75, nickel);
		m.post(0, 0, h + 8, 15, 0.5, iron);
		for (let j = 0; j < 6; j++) {
			const a = (tau * j) / 6 + i * 0.36 + q.turn / 6;
			bench(m, a).box(0, 18, h + 3, 5, 1, 2.5, j % 2 ? shadow : lamp(ice));
		}
	}
	f.box(0, 0, y + 45 + lift, 47, 8, 2, pewter);
	m.post(0, 0, y + 35 + lift, 3, 12, iron);
	m.post(0, 0, y + 46 + lift, 7, 3, shadow);
	m.post(0, 0, y + 49 + lift, 5, 1, dark);
	m.ring(0, 0, y + 50 + lift, 5, 0.65, nickel);
	return [0, 0, y + 50 + lift];
}

function neo4j(m,q) {
 m.skid(navy);
 const y=disks(m,q,blue), f=bench(m,0.72);
 const hubs=[[-18,0,y+10],[0,0,y+34],[19,0,y+16],[0,0,y+5]];
 for(const [i,a] of hubs.entries()){
  const b=hubs[(i+1)%4];
  f.rod(a,b,2.2,pewter);
  f.post(a[0],-4,y,2,a[2]-y,iron);
  f.axle(...a,8,11,navy);
  f.ball(a[0],6,a[2],6,3,teal);
  f.ball(a[0],9,a[2],3,2,ivory);
  const t=q.travel*4-i;
  if(t>=0&&t<1) f.ball(a[0]+t*(b[0]-a[0]),11,a[2]+t*(b[2]-a[2]),3,3,corn);
 }
 return [0,0,y+42];
}
const machines = {
 neo4j,
	redis,
	kafka,
	cassandra,
	mongodb,
	s3,
	elasticsearch,
	clickhouse,
	ffmpeg,
	dynamodb,
	mysql,
	blender,
	vault,
	'virtual-db': virtualDb,
};

export function storage(m, art, motion) {
	const { phase, state, idle, shake } = motion;
	const travel = state === 'idle' ? 0 : phase;
	const turn = tau * travel + 0.39 * idle + 0.23 * shake;
	const gap = state === 'overload' ? 2 + 1.8 * shake : 0;
	return machines[art](m, { ...motion, travel, turn, gap });
}
