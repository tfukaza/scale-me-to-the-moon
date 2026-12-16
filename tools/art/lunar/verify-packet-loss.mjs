// Compare the moving Store outlet with the same stopped interlock after
// Finish. A red latch alone must not count as a burst of lost cargo.
import assert from 'node:assert/strict';
import { buildMissing, wire, openRack } from './construction.mjs';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';

function sample() {
	const canvas = document.querySelector('.field canvas');
	const floor = canvas.getBoundingClientRect();
	const host = document.querySelector('[data-module-pad="1"]').closest('.host').getBoundingClientRect();
	const x = Math.round(((host.left - floor.left) * canvas.width) / floor.width);
	const y = Math.round(((host.top - floor.top) * canvas.height) / floor.height);
	const pen = canvas.getContext('2d');
	// Native art pixels, centered on the two rollers. Include the floor
	// just below the jack, clear of the reply printer.
	const patch = (dx) => Array.from(new Uint32Array(pen.getImageData(x + dx - 22, y - 38, 44, 42).data.buffer));
	// Count native coral letter strokes above the outlet independently
	// of the fragments. A red latch or bracket cannot satisfy this.
	const strip = pen.getImageData(x - 52, y - 68, 56, 30).data;
	let ink = 0;
	for (let i = 0; i < strip.length; i += 4)
		if (strip[i] === 255 && strip[i + 1] === 151 && strip[i + 2] === 131) ink++;
	return {
		label: ink > 100,
		at: document.querySelector('input[aria-label="Replay"]').valueAsNumber,
		writer: patch(-24),
		reader: patch(24),
	};
}

const browser = await chromium.launch();
try {
	const page = await browser.newPage({
		viewport: { width: 1440, height: 900 },
		deviceScaleFactor: 1.25,
		reducedMotion: 'no-preference',
	});
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.goto(site + '/campaign?chapter=first-server&goal=1', { waitUntil: 'networkidle' });
	assert.equal(await page.getByRole('button', { name: 'Speed' }).innerText(), '1×');
	await pauseForCapture(page);

	const tap = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).evaluate((b) => b.click());
	const select = (el) => el.evaluate((button) => button.click());
	const snapshot = () => page.evaluate(sample);
	const seek = async (at) => {
		await page.getByRole('slider', { name: 'Replay' }).evaluate((bar, value) => {
			bar.valueAsNumber = value;
			bar.dispatchEvent(new Event('input', { bubbles: true }));
		}, at);
		return snapshot();
	};
	async function play() {
		const frames = [await seek(0)];
		await page.locator('.transport .play').evaluate((b) => b.click());
		for (let i = 0; i < fps * 2; i++) {
			await page.clock.runFor(frameStep(i));
			frames.push(await snapshot());
			if (frames.at(-1).at > 18) break;
		}
		assert(frames.at(-1).at > 18, 'Playback stalled');
		await tap('Finish');
		return frames;
	}

	await buildMissing(page, select);
	await wire(page, 0, 1, select);
	await openRack(page, 1, select);
	await tap('Store');
	await tap(/Loaded pallet.*Left/);
	await tap('Clone');
	await tap(/Empty pallet.*Right/);
	const failed = await play();
	const latch = await snapshot();
	assert.match(await page.locator('body').innerText(), /0 < 3/);
	await tap('Receipts');
	const drop = page.locator('.entry[data-op="drop"][data-station="1"]').first();
	const failure = Number(await drop.getAttribute('data-at'));
	assert.match(await drop.innerText(), /No database connection/);
	await tap('Close receipts');
	assert.equal(failure, 9);
	for (const f of failed) assert.equal(f.label, f.at >= failure, 'Loss count at ' + f.at);
	assert.equal((await seek(24)).label, false, 'Label remained after 1.2 s of quiet');

	const idle = failed[0];
	assert.notDeepEqual(latch.writer, idle.writer, 'Missing static fault signal');
	const burst = failed.filter((f) => f.at >= failure && f.at < failure + 5);
	const moving = burst.filter((f) => f.writer.some((pixel, i) => pixel !== latch.writer[i]));
	const poses = new Set(moving.map((f) => f.writer.join())).size;
	assert(poses >= 7, 'Store outlet showed only ' + poses + ' moving poses');
	// Test separation from the impact point, independently of the paint palette.
	const spread = (frame) => {
		let left = 44, right = -1;
		for (let i = 0; i < frame.writer.length; i++) {
			if (frame.writer[i] === latch.writer[i]) continue;
			left = Math.min(left, i % 44);
			right = Math.max(right, i % 44);
		}
		return right - left + 1;
	};
	assert(Math.max(...moving.map(spread)) > spread(moving[0]) + 8, 'Fragments never spread apart');
	assert.deepEqual(burst.at(-1).writer, latch.writer, 'Fragments persisted after the motor stopped');
	for (const f of failed) assert.deepEqual(f.reader, idle.reader, 'Wrong module lit at ' + f.at);
	assert.deepEqual(failed.at(-1).writer, idle.writer, 'Failure stayed on the roller');

	const mid = moving[Math.floor(moving.length / 2)];
	const replay = await seek(mid.at);
	assert.deepEqual(replay.writer, mid.writer, 'Seeking missed the live burst');
	await page.clock.runFor(400);
	assert.deepEqual(await snapshot(), replay, 'Paused burst moved');
	assert.deepEqual((await seek(0)).writer, idle.writer, 'Rewind left cargo behind');
	assert.deepEqual(await seek(mid.at), replay, 'Replaying the same instant changed the burst');

	// Playwright's paused clock cannot flush the browser's native media
	// change event. Wait until the game's motion listener has seen it.
	async function motion(reducedMotion) {
		const signal = await page.evaluateHandle(() => {
			const media = matchMedia('(prefers-reduced-motion: reduce)');
			const changed = new Promise((resolve) => {
				media.addEventListener('change', () => resolve(media.matches), { once: true });
			});
			return { changed };
		});
		await page.emulateMedia({ reducedMotion });
		await page.clock.runFor(150);
		assert.equal(await signal.evaluate((s) => s.changed), reducedMotion === 'reduce');
		await signal.dispose();
	}
	await motion('reduce');
	const still = await seek(moving[1].at);
	assert(still.label, 'Reduced motion hid the loss count');
	assert.notDeepEqual(still.writer, idle.writer, 'Reduced motion hid the stopped jack');
	assert.notDeepEqual(still.writer, latch.writer, 'Reduced motion lost the broken contact');
	assert.deepEqual((await seek(mid.at)).writer, still.writer, 'Reduced motion still scattered cargo');
	await motion('no-preference');

	await wire(page, 1, 2, select);
	const saved = await play();
	assert.match(await page.locator('body').innerText(), /3 ≥ 3/);
	assert.equal(saved.length, failed.length);
	for (const [i, f] of saved.entries()) {
		assert.equal(f.label, false, 'Count on connected Store');
		assert(Math.abs(f.at - failed[i].at) < 0.001, 'The replay samples have different times');
		if (f.at < failure) assert.deepEqual(f.writer, failed[i].writer, 'Premature fault at ' + f.at);
		else assert.deepEqual(f.writer, idle.writer, 'Saved request signalled loss at ' + f.at);
	}
	assert.deepEqual(errors, []);
	console.log('Store loss at', failure, 'ms,', poses, 'moving poses. Pause, rewind and connected 3/3 passed.');
} finally {
	await browser.close();
}
