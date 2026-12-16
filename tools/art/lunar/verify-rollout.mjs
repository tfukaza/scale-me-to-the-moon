// Desktop campaign regression. Use only a fresh context and visible controls.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const shots = process.argv.includes('--shots');
const output = resolve(import.meta.dirname, '../../../app/.svelte-kit/bench/rollout');
if (shots) await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25 });
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (e) => { if (e.type() === 'error') errors.push(e.text()); });
	await page.routeWebSocket('**/*', () => {});
	page.setDefaultTimeout(8000);
	const click = (name) => page.getByRole('button', { name, exact: true }).click();
	const replay = page.getByRole('slider', { name: 'Replay' });
	const seek = (ms) => replay.evaluate((input, time) => {
		input.valueAsNumber = time;
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}, ms);
	async function fit(machine, ...parts) {
		await click(machine + ' · Fit parts');
		for (const part of parts) await click(part);
		await click('Close parts');
	}
	async function check(id, ...visible) {
		for (const text of visible) await page.getByText(text).filter({ visible: true }).first().waitFor();
		assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		if (shots) await page.screenshot({ path: resolve(output, id + '.png') });
	}
	await page.goto(site, { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'Play campaign' }).click();
	await click('Chapters');
	const search = page.getByRole('searchbox');
	await search.fill('A safe release');
	await search.press('Enter');
	await click('▶ Run');
	await page.getByText('2×v1', { exact: true }).waitFor();
	await page.locator('button.play').click();
	const paused = await replay.inputValue();
	await page.waitForTimeout(180);
	assert.equal(await replay.inputValue(), paused);
	await click('Resume');
	await page.waitForFunction((value) => document.querySelector('[aria-label="Replay"][type=range]').valueAsNumber > value,
		Number(paused));
	await seek(6210);
	await check('pending-live', '2×v1 → v3', '1 pending');
	await click('Finish');
	await check('pending', '2×v1 → v3', 'Host 2/2', 'Rollout needs 1', '0 < 1100');
	await fit('Host', '3');
	await seek(6210);
	await check('failed-live', '2×v1 · v3 failed');
	await click('Finish');
	await check('failed', '2×v1 · v3 failed', 'v3 failed readiness', '0 < 1100');
	await fit('Node.js', 'Next release', '2');
	await seek(6210);
	await check('draining', '1×v1 · 1×v2 · v1 drain');
	await seek(5999);
	await check('starting', '2×v1 · v2 boot');
	await click('Finish');
	await check('safe', '2×v2', '1400 ≥ 1100');
	await click('Next goal →');
	await click('Finish');
	await check('overload', '× Node.js', '2 Pods busy · cannot meet 200 ms', '90.97%');
	await fit('Trial', '1', 'Trial traffic', '10%');
	await click('Finish');
	await check('shared', '2×v1 → v2', '1×v2', 'Host 3/3', '120 < 1100');
	await fit('Node.js', 'Roll at', '12 s');
	await fit('Host', '4');
	await click('Finish');
	await check('rollout', '2×v2', '1×v2', '1200 ≥ 1100');
	await click('Targets');
	await check('trial', '99.69%', '200 → 200', '2.92 cr');
	assert.deepEqual(errors, []);
	console.log('A safe release and A trial run passed at 1440×900 DPR 1.25 with pause, resume and rewind.');
} finally {
	await browser.close();
}
