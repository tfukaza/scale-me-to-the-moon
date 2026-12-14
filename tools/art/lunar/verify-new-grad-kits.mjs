// Run from this folder against the study Vite server. Fixtures are test data,
// never loaded by the player's page. Only the normal controls edit a board.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const url = (process.env.YARD_URL || 'http://127.0.0.1:5197') + '/preview/pallet-works?mode=kits';
const browser = await chromium.launch();
async function course(width, height, deviceScaleFactor) {
	const phone = width < 500;
	const errors = [];
	const page = await browser.newPage({
		viewport: { width, height },
		deviceScaleFactor,
		hasTouch: phone,
		reducedMotion: 'reduce',
	});
	page.on('pageerror', (e) => errors.push(e.stack));
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});
	page.setDefaultTimeout(3500);
	await page.goto(url, { waitUntil: 'networkidle' });
	await page.locator('[data-pad="1"]').waitFor();
	const plans = await page.evaluate(async () => {
		const directory = '/src/lib/pallet/works/';
		const { kitShifts } = await import(directory + 'catalog.ts');
		const { passes } = await import(directory + 'playback.ts');
		const pins = {};
		for (const [file, name] of [
			['line', 'line'],
			['path', 'path'],
			['stamps', 'stamp'],
			['records', 'record'],
		])
			Object.assign(pins, (await import(directory + '__tests__/kit-' + file + '-fixture.ts'))[name + 'Wins']);
		return kitShifts.map(({ card: c, level, chapter, measure }, index) => {
			const previous = kitShifts[index - 1]?.card;
			let wins = 0,
				incomplete = 0,
				late = 0;
			const combinations = c.sockets.reduce((n, s) => n * s.options.length, 1);
			for (let index = 0; index < combinations; index++) {
				let code = index;
				const settings = c.sockets.map((s) => {
					const v = code % s.options.length;
					code = Math.floor(code / s.options.length);
					return v;
				});
				const r = measure(settings);
				if (!r.checks.every(passes)) continue;
				wins++;
				if (r.marks.some((m) => m.slip && !m.slip.complete)) incomplete++;
				if (r.marks.some((m) => m.slip?.late)) late++;
			}
			const sweep = { wins, incomplete, late, combinations };
			const key = c.id + '/' + c.goal;
			const good = pins[key];
			const sample = (p) => {
				const run = measure(p);
				return {
					values: run.checks.map((k) => k.value),
					passed: run.checks.every(passes),
					boxes: run.marks.filter((m) => m.slip).length,
				};
			};
			const prior = pins[c.id + '/' + (c.goal - 1)];
			const transfer =
				prior && prior.length === good.length && c.sockets.every((s, i) => s === previous.sockets[i])
					? sample(prior)
					: null;
			const baseline = measure(c.start);
			return {
				key,
				level,
				chapter,
				title: c.title,
				goal: c.goal,
				sweep,
				start: c.start,
				good,
				slots: c.sockets.map((s) => ({ pad: s.pad, bits: (s.symbols ?? s.toggles)?.length })),
				targets: baseline.checks.map((k) => [k.name, k.max ? '≤' : '≥', k.target, k.unit ?? '']),
				starter: sample(c.start),
				win: sample(good),
				transfer,
			};
		});
	});
	assert.equal(plans.length, 36);
	const click = async (locator) => (phone ? locator.tap() : locator.click());
	const press = (name) => click(page.getByRole('button', { name, exact: true }));
	const selector = (s) => click(page.locator(s));
	for (const [index, plan] of plans.entries()) {
		try {
			assert.equal(await page.locator('h1').innerText(), plan.title);
			if (plan.transfer) {
				assert.match(await page.locator('.order').innerText(), /carried over/);
				await press('Finish');
				assert.equal(await page.locator('.result.passed').count(), Number(plan.transfer.passed));
				await press('Starter');
			}
			assert.equal(plan.starter.passed, false, plan.key);
			assert.equal(plan.win.passed, true, plan.key);
			assert.equal(plan.sweep.incomplete, 0, 'passing shipment with missing or extra cargo');
			assert(plan.sweep.wins > 0 && plan.sweep.wins < plan.sweep.combinations);
			assert(plan.win.boxes > 0, plan.key + ' missing order slips');
			await press('Finish');
			await page.locator('.result').waitFor();
			assert.equal(await page.locator('.result.passed').count(), 0);
			const order = page.locator('.order');
			if (plan.key === 'fulfillment/3') {
				const pixels = () => page.locator('.cutaway canvas').evaluate((c) => c.toDataURL());
				const stock = await pixels();
				assert.match(await order.innerText(), /Held #2 · Payment missing/);
				await press('Next box');
				assert.match(await order.innerText(), /Held #3 · Stock missing/);
				assert.notEqual(await pixels(), stock);
				await press('Previous box');
				assert.equal(await pixels(), stock);
			}
			if (plan.key === 'short-links/2') assert.match(await order.innerText(), /35 ms/);
			if (plan.key === 'morning-edition/2') {
				assert.match(await order.innerText(), /Rae/);
				await press('Last save');
				assert.match(await order.innerText(), /Save receipt/);
				await press('Delivery');
				assert.match(await order.innerText(), /Missing Nozzle/);
			}
			if (plan.key === 'unexpected-query/1') {
				await press('Fetched parts');
				assert.match(await order.innerText(), /90 discarded/);
				await press('Delivery');
			}
			if (await page.getByRole('button', { name: 'Trace box', exact: true }).count()) {
				await press('Trace box');
				await press('Order');
				assert((await page.locator('.contents').innerText()).length);
				await press('Delivery');
				await press('Finish');
			}
			let pad = -1;
			for (const [j, value] of plan.good.entries()) {
				if (plan.start[j] === value) continue;
				const slot = plan.slots[j];
				if (pad !== slot.pad) {
					pad = slot.pad;
					await selector('[data-pad="' + pad + '"]');
				}
				await selector('[data-slot="' + j + '"]');
				if (slot.bits && value < 1 << slot.bits) {
					for (let k = 0; k < slot.bits; k++)
						if ((value ^ (plan.start[j] < 1 << slot.bits ? plan.start[j] : 0)) & (1 << k))
							await selector('[data-bit="' + k + '"]');
				} else await selector('[data-part="' + value + '"]');
			}
			await press('Finish');
			await page.locator('.result.passed').waitFor();
			assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page overflow');
			if (plan.key === 'product-catalog/3') {
				await press('Stored row');
				assert.match(await order.innerText(), /Tank tag/);
				assert.match(await order.innerText(), /Missing Fuel tank/);
				await press('Delivery');
				assert.match(await order.innerText(), /Fuel tank 1 v2/);
			}
			if (plan.key === 'dispatch/1') assert.match(await order.innerText(), /Tanks in 6 s 5 \/ 5/);
			if (plan.key === 'unexpected-query/1') {
				const next = page.locator('.comparison button').filter({ hasText: 'Tray 1 / 2' });
				await click(next);
				assert.equal(
					await page
						.locator('.contents')
						.innerText()
						.then((t) => t.split(' · ').length),
					4,
				);
			}
			if (index === 0) {
				await press('Compare earlier board');
				assert.equal(await page.locator('h1').innerText(), 'The return trip');
				await press('Try New Grad kits');
				await press('Finish');
				await page.locator('.result.passed').waitFor();
			}
			if (index + 1 < plans.length) await press(plans[index + 1].goal === 1 ? 'Next chapter →' : 'Next goal →');
			else assert.equal(await page.locator('.result button').filter({ hasText: 'Next chapter' }).count(), 0);
			console.log(
				width,
				plan.key,
				plan.starter.values.join(','),
				'→',
				plan.win.values.join(','),
				plan.transfer ? (plan.transfer.passed ? 'carry wins' : 'carry fails') : '',
			);
		} catch (e) {
			console.error('At', plan.key, (await page.locator('body').innerText()).slice(0, 1100));
			throw e;
		}
	}
	await selector('.pick');
	assert.equal(await page.locator('[data-shift^="kits/"]').count(), 36);
	assert.equal(await page.locator('[data-shift^="kits/"]').filter({ hasText: '✓' }).count(), 36);
	assert.deepEqual(errors, []);
	await page.close();
	return plans;
}
try {
	const first = await course(1280, 910, 1.25);
	const second = await course(390, 844, 2.625);
	assert.deepEqual(first, second);
	if (process.env.KIT_PROOF) await writeFile(process.env.KIT_PROOF, JSON.stringify(first, null, 2) + '\n');
	console.log(
		'Verified 36 starts and solutions at both sizes. Completed marks, comparison and course order agree.',
	);
} finally {
	await browser.close();
}
