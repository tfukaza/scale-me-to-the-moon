// Test the normal controls in fresh browser contexts. Solutions stay in test files.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = (process.env.YARD_URL || 'http://127.0.0.1:5197') + '/preview/pallet-works';
const browser = await chromium.launch();
async function run(width, height, deviceScaleFactor) {
	const phone = width < 500;
	const page = await browser.newPage({
		viewport: { width, height },
		deviceScaleFactor,
		hasTouch: phone,
		reducedMotion: 'reduce',
	});
	const errors = [];
	// Keep the same running build while other desktop checks edit the checkout.
	await page.routeWebSocket('**/*', () => {});
	page.on('pageerror', (err) => errors.push(err.message));
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});
	page.setDefaultTimeout(5500);
	const click = (element) => (phone ? element.tap() : element.click());
	const press = (name) => click(page.getByRole('button', { name, exact: true }));
	const pick = (selector) => click(page.locator(selector));
	const menu = '[data-shift^="kits/"]';
	await page.goto(base, { waitUntil: 'networkidle' });
	await pick('.pick');
	await press('Junior kits');
	assert.equal(await page.locator(menu).count(), 52);
	await pick('[data-shift="kits/app-outages/1"]');
	const plans = await page.evaluate(async () => {
		const src = '/src/lib/pallet/works/';
		const { juniorKits } = await import(src + 'catalog.ts');
		const { juniorWins } = await import(src + '__tests__/junior-wins.ts');
		const { passes } = await import(src + 'playback.ts');
		return juniorKits.map(({ card, level, measure }, i) => {
			const key = card.id + '/' + card.goal;
			const prev = juniorKits[i - 1]?.card;
			const transferable =
				card.goal > 1 &&
				card.sockets.length === prev.sockets.length &&
				card.sockets.every((s, j) => s === prev.sockets[j]);
			const prior = transferable ? juniorWins[prev.id + '/' + prev.goal] : undefined;
			return {
				key,
				level,
				goal: card.goal,
				title: card.title,
				start: card.start,
				win: juniorWins[key],
				transfer: prior ? measure(prior).checks.every(passes) : null,
				slots: card.sockets.map((s) => ({ pad: s.pad, bits: (s.toggles ?? s.symbols)?.length })),
			};
		});
	});
	const finish = async (ok) => {
		await press('Finish');
		await page.locator('.result').waitFor();
		assert.equal(await page.locator('.result.passed').count(), Number(ok));
		assert(
			await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			'horizontal overflow',
		);
	};
	for (const [i, plan] of plans.entries()) {
		try {
			assert.equal(await page.locator('h1').innerText(), plan.title);
			assert((await page.locator('.title').innerText()).includes('Junior kits · ' + plan.level + '/25'));
			if (plan.transfer !== null) {
				assert.match(await page.locator('.order').innerText(), /carried over/);
				await finish(plan.transfer);
				await press('Starter');
			}
			if (i === 0) {
				await press('Run packet');
				await page.waitForTimeout(175);
				await press('Pause packet');
				await press('Run packet');
			}
			await finish(false);
			let open = -1;
			for (const [j, value] of plan.win.entries()) {
				if (plan.start[j] === value) continue;
				const { pad, bits } = plan.slots[j];
				if (open !== pad) {
					await pick('[data-pad="' + pad + '"]');
					open = pad;
				}
				await pick('[data-slot="' + j + '"]');
				if (bits && value < 1 << bits) {
					for (let k = 0; k < bits; k++)
						if ((value ^ (plan.start[j] < 1 << bits ? plan.start[j] : 0)) & (1 << k))
							await pick('[data-bit="' + k + '"]');
				} else await pick('[data-part="' + value + '"]');
			}
			await finish(true);
			if (i === 0) {
				await press('Undo');
				await finish(false);
				await pick('[data-pad="3"]');
				await pick('[data-part="1"]');
				await finish(true);
				await press('Compare earlier board');
				assert.equal(await page.locator('h1').innerText(), 'One outage at a time');
				await press('Try Junior kits');
				await finish(true);
			}
			if (plan.key === 'viral-link/1') {
				await press('Tray 1 / 2 →');
				assert.match(await page.locator('.contents').innerText(), /814\//);
				await press('Order');
				assert.equal(await page.locator('.contents').innerText(), 'Empty pallet');
			}
			if (i + 1 < plans.length) await press(plans[i + 1].goal === 1 ? 'Next chapter →' : 'Next goal →');
			console.log(
				width,
				plan.key,
				'failed then cleared',
				plan.transfer === null ? '' : 'prior ' + plan.transfer,
			);
		} catch (e) {
			console.error(width, plan.key, (await page.locator('body').innerText()).slice(0, 1600));
			throw e;
		}
	}
	await pick('.pick');
	assert.equal(await page.locator(menu).filter({ hasText: '✓' }).count(), 52);
	await page.reload({ waitUntil: 'networkidle' });
	await finish(false);
	assert.deepEqual(errors, []);
	await page.close();
}
try {
	if (process.argv.includes('--desktop')) await run(1280, 900, 1);
	else await Promise.all([run(1280, 900, 1), run(390, 844, 1.5)]);
} finally {
	await browser.close();
}
