// Half-tile pitch along the blade bank and one tile between its rows.
// The top of the host's original twist-lock is the common mounting point.
import { releaseFrame } from './models.js';
import { iron, pewter, dark, nickel, ivory, lamp } from './mechanics.js';
import { bench, reel } from './storage.js';
const paint = 0x38679d;
const green = 0x357467;
const signal = 0x94ffe1;

// Under an open service lid a Node.js reader exposes both of its tools.
// Keep the intake and impeller one half tile apart on each deck axis so
// the original ticket never rides on the spindle.
const intake = 6 * Math.SQRT2;
const cobalt = 0x3075bb;
function reader({ block, post, hex, shaft }, pose) {
	const closed = pose === 0;
	const ink = closed ? iron : pose === 2 ? 0x218578 : cobalt;
	const y = closed ? 21 : 26;
	block(0, 0, 16, 39, 39, 2.5, dark);
	block(0, 0, 18.5, 37.6, 37.6, y - 18.5, ink);
	block(0, 0, y, 37.4, 37.4, 1.3, nickel);
	block(0, 0, y + 1.3, 36, 36, 1.1, ink);
	for (const t of [-11, -7, -3, 1]) block(t, 19, 19, 1.8, 1.5, y - 18.8, dark);
	for (const side of [-1, 1]) post(15 * side, 15 * side, y + 2.4, 1.3, 1.7, nickel);
	block(9, 13, y + 2.4, 12, 5, 1.3, dark);
	for (const x of [5, 9, 13]) block(x, 13, y + 3.7, 2.7, 3, 1, closed ? lamp(0xffb35d) : nickel);
	// An enamel collar and recessed hex socket remain fixed beneath the
	// moving blades. A cold Pod sits low with the shaft retracted.
	hex(-intake, intake, y + 1.7, 11.7, 3, pewter);
	hex(-intake, intake, y + 4.7, 11.5, 1.7, closed ? iron : ivory);
	post(-intake, intake, y + 6.4, 9.1, 1, dark);
	if (closed) {
		hex(-intake, intake, y + 7.4, 6, 1.4, pewter);
		hex(-intake, intake, y + 8.8, 3.5, 1.2, lamp(0xffae50));
	}
	// A half-tile elevator mouth. The surrounding rails are outside
	// the pallet footprint. The near lip is the playback clip plane.
	block(intake, -intake, y + 2.4, 18, 18, 0.4, dark);
	for (const s of [-1, 1])
		block(intake + 9.6 * s, -intake, y + 2.4, 2, 19, 2.2, closed ? pewter : nickel);
	for (let i = -1; i <= 1; i++)
		shaft(intake, -intake + i * 5.5, y + 2.8, 1.45, 15, closed ? pewter : iron, true);
	if (closed) {
		for (const z of [-4.2, 4.2]) block(intake, -intake + z, y + 4.25, 16.5, 8, 1.5, pewter);
	} else if (pose === 2) {
		for (const x of [5, 10]) block(x, 6, y + 2.4, 3.2, 7, 2.5, lamp(signal));
	}
}

function impeller({ post, box, hex }, step) {
	const x = -intake, z = intake;
	const angle = step ? (step - 1) * Math.PI / 6 : 0;
	for (let i = 0; i < 3; i++) {
		const a = angle + i * Math.PI * 2 / 3;
		const blade = step ? lamp(i ? 0x76dbff : 0xffb869) : pewter;
		box(x + 5.4 * Math.cos(a), z + 5.4 * Math.sin(a), 33.4, 6.4, 4.6, 2, blade)
			.rotation.y = -a - 0.3;
	}
	post(x, z, 33.4, 3.8, 2.3, cobalt);
	hex(x, z, 35.7, 3.1, 2.1, step ? lamp(0xffedc4) : nickel);
}

// The optical bridge travels along the two rails straddling the
// reader's well. Its stroke scans the ticket from back to front.
function readBridge({ block }, step) {
	const z = -intake - 8 + step * 2;
	for (const sign of [-1, 1]) {
		const x = intake + sign * 9.6;
		block(x, z, 30, 2, 3, 11, pewter);
		block(x, z, 39, 3, 4, 4, cobalt);
	}
	block(intake, z, 41, 18, 2.5, 2, nickel);
	block(intake, z + 1, 40, 15, 1.5, 1.8, lamp(signal));
}

function readLamp({ block }) {
	block(9, 13, 29, 14.5, 6, 1.9, dark);
	block(9, 13, 30.9, 13, 5, 1.9, lamp(0xffb241));
	block(9, 13, 32.8, 8, 3.6, 1.1, lamp(0xffefb4));
}

// The accelerated film machine fits one twist-lock on the closed rack.
// Both drums face along +Z. Their shafts, the stock and the shutter
// remain aligned with the physical well when the service lid is opened.
const jade = 0x28785e;
function filmPrinter(m, step) {
	const { block, shaft, post, strut } = m;
	const cold = step === 0;
	const running = step > 1;
	const ink = cold ? iron : jade;
	const height = cold ? 21 : 24;
	block(0, 0, 16, 26, 31, 1.6, dark);
	block(0, 0, 17.6, 25, 30, height - 17.6, ink);
	block(0, 0, height, 26.4, 30, 1.4, nickel);
	block(0, 0, height + 1.4, 25, 29, 1.2, dark);
	for (const z of [-9, -5, -1, 3, 7]) block(12.8, z, 18.7, 1.1, 2, 2.25, cold ? dark : pewter);
	for (const x of [-9, -4, 1, 6]) block(x, 15.1, 18.5, 3, 1.4, 1.9, iron);
	// A flush metal lid covers the half-tile well until startup. The open
	// grating sits 27 units above the base (22 projected pixels).
	if (cold) {
		for (const z of [-4.5, 4.5])
			block(0, z, 23.6, 17, 8.5, 2.1, pewter);
		block(0, 0, 25.7, 11, 3, 1, lamp(0xffa654));
	} else {
		for (const z of [-6, -2, 2, 6]) block(0, z, 26.6, 17, 3.1, 0.45, pewter);
	}
	for (const s of [-1, 1]) {
		block(s * 10.9, 0.5, height + 2.6, 3.4, 20, 2.1, ink);
		block(s * 10.9, 0.5, height + 4.7, 2.3, 16, 1.1, nickel);
		if (!cold) {
			// The pressure shoe travels on these rails between two solid stops.
			block(s * 10.9, 0.25, 29.8, 1.55, 22.5, 0.9, pewter);
			for (const v of [-11.5, 12]) block(s * 10.9, v, 29, 3.1, 2.6, 2.1, iron);
		}
	}
	// The film moves from the feed through two tensioners to take-up.
	// Retract the mast and cover the spindles during a cold start.
	const f = bench(m, 0);
	const axis = cold ? 32 : 50;
	const phase = running ? (step - 2) * Math.PI / 6 : 0;
	block(0, -13, height + 2.6, 23.6, 4, 4, ink);
	for (const s of [-1, 1]) {
		const x = s * 8.35;
		block(x, -15.5, height + 6.6, 5, 4, axis - height - 4.2, ink);
		shaft(x, -13, axis, 2.5, 8.5, nickel);
		if (cold) {
			shaft(x, -12, axis, 7.7, 5, iron);
			shaft(x, -9.1, axis, 6.9, 1, pewter);
			shaft(x, -8.4, axis, 3, 1.2, dark);
			continue;
		}
		const hub = s > 0 ? 0x7decb0 : ivory;
		reel(f, x, -10, axis, 8, 4, phase, running ? hub : nickel, 0x081517);
		// An eccentric brass stud keeps direction readable at 1×.
		const a = phase + s * Math.PI / 4;
		const u = x + 5.3 * Math.cos(a), v = axis + 5.3 * Math.sin(a);
		shaft(u, -8.1, v, 2.25, 1.3, iron);
		shaft(u, -7.1, v, 1.9, 1, running ? lamp(s < 0 ? 0xffedb0 : 0xffb432) : pewter);
		shaft(s * 4.7, -10, 33.4, 2.8, 5, iron);
		shaft(s * 4.7, -7, 33.4, 1.5, 1.3, running ? ivory : nickel);
		strut([s * 15.2, -12.1, axis - 3], [s * 5.2, -12.1, 31.6], 1.25, dark);
	}
	// The leading sill is left clear for the front pressure shoe.
	for (const x of [-11, 11]) post(x, 12.4, height + 2.6, 1.6, 1.8, nickel);
}

function stroke(t, start, end) {
	const u = Math.min(1, Math.max(0, (t - start) / (end - start)));
	return u * u * (3 - 2 * u);
}

// A split roller rises on two cheeks outside the half-tile pallet.
// It closes above the reel, traverses the guide and retracts on return.
function filmGate({ block, post, shaft }, step) {
	const busy = step > 0;
	const t = busy ? (step - 1) / 16 : 0;
	const rise = stroke(t, 0, 0.18) - stroke(t, 0.77, 1);
	const close = stroke(t, 0.188, 0.312) - stroke(t, 0.62, 0.75);
	// Clear the tallest reel even while its shuttle is raised.
	const h = 32.4 + 22.4 * rise;
	const z = 8 - 15 * (stroke(t, 0.25, 0.625) - stroke(t, 0.68, 1));
	block(0, 11.9, 26.6, 17.8, 4, 1.25, iron);
	block(0, 12, 27.85, 15.4, 2.3, 1.25, busy ? lamp(signal) : nickel);
	for (const s of [-1, 1]) {
		const x = s * 10.9;
		block(x, z, 30.7, 3.7, 4.9, 1.45, jade);
		post(x, z, 31.85, 1.5, h - 31.55, nickel);
		block(x, z, h, 4.7, 5.1, 3.3, jade);
		block(x, z, h + 3.3, 3.8, 4.5, 1.5, busy ? lamp(0xffbf65) : iron);
		if (close) {
			// A small clearance at the joint also keeps the two end faces
			// from occupying the same plane at full extension.
			const length = 9.62 * close;
			shaft(s * (9.8 - length / 2), z, h + 1.5, 1.95, length, pewter, true);
			block(s * (9.8 - length / 2), z + 1.35, h + 1.7, length, 1.55, 1.44, lamp(0x8dfff0));
		}
	}
}

// An address lamp replaces the standard nickel stop on the near
// corner. It stays clear of the spindles even with all slots winding.
function filmPilot({ block, post }) {
	const x = -10.9, z = 12.4;
	post(x, z, 26, 3.9, 3.5, dark);
	post(x, z, 29.5, 3.6, 4.6, lamp(0xffa62f));
	post(x, z, 34.1, 3.6, 1.5, lamp(0xffefac));
	post(x, z, 35.6, 2.8, 0.8, brass);
	block(0, 13, 27.4, 14.8, 2.5, 2.6, lamp(0xffc343));
}

// A stepped rear bench keeps the reader and the near bander visible
// simultaneously. Eleven model units project to nine native pixels.
function riser({ block }, narrow) {
	const w = narrow ? 16.5 : 28;
	block(0, 0, 16, w, 29, 2, pewter);
	block(0, 0, 18, w - 1, 28, 7, iron);
	block(0, 0, 25, w, 29, 2, nickel);
	for (const side of [-1, 1]) {
		block(side * (w / 2 - 3), 14, 18, 2, 2, 7, pewter);
		block(w / 2 - 0.5, side * 11, 18, 2, 2, 7, dark);
	}
}

function chassis({ block, box, post, shaft }, wide) {
	const a = wide ? 46 : 34;
	// Enclose both feed wells inside the host flange. The pod sockets
	// stay on the same twist locks above the recessed steel apron.
	const half = 12 * Math.SQRT2;
	const edge = 3 * half + 12;
	const width = a + edge, depth = 35 + edge;
	const cx = (edge - a) / 2, cz = (edge - 35) / 2;
	block(cx, cz, 2, width, depth, 3.15, dark);
	block(cx, cz, 5, width - 1.2, depth - 1.2, 3, pewter);
	block(cx, cz, 8, width - 3.5, depth - 3.5, 1.12, iron);
	for (const right of [false, true]) {
		const x = right ? 3 * half : half, z = right ? half : 3 * half;
		block(x, z, 9, 22.3, 22.3, 1, dark);
		for (let i = -2; i <= 2; i++)
			shaft(x + (right ? 0 : 4 * i), z + (right ? 4 * i : 0), 11.18, 1.5, 17, i % 2 ? pewter : iron, right);
		for (const side of [-1, 1]) block(x + (right ? 0 : side * 10), z + (right ? side * 10 : 0),
			10, right ? 20 : 2, right ? 2 : 20, 3, nickel);
	}
	for (let i = -2; i <= 2; i++) {
		block(3 * half + i * 3, 3 * half, 9, 1.6, 13, 1, dark);
	}
	block(0, 0, 9, a * 2, 70, 3, iron);
	block(0, 0, 12, a * 2, 70, 3, pewter);
	block(0, 0, 15, a * 2 - 2, 68, 1, dark);
	for (const s of [-1, 1]) {
		block(s * (a - 1), 0, 15, 2.2, 68, 2, nickel);
		block(0, s * 34, 15, a * 2 - 5, 2.1, 2, nickel);
		for (const t of [-1, 1]) post(s * (a - 3), t * 31, 16, 1.65, 1.75, iron);
	}
	for (let i = -2; i <= 2; i++) {
		box(i * 11, 35.4, 10.5, 7, 1, 2, paint);
		box(a + 0.4, i * 11, 10.5, 1, 7, 2, paint);
	}
}

// The gripper and the stops are empty mechanisms. The registered
// package or read tray is inserted between these planes at playback.
function shuttle({ block }, front) {
	if (!front) {
		block(0, 0, 0, 19, 19, 1.4, dark);
		block(0, 0, 1.4, 17, 17, 1, pewter);
		block(0, 0, 2.4, 15, 15, 1, iron);
	}
	const sign = front ? 1 : -1;
	for (const side of [false, true]) {
		const x = side ? sign * 9 : 0, z = side ? 0 : sign * 9;
		block(x, z, 1.5, side ? 2 : 9, side ? 9 : 2, 4.5, paint);
		block(x, z, 6, side ? 2 : 9, side ? 9 : 2, 1, nickel);
		block(x, z, 7, side ? 1 : 4, side ? 4 : 1, 0.8, lamp(signal));
	}
}

function ram({ post }) {
	post(0, 0, -41, 3.6, 40, nickel);
	post(0, 0, -5, 4.7, 5, iron);
	for (const y of [-32, -19, -8]) post(0, 0, y, 4, 2, pewter);
}

// The open rack exposes the upper half of the same head. Two cylinders
// stand clear of a half-tile package. Their rods travel with the crimping
// beam so the incoming carton can rise between them on its own lift.
const enamel = 0x287d75, brass = 0xe8a347;
function assemblyBed({ post, block }, ready) {
	block(0, 0, 16, 39, 39, 2, dark);
	block(0, 0, 18, 38, 38, 1.6, pewter);
	block(0, 0, 19.6, 36, 36, 4, ready ? enamel : iron);
	block(0, 0, 23.6, 34, 34, 1.1, nickel);
	block(0, 0, 24.7, 32, 32, 1.3, iron);
	block(0, 0, 26, 20.5, 20.5, 0.5, dark);
	for (const n of [-6, -2, 2, 6]) block(n, 0, 26.5, 3, 18, 0.8, pewter);
	for (const s of [-1, 1]) {
		block(12 * s, 0, 26, 2.6, 20, 1.6, nickel);
		for (const t of [-1, 1]) post(s * 14, t * 14, 26, 1.25, 1.2, pewter);
	}
	block(0, 14, 26, 23, 3.8, 0.7, dark);
	block(14, 1, 26, 3, 9, 1.4, ready ? lamp(signal) : lamp(0xffae50));
	for (const [x, z] of [[-17, 3], [3, -17]]) {
		const y = ready ? 39 : 30;
		post(x, z, 21, 4, y - 21, ready ? enamel : dark);
		post(x, z, y - 5, 4.1, 2, ivory);
		post(x, z, y, 4.2, 2, pewter);
		post(x, z, y + 2, 3.6, 1.2, ready ? brass : iron);
	}
	// The parked die sits below the top of the sleeves during boot.
	if (!ready) crosshead({ post, block }, -1);
}

function crosshead({ post, block }, step) {
	// The underside meets the 13.3-unit top of the existing carton on
	// the 27-unit grating. Keep the moving part above the live cargo.
	const rest = 40.3;
	const y = step < 0 ? 31 : rest + (8 - Math.max(1, step)) * 1.55;
	const lit = step > 0;
	for (const [x, z] of [[-17, 3], [3, -17]]) {
		const base = step < 0 ? 33 : 42;
		post(x, z, base, 2, y + 4 - base, nickel);
		post(x, z, y + 3.8, 3.6, 4.2, enamel);
		post(x, z, y + 8, 2.8, 1, lit ? lamp(signal) : ivory);
	}
	block(-7, 3, y + 4.3, 20, 3.8, 3.9, ivory);
	block(3, -7, y + 4.3, 3.8, 20, 3.9, ivory);
	post(0, 0, y, 6.2, 1.3, dark);
	post(0, 0, y + 1.3, 6.6, 2.5, brass);
	post(0, 0, y + 3.8, 5.7, 5.5, enamel);
	post(0, 0, y + 9.3, 4.6, 1, nickel);
	post(0, 0, y + 10.3, 2.9, 1, lit ? lamp(0xffc064) : iron);
}

// A matched pair of address lamps on the two fixed cylinders. In a
// fully occupied rack, pilots out on the floor disappear behind the
// nearer row of presses. Keep these beside the carton at shoulder height.
function pilot({ post }) {
	for (const [x, z] of [[-17, 5], [5, -17]]) {
		post(x, z, 27, 4.9, 2, dark);
		post(x, z, 29, 4.5, 5.5, lamp(0xffaa40));
		post(x, z, 34.5, 4.2, 1.3, lamp(0xffefb4));
		post(x, z, 35.8, 4.6, 1.8, brass);
	}
}

// The counterfoil stays flat on the bed until the next carton arrives.
// Both sizes of press use the same slip. Seat it at the grating height.
function counterfoil({ block, post }, late) {
	const ink = late ? 0xdb3725 : 0x16b384;
	block(0, 0, 27.5, 15.4, 18, 1.25, dark);
	block(0, 0, 28.75, 14.6, 17, 1.1, ivory);
	block(0, -5.4, 29.85, 14.6, 5.8, 0.7, ink);
	block(-2, 0, 29.85, 8.4, 1.7, 0.6, iron);
	block(-3.2, 4, 29.85, 5.6, 1.7, 0.6, iron);
	post(3.4, 4.4, 29.85, 3.1, 1.1, ink);
}

// Under the closed lid only the lifting shoe is exposed. Side by side
// half-tile loads share no hardware. The front ledge projects beyond
// the package so the lift stays visible even when the bank is full.
function saddle({ block, post }, step) {
	const deck = 30 + Math.max(0, step - 1) / Math.sqrt(2 / 3);
	block(0, 0, 16, 16.6, 29, 2.8, iron);
	block(0, 0, 18.8, 15.8, 27, 3.7, enamel);
	block(0, 0, 22.5, 15.8, 27, 1.1, nickel);
	block(0, 0, 23.6, 15.5, 26, 1.2, dark);
	post(0, 0, 24.8, 6, deck - 28.8, pewter);
	block(0, 0, deck - 4, 16.5, 24, 2.1, enamel);
	block(0, 0, deck - 1.9, 16.5, 24, 1.9, nickel);
	block(0, 0, deck, 15.7, 16.8, 0.5, iron);
	for (const z of [-10.7, 10.7]) {
		block(0, z, deck, 15, 3.6, 1.5, enamel);
		block(0, z, deck + 1.5, 10, 2.4, 1, step ? lamp(signal) : pewter);
	}
}

// One retaining bar across the two front feet ties the logging spool
// to its application. Bake from the nearer mount, including on the bend.
function clamp({ block }, pose) {
	const bend = pose === 2;
	const pitch = (pose ? 24 : 12) * Math.SQRT2;
	const lip = bend ? 8.5 : 14;
	const bar = (offset, depth, y, width, length, h, color) => {
		const u = offset - pitch / 2;
		const v = lip + depth;
		if (bend) block(v, u, y, length, width, h, color);
		else block(u, v, y, width, length, h, color);
	};
	bar(0, 0, 18, pitch + 11, 4, 5, dark);
	bar(0, 0.8, 22.9, pitch + 11.5, 3.8, 1.8, nickel);
	for (const s of [-1, 1]) bar(s * pitch / 2, 2.3, 18.2, 5, 2.8, 6.9, pewter);
	bar(0, 2, 19.2, 6, 3, 6.8, paint);
	bar(0, 3.6, 21, 4, 1.1, 2.8, nickel);
}

// The agent winds paper between two spindles. On a sidecar the same
// stock feeds out under a short print bar on the shared saddle.
function logger({ block, post, box, shaft, drum }, y, paired, ink, step, startup) {
	// A restart disengages the drive. Keep the cassette in its socket
	// and raise the telltale through the hub of the stopped supply reel.
	const drop = startup === undefined ? 0 : [0, 1, 3, 5, 6, 6, 5, 5, 5, 5, 5][startup];
	const paper = 0xffe4af;
	const bed = y + (paired ? 7 : 5);
	const angle = step ? (step - 1) * Math.PI / 4 : 0;
	const lampColor = step ? lamp(0x96ece6) : pewter;
	block(0, 0, y, 14, 25, bed - y, ink);
	block(0, 0, bed, 13.4, 25, 1, dark);
	// On the shared blade the paper unwinds toward the exposed platen.
	// The agent has a second, raised take-up spindle behind the first.
	for (const z of paired ? [-6.25, 6.25] : [-5]) {
		const h = bed + (paired && z < 0 ? 5 : 1) - drop;
		if (h > bed) post(0, z, bed + 1, 6, h - bed, pewter);
		post(0, z, h + 1, 5.6, 6, paper);
		post(0, z, h + 7, 5.9, 1, nickel);
		post(0, z, h + 8, 4.9, 0.8, dark);
		if (startup && z > 0) {
			const rise = [0, 0, 1, 3, 7, 12, 15, 16, 14, 13, 13][startup];
			const top = h + 9.5 + rise;
			const glass = lamp(startup < 8 ? 0xffe7a1 : 0xe4a254);
			post(0, z, h + 8.8, 3.2, rise + 0.7, iron);
			post(0, z, top, 5.6, 1.2, dark);
			drum(0, z, top + 1.2, 5, 4.6, glass);
			post(0, z, top + 5.8, 5.6, 1.5, pewter);
			drum(0, z, top + 7.3, 3.2, 0.6, glass);
			continue;
		}
		post(0, z, h + 8.8, 1.7, 1.3, brass);
		for (const sign of [-1, 1]) {
			const radius = sign * 3.25;
			box(Math.cos(angle) * radius, z + Math.sin(angle) * radius, h + 8.8,
				2.7, 2, 0.6, step ? lamp(0xffe4af) : ivory).rotation.y = -angle;
		}
	}
	if (paired) {
		block(5.6, 0, bed + 4 - drop, 0.5, 12.5, 4.8, paper);
	} else {
		const stroke = step ? 2.7 * Math.sin(angle) ** 2 : 0;
		block(0, 6.6, bed + 1, 11, 12, 2, pewter);
		box(0, 7, bed + 3, 9, 12, 0.5, lamp(0xe9d8af));
		box(0, 12.7, bed - 2, 9, 0.6, 5.5, lamp(0xe9d8af));
		for (const z of [5, 10]) block(0, z, bed + 3.5, 6, 1.4, 0.24, dark);
		for (const x of [-5.6, 5.6]) post(x, 6, bed + 3, 1.1, 8, nickel);
		block(0, 6, bed + 6.6 - stroke, 13, 3.5, 2.3, ink);
		shaft(0, 6, bed + 9.6 - stroke, 1.15, 11, brass, true);
	}
	// A single bright shoe advances in the groove beside the reel.
	const travel = -6 * Math.cos(angle);
	block(6.75, 0, bed, 1.7, 20, 2.3, iron);
	box(7.1, travel, bed + 2.3, 2.2, 6, 5, lampColor);
	box(7.2, travel, bed + 7.3, 2, 6, 1.3, nickel);
}

// A service blade runs the same circular die as the remote counter.
// The twin ceramic bars are visible from above even when the bay ahead
// is full. Both feet fit between the standard half-tile rails.
function dieBlade({ block, post, box }, pose) {
	const enamel = 0x75488c, rim = 0xc09adc;
	if (pose < 0) {
		// Folded tooling. The amber starter is on the same lug as the
		// ordinary reader so a cold host still shows which seats it owns.
		block(0, 0, 18.9, 15.5, 27, 2.4, enamel);
		block(0, 0, 21.3, 14, 25, 1.3, 0x402a54);
		for (const z of [-10, 10]) {
			block(0, z, 22.6, 13, 3, 1.8, enamel);
			box(0, z, 24.4, 8.5, 2.2, 1.2, lamp(0xe4af6a));
		}
		post(0, 0, 22.6, 7.2, 1.2, nickel);
		post(0, 0, 23.8, 6.5, 1.3, enamel);
		for (const x of [-2.5, 2.5]) box(x, 0, 25.1, 2.6, 8.8, 0.75, ivory);
		return;
	}
	const down = [0, 0, 1.1, 4.4, 7, 7, 4, 1.4, 0.2][pose];
	const ink = pose > 0 ? lamp(0x9effd9) : ivory;
	block(0, 0, 18.9, 15.5, 27, 4.9, enamel);
	block(0, 0, 23.8, 15.6, 27, 1.2, nickel);
	block(0, 0, 25, 14, 25.5, 1.1, 0x402a54);
	for (const z of [-10, 10]) {
		block(0, z, 26.1, 14.8, 5, 3, enamel);
		block(0, z, 29.1, 11.6, 3, 0.8, dark);
		box(0, z, 29.9, 8.5, 2.4, 0.8, pose ? lamp(signal) : rim);
	}
	post(0, 0, 26.1, 7.1, 1.7, dark);
	post(0, 0, 27.8, 5.7, 1, pewter);
	post(0, 0, 28.8, 4.4, 7.5 - down, nickel);
	post(0, 0, 36.3 - down, 6.6, 1.3, dark);
	post(0, 0, 37.6 - down, 7.6, 4.3, enamel);
	post(0, 0, 41.9 - down, 7.5, 1.1, nickel);
	post(0, 0, 43 - down, 6.5, 1, enamel);
	for (const x of [-2.5, 2.5]) box(x, 0, 44 - down, 2.6, 8.8, 0.75, ink);
}

// A carton bander. The half-tile well shares the film printer's datum.
// Bake the two shoes separately so the actual parcel can pass between them.
const bandEnamel = 0x713e56;
function bander({ block, post, shaft }) {
	block(0, 0, 16, 24, 28, 2, iron);
	block(0, 0, 18, 23, 27, 6, bandEnamel);
	block(0, 0, 24, 24, 28, 1.5, nickel);
	block(0, 0, 25.5, 23, 27, 1.5, dark);
	for (const sign of [-1, 1]) {
		block(0, sign * 11.5, 27, 22, 3.6, 1.5, pewter);
		block(sign * 10.5, 0, 27.15, 2.4, 16.4, 1.2, iron);
		shaft(sign * 10.5, 0, 28.6, 0.82, 20, nickel);
		post(sign * 9.8, -12.3, 28.6, 1.4, 3.8, nickel);
		block(sign * 6.9, -12.9, 32, 4, 1.9, 15.4, bandEnamel);
	}
	// The raised rear saddle carries a single coil and its fixed idler.
	// Both are behind the carton path throughout the lift stroke.
	block(0, -13, 47.2, 18.2, 1.8, 4.3, iron);
	block(0, -12.95, 51.5, 15.8, 1.65, 1.5, nickel);
	shaft(0, -12, 40.7, 1.65, 14, pewter, true);
	block(0, -10.6, 40.2, 7.6, 1.1, 1.25, ivory);
	for (const z of [-8, -4, 0, 4, 8]) block(11.6, z, 19, 1, 2, 3, dark);
	block(0, 13.6, 18.8, 12, 1, 3.2, iron);
	block(0, 14.15, 20, 8.4, 0.65, 1.5, nickel);
}

// The hub is a separate pose layer and turns only during banding.
function bandFeed({ shaft }, step) {
	const axis = 49.5;
	shaft(0, -11.5, axis, 6.4, 2.45, iron);
	shaft(0, -9.99, axis, 6, 0.7, nickel);
	shaft(0, -9.51, axis, 4.9, 0.42, ivory);
	shaft(0, -9.14, axis, 1.6, 0.52, iron);
	const phase = Math.PI * step / 6;
	for (let i = 0; i < 3; i++) {
		const a = phase + i * Math.PI * 2 / 3;
		shaft(3.55 * Math.cos(a), -9.03, axis + 3.55 * Math.sin(a), 1.1, 0.42, i ? pewter : 0xd89455);
	}
}

function bandPilot({ block }) {
	block(0, 14.53, 20.1, 7.6, 0.5, 1.3, lamp(0xffc174));
}

function bandShoe({ block, shaft }, step, front) {
	const side = front ? 1 : -1;
	const t = step / 10;
	const z = side * (12.1 - 2.75 * t);
	const h = 28.8 + 7.1 * t;
	for (const x of [-9, 9]) {
		block(x, z, 28.9, 4.2, 3.8, 1.55, bandEnamel);
		if (step > 0) block(x, z, 30.35, 2.15, 2.3, h - 28.7, pewter);
		block(x, z, h + 1.65, 4.2, 3.8, 3.2, bandEnamel);
		block(x, z, h + 4.85, 3.1, 2.7, 0.9, nickel);
	}
	shaft(0, z, h + 2.85, 1.4, 14.1, nickel, true);
	block(0, z - side * 1.55, h + 0.85, 13.6, 1.25, 2.4, iron);
	block(0, z + side * 1.45, h + 1.75, 6.2, 1.15, 1.6, step === 10 ? lamp(0xf2c28c) : pewter);
}

function unit(m, type, step) {
	const { block, post, box } = m;
	block(0, 0, 16, 16.6, 29, 1.6, iron);
	block(0, 0, 17.6, 14, 26, 1.3, dark);
	if (type === 'die') return dieBlade(m, step);
	if (type === 'dieBoot') return dieBlade(m, -1);
	if (type === 'empty') {
		for (const z of [-9, 9]) block(0, z, 19, 11, 2, 1, pewter);
		for (const x of [-4, 0, 4]) block(x, 0, 19, 1.6, 11, 0.6, iron);
		return;
	}
	const scanner = type === 'web' || type === 'upgrade';
	const restarting = type === 'agentBoot';
	const logs = type === 'sidecar' || type === 'agent' || restarting;
	const blue = type === 'upgrade' ? 0x387583 : type === 'web' ? 0x367fc1 : paint;
	const starting = type === 'boot' || type === 'bootSupport';
	const cooling = type === 'support' || type === 'bootSupport';
	const busy = step > 0;
	const ink = type === 'fault' ? 0x893a3a :
		logs ? 0x9c6132 :
		type === 'head' || type === 'boot' ? green : blue;
	const y = starting ? 20 : 24;
	block(0, 0, 18.9, 15.5, 27, y - 18.9, ink);
	block(0, 0, y, 15.6, 27, 1.4, nickel);
	block(0, 0, y + 1.4, 14, 25, 1, scanner ? ink : iron);
	if (logs) return logger(m, y + 2.4, type !== 'sidecar', ink, restarting ? 0 : step, restarting ? step : undefined);
	for (const z of [-10, 10]) {
		block(0, z, y + 2.4, 12, 3.2, 2.2, ink);
		box(0, z, y + 4.6, scanner ? 5 : 9, 2.2, 0.7, starting ? lamp(0xe4af6a) : busy ? lamp(signal) : nickel);
	}
	// One distributor per Pod. Additional units share its stroke.
	const rise = step ? 1 + (step - 1) * 0.9 : 0;
	if (scanner) {
		// A compact roller reader. Leave the centre free for the same
		// half-tile card and optical bridge as the open service head.
		block(0, 0, y + 2.35, 14.6, 15.3, 0.8, dark);
		for (let n = -1; n <= 1; n++) {
			const z = n * 5.6;
			m.shaft(0, z, y + 3.2, 1.5, 14, pewter, true);
			const angle = step * Math.PI / 4;
			box(0, z + 1.3 * Math.cos(angle), y + 3.2 + 1.3 * Math.sin(angle),
				12, 1, 0.9, busy ? lamp(0x98dae4) : iron);
		}
		if (type === 'upgrade') for (const z of [-10, 10])
			block(0, z, y + 5.3, 4, 3, 2.5, 0x4cb9b0);
	} else if (type === 'boot') {
		// A spring-loaded amber telltale latches above the socket during
		// startup. The ready machine replaces it when the Pod comes online.
		const rise = [0, 1, 4, 8, 11, 12, 11, 9, 8, 9, 9][step];
		const glass = step < 8 ? 0xffe7a1 : 0xe4a254;
		post(0, 0, y + 2.4, 6.8, 2.4, dark);
		post(0, 0, y + 4.8, 6.3, 1.2, nickel);
		post(0, 0, y + 6, 4.9, rise + 0.6, iron);
		const top = y + 6.6 + rise;
		post(0, 0, top, 6.5, 1.6, dark);
		m.drum(0, 0, top + 1.6, 5.8, 4.6, lamp(glass));
		post(0, 0, top + 6.2, 6.4, 1.4, pewter);
		post(0, 0, top + 7.6, 4.9, 1.2, nickel);
		m.drum(0, 0, top + 8.8, 3.2, 0.6, lamp(glass));
	} else if (type === 'fault') {
		block(0, 0, y + 2.4, 13, 14, 2, ink);
		block(0, 0, y + 4.4, 11, 4, 1, lamp(0xff9a90));
	} else if (!cooling) {
		post(0, 0, y + 2.4, 6.6, 2, dark);
		post(0, 0, y + 4.4, 4.8, 2 + rise, pewter);
		post(0, 0, y + 6.4 + rise, 6.6, 2.4, green);
		post(0, 0, y + 8.8 + rise, 5.3, 1.3, busy ? lamp(signal) : nickel);
		post(0, 0, y + 10.1 + rise, 2.3, 0.8, dark);
	} else {
		for (const z of [-5, 0, 5]) {
			block(0, z, y + 2.4, 10, 3.2, 2 + rise * 0.45, paint);
			block(0, z, y + 4.4 + rise * 0.45, 10, 3.2, 1, busy ? lamp(0x83d9e7) : pewter);
		}
	}
}

export function rack(type, pose, reverse) {
	return releaseFrame((m, count, _move, scene) => {
		const start = count();
		if (type === 'base') chassis(m, pose);
		else if (type === 'riser') riser(m, pose);
		else if (type === 'shuttle') shuttle(m, pose);
		else if (type === 'ram') ram(m);
		else if (type === 'clamp') clamp(m, pose);
		else if (type === 'assemblyBed') assemblyBed(m, pose);
		else if (type === 'crosshead') crosshead(m, pose);
		else if (type === 'pilot') pilot(m);
		else if (type === 'counterfoil') counterfoil(m, pose);
		else if (type === 'saddle') saddle(m, pose);
		else if (type === 'reader') reader(m, pose);
		else if (type === 'impeller') impeller(m, pose);
		else if (type === 'readBridge') readBridge(m, pose);
		else if (type === 'readLamp') readLamp(m);
		else if (type === 'video') bander(m);
		else if (type === 'bandFeed') bandFeed(m, pose);
		else if (type === 'bandPilot') bandPilot(m);
		else if (type === 'bandNear' || type === 'bandFar') bandShoe(m, pose, type === 'bandNear');
		else if (type === 'filmPrinter') filmPrinter(m, pose);
		else if (type === 'filmGate') filmGate(m, pose);
		else if (type === 'filmPilot') filmPilot(m);
		else unit(m, type, pose);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
