// Measure actual draws in Chromium. Leave the page's clock, RAF and saves alone.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { buildMissing, openRack, wire } from './construction.mjs';

const campaign = ['.field canvas', '.brief canvas'];
const workshop = ['.layer canvas'];

async function sample(page, layers, duration, paused = false) {
	const result = await page.evaluate(async ({ layers, duration }) => {
		const tick = () => new Promise(requestAnimationFrame);
		const start = await tick();
		// One full surface clear begins each paint. The workshop presents its
		// raster through WebGL on supported devices and falls back to Canvas 2D.
		const probes = layers.map((selector) => {
			const canvas = document.querySelector(selector);
			const ctx = canvas.getContext('2d') || canvas.getContext('webgl2') || canvas.getContext('webgl');
			const method = ctx.clearRect ? 'clearRect' : 'clear';
			const original = ctx[method];
			const frames = [];
			ctx[method] = function (...args) {
				frames.push(document.timeline.currentTime);
				return original.apply(this, args);
			};
			return { frames, restore: () => delete ctx[method] };
		});
		let end = start;
		let refreshes = 0;
		const clock = document.querySelector('input[aria-label="Replay"]');
		const ticks = [];
		let last = clock?.valueAsNumber;
		while (end - start < duration) {
			end = await tick();
			refreshes++;
			if (clock && last !== clock.valueAsNumber) {
				last = clock.valueAsNumber;
				ticks.push(end);
			}
		}
		for (const probe of probes) probe.restore();
		return { elapsed: end - start, refreshes, paints: probes.map((p) => p.frames), ticks };
	}, { layers, duration });
	const { paints: [floor, inspector], elapsed, refreshes } = result;
	if (inspector) {
		assert.deepEqual(inspector, floor, 'packet and floor painted on different frames');
		assert.deepEqual(result.ticks, floor, 'replay clock and floor advanced on different frames');
	}
	if (paused) {
		assert.equal(floor.length, 0, 'paused floor is still repainting');
		return;
	}
	const fps = (1000 * floor.length) / elapsed;
	const hz = (1000 * refreshes) / elapsed;
	const gaps = floor.slice(1).map((at, i) => at - floor[i]).sort((a, b) => a - b);
	const p95 = gaps[Math.floor(gaps.length * 0.95)];
	console.log(
		`  ${floor.length} paints / ${refreshes} refreshes · ${fps.toFixed(1)} fps at ${hz.toFixed(1)} Hz · p95 gap ${p95?.toFixed(1)} ms`,
	);
	assert(hz >= 29, 'host refresh below 29 Hz, cannot measure the requested cadence');
	assert(fps >= 27 && fps <= 31.5, 'expected sustained 30 fps');
	assert(p95 < 52, 'uneven spacing between paints');
	assert.equal(new Set(floor).size, floor.length, 'painted the same frame twice');
	return elapsed;
}

// The opening trip uses 80 screen ms per simulated millisecond.
async function position(page) {
	return page.getByRole('slider', { name: 'Replay' }).evaluate((s) => s.valueAsNumber);
}
async function pixels(page) {
	return page.locator(campaign[0]).evaluate((c) => {
		const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
		let hash = 0;
		for (const pixel of new Uint32Array(data.buffer)) hash = Math.imul(hash ^ pixel, 16777619);
		return hash;
	});
}

async function check(page, touch) {
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.stack));
	page.setDefaultTimeout(6000);
	await page.routeWebSocket('**/*', () => {});
	const press = (target) => touch ? target.tap() : target.click();
	const action = (name) => press(page.getByRole('button', { name, exact: true }));
	const pick = (selector) => press(page.locator(selector));
	const wall = () => page.evaluate(() => performance.now());
	console.log(touch ? 'Phone 390×844 DPR 2.625' : 'Desktop 1360×810 DPR 1.25');
	console.log(' Campaign · Store and Clone · 1×');
	await page.goto(site + '/campaign?chapter=first-server&goal=1', { waitUntil: 'networkidle' });
	await buildMissing(page, press);
	await wire(page, 0, 1, press);
	await wire(page, 1, 2, press);
	await openRack(page, 1, press);
	for (const [i, part] of ['Store', 'Clone'].entries()) {
		await action(part);
		await pick(`[data-module-slot="${i + 2}"]`);
	}
	await action('Enlarge packet');
	await page.locator('.brief canvas').waitFor();
	assert.equal(await page.getByRole('button', { name: 'Speed', exact: true }).innerText(), '1×');
	let previous = await position(page);
	let snapshot = await pixels(page);
	for (const label of ['▶ Run', 'Resume']) {
		const start = await wall();
		await action(label);
		const duration = await sample(page, campaign, 1450);
		await action('Pause');
		const total = (await wall()) - start;
		const at = await position(page);
		const played = (at - previous) * 80;
		console.log(`  ${at.toFixed(2)} ms · ${played.toFixed(0)} ms of 1× replay`);
		assert(played >= duration - 80 && played <= total + 80, 'replay drift or pause time counted');
		const current = await pixels(page);
		assert.notEqual(current, snapshot, 'redrew an unmoving floor');
		await sample(page, campaign, 420, true);
		assert.equal(await position(page), at, 'playhead advanced on pause');
		assert.equal(await pixels(page), current, 'floor changed on pause');
		previous = at;
		snapshot = current;
	}
	await action('Finish');
	await page.locator('.result.passed').waitFor();

	console.log(' Workshop · Dispatch desk · 1×');
	await page.goto(site + '/workshops/new-grad/dispatch', { waitUntil: 'networkidle' });
	await action('Skip story');
	await page.locator('.layer canvas').waitFor();
	await sample(page, workshop, 1450);
	await action('Pause simulation');
	await page.waitForTimeout(200); // let the paused UI settle
	await sample(page, workshop, 420, true);
	await action('Simulate');
	await sample(page, workshop, 1450);
	assert.deepEqual(errors, []);
}

const browser = await chromium.launch();
try {
	for (const phone of process.argv.includes('--desktop') ? [false] : [false, true]) {
		const page = await browser.newPage({
			viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 810 },
			deviceScaleFactor: phone ? 2.625 : 1.25,
			hasTouch: phone,
		});
		await check(page, phone);
		await page.close();
	}
} finally {
	await browser.close();
}
