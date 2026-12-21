import { assemble } from './assembly.js';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { iron, dark, pewter, nickel } from './mechanics.js';

const paint = {
	celery: 0x709b48,
	ffmpeg: 0x458958,
	dynamodb: 0x316791,
	blender: 0xb96133,
	redis: 0x98443e,
	mysql: 0x387687,
	nginx: 0x3c8664,
	frr: 0x486e96,
};

// Service drawers share the head's footprint. Each floor has an inset grille,
// latch and continuous coolant risers, with visible joints at the collars.
function floor(m, art, y, rise) {
	const color = paint[art];
	m.plate(67, y, dark, rise);
	m.plate(66, y + 1, iron, rise - 1.5);
	m.plate(66, y + rise - 1.5, pewter, 1);
	for (const right of [true, false]) {
		const panel = (u, v, b, w, d, h, c) =>
			m.block(right ? v : u, right ? u : v, y + b, right ? d : w, right ? w : d, h, c);
		panel(0, 33, 2, 52, 1, rise - 5, color);
		panel(-7, 33.6, 4, 31, 0.8, rise - 9, dark);
		for (let u = -20; u <= 6; u += 3) panel(u, 34, 4, 1, 0.6, rise - 9, pewter);
		panel(17, 34, 6, 9, 1.2, 2, nickel);
		for (const u of [-27, 27]) {
			const x = right ? 32 : u,
				z = right ? u : 32;
			m.post(x, z, y, 1.6, rise, pewter);
			m.post(x, z, y + 1, 2.1, 1.4, nickel);
		}
	}
}

// An overloaded machine shudders through these six offsets in a loop, easing from each to the next.
const shudder = [0.75, -1, 0.45, -0.85, 1, -0.5];

/**
 * One pose of a machine. `index` counts through three loops of `frames` poses: at rest, at work and overloaded.
 * The floor shows a pose of a loop each frame of its 30 fps clock, so the machine sheets bake 16 to a loop.
 */
export async function release({ family, art, index, frames = 6, tier, pitch, width, height, ox, oy, scale, stepIndex }) {
	const model = (await import('./' + family + '.js'))[family];
	const frame = index % frames;
	const state = ['idle', 'work', 'overload'][Math.floor(index / frames)];
	const phase = frame / frames;
	const wave = (1 - Math.cos(phase * Math.PI * 2)) / 2;
	const beat = phase * shudder.length, from = Math.floor(beat);
	const motion = {
		frame,
		phase,
		state,
		stroke: state === 'idle' ? 0 : wave,
		idle: state === 'idle' ? wave : 0,
		shake: state === 'overload' ? shudder[from] + (shudder[(from + 1) % shudder.length] - shudder[from]) * (beat - from) : 0,
	};
	return releaseFrame(
		(m, count, move, scene) => {
			const first = count();
			const [x, z, y] = model(m, art, motion, tier);
			const step = pitch / Math.sqrt(1 - (14 / 24) ** 2);
			const extra = paint[art] ? (tier - 1) * step : 0;
			if (extra) {
				move(first, extra);
				for (let i = 1; i < tier; i++) floor(m, art, 6 + (i - 1) * step, step);
			}
			if (stepIndex !== undefined) assemble(scene, first, m, art, stepIndex);
			return projectPoint(x, z, y + extra);
		},
		width,
		height,
		ox,
		oy,
		scale,
	);
}

// A separate solid layer lets every Celery press reuse the entire elevator film.
export function drawers(tier) {
	const step = 13 / Math.sqrt(1 - (14 / 24) ** 2);
	return releaseFrame(
		(m) => {
			for (let i = 0; i < tier - 1; i++) floor(m, 'celery', 6 + i * step, step);
		},
		136,
		132,
		68,
		100,
		6,
	);
}
