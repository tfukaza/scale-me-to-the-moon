import { floorAspectRatio } from '../../factory/isometric';

export type Highlight = 'selected' | 'hover' | 'available' | 'remove';
const paint = { selected: '#fff5d7', hover: '#a4e3ff', available: '#79e6b2', remove: '#ff9783' };

/** Four stencilled corner brackets on the projected steel plate.
 * The breaks leave the sockets, adjacent chambers and crossing leads clear. */
export function registration(
	c: Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>,
	x: number,
	y: number,
	radius: number,
	mark: Highlight,
) {
	const length = Math.round(radius * (mark === 'available' ? 0.24 : 0.4));
	const rise = Math.round(radius * floorAspectRatio);
	const ink = c.fillStyle;
	for (let edge = 1; edge >= 0; edge--) {
		c.fillStyle = edge ? '#101e27' : paint[mark];
		const size = 2 + 2 * edge;
		for (let i = 0; i < length; i++) {
			const dy = Math.round(i * floorAspectRatio);
			for (let sign = -1; sign <= 1; sign += 2) {
				const side = x + sign * (radius - i) - edge - 1;
				c.fillRect(side, y + dy - edge - 1, size, size);
				c.fillRect(side, y - dy - edge - 1, size, size);
				c.fillRect(x + sign * i - edge - 1, y - rise + dy - edge - 1, size, size);
				c.fillRect(x + sign * i - edge - 1, y + rise - dy - edge - 1, size, size);
			}
		}
	}
	c.fillStyle = ink;
}
