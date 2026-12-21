import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';

async function bakeLoom(page) {
	const scale = 8, width = 128, height = 96;
	const atlasWidth = 256;
	const specs = [];
	for (const down of [true, false]) {
		const direction = down ? 'se' : 'ne';
		specs.push({ key: direction, down, span: 24 });
		for (let offset = -12; offset <= 12; offset++)
			if (offset) specs.push({ key: direction + ':' + offset, down, offset });
	}
	for (const radius of [3, 6, 12])
		for (const xSign of [-1, 1])
			for (const zSign of [-1, 1])
				specs.push({ key: [xSign, zSign, radius].join(','), radius, xSign, zSign });
	for (const vertical of [false, true])
		specs.push({ key: vertical ? 'v' : 'h', vertical, span: 64, flat: true });
	for (const xSign of [-1, 1])
		for (const zSign of [-1, 1])
			specs.push({ key: [xSign, zSign, 8].join(','), radius: 8, xSign, zSign, flat: true });
	for (const spec of specs.slice())
		if (!spec.flat) specs.push({ ...spec, key: 'fabric-' + spec.key, fabric: true });
	const tiles = [];
	for (const spec of specs) {
		const capture = async (mask) => {
			const data = await page.evaluate(
				async args => (await import('/jacks.js')).loom(args), { spec, mask, width, height, scale });
			return PNG.sync.read(Buffer.from(data, 'base64'));
		};
		const image = raster(await capture(false), scale, spec.key);
		const mask = await capture(true);
		let left = width, top = height, right = 0, bottom = 0;
		const cx = width / 2, cy = height / 2;
		const tint = new PNG({ width, height });
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			const offset = spec.vertical ? y - cy : x - cx;
			if (spec.span && (offset < -spec.span / 2 || offset >= spec.span / 2)) continue;
			const i = (y * width + x) * 4;
			if (!image.data[i + 3]) continue;
			left = Math.min(x, left);
			top = Math.min(y, top);
			right = Math.max(x, right);
			bottom = Math.max(y, bottom);
			// Coverage of the actual enamel material at this pixel. The lamp,
			// rubber and fasteners explicitly occlude it in the second pass.
			let weight = 0;
			for (let v = 0; v < scale; v++) {
				let p = ((y * scale + v) * mask.width + x * scale) * 4;
				for (let u = 0; u < scale; u++, p += 4) weight += mask.data[p];
			}
			const value = Math.round(weight / (scale * scale));
			if (value) tint.data.set([value, value, value, 255], i);
		}
		tiles.push({ spec, image, tint, left, top, w: right - left + 1, h: bottom - top + 1 });
	}
	// Pack short turns alongside longer lengths. Both planes have exactly
	// the same origin and use the same texture rectangles.
	let x = 0, y = 0, row = 0;
	tiles.sort((a, b) => b.h - a.h || b.w - a.w);
	for (const tile of tiles) {
		if (x + tile.w > atlasWidth) {
			y += row + 1;
			row = x = 0;
		}
		tile.x = x;
		tile.y = y;
		x += tile.w + 1;
		row = Math.max(row, tile.h);
	}
	const half = y + row;
	const atlas = new PNG({ width: atlasWidth, height: 2 * half });
	const pieces = {};
	for (const { spec, image, tint, left, top, w, h, x, y } of tiles) {
		PNG.bitblt(image, atlas, left, top, w, h, x, y);
		PNG.bitblt(tint, atlas, left, top, w, h, x, y + half);
		pieces[spec.key] = { x, y, w, h, ox: width / 2 - left, oy: height / 2 - top };
	}
	console.log('Baked', tiles.length, 'cable pieces and enamel masks at', atlasWidth, 'x', 2 * half);
	const sheet = '/ethernet-cable.png';
	// The dithered palette and mask repeat many exact colours. Deflating
	// them directly compresses better than storing neighbouring deltas.
	writeFileSync('../../../app/static' + sheet,
		PNG.sync.write(atlas, { filterType: 0, deflateLevel: 9, deflateStrategy: 0 }));
	return { sheet, pieces };
}

const origin = { x: 13, y: 13 };
const files = { right: '', bottom: '-bottom', left: '-rear', top: '-top' };
const scale = 16;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	async function render(face, selected, lit = false) {
		const data = await page.evaluate(
			async args => (await import('/jacks.js')).connector(args), { face, selected, origin, scale, lit });
		return raster(PNG.sync.read(Buffer.from(data, 'base64')), scale, 'ethernet ' + face);
	}
	const urls = {}, contacts = {};
	for (const [face, suffix] of Object.entries(files)) {
		urls[face] = [];
		for (const selected of [false, true]) {
			const filename = '/ethernet-' + (selected ? 'selected' : 'jack') + suffix + '.png';
			const image = await render(face, selected);
			const center = (origin.y * image.width + origin.x) * 4;
			if (!image.data[center + 3]) throw new Error(filename + ' misses cable origin');
			writeFileSync('../../../app/static' + filename, PNG.sync.write(image));
			urls[face].push(filename);
			if (selected) continue;
			// Capture the actual glass, including the pilot on the keeper.
			// Store native spans so the payload can supply its own tint.
			const hot = await render(face, false, true);
			const strips = contacts[face] = [];
			for (let y = 0; y < image.height; y++) {
				let start = -1;
				for (let x = 0; x < image.width; x++) {
					const i = (y * image.width + x) * 4;
					const lit = image.data[i + 3] && hot.data[i] - image.data[i] > 36;
					if (lit && start < 0) start = x;
					if (lit || start < 0) continue;
					strips.push(start - origin.x, y - origin.y, x - start);
					start = -1;
				}
			}
			if (!strips.length) throw new Error('Missing receiver glass ' + face);
		}
	}
	const loom = await bakeLoom(page);
	writeFileSync('../../../app/src/lib/floor/cable/ethernet-loom.json',
		JSON.stringify({ origin, urls, contacts, ...loom }, null, '\t') + '\n');

	const fiberScale = 8;
	const data = await page.evaluate(async s => (await import('/jacks.js')).umbilical(s), fiberScale);
	const fiber = raster(PNG.sync.read(Buffer.from(data, 'base64')), fiberScale, 'telegraph fibre');
	const head = new PNG({ width: 160, height: 100 });
	const tail = new PNG({ width: 28, height: 128 });
	PNG.bitblt(fiber, head, 0, 0, 160, 100, 0, 0);
	PNG.bitblt(fiber, tail, 12, 100, 28, 128, 0, 0);
	for (let y = 0; y < 8; y++) {
		const a = (100 + y) * 160 * 4;
		const b = (228 + y) * 160 * 4;
		for (let x = 0; x < 160; x++) {
			if (fiber.data[a + 4 * x + 3] !== fiber.data[b + 4 * x + 3])
				throw new Error('Uplink strand changed width at repeat');
		}
	}
	writeFileSync('../../../app/static/fiber-elbow.png', PNG.sync.write(head));
	writeFileSync('../../../app/static/fiber-drop.png', PNG.sync.write(tail));
} finally {
	await browser.close();
}
