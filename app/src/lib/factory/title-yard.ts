import { lifeUrl, paintLife } from './life';
import { decodeArt } from './floor-renderer';
import { machineSprite } from './machine-sprites';
import { markings, mast, receiver, screen, slotBrackets, type Sprites } from './infrastructure-art';
import type { FloorNode } from './floor-renderer';
import { mountRise } from './floor-exhaust';
import { titleIntro, titlePeriod, titleStep, type titleDemo } from './title-demo';

export const titleBays = [
	{ name: 'server', width: 7, height: 5, purchase: 'owned' },
	{ name: 'cloud', width: 5, height: 7, purchase: 'reserved' },
	{ name: 'burst', width: 5, height: 5, purchase: 'spot' },
] as const;
const clamp = (t: number) => Math.max(0, Math.min(1, t));

// The menu has two-by-two equipment slots, large enough for the native
// single-tier mechanisms and their assembly films without foundations.
export async function titlePods() {
	async function load(art: 'nodejs' | 'ffmpeg') {
		const body = machineSprite('app', 1, art);
		const [film, run] = await Promise.all([decodeArt(lifeUrl(body.model)), decodeArt(body.motionUrl)]);
		return { film, run };
	}
	const [web, render] = await Promise.all([load('nodejs'), load('ffmpeg')]);
	return { web, render };
}

// Cache the paint in native deck pixels. The four possible Pod positions
// are fixed to the host, so they stay put even as the busy slots change.
export function titleYard(
	nodes: FloorNode[],
	demo: ReturnType<typeof titleDemo>,
	sprites: Sprites,
	pods: Awaited<ReturnType<typeof titlePods>>,
) {
	const service = nodes.find((n) => n.id === 'service')!;
	const tower = { x: service.x + 6, y: service.y - mountRise - 65 };
	const bays = titleBays.map(({ name, width, height, purchase }, i) => {
		const { x, y } = nodes.find((n) => n.id === name)!;
		const paint = document.createElement('canvas');
		paint.width = (width + height) * 24;
		paint.height = (width + height) * 14;
		const brush = paint.getContext('2d')!;
		const start = screen(width / 2, height / 2);
		brush.translate(paint.width / 2 - start.x, paint.height / 2 - start.y);
		markings(brush, sprites.paint, { x: 0, y: 0, width, height, id: 'H' + (i + 1), purchase });
		const point = (a: number, b: number) => {
			const p = screen(a, b);
			return { x: x + p.x - start.x, y: y + p.y - start.y };
		};
		const slot = (a: number, b: number) => {
			slotBrackets(brush, sprites.paint, a, b);
			return point(a, b);
		};
		const u = width / 4,
			v = height / 4;
		return {
			x: x - paint.width / 2,
			y: y - paint.height / 2,
			paint,
			dish: point(0.15, height - 0.15),
			slots: [slot(u, 3 * v), slot(3 * u, v), slot(3 * u, 3 * v), slot(u, v)],
		};
	});
	return function draw(ctx: CanvasRenderingContext2D, elapsed: number, still: boolean) {
		const age = still ? 0 : elapsed - titleIntro;
		const t = age < 0 ? age : age % titlePeriod;
		const index = Math.max(0, Math.floor(t / titleStep));
		const frame = demo.yard[index];
		const next = demo.yard[(index + 1) % demo.yard.length];
		for (let i = 0; i < frame.length; i++) {
			const bay = bays[i];
			const host = frame[i];
			const alpha =
				i < 2 ? 1 : clamp((t - host.joined) / 200) * (next[i] ? 1 : clamp(((index + 1) * titleStep - t) / 200));
			ctx.globalAlpha = alpha;
			ctx.drawImage(bay.paint, bay.x, bay.y);
			for (const { pod, birth, death, slot } of host.current) {
				const since = still || (birth < 0 && age >= 0) ? Infinity : t - birth;
				if (since < 0 || t >= death + 350) continue;
				const step =
					t >= death
						? 12 + Math.floor(((t - death) * 9) / 350)
						: since < 500
							? Math.floor((since * 12) / 500)
							: -1;
				const p = bay.slots[slot];
				const { film, run } = pods[pod.workload];
				const left = p.x - 68,
					top = p.y - 100;
				if (step >= 0) paintLife(ctx, film, step, left, top);
				else {
					const working = pod.phase === 'ready' && t >= 0;
					const pose = still ? 0 : Math.floor(elapsed / (working ? 130 : 390)) % 6;
					ctx.drawImage(run, pose * 136, working ? 132 : 0, 136, 132, left, top, 136, 132);
				}
				if (step < 0) {
					ctx.fillStyle = pod.phase === 'ready' ? '#79cf9a' : pod.phase === 'starting' ? '#f5b860' : '#ed7856';
					ctx.fillRect(p.x - 3, p.y + 2, 6, 2);
				}
			}
			ctx.globalAlpha = 1;
		}
		const built = clamp((age + 900) / 300);
		if (built) mast(ctx, sprites, tower, elapsed, still, built);
		for (let i = 0; i < frame.length; i++) {
			const { ack, signalAt, joined } = frame[i];
			const turn = joined < 0 ? age - joined : t - joined;
			const pulse = Math.min(t - signalAt, turn - 450);
			if (!next[i]) ctx.globalAlpha = clamp(((index + 1) * titleStep - t) / 200);
			receiver(
				ctx,
				sprites,
				bays[i].dish,
				built ? tower : undefined,
				elapsed,
				still,
				clamp(turn / 450),
				pulse,
				ack,
				false,
				false,
				turn >= 0,
				mountRise + 65,
			);
			ctx.globalAlpha = 1;
		}
	};
}
