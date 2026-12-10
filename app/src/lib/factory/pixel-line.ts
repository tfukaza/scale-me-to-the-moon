// Rasterize once in logical pixels, including diagonal and zero-length segments.
export function pixelLine(
	ctx: Pick<CanvasRenderingContext2D, 'fillRect'>,
	x: number,
	y: number,
	endX: number,
	endY: number,
	width = 1,
	dash = 0,
) {
	x = Math.round(x);
	y = Math.round(y);
	endX = Math.round(endX);
	endY = Math.round(endY);
	const dx = Math.abs(endX - x),
		dy = Math.abs(endY - y);
	const sx = x < endX ? 1 : -1,
		sy = y < endY ? 1 : -1;
	const offset = Math.floor(width / 2);
	// Coalesce straight runs into one rectangle to keep retained GPU paths small.
	const horizontal = dx >= dy;
	let startX = x,
		startY = y,
		lastX = x,
		lastY = y,
		painting = false;
	function flush() {
		ctx.fillRect(
			Math.min(startX, lastX) - offset,
			Math.min(startY, lastY) - offset,
			Math.abs(lastX - startX) + width,
			Math.abs(lastY - startY) + width,
		);
	}
	let error = dx - dy;
	for (let step = 0; ; step++) {
		const visible = !dash || step % (2 * dash) < dash;
		const sameRun = visible && (horizontal ? y === lastY : x === lastX);
		if (painting && !sameRun) {
			flush();
			painting = false;
		}
		if (visible) {
			if (!painting) {
				startX = x;
				startY = y;
				painting = true;
			}
			lastX = x;
			lastY = y;
		}
		if (x === endX && y === endY) break;
		const twice = 2 * error;
		if (twice > -dy) {
			error -= dy;
			x += sx;
		}
		if (twice < dx) {
			error += dx;
			y += sy;
		}
	}
	if (painting) flush();
}
