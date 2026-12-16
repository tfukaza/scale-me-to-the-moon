// Pixel-for-pixel desktop comparison using the same glass, pulse, severed
// tips and loss burst as the floor. The down-right segment is in front.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	await page.goto(site + '/workshops/eclipse-relay', { waitUntil: 'networkidle' });
	const result = await page.evaluate(async () => {
		const { ethernetArt } = await import('/src/lib/factory/ethernet-jack.ts');
		const { fiber } = await import('/src/lib/pallet/fiber.ts');
		const { crossingDepth } = await import('/src/lib/pallet/works/fiber-depth.ts');
		const { paintPacketBurst } = await import('/src/lib/pallet/works/packet-burst.ts');
		const all = {};
		await Promise.all(ethernetArt.map(async url => {
			const image = new Image();
			image.src = url;
			await image.decode();
			all[url] = image;
		}));
		const art = document.createElement('canvas');
		art.width = 160;
		art.height = 120;
		const c = art.getContext('2d', { willReadFrequently: true });
		c.imageSmoothingEnabled = false;
		const paths = [
			[{ x: 32, y: 32 }, { x: 128, y: 88 }],
			[{ x: 32, y: 88 }, { x: 128, y: 32 }],
		];
		const cables = paths.map((path, i) => fiber(c, all, i ? '#bda89e' : '#5ce3bb', path));
		const painters = cables.map(line => line.switchable());
		const read = () => new Uint32Array(c.getImageData(0, 0, art.width, art.height).data.buffer);
		function scene(future, order) {
			const dynamic = new Map(), fixed = new Map();
			for (const i of order) {
				if (future.includes(i)) dynamic.set(i, painters[i]);
				else fixed.set(i, pen => cables[i].install(pen));
			}
			const depth = crossingDepth(paths, [0, 1], fixed, dynamic, art.width, art.height);
			return (cut = -1, pulse = -1, burst = -1) => {
				c.clearRect(0, 0, art.width, art.height);
				const broken = id => cut === id;
				for (const [i, draw] of fixed) {
					const behind = depth.clip(c, i);
					draw(c);
					if (behind) c.restore();
				}
				for (const [i, draw] of dynamic) {
					const behind = depth.clip(c, i, broken);
					draw(c, broken(i));
					if (behind) c.restore();
				}
				if (pulse >= 0) {
					const behind = depth.clip(c, pulse, broken);
					cables[pulse].pulse(c, 2);
					if (behind) c.restore();
				}
				if (burst >= 0) {
					const behind = depth.clip(c, burst, broken);
					const p = cables[burst].impact(false);
					paintPacketBurst(c, p.x, p.y, 80, false);
					if (behind) c.restore();
				}
				return read();
			};
		}
		// Paint each strand in isolation or in the known rear-to-front
		// order. This reference never uses a crossing mask.
		function reference(order, cut = -1) {
			c.clearRect(0, 0, art.width, art.height);
			for (const i of order) {
				if (i === cut) painters[i](c, true);
				else cables[i].install(c);
			}
			return read();
		}
		const diff = (a, b, mask) => a.reduce((sum, v, i) => sum + Number(v !== b[i] && (!mask || !!mask[i])), 0);
		const base = reference([1, 0]);
		const front = reference([0]);
		const intact = [], cuts = [];
		for (const order of [[0, 1], [1, 0]]) {
			for (const future of [[], [0], [1], [0, 1]]) {
				const draw = scene(future, order);
				intact.push(diff(base, draw()));
				for (const i of future) cuts.push(diff(reference([1, 0], i), draw(i)));
				intact.push(diff(base, draw())); // rewind
			}
		}
		const draw = scene([0, 1], [0, 1]);
		return {
			intact: Math.max(...intact), cuts: Math.max(...cuts),
			frontPulse: diff(base, draw(-1, 0), front),
			rearPulse: diff(base, draw(-1, 1)), pulseOverlap: diff(base, draw(-1, 1), front),
			frontBurst: diff(draw(0), draw(0, -1, 0)),
			rearBurst: diff(draw(1), draw(1, -1, 1)), burstOverlap: diff(draw(1), draw(1, -1, 1), front),
		};
	});
	console.log(result);
	for (const key of ['intact', 'cuts', 'pulseOverlap', 'burstOverlap']) assert.equal(result[key], 0, key);
	for (const key of ['frontPulse', 'rearPulse', 'frontBurst', 'rearBurst']) assert.ok(result[key] > 0, key);
} finally {
	await browser.close();
}
