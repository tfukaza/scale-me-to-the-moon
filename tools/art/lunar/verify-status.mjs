// Replay both shifts using only player controls. Use the dev server for sprite coordinates.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import assert from 'node:assert/strict';

const url = (process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-yard?level=8';

async function checkRacks(page) {
	const { sites, left, top, pitch } = await page.locator('canvas').evaluate(async (canvas) => {
		const { board } = await import('/src/lib/pallet/scene.ts');
		const { stations } = await import('/src/lib/pallet/progress-scene.ts');
		const rect = canvas.getBoundingClientRect();
		return {
			sites: stations(board(canvas.width, canvas.height)),
			left: (rect.left + scrollX) * devicePixelRatio,
			top: (rect.top + scrollY) * devicePixelRatio,
			pitch: (rect.width * devicePixelRatio) / canvas.width,
		};
	});
	const n = Math.round(pitch);
	assert(Math.abs(pitch - n) < 0.001);
	const { data, width } = PNG.sync.read(await page.screenshot({ fullPage: true }));
	for (const { x, y } of [sites.client, sites.db]) {
		let edges = 0;
		for (let row = y - 52; row <= y + 7; row++) {
			for (let col = x - 32; col <= x + 32; col++) {
				const offset = 4 * ((Math.round(top) + row * n) * width + Math.round(left) + col * n);
				const color = data.readUInt32BE(offset);
				if (color !== data.readUInt32BE(offset + n * 4)) edges++;
				for (let j = 0; j < n; j++)
					for (let i = 0; i < n; i++)
						assert.equal(
							data.readUInt32BE(offset + 4 * (i + width * j)),
							color,
							'Rack off grid at ' + col + ', ' + row,
						);
			}
		}
		assert(edges > 400, 'Missing rack');
	}
}

async function play(browser, width, height, deviceScaleFactor) {
	const page = await browser.newPage({
		viewport: { width, height },
		deviceScaleFactor,
		reducedMotion: width === 414 ? 'reduce' : 'no-preference',
	});
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});
	const button = (name) => page.getByRole('button', { name, exact: true }).first();
	const click = (name) => button(name).click();
	const notice = () => page.locator('.notice').innerText();
	const score = () => page.locator('strong').innerText();
	const slips = page.locator('.slip');
	const drawer = page.locator('.paper');
	try {
		await page.goto(url, { waitUntil: 'networkidle' });
		await click('Finish');
		assert.match(await notice(), /404/);
		await click('First check');
		assert.match(await score(), /^34 ms · 1 poll$/);
		await click('Move ID dispenser');
		await click('Finish');
		assert.match(await notice(), /still says Queued/);
		await click('Toggle Celery updates');
		await click('Finish');
		assert.match(await notice(), /1080 ms later/);
		await click('Follow ●');
		assert.match(await notice(), /376 ms after/);
		await click('Follow ◆');
		await click('Change client polling interval');
		await click('Finish');
		assert.match(await notice(), /59 refused/);
		await click('Show refusal');
		assert.match(await notice(), /Client 503/);
		await click('Change client polling interval');
		await click('Print ready');
		assert.match(await notice(), /PostgreSQL Done · Client Running at 1560 ms/);
		await click('Next reply ▸');
		assert.match(await notice(), /Client Done at 1810 ms/);
		await click('Finish');
		assert.match(await notice(), /^✓/);
		assert.match(await button('The claim ticket').innerText(), /^8/);
		await click('Replay');
		await page.mouse.move(0, 0);
		await page.getByText(/Celery Printing · PostgreSQL Running · Client Running/).waitFor({ timeout: 6000 });
		await checkRacks(page);
		await click('Pause');
		const paused = await score();
		assert.match(await notice(), /Celery Printing · PostgreSQL Running · Client Running/);
		await page.setViewportSize({ width: width > 900 ? 414 : 1150, height: 900 });
		await page.waitForTimeout(180);
		await checkRacks(page);
		assert.equal(await score(), paused);
		await page.setViewportSize({ width, height });
		await click('Resume');
		await click('Finish');
		await click('Next shift →');
		await click('Inspect PostgreSQL receipts');
		assert.equal(await slips.count(), 0);
		await click('Finish');
		assert.equal(await slips.count(), 1);
		assert.match(await notice(), /kept 1 of 3/);
		await click('Append');
		assert.match(await notice(), /16 status checks/);
		assert.equal(await slips.count(), 3);
		await click('Undo');
		assert.equal(await slips.count(), 1);
		await click('Append');
		await slips.nth(1).click();
		assert.match(await score(), /^317 ms/);
		assert.match(await notice(), /PostgreSQL Running · Client —/);
		await click('Change client polling interval');
		await click('Finish');
		assert.match(await notice(), /^✓ Five polls, six receipts/);
		assert.match(await button('The claim ticket').innerText(), /^✓/);
		await click('Inspect PostgreSQL receipts');
		assert.match(await drawer.innerText(), /Replay from the start/);
		assert.match(await slips.first().innerText(), /Node.js · Client missed this/);
		await click('Replace');
		assert.match(await drawer.innerText(), /2 filed/);
		assert.match(await score(), /5 polls/);
		await click('Append');
		await click('● Job 2');
		assert.equal(await slips.count(), 3);
		assert.match(await drawer.innerText(), /6 filed/);
		await page.keyboard.press('Escape');
		assert(await button('Receipts ▾').evaluate((b) => b === document.activeElement));
		assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		assert.deepEqual(errors, []);
		console.log(width, height, deviceScaleFactor, 'Both shifts, replay, ledger and rack grids passed');
	} finally {
		await page.close();
	}
}
const browser = await chromium.launch();
try {
	for (const spec of [
		[1280, 910, 1.25],
		[390, 844, 2.625],
		[360, 640, 1.25],
		[414, 896, 3],
		[1440, 980, 2],
	])
		await play(browser, ...spec);
} finally {
	await browser.close();
}
