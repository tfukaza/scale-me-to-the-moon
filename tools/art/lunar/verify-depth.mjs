// Render the same registered world in both submission orders. These close
// neighbors deliberately exercise a tighter seam than the construction aisle.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	await page.goto(site + '/campaign?chapter=render-farm&goal=2&extra=1', { waitUntil: 'networkidle' });
	const results = await page.evaluate(async () => {
		const src = '/src/lib/pallet/works/';
		const { extras } = await import(src + 'catalog.ts');
		const { Playback } = await import(src + 'playback.ts');
		const { board } = await import(src + '../scene.ts');
		const { printFloor, worksArt } = await import(src + 'floor.ts');
		const { WorkshopCamera } = await import(src + 'workshop-camera.ts');
		const job = [...extras.values()].find((s) => s.key === 'kits/render-farm/2/extra');
		const art = await worksArt();
		const host = { pad: 0, u: 0, v: 0, z: 0, tiles: 4 };
		const broker = { pad: 1, u: 6, v: 4, z: 0, tiles: 3 };
		const task = { pad: 2, u: 3, v: -3, z: 0, tiles: 2 };
		const b = board(960, 680), camera = new WorkshopCamera(b, 0.8);
		const play = new Playback(job, [1, 2, 0, 0, 0]);
		function render(parts, hidden = -1) {
			const canvas = document.createElement('canvas');
			const scene = camera.register(parts);
			const layout = scene.positions.map((p, i) => i === hidden ? null : p);
			const draw = printFloor(canvas, b, scene, art, play, undefined, { layout });
			return (at) => {
				play.seek(at);
				draw(at, false);
				const pixels = canvas.getContext('2d').getImageData(0, 0, b.w, b.h);
				return new Uint32Array(pixels.data.buffer);
			};
		}
		const matches = (a, b) => a.every((color, i) => color === b[i]);
		const cases = [];
		for (const delta of [0, 0.5, -0.5]) {
			// At equal depth the two tips meet. Step one axis inward to put
			// the task in front. Stepping the other puts the host in front.
			const parts = [host, broker, {
				...task, u: task.u + Math.min(0, delta), v: task.v + Math.max(0, delta),
			}];
			const forward = render(parts);
			const reversed = render([...parts].reverse());
			const first = forward(300);
			const identical = [300, 499, 500, 510, 0, 300].every((ms) => matches(forward(ms), reversed(ms)));
			// Both opaque housings cover this pixel at either half-step.
			// Isolate each to verify which surface wins, independent of palette.
			const index = 330 * b.w + 568;
			const workerInk = render(parts, host.pad)(300)[index];
			const hostInk = render(parts, task.pad)(300)[index];
			const front = workerInk !== hostInk && first[index] === (delta > 0 ? workerInk : hostInk);
			cases.push({ delta, identical, front, rewind: matches(first, forward(300)) });
		}
		return { cases, checks: play.receipt.checks.map((c) => c.value) };
	});
	assert.deepEqual(results.checks, [4, 4, 24]);
	for (const sample of results.cases) {
		if (sample.delta) assert(sample.front, 'Wrong surface at (568, 330) for ' + sample.delta);
		assert(sample.identical, 'Reversing submissions changed the scene at ' + sample.delta);
		assert(sample.rewind, 'Rewinding changed a frame at ' + sample.delta);
	}
	console.log('Equal depth and both half-tile offsets matched across six seeks, including a rewind.');
} finally {
	await browser.close();
}
