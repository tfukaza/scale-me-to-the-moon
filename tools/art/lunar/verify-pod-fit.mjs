// Fresh desktop profile, no build fixtures. Edit the controller and host from
// the floor. A held stamp is a preview, even when the last run has finished.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	page.setDefaultTimeout(6500);
	const errors = [];
	page.on('pageerror', err => errors.push(err.message));
	page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
	const click = name => page.getByRole('button', { name, exact: true }).click();
	const arm = key => page.locator('[data-gauge="' + key + '"]');
	const selected = async key => assert.equal(await arm(key).getAttribute('aria-pressed'), 'true', key);
	const board = () => page.locator('main').innerText();
	async function hold(from, to, status) {
		await arm(from).hover();
		await page.mouse.down();
		await arm(to).hover();
		await selected(from);
		assert.match(await board(), status);
	}
	async function drop(to) {
		await page.mouse.up();
		await selected(to);
	}
	async function checkSites() {
		// Each projected center is still clickable after resizing. Include the
		// two double-length detents and the taller cap on the host.
		for (const axis of ['copies', 'units']) for (const n of [1, 2, 4, 5, 10]) {
			const key = axis + '-' + n;
			const target = arm(key);
			assert(await target.evaluate(el => {
				const b = el.getBoundingClientRect();
				return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === el;
			}), key);
		}
		assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	}
	await page.goto(site, { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'Play campaign' }).click();
	await click('Chapters');
	const search = page.getByRole('searchbox');
	await search.fill('One urgent launch');
	await search.press('Enter');
	await arm('copies-1').waitFor();
	await checkSites();
	await hold('copies-1', 'copies-2', /→ 2 Pods/);
	await drop('copies-2');
	await click('Finish');
	assert.match(await board(), /11004 ms > 6100 ms/);
	assert.match(await board(), /1 Pod · 5 parts in 10000 ms/);
	assert.match(await board(), /× H1 · 2\/10/);
	await arm('units-2').press('Enter');
	await click('Finish');
	assert.match(await board(), /8076 ms > 6100 ms/);
	assert.match(await board(), /1 Pod · 5 parts in 7072 ms/);
	await hold('units-2', 'units-4', /→ 4 slots\/Pod/);
	await drop('units-4');
	await click('Finish');
	assert.match(await board(), /6004 ms ≤ 6100 ms/);
	await click('Next goal →');
	await page.setViewportSize({ width: 1080, height: 700 });
	await page.waitForTimeout(200);
	await checkSites();
	await selected('copies-2');
	await selected('units-4');
	await hold('copies-2', 'copies-10', /8 pending/);
	await page.keyboard.press('Escape');
	await page.mouse.up();
	await selected('copies-2');
	assert.doesNotMatch(await board(), /pending/);
	await hold('copies-2', 'copies-4', /2 pending/);
	await drop('copies-4');
	const rack = arm('units-4');
	const before = await rack.boundingBox();
	await click('Finish');
	assert.match(await board(), /Packages finished · 4 < 10/);
	assert.match(await board(), /8\/10 slots · 2\/4 Pods ready · 2 pending/);
	assert.deepEqual(await rack.boundingBox(), before, 'Finish moved H1');
	await hold('units-4', 'units-1', /H1 · 4\/10/);
	await drop('units-1');
	await click('Undo');
	await selected('units-4');
	await selected('copies-4');
	assert.match(await board(), /2 pending/);
	await arm('units-1').click();
	await hold('copies-4', 'copies-10', /H1 · 10\/10/);
	await drop('copies-10');
	await click('▶ Run');
	const playhead = page.getByRole('slider', { name: 'Replay' });
	await page.waitForFunction(() => document.querySelector('input[aria-label="Replay"]').valueAsNumber > 1500);
	await click('Pause');
	const paused = await playhead.inputValue();
	assert(Number(paused) > 1004);
	await page.waitForTimeout(180);
	assert.equal(await playhead.inputValue(), paused);
	await click('Resume');
	await page.waitForTimeout(220);
	assert(Number(await playhead.inputValue()) > Number(paused));
	await click('Finish');
	assert.match(await board(), /Packages finished · 10 ≥ 10/);
	assert.doesNotMatch(await board(), /pending/);
	await page.reload({ waitUntil: 'networkidle' });
	await selected('copies-10');
	await selected('units-1');
	assert.match(await board(), /H1 · 10\/10/);
	assert.deepEqual(errors, []);
	console.log('One urgent launch 11004 → 8076 → 6004 ms. Ten launches 4 → 10. Esc, Undo, pause, resume and reload passed.');
} finally {
	await browser.close();
}
