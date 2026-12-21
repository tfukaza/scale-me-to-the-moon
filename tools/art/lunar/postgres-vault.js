// One registered casting for the installed vault and its menu exhibit.
import * as T from 'three';
import { dark, iron, nickel, pewter, lamp, ice, panel } from './mechanics.js';
import { finish } from './clockwork.js';
import { projectPoint } from './infrastructure.js';

const blue = 0x36648a, lightBlue = 0x527ea1, frame = 0x233b4d, silver = 0xb9c5c3;
const steel = 0x5a6d79, worn = 0x879697;
const liftX = -33, bayX = 17, z = 27, dock = 10, stop = 28;
const rise = Math.sqrt(1 - (14 / 24) ** 2);
const pitch = 20, step = pitch / rise, baseCount = 3;
const hatchHeight = 18;
export const logoPoses = 192;
export const coverTravel = 10;
export const headTravel = 12;
export const hatchTravel = Math.round(hatchHeight * rise);
// An art-world unit projects along a tile axis at 1/√2. Each of the
// three tiles advances 24 native pixels along that axis.
const span = 3 * 24 * Math.SQRT2;
const at = (x, h) => projectPoint(x, z, h);

export const vaultMounts = {
	dock: at(liftX, dock), lift: at(liftX, stop), bay: at(bayX, stop), pitch, baseCount,
	well: at(liftX, -37)[1], wellRadius: 20,
	mouth: projectPoint(8, 42, stop)[0], indicator: projectPoint(24, 44, stop + 17),
	lamps: [4, -1, -6].map(x => projectPoint(x, 44, 10)),
};

// Sample the workshop's fixed pitting at a coarser scale so it survives
// reduction. Add grease at the feet and soot under the louver blades.
const finishes = new Map();
function weather(mesh, surface) {
	const key = surface + mesh.material.uuid;
	if (!finishes.has(key)) {
		const paint = mesh.material.clone();
		const map = document.createElement('canvas');
		map.width = map.height = 256;
		const c = map.getContext('2d');
		const span = surface === 'deck' ? 920 : 285;
		c.drawImage(finish(iron).map.image, 40, 48, span, span, 0, 0, 256, 256);
		const stain = (x, y, rx, ry, opacity) => {
			c.save();
			c.translate(x, y);
			c.scale(rx, ry);
			const oil = c.createRadialGradient(0, 0, 0, 0, 0, 1);
			oil.addColorStop(0, 'rgba(17,29,36,' + opacity + ')');
			oil.addColorStop(1, 'rgba(23,38,43,0)');
			c.fillStyle = oil;
			c.fillRect(-1, -1, 2, 2);
			c.restore();
		};
		if (surface === 'deck') {
			for (const [x, v, r] of [[-33, 27, 22], [24, 32, 22], [46, 6, 13], [14, -15, 38]])
				stain(128 + x * 2.81, 128 + v * 2.81, r * 4, r * 3.5, .7);
		} else {
			for (const x of [0, 256]) stain(x, 128, surface === 'slide' ? 30 : 60, 200, .42);
			if (surface === 'vent')
				for (const x of [52, 79, 152, 198]) stain(x, 185, 14, 92, .35);
		}
		const texture = new T.CanvasTexture(map);
		paint.map = paint.bumpMap = texture;
		finishes.set(key, paint);
	}
	mesh.material = finishes.get(key);
}

export function vaultBody(m) {
	const { block, post, tube, shaft } = m;
	// Square feet sit on the footprint plane. Only the upper casting
	// is chamfered; the ground-level wall meets the shared fiber seats.
	block(0, 0, 0, span, span, 4, dark);
	m.plate(span - 1, 3.5, blue, 4.5);
	m.plate(span - 5, 8, steel, .8);
	weather(block(0, 0, 8.81, 91, 91, .18, pewter), 'deck');
	// Folded kick strips and bolted shoes bracket the deck's two cable faces.
	for (const t of [-35, -17, 17, 35]) {
		block(t, 49.6, 4.2, 14, 1.6, 2.6, frame);
		block(49.6, t, 4.2, 1.6, 14, 2.6, frame);
		for (const d of [-5, 5]) {
			shaft(t + d, 50.5, 5.6, .8, .7, nickel);
			shaft(50.5, t + d, 5.6, .8, .7, nickel, true);
		}
	}
	for (const [x, v] of [[-42, -40], [42, 42], [42, -40]]) {
		post(x, v, 9, 2.8, 1, dark);
		post(x, v, 10, 1.6, .8, nickel);
	}
	post(14, -15, 9, 29, 2, frame);
	post(14, -15, 11, 26, 3, blue);
	// Oil reservoir, spindle foot and two bent returns behind the loader.
	post(46, 6, 9, 4.8, 3, frame);
	post(46, 6, 12, 4.8, 6, steel);
	for (const x of [31, 38]) {
		tube([[x, 13, 11], [x, 17, 12], [x + 2, 20, 13], [x + 5, 21, 16], [x + 5, 21, 23]], 1.5, nickel);
		post(x + 5, 21, 18, 2, 3, steel);
	}
	block(24, 32, 9, 36, 20, 14, frame);
	block(24, 42, 10, 31, 1, 12, blue);
	for (let x = 14; x < 36; x += 4) block(x, 43, 13, 2, 1, 6, iron);
	block(-1, 44, 9, 17, 5, 1, frame);
	block(-7, 32, 9, 21, 16, 1, iron);
	block(-7, 32, 10, 19, 14, 1, blue);
	for (let i = 0; i < 4; i++) block(-7, 27 + i * 3, 11, 14, 1.7, .6, dark);
	for (const x of [-15, 1]) for (const v of [26, 38]) post(x, v, 11, 1, .7, nickel);
	// A recessed shaft between two pockets for the roll-away floor leaves.
	block(liftX, z, 9.05, 28, 28, .3, dark);
	block(liftX, z + 14.6, 9, 29, 2, 2, iron);
	for (let x = -12; x <= 12; x += 6) block(liftX + x, z + 14.6, 11, 3, 2, .8, worn);
	for (const side of [-1, 1]) {
		block(liftX + side * 14.7, z, 9, 2, 29, 2, blue);
		block(liftX + side * 13.6, z, 10, .8, 28, .7, nickel);
		block(liftX + side * 10, 12, 9, 6, 6, 5, blue);
		for (const v of [16, 38]) post(liftX + side * 14.7, v, 11, 1.35, .9, silver);
	}
}

// Split along the bed centreline. Each slat disappears under its own sill.
export function vaultCover({ block }, pose = 0) {
	const travel = 13 * pose / coverTravel;
	for (const sign of [-1, 1]) {
		const slat = (from, to, width, y, depth, color) => {
			const end = Math.min(13.5, travel + to), start = travel + from;
			if (end > start) weather(block(liftX + sign * (start + end) / 2, z, y, end - start, width, depth, color), 'slide');
		};
		slat(.3, 13.5, 27, 9.4, .6, frame);
		for (let i = 3; i < 13; i += 3.6) slat(i, i + 3, 26, 10, .5, lightBlue);
		slat(.4, 2.4, 26, 10, .8, nickel);
	}
}

// One shelf, spindle section, track and lift guide. A whole-pixel pitch lets
// identical sections meet at every height without accumulating projection error.
export function vaultPlatter(m, h = stop, shaded = false) {
	const { block, post, ring, rail, shaft, smallScrew } = m;
	post(14, -15, h - step + 6, 11, step - 7, iron);
	post(14, -15, h - 11, 33.5, 2, frame);
	post(14, -15, h - 9, 35, 1.8, nickel);
	post(14, -15, h - 7.2, 32, 2.7, iron);
	post(14, -15, h - 4.5, 34, .5, frame);
	post(14, -15, h - 4, 35, 3, nickel);
	post(14, -15, h - 1, 34, 1.5, shaded ? pewter : silver);
	ring(14, -15, h - 3.6, 35, .48, frame);
	ring(14, -15, h + .45, 33.5, .54, nickel);
	ring(14, -15, h + .7, 30, .45, pewter);
	ring(14, -15, h + .8, 25, .4, iron);
	for (let i = 0; i < 12; i++) {
		const theta = i * Math.PI / 6;
		post(14 + 31.8 * Math.cos(theta), -15 + 31.8 * Math.sin(theta), h + .55, .88, .42, iron);
	}
	// The head pivot stands outside the circumference, supported all the
	// way to the foundation by a stack of sleeved bearings.
	post(46, 6, h - 11, 3.6, 12, frame);
	if (shaded) post(46, 6, h + 8, 3.4, step - 19, frame);
	post(46, 6, h - 8, 4.2, 8, blue);
	for (const dy of [-9, -1]) post(46, 6, h + dy, 4.6, 1.7, nickel);

	// The shuttle stops inside a dark pocket behind the roller shutter.
	block(24, 22, h - 3, 32, 2, 20, frame);
	block(40, 30, h - 5, 4, 23, step, blue);
	block(42.4, 30, h - 3, 1, 20, 19, frame);
	weather(block(43, 30, h - 1, .8, 17, 15, lightBlue), 'vent');
	for (let i = 0; i < 3; i++) {
		block(43.6, 30, h + 1 + i * 3.5, .8, 12, 1.8, dark);
		block(44.1, 30, h + 2.8 + i * 3.5, 1.8, 12, .8, nickel).rotation.z = .42;
	}
	for (const v of [23, 38]) smallScrew(43.6, v, h + 12, true);
	post(45, 20, h - 5, 1.6, step, steel);
	for (const dy of [-4, 15]) post(45, 20, h + dy, 2.2, 2.5, worn);
	block(43.6, 34, h + 11, .8, 5, 1.8, dark);
	block(6, z, h - 6, 54, 20, 3, frame);
	rail(6, z, h - 3, 54, 16);
	for (const x of [liftX - 10, liftX + 10]) {
		block(x, 12, h - 15, 4, 5, step, frame);
		block(x, 15, h - 15, 2, 1, step, nickel);
		block(x, 15.7, h - 6, 4, 1, 3, blue);
		shaft(x, 16, h - 4.5, 1, 1.4, worn);
		post(x - 4, 13, h - 15, .85, step, steel);
	}
	block(liftX, 12, h - 15, 6, 3, step, iron);
	for (let i = 0; i < 5; i++) block(liftX, 14, h - 14 + i * step / 5, 5, 1, 1.5, pewter);
}

export function vaultLower(m) {
	vaultPlatter(m, stop, true);
}

// A tapered read/write arm swings from the same hub on each disk. Only
// the selected bay seeks. The other arms remain clear of the spindle.
export function vaultHead({ block, post, strut }, pose = 0, h = stop) {
	const angle = 1.52 - pose / headTravel * .87;
	const tip = [46 - 16 * Math.cos(angle), 6 - 16 * Math.sin(angle), h + 3.5];
	strut([46, 6, h + 3.5], tip, 3.2, nickel, 12, 1.6);
	strut([46, 6, h + 5.7], [tip[0], tip[1], h + 4.5], .85, iron);
	block(tip[0], tip[1], h + 1.1, 4, 4.5, 2.5, frame).rotation.y = -angle;
	post(46, 6, h + 1, 4.8, 5.3, blue);
	post(46, 6, h + 6.3, 4.6, 1, steel);
	post(46, 6, h + 7.3, 3.1, 1.6, silver);
	post(46, 6, h + 8.9, 1.5, .7, iron);
}

export function vaultHoist({ block, smallScrew, shaft, tube, post }, h = stop) {
	block(liftX, 12, h + 9, 27, 10, 6, blue);
	block(liftX, 12, h + 15, 26, 9, 1.5, lightBlue);
	shaft(liftX, 17, h + 12, 4.7, 2, dark);
	shaft(liftX, 18.5, h + 12, 3.7, 1.7, steel);
	shaft(liftX, 19.6, h + 12, 1.7, 1.2, silver);
	for (const x of [liftX - 10, liftX + 10]) {
		block(x, 12, h + 16.5, 2.5, 9, 1, worn);
		post(x, 13, h + 17.5, 1, .6, iron);
	}
	tube([[liftX - 6, 11, h + 16], [liftX - 5, 11, h + 20], [liftX + 5, 11, h + 20], [liftX + 6, 11, h + 16]], 1.1, nickel);
	for (const x of [liftX - 9, liftX + 9]) smallScrew(x, 17, h + 12);
}

export function vaultCrown({ block, post, profile, strut, shaft, tube }, h = stop) {
	block(24, 36, h + 18.5, 36, 15, 3, blue);
	weather(block(24, 36, h + 21.5, 33, 13, 1, lightBlue), 'vent');
	for (const x of [17, 22, 27, 32]) block(x, 36, h + 22.6, 2, 8, .4, iron);
	for (const x of [11, 37]) {
		block(x, 36, h + 22.5, 3.2, 15, 1.3, worn);
		for (const v of [31, 41]) post(x, v, h + 23.8, .85, .6, iron);
	}
	// Reuse the old vault's service dial and rolled steel return.
	profile(panel(0, 0, 19, 15, 2), 44, 31, h + 10, 1.7, iron, true);
	profile(panel(0, 0, 15, 10, 1), 45.7, 31, h + 10, .7, silver, true);
	strut([46.6, 31, h + 6], [46.6, 27, h + 13], .9, frame);
	shaft(46.7, 31, h + 6.5, 1.3, 1.1, frame, true);
	tube([[45, 20, h + 16], [45, 20, h + 21], [42, 23, h + 24], [35, 26, h + 24], [35, 31, h + 22]], 1.55, steel);
}

export function vaultFront({ block, smallScrew }, h = stop) {
	for (const x of [9, 39]) {
		block(x, 41, h - 5.5, 4, 5, step, blue);
		block(x, 44, h - 2, 1.4, 1, 16, pewter);
		block(x, 44, h + 10, 4, 1.7, 2.8, steel);
		smallScrew(x, 43.5, h + 16);
	}
	block(24, 41, h + 16, 28, 5, 3, frame);
	block(24, 44, h + 16, 7, 1, 2.7, dark);
	block(24, 41, h - 5.5, 28, 5, 4, blue);
	block(24, 43.7, h - 3, 27, 1, 1.2, nickel);
}

export function vaultHatch({ block }, pose = 0, h = stop) {
	const travel = pose / rise;
	const edge = h - 2 + travel;
	weather(block(24, 40, edge, 28, 2, hatchHeight - travel, lightBlue), 'shutter');
	for (let y = 3; y < hatchHeight - travel - .5; y += 3.5)
		block(24, 41.3, edge + y, 26, .6, 1.1, frame);
	block(24, 41.5, edge, 27, 1, 1.6, silver);
	block(24, 42.2, edge + .2, 7, .7, 1.6, iron);
}

let logoInk;
export async function loadVaultLogo() {
	// Source: https://www.postgresql.org/about/press/presskit18/#images
	if (logoInk) return;
	const logo = await new T.TextureLoader().loadAsync('/postgres-elephant.png');
	logo.colorSpace = T.SRGBColorSpace;
	logoInk = new T.MeshBasicMaterial({ map: logo, alphaTest: 0.5, transparent: true });
}

export function vaultLogo({ part }, pose = 0, h = stop) {
	const mark = part(new T.PlaneGeometry(40, 40 * 557 / 540), 14, -15, h + 1.2, logoInk);
	mark.rotation.x = -Math.PI / 2;
	mark.rotateZ(-pose * Math.PI * 2 / logoPoses);
	mark.castShadow = false;
	mark.receiveShadow = false;
}

export function vaultCoupling({ block, post }) {
	block(30, 42, 8, 18, 8, 13, frame);
	block(30, 43, 15, 15, 7, 6, blue);
	for (const x of [26, 34]) {
		post(x, 43, 21, 3.1, 1.5, nickel);
		post(x, 43, 22.5, 1.9, 1, lamp(ice));
	}
}

export function vaultLift({ block, shaft }) {
	block(liftX, z, dock - 7, 23, 22, 4, blue);
	block(liftX, z, dock - 3, 18, 19, .5, frame);
	for (let i = -6; i <= 6; i += 4) shaft(liftX + i, z, dock - 2.5, 1.3, 15, nickel);
	block(liftX, z + 11, dock - 6, 20, 1, 2, nickel);
	block(liftX, z - 10, dock - 7.5, 23, 6, 8, lightBlue);
	for (const dx of [-9, 9]) {
		shaft(liftX + dx, z + 11, dock - 5, 2.3, 2.5, frame);
		shaft(liftX + dx, z + 12, dock - 5, 1.2, 1, nickel);
	}
}

export function vaultShuttle({ block }) {
	block(liftX, z, dock - 1.2, 19, 19, 1.2, iron);
	for (const dv of [-9, 9]) block(liftX, z + dv, dock - 1, 20, 2.5, 1.2, nickel);
}

export function postgresVault(m, replica = false) {
	vaultBody(m);
	vaultCover(m);
	for (let i = 0; i < baseCount; i++) {
		const h = stop + i * step;
		vaultPlatter(m, h, i < baseCount - 1);
		vaultHead(m, 0, h);
		vaultFront(m, h);
		vaultHatch(m, 0, h);
		if (i === baseCount - 1) {
			vaultCrown(m, h);
			vaultHoist(m, h);
			if (logoInk) vaultLogo(m, 0, h);
		}
	}
	if (replica) vaultCoupling(m);
}
