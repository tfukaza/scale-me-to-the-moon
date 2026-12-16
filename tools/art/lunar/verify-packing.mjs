// A 1× customer sees a seal appear under the Assembler at contact,
// even if the job waited behind another delivery or traffic accelerated.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { fps, frameStep, installCaptureClock, pauseForCapture } from './capture-rate.mjs';
import { site } from './campaign-site.mjs';

const sheet = PNG.sync.read(readFileSync(new URL('../../../app/static/machines/pallet-cutaway.png', import.meta.url)));
const motion = JSON.parse(readFileSync(new URL('../../../app/src/lib/pallet/works/chamber-motion.json', import.meta.url)));

// Look for the actual working face in the lowest pose, independently
// of the status lamp. Ignore transparent gaps between the ram and load.
function contactMask(right) {
	const [x, y, w, h, dx, dy] = motion.assemble.front[Number(right)].at(-1);
	const mask = [];
	for (let u = 0; u < w; u++) {
		for (let v = 0; v < h; v++) {
			// The right view also has a small light below the die on the cheek.
			if (Math.abs(u + dx) > 8 || v + dy < -29 || v + dy > -24) continue;
			const pixel = sheet.data.readUInt32BE(4 * (x + u + (y + v) * sheet.width));
			if (pixel & 255) mask.push([u + dx, v + dy, pixel >>> 8]);
		}
	}
	assert(mask.length > 35);
	return mask;
}

function sample(press, mask) {
	const canvas = document.querySelector('.field canvas');
	const host = press.closest('.host').getBoundingClientRect();
	const floor = canvas.getBoundingClientRect();
	const unit = floor.width / canvas.width;
	const x = Math.round((host.left - floor.left) / unit);
	const y = Math.round((host.top - floor.top) / unit) + 3;
	const { data } = canvas.getContext('2d').getImageData(x - 12, y - 36, 24, 34);
	const color = (u, v) => {
		const i = ((v + 36) * 24 + u + 12) * 4;
		return (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
	};
	const seals = [0x70f9df, 0xff9a92, 0xdaaaff];
	let n = 0, key = -1, sx = 0, sy = 0, slip = 0;
	for (let u = -12; u < 12; u++) {
		for (let v = -23; v <= -3; v++) {
			const c = color(u, v);
			if (c === 0xf3e7c9 && u >= -8 && u <= -2 && v >= -19 && v <= -12) slip++;
			const k = seals.indexOf(c);
			if (k < 0) continue;
			n++;
			key = k;
			sx += u;
			sy += v;
		}
	}
	return {
		at: document.querySelector('input[aria-label="Replay"]').valueAsNumber,
		closed: mask.every(([u, v, c]) => color(u, v) === c),
		slip, key, n,
		x: n && Math.round(sx / n),
		y: n && Math.round(sy / n),
	};
}

function check(frames, start, key, right) {
	const stroke = frames.filter((f) => f.at >= start && f.at < start + 32);
	const contact = stroke.findIndex((f) => f.closed);
	const visible = stroke.findIndex((f) => f.n);
	const clear = stroke.findIndex((f) => f.n && f.y <= -16);
	const label = (right ? 'Z' : 'X') + ' at ' + start + ' ms';
	console.log(label, '· first seal', visible, '· seated', clear, '· contact', contact);
	assert(contact >= 0, label + ' missed full extension');
	assert(visible > 0 && stroke.slice(0, visible).some((f) => f.slip >= 4), label + ' no incoming slip');
	assert(clear >= visible && clear - visible <= 3, label + ' did not lift a sealed carton');
	assert(Math.abs(clear - contact) <= 2, label + ' lifted away from the die');
	assert(stroke.slice(visible).every((f) => !f.slip && (!f.n || f.key === key)), label + ' changed the order');
	// The seal sits on the front-left face for both travel directions.
	const seated = stroke[clear];
	assert(Math.abs(seated.x + 7) <= 1, label + ' missed the center of the die');
	const shipped = stroke.slice(clear).some((f) => (right ? f.x < -9 : f.x > -3) && f.n >= 3);
	assert(shipped && !stroke.at(-1).n, label + ' missed the exit');
}

async function play(browser, queued, right) {
	const page = await browser.newPage({
		viewport: { width: 1550, height: 950 },
		deviceScaleFactor: 1.25,
		reducedMotion: 'no-preference',
	});
	const errors = [];
	page.on('pageerror', (err) => errors.push(err.message));
	await page.routeWebSocket('**/*', () => {});
	await installCaptureClock(page);
	const setup = right ? [2, 1, 2, 0, 0, 1] : [1, 2, 2, 0, 1, 0];
	await page.addInitScript((pins) => {
		const last = 'kits/night/3/extra';
		localStorage.setItem('moon-rocket-campaign-v1', JSON.stringify({ last, builds: { [last]: pins }, completed: [] }));
	}, [0, queued ? 2 : 1, ...setup, 0, 0, 0, 0]);
	await page.goto(site + '/campaign?chapter=night&goal=3&extra=1', { waitUntil: 'networkidle' });
	const press = page.locator('[data-module-pad="2"][data-tile="2"]');
	assert.match(await press.getAttribute('aria-label'), /Filter → Assembler/);
	const button = (name) => page.getByRole('button', { name, exact: true });
	assert.equal(await button('Speed').innerText(), '1×');
	await pauseForCapture(page);
	const mask = contactMask(right);
	const frames = [];
	await button('▶ Run').evaluate((b) => b.click());
	for (let i = 0; i < fps * 8; i++) {
		await page.clock.runFor(frameStep(i));
		const frame = await press.evaluate(sample, mask);
		frames.push(frame);
		if (frame.at >= (queued ? 136 : 104)) break;
	}
	await button('Finish').evaluate((b) => b.click());
	assert.equal(await page.locator('.result.passed').count(), Number(!queued));
	assert.deepEqual(errors, []);
	await page.close();
	// Sending both kinds of work to A puts two direct packages ahead of
	// the same pair of filtered orders. The customer sees the wait.
	if (queued) {
		check(frames, 8, 2, right);
		check(frames, 40, 1, right);
	}
	check(frames, queued ? 72 : 40, 0, right);
	check(frames, queued ? 104 : 72, 1, right);
}

const browser = await chromium.launch();
try {
	for (const right of [false, true]) {
		await play(browser, false, right);
		await play(browser, true, right);
	}
} finally {
	await browser.close();
}
