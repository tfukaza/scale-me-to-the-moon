// Rotary plug, rocker, shuttle, double tappet and fuse. Follow the front-right
// bevel of the cast foundation. Pin feet extend down behind a common collar.
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';
import { finish } from './clockwork.js';
const paint = [0x738a9a, 0xd19047, 0x48a68b, 0x5e92b7, 0xb46656, 0xc1bd94];
function plug(m, style, pose) {
	const lift = Math.sin((pose * Math.PI) / 6);
	const plate = finish(paint[style]);
	m.box(0, 0, -5, 19, 15, 6, iron);
	m.box(0, 0, 1, 19, 15, 2, pewter);
	m.box(0, 0, 3, 19, 14, 10, plate);
	m.box(0, 0, 13, 19, 14, 2, nickel);
	m.box(0, 0, 15, 16, 12, 1, dark);
	m.box(9.7, 0, 4, 1.4, 10, 7, iron);
	for (let j = -1; j <= 1; j++) m.box(10.5, j * 3, 5, 1, 1.4, 4, pose && j === 0 ? lamp(0xffdc83) : dark);
	if (style === 0) {
		m.box(0, 0, 16, 9, 9, 1 + lift * 5, iron);
		m.box(0, 0, 17 + lift * 5, 12, 10, 3, plate);
		m.box(1, 0, 20 + lift * 5, 6, 3, 1, pewter);
	} else if (style === 1) {
		for (const j of [-1, 1]) m.box(0, j * 5, 16, 10, 2, 3, nickel);
		m.box(0, -4 + 8 * lift, 16, 12, 5, 5, plate);
		m.box(0, -4 + 8 * lift, 21, 10, 3, 1, pose ? lamp(0xffc376) : pewter);
	} else if (style === 2) {
		m.post(0, 0, 16, 5, 4, plate);
		m.box(0, 0, 20, 13, 4, 3, nickel).rotation.y = (pose * Math.PI) / 6;
	} else {
		for (const j of [-1, 1]) {
			const top = 16 + 6 * (j === 1 ? lift : 1 - lift);
			m.post(0, j * 3, 15, 2, top - 14, nickel);
			m.box(0, j * 3, top, 10, 5, 3, plate);
		}
	}
}
export function bankFrame(style, pose) {
	return releaseFrame((m) => plug(m, style, pose), 160, 176, 80, 122, 6).data;
}
