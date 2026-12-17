// Half-tile pitch along the blade bank and one tile between its rows.
// The top of the host's original twist-lock is the common mounting point.
import { releaseFrame } from './models.js';
import { iron, pewter, dark, nickel, lamp } from './mechanics.js';
const paint = 0x38679d;
const green = 0x357467;
const signal = 0x94ffe1;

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
function logger({ block, post, box }, y, paired, ink, step) {
	const paper = 0xffe4af;
	const bed = y + (paired ? 6 : 4.5);
	// Each recorded write indexes the roll by an eighth of a turn.
	const angle = step ? (step - 1) * Math.PI / 4 : 0;
	block(0, 0, y, 14, 25, bed - y, ink);
	block(0, 0, bed, 13.3, 24, 1, dark);
	// Center the single spindle between its own fan and the next Pod.
	for (const z of paired ? [-6, 6] : [0]) {
		post(0, z, bed + 1, 5.9, 1.3, pewter);
		post(0, z, bed + 2.3, 5.3, 4.6, paper);
		post(0, z, bed + 6.9, 2.2, 1.1, dark);
		if (step) box(3.5 * Math.cos(angle), z + 3.5 * Math.sin(angle), bed + 6.9, 2.5, 2.4, 0.5,
			ink).rotation.y = -angle;
	}
	if (paired) {
		block(5.4, 0, bed + 2.6, 0.6, 12, 4.1, paper);
	} else {
		block(0, 8.6, bed + 1, 10, 5.9, 1.5, paper);
		block(0, 10, bed + 2.5, 7, 1.2, 0.5, ink);
		block(0, 7, bed + 2.5, 12, 2.5, 1.6, pewter);
	}
	const travel = -6 * Math.cos(angle);
	block(6.6, 0, bed, 1.8, 19, 2.3, iron);
	box(6.9, travel, bed + 2.3, 2.2, 6, 4.2, step ? lamp(0xffbc52) : nickel);
	box(7.6, 0, bed, 0.9, 17, 1.8, step ? lamp(0xef9a41) : ink);
}

function unit(m, type, step) {
	const { block, post, box } = m;
	block(0, 0, 16, 16.6, 29, 1.6, iron);
	block(0, 0, 17.6, 14, 26, 1.3, dark);
	if (type === 'empty') {
		for (const z of [-9, 9]) block(0, z, 19, 11, 2, 1, pewter);
		for (const x of [-4, 0, 4]) block(x, 0, 19, 1.6, 11, 0.6, iron);
		return;
	}
	const fan = type === 'web' || type === 'upgrade';
	const video = type === 'video';
	const logs = type === 'sidecar' || type === 'agent';
	const blue = type === 'upgrade' ? 0x387583 : type === 'web' ? 0x367fc1 : paint;
	const starting = type === 'boot' || type === 'bootSupport';
	const cooling = type === 'support' || type === 'bootSupport';
	const busy = step > 0;
	const ink = video ? 0x955daf : type === 'fault' ? 0x893a3a :
		logs ? 0x9c6132 :
		type === 'head' || type === 'boot' ? green : blue;
	const y = starting ? 20 : 24;
	block(0, 0, 18.9, 15.5, 27, y - 18.9, ink);
	block(0, 0, y, 15.6, 27, 1.4, nickel);
	block(0, 0, y + 1.4, 14, 25, 1, video || fan ? ink : iron);
	if (logs) return logger(m, y + 2.4, type === 'agent', ink, step);
	for (const z of [-10, 10]) {
		if (video) {
			// The projecting front edge remains visible under a loaded press.
			block(0, z, y + 2.4, 15, 4.4, 2.2, ink);
			box(0, z, y + 4.6, 11, 2.5, 0.7, busy ? lamp(0xe6b8ff) : 0xc896d9);
		} else {
			block(0, z, y + 2.4, 12, 3.2, 2.2, ink);
			box(0, z, y + 4.6, fan ? 5 : 9, 2.2, 0.7, starting ? lamp(0xe4af6a) : busy ? lamp(signal) : nickel);
		}
	}
	// One distributor per Pod. Additional units share its stroke.
	const rise = step ? 1 + (step - 1) * 0.9 : 0;
	if (fan) {
		post(0, 0, y + 2.4, 7.7, 2.8, ink);
		post(0, 0, y + 5.2, 6.9, 1.1, dark);
		// A three-bladed impeller rotates with each served request.
		for (let i = 0; i < 3; i++) {
			const theta = (i + step / 8) * 2 * Math.PI / 3;
			box(Math.cos(theta) * 4.1, Math.sin(theta) * 4.1, y + 6.3, 4.3, 3.2, 1.9,
				busy ? lamp(0x8bd8ff) : 0x63abed).rotation.y = -theta - 0.28;
		}
		post(0, 0, y + 6.3, 1.8, 2.5, nickel);
		if (type === 'upgrade') for (const z of [-10, 10])
			block(0, z, y + 5.3, 4, 3, 2.5, 0x4cb9b0);
	} else if (video) {
		block(0, 0, y + 2.4, 13, 16, 4, ink);
		for (const z of [-5, 0, 5]) {
			const lift = Math.max(0, 1 - Math.abs(step - 4 - z / 2) / 3);
			block(0, z, y + 6.4, 11, 3, 1 + 5 * lift, dark);
			block(0, z, y + 7.38 + 5 * lift, 10.4, 2.7, 1.6, busy ? lamp(0xe7a4e6) : 0xb48eb8);
		}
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
		else if (type === 'shuttle') shuttle(m, pose);
		else if (type === 'ram') ram(m);
		else if (type === 'clamp') clamp(m, pose);
		else unit(m, type, pose);
		for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
	}, 160, 176, 80, 122, 6).data;
}
