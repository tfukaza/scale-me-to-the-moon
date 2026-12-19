import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { YardSheet } from './yard-sheet.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const image = '../../../app/static/machines/pod-press.png';
const json = '../../../app/src/lib/pallet/works/pod-press.json';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
	const page = await artStudio(browser);
	const sheet = new YardSheet();
	const sample = (step, state) => stableFrame(page, args => import('/pod-press.js').then(m => m.podPress(...args)),
		[step, state], 'Press ' + step + ' ' + state);
	const rest = await sample(-1, 'idle');
	function patch(frame) {
		const pixels = [];
		for (let i = 0; i < rest.data.length; i += 4) {
			assert.equal(frame.data[i+3], rest.data[i+3], 'Moving silhouette');
			if (frame.data.readUInt32BE(i) === rest.data.readUInt32BE(i)) frame.data.writeUInt32BE(0,i);
			else pixels.push(i);
		}
		return pixels;
	}
	const signals = {};
	const contacts = new Set();
	for (const state of ['pending','warming','ready']) {
		const frame = await sample(-1,state);
		for (const i of patch(frame)) contacts.add(i);
		signals[state] = sheet.add(frame);
	}
	const phases = [rest];
	for (let i = 0; i < 12; i++) phases.push(await sample(i,'idle'));
	const base = new PNG({width:rest.width,height:rest.height});
	for (let p = 0; p < rest.data.length; p += 4) {
		const color = rest.data.readUInt32BE(p);
		if (!phases.every(f => f.data.readUInt32BE(p) === color)) {
			assert(!contacts.has(p), 'Moving head covers a lamp');
			continue;
		}
		base.data.writeUInt32BE(color,p);
		for (const frame of phases) frame.data.writeUInt32BE(0,p);
	}
	const layout = { base: sheet.add(base), signals, motion:phases.map(f => sheet.add(f)) };
	const atlas = sheet.pack(352);
	const manifest = JSON.stringify(layout) + "\n";
	if (process.argv.includes('--verify')) {
		assert(PNG.sync.read(readFileSync(image)).data.equals(atlas.data));
		assert.equal(readFileSync(json,'utf8'),manifest);
	} else {
		writeFileSync(image, PNG.sync.write(atlas));
		writeFileSync(json, manifest);
	}
} finally { await browser.close(); }
