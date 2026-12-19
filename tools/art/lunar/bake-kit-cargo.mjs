import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { stableFrame } from './bake-cutaway.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const verify = process.argv.includes('--verify');
const path = '../../../app/static/machines/kit-cargo.png';
const manifest = '../../../app/src/lib/pallet/kit-cargo.json';
const w = 28, h = 32;
const sheet = new PNG({ width: 7 * w, height: 2 * h });
const frames = [];
const band = [6 * w, 0, w, h];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
let strip;
try {
	const page = await artStudio(browser);
	const sample = (i, revised, ink) => stableFrame(page,
		async args => (await import('/kit-cargo.js')).kitCargoFrame(...args), [i, revised, ink],
		'Kit insert ' + [i, revised, ink].join('/'));
	for (let i = 0; i < 6; i++) for (const revised of [false, true]) {
		const body = await sample(i, revised, false);
		const mask = await sample(i, revised, true);
		for (let p = 0; p < mask.data.length; p += 4) {
			const ink = mask.data[p] > 135 && body.data[p + 3] === 255;
			mask.data.writeUInt32BE(ink ? 0xffffffff : 0, p);
		}
		assert(mask.data.some(Boolean), 'Missing key strip');
		strip ??= mask;
		assert(mask.data.equals(strip.data), 'Obscured key strip');
		const x = i * w, y = Number(revised) * h;
		PNG.bitblt(outlineCargo(body), sheet, 0, 0, w, h, x, y);
		frames.push([x, y, w, h, -14, -22 - 7]);
	}
	PNG.bitblt(strip, sheet, 0, 0, w, h, band[0], band[1]);
} finally {
	await browser.close();
}
const data = JSON.stringify({ frames, band }) + '\n';
if (verify) {
	checkFixtures();
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data), 'Kit cargo changed');
	assert.equal(readFileSync(manifest, 'utf8'), data);
} else {
	writeFileSync(path, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
	writeFileSync(manifest, data);
}

// Use the receiving hardware's existing registration, never a custom opening
// for the kit. Only solid stock counts, not the two-pixel contact ink.
function checkFixtures() {
	const machine = id => PNG.sync.read(readFileSync('../../../app/static/machines/pallet-' + id + '.png'));
	const load = id => JSON.parse(readFileSync('../../../app/src/lib/pallet/' + id + '.json'));
	const vault = machine('vault'), mount = load('vault');
	const { receiver, positions, pockets, attachments, lintel, magazine } = mount;
	const solid = (img, x, y) => img.data[4 * (y * img.width + x) + 3] === 255;
	const silhouettes = frames.map(([sx, sy, w, h, u, v], i) => {
		const body = [], seal = [];
		const revised = i % 2;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			if (!solid(sheet, sx + x, sy + y)) continue;
			const dx = x + u, dy = y + v + 7;
			const lift = 7 - Math.round(Math.abs(dx + 0.5) * 7 / 12) - dy;
			assert(lift <= (revised ? 27 : 24), 'Module lift exposes submerged insert');
			const stroke = receiver.edge[dx + 22] - positions[0].record[1] - dy + 1;
			assert(stroke > 0 && stroke <= (revised ? receiver.revised : receiver.box), 'Outside receiver stroke');
			body.push([dx, dy]);
			if (revised && !solid(sheet, sx + x, y)) seal.push([dx, dy]);
		}
		let seen = 0;
		for (const { center: [cx, cy], runs } of magazine.pockets) {
			const visible = body.filter(([x, y]) => {
				for (let j = 0; j < runs.length; j += 3)
					if (cy + y === runs[j + 1] && cx + x >= runs[j] && cx + x < runs[j] + runs[j + 2]) return true;
			});
			assert(visible.length > seen, 'Drawer hides the handoff');
			seen = visible.length;
		}
		assert.equal(seen, body.length, 'Drawer clips extended cargo');
		if (revised) for (const [cx, cy] of pockets) {
			for (const [sx, sy, w, h, ox, oy] of attachments.slice(11, 13)) {
				const visible = seal.filter(([x, y]) => {
					if (cy + y < lintel.edge[cx + x - lintel.x]) return false;
					const a = cx + x - ox, b = cy + y - oy;
					return a < 0 || b < 0 || a >= w || b >= h || !solid(vault, sx + a, sy + b);
				});
				assert(visible.length >= 8, 'Shelf hides the revision tab');
			}
		}
		return body.map(([x, y]) => x + 104 * y);
	});

	// Sweep both roller axes past the common chamber rims and every tool
	// pose. Match the production cutaway's two-thirds visibility check.
	const cutaway = machine('cutaway'), motion = load('works/chamber-motion');
	const rim = new Uint8Array(104 * 112);
	for (const axis of [0, 1]) {
		function sweep(...layers) {
			rim.fill(0);
			for (const [sx, sy, w, h, ox, oy] of layers) {
				for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
					if (solid(cutaway, sx + x, sy + y)) rim[52 + ox + x + 104 * (80 + oy + y)] = 1;
			}
			for (let t = -24; t <= 24; t++) {
				const seat = 52 + t + 104 * (65 + Math.round((axis ? -t : t) * 14 / 24));
				for (const shape of silhouettes) {
					let hidden = 0;
					for (const d of shape) hidden += rim[seat + d];
					assert(hidden * 3 <= shape.length, 'Chamber hides the insert');
				}
			}
		}
		for (let row = 0; row < 8; row++) for (let phase = 0; phase < 6; phase++)
			sweep([104 * (7 + phase), 112 * (row + 8 * axis), 104, 112, -52, -80]);
		for (const tool of Object.values(motion)) {
			const [base, ...poses] = tool.front[axis];
			for (const pose of poses) sweep(base, pose);
		}
	}
}
