// Play Breaking news from a fresh profile. Compare commit, application
// and client times from the in-game receipts without assuming a fixed lag.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25 });
await page.routeWebSocket('**/*', () => {});
page.setDefaultTimeout(6000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const click = (name) => page.getByRole('button', { name, exact: true }).click();
const slider = page.getByRole('slider', { name: 'Replay' });
const now = async () => Number(await slider.inputValue());
const pad = (n) => page.locator('[data-pad="' + n + '"]');

async function fit(n, title, choice) {
	await pad(n).click();
	await click(title);
	await click(choice);
	await click('Close parts');
}

async function seek(time, name) {
	await slider.evaluate((input, at) => {
		input.valueAsNumber = at;
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}, time);
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	assert.equal(await now(), time);
	if (name && process.argv.includes('--shots')) {
		const dir = fileURLToPath(new URL('../../../app/.svelte-kit/bench/', import.meta.url));
		await mkdir(dir, { recursive: true });
		await page.screenshot({ path: dir + 'pt-rep-' + name + '.png' });
	}
}

async function finish(pass, values) {
	await click('Finish');
	await page.locator('.result').waitFor();
	assert.equal(await page.locator('.result.passed').count(), Number(pass));
	await click('Targets');
	const scores = await page.locator('dialog[open] .test b').allInnerTexts();
	assert.deepEqual(scores.map((s) => parseFloat(s.split('→').at(-1))), values);
	await click('Close receipts');
	await click('Receipts');
	const entries = await page.locator('dialog[open] .entry').evaluateAll((rows) =>
		rows.map(({ dataset: d }) => ({ at: +d.at, pad: +d.station, op: d.op, committed: d.commit === 'true' })),
	);
	await click('Close receipts');
	return (station, op, committed) => entries
		.filter((e) => e.pad === station && e.op === op && (committed === undefined || e.committed === committed))
		.map((e) => e.at);
}

// Both probes use art pixels relative to a machine, independent of DPR.
async function sample(station, dx, dy, width, height) {
	return pad(station).evaluate((button, [dx, dy, w, h]) => {
		const canvas = document.querySelector('.field canvas');
		const r = canvas.getBoundingClientRect();
		const p = button.getBoundingClientRect();
		const unit = r.width / canvas.width;
		const x = Math.round((p.left + p.width / 2 - r.left) / unit);
		const y = Math.round((p.top - r.top) / unit);
		return Array.from(canvas.getContext('2d').getImageData(x + dx, y + dy, w, h).data);
	}, [dx, dy, width, height]);
}
// The replica strand can pass on either side of the writer's apron.
// Match the actual 3×3 core and its red collar in fiber.switchable().
// The apron trim also has warm highlights, and a diagonal cut can
// put both cores on the same screen row.
async function tips() {
	const width = 400;
	const data = await sample(2, -240, -64, width, 192);
	const core = (i) => data[i] === 255 && data[i + 1] === 233 && data[i + 2] === 196;
	const collar = (i) => data[i] === 255 && data[i + 1] === 105 && data[i + 2] === 94;
	let count = 0, pixels = 0;
	for (let i = 0; i < data.length; i += 4) {
		if (!core(i)) continue;
		pixels++;
		if (core(i - 4) || core(i - 4 * width)) continue;
		for (let y = -1; y <= 3; y++)
			for (let x = -1; x <= 3; x++) {
				const matches = x < 0 || x > 2 || y < 0 || y > 2 ? collar : core;
				assert(matches(i + 4 * (y * width + x)), 'Incomplete exposed fiber tip');
			}
		count++;
	}
	assert.equal(pixels, count * 9, 'Stray exposed fiber pixels');
	return count;
}
// The steel housing stays on the floor when only its cable is cut.
async function roof(station, time, name) {
	await seek(time, name);
	return sample(station, -37, -130, 74, 40);
}
function changed(a, b) {
	let moved = 0;
	for (let i = 0; i < a.length; i += 4)
		if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 20)
			moved++;
	return (moved * 4) / a.length;
}

try {
	await page.goto(site, { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'Play campaign' }).click();
	await click('Chapters');
	await click('Junior');
	await page.getByRole('button', { name: /Breaking news/ }).click();
	assert.equal(await page.getByRole('button', { name: 'Speed' }).innerText(), '1×');
	await click('▶ Run');
	await page.waitForFunction(() => document.querySelector('input[aria-label="Replay"]').valueAsNumber > 10);
	await click('Pause');
	const held = await now();
	await page.waitForTimeout(160);
	assert.equal(await now(), held);
	await click('Resume');
	await page.waitForTimeout(240);
	assert((await now()) > held);
	const local = await finish(false, [0, 2]);
	const receipts = local(0, 'reply');
	const commits = local(2, 'write', true);
	const applyStarts = local(3, 'copy', false);
	const applied = local(3, 'copy', true);
	assert.equal(receipts.length, 2);
	assert.equal(applied.length, 2);
	assert.deepEqual(local(2, 'wait'), commits);
	assert.deepEqual(local(2, 'reply'), []);
	for (const [i, t] of receipts.entries())
		assert(commits[i] < t && t < applyStarts[i] && applyStarts[i] < applied[i]);
	await seek(receipts[0], 'local');
	await seek(0);
	await fit(2, 'Confirmation', 'Both sites');
	const both = await finish(true, [2, 2]);
	assert.deepEqual(both(2, 'write', true), commits);
	assert.deepEqual(both(3, 'copy', true), applied);
	const acknowledgements = both(2, 'reply');
	const confirmed = both(0, 'reply');
	assert.equal(confirmed.length, 2);
	for (const [i, t] of confirmed.entries())
		assert(applied[i] < acknowledgements[i] && acknowledgements[i] < t);
	console.log('First write (ms)', { commit: commits[0], local: receipts[0], applied: applied[0], both: confirmed[0] });
	await seek(confirmed[0], 'confirmed');
	await seek(receipts[0], 'waiting');
	await click('Finish');
	await click('Next goal →');

	const timedOut = await finish(false, [2, 0, 1]);
	const writes = timedOut(2, 'write', true);
	assert.equal(writes.length, 3);
	assert(timedOut(2, 'drop')[0] > writes[1], 'timeout should follow the local commit');
	const copy = await roof(3, 0);
	const [cut] = timedOut(3, 'off');
	const [restored] = timedOut(3, 'work', true);
	await seek(cut - 1);
	assert.equal(await tips(), 0);
	await click('Resume');
	await page.waitForFunction((at) => document.querySelector('input[aria-label="Replay"]').valueAsNumber >= at, cut);
	assert.equal(await tips(), 2, 'live cut should expose both tips at 1×');
	await click('Pause');
	assert(changed(copy, await roof(3, writes[1], 'partition')) < 0.2, 'link failure faded the replica');
	for (const [t, expected] of [[restored - 1, 2], [restored, 0], [cut, 2], [cut - 1, 0]]) {
		await seek(t);
		assert.equal(await tips(), expected, 'exposed fiber tips at ' + t + ' ms');
	}
	assert.deepEqual(await roof(3, 0), copy, 'rewind left the replica down');
	await fit(2, 'If link down', 'Decline');
	const declined = await finish(true, [2, 1, 0]);
	assert.deepEqual(declined(2, 'write', true), [writes[0], writes[2]]);
	assert(declined(2, 'drop')[0] < writes[1], 'rejection should precede local work');
	console.log('Partition, local commits', writes, 'after declining isolated edit', declined(2, 'write', true));
	await click('Next goal →');

	const lost = await finish(false, [1, 1, 1, 0, 0]);
	const [loss] = lost(2, 'off');
	assert(Number.isFinite(loss));
	assert(changed(await roof(2, 0), await roof(2, loss + 1, 'writer-down')) > 0.2, 'writer loss invisible');
	await seek(0);
	await fit(3, 'After loss', 'Promote');
	const early = await finish(false, [3, 1, 1, 1, 0]);
	await fit(3, 'Write lease', 'Wait for expiry');
	const safe = await finish(true, [3, 1, 1, 0, 0]);
	const promote = (log) => log(3, 'work').find((t) => t > loss);
	assert(promote(early) < promote(safe) && promote(safe) < safe(3, 'read')[0]);
	assert.equal(safe(3, 'write', true).length, 1);
	assert.equal(safe(0, 'reply').length, 3);
	await seek(promote(safe), 'takeover');
	console.log('Writer loss / early / safe takeover (ms)', loss, promote(early), promote(safe));
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
