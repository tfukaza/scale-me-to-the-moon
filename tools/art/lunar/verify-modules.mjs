// Exercise the visible module bench in a fresh browser. No campaign fixtures or save imports.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { buildMissing, openRack, trace, wire } from './construction.mjs';

const phone = process.argv.includes('--phone');
const browser = await chromium.launch();
const page = await browser.newPage({
	viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 810 },
	deviceScaleFactor: phone ? 2.625 : 1.25,
	hasTouch: phone,
	reducedMotion: 'reduce',
});
await page.routeWebSocket('**/*', () => {});
page.setDefaultTimeout(6500);
const errors = [];
page.on('pageerror', (error) => errors.push(error.stack));
page.on('console', (message) => {
	if (message.type() === 'error') errors.push(message.text());
});
const tap = (target) => (phone ? target.tap() : target.click());
const hit = (name) => tap(page.getByRole('button', { name, exact: true }));
const replay = page.getByRole('slider', { name: 'Replay', exact: true });
const bay = (slot) => page.locator(`[data-module-slot="${slot}"]`);
const tile = (pad, position) => page.locator(`[data-module-pad="${pad}"][data-tile="${position}"]`);
const machine = (pad) => page.locator(`[data-pad="${pad}"]`);
const preview = () => page.locator('.inspect').innerText();
async function checkOrder() {
	await hit('Show settings');
	assert.match(await preview(), /Nose cone X/);
	await hit('Show settings');
}
const blueprint = 0;
const parcel = 1;
const hostA = 2;
const hostB = 3;
const slots = (state) =>
	page
		.locator('[data-module-slot]' + state)
		.evaluateAll((bays) => bays.map((b) => Number(b.dataset.moduleSlot)).sort((a, b) => a - b));

async function pair(from, to) {
	await tap(from);
	await tap(to);
}

const move = (from, to) => (phone ? pair(from, to) : from.dragTo(to));

async function install(name, slot) {
	await move(page.locator(`[data-module-part="${name}"]`), bay(slot));
	assert((await bay(slot).getAttribute('aria-label')).includes(name), `${name} in slot ${slot}`);
}

async function route(slot, host, expected, gesture = pair) {
	await gesture(bay(slot), machine(host));
	const label = await bay(slot).getAttribute('aria-label');
	assert.match(label, /Router/);
	assert.match(label, new RegExp(`\\b${expected}\\b`), `router ${slot} → ${expected}`);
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
	await buildMissing(page, tap);
	await wire(page, 0, 1, tap);
	await wire(page, 2, 1, tap);
	await openRack(page, 1, tap);
	await install('Store', 2);
	await install('Clone', 3);
	await seek(6, [2]);
	await seek(31, []); // PostgreSQL owns the pallet during disk service.
	await seek(51, [4]);
	assert.deepEqual(await slots('[data-returning="reply"]'), [2]);
	await seek(81, [3]);
	assert.deepEqual(await slots('[data-returning]'), []);
	await seek(121, []); // The result is still in flight from the shelf.
	assert.deepEqual(await slots('[data-returning]'), []);
	await seek(126, [4]);
	assert.deepEqual(await slots('[data-returning="copy"]'), [3]);
	assert.match(await bay(3).getAttribute('aria-label'), /Returning copy/);
	await seek(128, []);
	assert.deepEqual(await slots('[data-returning]'), []);
	await seek(82, [3]); // Scrubbing back cannot leave the copy on the reader.
	assert.deepEqual(await slots('[data-returning]'), []);
	await finish(true);

	await hit('Chapters');
	await hit('Node.js CPU lab');
	assert.equal(await page.locator('h1').innerText(), 'Three CPUs');
	assert.equal(await page.getByRole('button', { name: /^(Blueprint|Package) to Node.js/ }).count(), 0);
	// The two NGINX bays serve different traffic. Replacing a Router leaves its
	// links unplugged. Both failure modes must refuse the two searches at NGINX.
	await seek(6, [blueprint, parcel]);
	await install('Empty', blueprint);
	assert.match(await page.locator('.caption').innerText(), /CPU 3\/3/);
	await seek(16, [2, 3]);
	await finish(false);
	assert.match(await page.locator('.machine.miss').innerText(), /NGINX/);
	assert.match(await preview(), /No Blueprint Router · 8 ms/);
	await install('Router', blueprint);
	assert.match(await bay(blueprint).getAttribute('aria-label'), /Disconnected/);
	await seek(16, [2, 3]);
	await finish(false);
	assert.match(await page.locator('.machine.miss').innerText(), /NGINX/);
	assert.match(await preview(), /Blueprint Router disconnected · 8 ms/);
	await route(blueprint, hostB, 'B', move);
	await seek(16, [2, 3, 4]);
	await route(blueprint, hostB, 'Disconnected'); // unplug its last host without removing the machine
	await seek(16, [2, 3]);
	await hit('Undo');
	await seek(6, [blueprint, parcel]);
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
	await hit('Show settings');
	for (const [slot, worker] of [
		[4, 'B · CPU 1'],
		[2, 'A · CPU 1'],
		[3, 'A · CPU 2'],
	]) {
		await hit('Next box');
		assert.equal(await replay.inputValue(), '48');
		assert.deepEqual(await slots('[data-selected]'), [slot], 'worker for this 48 ms receipt');
		assert((await preview()).includes(worker), worker);
	}
	await hit('Show settings');

	// B is available but only has a Filter. A fourth CPU solves the
	// deliveries, but exceeds the lease. Move the redundant one off A.
	await route(parcel, hostB, 'Both', move);
	await finish(false);
	assert.match(await page.locator('.machine.miss').innerText(), /Node.js B/);
	assert.match(await preview(), /B has no Assembler/);
	await trace(page, tap);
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
	// The other bay owns package traffic. Undo brings back both of its links.
	await install('Empty', parcel);
	await seek(16, [4]);
	await finish(false);
	assert.match(await preview(), /No Package Router · 8 ms/);
	await hit('Undo');
	await seek(328, [5]);
	await seek(628, [2]);
	await finish(true);
	await hit('Next lab →');
	assert.equal(await page.locator('h1').innerText(), 'The late search');
	await hit('Starter');
	await seek(640, []); // B is down and the search has no route to A.
	await finish(false);

	// This time only the Filter needs to survive B's outage. Both Assemblers can share B.
	await route(blueprint, hostA, 'Both');
	await route(blueprint, hostB, 'A');
	await route(parcel, hostA, 'B');
	await move(bay(4), bay(2)); // swap Filter and Assembler in one move
	assert.match(await bay(2).getAttribute('aria-label'), /Filter/);
	assert.match(await bay(4).getAttribute('aria-label'), /Assembler/);
	await seek(328, [4]);
	await seek(640, [2]);
	await finish(true);

	// A split also works. Leave B's first bay empty so the active CPU must retain its slot.
	await route(parcel, hostA, 'Both');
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
	const left = tile(hostA, 0);
	const right = tile(hostA, 1);
	const front = tile(hostA, 2);
	const lead = () => left.getAttribute('data-lead');
	assert.equal(await page.locator('[data-module-pad="2"][data-tile]').count(), 3);
	await checkOrder();
	await finish(false);
	assert.match(await preview(), /Filter · 2 blueprints/);
	assert.match(await page.locator('.machine.miss').innerText(), /Node.js A/);
	await hit('Starter');
	// The third position changes order, but it never provides a third CPU.
	await pair(page.locator('[data-module-part="Filter"]'), front);
	assert.equal(await front.getAttribute('data-module-slot'), null);
	assert.equal(await front.getAttribute('aria-pressed'), 'true');
	assert.match(await left.getAttribute('aria-label'), /Left · Filter/);
	assert.match(await right.getAttribute('aria-label'), /Right · Assembler/);
	// The refusal selects the empty seat. This tap must move the installed
	// Assembler there, not replace the Assembler with another Filter.
	await tap(right);
	assert.match(await front.getAttribute('aria-label'), /Front · Assembler/);
	assert.match(await right.getAttribute('aria-label'), /Right · Empty/);
	assert.equal(await lead(), '1');
	await hit('Undo');
	assert.equal(await lead(), '0');
	assert.match(await right.getAttribute('aria-label'), /Right · Assembler/);
	// Mount the Assembler directly in front, where it takes the Filter's
	// matches. A direct package can occupy it before those matches arrive.
	await install('Empty', 3);
	await move(page.locator('[data-module-part="Assembler"]'), front);
	assert.match(await front.getAttribute('aria-label'), /Assembler/);
	assert.equal(await front.getAttribute('data-module-slot'), '3');
	assert.equal(await lead(), '1');
	await checkOrder();
	await seek(41, [2, 3]); // B has finished its only direct order.
	assert.equal(await bay(3).getAttribute('data-queued'), '1');
	await finish(false);
	assert.match(await preview(), /144 ms · 32 ms late/);
	await route(parcel, hostA, 'B');
	await seek(41, [2, 3, 4]);
	assert.equal(await bay(3).getAttribute('data-queued'), null);
	await seek(634, [2]);
	await seek(667, [3]);
	await finish(true);

	await page.reload({ waitUntil: 'networkidle' });
	assert.equal(await lead(), '1');
	assert.match(await front.getAttribute('aria-label'), /Assembler/);
	// Spreading out returns blueprint IDs alone. Moving the same two
	// tools into the opposite order also leaves the order incomplete.
	await move(front, right);
	assert.equal(await lead(), '0');
	await finish(false);
	assert.match(await preview(), /Filter · 2 blueprints/);
	await hit('Undo');
	assert.equal(await lead(), '1');
	await move(front, left);
	assert.match(await left.getAttribute('aria-label'), /Left · Assembler/);
	assert.match(await front.getAttribute('aria-label'), /Front · Filter/);
	await finish(false);
	await hit('Undo');
	await move(front, right);
	assert.equal(await lead(), '0');
	if (phone) await pair(front, right); // choose the empty seat first
	else {
		await right.press('Enter');
		await page.keyboard.press('Escape');
		assert.equal(await right.getAttribute('aria-pressed'), 'false');
		await right.press('Enter');
		await front.press('Enter');
	}
	assert.equal(await lead(), '1');
	await finish(true);

	// A cross-host move is one reversible edit, including its local connection.
	await move(front, tile(hostB, 1));
	assert.match(await bay(3).getAttribute('aria-label'), /Empty/);
	assert.match(await bay(5).getAttribute('aria-label'), /Assembler/);
	assert.equal(await lead(), '0');
	await hit('Undo');
	assert.match(await front.getAttribute('aria-label'), /Assembler/);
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
