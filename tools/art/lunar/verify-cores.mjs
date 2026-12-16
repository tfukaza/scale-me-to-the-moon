// Run against the dev server. Each browser context gets its own campaign save.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
const errors = [];

// Compare the same bare steel and chamber beds one floor apart. Use
// native pixels so a fractional density cannot hide a shifted layer.
async function compareTiers(well) {
	const [roof, lower] = await well(3, 0).evaluate((seat) => {
		const canvas = document.querySelector('.field canvas');
		const r = canvas.getBoundingClientRect();
		const w = seat.getBoundingClientRect();
		const unit = r.width / canvas.width;
		const x = Math.round((w.left + w.width / 2 - r.left) / unit) + 48;
		const y = Math.round((w.top + w.height / 2 - r.top) / unit) + 47;
		const ctx = canvas.getContext('2d');
		function brightness(x, y, width, height) {
			const pixels = ctx.getImageData(x, y, width, height).data;
			let sum = 0;
			for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
			return sum / (width * height * 3);
		}
		// The 4×4 plate is ±96 by ±56 about ground, 16 above the anchor.
		// Follow its 12:7 edge one tile in from the left tip, clear of the
		// support. An axis-aligned patch at the old tip catches the sky.
		function sill(rise) {
			const front = y + rise - 16 + 56;
			let sum = 0;
			for (let dx = -72; dx < -54; dx++)
				sum += brightness(x + dx, front + Math.round(dx * 7 / 12) - 12, 1, 9);
			return sum / 18;
		}
		return [0, 88].map((rise) => [
			brightness(x - 58, y - 33 + rise, 20, 14),
			brightness(x + 38, y - 33 + rise, 20, 14),
			sill(rise),
		]);
	});
	const falloff = lower.map((v, i) => v / roof[i]);
	for (const f of falloff.slice(0, 2)) assert(f > 0.65 && f < 0.9, 'Lower chamber contrast ' + f);
	assert(falloff[2] > Math.max(falloff[0], falloff[1]) && falloff[2] < 1, 'Exposed sill');
}

async function board(phone) {
	const page = await browser.newPage({
		viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 810 },
		deviceScaleFactor: phone ? 2.625 : 1.25,
		hasTouch: phone,
	});
	await page.routeWebSocket('**/*', () => {});
	page.on('pageerror', (error) => errors.push(error.message));
	page.setDefaultTimeout(5000);
	await page.goto(site + '/campaign?chapter=app-outages&goal=' + (phone ? 2 : 1));
	const well = (pad, tile) => page.locator(`[data-core-pad="${pad}"][data-core-tile="${tile}"]`);
	const hit = (name) => page.getByRole('button', { name, exact: true }).click();
	async function finish(passed, detail) {
		await hit('Finish');
		await page.locator('.result').waitFor();
		assert.equal(await page.locator('.result.passed').count(), +passed);
		assert.match(await page.locator('body').innerText(), detail);
	}
	async function saved(goal, pins, cleared = false) {
		const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('moon-rocket-campaign-v1')));
		const key = 'kits/app-outages/' + goal;
		assert.deepEqual(progress.builds[key], pins);
		assert.equal(progress.completed.includes(key), cleared);
	}
	return { page, well, hit, finish, saved };
}

async function desktopPlay() {
	const { page, well, hit, finish, saved } = await board(false);
	await well(1, 1).click();
	await finish(false, /2 CPUs lost/);
	await well(1, 1).dragTo(well(3, 0));
	await saved(1, [1, 1, 0, 0]);
	await finish(true, /5 ≥ 5/);
	await hit('Next goal →');
	// A tooltip disappearing between pointerdown and pointerup used to eat
	// the first click when moving directly from one well to the next.
	for (const [pad, tile] of [[1, 1], [3, 1], [4, 0], [4, 1]]) await well(pad, tile).click();
	await saved(2, [2, 2, 2, 0]);
	await finish(false, /Disk wait/);
	await hit('Increase Disk lanes');
	await hit('Increase Disk lanes');
	await finish(true, /12 ≥ 12/);
	await well(1, 2).click();
	await finish(true, /28 ≤ 28/);
	await well(1, 0).dragTo(well(3, 2));
	await saved(2, [2, 3, 2, 2], true);
	await finish(true, /12 ≥ 12/);
	await well(1, 2).click();
	await finish(false, /32 > 28/);
	await hit('Undo');
	await page.reload();
	await well(3, 2).waitFor();
	assert.match(await well(3, 2).getAttribute('aria-label'), /Remove lower floor/);
	await saved(2, [2, 3, 2, 2], true);
	await compareTiers(well);
	await saved(1, [1, 1, 0, 0], true);
}

async function touchPlay() {
	const touch = await board(true);
	const session = await touch.page.context().newCDPSession(touch.page);
	const target = touch.well(4, 0);
	await touch.well(1, 0).tap();
	const before = await target.boundingBox();
	// A mouse wheel or Playwright's automatic scrolling misses the real
	// pointerdown outside the selected machine that can cancel a move.
	for (let i = 0; i <= 12; i++) {
		await session.send('Input.dispatchTouchEvent', {
			type: i ? 'touchMove' : 'touchStart',
			touchPoints: [{ x: 95, y: 690 - i * 20 }],
		});
	}
	await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await touch.page.waitForFunction((y) =>
		document.querySelector('[data-core-pad="4"]').getBoundingClientRect().top < y - 100, before.y);
	assert.match(await target.getAttribute('aria-label'), /Move here/);
	await target.tap();
	await touch.saved(2, [0, 1, 1, 0]);
	await touch.well(3, 1).tap();
	await touch.well(3, 2).tap();
	await touch.page.reload();
	await touch.well(3, 2).waitFor();
	await compareTiers(touch.well);
}
try {
	await desktopPlay();
	const desktopOnly = process.argv.includes('--desktop');
	if (!desktopOnly) await touchPlay();
	assert.deepEqual(errors, []);
	console.log('Worker placement, floor transfer, outage scores and reload passed.', desktopOnly ? 'Desktop' : 'Desktop and touch');
} finally {
	await browser.close();
}
