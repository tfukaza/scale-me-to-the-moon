// Native atlas coordinates. The DOM target is invisible, and is translated
// and scaled as a whole by the same pixel pitch as the corresponding layer.
interface HitSheet {
	readonly width: number;
	readonly height: number;
	readonly solid: Uint8Array;
	readonly paths: Map<number, string>;
}

const sheets = new WeakMap<HTMLImageElement, HitSheet>();

function loadSheet(image: HTMLImageElement): HitSheet {
	const width = image.naturalWidth;
	const height = image.naturalHeight;
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const c = canvas.getContext('2d', { willReadFrequently: true })!;
	c.drawImage(image, 0, 0);
	const pixels = c.getImageData(0, 0, width, height).data;
	// Sample the source once. Translucent contact ink and shadows cannot
	// turn a hole or a patch of bare deck into a new pointer target.
	const solid = new Uint8Array(width * height);
	for (let i = 0; i < solid.length; i++) solid[i] = Number(pixels[i * 4 + 3] === 255);
	const sheet = { width, height, solid, paths: new Map<number, string>() };
	sheets.set(image, sheet);
	return sheet;
}

function silhouette(sheet: HitSheet, sx: number, sy: number, w: number, h: number) {
	// Merge contiguous rows with identical runs. Disjoint subpaths leave
	// the air between trusses open, even if the part below is selectable.
	const { solid, width } = sheet;
	const rectangles: { start: number; end: number; top: number; bottom: number }[] = [];
	const lastAt = new Int32Array(w).fill(-1);
	for (let y = 0; y < h; y++) {
		const row = (sy + y) * width + sx;
		let x = 0;
		while (x < w) {
			if (!solid[row + x]) {
				x++;
				continue;
			}
			const start = x++;
			while (x < w && solid[row + x]) x++;
			const prior = rectangles[lastAt[start]];
			if (prior && prior.bottom === y && prior.end === x) prior.bottom++;
			else lastAt[start] = rectangles.push({ start, end: x, top: y, bottom: y + 1 }) - 1;
		}
	}
	let path = '';
	for (const { start, end, top, bottom } of rectangles) path += 'M' + start + ' ' + top + 'H' + end + 'V' + bottom + 'H' + start + 'Z';
	return path ? 'path("' + path + '")' : 'inset(100%)';
}

export function spriteHit(image: HTMLImageElement, frame: readonly number[]): string;
export function spriteHit(image: HTMLImageElement, sx: number, sy: number, w: number, h: number): string;
export function spriteHit(image: HTMLImageElement, cell: readonly number[] | number, y?: number, width?: number, height?: number) {
	const sx = typeof cell === 'number' ? cell : cell[0];
	const sy = typeof cell === 'number' ? y! : cell[1];
	const w = typeof cell === 'number' ? width! : cell[2];
	const h = typeof cell === 'number' ? height! : cell[3];
	const sheet = sheets.get(image) ?? loadSheet(image);
	// Encode all four coordinates, including nested crops at the same origin.
	const key = (((sy * sheet.width + sx) * sheet.height + h - 1) * sheet.width + w - 1);
	let path = sheet.paths.get(key);
	if (!path) {
		path = silhouette(sheet, sx, sy, w, h);
		sheet.paths.set(key, path);
	}
	return path;
}
