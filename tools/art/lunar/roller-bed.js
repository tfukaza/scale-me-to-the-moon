// Workshop conveyor stock. Set the height at the tangent of each roller,
// never the axle. A run starts half a pitch inside a shared casting edge.
export const rollerPitch = 4.7;
export const rollerSteel = index => index % 2 ? 0xb2b9b1 : 0xd8ded4;
export const bedHeight = 11 / Math.sqrt(1 - (14 / 24) ** 2);

export function rollers({ shaft }, u, v, top, count, width, swap = false, direction = 1) {
	const radius = 1.55;
	for (let i = 0; i < count; i++) {
		const at = u + direction * i * rollerPitch;
		shaft(swap ? v : at, swap ? at : v, top - radius, radius, width, rollerSteel(i), swap);
	}
}
