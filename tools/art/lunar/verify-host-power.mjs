// Verify the actual power taps before the outage, during it and after
// a rewind. A different feed helps replicas but can strand a local disk.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	page.setDefaultTimeout(6500);
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
	const click = name => page.getByRole('button', { name, exact: true }).click();
	const plugs = page.locator('[data-power-zone]');
	const tap = page.locator('[data-power-zone]:enabled');
	async function chapter(title) {
		await click('Chapters');
		const search = page.getByRole('searchbox');
		await search.fill(title);
		await search.press('Enter');
		await page.getByRole('heading', { name: title, exact: true }).waitFor();
	}
	async function finish(text) {
		await click('Finish');
		assert.match(await page.locator('main').innerText(), text);
	}
	async function plate(ms) {
		await page.getByRole('slider', { name: 'Replay' }).evaluate((el, t) => {
			el.valueAsNumber = t;
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}, ms);
		await page.mouse.move(80, 205);
		await page.waitForTimeout(100);
		assert.equal(await tap.count(), 1);
		return plugs.evaluateAll(buttons => {
			const canvas = document.querySelector('[aria-label="Pallet factory"]');
			const bounds = canvas.getBoundingClientRect();
			const ctx = canvas.getContext('2d');
			return buttons.map(button => {
				const r = button.getBoundingClientRect();
				const x = Math.round((r.x - bounds.x) * canvas.width / bounds.width);
				const y = Math.round((r.y - bounds.y) * canvas.height / bounds.height);
				const shape = [r.x, r.y, r.width, r.height].map(v => Math.round(v * devicePixelRatio));
				const color = Array.from(ctx.getImageData(x + 21, y + 24, 1, 1).data);
				return { zone: button.dataset.powerZone, shape, color };
			});
		});
	}
	await page.goto(site, { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'Play campaign' }).click();
	await chapter('A host goes dark');
	await finish(/1 Pod busy/);
	await click('Increase Base Pods');
	await finish(/96.92%/);
	await click('Next goal →');
	const common = await plate(4000);
	const down = await plate(6750);
	assert.deepEqual(common.map(p => p.zone), ['A', 'A']);
	assert.deepEqual(common.map(p => p.shape.slice(2)), [[37, 43], [37, 43]]);
	assert.deepEqual(common.map(p => p.shape), down.map(p => p.shape));
	for (let i = 0; i < 2; i++) assert.notDeepEqual(common[i].color, down[i].color);
	await finish(/Zone A off · 2 hosts · 0 ready Pods/);
	await tap.click();
	const split = await plate(4000);
	const isolated = await plate(6750);
	assert.deepEqual(split.map(p => p.zone), ['A', 'B']);
	assert.deepEqual(isolated[0], down[0]);
	assert.deepEqual(isolated[1], split[1]);
	await finish(/97.21%/);
	await click('Undo');
	await finish(/Zone A off/);
	await click('H2 · Fit parts');
	await click('B');
	await click('Close parts');
	await finish(/97.21%/);
	await page.reload({ waitUntil: 'networkidle' });
	await finish(/97.21%/);
	await chapter('Find the disk');
	await finish(/H2 in zone B · volume in A/);
	await tap.click();
	await finish(/1 ≥ 1/);
	await click('Undo');
	await finish(/volume in A/);
	await click('Goal 1');
	assert.equal(await plugs.count(), 1);
	assert.equal(await tap.count(), 0);
	assert.deepEqual(errors, []);
	console.log('Two hosts on A, split supply, detached volume, Undo and restored wiring passed.');
} finally {
	await browser.close();
}
