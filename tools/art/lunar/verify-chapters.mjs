// Start at the title with an empty profile. Exercise the advertised goal
// and track the customer numbers while the scheduler replaces workers.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: 1.25 });
await page.routeWebSocket('**/*', () => {});
page.setDefaultTimeout(5500);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const click = (name) => page.getByRole('button', { name, exact: true }).click();
const input = page.getByRole('searchbox', { name: 'Find a chapter' });
const screen = () => page.locator('body').innerText();

async function find(query) {
	await click('Chapters');
	await input.fill(query);
	await input.press('Enter');
}

const control = (key) => page.locator('[data-pod="' + key + '"]');

async function checkDetent(key) {
	const lever = control(key);
	assert.equal(await lever.getAttribute('aria-pressed'), 'true');
	// The top half of the raised contact sits outside the flat socket diamond.
	const { x, y, width, height } = await lever.boundingBox();
	await page.mouse.click(x + width * 31 / 48, y + height * 3 / 28);
	assert.equal(await lever.getAttribute('aria-pressed'), 'false', key + ' upper contact');
	await lever.click();
}

async function run() {
	const before = await control('hardware').boundingBox();
	await click('Finish');
	const result = await screen();
	assert.deepEqual(await control('hardware').boundingBox(), before, 'Finish moved the render host');
	await click('Receipts');
	const events = await page.locator('dialog[open]').innerText();
	const numbers = [...events.matchAll(/video #(\d+) waiting in RabbitMQ/g)].map((m) => +m[1]);
	assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6]);
	await click('Close receipts');
	return { result, events };
}

try {
	await page.goto(site, { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'Standalone scenarios' }).waitFor();
	await page.keyboard.press('Enter');
	await click('Chapters');
	const handoff = page.getByRole('button', { name: /Guestbook/ });
	assert.match(await handoff.innerText(), /The overnight handoff/);
	await handoff.click();
	assert.match(await screen(), /The overnight handoff/);
	await click('Chapters');
	const y = (await input.boundingBox()).y;
	await input.fill('Kubernetes');
	const menu = page.locator('dialog[open]');
	assert.match(await menu.innerText(), /Junior.*shared machine/i);
	assert.match(await menu.innerText(), /Senior.*overnight render farm/i);
	await input.fill('no such machine');
	assert.equal((await input.boundingBox()).y, y);
	assert.equal(await menu.locator('[data-shift]').count(), 0);
	await input.fill('K8s');
	await input.press('Enter');
	assert.match(await screen(), /One urgent launch/);
	await page.setViewportSize({ width: 1024, height: 680 });
	await find('worker');
	assert.match(await screen(), /Shuttle pickup[\s\S]*2 s each/);
	await find('Ten launches');
	await page.locator('[data-gauge="copies-2"]').click();
	await click('Finish');
	assert.match(await screen(), /10\/10 slots · 1\/2 Pods ready · 1 pending/);
	await page.locator('[data-gauge="units-1"]').click();
	await page.locator('[data-gauge="copies-10"]').click();
	await click('Finish');
	assert.match(await screen(), /Packages finished · 10 ≥ 10/);
	assert.doesNotMatch(await screen(), /pending/);
	await find('Two worker badges');
	assert.match(await screen(), /Two worker badges[\s\S]*11 permission checks/);
	await find('Six launch masters');
	const cpu = await run();
	assert.match(cpu.result, /Packages ready · 0 < 6/);
	assert.match(cpu.result, /Requires GPU/);
	await control('hardware').click();
	await checkDetent('hardware');
	await control('parallel-1').dragTo(control('parallel-3'));
	const barred = await run();
	assert.match(barred.result, /3 pending/);
	assert.match(barred.result, /Untolerated NoSchedule/);
	await control('toleration').focus();
	await page.keyboard.press('Enter');
	await checkDetent('toleration');
	const spot = await run();
	assert.match(spot.result, /Packages ready · 3 < 6/);
	assert.match(spot.events, /video #[1-6] interrupted/);
	await control('purchase').click();
	await checkDetent('purchase');
	await control('parallel-2').click();
	await click('Undo');
	assert.equal(await control('parallel-3').getAttribute('aria-pressed'), 'true');
	await control('parallel-2').click();
	assert.equal(await control('parallel-1').getAttribute('aria-label'), 'Request 1 Pod');
	await click('Remove stamp 2 · Request 1 Pod');
	assert.equal(await control('parallel-2').getAttribute('aria-pressed'), 'false');
	await click('Request 2 Pods');
	const owned = await run();
	assert.match(owned.result, /Packages ready · 6 ≥ 6/);
	assert.doesNotMatch(owned.events, /interrupted/);
	assert.equal((owned.events.match(/video #[1-6] finished at/g) ?? []).length, 6);
	assert.deepEqual(errors, []);
	console.log('Chapter titles, search, keyboard and six stable order numbers. CPU 0/6, Spot 3/6, Owned 6/6.');
} finally {
	await browser.close();
}
