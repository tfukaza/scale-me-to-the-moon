// Follow two distinct inputs through the fixed NGINX cabinets in Three CPUs.
// Use only the real floor and replay controls, including after a seek.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';

function inspect(pad) {
	const canvas = document.querySelector('.field canvas');
	const host = pad.closest('.host').getBoundingClientRect();
	const rect = canvas.getBoundingClientRect();
	const pitch = rect.width / canvas.width;
	const x = Math.round((host.left - rect.left) / pitch);
	const y = Math.round((host.top - rect.top) / pitch);
	const pen = canvas.getContext('2d');
	function cell(dx, dy, w, h) {
		const { data } = pen.getImageData(x + dx, y + dy, w, h);
		let hash = 0, lit = 0, coral = 0, cyan = 0;
		for (let i = 0; i < data.length; i += 4) {
			hash = Math.imul(hash, 31) + data[i] + (data[i + 1] << 8) + (data[i + 2] << 16);
			if (data[i] < 155 && data[i + 1] > 180 && data[i + 2] > 180) lit++;
			if (data[i] > 180 && data[i + 1] < 157 && data[i + 2] < 155) coral++;
			if (data[i] < 180 && data[i + 1] > 188 && data[i + 2] > 210) cyan++;
		}
		return { hash, lit, coral, cyan };
	}
	return {
		at: document.querySelector('input[aria-label="Replay"]').valueAsNumber,
		blueprint: cell(-66, -48, 36, 22).hash,
		parcel: cell(30, -48, 36, 22).hash,
		relay: cell(-21, -24, 42, 28).hash,
		left: cell(-12, -38, 12, 20).coral,
		right: cell(0, -38, 12, 20).coral,
		lead: cell(-157, -68, 60, 42),
		// The package cabinet faces the other way. A is the outer post.
		a: cell(40, -98, 11, 12).lit,
		b: cell(17, -85, 11, 12).lit,
	};
}

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.addInitScript(() => {
		const last = 'kits/night/1/extra';
		localStorage.setItem('moon-rocket-campaign-v1', JSON.stringify({
			last, builds: { [last]: [1, 2, 0, 2, 1, 2] }, completed: [],
		}));
	});
	await page.goto(site + '/campaign?chapter=night&goal=1&extra=1', { waitUntil: 'networkidle' });
	const button = (name) => page.getByRole('button', { name, exact: true });
	const click = (name) => button(name).click();
	const sample = () => page.locator('[data-module-pad="1"]').first().evaluate(inspect);
	assert.equal(await button('Speed').innerText(), '1×');
	await pauseForCapture(page);
	await click('▶ Run');
	const frames = [];
	let paused = false;
	for (let i = 0; i < 4 * fps; i++) {
		await page.clock.runFor(frameStep(i));
		const frame = await sample();
		frames.push(frame);
		if (!paused && frame.at >= 5.5) {
			await click('Pause');
			const held = await sample();
			await page.clock.runFor(500);
			assert.deepEqual(await sample(), held);
			await click('Resume');
			paused = true;
		}
	}
	const poses = (part, start, end) =>
		new Set(frames.filter((f) => f.at >= start && f.at < end).map((f) => f[part])).size;
	for (const part of ['blueprint', 'parcel']) {
		const n = poses(part, 4, 8);
		console.log(part, n, 'poses at 1×');
		assert(n >= 8);
		assert.equal(poses(part, 10, 35), 1, 'dispatch continued while hosts worked');
	}
	assert(paused);
	assert.equal(poses('relay', 0, 44), 1, 'premature reply');
	assert(poses('relay', 44, 48) >= 5, 'stalled reply mechanism');
	const seek = async (at) => {
		await page.getByRole('slider', { name: 'Replay' }).evaluate((s, v) => {
			s.valueAsNumber = v;
			s.dispatchEvent(new Event('input', { bubbles: true }));
		}, at);
		await page.clock.runFor(60);
		return sample();
	};
	const wave = await seek(6);
	const b = await seek(326);
	const a = await seek(626);
	assert(wave.a >= 20 && wave.b >= 20, JSON.stringify(wave));
	assert(b.b >= 20 && !b.a, JSON.stringify(b));
	assert(a.a >= 20 && !a.b, JSON.stringify(a));
	assert.deepEqual(await seek(6), wave, 'rewind lost the burst');
	await click('Finish');
	assert.equal(await page.locator('.result.passed').count(), 1);
	// In the starter, joining A's two Assemblers leaves CPU 2 able to
	// serve its own calls, but it cannot use CPU 1's assembled product.
	await click('Starter');
	for (const tile of [1, 2])
		await page.locator('[data-module-pad="2"][data-tile="' + tile + '"]').click();
	assert.equal((await seek(43.9)).right, 0, 'refusal beat the worker reply');
	await click('Resume');
	const burst = [];
	for (let i = 0; i < fps; i++) {
		await page.clock.runFor(frameStep(i));
		const f = await sample();
		if (f.at >= 48) break;
		burst.push(f);
	}
	await click('Pause');
	assert(burst.length >= 6 && burst.every((f) => f.right > 10 && !f.left), 'wrong return contact');
	assert(new Set(burst.map((f) => f.relay)).size >= 5, 'refusal stalled the return lift');
	const mixed = await seek(46);
	assert(mixed.lead.coral > 20 && mixed.lead.cyan > 20, 'one coincident reply concealed the other');
	await click('Finish');
	assert.equal(await page.locator('.result.passed').count(), 0);
	await click('Show settings');
	await click('Trace');
	await click('Show settings');
	const receipt = await sample();
	assert(receipt.at === 48 && receipt.right > 10 && !receipt.left, 'contact lost at receipt');
	assert.equal((await seek(60)).right, 0, 'contact stayed tripped');
	assert.deepEqual(await seek(46), mixed, 'rewind changed the mixed delivery');
	assert.deepEqual(errors, []);
	console.log('Pause, return relay, A+B, B, A, mixed deliveries and replay passed.');
} finally {
	await browser.close();
}
