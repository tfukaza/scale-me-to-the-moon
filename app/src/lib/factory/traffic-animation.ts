export const cableTravelMs = 3800;

// Scale by requests in the latest simulated second and cap dense traffic for legibility.
export function trafficDots(requests: number, length: number) {
	return Math.min(24, Math.max(1, Math.floor(length / 14)), Math.ceil(requests / 8));
}

/** A stable offset keeps a cable's traffic in place when another cable is added. */
export function cablePhase(id: string) {
	let hash = 0;
	for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) | 0;
	return (hash >>> 0) / 4294967296;
}

type CablePoint = Readonly<{ x: number; y: number }>;
export function visitPackets(
	points: readonly CablePoint[],
	length: number,
	count: number,
	phase: number,
	reply: boolean,
	scale: number,
	visit: (x: number, y: number) => void,
) {
	if (count <= 0 || length <= 0) return;
	const stride = length / count;
	let distance = ((((reply ? 1.5 - phase : phase) * length) % stride) + stride) % stride;
	const offset = Math.max(3, 3.6 / scale) * (reply ? 1 : -1);
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1],
			dx = points[i].x - a.x,
			dy = points[i].y - a.y;
		const segment = Math.abs(dx) + Math.abs(dy);
		if (!segment) continue;
		const lane = offset / Math.hypot(dx, dy);
		while (distance < segment) {
			visit(
				a.x + (dx * distance) / segment - dy * lane,
				a.y + (dy * distance) / segment + dx * lane,
			);
			distance += stride;
		}
		distance -= segment;
	}
}

export function visiblePacketCount(volume: number, length: number, scale: number) {
	return Math.min(trafficDots(volume, length), Math.max(1, Math.floor((length * scale) / 32)));
}
