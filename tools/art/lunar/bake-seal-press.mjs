import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/seal-press.png';
const size = 160;
const sheet = new PNG({ width: 5 * size, height: 5 * size });
const add = (pose, frame) => PNG.bitblt(frame, sheet, 0, 0, size, size,
	pose % 5 * size, Math.floor(pose / 5) * size);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const make = (pose, lamps = 0) => stableFrame(page,
		async args => (await import('/seal-press.js')).sealPress(...args),
		[pose, lamps], 'Seal press ' + pose + ' lamps ' + lamps);
	const bodies = [];
	for (let pose = 0; pose < 20; pose++) {
		const frame = await make(pose);
		bodies.push(frame);
		add(pose, frame);
	}
	// A rejected admission or parked queue never resets an active stroke.
	// Extract three independent lens insets from the assembled casting.
	const lenses = [];
	for (let channel = 0; channel < 3; channel++) {
		const lens = await make(2, 1 << channel);
		for (let p = 0; p < lens.data.length; p += 4) {
			if (lens.data.readUInt32LE(p) === bodies[2].data.readUInt32LE(p)) lens.data.fill(0, p, p + 4);
			else assert(lens.data[p + 3] && bodies[2].data[p + 3], 'Lamp changes hit mask');
		}
		assert(lens.data.some(Boolean), 'Hidden lamp ' + channel);
		lenses.push(lens);
		add(20 + channel, lens);
	}
	if (process.argv.includes('--verify')) {
		for (const pose of [2, 4, 7, 11, 15, 18]) {
			const ref = await make(pose, 7);
			const merged = Buffer.from(bodies[pose].data);
			for (const lens of lenses) for (let p = 0; p < merged.length; p += 4)
				if (lens.data[p + 3]) merged.writeUInt32LE(lens.data.readUInt32LE(p), p);
			assert(merged.equals(ref.data), 'Occluded lamp at ' + pose);
		}
		const prior = PNG.sync.read(readFileSync(path));
		assert(prior.width === sheet.width && prior.height === sheet.height && prior.data.equals(sheet.data),
			'Seal press sheet needs rebuilding');
	} else writeFileSync(path, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
} finally { await browser.close(); }
