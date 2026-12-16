// Tap the actual painted crosses and machines. The clickable polygons
// are the subject of this test, so never sample their bounding boxes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';
import { buildMissing, openRack } from './construction.mjs';

const art = (file) =>
	PNG.sync.read(readFileSync(new URL('../../../app/static/machines/' + file, import.meta.url)));
const sheet = art('pallet-platform.png');
const chambers = art('pallet-cutaway.png');
const motion = JSON.parse(readFileSync(new URL('../../../app/src/lib/pallet/works/chamber-motion.json', import.meta.url)));
const cargo = art('pallet-yard.png');
const pixel = (png, x, y) => png.data.readUInt32BE((y * png.width + x) * 4);
// Registration on the native three-seat deck. The painted crosses sit
// four rows above the tool origins. Combine both layers of each housing.
const seats = [
	[80, 76],
	[176, 76],
	[128, 104],
];
const rows = ['Filter', 'Assembler', 'Clone', 'Router'];
function center(name, sx, sy, right) {
	if (name === 'Empty') return { dx: 0, dy: -4, color: pixel(sheet, sx, 1088 + sy - 4) };
	// The center of the passage is at (52,63) in the 104×112 sprite,
	// whose origin on the mounting plane is (52,80).
	const row = rows.indexOf(name) + (right ? 8 : 0);
	const y = row * 112 + 63;
	const color = pixel(chambers, 52 + 7 * 104, y) || pixel(chambers, 52, y);
	return { dx: 0, dy: -17, color };
}
const onGrid = (n, name) => {
	assert(Math.abs(n - Math.round(n)) < 0.06, `${name} falls between physical pixels: ${n}`);
	return Math.round(n);
};

// The first save is halfway between mounts at 7.25 ms. Its full box
// starts 22 columns left and 28 rows above the common contact point.
// Probe where opaque layers overlap, deriving colors from the actual art.
function checkSeam(side, check) {
	const direction = side > 0 ? 8 : 0;
	const box = pixel(cargo, 132 + 22, 224 + 20);
	const bed = pixel(chambers, 52 - side * 24, direction * 112 + 69);
	// The paper label and punched side of the carton have different
	// silhouettes. Use the outermost opaque column on each side.
	const reach = side > 0 ? 11 : 10;
	const edge = pixel(cargo, 132 + 22 - side * reach, 224 + 20);
	// Router at 7.25 ms, 30% through the 6.5–9 ms job. The near arm
	// covers this edge in both orientations.
	const [x, y, w, h, dx, dy] = motion.solo.front[Number(side > 0)][11];
	const u = side * (24 - reach) - dx, v = -37 - dy;
	assert(u >= 0 && u < w && v >= 0 && v < h);
	const arm = pixel(chambers, x + u, y + v);
	for (const layer of [box, bed, edge, arm]) assert.equal(layer & 255, 255);
	assert.notEqual(box, bed);
	assert.notEqual(arm, edge);
	check(side * 24, -34, box, 'parcel over Filter bed');
	check(side * (24 - reach), -34, arm, 'Router arm over parcel');
}

// Two overlapping chambers at rest. The Filter shows through the
// Router opening, but under its lip the same layer must lose the pick.
async function checkPicker(page, anchor) {
	const probes = [
		[-26, -33, 0], [-44, -11, 2], [-88, -33, 0], [44, -11, 2],
	];
	const hop = await page.evaluate(({ probes, anchor }) => {
		const canvas = document.querySelector('.field canvas');
		const field = canvas.getBoundingClientRect();
		const scale = field.width / canvas.width;
		const ctx = canvas.getContext('2d');
		return probes.map(([dx, dy]) => {
			const x = anchor.x + dx, y = anchor.y + dy;
			const client = [field.left + scale * (x + 0.5), field.top + scale * (y + 0.5)];
			const el = document.elementFromPoint(...client)?.closest('[data-tile]');
			return { client, tile: el?.dataset.tile, rgba: Array.from(ctx.getImageData(x, y, 1, 1).data) };
		});
	}, { probes, anchor });
	for (const [i, [dx, dy, tile]] of probes.entries()) {
		const side = pixel(chambers, dx + 100, dy + 105);
		const front = pixel(chambers, dx + 52, 3 * 112 + dy + 77);
		if (i === 0) assert.equal(front, 0, 'Window closed over the Filter');
		if (i === 1) assert(side && front && side !== front, 'Need a real overlap');
		assert.equal(Buffer.from(hop[i].rgba).readUInt32BE(), tile ? front : side, 'Visible chamber at ' + [dx, dy]);
		assert.equal(hop[i].tile, String(tile), 'Picked chamber at ' + [dx, dy]);
	}
	return hop;
}

// Compare a patch of actual screenshot pixels to each native canvas
// cell. A correctly sized DOM box alone does not prove nearest sampling.
async function inspect(page, pad, names, moving = false, seam = 0) {
	// Chromium fades a tap highlight over the button in wall time even
	// while the playhead is frozen. Wait for the unobscured sprite pixels.
	if (page.viewportSize().width < 500) await page.waitForTimeout(200);
	const layout = await page.evaluate((pad) => {
		const canvas = document.querySelector('.field canvas');
		const host = document.querySelector(`[data-module-pad="${pad}"]`).closest('.host');
		const r = canvas.getBoundingClientRect(),
			h = host.getBoundingClientRect();
		const d = devicePixelRatio;
		const scroll = scrollY + canvas.closest('main').scrollTop;
		return {
			d,
			x: r.left * d,
			y: (r.top + scroll) * d,
			scroll: scroll * d,
			width: r.width * d,
			height: r.height * d,
			w: canvas.width,
			h: canvas.height,
			cx: ((h.left - r.left) * canvas.width) / r.width,
			cy: ((h.top - r.top) * canvas.height) / r.height,
		};
	}, pad);
	// The workshop scrolls independently above the docks. Chromium rounds a scroll offset to
	// physical pixels when compositing the visible screenshot.
	const x0 = onGrid(layout.x, 'floor x');
	const y0 = onGrid(layout.y, 'floor y') - Math.round(layout.scroll);
	const step = onGrid(layout.width / layout.w, 'art pixel');
	assert.equal(onGrid(layout.width, 'floor width'), step * layout.w);
	assert.equal(onGrid(layout.height, 'floor height'), step * layout.h);
	const x = onGrid(layout.cx, 'platform x') - 128,
		y = onGrid(layout.cy, 'platform y') - 101;
	const points = seats.map(([sx, sy], i) => {
		const name = names[i];
		const right = i === 1 || (i === 2 && names[1] !== 'Empty');
		const { dx, dy, color } = center(name, sx, sy, right);
		return { x: x + sx + dx, y: y + sy + dy, color, name };
	});
	const samples = await page.locator('.field canvas').evaluate((canvas, points) => {
		const ctx = canvas.getContext('2d');
		return points.map(({ x, y }) => Array.from(ctx.getImageData(x - 6, y - 6, 13, 13).data));
	}, points);
	const screen = PNG.sync.read(await page.screenshot({ scale: 'device' }));
	const check = (x, y, expected, label) => {
		for (let j = 0; j < step; j++)
			for (let k = 0; k < step; k++)
				assert.equal(pixel(screen, x0 + x * step + k, y0 + y * step + j), expected, label);
	};
	if (seam) checkSeam(seam, (dx, dy, color, label) => check(x + 128 + dx, y + 101 + dy, color, label));
	return points.map(({ x, y, name, color }, i) => {
		const native = Buffer.from(samples[i]);
		const px = x0 + x * step,
			py = y0 + y * step;
		if (!moving || name === 'Empty') assert.equal(native.readUInt32BE(84 * 4), color, name + ' center');
		for (let r = -6; r <= 6; r++) {
			for (let c = -6; c <= 6; c++) {
				const actual = native.readUInt32BE(((r + 6) * 13 + c + 6) * 4);
				check(x + c, y + r, actual, name + ' grid');
			}
		}
		return [(px + step / 2) / layout.d, (py + step / 2) / layout.d];
	});
}

async function exercise(browser, phone, dpr) {
	const large = phone ? { width: 390, height: 844 } : { width: 1360, height: 810 };
	const small = phone ? { width: 320, height: 568 } : { width: 1200, height: 880 };
	const page = await browser.newPage({ viewport: large, hasTouch: phone, deviceScaleFactor: dpr });
	let pad = 1;
	const tile = (i) => page.locator(`[data-module-pad="${pad}"][data-tile="${i}"]`);
	const button = (name) => page.getByRole('button', { name, exact: true });
	const seek = (ms) =>
		page.getByRole('slider', { name: 'Replay' }).evaluate((slider, time) => {
			slider.valueAsNumber = time;
			slider.dispatchEvent(new Event('input', { bubbles: true }));
		}, ms);
	const tap = (point) => (phone ? page.touchscreen.tap(...point) : page.mouse.click(...point));
	const select = async (points, i) => {
		await tap(points[i]);
		assert.equal(await tile(i).getAttribute('aria-pressed'), 'true', `tile ${i} at ${points[i]}`);
	};
	const move = async (points, from, to) => {
		await select(points, from);
		await tap(points[to]);
		assert.equal(await tile(from).getAttribute('aria-pressed'), 'false');
	};
	const frameHost = async () => {
		if (phone)
			await page.locator(`[data-pad="${pad}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }));
	};
	const resize = async (viewport) => {
		await page.setViewportSize(viewport);
		await page.waitForTimeout(120); // native ResizeObserver
		await page.clock.runFor(150);
		await frameHost();
	};
	await page.routeWebSocket('**/*', () => {});
	await page.clock.install({ time: new Date('2026-01-01T10:00:00Z') });
	await page.goto(site + '/campaign?chapter=sharding&goal=1', { waitUntil: 'networkidle' });
	await buildMissing(page);
	await openRack(page);
	await tile(0).waitFor();
	await page.clock.pauseAt(new Date('2026-01-01T10:01:00Z'));
	try {
		const first = ['Filter', 'Empty', 'Empty'];
		await move(await inspect(page, 1, first), 0, 2);
		await resize(small);
		await move(await inspect(page, 1, ['Empty', 'Empty', 'Filter']), 2, 1);
		await move(await inspect(page, 1, ['Empty', 'Filter', 'Empty']), 1, 0);
		const slots = await inspect(page, 1, first);
		await page.locator('[data-module-part="Router"]').click();
		await tap(slots[1]);
		await move(await inspect(page, 1, ['Filter', 'Router', 'Empty']), 1, 2);
		const chain = ['Filter', 'Empty', 'Router'];
		const installed = await inspect(page, 1, chain);
		if (!phone) {
			// Changing the camera must keep the same module selected.
			await select(installed, 0);
			await resize(large);
			assert.equal(await tile(0).getAttribute('aria-pressed'), 'true', 'lost selection on resize');
			await resize(small);
			await tap(installed[0]);
			assert.equal(await tile(0).getAttribute('aria-pressed'), 'false');
			const origin = await tile(0).evaluate(el => {
				const canvas = document.querySelector('.field canvas');
				const r = canvas.getBoundingClientRect(), h = el.closest('.host').getBoundingClientRect();
				return { x: Math.round((h.x - r.x) * canvas.width / r.width), y: Math.round((h.y - r.y) * canvas.height / r.height) };
			});
			const targets = await checkPicker(page, origin);
			for (const [i, n] of [[0, 0], [1, 2]]) {
				await tap(targets[i].client);
				assert.equal(await tile(n).getAttribute('aria-pressed'), 'true');
				await tap(installed[n]);
			}
			await page.mouse.move(1, 1);
		}
		await seek(7.25);
		await inspect(page, 1, chain, true, -1);
		await seek(0);
		assert.equal(await button('Speed').innerText(), '1×');
		await button('▶ Run').click();
		for (const i of [0, 2]) {
			for (let step = 0; step < 60 && !(await tile(i).getAttribute('data-working')); step++)
				await page.clock.runFor(40);
			assert(await tile(i).getAttribute('data-working'), 'expected working tile ' + i);
			// Construction tools close on Run. Pause and reopen this exact
			// platform without restarting its in-flight job.
			await button('Pause').click();
			const replay = page.getByRole('slider', { name: 'Replay' });
			const stopped = await replay.inputValue();
			await openRack(page);
			const points = await inspect(page, 1, chain, true);
			await select(points, i);
			await tap(points[i]);
			assert.equal(await replay.inputValue(), stopped);
			await button('Resume').click();
			await page.clock.runFor(40);
		}
		await resize(large);
		await inspect(page, 1, chain, true);
		await button('Pause').click();
		await seek(0);
		await openRack(page);
		await move(await inspect(page, 1, chain), 2, 1);
		await move(await inspect(page, 1, ['Filter', 'Router', 'Empty']), 0, 1);
		await move(await inspect(page, 1, ['Router', 'Filter', 'Empty']), 0, 2);
		await seek(7.25);
		await inspect(page, 1, ['Empty', 'Filter', 'Router'], true, 1);
		if (dpr === (phone ? 2.625 : 1.5)) {
			// The router targets a whole host. Both storeys must toggle the
			// same lead, even where two towers just fit side by side.
			await resize(phone ? large : { width: 740, height: 800 });
			await page.goto(site + '/campaign?chapter=night&goal=1&extra=1', { waitUntil: 'networkidle' });
			for (const id of [2, 3]) {
				const tier = page.locator(`[data-floor-scale="${id}"]`);
				await tier.click();
				await page.clock.runFor(120);
				const r = await tier.boundingBox();
				assert(r.x >= 0 && r.x + r.width <= page.viewportSize().width, 'Tier switch clipped');
			}
			for (const lower of [false, true]) {
				await tile(1).click();
				const target = page.locator('[data-pad="2"]');
				assert.match(await target.getAttribute('aria-label'), lower ? /Connect/ : /Unplug/);
				await target.scrollIntoViewIfNeeded();
				const top = await page.locator('[data-module-pad="2"][data-tile="0"]').boundingBox();
				const unit = await page.locator('.field canvas').evaluate((el) => el.getBoundingClientRect().width / el.width);
				await tap([top.x + top.width / 2, top.y + top.height / 2 + (lower ? 88 * unit : 0)]);
				assert.equal(await tile(1).getAttribute('aria-pressed'), 'false', 'Missed router target');
			}
			await resize(small);
			for (const [path, host, names, from] of [
				['night&goal=3&extra=1', 2, ['Filter', 'Assembler', 'Empty'], 1],
				['celebrity&goal=1', 1, ['Clone', 'Filter', 'Empty'], 0],
			]) {
				pad = host;
				await page.goto(site + '/campaign?chapter=' + path, { waitUntil: 'networkidle' });
				await tile(0).waitFor();
				await frameHost();
				await move(await inspect(page, pad, names), from, 2);
				[names[from], names[2]] = [names[2], names[from]];
				await move(await inspect(page, pad, names), 2, from);
			}
		}
		console.log('Mounts passed', phone ? 'phone' : 'desktop', dpr);
	} finally {
		await page.close();
	}
}

const browser = await chromium.launch();
try {
	for (const phone of process.argv.includes('--desktop') ? [false] : [false, true])
		for (const dpr of [1.25, 1.5, 2.625]) await exercise(browser, phone, dpr);
} finally {
	await browser.close();
}
