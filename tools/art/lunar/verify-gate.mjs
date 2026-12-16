// Check a slip in the live casting. Hover, labels, the sky and signals
// on the bypass are deliberately outside the machinery sample.
import { fps } from './capture-rate.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1380, height: 804 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	page.setDefaultTimeout(6000);
	const open = chapter => page.goto(site + '/campaign?chapter=' + chapter + '&goal=1', { waitUntil: 'networkidle' });
	const hit = name => page.getByRole('button', { name, exact: true }).click();
	const pad = i => page.locator('[data-pad="' + i + '"]').click();
	const check = async text => {
		await hit('Finish');
		const consoleText = (await page.locator('.console').innerText()).replaceAll('\n', ' ');
		console.log(consoleText);
		assert(consoleText.includes(text));
	};
	const inspect = async at => {
		await page.getByRole('slider', { name: 'Replay' }).evaluate((el, t) => {
			el.valueAsNumber = t;
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}, at);
		return page.locator('.field canvas').first().evaluate(canvas => {
			const label = document.querySelector('[data-pad="1"]');
			const unit = canvas.getBoundingClientRect().width / canvas.width;
			const x = Math.round(parseFloat(label.style.left) / unit);
			const y = Math.round(parseFloat(label.style.top) / unit) - 37;
			const cell = canvas.getContext('2d').getImageData(x - 42, y - 68, 66, 58);
			let hash = 0;
			for (const v of cell.data) hash = Math.imul(hash ^ v, 16777619);
			return hash;
		});
	};
	await open('public-market');
	await check('2 < 4');
	await pad(1);
	await hit('Tank');
	await hit('Close parts');
	await check('3 < 4');
	const rest = await inspect(0);
	const forward = await inspect(6);
	const reply = await inspect(30);
	const denied = await inspect(51);
	assert.equal(new Set([rest, forward, reply, denied]).size, 4);
	for (const t of [94, 96, 98, 139, 141, 143]) assert.equal(await inspect(t), rest, 'Bypass ' + t);
	assert.equal(await inspect(51), denied);
	for (const start of [4, 28, 49]) {
		const poses = new Set();
		for (let i = 0; i < 10; i++) poses.add(await inspect(start + i * 1000 / (fps * 80)));
		console.log('Gate ' + start + ' ms · ' + poses.size + ' poses');
		assert(poses.size >= 7);
	}
	await hit('Remove building or cable');
	await hit('Cut Visitors → Node.js');
	await check('4 ≥ 4');
	assert.equal(await inspect(141), denied);
	await open('night');
	await check('4 < 8');
	await pad(1);
	await hit('Nozzle');
	await hit('Close parts');
	await check('B is unplugged');
	await page.locator('[data-build="3"]').click();
	await page.locator('[data-foundation="3"]').click();
	await page.locator('[data-fiber]').click();
	await pad(1);
	await pad(3);
	await check('8 ≥ 8');
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
