// Use a fresh save and the actual dock and Node.js controls. The first
// intake failure precedes the sender failure that the active goal reports.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { installCaptureClock, pauseForCapture } from './capture-rate.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({
		viewport: { width: 1440, height: 900 },
		deviceScaleFactor: 1.25,
		reducedMotion: 'no-preference',
	});
	page.setDefaultTimeout(3000);
	const errors = [];
	page.on('pageerror', (err) => errors.push(err.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.goto(site + '/campaign?chapter=request-path&goal=1', { waitUntil: 'networkidle' });
	await pauseForCapture(page);
	const tap = (name) => page.getByRole('button', { name, exact: true }).click();
	async function trace() {
		await tap('Show settings');
		await tap('Trace');
		await tap('Show settings');
	}
	const text = () => page.locator('body').innerText();
	const time = () => page.getByRole('slider', { name: 'Replay' }).evaluate((bar) => bar.valueAsNumber);
	const floor = () => page.locator('.field canvas').evaluate((c) => c.toDataURL());
	const advance = (ms) => page.clock.runFor(ms);

	await tap('Increase Send buffer');
	await tap('Finish');
	assert.match(await text(), /Send buffer drops · 2 > 0/);
	await trace();
	assert.equal(await time(), 84);
	await tap('Enlarge packet');
	assert.match(await text(), /Dropped · 84 ms/);
	assert.match(await text(), /Nose cone 8 v2 · Capsule 8 v2/);
	assert.doesNotMatch(await text(), /Missing/);
	await tap('Goal 2');
	await tap('▶ Run');
	await advance(450);
	await tap('Pause');
	await advance(50);
	const paused = await time();
	assert(paused > 0 && paused < 6);
	const pixels = await floor();
	await advance(500);
	assert.equal(await time(), paused);
	assert((await floor()) === pixels, 'Paused sender or crane moved');
	await tap('Resume');
	await advance(500);
	assert((await time()) > 6);
	assert((await floor()) !== pixels, 'Dispatch did not resume');
	await tap('Finish');
	assert.match(await text(), /Send buffer drops · 4 > 0/);
	await trace();
	await tap('Enlarge packet');
	assert.match(await text(), /Dropped · 0 ms/);
	assert.match(await text(), /Nose cone 5 v2/);
	await tap('Next box');
	assert.match(await text(), /Fins 6 v2/);
	await tap('Goal 3');
	await tap('Goal 2');
	await tap('Increase Send buffer');
	// Step the actual ground latch, keeping CPU count, port speed and
	// sender capacity fixed. The rack alone absorbs the final four arrivals.
	const rail = page.locator('[data-intake-pad="1"]');
	for (const [places, lost] of [['No rack', 4], ['2 places', 2], ['6 places', 0]]) {
		assert((await rail.getAttribute('aria-label')).includes(places + ' →'));
		await tap('Finish');
		assert((await text()).includes('Intake drops · ' + lost));
		assert.equal(await page.locator('.result.passed').count(), Number(!lost));
		await advance(100);
		const point = await rail.boundingBox();
		assert(point);
		await page.mouse.click(point.x + point.width / 2, point.y + point.height / 2);
	}
	assert.match(await rail.getAttribute('aria-label'), /No rack →/);
	// The added wells are part of the same control as the latch. Test real
	// points on the rising keys, without widening the CPU or tier targets.
	const pressKey = async (i, height = 0) => {
		const point = await rail.boundingBox();
		const pitch = await page.locator('.field canvas').evaluate((c) => c.getBoundingClientRect().width / c.width);
		const x = point.x + point.width / 2 + (9 + 12 * i) * pitch;
		const y = point.y + point.height / 2 + (6 + 7 * i - height) * pitch;
		await page.mouse.click(x, y);
	};
	await rail.locator('i').click();
	assert.match(await rail.getAttribute('aria-label'), /2 places →/);
	await tap('▶ Run');
	await advance(2800);
	await tap('Pause');
	const during = await time();
	assert(during >= 34 && during < 36);
	const full = await floor();
	await pressKey(1, 4);
	assert.match(await rail.getAttribute('aria-label'), /6 places →/);
	assert.equal(await time(), during);
	assert((await floor()) !== full, 'The extra wells did not appear');
	await tap('Undo');
	assert.equal(await time(), during);
	assert((await floor()) === full, 'Undo changed the paused intake');
	await rail.focus();
	await page.keyboard.press('Space');
	assert.match(await rail.getAttribute('aria-label'), /6 places →/);
	assert(await rail.locator('span').isVisible());
	await page.keyboard.press('Enter');
	assert.match(await rail.getAttribute('aria-label'), /No rack →/);
	await tap('Finish');
	assert.match(await text(), /Intake drops · 4/);
	await rail.locator('i').click();
	await pressKey(1);
	await tap('Finish');
	assert.equal(await page.locator('.result.passed').count(), 1);
	await pressKey(5);
	assert.match(await rail.getAttribute('aria-label'), /No rack →/);
	await tap('Increase App slots');
	await tap('Launch dock · Fit parts');
	await tap('12 ms');
	if (await page.getByRole('button', { name: 'Close parts' }).isVisible()) await tap('Close parts');
	await tap('Finish');
	assert.equal(await page.locator('.result.passed').count(), 1);
	assert.deepEqual(errors, []);
	console.log('Mixed drops, pause/resume, burst rejections and 8/8 saves verified at 1×.');
} finally {
	await browser.close();
}
