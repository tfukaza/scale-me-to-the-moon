// Build both readers on the live floor. Compare a broken reply, a slow
// scan and the indexed read, playing through the first delivery at 1×.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const site = process.env.YARD_URL || 'http://127.0.0.1:5197';
const path = resolve(import.meta.dirname, '../../../docs/game/recordings/launch-readers.mp4');
const fps = 20;
const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1300, height: 1024 } });
	await page.routeWebSocket('**/*', () => {});
	await page.clock.install({ time: new Date('2026-01-01T10:00:00Z') });
	await page.goto(site + '/campaign?chapter=celebrity&goal=2', { waitUntil: 'networkidle' });
	await page.locator('[data-route="0-1"]').waitFor();
	await page.evaluate(() => document.fonts.ready);
	await page.clock.pauseAt(new Date('2026-01-01T10:01:00Z'));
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
	async function toggleReply() {
		await change('[data-output="1"]');
		await change('[data-reply="1"]');
	}
	async function review(passed, evidence) {
		await page.getByRole('button', { name: 'Finish', exact: true }).click();
		assert.equal(await page.locator('.result.passed').count(), Number(passed));
		await show(fps);
		await page.locator('.result summary').click();
		assert.match(await page.locator('.result').innerText(), evidence);
		await page.locator('.result p').nth(1).evaluate((line) => line.scrollIntoView({ block: 'end' }));
		await show(fps * 3);
		await page.evaluate(() => window.scrollTo(0, 0));
	}
	try {
		await show(fps);
		await change('[data-route="0-1"]');
		await change('[data-route="2-1"]');
		await change('[data-module-part="Clone"]');
		await change('[data-module-slot="1"]');
		await toggleReply();
		await review(false, /Missing #10 .* Clone disconnected/);
		await toggleReply();
		await review(false, /96 DB lookups · 7168 box rows examined/);
		await change('[data-switch="5"]');
		await page.getByRole('button', { name: '▶ Run', exact: true }).click();
		for (let i = 0; i < 9 * fps; i++) {
			await page.clock.runFor(1000 / fps);
			await show();
		}
		await review(true, /96 DB lookups · 448 box rows examined/);
		await show(fps);
	} finally {
		ffmpeg.stdin.end();
	}
	assert.equal((await finished)[0], 0);
	console.log(path);
} finally {
	await browser.close();
}
