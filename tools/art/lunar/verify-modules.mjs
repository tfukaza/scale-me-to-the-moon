// Exercise the visible module bench in a fresh browser. No campaign fixtures or save imports.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const site = process.env.YARD_URL || 'http://127.0.0.1:5197';
const phone = process.argv.includes('--phone');
const browser = await chromium.launch();
const page = await browser.newPage({
	viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 810 },
	deviceScaleFactor: phone ? 2.625 : 1.25,
	hasTouch: phone,
	reducedMotion: 'reduce',
});
page.setDefaultTimeout(6500);
const errors = [];
page.on('pageerror', (error) => errors.push(error.stack));
page.on('console', (message) => {
	if (message.type() === 'error') errors.push(message.text());
});
const tap = (target) => (phone ? target.tap() : target.click());
const hit = (name) => tap(page.getByRole('button', { name, exact: true }));
const replay = page.getByRole('slider', { name: 'Replay', exact: true });
const slots = (state) =>
	page
		.locator('[data-module-slot]' + state)
		.evaluateAll((bays) => bays.map((b) => Number(b.dataset.moduleSlot)));

async function install(name, slot) {
	const part = page.locator(`[data-module-part="${name}"]`);
	const bay = page.locator(`[data-module-slot="${slot}"]`);
	if (phone) {
		await tap(part);
		await tap(bay);
	} else await part.dragTo(bay);
	assert((await bay.getAttribute('aria-label')).includes(name), `${name} in slot ${slot}`);
}

async function seek(ms, working) {
	await replay.evaluate((slider, time) => {
		slider.valueAsNumber = time;
		slider.dispatchEvent(new Event('input', { bubbles: true }));
	}, ms);
	assert.deepEqual(await slots('[data-working]'), working, `active modules at ${ms} ms`);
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

try {
	await page.goto(site, { waitUntil: 'networkidle' });
	await tap(page.getByRole('link', { name: 'Play campaign' }));
	await finish(false);
	for (const [socket, pad] of [
		[0, 1],
		[1, 2],
	]) {
		await tap(page.locator(`[data-connector="${socket}"]`));
		await tap(page.locator(`[data-pad="${pad}"]`));
	}
	await install('Store', 2);
	await install('Clone', 3);
	await seek(6, [2]);
	await seek(31, []); // PostgreSQL owns the pallet during disk service.
	await seek(51, [4]);
	await seek(81, [3]);
	await finish(true);

	await page.goto(site + '/campaign?chapter=night&goal=1&extra=1', { waitUntil: 'networkidle' });
	await seek(16, [2, 3, 4]);
	assert.deepEqual(await slots('[data-queued="1"]'), [2, 3, 4]);
	await seek(55, [2, 3, 4]);
	assert.deepEqual(await slots('[data-queued]:not([data-queued="0"])'), []);
	await seek(328, []);
	const offline = page.locator('.host[data-offline]');
	await offline.locator('[data-module-slot="2"]').waitFor();
	assert.equal(await offline.count(), 1);
	await finish(false);
	assert.match(await page.locator('.machine.miss').innerText(), /NGINX/);

	// The filter on B and both assemblers on A all return at the same instant.
	await hit('Starter');
	for (const [slot, worker] of [
		[4, 'B · CPU 1'],
		[2, 'A · CPU 1'],
		[3, 'A · CPU 2'],
	]) {
		await hit('Next box');
		assert.equal(await replay.inputValue(), '48');
		assert.deepEqual(await slots('[data-selected]'), [slot], 'worker for this 48 ms receipt');
		assert((await page.locator('.inspect').innerText()).includes(worker), worker);
	}

	// B is available but only has a Filter. A fourth CPU solves the
	// deliveries, but exceeds the lease. Move the redundant one off A.
	await hit('Package to Node.js B');
	await finish(false);
	assert.match(await page.locator('.machine.miss').innerText(), /Node.js B/);
	assert.match(await page.locator('.inspect').innerText(), /B has no Assembler/);
	await hit('Trace');
	await page.locator('.host.refused [data-module-slot="4"]').waitFor();
	await install('Assembler', 5);
	await finish(false);
	assert.equal(await page.locator('.caption .excess').innerText(), 'CPU 4/3');
	assert.equal(await page.locator('.machine.miss').count(), 0);
	assert.equal(await page.locator('.checks .met').count(), 2);
	await install('Empty', 3);
	await seek(328, [5]);
	await seek(628, [2]);
	await finish(true);
	await hit('Next lab →');
	assert.equal(await page.locator('h1').innerText(), 'The late search');
	await hit('Starter');
	await seek(640, []); // B is down and the search has no route to A.
	await finish(false);

	// This time only the Filter needs to survive B's outage. Both Assemblers can share B.
	await hit('Blueprint to Node.js A');
	await hit('Blueprint to Node.js B');
	await hit('Package to Node.js A');
	await install('Filter', 2);
	await install('Assembler', 4);
	await seek(328, [4]);
	await seek(640, [2]);
	await finish(true);

	// A split also works. Leave B's first bay empty so the active CPU must retain its slot.
	await hit('Package to Node.js A');
	await install('Empty', 4);
	await install('Assembler', 2);
	await install('Filter', 3);
	await seek(328, [5]);
	await seek(640, [3]);
	await finish(true);
	// Reloading or using the goal buttons should keep the lab equipment.
	await page.reload({ waitUntil: 'networkidle' });
	await hit('Next lab →');
	assert.equal(await page.locator('h1').innerText(), 'Match and assemble');
	await hit('Starter');
	const jack = (slot) => page.locator(`[data-output="${slot}"]`);
	const bay = (slot) => page.locator(`[data-module-slot="${slot}"]`);
	const lead = () => jack(2).getAttribute('data-lead');
	const preview = () => page.locator('.inspect').innerText();
	assert.match(await preview(), /Nose cone X/);
	await finish(false);
	assert.match(await preview(), /Filter · 2 blueprints/);
	assert.match(await page.locator('.machine.miss').innerText(), /Node.js A/);
	await hit('Starter');
	if (phone) {
		await tap(jack(2));
		await tap(jack(3));
	} else await jack(2).dragTo(jack(3));
	assert.equal(await lead(), '1');
	assert.match(await preview(), /Nose cone X/);
	await seek(41, [2, 3]); // B has finished its only direct order.
	assert.equal(await bay(3).getAttribute('data-queued'), '1');
	await finish(false);
	assert.match(await preview(), /144 ms · 32 ms late/);
	await hit('Package to Node.js A');
	await seek(41, [2, 3, 4]);
	assert.equal(await bay(3).getAttribute('data-queued'), null);
	await seek(634, [2]);
	await seek(667, [3]);
	await finish(true);

	await page.reload({ waitUntil: 'networkidle' });
	assert.equal(await lead(), '1');
	await hit('Wire modules');
	await tap(bay(2));
	await tap(bay(3)); // remove the currently fitted lead
	assert.equal(await lead(), '2');
	await finish(false);
	assert.match(await preview(), /Output disconnected/);
	await hit('Undo');
	assert.equal(await lead(), '1');
	await tap(jack(2));
	await tap(page.locator('[data-reply="2"]'));
	assert.equal(await lead(), '0');
	if (phone) {
		await hit('Wire modules');
		await tap(bay(2));
		await tap(bay(3));
	} else {
		await jack(2).press('Enter');
		await page.keyboard.press('Escape');
		assert.equal(await jack(2).getAttribute('aria-pressed'), 'false');
		await jack(2).press('Enter');
		await bay(3).press('Enter');
	}
	assert.equal(await lead(), '1');
	await finish(true);

	// A move is one reversible edit. The lead stays attached to its bay.
	if (phone) {
		await tap(bay(3));
		await tap(bay(5));
	} else await bay(3).dragTo(bay(5));
	assert.match(await bay(3).getAttribute('aria-label'), /Empty/);
	assert.match(await bay(5).getAttribute('aria-label'), /Assembler/);
	await hit('Undo');
	assert.match(await bay(3).getAttribute('aria-label'), /Assembler/);
	assert.match(await bay(5).getAttribute('aria-label'), /Empty/);
	await finish(true);
	await hit('Goal 1');
	assert.equal(await page.locator('h1').innerText(), 'Three CPUs');
	await hit('Goal 3');
	assert.equal(await lead(), '1');
	await finish(true);
	assert.deepEqual(errors, []);
	console.log('Opener and all three CPU labs passed.', phone ? 'phone' : 'desktop');
} catch (error) {
	console.error(errors, (await page.locator('body').innerText()).slice(-1150));
	throw error;
} finally {
	await browser.close();
}
