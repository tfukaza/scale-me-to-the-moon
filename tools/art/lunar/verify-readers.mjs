// Check the painted CPU inlets on Landing day, separately from the JS spindle
// and the longer PostgreSQL strokes. Each run uses its own disposable save.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';

function camera(head) {
	const canvas = document.querySelector('.field canvas');
	const floor = canvas.getBoundingClientRect();
	const host = document.querySelector('[data-module-pad="1"]').closest('.host').getBoundingClientRect();
	const x = Math.round(((host.left - floor.left) * canvas.width) / floor.width);
	const y = Math.round(((host.top - floor.top) * canvas.height) / floor.height);
	const pen = canvas.getContext('2d');
	const replay = document.querySelector('input[aria-label="Replay"]');
	const patch = (cx, top, w, h) => {
		const pixels = () => new Uint32Array(pen.getImageData(x + cx - w / 2, y + top, w, h).data.buffer);
		const idle = pixels();
		return () => {
			const current = pixels();
			let area = 0, rise = 0;
			for (let i = 0; i < current.length; i++) {
				if (current[i] === idle[i]) continue;
				if (!area) rise = h - Math.floor(i / w);
				area++;
			}
			return { area, rise };
		};
	};
	const inlets = [-72, 72].map(cx => patch(cx, -94, 32, 46));
	// The front inlet sits on the same side as the upstream tool.
	// Stay below the central event loop, which moves for either reader.
	const front = patch(head * 24, -43, 10, 14);
	const wells = [-48, 48].map(cx => patch(cx, -75, 40, 54));
	return () => ({
		at: replay.valueAsNumber,
		inlets: inlets.map(sample => sample()),
		front: front(),
		wells: wells.map(sample => sample()),
	});
}

async function check(browser, label, pins, head, expected) {
	const page = await browser.newPage({
		viewport: { width: 1360, height: 840 },
		deviceScaleFactor: 1.25,
		reducedMotion: 'no-preference',
	});
	const errors = [];
	page.on('pageerror', err => errors.push(err.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.addInitScript(pins => {
		const last = 'kits/celebrity/2';
		localStorage.setItem('moon-rocket-campaign-v1', JSON.stringify({ last, builds: { [last]: pins }, completed: [] }));
	}, pins);
	await page.goto(site + '/campaign?chapter=celebrity&goal=2', { waitUntil: 'networkidle' });
	const button = name => page.getByRole('button', { name, exact: true });
	const click = name => button(name).evaluate(b => b.click());
	assert.equal(await button('Speed').innerText(), '1×');
	const seek = value => page.locator('input[aria-label="Replay"]').evaluate((input, value) => {
		input.valueAsNumber = value;
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}, value);
	// Skip the publication, then watch the first wave at the actual 1× rate.
	await seek(799);
	await pauseForCapture(page);
	const view = await page.evaluateHandle(camera, head);
	const sample = () => view.evaluate(read => read());
	const idle = await sample();
	await click('Resume');
	const frames = [];
	let paused = false;
	for (let i = 0; i < fps * 3; i++) {
		await page.clock.runFor(frameStep(i));
		const frame = await sample();
		if (frame.at !== frames.at(-1)?.at) frames.push(frame);
		if (!paused && frame.at >= 805) {
			await click('Pause');
			const stopped = await sample();
			assert(stopped.at < 808, 'missed the CPU burst');
			await page.clock.runFor(500);
			assert.deepEqual(await sample(), stopped, 'the inlets moved while paused');
			await click('Resume');
			paused = true;
		}
		if (frame.at >= 820) break;
	}
	assert(paused && frames.at(-1).at >= 820, 'playback failed to resume');
	await click('Pause');
	await seek(799);
	await page.clock.runFor(100);
	assert.deepEqual(await sample(), idle, 'rewind left work on the deck');
	await click('Finish');
	assert.equal(await page.locator('.result.passed').count(), Number(expected === 100));
	assert((await page.locator('body').innerText()).includes('· ' + expected + '% '), 'unexpected timely deliveries');
	assert.deepEqual(errors, []);
	await page.close();

	const prep = frames.filter(f => f.at >= 804 && f.at < 808);
	const drained = frames.filter(f => f.at >= 808 && f.at < 810);
	assert(prep.length >= 6 && drained.length >= 2, 'too few distinct 1× frames');
	// The Redis fiber passes behind the right seat in this window's first two ms.
	const approach = frames.filter(f => f.at >= 802 && f.at < 804);
	assert(approach.length && approach.every(f => f.inlets.every(s => !s.area)), 'the requests appeared before arrival');
	if (pins[2] === 4) {
		// An empty selector hands off at 804, the very instant requests
		// reach the platform. The parcel must still cross the joint.
		assert(prep.filter(f => f.at < 806).every(f => !f.front.area), 'a stack appeared ahead of the handoff');
		assert(drained.some(f => f.front.area > 10), 'the original parcel never reached the front');
		console.log(label, 'receiving inlet clear until the handoff');
		return;
	}
	if (head) assert(prep.every(f => !f.front.area), 'a downstream reader took a second copy of the queue');
	for (const [i, side] of [-1, 1].entries()) {
		const inlet = prep.map(f => f.inlets[i]);
		const heights = inlet.map(s => s.rise);
		const moves = new Set(frames.filter(f => f.at >= 810 && f.at < 820).map(f => f.wells[i].area));
		console.log(label, i ? 'right' : 'left', 'burst heights', heights.join(' '), 'working poses', moves.size);
		if (head && head !== side) {
			assert(inlet.every(s => !s.area), 'a vacant seat took work');
			continue;
		}
		const peak = heights.indexOf(Math.max(...heights));
		const falling = heights.slice(peak);
		assert(inlet[peak].area > 60 && heights[peak] >= 18, 'no visible waiting slips');
		assert(heights[peak] - heights[0] >= 6, 'the entire stack popped into view');
		assert(new Set(falling).size >= 4 && falling[0] - falling.at(-1) >= 10, 'the waiting slips did not descend');
		assert(drained.every(f => !f.inlets[i].area), 'work remained on the inlet during the SQL round trip');
		assert(moves.size >= 5, 'the subsequent chamber stroke was lost');
	}
}

const browser = await chromium.launch();
try {
	await check(browser, 'Parallel', [2, 1, 2, 0, 1, 1, 0, 0, 0], 0, 100);
	await check(browser, 'Filter → Clone', [2, 1, 2, 0, 1, 1, 0, 0, 2], 1, 100);
	await check(browser, 'Clone → Filter', [2, 1, 2, 0, 1, 1, 0, 2, 0], -1, 66.67);
	await check(browser, 'Empty Filter → Clone', [2, 1, 4, 2, 1, 1, 0, 0, 2], 1, 0);
} finally {
	await browser.close();
}
