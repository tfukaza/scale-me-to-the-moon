// Sample the exposed fork, front post and copy coupling through a real
// save and its delayed replica apply. Use a private desktop save.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { sample } from './sample-cadence.mjs';

function probe(button) {
	const canvas = document.querySelector('.field canvas');
	const field = canvas.getBoundingClientRect(), unit = field.width / canvas.width;
	const plate = button.querySelector('[aria-hidden]').getBoundingClientRect();
	const x = Math.round((plate.left - field.left) / unit) + 80;
	const y = Math.round((plate.top - field.top) / unit) + 110;
	const point = (u, v) => [field.left + (x + u + 0.5) * unit, field.top + (y + v + 0.5) * unit];
	const picked = (u, v) => button.contains(document.elementFromPoint(...point(u, v)));
	const pixels = canvas.getContext('2d').getImageData(x - 76, y - 112, 152, 142).data;
	const alpha = (u, v) => pixels[4 * ((v + 112) * 152 + u + 76) + 3];
	// Exclude the incoming fiber underneath the follower. Check each
	// native pixel center, even at fractional CSS pitch.
	let metal = 0, sky = 0, wrong = 0;
	for (let u = -67; u <= -29; u++) {
		for (let v = -74; v <= -30; v++) {
			const a = alpha(u, v);
			if (a !== 0 && a !== 255) continue;
			if (a) metal++; else sky++;
			if (picked(u, v) !== !!a) wrong++;
		}
	}
	// The teeth along the bottom of the jaw protrude beyond the opaque
	// foundation in all eight poses, including the three spring rebounds.
	const teeth = [[62, 5], [60, 6], [57, 8], [55, 9], [53, 10], [50, 12], [48, 13], [45, 15]];
	const jaw = teeth.filter(([u, v]) => alpha(u, v) === 255 && picked(u, v)).length;
	return {
		unit, metal, sky, wrong, jaw, tip: picked(-59, -69), post: point(-60, -43),
		ink: pixels.reduce((hash, byte) => Math.imul(hash ^ byte, 16777619), -2128831035),
	};
}

const browser = await chromium.launch();
try {
	for (const dpr of [1.25, 2]) {
		const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: dpr });
		await page.routeWebSocket('**/*', () => {});
		const errors = [];
		page.on('pageerror', e => errors.push(e.message));
		page.setDefaultTimeout(5000);
		await page.goto(site + '/campaign?chapter=morning-edition&goal=2', { waitUntil: 'networkidle' });
		const button = name => page.getByRole('button', { name, exact: true });
		const hit = name => button(name).click();
		const pad = n => page.locator('[data-pad="' + n + '"]');
		const replay = page.getByRole('slider', { name: 'Replay' });
		const seek = ms => replay.evaluate((el, ms) => {
			el.valueAsNumber = ms;
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}, ms);
		const check = async n => {
			const state = await pad(n).evaluate(probe);
			assert(state.metal > 1000 && state.sky > 100);
			assert.equal(state.wrong, 0, JSON.stringify(state));
			assert.equal(state.jaw, 8, JSON.stringify(state));
			return state;
		};
		assert.equal(await button('Speed').innerText(), '1×');
		await hit('▶ Run');
		if (dpr === 1.25) await sample(page, ['.field canvas'], 1550);
		else await page.waitForTimeout(1230);
		await hit('Pause');
		const paused = await check(2);
		await page.waitForTimeout(145);
		assert.deepEqual(await check(2), paused);
		await hit('Resume');
		await page.waitForTimeout(460);
		await hit('Pause');
		await seek(1);
		const parked = await check(2);
		await seek(22.5);
		const fork = await check(2);
		assert.notEqual(parked.ink, fork.ink);
		assert.equal(parked.tip, false);
		assert.equal(fork.tip, true);
		for (const ms of [29, 36.4, 45, 56, 154, 229, 230.5, 232]) {
			await seek(ms);
			await check(2);
			await check(3);
		}
		await seek(22.5);
		assert.deepEqual(await check(2), fork);
		await page.setViewportSize({ width: 1024, height: 680 });
		await page.waitForTimeout(170);
		const after = await check(2);
		await page.mouse.click(...after.post);
		assert.equal(await pad(2).getAttribute('aria-pressed'), 'true');
		await page.keyboard.press('Escape');
		await hit('Finish');
		await page.locator('.result').waitFor();
		assert.equal(await page.locator('.result.passed').count(), 0);
		await pad(1).click();
		await hit('With receipt');
		await hit('Primary');
		await hit('Close parts');
		await hit('Finish');
		await page.locator('.result.passed').waitFor();
		assert.deepEqual(errors, []);
		console.log({ dpr, fork, resized: after, result: 'stale read → primary' });
		await page.close();
	}
} finally {
	await browser.close();
}
