// Follow only the visible cue on each lesson. No build fixtures or save imports.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const phone = process.argv.includes('--phone');
const short = process.argv.includes('--short');
const viewport = phone ? { width: 390, height: 844 } : { width: 1366, height: 768 };
const browser = await chromium.launch();
const page = await browser.newPage({
	viewport,
	deviceScaleFactor: phone ? 2.625 : 1.25,
	hasTouch: phone,
	reducedMotion: phone ? 'reduce' : 'no-preference',
});
page.setDefaultTimeout(6000);
await page.routeWebSocket('**/*', () => {});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
	if (m.type() === 'error') errors.push(m.text());
});
const tap = (l) => (phone ? l.tap() : l.click());
const hit = (name) => tap(page.getByRole('button', { name, exact: true }));
const follow = page.locator('button[data-cue]');
const lesson = page.locator('.lesson-list');
const save = () => page.evaluate(() => localStorage.getItem('moon-rocket-campaign-v1'));
const reachable = () => {
	const el = document.querySelector('button[data-cue]');
	if (!el) return false;
	const r = el.getBoundingClientRect();
	return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
};

try {
	await page.goto(site, { waitUntil: 'networkidle' });
	await tap(page.getByRole('link', { name: 'Play campaign' }));
	await tap(page.locator('[data-connector="0"]'));
	await tap(page.locator('[data-pad="1"]'));
	const original = await save();
	assert(original);
	await hit('Chapters');
	await tap(page.getByRole('link', { name: 'Main menu' }));
	await tap(page.getByRole('link', { name: 'Play Tutorial' }));
	await follow.waitFor();
	assert.match(await follow.getAttribute('aria-label'), /^Connect Launch dock/);
	await hit('Lessons');
	const keys = await page.locator('[data-lesson]').evaluateAll((nodes) => nodes.map((e) => e.dataset.lesson));
	const count = keys.length;
	assert.equal(count, 19);
	assert.equal(keys[2], 'kits/app-outages/1');
	await hit('Close lessons');
	await hit('Show settings');
	assert.notEqual(await follow.getAttribute('data-settings'), null);
	await hit('Show settings');
	await hit('Hide goal');
	assert.equal(await follow.count(), 0);
	await hit('Show goal');

	const firstRun = [];
	if (short) await page.setViewportSize(phone ? { width: 844, height: 390 } : { width: 1024, height: 500 });
	for (let index = 1; index <= count; index++) {
		const key = keys[index - 1];
		const workers = key === 'kits/app-outages/1';
		const stack = key === 'kits/night/1/extra';
		const title = await lesson.innerText();
		assert(title.startsWith('Tutorial ' + index + '/'), title);
		console.log(title);
		if (key === 'kits/dispatch/1') {
			// Two nozzle turns can still be too late. Recover through the cue.
			await tap(page.locator('[data-turn="1"]'));
			await tap(page.locator('[data-turn="2"]'));
			await hit('Finish');
			assert.equal(await follow.getAttribute('data-turn'), '2');
		}
		if (key === 'kits/morning-edition/2') {
			await tap(page.locator('[data-connector="0"]'));
			await tap(page.locator('[data-pad="2"]'));
		}
		for (let i = 0; i <= 24; i++) {
			if (await page.locator('.result.passed').count()) break;
			assert(i < 24, 'repeated instruction on ' + title);
			await follow.waitFor();
			const label = await follow.evaluate((e) => e.ariaLabel || e.innerText);
			assert(await follow.isEnabled(), label);
			if (index === 1) firstRun.push(label);
			if (short && index === 1 && ((phone && (i === 1 || i === 2)) || label === 'Last save')) {
				// Before Playwright can auto-scroll, the next tap must be accessible
				// even after the previous step scrolled the instructions away.
				await page.waitForFunction(reachable);
			}
			if (index === 1 && i === 2) {
				await page.reload({ waitUntil: 'networkidle' });
				assert.equal(await follow.getAttribute('aria-label'), label);
			}
			if (workers) {
				const controls = [
					'Node.js A · Fit · Clone',
					'Finish',
					'Node.js A · Move · Clone',
					'Node.js B · Move here · Clone',
					'▶ Run',
				];
				assert.equal(label, controls[i], 'Guide the worker through the real placement controls');
				if (i === 2) assert.match(await page.locator('body').innerText(), /2 CPUs lost/);
				if (i === 3) {
					// Focusing an offscreen destination must not cancel the move and rent a third CPU.
					await tap(page.locator('.prompt button'));
					await page.waitForFunction(reachable);
					assert.equal(await follow.getAttribute('aria-label'), label);
				}
			}
			if (stack && i === 0 && phone) {
				await page.setViewportSize({ width: 320, height: 568 });
				await page.locator('.prompt b').waitFor();
			}
			if (index === 1 || (stack && i === 0)) {
				// The cue brings its button on screen but never performs the edit.
				if (phone) await tap(page.locator('.prompt button'));
				else await page.locator('.prompt button').press('Enter');
				assert(await follow.evaluate((el) => el === document.activeElement), label);
				assert(await page.evaluate(reachable), label);
			}
			if (!phone && index === 1) await page.keyboard.press('Enter');
			else await tap(follow);
			if (stack && i === 1 && phone) await page.setViewportSize({ width: 390, height: 844 });
			if (['▶ Run', 'Replay', 'Resume'].includes(label)) {
				if (index === 1 && i === 6) {
					await page.waitForTimeout(900);
					await hit('Pause');
					const slider = page.getByRole('slider', { name: 'Replay' });
					const then = await slider.inputValue();
					assert(+then > 0);
					await page.waitForTimeout(100);
					assert.equal(await slider.inputValue(), then);
					await hit('Resume');
				}
				await hit('Finish');
			}
			if (index === 1 && label === 'Trace') {
				assert.match(await page.locator('.inspect').innerText(), /Echo/);
				if (firstRun.indexOf('Trace') === firstRun.length - 1) {
					await hit('Previous box');
					assert.match(await page.locator('.inspect').innerText(), /Save receipt/);
					await hit('Enlarge packet');
					await hit('Back to floor');
					assert.equal(await follow.innerText(), 'Trace');
				}
			}
			if (index === 1 && label === 'Last save')
				assert.match(await page.locator('.contents').innerText(), /Nozzle/);
			if (index === 1 && label === 'Delivery')
				assert.match(await page.locator('.contents').innerText(), /Missing Nozzle/);
		}
		if (workers) {
			const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('moon-rocket-tutorial-v1')));
			assert.deepEqual(saved.builds[key], [1, 1, 0, 0]);
			assert(saved.completed.includes(key));
		}
		assert.equal(await save(), original);
		if (short && index === 1) await page.setViewportSize(viewport);
		if (index < count) await hit('Next lesson →');
	}
	for (const label of ['Trace', 'Last save', 'Delivery', 'Clone']) assert(firstRun.includes(label), label);
	await page.getByText(/Tutorial complete/).waitFor();
	await tap(page.getByRole('link', { name: 'Play campaign' }));
	await page.locator('[data-connector="0"]').waitFor();
	assert.match(await page.locator('[data-connector="0"]').getAttribute('aria-label'), /^Disconnect/);
	assert.match(await page.locator('[data-connector="1"]').getAttribute('aria-label'), /^Connect/);
	assert.equal(await page.locator('[data-cue]').count(), 0);
	await page.goto(site + '/tutorial/news', { waitUntil: 'networkidle' });
	await page
		.getByText(/joined Moonrise News/)
		.first()
		.waitFor();
	assert.deepEqual(errors, []);
	console.log('All ' + count + ' lessons passed with an independent campaign save.');
} finally {
	await browser.close();
}
