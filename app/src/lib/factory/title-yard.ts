import { machine, markings, mast, receiver, screen, type Sprites } from './infrastructure-art';
import type { FloorNode } from './floor-renderer';
import { mountRise } from './floor-exhaust';
import { titleIntro, titlePeriod, titleStep, type titleDemo } from './title-demo';

const hosts = ['server', 'cloud', 'burst'] as const;
const contracts = ['owned', 'reserved', 'spot'] as const;
const start = screen(1.5, 1.5);
const clamp = (t: number) => Math.max(0, Math.min(1, t));

// Cache the paint in native deck pixels. The four possible Pod positions
// are fixed to the host, so they stay put even as the busy slots change.
export function titleYard(nodes: FloorNode[], demo: ReturnType<typeof titleDemo>, sprites: Sprites) {
	const service = nodes.find((n) => n.id === 'service')!;
	const tower = { x: service.x + 6, y: service.y - mountRise - 65 };
	const bays = hosts.map((name, i) => {
		const { x, y } = nodes.find((n) => n.id === name)!;
		const paint = document.createElement('canvas');
		paint.width = 160;
		paint.height = 100;
		const brush = paint.getContext('2d')!;
		brush.translate(80 - start.x, 50 - start.y);
		markings(brush, { x: 0, y: 0, width: 3, height: 3, id: 'H' + (i + 1), purchase: contracts[i] });
		return {
			x,
			y,
			paint,
			dish: { x: x - 54, y },
			slots: [
				{ x: x - 19, y: y - 1 },
				{ x: x + 24, y: y + 1 },
				{ x, y: y + 22 },
				{ x, y: y - 19 },
			],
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
			ctx.drawImage(bay.paint, bay.x - 80, bay.y - 50);
			for (const { pod, birth, death, slot } of host.current) {
				const since = still || (birth < 0 && age >= 0) ? Infinity : t - birth;
				if (since < 0 || t >= death + 350) continue;
				const step =
					t >= death ? 12 + Math.floor(((t - death) * 9) / 350) : since < 500 ? Math.floor((since * 12) / 500) : -1;
				const p = bay.slots[slot];
				const pose = pod.phase === 'ready' && !still && t >= 0 ? 1 + (Math.floor(t / 210) % 2) : 0;
				machine(ctx, sprites, pod.workload === 'web' ? 0 : 1, p, pod.workload === 'web' ? 48 : 72, pose, step);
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
