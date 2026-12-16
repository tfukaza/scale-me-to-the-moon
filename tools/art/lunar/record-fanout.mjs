// Build both readers on the live floor. Compare a missing reader, a slow
// scan and the indexed read, playing through the first delivery at 1×.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { fps, frameAt, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';

const touch = process.argv[2] === 'touch';
const chain = touch || process.argv[2] === 'chain';
const path = resolve(
	import.meta.dirname,
	'../../../docs/game/recordings/',
	touch ? 'placement-touch.mp4' : chain ? 'launch-chain.mp4' : 'launch-readers.mp4',
);
const browser = await chromium.launch();
try {
	const page = await browser.newPage(
		touch
			? { viewport: { width: 400, height: 896 }, deviceScaleFactor: 2.5, hasTouch: true }
			: chain
				? { viewport: { width: 1200, height: 880 }, deviceScaleFactor: 1.5 }
				: { viewport: { width: 1300, height: 1024 } },
	);
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.goto(site + '/campaign?chapter=celebrity&goal=2', { waitUntil: 'networkidle' });
	await page.locator('[data-route="0-1"]').waitFor();
	await page.evaluate(() => document.fonts.ready);
	await pauseForCapture(page);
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
		if (touch) {
			await key.tap();
			await page.waitForTimeout(220);
			await show(fps);
			return;
		}
		await key.hover();
		await show(frameAt(300));
		await key.click();
		await show(frameAt(600));
	}
	async function review(passed, evidence) {
		await page.getByRole('button', { name: 'Finish', exact: true }).click();
		assert.equal(await page.locator('.result.passed').count(), Number(passed));
		await show(fps);
		await page.locator('.result summary').click();
		assert.match(await page.locator('.result').innerText(), evidence);
		await page
			.locator('.result p')
			.nth(1)
			.evaluate((line) => line.scrollIntoView({ block: 'end' }));
		await show(fps * 3);
		await page.evaluate(() => window.scrollTo(0, 0));
	}
	const tile = (position) => `[data-module-pad="1"][data-tile="${position}"]`;
	const split = ['[data-route="0-1"]', '[data-route="2-1"]'];
	const addClone = ['[data-module-part="Clone"]', tile(0)];
	async function showReaders() {
		await show(fps);
		for (const control of split) await change(control);
		await review(false, /Missing #10 .* No Clone/);
		for (const control of addClone) await change(control);
		await review(false, /96 DB lookups · 7168 box rows examined/);
		await change('[data-switch="5"]');
		await page.getByRole('button', { name: '▶ Run', exact: true }).click();
		for (let i = 0; i < 9 * fps; i++) {
			await page.clock.runFor(frameStep(i));
			await show();
		}
		await review(true, /96 DB lookups · 448 box rows examined/);
		await show(fps);
	}
	async function showChain() {
		const hit = (name) => {
			const button = page.getByRole('button', { name, exact: true });
			return touch ? button.tap() : button.click();
		};
		// The dock describes the current tray even when the full inspector is closed.
		const tray = () => page.locator('#packet-description').textContent();
		const toFront = async (from) => {
			await change(tile(from));
			await change(tile(2));
		};
		const finish = async (passed) => {
			await hit('Finish');
			assert.equal(await page.locator('.result.passed').count(), Number(passed));
			if (passed) assert.match(await tray(), /#12 box · #11 direct/);
			else assert.match(await page.locator('.brief').innerText(), /Missing #11/);
		};
		// Establish the successful parallel build, then try each reader in front.
		const controls = [...split, ...addClone, '[data-switch="5"]'];
		for (const control of controls) {
			if (touch) {
				await change(control);
				if (control === addClone[0]) {
					assert.equal(await page.locator(tile(0)).getAttribute('data-mount-route'), 'independent');
					assert.equal(await page.locator(tile(2)).getAttribute('data-mount-route'), 'from-right');
				}
			} else await page.locator(control).click();
		}
		await finish(true);
		await show(1.5 * fps);
		await toFront(1);
		await finish(false);
		await show(2 * fps);
		if (touch) {
			// A full tray skipped Filter. Exchange both occupied mounts in one gesture.
			await change(tile(0));
			await change(tile(2));
			assert.match(await page.locator(tile(2)).getAttribute('aria-label'), /Filter → Clone/);
		} else {
			await change('[aria-label="Undo"]');
			await toFront(0);
		}
		await hit('▶ Run');
		// Skip the initial publication. Record the actual 1× run continuously
		// from the first read through the next workshop's new launch.
		await page.clock.runFor(4500);
		let handoff = false;
		let delivery = false;
		for (let i = 0; i < 13 * fps; i++) {
			await page.clock.runFor(frameStep(i));
			const label = await tray();
			handoff ||= label === '#9';
			delivery ||= label.startsWith('#10 box · #9 direct');
			await show();
		}
		assert(handoff && delivery, 'Expected Filter to pass #9 to Clone before the completed tray');
		await finish(true);
		await show(2 * fps);
	}
	try {
		if (chain) await showChain();
		else await showReaders();
	} finally {
		ffmpeg.stdin.end();
	}
	assert.equal((await finished)[0], 0);
	console.log(path);
} finally {
	await browser.close();
}
