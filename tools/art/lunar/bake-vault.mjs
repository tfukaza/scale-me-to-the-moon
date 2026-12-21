import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { stableFrame } from './bake-cutaway.mjs';
import { YardSheet } from './yard-sheet.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/pallet-vault.png';
const manifest = '../../../app/src/lib/floor/buildings/vault.json';
const atlas = new YardSheet();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const info = {};
try {
	const page = await artStudio(browser);

	const { logoPoses, coverTravel, headTravel, hatchTravel, mounts } = await page.evaluate(async () => {
		const vault = await import('/postgres-vault.js');
		await vault.loadVaultLogo();
		return { logoPoses: vault.logoPoses, coverTravel: vault.coverTravel, headTravel: vault.headTravel, hatchTravel: vault.hatchTravel, mounts: vault.vaultMounts };
	});
	async function bake(layer, index) {
		const pose = await stableFrame(page, async ([layer, index, reverse]) => {
			const { releaseFrame } = await import('/models.js');
			const vault = await import('/postgres-vault.js');
			return releaseFrame((m, first, _move, scene) => {
				vault['vault' + layer](m, index);
				if (reverse) for (let i = 0; i < first(); i++) scene.children[i].renderOrder = first() - i;
			}, 160, 176, 80, 122, 6).data;
		}, [layer, index], 'Vault ' + layer + ' ' + index, layer !== 'Logo');
		return atlas.add(pose);
	}
	for (const layer of ['Body', 'Platter', 'Lower', 'Hoist', 'Crown', 'Front', 'Coupling', 'Lift', 'Shuttle'])
		info[layer.toLowerCase()] = await bake(layer);
	for (const [layer, count] of [['Cover', coverTravel], ['Hatch', hatchTravel], ['Head', headTravel + 1], ['Logo', logoPoses]]) {
		const strip = info[layer.toLowerCase()] = [];
		for (let i = 0; i < count; i++) strip.push(await bake(layer, i));
	}
	info.mounts = mounts;
} finally {
	await browser.close();
}
const sheet = atlas.pack(512);
assert.ok(info.body[5] >= -113 && info.body[5] + info.body[3] <= 44, 'Vault exceeds base clearance');

assert.equal(info.body[4], -72, 'Vault feet miss the left corner of the 3×3 grid');
assert.equal(info.body[2], 144, 'Vault feet miss the right corner of the 3×3 grid');
assert.equal(info.body[5] + info.body[3], 42, 'Vault feet miss the near corner of the 3×3 grid');
// Sample the actual top edge for picking a tall stack and the sloped slot
// through which the shuttle is visible. Offsets stay relative to one stop.
const alpha = (image, x, y) => image.data[4 * (y * image.width + x) + 3];
function edge([sx, sy, width, height, ox, oy], x) {
	if (x >= ox && x < ox + width)
		for (let y = 0; y < height; y++) if (alpha(sheet, sx + x - ox, sy + y)) return oy + y;
	return 0;
}
const top = [info.platter, info.hoist, info.crown, info.front];
info.rim = Array.from({ length: info.body[2] }, (_, x) => Math.min(...top.map(rect => edge(rect, x + info.body[4]))));
info.header = Array.from({ length: info.hatch[0][2] }, (_, x) => edge(info.hatch[0], x + info.hatch[0][4]));
const json = JSON.stringify(info) + '\n';
if (process.argv.includes('--verify')) {
	checkBays();
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data), 'Vault atlas changed');
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, json);
}

function checkBays() {
	const cargo = PNG.sync.read(readFileSync('../../../app/static/machines/grid-cargo.png'));
	const { lift, bay, mouth } = info.mounts;
	for (let frame = 0; frame < cargo.width / 32; frame++) {
		let visible = 0;
		for (let y = 0; y < 40; y++) for (let x = 0; x < 32; x++) {
			if (!alpha(cargo, 32 * frame + x, y)) continue;
			const dx = x - 16;
			assert.ok(lift[0] + dx < mouth, 'Jamb hides a parcel on the lift');
			assert.ok(bay[0] + dx >= mouth, 'Parcel sticks out of a closed bay');
			const col = bay[0] + dx - info.hatch[0][4];
			const row = bay[1] + y - 30 - info.header[col];
			if (row >= 0 && row < info.hatch.length) visible++;
		}
		assert.ok(visible > 0, 'No cargo visible through the open shutter at frame ' + frame);
	}
}
