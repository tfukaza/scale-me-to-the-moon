// A compact seal press sits on the exposed +Z ledge. Coordinates use
// the same skid datum as the installed machines, above the foundation.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, pewter, nickel, lamp, mint } from './mechanics.js';

const slate = 0x4d636f,
	copper = 0xa96f4c;
const matte = new T.MeshBasicMaterial({ color: 0 });
const cutaway = new T.MeshBasicMaterial({ colorWrite: false });
const z = 42;
const parcelHeight = 4.45 * 1.65 + 1.2; // clockwork.js neutral crate including tape

// Each platform height is the bottom of the load. Slow at both landings.
// Frame 9 can be held indefinitely with the lid clear of the parcel.
const pallet = [-14, -14, -14, -12, -7, -2.4, 2, 6, 9.6, 11];
const carriage = [0, 0.24, 0.77, 1, 1, 1, 1, 0.75, 0.29, 0];
export function handoffPose(frame) {
	const step = Math.min(frame, 26 - frame, 9);
	const cover = [0, 0.36, 0.82, 1][Math.min(frame, 24 - frame, 3)];
	const lift = [0, 0.08, 0.35, 0.74, 0.95, 1][Math.min(Math.max(step - 3, 0), 5)];
	const reach = carriage[frame - 9] ?? 0;
	const strike = frame === 13 ? 0.52 : frame === 14 ? 1 : 0;
	return { y: pallet[step], cover, lift, reach, strike };
}

function throat(m, pose) {
	const { box, block, post, shaft } = m;
	const bottom = block(0, z, -17, 14, 14, 0.5, dark);
	// Depth-only geometry is the part of the foundation outside the
	// through-cut. It hides the submerged piston and the outside of the
	// sleeve while retaining the actual depth and self-shadow of its bore.
	for (const side of [-1, 1]) {
		for (const blank of [
			box(side * 20, z, 5.4, 27.2, 13, 0.4, cutaway),
			box(0, z + side * 20, 5.4, 68, 27.2, 0.4, cutaway),
		]) {
			blank.renderOrder = -1;
			blank.castShadow = blank.receiveShadow = false;
		}
		block(6.8 * side, z, -17, 0.8, 13, 23, dark);
		block(0, z + 6.8 * side, -17, 14.4, 0.8, 23, iron);
		for (const x of [-4, 4]) post(x, z + 6.2 * side, -17, 0.35, 23, pewter);

		// A pair of low guides run parallel to the edge of the pad. The
		// two halves of the grille retract into pockets under the covers.
		const rail = z + 7 * side;
		block(-3.85, rail, 5.8, 29.6, 1.4, 2.4, iron);
		block(-3.85, rail, 8.2, 29.3, 1.25, 0.48, nickel);
		for (const x of [-16, -7, 7, 10]) {
			block(x, rail, 5.8, 1.6, 1.8, 2.9, slate);
			post(x, rail, 8.7, 0.48, 0.24, nickel);
		}
		// Stow the longer shutter under the press to keep the other end
		// short enough to sit beside the PostgreSQL ledger drawer.
		const length = side < 0 ? 8.9 : 3.9;
		const pos = 2.5 + side * (length / 2 + pose.cover * (length + 0.25));
		block(pos, z, 6.1, length, 12.2, 0.78, dark);
		for (let i = -2; i <= 2; i++) block(pos, z + 2.35 * i, 6.88, length - 0.45, 1.5, 0.55, pewter);
		block(pos - side * (length / 2 - 0.3), z, 6.88, 0.52, 12.2, 0.64, nickel);
		block(side * (6.6 + length / 2), z, 7.6, length + 0.5, 12.5, 0.8, slate);
		for (const end of [-1, 1]) shaft(side * 7.3, z + end * 5, 8.6, 0.82, 2.5, nickel);
	}
	post(0, z, -16.5, 2.65, pose.y + 15, pewter);
	block(0, z, pose.y - 1.5, 11.8, 11.7, 1.2, iron);
	block(0, z, pose.y - 0.3, 11.7, 11.6, 0.3, nickel);
	// A row of narrow louvers in the return pocket and its inspection light.
	for (let i = -1; i <= 1; i++) block(8.8, z + 2.2 * i, 8.4, 2.8, 1.07, 0.28, dark);
	box(8.8, z + 4.8, 8.4, 3.1, 0.9, 0.5, lamp(pose.strike ? mint : pewter));
	return bottom;
}

function sealer(m, { lift, reach, strike }) {
	const { block, post, shaft, strut } = m;
	// When the car rises, the press extends on twin linear bearings. The
	// sealing die travels from the column to the centre of the tape.
	const x = -12,
		h = 14.3 + 8 * lift,
		tip = -9.6 * (1 - reach);
	block(-16.5, z, 5.8, 4.7, 12.5, 2.6, iron);
	block(x, z, 8.4, 9.6, 10.8, 1.25, slate);
	const ram = h + 3.5 * reach;
	for (const side of [-1, 1]) {
		const lane = z + 3.6 * side;
		post(x, lane, 9.6, 1.68, 3.4, iron);
		post(x, lane, 12.1, 1.78, 0.82, copper);
		post(x, lane, 12.92, 1.04, h - 12.92, nickel);
		for (const dx of [-3.7, 3.7]) post(x + dx, lane, 9.65, 0.51, 0.28, nickel);
	}
	post(x - 1.5, z, 9.65, 1.3, h - 9.65, dark);
	m.spring(x - 1.5, z, 9.7, 1.9, h - 10.4, 6, 0.35, pewter);
	block(x, z, h - 0.5, 5.4, 9.7, 2.3, slate);
	block(x, z, h + 1.8, 5.3, 9.5, 0.44, nickel);
	for (const side of [-1, 1]) {
		const lane = z + 2.15 * side;
		strut([x, lane, h + 0.45], [tip, lane, ram + 0.45], 0.73, nickel);
		strut([x - 1, lane, h + 0.45], [x + 3, lane, h + 0.45 + reach], 1.05, iron);
	}
	shaft(x, z + 4.95, h + 0.65, 0.76, 0.6, copper);
	block(tip, z, ram - 0.4, 4.1, 6, 1.6, iron);
	const die = ram - 1.5 - strike * (ram - 1.5 - 11 - parcelHeight);
	post(tip, z, die, 2.3, 0.85, copper);
	post(tip, z, die + 0.85, 1.34, ram + 1.65 - die - 0.85, pewter);
	post(tip, z, ram + 1.65, 1.75, 0.52, nickel);
}

export function handoff(frame, mask, scale) {
	const pose = handoffPose(frame);
	return releaseFrame(
		(m) => {
			const bed = throat(m, pose);
			sealer(m, pose);
			m.crate(0, z, pose.y, 'neutral');
			// Keep the entire press in the depth pass so only the lit, visible
			// part of the tape can be recolored. Preserve the depth-only cutaway.
			if (mask)
				for (const mesh of bed.parent.children) {
					if (mesh.isMesh && !mesh.userData.tape && mesh.material !== cutaway) mesh.material = matte;
				}
		},
		40,
		40,
		52,
		12,
		scale,
	).data;
}
