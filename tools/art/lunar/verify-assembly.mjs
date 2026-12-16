// Check visible motion, not RAF callbacks or atlas indices. The first rocket
// with a nozzle key reaches the engine press at 44 ms and leaves at 68 ms.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';

const start = 44;
const handoff = 56;
const finish = 68;

function sample() {
	const canvas = document.querySelector('.field canvas');
	const pad = document.querySelector('[data-pad="1"]').getBoundingClientRect();
	const rect = canvas.getBoundingClientRect();
	const unit = rect.width / canvas.width;
	const x = Math.round((pad.left + pad.width / 2 - rect.left) / unit);
	// Native art pixels from the nameplate to the bed. Exclude the lamps,
	// passing cable lights, running clock and surrounding machinery.
	const bed = Math.round((pad.top - rect.top) / unit) - 94;
	const crop = canvas.getContext('2d').getImageData(x - 24, bed - 52, 48, 56);
	return {
		at: document.querySelector('input[aria-label="Replay"]').valueAsNumber,
		pixels: Array.from(new Uint32Array(crop.data.buffer)),
	};
}

// One moving edge should displace more than a handful of native pixels.
// Ignore small changes in the dither or the lighting on a stationary part.
function displaced(a, b) {
	let count = 0;
	for (let i = 0; i < a.length; i++) {
		if (a[i] === b[i]) continue;
		for (const shift of [0, 8, 16]) {
			if (Math.abs(((a[i] >> shift) & 255) - ((b[i] >> shift) & 255)) < 24) continue;
			count++;
			break;
		}
	}
	return count;
}

async function play(browser, reducedMotion) {
	const page = await browser.newPage({
		viewport: { width: 1440, height: 900 },
		deviceScaleFactor: 3,
		reducedMotion,
	});
	const errors = [];
	page.on('pageerror', (err) => errors.push(err.message));
	page.setDefaultTimeout(6000);
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.goto(site + '/campaign?chapter=product-catalog&goal=2&extra=1', { waitUntil: 'networkidle' });
	await page.locator('[data-switch="1"]').click();
	const button = (name) => page.getByRole('button', { name, exact: true });
	const click = (name) => button(name).evaluate((b) => b.click());
	assert.equal(await button('Speed').innerText(), '1×');
	await pauseForCapture(page);
	await click('▶ Run');
	const frames = [];
	let paused = false;
	for (let f = 0; f < fps * 6; f++) {
		await page.clock.runFor(frameStep(f));
		const frame = await page.evaluate(sample);
		if (frame.at < start) continue;
		if (frame.at >= finish) break;
		frames.push(frame);
		if (!paused && frame.at >= 50) {
			await click('Pause');
			const stopped = await page.evaluate(sample);
			await page.clock.runFor(1000);
			const held = await page.evaluate(sample);
			assert.equal(held.at, stopped.at, 'playhead advanced while paused');
			assert.equal(displaced(held.pixels, stopped.pixels), 0, 'press moved while paused');
			await click('Resume');
			paused = true;
		}
	}
	await click('Finish');
	assert.equal(await page.locator('.result.passed').count(), 1);
	assert.deepEqual(errors, []);
	await page.close();
	assert(paused && frames.at(-1).at > finish - 1, 'did not complete the two strokes');
	const expected = ((finish - start) * 80 * fps) / 1000;
	assert(Math.abs(frames.length - expected) <= 2, 'expected 1× at 80 screen ms per simulated ms');
	const changes = [0, 0];
	let longest = 1;
	let held = 1;
	let frozenAt = frames[0].at;
	for (let i = 1; i < frames.length; i++) {
		const a = frames[i - 1];
		const b = frames[i];
		if (displaced(a.pixels, b.pixels) >= 12) {
			changes[b.at < handoff ? 0 : 1]++;
			held = 1;
		} else if (++held > longest) {
			longest = held;
			frozenAt = frames[i + 1 - held].at;
		}
	}
	console.log(
		`${reducedMotion} · ${frames.length} frames · engine ${changes[0]} + rocket ${changes[1]} changes` +
			` · longest hold ${longest} frames at ${frozenAt.toFixed(2)} ms`,
	);
	return { changes, longest };
}

const browser = await chromium.launch();
try {
	const full = await play(browser, 'no-preference');
	const reduced = await play(browser, 'reduce');
	assert.deepEqual(reduced.changes, [0, 1], 'expected one still pose for each reduced-motion stroke');
	assert(full.changes[0] + full.changes[1] >= 40, 'too few visible press movements');
	assert(full.longest <= 3, 'press frozen for more than three output frames');
} finally {
	await browser.close();
}
