import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import assert from 'node:assert/strict';
process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-dispatch.png';
const manifest = '../../../app/src/lib/pallet/works/celery.json';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
// The first six rows are the shared broker's action strips. The next four
// hold an unloaded press. Two short rows restore the machine in front of
// the shared cargo wherever the die, frame or well was closer to the lens.
const sheet = new PNG({ width: 960, height: 1600 + 72 });
const mounts = [];
// Only solid paint counts towards clearances. The soft rim can cross a lip.
const cargo = PNG.sync.read(readFileSync('../../../app/static/machines/pallet-yard.png'));
async function stencil(page, src, step) {
	const sample = async (reverse) => page.evaluate(
		async (args) => (await import('/pallet-dispatch.js')).dispatchFrame(...args),
		['matte', step, reverse],
	);
	const { mount, data } = await sample(false);
	const mask = PNG.sync.read(Buffer.from(data, 'base64'));
	if (process.argv.includes('--verify')) {
		const reversed = PNG.sync.read(Buffer.from((await sample(true)).data, 'base64'));
		assert.ok(mask.data.equals(reversed.data), 'Depth conflict at press ' + step);
	}
	const left = (step % 12) * 44;
	const top = 1600 + Math.floor(step / 12) * 36;
	mounts.push([...mount, left, top]);
	const ox = 80 + mount[0] - 22, oy = 110 + mount[1] - 28;
	let visible = 0;
	for (let y = 0; y < 36; y++) for (let x = 0; x < 44; x++) {
		let open = 0;
		for (let v = 0; v < 6; v++) for (let u = 0; u < 6; u++)
			if (mask.data[4 * ((oy + y) * 6 * mask.width + (ox + x) * 6 + v * mask.width + u)]) open++;
		if (open >= 15) {
			if (cargo.data[4 * ((224 + y) * cargo.width + x) + 3] === 255) visible++;
			continue;
		}
		const offset = 4 * ((oy + y) * src.width + ox + x);
		sheet.data.writeUInt32BE(src.data.readUInt32BE(offset), 4 * ((top + y) * sheet.width + left + x));
	}
	if (step >= 5 && step <= 19) assert.ok(visible > 90, 'Hidden payload on stroke ' + step);
}
try {
	const page = await artStudio(browser);
	for (let i = 0; i < 60; i++) {
		const name = i >= 36 ? 'celery' : ['rabbitIn', 'rabbitOut', 'rabbitmq'][Math.floor(i / 12)];
		const step = i >= 36 ? i - 36 : (i % 12) + 1;
		const src = await stableFrame(page,
			async (args) => (await import('/pallet-dispatch.js')).dispatchFrame(...args),
			[name, step], name + ' ' + step, name === 'celery');
		PNG.bitblt(src, sheet, 0, 0, 160, 160, (i % 6) * 160, Math.floor(i / 6) * 160);
		if (i >= 36) {
			if (step) await stencil(page, src, step);
			else mounts.push([]);
		}
	}
	// Beside the 12 × 44 press masks, reserve five rising poses for each
	// socket indicator. The bearing is (16,27) in every 32 × 36 cell.
	for (const [state, name] of ['backoff', 'loss', 'requeue'].entries()) {
		let previous;
		for (let step = 0; step < 5; step++) {
			const src = await stableFrame(page,
				(args) => import('/pallet-breaker.js').then((m) => m.breakerFrame(...args)),
				[state, step], name + ' ' + step);
			if (previous) assert(!src.data.equals(previous.data), 'Frozen ' + name + ' lift');
			previous = src;
			const left = 528 + 32 * (step + (state === 1 ? 5 : 0));
			PNG.bitblt(src, sheet, 0, 0, 32, 36, left, state === 2 ? 1636 : 1600);
		}
	}
} finally {
	await browser.close();
}
const json = JSON.stringify(mounts) + '\n';
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	if (!existsSync(manifest) || readFileSync(manifest, 'utf8') !== json) writeFileSync(manifest, json);
}
