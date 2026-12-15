// Sample the live campaign controls and recorded simulator time. Hold edits
// and outcomes long enough to compare the rows examined by the two builds.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const site = process.env.YARD_URL || 'http://127.0.0.1:5197';
const path = resolve(import.meta.dirname, '../../../docs/game/recordings/landing-day.mp4');
const fps = 20;
const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1220, height: 1080 } });
	await page.goto(site + '/campaign?chapter=celebrity&goal=2', { waitUntil: 'networkidle' });
	await page.locator('[data-route="0-1"]').waitFor();
	await page.evaluate(() => document.fonts.ready);
	const ffmpeg = spawn(
		'ffmpeg',
		[
			'-loglevel',
			'error',
			'-y',
			'-f',
			'image2pipe',
			'-framerate',
			String(fps),
			'-vcodec',
			'png',
			'-i',
			'pipe:0',
			'-an',
			'-c:v',
			'libx264',
			'-preset',
			'fast',
			'-crf',
			'15',
			'-pix_fmt',
			'yuv420p',
			'-movflags',
			'+faststart',
			path,
		],
		{ stdio: ['pipe', 'ignore', 'inherit'] },
	);
	const finished = once(ffmpeg, 'exit');
	async function show(frames = 1) {
		const picture = await page.screenshot();
		for (let i = 0; i < frames; i++) {
			if (!ffmpeg.stdin.write(picture)) await once(ffmpeg.stdin, 'drain');
		}
	}
	async function change(control) {
		const key = page.locator(control);
		await key.hover();
		await show(6);
		await key.click();
		await show(12);
	}
	async function run(expectedRows) {
		for (let i = 0; i < 80; i++) {
			await page.getByLabel('Replay', { exact: true }).evaluate((slider, at) => {
				slider.valueAsNumber = at;
				slider.dispatchEvent(new Event('input', { bubbles: true }));
			}, i * 15);
			await show();
		}
		await page.getByRole('button', { name: 'Finish', exact: true }).click();
		await page.locator('.result summary').click();
		assert.match(
			await page.locator('.result').innerText(),
			new RegExp('96 DB lookups · ' + expectedRows + ' box rows examined'),
		);
		await show(fps * 3);
	}
	try {
		await show(fps);
		for (const selector of ['[data-route="0-1"]', '[data-switch="1"]', '[data-route="2-1"]'])
			await change(selector);
		await run(7168);
		assert.equal(await page.locator('.result.passed').count(), 0);
		await change('[data-switch="5"]');
		await run(448);
		assert.equal(await page.locator('.result.passed').count(), 1);
	} finally {
		ffmpeg.stdin.end();
	}
	assert.equal((await finished)[0], 0);
	console.log(path);
} finally {
	await browser.close();
}
