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
const build = [0, 1, 2].flatMap((pad) => ['[data-build="' + pad + '"]', '[data-foundation="' + pad + '"]']);
const firstLink = ['[data-fiber]', '[data-pad="0"]', '[data-pad="1"]'];
const guided = [
	...build,
	...firstLink,
	'[data-fiber]',
	'[data-pad="1"]',
	'[data-pad="2"]',
	'[data-pad="1"]',
	'[data-module-part="Store"]',
	'[data-module-pad="1"][data-tile="0"]',
	'.transport .play',
	'[data-pad="1"]',
	'[data-module-part="Clone"]',
	'[data-module-pad="1"][data-tile="1"]',
	'.transport .play',
];
const reachable = () => {
	const el = document.querySelector('button[data-cue]');
	if (!el) return false;
	const r = el.getBoundingClientRect();
	return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
};
// Check placement before a Playwright click can scroll either control for us.
const anchored = () => {
	const el = document.querySelector('button[data-cue]');
	const tip = document.querySelector('.prompt.floating');
	if (!el || !tip) return false;
	const r = el.getBoundingClientRect();
	const p = tip.getBoundingClientRect();
	const gap = Math.max(r.top - p.bottom, p.top - r.bottom, p.left - r.right, r.left - p.right);
	if (gap < 8 || gap > 22 || p.left < 0 || p.right > innerWidth || p.top < 0 || p.bottom > innerHeight) return false;
	const vertical = ['above', 'below'].includes(tip.dataset.side);
	const arrow = (vertical ? p.x : p.y) + parseFloat(tip.style.getPropertyValue('--pointer'));
	if (vertical ? arrow < r.left || arrow > r.right : arrow < r.top || arrow > r.bottom) return false;
	const visible = (x, y) => tip.contains(document.elementFromPoint(x, y));
	return visible(p.left + 8, p.top + 8) && visible(p.right - 8, p.bottom - 8)
		&& visible(p.x + p.width / 2, p.y + p.height / 2)
		&& el.getAttribute('aria-describedby')?.split(' ').includes(tip.querySelector('span').id);
};

try {
	await page.goto(site, { waitUntil: 'networkidle' });
	await tap(page.getByRole('link', { name: 'Play campaign' }));
	for (const step of [...build, ...firstLink]) await tap(page.locator(step));
	const original = await save();
	assert(original);
	await hit('Chapters');
	await tap(page.getByRole('link', { name: 'Main menu' }));
	await tap(page.getByRole('link', { name: 'Play Tutorial' }));
	await follow.waitFor();
	assert.equal(await follow.getAttribute('data-build'), '0');
	for (const control of ['.play', '.finish', 'input[aria-label="Replay"]'])
		assert(await page.locator('.transport ' + control).isDisabled(), 'No playback before placing a dock');
	await hit('Lessons');
	const keys = await page.locator('[data-lesson]').evaluateAll((nodes) => nodes.map((e) => e.dataset.lesson));
	const count = keys.length;
	assert.equal(count, 20);
	assert.equal(keys[2], 'kits/app-outages/1');
	assert.equal(keys.at(-1), 'kits/render-farm/2/extra');
	await hit('Close lessons');
	await hit('Show settings');
	assert.notEqual(await follow.getAttribute('data-settings'), null);
	await hit('Show settings');
	await hit('Hide goal');
	assert.equal(await follow.count(), 0);
	await hit('Show goal');

	let steps = 0;
	let paused = false;
	const resumedRows = new Set();
	if (short) await page.setViewportSize(phone ? { width: 844, height: 390 } : { width: 1024, height: 500 });
	for (let index = 1; index <= count; index++) {
		const key = keys[index - 1];
		const workers = key === 'kits/app-outages/1';
		const stack = key === 'kits/night/1/extra';
		const local = key === 'kits/render-farm/2/extra';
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
			// A cable cut before the first run needs its own cue even when
			// the replica is still receiving copies from the writer.
			await hit('Remove building or cable');
			await hit('Cut Node.js → Replica');
			assert.notEqual(await follow.getAttribute('data-fiber'), null);
			await tap(follow);
			assert.equal(await follow.getAttribute('data-pad'), '1');
			await tap(page.locator('[data-pad="3"]'));
			assert.equal(await follow.getAttribute('data-pad'), '1');
		}
		for (let i = 0; i <= 30; i++) {
			if (await page.locator('.result.passed').count()) break;
			assert(i < 30, 'repeated instruction on ' + title);
			await follow.waitFor();
			const label = await follow.evaluate((e) => e.ariaLabel || e.innerText);
			assert(await follow.isEnabled(), label);
			const stamp = await follow.getAttribute('data-stamp');
			if (stamp && !resumedRows.has(stamp[0])) {
				resumedRows.add(stamp[0]);
				if (stamp[0] === '1') await tap(page.locator('[data-close-stock]'));
				else await hit('Finish');
				assert.equal(await page.locator('button[data-stamp]').count(), 0);
				assert.equal(await follow.getAttribute('data-pad'), '1');
				await page.waitForFunction(reachable);
				await tap(follow);
				assert.equal(await follow.getAttribute('data-stamp'), stamp);
			}
			if (index === 1) {
				assert(await follow.evaluate((e, s) => e.matches(s), guided[i]), label + ' instead of ' + guided[i]);
				if (i === 2) {
					// A real sender with a missing wire is a useful failed experiment.
					assert(await page.locator('.transport .play').isEnabled());
					assert(await page.locator('.transport .finish').isEnabled());
					assert(await page.locator('.transport input[aria-label="Replay"]').isEnabled());
				}
				steps++;
				if (i === 2 || i === build.length + firstLink.length) {
					// Reload after picking the next tool. The previous machine or cable
					// must survive, but the unfinished edit should be cleared.
					await tap(follow);
					await page.reload({ waitUntil: 'networkidle' });
					assert(await follow.evaluate((e, s) => e.matches(s), guided[i]), label);
				}
			}
			if (!phone || index === 1) {
				await page.waitForFunction(reachable);
				await page.waitForFunction(anchored);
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
			if (local) {
				const controls = [
					'▶ Run', 'Increase CPU speed', 'Increase CPU speed', 'Finish',
					'Node.js · Fit parts', 'Remove Blender', 'Node.js · Remove module',
					'Build Blender', 'Place Blender', 'Decrease CPU speed', 'Decrease CPU speed',
					'Increase Workers', 'Fiber', 'Blender · Fiber', 'RabbitMQ · Fiber',
					'▶ Run', 'Increase Workers', '▶ Run',
				];
				assert.equal(label, controls[i], 'Follow the real host tool and worker subscription');
				const targets = page.getByRole('button', { name: 'Targets', exact: true });
				if (i === 4) assert.match(await targets.innerText(), /Lookups in 80 ms · 0 < 4/);
				if (i === 16) assert.match(await targets.innerText(), /Jobs on time · 3 < 4/);
				if (i === 6 && !phone) {
					await page.locator('.prompt button').press('Enter');
					assert(await follow.evaluate((el) => el === document.activeElement));
				}
			}
			if (stack && i === 0 && phone) {
				await page.setViewportSize({ width: 320, height: 568 });
			}
			if (index === 1 || (stack && i === 0)) {
				// The cue brings its button on screen but never performs the edit.
				if (phone) await tap(page.locator('.prompt button'));
				else await page.locator('.prompt button').press('Enter');
				assert(await follow.evaluate((el) => el === document.activeElement), label);
				assert(await page.evaluate(reachable), label);
			}
			if (!phone && index === 1 && i === 1) {
				// Moving a foundation leaves its size unchanged. Its pointer must follow.
				const before = await follow.boundingBox();
				await page.keyboard.press('ArrowRight');
				assert((await follow.boundingBox()).x > before.x);
				await page.waitForFunction(anchored);
			}
			if (!phone && (index === 1 || (local && i === 6))) await page.keyboard.press('Enter');
			else await tap(follow);
			if (stack && i === 1 && phone) await page.setViewportSize({ width: 390, height: 844 });
			if (['▶ Run', 'Replay', 'Resume'].includes(label)) {
				if (index === 1 && !paused) {
					paused = true;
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
	assert.equal(steps, guided.length);
	assert.deepEqual([...resumedRows], ['1', '2']);
	assert(paused);
	await page.getByText(/Tutorial complete/).waitFor();
	await tap(page.getByRole('link', { name: 'Play campaign' }));
	for (const i of [0, 1, 2]) await page.locator('[data-pad="' + i + '"]').waitFor();
	await tap(page.locator('[data-remove]'));
	assert.deepEqual(await page.locator('[data-cut]').evaluateAll((els) => els.map((el) => el.dataset.cut)), ['0']);
	assert.equal(await save(), original);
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
