import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, ivory, mint, tau, lamp, panel } from './mechanics.js';
import { finish } from './clockwork.js';

const spruce = 0x2d6367, sea = 0x578988, copper = 0xb15e38, orange = 0xf29543;
const red = 0xf1533e, blueBlack = 0x172d38;

// The range receiver sits on the same three-tile pedestal as the other
// stations. Leave the corners free for the cable shoes.
function receiver({ plate, block, post, profile, shaft, wheel, smallScrew, tube }, sweep) {
	plate(84, 0, dark, 3);
	plate(83, 3, pewter, 2);
	plate(80, 5, iron, 2);
	profile(panel(0, 17, 75, 34, 6), 0, -37, 6.5, 74, spruce);
	plate(78, 38, iron, 2);
	plate(77, 40, nickel, 1.5);
	plate(73, 41.5, sea, 1.2);
	for (const side of [-1, 1]) {
		for (const x of [-31, 31]) post(x, side * 31, 42.7, 1.45, 1.25, pewter);
		block(side * 32, 37.5, 8, 4.4, 3.6, 29.8, iron);
		for (const y of [12, 34]) smallScrew(side * 32, 39.1, y);
	}
	// The reduction gear and its retainer are visible through the side door.
	profile(panel(0, 0, 56, 27, 3), 37.3, 0, 22.6, 1.3, iron, true);
	profile(panel(0, 0, 52, 23, 2), 38.6, 0, 22.6, 0.7, blueBlack, true);
	for (let z = -22; z < -2; z += 4.3) block(40, z, 14, 2.5, 2.1, 17, pewter);
	shaft(39.8, 13, 22, 10.5, 1.7, dark, true);
	wheel(40.8, 13, 22, 10.4, 12, copper, -sweep * 1.95, true);
	tube([[31, -33, 11], [41, -33, 13], [41, -33, 32], [33, -33, 34]], 1.8, nickel);
	for (const z of [-30, 30]) block(37.6, z, 9, 2, 3, 28, sea);
}

function selector({ shaft, ring, block, strut, box }, sweep, bearing) {
	const x = -5, y = 22;
	shaft(x, 38.1, y, 17.8, 3.6, dark);
	shaft(x, 40, y, 16.4, 2, pewter);
	shaft(x, 41, y, 15.5, 1.2, blueBlack);
	ring(x, 41.5, y, 16, 1.1, nickel, 'z');
	for (let i = -4; i <= 4; i++) {
		const a = 0.49 * i, u = Math.sin(a), v = Math.cos(a);
		strut([x + u * (i % 2 ? 12 : 10), 42, y + v * (i % 2 ? 12 : 10)],
			[x + u * 14, 42, y + v * 14], 0.92, ivory);
	}
	const angle = 1.35 * sweep;
	strut([x, 43, y], [x + 13 * Math.sin(angle), 43, y + 13 * Math.cos(angle)], 1.8, orange, 10, 0.85);
	shaft(x, 43.1, y, 3, 2.5, copper);
	shaft(x, 44.4, y, 1.7, 1, ivory);
	for (const side of [-1, 1]) {
		const seated = side === bearing && Math.abs(sweep) >= 0.9;
		block(x + 14.4 * side, 42.3, y + 1.2, 3.6, 2, 5.3, pewter);
		box(x + 14.4 * side, 43.6, y + 2.25, 2.55, 0.8, 3.1, seated ? lamp(ivory) : sea);
	}
	for (const i of [-1, 0, 1]) block(x + i * 3.5, 42, 12.5, 2.4, 1.3, 3, sea);
	block(20, 38, 13, 10, 2.8, 21, blueBlack);
	for (const h of [17, 23, 29]) box(20, 39.8, h, 7, 1.4, 3, h === 23 ? lamp(0xcfa472) : pewter);
}

// A lost lookup trips the sprung red cap above the rim of the receiver.
function beacon({ post, drum, block }, active, blocked) {
	const x = 25, z = 23, height = blocked ? 13 : 6;
	post(x, z, 42.7, 9.1, 3, dark);
	post(x, z, 45.7, 8.6, 1.7, nickel);
	drum(x, z, 47.4, 7, height, blocked ? lamp(red) : active ? lamp(mint) : 0x345356);
	post(x, z, 47.4 + height, 7.6, 1.7, iron);
	post(x, z, 49.1 + height, 5.6, 1.2, blocked ? orange : active ? mint : pewter);
	for (const side of [-1, 1]) block(x + 6.8 * side, z, 47.4, 1.7, 2.2, height, pewter);
}

function pedestalBearing({ post, ring, strut }) {
	const x = -6, z = -6;
	post(x, z, 42.7, 22, 3, dark);
	post(x, z, 45.7, 20, 4, pewter);
	ring(x, z, 49.7, 18.3, 1.6, copper);
	post(x, z, 49.7, 16.4, 3, iron);
	post(x, z, 52.7, 7.5, 31.3, spruce);
	for (const sign of [-1, 1]) {
		strut([x + sign * 13, z, 52], [x + sign * 4, z, 78], 2.6, nickel);
		strut([x, z + sign * 13, 52], [x, z + sign * 4, 78], 2.6, nickel);
	}
}

// Turn the whole yoke in world space. The feed horn and its three spars
// stay at the focus of a double-skinned parabolic reflector.
function reflector({ part, ring, post, strut, drum }, active, blocked) {
	const lip = 33;
	const curve = (r) => 10 * (r / lip) ** 2;
	const skin = [];
	for (let r = 1; r <= lip; r += 2) skin.push(new T.Vector2(r, curve(r) - 2));
	for (let r = lip; r >= 1; r -= 2) skin.push(new T.Vector2(r, curve(r)));
	part(new T.LatheGeometry(skin, 72), 0, 0, 0, finish(0xe3d5b6));
	ring(0, 0, 8, lip, 2, iron);
	ring(0, 0, 10.2, lip, 1.5, sea);
	post(0, 0, -12, 10.7, 11, iron);
	post(0, 0, -2, 7.15, 3.4, copper);
	post(0, 0, 1.4, 5.5, 2.5, dark);
	for (let i = 0; i < 12; i++) {
		const angle = tau * i / 12;
		const point = (r, h) => [r * Math.cos(angle), r * Math.sin(angle), h];
		strut(point(31.4, 8.15), point(35.4, 8.15), 1.9, i % 3 ? nickel : copper);
		for (let r = 7; r < 31; r += 6)
			strut(point(r, curve(r) + 0.16), point(r + 6, curve(r + 6) + 0.16), 0.55, 0xb3aa93);
		if (i % 4 === 1) strut(point(28, 6.7), point(3.4, 39), 1.24, iron);
	}
	post(0, 0, 32, 4.5, 7, iron);
	post(0, 0, 39, 5.4, 6.4, copper);
	post(0, 0, 45.4, 4.5, 2.4, nickel);
	post(0, 0, 47.8, 4.6, 2.9, blueBlack);
	ring(0, 0, 50.6, 4.1, 0.75, dark);
	drum(0, 0, 50.25, 3.2, 1.8, blocked ? lamp(red) : active ? lamp(mint) : orange);
}

export function dnsPose(index, steps, bearing, blocked, reverse) {
	const sweep = index ? (index - 1) / steps * (bearing || 0.32) : 0;
	return releaseFrame((m, first, _, scene) => {
		const initial = first();
		receiver(m, sweep);
		selector(m, sweep, bearing);
		beacon(m, index > 0, blocked);
		pedestalBearing(m);
		const turn = first();
		reflector(m, index > 0, blocked);
		const swivel = new T.Quaternion().setFromEuler(new T.Euler(1.12, 0.785 + sweep * 1.055, 0, 'YXZ'));
		// Stand the bowl forward of the mast so its lower rim clears
		// both braces throughout the traverse.
		const pivot = new T.Vector3(0, 10, 0).applyQuaternion(swivel).add(new T.Vector3(-6, 85, -6));
		for (let i = turn; i < first(); i++) {
			const mesh = scene.children[i];
			mesh.position.applyQuaternion(swivel).add(pivot);
			mesh.quaternion.premultiply(swivel);
		}
		for (let i = initial; i < first(); i++) scene.children[i].renderOrder = reverse ? first() - i : i;
	}, 140, 160, 70, 122, 6).data;
}
