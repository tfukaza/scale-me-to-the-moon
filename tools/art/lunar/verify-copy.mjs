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

// Read the physical safety stops and the red revision seal on the
// introductory deck. The normal contact has no illuminated red pixels.
function sampleDeck() {
	const canvas = document.querySelector('.field canvas');
	const floor = canvas.getBoundingClientRect();
	const host = document.querySelector('[data-module-pad="1"]').closest('.host').getBoundingClientRect();
	const x = Math.round(((host.left - floor.left) * canvas.width) / floor.width);
	const y = Math.round(((host.top - floor.top) * canvas.height) / floor.height);
	function red(cx, cy, size) {
		const d = canvas.getContext('2d').getImageData(cx - size / 2, cy - size / 2, size, size).data;
		let count = 0;
		for (let i = 0; i < d.length; i += 4)
			if (d[i] >= 150 && d[i] > d[i + 1] * 1.24 && d[i] > d[i + 2] * 1.2) count++;
		return count;
	}
	return [-1, 1].map((side) => ({
		stop: red(x + side * 24, y - 17, 24) > 20,
		seal: red(x + side * 48, y - 57, 44) > 10,
	}));
}

async function checkInlets(browser) {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25 });
	page.setDefaultTimeout(5000);
	await page.routeWebSocket('**/*', () => {});
	await page.goto(site + '/campaign?chapter=first-server&goal=1', { waitUntil: 'networkidle' });
	const hit = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).click();
	const inspect = async (at) => {
		await page.locator('input[aria-label="Replay"]').evaluate((bar, value) => {
			bar.valueAsNumber = value;
			bar.dispatchEvent(new Event('input', { bubbles: true }));
		}, at);
		return page.evaluate(sampleDeck);
	};
	await hit('Connect Launch dock and Node.js');
	await page.locator('[data-pad="1"]').click();
	await hit('Store');
	await hit(/Loaded pallet.*Left/);
	await hit('Clone');
	await hit(/Empty pallet.*Right/);
	const quiet = { stop: false, seal: false };
	const blocked = { stop: true, seal: false };
	const revision = { stop: false, seal: true };
	for (const connected of [false, true]) {
		if (connected) {
			await hit('Connect Node.js and PostgreSQL');
			await page.locator('[data-pad="2"]').click();
		}
		await hit('Finish');
		assert.equal(await page.locator('.result.passed').count(), Number(connected));
		assert.deepEqual(await inspect(6), [revision, quiet]);
		assert.deepEqual(await inspect(9), [connected ? quiet : blocked, quiet]);
		assert.deepEqual(await inspect(16), [quiet, quiet]);
		assert.deepEqual(await inspect(81), [quiet, quiet]);
		assert.deepEqual(await inspect(84), [quiet, connected ? quiet : blocked]);
		assert.deepEqual(await inspect(126), [quiet, connected ? revision : quiet]);
		assert.deepEqual(await inspect(9), [connected ? quiet : blocked, quiet]);
	}
	await page.close();
	console.log('Store, Clone, both dispatch stops, recovery and rewind passed');
}

const browser = await chromium.launch();
try {
	await checkInlets(browser);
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
