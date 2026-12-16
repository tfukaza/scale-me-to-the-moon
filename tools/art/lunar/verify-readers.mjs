// Check the painted CPU inlets on both launch goals, separately from the JS spindle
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

async function check(browser, label, pins, head, expected, goal = 2) {
	const page = await browser.newPage({
		viewport: { width: 1360, height: 840 },
		deviceScaleFactor: 1.25,
		reducedMotion: 'no-preference',
	});
	const errors = [];
	page.on('pageerror', err => errors.push(err.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.addInitScript(({ goal, pins }) => {
		const last = 'kits/celebrity/' + goal;
		localStorage.setItem('moon-rocket-campaign-v1', JSON.stringify({ last, builds: { [last]: pins }, completed: [] }));
	}, { goal, pins });
	await page.goto(site + '/campaign?chapter=celebrity&goal=' + goal, { waitUntil: 'networkidle' });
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
	const stamp = page.locator('.ticket.stamp .inspect');
	if (goal === 1 && pins[2] === 4) {
		await seek(807.99);
		assert.equal(await page.locator('.inspect.missed').count(), 0);
		await seek(808);
		assert.match(await stamp.innerText(), /Missing #3/);
		await click('Finish');
		assert.match(await stamp.innerText(), /Missing #3/);
		assert.equal(await page.locator('.result.passed').count(), 0);
		assert.deepEqual(errors, []);
		await page.close();
		return;
	}
	await click('Resume');
	const frames = [];
	let paused = false;
	for (let i = 0; i < fps * 3; i++) {
		await page.clock.runFor(frameStep(i));
		const frame = await sample();
		if (frame.at !== frames.at(-1)?.at) frames.push(frame);
		if (!paused && frame.at >= (goal === 1 ? 804.2 : 805)) {
			await click('Pause');
			const stopped = await sample();
			assert(stopped.at < (goal === 1 ? 804.5 : 808), 'missed the CPU burst');
			await page.clock.runFor(500);
			assert.deepEqual(await sample(), stopped, 'the inlets moved while paused');
			await click('Resume');
			paused = true;
		}
		if (frame.at >= 820) break;
	}
	assert(paused && frames.at(-1).at >= 820, 'playback failed to resume');
	await click('Pause');
	if (goal === 1) {
		const lone = frames.filter(f => f.at >= 804 && f.at < 804.5);
		const occupied = head ? [1] : [0, 1];
		for (const side of occupied) {
			const areas = lone.map(f => f.inlets[side].area);
			console.log(label, side ? 'right' : 'left', 'slip pixels at 1×', areas.join(' '));
			assert(areas.filter(area => area > 40).length >= 5, 'a single request vanished below the lip');
			assert(areas[0] < 100 && areas.at(-1) < 100 && Math.max(...areas) > 150, 'missing lift or release');
		}
		for (const start of [804, 2604, 4404]) {
			await seek(start + 0.25);
			const held = await sample();
			await seek(start + 0.5);
			const released = await sample();
			for (const side of occupied) {
				assert(held.inlets[side].area > 150, 'missed a later visit');
				assert.equal(released.inlets[side].area, 0, 'the ticket remained after CPU release');
			}
			if (head) assert.equal(held.inlets[0].area, 0, 'a vacant inlet took work');
		}
		if (pins[3] === 1) {
			await seek(2618.99);
			assert.equal(await page.locator('.inspect.missed').count(), 0, 'a stale reply was revealed early');
			await seek(2619);
			assert.match(await stamp.innerText(), /Missing #4/);
			assert.equal(await page.locator('.inspect.missed').count(), 1);
			await seek(848.5);
			assert.match(await stamp.innerText(), /Delivery/);
			assert.equal(await page.locator('.inspect.missed').count(), 0, 'stale result survived rewind');
		}
	}
	if (goal === 2 && !pins[5]) {
		// Crew 5 has the SQL lane. The other lookup remains queued.
		// Compare the full static crop on either side of the cutoff.
		await seek(5999.99);
		const beforeClose = await sample();
		assert(beforeClose.wells[0].area > 100, 'the active lookup never reached Clone');
		await seek(6000);
		const closed = await sample();
		assert.deepEqual(closed.wells, beforeClose.wells, 'closing released an unfinished scan');
		console.log(label, 'Clone occupied at close', closed.wells[0].area);
	}
	await seek(799);
	await page.clock.runFor(100);
	assert.deepEqual(await sample(), idle, 'rewind left work on the deck');
	await click('Finish');
	if (goal === 1 && pins[3] === 1) assert.match(await stamp.innerText(), /Missing #4/);
	assert.equal(await page.locator('.result.passed').count(), Number(expected === 100));
	assert((await page.locator('body').innerText()).includes('· ' + expected + '% '), 'unexpected timely deliveries');
	assert.deepEqual(errors, []);
	await page.close();
	// The Redis return fiber crosses the right-hand inlet during a
	// queued scan. Use the uncached layouts to measure the bare lift.
	if (goal === 1 || !pins[5]) return;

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
	await check(browser, 'One reader', [0, 0, 0, 0, 1, 0, 0, 0, 0], 1, 100, 1);
	await check(browser, 'One split request', [0, 1, 0, 0, 1, 0, 0, 0, 0], 0, 100, 1);
	await check(browser, 'Stale Redis', [0, 0, 0, 1, 1, 0, 0, 0, 0], 1, 33.33, 1);
	await check(browser, 'Empty selection', [0, 0, 4, 0, 1, 0, 0, 0, 0], 1, 0, 1);
	await check(browser, 'Scan at cutoff', [4, 1, 2, 2, 1, 0, 0, 0, 0], 0, 0);
	await check(browser, 'Parallel', [2, 1, 2, 0, 1, 1, 0, 0, 0], 0, 100);
	await check(browser, 'Filter → Clone', [2, 1, 2, 0, 1, 1, 0, 0, 2], 1, 100);
	await check(browser, 'Clone → Filter', [2, 1, 2, 0, 1, 1, 0, 2, 0], -1, 66.67);
	await check(browser, 'Empty Filter → Clone', [2, 1, 4, 2, 1, 1, 0, 0, 2], 1, 0);
} finally {
	await browser.close();
}
