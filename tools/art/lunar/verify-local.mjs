// Run all groups, or pass "replicas", "workers" or "sites" for a single group.
// Each board starts in its own browser context. Only the player edits the save.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { buildMissing, wire } from './construction.mjs';

const group = process.argv[2] ?? 'all';
assert(['all', 'replicas', 'workers', 'sites'].includes(group), 'Expected replicas, workers or sites');
const browser = await chromium.launch();
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const pad = (page, index) => page.locator(`[data-pad="${index}"]`);
const increase = (page, index) => page.locator(`[data-increase="${index}"]`).click();

async function play(query, exercise) {
	const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: 1.25 });
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.routeWebSocket('**/*', () => {});
	page.setDefaultTimeout(6000);
	try {
		console.log(query);
		await page.goto(site + '/campaign?chapter=' + query, { waitUntil: 'networkidle' });
		await pad(page, 0).waitFor();
		await exercise(page);
		assert.deepEqual(errors, []);
	} finally {
		await page.close();
	}
}

async function finish(page, label, pass, expected) {
	await click(page, 'Finish');
	await page.locator('.result').waitFor();
	await click(page, 'Targets');
	const rows = await page.locator('dialog[open] .test b').allInnerTexts();
	const values = rows.map((s) => parseFloat(s.split('→').at(-1).replace('$', '').replaceAll(',', '')));
	await click(page, 'Close receipts');
	console.log('  ' + label, values);
	assert.deepEqual(values, expected, label);
	assert.equal(await page.locator('.result.passed').count(), Number(pass), label);
}

async function entries(page) {
	await click(page, 'Receipts');
	const rows = await page.locator('dialog[open] .entry').evaluateAll((elements) =>
		elements.map(({ dataset: d, textContent }) => ({ at: +d.at, pad: +d.station, op: d.op, text: textContent })),
	);
	await click(page, 'Close receipts');
	return (station, op) => rows.filter((e) => e.pad === station && e.op === op);
}

async function pauseAndResume(page) {
	const slider = page.getByRole('slider', { name: 'Replay' });
	const advance = (ms) => page.waitForFunction((t) =>
		document.querySelector('input[aria-label="Replay"]').valueAsNumber > t, ms);
	await click(page, '▶ Run');
	await advance(10);
	await click(page, 'Pause');
	const held = await slider.inputValue();
	await page.waitForTimeout(150);
	assert.equal(await slider.inputValue(), held);
	await click(page, 'Resume');
	await advance(Number(held));
}

async function receiptReads(page) {
	await pad(page, 1).click();
	await click(page, 'With receipt');
	await click(page, 'Primary');
	await click(page, 'Close parts');
}

// Read the two pressed metal plates from the real floor. Resolve each
// from the label on its own machine so camera and DPR changes are covered.
async function shelves(page, primary, replica) {
	const actual = await page.evaluate(() => {
		const canvas = document.querySelector('.field canvas');
		const field = canvas.getBoundingClientRect();
		const unit = field.width / canvas.width;
		const c = canvas.getContext('2d');
		return [2, 3].map(index => {
			const r = document.querySelector('[data-pad="' + index + '"]').getBoundingClientRect();
			// The front record sits at (-10,-31) from the pivot. Allow one
			// CSS pixel of rounding at the edge of the machine's nameplate.
			const x = Math.round((r.left + r.width / 2 - field.left) / unit) + 5;
			const y = Math.round((r.top - field.top) / unit) - 37 - 48;
			const { data } = c.getImageData(x - 3, y - 3, 28, 22);
			const color = (u, v) => {
				const i = 4 * (v * 28 + u);
				return (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
			};
			for (let j = 0; j <= 6; j++) for (let i = 0; i <= 6; i++) {
				if (color(i, j) !== 0x0d181f || color(i + 1, j + 1) !== 0xa4b9bb ||
					color(i + 20, j + 14) !== 0xa4b9bb) continue;
				let digit = '';
				for (let k = 0; k < 15; k++) {
					const col = i + 12 + 2 * (k % 3), row = j + 3 + 2 * Math.floor(k / 3);
					const ink = color(col, row);
					if (ink !== color(col + 1, row + 1)) throw Error('Split revision digit');
					digit += ink === 0xfbf1d5 ? '1' : '0';
				}
				return ['', '010110010010111', '111001111100111'].indexOf(digit);
			}
			return 0;
		});
	});
	assert.deepEqual(actual, [primary, replica], 'Shelf editions at ' + await page.getByRole('slider', { name: 'Replay' }).inputValue());
}

// The upper ear used to be outside the generic button rectangle.
// Test the opaque metal and open sky against the actual desktop cursor.
async function warehouseRoof(page) {
	const hits = await pad(page, 2).evaluate(button => {
		const canvas = document.querySelector('.field canvas');
		const field = canvas.getBoundingClientRect(), unit = field.width / canvas.width;
		const plate = button.querySelector('[aria-hidden]').getBoundingClientRect();
		const x = Math.round((plate.left - field.left) / unit) + 80;
		const y = Math.round((plate.top - field.top) / unit) + 126;
		const { data } = canvas.getContext('2d').getImageData(x - 46, y - 124, 90, 22);
		let copper = 0, gap = 0, wrong = 0;
		for (let j = 1; j < 21; j += 2) for (let i = 1; i < 89; i += 2) {
			const alpha = (u, v) => data[4 * (90 * v + u) + 3];
			const a = alpha(i, j);
			if ((a !== 255 && a !== 0) || alpha(i + 1, j) !== a || alpha(i - 1, j) !== a ||
				alpha(i, j - 1) !== a || alpha(i, j + 1) !== a) continue;
			const hit = document.elementFromPoint(field.left + unit * (x - 46 + i + 0.5),
				field.top + unit * (y - 124 + j + 0.5));
			if (a) copper++; else gap++;
			if (button.contains(hit) !== !!a) wrong++;
		}
		return { copper, gap, wrong };
	});
	assert(hits.copper > 75 && hits.gap > 75, JSON.stringify(hits));
	assert.equal(hits.wrong, 0, JSON.stringify(hits));
}

async function compareShelves(page) {
	const slider = page.getByRole('slider', { name: 'Replay' });
	const jump = page.getByRole('button', { name: 'Compare shelves at 154 ms' });
	await shelves(page, 0, 0); // summary refers to a past miss
	await jump.press('Enter');
	assert.equal(await slider.inputValue(), '154');
	await shelves(page, 2, 1);
	await warehouseRoof(page);
	assert.equal(await pad(page, 1).getAttribute('aria-describedby'), 'receipt-route-hint');
	await page.setViewportSize({ width: 1024, height: 680 });
	await page.waitForTimeout(180);
	await shelves(page, 2, 1);
	await warehouseRoof(page);
	await page.setViewportSize({ width: 1360, height: 810 });
	await page.waitForTimeout(180);
	for (const ms of [44, 45, 229, 231, 232, 154]) {
		await slider.evaluate((el, t) => {
			el.valueAsNumber = t;
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}, ms);
		await shelves(page, ms < 45 ? 1 : 2, ms < 232 ? 1 : 2);
	}
	await warehouseRoof(page);
	await click(page, 'Resume');
	await page.waitForTimeout(125);
	await shelves(page, 0, 0);
	await click(page, 'Pause');
	await shelves(page, 2, 1);
	await click(page, 'Finish');
	await jump.waitFor();
}

async function replicas() {
	await play('morning-edition&goal=1', async (page) => {
		await finish(page, 'primary only', false, [4]);
		await buildMissing(page);
		await wire(page, 2, 3);
		await finish(page, 'copy cable only', false, [4]);
		assert.match(await pad(page, 3).innerText(), /Copy only/i);
		const copy = await entries(page);
		assert(copy(3, 'copy').length > 0);
		assert.equal(copy(3, 'read').length, 0);

		await wire(page, 1, 3);
		await finish(page, 'public query cable', true, [7]);
		assert.doesNotMatch(await pad(page, 3).innerText(), /Copy only/i);
		const served = await entries(page);
		assert.equal(served(3, 'read').length, 6);
		await click(page, 'Next goal →');
		await finish(page, 'stale readback', false, [7, 0]);
		await compareShelves(page);
		await receiptReads(page);
		await finish(page, 'receipt to primary', true, [8, 1]);
		const readback = await entries(page);
		assert.equal(readback(3, 'read').length, 6);
		assert.equal(readback(2, 'read').length, 1);
		assert(readback(0, 'reply').some((e) => e.text.includes('Rae') && e.text.includes('PostgreSQL clone v2')));
	});

	await play('morning-edition&goal=2&extra=1', async (page) => {
		await finish(page, 'two at the gate', false, [2, 5, 0, 5]);
		await increase(page, 3);
		await finish(page, 'two floors, stale readback', false, [0, 6, 0, 7]);
		await receiptReads(page);
		await finish(page, 'two floors, fresh readback', true, [0, 8, 1, 7]);
		const floor = page.locator('[data-core-pad="1"][data-core-tile="2"]');
		assert.match(await floor.getAttribute('aria-label'), /Remove lower floor/);
		await floor.click();
		await finish(page, 'one floor, fresh readback', false, [2, 6, 1, 5]);
		await increase(page, 5);
		await finish(page, 'one floor at 2× still drops simultaneous arrivals', false, [2, 6, 1, 7]);
		await click(page, 'Undo');
		assert.match(await floor.getAttribute('aria-label'), /Copy floor/);
		assert.equal(await page.locator('[data-core-pad="1"][data-core-tile="1"]').count(), 0);
		await floor.click();
		await finish(page, 'physically copied floor', true, [0, 8, 1, 7]);
		await page.locator('[data-decrease="3"]').click();
		await page.locator('[data-intake-pad="1"]').click();
		await finish(page, 'one floor and waiting rack', true, [0, 8, 1, 7]);
	});
}

// A vertical line through the JS spindle hits the painted roof before
// anything else. The roof must clear the canvas edge at every height.
async function roofHeight(page) {
	const { top, height } = await pad(page, 0).evaluate((button) => {
		const canvas = document.querySelector('.field canvas');
		const bounds = canvas.getBoundingClientRect();
		const label = button.getBoundingClientRect();
		const unit = bounds.width / canvas.width;
		const x = Math.round((label.left + label.width / 2 - bounds.left) / unit) - 8;
		const pixels = canvas.getContext('2d').getImageData(x, 0, 1, canvas.height).data;
		let top = 0;
		while (top < canvas.height && !pixels[4 * top + 3]) top++;
		return { top, height: Math.round((label.top - bounds.top) / unit) - top };
	});
	assert(top > 0 && height > 0, 'Node.js roof missing or clipped');
	return height;
}

async function toggleLocal(page, machine, drag) {
	await pad(page, 0).click();
	const tool = page.locator(`[data-local-part="${machine}"]`);
	const seat = page.locator('[data-local-seat="0"]');
	if (drag) {
		// The seat only exists after dragstart. Move off the button first.
		await tool.hover();
		await page.mouse.down();
		const source = await tool.boundingBox();
		await page.mouse.move(source.x + source.width / 2, source.y - 16, { steps: 6 });
		await seat.waitFor();
		const { x, y, width, height } = await seat.boundingBox();
		await page.mouse.move(x + width / 2, y + height / 2, { steps: 8 });
		await page.mouse.up();
	} else {
		await tool.click();
		await seat.click();
	}
	await tool.waitFor({ state: 'hidden' });
}

// Follow the purple read ticket through a jam. A rejected job can throw
// sparks near the inlet, but cannot erase or displace the waiting seal.
async function checkBrake(page) {
	const sample = await pad(page, 0).evaluate(async (button) => {
		const canvas = document.querySelector('.field canvas');
		const ctx = canvas.getContext('2d');
		const slider = document.querySelector('input[aria-label="Replay"]');
		const bounds = canvas.getBoundingClientRect();
		const plate = button.getBoundingClientRect();
		const unit = bounds.width / canvas.width;
		const x = Math.round((plate.left + plate.width / 2 - bounds.left) / unit);
		const y = Math.round((plate.top - bounds.top) / unit);
		const frames = {};
		for (const ms of [0, 120, 250, 300, 500, 509, 510, 512, 515, 527, 530, 195]) {
			slider.valueAsNumber = ms;
			slider.dispatchEvent(new Event('input', { bubbles: true }));
			await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			const pixels = ctx.getImageData(x - 90, y - 96, 180, 75).data;
			const ink = [];
			for (let i = 0; i < pixels.length; i += 4) {
				const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
				if (r > 113 && b - g > 24 && b > r && r > g) ink.push(i / 4);
			}
			frames[ms] = ink;
		}
		return frames;
	});
	assert.equal(sample[0].length, 0);
	assert(sample[120].length >= 10 && sample[120].every(i => i % 180 < 40));
	for (const t of [195, 250, 300, 500, 509, 510])
		assert.deepEqual(sample[t], sample[120], 'Ticket moved before pickup at ' + t);
	const left = ms => Math.min(...sample[ms].map(i => i % 180));
	assert(left(510) < left(512) && left(512) < left(515) && left(515) < 90);
	assert(sample[527].length > 4 * sample[120].length && left(527) > 90, 'Filled return at the opposite opening');
	assert.equal(sample[530].length, 0);
	console.log('  Held the same ' + sample[120].length + ' ticket pixels through loss, release and rewind');
}

async function workers(chapter, machine, service) {
	const query = chapter + '&goal=2&extra=1';
	await play(query, async (page) => {
		await pauseAndResume(page);
		await finish(page, 'local starter', false, [1, 2, 8]);
		const single = await roofHeight(page);
		await toggleLocal(page, machine, false);
		await toggleLocal(page, machine, true);
		await finish(page, 'dragged back onto Node.js', false, [1, 2, 8]);

		await increase(page, 4);
		await increase(page, 4);
		const fast = machine === 'celery';
		await finish(page, 'one floor at 3×', fast, [fast ? 4 : 0, 4, 24]);
		await click(page, 'Undo');
		await click(page, 'Undo');
		await finish(page, 'speed undone', false, [1, 2, 8]);
		await increase(page, 1);
		await increase(page, 1);
		await finish(page, 'three floors at 1×', true, [4, 4, 24]);
		assert.equal((await roofHeight(page)) - single, 2 * 88, 'two additional 88-pixel floors');
		const local = await entries(page);
		assert.equal(local(1, 'wait').length, 0);
		assert.equal(local(2, 'work').length, 0);
		assert.equal(local(0, 'reply').length, 8);
		// One lookup finishes while the first local job is still running.
		assert.equal(local(0, 'reply')[0].at, 70);
		assert(local(0, 'reply').some(({ at }) => at === 10 + service));
	});

	await play(query, async (page) => {
		await toggleLocal(page, machine, true);
		await buildMissing(page);
		await increase(page, 2);
		await increase(page, 2);
		await finish(page, 'two rented slots, disconnected', false, [4, 0, 20]);
		assert.match(await pad(page, 2).innerText(), /Unwired/);
		const idle = await entries(page);
		assert.equal(idle(1, 'wait').length, 4);
		assert.equal(idle(2, 'work').length, 0);

		await wire(page, 1, 2);
		await finish(page, 'two connected slots', true, [4, 4, 20]);
		const connected = await entries(page);
		assert.equal(connected(2, 'work').length, 4);
		assert.equal(connected(2, 'work')[0].at, 18);
		assert.equal(connected(2, 'reply')[0].at, 18 + service);
		await page.locator('[data-decrease="2"]').click();
		await finish(page, 'one connected slot', false, [4, 3, 14]);
		await click(page, 'Undo');
		await page.reload({ waitUntil: 'networkidle' });
		await pad(page, 2).waitFor();
		await finish(page, 'restored two connected slots', true, [4, 4, 20]);
	});
}

async function sites() {
	const place = async (page) => {
		await page.locator('[data-build="6"]').click();
		await page.locator('[data-foundation="6"]').click();
		assert.match(await pad(page, 6).innerText(), /Unwired/);
		assert.equal(await page.locator('[data-increase="2"]').count(), 0);
		await pad(page, 6).click();
		await pad(page, 0).click();
		assert(await page.locator('[data-decrease="2"]').isDisabled());
	};

	await play('video-site&goal=1', async (page) => {
		await finish(page, 'one CPU late', false, [240, 203, 0, 0, 35.5, 7]);
		await increase(page, 1);
		await finish(page, 'one host at 2×', true, [105, 63, 0, 0, 43.64, 8]);
		await click(page, 'Undo');
		await place(page);
		const pair = [134, 62, 0, 0, 47.57, 7];
		await finish(page, 'two hosts at 1×', true, pair);
		await increase(page, 2);
		await finish(page, 'faster B over budget', false, [77, 40, 0, 0, 55.57, 7]);
		await page.locator('[data-decrease="2"]').click();
		await page.locator('[data-remove]').click();
		await page.locator('[data-cut="2"]').click();
		assert.match(await pad(page, 6).innerText(), /Unwired/);
		await click(page, 'Undo');
		await page.locator('[data-remove]').click();
		await pad(page, 6).click();
		await page.locator('[data-build="6"]').waitFor();
		await click(page, 'Undo');
		await page.reload({ waitUntil: 'networkidle' });
		await pad(page, 6).waitFor();
		await pauseAndResume(page);
		await finish(page, 'restored both hosts', true, pair);
	});

	await play('video-site&goal=5', async (page) => {
		await place(page);
		await increase(page, 2);
		await pad(page, 2).click();
		for (const [slot, part] of [[4, 1], [5, 3]]) {
			await page.locator('[data-slot="' + slot + '"]').click();
			await page.locator('[data-part="' + part + '"]').click();
		}
		await click(page, 'Close parts');
		const protectedSites = [3, 79, 43, 106.81, 3, 1];
		await finish(page, 'replica with both sites', true, protectedSites);
		for (const [time, down] of [[5999], [6000, 1], [12000], [16000, 6], [22000], [6910, 1], [0]]) {
			await page.getByRole('slider', { name: 'Replay' }).evaluate((el, ms) => {
				el.valueAsNumber = ms;
				el.dispatchEvent(new Event('input', { bubbles: true }));
			}, time);
			await page.waitForFunction((ms) => document.querySelector('input[aria-label="Replay"]').valueAsNumber === ms, time);
			const outages = await page.locator('[data-pad].outage').evaluateAll((nodes) => nodes.map((el) => +el.dataset.pad));
			assert.deepEqual(outages, down === undefined ? [] : [down], 'power at ' + time);
		}
		await pad(page, 6).click();
		await click(page, 'Fit FFmpeg · Both hosts');
		await page.locator('[data-local-seat="6"]').click();
		await finish(page, 'shared inline build', false, [26, 2003, 468, 104.77, 0, 1]);
		await wire(page, 6, 3);
		await finish(page, 'reconnected RabbitMQ from B', true, protectedSites);
	});
}

try {
	if (group === 'all' || group === 'sites') await sites();
	if (group === 'all' || group === 'replicas') await replicas();
	if (group === 'all' || group === 'workers') {
		await play('render-farm&goal=2&extra=1', checkBrake);
		await workers('render-farm', 'blender', 500);
		await workers('upload-intake', 'celery', 160);
	}
} finally {
	await browser.close();
}
