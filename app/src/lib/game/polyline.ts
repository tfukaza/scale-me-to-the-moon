

export interface Point {
	x: number;
	y: number;
}

/** Total length of a polyline (sum of Manhattan segment lengths). */
export function polylineLength(points: Point[]): number {
	let len = 0;
	for (let i = 1; i < points.length; i++) {
		len += Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
	}
	return len;
}
