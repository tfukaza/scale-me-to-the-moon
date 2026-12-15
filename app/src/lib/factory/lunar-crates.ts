import { crate, strokes } from './lunar-atlas.json';

// The strip contains neutral wood above a grayscale tape mask. Its light
// values come from the very same 3D pose, including the shadows of the rails.
export const bands = {
	waiting: 0x86e8ac,
	urgent: 0xff8c35,
	delayed: 0xb7a2f1,
};
export type CrateKind = keyof typeof bands;

export function colorTape(pixels: Uint8ClampedArray, mask: Uint8ClampedArray, color: number) {
	const r = (color >> 16) / 255;
	const g = ((color >> 8) & 255) / 255;
	const b = (color & 255) / 255;
	for (let i = 0; i < pixels.length; i += 4) {
		const light = mask[i];
		if (!light || !pixels[i + 3]) continue;
		pixels[i] = light * r;
		pixels[i + 1] = light * g;
		pixels[i + 2] = light * b;
	}
}

export type CrateFinish = 'wood' | 'steel';
const steelBands = { waiting: 0x136762, urgent: 0xab2532, delayed: 0x78579e };

// The urgent tape has a break across its lid. Project a narrow nickel strip
// at z=0 through the same tip around y=4 as models.js. Limit the inlay to
// the lit tape mask, including when the far side turns out of sight.
export function steelStrip(pixels: Uint8ClampedArray, mask: Uint8ClampedArray, kind: CrateKind) {
	const { size, origin } = crate;
	const slope = 14 / 24;
	const up = Math.sqrt(1 - slope * slope);
	const lid = 4.45 * 1.65 + 1.2 - 4; // clockwork.js, top of band above pivot
	const cells = strokes + 3;
	colorTape(pixels, mask, steelBands[kind]);
	for (let cell = 0; cell < cells; cell++) {
		const angle = cell <= strokes ? (cell * Math.PI) / 22 : 0;
		const cos = Math.cos(angle),
			sin = Math.sin(angle);
		const ox = origin[0] + lid * sin;
		const oy = origin[1] - up * (4 + lid * cos);
		for (let y = 0; y < size; y++) {
			for (let x = 0; x < size; x++) {
				const i = ((y * cells + cell) * size + x) * 4;
				if (!pixels[i + 3]) continue;
				if (mask[i]) {
					if (kind !== 'urgent' || cos <= 0) continue;
					const across = (y + 0.5 - oy) * cos - (x + 0.5 - ox) * (slope + up * sin);
					if (Math.abs(across) < 0.94 * cos) {
						pixels[i] = mask[i];
						pixels[i + 1] = mask[i];
						pixels[i + 2] = mask[i];
					}
					continue;
				}
				// Preserve the baked case shading and rim highlights.
				const light = pixels[i] * 0.4 + pixels[i + 1] * 0.5 + pixels[i + 2] * 0.1;
				pixels[i] = light;
				pixels[i + 1] = light * 1.06;
				pixels[i + 2] = light * 1.1;
			}
		}
	}
}

// Bounded to the two game strips and the larger model-study sample. Decode,
// read pixels and tint once. A frame only copies the requested rectangle.
type CrateSheets = Record<CrateKind, HTMLCanvasElement>;
const sheets = new Map<string, Promise<CrateSheets>>();
export function crateSheets(source: 'strip' | 'study', finish: CrateFinish = 'wood') {
	const steel = source === 'strip' && finish === 'steel';
	const key = steel ? 'steel' : source;
	const cached = sheets.get(key);
	if (cached) return cached;
	const request = prepare(source, steel).catch((error: unknown) => {
		sheets.delete(key);
		throw error;
	});
	sheets.set(key, request);
	return request;
}

async function prepare(source: string, steel: boolean): Promise<CrateSheets> {
	const image = new Image();
	image.src = '/lunar/crate-' + source + '.png';
	await image.decode();
	const w = image.naturalWidth;
	const h = image.naturalHeight / 2;
	const input = document.createElement('canvas');
	input.width = w;
	input.height = 2 * h;
	const read = input.getContext('2d', { willReadFrequently: true })!;
	read.drawImage(image, 0, 0);
	const mask = read.getImageData(0, h, w, h);
	function tint(kind: CrateKind) {
		const output = document.createElement('canvas');
		output.width = w;
		output.height = h;
		const frame = read.getImageData(0, 0, w, h);
		if (steel) steelStrip(frame.data, mask.data, kind);
		else colorTape(frame.data, mask.data, bands[kind]);
		output.getContext('2d')!.putImageData(frame, 0, 0);
		return output;
	}
	return { waiting: tint('waiting'), urgent: tint('urgent'), delayed: tint('delayed') };
}

// The floor's little parcels share the queue's neutral plank texture. Only
// the registered tape pixels take the operation colour, once at load time.
const tape = {
	request: 0x8fff84,
	reply: 0x66cfff,
	waiting: 0xeabe70,
	rejected: 0xff5142,
	background: 0xabacdd,
};
export function crateStamp(image: HTMLImageElement, style: keyof typeof tape, width = 24, height = 24) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d')!;
	ctx.drawImage(image, 0, 0);
	const body = ctx.getImageData(0, 0, width, height);
	ctx.clearRect(0, 0, width, height);
	ctx.drawImage(image, 0, -height);
	colorTape(body.data, ctx.getImageData(0, 0, width, height).data, tape[style]);
	ctx.putImageData(body, 0, 0);
	return canvas;
}
