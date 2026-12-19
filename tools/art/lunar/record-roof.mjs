// Follow the player's actual SQL edits on one installation. The campaign
// owns the replay clock, costs, traffic, camera and verdict for each run.
import { chromium } from 'playwright';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { renameSync, rmSync } from 'node:fs';
import { site } from './campaign-site.mjs';
import { fps, frameAt, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';

const pair = process.argv.includes('--pair');
const output = resolve(import.meta.dirname, '../../../docs/game/recordings', pair ? 'depot-sql.mp4' : 'depot-platform.mp4');
const draft = output + '.part.mp4';
const browser = await chromium.launch();
const encoder = spawn('ffmpeg', [
	'-loglevel', 'error', '-y', '-f', 'image2pipe', '-vcodec', 'png', '-r', String(fps), '-i', '-',
	'-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', draft,
], { stdio: ['pipe', 'inherit', 'inherit'] });
const closed = once(encoder, 'close');
let complete = false;
try {
	const page = await browser.newPage({ viewport: { width: 1792, height: 1120 }, deviceScaleFactor: 1 });
	const button = (parent, name) => parent.getByRole('button', { name, exact: true });
	const slider = page.locator('input[aria-label=Replay]');
	await installCaptureClock(page);
	await page.goto(site + '/campaign?chapter=blueprint-depot&goal=' + (pair ? 5 : 1), { waitUntil: 'networkidle' });
	await page.evaluate(() => document.fonts.ready);
	await page.waitForTimeout(500);
	await pauseForCapture(page);

	async function frame(count = 1) {
		// Chromium can miss a compositor frame under load. The browser
		// clock is paused, so retry the same instant without losing a pose.
		const image = await page.screenshot().catch(async error => {
			if (!String(error).includes('Unable to capture screenshot')) throw error;
			await page.waitForTimeout(200);
			return page.screenshot();
		});
		for (let i = 0; i < count; i++) if (!encoder.stdin.write(image)) await once(encoder.stdin, 'drain');
	}
	async function clearPointer() {
		await page.mouse.move(0, 0);
		await page.evaluate(() => document.activeElement.blur());
	}
	async function hold(ms) {
		await clearPointer();
		await page.clock.runFor(40);
		await frame(frameAt(ms));
	}
	async function play() {
		// The four preceding edits have already committed. Compare the
		// same pilot's request at dispatch on each installed design.
		if (pair) {
			await slider.evaluate(el => {
				el.value = '100';
				el.dispatchEvent(new Event('input', { bubbles: true }));
			});
			await hold(900);
		}
		await page.locator('button.play').click();
		await clearPointer();
		const end = Number(await slider.getAttribute('max'));
		for (let i = 0; i < fps * 30; i++) {
			await page.clock.runFor(frameStep(i));
			await frame();
			if (i % 4 === 0 && await slider.evaluate(el => el.valueAsNumber) === end) {
				console.log((await page.locator('.console').innerText()).replace(/\s+/g, ' '));
				await hold(2050);
				return;
			}
		}
		throw new Error('Replay exceeded the capture window');
	}
	async function adjust(group, choice) {
		await page.getByRole('button', { name: /Socket .* · SQL · / }).click();
		await hold(1100);
		await button(page.getByRole('group', { name: group, exact: true }), choice).click();
		await hold(1300);
		await button(page, 'Done').click();
		await hold(500);
	}
	await hold(1800);
	await play();
	if (pair) {
		await adjust('Match ticket field', 'Tank');
		await play();
		await page.getByRole('button', { name: /Socket .* · SQL · / }).click();
		await hold(820);
		const start = await button(page, 'Tank').boundingBox();
		const end = await page.locator('.peer[data-index-pad]').boundingBox();
		await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
		await page.mouse.down();
		const frames = frameAt(950);
		for (let f = 1; f <= frames; f++) {
			const t = f / frames;
			await page.mouse.move((1 - t) * (start.x + start.width / 2) + t * (end.x + end.width / 2),
				(1 - t) * (start.y + start.height / 2) + t * (end.y + end.height / 2));
			await page.clock.runFor(frameStep(f));
			await frame();
		}
		await frame(frameAt(420));
		await page.mouse.up();
		await hold(950);
		await button(page, 'Done').click();
		await play();
		if (!await page.locator('button.advance').first().isVisible()) throw new Error('Last delivery failed');
	} else {
		await adjust('Newest matching rows', '3');
		await play();
		await adjust('Match ticket field', 'Tank');
		await play();
		await button(page, 'Next goal →').click();
	}
	await hold(1800);
	complete = true;
} finally {
	encoder.stdin.end();
	await browser.close();
	const [status] = await closed;
	if (complete && status === 0) renameSync(draft, output);
	else rmSync(draft, { force: true });
	if (status !== 0) throw new Error('Video encoding failed');
}
