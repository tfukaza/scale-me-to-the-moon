// A three-pin escapement bolts onto the recessed front of the two-storey
// RabbitMQ housing. Its spindle is inclined so the pins clear the lower lip.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { dark, iron, nickel, lamp, tau, ease } from './mechanics.js';
import { finish } from './clockwork.js';

function escapement(m, mask, step) {
	const angle = (tau / 3) * ease(step);
	const axis = new T.Vector3(0.35, 0.4, 1).normalize();
	const tilt = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), axis);
	const plate = (r, depth, height, material, segments = 24, u = 0, v = 0) => {
		const p = new T.Vector3(u, v, depth + height / 2).applyQuaternion(tilt);
		const geo = new T.CylinderGeometry(r, r, height, segments);
		if (segments === 3) geo.rotateY(Math.PI);
		geo.rotateX(Math.PI / 2);
		geo.applyQuaternion(tilt);
		m.part(geo, p.x - 4, p.z + 31, p.y + 30, material);
	};
	// The bracket stays still. Three brass pin sockets turn under the tooth.
	m.block(-4, 28, 21, 16, 6, 18, iron);
	plate(10, -2, 4.5, finish(dark), 12);
	plate(9.4, 2.5, 1.4, lamp(0x879496));
	plate(8.5, 3.9, 0.6, finish(dark));
	plate(1.6, 4.5, 1.6, finish(nickel), 6);
	for (let i = 0; i < 3; i++) {
		const a = (i * tau) / 3 - angle;
		const u = 5.25 * Math.sin(a),
			v = 5.25 * Math.cos(a);
		const hot = Math.cos(a) > 0.91;
		const rush = mask & (1 << i);
		plate(3.4, 4.5, 1.2, finish(hot ? 0xffc775 : 0xa6733f), 12, u, v);
		plate(3, 5.7, 0.4, finish(dark), 12, u, v);
		const tint = rush ? (hot ? 0xff9d30 : 0xbc6222) : hot ? 0x57ffdb : 0x278e8e;
		plate(rush ? 2.35 : 2.98, 6.1, 0.65, lamp(tint), rush ? 16 : 4, u, v);
	}
	plate(2.5, 4, 2.4, lamp(0xffda86), 3, 0, 10.1);
}
export function bakeWheel(mask, step) {
	return releaseFrame((m) => escapement(m, mask, step), 160, 176, 80, 122, 6).data;
}
