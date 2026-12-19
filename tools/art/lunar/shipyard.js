// Mask bits point along +u,+v,-u,-v. The platform supplies the ground
// under each lead so the next tile can't paint over a raised sleeve.
import * as T from 'three';
import { fabricRail, junction } from './fabric.js';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, pewter, lamp } from './mechanics.js';

const axes = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const edge = 12 * Math.SQRT2 + 1.6;
const level = 5.7;
function loom(m, mask, live) {
	const ports = axes.filter((_, i) => mask & (1 << i));
	const tip = ([x, z], t) => new T.Vector3(x * t, level, z * t);
	const hose = path => fabricRail(m, path, live);
	if (ports.length === 2) {
		const [a, b] = ports;
		if (a[0] === -b[0] && a[1] === -b[1]) {
			hose(new T.LineCurve3(tip(a, edge), tip(b, edge)));
		} else {
			const bend = new T.CurvePath();
			bend.add(new T.LineCurve3(tip(a, edge), tip(a, 10)));
			bend.add(new T.CubicBezierCurve3(tip(a, 10), tip(a, 4.48), tip(b, 4.48), tip(b, 10)));
			bend.add(new T.LineCurve3(tip(b, 10), tip(b, edge)));
			hose(bend);
		}
		return;
	}
	// Only a termination or an actual branch needs a plug. Crimp the
	// sleeve into a nickel collet on each connected side of its casting.
	for (const p of ports) {
		hose(new T.LineCurve3(tip(p, 4), tip(p, edge)));
		const at = t => [p[0] * t, p[1] * t, level - 0.4];
		m.strut(at(4.5), at(10.7), 5.3, dark, 16, 4.3);
		m.strut(at(6.6), at(8.8), 5.55, live ? nickel : pewter, 12);
	}
	if (ports.length >= 3) return junction(m, live);
	m.hex(0, 0, 0, 7.6, 8.6, dark);
	m.hex(0, 0, 8.6, 6.8, 1.4, live ? 0x826440 : iron);
	m.hex(0, 0, 10, 4.8, 0.7, 0x152637);
	m.post(0, 0, 10.7, 2.1, 0.8, lamp(live ? 0x42606b : 0x35414f));
}
function assembly(m, index) {
	if (index < 32) {
		loom(m, index & 15, index < 16);
	} else if (index < 34) {
		// Independent power buses have different enamel plates at the deck lip.
		m.plate(33.6, -5, 0x101823, 4.7);
		m.plate(33.5, -0.3, index === 32 ? 0x415268 : 0x3a605e, 0.3);
		m.plate(30.8, 0, index === 32 ? 0x253544 : 0x233b41, 0.2);
		for (const s of [-1, 1]) m.post(s * 12, s * 12, 0.2, 1.2, 0.6, iron);
	} else if (index < 36) {
		// Half-tile steel request and return cases.
		m.plate(16.5, 0, dark, 1.5);
		m.plate(15, 1.5, index === 34 ? 0xc98539 : 0x317999, 4);
		m.plate(14, 5.5, lamp(index === 34 ? 0xffe9ac : 0x8af7ff), 1.3);
		m.box(0, 0, 6.8, 3, 14, 0.5, iron);
	} else magazine(m, (index - 36) % 4, Math.floor((index - 36) / 4));
}

// The feed slides stay put when a deadline trips the stop pin. Only amber
// slides indicate waiting work. A bare socket can register a refusal too.
function magazine(m, stack, pose) {
	if (!stack && !pose) return;
	const x = -10,
		z = 10,
		top = 5 + stack * 5;
	m.block(x, z, 0, 13.5, 13.5, 5, dark);
	m.block(x, z, 2, 13.8, 13.8, 1.5, pewter);
	for (let i = 0; i < stack; i++) {
		const y = 5 + i * 5;
		m.block(x, z, y, 12, 12, 5, 0x182533);
		m.block(x, z, y + 0.35, 13, 13, 3.2, 0xce7428);
		m.box(x, z, y + 1.5, 13.5, 13.5, 1.85, lamp(0xffcf62));
	}
	m.block(x, z, top, 13, 13, 1.5, iron);
	m.post(x, z, top + 1.5, 6, 1.5, nickel);
	m.post(x, z, top + 3, 5.15, 0.45, dark);
	if (!pose) return;

	// A telescoping nickel stem and striped red mushroom button recede
	// into the same ferrule. The cap is still visible on the last step.
	const lip = top + 3.45,
		rise = [0, 14, 10, 6, 2][pose],
		y = lip + rise;
	if (rise > 7) m.post(x, z, lip, 2.25, rise - 7, nickel);
	m.post(x, z, Math.max(lip, y - 7), 4.8, Math.min(rise, 7), 0xd12c1f);
	if (rise > 4) m.drum(x, z, y - 4.1, 4.95, 1.7, lamp(0xffebc7));
	m.drum(x, z, y - 1.9, 5, 2, lamp(pose === 4 ? 0xcf382c : 0xff3a26));
}
export function tray(index, reverse) {
	return releaseFrame(
		(m, count, _, scene) => {
			const start = count();
			assembly(m, index);
			for (let i = start; i < count(); i++) scene.children[i].renderOrder = reverse ? count() - i : i;
		},
		56,
		64,
		28,
		42,
		6,
	).data;
}
