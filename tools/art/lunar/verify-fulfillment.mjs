// Earlier Scenarios desk, distinct from the rocket workshop campaign.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	page.setDefaultTimeout(6500);
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	const hit = name => page.getByRole('button', { name, exact: true }).click();
	const orders = page.locator('dialog[open] .order-progress tbody tr');
	const row = n => orders.nth(n - 1).locator('td').allTextContents();
	const wait = ms => page.clock.runFor(ms);
	const checkLabels = async (...expected) => {
		const labels = await page.evaluate(() => {
			const panel = document.querySelector('dialog[open][data-tone=live]').getBoundingClientRect();
			return Array.from(document.querySelectorAll('[aria-label="Inspect Celery"]'), button => {
				const label = document.getElementById(button.getAttribute('aria-describedby'));
				if (!label) return '';
				const r = label.getBoundingClientRect();
				if (!r.width || r.right > panel.left || r.bottom > innerHeight) throw new Error('Obscured worker tag');
				return label.innerText.replace('·', '').trim();
			});
		});
		assert.deepEqual(labels, expected);
	};
	const change = async choice => {
		await hit('Continue');
		await page.getByRole('button', { name: 'Inspect Node.js' }).press('Enter');
		await page.getByLabel('Workflow').selectOption({ label: choice });
		await page.keyboard.press('Escape');
		await hit('Measure');
		await wait(500);
	};

	await page.clock.install({ time: new Date('2026-01-01T10:00:00Z') });
	await page.goto(site + '/workshops/new-grad/fulfillment', { waitUntil: 'networkidle' });
	for (let i = 0; i < 4; i++) await hit('Next');
	await hit('Test checkout');
	await page.clock.pauseAt(new Date('2026-01-01T10:01:00Z'));
	await hit('Measure');
	await wait(500);
	assert.deepEqual(await row(1), ['1', 'Running', 'Running']);
	await checkLabels('reserve #1', 'ship #1');
	await hit('Pause measurement');
	await page.setViewportSize({ width: 1024, height: 680 });
	await page.waitForTimeout(120);
	await wait(1500);
	await checkLabels('reserve #1', 'ship #1');
	await hit('Resume measurement');
	await wait(1000);
	assert.deepEqual(await row(1), ['1', 'Running', 'Reservation missing']);
	assert.deepEqual(await row(2), ['2', 'Running', 'Queued']);
	await checkLabels('reserve #1', 'reserve #2');
	await hit('Finish now');
	await wait(250);
	await page.getByText('Goal incomplete', { exact: true }).waitFor();
	assert.deepEqual(await row(4), ['4', 'Sold out', 'Unavailable shipment']);

	await change('One at a time');
	await checkLabels('reserve #1', '');
	await hit('Finish now');
	await wait(250);
	await page.getByText('Goal incomplete', { exact: true }).waitFor();
	assert.deepEqual(await row(3), ['3', 'Done', '12 s']);

	await change('Celery chain');
	await checkLabels('reserve #1', 'reserve #2');
	assert.deepEqual(await row(1), ['1', 'Running', 'Blocked']);
	await wait(3000);
	assert.deepEqual(await row(1), ['1', 'Done', 'Queued']);
	await wait(3000);
	await checkLabels('ship #1', 'ship #2');
	assert.deepEqual(await row(4), ['4', 'Sold out', 'Cancelled']);
	await hit('Finish now');
	await wait(250);
	await page.getByText('Goal complete', { exact: true }).waitFor();
	assert.deepEqual(await row(3), ['3', 'Done', '8 s']);
	assert.deepEqual(errors, []);
	console.log('Order fulfillment passed. Matched the worker tags through pause, resize and all three checkout designs.');
} finally {
	await browser.close();
}
