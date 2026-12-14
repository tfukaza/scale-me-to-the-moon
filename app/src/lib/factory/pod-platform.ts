// One enamel pallet per Pod, shared by its containers. Rasterize once at
// each native footprint so the bevel and tie-downs stay on the deck grid.
const pallets = new Map<number, HTMLCanvasElement>();

function pallet(width: number) {
	const canvas = document.createElement('canvas');
	const half = width / 2;
	const depth = Math.round(half * 14 / 24);
	const rise = width >= 48 ? 4 : 3;
	canvas.width = width;
	canvas.height = 2 * depth + rise;
	const brush = canvas.getContext('2d')!;
	for (let i = 0; i < depth; i++) {
		const inset = Math.round(i * half / depth);
		const front = depth + i;
		brush.fillStyle = '#172e50';
		brush.fillRect(inset, front, width - inset * 2, rise + 1);
		brush.fillStyle = '#215398';
		brush.fillRect(inset, front, half - inset, rise - 1);
		brush.fillStyle = '#193f77';
		brush.fillRect(half, front, half - inset, rise - 1);
		brush.fillStyle = '#78bae6';
		brush.fillRect(inset, depth - i - 1, width - 2 * inset, 1);
		brush.fillRect(inset, front, width - 2 * inset, 1);
		if (inset + 2 >= half) continue;
		brush.fillStyle = i % 5 === 0 ? '#316db2' : '#397dc5';
		brush.fillRect(inset + 2, depth - i - 1, width - 2 * inset - 4, 1);
		brush.fillRect(inset + 2, front, width - 2 * inset - 4, 1);
	}
	for (const x of [4, width - 6, half - 1]) {
		const y = x === half - 1 ? depth * 2 - 3 : depth - 1;
		brush.fillStyle = '#163969';
		brush.fillRect(x, y, 2, 2);
		brush.fillStyle = '#bad9ed';
		brush.fillRect(x, y, 2, 1);
	}
	pallets.set(width, canvas);
	return canvas;
}

export function podPlatform(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, frame: number) {
	const width = size === 136 ? 84 : size === 72 ? 60 : size === 48 ? 46 : size === 36 ? 36 : 22;
	const plate = pallets.get(width) ?? pallet(width);
	const alpha = ctx.globalAlpha;
	if (frame >= 0) ctx.globalAlpha *= Math.min(1, (frame + 1) / 3, (21 - frame) / 4);
	ctx.drawImage(plate, x - width / 2, y - Math.round(width * 7 / 24) - 3);
	ctx.globalAlpha = alpha;
}
