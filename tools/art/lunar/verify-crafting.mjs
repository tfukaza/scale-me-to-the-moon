// Play the optional benches through the floor controls, carrying each design to
// the next workload. Keep the player's campaign and other tabs out of the test.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
const errors = [];
async function bench(width, height, deviceScaleFactor) {
	const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
	page.setDefaultTimeout(6000);
	page.on('pageerror', (err) => errors.push(err.message));
	await page.routeWebSocket('**/*', () => {});
	await page.goto(site + '/campaign?chapter=product-catalog&goal=1&extra=1', { waitUntil: 'networkidle' });
	const hit = (name) => page.getByRole('button', { name, exact: true }).first().click();
	const change = (slot) => page.locator('[data-switch="' + slot + '"]').click();
	const text = (phrase) => page.getByText(phrase, { exact: false }).first().waitFor();
	async function clearance() {
		const field = await page.locator('.field').boundingBox();
		const controls = page.locator('.mounts');
		assert.equal(await controls.count(), 2);
		// A raw atlas crop gives a chalk-white nose even when the
		// delivered model is painted. Check the mounted recipe at each stop.
		const painted = await controls.locator('.product[aria-label="rocket"] i, .piece i.model').evaluateAll((icons) => {
			const sheets = icons.map((icon) => getComputedStyle(icon).backgroundImage);
			return sheets.length >= 3 && sheets[0].includes('data:image/png;') && new Set(sheets).size === 1;
		});
		assert(painted, 'engine, cone and rocket must share the painted sheet');
		for (const mount of await controls.all()) {
			const r = await mount.boundingBox();
			assert(r.x >= field.x && r.x + r.width <= field.x + field.width, 'socket outside floor');
			assert(r.y + r.height <= field.y + field.height, 'clipped socket indicator');
		}
	}
	async function finish(pass, duration) {
		await hit('Finish');
		const target = await page.getByRole('button', { name: 'Targets' }).innerText();
		assert(target.includes(duration + ' ms'), target);
		assert.equal(await page.locator('.result.passed').count(), Number(pass));
		await clearance();
	}
	await clearance();
	await finish(false, 328);
	await hit('Trace');
	assert.equal(await page.locator('output').first().innerText(), '228 ms');
	await text('Crew 6 waited 240 ms');
	await change(1);
	await finish(false, 232);
	await change(2);
	await finish(true, 176);
	await hit('Next lab →');
	await finish(false, 71);
	await hit('Trace');
	await text('1/9 · Update nozzle');
	await hit('Next step');
	await text('2/9 · Rewrite engine');
	await hit('Back to floor');
	await change(1);
	await finish(true, 15);
	await hit('Enlarge packet');
	await hit('Inside engine');
	await text('6 embedded engines');
	await hit('Back to floor');
	await hit('Next lab →');
	await finish(false, 50);
	await change(0);
	await finish(false, 328);
	await change(0);
	await change(1);
	await change(2);
	await finish(true, 232);
	await hit('Enlarge packet');
	await hit('Inside engine');
	await text('2 shared engine rows');
	await hit('Back to floor');
	await hit('Goal 2');
	await text('One shared nozzle');
	assert.equal(await page.locator('[data-switch="1"]').getAttribute('aria-pressed'), 'true');
	await page.goto(site + '/campaign?chapter=indexes&goal=1&extra=1', { waitUntil: 'networkidle' });
	await finish(false, 71);
	await change(1);
	await finish(true, 296);
	await change(1);
	await change(2);
	await finish(true, 264);
	const times = () => page.locator('#recipe-times').innerText();
	assert.match(await times(), /15 → 29 ms/);
	assert.match(await times(), /296 → 264 ms/);
	await hit('Next lab →');
	await finish(false, 60);
	await change(4);
	await finish(true, 48);
	assert.match(await times(), /36 → 100 ms/);
	assert.match(await times(), /264 → 252 ms/);
	assert.match(await times(), /60 → 48 ms/);
	await hit('Undo');
	await finish(false, 60);
	await change(4);
	await finish(true, 48);
	await page.reload({ waitUntil: 'networkidle' });
	assert.equal(await page.locator('[data-switch="4"]').getAttribute('aria-pressed'), 'true');
	await page.close();
	console.log(
		width,
		height,
		deviceScaleFactor,
		'Five shifts, alternate wins, waits, edits, nested records and restored build passed.',
	);
}
try {
	await bench(1360, 810, 1);
	await bench(1550, 950, 1.25);
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
