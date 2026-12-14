import { PNG } from 'pngjs';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { raster } from './raster.mjs';
import { out } from './release-catalog.mjs';

const manifest = '../../../app/src/lib/factory/receiver.json';
const file = out + 'receiver.png';
export function verifyRadio() {
	const atlas = PNG.sync.read(readFileSync(file));
	const frames = JSON.parse(readFileSync(manifest));
	assert.equal(frames.length, 2161);
	for (const [x, y, w, h, ox, oy, dx, dy] of frames) {
		assert(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= atlas.width && y + h <= atlas.height);
		assert(dx >= ox - 2 && dy >= oy - 2 && dx <= ox + w + 2 && dy <= oy + h + 2);
	}
	console.log('Verified receiver bearings, tilt and beam sockets.');
}
export async function bakeRadio(page) {
	await page.evaluate(async () => {
		window.radio = (await import('/orbital.js')).radioStudio();
	});
	const frames = [],
		seen = new Map(),
		atlas = new PNG({ width: 1024, height: 2048 });
	let left = 0,
		top = 0,
		row = 0;
	for (let i = 0; i <= 2160; i++) {
		const yaw = i % 360,
			tilt = 90 - 15 * Math.floor(i / 360);
		const data = await page.evaluate(([a, b]) => window.radio(a, b), [yaw, tilt]);
		const src = raster(PNG.sync.read(Buffer.from(data, 'base64')), 4, 'receiver');
		const key = createHash('sha256').update(src.data).digest('hex');
		let tile = seen.get(key);
		if (!tile) {
			let x = 40,
				y = 40,
				r = 0,
				b = 0;
			for (let j = 0; j < 1600; j++)
				if (src.data[j * 4 + 3]) {
					x = Math.min(x, j % 40);
					y = Math.min(y, Math.floor(j / 40));
					r = Math.max(r, j % 40);
					b = Math.max(b, Math.floor(j / 40));
				}
			const w = r - x + 1,
				h = b - y + 1;
			if (left + w > atlas.width) {
				left = 0;
				top += row;
				row = 0;
			}
			PNG.bitblt(src, atlas, x, y, w, h, left, top);
			tile = [left, top, w, h, x - 20, y - 32];
			seen.set(key, tile);
			left += w;
			row = Math.max(row, h);
		}
		// Project the center of the illuminated feed from the model's yoke.
		const pitch = (tilt * Math.PI) / 180,
			a = (yaw * Math.PI) / 180,
			length = 3.9 + 0.91 * 9;
		const x = length * Math.sin(pitch) * Math.sin(a),
			z = length * Math.sin(pitch) * Math.cos(a);
		frames.push([
			...tile,
			Math.round((x - z) / Math.SQRT2),
			Math.round((((x + z) / Math.SQRT2) * 14) / 24 - (11 + length * Math.cos(pitch)) * Math.sqrt(1 - (14 / 24) ** 2)),
		]);
	}
	const cropped = new PNG({ width: atlas.width, height: top + row });
	PNG.bitblt(atlas, cropped, 0, 0, cropped.width, cropped.height, 0, 0);
	writeFileSync(file, PNG.sync.write(cropped));
	writeFileSync(manifest, JSON.stringify(frames) + '\n');
	verifyRadio();
}
