import { Shape } from 'three';

// The raised enamel service mark is cast into the machine at its own
// mounting point. Its yaw is relative to the machine's deck axes.
export function serviceBadge(m, x, z, center, yaw, badge = 'nodejs') {
	const rake = Math.PI / 9;
	const pine = 0x23483e, leaf = 0x5db66f, rim = 0x9bdaa4, enamel = 0x247346, chalk = 0xe6e3ce;
	// The tool face leans back in its yoke. Both raised letters are
	// continuous castings in that same plane, including their bevel.
	for (const [r, d, c] of [
		[15, 6, pine],
		[14.2, 6.8, leaf],
		[13.4, 7.4, rim],
		[12, 8, enamel],
	]) {
		const plate = m.hex(x, z, center - d / 2, r, d, c);
		plate.rotation.set(Math.PI / 2 - rake, yaw, 0, 'YXZ');
	}
	const offset = 3.95 * Math.cos(rake);
	for (const points of badge === 'nginx' ? [
		[[-6, -6], [-6, 6], [-3, 6], [3, -1.7], [3, 6], [6, 6], [6, -6], [3, -6], [-3, 1.7], [-3, -6]],
	] : [
		[[-4, 5], [-1.6, 5], [-1.6, -3.6], [-3, -5], [-6.5, -5], [-8, -3.5], [-8, -1], [-5.8, -1], [-5.8, -3], [-4, -3]],
		[[1, 4], [2, 5], [7.5, 5], [7.5, 3], [3.3, 3], [3.3, 1], [6.7, 1], [8, 0], [8, -4], [7, -5], [1, -5], [1, -3], [5.7, -3], [5.7, -1], [2.2, -1], [1, 0]],
	]) {
		const shape = new Shape();
		shape.moveTo(...points[0]);
		for (let i = 1; i < points.length; i++) shape.lineTo(...points[i]);
		shape.closePath();
		const letter = m.profile(shape, x + offset * Math.sin(yaw), z + offset * Math.cos(yaw), center + 3.95 * Math.sin(rake), 1.2, chalk);
		letter.rotation.set(-rake, yaw, 0, 'YXZ');
	}
}
