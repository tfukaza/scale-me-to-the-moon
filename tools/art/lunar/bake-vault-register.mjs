// Matching local/peer hardware. Reuse the vault's camera and native pivot.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/vault-register.png';
const manifest = '../../../app/src/lib/pallet/works/vault-register.json';
const atlas = new YardSheet();
const frames = {};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [kind, count] of Object.entries({ register: 1, switch: 3 })) {
		const poses = frames[kind] = [];
		for (let i = 0; i < count; i++) {
			const frame = await stableFrame(page, args => import('/pallet-vault-register.js').then(m => m.registerFrame(...args)),
				[kind, i], 'Vault ' + kind + ' ' + i);
			poses.push(atlas.add(frame));
		}
	}
	frames.dials = await page.evaluate(async () => (await import('/pallet-vault-register.js')).registerMounts());
} finally {
	await browser.close();
}
const sheet = atlas.pack(128);
const json = JSON.stringify(frames) + '\n';
if (process.argv.includes('--verify')) {
	assert.equal(readFileSync(manifest, 'utf8'), json);
	assert(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}
