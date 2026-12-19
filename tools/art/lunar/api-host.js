// Every Node.js Pod fits the same upright rental socket. A dark
// card reader and a row of pilot lamps sit below the hexagonal Pod bay.
import { dark, iron, nickel, pewter, ivory, lamp, tau } from './mechanics.js';

const night = 0x122638, blue = 0x387cac, sea = 0x1c4369, ice = 0x74c5ee;
const alert = 0xff5535, amber = 0xffbd4f, jade = 0x185b45, green = 0x52c462;

function chassis(m, y, phase) {
	const cold = phase === 'offline' || phase === 'unavailable';
	const light = phase === 'starting' ? amber : phase === 'overload' ? alert : 0x97ecff;
	const trim = cold ? pewter : ivory;
	const casework = cold ? iron : blue;
	m.plate(30, 3.05, night, 1.75);
	m.plate(29.2, 4.8, casework, y - 6.1);
	m.plate(30.3, y - 1.3, trim, 1.3);
	m.plate(29.5, y, casework, 1.1);

	// Slide-out reader and paired pilot lamps on the outward (+u) face.
	// The shell telescopes to cover the lower fascia during a cold start.
	const top = y - 1.9;
	m.block(14.8, 0, top - 4.6, 1.6, 18, 4.6, night);
	m.block(15.9, 0, top - 4.5, 1.2, 17.5, 1.1, trim);
	for (const sign of [-1, 1]) {
		m.block(15.9, sign * 7.4, top - 3.4, 1, 2.8, 3.2, iron);
		m.box(16.25, sign * 7.4, top - 3.1, 0.6, 2, 2.5, cold ? dark : lamp(light));
	}
	if (top > 13) {
		m.block(14.8, 0, 5.2, 1.4, 17.5, top - 10.1, sea);
		for (const z of [-6, -2, 2, 6]) m.block(15.6, z, 5.8, 0.9, 2.2, top - 11.5, night);
	}

	// Rolled cooling fins and a ceramic latch on the other cabinet door.
	m.block(0, 14.8, 4.9, 17.5, 1.1, y - 6.6, cold ? dark : sea);
	for (let h = y - 4; h > 5.1; h -= 3.25) {
		m.block(-2.4, 15.8, h, 11, 1.5, 1.4, cold ? iron : ice);
	}
	m.block(6, 15.8, 5.3, 2.6, 1.3, y - 7.4, trim);
	m.hex(0, 0, y + 1.1, 14.3, 1.5, dark);
	m.hex(0, 0, y + 2.6, 12.7, 0.95, pewter);
}

function spindle(m, y, phase, t) {
	const cold = phase === 'warming';
	const hot = phase === 'overload';
	const busy = phase === 'busy' || hot;
	const rim = cold ? amber : hot ? alert : busy ? 0x6fff95 : green;
	// The control head rises inside the host's six-sided locking collar.
	// Leave a continuous enamel ring outside the blades at every angle.
	const seat = y + 0.45 + (cold ? t : 1) * 1.9;
	m.hex(0, 0, y, 12.2, seat - y, iron);
	m.hex(0, 0, seat, 14.1, 2.2, hot ? 0xb73321 : jade);
	m.hex(0, 0, seat + 2.2, 14.1, 1.25, jade).material = lamp(rim);
	m.hex(0, 0, seat + 3.45, 10.75, 0.52, night);
	const angle = busy ? t * tau : 0;
	for (let i = 0; i < 3; i++) {
		const a = angle + i * tau / 3;
		const material = cold ? (i / 3 < t ? lamp(amber) : iron) :
			busy ? lamp(i ? (hot ? 0xff9070 : 0xa9ffd5) : 0xfff0bc) : nickel;
		const blade = m.box(5.8 * Math.cos(a), 5.8 * Math.sin(a), seat + 3.97, 5.75, 4.2, 1.45, material);
		blade.rotation.y = -a - 0.39;
	}
	m.hex(0, 0, seat + 3.97, 2.85, 1.6, jade);
	m.hex(0, 0, seat + 5.57, 2.3, 0.7, jade).material = lamp(rim);
}

export const apiHost = {
	chassis,
	spindle,
	guide: 15.6,
	height: (phase, t) => phase === 'starting' ? 12.5 + t * 6 : 18.5,
};
