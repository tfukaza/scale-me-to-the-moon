import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const file = '../../../app/static/machines/mounted-disk.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const sheet = new PNG({ width: 104 * 10, height: 112 * 9 });
	const render = async (row, col, kind, mode, full = false, step = 0) => {
		const sprite = await stableFrame(page, async args => (await import('/mounted-disk.js')).mountedDisk(...args),
			[kind, mode, full, step], [kind, mode, full, step].join(' '));
		PNG.bitblt(sprite, sheet, 0, 0, 104, 112, 104 * col, 112 * row);
	};
	for (const kind of ['bay','blade']) {
		const base = kind === 'bay' ? 0 : 2;
		for (const loaded of [false,true]) {
			const row = base + Number(loaded);
			await render(row, 0, kind, 'idle', loaded);
			await render(row, 1, kind, base ? 'start' : 'detached', loaded);
			for (let step = 0; step < 8; step++) await render(row, 2 + step, kind, 'read', loaded, step);
		}
	}
	await render(4, 0, 'blade', 'port');
	await render(4, 1, 'blade', 'portStart');
	for (let step = 0; step < 8; step++) await render(4, 2 + step, 'blade', 'portLive', false, step);
	await render(5, 0, 'bay', 'vacant');
	// Rows 6–8: left phase + 5 × right phase, 0 resting, 1–4 working.
	for (let pose = 0; pose < 25; pose++)
		await render(6 + Math.floor(pose / 10), pose % 10, 'cpu', 'run', false, pose);
	await render(8, 5, 'cpu', 'start');
	if (process.argv.includes('--verify')) {
		const saved = PNG.sync.read(readFileSync(file));
		assert(saved.width === sheet.width && saved.height === sheet.height && saved.data.equals(sheet.data));
	} else writeFileSync(file, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
} finally { await browser.close(); }
