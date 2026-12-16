// Follow the visible optical comb through two consecutive jobs on Node.js A.
// The scanner used to freeze mid-stroke and snap home at the second request.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';

function sample(tile) {
	const canvas = document.querySelector('.field canvas');
	const host = tile.closest('.host').getBoundingClientRect();
	const rect = canvas.getBoundingClientRect();
	const direction = tile.dataset.tile === '0' ? 1 : -1;
	const x = Math.round(((host.left - rect.left) * canvas.width) / rect.width);
	const y = Math.round(((host.top - rect.top) * canvas.height) / rect.height);
	const pen = canvas.getContext('2d');
	const { data } = pen.getImageData(x - direction * 48 - 32, y - 25 - 64, 64, 40);
	const positions = [];
	for (let i = 0; i < data.length; i += 4) {
		// Blue highlights on the comb, above the cargo and below the drive.
		const blue = data[i + 2];
		if (blue < 175 || blue - data[i + 1] < 25 || blue - data[i] < 78) continue;
		const dx = direction * (((i / 4) % 64) - 32);
		const dy = Math.floor(i / 256) - 64;
		// Project onto the 7:12 shaft, in native horizontal pixels.
		const u = (dx + ((dy + 46) * 12) / 7) / 2;
		if (Math.abs(dx - u) <= 8 && Math.abs(u) <= 20) positions.push(u);
	}
	if (positions.length < 30) throw Error('Lost the painted scanner');
	// Exclude outlying glints on the stationary housing.
	positions.sort((a, b) => a - b);
	const trim = Math.ceil(positions.length / 5);
	const head = positions.slice(trim, -trim);
	// The front seat is three pixels down from the hub. The press stem
	// runs through this window above the tray, clear of the status light.
	const die = pen.getImageData(x - 5, y + 3 - 38, 10, 8);
	return {
		x: head.reduce((sum, v) => sum + v, 0) / head.length,
		at: document.querySelector('input[aria-label="Replay"]').valueAsNumber,
		die: Array.from(new Uint32Array(die.data.buffer)),
	};
}

function pressMotion(frames) {
	// The first Filter job hands its tray to the Assembler at 40 ms.
	// The pace changes before that 32 ms reservation ends.
	const stroke = frames.filter((f) => f.at >= 40 && f.at < 72);
	assert(stroke.length > 35 && frames.at(-1).at >= 72, 'missed the press stroke');
	let changes = 0;
	let hold = 1;
	let longest = 1;
	for (let i = 1; i < stroke.length; i++) {
		const a = stroke[i - 1].die;
		const b = stroke[i].die;
		let pixels = 0;
		for (let j = 0; j < a.length; j++) {
			if ([0, 8, 16].some((s) => Math.abs(((a[j] >> s) & 255) - ((b[j] >> s) & 255)) >= 24)) pixels++;
		}
		if (pixels >= 6) {
			changes++;
			hold = 1;
		} else longest = Math.max(longest, ++hold);
	}
	return { changes, longest };
}

async function play(browser, tile, pins) {
	const page = await browser.newPage({
		viewport: { width: 1360, height: 840 },
		deviceScaleFactor: 1.25,
		reducedMotion: 'no-preference',
	});
	const errors = [];
	page.on('pageerror', (err) => errors.push(err.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.addInitScript((pins) => {
		const id = 'kits/night/3/extra';
		localStorage.setItem('moon-rocket-campaign-v1', JSON.stringify({ last: id, builds: { [id]: pins }, completed: [] }));
	}, pins);
	await page.goto(site + '/campaign?chapter=night&goal=3&extra=1', { waitUntil: 'networkidle' });
	const filter = page.locator(`[data-module-pad="2"][data-tile="${tile}"]`);
	assert.match(await filter.getAttribute('aria-label'), /Filter · Filter → Assembler/);
	const button = (name) => page.getByRole('button', { name, exact: true });
	assert.equal(await button('Speed').innerText(), '1×');
	await pauseForCapture(page);
	await button('▶ Run').evaluate((b) => b.click());
	const frames = [];
	let ms = 0;
	for (let f = 0; f < fps * 5; f++) {
		const step = frameStep(f);
		await page.clock.runFor(step);
		ms += step;
		if (ms >= 600) frames.push({ ms, ...(await filter.evaluate(sample)) });
	}
	await button('Finish').evaluate((b) => b.click());
	assert.equal(await page.locator('.result.passed').count(), 1);
	assert.deepEqual(errors, []);
	await page.close();
	let changes = 0;
	let jump = 0;
	let reset = 0;
	for (let i = 1; i < frames.length; i++) {
		const a = frames[i - 1];
		const b = frames[i];
		const displacement = Math.abs(b.x - a.x);
		if (a.ms >= 1700 && b.ms <= 2190 && displacement >= 0.35) changes++;
		// The frame straddling 3180–3200 screen ms starts the second job at 40 ms.
		if (a.at < 40 && b.at >= 40) {
			assert(Math.abs(b.ms - 3200) <= 1000 / fps, 'expected a 1× job boundary at 3200 ms');
			reset = displacement;
		}
		jump = Math.max(jump, displacement);
	}
	assert(frames[0].at < 8 && frames.at(-1).at > 40, 'missed the first scan');
	const range = Math.max(...frames.map((f) => f.x)) - frames[0].x;
	const press = pressMotion(frames);
	console.log(
		`${tile ? 'Z' : 'X'} · ${changes} mid-stroke changes · ${range.toFixed(2)} px travel` +
			` · max ${jump.toFixed(2)} px · reset ${reset.toFixed(2)} px` +
			` · press ${press.changes} changes · longest hold ${press.longest} frames`,
	);
	return { changes, jump, reset, range, press };
}

const browser = await chromium.launch();
try {
	const left = await play(browser, 0, [0, 1, 1, 2, 2, 0, 1, 0, 0, 0, 0, 0]);
	const right = await play(browser, 1, [0, 1, 2, 1, 2, 0, 0, 1, 0, 0, 0, 0]);
	for (const run of [left, right]) {
		assert(run.changes >= 6, 'scanner stalled mid-stroke');
		assert(run.range >= 22, 'scanner did not reach the far stop');
		assert(run.reset < 3, 'scanner snapped back between requests');
		assert(run.jump < 3, 'scanner jumped within a stroke');
		assert(run.press.changes >= 24, 'too few visible Assembler movements');
		assert(run.press.longest <= 4, 'Assembler froze between poses');
	}
} finally {
	await browser.close();
}
