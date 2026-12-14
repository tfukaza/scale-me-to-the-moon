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

// Bounded to the game strip and the larger model-study sample. Decode,
// read pixels and tint once. A frame only copies the requested rectangle.
type CrateSheets = Record<CrateKind, HTMLCanvasElement>;
const sheets = new Map<string, Promise<CrateSheets>>();
export function crateSheets(source: 'strip' | 'study') {
	const cached = sheets.get(source);
	if (cached) return cached;
	const request = prepare(source).catch((error: unknown) => {
		sheets.delete(source);
		throw error;
	});
	sheets.set(source, request);
	return request;
}

async function prepare(source: string): Promise<CrateSheets> {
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
	function tint(color: number) {
		const output = document.createElement('canvas');
		output.width = w;
		output.height = h;
		const frame = read.getImageData(0, 0, w, h);
		colorTape(frame.data, mask.data, color);
		output.getContext('2d')!.putImageData(frame, 0, 0);
		return output;
	}
	return { waiting: tint(bands.waiting), urgent: tint(bands.urgent), delayed: tint(bands.delayed) };
}

// The floor's little parcels share the queue's neutral plank texture. Only
// the registered tape pixels take the operation colour, once at load time.
const tape = { request: 0x8fff84, reply: 0x66cfff, waiting: 0xeabe70, rejected: 0xff5142, background: 0xabacdd };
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
