// The offline baker and both floors use these same indices. In tile coordinates
// the four edges run clockwise from the back right, starting with y = 0.
export const paintSheet = '/machines/yard-paint.png';
export const paintRows = ['owned', 'on-demand', 'reserved', 'spot', 'committed', 'allocation', 'focus'] as const;
export const paintVariants = 8;
export const glyphs = '0123456789H';
export const hatch = glyphs.length + paintRows.indexOf('allocation');
export const glyphY = paintRows.length * 8 * 28;

export function paintCell(edges: number, finish: number, layer: (typeof paintRows)[number]) {
	return {
		x: ((edges % 2) * paintVariants + (finish % paintVariants)) * 48,
		y: (paintRows.indexOf(layer) * 8 + (edges >> 1)) * 28,
	};
}

export const concreteSheet = '/machines/yard-concrete.png';
export const curbRise = 4;
