import type { Point } from '$lib/game/polyline';

export interface ViewFrame {
	left: number;
	top: number;
	width: number;
	height: number;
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
