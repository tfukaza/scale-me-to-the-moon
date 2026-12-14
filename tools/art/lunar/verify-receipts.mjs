// Run against the isolated study dev server. Read actual physical pixels in
// screenshots, including after a resize that moves a fixed-width floor.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const url = (process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-yard?level=7';

async function checkGrid(page) {
	const { b, left, top, pitch } = await page.locator('canvas').evaluate(async (canvas) => {
		const { board } = await import('/src/lib/pallet/scene.ts');
		const r = canvas.getBoundingClientRect();
		return {
			b: board(canvas.width, canvas.height, true),
			left: r.left * devicePixelRatio,
			top: r.top * devicePixelRatio,
			pitch: (r.width * devicePixelRatio) / canvas.width,
		};
	});
	const n = Math.round(pitch);
	assert(Math.abs(pitch - n) < 0.001);
	const { data, width } = PNG.sync.read(await page.screenshot());
	// Each native pixel in both housings must be a solid n by n square.
	for (const [cx, cy] of [
		[b.store, b.rows[0]],
		[b.gate, b.mid],
	]) {
		let edges = 0;
		for (let y = cy - 88; y < cy + 12; y++) {
			for (let x = cx - 45; x < cx + 58; x++) {
				const offset = 4 * ((Math.round(top) + y * n) * width + Math.round(left) + x * n);
				const color = data.readUInt32BE(offset);
				if (color !== data.readUInt32BE(offset + 4 * n)) edges++;
				for (let j = 0; j < n; j++)
					for (let i = 0; i < n; i++)
						assert.equal(data.readUInt32BE(offset + 4 * (i + width * j)), color, 'Off grid at ' + x + ', ' + y);
			}
		}
		assert(edges > 1000, 'Missing housing');
	}
}

async function check(browser, width, height, deviceScaleFactor) {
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
	try {
		await page.goto(url, { waitUntil: 'networkidle' });
		await button('Stamp die Blank').focus();
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		assert(await button('Blank').evaluate((b) => b === document.activeElement));
		await page.keyboard.press('Escape');
		assert(await button('Stamp die Blank').evaluate((b) => b === document.activeElement));
		await click('Finish');
		assert.match(await score(), /^1\/2/);
		await click('Ticket 1');
		await click('Show crash');
		assert.match(await notice(), /Lost before write/);
		await click('ACK before write');
		assert.match(await notice(), /Retry at 201 ms/);
		await click('Finish');
		await click('Ticket 2');
		await click('Show lost ACK');
		assert.match(await notice(), /ACK lost · 1 stamp/);
		await click('Stamp die Blank');
		await click('Buyer');
		assert(await button('Stamp die Buyer').evaluate((b) => b === document.activeElement));
		assert.match(await notice(), /Matched ticket 1 · ACK lost · 0 stamps/);
		await click('Undo');
		await click('Finish');
		await click('Show retry');
		assert.match(await notice(), /2 stamps/);
		await click('Stamp die Blank');
		await click('Purchase');
		assert.match(await notice(), /Already saved · 1 stamp/);
		await click('Finish');
		assert.match(await score(), /^2\/2/);
		await click('Replay');
		await page.mouse.move(0, 0);
		await page.waitForTimeout(680);
		await checkGrid(page);
		await click('Pause');
		const stopped = await score();
		await page.setViewportSize({ width: width + 26, height: height + 42 });
		await page.waitForTimeout(250);
		await checkGrid(page);
		assert.equal(await score(), stopped);
		await click('Resume');
		await click('Finish');
		assert.match(await score(), /^2\/2/);
		assert.deepEqual(errors, []);
		console.log(width, height, deviceScaleFactor, 'replay, input and grid passed');
	} finally {
		await page.close();
	}
}

const browser = await chromium.launch();
try {
	for (const [w, h, dpr] of [
		[1280, 910, 1.25],
		[390, 844, 2.625],
		[414, 896, 3],
		[360, 640, 1.25],
		[1440, 980, 2],
		[1680, 1050, 1.5],
	])
		await check(browser, w, h, dpr);
} finally {
	await browser.close();
}
