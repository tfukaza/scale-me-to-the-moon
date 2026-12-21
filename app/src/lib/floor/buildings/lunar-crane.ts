type Surface = CanvasRenderingContext2D;

// Sweep the jib across the deck edge and ease back through the same poses. `elapsed` is stage time, so a pause, a
// replay or a speed change applies here as it does to the service.
export const craneCycle = 6800;
/** How long one packet lights a glass core of the crane, in stage ms. */
export const craneFlashMs = 540;
/** Eased jib travel from rest (0) to full sweep (1). Every baked crane
 * picks its nearest pose from this, whatever its pose count. */
export function craneTravel(elapsed: number) {
	const t = elapsed % craneCycle;
	const travel = Math.max(0, Math.min(1, (t - 450) / 1400, (4200 - t) / 1850));
	return travel * travel * (3 - 2 * travel);
}

// Samples run from the winding drum around the sheave, then vertically
// through the repeating cable. Only a glint is added to the baked glass.
export function opticalSignal(
	ctx: Surface,
	path: readonly number[],
	x: number,
	y: number,
	bottom: number,
	progress: number,
	reply: boolean,
) {
	if (progress < 0 || progress > 1) return;
	const last = path.length / 2 - 1;
	const drop = Math.max(0, bottom - y - path[last * 2 + 1]);
	const head = (1 - progress) * (last + drop / 3);
	const alpha = ctx.globalAlpha;
	const color = reply ? '#62baff' : '#69ffc6';
	for (let n = 22; n >= 0; n--) {
		const sample = head + (reply ? -n : n) * 0.32;
		if (sample < 0) continue;
		const i = Math.min(last - 1, Math.floor(sample)) * 2;
		const fraction = sample - i / 2;
		const px = x + (sample >= last ? path[last * 2] : Math.round(path[i] + (path[i + 2] - path[i]) * fraction));
		const py =
			y +
			(sample >= last
				? path[last * 2 + 1] + Math.round(3 * (sample - last))
				: Math.round(path[i + 1] + (path[i + 3] - path[i + 1]) * fraction));
		ctx.globalAlpha = (alpha * (23 - n)) / 150;
		ctx.fillStyle = color;
		ctx.fillRect(px - 2, py - 2, 5, 5);
		ctx.globalAlpha = (alpha * (23 - n)) / 23;
		ctx.fillStyle = n < 5 ? '#e7fff6' : color;
		ctx.fillRect(px - 1, py - 1, 2, 2);
	}
	ctx.globalAlpha = alpha;
}
