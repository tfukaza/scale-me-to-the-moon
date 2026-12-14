import { pixelLine } from './pixel-line';

type RadioContext = Pick<
	CanvasRenderingContext2D,
	'save' | 'restore' | 'resetTransform' | 'globalAlpha' | 'fillStyle' | 'fillRect'
> & {
	getTransform(): Pick<DOMMatrix, 'a' | 'd' | 'e' | 'f'>;
};

interface Beam {
	x: number;
	y: number;
	endX: number;
	endY: number;
	color: string;
	down: boolean;
	pulse: number;
	ack: boolean;
	length: number;
	extent: number;
}

// Each floor reuses one entry per receiver. Project at the final raster size
// so even a distant dish on the title screen has an unbroken pixel path.
export class RadioLayer {
	private readonly beams: Beam[] = [];
	private count = 0;

	private time?: number;

	begin(time?: number) {
		this.time = time;
		this.count = 0;
	}

	link(
		x: number,
		y: number,
		endX: number,
		endY: number,
		down = false,
		selected = false,
		pulse = Infinity,
		ack = false,
		extent = 1,
	) {
		const length = Math.hypot(endX - x, endY - y);
		const color = down ? '#f79283' : selected ? '#a4f5ff' : '#79c9e5';
		const i = this.count++;
		const beam = this.beams[i];
		if (!beam) {
			this.beams.push({ x, y, endX, endY, color, down, pulse, ack, length, extent });
			return;
		}
		beam.x = x;
		beam.y = y;
		beam.endX = endX;
		beam.endY = endY;
		beam.down = down;
		beam.color = color;
		beam.pulse = pulse;
		beam.ack = ack;
		beam.length = length;
		beam.extent = extent;
	}

	// Transverse wave with a fixed node at the mast and dish. Both the
	// carrier and the acknowledgements sample this same curve.
	private displacement(b: Beam, t: number) {
		if (this.time === undefined || b.down || !b.length) return 0;
		const distance = t * b.length;
		const taper = Math.min(1, distance / 18, (b.length - distance) / 18);
		const phase = (distance / 54 - this.time / 730) * 2 * Math.PI;
		return (3.5 * taper * Math.sin(phase)) / b.length;
	}

	paint(ctx: RadioContext) {
		if (!this.count) return;
		const { a, d, e, f } = ctx.getTransform();
		const width = Math.max(1, Math.round(2 * a));
		ctx.save();
		ctx.resetTransform();
		ctx.globalAlpha = 1;
		for (let i = 0; i < this.count; i++) {
			const b = this.beams[i];
			ctx.fillStyle = b.color;
			if (b.extent <= 0) continue;
			const dx = b.endX - b.x, dy = b.endY - b.y;
			let x = b.x * a + e, y = b.y * d + f;
			const steps = this.time === undefined || b.down ? 1 : Math.max(1, Math.ceil(b.length * b.extent / 4));
			for (let j = 1; j <= steps; j++) {
				const t = (j / steps) * b.extent;
				const offset = this.displacement(b, t);
				const u = (b.x + dx * t - dy * offset) * a + e;
				const v = (b.y + dy * t + dx * offset) * d + f;
				pixelLine(ctx, x, y, u, v, width, b.down ? width * 3 : 0);
				x = u;
				y = v;
			}
		}
		// Paint all moving highlights last, including where links cross.
		for (let i = 0; i < this.count; i++) {
			const b = this.beams[i];
			if (b.down || b.pulse < 0 || b.pulse >= 1) continue;
			ctx.fillStyle = b.ack ? '#bbffcf' : '#efffff';
			for (let j = 0; j < 3; j++) {
				const t = b.ack ? 1 - b.pulse + j * 0.07 : b.pulse - j * 0.07;
				if (t < 0 || t > b.extent) continue;
				const offset = this.displacement(b, t);
				const x = Math.round((b.x + (b.endX - b.x) * t - (b.endY - b.y) * offset) * a + e);
				const y = Math.round((b.y + (b.endY - b.y) * t + (b.endX - b.x) * offset) * d + f);
				const r = Math.max(1, Math.round((3 - j) * a));
				ctx.fillRect(x - width + 1, y - r, width * 2 - 1, r * 2 + 1);
			}
		}
		ctx.restore();
	}
}
