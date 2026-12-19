export const jobArt = '/machines/job-cargo.png';

const column = { cone: 0, fin: 1, nozzle: 2, capsule: 3, tank: 4, review: 5, tool: 6, publish: 7 } as const;
export type JobCargo = keyof typeof column;

const frames = Array.from({ length: 18 }, (_, i) =>
	[i % 9 * 44, i < 9 ? 0 : 36, 44, 36, -22, -35] as const);

/** The full tray shares the carton foot. The folded fin uses the shorter
 * local slip fixture. Selection changes the rim, never the cargo mask. */
export function jobFrame(load: JobCargo, selected = false, compact = false) {
	return frames[(compact && load === 'fin' ? 8 : column[load]) + (selected ? 9 : 0)];
}

/** Pass the same bottom centre as box(), or packet() on the local lift. */
export function jobCargo(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	load: JobCargo, selected = false, compact = false,
) {
	const [sx, sy, w, h, dx, dy] = jobFrame(load, selected, compact);
	c.drawImage(sheet, sx, sy, w, h, x + dx, y + dy, w, h);
}
