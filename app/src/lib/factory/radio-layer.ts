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
}

// Each floor reuses one entry per receiver. Project at the final raster size
// so even a distant dish on the title screen has an unbroken pixel path.
export class RadioLayer {
	private readonly beams: Beam[] = [];
	private count = 0;

	begin() {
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
	) {
		const color = down ? '#f79283' : selected ? '#a4f5ff' : '#79c9e5';
		const i = this.count++;
		const beam = this.beams[i];
		if (!beam) {
			this.beams.push({ x, y, endX, endY, color, down, pulse, ack });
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
			pixelLine(ctx, b.x * a + e, b.y * d + f, b.endX * a + e, b.endY * d + f, width, b.down ? width * 3 : 0);
		}
		// Paint all moving highlights last, including where links cross.
		for (let i = 0; i < this.count; i++) {
			const b = this.beams[i];
			if (b.down || b.pulse < 0 || b.pulse >= 1) continue;
			ctx.fillStyle = b.ack ? '#bbffcf' : '#efffff';
			for (let j = 0; j < 3; j++) {
				const t = b.ack ? 1 - b.pulse + j * 0.07 : b.pulse - j * 0.07;
				if (t < 0 || t > 1) continue;
				const x = Math.round((b.x + (b.endX - b.x) * t) * a + e);
				const y = Math.round((b.y + (b.endY - b.y) * t) * d + f);
				const r = Math.max(1, Math.round((3 - j) * a));
				ctx.fillRect(x - width + 1, y - r, width * 2 - 1, r * 2 + 1);
			}
		}
		ctx.restore();
	}
}
