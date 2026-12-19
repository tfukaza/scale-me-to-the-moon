interface Size {
	width: number;
	height: number;
}
type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
type Side = 'above' | 'below' | 'left' | 'right';
export interface CuePosition {
	x: number;
	y: number;
	side: Side;
	pointer: number;
}

/** Clear the whole control group while pointing at its highlighted button.
 * Prefer a clear stretch of floor to another control. */
export function cuePosition(target: Bounds, panel: Size, view: Size, avoid: Bounds[], group: Bounds = target): CuePosition {
	const { width, height } = panel;
	const gap = 14;
	const inset = 8;
	const cx = (target.left + target.right) / 2;
	const cy = (target.top + target.bottom) / 2;
	const clamp = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(v, hi)));
	let best: CuePosition | undefined;
	let least = Infinity;
	for (const side of ['below', 'above', 'right', 'left'] as const) {
		const vertical = side === 'above' || side === 'below';
		for (const fraction of [0.5, 0.2, 0.8]) {
			let left = cx - width * fraction;
			let top = cy - height * fraction;
			if (side === 'left') left = group.left - width - gap;
			if (side === 'right') left = group.right + gap;
			if (side === 'above') top = Math.min(view.height, group.top) - height - gap;
			if (side === 'below') top = Math.max(0, group.bottom) + gap;
			const x = clamp(left, inset, view.width - inset - width);
			const y = clamp(top, inset, view.height - inset - height);
			// Constrain along the edge only. Never clamp the panel across the target.
			if (Math.abs(vertical ? y - top : x - left) > 1) continue;
			let covered = 0;
			for (const r of avoid) {
				const w = Math.min(x + width, r.right) - Math.max(x, r.left);
				const h = Math.min(y + height, r.bottom) - Math.max(y, r.top);
				if (w > 0 && h > 0) covered += w * h;
			}
			if (covered >= least) continue;
			least = covered;
			const pointer = clamp(vertical ? cx - x : cy - y, 10, (vertical ? width : height) - 10);
			best = { x, y, side, pointer };
			if (!covered) return best;
		}
	}
	// Extremely shallow window. Keep the focus button reachable.
	return best ?? { x: inset, y: inset, side: 'below', pointer: clamp(cx - inset, 10, width - 10) };
}
