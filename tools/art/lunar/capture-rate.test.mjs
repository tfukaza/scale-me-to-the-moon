import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { fps, frameAt, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';

test('whole-millisecond capture steps stay on the game clock over a full hour', () => {
	let elapsed = 0;
	for (let i = 0; i < 3600 * fps; i++) {
		const step = frameStep(i);
		assert(Number.isInteger(step) && step > 0);
		elapsed += step;
		assert(Math.abs(elapsed - ((i + 1) * 1000) / fps) <= 0.5);
	}
	assert.equal(elapsed, 3600000);
});

test('hold, hover, handoff and close-up cues land on the nearest captured frame', () => {
	for (const ms of [300, 380, 480, 560, 880, 1150, 1440, 1520, 1840, 2000, 2520, 3200, 4500, 15560]) {
		const frame = frameAt(ms);
		assert(Number.isInteger(frame));
		assert(Math.abs(frame * 1000 - ms * fps) <= 500);
	}
});

test('each screenshot sees a new browser refresh in the right slot, even after a cut', async (t) => {
	const browser = await chromium.launch();
	t.after(() => browser.close());
	const page = await browser.newPage();
	await installCaptureClock(page);
	await page.evaluate(() => {
		requestAnimationFrame(function paint(now) {
			window.latest = now;
			requestAnimationFrame(paint);
		});
	});
	await pauseForCapture(page);
	const slot = async () => Math.floor(((await page.evaluate(() => window.latest)) * fps) / 1000);
	let expected = await slot();
	for (const skip of [0, 4500, 14000]) {
		if (skip) await page.clock.runFor(skip);
		expected += frameAt(skip);
		for (let i = 0; i < fps; i++) {
			await page.clock.runFor(frameStep(i));
			assert.equal(await slot(), ++expected);
		}
	}
});
