import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { stableFrame } from './bake-cutaway.mjs';
import { outlineCargo } from './cargo-outline.mjs';
import { artStudio } from './studio.mjs';

process.chdir(import.meta.dirname);
const path = '../../../app/static/machines/job-cargo.png';
const jobs = ['cone', 'fin', 'nozzle', 'capsule', 'tank', 'review', 'tool', 'publish', 'fin'];
const width = 44, height = 36;
const sheet = new PNG({ width: jobs.length * width, height: height * 2 });

// Full trays pass through the shared carton stencil. The small worker's
// 44 × 36 mask is six rows lower relative to the slip's bottom centre.
function checkLifts() {
	const art = id => PNG.sync.read(readFileSync('../../../app/static/machines/pallet-' + id + '.png'));
	const mounts = id => JSON.parse(readFileSync('../../../app/src/lib/pallet/works/' + id + '.json'));
	const slip = art('yard');
	const local = { image: art('local'), poses: mounts('local-machine').press, dy: 6 };
	const press = { image: art('dispatch'), poses: mounts('celery'), dy: 0 };
	const opaque = (img, x, y) => img.data[4 * (y * img.width + x) + 3];
	for (let i = 0; i < jobs.length; i++) {
		const { image, poses, dy } = i === jobs.length - 1 ? local : press;
		for (let phase = 1; phase < poses.length; phase++) {
			const [, , u, v] = poses[phase];
			let shown = 0, solid = 0;
			for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
				if (opaque(sheet, i * width + x, y) !== 255) continue;
				// The local mask was baked only inside the existing slip.
				if (dy) assert(opaque(slip, x, 296 + y - dy), 'Fin outside local slip');
				solid++;
				if (!opaque(image, u + x, v + y - dy)) shown++;
			}
			assert(shown > 0, 'Load vanished at ' + phase);
			if (phase >= 5 && phase <= 19) assert(shown >= solid * 0.4, 'Hidden part at ' + phase);
			if (phase === 1 || phase === poses.length - 1) assert(shown < solid / 2, 'Load missed lip at ' + phase);
		}
	}
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	for (const [index, load] of jobs.entries()) {
		const compact = index === jobs.length - 1;
		let unlit;
		for (const selected of [false, true]) {
			const raw = await stableFrame(page,
				async args => (await import('/job-cargo.js')).jobFrame(...args),
				[load, selected, compact], 'Job ' + index + '/' + load);
			const frame = outlineCargo(raw);
			if (unlit) {
				let changed = 0;
				for (let p = 0; p < frame.data.length; p += 4) {
					assert.equal(frame.data[p + 3], unlit.data[p + 3], 'Rim changes the silhouette');
					if (frame.data.readUInt32LE(p) !== unlit.data.readUInt32LE(p)) changed++;
				}
				assert(changed > 12, 'Hidden rim on ' + index);
			} else unlit = frame;
			// Leave two pixels of breathing room while inking each load.
			// The final crop uses the original shared 44 × 36 carton stencil.
			PNG.bitblt(frame, sheet, 0, 0, width, height, width * index, selected ? height : 0);
		}
	}
} finally { await browser.close(); }
if (process.argv.includes('--verify')) {
	checkLifts();
	const saved = PNG.sync.read(readFileSync(path));
	assert.equal(saved.width, sheet.width);
	assert.equal(saved.height, sheet.height);
	assert(saved.data.equals(sheet.data), 'Job cargo atlas changed');
} else writeFileSync(path, PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 }));
