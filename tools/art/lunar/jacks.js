// Native deck fittings and loom. Each pose uses the same camera as the
// foundation. The origin is the optical contact on the vertical wall.
import * as T from 'three';
import { fabricRail } from './fabric.js';
import { finish } from './clockwork.js';
import { dark, iron, nickel, lamp } from './mechanics.js';
import { releaseFrame } from './models.js';

function fitting(m, face, selected, lit) {
	const alongX = face === 'right' || face === 'left';
	const sign = face === 'left' || face === 'top' ? -1 : 1;
	const pos = (t, across = 0) => alongX ? [t * sign, across] : [across, t * sign];
	function collar(t, length, radius, color, facets = 32, end = radius) {
		const geo = new T.CylinderGeometry(end, radius, length, facets, 1, false, Math.PI / facets);
		const part = m.part(geo, ...pos(t + length / 2), -1.3, color.isMaterial ? color : finish(color));
		if (alongX) part.rotation.z = -sign * Math.PI / 2;
		else part.rotation.x = sign * Math.PI / 2;
	}
	// A shallow octagonal flange, knurled collet and two rubber ribs. Keep
	// the light on the keeper clear of the outline even in the rear views.
	const pilot = lamp(lit ? 0xffffff : selected ? 0xffdc73 : 0x76c9bd);
	collar(-1, 1.5, 6.6, dark, 8);
	collar(0.5, 1.4, 6.5, selected ? pilot : nickel, 8);
	collar(1.9, 1.9, 5.95, iron, 12);
	collar(3.8, 1.2, 5.6, lit ? pilot : selected ? 0xbb7851 : 0x528786);
	collar(5, 4.4, 4.9, dark, 36, 4);
	for (const t of [5.4, 7.5]) collar(t, 1.12, 5.14 - 0.19 * (t - 5), iron);
	m.box(...pos(3), 3.8, alongX ? 3.8 : 2.1, alongX ? 2.1 : 3.8, 0.9, pilot);
	// Terminate the actual glass at the last strain relief, with the
	// surrounding cable drawn behind the fitting.
	collar(9.4, 0.28, 3.7, lit ? pilot : 0x364b55);
	m.box(...pos(8.7), 1.55, alongX ? 2 : 1.45, alongX ? 1.45 : 2, 0.85, pilot);
}

export function connector({ face, selected, origin, scale, lit }) {
	const { x, y } = origin;
	return releaseFrame((m) => fitting(m, face, selected, lit), 2 * x + 1, 2 * y + 1, x + 0.5, y + 0.5, scale).data;
}

// The run continues through an open steel lintel below a machine.
// The three-sided casting leaves the glass visible at the mouth.
export function underpass({ face, size, scale }) {
	const axis = face === 'left' || face === 'right';
	const toward = face === 'left' || face === 'top' ? -1 : 1;
	const gap = 5 + 6 * size;
	return releaseFrame((m) => {
		function block(length, across, z, depth, width, height, color) {
			const along = length * toward;
			m.block(axis ? along : across, axis ? across : along, z,
				axis ? depth : width, axis ? width : depth, height, color);
		}
		// This face fits mostly outside the wall, so the building can
		// occlude the run and the inboard heel of the rear sleeve.
		block(2, 0, 3.9, 10, 2 * gap + 7, 3.8, dark);
		block(3.2, 0, 6.8, 9.4, 2 * gap + 7, 1.4, 0x697d83);
		block(8.1, 0, 5.5, 2.2, 2 * gap + 8, 3.2, 0xbecac0);
		for (const s of [-1, 1]) {
			const u = s * (gap + 1.6);
			block(3, u, -6, 10, 4.5, 11, iron);
			block(6.6, u, -5.5, 2.9, 3.3, 9.7, nickel);
			block(6, u, 6.8, 3, 2.2, 1.5, 0xb2a583);
			block(8, u, -6.4, 5, 5.1, 1.5, dark);
		}
	}, 88, 64, 44.5, 32.5, scale).data;
}

const slope = 14 / 24;
const lift = Math.sqrt(1 - slope ** 2);
const unit = Math.SQRT2;

// Single leads and parallel banks use the same rigid straight section.
function run({ down, span }) {
	const p = x => new T.Vector3(down ? x * unit : 0, 0, down ? 0 : -x * unit);
	const edge = span / 2 + 6;
	return new T.LineCurve3(p(-edge), p(edge));
}

// Two quarter-turns on closely spaced ports would kink the glass. Ease
// the whole sideways transfer across one tile with flat leads at each end.
function jog({ down, offset }) {
	const p = (u) => {
		const t = Math.max(0, Math.min(1, (u + 12) / 24));
		const v = offset * t * t * (3 - 2 * t);
		return new T.Vector3((down ? u : v) * unit, 0, -(down ? v : u) * unit);
	};
	return new T.CatmullRomCurve3(Array.from({ length: 61 }, (_, i) => p(i / 2 - 15)));
}

// The scaling diagram is orthogonal. Put the fibre parallel to the
// picture plane and re-light it from the workshop camera at that angle.
function diagram(x, y) {
	return new T.Vector3((x + slope * y) / unit, -y * lift, (-x + slope * y) / unit);
}

function straight({ vertical, span }) {
	const end = span / 2 + 6;
	const p = (t) => vertical ? diagram(0, t) : diagram(t, 0);
	return new T.LineCurve3(p(-end), p(end));
}

// Use a true quarter-turn through both axes. Short tangent extensions
// overlap the adjoining sleeves so no daylight shows at the joints.
function elbow({ xSign, zSign, radius, flat }) {
	const x = (t) => flat ? diagram(xSign * t, 0) : new T.Vector3(xSign * t * unit, 0, 0);
	const z = (t) => flat ? diagram(0, zSign * t) : new T.Vector3(0, 0, zSign * t * unit);
	const path = new T.CurvePath();
	const k = radius * (1 - (4 * (unit - 1)) / 3);
	path.add(new T.LineCurve3(x(radius + 2.7), x(radius)));
	path.add(new T.CubicBezierCurve3(x(radius), x(k), z(k), z(radius)));
	path.add(new T.LineCurve3(z(radius), z(radius + 2.7)));
	return path;
}

function hose(m, spec, mask) {
	const path = spec.radius ? elbow(spec) : spec.offset ? jog(spec) : spec.flat ? straight(spec) : run(spec);
	if (spec.fabric) return fabricRail(m, path, true, mask);
	const enamel = (color, tint = false) => mask ? lamp(tint ? 0xffffff : 0) : color;
	const pipe = (r, forward, h, color) =>
		m.part(new T.TubeGeometry(path, 156, r, 36), forward, forward, h, color);
	// Rubber hose with a steel jacket, recessed channel and translucent
	// filament. Its offset along the camera ray preserves the exact path.
	pipe(3.76, 0, -2.55, enamel(finish(0x121b22)));
	pipe(2.93, 0.68, -1.15, enamel(finish(0x62717a), true));
	pipe(1.13, 2.73, 2.15, enamel(lamp(0x2b5863)));
	pipe(0.49, 3.76, (unit * 3.76 * slope) / lift, enamel(lamp(0x64afbb)));
}

export function loom({ spec, mask, scale, width, height }) {
	return releaseFrame((m) => hose(m, spec, mask), width, height, width / 2 + 0.5, height / 2 + 0.5, scale).data;
}

// On the densely populated Everything deck the telegraph feeds a compact
// three-strand umbilical. Its bend and its repeat are a single 3D exposure.
// The centre strand projects to x=26 on the 160px-wide head.
export function umbilical(scale) {
	const x = (26 - 160) * Math.SQRT2;
	const lift = Math.sqrt(1 - (14 / 24) ** 2);
	const level = (pixel) => (84 + (x * 14) / (24 * Math.SQRT2) - pixel) / lift;
	return releaseFrame((m) => {
		const points = new T.CurvePath();
		const p = (dx, h) => new T.Vector3(x + dx, h, 0);
		points.add(new T.LineCurve3(p(154, 9), p(22, -1)));
		points.add(new T.CubicBezierCurve3(p(22, -1), p(11, -2), p(0, -3), p(0, -17)));
		points.add(new T.LineCurve3(p(0, -17), p(0, level(248))));
		for (const [z, enamel] of [[-10, 0x7aa3b3], [0, 0x98735b], [10, 0x448c94]]) {
			const pipe = (radius, color, center = 0, rise = 0, forward = 0) => {
				const tube = new T.TubeGeometry(points, 224, radius, 24, false);
				m.part(tube, center, z + forward, rise, color);
			};
			pipe(3.15, 0x152127);
			pipe(2.73, enamel, 0.5, 0.5, 0.56);
			pipe(1.15, 0x234354, 1.37, 1.4, 2.25);
			pipe(0.55, lamp(0x93d9e2), 2.25, 2.3, 3.15);
			for (const u of [31, 101]) {
				const h = (u - 22) * 10 / 132 - 1;
				for (const [offset, r, length, color] of [[0, 4.4, 6, iron], [0, 4.5, 2, nickel], [3, 3.65, 3, dark]]) {
					const part = m.shaft(x + u + offset, z, h, r, length, color, true);
					part.rotation.z += Math.atan(10 / 132);
				}
			}
		}
		for (const y of [53, 160]) {
			const h = level(y);
			for (const dx of [-3, 3]) m.block(x + dx, 0, h - 2, 1.5, 26, 4, iron);
			for (const z of [-12, 12]) {
				m.block(x, z, h - 2, 6, 2, 4, dark);
				m.shaft(x + 3.95, z, h, 1.1, 1.2, nickel, true);
			}
			m.block(x + 3.85, 0, h + 1.06, 0.64, 24, 0.74, nickel);
			m.box(x + 4.05, 0, h - 0.83, 0.64, 6, 1.3, lamp(0xb6f3dc));
		}
	}, 160, 260, 160, 84, scale).data;
}

// A squat cast pedestal straddles the four-pixel concrete curb. The jacket
// meets the same optical datum as a tall foundation, eight pixels above grade.
export function curbSocket(face) {
	return releaseFrame((m) => {
		const alongX = face === 'right' || face === 'left';
		const sign = face === 'left' || face === 'top' ? -1 : 1;
		function block(t, u, h, w, d, height, color) {
			m.box(alongX ? sign * t : u, alongX ? u : sign * t, h,
				alongX ? d : w, alongX ? w : d, height, color);
		}
		block(-4, 0, -6, 23, 16, 2, dark);
		block(-5, 0, -4, 21, 13, 9, iron);
		block(-5, 0, 5, 22, 14, 1.5, nickel);
		block(-5, 0, 6.5, 17, 10, 1.5, 0x455664);
		for (const u of [-8, 8]) {
			block(-5, u, -4, 2, 15, 10, 0x946039);
			block(-5, u, 6, 2, 13, 1.5, 0xe8ad53);
		}
		for (const u of [-4, 0, 4]) block(-5, u, 8, 1.6, 6, 0.6, dark);
		block(-9, 0, 8, 8, 1.6, 0.8, lamp(0x8ae0d5));
		fitting(m, face, false);
	}, 48, 40, 24.5, 20.5, 8).data;
}
