// Observe the first Clone and Store reservations in the desktop campaign.
// Read the working shafts themselves, below the caps and above the pallets.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';

function origin(tile) {
	const canvas = document.querySelector('.field canvas');
	const floor = canvas.getBoundingClientRect();
	const seat = tile.getBoundingClientRect();
	const unit = floor.width / canvas.width;
	return {
		x: Math.round((seat.left + seat.width / 2 - floor.left) / unit),
		y: Math.round((seat.top + seat.height / 2 - floor.top) / unit) + 22,
	};
}

function sample({ x, y }) {
	const pen = document.querySelector('.field canvas').getContext('2d');
	const patch = (dx, dy, w, h) => Array.from(pen.getImageData(x + dx, y + dy, w, h).data).join();
	return {
		at: document.querySelector('input[aria-label="Replay"]').valueAsNumber,
		reader: patch(-13, -38, 11, 2),
		writer: patch(3, -29, 9, 2),
		shoe: patch(-3, -39, 8, 4),
	};
}

function movement(frames, head, start, end) {
	const stroke = frames.filter((f) => f.at >= start && f.at <= end);
	const changes = stroke.filter((f, i) => i && f[head] !== stroke[i - 1][head]);
	const poses = new Set(stroke.map((f) => f[head])).size;
	assert(poses >= 8 && changes.length >= 14, head + ' held or skipped a stroke');
	assert.equal(frames.at(-1)[head], frames[0][head], head + ' failed to return home');
	console.log(head, poses, 'visible positions,', changes.length, 'changes');
}

async function play(browser, tool, path, pins, end) {
	const page = await browser.newPage({
		viewport: { width: 1360, height: 840 },
		deviceScaleFactor: 1.25,
		reducedMotion: 'no-preference',
	});
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	const [chapter, goal] = path.split('/');
	await page.addInitScript(({ last, pins }) => {
		localStorage.setItem('moon-rocket-campaign-v1', JSON.stringify({ last, builds: { [last]: pins }, completed: [] }));
	}, { last: 'kits/' + path, pins });
	await page.goto(site + '/campaign?chapter=' + chapter + '&goal=' + goal, { waitUntil: 'networkidle' });
	const tile = page.locator('[data-core-pad="1"][data-core-tile="0"]');
	assert.match(await tile.getAttribute('aria-label'), new RegExp(tool));
	const button = (name) => page.getByRole('button', { name, exact: true });
	const click = (name) => button(name).evaluate((b) => b.click());
	assert.equal(await button('Speed').innerText(), '1×');
	await pauseForCapture(page);
	const anchor = await tile.evaluate(origin);
	const frames = [await page.evaluate(sample, anchor)];
	let paused = false;
	await click('▶ Run');
	for (let i = 0; i < fps * 4; i++) {
		await page.clock.runFor(frameStep(i));
		const frame = await page.evaluate(sample, anchor);
		frames.push(frame);
		if (frame.at >= end) break;
		if (!paused && frame.at >= 18) {
			await click('Pause');
			const stopped = await page.evaluate(sample, anchor);
			await page.clock.runFor(500);
			assert.deepEqual(await page.evaluate(sample, anchor), stopped, tool + ' moved while paused');
			await click('Resume');
			paused = true;
		}
	}
	assert(paused && frames.at(-1).at >= end, tool + ' did not finish the measured stroke');
	assert.deepEqual(errors, []);
	await page.close();
	return frames;
}

const browser = await chromium.launch();
try {
	const copy = await play(browser, 'Clone', 'on-call/1', [1, 0], 34);
	movement(copy, 'reader', 4, 24);
	movement(copy, 'writer', 14, 34);
	// The first head is already returning when the other one descends.
	const overlap = copy.filter((f) => f.at >= 14 && f.at <= 24);
	for (const head of ['reader', 'writer'])
		assert(new Set(overlap.map((f) => f[head])).size >= 6, 'Missing overlap on ' + head);
	const save = await play(browser, 'Store', 'request-path/2', [2, 2, 2, 2], 36);
	movement(save, 'shoe', 10, 36);
} finally {
	await browser.close();
}
