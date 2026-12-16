// Compare the real canvas, projection and pointer surfaces of the outboard
// turntable. A paused replay exposes both truss positions without a timer.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { site } from './campaign-site.mjs';
import { sample } from './sample-cadence.mjs';

const rigFile = new URL('../../../app/src/lib/pallet/works/modem.json', import.meta.url);
const rigs = JSON.parse(readFileSync(rigFile, 'utf8'));
const atlas = PNG.sync.read(readFileSync(new URL('../../../app/static/machines/pallet-modem.png', import.meta.url)));
const browser = await chromium.launch();

async function inspect(page) {
	const plate = page.locator('[data-pad="0"] > span[aria-hidden]').first();
	const { sx, sy, w, h, density } = await plate.evaluate(el => {
		const canvas = document.querySelector('.field canvas');
		const field = canvas.getBoundingClientRect(), arm = el.getBoundingClientRect();
		const density = field.width / canvas.width;
		return {
			sx: (arm.left - field.left) / density, sy: (arm.top - field.top) / density,
			w: arm.width / density, h: arm.height / density, density,
		};
	});
	for (const n of [sx, sy, w, h]) assert(Math.abs(n - Math.round(n)) < 0.03, 'Drifting arm ' + n);
	const width = Math.round(w), height = Math.round(h);
	const source = await page.locator('.field canvas').evaluate(c => c.toDataURL());
	const floor = PNG.sync.read(Buffer.from(source.split(',')[1], 'base64'));
	// Locate the actual pose by opaque truss paint. The optical glint may
	// cover part of the jacket. Do not trust the picker's idea of its phase.
	let winner;
	for (const rig of rigs) for (const [i, frame] of rig.frames.entries()) {
		const [x, y, fw, fh] = frame;
		if (fw !== width || fh !== height) continue;
		let matches = 0, ink = 0;
		for (let v = 0; v < fh; v++) for (let u = 0; u < fw; u++) {
			const pixel = atlas.data.readUInt32BE(4 * (x + u + (y + v) * atlas.width));
			if (!(pixel & 255)) continue;
			ink++;
			const displayed = floor.data.readUInt32BE(4 * (Math.round(sx) + u + (Math.round(sy) + v) * floor.width));
			if (pixel === displayed) matches++;
		}
		const score = matches / ink;
		if (!winner || score > winner.score) winner = { score, frame, pose: i, span: rig.reach };
	}
	assert(winner?.score > 0.8, 'Pointer detached from the crane ' + JSON.stringify(winner));
	const [x, y] = winner.frame;
	const probes = [];
	// The west side is over empty space. Include the sheave, the truss,
	// and the gaps between the two. Leave room for subpixel pointer rounding.
	for (let v = 3; v < 66; v += 2) for (let u = 3; u < width * 0.58; u += 2) {
		let ink = 0;
		for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++)
			if (atlas.data[4 * (x + u + p + (y + v + q) * atlas.width) + 3]) ink++;
		if (!ink || ink === 9) probes.push([u, v, !!ink]);
	}
	const result = await plate.evaluate((el, { probes, density }) => {
		const bounds = el.getBoundingClientRect(), expected = el.closest('[data-pad]');
		let hits = 0, gaps = 0;
		const wrong = [];
		let tip;
		for (const [u, v, solid] of probes) {
			const x = bounds.left + (u + 0.5) * density;
			const y = bounds.top + (v + 0.5) * density;
			const actual = document.elementFromPoint(x, y)?.closest('[data-pad]');
			if (solid) { hits++; tip ??= { x, y }; }
			else gaps++;
			if ((actual === expected) !== solid) wrong.push([u, v, solid]);
		}
		return { hits, gaps, tip, wrong };
	}, { probes, density });
	console.log('Crane', winner.span, winner.pose, winner.score.toFixed(3), result.hits, result.gaps);
	assert.deepEqual(result.wrong, []);
	assert(result.tip && result.gaps > 0 && result.hits > 0);
	return { ...winner, point: result.tip };
}

try {
	for (const dpr of [1.25, 2]) {
		const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr });
		await page.routeWebSocket('**/*', () => {});
		page.setDefaultTimeout(3500);
		const errors = [];
		page.on('pageerror', e => errors.push(e.message));
		await page.goto(site + '/campaign?chapter=request-path&goal=1', { waitUntil: 'networkidle' });
		const button = name => page.getByRole('button', { name, exact: true });
		const dock = page.locator('[data-pad="0"]');
		const seek = ms => page.getByRole('slider', { name: 'Replay' }).evaluate((el, ms) => {
			el.valueAsNumber = ms;
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}, ms);
		const home = await inspect(page);
		assert.equal(home.pose, 0);
		await page.mouse.click(home.point.x, home.point.y);
		assert.equal(await dock.getAttribute('aria-pressed'), 'true');
		await button('Close parts').click();
		await button('▶ Run').click();
		if (dpr === 1.25) await sample(page, ['.field canvas'], 1850);
		else await page.waitForTimeout(1850);
		await button('Pause').click();
		const lifted = await inspect(page);
		assert.notEqual(lifted.pose, home.pose);
		const at = await page.getByRole('slider', { name: 'Replay' }).inputValue();
		await page.waitForTimeout(260);
		assert.equal((await inspect(page)).pose, lifted.pose);
		await button('Resume').click();
		await page.waitForTimeout(580);
		await button('Pause').click();
		await seek(0);
		assert.equal((await inspect(page)).pose, home.pose);
		await seek(Number(at));
		assert.equal((await inspect(page)).pose, lifted.pose);
		await page.setViewportSize({ width: 1024, height: 680 });
		await page.waitForTimeout(220);
		await inspect(page);
		await button('Goal 2').click();
		await button('Increase Send buffer').click();
		const rack = page.locator('[data-intake-pad="1"]');
		for (const lost of [4, 2, 0]) {
			await button('Finish').click();
			assert((await page.locator('.console').innerText()).includes('Intake drops · ' + lost));
			assert.equal(await page.locator('.result.passed').count(), Number(lost === 0));
			if (lost) await rack.press('Enter');
		}
		assert.deepEqual(errors, []);
		await page.close();
	}
} finally {
	await browser.close();
}
