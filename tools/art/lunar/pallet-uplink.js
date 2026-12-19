// The public freight shed has one through lane. Adapter cartridges,
// printer and return drawer bolt onto the same fixed foundation.
import { freightShed } from './freight-shed.js';
import { conveyor } from './conveyor.js';
import { projectPoint } from './infrastructure.js';
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp } from './mechanics.js';

const slope = 14 / 24;
const up = Math.sqrt(1 - slope * slope);
const enamel = 0x774044,
	rim = 0xadbbb5,
	cast = 0x514544;
// Recess the printer and its proof slot between the two lift guides.
// The rear cross member meets the crane outrigger behind the staging deck.
function printer({ block, shaft, box }, step, fault, printBelow) {
	block(0, 0, 0, 84, 72, 4, iron);
	block(0, 0, 4, 82, 70, 11, cast);
	block(0, 0, 15, 84, 70, 2, pewter);
	for (const s of [-1, 1]) {
		block(39 * s, 0, 5, 5, 66, 9, enamel);
		for (let k = -4; k <= 4; k++) block(42 * s, k * 5, 7, 1, 2, 6, dark);
		for (const z of [-29, 29]) block(s * 38, z, 1, 9, 10, 16, cast);
	}
	// Sight glass runs continuously from the shed to the cable gland.
	// Its two ends also register the illuminated portion of the feeder.
	block(-5, 38, 16, 80, 5, 6, iron);
	block(-5, 41, 18, 78, 1, 2, 0x87acb4);
	for (const x of [-43, -17, 9, 33]) block(x, 39, 15, 3, 5, 7, nickel);
	block(-18, 36, 4, 28, 5, 11, enamel);
	shaft(-17, 39, 9, 5, 3, nickel);
	shaft(-17, 41, 9, 3.8, 1, dark);
	box(-17, 42, 8, 1, 1, 4, lamp(rim)).rotation.z = 1 - step * 2;
	block(13, 36, 4, 29, 5, 11, pewter);
	block(13, 39, 7, 23, 1, 5, dark);
	if (step > 0 && printBelow) {
		const h = 1 + step * 9;
		block(13, 40, 10 - h, 17, 1, h, 0xe2dfd1);
		for (let j = 3; j < h; j += 3) box(13, 40.65, 10 - j, 10, 0.45, 1.3, iron);
	}
	block(13, 40, 12, 28, 3, 3, cast);
	box(13, 41.7, 12, 16, 1, 2, step === 0 ? dark : lamp(fault ? 0xf15d54 : 0x9bdfbf));
}
// A write returns its counterfoil through the middle pair of rollers.
// Keep the check, perforations and paper edge in the plane of the stand.
function proofFeed({ block, box, shaft, strut }, bed, lift, late, claim) {
	const z = -3;
	const h = bed + 5;
	const ink = 0x10565a;
	block(0, z, h - 3, 43, 15, 5, iron);
	for (const x of [-20, 20]) {
		block(x, z, h, 5, 16, 7, enamel);
		shaft(x, z + 2, h + 5, 4, 5.4, pewter, true);
		shaft(x, z + 2, h + 5, 2.5, 6, nickel, true);
	}
	shaft(0, z - 4, h + 5, 3.5, 35, dark, true);
	shaft(0, z + 4, h + 4, 3.5, 35, nickel, true);
	const top = h + 6 + 36 * lift;
	box(0, z, h, 32, 1.8, top - h, lamp(claim ? 0xffcd6b : 0xfff4cf));
	block(0, z - 0.5, top, 32, 1.9, 1.2, nickel);
	for (let row = top - 3; row > h + 6; row -= 5) {
		for (const x of [-13.5, 13.5]) box(x, z + 1, row, 2.2, 0.5, 2, lamp(iron));
	}
	box(0, z + 1, top - 4, 21, 0.5, 2, lamp(ink));
	// Feed the printed strokes past the nip, clipping the ink at the roller.
	const lip = h + 5;
	// The queue printer issues an amber stub with a sand timer. Only
	// a confirmed save gets the green check on cream stock.
	const strokes = claim ? [[-8, -8, 8, -8], [-7, -24, 7, -8], [7, -24, -7, -8], [-8, -24, 8, -24]]
		: [[-4, -25, -10, -19], [-4, -25, 9, -7]];
	for (const [ax, ay, bx, by] of strokes) {
		if (top + by <= lip) continue;
		const f = Math.max(0, (lip - top - ay) / (by - ay));
		strut([ax + f * (bx - ax), z + 1.15, Math.max(lip, top + ay)], [bx, z + 1.15, top + by], 2.55, ink);
	}
	if (top - 30 > lip) box(0, z + 1, top - 30, 20, 0.5, 1.5, lamp(iron));
	if (late) {
		// The deadline bell rises on its own pin beside the check. Both
		// hands sit on the +Z face, in the same plane as the paper.
		const x = -29, axis = h + 10 + 19 * lift;
		block(x, 0, h - 5, 10, 12, 7, iron);
		block(x, 0, h, 4, 5, axis - h, nickel);
		shaft(x, 0, axis, 11, 6, enamel);
		shaft(x, 3, axis, 10, 2, 0xff5336);
		shaft(x, 4, axis, 8, 1, dark);
		box(x, 5, axis - 1, 2.5, 1, 8, lamp(0xfff4cf));
		box(x, 5, axis - 1, 6, 1, 2.5, lamp(0xfff4cf));
		box(x, 0, axis + 10, 7, 4, 3, lamp(0xff7256));
	}
}
function stand(m, stroke, fault, fixed, proof, opening, run, phase) {
	freightShed(m, opening);
	const { block, shaft, post, box } = m;
	printer(m, fixed ? 1.75 * stroke : stroke, fault, fixed);
	// The feed passes through a single inspection lane at sill height.
	// Use the same slats, rolled edges and stencil as the factory belt.
	block(-4, 0, 17, 86, 54, 9, cast);
	block(-3, 0, 26, 87, 55, 2, pewter);
	block(-4, 0, 28, 86, 52, 3, iron);
	conveyor(m, -50, 34, 0, 34, false, run, phase, 'through');
	for (const side of [-1, 1]) {
		block(-5, 12 * side, 30, 87, 4, 4, nickel);
		block(-5, 19 * side, 30, 86, 11, 4, enamel);
		block(-5, 24 * side, 32, 86, 2, 3, pewter);
		for (const x of [-40, -16, 8, 30]) post(x, 19 * side, 34, 1.4, 1, nickel);
		// Opposed optical heads flank the treads. The carriage crosses
		// the beam without a pole obscuring the scanned part.
		const head = fixed ? 0 : stroke;
		block(29, side * 17, 34, 11, 9, 3, dark);
		block(29, side * 17, 36, 9, 7, 5 + 8 * head, pewter);
		block(29, side * 17, 41 + 8 * head, 10, 8, 2, nickel);
		box(29, side * 17, 43 + 8 * head, 7, 5, 2, head ? lamp(fault ? 0xff634d : 0x90f1de) : dark);
	}
	shaft(36, 0, 30, 4, 21, nickel);
	// Front-end drive motor and recessed optical junction.
	block(42, 0, 5, 9, 49, 15, cast);
	block(44, 0, 20, 9, 51, 2, pewter);
	shaft(47, 0, 15, 7, 4, dark, true);
	shaft(50, 0, 15, 5, 3, nickel, true);
	shaft(52, 0, 15, 3, 2, iron, true);
	if (proof) proofFeed(m, 30, stroke, fault, proof === 'claim');
}

export function uplink(step, fault, fixed = false, proof = false, opening = step ? 1 : 0, run = 0, phase = -1) {
	const stroke = [0, 0.12, 0.36, 0.66, 0.91, 1][step];
	const { data } = releaseFrame((m) => stand(m, stroke, fault, fixed, proof,
		fixed ? 0 : opening, run, phase), 192, 192, 96, 138, 6);
	return { data, contact: projectPoint(0, 0, 34), glass: [-43, 33].map(x => projectPoint(x, 41, 19)) };
}

// A banded reusable freight case for a single multi-item consignment.
// Its counter shows the number of items, never a capacity or prediction.
export function consignment() {
	return releaseFrame(({ block, post }) => {
		block(0, 0, 0, 20, 20, 2.2, iron);
		block(0, 0, 2, 18, 18, 13, 0xb16839);
		for (const s of [-1, 1]) {
			block(6 * s, 0, 2, 2, 19, 13, nickel);
			block(0, 6 * s, 2, 19, 2, 13, pewter);
			post(6 * s, 6, 16, 1, 1, nickel);
		}
		block(0, 0, 15, 19, 19, 1.5, 0xe8bc81);
		block(0, 0, 16.5, 13, 11, 0.6, 0xffedd0);
	}, 160, 176, 80, 122, 6).data;
}

// Interchangeable serializer cassette, keyed to the two lift guides. Slots
// advance diagonally towards the jack. A printed claim goes to the lower
// printer, so it never takes a sending position.
export function cassette(count) {
	const { data, vent: bays } = releaseFrame(({ block, shaft, post }) => {
		const positions = [];
		block(0, 0, 34, 69, 47, 3, iron);
		// A continuous steel spine links the occupied rails to the doorway.
		block(-40, 0, 33, 13, 45, 4, iron);
		block(-40, 0, 37, 13, 4, 2, nickel);
		block(0, 0, 37, 69, 2, 2, nickel);
		for (const z of [-11, 11]) {
			for (let i = 0; i < 4; i++) {
				const x = 17 * (i - 1.5);
				const open = count === 8 || (z > 0 && (count === 4 || Math.abs(x) < 10));
				if (open) {
					block(x, z, 37, 16, 21, 1, dark);
					for (const u of [-5, 0, 5]) shaft(x + u, z, 38, 1.45, 17, pewter);
					for (const s of [-1, 1]) {
						block(x, z + s * 9.5, 38, 14, 1.5, 2, rim);
						block(x + s * 7.5, z, 38, 1.4, 14, 1.8, nickel);
					}
					positions.push([x, z, 40]);
				} else {
					// A bolted blank has no rollers and cannot take work.
					block(x, z, 37, 16.5, 21, 2, cast);
					block(x, z, 39, 16.4, 20, 1.2, iron);
					for (const t of [-1, 1]) post(x + t * 5, z + t * 7, 40.2, 1.2, 0.8, nickel);
				}
			}
		}
		return positions.sort(([x, z], [a, b]) => x + z - a - b).map((p) => projectPoint(...p));
	}, 160, 176, 80, 122, 6);
	return { data, bays };
}

// One optical reader travels across the case during serialization. Each
// roller well has a short piston. Both share the physical case's origin.
function jack({ block, box, post }, step) {
	const h = step / up;
	if (step) post(0, 0, 0, 6.5, h, nickel);
	block(0, 0, h - 2, 15, 15, 2, iron);
	for (const side of [-1, 1]) {
		block(0, side * 7.9, h - 2, 16, 2, 3, pewter);
		box(0, side * 8.9, h - 1.8, 12, 0.65, 2.1, lamp(0x7be4ff));
	}
}

function lens({ box, block, shaft }, step) {
	const x = -6 + step * 1.5;
	for (const side of [-1, 1]) {
		block(x, side * 8.4, 0, 3.6, 2.1, 13, iron);
		block(x, side * 8.4, 4, 2.6, 2.6, 6.5, nickel);
		shaft(x, side * 9.9, 12, 2.4, 2.6, pewter);
		box(x, side * 11.2, 11.2, 2.2, 0.5, 2.0, lamp(0xd7fff9));
	}
	block(x, 0, 11, 3, 17.5, 2.5, iron);
	box(x, 0, 13.5, 2.5, 16.5, 1.6, lamp(0x60edff));
	box(x, 0, 10, 1.4, 14, 1.1, lamp(0x46c6ee));
}

// The clip closes over the selected case. It also fits the catches
// behind the intake so a refused case can be found in a stack.
function clip({ box }) {
	for (const side of [-1, 1]) {
		// Leave a window for the case finish, including when stacked.
		box(7.5, 5 * side, 1, 1, 3, 7.5, lamp(0xffb822));
		box(7.5, 0, side > 0 ? 7 : 0, 1, 12.5, 2.5, lamp(0xffb822));
		box(side * 6.5, 0, 8.5, 3, 14, 1.6, lamp(0xffdf64));
		box(side * 6.5, 7.1, 0.6, 3, 1.5, 9.4, lamp(0xffdb4e));
	}
	box(0, 7.1, 8.4, 12, 1.3, 1.6, lamp(0xffeda8));
}

function slip({ box }) {
	box(0, 0, 7.9, 9, 12, 1.2, lamp(0xfff5d9));
	for (const z of [-2.5, 0.5]) box(0, z, 9.1, 6, 1.1, 0.3, lamp(0x394753));
	box(-2.8, 3.6, 9.1, 2.9, 1.5, 0.3, lamp(0xae4938));
}

export function intakePart(kind, step) {
	return releaseFrame((m) => ({ jack, lens, clip, slip })[kind](m, step), 160, 176, 80, 122, 6).data;
}

// A pair of sprung catches on the crew side of the stand. No rollers:
// these cases have been turned back before reaching the adapter.
export function backstop(kind) {
	const centers = [8, 29], z = -80, h = 30;
	const { data } = releaseFrame(({ block, box, post, shaft, strut }) => {
		if (kind === 'base') {
			for (const x of [5, 37]) {
				block(x, -51, 14, 6, 41, 6, iron);
				block(x, -51, 18, 7, 41, 2, nickel);
				strut([x, -32, 6], [x, -74, 25], 3, nickel);
				post(x, -69, 18, 4, 9, iron);
			}
			block(18.5, z, h - 6, 47, 26, 4, cast);
			block(18.5, z, h - 2, 47, 27, 2, nickel);
			block(18.5, z - 12, h, 47, 3, 7, iron);
			block(-4, z, h, 3, 26, 3, enamel);
			for (const x of centers) {
				block(x, z, h, 17, 18, 0.5, dark);
				block(x, z - 10, h, 13, 2, 5, enamel);
			}
			return;
		}
		const closed = kind === 'closed';
		if (!closed) {
			// A shutter distinguishes the empty catch from a pair of free bays.
			block(18.5, z, h, 42, 19, 1.3, iron);
			for (let i = 0; i < 6; i++) block(i * 7 + 1, z, h + 1.3, 4, 16, 1.2, pewter);
		}
		block(41, z, h, 3, 26, 3, enamel);
		for (const x of [-4, 41]) {
			post(x, z + 12, h - 1, 2.3, 9, pewter);
			shaft(x, z + 13, h + 6, 2.8, 3, iron);
			box(x, z + 14.6, h + 4.6, 3, 0.7, 3, lamp(closed ? 0xff5341 : 0x8b968e));
		}
		block(18.5, z + 12, h, 43, 3.4, 5, enamel);
		for (let i = 0; i < 8; i++) {
			const color = i % 2 ? 0xffefbf : 0xff493e;
			box(i * 5.1, z + 13.8, h, 5, 0.7, 4.7, lamp(closed ? color : 0x755451));
		}
	}, 208, 176, 104, 122, 6);
	return { data, seats: centers.map(x => projectPoint(x, z, h + 0.5)) };
}

// A shallow two-part receiving drawer bolts onto the unused front-left
// corner. Its right cheek stops before the paper chute. The socket and
// cargo use the same projected centre, independent of the raised cassette.
export function landing() {
	const { data, vent: bays } = releaseFrame(({ block, shaft, post }) => {
		block(-16, 48, 1, 53, 22, 4, cast);
		block(-16, 58, 4, 56, 25, 3, iron);
		block(-16, 58, 7, 56, 25, 2, pewter);
		for (const z of [46, 70]) block(-16, z, 8, 56, 2, 3, enamel);
		const wells = [-30, -2];
		for (const x of wells) {
			block(x, 58, 9, 24, 20, 1, dark);
			for (const u of [-8, -4, 0, 4, 8]) shaft(x + u, 58, 10, 1.2, 17, pewter);
			for (const z of [47, 69]) block(x, z, 10, 16, 2, 2, rim);
		}
		for (const x of [-43, -16, 11]) {
			block(x, 58, 9, 2, 24, 3, cast);
			for (const z of [47, 69]) post(x, z, 12, 1.25, 1, nickel);
		}
		return wells.map((x) => projectPoint(x, 58, 11));
	}, 184, 176, 92, 122, 6);
	return { data, bays };
}
