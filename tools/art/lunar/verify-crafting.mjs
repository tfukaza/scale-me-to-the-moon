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
	async function trace() {
		await hit('Show settings');
		await hit('Trace');
		await hit('Show settings');
	}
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
	async function waiting(at, entry) {
		assert.equal(await page.locator('output').first().innerText(), at + ' ms');
		assert.equal(await page.locator('.ticket.stamp .inspect').innerText(), entry);
		await hit('Inspect receipt');
		const selected = await page.locator('.entry.chosen').innerText();
		assert(selected.startsWith(at + ' ms') && selected.endsWith(entry), selected);
		await page.keyboard.press('Escape');
	}
	async function cones(at) {
		await page.getByRole('slider', { name: 'Replay' }).evaluate((bar, t) => {
			bar.valueAsNumber = t;
			bar.dispatchEvent(new Event('input', { bubbles: true }));
		}, at);
		// Compare atlas cells before the dock and HUD scale to their own art units.
		const pose = (icon) => icon.style.backgroundPosition;
		return [
			await page.locator('.change [aria-label="cone"] i').evaluate(pose),
			await page.locator('[data-switch="3"] .piece i').evaluate(pose),
		];
	}
	await clearance();
	await finish(false, 328);
	await trace();
	assert.equal(await page.locator('output').first().innerText(), '228 ms');
	await text('Crew 6 waited 240 ms');
	await change(1);
	await finish(false, 232);
	await change(2);
	await finish(true, 176);
	// The receipt changes at the save acknowledgement. Only the mounted
	// sample follows the individual crew receiving a different cone.
	const [before] = await cones(156);
	const [saved] = await cones(157);
	assert.notEqual(saved, before);
	assert.deepEqual(await cones(276), [saved, saved]);
	assert.deepEqual(await cones(324), [saved, before]);
	assert.deepEqual(await cones(156), [before, before]);
	await hit('Finish');
	// The selected crew is waiting while an earlier crew's rocket is on the dock.
	await page.getByText('Why it worked', { exact: true }).click();
	await hit('Longest wait');
	await waiting(228, 'Crew 6 · PostgreSQL busy · 80 ms');
	await hit('Finish');
	await hit('Receipts');
	const press = 'Crew 6 · Press busy · 40 ms';
	await page.locator('.entry').filter({ hasText: press }).click();
	await waiting(328, press);
	// The review follows each crew's trip from dispatch at 220 ms.
	// The playhead remains on its actual arrival in the journal.
	await hit('Previous box');
	await text('Delivery in 104 ms');
	assert.equal(await page.locator('output').first().innerText(), '324 ms');
	await hit('Next box');
	await text('Delivery in 128 ms');
	assert.equal(await page.locator('output').first().innerText(), '348 ms');
	await hit('Finish');
	await hit('Next lab →');
	await finish(false, 71);
	await trace();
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
	// A paused rebuild has its own action. The last completed order
	// was a spare at 60 ms and belongs to a different transaction.
	await page.getByRole('slider', { name: 'Replay' }).evaluate((bar) => {
		bar.valueAsNumber = 173;
		bar.dispatchEvent(new Event('input', { bubbles: true }));
	});
	assert.equal(await page.locator('.ticket.stamp .inspect').innerText(), 'Tank + nozzle → engine');
	await hit('Finish');
	await hit('Undo');
	await finish(false, 60);
	await change(4);
	await finish(true, 48);
	await page.reload({ waitUntil: 'networkidle' });
	assert.equal(await page.locator('[data-switch="4"]').getAttribute('aria-pressed'), 'true');

	// Rush customers specify a revision before the save is acknowledged.
	// Look at the launch dock without opening the inspector or revealing a solution.
	await page.goto(site + '/campaign?chapter=shared-machine&goal=1&extra=1', { waitUntil: 'networkidle' });
	const seek = async (at) => {
		await page.getByRole('slider', { name: 'Replay' }).evaluate((bar, t) => {
			bar.valueAsNumber = t;
			bar.dispatchEvent(new Event('input', { bubbles: true }));
		}, at);
		return page.locator('.change').innerText();
	};
	await text('Orders +6 ms');
	await finish(false, 178);
	assert.match(await times(), /4 > 0/);
	await text('First read 164 → Save 327 ms');
	await trace();
	await text('Repair 1 · tank v1 · need v2');
	assert.match(await seek(204), /Save queued/);
	await text('Repair 2 · Unchanged');
	assert.doesNotMatch(await seek(183), /Save queued/);
	assert.match(await seek(184), /Save queued/);
	await change(4);
	await finish(false, 321);
	await change(1);
	await finish(false, 85);
	await change(2);
	await finish(true, 268);
	await text('Save 146 → First read 146 ms');
	await hit('Next lab →');
	await finish(false, 264);
	await change(2);
	await finish(false, 208);
	await change(4);
	await finish(true, 184);
	await text('Save 266 → First read 266 ms');
	await change(1);
	await finish(false, 92);
	await change(0);
	await finish(false, 156);
	assert.match(await times(), /8 > 0/);
	await hit('Undo');
	await hit('Undo');
	await finish(true, 184);
	await page.reload({ waitUntil: 'networkidle' });
	await finish(true, 184);
	await page.close();
	console.log(
		width,
		height,
		deviceScaleFactor,
		'Seven shifts, alternate wins, waits, edits, stale orders and restored builds passed.',
	);
}
try {
	await bench(1360, 810, 1);
	await bench(1550, 950, 1.25);
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
