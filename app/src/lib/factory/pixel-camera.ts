import type { Point } from '$lib/game/polyline';

export interface ViewFrame {
	left: number;
	top: number;
	width: number;
	height: number;
}

export function fitPixels(width: number, height: number, frame: ViewFrame, dpr: number) {
	return Math.max(
		Math.max(1, Math.round(dpr)),
		Math.floor(Math.min(width / frame.width, height / frame.height) * dpr),
	);
}

/** Inspectors can sit beside the floor or cover its bottom edge. Fit
 * the subject in the larger usable gap for its particular proportions. */
export function inspectionSpace(frame: ViewFrame, panel: Point | undefined, width: number, height: number) {
	if (!panel || panel.x >= frame.left + frame.width || panel.y >= frame.top + frame.height) return frame;
	const beside = { ...frame, width: Math.max(1, panel.x - frame.left) };
	const above = { ...frame, height: Math.max(1, panel.y - frame.top) };
	const fit = (space: ViewFrame) => Math.min(space.width / width, space.height / height);
	return fit(above) > fit(beside) ? above : beside;
}

// Origins are whole scene pixels. The DOM overlay and the renderer use this same transform.
export function cameraFrame(
	width: number,
	height: number,
	center: Point,
	scale: number,
): ViewFrame {
	return {
		left: Math.round(center.x - width / (2 * scale)),
		top: Math.round(center.y - height / (2 * scale)),
		width: Math.ceil(width / scale),
		height: Math.ceil(height / scale),
	};
}

export function zoomCenter(
	frame: ViewFrame,
	pointer: Point,
	width: number,
	height: number,
	oldScale: number,
	scale: number,
): Point {
	return {
		x: frame.left + pointer.x / oldScale + (width / 2 - pointer.x) / scale,
		y: frame.top + pointer.y / oldScale + (height / 2 - pointer.y) / scale,
	};
}
