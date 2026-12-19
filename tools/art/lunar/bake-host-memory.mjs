// Pack only the changed corner. The sweep of the CPU can shade the
// reader differently, so every patch comes from its fully assembled pose.
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const dir = '../../../app/static/machines/';
const target = dir + 'host-memory.png';
const labels = ['cold', 'fetching', 'blue', 'orange', 'loaded', 'expired', 'open', 'sharing'];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const atlas = new Map();
	const frames = [];
	const manifest = '../../../app/src/lib/pallet/works/host-memory.json';
	for (const renderer of [false, true]) {
		const host = PNG.sync.read(readFileSync(dir + (renderer ? 'renderer' : 'api') + '-host.png'));
		const top = renderer ? 19 : 13;
		for (let cell = 0; cell < 50; cell++) {
			const step = cell % 25;
			const reserved = cell >= 25;
			const phase = step === 0 ? 'ready' : step <= 12 ? 'busy' : 'overload';
			const baseFrame = (reserved ? 42 : 0) + (step ? 17 + step : 3);
			const base = new PNG({ width: 48, height: 48 });
			PNG.bitblt(host, base, (baseFrame % 14) * 48, Math.floor(baseFrame / 14) * 48, 48, 48, 0, 0);
			const pose = (state) =>
				stableFrame(
					page,
					async ([phase, reserved, step, renderer, state, reverse]) =>
						(await import('/scale-host.js')).scaleHost(phase, reserved, step, reverse, renderer, state),
					[phase, reserved, step ? (step - 1) % 12 : 0, renderer, state],
					'Memory ' + state,
				);
			assert(
				(await pose(undefined)).data.equals(base.data),
				'Host atlas changed. Rebuild before checking RAM.',
			);
			for (const state of labels) {
				const photo = await pose(state);
				const patch = new PNG({ width: 20, height: 24 });
				let touched = 0;
				for (let y = 0; y < 48; y++)
					for (let x = 0; x < 48; x++) {
						const pixel = (y * 48 + x) * 4;
						const rgba = photo.data.readUInt32BE(pixel);
						if (rgba === base.data.readUInt32BE(pixel)) continue;
						assert(x >= 14 && x < 34 && y >= top && y < top + 24, 'Check RAM crop ' + x + ',' + y);
						assert((rgba & 255) === 255, 'Reader cut through casing');
						patch.data.writeUInt32BE(rgba, 4 * ((y - top) * 20 + x - 14));
						touched++;
					}
				assert(touched >= 42, 'Memory reader hard to see');
				const key = patch.data.toString('base64');
				if (!atlas.has(key)) atlas.set(key, { index: atlas.size, patch });
				frames.push(atlas.get(key).index);
			}
		}
	}
	const sheet = new PNG({ width: 20 * atlas.size, height: 24 });
	for (const { index, patch } of atlas.values()) PNG.bitblt(patch, sheet, 0, 0, 20, 24, index * 20, 0);
	const map = JSON.stringify({ labels, frames }) + '\n';
	if (process.argv.includes('--verify')) {
		assert(PNG.sync.read(readFileSync(target)).data.equals(sheet.data), 'Rebake host memory reader');
		assert.equal(readFileSync(manifest, 'utf8'), map);
	} else {
		writeFileSync(target, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
		writeFileSync(manifest, map);
	}
	console.log(frames.length + ' assembled poses, ' + atlas.size + ' unique patches');
} finally {
	await browser.close();
}
