import { podPlatform } from './pod-platform';
import { elapsedFrames } from '../ui/animation-frames';
import { liftFrames, machineColumn } from './machine-cycle';
import { curbSockets, slab } from './yard-slab';
import { curbRise } from './yard-paint';
import { liftSheet } from './floor-sprite';
import type { LinkMotion } from './link-motion';
import { RadioLayer } from './radio-layer';
import { lifeUrl, paintLife } from './life';
import { decodeArt, type FloorNode } from './floor-renderer';
import { machineSprite } from './machine-sprites';
import {
	markings,
	mast,
	receiver,
	screen,
	slotBrackets,
	standbyHatching,
	type Sprites,
} from './infrastructure-art';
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
	const [web, render, lifts] = await Promise.all([load('nodejs'), load('ffmpeg'), decodeArt(liftSheet)]);
	return { web, render, lifts };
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
		const { x, y, introAt } = nodes.find((n) => n.id === name)!;
		const rect = { x: 0, y: 0, width, height };
		const paint = document.createElement('canvas');
		paint.width = (width + height) * 24;
		const half = (width + height) * 7;
		paint.height = half * 2 + curbRise;
		const brush = paint.getContext('2d')!;
		const start = screen(width / 2, height / 2);
		brush.translate(paint.width / 2 - start.x, half - start.y);
		const far = screen(0, 0);
		slab(brush, sprites.concrete, rect, far.x, far.y + curbRise);
		markings(brush, sprites.paint, { x: 0, y: 0, width, height, id: 'H' + (i + 1), purchase });
		const point = (a: number, b: number) => {
			const p = screen(a, b);
			return { x: x + p.x - start.x, y: y + p.y - start.y - curbRise };
		};
		const slot = (a: number, b: number) => {
			slotBrackets(brush, sprites.paint, a, b);
			return point(a, b);
		};
		const u = width / 4,
			v = height / 4;
		return {
			x: x - paint.width / 2,
			y: y - half - curbRise,
			far: { x: x + far.x - start.x, y: y - half },
			rect,
			layAt: introAt! - 730 + i * 120,
			center: { x, y: y - curbRise },
			paint,
			dish: point(0.15, height - 0.15),
			slots: [slot(u, 3 * v), slot(3 * u, v), slot(3 * u, 3 * v), slot(u, v)],
		};
	});
	const radio = new RadioLayer();
	// Both passes read the same instant, including the intro and loop seam.
	let age = 0,
		t = 0,
		index = 0;
	let frame = demo.yard[0],
		next = demo.yard[1];
	function draw(ctx: CanvasRenderingContext2D, elapsed: number, still: boolean, links: LinkMotion) {
		age = still ? 0 : elapsed - titleIntro;
		t = age < 0 ? age : age % titlePeriod;
		index = Math.max(0, Math.floor(t / titleStep));
		frame = demo.yard[index];
		next = demo.yard[(index + 1) % demo.yard.length];
		// Paint belongs to the deck for the entire loop, including before
		// the first lease and after the last Pod has drained.
		for (const bay of bays) {
			const laid = still ? 1 : clamp((elapsed - bay.layAt) / 430);
			if (laid === 1) ctx.drawImage(bay.paint, bay.x, bay.y);
			else if (laid) slab(ctx, sprites.concrete, bay.rect, bay.far.x, bay.far.y, laid);
		}
		curbSockets(ctx, sprites.yard, links);
		for (let i = 0; i < bays.length; i++) {
			const bay = bays[i];
			const host = frame[i];
			if (!host) {
				if (still || elapsed >= bay.layAt + 430) standbyHatching(ctx, sprites.paint, bay.center.x, bay.center.y, 3);
				continue;
			}
			const alpha =
				i < 2 ? 1 : clamp((t - host.joined) / 200) * (next[i] ? 1 : clamp(((index + 1) * titleStep - t) / 200));
			ctx.globalAlpha = alpha;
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
					top = p.y - 103;
				podPlatform(ctx, p.x, p.y, 136, step);
				if (step >= 0) paintLife(ctx, film, step, left, top);
				else {
					const working = pod.phase === 'ready' && t >= 0;
					if (working && !still && pod.workload === 'web') {
						const head = elapsedFrames(elapsed) % liftFrames;
						ctx.drawImage(pods.lifts, 0, 8 * 132, 136, 132, left, top, 136, 132);
						ctx.drawImage(pods.lifts, (head % 6) * 136, Math.floor(head / 6) * 132, 136, 132, left, top, 136, 132);
					} else {
						const pose = still ? 0 : machineColumn(elapsed, working);
						ctx.drawImage(run, pose * 136, working ? 132 : 0, 136, 132, left, top, 136, 132);
					}
				}
				if (step < 0) {
					ctx.fillStyle = pod.phase === 'ready' ? '#79cf9a' : pod.phase === 'starting' ? '#f5b860' : '#ed7856';
					ctx.fillRect(p.x - 3, p.y + 2, 6, 2);
				}
			}
			ctx.globalAlpha = 1;
		}
	}
	// The control tower, receivers and beams sit above the regular machines.
	function signals(ctx: CanvasRenderingContext2D, elapsed: number, still: boolean) {
		radio.begin(still ? undefined : elapsed);
		const built = clamp((age + 900) / 300);
		if (built) mast(ctx, sprites, tower, elapsed, still, built);
		for (let i = 0; i < frame.length; i++) {
			if (!still && elapsed < bays[i].layAt + 430) continue;
			const { ack, signalAt, joined } = frame[i];
			const turn = joined < 0 ? age - joined : t - joined;
			const pulse = Math.min(t - signalAt, turn - 450);
			if (!next[i]) ctx.globalAlpha = clamp(((index + 1) * titleStep - t) / 200);
			receiver(
				ctx,
				radio,
				sprites,
				bays[i].dish,
				built ? tower : undefined,
				still,
				clamp(turn / 450),
				pulse,
				ack,
				false,
				false,
				turn >= 0,
				mountRise + 65 + curbRise,
				still ? 1 : Math.ceil(16 * Math.min(clamp(turn / 400), ctx.globalAlpha)) / 16,
			);
			ctx.globalAlpha = 1;
		}
		radio.paint(ctx);
	}
	return { draw, signals };
}
