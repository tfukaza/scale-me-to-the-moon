// Inspect Retake on the independent upload board, including the PostgreSQL
// pockets after all the other files have finished polling.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';

const output = new URL('../../../app/.svelte-kit/bench/fresh-objects/', import.meta.url);
await mkdir(output, { recursive: true });

// Pass --record for a close look at the actual 1× floor. Only the initial
// seek is scripted. The game clock drives both the fork and the fiber.
async function record(page) {
	await installCaptureClock(page);
	await page.reload({ waitUntil: 'networkidle' });
	const replay = page.getByRole('slider', { name: 'Replay' });
	const plate = await page.locator('[data-pad="4"]').boundingBox();
	const clip = {
		x: Math.round(plate.x + plate.width / 2) - 258,
		y: Math.round(plate.y) - 195,
		width: 360, height: 230,
	};
	await pauseForCapture(page);
	await replay.evaluate(el => {
		el.valueAsNumber = 744;
		el.dispatchEvent(new Event('input', { bubbles: true }));
	});
	await page.getByRole('button', { name: 'Resume', exact: true }).evaluate(el => el.click());
	const file = fileURLToPath(new URL('upload-cleanup.mp4', output));
	const encoder = spawn('ffmpeg', [
		'-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps),
		'-vcodec', 'png', '-i', 'pipe:0', '-an', '-vf', 'scale=iw*3:ih*3:flags=neighbor',
		'-c:v', 'libx264', '-crf', '13', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file,
	], { stdio: ['pipe', 'ignore', 'inherit'] });
	const closed = once(encoder, 'close');
	try {
		for (let f = 0; f < 3 * fps; f++) {
			await page.clock.runFor(frameStep(f));
			const frame = await page.screenshot({ clip });
			if (!encoder.stdin.write(frame)) await once(encoder.stdin, 'drain');
		}
	} finally {
		encoder.stdin.end();
		assert.equal((await closed)[0], 0);
	}
	assert(Number(await replay.inputValue()) >= 778.5);
	console.log(file);
}

function readShelf(button) {
	const canvas = document.querySelector('.field canvas');
	const field = canvas.getBoundingClientRect(), unit = field.width / canvas.width;
	const plate = button.querySelector('[aria-hidden]').getBoundingClientRect();
	const x = Math.round((plate.left - field.left) / unit);
	const y = Math.round((plate.top - field.top) / unit);
	const ctx = canvas.getContext('2d');
	const crop = document.createElement('canvas');
	crop.width = 96;
	crop.height = 80;
	crop.getContext('2d').putImageData(ctx.getImageData(x + 18, y + 54, crop.width, crop.height), 0, 0);
	// Each seal occupies a 6 × 7 window on the front of the carton.
	const seal = row => {
		const { data } = ctx.getImageData(x + 60, y + 83 + row * 21, 6, 7);
		const pixels = [];
		for (let i = 0; i < data.length; i += 4)
			pixels.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
		return pixels;
	};
	return { upper: seal(0), lower: seal(1), png: crop.toDataURL().split(',')[1] };
}

async function verify(browser, dpr) {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr });
	await page.routeWebSocket('**/*', () => {});
	page.setDefaultTimeout(9000);
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
	const button = name => page.getByRole('button', { name, exact: true });
	const click = name => button(name).click();
	const time = async () => Number(await page.getByRole('slider', { name: 'Replay' }).inputValue());
	const shelf = async name => {
		const { upper, lower, png } = await button('PostgreSQL · Fit parts').evaluate(readShelf);
		await writeFile(new URL('shelf-' + dpr + '-' + name + '.png', output), Buffer.from(png, 'base64'));
		return { upper, lower };
	};
	const inspect = async (caption, contents) => {
		assert.match(await page.locator('.stepper').innerText(), caption);
		assert.match(await page.locator('.contents').innerText(), contents);
	};
	await page.goto(site + '/campaign?chapter=upload-intake&goal=3', { waitUntil: 'networkidle' });
	await page.getByRole('heading', { name: 'An interrupted video' }).waitFor();
	const empty = await shelf('empty');
	await click('Finish');
	assert.match(await button('Targets').innerText(), /Peak RAM · 34 MiB > 8 MiB/);
	await click('Receipts');
	await click('750 ms · Node.js Retake · 6 MiB discarded from RAM');
	await click('Enlarge packet');
	await inspect(/Discarded · 750 ms/, /Empty tray/);
	await click('Back to floor');

	await click('Node.js · Fit parts');
	await click('Write bytes');
	await click('Chunks');
	await click('Close parts');
	await click('Finish');
	assert.match(await button('Targets').innerText(), /Orphans · 6 MiB > 0 MiB/);
	const kept = await shelf('keep-final');
	assert.equal(kept.upper.filter(c => c === 0x70f9df).length, 23, 'Working file diamond');
	assert.equal(kept.lower.filter(c => c === 0xff9a92).length, 34, 'Retake circle');
	await click('Retake disconnected · 6 MiB left on disk');
	await inspect(/Stored · 764 ms/, /× Nose cone 4.*× Fins 4.*× Nozzle 4/);
	await click('Back to floor');

	await click('PostgreSQL · Fit parts');
	await click('Delete');
	await click('Close parts');
	assert.equal(await button('Speed').innerText(), '1×');
	await click('▶ Run');
	await page.waitForFunction(() => document.querySelector('input[aria-label="Replay"]').valueAsNumber >= 774.5);
	await click('Pause');
	const paused = await time();
	await page.waitForTimeout(150);
	assert.equal(await time(), paused);
	await click('Finish');
	await page.locator('.result.passed').waitFor();
	const cleared = { upper: kept.upper, lower: empty.lower };
	assert.deepEqual(await shelf('delete-final'), cleared);
	await click('Retake · 6 MiB deleted');
	await inspect(/Deleted · 774\.5 ms/, /Empty tray/);
	await page.locator('[data-input]').click();
	await inspect(/Stored · 764 ms/, /Nose cone 4 · Fins 4 · Nozzle 4/);
	await page.locator('[data-delivery]').click();
	await inspect(/Deleted · 774\.5 ms/, /Empty tray/);
	await click('Trace box');
	await click('Back to floor');
	assert.equal(await time(), 774.5);
	assert.deepEqual(await shelf('deleted'), cleared);
	await click('Previous box');
	assert.equal(await time(), 764);
	assert.deepEqual(await shelf('rewind'), kept);
	await click('Next box');
	assert.equal(await time(), 774.5);
	assert.deepEqual(await shelf('forward'), cleared);

	await page.reload({ waitUntil: 'networkidle' });
	assert.equal(await time(), 0);
	await click('Finish');
	await page.locator('.result.passed').waitFor();
	assert.deepEqual(await shelf('restored'), cleared);
	await click('Retake · 6 MiB deleted');
	await page.locator('[data-input]').click();
	await click('Trace box');
	await click('Back to floor');
	assert.equal(await time(), 764);
	assert.deepEqual(await shelf('staged-input'), kept);
	if (dpr === 1 && process.argv.includes('--record')) await record(page);
	assert.deepEqual(errors, []);
	await page.close();
	console.log('DPR ' + dpr + ' passed: Whole, Chunks, Delete, pause, shelf rewind and reload.');
}

const browser = await chromium.launch();
try {
	for (const dpr of [1, 1.25]) await verify(browser, dpr);
} finally {
	await browser.close();
}
