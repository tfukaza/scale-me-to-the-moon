// Play through a dense build by pointer. Each run uses a private save.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { sample } from './sample-cadence.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	page.setDefaultTimeout(6000);
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	await page.goto(site + '/workshops/eclipse-relay', { waitUntil: 'networkidle' });
	const click = (name) => page.getByRole('button', { name, exact: true }).click();
	const rooms = page.locator('.rooms button');
	const pad = (i) => page.locator('[data-pad="' + i + '"]');
	const wire = async (a, b) => {
		await pad(a).click();
		await pad(b).click();
	};
	const add = async (i, broker) => {
		await page.locator('[data-build="' + i + '"]').click();
		if (i === 25) {
			assert(await page.locator('[data-foundation="25"]').evaluate(b => b === document.activeElement));
			await page.keyboard.press('ArrowRight');
			await page.keyboard.press('Enter');
		} else await page.locator('[data-foundation="' + i + '"]').click();
		await wire(i, broker);
		assert.match(await pad(i).innerText(), /No output/);
		await wire(i, broker + 1);
	};
	const result = async (n, first, second, rent) => {
		await click('Finish');
		const text = await page.locator('.console').innerText();
		console.log(text.replaceAll('\n', ' '));
		assert(text.includes(n + ' online'));
		assert(text.includes('$' + rent + ' '));
		assert(text.includes('First cut ' + first + '/96'));
		assert(text.includes('Second cut ' + second + '/96'));
		assert.equal(text.includes('✓ On air'), first === 96 && second === 96 && rent <= 324);
	};
	const trail = async (selector, path, scope = '.site-result') => {
		const button = page.locator(scope + ' ' + selector);
		const route = await button.getAttribute('title');
		assert.match(route, path);
		await button.click();
		const chosen = page.locator('.entry.chosen');
		await chosen.waitFor({ state: 'visible' });
		assert((await chosen.innerText()).includes(route));
		assert(await chosen.evaluate(el => {
			const b = el.getBoundingClientRect();
			return b.top >= 0 && b.bottom <= innerHeight;
		}), 'Focused clip should be visible');
		await page.keyboard.press('Escape');
		await chosen.waitFor({ state: 'hidden' });
	};
	const replay = page.getByRole('slider', { name: 'Replay' });
	const time = () => replay.inputValue();
	const seek = async (t) => {
		await replay.evaluate((el, n) => {
			el.valueAsNumber = n;
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}, t);
		assert.equal(Number(await time()), t);
	};
	const live = page.locator('.live-cuts');
	const load = (i) => pad(i).locator('.loads').innerText().then(text => text.replaceAll(/\s/g, ''));
	await seek(1);
	await click('Receipts');
	assert.equal(await page.locator('.entry').filter({ hasText: /waited/ }).count(), 0);
	await page.keyboard.press('Escape');
	await seek(271);
	assert.equal(await live.count(), 0);
	assert.equal(await load(0), '14·10');
	await click('Resume');
	await live.waitFor({ state: 'visible' });
	await click('Pause');
	assert(Number(await time()) >= 272);
	assert.match(await live.innerText(), /First cut 84\/96/);
	await seek(272);
	assert.equal(await load(0), '13/14·10');
	assert.match(await live.innerText(), /Second cut due 872 ms/);
	assert.equal(await live.locator('button').count(), 0, 'Clip #14 is still processing');
	await click('Targets');
	assert.equal(await page.locator('.test b').count(), 1);
	await page.keyboard.press('Escape');
	await seek(328);
	await trail('button', /Clip #14 .*56 ms late/, '.live-cuts');
	await seek(871);
	assert.equal(await load(0), '13/14·10');
	await seek(872);
	assert.equal(await load(0), '13/14·10/10');
	assert.match(await live.innerText(), /Second cut 81\/96/);
	assert.equal(await page.locator('.site-result').count(), 0);
	await seek(271);
	assert.equal(await live.count(), 0);
	assert.equal(await page.locator('.rooms .missed').count(), 0);
	await result(60, 84, 81, 273);
	await trail('button:not(.missed)', /Clip #14 .*RabbitMQ A .*→ FFmpeg .*→ S3 .*56 ms late/);
	await wire(0, 16);
	await click('Finish');
	assert.match(await page.locator('.site-result').innerText(), /S3 B wait/);
	await click('Increase Upload lanes B');
	await wire(4, 9);
	await wire(7, 9);
	await rooms.nth(1).click();
	await add(25, 18);
	await add(26, 18);
	await click('Increase Upload lanes C');
	for (const [a, b] of [[31, 18], [33, 18], [22, 27], [25, 27]]) await wire(a, b);
	await rooms.nth(2).click();
	await add(52, 45);
	for (const i of [39, 40, 42, 43]) await wire(i, 45);
	await click('Increase Upload lanes F');
	await rooms.nth(3).click();
	await add(69, 63);
	await seek(272);
	assert.equal(await page.locator('.rooms .missed').count(), 1);
	assert.equal(await live.locator('button').count(), 0, 'No late upload receipt at the cut');
	await seek(284);
	await trail('button', /Clip #60 .*S3 E .*60 ms wait.*12 ms late/, '.live-cuts');
	await result(64, 95, 95, 320);
	// Different source feeds can miss at the same borrowed worker's store.
	await trail('button.missed:first-of-type', /Clip #60 .*RabbitMQ E → FFmpeg E6 → S3 E .*60 ms wait.*12 ms late/);
	await trail('button.missed:nth-of-type(2)', /Clip #168 .*RabbitMQ F → FFmpeg E6 → S3 E .*60 ms wait.*12 ms late/);
	await click('Increase Upload lanes E');
	await result(64, 96, 96, 324);
	await click('Increase Upload lanes H');
	await result(64, 96, 96, 328);
	await click('Undo');
	await result(64, 96, 96, 324);
	await click('Remove building or cable');
	await pad(69).click();
	await result(63, 94, 94, 318);
	await click('Undo');
	await result(64, 96, 96, 324);
	await page.reload({ waitUntil: 'networkidle' });
	await result(64, 96, 96, 324);
	assert.equal(await page.locator('[data-pad]').count(), 64);
	assert.equal(await page.evaluate(() => localStorage.getItem('moon-rocket-campaign-v1')), null);
	// Service switches group existing lines only. They must survive a
	// reload without changing the bill, deadline, simulation or verdict.
	const bay = n => page.locator('[data-switch-owner="0"][data-bay="' + n + '"]');
	const original = await time();
	for (const n of [0, 2]) {
		await click('Switch');
		await pad(0).click();
		await bay(n).click();
		assert.equal(await time(), original);
	}
	await result(64, 96, 96, 324);
	await page.reload({ waitUntil: 'networkidle' });
	await click('Remove building or cable');
	assert.equal(await page.locator('[data-switch-owner]').count(), 2);
	await bay(0).click();
	await click('Undo');
	await click('Remove building or cable');
	assert.equal(await page.locator('[data-switch-owner]').count(), 2);
	await click('Remove building or cable');
	await result(64, 96, 96, 324);
	await click('Replay');
	const floor = ['.field canvas'];
	await sample(page, floor, 2350);
	await click('Pause');
	const at = await time();
	await sample(page, floor, 420, true);
	assert.equal(await time(), at);
	await click('Resume');
	await sample(page, floor, 1550);
	assert(Number(await time()) > Number(at));
	await page.setViewportSize({ width: 1024, height: 670 });
	await seek(271);
	const top = () => page.locator('.field').evaluate(el => el.getBoundingClientRect().top);
	const y = await top();
	await seek(272);
	assert.match(await live.innerText(), /First cut 96\/96/);
	assert.equal(await top(), y);
	await seek(872);
	assert.equal(await live.locator('.good').count(), 2);
	assert.equal(await top(), y);
	await result(64, 96, 96, 324);
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
