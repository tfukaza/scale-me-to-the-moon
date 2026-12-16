// Track the two pole tips and their receivers on the actual Node.js deck.
// A single order should never unplug a fitted second receiver.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';

function sample(router, direction) {
	const canvas = document.querySelector('.field canvas');
	const host = router.closest('.host').getBoundingClientRect();
	const floor = canvas.getBoundingClientRect();
	const unit = floor.width / canvas.width;
	const x = Math.round((host.left - floor.left) / unit);
	const y = Math.round((host.top - floor.top) / unit) + 3;
	const { data } = canvas.getContext('2d').getImageData(x - 32, y - 72, 64, 60);
	function index(dx, dy) {
		return 4 * ((direction > 0 ? dx : -dx - 1) + 32 + (dy + 72) * 64);
	}
	// The ice-blue contact on A swings left, B down. Project each onto its
	// longer axis and ignore isolated highlights on the casing.
	function tip(a) {
		let n = 0;
		let sum = 0;
		for (let u = a ? -21 : 1; u <= (a ? -1 : 10); u++) {
			for (let v = a ? -43 : -38; v <= (a ? -35 : -22); v++) {
				const i = index(u, v);
				if (data[i] < 165 || data[i] > 200 || data[i + 1] < 209 || data[i + 2] < 224) continue;
				sum += a ? -u : v + 38;
				n++;
			}
		}
		return n >= 15 ? Math.round(10 * sum / n) / 10 : 0;
	}
	function mast(dx, dy) {
		let ring = 0;
		let lit = 0;
		for (let u = dx - 4; u <= dx + 4; u++) {
			for (let v = dy - 10; v <= dy + 6; v++) {
				const i = index(u, v);
				if (data[i] > 70 && data[i] > 1.4 * data[i + 1] && data[i] > 1.25 * data[i + 2]) ring++;
				if (data[i] < 155 && data[i + 1] > 180 && data[i + 2] > 180) lit++;
			}
		}
		return { ring, lit };
	}
	return {
		at: document.querySelector('input[aria-label="Replay"]').valueAsNumber,
		a: tip(true),
		b: tip(false),
		ra: mast(3, -60),
		rb: mast(25, -47),
	};
}

function stroke(frames, start, arm) {
	const other = arm === 'a' ? 'b' : 'a';
	const work = frames.filter((f) => f.at >= start && f.at < start + 2.5);
	assert(work.every((f) => !f[other] && !f['r' + other].lit), 'wrong pole moved');
	assert(work.some((f) => f['r' + arm].lit >= 20), 'missing receiver signal');
	const path = work.map((f) => f[arm]);
	const peak = Math.max(...path);
	assert(peak >= (arm === 'a' ? 14 : 10), 'incomplete throw');
	// The first reservation plays at classroom pace. Check the blade
	// actually travels both ways rather than snapping back to idle.
	if (start === 6.5) {
		const positions = new Set(path).size;
		const changes = path.filter((v, i) => i && v !== path[i - 1]).length;
		assert(positions >= 8 && changes >= 12, 'stepped selector');
		assert(path[0] < peak / 2 && path.at(-1) < peak / 2, 'abrupt return');
		console.log(arm, positions, 'visible positions,', changes, 'changes');
	}
}

async function play(browser, pins, direction) {
	const page = await browser.newPage({
		viewport: { width: 1550, height: 950 },
		deviceScaleFactor: 1.25,
		reducedMotion: 'no-preference',
	});
	const errors = [];
	page.on('pageerror', (err) => errors.push(err.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	await page.addInitScript((pins) => {
		const last = 'kits/sharding/1';
		localStorage.setItem('moon-rocket-campaign-v1', JSON.stringify({ last, builds: { [last]: pins }, completed: [] }));
	}, pins);
	await page.goto(site + '/campaign?chapter=sharding&goal=1', { waitUntil: 'networkidle' });
	const router = page.locator('[data-module-pad="1"][data-tile="2"]');
	assert.match(await router.getAttribute('aria-label'), /Filter → Router/);
	const button = (name) => page.getByRole('button', { name, exact: true });
	const click = (name) => button(name).evaluate((b) => b.click());
	assert.equal(await button('Speed').innerText(), '1×');
	await pauseForCapture(page);
	await click('▶ Run');
	const frames = [];
	let paused = false;
	// A second serial traversal now gets a full stroke at 1×. Sample
	// through its measured end, allowing up to four seconds on screen.
	for (let i = 0; i < fps * 4; i++) {
		await page.clock.runFor(frameStep(i));
		const frame = await router.evaluate(sample, direction);
		frames.push(frame);
		if (frame.at >= 25) break;
		if (!paused && frame.at >= 7.5) {
			await click('Pause');
			const stopped = await router.evaluate(sample, direction);
			await page.clock.runFor(500);
			assert.deepEqual(await router.evaluate(sample, direction), stopped, 'moved while paused');
			await click('Resume');
			paused = true;
		}
	}
	const dual = !!pins[0];
	await click('Finish');
	assert.equal(await page.locator('.result.passed').count(), Number(dual));
	assert.deepEqual(errors, []);
	await page.close();
	assert(paused && frames.at(-1).at >= 25, 'missed second job');
	assert(frames.every((f) => f.ra.ring >= 16 && (f.rb.ring >= 16) === dual), 'receiver disconnected');
	stroke(frames, 6.5, direction > 0 ? 'a' : 'b');
	stroke(frames, 22.5, dual && direction > 0 ? 'b' : 'a');
	const lead = frames.filter((f) => f.at >= 9 && f.at < 13);
	assert(lead.length && lead.every((f) => !f.a && !f.b), 'working during outgoing fiber hop');
}

const browser = await chromium.launch();
try {
	await play(browser, [1, 10, 10, 1, 1, 1], 1);
	await play(browser, [1, 5, 5, 2, 2, 2], -1);
	await play(browser, [0, 10, 10, 1, 1, 1], 1);
} finally {
	await browser.close();
}
