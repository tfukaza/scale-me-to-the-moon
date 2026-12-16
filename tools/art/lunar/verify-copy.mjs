// Observe the Echo, Clone and Store reservations in the desktop campaign.
// Read the working shafts themselves, below the caps and above the pallets.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';
import { buildMissing, openRack, wire } from './construction.mjs';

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
	const pen = canvas.getContext('2d');
	function colors(dx, dy, width, height) {
		const d = pen.getImageData(x + dx, y + dy, width, height).data;
		// Match the painted inks directly. The timber and the kraft board
		// both have red highlights, but neither has the revision lamp.
		let coral = 0, mint = 0, paper = 0, seal = 0, lamp = 0;
		for (let i = 0; i < d.length; i += 4) {
			const ink = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
			if (ink === 0xff816e) coral++;
			if (ink === 0x8adfc0) mint++;
			if (ink === 0xf3e7c9 || ink === 0xdbd0af) paper++;
			if (ink === 0xf24c4a || ink === 0xd5594c) seal++;
			if (ink === 0x81e7a3 || ink === 0x8cead5) lamp++;
		}
		return { coral, mint, paper, seal, lamp };
	}
	return {
		at: document.querySelector('input[aria-label="Replay"]').valueAsNumber,
		inlets: [-1, 1].map((side) => ({
			// Sixteen red pixels on the left stop and seventeen on the right
			// remain visible through the plugged-in leads.
			stop: colors(side * 24 - 12, -29, 24, 24).seal >= 16,
			seal: colors(side * 48 - 22, -79, 44, 44).seal > 10,
		})),
		plates: [-48, 48].map((dx) => Array.from(pen.getImageData(x + dx - 25, y - 39, 19, 10).data).join()),
		leads: [-47, 13].map((dx) => colors(dx, -3, 34, 23)),
		printer: { paper: colors(-6, 1, 12, 18).paper, lamp: colors(6, 14, 6, 8).lamp },
	};
}

// Advance controls without waiting for an animation frame on the paused clock.
function tap(page, name) {
	return page.getByRole('button', { name, exact: typeof name === 'string' }).evaluate((b) => b.click());
}

// The Echo carries its input across the arrow plates and returns it unprocessed.
// A save acknowledgment takes the same lead but actually raises a paper receipt.
async function checkReply(page, seek, start, side, echo) {
	const idle = await seek(0);
	await seek(start - 5);
	await tap(page, 'Resume');
	const frames = [];
	for (let i = 0; i < 2 * fps; i++) {
		await page.clock.runFor(frameStep(i));
		const frame = await page.evaluate(sampleDeck);
		frames.push(frame);
		if (frame.at >= start + 4) break;
	}
	await tap(page, 'Pause');
	const mid = await seek(start + 2);
	await page.clock.runFor(400);
	assert.deepEqual(await page.evaluate(sampleDeck), mid, 'Reply changed while paused');
	const active = frames.filter((f) => f.at >= start && f.at < start + 4);
	assert(active.length >= 6, 'Too few visible return frames');
	if (echo) {
		const carrying = frames.filter((f) => f.at < start && f.plates[side] !== idle.plates[side]);
		const poses = new Set(carrying.map((f) => f.plates[side])).size;
		assert(poses >= 7, 'Echo held or skipped its input');
		// The seal emerges after the first edge of the tray clears the slot.
		const exposed = carrying.filter((f) => f.at >= start - 4 && f.at <= start - 1);
		assert(exposed.length >= 5 && exposed.every((f) => f.inlets[side].seal === (side === 0)), 'Wrong input on Echo');
		console.log('Echo', poses, 'positions in', carrying.length, 'visible input frames');
	}
	for (const { leads, printer, at } of [...active, mid]) {
		const on = echo ? 'coral' : 'mint', off = echo ? 'mint' : 'coral';
		assert(leads[side][on] > 30 && leads[side][off] === 0, 'Unexpected lead signal at ' + at);
		assert.equal(leads[1 - side].mint + leads[1 - side].coral, 0, 'Wrong lead at ' + at);
		if (echo) assert.deepEqual(printer, idle.printer, 'Echo issued a receipt at ' + at);
		else assert(printer.paper > idle.printer.paper + 10 && printer.lamp > 0, 'Missing receipt at ' + at);
	}
	assert.deepEqual((await seek(start + 4)).printer, idle.printer, 'Printer did not return home');
	console.log(echo ? 'Echo' : 'Store', start, 'ms,', active.length, 'live return frames and paused receipt passed');
}

async function checkInlets(browser) {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25 });
	page.setDefaultTimeout(5000);
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.goto(site + '/campaign?chapter=first-server&goal=1', { waitUntil: 'networkidle' });
	const hit = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).click();
	const seek = async (at) => {
		await page.locator('input[aria-label="Replay"]').evaluate((bar, value) => {
			bar.valueAsNumber = value;
			bar.dispatchEvent(new Event('input', { bubbles: true }));
		}, at);
		return page.evaluate(sampleDeck);
	};
	const inspect = async (at) => (await seek(at)).inlets;
	await buildMissing(page);
	await wire(page, 0, 1);
	await openRack(page);
	await hit('Store');
	await hit(/Loaded pallet.*Left/);
	await hit('Clone');
	await hit(/Empty pallet.*Right/);
	const quiet = { stop: false, seal: false };
	const blocked = { stop: true, seal: false };
	const revision = { stop: false, seal: true };
	for (const connected of [false, true]) {
		if (connected) await wire(page, 1, 2);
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
	assert.equal(await page.getByRole('button', { name: 'Speed', exact: true }).innerText(), '1×');
	await pauseForCapture(page);
	await checkReply(page, seek, 49, 0, false);
	await openRack(page);
	await tap(page, 'Echo');
	await tap(page, /Loaded pallet.*Left/);
	await tap(page, 'Echo');
	await tap(page, /Empty pallet.*Right/);
	await checkReply(page, seek, 9, 0, true);
	await checkReply(page, seek, 84, 1, true);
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
