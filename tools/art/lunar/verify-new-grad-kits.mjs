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
	// Keep Vite hot replacement from resetting the isolated playthrough.
	await page.routeWebSocket('**/*', () => {});
	page.on('pageerror', (e) => errors.push(e.stack));
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});
	page.setDefaultTimeout(3500);
	await page.goto(url, { waitUntil: 'networkidle' });
	await page.locator('[data-pad="1"]').waitFor();
	const plans = await page.evaluate(async () => {
		const directory = '/src/lib/pallet/works/';
		const { gradKits: kitShifts } = await import(directory + 'catalog.ts');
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
	async function setPart(pad, slot, value) {
		await selector('[data-pad="' + pad + '"]');
		await selector('[data-slot="' + slot + '"]');
		await selector('[data-part="' + value + '"]');
	}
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
			if (plan.key === 'unexpected-query/1') {
				assert.equal(await page.locator('.contents').innerText(), 'Nose cone 3 · Nozzle 7');
				assert.doesNotMatch(await page.locator('.order').innerText(), /Capsule 73/);
			}
			await press('Finish');
			await page.locator('.result').waitFor();
			assert.equal(await page.locator('.result.passed').count(), 0);
			const order = page.locator('.order');
			if (plan.key === 'blog-data/1') {
				await press('Stored row');
				assert.match(await order.innerText(), /Tank tag 1/);
				assert.doesNotMatch(await order.innerText(), /Missing Fuel tank/);
				await press('Delivery');
			}
			if (plan.key === 'blog-data/2') {
				assert.match(await order.innerText(), /Kits 1\/16 · Lists 1\/16/);
				assert.match(await order.innerText(), /Tag → master v1/);
			}
			if (plan.key === 'catalog/2') {
				assert.match(await order.innerText(), /Kit 19 .*381 ms · late/);
				assert.match(await page.locator('.wait').innerText(), /Pallet 20 .*Disk wait 300 ms/);
				await press('Longest wait');
				assert.match(await page.locator('.slip').innerText(), /33 ms.*Pallet 20/);
				await press('Finish');
			}
			if (plan.key === 'fulfillment/3') {
				const pixels = () => page.locator('.cutaway canvas').evaluate((c) => c.toDataURL());
				const stock = await pixels();
				assert.match(await order.innerText(), /Held #2 · Payment missing/);
				assert.match(await page.locator('.slip').innerText(), /Held #2/);
				assert.equal(await order.getByText('Delivery', { exact: true }).count(), 0);
				await press('Before restart');
				assert.match(await order.innerText(), /2000 ms · Node.js RAM · Payment for #2/);
				assert.equal(await page.locator('.contents').innerText(), 'Solar array 2');
				await press('Held');
				await press('Next box');
				assert.match(await order.innerText(), /Held #3 · Stock missing/);
				assert.notEqual(await pixels(), stock);
				await press('Previous box');
				assert.equal(await pixels(), stock);
				const replay = async (text) => {
					await press('Receipts');
					await click(page.locator('button.entry').filter({ hasText: text }));
				};
				await replay('Payment arrived · #2');
				assert.match(await order.innerText(), /Incoming/);
				assert.equal(await page.locator('.contents').innerText(), 'Solar array 2 v1');
				await replay('RAM · Payment for #2');
				assert.match(await order.innerText(), /Ledger/);
				await press('Order');
				assert.match(await order.innerText(), /Create · Receipt 2/);
				await replay('Restart · RAM cleared');
				assert.match(await order.innerText(), /Empty ledger/);
				await press('Before restart');
				assert.match(await order.innerText(), /Solar array 2 · Fuel tank 3/);
				await replay('RAM · Stock for #2');
				assert.equal(await page.locator('.contents').innerText(), 'Fuel tank 2 v1');
				await press('Finish');
			}
			if (plan.key === 'edge-cdn/2') {
				assert.match(await order.innerText(), /Cache clone v1 · need v2 · 22 ms/);
				await press('Order');
				assert.match(await order.innerText(), /Read · Package \/1 · fixed/);
				assert.equal(await page.locator('.contents').innerText(), 'Empty pallet');
				await press('Delivery');
			}
			if (plan.key === 'short-links/2') {
				assert.match(await order.innerText(), /receipt 35 ms · listed 80 ms/);
				await press('Family list');
				assert.equal(await page.locator('.contents').innerText(), 'Fins 790 · Fins 780 · Fins 770');
				await press('Next box');
				await press('Family list');
				assert.equal(await page.locator('.contents').innerText(), 'Fins 800 · Fins 790 · Fins 780');
				await press('Previous box');
				await press('Family list');
				assert.match(await order.innerText(), /Fins 790 · Fins 780 · Fins 770/);
				await press('Finish');
			}
			if (plan.key === 'morning-edition/2') {
				assert.match(await order.innerText(), /Rae .*Replica clone v1 .*53 ms/);
				assert.doesNotMatch(await order.innerText(), /late/);
				await press('Last save');
				assert.match(await order.innerText(), /Save receipt/);
				await press('Delivery');
				assert.match(await order.innerText(), /Missing Nozzle/);
			}
			if (plan.key === 'unexpected-query/1') {
				assert.match(await order.innerText(), /Cone list · 100 index entries/);
				await press('Fetched parts');
				assert.match(await order.innerText(), /90 discarded/);
				await press('Delivery');
				await click(page.locator('.comparison button').filter({ hasText: 'Tray 1 / 2' }));
				await press('Order');
				assert.equal(await page.locator('.contents').innerText(), 'Nose cone 3 · Nozzle 7');
				await press('Delivery');
			}
			if (plan.key === 'unexpected-query/2') assert.match(await order.innerText(), /waited 138 ms · 216 ms/);
			if (plan.key === 'public-market/1') {
				assert.match(await order.innerText(), /Unauthorized/);
				await press('Order');
				assert.match(await order.innerText(), /Read · Blueprint Fuel tank T · Jo/);
				assert.equal(await page.locator('.contents').innerText(), 'Empty pallet');
				await press('Delivery');
			}
			if (plan.key === 'blog/2') {
				assert.match(await order.innerText(), /evicted at 287 ms · 70 ms/);
				await press('Cache at read');
				assert.match(await order.innerText(), /320 ms · Next out first · \/2 → \/3/);
				await press('Delivery');
			}
			if (plan.key === 'night/3') assert.match(await order.innerText(), /A sent C · 856 ms · 820 ms in line/);
			if (plan.key === 'premiere/2') {
				assert.match(await order.innerText(), /No private route to S3 from A/);
				await press('Local copy');
				assert.match(await order.innerText(), /4000 ms .*Encoder A/);
				await press('Blocked');
			}
			if (plan.key === 'seats/1') {
				await press('Order');
				assert.match(await order.innerText(), /Create · Receipt A1 · Bo · East · hold H2/);
				assert.equal(await page.locator('.contents').innerText(), 'Empty pallet');
				await press('Before write');
				assert.equal(await page.locator('.contents').innerText(), 'Capsule H1');
				await press('Delivery');
			}
			if (await page.getByRole('button', { name: 'Trace box', exact: true }).count()) {
				await press('Trace box');
				await press('Order');
				assert((await page.locator('.contents').innerText()).length);
				await click(
					order
						.locator('.comparison button')
						.filter({ hasText: /^(Delivery|Held|Processing|Refused|Encoded|Blocked|Stored|Save receipt)$/ }),
				);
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
			if (plan.key === 'catalog/1') {
				await setPart(2, 0, 2);
				await press('Finish');
				assert.match(await order.innerText(), /Lease credits ≤ 14 · 20/);
				await press('Undo');
				await press('Finish');
				await page.locator('.result.passed').waitFor();
			}
			if (plan.key === 'catalog/2') {
				assert.match(await page.locator('.wait').innerText(), /Query 48 → 32 ms/);
				assert.match(await order.innerText(), /341 ms .*4 busy at admission/);
			}
			if (plan.key === 'guestbook/1') {
				await press('Extra shift · The second host');
				assert.match(await order.innerText(), /carried over/);
				assert.match(page.url(), /extra=1&mode=kits/);
				await press('Finish');
				assert.match(await order.innerText(), /Saved at SQLite A v2 → SQLite B clone v1/);
				assert.match(await order.innerText(), /Missing Nozzle .*Fins 1 v1/);
				await press('Last save');
				assert.match(await order.innerText(), /Host A .*Save receipt · SQLite A v2/);
				assert.match(await order.innerText(), /Nozzle 1 v2/);
				await press('Delivery');
				await setPart(2, 1, 0);
				await press('Finish');
				assert.match(await order.innerText(), /SQLite B clone v1/);
				await setPart(3, 0, 0);
				for (const i of [1, 3]) assert.match(await page.locator('[data-pad="' + i + '"]').innerText(), /Remote/);
				await press('Finish');
				await page.locator('.result.passed').waitFor();
				assert.match(await order.innerText(), /Host B .*PostgreSQL clone v2 · 53 ms/);
				assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
				await press('Original load');
				await press('Finish');
				await page.locator('.result.passed').waitFor();
				assert.match(await order.innerText(), /SQLite clone v2 · 45 ms/);
			}
			if (plan.key === 'blog-data/2') {
				assert.match(await order.innerText(), /Kits 16\/16 · Lists 16\/16/);
				assert.match(await order.innerText(), /Kit 0 .*Row v1 .*32 ms/);
				await press('Next box');
				assert.match(await order.innerText(), /Tank 1 · Index · 5 rows checked/);
				assert.match(await order.innerText(), /Nose cone 72 .*Nose cone 69 .*Nose cone 66/);
				await press('Finish');
			}
			if (plan.key === 'product-catalog/3') {
				assert.match(await order.innerText(), /Kit 149 .*Tag → master v2/);
				await press('Stored row');
				assert.match(await order.innerText(), /Tank tag/);
				assert.doesNotMatch(await order.innerText(), /Missing Fuel tank/);
				await press('Delivery');
				assert.match(await order.innerText(), /Fuel tank 1 v2/);
				await press('Next box');
				assert.match(await order.innerText(), /Kit 148 .*Tag → master v1/);
				assert.match(await order.innerText(), /Fuel tank 2 v1/);
				await press('Finish');
				await setPart(2, 1, 2);
				await press('Finish');
				assert.match(await order.innerText(), /101 writes · 100 pending/);
				assert.match(await order.innerText(), /Row v1 → master v2/);
				await press('Stored row');
				assert.match(await order.innerText(), /Embedded tank 1 v1/);
				await press('Delivery');
				await setPart(1, 2, 0);
				await press('Finish');
				assert.equal(await page.locator('.result.passed').count(), 0);
				assert.match(await order.innerText(), /Kit 149 .*Row v1/);
				assert.match(await order.innerText(), /× Fuel tank 1 v1 \(need v2\)/);
				await press('Order');
				assert.match(await order.innerText(), /Read · Package 149/);
				assert.equal(await page.locator('.contents').innerText(), 'Empty pallet');
				assert.doesNotMatch(await order.innerText(), /Row v1/);
				await press('Delivery');
				await press('Undo');
				await press('Finish');
				await page.locator('.result.passed').waitFor();
			}
			if (plan.key === 'morning-edition/2') {
				assert.match(await order.innerText(), /Rae .*PostgreSQL clone v2 · 53 ms/);
				await press('Inspect return');
				assert.match(await order.innerText(), /Rae .*PostgreSQL clone v2/);
				await press('Next box');
				assert.match(await order.innerText(), /Visitor .*Replica clone v1/);
				await press('Next box');
				await press('Next box');
				assert.match(await order.innerText(), /Replica clone v2/);
				await press('Finish');
			}
			if (plan.key === 'dispatch/1') {
				assert.match(await order.innerText(), /Tanks in 6 s 5 \/ 5/);
				assert.match(await order.innerText(), /6 late · both groups/);
				assert.match(await order.innerText(), /Nozzle #15 · Finished in 2000 ms/);
			}
			if (plan.key === 'fulfillment/3') {
				assert.match(await order.innerText(), /ship #2 · Ready/);
				await press('Before restart');
				assert.match(await order.innerText(), /2050 ms · PostgreSQL · Payment for #2/);
				await press('Inspect return');
				assert.match(await order.innerText(), /Fuel tank 2 v1 · Solar array 2 v1/);
				await press('Finish');
			}
			if (plan.key === 'reading-list/2') {
				assert.match(await order.innerText(), /48 box updates · 24 DB lookups/);
				await press('Extra shift · One fewer batch');
				assert.match(await order.innerText(), /carried over/);
				await press('Finish');
				assert.match(await order.innerText(), /Box updates ≤ 32 · 48/);
				const toggleParts = async (bits) => {
					for (const [pad, slot] of [
						[2, 0],
						[1, 2],
					]) {
						await selector('[data-pad="' + pad + '"]');
						await selector('[data-slot="' + slot + '"]');
						for (const bit of bits) await selector('[data-bit="' + bit + '"]');
					}
					await press('Finish');
				};
				await toggleParts([5]);
				assert.match(await order.innerText(), /48 box updates · 48 DB lookups/);
				assert.match(await order.innerText(), /Crew 8 · 178 ms.*read Solar array/);
				await toggleParts([5, 1]);
				await page.locator('.result.passed').waitFor();
				assert.match(await order.innerText(), /32 box updates · 48 DB lookups/);
				assert.match(await order.innerText(), /Crew 8 · 178 ms.*read Fins/);
				await press('Saved box');
				assert.doesNotMatch(await page.locator('.contents').innerText(), /Fins/);
				await press('Inspect return');
				assert.match(await page.locator('.contents').innerText(), /Fins 8 v7/);
				await press('Order');
				assert.match(await order.innerText(), /Read · Package 8/);
				assert.equal(await page.locator('.contents').innerText(), 'Empty pallet');
				await press('Original load');
				await press('Finish');
				assert.match(await order.innerText(), /Crew 8 · 98 ms/);
			}
			if (plan.key === 'edge-cdn/2') {
				assert.match(await order.innerText(), /Purge \/1 · removed v1/);
				assert.match(await order.innerText(), /PostgreSQL clone v2 · 63 ms/);
				await setPart(2, 2, 1);
				await press('Finish');
				assert.equal(await page.locator('.result.passed').count(), 0);
				assert.match(await order.innerText(), /Purge \/1\/v2 · no copy here/);
				assert.match(await order.innerText(), /\/1\/v1 .*Cache clone v1/);
				await press('Last save');
				assert.match(await order.innerText(), /Save receipt · PostgreSQL v2 · \/1\/v2/);
				await press('Undo');
				await press('Finish');
			}
			if (plan.key === 'edge-cdn/3') {
				assert.match(await order.innerText(), /2 origin reads · 1 hit/);
				await press('Order');
				assert.match(await order.innerText(), /Read · Package \/1\/v1 · saved/);
				await press('Next box');
				assert.match(await order.innerText(), /\/1\/v2 .*PostgreSQL clone v2/);
				await press('Next box');
				assert.match(await order.innerText(), /\/1\/v1 .*Cache clone v1/);
				await press('Finish');
				await setPart(3, 0, 0);
				await press('Finish');
				assert.match(await order.innerText(), /Origin reads ≤ 2 · 3/);
				await press('Undo');
				await press('Finish');
			}
			if (plan.key === 'short-links/1') {
				assert.match(await order.innerText(), /Code 800 · 35 ms · list pending/);
				await press('Order');
				assert.match(await order.innerText(), /Create · Blueprint 800/);
				await press('Next box');
				assert.match(await order.innerText(), /Code 800 listed at 80 ms/);
				await press('Finish');
			}
			if (plan.key === 'short-links/2') assert.match(await order.innerText(), /receipt 80 ms · listed 80 ms/);
			if (plan.key === 'unexpected-query/1') {
				assert.match(await order.innerText(), /Intersect · 200 index entries/);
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
			if (plan.key === 'unexpected-query/2')
				assert.match(await order.innerText(), /Paired lookup · 10 index entries/);
			if (plan.key === 'sharding/1') {
				assert.match(await page.locator('[data-pad="1"]').innerText(), /Fins\+Capsule · Fins\+Capsule/);
				await selector('[data-pad="1"]');
				await selector('[data-slot="2"]');
				await selector('[data-bit="1"]');
				await selector('[data-bit="0"]');
				await press('Finish');
				assert.match(await page.locator('[data-pad="1"]').innerText(), /Fins\+Capsule · Cone\+Capsule/);
				await press('Order');
				assert.match(await order.innerText(), /Read · Package 1 · Nose cone stamp/);
				await press('Delivery');
				assert.match(await order.innerText(), /Saved at Owner A v2 → Owner B/);
				await press('Undo');
				await press('Undo');
				await press('Finish');
			}
			if (plan.key === 'public-market/2') {
				assert.match(await order.innerText(), /Owner Ada → Bo · Refused/);
				await press('Order');
				assert.match(await order.innerText(), /Update · Blueprint Nose cone C · Ada/);
				assert.equal(await page.locator('.contents').innerText(), 'Nose cone C v2');
				await press('Before write');
				assert.match(await order.innerText(), /Ada at 208 ms · Owner Bo at 240 ms/);
				assert.equal(await page.locator('.contents').innerText(), 'Nose cone C');
				await press('Refused');
				assert.equal(await page.locator('.contents').innerText(), 'Empty tray');
			}
			if (plan.key === 'blog/2') {
				assert.match(await order.innerText(), /Kit 1 .*Cache clone v1 · 29 ms/);
				await press('Cache at read');
				assert.match(await order.innerText(), /320 ms · Next out first · \/1 → \/3/);
				await press('Extra shift · The other regular');
				assert.match(await order.innerText(), /carried over/);
				await press('Finish');
				assert.match(await order.innerText(), /Kit 2 .*evicted at 287 ms/);
				await setPart(3, 3, 0);
				await press('Finish');
				await page.locator('.result.passed').waitFor();
				assert.match(await order.innerText(), /Kit 2 .*Cache clone v1 · 29 ms/);
				await press('Original load');
				await press('Finish');
				await page.locator('.result.passed').waitFor();
			}
			if (plan.key === 'night/1') {
				await press('Extra shift · Three CPUs');
				assert.match(await order.innerText(), /New equipment/);
				await press('Finish');
				assert.match(await order.innerText(), /A down · No live host on A/);
				await setPart(1, 1, 2);
				await press('Finish');
				assert.match(await order.innerText(), /B has no Assembler/);
				await setPart(3, 5, 2);
				await press('Finish');
				assert.match(await order.innerText(), /CPUs ≤ 3 · 4/);
				await setPart(2, 3, 0);
				await press('Finish');
				await page.locator('.result.passed').waitFor();
				assert.match(await order.innerText(), /A down · B · CPU 2 · Assembler/);
				await press('Blueprint');
				assert.match(await order.innerText(), /Model 2 · Nose cone Y \+ Fuel tank T/);
				await press('Delivery');
				const receiptFor = async (text) => {
					await press('Receipts');
					await click(page.locator('button.entry').filter({ hasText: text }).first());
					await press('Order');
				};
				await receiptFor('Package 2 · A down · Send to B');
				assert.match(await order.innerText(), /Read · Package 2/);
				assert.equal(await page.locator('.contents').innerText(), 'Empty pallet');
				await receiptFor('Filter · Wait 32 ms');
				assert.equal(await page.locator('.contents').innerText(), 'Nose cone Y');
				await receiptFor('Nose cone Y · Send to B');
				assert.equal(await page.locator('.contents').innerText(), 'Nose cone Y');
				await press('Finish');
				assert.equal(await page.getByRole('button', { name: 'Extra shift · The late search' }).count(), 1);
				assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
			}
			if (plan.key === 'night/2') {
				await press('Extra shift · The late search');
				assert.match(await order.innerText(), /carried over/);
				await press('Finish');
				assert.match(await order.innerText(), /B down · No live host on B/);
				assert.equal(await page.locator('.contents').innerText(), 'Missing Capsule 1 · Missing Capsule 3');
				await press('Order');
				assert.equal(await page.locator('.contents').innerText(), 'Nose cone X');
				await setPart(1, 0, 0);
				await setPart(2, 3, 1);
				await setPart(3, 4, 0);
				await press('Finish');
				await page.locator('.result.passed').waitFor();
				assert.match(await order.innerText(), /B down · A · CPU 2 · Filter/);
				await press('Local rows');
				assert.match(await order.innerText(), /1 → X · 2 → Y · 3 → X/);
				await press('Delivery');
				assert.equal(await page.locator('.contents').innerText(), 'Capsule 1 v1 · Capsule 3 v1');
				await setPart(1, 1, 1);
				await setPart(2, 2, 0);
				await setPart(3, 4, 2);
				await press('Finish');
				await page.locator('.result.passed').waitFor();
				assert.match(await order.innerText(), /A · 1 CPU · B · 2 CPU/);
			}
			if (plan.key === 'night/3') {
				assert.match(await order.innerText(), /A sent C · 136 ms · 100 ms in line/);
				await setPart(1, 4, 0);
				await press('Finish');
				assert.match(await order.innerText(), /2 redirects admitted · 39 refused/);
				assert.match(await order.innerText(), /Redirect 3 · NGINX refused before queue/);
				await press('Order');
				assert.match(await order.innerText(), /Read · Package Capsule URL/);
				await press('Undo');
				await press('Finish');
			}
			if (plan.key === 'premiere/2') {
				assert.match(await order.innerText(), /Published HD #3 to S3/);
				await press('Local copy');
				assert.match(await order.innerText(), /4000 ms .*Encoder B/);
				await press('Receipts');
				await click(page.locator('button.entry').filter({ hasText: 'Upload #2 never reached' }));
				assert.match(await order.innerText(), /Blocked/);
				await press('Order');
				assert.match(await order.innerText(), /Create · Package 2/);
				assert.match(await order.innerText(), /Capsule 2/);
				await press('Finish');
			}
			if (plan.key === 'seats/1') {
				await press('Order');
				assert.match(await order.innerText(), /Update · Package A1 · Bo · West · pickup/);
				assert.equal(await page.locator('.contents').innerText(), 'Capsule H3');
				await press('Before write');
				assert.match(await order.innerText(), /Bo H3 until 4500 ms · East/);
				await press('Delivery');
				assert.equal(await page.locator('.contents').innerText(), 'Nozzle A1 v1');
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
	if (!process.argv.includes('--desktop')) {
		const second = await course(390, 844, 2.625);
		assert.deepEqual(first, second);
	}
	if (process.env.KIT_PROOF) await writeFile(process.env.KIT_PROOF, JSON.stringify(first, null, 2) + '\n');
	console.log(
		'Verified 36 starts and solutions. Completed marks, comparison and course order agree.',
	);
} finally {
	await browser.close();
}
