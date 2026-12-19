import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/table-reader.png';
const manifest = '../../../app/src/lib/pallet/table-reader.json';
const pack = new YardSheet();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const register = await page.evaluate(async () => (await import('/table-reader.js')).register);
	const sample = (scan, feed, indexed = false) => stableFrame(page, async args =>
		(await import('/table-reader.js')).tableReader(...args), [scan, feed, indexed],
		'Table reader ' + [scan, feed, indexed].join('/'));
	const empty = await sample(-1, -1);
	const parked = await sample(0, 0);
	// All parts share the depth buffer with the posts and the winch.
	// Retain only added paint. The old housing and elephant are shared.
	function layer(frame, under) {
		const out = new PNG({ width: frame.width, height: frame.height });
		for (let i = 0; i < out.data.length; i += 4) {
			const value = frame.data.readUInt32BE(i);
			if (value === under.data.readUInt32BE(i)) continue;
			assert.ok(frame.data[i + 3], 'A moving part leaves a hole in the reader');
			out.data.writeUInt32BE(value, i);
		}
		const cell = pack.add(out);
		cell[4] -= 24;
		return cell;
	}
	const base = layer(parked, empty);
	const fork = pack.add(await stableFrame(page, async args =>
		(await import('/table-reader.js')).waitingFork(...args), [], 'Intake shoe'));
	fork[4] -= 24;
	const index = await sample(0, 0, true);
	const comb = layer(index, parked);
	const scans = [[], []], feed = [], samples = [];
	for (let i = 1; i <= 16; i++) {
		for (let j = 0; j <= 1; j++) {
			const pose = await sample(i, 0, !!j);
			scans[j].push(layer(pose, j ? index : parked));
			if (i === 5 && j) samples.push(pose);
		}
	}
	for (let i = 1; i <= 5; i++) {
		const pose = await sample(0, i);
		feed.push(layer(pose, parked));
		if (i === 4) samples.push(pose);
	}
	// The lift of one order may run under the next order's drum.
	const both = await sample(5, 4, true);
	for (let p = 0; p < both.data.length; p += 4) {
		const f = samples[1].data.readUInt32BE(p);
		assert.equal(both.data.readUInt32BE(p), f !== parked.data.readUInt32BE(p) ? f :
			samples[0].data.readUInt32BE(p), 'Output lamp and scan stroke disagree at ' + p / 4);
	}
	const windows = await page.evaluate(async () => (await import('/table-reader.js')).windows);
	const drawer = (slot, write) => stableFrame(page, async args =>
		(await import('/table-reader.js')).collator(...args), [slot, write], 'Record register ' + [slot, write].join('/'));
	const cabinet = await drawer(-1, false);
	const casing = layer(cabinet, parked);
	const lamps = [[], []];
	for (let j = 0; j <= 1; j++) {
		const test = PNG.sync.read(PNG.sync.write(cabinet));
		for (let i = 0; i < windows; i++) {
			const pose = await drawer(i, !!j);
			lamps[j].push(layer(pose, cabinet));
			for (let p = 0; p < pose.data.length; p += 4) {
				const px = pose.data.readUInt32BE(p);
				if (px !== cabinet.data.readUInt32BE(p)) test.data.writeUInt32BE(px, p);
			}
		}
		assert(test.data.equals((await drawer(windows, !!j)).data), 'Adjacent record lamps overlap');
	}
	const atlas = pack.pack(384);
	const data = JSON.stringify({ ...register, base, fork, comb, scans, feed, casing, lamps }) + '\n';
	if (process.argv.includes('--verify')) {
		assert.ok(PNG.sync.read(readFileSync(path)).data.equals(atlas.data), 'Reader changed');
		assert.equal(readFileSync(manifest, 'utf8'), data);
	} else {
		writeFileSync(path, PNG.sync.write(atlas, { filterType: 0, deflateStrategy: 0 }));
		writeFileSync(manifest, data);
	}
} finally {
	await browser.close();
}
