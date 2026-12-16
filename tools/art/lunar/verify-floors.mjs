// Run The late search through the visible controls. Both devices start with an empty save.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { buildMissing, openRack } from './construction.mjs';

const browser = await chromium.launch();
const A = 2,
	B = 3;

async function check(phone) {
	const page = await browser.newPage({
		viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 768 },
		hasTouch: phone,
		deviceScaleFactor: phone ? 2.625 : 1.25,
	});
	await page.routeWebSocket('**/*', () => {});
	page.setDefaultTimeout(6500);
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.stack));
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});

	const tap = (target) => (phone ? target.tap() : target.click());
	const hit = (name) => tap(page.getByRole('button', { name, exact: true }));
	const bay = (slot) => page.locator('[data-module-slot="' + slot + '"]');
	const scale = (pad) => page.locator('[data-floor-scale="' + pad + '"]');
	const replay = page.getByRole('slider', { name: 'Replay', exact: true });
	const preview = () => page.locator('.inspect').innerText();
	async function equip(slot, part) {
		await tap(page.locator('[data-module-part="' + part + '"]'));
		await tap(bay(slot));
		assert((await bay(slot).getAttribute('aria-label')).includes(part), part + ' in slot ' + slot);
	}
	async function route(slot, pad) {
		await tap(bay(slot));
		await tap(page.locator('[data-pad="' + pad + '"]'));
	}
	async function layout(a, b, cpus) {
		for (const [pad, floors, label] of [
			[A, a, 'Node.js A'],
			[B, b, 'Node.js B'],
		]) {
			const button = scale(pad);
			const host = page.locator('.host').filter({ has: button });
			assert.equal(await host.getAttribute('data-floors'), String(floors));
			assert.equal(await button.getAttribute('aria-pressed'), String(floors === 2));
			const text = await button.getAttribute('aria-label');
			assert(text.includes(label), text);
			assert.match(text, floors === 2 ? /remove/i : /copy/i);
			// The phone board scrolls vertically. Its fixed rack must not
			// intercept the latch and the label must remain a separate target.
			await button.scrollIntoViewIfNeeded();
			assert(
				await button.evaluate((el, pad) => {
					const r = el.getBoundingClientRect();
					const name = document.querySelector('[data-pad="' + pad + '"]').getBoundingClientRect();
					return (
						r.left >= name.right &&
						Math.abs(r.top + r.height / 2 - name.top - name.height / 2) < 2 &&
						r.top >= 0 &&
						r.right <= innerWidth &&
						r.bottom <= innerHeight &&
						el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
					);
				}, pad),
				text + ' clipped or obscured',
			);
		}
		assert((await page.locator('.caption').innerText()).includes('CPU ' + cpus + '/3'));
	}
	async function finish(passed) {
		await hit('Finish');
		await page.locator('.result').waitFor();
		assert.equal(await page.locator('.result.passed').count(), Number(passed));
		assert(
			await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			'horizontal overflow',
		);
	}
	async function checkOutage(ms, offline, active) {
		await replay.evaluate((slider, t) => {
			slider.valueAsNumber = t;
			slider.dispatchEvent(new Event('input', { bubbles: true }));
		}, ms);
		const down = page.locator('.host[data-offline] [data-floor-scale]');
		assert.equal(await down.getAttribute('data-floor-scale'), String(offline));
		const working = await page
			.locator('[data-working]')
			.evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.moduleSlot)));
		assert.deepEqual(working, active, 'working during outage at ' + ms);
	}

	await page.goto(site + '/campaign?chapter=night&goal=2&extra=1', { waitUntil: 'networkidle' });
	assert.equal(await page.locator('h1').innerText(), 'The late search');
	assert.equal(await page.locator('[data-floor-scale]').count(), 2);
	await layout(1, 1, 3);

	// Two Assemblers on the same failing host meet the rush but neither can
	// cover maintenance. Both requested jobs are routed to an offline host.
	await route(1, B);
	await equip(5, 'Empty');
	await tap(scale(A));
	await layout(2, 1, 3);
	await checkOutage(328, A, []);
	await checkOutage(640, B, []);
	await finish(false);
	assert.match(await preview(), /No live host/);
	assert.equal(await page.locator('.checks .met').count(), 2);
	await tap(scale(A));
	await layout(1, 1, 2);
	await hit('Undo');
	await layout(2, 1, 3);

	// Reverse the traffic. One Assembler on B now covers maintenance, but a
	// second is required for the rush. Leave its first socket vacant.
	await hit('Starter');
	await route(0, A);
	await route(0, B);
	await route(1, A);
	await equip(2, 'Filter');
	await equip(4, 'Empty');
	await layout(1, 1, 2);
	await finish(false);
	assert.match(await preview(), /Wait 64 ms · 112 ms · 32 ms late/);
	await tap(scale(B));
	await layout(1, 2, 3);

	// Three independent jobs finish at the same instant, including one
	// on the copied right-hand CPU. Its receipt should name the lower floor.
	await hit('Show settings');
	for (const [worker, slot, floor] of [
		['A · CPU 1', 2, 'top'],
		['B · CPU 2', 5, 'top'],
		['B · Lower · CPU 2', 5, 'lower'],
	]) {
		await hit('Next box');
		assert.equal(await replay.inputValue(), '48');
		assert((await preview()).includes(worker), worker);
		assert.equal(await bay(slot).getAttribute('data-selected-floor'), floor);
	}
	await hit('Show settings');
	await checkOutage(328, A, [5]);
	await checkOutage(640, B, [2]);
	await finish(true);
	assert.match(await page.locator('.result').textContent(), /A · 1 CPU · B · 2 CPU/);

	await page.reload({ waitUntil: 'networkidle' });
	await layout(1, 2, 3);
	await finish(true);
	await tap(scale(B));
	await layout(1, 1, 2);
	await finish(false);
	assert.match(await preview(), /32 ms late/);
	await hit('Undo');
	await layout(1, 2, 3);

	// Every top edit modifies both floors. Adding a second module costs
	// two CPUs, replacing the only Assembler leaves no package worker.
	await equip(4, 'Assembler');
	await layout(1, 2, 5);
	await finish(false);
	assert.equal(await page.locator('.caption .excess').innerText(), 'CPU 5/3');
	assert.equal(await page.locator('.checks .met').count(), 2);
	await hit('Undo');
	await layout(1, 2, 3);
	await equip(5, 'Filter');
	await layout(1, 2, 3);
	await finish(false);
	assert.match(await preview(), /B has no Assembler/);
	await hit('Undo');
	await finish(true);

	await page.goto(site + '/campaign?chapter=sharding&goal=1', { waitUntil: 'networkidle' });
	await buildMissing(page, tap);
	await openRack(page, 1, tap);
	await bay(3).waitFor();
	assert.equal(await page.locator('[data-floor-scale]').count(), 0);
	assert.deepEqual(errors, []);
	await page.close();
	console.log(
		(phone ? 'Phone' : 'Desktop') + ' · stacked CPUs, lease, maintenance, receipts, undo and reload passed',
	);
}

try {
	await check(false);
	if (!process.argv.includes('--desktop')) await check(true);
} finally {
	await browser.close();
}
