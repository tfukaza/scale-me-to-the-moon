// Use real desktop pointer hits for placement, cabling and demolition.
// The save is read only to distinguish a tool preview from a committed edit.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { site } from './campaign-site.mjs';
import { wire } from './construction.mjs';

// Read marker pixels from the floor itself. A square DOM overlay would
// have no matching ink here, even if centered on the correct machine.
async function brackets(host, part = false) {
	const report = await host.evaluate((label) => {
		const canvas = document.querySelector('.field canvas');
		const r = canvas.getBoundingClientRect();
		const scale = canvas.width / r.width;
		const plate = label.getBoundingClientRect();
		const x = Math.round((plate.left + plate.width / 2 - r.left) * scale);
		const y = Math.round((plate.top - r.top) * scale) - 60;
		const ctx = canvas.getContext('2d');
		const ink = (dx, dy) => {
			const pixels = ctx.getImageData(x + dx - 3, y + dy - 3, 7, 7).data;
			for (let i = 0; i < pixels.length; i += 4) {
				if (pixels[i] === 255 && pixels[i + 1] === 245 && pixels[i + 2] === 215) return true;
			}
			return false;
		};
		// The 4×4 footprint reaches ±96. Brackets stand six pixels outside it.
		const footing = [ink(-102, -16), ink(102, -16), ink(0, 44)];
		const tool = [ink(-91, -29), ink(-5, -29), ink(-48, -4)];
		const targets = document.querySelectorAll('[data-pad], [data-module-pad], [data-reply]');
		const flat = [...targets].filter((el) => getComputedStyle(el).outlineStyle !== 'none');
		return { footing, tool, flat: flat.length };
	});
	assert.equal(report.flat, 0);
	assert.deepEqual(report.footing, Array(3).fill(!part));
	if (part) assert.deepEqual(report.tool, [true, true, true]);
}

// The outboard modem retracts by one truss at this desktop width.
// Measure the red tip from the pad center in native pixels on both canvases.
async function dockPreview(browser) {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
	await page.routeWebSocket('**/*', () => {});
	await page.goto(site + '/campaign?chapter=first-server&goal=1', { waitUntil: 'networkidle' });
	await page.locator('[data-build="0"]').click();
	const ghost = page.locator('[data-foundation="0"]');
	const reach = () => page.evaluate(() => {
		const preview = document.querySelector('[data-foundation="0"] canvas');
		const c = preview ?? document.querySelector('.field canvas');
		const r = c.getBoundingClientRect();
		const plate = document.querySelector('[data-pad="0"]')?.getBoundingClientRect();
		const center = preview ? c.width / 2 : Math.round((plate.x + plate.width / 2 - r.x) * c.width / r.width);
		const { data } = c.getContext('2d').getImageData(0, 0, center, c.height);
		for (let x = 0; x < center; x++) {
			for (let i = x * 4; i < data.length; i += center * 4) {
				if (data[i + 3] > 128 && data[i] > 92 && data[i] > 1.6 * Math.max(data[i + 1], data[i + 2]))
					return center - x;
			}
		}
	});
	await ghost.waitFor();
	const extended = await reach();
	await ghost.press('ArrowLeft');
	const short = await reach();
	assert(extended - short > 40, 'Preview must retract near the edge');
	await ghost.press('ArrowRight');
	assert.equal(await reach(), extended);
	await ghost.press('ArrowLeft');
	await ghost.press('Enter');
	await page.locator('[data-pad="0"]').waitFor();
	assert.equal(await reach(), short, 'Crane moved during placement');
	await page.close();
}

// Preview rush has a three-floor host and a separately placed Blender.
async function stackedRoof(page, action, save) {
	await page.setViewportSize({ width: 1360, height: 810 });
	await page.goto(site + '/campaign?chapter=render-farm&goal=2&extra=1', { waitUntil: 'networkidle' });
	await action('Increase Floors');
	await action('Increase Floors');
	await action('Build Blender');
	const ghost = page.locator('[data-foundation="2"]');
	const unit = () => page.locator('.field > canvas').first().evaluate((c) => c.getBoundingClientRect().width / c.width);
	const start = await ghost.boundingBox(), step = await unit();
	await page.mouse.move(start.x + start.width / 2 - 48 * step, start.y + start.height / 2 - 14 * step);
	await page.setViewportSize({ width: 1024, height: 650 });
	// The field recenters one frame before the camera finishes its resize.
	await page.waitForFunction(() => document.querySelector('.field canvas').getBoundingClientRect().right <= innerWidth);
	const box = await ghost.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
	// Compare the actual rotor at the pointer, independent of the worker label.
	const rotor = () => page.evaluate(({ x, y }) => {
		const c = document.querySelector('[data-foundation] canvas') ?? document.querySelector('.field canvas');
		const r = c.getBoundingClientRect(), scale = c.width / r.width;
		const cx = Math.round((x - r.x) * scale), cy = Math.round((y - r.y) * scale);
		return [...c.getContext('2d').getImageData(cx - 6, cy - 27, 12, 12).data];
	}, { x, y });
	const preview = await rotor();
	await page.mouse.click(x, y);
	await page.locator('[data-pad="2"]').waitFor();
	assert.deepEqual((await save()).pads[2], { x: -4, y: -2 });
	assert.deepEqual(await rotor(), preview, 'Worker moved between preview and placement');
	await wire(page, 2, 1);
	await action('Increase Workers');
	const host = page.locator('[data-pad="0"]'), seat = page.locator('[data-local-seat="0"]');
	for (const remove of [true, false]) {
		const base = await host.boundingBox(), u = await unit();
		// Open the tray through the exposed roof, two 88px tiers above the base.
		await page.mouse.click(base.x + base.width / 2, base.y - (37 + 2 * 88 + 16) * u);
		await action(remove ? 'Remove Blender' : 'Fit Blender');
		const check = await seat.evaluate((button, remove) => {
			const canvas = document.querySelector('.field canvas'), r = canvas.getBoundingClientRect();
			const scale = canvas.width / r.width, b = button.getBoundingClientRect();
			const x = b.x + b.width / 2, y = b.y + b.height / 2;
			const hits = (dx, dy) => document.elementFromPoint(x + dx / scale, y + dy / scale) === button;
			const inside = [[0, 0]], outside = [[0, 88], [0, 176]];
			for (const s of [-1, 1]) {
				inside.push([44 * s, 0], [0, 25 * s]);
				outside.push([50 * s, 0], [0, 31 * s], [40 * s, 22], [40 * s, -22]);
			}
			// Each painted vertex straddles its axis with two pixels of ink.
			const color = remove ? [255, 151, 131] : [121, 230, 178];
			const pixel = canvas.getContext('2d');
			const vertex = (dx, dy) => {
				const cx = Math.round((x - r.x) * scale), cy = Math.round((y - r.y) * scale);
				const data = pixel.getImageData(cx + dx - 1, cy + dy - 1, 2, 2).data;
				return data.every((v, i) => i % 4 === 3 || v === color[i % 4]);
			};
			const ink = vertex(46, 0) && vertex(-46, 0) && vertex(0, 27) && vertex(0, -27);
			return { x, y, ink, misses: inside.filter((p) => !hits(...p)), leaks: outside.filter((p) => hits(...p)) };
		}, remove);
		assert(check.ink, 'Roof target must line up with all four painted corners');
		assert.deepEqual(check.misses, [], 'Missed top socket');
		assert.deepEqual(check.leaks, [], 'Empty corner or lower floor accepted an edit');
		await page.mouse.click(check.x, check.y);
		await seat.waitFor({ state: 'hidden' });
		assert.equal((await save()).pins[0], remove ? 0 : 1);
	}
}

const browser = await chromium.launch();
try {
	const lesson = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1.25 });
	await lesson.routeWebSocket('**/*', () => {});
	await lesson.goto(site + '/tutorial', { waitUntil: 'networkidle' });
	await lesson.locator('[data-build="0"]').click();
	await lesson.mouse.click(853, 370);
	await lesson.locator('[data-foundation="0"] .guides').waitFor();
	assert.equal(await lesson.locator('[data-pad="0"]').count(), 0);
	await lesson.mouse.click(450, 435);
	await lesson.locator('[data-pad="0"]').waitFor();
	await lesson.close();
	await dockPreview(browser);
	for (const deviceScaleFactor of [1.25, 2]) {
		const page = await browser.newPage({ viewport: { width: 1440, height: 880 }, deviceScaleFactor });
		page.setDefaultTimeout(4000);
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await page.routeWebSocket('**/*', () => {});
		await page.goto(site + '/campaign?chapter=first-server&goal=1', { waitUntil: 'networkidle' });
		const pick = (s) => page.locator(s).click();
		const action = (name) => page.getByRole('button', { name, exact: true }).click();
		const save = () => page.evaluate(() => {
			const { layouts, last, builds } = JSON.parse(localStorage.getItem('moon-rocket-campaign-v1'));
			return { pads: layouts[last], pins: builds[last] };
		});
		const start = await save();
		assert.deepEqual(start.pads, [null, null, null]);
		await pick('[data-build="0"]');
		assert.deepEqual(await save(), start);
		await page.keyboard.press('Escape');
		assert.equal(await page.locator('[data-foundation]').count(), 0);
		for (const i of [2, 0, 1]) {
			await pick('[data-build="' + i + '"]');
			const ghost = page.locator('[data-foundation="' + i + '"]');
			if (i === 1) {
				const box = await ghost.boundingBox();
				const x = box.x + box.width / 2 + 38, y = box.y + box.height / 2 - 30;
				await page.mouse.move(x, y);
				await page.mouse.click(x, y);
			} else if (i === 2) {
				await ghost.focus();
				await page.keyboard.press('ArrowUp');
				const offset = () => ghost.evaluate((e) => [e.offsetLeft, e.offsetTop]);
				const moved = await offset();
				await page.setViewportSize({ width: 1280, height: 720 });
				await page.waitForFunction((left) => document.querySelector('[data-foundation]')?.offsetLeft !== left, moved[0]);
				await page.setViewportSize({ width: 1440, height: 880 });
				await page.waitForFunction((left) => document.querySelector('[data-foundation]')?.offsetLeft === left, moved[0]);
				assert.deepEqual(await offset(), moved, 'Resizing reset the foundation to its home');
				await page.keyboard.press('Enter');
			} else await ghost.click();
			await ghost.waitFor({ state: 'hidden' });
		}
		const placed = await save();
		assert.notDeepEqual(placed.pads[1], { x: 0, y: 0 });
		assert.deepEqual(placed.pads[2], { x: 0, y: -2 });
		assert.deepEqual(placed.pins, start.pins);
		assert.equal(await page.locator('[data-connector]').count(), 0);
		await pick('[data-fiber]');
		await pick('[data-pad="2"]');
		assert(await page.locator('[data-pad="0"]').isDisabled());
		await page.locator('[data-pad="1"]').hover();
		assert.deepEqual(await save(), placed);
		await pick('[data-pad="1"]');
		await wire(page, 1, 0);
		const host = page.locator('[data-pad="1"]');
		const position = () => host.evaluate((e) => [e.offsetLeft, e.offsetTop]);
		const origin = await position();
		const plate = await host.boundingBox();
		// The deck itself opens its module tray without touching a label.
		await page.mouse.click(plate.x + plate.width / 2, plate.y - 65);
		await page.mouse.move(12, 12);
		await brackets(host);
		for (const [tile, label] of ['Store', 'Clone'].entries()) {
			await action(label);
			const bay = page.locator('[data-module-pad="1"][data-tile="' + tile + '"]');
			if (tile === 0) {
				await bay.hover();
				// Click the actual bay first, then inspect its selected state.
				await bay.click();
				await bay.click();
				await brackets(host, true);
				await bay.click();
			} else await bay.click();
		}
		const solved = await save();
		assert.deepEqual(solved.pins, [1, 1, 1, 1, 1]);
		await action('Finish');
		await page.locator('.result.passed').waitFor();
		await page.reload({ waitUntil: 'networkidle' });
		assert.deepEqual(await save(), solved);
		assert.deepEqual(await position(), origin);
		await pick('[data-remove]');
		await page.setViewportSize({ width: 1024, height: 650 });
		for (const cut of await page.locator('[data-cut]').all()) await cut.click({ trial: true });
		assert.deepEqual(await save(), solved);
		// At 2× DPR the two runs swap placement priority. A focused cutter
		// must still refer to Node.js → PostgreSQL after the resize.
		const cutter = page.locator('[data-cut="1"]');
		await cutter.focus();
		const narrow = await cutter.evaluate(e => e.offsetLeft);
		await page.setViewportSize({ width: 1440, height: 880 });
		await page.waitForFunction(left => document.querySelector('[data-cut="1"]')?.offsetLeft !== left, narrow);
		assert.equal(await page.evaluate(() => document.activeElement?.dataset.cut), '1');
		await pick('[data-cut="1"]');
		assert.deepEqual((await save()).pins, [1, 0, 1, 1, 1]);
		await action('Finish');
		assert.match(await page.locator('body').innerText(), /0 < 3/);
		await action('Undo');
		assert.deepEqual(await save(), solved);
		await pick('[data-remove]');
		await pick('[data-pad="1"]');
		assert.equal((await save()).pads[1], null);
		assert.deepEqual((await save()).pins, start.pins);
		await action('Undo');
		assert.deepEqual(await save(), solved);
		await pick('[data-remove]');
		await pick('[data-pad="2"]');
		await pick('[data-build="2"]');
		await pick('[data-foundation="2"]');
		assert.deepEqual((await save()).pins, [1, 0, 1, 1, 1]);
		await wire(page, 2, 1);
		await action('Finish');
		await page.locator('.result.passed').waitFor();
		// A power switch never removes a physical strand. Leave the
		// second FFmpeg host off and unplug the dormant strand after reload.
		await page.goto(site + '/campaign?chapter=premiere&goal=1', { waitUntil: 'networkidle' });
		await pick('[data-build="4"]');
		await pick('[data-foundation="4"]');
		await wire(page, 4, 3);
		assert.equal((await save()).pins[4], 1);
		await page.reload({ waitUntil: 'networkidle' });
		await pick('[data-remove]');
		await pick('[data-cut="4"]');
		assert.equal((await save()).pins[4], 0);
		await stackedRoof(page, action, save);
		// The original study has no construction tray.
		await page.goto(site + '/preview/pallet-works?chapter=first-server&goal=1&mode=kits', { waitUntil: 'networkidle' });
		await page.locator('[data-pad="2"]').waitFor();
		assert.equal(await page.locator('[data-pad]').count(), 3);
		assert.deepEqual(errors, []);
		console.log('Desktop DPR', deviceScaleFactor, 'placed off-center, wired in reverse, rebuilt and recovered 0/3 → 3/3');
		await page.close();
	}
} finally {
	await browser.close();
}
